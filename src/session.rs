use crate::paths::{is_csv_document, is_json_document, is_markdown_document};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DocumentTab {
    pub id: u64,
    pub path: PathBuf,
    pub dirty: bool,
    pub missing: bool,
    pub pinned: bool,
    /// 预览/编辑模式：打开时按扩展名定默认值（非 Markdown 进编辑器），
    /// 用户手动切换后由页面回报覆盖，切标签时按这个值恢复
    pub edit_mode: bool,
    pub encoding: Option<String>,
    /// 超大 Markdown 默认按纯文本打开；用户在提示条上点"仍按 Markdown 渲染"后置位
    pub force_markdown: bool,
}

const MAX_CLOSED_TABS: usize = 20;

#[derive(Debug, Default)]
pub struct DocumentSession {
    pub tabs: Vec<DocumentTab>,
    pub active_id: Option<u64>,
    /// 单标签模式：`open` 只保留刚打开的这一个标签。由设置驱动，见 `settings::TabMode`
    pub single_tab: bool,
    /// 最近关闭的文件路径栈，供 Ctrl+Shift+T 重新打开
    closed_tabs: Vec<PathBuf>,
    next_id: u64,
}

#[derive(Debug, Deserialize, Serialize)]
struct PersistedSession {
    version: u8,
    active: Option<usize>,
    tabs: Vec<PathBuf>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pinned: Vec<PathBuf>,
}

impl DocumentSession {
    pub fn load(path: &Path) -> Self {
        let Ok(raw) = fs::read(path) else {
            return Self::default();
        };
        let Ok(saved) = serde_json::from_slice::<PersistedSession>(&raw) else {
            return Self::default();
        };
        if saved.version != 1 {
            return Self::default();
        }

        let mut session = Self::default();
        for path in saved.tabs {
            // 手改或损坏的会话文件里可能出现空串、相对路径或目录，
            // 这些经 normalize_path 会落到当前工作目录上，变成一个永远打不开的标签
            if !path.is_absolute() || path.is_dir() {
                continue;
            }
            session.open(path, false);
        }
        session.active_id = saved
            .active
            .and_then(|index| session.tabs.get(index))
            .map(|tab| tab.id)
            .or_else(|| session.tabs.last().map(|tab| tab.id));
        for pinned_path in saved.pinned {
            let norm = normalize_path(pinned_path);
            if let Some(id) = session
                .tabs
                .iter()
                .find(|tab| tab.path == norm)
                .map(|tab| tab.id)
            {
                session.set_pinned(id, true);
            }
        }
        session
    }

    pub fn open(&mut self, path: PathBuf, edit_on_open: bool) -> u64 {
        let path = normalize_path(path);
        // Markdown、JSON 与 CSV/TSV 默认看预览结果，其余纯文本默认直接进编辑器；
        // edit_on_open 是显式请求（--edit、右键「以 MD Previewer 编辑」、新建文件）
        let default_edit_mode = edit_on_open
            || !(is_markdown_document(&path) || is_json_document(&path) || is_csv_document(&path));
        if let Some(tab) = self.tabs.iter_mut().find(|tab| tab.path == path) {
            tab.missing = !tab.path.exists();
            // 已存在的标签只接受显式编辑请求，不覆盖用户手动选过的模式
            tab.edit_mode |= edit_on_open;
            self.active_id = Some(tab.id);
            return tab.id;
        }

        if self.single_tab {
            // 单标签模式只留新打开的这个；活动标签有未保存内容时先留着，
            // 页面切换过去时会把正文回写磁盘，随后由 collapse_to_active 收敛
            self.tabs.retain(|tab| tab.dirty);
        }

        self.next_id += 1;
        let id = self.next_id;
        self.tabs.push(DocumentTab {
            force_markdown: false,
            id,
            missing: !path.exists(),
            pinned: false,
            path,
            dirty: false,
            edit_mode: default_edit_mode,
            encoding: None,
        });
        self.active_id = Some(id);
        id
    }

    /// 切到单标签模式时把已经打开的标签收敛成当前这一个。
    /// 未保存内容只可能在当前标签里（切换和关闭标签都会先回写磁盘），所以这里不会丢内容
    pub fn collapse_to_active(&mut self) {
        match self.active_id {
            Some(active) => self.tabs.retain(|tab| tab.id == active),
            None => self.tabs.clear(),
        }
    }

    /// 转入的标签重新分配本窗口 ID，路径冲突由窗口管理器在转移前检查
    pub(crate) fn insert_transferred(&mut self, mut tab: DocumentTab) -> u64 {
        self.next_id += 1;
        tab.id = self.next_id;
        let id = tab.id;
        if tab.pinned {
            let insert_at = self.pinned_count();
            self.tabs.insert(insert_at, tab);
        } else {
            self.tabs.push(tab);
        }
        self.active_id = Some(id);
        id
    }

    pub fn activate(&mut self, id: u64) -> bool {
        let Some(tab) = self.tabs.iter_mut().find(|tab| tab.id == id) else {
            return false;
        };
        tab.missing = !tab.path.exists();
        self.active_id = Some(id);
        true
    }

    fn push_closed_tab(&mut self, path: PathBuf) {
        self.closed_tabs.retain(|existing| existing != &path);
        self.closed_tabs.push(path);
        if self.closed_tabs.len() > MAX_CLOSED_TABS {
            let overflow = self.closed_tabs.len() - MAX_CLOSED_TABS;
            self.closed_tabs.drain(0..overflow);
        }
    }

    /// 弹出最近关闭且当前尚未打开的文件路径
    pub fn pop_closed_tab(&mut self) -> Option<PathBuf> {
        while let Some(path) = self.closed_tabs.pop() {
            if !self.tabs.iter().any(|tab| tab.path == path) {
                return Some(path);
            }
        }
        None
    }

    pub fn close(&mut self, id: u64) -> bool {
        let Some(index) = self.tabs.iter().position(|tab| tab.id == id) else {
            return false;
        };
        let was_active = self.active_id == Some(id);
        let removed = self.tabs.remove(index);
        self.push_closed_tab(removed.path);
        if was_active {
            self.active_id = self
                .tabs
                .get(index)
                .or_else(|| index.checked_sub(1).and_then(|i| self.tabs.get(i)))
                .map(|tab| tab.id);
        }
        true
    }

    fn pinned_count(&self) -> usize {
        self.tabs.iter().take_while(|tab| tab.pinned).count()
    }

    pub fn set_pinned(&mut self, id: u64, pinned: bool) -> bool {
        let Some(index) = self.tabs.iter().position(|tab| tab.id == id) else {
            return false;
        };
        if self.tabs[index].pinned == pinned {
            return true;
        }
        let mut tab = self.tabs.remove(index);
        tab.pinned = pinned;
        let insert_at = self.pinned_count();
        self.tabs.insert(insert_at, tab);
        true
    }

    pub fn toggle_pin(&mut self, id: u64) -> bool {
        let Some(pinned) = self
            .tabs
            .iter()
            .find(|tab| tab.id == id)
            .map(|tab| tab.pinned)
        else {
            return false;
        };
        self.set_pinned(id, !pinned)
    }

    fn close_where(&mut self, mut predicate: impl FnMut(usize, &DocumentTab) -> bool) -> bool {
        let mut closed_paths = Vec::new();
        let mut index = 0usize;
        self.tabs.retain(|tab| {
            let drop = predicate(index, tab);
            index += 1;
            if drop {
                closed_paths.push(tab.path.clone());
            }
            !drop
        });
        let changed = !closed_paths.is_empty();
        for path in closed_paths {
            self.push_closed_tab(path);
        }
        changed
    }

    /// 关闭除指定标签与固定标签外的其他标签
    pub fn close_others(&mut self, id: u64) -> bool {
        if !self.tabs.iter().any(|tab| tab.id == id) {
            return false;
        }
        self.close_where(|_, tab| tab.id != id && !tab.pinned);
        self.active_id = Some(id);
        true
    }

    pub fn close_left(&mut self, id: u64) -> bool {
        let Some(target_idx) = self.tabs.iter().position(|tab| tab.id == id) else {
            return false;
        };
        let changed = self.close_where(|index, tab| index < target_idx && !tab.pinned);
        if self
            .active_id
            .is_none_or(|active| !self.tabs.iter().any(|tab| tab.id == active))
        {
            self.active_id = Some(id);
        }
        changed
    }

    pub fn close_right(&mut self, id: u64) -> bool {
        let Some(target_idx) = self.tabs.iter().position(|tab| tab.id == id) else {
            return false;
        };
        let changed = self.close_where(|index, tab| index > target_idx && !tab.pinned);
        if self
            .active_id
            .is_none_or(|active| !self.tabs.iter().any(|tab| tab.id == active))
        {
            self.active_id = Some(id);
        }
        changed
    }

    pub fn close_all(&mut self) -> bool {
        let changed = self.close_where(|_, tab| !tab.pinned);
        if self
            .active_id
            .is_none_or(|active| !self.tabs.iter().any(|tab| tab.id == active))
        {
            self.active_id = self.tabs.first().map(|tab| tab.id);
        }
        changed
    }

    pub fn rename_path(&mut self, old: &Path, new: &Path) -> bool {
        let old_norm = normalize_path(old.to_path_buf());
        let new_norm = normalize_path(new.to_path_buf());
        let mut changed = false;
        for tab in &mut self.tabs {
            if tab.path == old_norm {
                tab.path = new_norm.clone();
                tab.missing = false;
                changed = true;
            } else if let Ok(rel) = tab.path.strip_prefix(&old_norm) {
                tab.path = new_norm.join(rel);
                tab.missing = !tab.path.exists();
                changed = true;
            }
        }
        changed
    }

    pub fn has_dirty_matching_path(&self, target: &Path) -> bool {
        let target_norm = normalize_path(target.to_path_buf());
        self.tabs
            .iter()
            .any(|tab| tab.dirty && (tab.path == target_norm || tab.path.starts_with(&target_norm)))
    }

    pub fn close_matching_path(&mut self, target: &Path) -> (bool, bool) {
        let target_norm = normalize_path(target.to_path_buf());
        let active_index = self
            .active_id
            .and_then(|id| self.tabs.iter().position(|tab| tab.id == id));
        let active_matches = self
            .active()
            .is_some_and(|tab| tab.path == target_norm || tab.path.starts_with(&target_norm));
        let mut closed = false;
        self.tabs.retain(|tab| {
            let matches = tab.path == target_norm || tab.path.starts_with(&target_norm);
            if matches {
                closed = true;
            }
            !matches
        });
        if active_matches {
            let next =
                active_index.and_then(|index| self.tabs.get(index).or_else(|| self.tabs.last()));
            self.active_id = next.map(|tab| tab.id);
        }
        (closed, active_matches)
    }

    pub fn save(&self, path: &Path) -> io::Result<()> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let active = self
            .active_id
            .and_then(|id| self.tabs.iter().position(|tab| tab.id == id));
        let saved = PersistedSession {
            version: 1,
            active,
            tabs: self.tabs.iter().map(|tab| tab.path.clone()).collect(),
            pinned: self
                .tabs
                .iter()
                .filter(|tab| tab.pinned)
                .map(|tab| tab.path.clone())
                .collect(),
        };
        let body = serde_json::to_vec_pretty(&saved).map_err(io::Error::other)?;
        let temporary = path.with_extension("json.tmp");
        fs::write(&temporary, body)?;
        // std 的 rename 在各平台都会覆盖已有文件，不需要先删旧文件，否则删和改名之间崩溃会丢会话
        fs::rename(temporary, path)
    }

    pub fn active(&self) -> Option<&DocumentTab> {
        let id = self.active_id?;
        self.tabs.iter().find(|tab| tab.id == id)
    }

    pub fn active_mut(&mut self) -> Option<&mut DocumentTab> {
        let id = self.active_id?;
        self.tabs.iter_mut().find(|tab| tab.id == id)
    }

    pub fn get_mut(&mut self, id: u64) -> Option<&mut DocumentTab> {
        self.tabs.iter_mut().find(|tab| tab.id == id)
    }

    /// 另存为前检查目标路径是否已被其他标签占用，避免两个标签指向同一文件
    pub fn is_open_in_other_tab(&self, id: u64, path: &Path) -> bool {
        let path = normalize_path(path.to_path_buf());
        self.tabs.iter().any(|tab| tab.id != id && tab.path == path)
    }

    /// 把标签指向另一个文件。编码是按原文件探测出来的，换了文件必须重新探测，
    /// 否则 GBK 覆盖会把新文件的 UTF-8 内容解成乱码；另存为需要沿用编码时由调用方再设回
    pub fn relocate(&mut self, id: u64, path: PathBuf) -> bool {
        if self.is_open_in_other_tab(id, &path) {
            return false;
        }
        let Some(tab) = self.get_mut(id) else {
            return false;
        };
        tab.path = normalize_path(path);
        tab.missing = !tab.path.exists();
        tab.encoding = None;
        true
    }

    /// 某个路径已经写回磁盘：清掉对应标签的脏标记和缺失标记
    pub fn mark_saved(&mut self, path: &Path) -> bool {
        let Some(tab) = self.tabs.iter_mut().find(|tab| tab.path == path) else {
            return false;
        };
        tab.dirty = false;
        tab.missing = false;
        true
    }

    pub fn active_is_dirty(&self) -> bool {
        self.active().map(|tab| tab.dirty).unwrap_or(false)
    }

    /// 页面上报的脏状态只对活动标签有意义；没有活动标签时丢弃，避免关窗保护卡在“待保存”
    pub fn set_active_dirty(&mut self, dirty: bool) -> bool {
        let Some(tab) = self.active_mut() else {
            return false;
        };
        tab.dirty = dirty;
        true
    }
}

pub fn normalize_path(path: PathBuf) -> PathBuf {
    let absolute = if path.is_absolute() {
        path
    } else {
        std::env::current_dir().unwrap_or_default().join(path)
    };
    let resolved = fs::canonicalize(&absolute).unwrap_or_else(|_| {
        absolute
            .parent()
            .and_then(|parent| fs::canonicalize(parent).ok())
            .and_then(|parent| absolute.file_name().map(|name| parent.join(name)))
            .unwrap_or(absolute)
    });
    strip_verbatim_prefix(resolved)
}

/// Windows 上 `canonicalize` 会返回 `\\?\D:\...` 这种 verbatim 路径，
/// 直接展示、复制或写进历史文件都很别扭，这里统一还原成普通写法
pub fn strip_verbatim_prefix(path: PathBuf) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        use std::path::{Component, Prefix};
        let mut components = path.components();
        let Some(Component::Prefix(prefix)) = components.next() else {
            return path;
        };
        let head = match prefix.kind() {
            Prefix::VerbatimDisk(disk) => format!("{}:\\", disk as char),
            Prefix::VerbatimUNC(server, share) => format!(
                "\\\\{}\\{}\\",
                server.to_string_lossy(),
                share.to_string_lossy()
            ),
            _ => return path,
        };
        let mut rebuilt = PathBuf::from(head);
        for component in components {
            if let Component::Normal(part) = component {
                rebuilt.push(part);
            }
        }
        rebuilt
    }
    #[cfg(not(target_os = "windows"))]
    {
        path
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transferred_tab_gets_local_id_and_preserves_unsaved_state() {
        let mut source = DocumentSession::default();
        let original = source.open(std::env::temp_dir().join("transfer-source.md"), true);
        let tab = source.get_mut(original).unwrap();
        tab.dirty = true;
        tab.encoding = Some("GBK".into());
        tab.force_markdown = true;
        let transferred = tab.clone();
        let mut target = DocumentSession::default();
        let existing = target.open(std::env::temp_dir().join("transfer-target.md"), false);
        let received = target.insert_transferred(transferred.clone());
        assert_ne!(received, existing);
        assert_eq!(target.active_id, Some(received));
        let mut expected = transferred;
        expected.id = received;
        assert_eq!(target.active(), Some(&expected));
        assert_eq!(source.tabs.len(), 1, "接收成功前源标签不能被移除");
        target.close(received);
        assert_eq!(target.active_id, Some(existing));
        assert!(source.active().unwrap().dirty);
    }
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(name: &str) -> PathBuf {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "md-previewer-session-{name}-{}-{unique}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn opening_the_same_path_activates_without_duplicate() {
        let dir = temp_dir("dedupe");
        let file = dir.join("note.md");
        fs::write(&file, "# Note").unwrap();
        let mut session = DocumentSession::default();

        let first = session.open(file.clone(), false);
        let second = session.open(file.clone(), true);

        assert_eq!(first, second);
        assert_eq!(session.tabs.len(), 1);
        assert_eq!(session.active_id, Some(first));
        assert!(session.tabs[0].edit_mode);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn text_files_open_in_edit_mode_and_markdown_in_preview() {
        let dir = temp_dir("default-mode");
        let note = dir.join("note.md");
        let data = dir.join("config.json");
        let table = dir.join("data.csv");
        let tsv = dir.join("rows.tsv");
        let log = dir.join("build.log");
        fs::write(&note, "# Note").unwrap();
        fs::write(&data, "{\"ok\": true}").unwrap();
        fs::write(&table, "a,b\n1,2").unwrap();
        fs::write(&tsv, "a\tb\n1\t2").unwrap();
        fs::write(&log, "line").unwrap();
        let mut session = DocumentSession::default();

        let markdown = session.open(note.clone(), false);
        let json = session.open(data.clone(), false);
        let csv_id = session.open(table.clone(), false);
        let tsv_id = session.open(tsv.clone(), false);
        let text = session.open(log, false);

        assert!(
            !session
                .tabs
                .iter()
                .find(|tab| tab.id == markdown)
                .unwrap()
                .edit_mode
        );
        assert!(
            !session
                .tabs
                .iter()
                .find(|tab| tab.id == json)
                .unwrap()
                .edit_mode
        );
        assert!(
            !session
                .tabs
                .iter()
                .find(|tab| tab.id == csv_id)
                .unwrap()
                .edit_mode
        );
        assert!(
            !session
                .tabs
                .iter()
                .find(|tab| tab.id == tsv_id)
                .unwrap()
                .edit_mode
        );
        assert!(
            session
                .tabs
                .iter()
                .find(|tab| tab.id == text)
                .unwrap()
                .edit_mode
        );
        // 显式编辑请求（--edit、右键「以 MD Previewer 编辑」）对 Markdown、JSON 与 CSV 也生效
        session.open(note, true);
        session.open(data, true);
        session.open(table, true);
        assert!(
            session
                .tabs
                .iter()
                .find(|tab| tab.id == markdown)
                .unwrap()
                .edit_mode
        );
        assert!(
            session
                .tabs
                .iter()
                .find(|tab| tab.id == json)
                .unwrap()
                .edit_mode
        );
        assert!(
            session
                .tabs
                .iter()
                .find(|tab| tab.id == csv_id)
                .unwrap()
                .edit_mode
        );
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn single_tab_mode_replaces_instead_of_accumulating() {
        let dir = temp_dir("single");
        let first = dir.join("one.md");
        let second = dir.join("two.md");
        let mut session = DocumentSession {
            single_tab: true,
            ..DocumentSession::default()
        };

        session.open(first, false);
        let id = session.open(second.clone(), false);

        assert_eq!(session.tabs.len(), 1);
        assert_eq!(session.tabs[0].path, normalize_path(second));
        assert_eq!(session.active_id, Some(id));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn single_tab_mode_keeps_a_dirty_active_tab_until_it_is_collapsed() {
        let dir = temp_dir("single-tab-dirty");
        let first = dir.join("first.md");
        let second = dir.join("second.md");
        fs::write(&first, "# first").unwrap();
        fs::write(&second, "# second").unwrap();
        let mut session = DocumentSession {
            single_tab: true,
            ..DocumentSession::default()
        };
        let first_id = session.open(first, false);
        assert!(session.set_active_dirty(true));

        let second_id = session.open(second, false);
        // 脏标签不能被顶掉，否则页面里的未保存正文会写进新文件
        assert_eq!(session.tabs.len(), 2);
        assert!(session.activate(first_id));
        assert_eq!(session.active_id, Some(first_id));

        session.mark_saved(&session.tabs[0].path.clone());
        assert!(session.activate(second_id));
        session.collapse_to_active();
        assert_eq!(session.tabs.len(), 1);
        assert_eq!(session.tabs[0].id, second_id);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn relocate_resets_the_detected_encoding() {
        let dir = temp_dir("relocate-encoding");
        let original = dir.join("original.md");
        let replacement = dir.join("replacement.md");
        fs::write(&original, "# a").unwrap();
        fs::write(&replacement, "# b").unwrap();
        let mut session = DocumentSession::default();
        let id = session.open(original, false);
        session.get_mut(id).unwrap().encoding = Some("GBK".to_string());

        assert!(session.relocate(id, replacement.clone()));
        let tab = session.get_mut(id).unwrap();
        assert_eq!(tab.path, normalize_path(replacement));
        assert_eq!(tab.encoding, None);
        assert!(!tab.missing);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn load_skips_relative_paths_and_directories() {
        let dir = temp_dir("load-invalid");
        let state_path = dir.join("session.json");
        let valid = dir.join("valid.md");
        fs::write(&valid, "# valid").unwrap();
        let body = serde_json::json!({
            "version": 1,
            "active": 0,
            "tabs": ["", "relative.md", dir.to_string_lossy(), valid.to_string_lossy()],
        });
        fs::write(&state_path, body.to_string()).unwrap();

        let restored = DocumentSession::load(&state_path);
        assert_eq!(restored.tabs.len(), 1);
        assert_eq!(restored.tabs[0].path, normalize_path(valid));
        assert_eq!(restored.active_id, Some(restored.tabs[0].id));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn set_active_dirty_is_ignored_without_an_active_tab() {
        let mut session = DocumentSession::default();
        assert!(!session.set_active_dirty(true));
        assert!(!session.active_is_dirty());
    }

    #[test]
    fn normalized_paths_never_carry_verbatim_prefix() {
        let dir = temp_dir("verbatim");
        let file = dir.join("doc.md");
        fs::write(&file, "# doc").unwrap();
        let normalized = normalize_path(file.clone());
        assert!(!normalized.to_string_lossy().starts_with(r"\\?\"));
        assert!(normalized.is_absolute());
        assert!(normalized.exists());
        assert_eq!(normalized.file_name(), file.file_name());
        // 已经是普通写法的路径原样返回
        assert_eq!(strip_verbatim_prefix(normalized.clone()), normalized);
        let _ = fs::remove_dir_all(dir);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn strip_verbatim_prefix_handles_disk_and_unc() {
        assert_eq!(
            strip_verbatim_prefix(PathBuf::from(r"\\?\D:\docs\a.md")),
            PathBuf::from(r"D:\docs\a.md")
        );
        assert_eq!(
            strip_verbatim_prefix(PathBuf::from(r"\\?\UNC\server\share\a.md")),
            PathBuf::from(r"\\server\share\a.md")
        );
    }

    #[test]
    fn collapsing_keeps_only_the_active_tab() {
        let dir = temp_dir("collapse");
        let mut session = DocumentSession::default();
        session.open(dir.join("one.md"), false);
        let second = session.open(dir.join("two.md"), false);
        session.open(dir.join("three.md"), false);
        assert!(session.activate(second));

        session.collapse_to_active();

        assert_eq!(session.tabs.len(), 1);
        assert_eq!(session.active_id, Some(second));
        assert_eq!(session.tabs[0].id, second);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn closing_active_tab_selects_the_next_neighbor() {
        let dir = temp_dir("close");
        let mut session = DocumentSession::default();
        let first = session.open(dir.join("one.md"), false);
        let second = session.open(dir.join("two.md"), false);
        let third = session.open(dir.join("three.md"), false);
        assert!(session.activate(second));

        assert!(session.close(second));

        assert_eq!(session.active_id, Some(third));
        assert_eq!(
            session.tabs.iter().map(|tab| tab.id).collect::<Vec<_>>(),
            vec![first, third]
        );
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn closing_other_tabs_leaves_only_the_specified_tab() {
        let dir = temp_dir("close_others");
        let mut session = DocumentSession::default();
        let _first = session.open(dir.join("one.md"), false);
        let second = session.open(dir.join("two.md"), false);
        let _third = session.open(dir.join("three.md"), false);

        assert!(session.close_others(second));

        assert_eq!(session.tabs.len(), 1);
        assert_eq!(session.active_id, Some(second));
        assert_eq!(session.tabs[0].id, second);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn save_as_target_already_open_in_another_tab_is_detected() {
        let dir = temp_dir("open-elsewhere");
        let first = dir.join("first.md");
        let second = dir.join("second.md");
        fs::write(&first, "a").unwrap();
        fs::write(&second, "b").unwrap();
        let mut session = DocumentSession::default();
        let first_id = session.open(first.clone(), false);
        session.open(second.clone(), false);

        assert!(session.is_open_in_other_tab(first_id, &second));
        assert!(!session.is_open_in_other_tab(first_id, &first));
        assert!(!session.is_open_in_other_tab(first_id, &dir.join("third.md")));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn persisted_session_keeps_missing_tabs_and_active_order() {
        let dir = temp_dir("roundtrip");
        let state_path = dir.join("session.json");
        let existing = dir.join("existing.md");
        let missing = dir.join("missing.md");
        fs::write(&existing, "# Existing").unwrap();
        let mut session = DocumentSession::default();
        session.open(existing.clone(), false);
        session.open(missing.clone(), false);

        session.save(&state_path).unwrap();
        let restored = DocumentSession::load(&state_path);

        assert_eq!(restored.tabs.len(), 2);
        assert_eq!(restored.tabs[0].path, normalize_path(existing));
        assert_eq!(
            restored.tabs[1].path,
            normalize_path(dir.clone()).join(missing.file_name().unwrap())
        );
        assert!(!restored.tabs[0].missing);
        assert!(restored.tabs[1].missing);
        assert_eq!(restored.active_id, restored.tabs.get(1).map(|tab| tab.id));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn pin_and_batch_close_preserve_pinned_tabs_and_persist() {
        let dir = temp_dir("pin-tabs");
        let state_path = dir.join("session.json");
        let one = dir.join("one.md");
        let two = dir.join("two.md");
        let three = dir.join("three.md");
        let four = dir.join("four.md");
        for file in [&one, &two, &three, &four] {
            fs::write(file, "# doc").unwrap();
        }
        let mut session = DocumentSession::default();
        let id1 = session.open(one.clone(), false);
        let id2 = session.open(two.clone(), false);
        let id3 = session.open(three.clone(), false);
        let id4 = session.open(four.clone(), false);

        // 固定第 3 个标签：应移到最前，且取消固定后退回固定区末尾
        assert!(session.toggle_pin(id3));
        assert_eq!(
            session.tabs.iter().map(|t| t.id).collect::<Vec<_>>(),
            vec![id3, id1, id2, id4]
        );
        assert!(session.toggle_pin(id4));
        assert_eq!(
            session.tabs.iter().map(|t| t.id).collect::<Vec<_>>(),
            vec![id3, id4, id1, id2]
        );

        // 关闭其他/左/右/全部都必须保留固定标签
        assert!(session.close_left(id2));
        assert_eq!(
            session.tabs.iter().map(|t| t.id).collect::<Vec<_>>(),
            vec![id3, id4, id2]
        );
        let id1_re = session.open(one.clone(), false);
        assert!(session.close_right(id2));
        assert_eq!(
            session.tabs.iter().map(|t| t.id).collect::<Vec<_>>(),
            vec![id3, id4, id2]
        );
        let _ = id1_re;
        let id5 = session.open(dir.join("five.md"), false);
        assert!(session.close_others(id2));
        assert_eq!(
            session.tabs.iter().map(|t| t.id).collect::<Vec<_>>(),
            vec![id3, id4, id2]
        );
        let _ = id5;

        session.save(&state_path).unwrap();
        let restored = DocumentSession::load(&state_path);
        assert_eq!(restored.tabs.len(), 3);
        assert!(restored.tabs[0].pinned);
        assert!(restored.tabs[1].pinned);
        assert!(!restored.tabs[2].pinned);
        assert_eq!(restored.tabs[0].path, normalize_path(three));

        assert!(session.close_all());
        assert_eq!(
            session.tabs.iter().map(|t| t.id).collect::<Vec<_>>(),
            vec![id3, id4]
        );
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn rename_and_delete_update_matching_tabs_including_subfolders() {
        let dir = temp_dir("rename-delete-tabs");
        let sub = dir.join("sub");
        let sub_renamed = dir.join("sub2");
        fs::create_dir_all(&sub).unwrap();
        let doc_a = sub.join("a.md");
        let doc_b = dir.join("b.md");
        fs::write(&doc_a, "a").unwrap();
        fs::write(&doc_b, "b").unwrap();

        let mut session = DocumentSession::default();
        let id_a = session.open(doc_a.clone(), false);
        let id_b = session.open(doc_b.clone(), false);

        fs::rename(&sub, &sub_renamed).unwrap();
        assert!(session.rename_path(&sub, &sub_renamed));
        assert_eq!(
            session.tabs.iter().find(|t| t.id == id_a).unwrap().path,
            normalize_path(sub_renamed.join("a.md"))
        );
        assert_eq!(
            session.tabs.iter().find(|t| t.id == id_b).unwrap().path,
            normalize_path(doc_b.clone())
        );

        assert!(session.activate(id_a));
        let (closed, active_closed) = session.close_matching_path(&sub_renamed);
        assert!(closed && active_closed);
        assert_eq!(session.tabs.len(), 1);
        assert_eq!(session.active_id, Some(id_b));
        let _ = fs::remove_dir_all(dir);
    }
}
