// 左侧栏折叠边缘偷看、中文拼音/首字母检索、非侵入段落页边书签验证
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
  const html = pageHtml
    .replace('{{base_tag}}', () => '')
    .replace('{{css_light}}', () => '')
    .replace('{{css_dark}}', () => '')
    .replace('{{sidebar_width}}', () => '240')
    .replace('{{css}}', () => desktopCss)
    .replace('{{body_class}}', () => 'has-tabs')
    .replace('{{config_json}}', () => configJson({
      statWordsJs: 'words',
      statCharsJs: 'chars',
      quickOpenEmptyJs: 'No matching files',
      quickOpenTagTabJs: 'Open',
      quickOpenTagFolderJs: 'Folder',
      quickOpenTagRecentJs: 'Recent',
      sidebarBookmarksJs: 'Bookmarks',
      bookmarkAddJs: 'Bookmark paragraph (Ctrl+D)',
      bookmarkRemoveJs: 'Remove paragraph bookmark',
    }))
    .replace('{{preview_html}}', () => '<h1>Title</h1><p id="b1">Alpha paragraph</p>')
    .replace('{{raw_md_escaped}}', () => '# Title')
    .replace('{{needs_math}}', () => 'false')
    .replace('{{needs_mermaid}}', () => 'false')
    .replace('{{preview_enhance_js}}', () => enhanceJs)
    .replace('{{js}}', () => desktopScript)
    .replace(/\{\{[a-zA-Z0-9_]+\}\}/g, 'label');

  const stub = `<script>
    window.__messages = [];
    window.ipc = { postMessage(m) { window.__messages.push(m); } };
  </script>`;
  return html.replace('<body class="has-tabs">', `<body class="has-tabs">${stub}`);
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const errors = [];
page.on('pageerror', (err) => errors.push(err.message));

try {
  await page.setContent(assemblePage());
  await page.evaluate(() => {
    window.__setTabs([{ id: 1, name: '架构设计.md', path: 'D:/work/架构设计.md', active: true, missing: false, dirty: false }]);
    window.__setSettings({ sidebarOpen: false });
  });

  // 1. 折叠侧栏左缘悬停偷看
  const initialPreviewLeft = await page.evaluate(() => document.getElementById('preview').getBoundingClientRect().left);
  const edgeBox = await page.locator('#sidebar-peek-edge').boundingBox();
  assert(edgeBox && edgeBox.width > 0 && edgeBox.height > 100, `unexpected peek edge rect: ${JSON.stringify(edgeBox)}`);

  await page.mouse.move(edgeBox.x + edgeBox.width / 2, edgeBox.y + 80);
  await page.waitForTimeout(180);

  const peekState = await page.evaluate(() => {
    const sidebarRect = document.getElementById('sidebar').getBoundingClientRect();
    const previewRect = document.getElementById('preview').getBoundingClientRect();
    const btn = document.getElementById('btn-sidebar');
    const btnRect = btn.getBoundingClientRect();
    const hitEl = document.elementFromPoint(btnRect.left + btnRect.width / 2, btnRect.top + btnRect.height / 2);
    return {
      peeking: document.body.classList.contains('sidebar-peeking'),
      sidebarW: sidebarRect.width,
      previewLeft: previewRect.left,
      btnClickable: hitEl === btn || btn.contains(hitEl),
    };
  });
  assert(peekState.peeking, `expected sidebar-peeking active after hover, got ${JSON.stringify(peekState)}`);
  assert(peekState.sidebarW >= 180, `expected peek sidebar width >= 180, got ${peekState.sidebarW}`);
  assert(
    Math.abs(peekState.previewLeft - initialPreviewLeft) < 1,
    `hover peek should not shift preview layout: before=${initialPreviewLeft}, after=${peekState.previewLeft}`,
  );
  assert(peekState.btnClickable, '#btn-sidebar should remain unobstructed while peeking');

  await page.keyboard.press('Escape');
  assert(
    await page.evaluate(() => !document.body.classList.contains('sidebar-peeking')),
    'Escape should dismiss sidebar-peeking immediately',
  );

  // 再次悬停呼出，然后移出触发延迟关闭
  await page.mouse.move(700, 300);
  await page.mouse.move(edgeBox.x + edgeBox.width / 2, edgeBox.y + 80);
  await page.waitForTimeout(180);
  assert(await page.evaluate(() => document.body.classList.contains('sidebar-peeking')), 'second hover should reopen peek');
  await page.mouse.move(700, 300);
  await page.waitForTimeout(300);
  assert(
    await page.evaluate(() => !document.body.classList.contains('sidebar-peeking')),
    'mouseleave should close sidebar-peeking after delay',
  );

  // 侧栏已展开时不触发偷看
  await page.evaluate(() => window.__setSettings({ sidebarOpen: true }));
  await page.mouse.move(edgeBox.x + edgeBox.width / 2, edgeBox.y + 80);
  await page.waitForTimeout(180);
  assert(
    await page.evaluate(() => !document.body.classList.contains('sidebar-peeking')),
    'sidebar-peeking must not activate when sidebarOpen is true',
  );
  await page.mouse.move(700, 300);

  // 2. Quick Open (Ctrl+T) 与侧栏过滤 (#sidebar-filter) 中文拼音/首字母检索
  const pinyinItems = [
    { kind: 'folder', name: '架构设计.md', path: 'D:/work/架构设计.md', dir: 'work' },
    { kind: 'folder', name: '长图导出.md', path: 'D:/work/长图导出.md', dir: 'work' },
    { kind: 'folder', name: '重命名.md', path: 'D:/work/重命名.md', dir: 'work' },
    { kind: 'folder', name: '第10章.md', path: 'D:/work/第10章.md', dir: 'work' },
    { kind: 'folder', name: 'jgsj-notes.md', path: 'D:/work/jgsj-notes.md', dir: 'work' },
  ];

  await page.keyboard.press('Control+t');
  await page.evaluate((items) => window.__setQuickOpen(items), pinyinItems);

  const checkQuickOpen = async (query) => {
    await page.fill('#quick-open-input', query);
    return page.evaluate(() =>
      Array.from(document.querySelectorAll('#quick-open-list .quick-open-name')).map((el) => el.textContent),
    );
  };

  assert((await checkQuickOpen('jiagou')).includes('架构设计.md'), 'Quick Open jiagou should match 架构设计.md');
  const jgsjNames = await checkQuickOpen('jgsj');
  assert(
    jgsjNames[0] === 'jgsj-notes.md' && jgsjNames.includes('架构设计.md'),
    `Quick Open jgsj should rank exact ASCII first and include 架构设计.md, got ${JSON.stringify(jgsjNames)}`,
  );
  assert((await checkQuickOpen('ctdc')).includes('长图导出.md'), 'Quick Open ctdc should match 长图导出.md');
  assert((await checkQuickOpen('ztdc')).includes('长图导出.md'), 'Quick Open ztdc should match polyphone 长图导出.md');
  assert((await checkQuickOpen('cmm')).includes('重命名.md'), 'Quick Open cmm should match polyphone 重命名.md');
  assert((await checkQuickOpen('d10z')).includes('第10章.md'), 'Quick Open d10z should match 第10章.md');

  await page.keyboard.press('Escape');

  await page.evaluate((items) => {
    window.__setSidebar({
      root: 'D:/work',
      rootName: 'work',
      folder: items.map((item, idx) => ({ name: item.name, path: item.path, dir: 'work', active: idx === 0 })),
      recent: [],
    });
  }, pinyinItems);
  await page.locator('.stripe-btn[data-sidebar-section="folder"]').click();

  await page.fill('#sidebar-filter', 'jgsj');
  const treeJgsj = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#sidebar-list [data-sidebar-path]')).map((el) => el.textContent.trim()),
  );
  assert(
    treeJgsj.some((t) => t.includes('架构设计.md')) && treeJgsj.some((t) => t.includes('jgsj-notes.md')),
    `Sidebar filter jgsj failed: ${JSON.stringify(treeJgsj)}`,
  );

  await page.fill('#sidebar-filter', 'ctdc');
  const treeCtdc = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#sidebar-list [data-sidebar-path]')).map((el) => el.textContent.trim()),
  );
  assert(
    treeCtdc.length === 1 && treeCtdc[0].includes('长图导出.md'),
    `Sidebar filter ctdc failed: ${JSON.stringify(treeCtdc)}`,
  );
  await page.fill('#sidebar-filter', '');

  // 3. 非侵入段落页边书签
  await page.evaluate(() => {
    window.__setContent(
      '<h1>Title</h1><p id="b1">Alpha paragraph</p><p id="b2">Beta target paragraph</p><p id="b3">Gamma paragraph</p>',
      '# Title\n\nAlpha paragraph\n\nBeta target paragraph\n\nGamma paragraph',
      '',
      false,
      false,
    );
  });

  const b2Box = await page.locator('#b2').boundingBox();
  await page.mouse.move(b2Box.x + 20, b2Box.y + b2Box.height / 2);
  await page.waitForFunction(() => {
    const btn = document.getElementById('bm-gutter-btn');
    return btn && btn.style.display !== 'none';
  });

  await page.locator('#bm-gutter-btn').click();
  const toggleMsg = await page.evaluate(() => window.__messages.at(-1));
  assert(
    toggleMsg && toggleMsg.startsWith('toggle-bookmark:2\n') && toggleMsg.includes('Beta target paragraph'),
    `expected toggle-bookmark:2 message for #b2, got ${JSON.stringify(toggleMsg)}`,
  );

  await page.evaluate(() => {
    window.__setBookmarks([{ id: 'bm-1', blockIndex: 2, excerpt: 'Beta target paragraph' }]);
  });
  await page.locator('.stripe-btn[data-sidebar-section="outline"]').click();

  const bmUi = await page.evaluate(() => ({
    marked: document.getElementById('b2').classList.contains('mdp-bookmarked'),
    bmId: document.getElementById('b2').getAttribute('data-bm-id'),
    jumpExists: Boolean(document.querySelector('#sidebar-list .outline-bookmarks [data-bookmark-jump="bm-1"]')),
    removeExists: Boolean(document.querySelector('#sidebar-list .outline-bookmarks [data-bookmark-remove="bm-1"]')),
  }));
  assert(
    bmUi.marked && bmUi.bmId === 'bm-1' && bmUi.jumpExists && bmUi.removeExists,
    `bookmark UI mismatch: ${JSON.stringify(bmUi)}`,
  );

  // 前面插入新段落导致索引偏移后，仍能按摘要重匹配到 #b2（而非误标到下标 2 的原 #b1）
  await page.evaluate(() => {
    window.__setContent(
      '<h1>Title</h1><p id="b0">Inserted intro</p><p id="b1">Alpha paragraph</p><p id="b2">Beta target paragraph</p><p id="b3">Gamma paragraph</p>',
      '# Title',
      '',
      false,
      false,
    );
    window.__setBookmarks([{ id: 'bm-1', blockIndex: 2, excerpt: 'Beta target paragraph' }]);
  });
  const shifted = await page.evaluate(() => ({
    b1Marked: document.getElementById('b1').classList.contains('mdp-bookmarked'),
    b2Marked: document.getElementById('b2').classList.contains('mdp-bookmarked'),
  }));
  assert(!shifted.b1Marked && shifted.b2Marked, `excerpt re-match failed after block shift: ${JSON.stringify(shifted)}`);

  await page.locator('[data-bookmark-jump="bm-1"]').click();
  assert(
    await page.evaluate(() => document.getElementById('b2').classList.contains('mdp-bm-flash')),
    'clicking bookmark jump should flash #b2',
  );

  await page.locator('[data-bookmark-remove="bm-1"]').click();
  assert(
    (await page.evaluate(() => window.__messages.at(-1))) === 'remove-bookmark:bm-1',
    'clicking bookmark remove should post remove-bookmark:bm-1',
  );

  // Ctrl+D 快捷键触发与禁用控制
  await page.locator('#b1').click();
  const countBeforeD = await page.evaluate(() => window.__messages.filter((m) => m.startsWith('toggle-bookmark:')).length);
  await page.keyboard.press('Control+d');
  const countAfterD = await page.evaluate(() => window.__messages.filter((m) => m.startsWith('toggle-bookmark:')).length);
  assert(countAfterD === countBeforeD + 1, 'Ctrl+D should post toggle-bookmark message');

  await page.evaluate(() => window.__setSettings({ disabledShortcuts: ['toggle-bookmark'] }));
  await page.keyboard.press('Control+d');
  const countAfterDisabled = await page.evaluate(
    () => window.__messages.filter((m) => m.startsWith('toggle-bookmark:')).length,
  );
  assert(countAfterDisabled === countAfterD, 'disabled toggle-bookmark shortcut must ignore Ctrl+D');

  assert(errors.length === 0, `unexpected page errors: ${errors.join('; ')}`);
  console.log('verify-desktop-peek-pinyin-bookmarks: ok');
} finally {
  await browser.close();
}
