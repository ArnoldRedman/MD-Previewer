// 侧栏与目录文件树操作：展开、刷新、新建、重命名、移入回收站
use super::{update_sidebar, App};
use crate::platform::move_to_trash;
use crate::session::normalize_path;
use crate::sidebar::{new_sidebar_file_path, validate_entry_name};
use crate::window::show_warning_dialog;
use std::fs;
use std::path::{Path, PathBuf};

impl App {
    pub(crate) fn refresh_sidebar(&self) {
        let plugin_exts = self.plugins.borrow().listed_extensions();
        update_sidebar(
            &self.webview,
            &self.session,
            self.recent.borrow().paths(),
            self.sidebar_root.as_deref(),
            &self.sidebar_expanded,
            &plugin_exts,
        );
    }

    pub(crate) fn push_quick_open(&self) {
        let plugin_exts = self.plugins.borrow().listed_extensions();
        let items = crate::sidebar::quick_open_json_with_extra_exts(
            &self.session,
            self.recent.borrow().paths(),
            self.sidebar_root.as_deref(),
            &plugin_exts,
        );
        self.eval(&format!(
            "if(window.__setQuickOpen)window.__setQuickOpen({items});"
        ));
    }

    pub(super) fn effective_sidebar_root(&self) -> Option<PathBuf> {
        self.sidebar_root
            .clone()
            .filter(|path| path.is_dir())
            .or_else(|| {
                self.session
                    .active()
                    .and_then(|tab| tab.path.parent().map(Path::to_path_buf))
            })
    }

    pub(crate) fn sidebar_up(&mut self) {
        let Some(current) = self.effective_sidebar_root() else {
            return;
        };
        let Some(parent) = current.parent().map(Path::to_path_buf) else {
            return;
        };
        let current_norm = normalize_path(current);
        self.sidebar_root = Some(normalize_path(parent));
        // 上退一层时顺手保持原目录展开，避免立刻找不到刚才看的文档
        self.sidebar_expanded.insert(current_norm);
        self.refresh_sidebar();
    }

    pub(crate) fn sidebar_open_folder(&mut self) {
        let mut dialog = rfd::FileDialog::new();
        if let Some(root) = self.effective_sidebar_root() {
            dialog = dialog.set_directory(root);
        }
        let Some(chosen) = dialog.pick_folder() else {
            return;
        };
        self.sidebar_root = Some(normalize_path(chosen));
        self.sidebar_expanded.clear();
        self.refresh_sidebar();
    }

    pub(crate) fn sidebar_locate_active(&mut self) {
        let Some(active_path) = self.session.active().map(|tab| tab.path.clone()) else {
            return;
        };
        let current_root = self.effective_sidebar_root();
        if let Some(root) = current_root
            .as_ref()
            .filter(|root| active_path.starts_with(root))
        {
            let mut cursor = active_path.parent();
            while let Some(dir) = cursor {
                if dir == root.as_path() {
                    break;
                }
                self.sidebar_expanded.insert(dir.to_path_buf());
                cursor = dir.parent();
            }
        } else {
            self.sidebar_root = active_path.parent().map(Path::to_path_buf);
            self.sidebar_expanded.clear();
        }
        self.refresh_sidebar();
        self.eval("if(window.__revealSidebarActive)window.__revealSidebarActive();");
    }

    pub(crate) fn sidebar_collapse_all(&mut self) {
        self.sidebar_expanded.clear();
        self.refresh_sidebar();
    }

    pub(crate) fn sidebar_refresh(&mut self) {
        self.sidebar_expanded.retain(|path| path.is_dir());
        if self
            .sidebar_root
            .as_ref()
            .is_some_and(|root| !root.is_dir())
        {
            self.sidebar_root = None;
        }
        self.refresh_sidebar();
    }

    pub(crate) fn sidebar_toggle_dir(&mut self, path: PathBuf) {
        let norm = normalize_path(path);
        if !self.sidebar_expanded.remove(&norm) && norm.is_dir() {
            self.sidebar_expanded.insert(norm);
        }
        self.refresh_sidebar();
    }

    pub(crate) fn sidebar_create_file(&mut self, dir: PathBuf, name: &str) {
        let dir_norm = normalize_path(dir);
        if !dir_norm.is_dir() {
            return;
        }
        let Ok(trimmed) = validate_entry_name(name) else {
            show_warning_dialog(
                self.strings.fs_op_failed_title,
                self.strings.input_invalid_name,
            );
            return;
        };
        let target = new_sidebar_file_path(&dir_norm, trimmed);
        if target.exists() {
            let display_name = target
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| trimmed.to_string());
            show_warning_dialog(
                self.strings.fs_op_failed_title,
                &self.strings.fs_exists_body.replace("{name}", &display_name),
            );
            return;
        }
        if let Err(error) = fs::write(&target, "") {
            show_warning_dialog(self.strings.fs_op_failed_title, &error.to_string());
            return;
        }
        self.sidebar_expanded.insert(dir_norm);
        self.open_checked_paths(vec![target], true);
        self.refresh_sidebar();
    }

    pub(crate) fn sidebar_create_dir(&mut self, dir: PathBuf, name: &str) {
        let dir_norm = normalize_path(dir);
        if !dir_norm.is_dir() {
            return;
        }
        let Ok(trimmed) = validate_entry_name(name) else {
            show_warning_dialog(
                self.strings.fs_op_failed_title,
                self.strings.input_invalid_name,
            );
            return;
        };
        let target = dir_norm.join(trimmed);
        if target.exists() {
            show_warning_dialog(
                self.strings.fs_op_failed_title,
                &self.strings.fs_exists_body.replace("{name}", trimmed),
            );
            return;
        }
        if let Err(error) = fs::create_dir(&target) {
            show_warning_dialog(self.strings.fs_op_failed_title, &error.to_string());
            return;
        }
        self.sidebar_expanded.insert(dir_norm);
        self.sidebar_expanded.insert(normalize_path(target));
        self.refresh_sidebar();
    }

    pub(crate) fn sidebar_rename(&mut self, path: PathBuf, new_name: &str) {
        let Ok(trimmed) = validate_entry_name(new_name) else {
            show_warning_dialog(
                self.strings.fs_op_failed_title,
                self.strings.input_invalid_name,
            );
            return;
        };
        if !path.exists() {
            self.refresh_sidebar();
            return;
        }
        let Some(parent) = path.parent() else {
            return;
        };
        let target = parent.join(trimmed);
        if target == path {
            return;
        }
        let old_norm = normalize_path(path.clone());
        let same_case_change = target.exists() && normalize_path(target.clone()) == old_norm;
        if target.exists() && !same_case_change {
            show_warning_dialog(
                self.strings.fs_op_failed_title,
                &self.strings.fs_exists_body.replace("{name}", trimmed),
            );
            return;
        }
        if let Err(error) = fs::rename(&path, &target) {
            show_warning_dialog(self.strings.fs_op_failed_title, &error.to_string());
            return;
        }
        let new_norm = normalize_path(target.clone());
        let active_affected = self
            .session
            .active()
            .is_some_and(|tab| tab.path == old_norm || tab.path.starts_with(&old_norm));
        let tabs_changed = self.session.rename_path(&path, &target);
        self.sidebar_expanded = self
            .sidebar_expanded
            .drain()
            .map(|entry| {
                if entry == old_norm {
                    new_norm.clone()
                } else if let Ok(rel) = entry.strip_prefix(&old_norm) {
                    new_norm.join(rel)
                } else {
                    entry
                }
            })
            .collect();
        if let Some(root) = self.sidebar_root.take() {
            self.sidebar_root = Some(if root == old_norm {
                new_norm
            } else if let Ok(rel) = root.strip_prefix(&old_norm) {
                new_norm.join(rel)
            } else {
                root
            });
        }
        if tabs_changed {
            self.persist_session();
            self.refresh_tabs();
        }
        if active_affected {
            self.install_watcher();
        }
        self.refresh_sidebar();
    }

    pub(crate) fn sidebar_delete(&mut self, path: PathBuf) {
        if !path.exists() {
            self.refresh_sidebar();
            return;
        }
        let path_norm = normalize_path(path);
        if path_norm.parent().is_none()
            || self.effective_sidebar_root().as_ref() == Some(&path_norm)
        {
            return;
        }
        let name = path_norm
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| path_norm.to_string_lossy().to_string());
        if self.session.has_dirty_matching_path(&path_norm) {
            show_warning_dialog(
                self.strings.fs_delete_title,
                &self.strings.fs_delete_dirty_body.replace("{name}", &name),
            );
            return;
        }
        let prompt = if cfg!(target_os = "windows") {
            self.strings.fs_delete_recycle_body.replace("{name}", &name)
        } else {
            self.strings.fs_delete_perm_body.replace("{name}", &name)
        };
        let confirmed = rfd::MessageDialog::new()
            .set_level(rfd::MessageLevel::Warning)
            .set_title(self.strings.fs_delete_title)
            .set_description(prompt)
            .set_buttons(rfd::MessageButtons::YesNo)
            .show();
        if !matches!(confirmed, rfd::MessageDialogResult::Yes) {
            return;
        }
        if let Err(error) = move_to_trash(&path_norm) {
            show_warning_dialog(self.strings.fs_op_failed_title, &error.to_string());
            return;
        }
        self.sidebar_expanded
            .retain(|entry| entry != &path_norm && !entry.starts_with(&path_norm));
        let (closed, active_closed) = self.session.close_matching_path(&path_norm);
        if active_closed {
            self.show_active();
        } else {
            if closed {
                self.persist_session();
                self.refresh_tabs();
            }
            self.refresh_sidebar();
        }
        if closed {
            self.check_wait_tabs_closed();
        }
    }
}
