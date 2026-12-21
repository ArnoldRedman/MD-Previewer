// 事件分发：IPC 消息路由、系统事件处理、更新下载与 Finder 动作
use super::App;
use crate::escape::escape_js;
use crate::finder::{create_finder_file, open_terminal};
use crate::ipc::{parse_finder_action, parse_ipc_message, FinderAction, IpcMessage, TabAction};
use crate::markdown::md_to_html;
use crate::paths::{is_supported_document, local_document_target_from_url};
use crate::platform::reveal_in_file_manager;
// 只有带发布包的平台会调用更新下载
#[cfg(any(target_os = "windows", target_os = "linux"))]
use crate::updater;
use crate::window::show_warning_dialog;
use crate::UserEvent;
#[cfg(any(target_os = "windows", target_os = "linux"))]
use std::fs;
use tao::event_loop::ControlFlow;

impl App {
    pub(crate) fn handle_ipc(&mut self, message: IpcMessage, control_flow: &mut ControlFlow) {
        match message {
            IpcMessage::NewFile => self.new_file(),
            IpcMessage::OpenFile => self.open_file(),
            IpcMessage::OpenRecent(index) => {
                let path = self.recent.borrow().get(index).cloned();
                let Some(path) = path else {
                    return;
                };
                if path.exists() {
                    self.open_paths(vec![path], false);
                } else if self.recent.borrow_mut().forget(&path) {
                    self.on_recent_changed();
                }
            }
            IpcMessage::OpenDoc(path) => {
                if path.is_file() && is_supported_document(&path) {
                    self.open_checked_paths(vec![path], false);
                } else if self.recent.borrow_mut().forget(&path) {
                    // 侧栏里点到已经不存在的历史条目，顺手把它从最近列表剔掉
                    self.on_recent_changed();
                }
            }
            IpcMessage::ForgetRecent(path) => {
                if self.recent.borrow_mut().forget(&path) {
                    self.on_recent_changed();
                }
            }
            IpcMessage::ClearRecent => {
                if self.recent.borrow_mut().clear() {
                    self.on_recent_changed();
                }
            }
            IpcMessage::RevealPath(path) => {
                if path.exists() {
                    reveal_in_file_manager(&path);
                } else if self.recent.borrow_mut().forget(&path) {
                    // 历史条目对应的文件已经不在了，定位不到就直接从列表剔掉
                    self.on_recent_changed();
                }
            }
            IpcMessage::OpenLocalLink(url) => {
                if let Some((path, fragment)) = local_document_target_from_url(&url) {
                    self.open_checked_paths(vec![path], false);
                    if let Some(anchor) = fragment {
                        self.jump_to_anchor(&anchor);
                    }
                }
            }
            IpcMessage::TabAction {
                action,
                id,
                content,
            } => {
                if let Some(content) = content {
                    if !self.save_active_content(&content) {
                        return;
                    }
                }
                match action {
                    TabAction::Activate => self.activate_tab(id),
                    TabAction::Close => self.close_tab(id),
                    TabAction::CloseOthers => self.close_others(id),
                    TabAction::CloseLeft => self.close_left(id),
                    TabAction::CloseRight => self.close_right(id),
                    TabAction::CloseAll => self.close_all(),
                    TabAction::TogglePin => self.toggle_pin(id),
                }
            }
            IpcMessage::SetSetting { key, value } => {
                // 只有取值真的变了才落盘和重绘，重复点同一项不做事
                if self.settings.apply(&key, &value) {
                    self.on_settings_changed();
                }
            }
            IpcMessage::LocateTab(id) => self.locate_tab(id),
            IpcMessage::RevealTab(id) => self.reveal_tab(id),
            IpcMessage::RenderPreview(content) => self.render_preview(&content),
            IpcMessage::RenderReleaseNotes(markdown) => {
                // 发布说明不属于任何标签页，不走 document_to_html，也不解析本地图片路径
                self.eval(&format!(
                    "if(window.__setUpdateNotes)window.__setUpdateNotes('{}');",
                    escape_js(&md_to_html(&markdown))
                ));
            }
            IpcMessage::ConvertEncoding { encoding, content } => {
                self.convert_encoding(encoding, &content)
            }
            IpcMessage::SaveAs(content) => self.save_as(&content),
            IpcMessage::ExportHtml(html) => self.export_html(&html),
            IpcMessage::ExportImage(png_b64) => self.export_image(&png_b64),
            IpcMessage::Save(content) => {
                if self.save_active_content(&content) && self.pending_window_close {
                    self.exit(control_flow);
                }
            }
            IpcMessage::SaveSkipped => {
                if self.pending_window_close {
                    self.exit(control_flow);
                }
            }
            IpcMessage::DirtyChanged(dirty) => {
                if self.session.set_active_dirty(dirty) {
                    self.refresh_tabs();
                }
            }
            // 页面手动切换预览/编辑：记在当前标签上，切回来时恢复到同一个模式
            IpcMessage::EditMode(edit_mode) => {
                if let Some(tab) = self.session.active_mut() {
                    tab.edit_mode = edit_mode;
                }
            }
            IpcMessage::ExternalChangeResolved { dirty } => self.on_external_change_resolved(dirty),
            IpcMessage::ExternalChangeDiscard => self.on_external_change_discard(),
            IpcMessage::ReopenClosedTab => self.reopen_closed_tab(),
            IpcMessage::RenderMarkdownAnyway => self.render_active_as_markdown(),
            IpcMessage::ReadingProgress { tab_id, progress } => {
                self.on_reading_progress(tab_id, progress)
            }
            IpcMessage::ReadingZoom { tab_id, zoom } => self.on_reading_zoom(tab_id, zoom),
            IpcMessage::RememberPosition {
                remember,
                progress,
                zoom,
            } => self.set_remember_position(remember, progress, zoom),
            IpcMessage::ToggleBookmark {
                block_index,
                excerpt,
            } => self.toggle_doc_bookmark(block_index, &excerpt),
            IpcMessage::RemoveBookmark(id) => self.remove_doc_bookmark(&id),
            IpcMessage::Print => {
                if let Err(error) = self.webview.print() {
                    eprintln!("Could not print: {error}");
                }
            }
            IpcMessage::Ready => self.on_ready(control_flow),
            IpcMessage::Refresh => self.refresh_active(),
            IpcMessage::SetEncoding(encoding) => self.set_encoding(encoding),
            IpcMessage::SelfUpdate(download_url) => self.start_self_update(download_url),
            IpcMessage::LogError(msg) => {
                crate::logger::write_log("JS_ERROR", &msg);
            }
            IpcMessage::OpenLog => self.open_log(),
            IpcMessage::ClearLog => self.clear_log(),
            IpcMessage::SidebarUp => self.sidebar_up(),
            IpcMessage::SidebarOpenFolder => self.sidebar_open_folder(),
            IpcMessage::SidebarLocateActive => self.sidebar_locate_active(),
            IpcMessage::SidebarCollapseAll => self.sidebar_collapse_all(),
            IpcMessage::SidebarRefresh => self.sidebar_refresh(),
            IpcMessage::SidebarToggleDir(path) => self.sidebar_toggle_dir(path),
            IpcMessage::SidebarCreateFile { dir, name } => self.sidebar_create_file(dir, &name),
            IpcMessage::SidebarCreateDir { dir, name } => self.sidebar_create_dir(dir, &name),
            IpcMessage::SidebarRename { path, new_name } => self.sidebar_rename(path, &new_name),
            IpcMessage::SidebarDelete(path) => self.sidebar_delete(path),
            IpcMessage::QuickOpenList => self.push_quick_open(),
            IpcMessage::PluginList => self.push_plugins(),
            IpcMessage::PluginToggle {
                id,
                enable,
                approve_permissions,
            } => self.plugin_toggle(&id, enable, approve_permissions),
            IpcMessage::PluginSetSetting { id, key, value } => {
                self.plugin_set_setting(&id, &key, value)
            }
            IpcMessage::PluginSetTheme(theme_ref) => self.plugin_set_theme(theme_ref),
            IpcMessage::PluginInstallLocal(mode) => self.plugin_install_local(&mode),
            IpcMessage::PluginReloadAll => self.plugin_reload_all(),
            IpcMessage::PluginUninstall(id) => self.plugin_uninstall(&id),
            IpcMessage::PluginOpenDir => self.plugin_open_dir(),
            IpcMessage::PluginRegistryFetch { force } => self.plugin_registry_fetch(force),
            IpcMessage::PluginRegistrySave(json) => self.plugin_registry_save(&json),
            IpcMessage::PluginInstallMarket(json) => self.plugin_install_market(&json),
            IpcMessage::PluginSanitizeHtml { req_id, html } => {
                self.plugin_sanitize_html(&req_id, &html)
            }
            IpcMessage::PluginExportFile {
                plugin_id,
                suggested_name,
                content,
            } => self.plugin_export_file(&plugin_id, &suggested_name, &content),
            IpcMessage::PluginOpenRef(json) => self.plugin_open_ref(&json),
        }
    }

    pub(crate) fn open_log(&self) {
        crate::logger::reveal_log();
    }

    pub(crate) fn clear_log(&self) {
        crate::logger::clear_log();
    }

    /// 在后台线程下载当前平台的更新包并把进度推给页面；没有发布包的平台只打开下载页
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    pub(crate) fn start_self_update(&mut self, download_url: String) {
        if self.update_downloading {
            return;
        }
        // 镜像开关在 Rust 这边拼：页面只上报真实 GitHub 地址，白名单校验始终对着原始来源
        let download_url = if self.settings.update_mirror {
            updater::mirror_url(&download_url)
        } else {
            download_url
        };
        self.update_downloading = true;
        let proxy = self.proxy.clone();
        let window_id = self.window.id();
        std::thread::spawn(move || {
            let result = updater::download_update(&download_url, |downloaded, total| {
                let _ = proxy.send_event(UserEvent::ForWindow(
                    window_id,
                    Box::new(UserEvent::UpdateProgress { downloaded, total }),
                ));
            });
            let event = match result {
                Ok(path) => UserEvent::UpdateDownloaded(path),
                Err(error) => UserEvent::UpdateFailed(error),
            };
            let _ = proxy.send_event(UserEvent::ForWindow(window_id, Box::new(event)));
        });
    }

    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    pub(crate) fn start_self_update(&mut self, download_url: String) {
        if let Err(error) = open::that(&download_url) {
            eprintln!("Could not open {download_url}: {error}");
        }
    }

    pub(crate) fn handle_user_event(&mut self, event: UserEvent, control_flow: &mut ControlFlow) {
        match event {
            UserEvent::ForWindow(..)
            | UserEvent::PersistSessions
            | UserEvent::OpenWindow(..)
            | UserEvent::PluginsChanged => {}
            UserEvent::PluginMarketFetched(cache) => self.on_plugin_market_fetched(cache),
            UserEvent::PluginMarketInstalled {
                id,
                source,
                sha256,
                manifest,
                approve_permissions,
            } => self.on_plugin_market_installed(id, source, sha256, manifest, approve_permissions),
            UserEvent::PluginInstallFailed { id, error } => {
                self.on_plugin_install_failed(id, error)
            }
            UserEvent::UpdateProgress { downloaded, total } => {
                let total = total.map_or("null".to_string(), |total| total.to_string());
                self.eval(&format!(
                    "if(window.__setUpdateProgress)window.__setUpdateProgress({downloaded},{total});"
                ));
            }
            UserEvent::UpdateDownloaded(path) => {
                self.update_downloading = false;
                #[cfg(any(target_os = "windows", target_os = "linux"))]
                match updater::launch_installer(&path) {
                    Ok(()) => {
                        // 接手脚本已在等本进程退出；走正常关窗流程，未保存的编辑会先写回
                        self.eval(
                            "if(window.__setUpdateInstalling)window.__setUpdateInstalling();",
                        );
                        self.request_close(control_flow);
                    }
                    Err(error) => {
                        let _ = fs::remove_file(&path);
                        self.eval(&format!(
                            "if(window.__setUpdateFailed)window.__setUpdateFailed('{}');",
                            escape_js(&error)
                        ));
                    }
                }
                #[cfg(not(any(target_os = "windows", target_os = "linux")))]
                let _ = path;
            }
            UserEvent::UpdateFailed(error) => {
                self.update_downloading = false;
                eprintln!("[update error] {error}");
                self.eval(&format!(
                    "if(window.__setUpdateFailed)window.__setUpdateFailed('{}');",
                    escape_js(&error)
                ));
            }
            UserEvent::Ipc(body) => {
                if let Some(message) = parse_ipc_message(&body) {
                    self.handle_ipc(message, control_flow);
                }
            }
            UserEvent::NewFile => self.new_file(),
            UserEvent::OpenFile => self.open_file(),
            UserEvent::OpenPaths(paths, edit_on_open) => self.open_paths(paths, edit_on_open),
            UserEvent::CloseActiveTab => {
                if self.session.active_id.is_some() {
                    self.eval(
                        "if(window.__mdPreviewerCloseActiveTab)window.__mdPreviewerCloseActiveTab();",
                    );
                } else {
                    self.exit(control_flow);
                }
            }
            UserEvent::FileChanged(path) => self.on_file_changed(path),
            UserEvent::ToggleEdit => {
                self.eval("if(window.__mdPreviewerToggleEdit)window.__mdPreviewerToggleEdit();");
            }
            UserEvent::ShowFind => {
                self.eval("if(window.__mdPreviewerShowFind)window.__mdPreviewerShowFind();");
            }
            UserEvent::Print => {
                if let Err(error) = self.webview.print() {
                    eprintln!("Could not print: {error}");
                }
            }
            UserEvent::SetTheme(choice) => {
                // macOS 菜单和设置面板走同一条落盘与应用路径
                if self.settings.apply("theme", choice.as_str()) {
                    self.on_settings_changed();
                }
            }
            UserEvent::OpenUrl(url) => {
                if let Err(error) = open::that(url) {
                    eprintln!("Could not open {url}: {error}");
                }
            }
            UserEvent::Quit => self.request_close(control_flow),
        }
    }

    // macOS: Finder file opens and embedded Finder Sync actions arrive here.
    pub(crate) fn handle_opened_urls(&mut self, urls: Vec<url::Url>) {
        let mut paths = Vec::new();
        for url in urls {
            if let Ok(path) = url.to_file_path() {
                if is_supported_document(&path) {
                    paths.push(path);
                }
                continue;
            }
            let Some(action) = parse_finder_action(url.as_str()) else {
                continue;
            };
            match action {
                FinderAction::Create { folder, kind } => match create_finder_file(&folder, &kind) {
                    Ok(path) if kind == "md" => self.open_paths(vec![path], true),
                    Ok(_) => {}
                    Err(error) => show_warning_dialog("Could Not Create File", &error.to_string()),
                },
                FinderAction::Terminal { folder } => {
                    if !open_terminal(&folder) {
                        show_warning_dialog("Could Not Open Terminal", &folder.to_string_lossy());
                    }
                }
            }
        }
        if !paths.is_empty() {
            self.open_checked_paths(paths, false);
        }
    }
}
