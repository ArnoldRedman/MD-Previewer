// 插件市场索引拉取、包下载、SHA256 校验、防 Zip Slip 解压与本地导入
use crate::plugins::manifest::{
    is_app_version_compatible, is_valid_plugin_id, normalize_extension,
    parse_and_validate_manifest, parse_semver, sanitize_plugin_css, PluginCategory, PluginManifest,
    PluginPermission, PluginTier, MAX_PLUGIN_SCRIPT_BYTES, MAX_PLUGIN_STYLE_BYTES,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{Cursor, Read};
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub(crate) const OFFICIAL_REGISTRY_ID: &str = "official";
pub(crate) const OFFICIAL_REGISTRY_NAME: &str = "MD Previewer 官方源";
pub(crate) const OFFICIAL_REGISTRY_URL: &str =
    "https://raw.githubusercontent.com/ArnoldRedman/md-preview-plugins/main/registry.json";

pub(crate) const MAX_ZIP_BYTES: usize = 10 * 1024 * 1024;
pub(crate) const MAX_EXTRACTED_BYTES: u64 = 10 * 1024 * 1024;
pub(crate) const MAX_EXTRACTED_FILES: usize = 100;
const MAX_REGISTRY_BYTES: u64 = 4 * 1024 * 1024;
const REGISTRY_CACHE_TTL_SECS: u64 = 30 * 60;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RegistrySource {
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) url: String,
    #[serde(default)]
    pub(crate) builtin: bool,
    #[serde(default = "default_true")]
    pub(crate) enabled: bool,
}

fn default_true() -> bool {
    true
}

pub(crate) fn default_registries() -> Vec<RegistrySource> {
    vec![RegistrySource {
        id: OFFICIAL_REGISTRY_ID.to_string(),
        name: OFFICIAL_REGISTRY_NAME.to_string(),
        url: OFFICIAL_REGISTRY_URL.to_string(),
        builtin: true,
        enabled: true,
    }]
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RawMarketPluginEntry {
    pub(crate) id: String,
    pub(crate) name: String,
    #[serde(default)]
    pub(crate) author: String,
    #[serde(default)]
    pub(crate) summary: String,
    #[serde(default)]
    pub(crate) category: PluginCategory,
    #[serde(default)]
    pub(crate) tags: Vec<String>,
    #[serde(default)]
    pub(crate) extensions: Vec<String>,
    pub(crate) tier: PluginTier,
    #[serde(default)]
    pub(crate) permissions: Vec<PluginPermission>,
    pub(crate) latest_version: String,
    #[serde(default = "default_min_app")]
    pub(crate) min_app_version: String,
    pub(crate) download_url: String,
    pub(crate) sha256: String,
    #[serde(default)]
    pub(crate) size_bytes: u64,
    #[serde(default)]
    pub(crate) homepage: Option<String>,
    #[serde(default)]
    pub(crate) readme_url: Option<String>,
}

fn default_min_app() -> String {
    "1.9.0".to_string()
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MarketRegistryFile {
    pub(crate) schema_version: u32,
    #[serde(default)]
    pub(crate) updated_at: String,
    #[serde(default)]
    pub(crate) plugins: Vec<RawMarketPluginEntry>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MarketPluginEntry {
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) author: String,
    pub(crate) summary: String,
    pub(crate) category: PluginCategory,
    pub(crate) tags: Vec<String>,
    pub(crate) extensions: Vec<String>,
    pub(crate) tier: PluginTier,
    pub(crate) permissions: Vec<PluginPermission>,
    pub(crate) latest_version: String,
    pub(crate) min_app_version: String,
    pub(crate) download_url: String,
    pub(crate) sha256: String,
    pub(crate) size_bytes: u64,
    pub(crate) homepage: Option<String>,
    pub(crate) readme_url: Option<String>,
    pub(crate) source_id: String,
    pub(crate) source_name: String,
    pub(crate) official: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MarketSourceStatus {
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) ok: bool,
    pub(crate) error: Option<String>,
    pub(crate) count: usize,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MarketCache {
    pub(crate) fetched_at_unix: u64,
    pub(crate) sources: Vec<MarketSourceStatus>,
    pub(crate) plugins: Vec<MarketPluginEntry>,
}

pub(crate) fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub(crate) fn validate_https_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    let parsed = url::Url::parse(trimmed).map_err(|e| format!("无效 URL：{e}"))?;
    if parsed.scheme() != "https" || parsed.host_str().is_none() {
        return Err(format!("市场地址和下载地址仅支持 HTTPS：{trimmed}"));
    }
    Ok(trimmed.to_string())
}

pub(crate) fn apply_mirror_if_github(url: &str, use_mirror: bool) -> String {
    if !use_mirror {
        return url.to_string();
    }
    if url.starts_with("https://github.com/")
        || url.starts_with("https://raw.githubusercontent.com/")
    {
        crate::updater::mirror_url(url)
    } else {
        url.to_string()
    }
}

pub(crate) fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    let mut out = String::with_capacity(digest.len() * 2);
    for b in digest {
        use std::fmt::Write;
        let _ = write!(&mut out, "{b:02x}");
    }
    out
}

fn is_valid_sha256_hex(raw: &str) -> bool {
    raw.len() == 64 && raw.bytes().all(|b| b.is_ascii_hexdigit())
}

pub(crate) fn parse_registry_json(
    raw: &str,
    source: &RegistrySource,
) -> Result<Vec<MarketPluginEntry>, String> {
    let file: MarketRegistryFile =
        serde_json::from_str(raw).map_err(|e| format!("索引 JSON 解析失败：{e}"))?;
    if file.schema_version != 1 {
        return Err(format!("不支持的索引版本：{}", file.schema_version));
    }
    let mut entries = Vec::new();
    for item in file.plugins {
        if !is_valid_plugin_id(&item.id)
            || item.name.trim().is_empty()
            || parse_semver(&item.latest_version).is_none()
            || parse_semver(&item.min_app_version).is_none()
            || validate_https_url(&item.download_url).is_err()
            || !is_valid_sha256_hex(&item.sha256)
        {
            continue;
        }
        if item.tier == PluginTier::Sandbox && !item.permissions.is_empty() {
            continue;
        }
        let exts = item
            .extensions
            .iter()
            .filter_map(|ext| normalize_extension(ext))
            .collect::<Vec<_>>();
        let mut perms = item.permissions;
        perms.sort();
        perms.dedup();
        entries.push(MarketPluginEntry {
            id: item.id,
            name: item.name,
            author: item.author,
            summary: item.summary,
            category: item.category,
            tags: item.tags,
            extensions: exts,
            tier: item.tier,
            permissions: perms,
            latest_version: item.latest_version,
            min_app_version: item.min_app_version,
            download_url: item.download_url,
            sha256: item.sha256.to_ascii_lowercase(),
            size_bytes: item.size_bytes,
            homepage: item.homepage.filter(|u| validate_https_url(u).is_ok()),
            readme_url: item.readme_url.filter(|u| validate_https_url(u).is_ok()),
            source_id: source.id.clone(),
            source_name: source.name.clone(),
            official: source.builtin,
        });
    }
    Ok(entries)
}

pub(crate) fn load_market_cache(cache_path: &Path) -> Option<MarketCache> {
    let raw = fs::read_to_string(cache_path).ok()?;
    serde_json::from_str(&raw).ok()
}

fn save_market_cache(cache_path: &Path, cache: &MarketCache) {
    if let Some(parent) = cache_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(cache) {
        let _ = fs::write(cache_path, json);
    }
}

fn http_get_bytes(url: &str, max_bytes: u64) -> Result<Vec<u8>, String> {
    let agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(15)))
        .build()
        .new_agent();
    let response = agent
        .get(url)
        .header(
            "User-Agent",
            concat!("MD-Previewer/", env!("CARGO_PKG_VERSION")),
        )
        .call()
        .map_err(|e| format!("网络请求失败：{e}"))?;
    let mut buf = Vec::new();
    response
        .into_body()
        .into_reader()
        .take(max_bytes + 1)
        .read_to_end(&mut buf)
        .map_err(|e| format!("读取响应失败：{e}"))?;
    if buf.len() as u64 > max_bytes {
        return Err(format!("响应体积超过上限（{} 字节）", max_bytes));
    }
    Ok(buf)
}

/// 按需拉取所有已启用市场源；官方源同 ID 优先，第三方源不得静默覆盖官方插件
pub(crate) fn fetch_registries(
    registries: &[RegistrySource],
    use_mirror: bool,
    cache_path: &Path,
    force_network: bool,
) -> MarketCache {
    if !force_network {
        if let Some(cached) = load_market_cache(cache_path) {
            if now_unix_secs().saturating_sub(cached.fetched_at_unix) < REGISTRY_CACHE_TTL_SECS {
                return cached;
            }
        }
    }

    let mut ordered = registries
        .iter()
        .filter(|src| src.enabled)
        .cloned()
        .collect::<Vec<_>>();
    // 官方内置源排在最前，确保同 ID 去重时官方源始终胜出
    ordered.sort_by_key(|src| !src.builtin);

    let mut sources = Vec::new();
    let mut plugins = Vec::new();
    let mut seen_ids: HashMap<String, bool> = HashMap::new();
    let mut any_ok = false;

    for source in ordered {
        let checked_url = match validate_https_url(&source.url) {
            Ok(url) => url,
            Err(error) => {
                sources.push(MarketSourceStatus {
                    id: source.id,
                    name: source.name,
                    ok: false,
                    error: Some(error),
                    count: 0,
                });
                continue;
            }
        };
        let fetch_url = apply_mirror_if_github(&checked_url, use_mirror);
        match http_get_bytes(&fetch_url, MAX_REGISTRY_BYTES)
            .and_then(|bytes| String::from_utf8(bytes).map_err(|e| format!("索引非 UTF-8：{e}")))
            .and_then(|text| parse_registry_json(&text, &source))
        {
            Ok(items) => {
                any_ok = true;
                let mut added = 0usize;
                for item in items {
                    if seen_ids.contains_key(&item.id) {
                        continue;
                    }
                    seen_ids.insert(item.id.clone(), item.official);
                    plugins.push(item);
                    added += 1;
                }
                sources.push(MarketSourceStatus {
                    id: source.id,
                    name: source.name,
                    ok: true,
                    error: None,
                    count: added,
                });
            }
            Err(error) => {
                sources.push(MarketSourceStatus {
                    id: source.id,
                    name: source.name,
                    ok: false,
                    error: Some(error),
                    count: 0,
                });
            }
        }
    }

    if !any_ok {
        if let Some(mut cached) = load_market_cache(cache_path) {
            cached.sources = sources;
            return cached;
        }
    }

    let cache = MarketCache {
        fetched_at_unix: now_unix_secs(),
        sources,
        plugins,
    };
    if any_ok {
        save_market_cache(cache_path, &cache);
    }
    cache
}

fn validate_zip_entry_rel_path(name: &str) -> Result<PathBuf, String> {
    if name.contains('\\') || name.contains('\0') || name.starts_with('/') {
        return Err(format!("压缩包包含非法路径：{name}"));
    }
    let rel = Path::new(name);
    let mut clean = PathBuf::new();
    for component in rel.components() {
        match component {
            Component::Normal(part) => clean.push(part),
            Component::CurDir => {}
            _ => return Err(format!("压缩包包含越界路径：{name}")),
        }
    }
    if clean.as_os_str().is_empty() {
        return Err("压缩包包含空路径".to_string());
    }
    Ok(clean)
}

pub(crate) fn validate_plugin_dir_contents(dir: &Path) -> Result<PluginManifest, String> {
    let manifest_path = dir.join("manifest.json");
    let manifest_raw =
        fs::read_to_string(&manifest_path).map_err(|e| format!("无法读取 manifest.json：{e}"))?;
    let manifest = parse_and_validate_manifest(&manifest_raw)?;
    if !is_app_version_compatible(env!("CARGO_PKG_VERSION"), &manifest.min_app_version) {
        return Err(format!(
            "插件需要 MD Previewer v{} 或更高版本（当前 v{}）",
            manifest.min_app_version,
            env!("CARGO_PKG_VERSION")
        ));
    }
    if let Some(entry) = manifest.entry.as_deref() {
        let entry_path = dir.join(entry);
        let meta =
            fs::metadata(&entry_path).map_err(|_| format!("插件缺少声明的入口脚本：{entry}"))?;
        if !meta.is_file() || meta.len() as usize > MAX_PLUGIN_SCRIPT_BYTES {
            return Err(format!("插件入口脚本无效或超过 2MB 上限：{entry}"));
        }
    }
    if let Some(style) = manifest.style.as_deref() {
        let style_path = dir.join(style);
        let meta =
            fs::metadata(&style_path).map_err(|_| format!("插件缺少声明的样式文件：{style}"))?;
        if !meta.is_file() || meta.len() as usize > MAX_PLUGIN_STYLE_BYTES {
            return Err(format!("插件样式文件无效或超过 256KB 上限：{style}"));
        }
        let css = fs::read_to_string(&style_path)
            .map_err(|e| format!("无法读取插件样式 {style}：{e}"))?;
        sanitize_plugin_css(&css)?;
    }
    Ok(manifest)
}

fn locate_extracted_plugin_root(stage: &Path) -> Result<PathBuf, String> {
    if stage.join("manifest.json").is_file() {
        return Ok(stage.to_path_buf());
    }
    let mut dirs = Vec::new();
    for entry in fs::read_dir(stage).map_err(|e| format!("扫描解压目录失败：{e}"))? {
        let entry = entry.map_err(|e| format!("读取解压项失败：{e}"))?;
        let name = entry.file_name().to_string_lossy().to_string();
        if name == "__MACOSX" {
            continue;
        }
        let path = entry.path();
        if path.is_dir() {
            dirs.push(path);
        }
    }
    if dirs.len() == 1 && dirs[0].join("manifest.json").is_file() {
        return Ok(dirs.remove(0));
    }
    Err("插件压缩包根目录未找到 manifest.json".to_string())
}

fn unique_staging_dir(plugins_root: &Path, label: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    plugins_root.join(format!(".staging-{label}-{}-{nanos}", std::process::id()))
}

fn swap_in_plugin_dir(src_root: &Path, target_dir: &Path) -> Result<(), String> {
    let backup = target_dir.with_extension("bak-swap");
    let _ = fs::remove_dir_all(&backup);
    let had_old = target_dir.exists();
    if had_old {
        fs::rename(target_dir, &backup).map_err(|e| format!("备份旧版本插件失败：{e}"))?;
    }
    match fs::rename(src_root, target_dir) {
        Ok(()) => {
            if had_old {
                let _ = fs::remove_dir_all(&backup);
            }
            Ok(())
        }
        Err(error) => {
            if had_old {
                let _ = fs::rename(&backup, target_dir);
            }
            Err(format!("写入插件目录失败：{error}"))
        }
    }
}

/// 校验并原子安装 .zip 插件包（防 Zip Slip、防超大包、防符号链接、校验 SHA256 与 manifest）
pub(crate) fn extract_plugin_zip(
    zip_bytes: &[u8],
    expected_id: Option<&str>,
    expected_sha256: Option<&str>,
    plugins_root: &Path,
) -> Result<(PluginManifest, PathBuf, String), String> {
    if zip_bytes.len() > MAX_ZIP_BYTES {
        return Err("插件包体积超过 10MB 上限".to_string());
    }
    let actual_sha = sha256_hex(zip_bytes);
    if let Some(expected) = expected_sha256 {
        if !actual_sha.eq_ignore_ascii_case(expected.trim()) {
            return Err(format!(
                "插件包 SHA256 校验失败（期望 {}，实际 {}）",
                expected, actual_sha
            ));
        }
    }

    fs::create_dir_all(plugins_root).map_err(|e| format!("无法创建插件目录：{e}"))?;
    let stage = unique_staging_dir(plugins_root, expected_id.unwrap_or("zip"));
    fs::create_dir_all(&stage).map_err(|e| format!("无法创建临时解压目录：{e}"))?;

    let result = (|| -> Result<(PluginManifest, PathBuf, String), String> {
        let cursor = Cursor::new(zip_bytes);
        let mut archive =
            zip::ZipArchive::new(cursor).map_err(|e| format!("无法打开插件压缩包：{e}"))?;
        if archive.len() > MAX_EXTRACTED_FILES {
            return Err(format!(
                "插件包内文件数量超过上限（最多 {} 个）",
                MAX_EXTRACTED_FILES
            ));
        }

        let mut total_bytes: u64 = 0;
        let mut seen_files = HashSet::new();
        for idx in 0..archive.len() {
            let mut entry = archive
                .by_index(idx)
                .map_err(|e| format!("读取压缩包条目失败：{e}"))?;
            // 拒绝 Unix 符号链接（mode & 0o170000 == 0o120000）
            if let Some(mode) = entry.unix_mode() {
                if (mode & 0o170000) == 0o120000 {
                    return Err(format!("插件包禁止包含符号链接：{}", entry.name()));
                }
            }
            let raw_name = entry.name().to_string();
            if raw_name.ends_with('/') {
                let rel = validate_zip_entry_rel_path(raw_name.trim_end_matches('/'))?;
                fs::create_dir_all(stage.join(rel))
                    .map_err(|e| format!("创建插件子目录失败：{e}"))?;
                continue;
            }
            let rel = validate_zip_entry_rel_path(&raw_name)?;
            if !seen_files.insert(rel.clone()) {
                continue;
            }
            let out_path = stage.join(&rel);
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("创建插件父目录失败：{e}"))?;
            }
            let remaining = MAX_EXTRACTED_BYTES.saturating_sub(total_bytes);
            let mut content = Vec::new();
            entry
                .by_ref()
                .take(remaining + 1)
                .read_to_end(&mut content)
                .map_err(|e| format!("解压插件文件失败：{e}"))?;
            total_bytes = total_bytes.saturating_add(content.len() as u64);
            if total_bytes > MAX_EXTRACTED_BYTES {
                return Err("插件解压总体积超过 10MB 上限".to_string());
            }
            fs::write(&out_path, content).map_err(|e| format!("写入解压文件失败：{e}"))?;
        }

        let plugin_root = locate_extracted_plugin_root(&stage)?;
        let manifest = validate_plugin_dir_contents(&plugin_root)?;
        if let Some(expected) = expected_id {
            if manifest.id != expected {
                return Err(format!(
                    "插件包 ID 不匹配（期望 '{}'，实际 '{}'）",
                    expected, manifest.id
                ));
            }
        }
        let target_dir = plugins_root.join(&manifest.id);
        swap_in_plugin_dir(&plugin_root, &target_dir)?;
        Ok((manifest, target_dir, actual_sha))
    })();

    let _ = fs::remove_dir_all(&stage);
    result
}

fn copy_dir_bounded(
    src: &Path,
    dst: &Path,
    file_count: &mut usize,
    total_bytes: &mut u64,
) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("无法创建目录：{e}"))?;
    for entry in fs::read_dir(src).map_err(|e| format!("无法读取源插件目录：{e}"))? {
        let entry = entry.map_err(|e| format!("读取目录项失败：{e}"))?;
        let file_type = entry
            .file_type()
            .map_err(|e| format!("读取文件类型失败：{e}"))?;
        if file_type.is_symlink() {
            return Err("本地插件目录不允许包含符号链接".to_string());
        }
        let name = entry.file_name();
        let name_str = name.to_string_lossy();
        if matches!(name_str.as_ref(), ".git" | "node_modules") {
            continue;
        }
        let src_path = entry.path();
        let dst_path = dst.join(&name);
        if file_type.is_dir() {
            copy_dir_bounded(&src_path, &dst_path, file_count, total_bytes)?;
        } else if file_type.is_file() {
            *file_count += 1;
            if *file_count > MAX_EXTRACTED_FILES {
                return Err("插件目录文件数超过 100 个上限".to_string());
            }
            let bytes = fs::read(&src_path).map_err(|e| format!("读取插件文件失败：{e}"))?;
            *total_bytes = total_bytes.saturating_add(bytes.len() as u64);
            if *total_bytes > MAX_EXTRACTED_BYTES {
                return Err("插件目录总体积超过 10MB 上限".to_string());
            }
            fs::write(&dst_path, bytes).map_err(|e| format!("写入插件文件失败：{e}"))?;
        }
    }
    Ok(())
}

/// 从本地目录安装插件（link_mode = true 时直接链接目录便于开发热重载）
pub(crate) fn install_from_local_dir(
    src_dir: &Path,
    link_mode: bool,
    plugins_root: &Path,
) -> Result<(PluginManifest, PathBuf, Option<PathBuf>), String> {
    if !src_dir.is_dir() {
        return Err("所选路径不是有效文件夹".to_string());
    }
    let manifest = validate_plugin_dir_contents(src_dir)?;
    if link_mode {
        let norm = crate::session::normalize_path(src_dir.to_path_buf());
        return Ok((manifest, norm.clone(), Some(norm)));
    }
    fs::create_dir_all(plugins_root).map_err(|e| format!("无法创建插件目录：{e}"))?;
    let stage = unique_staging_dir(plugins_root, &manifest.id);
    let mut file_count = 0usize;
    let mut total_bytes = 0u64;
    let copy_res = copy_dir_bounded(src_dir, &stage, &mut file_count, &mut total_bytes);
    if let Err(err) = copy_res {
        let _ = fs::remove_dir_all(&stage);
        return Err(err);
    }
    let target_dir = plugins_root.join(&manifest.id);
    let swap_res = swap_in_plugin_dir(&stage, &target_dir);
    let _ = fs::remove_dir_all(&stage);
    swap_res?;
    Ok((manifest, target_dir, None))
}

pub(crate) fn install_from_local_zip(
    zip_path: &Path,
    plugins_root: &Path,
) -> Result<(PluginManifest, PathBuf, String), String> {
    let meta = fs::metadata(zip_path).map_err(|e| format!("无法读取压缩包：{e}"))?;
    if meta.len() as usize > MAX_ZIP_BYTES {
        return Err("插件压缩包超过 10MB 上限".to_string());
    }
    let bytes = fs::read(zip_path).map_err(|e| format!("读取压缩包失败：{e}"))?;
    extract_plugin_zip(&bytes, None, None, plugins_root)
}

pub(crate) fn download_and_install_market_plugin(
    entry: &MarketPluginEntry,
    use_mirror: bool,
    plugins_root: &Path,
) -> Result<(PluginManifest, PathBuf, String), String> {
    if !is_app_version_compatible(env!("CARGO_PKG_VERSION"), &entry.min_app_version) {
        return Err(format!(
            "该插件需要 MD Previewer v{} 或更高版本",
            entry.min_app_version
        ));
    }
    let checked_url = validate_https_url(&entry.download_url)?;
    let url = apply_mirror_if_github(&checked_url, use_mirror);
    let bytes = http_get_bytes(&url, MAX_ZIP_BYTES as u64)?;
    extract_plugin_zip(&bytes, Some(&entry.id), Some(&entry.sha256), plugins_root)
}
