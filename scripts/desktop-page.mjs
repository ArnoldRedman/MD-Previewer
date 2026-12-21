// 桌面预览页前端资源与全项目源码的统一读取入口。
// 验证脚本据此注入页面和做静态断言，不再各自解析 src/main.rs。
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));

// 桌面预览页的前端资源目录
const FRONTEND = 'frontend';
export const FRONTEND_JS_FILES = [
  'core.js',
  'pinyin.js',
  'tabs.js',
  'quick-open.js',
  'sidebar.js',
  'editor.js',
  'find.js',
  'widgets.js',
  'export.js',
  'plugins.js',
  'settings-update.js',
];

async function collectRustFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await collectRustFiles(full)));
    else if (entry.name.endsWith('.rs')) files.push(full);
  }
  return files;
}

const rustFiles = await collectRustFiles(join(root, 'src'));
export const rustSource = (
  await Promise.all(rustFiles.map((file) => readFile(file, 'utf8')))
).join('\n');

export const pageHtml = await readFile(join(root, FRONTEND, 'page.html'), 'utf8');
export const desktopScript = (
  await Promise.all(FRONTEND_JS_FILES.map((file) => readFile(join(root, FRONTEND, 'js', file), 'utf8')))
).join('\n');
export const desktopCss = await readFile(join(root, FRONTEND, 'page.css'), 'utf8');

// 静态断言的统一查找目标：Rust 全量源码 + 页面模板 + 前端脚本
export const appSource = `${rustSource}\n${pageHtml}\n${desktopScript}`;

// 测试页样式：真实页面里侧栏宽度由 Rust 注入，测试页补固定值
export const desktopStyle = `<style>:root { --sidebar-width: 260px; }</style>
<style>
${desktopCss}</style>`;

// 真实页面里由 Rust 渲染注入的前端文案，测试页用这套默认值
const DEFAULT_CONFIG = {
  btnEditJs: 'Edit',
  btnPreviewJs: 'Preview',
  btnRememberJs: 'Remember reading position',
  btnRememberClearJs: 'Stop remembering reading position',
  codeCopyJs: 'Copy',
  codeCopiedJs: 'Copied',
  fmPropertiesJs: 'Properties',
  jsonViewTreeJs: 'Tree',
  jsonViewRawJs: 'Raw',
  jsonExpandAllJs: 'Expand all',
  jsonCollapseAllJs: 'Collapse all',
  csvViewTableJs: 'Table',
  sidebarEmptyJs: 'Nothing to show',
  quickOpenEmptyJs: 'No matching files',
  quickOpenTagTabJs: 'Open',
  quickOpenTagFolderJs: 'Folder',
  quickOpenTagRecentJs: 'Recent',
  sidebarOutlineEmptyJs: 'No headings',
  sidebarFolderJs: 'This folder',
  sidebarRecentJs: 'Recent',
  sidebarOutlineJs: 'Outline',
  tabPinJs: 'Pin Tab',
  tabUnpinJs: 'Unpin Tab',
  inputNewFileTitleJs: 'New File',
  inputNewFilePlaceholderJs: 'File name (.md added if omitted)',
  inputNewDirTitleJs: 'New Folder',
  inputNewDirPlaceholderJs: 'Folder name',
  inputRenameTitleJs: 'Rename',
  inputInvalidNameJs: 'Invalid name: cannot be empty or contain path or special characters',
  statWordsJs: 'words',
  statCharsJs: 'chars',
  copyTitleLineJs: 'Copy heading',
  copyTitleJs: 'Copy title',
  copyBodyJs: 'Copy body',
  copiedJs: 'Copied',
  cargoVersion: '1.4.3',
  updateStatusCheckingJs: 'Checking...',
  updateStatusLatestJs: 'Up to date',
  updateStatusFailedJs: 'Check failed',
  updateDownloadingJs: 'Downloading...',
  updateInstallingJs: 'Installing...',
  updateFailedJs: 'Update failed: ',
  btnUpdateTextJs: 'Update Available',
  btnCheckUpdateJs: 'Check for Updates',
  shortcutBindHintJs: 'Click a key badge to rebind (supports Shift+Shift), Esc to cancel',
  shortcutRecordingJs: 'Press keys…',
  shortcutNeedModifierJs: 'Use Ctrl/Alt, F1–F12, or double-tap Shift',
  shortcutReservedJs: 'This key combination is reserved',
  shortcutConflictJs: 'Already used by: ',
  shortcutResetOneJs: 'Reset to default',
  bookmarkAddJs: 'Bookmark paragraph (Ctrl+D)',
  bookmarkRemoveJs: 'Remove paragraph bookmark',
  sidebarBookmarksJs: 'Bookmarks',
  copyRichDoneJs: 'Rich text copied',
  copyRichFailedJs: 'Could not copy rich text',
  exportHtmlDoneJs: 'Exported standalone HTML',
  exportImageDoneJs: 'Exported long PNG image',
  exportImageFailedJs: 'Could not generate image',
  exportImageRenderingJs: 'Rendering…',
  defaultShortcuts: {
    'quick-open': 'Ctrl+T',
    'close-tab': 'Ctrl+W',
    'reopen-tab': 'Ctrl+Shift+T',
    'new-file': 'Ctrl+N',
    'open-file': 'Ctrl+O',
    save: 'Ctrl+S',
    'save-as': 'Ctrl+Shift+S',
    'toggle-edit': 'Ctrl+E',
    'split-view': 'Ctrl+\\',
    'toggle-sidebar': 'Ctrl+B',
    find: 'Ctrl+F',
    refresh: 'Ctrl+R',
    'zoom-in': 'Ctrl+=',
    'zoom-out': 'Ctrl+-',
    'zoom-reset': 'Ctrl+0',
    print: 'Ctrl+P',
    'toggle-bookmark': 'Ctrl+D',
    'open-settings': 'Ctrl+,',
  },
  // 默认按 Windows 发布资产，验证脚本按需覆盖成 Linux / 空列表
  updateAssetSuffixes: ['-windows-x64.exe', '-Setup.exe'],
};

export function configJson(overrides = {}) {
  return JSON.stringify({ ...DEFAULT_CONFIG, ...overrides });
}

export function configScript(overrides = {}) {
  return `<script>window.__mdPreviewerConfig = ${configJson(overrides)};</script>`;
}
