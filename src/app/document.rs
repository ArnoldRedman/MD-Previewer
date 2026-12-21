// 文档生命周期：渲染、保存、另存为、编码转换、外部冲突与阅读位置书签
use super::{document_picker, update_author_doc, App};
use crate::document::{
    confirm_lossy_conversion, confirm_overwrite, document_to_html, encode_document,
    read_document_with_encoding, save_as_target_path, save_document_text,
    should_protect_external_change, write_document_bytes,
};
use crate::escape::escape_js;
use crate::finder::normalize_new_markdown_path;
use crate::markdown::base64_decode;
use crate::paths::{path_extension_lower, MARKDOWN_EXTENSIONS, TEXT_EXTENSIONS};
use crate::sidebar::missing_preview_html;
use crate::window::show_warning_dialog;
use std::fs;
use std::path::{Path, PathBuf};

impl App {
    pub(crate) fn render_active(&mut self) {
        self.render_active_content(None);
    }

    // 转移正文来自源页面，不重读磁盘覆盖未保存内容
    pub(crate) fn render_active_content(&mut self, content: Option<String>) {
        let Some(active) = self.session.active().cloned() else {
            self.eval("if(window.__setActiveFileMeta)window.__setActiveFileMeta('','','');");
            self.push_empty_preview();
            update_author_doc(&self.webview, "");
            self.refresh_tabs();
            self.refresh_sidebar();
            self.refresh_remember_position();
            self.refresh_doc_bookmarks();
            return;
        };

        let document = match content {
            Some(raw) => Ok((
                raw,
                active
                    .encoding
                    .clone()
                    .unwrap_or_else(|| "UTF-8".to_string()),
            )),
            None => read_document_with_encoding(&active.path, active.encoding.as_deref())
                .map(|(raw, encoding)| (raw, encoding.to_string())),
        };
        match document {
            Ok((raw, resolved_encoding)) => {
                if let Some(tab) = self.session.get_mut(active.id) {
                    tab.missing = false;
                    if tab.encoding.is_none() {
                        tab.encoding = Some(resolved_encoding.to_string());
                    }
                }
                if !self.temp_files.contains(&active.path) {
                    self.recent.borrow_mut().remember(&active.path);
                }
                let (html, flags, base_href, degraded) =
                    document_to_html(&active.path, &raw, active.force_markdown);
                self.enhance_flags = flags;
                // 没记住阅读位置的文件传 null，页面留在开头（换文档时 Rust 已经先归零）
                let restore = match self.reading.borrow().get(&active.path) {
                    Some(progress) => progress.to_string(),
                    None => "null".to_string(),
                };
                // 书签里的缩放同样按路径取；没有记录的传 null，页面退回全局缩放
                let zoom = match self.reading.borrow().zoom(&active.path) {
                    Some(zoom) => zoom.to_string(),
                    None => "null".to_string(),
                };
                let active_path_str = active.path.to_string_lossy();
                let active_name = active
                    .path
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| active_path_str.to_string());
                let active_ext = path_extension_lower(&active.path).unwrap_or_default();
                self.eval(&format!(
                    "if(window.__setActiveFileMeta)window.__setActiveFileMeta('{}','{}','{}');if(window.__setContent)window.__setContent('{}', '{}', '{}', {}, {}, {}, {}, {});if(window.__setEncoding)window.__setEncoding('{}');",
                    escape_js(&active_path_str),
                    escape_js(&active_name),
                    escape_js(&active_ext),
                    escape_js(&html),
                    escape_js(&raw),
                    escape_js(&base_href.unwrap_or_default()),
                    flags.math,
                    flags.mermaid,
                    restore,
                    degraded,
                    zoom,
                    escape_js(&resolved_encoding)
                ));
                self.push_author_doc(&active.path, &raw);
                self.bootstrap_enhancers(flags);
                // 预览/编辑按标签自己记住的模式恢复：非 Markdown 默认编辑、Markdown 默认预览，
                // 用户手动切过就按他选的来，所以同一个窗口里切标签也能各归各位
                if active.edit_mode {
                    self.eval("if(window.__mdPreviewerEnterEdit)window.__mdPreviewerEnterEdit();");
                } else {
                    self.eval("if(window.__mdPreviewerExitEdit)window.__mdPreviewerExitEdit();");
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                if let Some(tab) = self.session.get_mut(active.id) {
                    tab.missing = true;
                }
                if active.dirty {
                    show_warning_dialog(
                        self.strings.missing_title,
                        "The file disappeared while it still has unsaved edits. The editor content has been kept.",
                    );
                } else {
                    let html = missing_preview_html(active.id, &active.path, &self.strings);
                    self.eval(&format!(
                        "if(window.__setMissing)window.__setMissing('{}');",
                        escape_js(&html)
                    ));
                }
            }
            Err(error) => {
                show_warning_dialog(self.strings.cannot_read, &error.to_string());
            }
        }

        self.refresh_tabs();
        self.refresh_sidebar();
        self.refresh_remember_position();
        self.refresh_doc_bookmarks();
    }

    /// 提示条上的"仍按 Markdown 渲染"：这个标签之后都按 Markdown 渲染（可能较慢）
    pub(super) fn render_active_as_markdown(&mut self) {
        let Some(id) = self.session.active_id else {
            return;
        };
        if let Some(tab) = self.session.tabs.iter_mut().find(|tab| tab.id == id) {
            tab.force_markdown = true;
        }
        self.render_active();
    }

    pub(crate) fn render_preview(&mut self, content: &str) {
        let Some(path) = self.session.active().map(|tab| tab.path.clone()) else {
            return;
        };
        // 同上：编辑中的实时预览也按这个标签选定的渲染方式
        let force_markdown = self.session.active().is_some_and(|tab| tab.force_markdown);
        let (html, flags, _, _) = document_to_html(&path, content, force_markdown);
        // 编辑中首次输入公式或 Mermaid 时，按需补注入前端增强资产
        self.bootstrap_enhancers(flags);
        self.eval(&format!(
            "if(window.__setLivePreview)window.__setLivePreview('{}', {}, {});",
            escape_js(&html),
            flags.math,
            flags.mermaid
        ));
    }

    /// 把页面正文按活动标签的编码写回磁盘；成功后刷新预览并清脏标记，失败弹窗并取消待关窗
    pub(crate) fn save_active_content(&mut self, content: &str) -> bool {
        let Some((path, encoding)) = self
            .session
            .active()
            .map(|tab| (tab.path.clone(), tab.encoding.clone()))
        else {
            return false;
        };
        match save_document_text(&self.last_self_write, &path, content, encoding.as_deref()) {
            Ok(()) => {
                self.on_file_saved(path);
                true
            }
            Err(error) => {
                crate::logger::write_log(
                    "ERROR",
                    &format!("Could not save {}: {error}", path.display()),
                );
                self.pending_window_close = false;
                show_warning_dialog("Could Not Save", &format!("{}: {error}", path.display()));
                false
            }
        }
    }

    // 自己的保存只刷新预览，编辑框和光标保持不动
    pub(crate) fn on_file_saved(&mut self, path: PathBuf) {
        if self.warned_external_change.as_ref() == Some(&path) {
            self.warned_external_change = None;
        }
        let active_matches =
            self.session.active().map(|tab| tab.path.as_path()) == Some(path.as_path());
        self.session.mark_saved(&path);
        if active_matches {
            let encoding = self.session.active().and_then(|tab| tab.encoding.clone());
            match read_document_with_encoding(&path, encoding.as_deref()) {
                Ok((raw, _)) => {
                    // 渲染方式跟着标签的选择走：超大 Markdown 默认纯文本，用户选了就一直按 Markdown
                    let force_markdown =
                        self.session.active().is_some_and(|tab| tab.force_markdown);
                    let (html, flags, _, _) = document_to_html(&path, &raw, force_markdown);
                    self.enhance_flags = flags;
                    self.eval(&format!(
                        "if(window.__setPreview)window.__setPreview('{}', {}, {});if(window.__markSaved)window.__markSaved('{}');",
                        escape_js(&html),
                        flags.math,
                        flags.mermaid,
                        escape_js(&raw)
                    ));
                    self.push_author_doc(&path, &raw);
                    self.bootstrap_enhancers(flags);
                }
                Err(error) => {
                    crate::logger::write_log(
                        "ERROR",
                        &format!("Cannot read {}: {error}", path.display()),
                    );
                    show_warning_dialog(
                        self.strings.cannot_read,
                        &format!("{}: {error}", path.display()),
                    );
                }
            }
        }
        self.persist_session();
        self.refresh_tabs();
    }

    pub(crate) fn on_file_changed(&mut self, path: PathBuf) {
        if self.session.active().map(|tab| tab.path.as_path()) != Some(path.as_path()) {
            return;
        }
        self.pending_external_change = Some(path);
        self.eval(
            "if(window.__mdPreviewerResolveExternalChange)window.__mdPreviewerResolveExternalChange();",
        );
    }

    pub(crate) fn on_external_change_resolved(&mut self, webview_dirty: bool) {
        let Some(path) = self.pending_external_change.take() else {
            return;
        };
        if self.session.active().map(|tab| tab.path.as_path()) != Some(path.as_path()) {
            return;
        }
        if should_protect_external_change(webview_dirty, self.session.active_is_dirty()) {
            self.session.set_active_dirty(true);
            self.eval("if(window.__mdPreviewerPauseAutosave)window.__mdPreviewerPauseAutosave();if(window.__showExternalConflictNotice)window.__showExternalConflictNotice(true);");
            self.refresh_tabs();
            self.warned_external_change = Some(path);
            return;
        }
        self.render_active();
        self.persist_session();
    }

    /// 用户在页内外部冲突条点击「加载磁盘版本」：放弃未保存内容并按磁盘重绘
    pub(crate) fn on_external_change_discard(&mut self) {
        let Some(path) = self.session.active().map(|tab| tab.path.clone()) else {
            return;
        };
        if self.warned_external_change.as_ref() == Some(&path) {
            self.warned_external_change = None;
        }
        self.session.mark_saved(&path);
        self.eval("if(window.__markSaved)window.__markSaved();");
        self.render_active();
        self.persist_session();
    }

    // 页面切换编码前会先保存脏内容；若保存失败标签仍是脏的，此时重读磁盘会丢掉编辑，直接忽略
    pub(crate) fn set_encoding(&mut self, encoding: String) {
        if self.session.active_is_dirty() {
            return;
        }
        let Some(tab) = self.session.active_mut() else {
            return;
        };
        tab.encoding = Some(encoding);
        self.render_active();
        self.persist_session();
    }

    pub(crate) fn refresh_active(&mut self) {
        if self.session.active_is_dirty() {
            return;
        }
        self.render_active();
    }

    pub(crate) fn convert_encoding(&mut self, encoding: String, content: &str) {
        let Some(path) = self.session.active().map(|tab| tab.path.clone()) else {
            return;
        };
        let encoded = match encode_document(content, &encoding) {
            Ok(encoded) => encoded,
            Err(message) => {
                show_warning_dialog(self.strings.convert_failed_title, &message);
                return;
            }
        };
        if !confirm_lossy_conversion(&self.strings, &encoding, encoded.lossy_chars) {
            return;
        }
        if let Err(error) = write_document_bytes(&self.last_self_write, &path, encoded.bytes) {
            show_warning_dialog(
                self.strings.convert_failed_title,
                &format!("{}: {error}", path.display()),
            );
            return;
        }
        if let Some(tab) = self.session.active_mut() {
            tab.encoding = Some(encoding);
        }
        self.session.mark_saved(&path);
        self.persist_session();
        // 先清前端脏标记，再按新编码从磁盘重读，编辑器才会显示磁盘实际内容（有损时可见 ?）
        self.eval("if(window.__markSaved)window.__markSaved();");
        self.render_active();
    }

    pub(crate) fn save_as(&mut self, content: &str) {
        let Some((id, current_path, encoding)) = self
            .session
            .active()
            .map(|tab| (tab.id, tab.path.clone(), tab.encoding.clone()))
        else {
            return;
        };
        let mut dialog = rfd::FileDialog::new()
            .set_title(self.strings.save_as_dialog_title)
            .add_filter("Markdown", MARKDOWN_EXTENSIONS)
            .add_filter("Text", TEXT_EXTENSIONS)
            .add_filter("All Files", &["*"]);
        if let Some(dir) = current_path
            .parent()
            .filter(|dir| !dir.as_os_str().is_empty())
        {
            dialog = dialog.set_directory(dir);
        }
        if let Some(name) = current_path.file_name().and_then(|name| name.to_str()) {
            dialog = dialog.set_file_name(name);
        }
        let Some(target) = dialog.save_file() else {
            return;
        };
        let target = save_as_target_path(target, &current_path);
        if self.session.is_open_in_other_tab(id, &target) {
            show_warning_dialog(
                self.strings.save_as_failed_title,
                self.strings.save_as_already_open,
            );
            return;
        }
        let encoding = encoding.unwrap_or_else(|| "UTF-8".to_string());
        let encoded = match encode_document(content, &encoding) {
            Ok(encoded) => encoded,
            Err(message) => {
                show_warning_dialog(self.strings.save_as_failed_title, &message);
                return;
            }
        };
        if !confirm_lossy_conversion(&self.strings, &encoding, encoded.lossy_chars) {
            return;
        }
        if let Err(error) = write_document_bytes(&self.last_self_write, &target, encoded.bytes) {
            show_warning_dialog(
                self.strings.save_as_failed_title,
                &format!("{}: {error}", target.display()),
            );
            return;
        }
        // 目标已排除其他标签占用，relocate 只会因标签不存在而失败；
        // relocate 会清掉编码，另存为刚按这个编码写过盘，必须设回去
        if self.session.relocate(id, target.clone()) {
            if let Some(tab) = self.session.get_mut(id) {
                tab.encoding = Some(encoding);
                tab.dirty = false;
                tab.missing = false;
            }
        }
        self.eval("if(window.__markSaved)window.__markSaved();");
        self.show_active();
    }

    pub(crate) fn new_file(&mut self) {
        if self.session.active_is_dirty() {
            self.eval("if(window.__mdPreviewerNewFile)window.__mdPreviewerNewFile();");
            return;
        }
        let current_dir = self
            .session
            .active()
            .and_then(|tab| tab.path.parent().map(Path::to_path_buf));
        let mut dialog = rfd::FileDialog::new()
            .add_filter("Markdown", MARKDOWN_EXTENSIONS)
            .set_file_name(self.strings.new_filename);
        if let Some(current_dir) = current_dir {
            dialog = dialog.set_directory(current_dir);
        }
        let Some(chosen) = dialog.save_file() else {
            return;
        };
        let path = normalize_new_markdown_path(chosen.clone());
        // 系统对话框只对用户输入的文件名做过覆盖确认；补上 .md 后撞到别的文件时必须再问一次
        if path != chosen && path.exists() && !confirm_overwrite(&self.strings, &path) {
            return;
        }
        match fs::write(&path, "") {
            Ok(()) => self.open_paths(vec![path], true),
            Err(error) => show_warning_dialog("Could Not Create File", &error.to_string()),
        }
    }

    pub(crate) fn open_file(&mut self) {
        if self.session.active_is_dirty() {
            self.eval("if(window.__mdPreviewerOpenFile)window.__mdPreviewerOpenFile();");
            return;
        }
        if let Some(paths) = document_picker().pick_files() {
            self.open_paths(paths, false);
        }
    }

    /// 页面上报的阅读位置：记在真正滚动过的那个标签上，不是"消息到的时候活动的标签"
    pub(super) fn on_reading_progress(&mut self, tab_id: u64, progress: f64) {
        let Some(path) = self
            .session
            .tabs
            .iter()
            .find(|tab| tab.id == tab_id)
            .map(|tab| tab.path.clone())
        else {
            return;
        };
        // 只有已记住的文件留在内存里，别的文件重开时从开头开始
        if self.reading.borrow().remember(&path) {
            self.reading.borrow_mut().set(&path, progress);
        }
    }

    /// 页面上报的缩放：只有已记住的文件单独记缩放，别的文件共用页面的全局默认值
    pub(super) fn on_reading_zoom(&mut self, tab_id: u64, zoom: f64) {
        let Some(path) = self
            .session
            .tabs
            .iter()
            .find(|tab| tab.id == tab_id)
            .map(|tab| tab.path.clone())
        else {
            return;
        };
        self.reading.borrow_mut().set_zoom(&path, zoom);
    }

    /// 点书签：记住当前文件的阅读位置和缩放，或取消记住并删掉记录
    pub(super) fn set_remember_position(
        &mut self,
        remember: bool,
        progress: f64,
        zoom: Option<f64>,
    ) {
        let Some(path) = self.session.active().map(|tab| tab.path.clone()) else {
            return;
        };
        if remember {
            // 先落位置再落缩放：缩放只跟在已记住的位置上
            self.reading.borrow_mut().set(&path, progress);
            if let Some(zoom) = zoom {
                self.reading.borrow_mut().set_zoom(&path, zoom);
            }
        } else {
            self.reading.borrow_mut().remove(&path);
        }
        self.save_reading();
        self.refresh_remember_position();
    }

    /// 书签按钮反映的是当前文件的状态，所以每次换文档都要重新推一遍
    pub(super) fn refresh_remember_position(&self) {
        let remembered = self
            .session
            .active()
            .is_some_and(|tab| self.reading.borrow().remember(&tab.path));
        self.eval(&format!(
            "if(window.__setRememberPosition)window.__setRememberPosition({remembered});"
        ));
    }

    pub(super) fn toggle_doc_bookmark(&mut self, block_index: usize, excerpt: &str) {
        let Some(path) = self.session.active().map(|tab| tab.path.clone()) else {
            return;
        };
        self.reading
            .borrow_mut()
            .toggle_bookmark(&path, block_index, excerpt);
        self.save_reading();
        self.refresh_doc_bookmarks();
    }

    pub(super) fn remove_doc_bookmark(&mut self, id: &str) {
        let Some(path) = self.session.active().map(|tab| tab.path.clone()) else {
            return;
        };
        if self.reading.borrow_mut().remove_bookmark(&path, id) {
            self.save_reading();
            self.refresh_doc_bookmarks();
        }
    }

    pub(super) fn refresh_doc_bookmarks(&self) {
        let json = match self.session.active() {
            Some(tab) => serde_json::to_string(self.reading.borrow().bookmarks(&tab.path))
                .unwrap_or_else(|_| "[]".to_string()),
            None => "[]".to_string(),
        };
        self.eval(&format!(
            "if(window.__setBookmarks)window.__setBookmarks({json});"
        ));
    }

    pub(crate) fn export_html(&self, html: &str) {
        let mut dialog = rfd::FileDialog::new()
            .set_title(self.strings.export_html_dialog_title)
            .add_filter("HTML", &["html", "htm"]);
        let active_path = self.session.active().map(|tab| tab.path.clone());
        if let Some(dir) = active_path
            .as_deref()
            .and_then(Path::parent)
            .filter(|dir| !dir.as_os_str().is_empty())
        {
            dialog = dialog.set_directory(dir);
        }
        let stem = active_path
            .as_deref()
            .and_then(Path::file_stem)
            .and_then(|s| s.to_str())
            .filter(|s| !s.is_empty())
            .unwrap_or("document");
        dialog = dialog.set_file_name(format!("{stem}.html"));
        let Some(mut target) = dialog.save_file() else {
            return;
        };
        if target.extension().is_none() {
            target.set_extension("html");
        }
        if let Err(error) = fs::write(&target, html.as_bytes()) {
            show_warning_dialog(
                self.strings.export_failed_title,
                &format!("{}: {error}", target.display()),
            );
            return;
        }
        self.eval(&format!(
            "if(window.__showToast)window.__showToast('{}');",
            escape_js(self.strings.export_html_done)
        ));
    }

    pub(crate) fn export_image(&self, base64_png: &str) {
        let Some(bytes) = base64_decode(base64_png) else {
            show_warning_dialog(
                self.strings.export_failed_title,
                self.strings.export_image_failed,
            );
            return;
        };
        const PNG_MAGIC: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
        if !bytes.starts_with(PNG_MAGIC) {
            show_warning_dialog(
                self.strings.export_failed_title,
                self.strings.export_image_failed,
            );
            return;
        }
        let mut dialog = rfd::FileDialog::new()
            .set_title(self.strings.export_image_dialog_title)
            .add_filter("PNG Image", &["png"]);
        let active_path = self.session.active().map(|tab| tab.path.clone());
        if let Some(dir) = active_path
            .as_deref()
            .and_then(Path::parent)
            .filter(|dir| !dir.as_os_str().is_empty())
        {
            dialog = dialog.set_directory(dir);
        }
        let stem = active_path
            .as_deref()
            .and_then(Path::file_stem)
            .and_then(|s| s.to_str())
            .filter(|s| !s.is_empty())
            .unwrap_or("document");
        dialog = dialog.set_file_name(format!("{stem}.png"));
        let Some(mut target) = dialog.save_file() else {
            return;
        };
        if target.extension().is_none() {
            target.set_extension("png");
        }
        if let Err(error) = fs::write(&target, &bytes) {
            show_warning_dialog(
                self.strings.export_failed_title,
                &format!("{}: {error}", target.display()),
            );
            return;
        }
        self.eval(&format!(
            "if(window.__showToast)window.__showToast('{}');",
            escape_js(self.strings.export_image_done)
        ));
    }
}
