// 标签页管理：打开、激活、关闭、固定、定位与重开已关闭标签
use super::{document_picker, App};
use crate::paths::is_supported_document;
use crate::platform::reveal_in_file_manager;
use crate::window::show_warning_dialog;
use crate::UserEvent;
use std::path::PathBuf;

pub(crate) fn should_exit_after_wait_tabs(had_wait_tabs: bool, remaining_wait_tabs: usize) -> bool {
    had_wait_tabs && remaining_wait_tabs == 0
}

impl App {
    pub(crate) fn open_paths(&mut self, paths: Vec<PathBuf>, edit_on_open: bool) {
        let paths = paths
            .into_iter()
            .filter(|path| is_supported_document(path))
            .collect::<Vec<_>>();
        self.open_checked_paths(paths, edit_on_open);
    }

    /// 调用方已确认路径可打开时直接走这里，避免再嗅探一次文件内容
    pub(crate) fn open_checked_paths(&mut self, paths: Vec<PathBuf>, edit_on_open: bool) {
        self.window.set_minimized(false);
        self.window.set_visible(true);
        self.window.set_focus();
        if paths.is_empty() {
            return;
        }
        let previous_active = self.session.active_id;
        // 活动标签有未保存内容时，新文件在后台打开，不打断正在进行的编辑
        let keep_active = self.session.active_is_dirty();
        for path in paths {
            let prefers_preview = !edit_on_open && self.plugins.borrow().prefers_preview_for(&path);
            let tab_id = self.session.open(path, edit_on_open);
            // 已启用格式插件声明默认预览视图时，打开该后缀默认进入预览态
            if prefers_preview {
                if let Some(tab) = self.session.get_mut(tab_id) {
                    tab.edit_mode = false;
                }
            }
        }
        if keep_active {
            if let Some(id) = previous_active {
                self.session.activate(id);
            }
            self.persist_session();
            self.refresh_tabs();
            return;
        }
        self.show_active();
    }

    pub(crate) fn activate_tab(&mut self, id: u64) {
        if !self.session.activate(id) {
            return;
        }
        // 单标签模式下脏标签会被暂时保留，切换成功说明它已经回写磁盘，这时收敛回只剩当前一个
        if self.session.single_tab {
            self.session.collapse_to_active();
        }
        self.show_active();
    }

    pub(super) fn check_wait_tabs_closed(&mut self) {
        if self.wait_tabs.is_empty() {
            return;
        }
        self.wait_tabs
            .retain(|id| self.session.tabs.iter().any(|tab| tab.id == *id));
        if should_exit_after_wait_tabs(true, self.wait_tabs.len()) {
            let _ = self.proxy.send_event(UserEvent::ForWindow(
                self.window.id(),
                Box::new(UserEvent::Quit),
            ));
        }
    }

    pub(crate) fn close_tab(&mut self, id: u64) {
        let was_active = self.session.active_id == Some(id);
        if !self.session.close(id) {
            return;
        }
        if was_active {
            self.show_active();
        } else {
            self.persist_session();
            self.refresh_tabs();
        }
        self.check_wait_tabs_closed();
    }

    pub(crate) fn close_others(&mut self, id: u64) {
        let was_active = self.session.active_id == Some(id);
        if !self.session.close_others(id) {
            return;
        }
        if was_active {
            self.persist_session();
            self.refresh_tabs();
        } else {
            self.show_active();
        }
        self.check_wait_tabs_closed();
    }

    pub(super) fn finish_batch_close(&mut self, changed: bool, old_active: Option<u64>) {
        if self.session.active_id != old_active {
            self.show_active();
        } else if changed {
            self.persist_session();
            self.refresh_tabs();
        }
        self.check_wait_tabs_closed();
    }

    pub(crate) fn close_left(&mut self, id: u64) {
        let old_active = self.session.active_id;
        let changed = self.session.close_left(id);
        self.finish_batch_close(changed, old_active);
    }

    pub(crate) fn close_right(&mut self, id: u64) {
        let old_active = self.session.active_id;
        let changed = self.session.close_right(id);
        self.finish_batch_close(changed, old_active);
    }

    pub(crate) fn close_all(&mut self) {
        let old_active = self.session.active_id;
        let changed = self.session.close_all();
        self.finish_batch_close(changed, old_active);
    }

    pub(crate) fn toggle_pin(&mut self, id: u64) {
        if self.session.toggle_pin(id) {
            self.persist_session();
            self.refresh_tabs();
        }
    }

    pub(crate) fn locate_tab(&mut self, id: u64) {
        let Some(path) = document_picker().pick_file() else {
            return;
        };
        if self.session.relocate(id, path) && self.session.activate(id) {
            self.show_active();
        } else {
            show_warning_dialog("Already Open", "That file is already open in another tab.");
        }
    }

    pub(crate) fn reveal_tab(&self, id: u64) {
        if let Some(tab) = self.session.tabs.iter().find(|tab| tab.id == id) {
            reveal_in_file_manager(&tab.path);
        }
    }

    /// Ctrl+Shift+T：从最近关闭的标签栈里找回最近一个仍存在的文件
    pub(crate) fn reopen_closed_tab(&mut self) {
        while let Some(path) = self.session.pop_closed_tab() {
            if path.is_file() {
                self.open_checked_paths(vec![path], false);
                return;
            }
        }
    }
}
