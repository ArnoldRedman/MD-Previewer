# MD Previewer

**[English](README.md) · 简体中文**

[![CI](https://github.com/ArnoldRedman/md-preview/actions/workflows/ci.yml/badge.svg)](https://github.com/ArnoldRedman/md-preview/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

MD Previewer 是一个体积小、本地优先的 Markdown 阅读器和快速编辑器，桌面端使用 Rust 与系统 WebView，不内置 Chromium，也不依赖 Electron —— 免安装版约 3.7 MB、安装包约 4.5 MB。

![MD Previewer 图标](docs/icon.png)

## 效果展示

### 核心能力动效演示（纯 SVG / CSS）

| 分栏锚点同步 & 阅读栏宽 (`v1.9.0`) | 拼音快搜 · 边缘偷看 · 页边书签 (`v1.9.0`) | 一站式多格式导出工坊 (`v1.9.0`) |
| :---: | :---: | :---: |
| <img src="docs/images/demo-split-zh.svg" alt="分栏锚点同步与四档阅读栏宽演示" width="290" /> | <img src="docs/images/demo-tools-zh.svg" alt="拼音检索、折叠侧栏偷看与页边书签演示" width="290" /> | <img src="docs/images/demo-export-zh.svg" alt="复制富文本、导出离线 HTML 与长图 PNG 演示" width="290" /> |
| **极速冷启 · JSON / CSV 结构化视图 (`v1.8.0–v1.8.1`)** | **三套阅读色板 · YAML 卡片 · CLI 管道 (`v1.8.1`)** | **自定义快捷键 · 冲突拦截 · 双击 Shift (`v1.8.2`)** |
| <img src="docs/images/demo-speed-zh.svg" alt="原生轻量架构与结构化视图演示" width="290" /> | <img src="docs/images/demo-palettes-zh.svg" alt="阅读色板切换与 Frontmatter 卡片演示" width="290" /> | <img src="docs/images/demo-shortcuts-zh.svg" alt="自定义快捷键与双击 Shift 演示" width="290" /> |

### 预览模式
![MD Previewer 预览模式](docs/preview.png)

### 编辑模式与设置面板
![MD Previewer 编辑模式与设置面板](docs/editor.png)

### 深色模式
![MD Previewer 深色模式](docs/preview-dark.png)

## 当前功能

- 从命令行、文件选择器、拖放、系统文件关联或标准输入管道（`md-previewer -`，生成临时预览且关闭自动清理；`--wait` 启动隔离窗口并等待标签关闭后退出）打开 Markdown 与各类文本文件（`.txt`、`.json`、`.csv`、`.tsv`、`.toml`、`.yaml`、`.log`、源码、无扩展名文件等），二进制文件会被拒绝
- 结构化与纯文本渲染：正文顶部 YAML Frontmatter 自动折叠为属性卡片（桌面与移动端均已适配）；`.json` 默认以折叠树打开，`.csv`/`.tsv` 走 RFC 4180 解析为粘性表头表格，均支持「树/表格 ↔ 源码」一键切换；其余非 Markdown 文本按等宽纯文本安全排版，打开模式可在设置里调整
- 文档编码识别、转码与另存为：右上角实时显示编码，支持按 UTF-8、UTF-8 BOM、GBK/ANSI、UTF-16 LE、UTF-16 BE 重新打开以纠正乱码，也能把文件原地转换为任一编码（会丢字符时先确认），Ctrl/Cmd+Shift+S 另存为
- 双栏实时预览：左侧源码编辑、右侧实时渲染，配备 Rider 风格竖向清晰分界线与居中切换按钮；支持基于渲染块源码行锚点的双向分段线性同步滚动（表格、图表与公式区块不漂移）
- Rider 风格多文档页签与快速打开：支持固定页签（跨启动持久化）、关闭左侧/右侧/全部、拖拽拆窗合并、`Ctrl/Cmd+Shift+T` 恢复已关标签，以及 `Ctrl/Cmd+T` 快速打开面板（聚合已开标签、当前目录与最近记录，支持中文拼音全拼 / 首字母与容错模糊检索）；在 Windows 资源管理器中再次打开文件会复用现有窗口
- 标签右键快捷菜单：固定页签、批量关闭、一键复制文件绝对路径、在系统文件管理器中快速定位
- Rider 风格可折叠左侧栏：包含按需懒加载目录树（自然序号排序、中文拼音/首字母实时筛选、定位当前文件、新建文件/文件夹、`F2` 重命名、回收站删除）、最近打开历史与大纲目录（TOC Outline）；右缘可拖动调整宽度（180–560px，`Ctrl/Cmd+B` 开合），宽度跨启动记住；收起时悬停窗口左边缘可平滑浮动呼出偷看
- 非侵入式段落页边书签：预览区段落悬停显示页边书签按钮（`Ctrl/Cmd+D` 快捷切换），自动置顶聚合到大纲视图，并按文档段落摘要持久化保存在本地配置中，绝不污染 `.md` 源码
- 导出与富文本分享：顶栏「导出」支持一键复制富文本（保留排版与代码高亮配色，直接粘贴到公众号/飞书/Word）、导出零脚本单文件离线 HTML，以及生成长图 PNG（可选 `480 / 820 / 1080px` 宽度与自动/浅色/深色主题）
- 代码块一键复制按钮（桌面与移动端均已原生适配）
- 图片点击灯箱（Lightbox）放大查看，支持缩放控制与鼠标拖拽平移
- 工具栏齿轮设置面板：支持外观主题（跟随系统 / 浅色 / 深色）、阅读色板（默认 / 暖纸 Sepia / 墨灰 Slate）与阅读栏宽（窄栏 680px / 标准 820px / 宽栏 1080px / 全宽）切换、窗口复用偏好、标签累计模式、代码块/正文软换行（Word Wrap）开关、可视化自定义快捷键（点击徽标录制改绑、支持 Rider 风格双击 `Shift`、冲突拦截、按条目启用禁用与一键恢复默认）、运行日志查看与清理，以及手动检查更新
- 自动版本检测与一键更新：应用启动后延迟静默检测、后台每隔 4 小时轻量轮询 GitHub Releases，检测到新版后顶栏高亮徽标提醒；支持 Markdown 富文本更新日志展示，并在应用内后台下载显示实时进度，无黑框控制台平滑替换重启。下载的包跟平台和安装形态走：Windows 用便携 exe 或 Setup 安装器，Linux 用 tar.gz 或 deb。检查更新和下载安装包默认走 gh-proxy.com 镜像，绕开国内直连 GitHub 慢的问题；设置里可关掉「更新加速镜像」改回直连
- 作者模式：在章节标题旁和正文上方加复制按钮，分别复制整行标题、去掉「第 N 章」序号的标题，以及全部正文
- 外部编辑器写盘后自动刷新
- 表格、任务列表、代码高亮、GitHub Alerts、KaTeX、Mermaid、本地图片和本地文档链接
- 预览搜索、选中或双击取词后在正文里高亮同一个词的其它出现位置、正文缩放、打印、源码编辑和可靠自动保存
- 大文档友好：首屏只渲染可见部分，几 MB 的 Markdown 也能直接打开；搜索命中过多时先标出前 2000 处，不会把界面拖住
- iOS 与 Android 原生只读预览外壳

渲染资源全部离线内置。自动更新检查通过 GitHub Releases API 安全校验与更新。

对外发布的是 **Windows 安装包 / 免安装版**、**Android APK** 和 **Linux 包**。macOS 与 iOS 仍需从源码构建，因为本 fork 没有 Apple 签名身份。Linux 的 `tar.gz` 与 `.deb` 由 CI 构建后挂到对应的 Release。

下载、截图与最近几版的更新要点：<https://arnoldredman.github.io/MD-Previewer/>。

## Windows 一键构建

在 Windows 上直接双击仓库根目录的：

```text
build-windows.cmd
```

脚本会依次运行 Rust 测试、Release 构建、安装包生成，以及隔离目录中的安装/卸载自测。产物位于 `dist`：

```text
dist\MD-Previewer-windows-x64.exe   单文件便携版
dist\MD-Previewer-Setup.exe         当前用户安装包
dist\SHA256SUMS.txt                 SHA-256 校验值
```

安装包是 Inno Setup 向导，不需要管理员权限。默认装到 `%LOCALAPPDATA%\Programs\MD Previewer`，安装目录、桌面快捷方式、以及要加入“打开方式”的格式都在向导里勾选：Markdown（`.md .markdown .mdown .mkd`）、纯文本（`.txt .log`）、配置（`.json .toml .yaml .yml`）和 `.env`。同时创建开始菜单入口、卸载入口和文件右键「以 MD Previewer 编辑」。关联只做登记、不强设默认：系统会继续用原来的默认程序，直到用户在“打开方式”里选 MD Previewer。它依赖系统 WebView2，不会把 WebView2 打进安装包。编译安装包需要 Inno Setup 6（`winget install -e --id JRSoftware.InnoSetup`）；命令行或 CI 可用 `build-windows.cmd --no-pause` 跳过结束暂停。

## 构建

```bash
cargo test
cargo build --release
./target/release/md-previewer README.md
```

Windows 产物：`target/release/md-previewer.exe`。

macOS 通用应用：

```bash
./bundle.sh
./install.sh
```

Linux 包（必须在 Linux 上跑；产出 `dist/md-previewer-<version>-linux-x64.tar.gz` 与 `dist/md-previewer_<version>_amd64.deb`）：

```bash
cargo build --release
./scripts/build-linux.sh
```

移动端：

```bash
cd mobile/ios && xcodegen generate
cd mobile/android && ./gradlew :app:assembleDebug
```

仓库统一验证入口：

```bash
./scripts/verify.sh
```

前端资源（`frontend/` 下的 WebView 页面、手机渲染层）是独立文件，单独做静态检查：

```bash
npm ci          # 安装 ESLint 和 Playwright
npm run lint    # 检查 WebView 与手机端脚本
```

`./scripts/verify.sh` 会在 `node_modules/.bin/eslint` 存在时跑 lint，在 Playwright 可用时跑浏览器验证。

动手验功能：用应用打开 [`samples/manual-check.md`](samples/manual-check.md)，里面按功能列了操作步骤和期望结果。

## 隐私与安全

MD Previewer 没有账号、遥测、分析统计或后台更新请求。网页链接只在用户主动点击后交给系统打开；Markdown、图表、公式和代码高亮都在本机渲染。文档仍可能引用远程图片或其他网络资源，系统 WebView 在渲染时可能请求这些资源。

桌面端与移动端均内置白名单 HTML 消毒器：渲染前会自动剥离脚本、嵌入框、事件属性、危险内联样式及非法链接协议。

## Fork 身份

- 产品名：**MD Previewer**
- 可执行文件/包名：`md-previewer`
- 桌面 App ID：`io.github.arnoldredman.mdpreviewer`
- 移动端 App ID：`io.github.arnoldredman.mdpreviewer.mobile`
- 配置目录：`md-previewer`

本项目派生自 [`vorojar/md-preview`](https://github.com/vorojar/md-preview)。归属信息见 [NOTICE](NOTICE) 与 [LICENSE](LICENSE)。

## 许可证

MIT。上游项目与当前 fork 的版权声明均保留在 [LICENSE](LICENSE) 中。
