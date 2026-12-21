// 侧栏数据：同目录文件、最近打开、大纲与作者模式文档解析
/// 章节序号里可能出现的数字，阿拉伯数字、全角数字和中文数字都算
use crate::escape::html_escape_text;
use crate::i18n::Strings;
use crate::paths::{is_listed_document, path_extension_lower};
use crate::session::{normalize_path, DocumentSession};
use pulldown_cmark::Event as MdEvent;
use pulldown_cmark::Parser;
use std::cmp::Ordering;
use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};

const CHAPTER_DIGITS: &str =
    "0123456789０１２３４５６７８９一二三四五六七八九十百千万零两壹贰叁肆伍陆柒捌玖拾佰仟";
/// 跟在序号后面的量词
const CHAPTER_UNITS: &str = "章节回卷篇幕集话";
/// 序号和正题之间可能的分隔符
const CHAPTER_SEPARATORS: [char; 12] = [
    ' ', '\t', '　', ':', '：', '.', '。', '、', ',', '，', '-', '—',
];

/// 作者模式里两个标题按钮要复制的内容。
/// 正文不在这里：它必须和屏幕上渲染出来的一致，由页面直接从 DOM 取
pub(crate) struct AuthorDoc {
    /// 整行标题的纯文本，例如「第二章 一只行李箱」
    pub(crate) title_line: String,
    /// 去掉序号后的标题，例如「一只行李箱」
    pub(crate) title: String,
}

/// 把标题里的行内 Markdown 还原成纯文本，跟页面上看到的一致。
/// 否则「## 第二章 **一只**行李箱」会把星号一起复制走
fn inline_plain_text(markdown: &str) -> String {
    let mut text = String::new();
    for event in Parser::new(markdown) {
        match event {
            MdEvent::Text(value) | MdEvent::Code(value) => text.push_str(&value),
            MdEvent::SoftBreak | MdEvent::HardBreak => text.push(' '),
            _ => {}
        }
    }
    text.trim().to_string()
}

/// 吃掉开头的「第X章」或「12、」这类序号，返回剩下的部分；不是序号则返回 None
fn chapter_number_prefix(title: &str) -> Option<&str> {
    if let Some(rest) = title.strip_prefix('第') {
        let split = rest.find(|c| !CHAPTER_DIGITS.contains(c))?;
        if split == 0 {
            return None;
        }
        let tail = &rest[split..];
        let unit = tail.chars().next()?;
        if !CHAPTER_UNITS.contains(unit) {
            return None;
        }
        return Some(&tail[unit.len_utf8()..]);
    }
    let split = title.find(|c: char| !c.is_ascii_digit())?;
    if split == 0 {
        return None;
    }
    let tail = &title[split..];
    // 纯数字开头必须紧跟分隔符才算序号，否则「2023年的夏天」会被误伤
    tail.starts_with(CHAPTER_SEPARATORS).then_some(tail)
}

/// 去掉章节标题里的序号前缀。整行只有序号时保持原样，免得复制出空串
pub(crate) fn strip_chapter_prefix(title: &str) -> &str {
    let title = title.trim();
    let stripped = chapter_number_prefix(title)
        .map(|rest| rest.trim_start_matches(CHAPTER_SEPARATORS))
        .unwrap_or("");
    if stripped.is_empty() {
        title
    } else {
        stripped
    }
}

/// 取出一章的标题行和去掉序号的标题，认第一个 ATX 标题作章节标题
pub(crate) fn author_doc(raw_md: &str) -> AuthorDoc {
    let heading = raw_md.lines().find_map(|line| {
        let trimmed = line.trim_start();
        let hashes = trimmed.chars().take_while(|c| *c == '#').count();
        if hashes == 0 || hashes > 6 {
            return None;
        }
        let rest = &trimmed[hashes..];
        // CommonMark 要求 # 后面跟空白，跟渲染器保持一致
        if !rest.starts_with(char::is_whitespace) {
            return None;
        }
        let text = inline_plain_text(rest);
        (!text.is_empty()).then_some(text)
    });
    let Some(title_line) = heading else {
        return AuthorDoc {
            title_line: String::new(),
            title: String::new(),
        };
    };
    AuthorDoc {
        title: strip_chapter_prefix(&title_line).to_string(),
        title_line,
    }
}

/// 单个文件夹里列出的上限。目录是外部输入，遇到几千个文件的目录不该把界面拖死
const MAX_FOLDER_FILES: usize = 200;
const MAX_TREE_DEPTH: usize = 12;
const QUICK_OPEN_MAX_FOLDER_FILES: usize = 300;
const QUICK_OPEN_MAX_DEPTH: usize = 2;

/// 自然排序：把连续数字段按数值大小比较，使 `第 2 章` 排在 `第 10 章` 之前
pub(crate) fn natural_cmp(a: &str, b: &str) -> Ordering {
    let mut ia = a.char_indices().peekable();
    let mut ib = b.char_indices().peekable();
    while let (Some(&(_, ca)), Some(&(_, cb))) = (ia.peek(), ib.peek()) {
        if ca.is_ascii_digit() && cb.is_ascii_digit() {
            let start_a = ia.peek().unwrap().0;
            let mut end_a = start_a;
            while let Some(&(idx, ch)) = ia.peek() {
                if !ch.is_ascii_digit() {
                    break;
                }
                end_a = idx + 1;
                ia.next();
            }
            let start_b = ib.peek().unwrap().0;
            let mut end_b = start_b;
            while let Some(&(idx, ch)) = ib.peek() {
                if !ch.is_ascii_digit() {
                    break;
                }
                end_b = idx + 1;
                ib.next();
            }
            let raw_a = &a[start_a..end_a];
            let raw_b = &b[start_b..end_b];
            let trimmed_a = raw_a.trim_start_matches('0');
            let trimmed_b = raw_b.trim_start_matches('0');
            let ord = trimmed_a
                .len()
                .cmp(&trimmed_b.len())
                .then_with(|| trimmed_a.cmp(trimmed_b))
                .then_with(|| raw_a.len().cmp(&raw_b.len()));
            if ord != Ordering::Equal {
                return ord;
            }
        } else {
            ia.next();
            ib.next();
            let ord = ca.to_lowercase().cmp(cb.to_lowercase());
            if ord != Ordering::Equal {
                return ord;
            }
        }
    }
    ia.peek().is_some().cmp(&ib.peek().is_some())
}

pub(crate) fn validate_entry_name(raw: &str) -> Result<&str, &'static str> {
    let name = raw.trim();
    if name.is_empty() || name == "." || name == ".." || name.ends_with('.') {
        return Err("invalid");
    }
    if name.chars().any(|c| {
        matches!(
            c,
            '/' | '\\' | '\0' | ':' | '*' | '?' | '"' | '<' | '>' | '|'
        )
    }) {
        return Err("invalid");
    }
    let mut components = Path::new(name).components();
    match (components.next(), components.next()) {
        (Some(Component::Normal(_)), None) => Ok(name),
        _ => Err("invalid"),
    }
}

pub(crate) fn new_sidebar_file_path(dir: &Path, name: &str) -> PathBuf {
    let mut path = dir.join(name);
    if path.extension().is_none() {
        path.set_extension("md");
    }
    path
}

fn is_skipped_dir(name: &str) -> bool {
    matches!(name, ".git" | "node_modules")
}

fn is_quick_open_skipped_dir(name: &str) -> bool {
    is_skipped_dir(name)
        || matches!(
            name,
            "target" | "dist" | "build" | ".next" | ".cache" | "out"
        )
}

/// 收集已打开标签中不在默认扩展名表里的扩展名，避免用户双击打开自定义文本格式时同目录列表把它过滤掉
fn extra_listed_extensions<'a>(paths: impl IntoIterator<Item = &'a Path>) -> HashSet<String> {
    paths
        .into_iter()
        .filter(|path| !is_listed_document(path))
        .filter_map(path_extension_lower)
        .collect()
}

fn is_listed_in_folder(
    path: &Path,
    extra_exts: &HashSet<String>,
    open_paths: &HashSet<&Path>,
) -> bool {
    is_listed_document(path)
        || open_paths.contains(path)
        || (!extra_exts.is_empty()
            && path_extension_lower(path).is_some_and(|ext| extra_exts.contains(&ext)))
}

/// 当前文档同目录下可预览的文档，按自然序号排序
#[cfg(test)]
pub(crate) fn folder_documents(active: Option<&Path>) -> Vec<PathBuf> {
    let Some(dir) = active.and_then(Path::parent) else {
        return Vec::new();
    };
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let extra_exts = extra_listed_extensions(active);
    let open_paths: HashSet<&Path> = active.into_iter().collect();
    let mut files = entries
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| path.is_file() && is_listed_in_folder(path, &extra_exts, &open_paths))
        .collect::<Vec<_>>();
    files.sort_by(|a, b| {
        let name_a = a
            .file_name()
            .map(|name| name.to_string_lossy())
            .unwrap_or_default();
        let name_b = b
            .file_name()
            .map(|name| name.to_string_lossy())
            .unwrap_or_default();
        natural_cmp(&name_a, &name_b)
    });
    files.truncate(MAX_FOLDER_FILES);
    files
}

fn sidebar_entry_json(path: &Path, active: Option<&Path>) -> serde_json::Value {
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string());
    // 只显示所在目录名，完整路径放在条目的 title 里。
    // 用整条路径 + CSS 省略号会触发 bidi 重排，把路径分隔符甩到错误的位置
    let dir = path
        .parent()
        .and_then(Path::file_name)
        .map(|dir| dir.to_string_lossy().to_string())
        .unwrap_or_default();
    serde_json::json!({
        "path": path.to_string_lossy(),
        "name": name,
        "dir": dir,
        "active": Some(path) == active,
    })
}

fn collect_tree_entries(
    dir: &Path,
    depth: usize,
    active: Option<&Path>,
    expanded: &HashSet<PathBuf>,
    extra_exts: &HashSet<String>,
    open_paths: &HashSet<&Path>,
    out: &mut Vec<serde_json::Value>,
) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut dirs = Vec::new();
    let mut files = Vec::new();
    for entry in entries.filter_map(Result::ok) {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if path.is_dir() {
            if !is_skipped_dir(&name) {
                dirs.push((name, path));
            }
        } else if path.is_file() && is_listed_in_folder(&path, extra_exts, open_paths) {
            files.push((name, path));
        }
    }
    dirs.sort_by(|a, b| natural_cmp(&a.0, &b.0));
    files.sort_by(|a, b| natural_cmp(&a.0, &b.0));

    let mut emitted = 0usize;
    for (name, path) in dirs {
        if emitted >= MAX_FOLDER_FILES {
            break;
        }
        emitted += 1;
        let is_expanded = depth + 1 < MAX_TREE_DEPTH && expanded.contains(&path);
        let dir_name = path
            .parent()
            .and_then(Path::file_name)
            .map(|dir| dir.to_string_lossy().to_string())
            .unwrap_or_default();
        out.push(serde_json::json!({
            "path": path.to_string_lossy(),
            "name": name,
            "dir": dir_name,
            "kind": "dir",
            "depth": depth,
            "expanded": is_expanded,
            "active": false,
        }));
        if is_expanded {
            collect_tree_entries(
                &path,
                depth + 1,
                active,
                expanded,
                extra_exts,
                open_paths,
                out,
            );
        }
    }
    for (name, path) in files {
        if emitted >= MAX_FOLDER_FILES {
            break;
        }
        emitted += 1;
        let dir_name = path
            .parent()
            .and_then(Path::file_name)
            .map(|dir| dir.to_string_lossy().to_string())
            .unwrap_or_default();
        out.push(serde_json::json!({
            "path": path.to_string_lossy(),
            "name": name,
            "dir": dir_name,
            "kind": "file",
            "depth": depth,
            "expanded": false,
            "active": Some(path.as_path()) == active,
        }));
    }
}

pub(crate) fn sidebar_tree_json_with_extra_exts(
    session: &DocumentSession,
    recent: &[PathBuf],
    root_override: Option<&Path>,
    expanded: &HashSet<PathBuf>,
    plugin_exts: &HashSet<String>,
) -> String {
    let active = session.active().map(|tab| tab.path.clone());
    let active = active.as_deref();
    let root = root_override
        .filter(|path| path.is_dir())
        .or_else(|| active.and_then(Path::parent));
    let mut extra_exts = extra_listed_extensions(session.tabs.iter().map(|tab| tab.path.as_path()));
    extra_exts.extend(plugin_exts.iter().cloned());
    let open_paths: HashSet<&Path> = session.tabs.iter().map(|tab| tab.path.as_path()).collect();
    let mut folder = Vec::new();
    if let Some(root) = root {
        collect_tree_entries(
            root,
            0,
            active,
            expanded,
            &extra_exts,
            &open_paths,
            &mut folder,
        );
    }
    let root_str = root
        .map(|path| path.to_string_lossy().to_string())
        .unwrap_or_default();
    let root_name = root
        .map(|path| {
            path.file_name()
                .map(|name| name.to_string_lossy().to_string())
                .filter(|name| !name.is_empty())
                .unwrap_or_else(|| path.to_string_lossy().to_string())
        })
        .unwrap_or_default();
    let can_go_up = root.and_then(Path::parent).is_some();
    let recent = recent
        .iter()
        .map(|path| sidebar_entry_json(path, active))
        .collect::<Vec<_>>();
    serde_json::json!({
        "root": root_str,
        "rootName": root_name,
        "canGoUp": can_go_up,
        "folder": folder,
        "recent": recent,
    })
    .to_string()
}

#[cfg(test)]
pub(crate) fn sidebar_tree_json(
    session: &DocumentSession,
    recent: &[PathBuf],
    root_override: Option<&Path>,
    expanded: &HashSet<PathBuf>,
) -> String {
    sidebar_tree_json_with_extra_exts(session, recent, root_override, expanded, &HashSet::new())
}

#[cfg(test)]
pub(crate) fn sidebar_json(session: &DocumentSession, recent: &[PathBuf]) -> String {
    sidebar_tree_json(session, recent, None, &HashSet::new())
}

pub(crate) fn tabs_json(session: &DocumentSession) -> String {
    let tabs = session
        .tabs
        .iter()
        .map(|tab| {
            let name = tab
                .path
                .file_name()
                .map(|name| name.to_string_lossy().to_string())
                .unwrap_or_else(|| tab.path.to_string_lossy().to_string());
            serde_json::json!({
                "id": tab.id,
                "name": name,
                "path": tab.path.to_string_lossy(),
                "active": session.active_id == Some(tab.id),
                "missing": tab.missing,
                "dirty": tab.dirty,
                "pinned": tab.pinned,
            })
        })
        .collect::<Vec<_>>();
    serde_json::to_string(&tabs).expect("tab state is serializable")
}

fn display_file_name(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string())
}

fn display_parent_name(path: &Path) -> String {
    path.parent()
        .and_then(Path::file_name)
        .map(|dir| dir.to_string_lossy().to_string())
        .unwrap_or_default()
}

fn collect_quick_open_folder_entries(
    root: &Path,
    dir: &Path,
    depth: usize,
    extra_exts: &HashSet<String>,
    seen: &mut HashSet<PathBuf>,
    folder_count: &mut usize,
    out: &mut Vec<serde_json::Value>,
) {
    if *folder_count >= QUICK_OPEN_MAX_FOLDER_FILES {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let no_open_paths = HashSet::new();
    let mut subdirs = Vec::new();
    let mut files = Vec::new();
    for entry in entries.filter_map(Result::ok) {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if path.is_dir() {
            if depth < QUICK_OPEN_MAX_DEPTH && !is_quick_open_skipped_dir(&name) {
                subdirs.push((name, path));
            }
        } else if path.is_file() && is_listed_in_folder(&path, extra_exts, &no_open_paths) {
            files.push((name, path));
        }
    }
    subdirs.sort_by(|a, b| natural_cmp(&a.0, &b.0));
    files.sort_by(|a, b| natural_cmp(&a.0, &b.0));

    let root_name = display_file_name(root);
    for (name, path) in files {
        if *folder_count >= QUICK_OPEN_MAX_FOLDER_FILES {
            return;
        }
        let norm = normalize_path(path);
        if !seen.insert(norm.clone()) {
            continue;
        }
        let rel_dir = norm
            .parent()
            .and_then(|parent| parent.strip_prefix(root).ok())
            .map(|rel| rel.to_string_lossy().replace('\\', "/"))
            .filter(|rel| !rel.is_empty())
            .unwrap_or_else(|| root_name.clone());
        *folder_count += 1;
        out.push(serde_json::json!({
            "kind": "folder",
            "name": name,
            "path": norm.to_string_lossy(),
            "dir": rel_dir,
        }));
    }

    if depth < QUICK_OPEN_MAX_DEPTH {
        for (_, subdir) in subdirs {
            if *folder_count >= QUICK_OPEN_MAX_FOLDER_FILES {
                return;
            }
            collect_quick_open_folder_entries(
                root,
                &subdir,
                depth + 1,
                extra_exts,
                seen,
                folder_count,
                out,
            );
        }
    }
}

/// 快速打开面板候选列表：按 已打开标签 > 当前工作区目录（最多 2 层） > 最近文件 去重汇总
pub(crate) fn quick_open_json_with_extra_exts(
    session: &DocumentSession,
    recent: &[PathBuf],
    root_override: Option<&Path>,
    plugin_exts: &HashSet<String>,
) -> String {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    let mut extra_exts = extra_listed_extensions(session.tabs.iter().map(|tab| tab.path.as_path()));
    extra_exts.extend(plugin_exts.iter().cloned());

    for tab in &session.tabs {
        let norm = normalize_path(tab.path.clone());
        seen.insert(norm.clone());
        out.push(serde_json::json!({
            "kind": "tab",
            "tabId": tab.id,
            "name": display_file_name(&norm),
            "path": norm.to_string_lossy(),
            "dir": display_parent_name(&norm),
            "active": session.active_id == Some(tab.id),
        }));
    }

    let root = root_override
        .filter(|path| path.is_dir())
        .or_else(|| session.active().and_then(|tab| tab.path.parent()))
        .map(|path| normalize_path(path.to_path_buf()));
    if let Some(root) = root.filter(|path| path.is_dir()) {
        let mut folder_count = 0;
        collect_quick_open_folder_entries(
            &root,
            &root,
            0,
            &extra_exts,
            &mut seen,
            &mut folder_count,
            &mut out,
        );
    }

    for path in recent {
        if !path.is_file() {
            continue;
        }
        let norm = normalize_path(path.clone());
        if !seen.insert(norm.clone()) {
            continue;
        }
        out.push(serde_json::json!({
            "kind": "recent",
            "name": display_file_name(&norm),
            "path": norm.to_string_lossy(),
            "dir": display_parent_name(&norm),
        }));
    }

    serde_json::to_string(&out).expect("quick open items are serializable")
}

#[cfg(test)]
pub(crate) fn quick_open_json(
    session: &DocumentSession,
    recent: &[PathBuf],
    root_override: Option<&Path>,
) -> String {
    quick_open_json_with_extra_exts(session, recent, root_override, &HashSet::new())
}

pub(crate) fn missing_preview_html(tab_id: u64, path: &Path, s: &Strings) -> String {
    format!(
        r#"<div class="missing-file"><div class="missing-mark">!</div><h2>{}</h2><p>{}</p><code>{}</code><div class="missing-actions"><button type="button" data-locate-tab="{tab_id}">{}</button><button type="button" data-close-tab="{tab_id}">{}</button></div></div>"#,
        html_escape_text(s.missing_title),
        html_escape_text(s.missing_body),
        html_escape_text(&path.to_string_lossy()),
        html_escape_text(s.locate_file),
        html_escape_text(s.close_tab),
    )
}
