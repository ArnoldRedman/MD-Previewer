// Rider 风格页签与侧栏验收：
// 1. 页签关闭 × 默认隐藏（opacity: 0, pointerEvents: none），仅当前选中或悬停时显示；
// 2. 固定页签显示图钉按钮且点击取消固定，右键菜单支持固定、关闭左侧/右侧/全部及禁用态；
// 3. 侧栏采用 Rider 竖向工具条布局，顶栏与标签栏对齐、180px 窄侧栏及 600px 视口不溢出；
// 4. 目录树懒展开/折叠、工具条按钮、右键菜单与 F2 重命名弹窗（自动选中扩展名前的文件名）正常工作。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

import { configJson, desktopCss, desktopScript, pageHtml } from './desktop-page.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

function buildHtml() {
  const replacements = {
    base_tag: '',
    css_light: '',
    css_dark: '',
    sidebar_width: '260',
    css: desktopCss,
    body_class: 'has-tabs sidebar-open',
    config_json: configJson(),
    preview_html: '<h1>Title</h1><p>Body</p>',
    raw_md_escaped: '# Title\n\nBody',
    needs_math: 'false',
    needs_mermaid: 'false',
    preview_enhance_js: '',
    js: `window.__messages = []; window.ipc = { postMessage(m) { window.__messages.push(m); } };\n${desktopScript}`,
  };
  return pageHtml.replace(/\{\{(\w+)\}\}/g, (_, key) => replacements[key] ?? '');
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setContent(buildHtml());

  // 1. 页签关闭 × 仅在选中或悬停时显示；固定页签展示图钉并支持右键批量关闭与禁用态
  await page.evaluate(() => {
    window.__setSettings({ sidebarOpen: true, sidebarWidth: 260 });
    window.__setTabs([
      { id: 1, name: '总纲.md', path: 'D:/book/总纲.md', active: false, missing: false, dirty: false, pinned: true },
      { id: 2, name: '第 1 章.md', path: 'D:/book/章节/第 1 章.md', active: true, missing: false, dirty: false, pinned: false },
      { id: 3, name: '第 2 章.md', path: 'D:/book/章节/第 2 章.md', active: false, missing: false, dirty: false, pinned: false },
    ]);
  });

  const restOpacity = await page.locator('.tab[data-tab-id="3"] .tab-close').evaluate((el) => {
    const style = getComputedStyle(el);
    return { opacity: style.opacity, pointerEvents: style.pointerEvents };
  });
  assert.equal(restOpacity.opacity, '0', `Inactive unhovered close button should be hidden: ${JSON.stringify(restOpacity)}`);
  assert.equal(restOpacity.pointerEvents, 'none');

  const activeOpacity = await page.locator('.tab[data-tab-id="2"] .tab-close').evaluate((el) => {
    const style = getComputedStyle(el);
    return { opacity: Number(style.opacity), pointerEvents: style.pointerEvents };
  });
  assert.ok(activeOpacity.opacity > 0.4, `Active close button should be visible: ${JSON.stringify(activeOpacity)}`);
  assert.equal(activeOpacity.pointerEvents, 'auto');

  const activeIndicator = await page.locator('.tab.active').evaluate((el) => {
    const after = getComputedStyle(el, '::after');
    return { content: after.content, height: after.height };
  });
  assert.notEqual(activeIndicator.content, 'none');
  assert.equal(activeIndicator.height, '2px');

  await page.locator('.tab[data-tab-id="3"]').hover();
  await page.waitForFunction(() => {
    const el = document.querySelector('.tab[data-tab-id="3"] .tab-close');
    return el && Number(getComputedStyle(el).opacity) > 0.4;
  }, null, { timeout: 2000 });
  const hoverOpacity = await page.locator('.tab[data-tab-id="3"] .tab-close').evaluate((el) => {
    const style = getComputedStyle(el);
    return { opacity: Number(style.opacity), pointerEvents: style.pointerEvents };
  });
  assert.ok(hoverOpacity.opacity > 0.4, `Hovered close button should be visible: ${JSON.stringify(hoverOpacity)}`);
  assert.equal(hoverOpacity.pointerEvents, 'auto');

  // 点击固定页签图钉按钮 -> 取消固定
  await page.evaluate(() => { window.__messages = []; });
  await page.locator('.tab[data-tab-id="1"] [data-unpin-tab="1"]').click();
  assert.equal(await page.evaluate(() => window.__messages.at(-1)), 'tab-action:toggle-pin:1');

  // 右键第 2 个页签（左侧只有固定的 1 号）：Close Left 应禁用，Close Right / Close All 可用
  await page.locator('.tab[data-tab-id="2"]').click({ button: 'right' });
  const menuState = await page.evaluate(() => ({
    pinText: document.querySelector('[data-tab-action="toggle-pin"]').textContent,
    closeLeftDisabled: document.querySelector('[data-tab-action="close-left"]').disabled,
    closeRightDisabled: document.querySelector('[data-tab-action="close-right"]').disabled,
    closeAllDisabled: document.querySelector('[data-tab-action="close-all"]').disabled,
  }));
  assert.equal(menuState.pinText, 'Pin Tab');
  assert.equal(menuState.closeLeftDisabled, true);
  assert.equal(menuState.closeRightDisabled, false);
  assert.equal(menuState.closeAllDisabled, false);
  await page.locator('[data-tab-action="close-right"]').click();
  assert.equal(await page.evaluate(() => window.__messages.at(-1)), 'tab-action:close-right:2');

  // 2. Rider 竖向侧栏布局、头部对齐及窄宽度不溢出
  const alignment = await page.evaluate(() => {
    const tabbar = document.getElementById('tabbar').getBoundingClientRect();
    const header = document.querySelector('.sidebar-header').getBoundingClientRect();
    return { tabbarBottom: Math.round(tabbar.bottom), headerBottom: Math.round(header.bottom) };
  });
  assert.ok(Math.abs(alignment.tabbarBottom - alignment.headerBottom) <= 1, JSON.stringify(alignment));

  for (const [viewportW, sidebarW] of [[1100, 260], [1100, 180], [600, 180]]) {
    await page.setViewportSize({ width: viewportW, height: 760 });
    await page.evaluate((w) => window.__setSettings({ sidebarOpen: true, sidebarWidth: w }), sidebarW);
    const overflow = await page.evaluate(() => ({
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      headerOverflow: document.querySelector('.sidebar-header').scrollWidth - document.querySelector('.sidebar-header').clientWidth,
    }));
    assert.ok(overflow.docOverflow <= 0, `Viewport ${viewportW} overflowed: ${JSON.stringify(overflow)}`);
    assert.ok(overflow.headerOverflow <= 0, `Sidebar header overflowed at ${sidebarW}px: ${JSON.stringify(overflow)}`);
  }

  await page.setViewportSize({ width: 1100, height: 760 });
  await page.evaluate(() => window.__setSettings({ sidebarOpen: true, sidebarWidth: 260 }));

  // 3. 目录树懒展开、工具条按钮、右键菜单与 F2 重命名（仅选中扩展名前缀）
  await page.evaluate(() => {
    window.__setSidebar({
      root: 'D:\\book',
      rootName: 'book',
      canGoUp: true,
      folder: [
        { path: 'D:\\book\\章节', name: '章节', dir: 'book', kind: 'dir', depth: 0, expanded: true, active: false },
        { path: 'D:\\book\\章节\\第 1 章.md', name: '第 1 章.md', dir: '章节', kind: 'file', depth: 1, expanded: false, active: true },
        { path: 'D:\\book\\章节\\第 2 章.md', name: '第 2 章.md', dir: '章节', kind: 'file', depth: 1, expanded: false, active: false },
        { path: 'D:\\book\\说明.md', name: '说明.md', dir: 'book', kind: 'file', depth: 0, expanded: false, active: false },
      ],
      recent: [],
    });
    window.__messages = [];
  });

  const sidebarItem = (name) => page.locator('#sidebar-list .sidebar-item', { hasText: name });

  await sidebarItem('章节').click();
  assert.equal(await page.evaluate(() => window.__messages.at(-1)), 'sidebar-toggle-dir:D:\\book\\章节');

  await page.locator('#btn-sidebar-up').click();
  await page.locator('#btn-sidebar-open-folder').click();
  await page.locator('#btn-sidebar-locate').click();
  await page.locator('#btn-sidebar-collapse').click();
  await page.locator('#btn-sidebar-refresh').click();
  const toolbarMsgs = await page.evaluate(() => window.__messages.slice(-5));
  assert.deepEqual(toolbarMsgs, [
    'sidebar-up',
    'sidebar-open-folder',
    'sidebar-locate-active',
    'sidebar-collapse-all',
    'sidebar-refresh',
  ]);

  // 右键目录树文件只打开 #folder-context-menu，不打开 #recent-context-menu
  await sidebarItem('第 1 章.md').click({ button: 'right' });
  const menus = await page.evaluate(() => ({
    folderVisible: document.getElementById('folder-context-menu').style.display !== 'none',
    recentVisible: document.getElementById('recent-context-menu').style.display !== 'none',
  }));
  assert.deepEqual(menus, { folderVisible: true, recentVisible: false });

  // 点击重命名：确认预选中扩展名前的主干（"第 1 章"），提交后发 sidebar-rename
  await page.locator('[data-folder-action="rename"]').click();
  const stemSel = await page.evaluate(() => {
    const field = document.getElementById('input-modal-field');
    return {
      visible: document.getElementById('input-modal').style.display !== 'none',
      value: field.value,
      selected: field.value.slice(field.selectionStart, field.selectionEnd),
    };
  });
  assert.deepEqual(stemSel, { visible: true, value: '第 1 章.md', selected: '第 1 章' });
  await page.locator('#input-modal-field').fill('第 1 章 新.md');
  await page.locator('#input-modal-ok').click();
  assert.equal(
    await page.evaluate(() => window.__messages.at(-1)),
    'sidebar-rename:D:\\book\\章节\\第 1 章.md\n第 1 章 新.md',
  );

  // 点击目录树项后按 F2 触发重命名，再按 Esc 取消
  await sidebarItem('说明.md').click();
  await page.keyboard.press('F2');
  assert.equal(await page.evaluate(() => document.getElementById('input-modal-field').value), '说明.md');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.getElementById('input-modal').style.display), 'none');

  // 删除、切换大纲分组
  await sidebarItem('说明.md').click({ button: 'right' });
  await page.locator('[data-folder-action="delete"]').click();
  assert.equal(await page.evaluate(() => window.__messages.at(-1)), 'sidebar-delete:D:\\book\\说明.md');

  await page.locator('.stripe-btn[data-sidebar-section="outline"]').click();
  assert.equal(await page.evaluate(() => document.getElementById('sidebar-title').textContent), 'Outline');

  assert.deepEqual(errors, []);
  console.log('[desktop-rider-ui-verify] OK');
} finally {
  await browser.close();
}
