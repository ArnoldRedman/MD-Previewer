// 前端消息解析：IpcMessage / TabAction / FinderAction
use std::collections::HashMap;
use std::path::PathBuf;

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum FinderAction {
    Create { folder: PathBuf, kind: String },
    Terminal { folder: PathBuf },
}

pub(crate) fn parse_finder_action(value: &str) -> Option<FinderAction> {
    let url = url::Url::parse(value).ok()?;
    if url.scheme() != "mdpreviewer" || url.host_str() != Some("finder") {
        return None;
    }
    let query = url.query_pairs().collect::<HashMap<_, _>>();
    let folder = PathBuf::from(query.get("path")?.as_ref());
    match query.get("action")?.as_ref() {
        "create" => Some(FinderAction::Create {
            folder,
            kind: query
                .get("kind")
                .map(|value| value.to_string())
                .unwrap_or_else(|| "md".to_string()),
        }),
        "terminal" => Some(FinderAction::Terminal { folder }),
        _ => None,
    }
}
// 带阅读位置的消息用 f64，所以这里只能派 PartialEq
#[derive(Debug, PartialEq)]
pub(crate) enum IpcMessage {
    NewFile,
    OpenFile,
    OpenRecent(usize),
    OpenDoc(PathBuf),
    ForgetRecent(PathBuf),
    ClearRecent,
    RevealPath(PathBuf),
    OpenLocalLink(String),
    /// 切换或关闭标签；活动标签有未保存正文时随消息带上，先落盘再执行动作
    TabAction {
        action: TabAction,
        id: u64,
        content: Option<String>,
    },
    SetSetting {
        key: String,
        value: String,
    },
    LocateTab(u64),
    RevealTab(u64),
    RenderPreview(String),
    RenderReleaseNotes(String),
    ConvertEncoding {
        encoding: String,
        content: String,
    },
    SaveAs(String),
    Save(String),
    ExportHtml(String),
    ExportImage(String),
    /// 关窗前请求页面保存，页面发现没有脏内容时回这条，事件循环据此继续退出
    SaveSkipped,
    DirtyChanged(bool),
    /// 页面手动切换预览/编辑模式；按标签记住，切回来时恢复
    EditMode(bool),
    /// 某个标签的阅读位置（0~1）：带着标签 id，只有已记住的文件会被落盘
    ReadingProgress {
        tab_id: u64,
        progress: f64,
    },
    /// 某个标签的正文缩放（百分比）：同上，只有已记住的文件单独记，别的文件走全局缩放
    ReadingZoom {
        tab_id: u64,
        zoom: f64,
    },
    /// 提示条上的"仍按 Markdown 渲染"：这次不要按纯文本降级
    RenderMarkdownAnyway,
    /// 点书签按钮：记住/不记住当前文件的阅读位置，带上点击时的进度和缩放
    RememberPosition {
        remember: bool,
        progress: f64,
        /// 旧消息格式没有这一段，缺省表示这次不记缩放
        zoom: Option<f64>,
    },
    /// 切换当前文档的段落书签
    ToggleBookmark {
        block_index: usize,
        excerpt: String,
    },
    /// 从大纲移除指定 ID 的段落书签
    RemoveBookmark(String),
    ExternalChangeResolved {
        dirty: bool,
    },
    /// 页内冲突条点击「加载磁盘版本」：放弃未保存编辑并重读磁盘
    ExternalChangeDiscard,
    /// Ctrl+Shift+T：重新打开最近关闭的标签
    ReopenClosedTab,
    Print,
    Ready,
    Refresh,
    SetEncoding(String),
    SelfUpdate(String),
    LogError(String),
    OpenLog,
    ClearLog,
    SidebarUp,
    SidebarOpenFolder,
    SidebarLocateActive,
    SidebarCollapseAll,
    SidebarRefresh,
    SidebarToggleDir(PathBuf),
    SidebarCreateFile {
        dir: PathBuf,
        name: String,
    },
    SidebarCreateDir {
        dir: PathBuf,
        name: String,
    },
    SidebarRename {
        path: PathBuf,
        new_name: String,
    },
    SidebarDelete(PathBuf),
    QuickOpenList,
    PluginList,
    PluginToggle {
        id: String,
        enable: bool,
        approve_permissions: bool,
    },
    PluginSetSetting {
        id: String,
        key: String,
        value: serde_json::Value,
    },
    PluginSetTheme(Option<String>),
    PluginInstallLocal(String),
    PluginReloadAll,
    PluginUninstall(String),
    PluginOpenDir,
    PluginRegistryFetch {
        force: bool,
    },
    PluginRegistrySave(String),
    PluginInstallMarket(String),
    PluginSanitizeHtml {
        req_id: String,
        html: String,
    },
    PluginExportFile {
        plugin_id: String,
        suggested_name: String,
        content: String,
    },
    PluginOpenRef(String),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum TabAction {
    Activate,
    Close,
    CloseOthers,
    CloseLeft,
    CloseRight,
    CloseAll,
    TogglePin,
}

pub(crate) fn parse_ipc_message(body: &str) -> Option<IpcMessage> {
    let exact = match body {
        "new-file" => Some(IpcMessage::NewFile),
        "open" => Some(IpcMessage::OpenFile),
        "clear-recent" => Some(IpcMessage::ClearRecent),
        "dirty:1" => Some(IpcMessage::DirtyChanged(true)),
        "dirty:0" => Some(IpcMessage::DirtyChanged(false)),
        "edit-mode:1" => Some(IpcMessage::EditMode(true)),
        "edit-mode:0" => Some(IpcMessage::EditMode(false)),
        "external-change:dirty" => Some(IpcMessage::ExternalChangeResolved { dirty: true }),
        "external-change:clean" => Some(IpcMessage::ExternalChangeResolved { dirty: false }),
        "external-change:discard" => Some(IpcMessage::ExternalChangeDiscard),
        "reopen-tab" => Some(IpcMessage::ReopenClosedTab),
        "print" => Some(IpcMessage::Print),
        "ready" => Some(IpcMessage::Ready),
        "refresh" => Some(IpcMessage::Refresh),
        "save-skipped" => Some(IpcMessage::SaveSkipped),
        "render-markdown-anyway" => Some(IpcMessage::RenderMarkdownAnyway),
        "open-log" => Some(IpcMessage::OpenLog),
        "clear-log" => Some(IpcMessage::ClearLog),
        "sidebar-up" => Some(IpcMessage::SidebarUp),
        "sidebar-open-folder" => Some(IpcMessage::SidebarOpenFolder),
        "sidebar-locate-active" => Some(IpcMessage::SidebarLocateActive),
        "sidebar-collapse-all" => Some(IpcMessage::SidebarCollapseAll),
        "sidebar-refresh" => Some(IpcMessage::SidebarRefresh),
        "quick-open-list" => Some(IpcMessage::QuickOpenList),
        "plugin-list" => Some(IpcMessage::PluginList),
        "plugin-reload-all" => Some(IpcMessage::PluginReloadAll),
        "plugin-open-dir" => Some(IpcMessage::PluginOpenDir),
        _ => None,
    };
    if exact.is_some() {
        return exact;
    }
    if let Some(content) = body.strip_prefix("save-as\n") {
        return Some(IpcMessage::SaveAs(content.to_string()));
    }
    if let Some(html) = body.strip_prefix("export-html\n") {
        return Some(IpcMessage::ExportHtml(html.to_string()));
    }
    if let Some(png_b64) = body.strip_prefix("export-image\n") {
        return Some(IpcMessage::ExportImage(png_b64.to_string()));
    }
    let (prefix, rest) = body.split_once(':')?;
    let message = match prefix {
        "log-error" => IpcMessage::LogError(rest.to_string()),
        "open-recent" => IpcMessage::OpenRecent(rest.parse().ok()?),
        "open-doc" => IpcMessage::OpenDoc(PathBuf::from(rest)),
        "forget-recent" => IpcMessage::ForgetRecent(PathBuf::from(rest)),
        "reveal-path" => IpcMessage::RevealPath(PathBuf::from(rest)),
        "open-local-link" => IpcMessage::OpenLocalLink(rest.to_string()),
        "tab-action" => {
            let (header, content) = rest
                .split_once('\n')
                .map(|(header, content)| (header, Some(content.to_string())))
                .unwrap_or((rest, None));
            let (action, id) = header.split_once(':')?;
            let action = match action {
                "activate" => TabAction::Activate,
                "close" => TabAction::Close,
                "close-others" => TabAction::CloseOthers,
                "close-left" => TabAction::CloseLeft,
                "close-right" => TabAction::CloseRight,
                "close-all" => TabAction::CloseAll,
                "toggle-pin" => TabAction::TogglePin,
                _ => return None,
            };
            IpcMessage::TabAction {
                action,
                id: id.parse().ok()?,
                content,
            }
        }
        "set-setting" => {
            let (key, value) = rest.split_once('=')?;
            IpcMessage::SetSetting {
                key: key.to_string(),
                value: value.to_string(),
            }
        }
        "locate-tab" => IpcMessage::LocateTab(rest.parse().ok()?),
        "reveal-tab" => IpcMessage::RevealTab(rest.parse().ok()?),
        "render-preview" => IpcMessage::RenderPreview(rest.to_string()),
        "render-release-notes" => IpcMessage::RenderReleaseNotes(rest.to_string()),
        "convert-encoding" => {
            let (encoding, content) = rest.split_once('\n')?;
            IpcMessage::ConvertEncoding {
                encoding: encoding.to_string(),
                content: content.to_string(),
            }
        }
        "save" => IpcMessage::Save(rest.to_string()),
        "set-encoding" => IpcMessage::SetEncoding(rest.to_string()),
        // 标签 id 和比例一起报来：位置要记在真正滚动过的那个文档上
        "reading-progress" => {
            let (tab_id, progress) = rest.split_once(':')?;
            IpcMessage::ReadingProgress {
                tab_id: tab_id.parse().ok()?,
                progress: progress.parse().ok()?,
            }
        }
        // 页面点书签时把当前位置和缩放一起带上，不用等下一次变化才拿到
        "remember-position" => {
            let mut fields = rest.split('\n');
            let remember = fields.next().unwrap_or("0");
            let progress = fields.next().unwrap_or("0").parse().unwrap_or(0.0);
            IpcMessage::RememberPosition {
                remember: remember == "1",
                progress,
                zoom: fields.next().and_then(|zoom| zoom.parse().ok()),
            }
        }
        "toggle-bookmark" => {
            let (idx_raw, excerpt) = rest.split_once('\n')?;
            IpcMessage::ToggleBookmark {
                block_index: idx_raw.parse().ok()?,
                excerpt: excerpt.to_string(),
            }
        }
        "remove-bookmark" => IpcMessage::RemoveBookmark(rest.to_string()),
        // 标签 id 和缩放一起报来：缩放要记在真正被调过缩放的那个文档上
        "reading-zoom" => {
            let (tab_id, zoom) = rest.split_once(':')?;
            IpcMessage::ReadingZoom {
                tab_id: tab_id.parse().ok()?,
                zoom: zoom.parse().ok()?,
            }
        }
        "self-update" => IpcMessage::SelfUpdate(rest.to_string()),
        "sidebar-toggle-dir" => IpcMessage::SidebarToggleDir(PathBuf::from(rest)),
        "sidebar-delete" => IpcMessage::SidebarDelete(PathBuf::from(rest)),
        "sidebar-create-file" => {
            let (dir, name) = rest.split_once('\n')?;
            IpcMessage::SidebarCreateFile {
                dir: PathBuf::from(dir),
                name: name.to_string(),
            }
        }
        "sidebar-create-dir" => {
            let (dir, name) = rest.split_once('\n')?;
            IpcMessage::SidebarCreateDir {
                dir: PathBuf::from(dir),
                name: name.to_string(),
            }
        }
        "sidebar-rename" => {
            let (path, new_name) = rest.split_once('\n')?;
            IpcMessage::SidebarRename {
                path: PathBuf::from(path),
                new_name: new_name.to_string(),
            }
        }
        "plugin-toggle" => {
            let payload: serde_json::Value = serde_json::from_str(rest).ok()?;
            IpcMessage::PluginToggle {
                id: payload.get("id")?.as_str()?.to_string(),
                enable: payload.get("enable")?.as_bool()?,
                approve_permissions: payload
                    .get("approvePermissions")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
            }
        }
        "plugin-set-setting" => {
            let payload: serde_json::Value = serde_json::from_str(rest).ok()?;
            IpcMessage::PluginSetSetting {
                id: payload.get("id")?.as_str()?.to_string(),
                key: payload.get("key")?.as_str()?.to_string(),
                value: payload.get("value")?.clone(),
            }
        }
        "plugin-set-theme" => {
            let trimmed = rest.trim();
            IpcMessage::PluginSetTheme((!trimmed.is_empty()).then(|| trimmed.to_string()))
        }
        "plugin-install-local" => IpcMessage::PluginInstallLocal(rest.trim().to_string()),
        "plugin-uninstall" => IpcMessage::PluginUninstall(rest.trim().to_string()),
        "plugin-registry-fetch" => IpcMessage::PluginRegistryFetch {
            force: rest.trim() == "1",
        },
        "plugin-registry-save" => IpcMessage::PluginRegistrySave(rest.to_string()),
        "plugin-install-market" => IpcMessage::PluginInstallMarket(rest.to_string()),
        "plugin-sanitize" => {
            let (req_id, html) = rest.split_once('\n')?;
            IpcMessage::PluginSanitizeHtml {
                req_id: req_id.to_string(),
                html: html.to_string(),
            }
        }
        "plugin-export" => {
            let payload: serde_json::Value = serde_json::from_str(rest).ok()?;
            IpcMessage::PluginExportFile {
                plugin_id: payload.get("pluginId")?.as_str()?.to_string(),
                suggested_name: payload
                    .get("suggestedName")
                    .and_then(|v| v.as_str())
                    .unwrap_or("export.txt")
                    .to_string(),
                content: payload.get("content")?.as_str()?.to_string(),
            }
        }
        "plugin-open-ref" => IpcMessage::PluginOpenRef(rest.to_string()),
        _ => return None,
    };
    Some(message)
}
