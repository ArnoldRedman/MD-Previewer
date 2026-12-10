# MD Previewer

**English · [简体中文](README_zh.md)**

[![CI](https://github.com/ArnoldRedman/md-preview/actions/workflows/ci.yml/badge.svg)](https://github.com/ArnoldRedman/md-preview/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A small, local-first Markdown reader and quick editor built with Rust and the system WebView. It does not bundle Chromium or Electron: the portable build is about 3.7 MB and the installer about 4.5 MB.

![MD Previewer icon](docs/icon.png)

## Screenshots

### Interactive Feature Demos (Pure SVG / CSS)

| Anchor Split Sync & Widths (`v1.9.0`) | Pinyin Search, Edge Peek & Bookmarks (`v1.9.0`) | Export Studio: Rich / HTML / PNG (`v1.9.0`) |
| :---: | :---: | :---: |
| <img src="docs/images/demo-split-en.svg" alt="Anchor-synced split scroll and reading width demo" width="290" /> | <img src="docs/images/demo-tools-en.svg" alt="Pinyin search, left-edge peek and margin bookmarks demo" width="290" /> | <img src="docs/images/demo-export-en.svg" alt="Rich text copy, offline HTML and long PNG export demo" width="290" /> |
| **Instant Launch & Structured Views (`v1.8.0–v1.8.1`)** | **Reading Palettes, YAML Cards & CLI (`v1.8.1`)** | **Shortcut Rebinding & Double-Tap Shift (`v1.8.2`)** |
| <img src="docs/images/demo-speed-en.svg" alt="Lightweight native architecture and JSON/CSV views demo" width="290" /> | <img src="docs/images/demo-palettes-en.svg" alt="Reading palettes, YAML frontmatter card and CLI piping demo" width="290" /> | <img src="docs/images/demo-shortcuts-en.svg" alt="Visual shortcut customization and double-tap Shift demo" width="290" /> |

### Preview Mode
![MD Previewer Preview](docs/preview.png)

### Editor & Settings Mode
![MD Previewer Editor](docs/editor.png)

### Dark Mode
![MD Previewer Dark Mode](docs/preview-dark.png)

## What it does

- Opens Markdown and text files (`.txt`, `.json`, `.csv`, `.tsv`, `.toml`, `.yaml`, `.log`, source code, files without an extension) from the command line, file picker, drag and drop, OS file associations, or stdin piping (`md-previewer -` creates a temporary preview cleaned up on exit; `--wait` launches an isolated window that exits once passed tabs close); binary files are refused.
- Structured & plain-text rendering: YAML Frontmatter renders as collapsible property cards (both desktop and mobile); `.json` opens as a collapsible tree and `.csv`/`.tsv` parse per RFC 4180 with sticky headers, each with one-click Tree/Table ↔ Source toggling; other non-Markdown text uses clean monospace layout, configurable in settings.
- Document encoding detection, conversion, and Save As: displays the active encoding in the top-right, reopens the file as UTF-8, UTF-8 BOM, GBK / ANSI, UTF-16 LE, or UTF-16 BE to fix mojibake, converts the file to any of them in place (with a confirmation when characters would be lost), and saves a copy elsewhere with Ctrl/Cmd+Shift+S.
- Side-by-side split view: source editor on the left, live preview on the right, with a clean Rider-style divider line, centered split button, and bidirectional source-line anchor scroll sync across diagrams, tables, and math blocks.
- Rider-style tabs & Quick Open: supports pinned tabs across restarts, batch closing (left/right/all), `Ctrl/Cmd+Shift+T` tab reopen, and a `Ctrl/Cmd+T` Quick Open palette (aggregating open tabs, workspace files, and recent history with Chinese Pinyin / initials fuzzy matching); opening another file from Windows Explorer reuses the running window.
- Windows tab tear-off: a floating tab preview follows the pointer, including outside the application. Drop outside the source tab bar (including in the document area) to open it separately, or onto another window's highlighted tab bar to merge it. Unsaved text, editing mode, selection, reading position, and zoom travel with the tab; Escape cancels. Dragging the only tab into empty space moves its window. Session restore combines remaining windows' files into one window.
- Tab context menu: pin tabs, batch close, copy path, and reveal the file in Explorer or Finder.
- Rider-style collapsible left sidebar: lazy-loaded directory tree (natural sorting, live filename & Pinyin/initials filter, locate active file, new file/folder, `F2` rename, trash delete), recent files, and a Table of Contents (TOC Outline) for quick anchor navigation; drag its right edge to resize (180–560px, `Ctrl/Cmd+B` toggles it), and the width is remembered across launches, and hover the left window edge while collapsed to peek without shifting layout.
- Non-invasive paragraph margin bookmarks: hover any preview block to toggle a margin bookmark button (or press `Ctrl/Cmd+D` for the viewport top block); bookmarks appear at the top of the Outline panel and persist locally by block index + excerpt without modifying `.md` files.
- One-click export & share: Copy Rich Text (inline typography + syntax highlight colors ready for Word/Feishu/WeChat), Export zero-script standalone offline HTML, and Export Long PNG (`480 / 820 / 1080px` width × Auto/Light/Dark theme).
- One-click copy buttons on code blocks across desktop and mobile previews.
- Image lightbox viewer with click-to-zoom, mouse drag panning, and zoom controls.
- Settings panel for appearance (System / Light / Dark), reading palettes (Default / Sepia / Slate), reading column width (Narrow 680px / Standard 820px / Wide 1080px / Full), window reuse, tab accumulation mode, word wrap toggle, visual shortcut customization (click any key badge to rebind, supports Rider-style double-tap `Shift`, conflict validation, per-shortcut disable toggles, and one-click reset), run log viewing and clearing, and manual check for updates.
- Automatic update checks: silent check after startup and periodic 4-hour background polling via GitHub Releases, with an update badge, release notes dialog, in-app background download with real-time progress, and seamless one-click in-place update restart without console windows. The downloaded asset matches the platform and install form: the portable exe or Setup installer on Windows, `tar.gz` or `.deb` on Linux. Update checks and downloads go through the gh-proxy.com mirror by default, since direct GitHub access is unreliable in mainland China; the settings panel can turn the mirror off.
- Includes an author mode that adds copy buttons for the chapter heading line, the title without its chapter number, and the whole body.
- Reloads previews when another editor changes the file.
- Supports tables, task lists, syntax highlighting, GitHub alerts, KaTeX, Mermaid, local images, and local document links.
- Includes preview search, word highlighting (select or double-click a word and every other occurrence is marked), content zoom, print, source editing, and reliable autosave.
- Big-document friendly: only the visible part renders on the first paint, so multi-megabyte Markdown opens straight away; a search with too many matches marks the first 2000 instead of freezing the UI.
- Uses native iOS and Android shells for read-only mobile previews.

All rendering assets are bundled locally. Automatic update checks are routed through GitHub Releases.

Published downloads are the **Windows installer / portable build**, the **Android APK**, and the **Linux packages**. macOS and iOS still build from source, because this fork has no Apple signing identity. The Linux `tar.gz` and `.deb` are built by CI and attached to the matching release.

Downloads, screenshots and recent release highlights: <https://arnoldredman.github.io/MD-Previewer/>.

## Windows one-click build

On Windows, double-click the repository-root file:

```text
build-windows.cmd
```

It runs Rust tests, creates the release executable, builds the installer, and verifies installation/uninstallation in an isolated directory. Outputs are written to `dist`:

```text
dist\MD-Previewer-windows-x64.exe   portable single-file build
dist\MD-Previewer-Setup.exe         per-user installer
dist\SHA256SUMS.txt                 SHA-256 checksums
```

The installer is an Inno Setup wizard and needs no administrator rights. Defaults to `%LOCALAPPDATA%\Programs\MD Previewer`, with the folder, a desktop shortcut, and the “Open with” formats as wizard choices: Markdown (`.md .markdown .mdown .mkd`), plain text (`.txt .log`), config (`.json .toml .yaml .yml`), and `.env`. It creates Start Menu and uninstall entries and adds “Edit with MD Previewer” to the classic file context menu. Associations are registered, never forced: Windows keeps its current default app until the user picks MD Previewer. It uses the system WebView2 runtime and does not bundle WebView2. Building the installer needs Inno Setup 6 (`winget install -e --id JRSoftware.InnoSetup`); use `build-windows.cmd --no-pause` from a terminal or CI.

## Build

```bash
cargo test
cargo build --release
./target/release/md-previewer README.md
```

Windows output: `target/release/md-previewer.exe`.

macOS universal app:

```bash
./bundle.sh
./install.sh
```

Linux packages (must run on Linux; produces `dist/md-previewer-<version>-linux-x64.tar.gz` and `dist/md-previewer_<version>_amd64.deb`):

```bash
cargo build --release
./scripts/build-linux.sh
```

Mobile builds:

```bash
cd mobile/ios && xcodegen generate
cd mobile/android && ./gradlew :app:assembleDebug
```

Run the repository verification entry point with:

```bash
./scripts/verify.sh
```

Frontend assets (the WebView page under `frontend/` and the mobile renderer) are plain files, checked separately:

```bash
npm ci          # installs ESLint and Playwright (cache the directory in CI)
npm run lint    # static checks for the WebView and mobile scripts
```

`./scripts/verify.sh` runs that lint step when `node_modules/.bin/eslint` exists, and runs the Playwright checks when Playwright is importable.

To check features by hand: open [`samples/manual-check.md`](samples/manual-check.md) in the app. It lists the steps and the expected result for each interaction.

## Privacy and security

MD Previewer has no accounts, telemetry, analytics, or background update requests. Web links open only after user interaction; Markdown, diagrams, formulas, and code highlighting render locally. Documents can still reference remote images or other web resources, which the system WebView may request when rendering them.

Raw HTML in Markdown is sanitized through an allowlist on both desktop and mobile renderers: scripts, embeds, event handlers, inline styles, and unsafe URI schemes are stripped before rendering.

## Fork identity

- Product: **MD Previewer**
- Executable/package: `md-previewer`
- Desktop app ID: `io.github.arnoldredman.mdpreviewer`
- Mobile app ID: `io.github.arnoldredman.mdpreviewer.mobile`
- Configuration directory: `md-previewer`

This project is derived from [`vorojar/md-preview`](https://github.com/vorojar/md-preview). See [NOTICE](NOTICE) and [LICENSE](LICENSE) for attribution.

## License

MIT. Copyright notices for the upstream project and this fork are retained in [LICENSE](LICENSE).
