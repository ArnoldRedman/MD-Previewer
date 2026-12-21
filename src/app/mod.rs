// 应用主体：事件循环状态机与多子模块组装
mod dispatch;
mod document;
mod plugins;
mod sidebar;
mod tabs;

#[cfg(test)]
pub(crate) use tabs::should_exit_after_wait_tabs;

use crate::document::SelfWriteRecord;
use crate::escape::escape_js;
use crate::i18n::Strings;
use crate::markdown::{build_enhancer_bootstrap, EnhanceFlags};
use crate::page::empty_preview_html;
use crate::paths::{
    is_markdown_document, reading_positions_path, session_path, supported_dialog_extensions,
    MARKDOWN_EXTENSIONS, TEXT_EXTENSIONS,
};
use crate::plugins::PluginManager;
use crate::reading::ReadingPositions;
use crate::recent::RecentFiles;
use crate::session::DocumentSession;
use crate::settings::{Settings, TabMode, ThemeChoice};
use crate::sidebar::{author_doc, sidebar_tree_json_with_extra_exts, tabs_json};
use crate::theme::apply_theme;
use crate::watch::{event_should_reload_file, watch_scope_for_file};
use crate::window::{resize_for_sidebar, save_window_geom, settings_path};
use crate::UserEvent;
use notify::{Event, RecursiveMode, Watcher};
use std::cell::RefCell;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tao::event_loop::{ControlFlow, EventLoopProxy};
use tao::window::Window;
use wry::WebView;

pub(super) fn update_author_doc(webview: &WebView, raw_md: &str) {
    let doc = author_doc(raw_md);
    let state = serde_json::json!({
        "titleLine": doc.title_line,
        "title": doc.title,
    });
    let _ = webview.evaluate_script(&format!(
        "if(window.__setAuthorDoc)window.__setAuthorDoc({state});"
    ));
}

pub(super) fn update_sidebar(
    webview: &WebView,
    session: &DocumentSession,
    recent: &[PathBuf],
    root: Option<&Path>,
    expanded: &HashSet<PathBuf>,
    plugin_exts: &HashSet<String>,
) {
    let state = sidebar_tree_json_with_extra_exts(session, recent, root, expanded, plugin_exts);
    let _ = webview.evaluate_script(&format!(
        "if(window.__setSidebar)window.__setSidebar({state});"
    ));
}

pub(super) fn update_settings_ui(webview: &WebView, settings: &Settings) {
    let state = settings.to_json();
    let _ = webview.evaluate_script(&format!(
        "if(window.__setSettings)window.__setSettings({state});"
    ));
}

pub(super) fn update_tabs(webview: &WebView, session: &DocumentSession) {
    let state = tabs_json(session);
    let _ = webview.evaluate_script(&format!("if(window.__setTabs)window.__setTabs({state});"));
}

pub(super) fn update_window_title(window: &Window, session: &DocumentSession) {
    let title = session
        .active()
        .map(|tab| {
            let name = tab
                .path
                .file_name()
                .map(|name| name.to_string_lossy().to_string())
                .unwrap_or_else(|| tab.path.to_string_lossy().to_string());
            format!(
                "{}{} — MD Previewer",
                if tab.dirty { "• " } else { "" },
                name
            )
        })
        .unwrap_or_else(|| "MD Previewer".to_string());
    window.set_title(&title);
}

/// 页面发来的 IPC 消息。字符串协议只在这里解析一次，事件循环按类型分发
pub(super) fn document_picker() -> rfd::FileDialog {
    let supported = supported_dialog_extensions();
    rfd::FileDialog::new()
        .add_filter("Supported Documents", supported.as_slice())
        .add_filter("Markdown", MARKDOWN_EXTENSIONS)
        .add_filter("Text", TEXT_EXTENSIONS)
        .add_filter("All Files", &["*"])
}

/// 事件循环持有的全部状态。页面回调只把消息转成 `UserEvent::Ipc`，
/// 所有状态改动都在事件循环里串行发生，不需要跨线程共享；
/// 只有文件监听线程要读的自写记录仍用 Arc<Mutex>
pub(crate) struct App {
    pub(crate) webview: WebView,
    pub(crate) window: Window,
    pub(crate) proxy: EventLoopProxy<UserEvent>,
    pub(crate) strings: Strings,
    pub(crate) settings: Settings,
    pub(crate) session: DocumentSession,
    pub(crate) recent: Rc<RefCell<RecentFiles>>,
    /// 记住阅读位置的文件：路径 -> 阅读比例，没记住的文件每次从头打开
    pub(crate) reading: Rc<RefCell<ReadingPositions>>,
    /// 插件管理器：窗口间共享已安装插件与市场缓存
    pub(crate) plugins: Rc<RefCell<PluginManager>>,
    /// 当前已启用且声明默认预览视图的插件扩展名，用于感知新安装/新启用插件并切回预览态
    pub(crate) plugin_preview_exts: HashSet<String>,
    pub(crate) enhance_flags: EnhanceFlags,
    pub(crate) loaded_enhancers: EnhanceFlags,
    pub(crate) watcher: Option<notify::RecommendedWatcher>,
    pub(crate) last_self_write: Arc<Mutex<Option<SelfWriteRecord>>>,
    /// hljs 不进首屏 HTML，页面报告就绪后再注入，缩短冷启动首屏解析路径
    pub(crate) hljs_bootstrap: String,
    pub(crate) pending_window_close: bool,
    pub(crate) warned_external_change: Option<PathBuf>,
    pub(crate) pending_external_change: Option<PathBuf>,
    pub(crate) sidebar_open_applied: bool,
    pub(crate) sidebar_root: Option<PathBuf>,
    pub(crate) sidebar_expanded: HashSet<PathBuf>,
    /// 已压到窗口和 WebView 上的主题，设置变化时只在真的不同才重新应用
    pub(crate) theme_applied: ThemeChoice,
    /// 更新包下载线程是否在跑；重复点「立即更新」不再起第二个下载
    pub(crate) update_downloading: bool,
    /// --wait 或 stdin 临时会话模式：退出与切换时不覆盖用户自己的 session.json
    pub(crate) ephemeral_mode: bool,
    /// --wait 模式下由 CLI 打开的标签 ID，全部关闭后自动退出窗口
    pub(crate) wait_tabs: HashSet<u64>,
    /// stdin 写入的临时文件路径，退出时清理且不记入打开历史
    pub(crate) temp_files: Vec<PathBuf>,
    /// MD_PREVIEWER_BENCH=1 时记录启动时刻，首屏就绪即打印耗时并退出
    pub(crate) bench_started: Option<Instant>,
    pub(crate) ready: bool,
}

impl App {
    pub(crate) fn eval(&self, script: &str) {
        if let Err(error) = self.webview.evaluate_script(script) {
            crate::logger::write_log("WARN", &format!("Failed to evaluate script: {error}"));
        }
    }

    // 窗口管理器统一保存全部窗口，避免各窗口覆盖同一个会话文件
    pub(crate) fn persist_session(&self) {
        if self.ephemeral_mode {
            return;
        }
        let _ = self.proxy.send_event(UserEvent::PersistSessions);
    }

    pub(crate) fn refresh_tabs(&self) {
        update_tabs(&self.webview, &self.session);
        update_window_title(&self.window, &self.session);
    }

    /// 阅读位置只在离开文档、关闭窗口和点书签时落盘，滚动过程不写磁盘
    pub(super) fn save_reading(&self) {
        self.reading.borrow().save(&reading_positions_path());
    }

    pub(crate) fn push_empty_preview(&self) {
        let html = empty_preview_html(&self.strings, self.recent.borrow().paths());
        self.eval(&format!(
            "if(window.__setEmptyPreview)window.__setEmptyPreview('{}');",
            escape_js(&html)
        ));
    }

    // 空白启动页上也列着最近文件，只有没有活动文档时才重画它；有文档打开时重画会把正文整个换成空白页
    pub(crate) fn on_recent_changed(&self) {
        if self.session.active().is_none() {
            self.push_empty_preview();
        }
        self.refresh_sidebar();
    }

    // 纯文本文档没有标题结构，作者模式的复制按钮不该出现
    pub(crate) fn push_author_doc(&self, path: &Path, raw: &str) {
        let raw = if is_markdown_document(path) { raw } else { "" };
        update_author_doc(&self.webview, raw);
    }

    pub(crate) fn bootstrap_enhancers(&mut self, flags: EnhanceFlags) {
        for script in build_enhancer_bootstrap(flags, self.loaded_enhancers) {
            self.eval(&script);
        }
        self.loaded_enhancers.math |= flags.math;
        self.loaded_enhancers.mermaid |= flags.mermaid;
    }

    /// 首屏不含文档内容，页面就绪后由 render_active 统一推入
    pub(crate) fn push_ui_state(&self) {
        self.refresh_tabs();
        self.refresh_sidebar();
        update_settings_ui(&self.webview, &self.settings);
        self.push_plugins();
    }

    /// 切换活动文档后的固定流程：落盘会话、重绘、把文件监听挪到新文档上
    pub(crate) fn show_active(&mut self) {
        self.persist_session();
        // 离开旧文档前把它的阅读位置落盘，后面 render_active 会决定新文档从哪儿开始
        self.save_reading();
        // 换文档时的归零交给页面在 __setContent 里做：在这里先滚会把上一份文档的
        // 位置当成"用户读到顶部"上报，直接把它的书签覆盖掉
        self.render_active();
        self.install_watcher();
    }

    pub(crate) fn install_watcher(&mut self) {
        self.watcher = None;
        let Some(path) = self.session.active().map(|tab| tab.path.clone()) else {
            return;
        };
        let scope = watch_scope_for_file(&path).to_path_buf();
        if !scope.exists() {
            return;
        }
        let callback_path = path.clone();
        let proxy = self.proxy.clone();
        let window_id = self.window.id();
        let last_self_write = Arc::clone(&self.last_self_write);
        let watcher = notify::recommended_watcher(move |result: Result<Event, _>| {
            let Ok(event) = result else {
                return;
            };
            if !event_should_reload_file(&event, &callback_path) {
                return;
            }
            // 只在锁内拷贝记录；比对磁盘内容要读文件，不能让保存路径等在这把锁上
            let record = last_self_write.lock().unwrap().clone();
            if !crate::document::self_write_still_matches_disk(record.as_ref(), &callback_path) {
                let _ = proxy.send_event(UserEvent::ForWindow(
                    window_id,
                    Box::new(UserEvent::FileChanged(callback_path.clone())),
                ));
            }
        });
        let mut watcher = match watcher {
            Ok(watcher) => watcher,
            Err(error) => {
                eprintln!("无法创建文件监听，外部修改将不会自动刷新: {error}");
                return;
            }
        };
        match watcher.watch(&scope, RecursiveMode::NonRecursive) {
            Ok(()) => self.watcher = Some(watcher),
            Err(error) => eprintln!("无法监听目录 {}: {error}", scope.display()),
        }
    }

    pub(crate) fn on_settings_changed(&mut self) {
        let current = self.settings.clone();
        if current.sidebar_open != self.sidebar_open_applied {
            resize_for_sidebar(
                &self.window,
                current.sidebar_open,
                current.sidebar_width as f64,
            );
            self.sidebar_open_applied = current.sidebar_open;
        }
        if current.theme != self.theme_applied {
            apply_theme(&self.window, &self.webview, current.theme);
            self.theme_applied = current.theme;
        }
        if let Err(error) = current.save(&settings_path()) {
            eprintln!("Could not save settings: {error}");
        }
        self.session.single_tab = current.tab_mode == TabMode::Single;
        if self.session.single_tab {
            self.session.collapse_to_active();
        }
        if !self.ephemeral_mode {
            if current.keeps_session() {
                self.persist_session();
            } else {
                // 留着旧会话文件会在下次启动又把老标签拉回来，正是这个设置要避免的
                if let Err(error) = fs::remove_file(session_path()) {
                    if error.kind() != std::io::ErrorKind::NotFound {
                        eprintln!("Could not remove tab session: {error}");
                    }
                }
            }
        }
        self.refresh_tabs();
        update_settings_ui(&self.webview, &current);
    }

    pub(crate) fn on_ready(&mut self, control_flow: &mut ControlFlow) {
        self.ready = true;
        if cfg!(target_os = "windows") {
            self.eval("if(window.__enableTabDrag)window.__enableTabDrag();");
        }
        let hljs = std::mem::take(&mut self.hljs_bootstrap);
        if !hljs.is_empty() {
            self.eval(&hljs);
        }
        self.push_ui_state();
        // 首屏文档也走 __setContent：它不能进 with_html 那份 HTML，否则大文档会顶穿 WebView2 的 2MiB 上限
        // 作者模式原文、增强脚本和 --edit 的首屏进入编辑都在 render_active 里一起处理
        self.render_active();
        if let Some(started) = self.bench_started {
            eprintln!("[bench] +{}ms ready", started.elapsed().as_millis());
            *control_flow = ControlFlow::Exit;
        }
    }

    pub(crate) fn cleanup_temp_files(&self) {
        for path in &self.temp_files {
            if let Err(error) = fs::remove_file(path) {
                if error.kind() != std::io::ErrorKind::NotFound {
                    crate::logger::write_log(
                        "WARN",
                        &format!("Failed to clean temp file {}: {error}", path.display()),
                    );
                }
            }
        }
    }

    pub(crate) fn exit(&self, control_flow: &mut ControlFlow) {
        save_window_geom(&self.window);
        self.persist_session();
        self.save_reading();
        self.cleanup_temp_files();
        *control_flow = ControlFlow::Exit;
    }

    /// 关窗前先让页面把未保存正文回写；页面没有脏内容时会回 save-skipped，随后再真正退出
    pub(crate) fn request_close(&mut self, control_flow: &mut ControlFlow) {
        if self.pending_window_close {
            return;
        }
        if self.session.active_is_dirty() {
            self.pending_window_close = true;
            self.eval("if(window.__mdPreviewerSave)window.__mdPreviewerSave();");
            return;
        }
        self.exit(control_flow);
    }
}

impl Drop for App {
    fn drop(&mut self) {
        self.cleanup_temp_files();
    }
}
