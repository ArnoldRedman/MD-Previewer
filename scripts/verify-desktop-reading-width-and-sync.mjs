// 阅读栏宽档位与分栏锚点插值同步滚动验证：
// 1. 窄栏 / 标准 / 宽栏 / 全宽与非法值回退，及纯文本/JSON/CSV 不受栏宽限制
// 2. 移动端 420px 视口无横向溢出
// 3. 分栏模式下基于 <!--mdp-line:N--> 锚点的双向平滑插值同步滚动，显著优于按比例滚动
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
    }))
    .replace('{{preview_html}}', () => '<p id="width-probe">Initial</p>')
    .replace('{{raw_md_escaped}}', () => 'Initial')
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
const page = await browser.newPage({ viewport: { width: 1400, height: 820 } });

try {
  await page.setContent(assemblePage());
  await page.evaluate(() => {
    window.__setTabs([{ id: 1, name: 'spec.md', path: '/docs/spec.md', active: true, missing: false, dirty: false }]);
    window.__setContent(
      '<!--mdp-line:1-->\n<h1>Reading Width</h1><!--mdp-line:3-->\n<p id="width-probe">' + 'word '.repeat(60) + '</p>',
      '# Reading Width\n\n' + 'word '.repeat(60),
      '',
      false,
      false,
    );
  });

  // 1. 测试四档阅读栏宽与非法值回退
  const widthChecks = [
    ['narrow', '680px', 600, 681],
    ['standard', '820px', 700, 821],
    ['wide', '1080px', 900, 1081],
    ['full', 'none', 1100, 1500],
    ['invalid-value', '820px', 700, 821, 'standard'],
  ];

  for (const [mode, expectedVar, minW, maxW, expectedAttr] of widthChecks) {
    const res = await page.evaluate((m) => {
      window.__setSettings({ readingWidth: m });
      const rootStyle = getComputedStyle(document.documentElement);
      const probe = document.getElementById('width-probe');
      return {
        attr: document.documentElement.dataset.readingWidth,
        cssVar: rootStyle.getPropertyValue('--reading-width').trim(),
        probeWidth: probe.getBoundingClientRect().width,
      };
    }, mode);

    assert(
      res.attr === (expectedAttr || mode),
      `readingWidth=${mode}: expected attr ${expectedAttr || mode}, got ${res.attr}`,
    );
    assert(
      res.cssVar === expectedVar,
      `readingWidth=${mode}: expected --reading-width ${expectedVar}, got ${res.cssVar}`,
    );
    assert(
      res.probeWidth >= minW && res.probeWidth <= maxW,
      `readingWidth=${mode}: expected probe width in [${minW}, ${maxW}], got ${res.probeWidth}`,
    );
  }

  // 2. 纯文本 / JSON / CSV 保持全宽铺开（不被 narrow 截成 680px）
  const fullWidthClasses = ['mdp-plain-text', 'mdp-json-viewer', 'mdp-csv-viewer'];
  await page.evaluate(() => {
    window.__setSettings({ readingWidth: 'narrow' });
  });
  for (const cls of fullWidthClasses) {
    const width = await page.evaluate((c) => {
      window.__setContent(
        `<div class="${c}" style="width:100%"><pre>${'x'.repeat(120)}</pre></div>`,
        'x'.repeat(120),
        '',
        false,
        false,
      );
      return document.querySelector(`.${c}`).getBoundingClientRect().width;
    }, cls);
    assert(width > 950, `${cls} should stay full width even in narrow mode, got ${width}`);
  }

  // 3. 窄视口 420px 下无横向溢出
  await page.setViewportSize({ width: 420, height: 760 });
  await page.evaluate(() => {
    window.__setContent(
      '<!--mdp-line:1-->\n<p id="width-probe">' + 'Responsive text block '.repeat(25) + '</p>',
      'Responsive text block',
      '',
      false,
      false,
    );
    window.__setSettings({ readingWidth: 'wide' });
  });
  const narrowViewport = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    probeW: document.getElementById('width-probe').getBoundingClientRect().width,
  }));
  assert(
    narrowViewport.scrollW <= narrowViewport.innerW,
    `420px viewport overflowed horizontally: scrollWidth=${narrowViewport.scrollW}, innerWidth=${narrowViewport.innerW}`,
  );
  assert(
    narrowViewport.probeW <= narrowViewport.innerW,
    `probe exceeded 420px viewport: ${narrowViewport.probeW}`,
  );

  // 4. 分栏模式下基于 <!--mdp-line:N--> 锚点插值的双向同步滚动
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => {
    window.__setSettings({ readingWidth: 'standard' });
    const parasHtml = [];
    const parasMd = ['# Diagram Header', '', '```mermaid', 'graph TD', 'A-->B', '```', ''];
    let line = 8;
    for (let i = 1; i <= 60; i += 1) {
      parasHtml.push(
        `<!--mdp-line:${line}-->\n<p id="sync-p-${i}">Paragraph ${i}: anchor interpolation verification text line for split sync accuracy.</p>`,
      );
      parasMd.push(`Paragraph ${i}: anchor interpolation verification text line for split sync accuracy.`, '');
      line += 2;
    }
    const html =
      '<!--mdp-line:1-->\n<h1>Diagram Header</h1>' +
      '<!--mdp-line:3-->\n<div style="height:1400px;background:#eef;border:1px solid #ccd;">Tall Diagram Placeholder</div>' +
      parasHtml.join('\n');
    window.__setContent(html, parasMd.join('\n'), '', false, false);
  });

  // 进入编辑模式再切换到分栏视图（#btn-split 仅在编辑态可见）
  await page.locator('#btn-toggle').click();
  await page.waitForFunction(() => document.body.classList.contains('editing'));
  await page.locator('#btn-split').click();
  await page.waitForFunction(
    () => document.body.classList.contains('editing') && document.body.classList.contains('split-view'),
  );

  const syncSetup = await page.evaluate(() => {
    const anchors = window.__getSplitScrollAnchors ? window.__getSplitScrollAnchors() : [];
    return {
      count: anchors.length,
      anchors,
      editorMax: document.getElementById('editor').scrollHeight - document.getElementById('editor').clientHeight,
      previewMax: document.getElementById('preview').scrollHeight - document.getElementById('preview').clientHeight,
    };
  });

  assert(syncSetup.count >= 20, `expected >= 20 split scroll anchors, got ${syncSetup.count}`);
  for (let i = 1; i < syncSetup.anchors.length; i += 1) {
    assert(
      syncSetup.anchors[i].srcY >= syncSetup.anchors[i - 1].srcY &&
        syncSetup.anchors[i].prevY >= syncSetup.anchors[i - 1].prevY,
      `split anchors not monotonic at index ${i}`,
    );
  }

  // 选取中前段锚点（跳过顶部 1400px 图表之后的第 ~15 段）：此处按比例会严重低估 preview.scrollTop
  const targetAnchor = syncSetup.anchors.find((a) => a.srcY > 80 && a.prevY > 1450);
  assert(targetAnchor, 'missing post-diagram anchor for sync verification');
  const proportionalEstimate =
    (targetAnchor.srcY / Math.max(1, syncSetup.editorMax)) * syncSetup.previewMax;
  assert(
    Math.abs(targetAnchor.prevY - proportionalEstimate) > 200,
    `test fixture should separate anchor (${targetAnchor.prevY}) from proportional (${proportionalEstimate}) by >200px`,
  );

  const forwardResult = await page.evaluate((srcY) => {
    const editor = document.getElementById('editor');
    const preview = document.getElementById('preview');
    editor.scrollTop = srcY;
    editor.dispatchEvent(new Event('scroll'));
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setTimeout(() => {
            resolve({
              editorTop: editor.scrollTop,
              previewTop: preview.scrollTop,
            });
          }, 60);
        });
      });
    });
  }, targetAnchor.srcY);

  assert(
    Math.abs(forwardResult.previewTop - targetAnchor.prevY) <= 45,
    `expected editor->preview anchor sync near ${targetAnchor.prevY}, got ${forwardResult.previewTop}`,
  );

  // 反向同步（preview -> editor）：选择底栏视口钳位之前的中下段非平台区锚点，并确认不会来回震荡
  const reverseTarget = syncSetup.anchors.find(
    (a) => a.prevY > 1800 && a.prevY < syncSetup.previewMax - 200,
  );
  assert(reverseTarget, 'missing non-clamped lower anchor for reverse sync check');
  const reverseResult = await page.evaluate((prevY) => {
    const editor = document.getElementById('editor');
    const preview = document.getElementById('preview');
    preview.scrollTop = prevY;
    preview.dispatchEvent(new Event('scroll'));
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const firstEditorTop = editor.scrollTop;
          const firstPreviewTop = preview.scrollTop;
          setTimeout(() => {
            resolve({
              firstEditorTop,
              settledEditorTop: editor.scrollTop,
              firstPreviewTop,
              settledPreviewTop: preview.scrollTop,
            });
          }, 140);
        });
      });
    });
  }, reverseTarget.prevY);

  assert(
    Math.abs(reverseResult.firstEditorTop - reverseTarget.srcY) <= 45,
    `expected preview->editor anchor sync near ${reverseTarget.srcY}, got ${reverseResult.firstEditorTop}`,
  );
  assert(
    Math.abs(reverseResult.settledEditorTop - reverseResult.firstEditorTop) <= 3 &&
      Math.abs(reverseResult.settledPreviewTop - reverseResult.firstPreviewTop) <= 3,
    `scroll sync oscillated after settling: ${JSON.stringify(reverseResult)}`,
  );

  console.log('verify-desktop-reading-width-and-sync: ok');
} finally {
  await browser.close();
}
