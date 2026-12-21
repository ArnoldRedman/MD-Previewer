#![cfg_attr(
    all(target_os = "windows", not(debug_assertions)),
    windows_subsystem = "windows"
)]

mod app;
mod assets;
mod desktop;
mod document;
mod escape;
mod finder;
mod i18n;
mod ipc;
mod logger;
mod macos_menu;
mod markdown;
mod page;
mod paths;
mod platform;
mod plugins;
mod reading;
mod recent;
mod sanitize;
mod session;
mod settings;
mod sidebar;
mod single_instance;
mod structured;
mod tab_drag_preview;
mod tab_transfer;
mod theme;
mod updater;
mod watch;
mod webview;
mod window;
mod workspace;

#[cfg(test)]
mod tests;

use crate::finder::register_finder_extension;
use crate::i18n::{detect_lang, Strings};
use crate::macos_menu::install_macos_menu;
use crate::paths::{config_dir, is_supported_document, session_path};
use crate::platform::{apply_linux_webkit_compat_env, register_as_default};
use crate::session::DocumentSession;
use crate::settings::{OpenMode, Settings, TabMode, ThemeChoice};
use crate::window::{
    centered_geom, geom_visible, load_window_geom, migrate_theme_file, settings_path,
    show_warning_dialog,
};
use std::env;
use std::path::PathBuf;
use std::time::Instant;
use tao::event_loop::{EventLoop, EventLoopBuilder};
use tao::window::WindowId;

/// 原生菜单发给当前窗口；页面、文件监听与下载回调用 ForWindow 指明所属窗口
#[derive(Debug)]
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
enum UserEvent {
    ForWindow(WindowId, Box<UserEvent>),
    PersistSessions,
    OpenWindow(Vec<PathBuf>, bool),
    Ipc(String),
    NewFile,
    OpenFile,
    OpenPaths(Vec<PathBuf>, bool),
    CloseActiveTab,
    FileChanged(PathBuf),
    ToggleEdit,
    ShowFind,
    Print,
    SetTheme(ThemeChoice),
    OpenUrl(&'static str),
    Quit,
    UpdateProgress {
        downloaded: u64,
        total: Option<u64>,
    },
    UpdateDownloaded(PathBuf),
    UpdateFailed(String),
    PluginsChanged,
    PluginMarketFetched(crate::plugins::installer::MarketCache),
    PluginMarketInstalled {
        id: String,
        source: String,
        sha256: String,
        manifest: crate::plugins::manifest::PluginManifest,
        approve_permissions: bool,
    },
    PluginInstallFailed {
        id: String,
        error: String,
    },
}

fn is_help_arg(arg: &str) -> bool {
    arg == "-h" || arg == "--help"
}

#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct CliArgs {
    pub(crate) show_help: bool,
    pub(crate) edit: bool,
    pub(crate) wait: bool,
    pub(crate) stdin: bool,
    pub(crate) raw_paths: Vec<PathBuf>,
}

/// 解析命令行参数：支持 `-h`/`--help`、`--edit`、`--wait`、`-`（标准输入）与 `--`
pub(crate) fn parse_cli_args(args: &[String]) -> CliArgs {
    let mut parsed = CliArgs::default();
    let mut literal_paths = false;
    for arg in args {
        if literal_paths {
            parsed.raw_paths.push(PathBuf::from(arg));
            continue;
        }
        match arg.as_str() {
            "--" => literal_paths = true,
            _ if is_help_arg(arg) => parsed.show_help = true,
            "--edit" => parsed.edit = true,
            "--wait" => parsed.wait = true,
            "-" => parsed.stdin = true,
            _ => parsed.raw_paths.push(PathBuf::from(arg)),
        }
    }
    parsed
}

const STDIN_MAX_BYTES: usize = 16 * 1024 * 1024;

/// 读取标准输入到临时 Markdown 文件，限制最大 16 MiB，防止管道灌入超大流把进程打爆
fn read_stdin_to_temp_file() -> Result<PathBuf, String> {
    use std::io::Read;
    let mut buf = Vec::new();
    std::io::stdin()
        .take((STDIN_MAX_BYTES + 1) as u64)
        .read_to_end(&mut buf)
        .map_err(|error| format!("Failed to read stdin: {error}"))?;
    if buf.len() > STDIN_MAX_BYTES {
        return Err("stdin exceeds 16 MiB limit".to_string());
    }
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let path = std::env::temp_dir().join(format!(
        "md-previewer-stdin-{}-{nanos}.md",
        std::process::id()
    ));
    std::fs::write(&path, &buf)
        .map_err(|error| format!("Failed to write temp stdin file: {error}"))?;
    Ok(crate::session::normalize_path(path))
}

fn print_help() {
    println!(
        "MD Previewer {}\n\nUsage:\n  md-previewer [options] [file.md|file.json|file.csv|file.txt|-]\n\nOptions:\n  --edit        Open files directly in edit mode\n  --wait        Open an isolated window and exit when its tabs close\n  -             Read Markdown/text from standard input\n  -h, --help    Show this help message",
        env!("CARGO_PKG_VERSION")
    );
}

fn main() {
    logger::init_panic_hook();
    apply_linux_webkit_compat_env();
    let bench = std::env::var("MD_PREVIEWER_BENCH").is_ok();
    let t0 = Instant::now();
    let bench_log = |label: &str| {
        if bench {
            eprintln!("[bench] +{}ms {}", t0.elapsed().as_millis(), label);
        }
    };
    bench_log("main_start");
    let args = std::env::args().skip(1).collect::<Vec<_>>();
    let cli = parse_cli_args(&args);
    if cli.show_help {
        print_help();
        return;
    }
    let edit_from_cli = cli.edit;
    let mut cli_paths = cli
        .raw_paths
        .into_iter()
        .map(|path| {
            if path.is_relative() {
                std::env::current_dir().unwrap_or_default().join(path)
            } else {
                path
            }
        })
        .filter(|path| {
            if path.exists() && is_supported_document(path) {
                true
            } else {
                eprintln!("File not found or unsupported: {}", path.display());
                false
            }
        })
        .collect::<Vec<_>>();
    let mut temp_files = Vec::new();
    if cli.stdin {
        match read_stdin_to_temp_file() {
            Ok(path) => {
                temp_files.push(path.clone());
                cli_paths.push(path);
            }
            Err(error) => {
                eprintln!("{error}");
                return;
            }
        }
    }
    let ephemeral = cli.wait || cli.stdin;
    let lang = detect_lang();
    let strings = Strings::for_lang(lang);
    let mut settings = Settings::load(&settings_path());
    migrate_theme_file(&mut settings);
    let instance = if ephemeral {
        // 临时等待模式不转发给已有实例，确保调用方可以通过等待子进程退出得知关闭时机
        None
    } else {
        match single_instance::prepare(
            &config_dir(),
            &cli_paths,
            edit_from_cli,
            settings.open_mode == OpenMode::NewTab,
        ) {
            single_instance::Startup::Primary(server) => Some(server),
            single_instance::Startup::Forwarded => return,
        }
    };
    register_as_default(lang);
    register_finder_extension();
    bench_log("after_register");
    let event_loop: EventLoop<UserEvent> = EventLoopBuilder::with_user_event().build();
    let proxy = event_loop.create_proxy();
    if let Some(server) = instance.as_ref() {
        server.start(proxy.clone());
    }
    install_macos_menu(proxy.clone(), settings.theme);
    let geom = load_window_geom()
        .filter(|g| geom_visible(g, &event_loop))
        .unwrap_or_else(|| centered_geom(&event_loop));
    let mut desktop = desktop::Desktop::new(proxy);
    let mut session = if !ephemeral && settings.keeps_session() {
        DocumentSession::load(&session_path())
    } else {
        DocumentSession::default()
    };
    session.single_tab = settings.tab_mode == TabMode::Single;
    // 会话恢复的标签和未带 --edit 的启动文件按已启用格式插件的默认视图进入预览态
    desktop
        .plugins
        .borrow()
        .apply_preview_default(&mut session, None);
    let mut wait_tab_ids = std::collections::HashSet::new();
    for path in cli_paths {
        let prefers_preview = !edit_from_cli && desktop.plugins.borrow().prefers_preview_for(&path);
        let tab_id = session.open(path, edit_from_cli);
        if prefers_preview {
            if let Some(tab) = session.get_mut(tab_id) {
                tab.edit_mode = false;
            }
        }
        if cli.wait {
            wait_tab_ids.insert(tab_id);
        }
    }
    let app = match desktop.create_window(&event_loop, settings, session, &geom) {
        Ok(mut app) => {
            app.ephemeral_mode = ephemeral;
            app.wait_tabs = wait_tab_ids;
            app.temp_files = temp_files;
            app.bench_started = bench.then_some(t0);
            app
        }
        Err(error) => {
            for path in temp_files {
                let _ = std::fs::remove_file(path);
            }
            show_warning_dialog(strings.webview_failed, &error);
            return;
        }
    };
    bench_log("webview_built");
    let mut workspace = workspace::Workspace::new(desktop, app);
    event_loop.run(move |event, target, control_flow| {
        // 锁句柄由 instance 持有，移入事件循环闭包确保主实例退出前不提前释放 instance.lock
        let _ = &instance;
        workspace.handle(event, target, control_flow);
    });
}
