use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::Path;

use crate::window::{clamp_sidebar_width, SIDEBAR_WIDTH};

/// 可自定义的快捷键默认绑定（顺序与设置面板一致；`switch-tab` 与 `escape` 保持固定）
pub const DEFAULT_SHORTCUTS: &[(&str, &str)] = &[
    ("quick-open", "Ctrl+T"),
    ("close-tab", "Ctrl+W"),
    ("reopen-tab", "Ctrl+Shift+T"),
    ("new-file", "Ctrl+N"),
    ("open-file", "Ctrl+O"),
    ("save", "Ctrl+S"),
    ("save-as", "Ctrl+Shift+S"),
    ("toggle-edit", "Ctrl+E"),
    ("split-view", r"Ctrl+\"),
    ("toggle-sidebar", "Ctrl+B"),
    ("find", "Ctrl+F"),
    ("refresh", "Ctrl+R"),
    ("zoom-in", "Ctrl+="),
    ("zoom-out", "Ctrl+-"),
    ("zoom-reset", "Ctrl+0"),
    ("print", "Ctrl+P"),
    ("toggle-bookmark", "Ctrl+D"),
    ("open-settings", "Ctrl+,"),
];

pub fn default_shortcut(id: &str) -> Option<&'static str> {
    DEFAULT_SHORTCUTS
        .iter()
        .find(|(key, _)| *key == id)
        .map(|(_, combo)| *combo)
}

/// 规范化快捷键组合字符串（格式 `[Ctrl+][Alt+][Shift+]<Key>`），非法或系统保留键返回 None
pub fn normalize_shortcut_combo(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }

    let shift_tokens: Vec<String> = trimmed
        .split('+')
        .map(|s| s.trim().to_ascii_lowercase())
        .collect();
    if shift_tokens.len() == 2 && shift_tokens[0] == "shift" && shift_tokens[1] == "shift" {
        return Some("Shift+Shift".to_string());
    }

    let (mods_part, key_part) = if let Some(prefix) = trimmed.strip_suffix("++") {
        (Some(prefix), "+")
    } else if trimmed == "+" {
        (None, "+")
    } else if let Some((left, right)) = trimmed.rsplit_once('+') {
        (Some(left), right.trim())
    } else {
        (None, trimmed)
    };

    let mut has_ctrl = false;
    let mut has_alt = false;
    let mut has_shift = false;
    if let Some(mods) = mods_part {
        for seg in mods.split('+') {
            match seg.trim().to_ascii_lowercase().as_str() {
                "ctrl" | "control" | "cmd" | "meta" => {
                    if has_ctrl {
                        return None;
                    }
                    has_ctrl = true;
                }
                "alt" | "option" => {
                    if has_alt {
                        return None;
                    }
                    has_alt = true;
                }
                "shift" => {
                    if has_shift {
                        return None;
                    }
                    has_shift = true;
                }
                _ => return None,
            }
        }
    }

    let key = normalize_shortcut_key(key_part)?;
    if key == "Escape" {
        return None;
    }

    let is_function_key =
        key.starts_with('F') && key.len() >= 2 && key[1..].chars().all(|c| c.is_ascii_digit());
    if !is_function_key && !has_ctrl && !has_alt {
        return None;
    }

    let mut out = String::new();
    if has_ctrl {
        out.push_str("Ctrl+");
    }
    if has_alt {
        out.push_str("Alt+");
    }
    if has_shift {
        out.push_str("Shift+");
    }
    out.push_str(&key);

    if matches!(
        out.as_str(),
        "Escape" | "Ctrl+Tab" | "Ctrl+Shift+Tab" | "F2"
    ) {
        return None;
    }
    Some(out)
}

fn normalize_shortcut_key(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.len() == 1 {
        let ch = trimmed.chars().next()?;
        if ch.is_ascii_alphabetic() {
            return Some(ch.to_ascii_uppercase().to_string());
        }
        if ch.is_ascii_digit() {
            return Some(ch.to_string());
        }
        return match ch {
            '+' | '=' => Some("=".to_string()),
            '-' | '\\' | '/' | '[' | ']' | ';' | '\'' | ',' | '.' | '`' => Some(ch.to_string()),
            _ => None,
        };
    }

    let lower = trimmed.to_ascii_lowercase();
    if let Some(rest) = lower.strip_prefix('f') {
        if let Ok(num) = rest.parse::<u8>() {
            if (1..=12).contains(&num) {
                return Some(format!("F{num}"));
            }
        }
        return None;
    }

    match lower.as_str() {
        "space" | "spacebar" => Some("Space".to_string()),
        "tab" => Some("Tab".to_string()),
        "enter" | "return" => Some("Enter".to_string()),
        "backspace" => Some("Backspace".to_string()),
        "delete" | "del" => Some("Delete".to_string()),
        "home" => Some("Home".to_string()),
        "end" => Some("End".to_string()),
        "pageup" => Some("PageUp".to_string()),
        "pagedown" => Some("PageDown".to_string()),
        "arrowup" | "up" => Some("ArrowUp".to_string()),
        "arrowdown" | "down" => Some("ArrowDown".to_string()),
        "arrowleft" | "left" => Some("ArrowLeft".to_string()),
        "arrowright" | "right" => Some("ArrowRight".to_string()),
        "esc" | "escape" => Some("Escape".to_string()),
        _ => None,
    }
}

/// 从资源管理器点开一个 Markdown 文件时的窗口行为
#[derive(Copy, Clone, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum OpenMode {
    /// 复用已经打开的窗口，在里面加一个标签
    #[default]
    NewTab,
    /// 每个文件用自己的窗口，由同一进程管理；仍保持该模式不恢复会话的原有行为
    NewWindow,
}

/// 标签栏是否保留之前打开过的文件
#[derive(Copy, Clone, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum TabMode {
    /// 累计标签，并在下次启动时恢复
    #[default]
    Accumulate,
    /// 只保留当前一个标签，启动时也不恢复上次的标签
    Single,
}

/// 界面外观。跟随系统时由 WebView 和窗口各自读取系统偏好，
/// 手动指定时同时压到窗口标题栏和 WebView 的首选配色上
#[derive(Copy, Clone, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ThemeChoice {
    #[default]
    System,
    Light,
    Dark,
}

impl ThemeChoice {
    pub fn as_str(self) -> &'static str {
        match self {
            ThemeChoice::System => "system",
            ThemeChoice::Light => "light",
            ThemeChoice::Dark => "dark",
        }
    }

    /// 未知取值退回跟随系统，配置文件被手改坏也不至于没有主题
    pub fn from_str(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "light" => ThemeChoice::Light,
            "dark" => ThemeChoice::Dark,
            _ => ThemeChoice::System,
        }
    }
}

/// 阅读色板：在浅色/深色主题之外提供暖纸与墨灰配色
#[derive(Copy, Clone, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum PaletteChoice {
    #[default]
    Default,
    Sepia,
    Slate,
}

impl PaletteChoice {
    #[allow(dead_code)]
    pub fn as_str(self) -> &'static str {
        match self {
            PaletteChoice::Default => "default",
            PaletteChoice::Sepia => "sepia",
            PaletteChoice::Slate => "slate",
        }
    }

    /// 未知取值退回默认色板
    pub fn from_str(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "sepia" => PaletteChoice::Sepia,
            "slate" => PaletteChoice::Slate,
            _ => PaletteChoice::Default,
        }
    }
}

/// 正文阅读栏宽：支持窄栏、标准 820px、较宽 1080px 与全宽，满足宽表和长代码行浏览
#[derive(Copy, Clone, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ReadingWidth {
    Narrow,
    #[default]
    Standard,
    Wide,
    Full,
}

impl ReadingWidth {
    #[allow(dead_code)]
    pub fn as_str(self) -> &'static str {
        match self {
            ReadingWidth::Narrow => "narrow",
            ReadingWidth::Standard => "standard",
            ReadingWidth::Wide => "wide",
            ReadingWidth::Full => "full",
        }
    }

    /// 未知取值退回默认标准栏宽
    pub fn from_str(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "narrow" => ReadingWidth::Narrow,
            "wide" => ReadingWidth::Wide,
            "full" => ReadingWidth::Full,
            _ => ReadingWidth::Standard,
        }
    }
}

fn default_true() -> bool {
    true
}

/// 用户偏好。容器上带 `serde(default)`，所以手工编辑漏了字段、
/// 或者以后新增字段，都不会让整份配置失效
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub open_mode: OpenMode,
    pub tab_mode: TabMode,
    /// 左侧栏是否展开。不进设置面板，只是把开合状态记住跨启动
    pub sidebar_open: bool,
    /// 左侧栏宽度。拖动右缘的拖拽条写入，下次启动按这个值布局
    pub sidebar_width: u32,
    /// 作者模式：在标题和正文旁边显示复制按钮，方便整段取用去发布
    pub author_mode: bool,
    /// 自动换行：代码块和编辑器正文是否自动软换行
    #[serde(default = "default_true")]
    pub word_wrap: bool,
    /// 外观：跟随系统 / 浅色 / 深色。macOS 菜单和设置面板共用这一个字段
    pub theme: ThemeChoice,
    /// 阅读色板：默认 / 暖纸 / 墨灰
    pub palette: PaletteChoice,
    /// 阅读栏宽：窄 / 标准 / 较宽 / 全宽
    pub reading_width: ReadingWidth,
    /// 更新包和更新检查默认走 gh-proxy 镜像：国内直连 GitHub 经常超时，关掉才走直连
    pub update_mirror: bool,
    /// 是否禁用所有快捷键
    pub disable_all_shortcuts: bool,
    /// 单独禁用的快捷键 ID 列表
    #[serde(default)]
    pub disabled_shortcuts: Vec<String>,
    /// 自定义快捷键映射（id -> 规范化组合键，与默认值一致的不落盘）
    #[serde(default)]
    pub custom_shortcuts: BTreeMap<String, String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            open_mode: OpenMode::default(),
            tab_mode: TabMode::default(),
            sidebar_open: false,
            sidebar_width: SIDEBAR_WIDTH as u32,
            author_mode: false,
            word_wrap: true,
            theme: ThemeChoice::System,
            palette: PaletteChoice::Default,
            reading_width: ReadingWidth::default(),
            update_mirror: true,
            disable_all_shortcuts: false,
            disabled_shortcuts: Vec::new(),
            custom_shortcuts: BTreeMap::new(),
        }
    }
}

impl Settings {
    /// 读不到或解析失败都退回默认值：偏好文件损坏不该让应用起不来
    pub fn load(path: &Path) -> Self {
        let mut settings: Self = fs::read(path)
            .ok()
            .and_then(|raw| serde_json::from_slice(&raw).ok())
            .unwrap_or_default();
        // settings.json 是外部输入，可以被手工改坏：宽度越界会让开合侧栏时
        // 按这个宽度加减窗口，把窗口拉到屏幕外。读取时就夹回可用区间
        settings.sidebar_width = clamp_sidebar_width(settings.sidebar_width);
        settings.sanitize_custom_shortcuts();
        settings
    }

    pub fn effective_shortcut(&self, id: &str) -> Option<&str> {
        let default = default_shortcut(id)?;
        Some(
            self.custom_shortcuts
                .get(id)
                .map(String::as_str)
                .unwrap_or(default),
        )
    }

    /// 清洗外部手改或旧版本残留的自定义快捷键，保证加载后所有生效键位合法且互不冲突
    fn sanitize_custom_shortcuts(&mut self) {
        let mut raw = std::mem::take(&mut self.custom_shortcuts);
        raw.retain(|id, combo| {
            let Some(def) = default_shortcut(id) else {
                return false;
            };
            let Some(norm) = normalize_shortcut_combo(combo) else {
                return false;
            };
            if norm == def {
                return false;
            }
            *combo = norm;
            true
        });

        loop {
            let mut seen = BTreeMap::<String, &str>::new();
            let mut drop_id: Option<String> = None;

            // 未覆盖的默认键位优先占位，避免手改配置抢占默认命令，同时保留合法互换
            for (id, def) in DEFAULT_SHORTCUTS {
                if raw.contains_key(*id) {
                    continue;
                }
                seen.insert((*def).to_string(), id);
            }

            for (id, _) in DEFAULT_SHORTCUTS {
                let Some(combo) = raw.get(*id) else {
                    continue;
                };
                if seen.contains_key(combo) {
                    drop_id = Some((*id).to_string());
                    break;
                }
                seen.insert(combo.clone(), id);
            }

            let Some(id) = drop_id else {
                break;
            };
            raw.remove(&id);
        }

        self.custom_shortcuts = raw;
    }

    pub fn save(&self, path: &Path) -> io::Result<()> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let body = serde_json::to_vec_pretty(self).map_err(io::Error::other)?;
        fs::write(path, body)
    }

    /// 只有「复用窗口 + 累计标签」这一种组合需要跨启动的 `session.json`：
    /// 新窗口模式是多进程，两个进程会互相覆盖对方的标签；单标签模式按设计不恢复
    pub fn keeps_session(&self) -> bool {
        self.open_mode == OpenMode::NewTab && self.tab_mode == TabMode::Accumulate
    }

    /// 应用页面发来的 `set-setting:<key>=<value>`。
    /// 返回是否真的改变了取值，未知键、未知值和重复设置都返回 false
    pub fn apply(&mut self, key: &str, value: &str) -> bool {
        match (key, value) {
            ("open-mode", "new-tab") => {
                if self.open_mode == OpenMode::NewTab {
                    return false;
                }
                self.open_mode = OpenMode::NewTab;
                true
            }
            ("open-mode", "new-window") => {
                if self.open_mode == OpenMode::NewWindow {
                    return false;
                }
                self.open_mode = OpenMode::NewWindow;
                true
            }
            ("tab-mode", "accumulate") => {
                if self.tab_mode == TabMode::Accumulate {
                    return false;
                }
                self.tab_mode = TabMode::Accumulate;
                true
            }
            ("tab-mode", "single") => {
                if self.tab_mode == TabMode::Single {
                    return false;
                }
                self.tab_mode = TabMode::Single;
                true
            }
            ("author-mode", "on") => {
                if self.author_mode {
                    return false;
                }
                self.author_mode = true;
                true
            }
            ("author-mode", "off") => {
                if !self.author_mode {
                    return false;
                }
                self.author_mode = false;
                true
            }
            ("sidebar", "1") => {
                if self.sidebar_open {
                    return false;
                }
                self.sidebar_open = true;
                true
            }
            ("sidebar", "0") => {
                if !self.sidebar_open {
                    return false;
                }
                self.sidebar_open = false;
                true
            }
            // 拖拽结束时上报一次宽度；页面拖到哪就是哪，越界值在这里夹回可用区间
            ("sidebar-width", width) => {
                let Ok(width) = width.trim().parse::<u32>() else {
                    return false;
                };
                let width = clamp_sidebar_width(width);
                if self.sidebar_width == width {
                    return false;
                }
                self.sidebar_width = width;
                true
            }
            ("word-wrap", "on") => {
                if self.word_wrap {
                    return false;
                }
                self.word_wrap = true;
                true
            }
            ("word-wrap", "off") => {
                if !self.word_wrap {
                    return false;
                }
                self.word_wrap = false;
                true
            }
            ("theme", "system" | "light" | "dark") => {
                let choice = ThemeChoice::from_str(value);
                if self.theme == choice {
                    return false;
                }
                self.theme = choice;
                true
            }
            ("palette", "default" | "sepia" | "slate") => {
                let choice = PaletteChoice::from_str(value);
                if self.palette == choice {
                    return false;
                }
                self.palette = choice;
                true
            }
            ("reading-width", "narrow" | "standard" | "wide" | "full") => {
                let choice = ReadingWidth::from_str(value);
                if self.reading_width == choice {
                    return false;
                }
                self.reading_width = choice;
                true
            }
            ("update-mirror", "on" | "1" | "true") => {
                if self.update_mirror {
                    return false;
                }
                self.update_mirror = true;
                true
            }
            ("update-mirror", "off" | "0" | "false") => {
                if !self.update_mirror {
                    return false;
                }
                self.update_mirror = false;
                true
            }
            ("disable-all-shortcuts", "on" | "1" | "true") => {
                if self.disable_all_shortcuts {
                    return false;
                }
                self.disable_all_shortcuts = true;
                true
            }
            ("disable-all-shortcuts", "off" | "0" | "false") => {
                if !self.disable_all_shortcuts {
                    return false;
                }
                self.disable_all_shortcuts = false;
                true
            }
            ("disable-shortcut", shortcut_id) => {
                if shortcut_id.is_empty()
                    || self.disabled_shortcuts.iter().any(|s| s == shortcut_id)
                {
                    return false;
                }
                self.disabled_shortcuts.push(shortcut_id.to_string());
                true
            }
            ("enable-shortcut", shortcut_id) => {
                let original_len = self.disabled_shortcuts.len();
                self.disabled_shortcuts.retain(|s| s != shortcut_id);
                self.disabled_shortcuts.len() != original_len
            }
            ("bind-shortcut", payload) => {
                let Some((id, raw_combo)) = payload.split_once(':') else {
                    return false;
                };
                let Some(default_combo) = default_shortcut(id) else {
                    return false;
                };
                let Some(combo) = normalize_shortcut_combo(raw_combo) else {
                    return false;
                };
                let conflict = DEFAULT_SHORTCUTS.iter().any(|(other_id, _)| {
                    *other_id != id && self.effective_shortcut(other_id) == Some(combo.as_str())
                });
                if conflict {
                    return false;
                }
                if combo == default_combo {
                    return self.custom_shortcuts.remove(id).is_some();
                }
                if self.custom_shortcuts.get(id).map(String::as_str) == Some(combo.as_str()) {
                    return false;
                }
                self.custom_shortcuts.insert(id.to_string(), combo);
                true
            }
            ("unbind-shortcut", shortcut_id) => self.custom_shortcuts.remove(shortcut_id).is_some(),
            ("reset-shortcuts", _) => {
                if !self.disable_all_shortcuts
                    && self.disabled_shortcuts.is_empty()
                    && self.custom_shortcuts.is_empty()
                {
                    return false;
                }
                self.disable_all_shortcuts = false;
                self.disabled_shortcuts.clear();
                self.custom_shortcuts.clear();
                true
            }
            _ => false,
        }
    }

    /// 推给页面回显当前选中项
    pub fn to_json(&self) -> String {
        serde_json::to_string(self).expect("settings are serializable")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::window::{SIDEBAR_WIDTH_MAX, SIDEBAR_WIDTH_MIN};

    #[test]
    fn defaults_keep_the_current_reuse_window_and_accumulate_behavior() {
        let settings = Settings::default();

        assert_eq!(settings.open_mode, OpenMode::NewTab);
        assert_eq!(settings.tab_mode, TabMode::Accumulate);
        assert!(settings.keeps_session());
        assert!(!settings.sidebar_open);
        assert!(!settings.author_mode);
        assert_eq!(settings.word_wrap, true);
        assert_eq!(settings.theme, ThemeChoice::System);
        assert_eq!(settings.palette, PaletteChoice::Default);
        assert_eq!(settings.reading_width, ReadingWidth::Standard);
        assert!(settings.update_mirror);
        assert!(!settings.disable_all_shortcuts);
        assert!(settings.disabled_shortcuts.is_empty());
        assert!(settings.custom_shortcuts.is_empty());
        assert_eq!(settings.effective_shortcut("quick-open"), Some("Ctrl+T"));
        assert_eq!(settings.sidebar_width, SIDEBAR_WIDTH as u32);
    }

    #[test]
    fn theme_choice_parses_menu_and_panel_values() {
        assert_eq!(ThemeChoice::from_str("system"), ThemeChoice::System);
        assert_eq!(ThemeChoice::from_str("light"), ThemeChoice::Light);
        assert_eq!(ThemeChoice::from_str(" Dark\n"), ThemeChoice::Dark);
        assert_eq!(ThemeChoice::from_str("unexpected"), ThemeChoice::System);
        assert_eq!(ThemeChoice::Dark.as_str(), "dark");
    }

    #[test]
    fn palette_choice_parses_panel_values() {
        assert_eq!(PaletteChoice::from_str("default"), PaletteChoice::Default);
        assert_eq!(PaletteChoice::from_str("sepia"), PaletteChoice::Sepia);
        assert_eq!(PaletteChoice::from_str(" Slate\n"), PaletteChoice::Slate);
        assert_eq!(
            PaletteChoice::from_str("unexpected"),
            PaletteChoice::Default
        );
        assert_eq!(PaletteChoice::Sepia.as_str(), "sepia");
    }

    #[test]
    fn reading_width_parses_panel_values() {
        assert_eq!(ReadingWidth::from_str("narrow"), ReadingWidth::Narrow);
        assert_eq!(ReadingWidth::from_str("standard"), ReadingWidth::Standard);
        assert_eq!(ReadingWidth::from_str(" Wide\n"), ReadingWidth::Wide);
        assert_eq!(ReadingWidth::from_str("full"), ReadingWidth::Full);
        assert_eq!(ReadingWidth::from_str("unknown"), ReadingWidth::Standard);
        assert_eq!(ReadingWidth::Wide.as_str(), "wide");
    }

    #[test]
    fn only_reuse_window_with_accumulated_tabs_keeps_a_session_file() {
        let mut settings = Settings::default();

        settings.open_mode = OpenMode::NewWindow;
        assert!(!settings.keeps_session());

        settings.open_mode = OpenMode::NewTab;
        settings.tab_mode = TabMode::Single;
        assert!(!settings.keeps_session());
    }

    #[test]
    fn apply_reports_real_changes_and_ignores_unknown_input() {
        let mut settings = Settings::default();

        assert!(settings.apply("tab-mode", "single"));
        assert_eq!(settings.tab_mode, TabMode::Single);
        assert!(!settings.apply("tab-mode", "single"));
        assert!(!settings.apply("tab-mode", "banana"));
        assert!(!settings.apply("zoom", "200"));
        assert!(settings.apply("author-mode", "on"));
        assert!(settings.author_mode);
        assert!(!settings.apply("author-mode", "on"));
        assert!(!settings.apply("author-mode", "yes"));
        assert!(settings.author_mode);
        assert!(settings.apply("sidebar", "1"));
        assert!(settings.sidebar_open);
        assert!(!settings.apply("sidebar", "1"));
        assert!(settings.apply("sidebar", "0"));
        assert!(!settings.sidebar_open);
        // 侧栏宽度：非法值不落盘，越界值夹到区间内，重复值不算变化
        assert_eq!(settings.sidebar_width, SIDEBAR_WIDTH as u32);
        assert!(settings.apply("sidebar-width", "320"));
        assert_eq!(settings.sidebar_width, 320);
        assert!(!settings.apply("sidebar-width", "320"));
        assert!(!settings.apply("sidebar-width", "wide"));
        assert_eq!(settings.sidebar_width, 320);
        assert!(settings.apply("sidebar-width", "9999"));
        assert_eq!(settings.sidebar_width, SIDEBAR_WIDTH_MAX);
        assert!(settings.apply("sidebar-width", "1"));
        assert_eq!(settings.sidebar_width, SIDEBAR_WIDTH_MIN);
        assert!(settings.apply("word-wrap", "off"));
        assert!(!settings.word_wrap);
        assert!(!settings.apply("word-wrap", "off"));
        assert!(settings.apply("word-wrap", "on"));
        assert!(settings.word_wrap);
        assert!(settings.apply("theme", "dark"));
        assert_eq!(settings.theme, ThemeChoice::Dark);
        assert!(!settings.apply("theme", "dark"));
        assert!(!settings.apply("theme", "blue"));
        assert_eq!(settings.theme, ThemeChoice::Dark);
        assert!(settings.apply("theme", "system"));
        assert_eq!(settings.theme, ThemeChoice::System);
        assert!(settings.apply("palette", "sepia"));
        assert_eq!(settings.palette, PaletteChoice::Sepia);
        assert!(!settings.apply("palette", "sepia"));
        assert!(!settings.apply("palette", "unknown"));
        assert_eq!(settings.palette, PaletteChoice::Sepia);
        assert!(settings.apply("palette", "slate"));
        assert_eq!(settings.palette, PaletteChoice::Slate);
        assert!(settings.apply("palette", "default"));
        assert_eq!(settings.palette, PaletteChoice::Default);
        assert!(settings.apply("reading-width", "wide"));
        assert_eq!(settings.reading_width, ReadingWidth::Wide);
        assert!(!settings.apply("reading-width", "wide"));
        assert!(!settings.apply("reading-width", "giant"));
        assert!(settings.apply("reading-width", "full"));
        assert_eq!(settings.reading_width, ReadingWidth::Full);
        assert!(settings.apply("reading-width", "narrow"));
        assert_eq!(settings.reading_width, ReadingWidth::Narrow);
        assert!(settings.apply("reading-width", "standard"));
        assert_eq!(settings.reading_width, ReadingWidth::Standard);
        assert!(settings.update_mirror);
        assert!(settings.apply("update-mirror", "off"));
        assert!(!settings.update_mirror);
        assert!(!settings.apply("update-mirror", "off"));
        assert!(!settings.apply("update-mirror", "maybe"));
        assert!(!settings.update_mirror);
        assert!(settings.apply("update-mirror", "on"));
        assert!(settings.update_mirror);
        assert_eq!(settings.tab_mode, TabMode::Single);
        assert_eq!(settings.open_mode, OpenMode::NewTab);

        // 快捷键设置测试
        assert!(settings.apply("disable-all-shortcuts", "on"));
        assert!(settings.disable_all_shortcuts);
        assert!(!settings.apply("disable-all-shortcuts", "on"));
        assert!(settings.apply("disable-all-shortcuts", "off"));
        assert!(!settings.disable_all_shortcuts);

        assert!(settings.apply("disable-shortcut", "close-tab"));
        assert_eq!(settings.disabled_shortcuts, vec!["close-tab"]);
        assert!(!settings.apply("disable-shortcut", "close-tab"));
        assert!(settings.apply("disable-shortcut", "new-file"));
        assert_eq!(settings.disabled_shortcuts, vec!["close-tab", "new-file"]);
        assert!(settings.apply("enable-shortcut", "close-tab"));
        assert_eq!(settings.disabled_shortcuts, vec!["new-file"]);
        assert!(!settings.apply("enable-shortcut", "close-tab"));
        assert!(settings.apply("reset-shortcuts", ""));
        assert!(settings.disabled_shortcuts.is_empty());
        assert!(!settings.disable_all_shortcuts);
        assert!(settings.custom_shortcuts.is_empty());
        assert!(!settings.apply("reset-shortcuts", ""));

        // 自定义快捷键：绑定、冲突校验、重复无变化、解绑与全量重置
        assert!(settings.apply("bind-shortcut", "quick-open:cmd+k"));
        assert_eq!(settings.effective_shortcut("quick-open"), Some("Ctrl+K"));
        assert!(!settings.apply("bind-shortcut", "quick-open:Ctrl+K"));
        assert!(!settings.apply("bind-shortcut", "quick-open:Ctrl+F"));
        assert!(settings.apply("bind-shortcut", "find:Ctrl+J"));
        assert!(settings.apply("bind-shortcut", "quick-open:Ctrl+F"));
        assert!(settings.apply("bind-shortcut", "quick-open:Ctrl+T"));
        assert!(!settings.custom_shortcuts.contains_key("quick-open"));
        assert!(settings.apply("bind-shortcut", "quick-open:F3"));
        assert_eq!(settings.effective_shortcut("quick-open"), Some("F3"));
        assert!(settings.apply("unbind-shortcut", "quick-open"));
        assert!(!settings.apply("unbind-shortcut", "quick-open"));
        assert_eq!(settings.effective_shortcut("quick-open"), Some("Ctrl+T"));
        assert!(settings.apply("bind-shortcut", "quick-open:shift+shift"));
        assert_eq!(
            settings.effective_shortcut("quick-open"),
            Some("Shift+Shift")
        );
        assert!(!settings.apply("bind-shortcut", "find:Shift+Shift"));
        assert!(settings.apply("reset-shortcuts", ""));
        assert!(settings.custom_shortcuts.is_empty());
    }

    #[test]
    fn shortcut_normalization_and_sanitization_work() {
        assert_eq!(
            normalize_shortcut_combo("ctrl+shift+k").as_deref(),
            Some("Ctrl+Shift+K")
        );
        assert_eq!(
            normalize_shortcut_combo("Cmd + =").as_deref(),
            Some("Ctrl+=")
        );
        assert_eq!(
            normalize_shortcut_combo("Ctrl++").as_deref(),
            Some("Ctrl+=")
        );
        assert_eq!(
            normalize_shortcut_combo(r"meta+\").as_deref(),
            Some(r"Ctrl+\")
        );
        assert_eq!(normalize_shortcut_combo("f3").as_deref(), Some("F3"));
        assert_eq!(
            normalize_shortcut_combo("Alt+ArrowUp").as_deref(),
            Some("Alt+ArrowUp")
        );
        assert_eq!(
            normalize_shortcut_combo("shift + shift").as_deref(),
            Some("Shift+Shift")
        );

        assert_eq!(normalize_shortcut_combo("k"), None);
        assert_eq!(normalize_shortcut_combo("Shift"), None);
        assert_eq!(normalize_shortcut_combo("Ctrl+Shift+Shift"), None);
        assert_eq!(normalize_shortcut_combo("Alt+Shift+Shift"), None);
        assert_eq!(normalize_shortcut_combo("Shift+A"), None);
        assert_eq!(normalize_shortcut_combo("Escape"), None);
        assert_eq!(normalize_shortcut_combo("Ctrl+Escape"), None);
        assert_eq!(normalize_shortcut_combo("Ctrl+Tab"), None);
        assert_eq!(normalize_shortcut_combo("Ctrl+Shift+Tab"), None);
        assert_eq!(normalize_shortcut_combo("F2"), None);
        assert_eq!(normalize_shortcut_combo("Ctrl+Ctrl+K"), None);

        let dir = std::env::temp_dir().join(format!(
            "md-previewer-shortcuts-sanitize-{}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        fs::write(
            &path,
            r#"{"customShortcuts":{"quick-open":"ctrl+f","toggle-edit":"Ctrl+T","unknown":"Ctrl+K","close-tab":"Escape","refresh":"Ctrl+R","new-file":"ctrl+k"}}"#,
        )
        .unwrap();
        let loaded = Settings::load(&path);
        // quick-open 与 find 默认 Ctrl+F 冲突会被剔除；随后 toggle-edit=Ctrl+T 与退回默认的 quick-open=Ctrl+T 冲突也会被清理
        assert_eq!(loaded.effective_shortcut("quick-open"), Some("Ctrl+T"));
        assert_eq!(loaded.effective_shortcut("toggle-edit"), Some("Ctrl+E"));
        assert_eq!(loaded.effective_shortcut("new-file"), Some("Ctrl+K"));
        assert!(!loaded.custom_shortcuts.contains_key("unknown"));
        assert!(!loaded.custom_shortcuts.contains_key("close-tab"));
        assert!(!loaded.custom_shortcuts.contains_key("refresh"));

        // 合法互换（quick-open 与 toggle-edit 对调）应完整保留
        fs::write(
            &path,
            r#"{"customShortcuts":{"quick-open":"Ctrl+E","toggle-edit":"Ctrl+T"}}"#,
        )
        .unwrap();
        let swapped = Settings::load(&path);
        assert_eq!(swapped.effective_shortcut("quick-open"), Some("Ctrl+E"));
        assert_eq!(swapped.effective_shortcut("toggle-edit"), Some("Ctrl+T"));

        // Shift+Shift 应能正常持久化并在重启读取后保留
        let mut double_shift = Settings::default();
        assert!(double_shift.apply("bind-shortcut", "quick-open:Shift+Shift"));
        double_shift.save(&path).unwrap();
        let reloaded = Settings::load(&path);
        assert_eq!(
            reloaded.effective_shortcut("quick-open"),
            Some("Shift+Shift")
        );
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn hand_edited_width_is_clamped_on_load() {
        // settings.json 是外部输入，能被手工改坏；越界宽度会让开合侧栏时
        // 按这个值加减窗口尺寸，所以读取时就夹回可用区间
        let dir = std::env::temp_dir().join(format!(
            "md-previewer-sidebar-width-{}-{:?}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");

        fs::write(&path, "{\"sidebarWidth\": 100000}").unwrap();
        assert_eq!(Settings::load(&path).sidebar_width, SIDEBAR_WIDTH_MAX);
        fs::write(&path, "{\"sidebarWidth\": 0}").unwrap();
        assert_eq!(Settings::load(&path).sidebar_width, SIDEBAR_WIDTH_MIN);

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn settings_round_trip_through_disk_and_survive_a_corrupt_file() {
        let dir = std::env::temp_dir().join(format!(
            "md-previewer-settings-{}-{:?}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        let saved = Settings {
            open_mode: OpenMode::NewWindow,
            tab_mode: TabMode::Single,
            sidebar_open: true,
            sidebar_width: 340,
            author_mode: true,
            word_wrap: false,
            theme: ThemeChoice::Dark,
            palette: PaletteChoice::Sepia,
            reading_width: ReadingWidth::Wide,
            update_mirror: true,
            disable_all_shortcuts: true,
            disabled_shortcuts: vec!["close-tab".to_string(), "toggle-edit".to_string()],
            custom_shortcuts: BTreeMap::from([("quick-open".to_string(), "Ctrl+K".to_string())]),
        };

        saved.save(&path).unwrap();

        let raw = fs::read_to_string(&path).unwrap();
        assert!(raw.contains("\"openMode\": \"new-window\""), "{raw}");
        assert!(raw.contains("\"tabMode\": \"single\""), "{raw}");
        assert!(raw.contains("\"wordWrap\": false"), "{raw}");
        assert!(raw.contains("\"theme\": \"dark\""), "{raw}");
        assert!(raw.contains("\"palette\": \"sepia\""), "{raw}");
        assert!(raw.contains("\"readingWidth\": \"wide\""), "{raw}");
        assert!(raw.contains("\"updateMirror\": true"), "{raw}");
        assert!(raw.contains("\"disableAllShortcuts\": true"), "{raw}");
        assert!(raw.contains("\"sidebarWidth\": 340"), "{raw}");
        assert!(raw.contains("\"disabledShortcuts\": ["), "{raw}");
        assert!(raw.contains("\"customShortcuts\": {"), "{raw}");
        assert_eq!(Settings::load(&path), saved);

        fs::write(&path, "{ not json").unwrap();
        assert_eq!(Settings::load(&path), Settings::default());
        assert_eq!(
            Settings::load(&dir.join("absent.json")),
            Settings::default()
        );
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn a_partial_settings_file_fills_missing_fields_with_defaults() {
        let dir = std::env::temp_dir().join(format!(
            "md-previewer-settings-partial-{}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("settings.json");
        fs::write(&path, r#"{"tabMode":"single"}"#).unwrap();

        let loaded = Settings::load(&path);

        assert_eq!(loaded.tab_mode, TabMode::Single);
        assert_eq!(loaded.open_mode, OpenMode::NewTab);
        assert!(loaded.word_wrap);
        assert_eq!(loaded.theme, ThemeChoice::System);
        assert_eq!(loaded.palette, PaletteChoice::Default);
        assert_eq!(loaded.reading_width, ReadingWidth::Standard);
        assert!(!loaded.disable_all_shortcuts);
        assert!(loaded.disabled_shortcuts.is_empty());
        // 旧配置文件里没有 sidebarWidth，按默认宽度补上
        assert_eq!(loaded.sidebar_width, SIDEBAR_WIDTH as u32);
        let _ = fs::remove_dir_all(dir);
    }
}
