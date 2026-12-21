// 跨文件引用与符号定义解析：在当前工作区目录树内安全定位 import 文件与符号定义
use crate::paths::is_supported_document;
use crate::session::normalize_path;
use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};

const MAX_ANCESTOR_LEVELS: usize = 4;
const MAX_SCAN_FILES: usize = 200;
const MAX_SCAN_DEPTH: usize = 4;
const MAX_READ_BYTES: u64 = 2 * 1024 * 1024;

fn sanitize_rel_import_path(raw: &str) -> Option<PathBuf> {
    let trimmed = raw.trim().replace('\\', "/");
    if trimmed.is_empty()
        || trimmed.starts_with('/')
        || trimmed.contains(':')
        || trimmed.contains('\0')
    {
        return None;
    }
    let mut rel = PathBuf::new();
    for comp in Path::new(&trimmed).components() {
        match comp {
            Component::Normal(part) => rel.push(part),
            Component::CurDir => {}
            _ => return None,
        }
    }
    (!rel.as_os_str().is_empty()).then_some(rel)
}

fn search_roots(active_file: &Path, sidebar_root: Option<&Path>) -> Vec<PathBuf> {
    let mut roots = Vec::new();
    let mut seen = HashSet::new();
    let mut push_dir = |dir: &Path| {
        if dir.is_dir() {
            let norm = normalize_path(dir.to_path_buf());
            if seen.insert(norm.clone()) {
                roots.push(norm);
            }
        }
    };

    if let Some(parent) = active_file.parent() {
        push_dir(parent);
    }
    if let Some(root) = sidebar_root {
        push_dir(root);
    }
    if let Some(mut cur) = active_file.parent() {
        for _ in 0..MAX_ANCESTOR_LEVELS {
            let Some(next) = cur.parent() else {
                break;
            };
            // 不把磁盘根目录（如 C:\ 或 /）纳入自动扫描，避免越过项目边界
            if next.parent().is_none() {
                break;
            }
            push_dir(next);
            cur = next;
        }
    }
    roots
}

/// 解析相对导入路径（例如 proto 里的 `object/client_setting.proto`），按当前目录 -> 侧栏根 -> 上级祖先目录查找
pub(crate) fn resolve_workspace_file(
    active_file: &Path,
    sidebar_root: Option<&Path>,
    rel_target: &str,
) -> Option<PathBuf> {
    let rel = sanitize_rel_import_path(rel_target)?;
    for root in search_roots(active_file, sidebar_root) {
        let candidate = root.join(&rel);
        if candidate.is_file() && is_supported_document(&candidate) {
            return Some(normalize_path(candidate));
        }
    }
    None
}

fn extract_proto_imports(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for line in text.lines() {
        let trimmed = line.trim();
        let Some(rest) = trimmed.strip_prefix("import ") else {
            continue;
        };
        let rest = rest
            .trim_start()
            .strip_prefix("public ")
            .or_else(|| rest.trim_start().strip_prefix("weak "))
            .unwrap_or(rest)
            .trim_start();
        if let Some(quoted) = rest.strip_prefix('"') {
            if let Some(end) = quoted.find('"') {
                out.push(quoted[..end].to_string());
            }
        }
    }
    out
}

fn extract_proto_package(text: &str) -> Option<String> {
    for line in text.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("package ") {
            if let Some(pkg) = rest.split(';').next() {
                let pkg = pkg.trim();
                if !pkg.is_empty() {
                    return Some(pkg.to_string());
                }
            }
        }
    }
    None
}

/// 判断 proto 文件里是否定义了 `message/enum/service <symbol>`
fn file_defines_proto_symbol(text: &str, symbol: &str) -> bool {
    for line in text.lines() {
        let trimmed = line.trim();
        for kw in ["message ", "enum ", "service "] {
            let Some(rest) = trimmed.strip_prefix(kw) else {
                continue;
            };
            let ident: String = rest
                .trim_start()
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '_')
                .collect();
            if ident == symbol {
                return true;
            }
        }
    }
    false
}

fn score_proto_match(pkg: Option<&str>, pkg_hint: Option<&str>, from_explicit_import: bool) -> u8 {
    match (pkg, pkg_hint) {
        (Some(p), Some(hint)) if p == hint => 4,
        (Some(p), Some(hint))
            if p.ends_with(&format!(".{hint}")) || hint.ends_with(&format!(".{p}")) =>
        {
            3
        }
        (_, None) if from_explicit_import => 3,
        _ if from_explicit_import => 2,
        _ => 1,
    }
}

fn collect_proto_files_bounded(
    dir: &Path,
    depth: usize,
    seen: &mut HashSet<PathBuf>,
    out: &mut Vec<PathBuf>,
) {
    if out.len() >= MAX_SCAN_FILES {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut subdirs = Vec::new();
    for entry in entries.filter_map(Result::ok) {
        if out.len() >= MAX_SCAN_FILES {
            return;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if path.is_dir() {
            if depth < MAX_SCAN_DEPTH
                && !matches!(
                    name.as_str(),
                    ".git" | "node_modules" | "target" | "dist" | "build"
                )
            {
                subdirs.push(path);
            }
        } else if path.is_file()
            && path
                .extension()
                .is_some_and(|ext| ext.to_string_lossy().eq_ignore_ascii_case("proto"))
        {
            let norm = normalize_path(path);
            if seen.insert(norm.clone()) {
                out.push(norm);
            }
        }
    }
    for sub in subdirs {
        collect_proto_files_bounded(&sub, depth + 1, seen, out);
    }
}

/// 在工作区内解析跨文件符号定义（如 `gtproto.object.PcSetting`），返回 `(目标文件路径, 锚点 ID)`
pub(crate) fn resolve_workspace_symbol(
    active_file: &Path,
    sidebar_root: Option<&Path>,
    full_symbol: &str,
    imports: &[String],
    anchor_override: Option<&str>,
) -> Option<(PathBuf, String)> {
    let cleaned = full_symbol.trim().trim_start_matches('.');
    if cleaned.is_empty() {
        return None;
    }
    let (pkg_hint, short_name) = match cleaned.rsplit_once('.') {
        Some((pkg, name)) if !name.is_empty() => (Some(pkg), name),
        _ => (None, cleaned),
    };
    let anchor = anchor_override
        .filter(|s| !s.trim().is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("proto-{short_name}"));

    let mut ordered_candidates: Vec<(PathBuf, bool)> = Vec::new();
    let mut seen = HashSet::new();

    // 1. 优先查当前文件显式 import 的文件
    let mut resolved_imports = Vec::new();
    for imp in imports {
        if let Some(path) = resolve_workspace_file(active_file, sidebar_root, imp) {
            if seen.insert(path.clone()) {
                resolved_imports.push(path.clone());
                ordered_candidates.push((path, true));
            }
        }
    }

    // 2. 查显式 import 的 1 跳传递 import（例如 common.proto 二次导出）
    for imp_path in &resolved_imports {
        if fs::metadata(imp_path).is_ok_and(|m| m.len() <= MAX_READ_BYTES) {
            if let Ok(text) = fs::read_to_string(imp_path) {
                for nested in extract_proto_imports(&text) {
                    if let Some(path) = resolve_workspace_file(imp_path, sidebar_root, &nested) {
                        if seen.insert(path.clone()) {
                            ordered_candidates.push((path, true));
                        }
                    }
                }
            }
        }
    }

    // 3. 查同目录 .proto 文件
    if let Some(parent) = active_file.parent() {
        let mut sibling_files = Vec::new();
        collect_proto_files_bounded(parent, MAX_SCAN_DEPTH, &mut seen, &mut sibling_files);
        for path in sibling_files {
            ordered_candidates.push((path, false));
        }
    }

    let check_candidates = |candidates: &[(PathBuf, bool)]| -> Option<(PathBuf, u8)> {
        let mut best: Option<(PathBuf, u8)> = None;
        for (path, is_import) in candidates {
            if !fs::metadata(path).is_ok_and(|m| m.len() <= MAX_READ_BYTES) {
                continue;
            }
            let Ok(text) = fs::read_to_string(path) else {
                continue;
            };
            if !file_defines_proto_symbol(&text, short_name) {
                continue;
            }
            let pkg = extract_proto_package(&text);
            let score = score_proto_match(pkg.as_deref(), pkg_hint, *is_import);
            if score == 4 {
                return Some((path.clone(), score));
            }
            if best
                .as_ref()
                .is_none_or(|(_, best_score)| score > *best_score)
            {
                best = Some((path.clone(), score));
            }
        }
        best
    };

    if let Some((path, _)) = check_candidates(&ordered_candidates) {
        return Some((path, anchor));
    }

    // 4. 兜底：在工作区/父目录根下有界扫描 .proto 文件（最多 200 个，深 4 层）
    let scan_root = sidebar_root
        .filter(|p| p.is_dir())
        .map(Path::to_path_buf)
        .or_else(|| {
            active_file
                .parent()
                .and_then(Path::parent)
                .filter(|p| p.parent().is_some())
                .map(Path::to_path_buf)
        });
    if let Some(root) = scan_root {
        let mut fallback_files = Vec::new();
        collect_proto_files_bounded(&root, 0, &mut seen, &mut fallback_files);
        let fallback_candidates: Vec<(PathBuf, bool)> =
            fallback_files.into_iter().map(|p| (p, false)).collect();
        if let Some((path, _)) = check_candidates(&fallback_candidates) {
            return Some((path, anchor));
        }
    }

    None
}
