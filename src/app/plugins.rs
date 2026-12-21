// 插件管理与市场交互：本地导入、市场拉取/安装、权限校验、安全 HTML 消毒与受控导出
use super::App;
use crate::escape::escape_js;
use crate::platform::reveal_in_file_manager;
use crate::plugins::installer::{
    download_and_install_market_plugin, fetch_registries, install_from_local_dir,
    install_from_local_zip, MarketCache, MarketPluginEntry, RegistrySource,
};
use crate::plugins::manifest::PluginPermission;
use crate::sanitize::sanitize_plugin_html;
use crate::window::show_warning_dialog;
use crate::UserEvent;
use std::fs;

impl App {
    pub(crate) fn push_plugins(&self) {
        let state = self.plugins.borrow().to_frontend_json();
        let market = self.plugins.borrow().market_to_frontend_json();
        self.eval(&format!(
            "if(window.__setPlugins)window.__setPlugins({state});if(window.__setPluginMarket)window.__setPluginMarket({market});"
        ));
    }

    pub(crate) fn on_plugins_changed(&mut self) {
        let new_preview_exts = self.plugins.borrow().preview_extensions();
        let gained: std::collections::HashSet<String> = new_preview_exts
            .difference(&self.plugin_preview_exts)
            .cloned()
            .collect();
        if !gained.is_empty() {
            // 新安装或重新启用格式预览插件时，把对应后缀的非脏标签立刻切回预览态
            self.plugins
                .borrow()
                .apply_preview_default(&mut self.session, Some(&gained));
        }
        self.plugin_preview_exts = new_preview_exts;
        self.push_plugins();
        self.refresh_sidebar();
        if self.session.active().is_some() {
            self.render_active();
        }
    }

    fn notify_plugins_changed(&self) {
        let _ = self.proxy.send_event(UserEvent::PluginsChanged);
    }

    fn push_plugin_toast(&self, msg: &str, is_error: bool) {
        self.eval(&format!(
            "if(window.__onPluginNotice)window.__onPluginNotice('{}',{});",
            escape_js(msg),
            is_error
        ));
    }

    pub(crate) fn plugin_toggle(&mut self, id: &str, enable: bool, approve_permissions: bool) {
        let res = self
            .plugins
            .borrow_mut()
            .toggle_plugin(id, enable, approve_permissions);
        match res {
            Ok(()) => self.notify_plugins_changed(),
            Err(error) => self.push_plugin_toast(&error, true),
        }
    }

    pub(crate) fn plugin_set_setting(&mut self, id: &str, key: &str, value: serde_json::Value) {
        let res = self.plugins.borrow_mut().set_plugin_setting(id, key, value);
        match res {
            Ok(()) => self.notify_plugins_changed(),
            Err(error) => self.push_plugin_toast(&error, true),
        }
    }

    pub(crate) fn plugin_set_theme(&mut self, theme_ref: Option<String>) {
        self.plugins.borrow_mut().set_active_theme(theme_ref);
        self.notify_plugins_changed();
    }

    pub(crate) fn plugin_reload_all(&mut self) {
        self.plugins.borrow_mut().reload_all();
        self.notify_plugins_changed();
    }

    pub(crate) fn plugin_uninstall(&mut self, id: &str) {
        let res = self.plugins.borrow_mut().uninstall_plugin(id);
        match res {
            Ok(()) => self.notify_plugins_changed(),
            Err(error) => self.push_plugin_toast(&error, true),
        }
    }

    pub(crate) fn plugin_open_dir(&self) {
        let dir = self.plugins.borrow().plugins_root().to_path_buf();
        let _ = fs::create_dir_all(&dir);
        reveal_in_file_manager(&dir);
    }

    pub(crate) fn plugin_install_local(&mut self, mode: &str) {
        let plugins_root = self.plugins.borrow().plugins_root().to_path_buf();
        let res = match mode {
            "zip" => {
                let Some(path) = rfd::FileDialog::new()
                    .add_filter("Plugin Package (*.zip)", &["zip"])
                    .pick_file()
                else {
                    return;
                };
                install_from_local_zip(&path, &plugins_root)
                    .map(|(manifest, _dir, sha)| (manifest, sha, None))
            }
            "dir" | "link" => {
                let Some(dir) = rfd::FileDialog::new().pick_folder() else {
                    return;
                };
                install_from_local_dir(&dir, mode == "link", &plugins_root)
                    .map(|(manifest, _dir, link)| (manifest, String::new(), link))
            }
            _ => return,
        };

        match res {
            Ok((manifest, sha256, link_path)) => {
                let name = manifest.name.clone();
                let needs_confirm = !manifest.permissions.is_empty();
                // 本地导入的带特权权限插件默认先暂停，待用户在已安装列表里查看并确认权限后启用
                let reg = self.plugins.borrow_mut().register_installed(
                    manifest,
                    "local".to_string(),
                    sha256,
                    link_path,
                    !needs_confirm,
                );
                match reg {
                    Ok(()) => {
                        self.notify_plugins_changed();
                        let msg = if needs_confirm {
                            format!("已导入「{name}」，请在已安装插件中确认权限后启用")
                        } else {
                            format!("已安装并启用插件「{name}」")
                        };
                        self.push_plugin_toast(&msg, false);
                    }
                    Err(error) => self.push_plugin_toast(&error, true),
                }
            }
            Err(error) => show_warning_dialog("无法导入插件", &error),
        }
    }

    pub(crate) fn plugin_registry_fetch(&self, force: bool) {
        let (registries, cache_path) = {
            let mgr = self.plugins.borrow();
            (mgr.store.registries.clone(), mgr.cache_path().to_path_buf())
        };
        let use_mirror = self.settings.update_mirror;
        let proxy = self.proxy.clone();
        let window_id = self.window.id();
        std::thread::spawn(move || {
            let cache = fetch_registries(&registries, use_mirror, &cache_path, force);
            let _ = proxy.send_event(UserEvent::ForWindow(
                window_id,
                Box::new(UserEvent::PluginMarketFetched(cache)),
            ));
        });
    }

    pub(crate) fn on_plugin_market_fetched(&mut self, cache: MarketCache) {
        self.plugins.borrow_mut().market_cache = Some(cache);
        let market = self.plugins.borrow().market_to_frontend_json();
        self.eval(&format!(
            "if(window.__setPluginMarket)window.__setPluginMarket({market});"
        ));
    }

    pub(crate) fn plugin_registry_save(&mut self, json: &str) {
        let registries: Vec<RegistrySource> = match serde_json::from_str(json) {
            Ok(list) => list,
            Err(error) => {
                self.push_plugin_toast(&format!("市场源配置格式错误：{error}"), true);
                return;
            }
        };
        match self.plugins.borrow_mut().save_registries(registries) {
            Ok(()) => {
                self.notify_plugins_changed();
                self.plugin_registry_fetch(true);
            }
            Err(error) => self.push_plugin_toast(&error, true),
        }
    }

    pub(crate) fn plugin_install_market(&mut self, payload: &str) {
        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct InstallReq {
            id: String,
            #[serde(default)]
            approve_permissions: bool,
        }
        let Ok(req) = serde_json::from_str::<InstallReq>(payload) else {
            return;
        };
        let entry: Option<MarketPluginEntry> = self
            .plugins
            .borrow()
            .market_cache
            .as_ref()
            .and_then(|cache| cache.plugins.iter().find(|p| p.id == req.id).cloned());
        let Some(entry) = entry else {
            self.push_plugin_toast("未在当前市场索引中找到该插件，请先刷新市场", true);
            return;
        };
        let plugins_root = self.plugins.borrow().plugins_root().to_path_buf();
        let use_mirror = self.settings.update_mirror;
        let proxy = self.proxy.clone();
        let window_id = self.window.id();
        let id = entry.id.clone();
        let source = entry.source_id.clone();
        let approve = req.approve_permissions;

        self.eval(&format!(
            "if(window.__onPluginInstallState)window.__onPluginInstallState('{}','installing','');",
            escape_js(&id)
        ));

        std::thread::spawn(move || {
            let event = match download_and_install_market_plugin(&entry, use_mirror, &plugins_root)
            {
                Ok((manifest, _dir, sha256)) => UserEvent::PluginMarketInstalled {
                    id,
                    source,
                    sha256,
                    manifest,
                    approve_permissions: approve,
                },
                Err(error) => UserEvent::PluginInstallFailed { id, error },
            };
            let _ = proxy.send_event(UserEvent::ForWindow(window_id, Box::new(event)));
        });
    }

    pub(crate) fn on_plugin_market_installed(
        &mut self,
        id: String,
        source: String,
        sha256: String,
        manifest: crate::plugins::manifest::PluginManifest,
        approve_permissions: bool,
    ) {
        let name = manifest.name.clone();
        match self.plugins.borrow_mut().register_installed(
            manifest,
            source,
            sha256,
            None,
            approve_permissions,
        ) {
            Ok(()) => {
                self.notify_plugins_changed();
                self.eval(&format!(
                    "if(window.__onPluginInstallState)window.__onPluginInstallState('{}','done','');",
                    escape_js(&id)
                ));
                self.push_plugin_toast(&format!("已安装插件「{name}」"), false);
            }
            Err(error) => self.on_plugin_install_failed(id, error),
        }
    }

    pub(crate) fn on_plugin_install_failed(&self, id: String, error: String) {
        self.eval(&format!(
            "if(window.__onPluginInstallState)window.__onPluginInstallState('{}','failed','{}');",
            escape_js(&id),
            escape_js(&error)
        ));
        self.push_plugin_toast(&error, true);
    }

    /// 供 Worker 沙箱渲染出的 HTML 经权威 sanitize.rs 白名单消毒后回传页面
    pub(crate) fn plugin_sanitize_html(&self, req_id: &str, raw_html: &str) {
        let safe = sanitize_plugin_html(raw_html);
        self.eval(&format!(
            "if(window.__onPluginSanitized)window.__onPluginSanitized('{}','{}');",
            escape_js(req_id),
            escape_js(&safe)
        ));
    }

    /// Level 2 能力桥接：受控导出文件（必须已批准 export:file 权限且经 rfd 保存框由用户选路径）
    pub(crate) fn plugin_export_file(&self, plugin_id: &str, suggested_name: &str, content: &str) {
        if !self
            .plugins
            .borrow()
            .has_permission(plugin_id, PluginPermission::ExportFile)
        {
            self.push_plugin_toast("插件未获得 export:file 权限，已拦截导出", true);
            return;
        }
        let file_name = if suggested_name.trim().is_empty() {
            "export.txt"
        } else {
            suggested_name.trim()
        };
        let mut dialog = rfd::FileDialog::new().set_file_name(file_name);
        if let Some(dir) = self.session.active().and_then(|tab| tab.path.parent()) {
            dialog = dialog.set_directory(dir);
        }
        let Some(target) = dialog.save_file() else {
            return;
        };
        if let Err(error) = fs::write(&target, content.as_bytes()) {
            show_warning_dialog("插件导出失败", &error.to_string());
        } else {
            self.push_plugin_toast("已导出文件", false);
        }
    }

    /// 打开本地文档后跳转到指定锚点（支持 Markdown 标题与异步渲染的插件定义锚点）
    pub(crate) fn jump_to_anchor(&self, anchor: &str) {
        let trimmed = anchor.trim().trim_start_matches('#');
        if trimmed.is_empty() {
            return;
        }
        self.eval(&format!(
            "if(window.__jumpToAnchor)window.__jumpToAnchor('{}');",
            escape_js(trimmed)
        ));
    }

    /// 沙箱插件跨文件引用跳转：由宿主限定在工作区目录树内解析，插件本身无读盘权限
    pub(crate) fn plugin_open_ref(&mut self, payload: &str) {
        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct OpenRefReq {
            kind: String,
            target: String,
            #[serde(default)]
            imports: Vec<String>,
            #[serde(default)]
            anchor: Option<String>,
        }
        let Ok(req) = serde_json::from_str::<OpenRefReq>(payload) else {
            return;
        };
        let Some(active_path) = self.session.active().map(|tab| tab.path.clone()) else {
            return;
        };
        let sidebar_root = self.sidebar_root.as_deref();
        match req.kind.as_str() {
            "file" => {
                if let Some(target_path) = crate::plugins::resolver::resolve_workspace_file(
                    &active_path,
                    sidebar_root,
                    &req.target,
                ) {
                    self.open_checked_paths(vec![target_path], false);
                    if let Some(anchor) = req.anchor.as_deref() {
                        self.jump_to_anchor(anchor);
                    }
                } else {
                    self.push_plugin_toast(
                        &format!("未在当前工作区找到导入文件：{}", req.target),
                        true,
                    );
                }
            }
            "symbol" => {
                if let Some((target_path, anchor)) =
                    crate::plugins::resolver::resolve_workspace_symbol(
                        &active_path,
                        sidebar_root,
                        &req.target,
                        &req.imports,
                        req.anchor.as_deref(),
                    )
                {
                    let same_file = target_path == active_path;
                    if !same_file {
                        self.open_checked_paths(vec![target_path], false);
                    }
                    self.jump_to_anchor(&anchor);
                } else {
                    self.push_plugin_toast(
                        &format!("未在工作区找到类型定义：{}", req.target),
                        true,
                    );
                }
            }
            _ => {}
        }
    }
}
