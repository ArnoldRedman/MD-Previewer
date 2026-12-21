// 插件管理器：持久化 plugins.json、扫描本地插件、管理两级权限确认与多窗口前端快照
pub(crate) mod installer;
pub(crate) mod manifest;
pub(crate) mod resolver;

use crate::paths::path_extension_lower;
use crate::plugins::installer::{
    default_registries, load_market_cache, validate_https_url, validate_plugin_dir_contents,
    MarketCache, RegistrySource, OFFICIAL_REGISTRY_ID,
};
use crate::plugins::manifest::{
    is_valid_plugin_id, sanitize_plugin_css, PluginDefaultView, PluginManifest, PluginPermission,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct InstalledPluginRecord {
    pub(crate) enabled: bool,
    #[serde(default = "default_source")]
    pub(crate) source: String,
    #[serde(default)]
    pub(crate) installed_version: String,
    #[serde(default)]
    pub(crate) sha256: String,
    #[serde(default)]
    pub(crate) approved_permissions: Vec<PluginPermission>,
    /// 升级后新增且尚未经用户确认的权限；非空时插件会被自动暂停
    #[serde(default)]
    pub(crate) pending_permissions: Vec<PluginPermission>,
    #[serde(default)]
    pub(crate) local_link_path: Option<PathBuf>,
    #[serde(default)]
    pub(crate) settings: BTreeMap<String, serde_json::Value>,
}

fn default_source() -> String {
    "local".to_string()
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PluginsStore {
    #[serde(default = "default_store_version")]
    pub(crate) version: u32,
    #[serde(default)]
    pub(crate) active_theme: Option<String>,
    #[serde(default = "default_registries")]
    pub(crate) registries: Vec<RegistrySource>,
    #[serde(default)]
    pub(crate) installed: BTreeMap<String, InstalledPluginRecord>,
}

fn default_store_version() -> u32 {
    1
}

impl Default for PluginsStore {
    fn default() -> Self {
        Self {
            version: 1,
            active_theme: None,
            registries: default_registries(),
            installed: BTreeMap::new(),
        }
    }
}

#[derive(Clone, Debug)]
pub(crate) struct LoadedPlugin {
    pub(crate) manifest: PluginManifest,
    pub(crate) record: InstalledPluginRecord,
    pub(crate) dir: PathBuf,
    pub(crate) script_source: Option<String>,
    pub(crate) style_source: Option<String>,
    pub(crate) readme: Option<String>,
    pub(crate) error: Option<String>,
}

pub(crate) struct PluginManager {
    store_path: PathBuf,
    plugins_root: PathBuf,
    cache_path: PathBuf,
    pub(crate) store: PluginsStore,
    pub(crate) loaded: Vec<LoadedPlugin>,
    pub(crate) market_cache: Option<MarketCache>,
}

impl PluginManager {
    pub(crate) fn load(store_path: PathBuf, plugins_root: PathBuf, cache_path: PathBuf) -> Self {
        let mut store = fs::read_to_string(&store_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<PluginsStore>(&raw).ok())
            .unwrap_or_default();
        ensure_official_registry(&mut store.registries);
        let market_cache = load_market_cache(&cache_path);
        let mut manager = Self {
            store_path,
            plugins_root,
            cache_path,
            store,
            loaded: Vec::new(),
            market_cache,
        };
        manager.reload_all();
        manager
    }

    pub(crate) fn plugins_root(&self) -> &Path {
        &self.plugins_root
    }

    pub(crate) fn cache_path(&self) -> &Path {
        &self.cache_path
    }

    pub(crate) fn save(&self) {
        if let Some(parent) = self.store_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(json) = serde_json::to_string_pretty(&self.store) {
            let _ = fs::write(&self.store_path, json);
        }
    }

    /// 扫描磁盘插件目录与本地链接目录，校验权限升级并重建已加载列表
    pub(crate) fn reload_all(&mut self) {
        let mut candidates: BTreeMap<String, PathBuf> = BTreeMap::new();

        if let Ok(entries) = fs::read_dir(&self.plugins_root) {
            for entry in entries.filter_map(Result::ok) {
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with('.') || !is_valid_plugin_id(&name) {
                    continue;
                }
                candidates.insert(name, path);
            }
        }

        for (id, rec) in &self.store.installed {
            if let Some(link) = &rec.local_link_path {
                if link.is_dir() {
                    candidates.insert(id.clone(), link.clone());
                }
            }
        }

        let mut loaded = Vec::new();
        let mut store_dirty = false;

        for (dir_id, dir) in candidates {
            match validate_plugin_dir_contents(&dir) {
                Ok(manifest) => {
                    if manifest.id != dir_id
                        && self
                            .store
                            .installed
                            .get(&dir_id)
                            .and_then(|r| r.local_link_path.as_ref())
                            .is_none()
                    {
                        continue;
                    }
                    let id = manifest.id.clone();
                    let record = self.store.installed.entry(id.clone()).or_insert_with(|| {
                        store_dirty = true;
                        // 手工放进 plugins/ 目录的沙箱插件默认启用；带特权权限的插件默认暂停等待用户确认
                        let auto_enable = manifest.permissions.is_empty();
                        InstalledPluginRecord {
                            enabled: auto_enable,
                            source: "local".to_string(),
                            installed_version: manifest.version.clone(),
                            sha256: String::new(),
                            approved_permissions: Vec::new(),
                            pending_permissions: manifest.permissions.clone(),
                            local_link_path: None,
                            settings: default_settings_map(&manifest),
                        }
                    });

                    // 补齐新增的配置默认值，保留用户已有配置
                    for field in &manifest.settings_schema {
                        if !record.settings.contains_key(&field.key) {
                            record
                                .settings
                                .insert(field.key.clone(), field.default.clone());
                            store_dirty = true;
                        }
                    }

                    // 升级后若插件声明了未批准的新权限，强制暂停并记录待确认权限
                    let unapproved: Vec<PluginPermission> = manifest
                        .permissions
                        .iter()
                        .copied()
                        .filter(|perm| !record.approved_permissions.contains(perm))
                        .collect();
                    if record.pending_permissions != unapproved {
                        record.pending_permissions = unapproved.clone();
                        store_dirty = true;
                    }
                    if !unapproved.is_empty() && record.enabled {
                        record.enabled = false;
                        store_dirty = true;
                    }
                    if record.installed_version != manifest.version {
                        record.installed_version = manifest.version.clone();
                        store_dirty = true;
                    }

                    let script_source = manifest
                        .entry
                        .as_deref()
                        .and_then(|rel| fs::read_to_string(dir.join(rel)).ok());
                    let style_source = manifest
                        .style
                        .as_deref()
                        .and_then(|rel| fs::read_to_string(dir.join(rel)).ok())
                        .and_then(|raw| sanitize_plugin_css(&raw).ok());
                    let readme = fs::read_to_string(dir.join("README.md"))
                        .ok()
                        .map(|text| text.chars().take(16_000).collect());

                    loaded.push(LoadedPlugin {
                        manifest,
                        record: record.clone(),
                        dir,
                        script_source,
                        style_source,
                        readme,
                        error: None,
                    });
                }
                Err(error) => {
                    if let Some(record) = self.store.installed.get(&dir_id) {
                        let fallback = PluginManifest {
                            schema_version: 1,
                            id: dir_id.clone(),
                            name: dir_id.clone(),
                            version: record.installed_version.clone(),
                            min_app_version: "1.9.0".to_string(),
                            author: String::new(),
                            description: String::new(),
                            category: manifest::PluginCategory::Format,
                            tier: manifest::PluginTier::Sandbox,
                            permissions: Vec::new(),
                            entry: None,
                            style: None,
                            contributes: Default::default(),
                            settings_schema: Vec::new(),
                        };
                        loaded.push(LoadedPlugin {
                            manifest: fallback,
                            record: record.clone(),
                            dir,
                            script_source: None,
                            style_source: None,
                            readme: None,
                            error: Some(error),
                        });
                    }
                }
            }
        }

        // 若已激活的插件主题所属插件已卸载或禁用，自动回退默认主题
        if let Some(active) = self.store.active_theme.clone() {
            let valid = loaded.iter().any(|plugin| {
                plugin.record.enabled
                    && plugin.error.is_none()
                    && plugin
                        .manifest
                        .contributes
                        .themes
                        .iter()
                        .any(|t| format!("{}:{}", plugin.manifest.id, t.id) == active)
            });
            if !valid {
                self.store.active_theme = None;
                store_dirty = true;
            }
        }

        self.loaded = loaded;
        if store_dirty {
            self.save();
        }
    }

    pub(crate) fn listed_extensions(&self) -> HashSet<String> {
        let mut exts = HashSet::new();
        for plugin in &self.loaded {
            if !plugin.record.enabled || plugin.error.is_some() {
                continue;
            }
            for ext in &plugin.manifest.contributes.extensions {
                exts.insert(ext.clone());
            }
        }
        exts
    }

    pub(crate) fn preview_extensions(&self) -> HashSet<String> {
        let mut exts = HashSet::new();
        for plugin in &self.loaded {
            if plugin.record.enabled
                && plugin.error.is_none()
                && plugin.script_source.is_some()
                && plugin.manifest.contributes.default_view.unwrap_or_default()
                    == PluginDefaultView::Preview
            {
                for ext in &plugin.manifest.contributes.extensions {
                    exts.insert(ext.clone());
                }
            }
        }
        exts
    }

    pub(crate) fn prefers_preview_for(&self, path: &Path) -> bool {
        let Some(ext) = path_extension_lower(path) else {
            return false;
        };
        self.preview_extensions().contains(&ext)
    }

    /// 将符合插件默认预览视图的非脏标签切入预览态；传入 `only_exts` 时仅影响新获得预览插件的后缀
    pub(crate) fn apply_preview_default(
        &self,
        session: &mut crate::session::DocumentSession,
        only_exts: Option<&HashSet<String>>,
    ) {
        let preview_exts = self.preview_extensions();
        for tab in &mut session.tabs {
            if tab.dirty {
                continue;
            }
            let Some(ext) = path_extension_lower(&tab.path) else {
                continue;
            };
            let matched = match only_exts {
                Some(filter) => filter.contains(&ext) && preview_exts.contains(&ext),
                None => preview_exts.contains(&ext),
            };
            if matched {
                tab.edit_mode = false;
            }
        }
    }

    pub(crate) fn has_permission(&self, plugin_id: &str, perm: PluginPermission) -> bool {
        self.loaded.iter().any(|plugin| {
            plugin.manifest.id == plugin_id
                && plugin.record.enabled
                && plugin.error.is_none()
                && plugin.manifest.permissions.contains(&perm)
                && plugin.record.approved_permissions.contains(&perm)
        })
    }

    pub(crate) fn register_installed(
        &mut self,
        manifest: PluginManifest,
        source: String,
        sha256: String,
        local_link_path: Option<PathBuf>,
        approve_permissions: bool,
    ) -> Result<(), String> {
        let id = manifest.id.clone();
        let existing_settings = self
            .store
            .installed
            .get(&id)
            .map(|r| r.settings.clone())
            .unwrap_or_default();
        let mut settings = default_settings_map(&manifest);
        for (k, v) in existing_settings {
            settings.insert(k, v);
        }

        let prev_approved = self
            .store
            .installed
            .get(&id)
            .map(|r| r.approved_permissions.clone())
            .unwrap_or_default();
        let approved = if approve_permissions {
            manifest.permissions.clone()
        } else {
            prev_approved
        };
        let pending: Vec<PluginPermission> = manifest
            .permissions
            .iter()
            .copied()
            .filter(|perm| !approved.contains(perm))
            .collect();

        self.store.installed.insert(
            id,
            InstalledPluginRecord {
                enabled: pending.is_empty(),
                source,
                installed_version: manifest.version,
                sha256,
                approved_permissions: approved,
                pending_permissions: pending,
                local_link_path,
                settings,
            },
        );
        self.save();
        self.reload_all();
        Ok(())
    }

    pub(crate) fn toggle_plugin(
        &mut self,
        id: &str,
        enable: bool,
        approve_permissions: bool,
    ) -> Result<(), String> {
        let Some(plugin) = self.loaded.iter().find(|p| p.manifest.id == id).cloned() else {
            return Err(format!("未找到插件：{id}"));
        };
        if plugin.error.is_some() && enable {
            return Err(format!(
                "插件加载异常，无法启用：{}",
                plugin.error.unwrap_or_default()
            ));
        }
        let Some(record) = self.store.installed.get_mut(id) else {
            return Err(format!("未找到插件记录：{id}"));
        };
        if enable {
            if approve_permissions {
                record.approved_permissions = plugin.manifest.permissions.clone();
                record.pending_permissions.clear();
            } else if !record.pending_permissions.is_empty() {
                return Err("该插件声明了新权限，请确认权限后再启用".to_string());
            }
            record.enabled = true;
        } else {
            record.enabled = false;
        }
        self.save();
        self.reload_all();
        Ok(())
    }

    pub(crate) fn set_plugin_setting(
        &mut self,
        id: &str,
        key: &str,
        value: serde_json::Value,
    ) -> Result<(), String> {
        let Some(record) = self.store.installed.get_mut(id) else {
            return Err(format!("未找到插件：{id}"));
        };
        record.settings.insert(key.to_string(), value);
        self.save();
        self.reload_all();
        Ok(())
    }

    pub(crate) fn set_active_theme(&mut self, theme_ref: Option<String>) {
        self.store.active_theme = theme_ref.filter(|s| !s.trim().is_empty());
        self.save();
        self.reload_all();
    }

    pub(crate) fn uninstall_plugin(&mut self, id: &str) -> Result<(), String> {
        if !is_valid_plugin_id(id) {
            return Err(format!("非法插件 ID：{id}"));
        }
        let record = self.store.installed.remove(id);
        let is_linked = record
            .as_ref()
            .and_then(|r| r.local_link_path.as_ref())
            .is_some();
        // 仅删除复制到 plugins/<id> 的目录，绝不删除用户本地开发链接的原始文件夹
        if !is_linked {
            let dir = self.plugins_root.join(id);
            if dir.exists() {
                fs::remove_dir_all(&dir).map_err(|e| format!("卸载插件目录失败：{e}"))?;
            }
        }
        self.save();
        self.reload_all();
        Ok(())
    }

    pub(crate) fn save_registries(
        &mut self,
        registries: Vec<RegistrySource>,
    ) -> Result<(), String> {
        let mut cleaned = Vec::new();
        let mut seen_ids = HashSet::new();
        for mut src in registries {
            if src.id == OFFICIAL_REGISTRY_ID {
                src.builtin = true;
                src.url = installer::OFFICIAL_REGISTRY_URL.to_string();
            } else {
                if !is_valid_plugin_id(&src.id) {
                    return Err(format!("非法市场源 ID：{}", src.id));
                }
                src.builtin = false;
                src.url = validate_https_url(&src.url)?;
            }
            if src.name.trim().is_empty() {
                return Err("市场源名称不能为空".to_string());
            }
            if seen_ids.insert(src.id.clone()) {
                cleaned.push(src);
            }
        }
        ensure_official_registry(&mut cleaned);
        self.store.registries = cleaned;
        self.save();
        Ok(())
    }

    pub(crate) fn to_frontend_json(&self) -> String {
        let plugins = self
            .loaded
            .iter()
            .map(|plugin| {
                let active_runtime = plugin.record.enabled && plugin.error.is_none();
                serde_json::json!({
                    "id": plugin.manifest.id,
                    "name": plugin.manifest.name,
                    "version": plugin.manifest.version,
                    "minAppVersion": plugin.manifest.min_app_version,
                    "author": plugin.manifest.author,
                    "description": plugin.manifest.description,
                    "category": plugin.manifest.category,
                    "tier": plugin.manifest.tier,
                    "permissions": plugin.manifest.permissions,
                    "approvedPermissions": plugin.record.approved_permissions,
                    "pendingPermissions": plugin.record.pending_permissions,
                    "contributes": plugin.manifest.contributes,
                    "settingsSchema": plugin.manifest.settings_schema,
                    "settings": plugin.record.settings,
                    "enabled": plugin.record.enabled,
                    "source": plugin.record.source,
                    "linked": plugin.record.local_link_path.is_some(),
                    "dir": plugin.dir.to_string_lossy(),
                    "readme": plugin.readme,
                    "error": plugin.error,
                    "scriptSource": if active_runtime { plugin.script_source.as_deref() } else { None },
                    "styleSource": if active_runtime { plugin.style_source.as_deref() } else { None },
                })
            })
            .collect::<Vec<_>>();

        serde_json::json!({
            "appVersion": env!("CARGO_PKG_VERSION"),
            "activeTheme": self.store.active_theme,
            "registries": self.store.registries,
            "plugins": plugins,
        })
        .to_string()
    }

    pub(crate) fn market_to_frontend_json(&self) -> String {
        match &self.market_cache {
            Some(cache) => serde_json::to_string(cache).expect("market cache is serializable"),
            None => serde_json::json!({
                "fetchedAtUnix": 0,
                "sources": [],
                "plugins": [],
            })
            .to_string(),
        }
    }
}

fn ensure_official_registry(registries: &mut Vec<RegistrySource>) {
    if !registries.iter().any(|r| r.id == OFFICIAL_REGISTRY_ID) {
        registries.insert(0, default_registries().remove(0));
    }
}

fn default_settings_map(manifest: &PluginManifest) -> BTreeMap<String, serde_json::Value> {
    manifest
        .settings_schema
        .iter()
        .map(|field| (field.key.clone(), field.default.clone()))
        .collect()
}
