// 导出分享功能验证：富文本复制、离线零脚本 HTML 导出（按需带 KaTeX 样式）及长图 PNG 渲染
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

import { configJson, desktopCss, desktopScript, pageHtml } from './desktop-page.mjs';

const enhanceJs = await readFile(new URL('../frontend/preview-enhance.js', import.meta.url), 'utf8');

function assert(cond, msg) {
  if (!cond) {
    throw new Error(msg);
  }
}

function assemblePage() {
  const hljsLight = '.hljs-keyword { color: rgb(207, 34, 46); }';
  const hljsDark = '.hljs-keyword { color: rgb(255, 123, 114); }';
  const html = pageHtml
    .replace('{{base_tag}}', () => '')
    .replace('{{css_light}}', () => hljsLight)
    .replace('{{css_dark}}', () => hljsDark)
    .replace('{{sidebar_width}}', () => '240')
    .replace('{{css}}', () => desktopCss)
    .replace('{{body_class}}', () => 'has-tabs')
    .replace('{{config_json}}', () => configJson({
      statWordsJs: 'words',
      statCharsJs: 'chars',
      exportImageRenderingJs: 'Rendering…',
      exportImageFailedJs: 'Failed',
    }))
    .replace('{{preview_html}}', () => '<p>Initial</p>')
    .replace('{{raw_md_escaped}}', () => 'Initial')
    .replace('{{needs_math}}', () => 'false')
    .replace('{{needs_mermaid}}', () => 'false')
    .replace('{{preview_enhance_js}}', () => enhanceJs)
    .replace('{{js}}', () => desktopScript)
    .replace(/\{\{[a-zA-Z0-9_]+\}\}/g, 'label');

  const katexStyle = '<style id="katex-css">.katex { font-size: 1.1em; }</style>';
  const stub = `<script>
    window.__messages = [];
    window.ipc = { postMessage(m) { window.__messages.push(m); } };
  </script>`;
  return html
    .replace('</head>', `${katexStyle}</head>`)
    .replace('<body class="has-tabs">', `<body class="has-tabs">${stub}`);
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const errors = [];
page.on('pageerror', (err) => errors.push(err.message));

try {
  await page.setContent(assemblePage());

  const baseDocHtml = [
    '<h1>Export Demo</h1>',
    '<pre><code class="language-js"><span class="hljs-keyword">const</span> answer = 42;</code><button class="code-copy-btn">Copy</button></pre>',
    '<div class="author-actions"><button>Copy Author</button></div>',
    '<p>Check <mark class="search-hit">found</mark> and <mark class="mdp-word-hit">word</mark>.</p>',
    '<div class="mermaid"><svg viewBox="0 0 120 40" width="120" height="40"><rect width="120" height="40" fill="#2563eb"/></svg></div>',
    '<p><img src="https://example.invalid/missing.png" alt="external-placeholder"></p>',
  ].join('\n');

  await page.evaluate((html) => {
    window.__setTabs([{ id: 1, name: '导出文档.md', path: 'D:/work/导出文档.md', active: true, missing: false, dirty: false }]);
    window.__setContent(html, '# Export Demo', '', false, false);
  }, baseDocHtml);

  // 1. 导出弹出菜单开合与 Esc 关闭
  await page.locator('#btn-export').click();
  assert(
    await page.evaluate(() => document.getElementById('export-control').classList.contains('open')),
    'clicking #btn-export should open export popover',
  );
  await page.keyboard.press('Escape');
  assert(
    await page.evaluate(() => !document.getElementById('export-control').classList.contains('open')),
    'Escape should close export popover',
  );

  // 2. 富文本复制：保留代码高亮内联颜色并剥离交互控件、解包高亮 mark
  const rich = await page.evaluate(() => window.__buildRichCopyHtml());
  assert(rich && typeof rich.html === 'string' && typeof rich.text === 'string', 'buildRichCopyHtml returned invalid payload');
  assert(rich.html.includes('rgb(207, 34, 46)'), `expected inline hljs keyword color in rich html, got: ${rich.html}`);
  assert(rich.html.includes('found') && rich.html.includes('word'), 'rich html lost text inside highlight marks');
  assert(
    !rich.html.includes('search-hit') && !rich.html.includes('mdp-word-hit'),
    `rich html should unwrap highlight marks: ${rich.html}`,
  );
  assert(
    !rich.html.includes('code-copy-btn') &&
      !rich.html.includes('author-actions') &&
      !rich.html.includes('bm-gutter-btn'),
    `rich html should strip UI controls: ${rich.html}`,
  );

  // 3. 导出离线 HTML：零 <script>、带暗色媒体查询、SVG 保留，且 KaTeX 样式按需包含
  await page.locator('#btn-export').click();
  await page.locator('#btn-export-html').click();
  const htmlWithoutKatex = await page.evaluate(() =>
    window.__messages.findLast((m) => m.startsWith('export-html\n')),
  );
  assert(htmlWithoutKatex, 'missing export-html IPC message');
  const htmlBody1 = htmlWithoutKatex.slice('export-html\n'.length);
  assert(htmlBody1.startsWith('<!DOCTYPE html>'), 'standalone HTML missing DOCTYPE');
  assert(!/<script\b/i.test(htmlBody1), 'standalone HTML must contain zero <script> tags');
  assert(htmlBody1.includes('@media (prefers-color-scheme: dark)'), 'standalone HTML missing dark media query');
  assert(htmlBody1.includes('<svg'), 'standalone HTML missing inline SVG diagram');
  assert(
    !htmlBody1.includes('.katex { font-size: 1.1em; }'),
    'standalone HTML should omit KaTeX CSS when document has no .katex element',
  );

  // 注入 .katex 节点后再导出：确认自动带入 KaTeX CSS
  await page.evaluate((html) => {
    window.__setContent(`${html}\n<p><span class="katex">x^2</span></p>`, '# Export Demo', '', true, false);
  }, baseDocHtml);
  await page.locator('#btn-export').click();
  await page.locator('#btn-export-html').click();
  const htmlWithKatex = await page.evaluate(() =>
    window.__messages.findLast((m) => m.startsWith('export-html\n')),
  );
  const htmlBody2 = htmlWithKatex.slice('export-html\n'.length);
  assert(
    htmlBody2.includes('.katex { font-size: 1.1em; }'),
    'standalone HTML should include KaTeX CSS when .katex element exists',
  );

  // 4. 导出长图 PNG（选 480px + 深色主题，即使正文含无法加载的外部 <img> 也不污染 Canvas）
  await page.locator('#btn-export').click();
  await page.locator('#btn-export-image').click();
  assert(
    (await page.evaluate(() => getComputedStyle(document.getElementById('export-image-modal')).display)) === 'flex',
    'export-image modal should display flex',
  );

  await page.locator('[data-export-width="480"]').click();
  await page.locator('[data-export-theme="dark"]').click();
  const pressedState = await page.evaluate(() => ({
    w480: document.querySelector('[data-export-width="480"]').getAttribute('aria-pressed'),
    dark: document.querySelector('[data-export-theme="dark"]').getAttribute('aria-pressed'),
  }));
  assert(
    pressedState.w480 === 'true' && pressedState.dark === 'true',
    `modal option selection failed: ${JSON.stringify(pressedState)}`,
  );

  await page.locator('#export-image-confirm').click();
  await page.waitForFunction(() => window.__messages.some((m) => m.startsWith('export-image\n')));

  const pngMsg = await page.evaluate(() => window.__messages.findLast((m) => m.startsWith('export-image\n')));
  const modalAfterConfirm = await page.evaluate(
    () => getComputedStyle(document.getElementById('export-image-modal')).display,
  );
  assert(modalAfterConfirm === 'none', 'export-image modal should hide after rendering finishes');

  const pngBuf = Buffer.from(pngMsg.slice('export-image\n'.length), 'base64');
  const pngMagic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < pngMagic.length; i += 1) {
    assert(pngBuf[i] === pngMagic[i], `PNG magic byte mismatch at index ${i}`);
  }
  const pngWidth = pngBuf.readUInt32BE(16);
  const pngHeight = pngBuf.readUInt32BE(20);
  assert(pngBuf.length > 1000, `PNG too small: ${pngBuf.length} bytes`);
  assert(pngWidth >= 480 && pngHeight > 100, `unexpected PNG dimensions: ${pngWidth}x${pngHeight}`);

  assert(errors.length === 0, `unexpected page errors: ${errors.join('; ')}`);
  console.log(`verify-desktop-export: ok (${pngWidth}x${pngHeight}, ${pngBuf.length} bytes)`);
} finally {
  await browser.close();
}
