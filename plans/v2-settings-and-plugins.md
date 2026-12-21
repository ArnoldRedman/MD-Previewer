# MD Previewer v2 架构设计：独立设置中心与插件市场

> 状态：待确认（Design Draft）  
> 目标范围：桌面端（Windows / macOS / Linux）；移动端继续保持只读轻量与 Android 无 `INTERNET` 权限约束。

---

## 1. 背景与设计目标

当前桌面端有两个明显瓶颈：
1. **设置承载空间见顶**：设置 UI 挤在右上角 320px 宽的 `.settings-popover` 浮窗里，已经塞了外观、阅读、标签模式、作者模式、更新、日志和 17+ 条自定义快捷键，无法继续承载插件管理、权限审查、插件市场与插件自身配置。
2. **格式与功能扩展全靠硬编码**：每新增一种文件格式预览（如 `.proto` 结构视图、代码语法高亮、自定义导出、自定义主题）都要改 Rust 源码重新发版。

### 核心目标
- **独立设置中心**：将设置浮窗升级为应用内居中大面板（类似 Obsidian），左侧分类导航 + 右侧配置区 + 顶部全局检索，不占文档标签位，与多标签/拆窗完全正交。
- **两级权限插件架构**：
  - **Level 1（沙箱级）**：格式预览渲染器、语法高亮、主题 CSS，默认在拿不到 `window.ipc` 的隔离 Worker 中运行，HTML 产物经既有 `sanitize.rs` 白名单消毒。
  - **Level 2（声明式能力级）**：工具栏动作、命令面板、文档变换、受控导出，必须在 `manifest.json` 中显式声明权限，通过受控桥接调用，安装/升级新增权限时向用户确认。
- **零服务器插件市场**：默认拉取 GitHub 静态索引 `registry.json`（复用现有 `gh-proxy` 镜像开关 + SHA256 校验），支持添加自定义第三方源和本地文件夹 / `.zip` 导入。
- **守住项目红线**（见 `ARCHITECTURE.md`）：
  - 启动应用与打开文档**绝不**发起任何网络请求（市场仅在用户主动打开/刷新时请求）。
  - 首屏 HTML 仍为空壳，不因插件系统拖慢冷启动或撞 WebView2 2MiB 上限。
  - 所有不可信渲染 HTML 必须经过 `sanitize.rs` 消毒。
  - 继续保持零前端打包器路线（直接维护 `frontend/js/*.js` 与 `frontend/page.css`）。

### 非目标
- 不支持 Rust 原生动态库（`.dll` / `.so` / `.dylib`）插件。
- 移动端（iOS / Android）本期不引入插件系统与在线市场。
- 不自建中心化后端服务或账号体系。

---

## 2. 独立设置中心设计（替代 `.settings-popover`）

### 2.1 交互形态与布局

- **入口**：工具栏齿轮按钮 `#btn-settings`、新增快捷键 `Ctrl+,`（纳入 `DEFAULT_SHORTCUTS`，支持自定义与禁用）。
- **视觉形态**：全窗口半透明遮罩 `#settings-backdrop` + 居中大面板 `#settings-modal`：
  - 桌面宽屏：`width: min(980px, 90vw)`，`height: min(720px, 86vh)`，双栏（左导航 210px + 右内容自适应）。
  - 窄视口（`<= 680px`）：左导航自动折叠为顶部横向可滚动分类条，主内容单列排布，确保零横向溢出。
- **关闭逻辑**：点遮罩、点右上角 `×` 或按 `Esc` 关闭。当处于快捷键录制或二级确认弹窗时，`Esc` 仅取消当前子操作，不直接关闭整个设置中心。

```text
+-------------------------------------------------------------------+
|  设置                          [🔍 搜索设置、快捷键、插件...]  ×  |
+-------------------+-----------------------------------------------+
|  外观与阅读       |  外观                                         |
|  常规与编辑       |  +-----------------------------------------+  |
|  快捷键           |  | 主题           [ 跟随 ] [ 浅色 ] [ 深色 ]|  |
|  ───────────────  |  | 阅读色板       [ 默认 ] [ 暖纸 ] [ 墨灰 ]|  |
|  已安装插件  (3)  |  | 插件主题       [ 下拉选择已启用主题... ] |  |
|  插件市场   (1↑)  |  | 阅读栏宽       [窄][标准][宽][全宽]      |  |
|  ───────────────  |  +-----------------------------------------+  |
|  更新与诊断       |                                               |
+-------------------+-----------------------------------------------+
```

### 2.2 信息架构（6 个一级分类）

| 分类 ID | 名称 | 包含项 |
|---|---|---|
| `appearance` | 外观与阅读 | 主题、阅读色板、插件主题切换、阅读栏宽、作者模式、默认缩放重置 |
| `general` | 常规与编辑 | 打开方式（新标签/新窗口）、标签模式（累积/单标签）、编辑自动换行、侧栏/文件列表说明 |
| `shortcuts` | 快捷键 | 全部快捷键总开关、独立筛选框、既有 18+ 项快捷键绑定/启停/单项重置/全部重置、**插件注册命令快捷键** |
| `plugins` | 已安装插件 | 已安装列表（启停开关、版本/权限标签、展开插件私有配置、热重载、卸载）、顶部动作栏（从本地安装 `.zip`/目录、打开插件目录、全部检查更新） |
| `marketplace` | 插件市场 | 搜索框 + 分类筛选（全部 / 格式预览 / 语法高亮 / 主题 / 工具导出）+ 来源筛选 + 刷新与「管理市场源」弹窗；点击卡片展开详情（简介/README、扩展名、权限清单、SHA256、来源、安装/升级/卸载） |
| `about` | 更新与诊断 | 当前版本、更新镜像开关（同时作用于应用更新与 GitHub 插件源）、检查更新按钮、运行日志（≤5KB 打开/清空） |

### 2.3 现有功能与测试兼容策略

- 保留核心按钮与属性约定：`#btn-settings`、`#btn-check-update`、`#btn-open-log`、`#btn-clear-log`、`[data-setting]`、`[data-shortcut-bind]`、`[data-shortcut-toggle]`、`[data-shortcut-reset]`。
- 彻底移除旧的 `.settings-popover` 浮窗定位样式，改用 `#settings-modal` 统一管理；同步更新以下依赖旧 DOM 结构的验证脚本：
  - `scripts/verify-shortcuts-settings-logs.mjs`
  - `scripts/verify-auto-update.mjs`
  - `scripts/verify-csv-palette-quickopen.mjs`
  - `scripts/verify-ux-improvements.mjs`
  - `scripts/verify-desktop-edit-topbar.mjs`
  - `scripts/verify-encoding-convert.mjs`

---

## 3. 插件架构与两级权限安全模型

### 3.1 目录与持久化布局

全部数据落在现有 `config_dir()` 下，插件状态与 `settings.json` 解耦，避免污染既有配置结构：

```text
<config_dir>/
  settings.json                # 保持现有结构不变
  plugins.json                 # 插件状态：启用列表、已批准权限快照、插件私有配置、市场源配置
  plugin-registry-cache.json   # 市场索引缓存（含拉取时间与各源数据，离线可读）
  plugins/
    <plugin-id>/
      manifest.json            # 插件清单（严格 schema 校验）
      main.js                  # 可选：渲染器或能力入口脚本
      style.css                # 可选：主题或预览样式
      README.md                # 可选：说明文档
```

`plugins.json` 结构示例：

```json
{
  "version": 1,
  "registries": [
    {
      "id": "official",
      "name": "MD Previewer 官方源",
      "url": "https://raw.githubusercontent.com/ArnoldRedman/md-preview-plugins/main/registry.json",
      "builtin": true,
      "enabled": true
    }
  ],
  "installed": {
    "proto-viewer": {
      "enabled": true,
      "source": "official",
      "installedVersion": "1.0.0",
      "sha256": "abc123...",
      "approvedPermissions": [],
      "localLinkPath": null,
      "settings": {
        "showFieldNumbers": true
      }
    }
  }
}
```

> 说明：`localLinkPath` 用于开发者本地文件夹调试（不复制目录，支持设置页一键热重载）；普通安装与 `.zip` 导入均解压落盘到 `plugins/<id>/`。

### 3.2 `manifest.json` 规范（schemaVersion = 1）

```json
{
  "schemaVersion": 1,
  "id": "proto-viewer",
  "name": "Protobuf 结构化预览",
  "version": "1.0.0",
  "minAppVersion": "2.0.0",
  "author": "ArnoldRedman",
  "description": "为 .proto 文件提供语法高亮与 message/enum/service 大纲视图",
  "category": "format",
  "tier": "sandbox",
  "permissions": [],
  "entry": "main.js",
  "style": "style.css",
  "contributes": {
    "extensions": ["proto"],
    "defaultView": "preview",
    "themes": [],
    "commands": []
  },
  "settingsSchema": [
    {
      "key": "showFieldNumbers",
      "type": "boolean",
      "label": "显示字段编号",
      "default": true
    }
  ]
}
```

**强校验规则（Rust 侧 `src/plugins/manifest.rs`）**：
- `id` 仅允许 `^[a-z0-9][a-z0-9-]{1,47}$`（防路径穿越与命名冲突）。
- `entry` / `style` 必须为插件目录内相对路径，禁止 `..`、盘符、协议前缀。
- `tier: "sandbox"` 时 `permissions` 必须为空数组；`tier: "capability"` 时 `permissions` 只能包含系统白名单枚举。
- 单插件 `main.js` ≤ 2MB、`style.css` ≤ 256KB、总解压体积 ≤ 10MB、文件数 ≤ 100。

### 3.3 两级权限安全模型

#### Level 1：`tier = "sandbox"`（纯渲染 / 高亮 / 主题，零敏感权限）

1. **主题插件（纯 CSS）**：
   - 无 JS 执行；Rust/前端对 `style.css` 拦截外部资源加载（拒绝 `@import` 与 `url(http...)` / `url(file...)`），包装作用域后注入 `<style data-plugin-theme="<id>">`。
2. **格式渲染与高亮插件（隔离 Web Worker）**：
   - 宿主以独立 Blob Web Worker 启动插件 `main.js`：
     - Worker 内**没有** `window`、`document`、`window.ipc`、`localStorage`，物理隔绝一切宿主 IPC 与 DOM 篡改。
     - Worker 启动前覆写/置空 `fetch`、`XMLHttpRequest`、`WebSocket`、`EventSource`、`importScripts`（保证打开文档零外连网络请求）。
   - **渲染管线**：
     ```text
     打开文档 (Rust 读盘)
       → 检查是否命中已启用插件的 contributes.extensions（多插件冲突时按用户优先级/先启用者）
       → 前端把 { raw, fileName, ext, theme, settings } postMessage 给该插件 Worker
       → Worker 在 2000ms 内返回 { html, outline?: [...], fullWidth?: bool }
       → 宿主把 html 送往 Rust `sanitize.rs` 白名单消毒（新增受控 data-*/class 白名单供结构视图交互，绝不放行 script/event handler/javascript:）
       → 挂载到 #preview；若 Worker 抛错或超时，立刻 terminate() 并自动降级为内置纯文本视图 + 顶部非阻塞提示条
     ```
   - **样式与轻交互**：
     - 静态样式由插件 `style.css` 提供（自动以 `.mdp-plugin-root[data-plugin-id="<id>"]` 限域，避免污染宿主 UI）。
     - 折叠/展开优先用原生 `<details><summary>`，无需在主页面跑插件脚本。

#### Level 2：`tier = "capability"`（声明式能力插件）

- **代码仍在隔离 Worker 中运行**，不直接注入主页面 DOM，避免绕过权限审计直接调 `window.ipc.postMessage`。
- 所有能力通过受控 RPC 协议向主页面 `PluginBridge` 发起，由 `PluginBridge` 和 Rust 宿主双重校验 `approvedPermissions`：

| 权限 ID | 含义 | 安全约束 |
|---|---|---|
| `doc:read` | 读取当前文档原文、文件名、扩展名、字数 | 仅限当前活动标签，不能遍历磁盘其它文件 |
| `doc:transform` | 将转换后的文本写入当前编辑器 | 仅在用户主动触发命令时生效，进入编辑器撤销栈、标脏，**不直接静默覆盖磁盘** |
| `ui:command` | 在命令面板 / 工具栏「插件动作」菜单注册按钮 | 仅声明式元数据（标题、图标、快捷键），不可任意改写宿主 DOM |
| `export:file` | 导出转换结果到用户指定文件 | 必须经 Rust `rfd::FileDialog::save_file` 由用户亲自选定保存路径与文件名 |
| `clipboard:write` | 复制生成文本/富文本到剪贴板 | 仅允许在用户显式点击命令的 5 秒交互窗口内调用 |

- **永不开放的红线能力**：任意路径读写/删除、执行外部进程、访问网络、修改应用设置/更新链路、访问 `window.ipc`。
- **升级权限复核**：插件升级时若新版本请求的 `permissions` 超出 `approvedPermissions` 子集，宿主自动将其置为「待确认权限（已暂停）」，用户重新同意后才恢复启用。

### 3.4 与既有文档/侧栏/打开链路的联动

1. **目录列举与文件选择器（`src/paths.rs` + `src/sidebar.rs`）**：
   - `PluginManager::listed_extensions()` 聚合所有已启用插件的 `contributes.extensions`。
   - 侧栏目录树、快速打开、`Ctrl+O` 对话框自动识别这些后缀，不再需要为每种格式改 `TEXT_EXTENSIONS`。
2. **默认视图模式（`src/session.rs`）**：
   - `session.open` 判定 `default_edit_mode` 时查询插件扩展名：若命中 `defaultView == "preview"` 的格式插件，则和 `.md`/`.json`/`.csv` 一样默认打开预览视图，仍可随时切编辑/分栏。
3. **实时预览与外部变更（`src/app/document.rs`）**：
   - 编辑或分栏预览时同样走该插件的渲染管线（带防抖与请求序号丢弃过期响应），文件外部修改保护机制完全复用。

---

## 4. 插件市场与分发协议

### 4.1 静态索引 `registry.json` 规范

零服务器架构：官方维护一个公开 GitHub 仓库（如 `ArnoldRedman/md-preview-plugins`），通过 PR 审核合入插件并发布/指向 release `.zip` 资产。

```json
{
  "schemaVersion": 1,
  "updatedAt": "2026-12-21T00:00:00Z",
  "plugins": [
    {
      "id": "proto-viewer",
      "name": "Protobuf 结构化预览",
      "author": "ArnoldRedman",
      "summary": "为 .proto 文件提供语法高亮与 message/enum/service 大纲视图",
      "category": "format",
      "tags": ["proto", "protobuf", "idl"],
      "extensions": ["proto"],
      "tier": "sandbox",
      "permissions": [],
      "latestVersion": "1.0.0",
      "minAppVersion": "2.0.0",
      "downloadUrl": "https://github.com/ArnoldRedman/md-preview-plugins/releases/download/proto-viewer-v1.0.0/proto-viewer-1.0.0.zip",
      "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "sizeBytes": 18432,
      "homepage": "https://github.com/ArnoldRedman/md-preview-plugins/tree/main/plugins/proto-viewer",
      "readmeUrl": "https://raw.githubusercontent.com/ArnoldRedman/md-preview-plugins/main/plugins/proto-viewer/README.md"
    }
  ]
}
```

### 4.2 多源与网络策略

- **按需联网**：仅用户主动打开「插件市场」或点击「刷新 / 检查更新 / 安装」时，由 Rust 后台线程发起 HTTPS 请求；平时打开应用和阅读文档零请求。
- **镜像复用**：当 `settings.update_mirror == true` 且目标为 `github.com` / `raw.githubusercontent.com` 时，自动套用现有 `updater::mirror_url`（`https://gh-proxy.com/`）。
- **自定义源约束**：
  - URL 必须为 `https://`。
  - 第三方源卡片显式标注来源名；当第三方源插件与官方源同 `id` 时，默认以官方源优先，不允许静默覆盖已安装的官方插件。
- **离线缓存**：成功拉取后写入 `plugin-registry-cache.json`，断网时仍可浏览上次缓存列表与已安装插件。

### 4.3 安装、校验与热生效流程（Rust 侧执行）

```text
用户点击「安装 / 升级」
  1. 前端校验 minAppVersion，并弹出确认层展示：来源、tier、permissions 清单
  2. 用户确认 → IPC 发给 Rust → 后台线程下载 .zip（限流/上限 10MB，回报进度）
  3. 计算 SHA256 与索引比对（不一致直接删除临时文件并报错）
  4. 解压至 plugins/.staging-<id>-<pid>/：
     - 拒绝任何含 .. / 绝对路径 / 符号链接的 Zip 条目（防 Zip Slip）
     - 校验总文件数 <= 100、总解压字节 <= 10MB
     - 解析并强校验 manifest.json（id 必须与目标一致）
  5. 原子替换 plugins/<id>/，更新 plugins.json，清理 staging 目录
  6. Workspace 向所有已打开窗口广播更新：刷新插件列表、重新初始化对应 Worker、刷新侧栏与当前文档（若当前文档匹配该插件后缀）
```

---

## 5. 代码模块规划与 IPC 设计

### 5.1 Rust 后端新增/调整

| 模块 | 职责 |
|---|---|
| `src/plugins/mod.rs`（新增） | `PluginManager`：加载 `plugins.json` 与扫描 `plugins/`，提供启停、配置读写、聚合扩展名、多窗口状态快照序列化 |
| `src/plugins/manifest.rs`（新增） | `PluginManifest`、`PluginTier`、`PluginPermission`、semver 比较与严格校验 |
| `src/plugins/installer.rs`（新增） | 拉取多源 `registry.json`（含缓存与镜像）、下载 `.zip`、SHA256 校验、防 Zip Slip 解压、本地导入（`.zip` 或文件夹）、卸载 |
| `src/sanitize.rs`（小改） | 复用现有消毒器，开放插件安全视图需要的极少量语义标签/类名白名单（如 `<details>`/`<summary>`/`data-plugin-*`），保持 XSS 测试 100% 严格 |
| `src/paths.rs` / `src/sidebar.rs` / `src/session.rs`（小改） | 接入已启用插件的 `extensions` 与 `defaultView` |
| `src/ipc.rs` & `src/app/dispatch.rs` & `src/workspace.rs` | 新增插件与市场 IPC 消息分发、后台线程进度事件 `UserEvent::Plugin*`、多窗口插件状态广播 |

**Cargo 依赖增量评估**：
- 新增 `zip`（`default-features = false, features = ["deflate"]`）与 `sha2`（纯 Rust，无原生系统库依赖）。
- `ureq` 已在 Windows / Linux 启用；macOS 侧补齐同版本 `ureq`（`native-tls` 或 `rustls`），使三端共享同一套市场拉取代码。

### 5.2 前端新增/调整

| 文件 | 职责 |
|---|---|
| `frontend/page.html` & `frontend/page.css` | 替换 `.settings-popover` 为 `#settings-backdrop` + `#settings-modal` 独立设置中心骨架与响应式样式 |
| `frontend/js/settings-update.js` | 负责独立设置中心开关、左侧导航切换、顶部搜索过滤、外观/常规/快捷键/更新/日志面板 |
| `frontend/js/plugins.js`（新增） | 负责 `PluginHost`（Worker 生命周期、超时熔断、主题 CSS 注入）、`PluginBridge`（权限白名单代理）、以及设置中心内「已安装插件」与「插件市场」UI |
| `src/assets.rs` & `scripts/desktop-page.mjs` | 注册新增 `frontend/js/plugins.js`（保持清单一致测试通过） |

### 5.3 新增 IPC 协议（沿用既有风格）

- **前端 → Rust**：
  - `plugin-list`：请求当前已安装插件与脚本载荷摘要
  - `plugin-toggle:<id>\n<0|1>`：启用/禁用插件
  - `plugin-set-setting:<json>`：更新插件私有配置
  - `plugin-install-market:<json>`：按索引项下载校验并安装/升级
  - `plugin-install-local:<mode>`：弹出 `rfd` 选择本地 `.zip` 或目录（`copy` / `link`）
  - `plugin-reload:<id>`：热重载插件源码与清单
  - `plugin-uninstall:<id>`：卸载并清理目录
  - `plugin-open-dir`：在文件管理器打开 `plugins/` 目录
  - `plugin-registry-fetch:<force>`：拉取所有已启用市场源（`0` 允许读缓存，`1` 强制联网刷新）
  - `plugin-registry-save:<json>`：增删改自定义市场源
  - `plugin-sanitize:<reqId>\n<pluginId>\n<html>`：请求 Rust `sanitize.rs` 消毒插件渲染 HTML
  - `plugin-export:<json>`：在校验 `export:file` 权限后弹 `rfd` 保存导出内容
- **Rust → 前端**：
  - `window.__setPlugins(state)`
  - `window.__setPluginMarket(state)`
  - `window.__onPluginProgress(id, stage, percent)`
  - `window.__onPluginSanitized(reqId, safeHtml)`

---

## 6. 首批官方参考插件（验证体系并立即可用）

为确保 API 经得起真实场景检验，同步交付 3 个官方示例插件：
1. **`proto-viewer`（`format` / `sandbox`）**：解析 `.proto` 的 `package`、`import`、`message`、`enum`、`service`、`rpc`，渲染语法高亮与可折叠结构视图，并输出侧栏大纲跳转。
2. **`code-highlight`（`highlight` / `sandbox`）**：通用源码高亮预览插件，覆盖常见配置与源码扩展名（支持用户在插件设置中勾选要接管预览的后缀）。
3. **`theme-nord`（`theme` / `sandbox`）**：纯 CSS 主题示例，验证外观页的插件主题切换与作用域隔离。

---

## 7. 分阶段实施路线与验收标准

每阶段独立可交付、独立跑通 `./scripts/verify.sh`，避免一次性巨型 diff 失控：

### Phase 1：独立设置中心重构（零新增依赖）
- **改动**：`frontend/page.html`、`frontend/page.css`、`frontend/js/settings-update.js`、`src/i18n.rs`、`src/page.rs`、`src/settings.rs`（新增 `Ctrl+,`）及受影响的 Playwright 验证脚本。
- **验收场景**：
  1. 点击 `#btn-settings` 或按 `Ctrl+,` 打开居中独立设置面板，左侧 6 个分类可切换，顶栏搜索可实时筛选设置项与快捷键。
  2. 既有的外观/色板/栏宽/作者模式/快捷键录制/检查更新/日志功能全部正常工作，录制快捷键时按 `Esc` 只取消录制不关面板。
  3. 桌面宽屏（1440px）、中等（1030px）与窄视口（480px）均无文字溢出、遮挡或横向滚动条。
  4. `./scripts/verify.sh` 全绿。

### Phase 2：本地插件引擎 + 两级沙箱运行时
- **改动**：`src/plugins/mod.rs`、`src/plugins/manifest.rs`、`src/ipc.rs`、`src/app/`、`src/paths.rs`、`src/sidebar.rs`、`src/session.rs`、`frontend/js/plugins.js`。
- **验收场景**：
  1. 放入本地插件目录并启用后，侧栏「当前文件夹」、快速打开与打开对话框自动识别插件声明的扩展名，双击即走插件渲染预览。
  2. 恶意插件测试：尝试访问 `window.ipc`、外连 `fetch`、返回 `<script>/<img onerror>`、死循环超时（>2s），均被拦截或熔断并安全降级为纯文本。
  3. Level 2 权限测试：未声明 `export:file` 的插件调用导出被拒绝；升级新增权限后插件自动暂停等待重新确认。
  4. 多窗口场景下在窗口 A 启停插件，窗口 B 同步生效；新增 Rust 单测 + Playwright 插件沙箱验证脚本并纳入 `verify.sh`。

### Phase 3：插件市场（GitHub 静态索引 + 自定义源 + Zip 安装）
- **改动**：`Cargo.toml`（加 `zip`、`sha2`、macOS `ureq`）、`src/plugins/installer.rs`、`frontend/js/plugins.js` 市场页与源管理 UI。
- **验收场景**：
  1. 启动应用与打开文档时零网络请求；进入「插件市场」才触发索引拉取，开启镜像开关时走 `gh-proxy`。
  2. 篡改 SHA256、Zip Slip 恶意压缩包、超限体积包、版本不兼容包均在落盘前被 Rust 拦截并清理 staging 目录。
  3. 支持添加/禁用/删除第三方源、离线读缓存、本地 `.zip` 导入与热卸载；安装后无需重启立刻生效。

### Phase 4：首批官方参考插件 + 索引仓库模板
- **改动**：在仓库独立目录（如 `plugins-samples/`）或独立插件仓库交付 `proto-viewer`、`code-highlight`、`theme-nord` 与 `registry.json` 模板 + 插件开发说明。
- **验收场景**：
  1. 通过本地导入或市场索引安装 `proto-viewer` 后，打开 `.proto` 文档直接展示语法高亮与结构大纲，并可在预览/编辑/分栏间切换。
  2. 启用/切换 `theme-nord` 即时生效，卸载后页面样式完全还原无残留。
