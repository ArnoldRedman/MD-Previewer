// 验证桌面端 YAML Frontmatter 属性卡与 JSON 折叠树预览：
// 1) Frontmatter 属性卡默认展开、可点击折叠、支持中文配置文案、不给回退 <pre> 贴代码复制按钮
// 2) JSON 树视图：占满窗口宽度、Tree/Raw 切换、全部展开/全部折叠（保留根节点展开）、窄屏不溢出
import { createRequire } from 'node:module';

import { configScript, desktopScript, desktopStyle } from './desktop-page.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const frontMatterHtml = `<aside class="front-matter"><details class="fm-card" open><summary class="fm-summary"><span class="fm-title" data-fm-title>Properties</span><span class="fm-count">3</span></summary><dl class="fm-list"><div class="fm-row"><dt class="fm-key">topic</dt><dd class="fm-val">数字音频</dd></div><div class="fm-row"><dt class="fm-key">reviewed</dt><dd class="fm-val"><span class="fm-bool fm-bool-true">true</span></dd></div><div class="fm-row"><dt class="fm-key">tags</dt><dd class="fm-val"><span class="fm-tags"><span class="fm-tag">采样率</span><span class="fm-tag">DSP</span></span></dd></div></dl></details></aside><h1 id="title">正文</h1>`;

const frontMatterFallbackHtml = `<aside class="front-matter"><details class="fm-card" open><summary class="fm-summary"><span class="fm-title" data-fm-title>Properties</span></summary><pre class="fm-raw">unstructured note</pre></details></aside><p>body</p>`;

const jsonHtml = `<div class="mdp-json-viewer" data-view="tree"><div class="mdp-json-toolbar"><div class="mdp-json-seg" role="group"><button type="button" class="mdp-json-btn active" data-json-action="tree" aria-pressed="true">Tree</button><button type="button" class="mdp-json-btn" data-json-action="raw" aria-pressed="false">Raw</button></div><div class="mdp-json-actions"><button type="button" class="mdp-json-btn" data-json-action="expand">Expand all</button><button type="button" class="mdp-json-btn" data-json-action="collapse">Collapse all</button></div><span class="mdp-json-meta">Object · 2 keys</span></div><div class="mdp-json-tree"><details class="jt-node jt-root" open><summary class="jt-summary"><span class="jt-punct">{</span><span class="jt-badge">2 keys</span><span class="jt-punct jt-close-inline">}</span></summary><div class="jt-children"><details class="jt-node" open><summary class="jt-summary"><span class="jt-key">"service"</span><span class="jt-punct">: </span><span class="jt-punct">{</span><span class="jt-badge">1 key</span><span class="jt-punct jt-close-inline">}</span></summary><div class="jt-children"><details class="jt-node"><summary class="jt-summary"><span class="jt-key">"deep"</span><span class="jt-punct">: </span><span class="jt-punct">{</span><span class="jt-badge">1 key</span><span class="jt-punct jt-close-inline">}</span></summary><div class="jt-children"><div class="jt-leaf"><span class="jt-key">"url"</span><span class="jt-punct">: </span><span class="jt-str">"https://example.com/very/long/path/that/must/wrap/cleanly/on/narrow/viewports"</span></div></div><div class="jt-punct jt-close-block">}</div></details></div><div class="jt-punct jt-close-block">}</div></details><div class="jt-leaf"><span class="jt-key">"ok"</span><span class="jt-punct">: </span><span class="jt-bool">true</span></div></div><div class="jt-punct jt-close-block">}</div></details></div><div class="mdp-json-raw"><div class="mdp-plain-text"><div class="mdp-text-chunk">{"service":{"deep":{"url":"https://example.com"}}}</div></div></div></div>`;

async function createPage(browser, viewport, cfgOverrides = {}) {
  const page = await browser.newPage({ viewport });
  await page.setContent(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    ${desktopStyle}
  </head>
  <body class="has-tabs">
    <div class="tabbar"><div id="tabs"></div><div id="doc-stats"></div><button id="tab-open"></button></div>
    <div id="topbar">
      <div class="toolbar sidebar-toggle"><button id="btn-sidebar"></button></div>
      <div class="toolbar">
        <button id="btn-open"></button><button id="btn-search"></button><button id="btn-toggle"></button>
        <button id="btn-print"></button><button id="btn-split"></button>
        <div id="zoom-control" class="zoom-control"><button id="btn-zoom"></button><div class="zoom-popover"><button id="btn-zoom-out"></button><button id="btn-zoom-reset"></button><button id="btn-zoom-in"></button></div></div>
        <button id="btn-update" hidden></button><button id="btn-settings"></button><div id="settings-control"></div>
      </div>
    </div>
    <aside id="sidebar"><div id="sidebar-list"></div></aside>
    <div class="findbar"><input id="find-input"><span id="find-state"></span><button id="find-prev"></button><button id="find-next"></button><button id="find-close"></button></div>
    <div id="app"><div id="preview"></div><textarea id="editor"></textarea></div>
    <script>
      window.__messages = [];
      window.ipc = { postMessage(message) { window.__messages.push(message); } };
      window.__mdPreviewerFeatureFlags = { math: false, mermaid: false };
    </script>
    ${configScript(cfgOverrides)}
    <script>${desktopScript}</script>
  </body>
</html>`);
  return page;
}

const browser = await chromium.launch();
const failures = [];
const check = (label, ok, detail) => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(label);
};

try {
  // 1. YAML Frontmatter 属性卡（中文文案 + 折叠切换 + 回退块不贴复制按钮）
  {
    const page = await createPage(browser, { width: 1280, height: 800 }, {
      fmPropertiesJs: '属性',
      jsonViewTreeJs: '树视图',
      jsonViewRawJs: '源码',
      jsonExpandAllJs: '全部展开',
      jsonCollapseAllJs: '全部折叠',
    });
    await page.evaluate((html) => window.__setContent(html, 'raw', '', false, false), frontMatterHtml);
    const fm = await page.evaluate(() => {
      const card = document.querySelector('.fm-card');
      const title = document.querySelector('.fm-title')?.textContent;
      const beforeOpen = card.open;
      document.querySelector('.fm-summary').click();
      const afterOpen = card.open;
      return {
        title,
        beforeOpen,
        afterOpen,
        tags: document.querySelectorAll('.fm-tag').length,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    check('Frontmatter 属性卡标题按配置本地化', fm.title === '属性', fm.title);
    check('Frontmatter 属性卡默认展开、点击收起', fm.beforeOpen && !fm.afterOpen);
    check('Frontmatter 标签芯片数量正确', fm.tags === 2, `tags=${fm.tags}`);
    check('Frontmatter 桌面端无横向溢出', fm.overflowX <= 0, `overflow=${fm.overflowX}px`);

    await page.evaluate((html) => window.__setContent(html, 'raw', '', false, false), frontMatterFallbackHtml);
    const copyBtns = await page.evaluate(() => document.querySelectorAll('.front-matter .code-copy-btn').length);
    check('Frontmatter 回退块不附加代码复制按钮', copyBtns === 0, `copyBtns=${copyBtns}`);
    await page.close();
  }

  // 2. JSON 交互式折叠树（宽屏满宽 + 全部展开/全部折叠 + Tree/Raw 切换）
  {
    const page = await createPage(browser, { width: 1440, height: 800 }, {
      jsonViewTreeJs: '树视图',
      jsonViewRawJs: '源码',
      jsonExpandAllJs: '全部展开',
      jsonCollapseAllJs: '全部折叠',
    });
    await page.evaluate((html) => window.__setContent(html, '{}', '', false, false), jsonHtml);
    const res = await page.evaluate(() => {
      const viewer = document.querySelector('.mdp-json-viewer');
      const appWidth = Math.round(document.getElementById('app').getBoundingClientRect().width);
      const labels = Array.from(viewer.querySelectorAll('[data-json-action]')).map((b) => b.textContent);
      const openStates = () => Array.from(viewer.querySelectorAll('details.jt-node')).map((d) => d.open);
      const initial = openStates();

      viewer.querySelector('[data-json-action="expand"]').click();
      const expanded = openStates();

      viewer.querySelector('[data-json-action="collapse"]').click();
      const collapsed = openStates();

      viewer.querySelector('[data-json-action="raw"]').click();
      const rawView = viewer.getAttribute('data-view');
      const treeHiddenInRaw = getComputedStyle(viewer.querySelector('.mdp-json-tree')).display === 'none';
      const rawVisibleInRaw = getComputedStyle(viewer.querySelector('.mdp-json-raw')).display !== 'none';

      viewer.querySelector('[data-json-action="tree"]').click();
      const backToTree = viewer.getAttribute('data-view');

      return {
        appWidth,
        labels,
        initial,
        expanded,
        collapsed,
        rawView,
        treeHiddenInRaw,
        rawVisibleInRaw,
        backToTree,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    check('JSON 视图不限 820px 正文栏宽度', res.appWidth > 1100, `#app=${res.appWidth}px`);
    check('JSON 工具栏按钮按配置本地化', res.labels.join(',') === '树视图,源码,全部展开,全部折叠', res.labels.join(','));
    check('JSON 默认展开前两层、第三层折叠', res.initial.join(',') === 'true,true,false', res.initial.join(','));
    check('JSON 全部展开生效', res.expanded.join(',') === 'true,true,true', res.expanded.join(','));
    check('JSON 全部折叠保留根节点展开', res.collapsed.join(',') === 'true,false,false', res.collapsed.join(','));
    check('JSON 切换源码视图隐藏树并显示源码', res.rawView === 'raw' && res.treeHiddenInRaw && res.rawVisibleInRaw);
    check('JSON 切回树视图生效', res.backToTree === 'tree');
    check('JSON 宽屏无横向溢出', res.overflowX <= 0, `overflow=${res.overflowX}px`);
    await page.close();
  }

  // 3. 窄视口检查（420px 下属性卡与 JSON 长字符串均不横向溢出）
  {
    const page = await createPage(browser, { width: 420, height: 800 });
    await page.evaluate((html) => window.__setContent(html, 'raw', '', false, false), frontMatterHtml);
    const fmNarrowOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('420px 窄视口 Frontmatter 无横向溢出', fmNarrowOverflow <= 0, `overflow=${fmNarrowOverflow}px`);

    await page.evaluate((html) => window.__setContent(html, '{}', '', false, false), jsonHtml);
    await page.click('[data-json-action="expand"]');
    const jsonNarrowOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('420px 窄视口 JSON 展开长字符串无横向溢出', jsonNarrowOverflow <= 0, `overflow=${jsonNarrowOverflow}px`);
    await page.close();
  }
} finally {
  await browser.close();
}

if (failures.length) {
  throw new Error(`frontmatter/json checks failed: ${failures.join(', ')}`);
}
console.log('[verify-frontmatter-and-json] OK');
