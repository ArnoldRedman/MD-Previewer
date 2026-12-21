// 插件清单解析与强校验：定义两级权限模型、安全路径规则和 CSS 外链拦截
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;

pub(crate) const MANIFEST_SCHEMA_VERSION: u32 = 1;
pub(crate) const MAX_PLUGIN_SCRIPT_BYTES: usize = 2 * 1024 * 1024;
pub(crate) const MAX_PLUGIN_STYLE_BYTES: usize = 256 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum PluginTier {
    /// 纯渲染、高亮或主题，在拿不到 window.ipc 的隔离沙箱中运行
    Sandbox,
    /// 声明式能力插件，同样在 Worker 中运行，通过宿主权限白名单桥接调用
    Capability,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum PluginCategory {
    #[default]
    Format,
    Highlight,
    Theme,
    Tool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub(crate) enum PluginPermission {
    #[serde(rename = "doc:read")]
    DocRead,
    #[serde(rename = "doc:transform")]
    DocTransform,
    #[serde(rename = "ui:command")]
    UiCommand,
    #[serde(rename = "export:file")]
    ExportFile,
    #[serde(rename = "clipboard:write")]
    ClipboardWrite,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum PluginDefaultView {
    #[default]
    Preview,
    Edit,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PluginThemeSpec {
    pub(crate) id: String,
    pub(crate) name: String,
    #[serde(default)]
    pub(crate) mode: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PluginCommandSpec {
    pub(crate) id: String,
    pub(crate) title: String,
    #[serde(default)]
    pub(crate) description: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PluginContributes {
    #[serde(default)]
    pub(crate) extensions: Vec<String>,
    #[serde(default)]
    pub(crate) default_view: Option<PluginDefaultView>,
    #[serde(default)]
    pub(crate) themes: Vec<PluginThemeSpec>,
    #[serde(default)]
    pub(crate) commands: Vec<PluginCommandSpec>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PluginSettingOption {
    pub(crate) value: String,
    pub(crate) label: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PluginSettingField {
    pub(crate) key: String,
    #[serde(rename = "type")]
    pub(crate) kind: String,
    pub(crate) label: String,
    #[serde(default)]
    pub(crate) description: Option<String>,
    #[serde(default)]
    pub(crate) default: serde_json::Value,
    #[serde(default)]
    pub(crate) options: Vec<PluginSettingOption>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PluginManifest {
    pub(crate) schema_version: u32,
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) version: String,
    #[serde(default = "default_min_app_version")]
    pub(crate) min_app_version: String,
    #[serde(default)]
    pub(crate) author: String,
    #[serde(default)]
    pub(crate) description: String,
    #[serde(default)]
    pub(crate) category: PluginCategory,
    pub(crate) tier: PluginTier,
    #[serde(default)]
    pub(crate) permissions: Vec<PluginPermission>,
    #[serde(default)]
    pub(crate) entry: Option<String>,
    #[serde(default)]
    pub(crate) style: Option<String>,
    #[serde(default)]
    pub(crate) contributes: PluginContributes,
    #[serde(default)]
    pub(crate) settings_schema: Vec<PluginSettingField>,
}

fn default_min_app_version() -> String {
    "1.9.0".to_string()
}

pub(crate) fn is_valid_plugin_id(id: &str) -> bool {
    let bytes = id.as_bytes();
    if bytes.len() < 2 || bytes.len() > 48 {
        return false;
    }
    if !matches!(bytes[0], b'a'..=b'z' | b'0'..=b'9') {
        return false;
    }
    bytes
        .iter()
        .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-'))
}

pub(crate) fn parse_semver(raw: &str) -> Option<(u32, u32, u32)> {
    let trimmed = raw.trim().trim_start_matches('v');
    let core = trimmed.split(['-', '+']).next()?;
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u32>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u32>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u32>().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

pub(crate) fn is_app_version_compatible(app_version: &str, min_app_version: &str) -> bool {
    match (parse_semver(app_version), parse_semver(min_app_version)) {
        (Some(app), Some(min)) => app >= min,
        _ => false,
    }
}

pub(crate) fn validate_relative_plugin_path(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.starts_with('/')
        || trimmed.starts_with('\\')
        || trimmed.contains('\\')
        || trimmed.contains(':')
        || trimmed.contains('\0')
    {
        return Err(format!("非法插件资源路径：{raw}"));
    }
    let path = Path::new(trimmed);
    for component in path.components() {
        match component {
            std::path::Component::Normal(_) => {}
            _ => return Err(format!("插件资源路径不允许越界或相对跳转：{raw}")),
        }
    }
    Ok(trimmed.to_string())
}

pub(crate) fn normalize_extension(raw: &str) -> Option<String> {
    let ext = raw.trim().trim_start_matches('.').to_ascii_lowercase();
    if ext.is_empty() || ext.len() > 16 {
        return None;
    }
    if ext
        .bytes()
        .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'_' | b'-'))
    {
        Some(ext)
    } else {
        None
    }
}

pub(crate) fn parse_and_validate_manifest(raw: &str) -> Result<PluginManifest, String> {
    let mut manifest: PluginManifest =
        serde_json::from_str(raw).map_err(|e| format!("manifest.json 解析失败：{e}"))?;

    if manifest.schema_version != MANIFEST_SCHEMA_VERSION {
        return Err(format!(
            "不支持的插件清单版本：{}（仅支持 {}）",
            manifest.schema_version, MANIFEST_SCHEMA_VERSION
        ));
    }
    if !is_valid_plugin_id(&manifest.id) {
        return Err(format!(
            "非法插件 ID '{}'：仅允许 2-48 位小写字母、数字和连字符",
            manifest.id
        ));
    }
    if manifest.name.trim().is_empty() {
        return Err("插件名称不能为空".to_string());
    }
    if parse_semver(&manifest.version).is_none() {
        return Err(format!("非法插件版本号：{}", manifest.version));
    }
    if parse_semver(&manifest.min_app_version).is_none() {
        return Err(format!("非法最低宿主版本号：{}", manifest.min_app_version));
    }
    if manifest.tier == PluginTier::Sandbox && !manifest.permissions.is_empty() {
        return Err("sandbox 级插件不得声明任何特权 permissions".to_string());
    }

    // 权限去重并排序，便于后续升级前后做子集比较
    let mut unique_perms: Vec<PluginPermission> = manifest.permissions.clone();
    unique_perms.sort();
    unique_perms.dedup();
    manifest.permissions = unique_perms;

    if let Some(entry) = manifest.entry.take() {
        let trimmed = entry.trim();
        if !trimmed.is_empty() {
            manifest.entry = Some(validate_relative_plugin_path(trimmed)?);
        }
    }
    if let Some(style) = manifest.style.take() {
        let trimmed = style.trim();
        if !trimmed.is_empty() {
            manifest.style = Some(validate_relative_plugin_path(trimmed)?);
        }
    }
    if manifest.entry.is_none() && manifest.style.is_none() {
        return Err("插件必须至少提供 entry 脚本或 style 样式文件".to_string());
    }

    let mut exts = Vec::new();
    let mut seen_exts = HashSet::new();
    for ext in &manifest.contributes.extensions {
        let normalized =
            normalize_extension(ext).ok_or_else(|| format!("非法扩展名声明：{ext}"))?;
        if seen_exts.insert(normalized.clone()) {
            exts.push(normalized);
        }
    }
    manifest.contributes.extensions = exts;

    let mut seen_themes = HashSet::new();
    for theme in &manifest.contributes.themes {
        if !is_valid_plugin_id(&theme.id) || theme.name.trim().is_empty() {
            return Err(format!("非法主题声明：{}", theme.id));
        }
        if !seen_themes.insert(theme.id.clone()) {
            return Err(format!("重复的主题 ID：{}", theme.id));
        }
    }

    let mut seen_cmds = HashSet::new();
    for cmd in &manifest.contributes.commands {
        if !is_valid_plugin_id(&cmd.id) || cmd.title.trim().is_empty() {
            return Err(format!("非法命令声明：{}", cmd.id));
        }
        if !seen_cmds.insert(cmd.id.clone()) {
            return Err(format!("重复的命令 ID：{}", cmd.id));
        }
    }
    if !manifest.contributes.commands.is_empty()
        && !manifest.permissions.contains(&PluginPermission::UiCommand)
    {
        return Err(
            "声明了 contributes.commands 的插件必须在 permissions 中声明 ui:command".to_string(),
        );
    }

    for field in &manifest.settings_schema {
        if field.key.trim().is_empty() || field.label.trim().is_empty() {
            return Err("插件 settingsSchema 项缺少 key 或 label".to_string());
        }
        if !matches!(field.kind.as_str(), "boolean" | "select" | "string") {
            return Err(format!("不支持的插件配置项类型：{}", field.kind));
        }
    }

    Ok(manifest)
}

/// 拦截会破坏离线隐私承诺的 CSS 外链（@import 与远程/本地 url()）
pub(crate) fn sanitize_plugin_css(raw: &str) -> Result<String, String> {
    if raw.len() > MAX_PLUGIN_STYLE_BYTES {
        return Err("插件样式文件超过 256KB 限制".to_string());
    }
    let lower = raw.to_ascii_lowercase();
    if lower.contains("@import") {
        return Err("插件样式禁止使用 @import 外部加载".to_string());
    }
    // 扫描 url(...) 禁止 http/https/file/协议相对地址，防止打开文档时触发外链请求
    let mut rest = lower.as_str();
    while let Some(pos) = rest.find("url(") {
        let after = rest[pos + 4..].trim_start();
        let unquoted = after.trim_start_matches(['"', '\'']).trim_start();
        if unquoted.starts_with("http:")
            || unquoted.starts_with("https:")
            || unquoted.starts_with("file:")
            || unquoted.starts_with("//")
            || unquoted.starts_with("javascript:")
        {
            return Err("插件样式禁止引用外部网络或本地文件 URL".to_string());
        }
        rest = &rest[pos + 4..];
    }
    Ok(raw.to_string())
}
