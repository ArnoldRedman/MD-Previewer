# Changelog

This file tracks MD Previewer releases. The upstream MD Preview history remains available at <https://github.com/vorojar/md-preview/releases>.

## 2.0.3

- **修复含 NUL 空字节（`0x00`）的文档无法渲染**：`escape_js` 新增将 `\0` 转义为 `\u0000`，避免文档（如尾部带 `\0` 的 Markdown）通过 WebView2/WebKit 脚本桥接注入前端时在 C 风格字符串边界被截断导致页面空白不解析。

## 2.0.2

- **修复插件首次打开与刚安装后不生效**：
  - 启动恢复会话、双击/命令行打开及新窗口打开已注册格式插件的文件（如 `.proto`）时，自动按插件默认预览视图进入预览态，不再停留在纯文本编辑框。
  - 在已打开目标文件时刚安装或重新启用格式预览插件，立即将对应非脏标签切入插件预览；保存刷新与退出编辑态同样保留插件渲染视图。
  - 延迟到沙箱 Worker 结束后再回收 Blob URL，消除冷启动加载竞态。
- **修复锚点点击定位被顶栏遮挡与无反馈**：为 `#preview [id]` 增加 `scroll-margin-top` 避让粘性标签栏与工具栏，本文件 `#` 类型定义点击统一触发定位高亮脉冲，并跳过 `data:` 页面无效 hash 导航。
- **`proto-viewer` v1.0.2 同步上架**：修复本文件类型定义悬停提示中的 UTF-8 乱码。

## 2.0.1

- **跨文件锚点跳转与沙箱插件符号跳转**：
  - 本地文档链接（`file://...#anchor`）打开目标文件后自动滚动并短暂高亮定位到 `#anchor`（同时支持 Markdown 跨文件标题跳转与异步 Worker 插件渲染视图）。
  - 新增受控工作区引用解析（`plugin-open-ref`）：由 Rust 宿主在当前工作区目录树内安全解析相对导入路径（自动向上匹配 proto 根目录）与跨文件 `message`/`enum`/`service` 符号定义（按 `package` 精确优先），沙箱插件仍保持零读盘权限。
- **`proto-viewer` v1.0.1 同步上架**：支持点击 `Imports` 直接打开对应 `.proto` 文件，点击同文件与跨文件字段/RPC/`map` 类型一键跳转到定义并高亮定位。

## 2.0.0

- **独立设置中心（替代右上角设置浮窗）**：设置面板升级为居中独立大面板（支持 `Ctrl+,` 快捷键与点击遮罩 / `Esc` 关闭），左侧 6 大分类导航（外观与阅读、常规与编辑、快捷键、已安装插件、插件市场、更新与诊断），顶栏支持跨分类实时搜索，窄视口（≤680px）自动切顶部横栏。
- **两级权限插件引擎**：新增 `plugins.json` 与 `plugins/` 本地插件体系：
  - **Level 1 隔离沙箱（`sandbox`）**：格式预览、语法高亮、纯 CSS 主题运行在禁用网络且物理无 `window`/`document`/`ipc` 的 Web Worker 沙箱中（2 秒超时熔断降级纯文本），HTML 产物统一经 `sanitize.rs` 白名单消毒，CSS 拦截 `@import` 与外链 `url()`。
  - **Level 2 声明式能力（`capability`）**：支持 `doc:read`、`doc:transform`、`ui:command`、`export:file`、`clipboard:write` 最小权限白名单桥接；插件升级若新增权限将自动暂停等待用户重新确认。
  - **全链路联动**：已启用插件声明的文件后缀自动进入侧栏「当前文件夹」、快速打开与打开对话框，并支持按插件声明默认以预览模式打开；多窗口状态实时广播同步。
- **零服务器插件市场**：默认对接官方 GitHub 静态索引仓库 [`ArnoldRedman/md-preview-plugins`](https://github.com/ArnoldRedman/md-preview-plugins)（复用 `gh-proxy` 更新镜像开关与本地离线缓存），支持添加/管理第三方 HTTPS 市场源、SHA256 校验与防 Zip Slip 原子安装，以及本地 `.zip` / 文件夹 / 开发目录链接导入；启动与日常阅读仍保持零网络请求。
- **首批官方插件上架**：同步发布 `proto-viewer`（Protobuf 结构化预览与大纲跳转）、`code-highlight`（通用代码高亮预览）与 `theme-nord`（Nord 极夜阅读主题）。
- **侧栏「当前文件夹」识别 `.proto` 与任意已打开自定义后缀**：内置将 `.proto` 纳入 `TEXT_EXTENSIONS`，同时自动识别当前已打开标签的自定义文本后缀及无后缀文件本身，不再出现双击打开后侧栏找不到同类文件的问题。

## 1.9.1

- **修复 Windows 覆盖升级关闭 `explorer.exe` 且未重启的问题（#1）**：安装器将 `CloseApplicationsFilter` 收缩为 `*.exe`，仅关闭旧版 `md-previewer.exe` 而不再因右键菜单 DLL（`md-previewer-shell.dll`）去关闭文件管理器；占用中的旧 DLL 改为同目录原地改名让位（`.old` / `.old.N`），并在后续升级或卸载时自动清理；同时开启 `RestartApplications=yes` 作为兜底。旧版本直接升级到 `v1.9.1` 即生效，不会再触发关闭文件管理器。
- **安装器自测增强**：`scripts/build-windows.ps1` 新增 `LoadLibraryW` 锁 DLL 场景回归测试，覆盖连续两次锁定升级、旧备份清理与完整卸载。

## 1.9.0

- **四档阅读栏宽控制**：设置面板新增 `窄栏 680px / 标准 820px / 宽栏 1080px / 全宽` 切换并持久化保存；`.txt`、`.json`、`.csv`/`.tsv` 仍保持全宽铺满。
- **分栏行锚点插值同步滚动**：Markdown 引擎为顶层块写入 `<!--mdp-line:N-->` 锚点（含 Frontmatter 行偏置），分栏模式通过镜像行测算与分段线性插值使左右始终严格对齐，大段 Mermaid/KaTeX/表格不再漂移。
- **折叠侧栏左缘悬停偷看（Hover Peek）**：侧栏收起时鼠标贴靠窗口最左侧即可平滑呼出浮层目录（120ms 打开 / 220ms 延迟收起 / `Esc` 立即关闭），不推挤正文宽度且不遮挡顶栏开关与标签栏。
- **中文拼音全拼 / 首字母模糊检索**：内嵌基于 `zh-CN` ICU 边界与常用多音字的轻量拼音引擎，支持在 `Ctrl+T` 快速打开和侧栏筛选框按全拼或首字母匹配中文文件名，同时保持英文精确命中优先排序。
- **非侵入式段落页边书签（`Ctrl+D`）**：悬停预览段落左缘浮现单按钮切换书签，大纲顶部置顶书签列表，支持按 `block_index + excerpt` 跨改动容错重匹配与平滑闪烁跳转，数据存本地且绝不改写源 `.md` 文件。
- **一站式导出工坊**：顶栏新增导出菜单，支持 **复制富文本**（保留内联排版与代码高亮配色、剔除界面按钮并解包搜索标记）、**导出零脚本离线 HTML**（按需打包 KaTeX 样式与 SVG）以及 **导出长图 PNG**（`480 / 820 / 1080px` × 自动/浅色/深色主题，自动规避外链 Canvas 污染）。
- **文档与官网动效展示升级**：新增 `v1.8.0–v1.9.0` 共 6 组中英双语纯 CSS/SVG 交互动效图、补充 `samples/新功能体验演示.md`，并升级 README 与发布官网。
- **验证**：`./scripts/verify.sh` 全量通过（146 项 Rust 单测 + ESLint + 24 项 Playwright 桌面与移动端验证 + Android Debug 构建），`target/release/md-previewer.exe` 体积控制在 `3.69 MiB`（+99.0 KiB）。

## 1.8.2

- **`Ctrl+T` 默认快速打开**：将快速打开面板默认快捷键由 `Ctrl+K` 改为 `Ctrl+T`（保留 `Ctrl+Shift+T` 恢复已关标签）。
- **可视化自定义快捷键与双击 `Shift`**：设置面板「快捷键」页签支持点击徽标录制改绑，支持 Rider 风格双击 `Shift`（`Shift+Shift`，仅在两次独立纯 `Shift` 按放间触发，输入大写字母、`Ctrl+Shift+*` 与鼠标点击不误触）；内置合法性校验、冲突拦截、单条 `↺` 恢复与一键全部重置，并将自定义映射持久化到 `settings.json`。
- **Windows WebView2 防抢键**：通过 `with_browser_accelerator_keys(false)` 防止 WebView2 截获 `Ctrl+T`/`F3`/`F5` 等键位而不影响文本编辑常用键。
- **README 与发布网页同步**：补齐结构化预览、阅读色板、CLI 管道、`Ctrl+T` 与自定义快捷键（含双击 `Shift`）说明。
- **验证**：`./scripts/verify.sh` 全量通过（142 项 Rust 单测 + ESLint + 21 项 Playwright 桌面与移动端验证 + Android Debug 构建）。

## 1.8.1

- **YAML Frontmatter 属性卡片（桌面端 + 移动端）**：正文顶部 Frontmatter 自动折叠为标签/布尔/块级属性卡片，不可解析时安全回退至折叠源码块。
- **JSON 折叠树与 CSV/TSV 表格预览**：`.json` 与 `.csv`/`.tsv` 默认以预览模式打开，支持「树/表格 ↔ 源码」一键切换（JSON 支持全部展开/折叠、前两层默认展开与行列语法错误提示；CSV/TSV 走 RFC 4180 解析、短行补齐与粘性表头，超出体积/行数阈值自动回退纯文本）。
- **阅读色板（默认 / 暖纸 Sepia / 墨灰 Slate）**：基于 CSS 语义变量重构浅/深色样式并在设置面板新增三段色板切换，配色偏好跨启动持久化。
- **`Ctrl+K` 快速打开面板**：按「已打开标签 > 当前目录两层 > 最近打开」去重聚合文件候选，支持前缀/子串/序列模糊筛选、`↑`/`↓`/`Enter`/`Esc` 键盘导航及独立的快捷键开关。
- **CLI 管道与临时会话**：新增 `md-previewer -`（从 stdin 读取内容生成临时预览文档，上限 `16 MiB`，不进打开历史且退出清理）与 `--wait`（启动隔离窗口、不覆盖现有 `session.json`，待传入标签全部关闭后自动退出）。
- **代码架构模块化整理**：拆分 `src/structured.rs`、`src/app/*` 与 `frontend/js/*` 8 个独立前端模块，并校验后端配置清单一致性。
- **验证**：`./scripts/verify.sh` 全量通过（141 项 Rust 单测 + ESLint + 21 项 Playwright 桌面与移动端验证 + Android Debug 构建）。

## 1.8.0

- **Rider 风格页签栏升级**：
  - 未选中且未悬停的页签默认隐藏关闭 `×`，仅当前选中、鼠标悬停或键盘聚焦时显示；当前页签底部新增蓝色高亮指示条。
  - **固定页签 (Pin Tab)**：右键菜单支持「固定页签 / 取消固定」，固定页签归位最左侧并跨启动持久化，以图钉替代关闭 `×`（点击可直接取消固定）。
  - **批量关闭补齐与保护**：标签右键新增「关闭左侧标签」「关闭右侧标签」「关闭全部标签」，自动排除固定页签，无可用目标时置灰禁用。
- **Rider 风格左侧边栏与目录树文件管理**：
  - **竖向工具条与对齐顶栏**：最左侧 36px 竖向切换栏一键切换「当前文件夹 / 最近打开 / 大纲」；40px 顶部标题栏与标签栏齐平，提供「定位当前文件 / 全部折叠 / 刷新」，文件夹区带「上级目录 `↑` / 根目录名 / 打开文件夹」栏。
  - **按需懒加载目录树与自然排序**：目录优先于文件、按自然序号排序（如 `第 2 章.md` 排在 `第 10 章.md` 前），仅展开已打开的子目录（默认跳过 `.git` 与 `node_modules`）。
  - **文件管理右键菜单与 `F2` 重命名**：支持新建文件（无后缀默认补全 `.md`）、新建文件夹、重命名（自动预选扩展名前主干）、删除（二次确认后 Windows 移入回收站，改名/删除同步更新或关闭对应标签）、复制路径与复制相对路径。
- **修复上级目录相对路径本地图片显示**：允许 `../` 相对路径引用上级或兄弟目录的本地图片（仍拒绝绝对路径、协议 URL 及越过文件系统根目录的路径）。
- **验证**：`./scripts/verify.sh` 全量通过（134 项 Rust 单测 + ESLint + 19 项 Playwright 桌面与移动端验证 + Android Debug 构建）。

## 1.7.0

- **编辑与分屏体验全面升级**：
  - **编辑模式支持 `Ctrl/Cmd+F` 搜索**：复用顶部搜索条在源码中查找、上下跳转并定位选中（上限 2000 命中）；非 Markdown 文本默认进编辑模式时也能直接搜内容，按 `Esc` 关闭搜索条后焦点回到编辑框不误退编辑。
  - **编辑器支持 `Tab` / `Shift+Tab` 缩进**：单光标与多行选区均支持 2 空格增减缩进，并尽量保留原生撤销栈。
  - **分屏实时预览补齐增强层 + 独立滚动 + 可拖中线**：分屏实时预览现在同步触发 GitHub Alerts、宽表包装、`==高亮==`、KaTeX 公式与 Mermaid 图表（按需注入增强资源）；桌面分屏改为左右各自独立滚动与双向比例同步，中间分隔条支持拖动、方向键微调和双击重置 50%（比例持久化，窄屏自动堆叠）。
- **主题切换自动重绘 Mermaid**：桌面端与移动端均在 Mermaid 容器中保留源码，切换浅色/深色主题时已渲染图表自动按新主题重绘，不再需要手动刷新。
- **日常操作顺手度提升**：
  - **`Ctrl/Cmd+Shift+T` 重新打开刚关闭的标签**：维护最多 20 条去重关闭历史栈（覆盖单关与「关闭其他」），设置面板快捷键页同步提供开关。
  - **侧栏文件筛选 & 长目录滚动优化**：侧栏「当前文件夹 / 最近打开」新增文件名快速过滤框；大纲高亮改用标题缓存 + `requestAnimationFrame` 合帧，并在切换章节时自动把高亮项滚入可视区。
  - **外部修改冲突改用页内提示条**：编辑器有未保存改动且磁盘被外部修改时，改为顶部非阻塞提示条，直接提供「覆盖磁盘」与「加载磁盘版本」按钮。
  - **图片灯箱增强**：多图文档支持上下按钮、页码显示与键盘 `←`/`→` 切图，双击图片在 100% / 200% 间切换。
- **移动端渲染层安全加固与功能补强**：
  - **内置白名单 HTML 消毒器**：渲染前剥离脚本、嵌入框、表单、危险内联样式、`on*` 事件属性与非法 URI 协议，与桌面端保持同一安全边界。
  - **搜索、目录与图片放大**：移动端搜索新增「上一个 / 下一个」触控按钮、120ms 防抖和 2000 命中上限；顶部新增目录（TOC）抽屉；点击图片支持全屏灯箱与双击缩放；代码块复制补上 `execCommand` 兜底。
- **文档清理**：同步更新中英文 README 中过时的「尚未实现 HTML 清理」说明。
- **验证**：`./scripts/verify.sh` 全量通过（128 项 Rust 单测 + ESLint + 18 项 Playwright 桌面与移动端验证 + Android Debug 构建）。

## 1.6.4

- **更新默认走镜像加速**：以前检测更新和下载安装包都直连 GitHub，国内经常卡在 `api.github.com` 超时，点了「检查更新」只会看到失败提示。现在默认改走 `gh-proxy.com` 反代，检查更新和下载安装包都走它，不用代理也能完成升级。
  - 新增设置项「更新加速镜像」（默认开）：关掉就退回直连 GitHub。老配置里没这个字段，升级后自动是开启状态。
  - 镜像地址就是前缀加原始 GitHub 地址，所以白名单先剥掉前缀再校验内层地址：镜像只能包本仓库的 release 资产，包别的一律拒绝（`updater::is_allowed_update_url`）。
  - 下载拉起的接手脚本、按平台挑包（Windows exe/Setup、Linux tar.gz/deb）都没变；镜像只换了传输路径。
  - 仍在 GitHub 上直连的只剩弹窗里「在 GitHub 上查看」这个链接：gh-proxy 只反代 release 资产和 API，不反代网页。
  - 验证：`scripts/verify-auto-update.mjs` 新增静态断言（镜像前缀在 Rust 侧拼、白名单能看穿前缀、`Settings::default` 默认开启）和浏览器断言（关 = `api.github.com`，开 = `gh-proxy.com` + 同一个地址，设置未下发前保持直连）。

## 1.6.3

- **修复编码弹层被顶部工具栏盖住**：点标签栏右侧的 `UTF-8` 展开编码菜单时，弹层从标签栏往下展开，正好压在「打开文件夹 / 搜索 / 书签 / 编辑」那一行上，上半截被工具栏遮住，前几个选项点不到。
  - 原因是标签栏带 `backdrop-filter`，自成层叠上下文，`z-index` 又和工具栏同为 110，弹层自己的 `z-index` 出不了标签栏这一层，同层按 DOM 顺序就被后面的工具栏盖住了。
  - 现在标签栏层级提到工具栏之上；`scripts/verify-encoding-convert.mjs` 增加了一条 `elementFromPoint` 回归断言，修复前红、修复后绿。

## 1.6.2

- **Windows 安装向导 (Installer Wizard)**：安装包从 IExpress 的单个确认按钮换成 Inno Setup 向导，之前没法改的东西现在都能选：
  - **安装位置**可以改，默认仍是 `%LOCALAPPDATA%\Programs\MD Previewer`；仍然只装当前用户、不弹 UAC；
  - **附加任务**可以勾桌面快捷方式和开始菜单快捷方式（桌面图标默认不勾）；
  - **文件关联按格式勾选**：Markdown（`.md .markdown .mdown .mkd`）、纯文本（`.txt .log`）、配置与数据（`.json .toml .yaml .yml`）、`.env`，默认全选。只登记到“打开方式”候选，不抢系统默认程序——Windows 10/11 本来就拦程序改默认，强设只会失败或回滚；
  - 右键「以 MD Previewer 编辑」、卸载项，以及旧版本遗留的重复“打开方式”清理都保留；
  - 系统语言是中文时向导就是中文（官方 `ChineseSimplified.isl` 随仓库走）。
- 安装器改由 Inno Setup 6 编译（`scripts/windows-installer.iss`），旧的 `install-windows.ps1` / `install-windows.cmd` / `uninstall-windows.ps1` 删除，安装逻辑只剩一份。
- 应用内更新改成静默调用安装器（`/VERYSILENT /SUPPRESSMSGBOXES /NORESTART`），升级过程不再弹向导。
- 打包体积：安装包约 2.3 MB → 约 4.3 MB（Inno 引擎自带约 2 MB 存根），免安装版不变。
- 构建前置：Windows 打包现在需要 Inno Setup 6（`winget install -e --id JRSoftware.InnoSetup`）。
- 验证：`scripts/build-windows.ps1` 全链路通过——Rust 125 项测试、release 构建、Inno 编译、隔离注册表下的静默安装/卸载自测（描述、CLSID、外壳菜单、快捷方式、旧残留清理、卸载清空全部断言）。

## 1.6.1

- **Linux 应用内一键更新 (Linux In-App Update)**：以前只有 Windows 能点「立即更新」自动替换，Linux 上点下去会去下载 Windows 的 exe，装也不能装。现在 Linux 和 Windows 走同一条链路：
  - 便携版（解压即用，二进制所在目录可写）下载 `tar.gz`，退出后直接覆盖二进制再重启；
  - `.deb` 安装版（二进制在 `/usr/bin`）下载 `.deb`，关窗后 `pkexec dpkg -i` 弹系统授权框装好，再按新版本重启；用户取消授权或安装失败则重新拉起旧版本，不会停在一片空白；
  - 两条路都等进程真正退出再动手，所以未保存的编辑和 `session.json` 一定已经落盘，重启后标签照旧恢复。
- **按平台选更新包 (Platform-Aware Asset Pick)**：更新包后缀由 Rust 按平台和安装形态给出（Windows `-windows-x64.exe` → `-Setup.exe`，Linux `-linux-<arch>.tar.gz` 或 `-linux-<arch>.deb`），前端只按顺序匹配。修掉了「Linux / macOS 上误下 Windows 安装器」的问题；没有发布包的平台（macOS）只打开发布页。
- 更新器从 Windows 专属模块改成跨平台实现（`src/updater.rs`），下载与进度回报三平台共用；Linux 用 rustls + 平台证书校验，不引入 openssl 开发包依赖。
- 验证：Rust 125 项通过、1 项忽略；在容器内的 Ubuntu 26.04 + XFCE 桌面实测 Linux 更新全链路（检查到 v1.6.0 → 下载 `.deb` → `pkexec dpkg -i` 安装 → 自动重启 → 恢复上次打开的标签）。
- 平台范围：Linux 的 tar.gz 便携版分支只有脚本层单测覆盖，未在真机跑过覆盖重启。

## 1.6.0

- **Windows 标签拆分与合并**：按住标签拖动，完整标签预览跟随鼠标；离开源标签栏松手即可拆窗，包括拖到正文区或工具栏。拖到另一个窗口的标签栏可合并，空的源窗口自动关闭
- **状态随标签移动**：保留未保存正文、编辑模式、选区、阅读位置、缩放和自动保存暂停状态；目标确认接收后才移除源标签，Esc 或接收失败保留原标签
- **统一多窗口管理**：所有窗口由同一进程管理，最近文件和阅读记录共享，会话统一保存；重启后将剩余文件恢复到一个窗口
- 单标签拖到标签栏外会移动原窗口；同文件重复合并或目标为非空单标签模式时给出提示
- 验证：Rust 121 项通过、1 项忽略，前端回归及 Windows 125% 缩放下原生拆窗、合并、取消和浮动标签检查通过
- 平台范围：标签拖动目前仅 Windows；跨显示器不同 DPI 尚未实测

## 1.5.6

- **修复：关标签后标签栏弹回开头 (Tab Bar Scroll Fix)**:
  - 1.5.4 / 1.5.5 存在的问题：累计标签模式下标签堆多了以后，滚到后面叉掉一个标签，
    标签栏立刻弹回开头（回到当前标签那一头），要自己再滚回去；再叉一个又回去一次。
  - 两个原因，都在标签栏重建里：清空标签会把横向滚动位置夹回 0，重建完没人放回去；
    而且每次重建都无条件把当前标签 `scrollIntoView`，当当前标签已经滚出视野时
    （累计模式下常常是开头那个），这一下就把你的位置拽回当前标签。
  - 现在重建前后保住横向滚动位置，只有“当前标签真的换了”（点标签、Ctrl+Tab、
    打开新文件）才把它滚进可视区；关掉当前标签时接手的是它旁边的那个，不会跳。
- **书签同时记住正文缩放 (Bookmark Zoom)**:
  - 书签原来只记阅读位置，缩放是全局的一个设置，给某本书调过缩放会把别的文件一起改掉。
  - 现在书签记的是“这份文档打开时的样子”：点书签时连当前缩放一起记住，
    以后书签文件里调缩放只影响这个文件（不写全局默认值），没记住位置的文件行为不变；
    打开书签文件时位置和缩放一起还原，取消书签两者一起删。
  - 记录仍是 `reading-positions.json`（新增 `zooms` 字段），旧版本的配置照读：
    没有缩放记录的文件继续用全局缩放。

## 1.5.5

- **修复：书签里的阅读进度会被改成文档顶部 (Reading Position Fix)**:
  - 1.5.3 / 1.5.4 存在这个问题：升级或切换文件后，书签里记住的进度可能变成 0.0006 这类近似顶部的值，
    下次打开直接从头开始。记录本身没丢，是被一个错误的“已阅位置”覆盖了。
  - 原因有两个：换文档前程序性地把滚动归零，那一滚发生在上一份文档还显示着的时候，
    被当成“读者读到顶部”上报；同时上报只带比例，Rust 按“消息到达时活动的那个标签”记账，
    防抖窗口内切过标签就会把 A 的位置记到 B 头上。
  - 现在换文档期间的滚动一律不上报（归零改由页面在内容换完之后做），上报带着
    “真正滚动过的那个标签”的 id，按 id 记账。
  - 顺带加固：读配置时只在“父目录还在、文件确实没了”才算失效记录。
    原来文件不在就清，移动硬盘没插、网盘还没挂上会把书签永久删掉。
  - 已经写入的错误值无法恢复，重新滚到位置再点一次书签即可。
- **超大 Markdown 按纯文本打开 (Very Large Markdown)**:
  - 超过 3MB 的 Markdown 会生成几十万个 DOM 节点（实测 2MB → 76.8 万节点、进程内存 274MB），
    建节点与内存都跳一个台阶；现在这类文件直接走纯文本快路，正文上方给一条提示，
    右侧可以选“仍按 Markdown 渲染”（选择记在该标签上，保存与实时预览都跟着它走）。
  - 256KB 以下不分组、256KB–3MB 按 Markdown 渲染并分组懒布局、超过 3MB 降级，三层不互相影响。

## 1.5.4

- **大 Markdown 不再卡 (Large Markdown Files)**:
  - 几 MB 的 Markdown 会生成几十万个 DOM 节点，之前打开与每次重排（开侧栏、缩放、改窗口大小）都要整篇重排一遍；现在顶层块按 100 个一组、超过 256KB 才分组，屏外组的布局与绘制直接跳过。
  - 实测（同一台机器）：1MB 文档首次布局 502ms → 5ms，2MB 文档 1011ms → 10ms，之后的缩放/侧栏重排从 473–967ms 降到 1–13ms。
  - 分组后总高度与真实高度差在 1% 以内（拿不到校准值时用兑底预估值，差约 12%），所以滚动条与“记住阅读位置”的比例仍然准；作者模式取正文、目录跳转、搜索跳转均不受影响。
- **Ctrl+Tab 在最近用过的标签之间切换 (Tab Switcher)**:
  - 按住 Ctrl 弹出列表，连按 Tab 往下选、Shift+Tab 往回选，松开 Ctrl 才真正切走；Esc 或点到别处放弃。列表按最近使用排序，当前标签永远在第一项，所以按一下再松开就是回到上一个看的文件。
  - 也支持鼠标：移到哪一项就选中哪一项，点一下就切过去。
  - 和其他快捷键一样，可以在设置里单独关掉；只有一个标签时不弹列表。
  - 只认真正的 Ctrl：macOS 上 Cmd+Tab 是系统切应用，页面拿不到（VS Code 的切换器也是 Ctrl+Tab）。
- **标签栏宽度固定、横向滚动 (Tab Bar)**:
  - 以前标签一多就一路缩到 96px，文件名几乎看不清；现在宽度固定 180px，放不下就横向滚动。
  - 鼠标纵向滚轮在标签栏上转成横向滚动，触控板的横向滚轮也认；没有溢出时不抢滚轮事件，正文照常上下滚。

## 1.5.3

- **换文件从头打开，书签记住阅读位置 (Reading Position)**:
  - 换文件时页面不重载，滚动位置会跟着上一个文件走（A 读到 100% 再切到 B，B 直接停在最底下）；
    现在没记住位置的文件一律从头打开。
  - 工具栏搜索右侧新增书签按钮：描边灰色 = 这个文件从头打开，点亮实心 = 下次从上次的阅读位置打开，
    提示文案在「记住阅读位置 / 不再记住阅读位置」之间切，带 `aria-pressed`。
  - 存的是阅读比例而不是像素，改了正文缩放或窗口大小后位置仍然对得上。
  - 记录只保留「已记住」的文件（配置目录下 `reading-positions.json`，路径 → 0~1）：
    取消记住立刻删掉该条，全部取消后直接删文件不留空配置，每次启动清理文件已删除或移动的记录，
    越界比例、相对路径、目录等脏数据一律丢弃。
  - 落盘只发生在切文件、关窗口和点书签时；滚动只在页面侧 250ms 防抖上报到内存，不写磁盘。
- **大纯文本打开与重排 (Large Plain-Text Files)**:
  - 十几 MB 的纯文本（小说、日志这类按行文本）整篇是一个文本节点、高度上百万像素，
    每次重排（开侧栏、缩放、改窗口大小）都要重新排整篇；现在按 200 行切块并跳过屏外布局，
    14MB 小说实测：推正文 458ms → 73ms，首次布局 1391ms → 13ms，之后的侧栏与缩放重排回到毫秒级。
  - 字数统计改成边走边算、不落中间数组（原来每输入一个字符就重建一个 480 万元素的数组），
    并按 8ms 空闲时间片推进，换文件和输入都不再被统计阻塞；状态栏数字晚一点到。

## 1.5.2

- **侧栏宽度可拖动 (Resizable Sidebar)**:
  - 侧栏右缘可以按住拖动改宽度（180–560px），松手记住跨启动；开合侧栏时窗口按实际宽度增减，正文可视宽度不再跟着宽度设置跳变。
  - 拖到最窄时，三个分区标签会折行并自己撑高按钮，不再从写死的 28px 框里溢出去。
  - 拖拽条能 Tab 聚焦：←/→ 微调 16px（按住 Shift 64px）、双击回到默认宽度，并带 separator 的 aria 数值供读屏播报。
  - 侧栏开合有了快捷键 **Ctrl+B**（原来只能点工具条上的按钮），进了设置面板的快捷键页，可单独或随“禁用全部快捷键”一起关掉；拖拽条移到侧栏 DOM 最前，Tab 不再隔着整个文件/大纲列表。
  - Ctrl+B 展开侧栏后焦点直接落在拖拽条上，接着按 ←/→ 就能调宽度，不用先去 Tab 顺序里找它；正在输入框里打字时不动焦点。
  - 配置文件被手工改成越界值时按区间夹回：读取、拖动、回显三处都夹，坏值不会把窗口拉到屏幕外（`resize_for_sidebar` 按这个宽度加减窗口）。
- **取词高亮 (Word Highlight)**:
  - 双击正文里的一个词，或自己拖拽选中三五个字，同一个词在文中其它出现位置会一起标成绿色（Notepad++ 的 smart highlight），长文里不必再反复搜索确认；点别处 / 按 Esc / 切文档即清除。
  - 自己划的那段保留原生选中色，只标别处的出现；改写标记后把选区按字符位置放回，选区不会因重新切分文本节点而消失，Ctrl+C 也只拿到那个词、不带多余空格。
  - 公式、图表、搜索结果标记内部不会被改写，清除后正文 HTML 与取词前逐字节一致。
  - 显式定义选中底色（`::selection`）：选中底色在浅色、深色主题下都有明确颜色，不再依赖 WebView 默认值。
- **预览搜索命中数上限 (Search Hit Cap)**:
  - 每个搜索命中都是一个真实 DOM 节点，大文档里搜一个常见字母能一次造出几万个，界面会卡住好几秒；现在超过 2000 处就停下，计数显示成 `1/2000+` 说明后面还有，换成命中少的词后计数恢复精确值。
- **安装包体积从 6.2MB 降到约 3.5MB (Smaller Binary)**:
  - Mermaid / KaTeX / highlight.js 三份前端资源以前按原文内嵌，合计约 3.7MB，占 exe 一半以上；现在由 `build.rs` 压缩后再内嵌，真正用到时解压一次。仓库里仍然只保留未压缩原文，不提交压缩产物，也就不会出现两份不同步的资源。

## 1.5.1

- **文件关联只保留一个入口 (Single Open With Entry)**:
  - 右键属性 →「更改默认打开方式」里以前会堆出好几行同名 MD Previewer：Applications 的注册项早期跟着当前运行的 exe 文件名走，安装版、免安装版、开发构建各算一个应用；Windows 又把每个用过的 exe 名记进 `FileExts\<ext>\OpenWithList`，两边都从不清理，卸载也带不走。
  - 现在只注册一份固定的应用项（key 名固定为 `md-previewer.exe`，不再跟随实际文件名）；安装、卸载与应用启动时都会把历史遗留的其它注册项、候选列表里的旧名字、以及指向已删除文件的注册（含右键菜单与 ProgID）收干净。
  - 顺带修好一个会让菜单永远卡在旧路径的场景：旧的右键菜单 DLL 被资源管理器加载着时无法覆盖写入，原先这会让整个重新注册被静默跳过。

## 1.5.0

- **打开默认模式按文件类型 (Default Open Mode)**:
  - Markdown 打开即预览，其它文本（`.txt`、`.json`、`.log`、`.ini`、`.env`、源码等）打开即编辑，不用再先点一次编辑按钮。
  - 预览 / 编辑模式按标签记住：切到别的标签再切回来，还是你上次在这个标签上选的那个模式；手动切换也会记在该标签上。
  - `--edit`、右键「以 MD Previewer 编辑」与新建文件仍然强制进编辑。
- **预览排布修复 (Preview Layout)**:
  - 非 Markdown 正文不再套 Markdown 的 820px 阅读栏：窗口多宽就用多宽，一行配置 / 日志记录不会再在窗口还空着一大半的时候被折成两行（95 字符的配置行在 1030px 宽窗口下现在整行显示）；Markdown 的阅读栏宽度与阅读居中保持不变。
  - 侧栏按钮与工具按钮改为独占一行并吸顶，正文从它下面开始，滚到哪都不会被悬浮层压住行首。
  - 顺带的可见变化：预览模式这条控件行现在常显（原来是鼠标悬停才出现），用一点常驻高度换「永不遮挡正文」。
- **Windows 右键「以 MD Previewer 编辑」(Explorer Context Menu)**:
  - 经典菜单，所有文件都能用。`.env`、`.txt`、`.json`、`.log` 等可在「打开方式」里直接选为默认，不必再去浏览 exe。
  - 系统不允许程序偷偷改掉默认应用，勾选「始终使用」这一步仍要用户自己点。

## 1.4.4

- **大文档打开不再闪退或卡死 (Large Document Startup)**:
  - 修复打开较大 Markdown 时应用直接退出的问题：首屏页面以前会把文档正文一起交给 WebView2，超过 2 MiB 上限就建不出 webview；现在正文等页面就绪后再注入，和手动打开文档走同一条路。
  - webview 建不出来时会弹出明确的错误提示，不再静默退出。
  - 修复 `$`、`\(` 这类符号密集的文档卡在打开阶段的问题：公式探测从 O(n²) 改成单次线性扫描（180 KB 样例从 6 秒多降到毫秒级），移动端同一处逻辑同步修复。
- **表格自适应可视宽度 (Table Fitting)**:
  - 宽表格不再按内容宽度撑开，也不会在侧栏 / 编辑分栏下溢出窗口右边缘：表格跟随正文栏宽度换行，列多到放不下时才由表格自己横向滚动，任何布局下都不会超出可视范围。
  - 表头、单元格与超长链接都允许在必要位置换行，不再被裁切。

## 1.4.3

- **输入法与编辑模式防闪退保护 (IME & Hotkey Guard)**:
  - 解决编辑模式打字过程中页面突然消失、退回预览的偶发问题。
  - 在全局键盘事件中严格拦截输入法组合态（`e.isComposing` 与 `keyCode: 229`），用户按 `Escape` 放弃候选词时不再触发退出编辑。
- **设置面板独立与快捷键分级配置 (Shortcut Preferences)**:
  - 设置面板全新重构为多选项卡布局（常规 / 快捷键）。
  - 支持一键禁用所有快捷键（Master Toggle），并提供 14 项独立快捷键的单独开关控制与双向状态同步。
- **轻量运行与崩溃日志系统 (Crash & Error Logger <= 5KB)**:
  - 新增本地日志记录，严格约束文件大小不超过 5KB，超出自动按安全字符边界截断清理旧日志。
  - 自动捕获 Rust panic 崩溃调用栈、WebView 异常及前端未捕获报错。
  - 设置面板提供一键「查看日志」与「清理日志」操作。

## 1.4.2

- In-app update download with progress: "Update Now" now downloads the release asset inside the app and shows a progress bar (bytes and percentage) in the update dialog, with a retryable error state. Only the final swap-and-relaunch step still runs a helper script, and it is started without any console window, so no PowerShell window appears.
- Appearance setting: choose System / Light / Dark in the settings panel. The choice is stored in `settings.json` (the old macOS `theme.txt` is migrated on first launch) and applied to both the window and the WebView, so Windows users can force dark mode regardless of the system theme.

## 1.4.1

- Enhanced recent files management in sidebar:
  - Hovering over a recent file now displays a tooltip with the complete physical directory path.
  - Right-click context menu added for recent entries: "从历史中删除" (Remove from History), "打开所在目录" (Reveal in File Manager), and "复制路径" (Copy Path).
  - Added "清空历史" (Clear History) one-click action button at the bottom of the recent list with confirmation.
- Security and raw HTML sanitization hardening:
  - Comprehensive filtering of embedded raw HTML within Markdown: strips `<script>` tags, inline event attributes (`onclick`, `onload`, etc.), `<style>`, `<svg>`, and custom `data-*` attributes.
  - Hardened link and navigation interceptors against `javascript:`, `data:`, `blob:`, and obfuscated entity URL schemes.
- State synchronization & edge-case crash prevention:
  - Single-tab mode dirty document protection: active unsaved documents can no longer be silently superseded by opening a new file.
  - Window close protection now consults session-level dirty tracking; returns `save-skipped` when clean to eliminate deadlock.
  - Encoding switches automatically save dirty content before transcoding; relocating missing files resets detected encoding.
  - Unified modal and popover overlay hierarchy: pressing `Escape` closes one layer at a time.
  - Fixed startup blank screen issue by allowing initial in-memory document data URI navigation while continuing to intercept subsequent script-bearing protocols.
  - Architectural consolidation: introduced `App` structure to unify event loop state and deduplicate file persistence, repaint, and directory watching logic.

## 1.4.0

- Support opening any file extension as plain text:
  - Any non-binary text file (source code, JSON, YAML, configs, logs, arbitrary extensions) can now be opened directly.
  - Automatic 8 KB binary sniffing prevents accidental opening of binary files (PE executables, libraries, archives, media).
  - Open File dialog filters updated with "Supported Documents", "Markdown", "Text", and "All Files (*)".
- In-place document encoding conversion and Save As:
  - Encoding popover now offers two distinct groups: "重新以指定编码打开" (Reopen With) and "转换为指定编码" (Convert To).
  - Supports converting between UTF-8, UTF-8 BOM, GBK / ANSI, UTF-16 LE, and UTF-16 BE in-place.
  - Added character loss safety warning dialog when converting text with characters unrepresentable in GBK.
  - Added "另存为" (Save As) via `Ctrl+Shift+S` / `Cmd+Shift+S` and encoding popover entry, preserving tab state and resolving conflicting open tabs.
  - Full UTF-8 BOM detection and preservation on save.
- In-app update notes Markdown rendering:
  - Update release notes are now rendered via the native Markdown renderer with full styling (headings, lists, code blocks, blockquotes, links).
  - Heading IDs are automatically sanitized to prevent anchor conflicts with the main document table of contents.

## 1.3.1

- Release build for automated update channel deployment:
  - Validates and delivers in-app auto-update from v1.3.0 and prior versions
  - Features the new brand application icon assets
  - Includes download failure auto-recovery to prevent process dropping

## 1.3.0

- Updated brand application icon across all platforms:
  - Replaced the legacy icon with a freshly designed, crisp document glyph (`< • >`)
  - Full multi-resolution support for Windows ICO, macOS ICNS, iOS AppIcon, and Android mipmap assets
  - Added build.rs dependency tracking to ensure icon assets trigger automatic resource recompilation
- Added automatic update checking and Windows in-app one-click self-upgrade:
  - Startup silent check (deferred by 2.5s) and periodic 4-hour background polling via GitHub Releases API
  - Non-intrusive pulsating rocket badge (`🚀 v1.3.x`) in the top-right toolbar when an update is available
  - Release notes modal dialog displaying version badge, release name, scrollable changelog, and direct actions
  - "立即更新" (Update Now) one-click in-place update for portable users: automatically resolves current EXE path, downloads new standalone executable in the background, safely overwrites the old EXE in-place without manual file searching or moving, and restarts with session tabs preserved
  - Double-layer cleanup architecture: temporary download files and update scripts are deleted immediately on completion, plus startup sweep for historical leftovers
  - "检查更新" (Check for Updates) button integrated into the Settings popover with clean layout separator and adaptive update status
  - Fixed CSS selector specificity in the Settings popover to eliminate button clipping and text overflow
  - Retained "前往 GitHub 下载" (View on GitHub) option for users who prefer manual downloads or viewing release assets

## 1.2.1

- Added document encoding display and switcher:
  - Displays the active encoding format in the top-right tab bar next to document statistics
  - Clicking the encoding label opens a popover to quickly switch between UTF-8, GBK / ANSI, UTF-16 LE, and UTF-16 BE
  - Automatically decodes and re-renders the document upon switching, eliminating mojibake without external conversion tools
  - Respects the selected encoding when saving changes back to disk
- Optimized split-view editing mode:
  - Repositioned the source editor to the left and the live rendered preview to the right
  - Added a distinct 2px vertical divider line and subtle pane contrast matching IDE/Rider preview ergonomics
  - Fixed the split-view toolbar button icon to be precisely centered in its bounding box
- Enhanced reading and editing UX:
  - Added one-click copy buttons to code blocks on both desktop and mobile previews
  - Added Table of Contents (TOC Outline) navigation in the collapsible sidebar with smooth anchor jumping
  - Added an image lightbox viewer with click-to-zoom, mouse drag panning, and zoom controls
  - Added tab context menu (close other tabs, copy path, reveal in Windows Explorer / macOS Finder)
  - Added a word wrap toggle in the settings popover for code blocks and editor source

## 1.2.0

- Added native plain text (`.txt`) document reading and preview support:
  - Preserves original line breaks, whitespace, and tabs without Markdown formatting collisions
  - Safely escapes HTML special characters while avoiding false header, italic, or table rendering
  - Automatically disables LaTeX math and Mermaid diagrams for `.txt` files to avoid parsing errors
  - Full support for content zoom (Cmd/Ctrl +/-/0), in-page search (Cmd/Ctrl+F), and source editing (Cmd/Ctrl+E)
  - Extended Android and mobile preview shells to accept `.txt` and `text/plain` files
- Improved editing mode layout:
  - Docked the floating toolbar into a dedicated sticky top bar when entering edit mode, preventing toolbar controls from obscuring the top lines of source text
- Fixed author mode copying:
  - Ensured copied text extracts clean plain text without retaining raw Markdown syntax markers
- Added product screenshots:
  - Added preview mode and edit/settings mode screenshots to `docs/` and updated `README.md` / `README_zh.md`

## 1.1.1

- Fixed author mode copying Markdown source instead of the rendered text: **Copy body** now takes the visible article text from the rendered document, with blank lines between paragraphs and no `#`, `**`, `` ` ``, `>` or `-` markers
- Fixed the two heading buttons for the same reason: inline Markdown in a chapter heading is no longer copied along with the text

## 1.1.0

Windows-only release: the macOS and mobile shells are unchanged but are not published as packages yet.

- Added a settings panel behind the toolbar gear, stored in `settings.json` next to the other per-user files
- Added an "opening a Markdown file" choice between reusing the running window as a new tab and giving every file its own window
- Added a tab bar choice between accumulating tabs across launches and keeping only the current document
- Added a collapsible left sidebar that lists the current document's folder and recently opened files, so switching between chapters no longer needs the file picker; opening it widens the window instead of squeezing the text column
- Added an author mode that puts copy buttons beside the chapter heading and above the body, for copying the heading line, the title without its chapter number, and the whole body in one click
- Reused the running Windows window when another Markdown file is opened from Explorer, adding or activating a tab instead of creating a second window

## 0.1.0

- Established the independent **MD Previewer** product identity
- Changed executable, configuration, Windows ProgID, macOS bundle ID, Finder scheme, iOS bundle ID, and Android application ID so this fork can coexist with upstream
- Replaced the upstream icon and removed upstream marketing screenshots, App Store identity, signing team, and release evidence
- Disabled and removed automatic update checks, Sparkle integration, and Windows self-update until this fork has its own signed release channel
- Retained upstream copyright and MIT attribution in `LICENSE` and `NOTICE`
