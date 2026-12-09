// 验证桌面端三项新功能：
// 1) CSV/TSV 表格预览与 Table/Raw 切换、窄屏容器内横向滚动不撑破页面；
// 2) 阅读色板（default / sepia / slate）设置联动、背景色生效与非法值回退；
// 3) Ctrl+T 快速打开面板（IPC 拉取、实时过滤与排序、键盘上下选择、Enter 打开/切标签、Esc 关闭、禁用快捷键生效）。
import { createRequire } from 'node:module';

import { configJson, desktopCss, desktopScript, pageHtml } from './desktop-page.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

function buildHtml(cfgOverrides = {}) {
  const replacements = {
    base_tag: '',
    css_light: '',
    css_dark: '',
    sidebar_width: '260',
    css: desktopCss,
    body_class: 'has-tabs',
    config_json: configJson(cfgOverrides),
    preview_html: '',
    raw_md_escaped: '',
    needs_math: 'false',
    needs_mermaid: 'false',
    preview_enhance_js: '',
    js: `window.__messages = []; window.ipc = { postMessage(m) { window.__messages.push(m); } };\n${desktopScript}`,
  };
  return pageHtml.replace(/\{\{(\w+)\}\}/g, (_, key) => replacements[key] ?? '');
}

const csvHtml = `<div class="mdp-csv-viewer" data-view="table"><div class="mdp-csv-toolbar"><div class="mdp-csv-seg" role="group"><button type="button" class="mdp-csv-btn active" data-csv-action="table" aria-pressed="true">Table</button><button type="button" class="mdp-csv-btn" data-csv-action="raw" aria-pressed="false">Raw</button></div><span class="mdp-csv-meta">CSV · 2 rows × 6 cols</span></div><div class="mdp-csv-table"><div class="mdp-table-wrap"><table><thead><tr><th>id</th><th>name</th><th>region</th><th>owner</th><th>status</th><th>notes</th></tr></thead><tbody><tr><td>1</td><td>alpha-service</td><td>ap-southeast-1</td><td>team-core</td><td>active</td><td>very-long-cell-value-for-narrow-viewport-overflow-check-1234567890</td></tr><tr><td>2</td><td>beta-worker</td><td>eu-central-1</td><td>team-data</td><td>idle</td><td>another-wide-column-cell-value-9876543210</td></tr></tbody></table></div></div><div class="mdp-csv-raw"><div class="mdp-plain-text"><div class="mdp-text-chunk">id,name,region,owner,status,notes</div></div></div></div>`;

const browser = await chromium.launch({ headless: true });
const failures = [];
const check = (label, ok, detail) => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(label);
};

try {
  // 1. CSV/TSV 表格预览 + 宽屏满宽 + Table/Raw 切换
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 820 } });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.setContent(buildHtml({ csvViewTableJs: '表格', jsonViewRawJs: '源码' }));
    await page.evaluate((html) => window.__setContent(html, 'id,name\n1,alpha', '', false, false), csvHtml);

    const desktopCsv = await page.evaluate(() => {
      const viewer = document.querySelector('.mdp-csv-viewer');
      const labels = Array.from(viewer.querySelectorAll('[data-csv-action]')).map((b) => b.textContent);
      const appWidth = Math.round(document.getElementById('app').getBoundingClientRect().width);
      const headerCount = viewer.querySelectorAll('thead th').length;
      const bodyRows = viewer.querySelectorAll('tbody tr').length;

      viewer.querySelector('[data-csv-action="raw"]').click();
      const rawView = viewer.getAttribute('data-view');
      const tableHidden = getComputedStyle(viewer.querySelector('.mdp-csv-table')).display === 'none';
      const rawVisible = getComputedStyle(viewer.querySelector('.mdp-csv-raw')).display !== 'none';

      viewer.querySelector('[data-csv-action="table"]').click();
      const backView = viewer.getAttribute('data-view');
      const tableVisible = getComputedStyle(viewer.querySelector('.mdp-csv-table')).display !== 'none';

      return { labels, appWidth, headerCount, bodyRows, rawView, tableHidden, rawVisible, backView, tableVisible };
    });

    check('CSV 工具栏按钮按配置本地化', desktopCsv.labels.join(',') === '表格,源码', desktopCsv.labels.join(','));
    check('CSV 表格预览突破 820px 栏宽限制', desktopCsv.appWidth > 1100, `#app=${desktopCsv.appWidth}px`);
    check('CSV 表头与数据行渲染完整', desktopCsv.headerCount === 6 && desktopCsv.bodyRows === 2);
    check('CSV 切换源码模式隐藏表格并显示源码', desktopCsv.rawView === 'raw' && desktopCsv.tableHidden && desktopCsv.rawVisible);
    check('CSV 切回表格模式恢复显示', desktopCsv.backView === 'table' && desktopCsv.tableVisible);
    check('CSV 页面无运行时 JS 报错', errors.length === 0, errors.join('; '));
    await page.close();
  }

  // 2. CSV 窄屏（420px）下由表格包裹容器滚动，不撑破整页宽度
  {
    const page = await browser.newPage({ viewport: { width: 420, height: 800 } });
    await page.setContent(buildHtml());
    await page.evaluate((html) => window.__setContent(html, 'a,b', '', false, false), csvHtml);
    const narrow = await page.evaluate(() => {
      const wrap = document.querySelector('.mdp-csv-table .mdp-table-wrap');
      return {
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        wrapScrollWidth: wrap ? wrap.scrollWidth : 0,
        wrapClientWidth: wrap ? wrap.clientWidth : 0,
      };
    });
    check('420px 窄视口 CSV 不产生整页横向溢出', narrow.pageOverflow <= 0, `overflow=${narrow.pageOverflow}px`);
    check('420px 窄视口宽 CSV 在 table-wrap 内部横向滚动', narrow.wrapScrollWidth > narrow.wrapClientWidth);
    await page.close();
  }

  // 3. 阅读色板切换（default / sepia / slate + 非法值回退）
  {
    const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
    await page.setContent(buildHtml());
    await page.evaluate(() => window.__setSettings({ theme: 'light', palette: 'default' }));

    await page.click('#btn-settings');
    await page.click('[data-setting="palette"][data-value="sepia"]');
    const postedSepia = await page.evaluate(() => window.__messages.includes('set-setting:palette=sepia'));
    check('点击暖纸色板按钮发送 set-setting:palette=sepia', postedSepia);

    const paletteResults = await page.evaluate(() => {
      const readState = () => ({
        attr: document.documentElement.getAttribute('data-palette'),
        bg: getComputedStyle(document.body).backgroundColor,
        pressedDefault: document.querySelector('[data-setting="palette"][data-value="default"]').getAttribute('aria-pressed'),
        pressedSepia: document.querySelector('[data-setting="palette"][data-value="sepia"]').getAttribute('aria-pressed'),
        pressedSlate: document.querySelector('[data-setting="palette"][data-value="slate"]').getAttribute('aria-pressed'),
      });
      window.__setSettings({ palette: 'default' });
      const def = readState();
      window.__setSettings({ palette: 'sepia' });
      const sepia = readState();
      window.__setSettings({ palette: 'slate' });
      const slate = readState();
      window.__setSettings({ palette: 'unknown' });
      const fallback = readState();
      return { def, sepia, slate, fallback };
    });

    check('默认色板背景色与激活态正确', paletteResults.def.attr === 'default' && paletteResults.def.bg === 'rgb(255, 255, 255)' && paletteResults.def.pressedDefault === 'true', JSON.stringify(paletteResults.def));
    check('暖纸（sepia）色板应用暖纸底色与激活态', paletteResults.sepia.attr === 'sepia' && paletteResults.sepia.bg === 'rgb(248, 242, 228)' && paletteResults.sepia.pressedSepia === 'true', JSON.stringify(paletteResults.sepia));
    check('墨灰（slate）色板应用冷灰底色与激活态', paletteResults.slate.attr === 'slate' && paletteResults.slate.bg === 'rgb(241, 245, 249)' && paletteResults.slate.pressedSlate === 'true', JSON.stringify(paletteResults.slate));
    check('非法色板取值回退到默认色板', paletteResults.fallback.attr === 'default' && paletteResults.fallback.bg === 'rgb(255, 255, 255)');
    await page.close();
  }

  // 4. Ctrl+T 快速打开面板（打开、列表推入、过滤排序、键盘选择、Enter/Esc、禁用快捷键）
  {
    const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.setContent(buildHtml({
      quickOpenEmptyJs: '没有匹配的文件',
      quickOpenTagTabJs: '已打开',
      quickOpenTagFolderJs: '文件夹',
      quickOpenTagRecentJs: '最近',
    }));

    const sampleItems = [
      { kind: 'tab', tabId: 2, name: 'README.md', path: 'D:/work/README.md', dir: 'work', active: true },
      { kind: 'folder', name: 'plan-draft.md', path: 'D:/work/docs/plan-draft.md', dir: 'docs' },
      { kind: 'recent', name: 'scratch-notes.txt', path: 'D:/other/scratch-notes.txt', dir: 'other' },
    ];

    await page.keyboard.press('Control+k');
    const legacyIgnored = await page.evaluate(() => getComputedStyle(document.getElementById('quick-open')).display === 'none');
    check('默认 Ctrl+T 下按旧键 Ctrl+K 不再弹出快速打开', legacyIgnored);

    await page.keyboard.press('Control+t');
    const opened = await page.evaluate(() => ({
      display: getComputedStyle(document.getElementById('quick-open')).display,
      focused: document.activeElement?.id,
      requestedList: window.__messages.includes('quick-open-list'),
    }));
    check('Ctrl+T 打开快速打开浮层并请求文件列表', opened.display === 'flex' && opened.focused === 'quick-open-input' && opened.requestedList, JSON.stringify(opened));

    await page.evaluate((items) => window.__setQuickOpen(items), sampleItems);
    const rendered = await page.evaluate(() => ({
      count: document.querySelectorAll('#quick-open-list .quick-open-item').length,
      tags: Array.from(document.querySelectorAll('#quick-open-list .quick-open-tag')).map((el) => el.textContent),
    }));
    check('快速打开列表渲染全部候选与本地化来源标签', rendered.count === 3 && rendered.tags.join(',') === '已打开,文件夹,最近', JSON.stringify(rendered));

    // 输入过滤并按 Enter 激活/打开命中文件
    await page.fill('#quick-open-input', 'plan');
    const filteredFolder = await page.evaluate(() => Array.from(document.querySelectorAll('#quick-open-list .quick-open-name')).map((el) => el.textContent));
    check('快速打开实时过滤仅保留匹配项', filteredFolder.join(',') === 'plan-draft.md', filteredFolder.join(','));

    await page.keyboard.press('Enter');
    const openedDoc = await page.evaluate(() => ({
      closed: getComputedStyle(document.getElementById('quick-open')).display === 'none',
      posted: window.__messages.includes('open-doc:D:/work/docs/plan-draft.md'),
    }));
    check('快速打开对未打开文件按 Enter 发送 open-doc 并关闭浮层', openedDoc.closed && openedDoc.posted, JSON.stringify(openedDoc));

    // Ctrl+T 打开后不筛选，直接 Enter 激活已打开标签
    await page.keyboard.press('Control+t');
    await page.evaluate((items) => window.__setQuickOpen(items), sampleItems);
    await page.keyboard.press('ArrowDown');
    const activeAfterArrow = await page.evaluate(() => document.querySelector('#quick-open-list .quick-open-item.active .quick-open-name')?.textContent);
    check('ArrowDown 移动快速打开高亮条目', activeAfterArrow === 'plan-draft.md', activeAfterArrow);

    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    const activatedTab = await page.evaluate(() => ({
      closed: getComputedStyle(document.getElementById('quick-open')).display === 'none',
      posted: window.__messages.includes('tab-action:activate:2'),
    }));
    check('快速打开对已打开标签按 Enter 发送 tab-action:activate 并关闭', activatedTab.closed && activatedTab.posted, JSON.stringify(activatedTab));

    // Esc 关闭 & 空过滤提示
    await page.keyboard.press('Control+t');
    await page.evaluate((items) => window.__setQuickOpen(items), sampleItems);
    await page.fill('#quick-open-input', 'zzz-no-match');
    const emptyText = await page.evaluate(() => document.querySelector('#quick-open-list .quick-open-empty')?.textContent);
    check('快速打开无匹配结果时显示本地化空状态', emptyText === '没有匹配的文件', emptyText);
    await page.keyboard.press('Escape');
    const closedEsc = await page.evaluate(() => getComputedStyle(document.getElementById('quick-open')).display === 'none');
    check('Esc 关闭快速打开浮层', closedEsc);

    // 禁用 quick-open 快捷键后不再触发
    await page.evaluate(() => window.__setSettings({ disabledShortcuts: ['quick-open'] }));
    await page.keyboard.press('Control+t');
    const blocked = await page.evaluate(() => getComputedStyle(document.getElementById('quick-open')).display === 'none');
    check('禁用 quick-open 快捷键后 Ctrl+T 不再生效', blocked);
    check('快速打开交互过程无 JS 报错', errors.length === 0, errors.join('; '));
    await page.close();
  }
} finally {
  await browser.close();
}

if (failures.length) {
  throw new Error(`csv/palette/quickopen checks failed: ${failures.join(', ')}`);
}
console.log('[verify-csv-palette-quickopen] OK');
