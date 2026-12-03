// 桌面端编辑与体验增强综合验证：
// 编辑态 Ctrl+F 搜索、Tab/Shift+Tab 缩进、分屏实时预览增强与拖拽比例、
// Mermaid 主题切换重绘、Ctrl+Shift+T 重开标签、侧栏文件筛选与大纲跟随、
// 页内外部修改冲突条、灯箱多图导航与双击缩放。
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

import { configJson, desktopCss, desktopScript, pageHtml } from './desktop-page.mjs';

const enhanceJs = await readFile(new URL('../frontend/preview-enhance.js', import.meta.url), 'utf8');

function assemblePage() {
  let html = pageHtml
    .replace('{{base_tag}}', () => '')
    .replace('{{css_light}}', () => '')
    .replace('{{css_dark}}', () => '')
    .replace('{{sidebar_width}}', () => '240')
    .replace('{{css}}', () => desktopCss)
    .replace('{{body_class}}', () => 'has-tabs')
    .replace('{{config_json}}', () => configJson({
      btnEditJs: 'Edit',
      btnPreviewJs: 'Preview',
      sidebarEmptyJs: 'Empty',
      sidebarOutlineEmptyJs: 'No headings',
      statWordsJs: 'words',
      statCharsJs: 'chars',
    }))
    .replace('{{preview_html}}', () => '<p>Initial</p>')
    .replace('{{raw_md_escaped}}', () => 'Initial')
    .replace('{{needs_math}}', () => 'false')
    .replace('{{needs_mermaid}}', () => 'false')
    .replace('{{preview_enhance_js}}', () => enhanceJs)
    .replace('{{js}}', () => desktopScript)
    .replace(/\{\{[a-zA-Z0-9_]+\}\}/g, 'label');

  const stubScript = `<script>
    window.__messages = [];
    window.ipc = { postMessage(m) { window.__messages.push(m); } };
    window.__mermaidCalls = [];
    window.mermaid = {
      initialize(cfg) { window.__lastMermaidTheme = cfg.theme; },
      render(id, src) {
        window.__mermaidCalls.push({ id, src, theme: window.__lastMermaidTheme });
        return Promise.resolve({ svg: '<svg data-theme="' + window.__lastMermaidTheme + '"></svg>' });
      }
    };
  </script>`;
  return html.replace('<body class="has-tabs">', `<body class="has-tabs">${stubScript}`);
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
await page.setContent(assemblePage());

await page.evaluate(() => {
  window.__setTabs([{ id: 1, name: 'plan.md', path: '/docs/plan.md', active: true, missing: false, dirty: false }]);
  window.__setContent(
    '<h1>Title</h1><pre><code class="language-mermaid">graph TD\nA-->B</code></pre>' +
    '<p><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="First" width="24" height="24"></p>' +
    '<p><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="Second" width="24" height="24"></p>',
    'alpha line one\nbeta alpha line two\ngamma alpha line three',
    '',
    false,
    true,
  );
});

// 1. Mermaid 渲染后切换深色主题自动重绘
await page.waitForSelector('.mdp-mermaid svg[data-theme="default"]', { timeout: 3000 });
await page.emulateMedia({ colorScheme: 'dark' });
await page.waitForSelector('.mdp-mermaid svg[data-theme="dark"]', { timeout: 3000 });
await page.emulateMedia({ colorScheme: 'light' });

// 2. 图片灯箱多图导航（箭头切换 + 页码 + 双击缩放）
await page.locator('#preview img[alt="First"]').click();
const lbInit = await page.evaluate(() => ({
  open: document.body.classList.contains('lightbox-open'),
  counter: document.getElementById('lb-counter').textContent,
  caption: document.getElementById('lb-caption').textContent,
}));
if (!lbInit.open || lbInit.counter !== '1 / 2' || lbInit.caption !== 'First') {
  throw new Error(`Lightbox multi-image init failed: ${JSON.stringify(lbInit)}`);
}
await page.keyboard.press('ArrowRight');
const lbNext = await page.evaluate(() => ({
  counter: document.getElementById('lb-counter').textContent,
  caption: document.getElementById('lb-caption').textContent,
}));
if (lbNext.counter !== '2 / 2' || lbNext.caption !== 'Second') {
  throw new Error(`Lightbox ArrowRight failed: ${JSON.stringify(lbNext)}`);
}
await page.locator('#lb-img').dblclick();
if ((await page.locator('#lb-zoom-reset').textContent()) !== '200%') {
  throw new Error('Lightbox dblclick did not toggle to 200%');
}
await page.keyboard.press('Escape');

// 3. Ctrl+Shift+T 发送 reopen-tab IPC
await page.evaluate(() => { window.__messages = []; });
await page.keyboard.press('Control+Shift+T');
if (!(await page.evaluate(() => window.__messages.includes('reopen-tab')))) {
  throw new Error('Ctrl+Shift+T did not post reopen-tab IPC');
}

// 4. 侧栏文件名快速筛选
await page.evaluate(() => {
  window.__setSettings({ sidebarOpen: true });
  window.__setSidebar({
    folder: [
      { path: '/docs/plan.md', name: 'plan.md', dir: 'docs', active: true },
      { path: '/docs/notes.md', name: 'notes.md', dir: 'docs', active: false },
      { path: '/docs/roadmap.md', name: 'roadmap.md', dir: 'docs', active: false },
    ],
    recent: [],
  });
});
await page.locator('#sidebar-filter').fill('road');
const filteredNames = await page.locator('#sidebar-list .sidebar-name').allTextContents();
if (filteredNames.length !== 1 || filteredNames[0] !== 'roadmap.md') {
  throw new Error(`Sidebar filter failed: ${JSON.stringify(filteredNames)}`);
}
await page.locator('#sidebar-filter').fill('');

// 5. 编辑态 Ctrl+F 搜索 + Tab/Shift+Tab 缩进
await page.evaluate(() => window.__mdPreviewerEnterEdit());
await page.keyboard.press('Control+f');
await page.locator('#find-input').fill('alpha');
await page.waitForFunction(() => document.getElementById('find-state').textContent === '1/3', null, { timeout: 2000 });
await page.locator('#find-input').press('Enter');
const editFindSecond = await page.evaluate(() => {
  const ta = document.getElementById('editor');
  return {
    state: document.getElementById('find-state').textContent,
    selected: ta.value.slice(ta.selectionStart, ta.selectionEnd),
    start: ta.selectionStart,
  };
});
if (editFindSecond.state !== '2/3' || editFindSecond.selected !== 'alpha' || editFindSecond.start === 0) {
  throw new Error(`Editor find failed: ${JSON.stringify(editFindSecond)}`);
}
await page.keyboard.press('Escape');
const focusBackToEditor = await page.evaluate(() => document.activeElement && document.activeElement.id === 'editor');
if (!focusBackToEditor) {
  throw new Error('Closing editor findbar should return focus to #editor');
}

// Tab 多行缩进与 Shift+Tab 反缩进
await page.evaluate(() => {
  const ta = document.getElementById('editor');
  ta.value = 'line1\nline2';
  ta.focus();
  ta.setSelectionRange(0, ta.value.length);
});
await page.keyboard.press('Tab');
const indented = await page.evaluate(() => document.getElementById('editor').value);
if (indented !== '  line1\n  line2') {
  throw new Error(`Tab indent failed: ${JSON.stringify(indented)}`);
}
await page.keyboard.press('Shift+Tab');
const unindented = await page.evaluate(() => document.getElementById('editor').value);
if (unindented !== 'line1\nline2') {
  throw new Error(`Shift+Tab unindent failed: ${JSON.stringify(unindented)}`);
}

// 6. 分屏实时预览触发增强（Alerts + Mark）+ 分屏拖拽条调比例
await page.locator('#btn-split').click();
await page.waitForTimeout(200);
await page.evaluate(() => {
  window.__setLivePreview(
    '<blockquote><p>[!TIP]\nLive tip</p></blockquote><p>==live mark==</p>',
    false,
    false,
  );
});
const liveEnhanced = await page.evaluate(() => ({
  hasAlert: !!document.querySelector('#preview .markdown-alert-tip'),
  markText: document.querySelector('#preview mark.mdp-mark')?.textContent,
}));
if (!liveEnhanced.hasAlert || liveEnhanced.markText !== 'live mark') {
  throw new Error(`Split live preview did not run enhancers: ${JSON.stringify(liveEnhanced)}`);
}

const splitGeo = await page.evaluate(() => {
  const ed = document.getElementById('editor').getBoundingClientRect();
  const rs = document.getElementById('split-resizer').getBoundingClientRect();
  const pv = document.getElementById('preview').getBoundingClientRect();
  return { edRight: Math.round(ed.right), rsLeft: Math.round(rs.left), pvLeft: Math.round(pv.left) };
});
if (Math.abs(splitGeo.edRight - splitGeo.pvLeft) > 8 || splitGeo.rsLeft < splitGeo.edRight - 10) {
  throw new Error(`Split resizer is not between editor and preview: ${JSON.stringify(splitGeo)}`);
}
await page.locator('#split-resizer').focus();
await page.keyboard.press('Shift+ArrowRight');
const ratioAfter = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--split-ratio').trim());
if (ratioAfter !== '60%') {
  throw new Error(`Split resizer keyboard resize failed: ${ratioAfter}`);
}
await page.locator('#split-resizer').dblclick();
const ratioReset = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--split-ratio').trim());
if (ratioReset !== '50%') {
  throw new Error(`Split resizer dblclick reset failed: ${ratioReset}`);
}

// 7. 页内外部修改冲突提示条（加载磁盘版本发送 external-change:discard）
await page.evaluate(() => {
  window.__messages = [];
  window.__showExternalConflictNotice(true);
});
if (await page.locator('#conflict-notice').evaluate((el) => el.style.display !== 'flex')) {
  throw new Error('Conflict notice did not appear');
}
await page.locator('#conflict-reload').click();
const conflictResult = await page.evaluate(() => ({
  hidden: document.getElementById('conflict-notice').style.display === 'none',
  discardSent: window.__messages.includes('external-change:discard'),
}));
if (!conflictResult.hidden || !conflictResult.discardSent) {
  throw new Error(`Conflict reload action failed: ${JSON.stringify(conflictResult)}`);
}

await browser.close();
console.log('[editor-and-ux-enhancements-verify] OK');
