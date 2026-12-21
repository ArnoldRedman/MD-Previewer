// 验证独立设置中心、两级 Worker 插件沙箱、主题注入、权限拦截与插件市场按需拉取
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

import { configJson, desktopCss, desktopScript, pageHtml, root } from './desktop-page.mjs';

const protoManifest = JSON.parse(await readFile(join(root, 'plugins-samples', 'proto-viewer', 'manifest.json'), 'utf8'));
const protoScript = await readFile(join(root, 'plugins-samples', 'proto-viewer', 'main.js'), 'utf8');
const protoStyle = await readFile(join(root, 'plugins-samples', 'proto-viewer', 'style.css'), 'utf8');
const nordManifest = JSON.parse(await readFile(join(root, 'plugins-samples', 'theme-nord', 'manifest.json'), 'utf8'));
const nordStyle = await readFile(join(root, 'plugins-samples', 'theme-nord', 'style.css'), 'utf8');
const sampleRegistry = JSON.parse(await readFile(join(root, 'plugins-samples', 'registry.example.json'), 'utf8'));

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

const pageErrors = [];
page.on('pageerror', (err) => pageErrors.push(err.message));

const previewEnhanceJs = await readFile(join(root, 'frontend', 'preview-enhance.js'), 'utf8');
let html = pageHtml
  .replace('{{base_tag}}', '')
  .replace('{{css_light}}', '')
  .replace('{{css_dark}}', '')
  .replace('{{sidebar_width}}', '260')
  .replace('{{css}}', () => desktopCss)
  .replace('{{body_class}}', 'has-tabs')
  .replace('{{config_json}}', () => configJson())
  .replace('{{preview_html}}', '<p>Init</p>')
  .replace('{{raw_md_escaped}}', 'Init')
  .replace('{{needs_math}}', 'false')
  .replace('{{needs_mermaid}}', 'false')
  .replace('{{preview_enhance_js}}', () => previewEnhanceJs)
  .replace('{{js}}', () => desktopScript)
  .replace(/\{\{[a-zA-Z0-9_]+\}\}/g, 'label');

const mockBridge = `
<script>
  window.__messages = [];
  window.ipc = {
    postMessage: function(msg) {
      window.__messages.push(msg);
      if (msg.indexOf('plugin-sanitize:') === 0) {
        var rest = msg.slice('plugin-sanitize:'.length);
        var nl = rest.indexOf('\\n');
        var reqId = rest.slice(0, nl);
        var raw = rest.slice(nl + 1);
        // 模拟 Rust sanitize_plugin_html：剥离 script / onerror / javascript:
        var doc = new DOMParser().parseFromString(raw, 'text/html');
        doc.querySelectorAll('script,style,iframe,svg').forEach(function(n){ n.remove(); });
        doc.body.querySelectorAll('*').forEach(function(el){
          Array.from(el.attributes).forEach(function(a){
            if (/^on/i.test(a.name) || /^data-/i.test(a.name)) el.removeAttribute(a.name);
            if ((a.name === 'href' || a.name === 'src') && /^\\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
          });
        });
        setTimeout(function() {
          window.__onPluginSanitized(reqId, doc.body.innerHTML);
        }, 0);
      }
    }
  };
</script>
`;
html = html.replace('<body class="has-tabs">', `<body class="has-tabs">${mockBridge}`);

// 用 localhost/blob 兼容的 data URL 或 setContent（Chromium 允许 setContent 页面创建 Blob Worker）
await page.setContent(html);

const failures = [];
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}${detail ? ` — ${detail}` : ''}`);
  else {
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
    failures.push(name);
  }
}

try {
  // 1. 启动与打开文档零市场网络请求
  const fetchedOnStartup = await page.evaluate(() =>
    window.__messages.some((m) => m.startsWith('plugin-registry-fetch:'))
  );
  check('启动时零市场联网请求', !fetchedOnStartup);

  // 2. 注入 proto-viewer + theme-nord + 恶意沙箱测试插件 + Level 2 能力插件
  const evilScript = `
    plugin.registerRenderer(function(ctx) {
      var leak = [typeof fetch, typeof XMLHttpRequest, typeof window, typeof document, typeof ipc].join(',');
      return {
        html: '<p class="probe">' + leak + '</p><script>window.__xss=1</script><img src="x" onerror="window.__xss=2"><a href="javascript:alert(1)">bad</a>'
      };
    });
  `;
  const capScript = `
    plugin.registerCommand('do-export', function(ctx, api) {
      api.exportFile('out.txt', 'EXPORT:' + (ctx.raw || 'NO_READ'));
    });
  `;
  await page.evaluate(({ protoManifest, protoScript, protoStyle, nordManifest, nordStyle, evilScript, capScript }) => {
    window.__setPlugins({
      appVersion: '2.0.1',
      activeTheme: 'theme-nord:nord-polar',
      registries: [
        { id: 'official', name: 'MD Previewer 官方源', url: 'https://raw.githubusercontent.com/ArnoldRedman/md-preview-plugins/main/registry.json', builtin: true, enabled: true }
      ],
      plugins: [
        {
          ...protoManifest,
          enabled: true,
          source: 'official',
          approvedPermissions: [],
          pendingPermissions: [],
          settings: { showFieldNumbers: true, showRawSource: false },
          scriptSource: protoScript,
          styleSource: protoStyle,
        },
        {
          ...nordManifest,
          enabled: true,
          source: 'official',
          approvedPermissions: [],
          pendingPermissions: [],
          settings: {},
          scriptSource: null,
          styleSource: nordStyle,
        },
        {
          id: 'evil-probe',
          name: 'Evil Probe',
          version: '1.0.0',
          minAppVersion: '1.9.0',
          tier: 'sandbox',
          permissions: [],
          approvedPermissions: [],
          pendingPermissions: [],
          contributes: { extensions: ['evil'], defaultView: 'preview', themes: [], commands: [] },
          settingsSchema: [],
          settings: {},
          enabled: true,
          source: 'local',
          scriptSource: evilScript,
          styleSource: null,
        },
        {
          id: 'cap-exporter',
          name: 'Cap Exporter',
          version: '1.0.0',
          minAppVersion: '1.9.0',
          tier: 'capability',
          permissions: ['ui:command', 'doc:read', 'export:file'],
          approvedPermissions: ['ui:command', 'doc:read'],
          pendingPermissions: ['export:file'],
          contributes: { extensions: [], themes: [], commands: [{ id: 'do-export', title: '导出测试' }] },
          settingsSchema: [],
          settings: {},
          enabled: true,
          source: 'local',
          scriptSource: capScript,
          styleSource: null,
        },
      ],
    });
  }, { protoManifest, protoScript, protoStyle, nordManifest, nordStyle, evilScript, capScript });

  // 3. 验证主题插件注入与外观页下拉框
  const themeState = await page.evaluate(() => ({
    styleInjected: !!document.getElementById('mdp-plugin-theme-style'),
    selectValue: document.getElementById('plugin-theme-select')?.value,
    badge: document.getElementById('plugins-installed-badge')?.textContent,
  }));
  check('插件主题 CSS 已注入且外观页下拉框同步', themeState.styleInjected && themeState.selectValue === 'theme-nord:nord-polar' && themeState.badge === '4', JSON.stringify(themeState));

  // 4. 验证 proto-viewer 在隔离 Worker 渲染真实 .proto 文档、大纲与跨文件/同文件点击跳转
  const sampleProto = [
    'syntax = "proto3";',
    'package gtproto.message;',
    'import "object/client_setting.proto";',
    '// 商店信息',
    'message ShopInfo {',
    '  uint64 client_schema_version = 1;',
    '  gtproto.object.PcSetting pc_setting = 2;',
    '  repeated ShopGoodsStatus goods = 3;',
    '}',
    'message ShopGoodsStatus {',
    '  uint32 goods_id = 1;',
    '}',
  ].join('\n');
  await page.evaluate((raw) => {
    window.__messages = [];
    window.__setActiveFileMeta('D:/proj/message/msg_shop.proto', 'msg_shop.proto', 'proto');
    window.__setContent('<div class="mdp-plain-text">fallback</div>', raw, '', false, false);
    window.__jumpToAnchor('proto-ShopGoodsStatus');
  }, sampleProto);
  await page.waitForSelector('#preview .mdp-plugin-root[data-plugin-id="proto-viewer"]', { timeout: 3000 });
  const protoResult = await page.evaluate(() => ({
    heading: document.querySelector('#preview h2#proto-ShopInfo')?.textContent?.trim(),
    hasPackage: document.getElementById('preview').textContent.includes('gtproto.message'),
    hasImport: document.getElementById('preview').textContent.includes('object/client_setting.proto'),
    fullWidth: document.querySelector('#preview .mdp-plugin-root')?.classList.contains('mdp-plugin-fullwidth'),
    outlineCount: window.__mdp.state.outlineHeadings.length,
    flashedTarget: document.getElementById('proto-ShopGoodsStatus')?.classList.contains('mdp-anchor-flash'),
    scalarIsPlain: !document.querySelector('#preview a[href*="uint64"]'),
    localLinkHref: document.querySelector('#preview a[href="#proto-ShopGoodsStatus"]')?.getAttribute('href'),
    localLinkTitle: document.querySelector('#preview a[href="#proto-ShopGoodsStatus"]')?.getAttribute('title') || '',
    scrollMarginTop: parseFloat(getComputedStyle(document.getElementById('proto-ShopGoodsStatus')).scrollMarginTop || '0'),
  }));
  check(
    'proto-viewer 隔离渲染 .proto、生成大纲并支持异步锚点定位',
    protoResult.heading?.includes('ShopInfo') &&
      protoResult.hasPackage &&
      protoResult.hasImport &&
      protoResult.fullWidth &&
      protoResult.outlineCount >= 2 &&
      protoResult.flashedTarget &&
      protoResult.scalarIsPlain &&
      protoResult.localLinkHref === '#proto-ShopGoodsStatus' &&
      protoResult.localLinkTitle === '跳转到本文件定义 ShopGoodsStatus' &&
      !protoResult.localLinkTitle.includes('\uFFFD') &&
      protoResult.scrollMarginTop >= 46,
    JSON.stringify(protoResult)
  );

  // 点击本文件类型锚点应高亮目标定义；保存刷新 __setPreview 也必须保留插件视图
  await page.evaluate(() => {
    document.getElementById('proto-ShopGoodsStatus')?.classList.remove('mdp-anchor-flash');
  });
  await page.click('#preview a[href="#proto-ShopGoodsStatus"]', { force: true });
  const localJumpFlashed = await page.evaluate(() =>
    !!document.getElementById('proto-ShopGoodsStatus')?.classList.contains('mdp-anchor-flash')
  );
  check('点击本文件 proto 类型定义触发定位高亮', localJumpFlashed);

  await page.evaluate(() => {
    window.__setPreview('<div class="mdp-plain-text">saved fallback</div>', false, false);
  });
  await page.waitForSelector('#preview .mdp-plugin-root[data-plugin-id="proto-viewer"]', { timeout: 3000 });
  const keptPluginAfterSave = await page.evaluate(() =>
    !!document.querySelector('#preview .mdp-plugin-root[data-plugin-id="proto-viewer"]')
  );
  check('保存后 __setPreview 刷新仍保持插件渲染视图', keptPluginAfterSave);

  // 点击 import 与跨文件类型应发送 plugin-open-ref IPC
  await page.click('#preview a.pv-import-link', { force: true });
  await page.click('#preview a[href^="#mdp-goto-symbol:"]', { force: true });
  const refMsgs = await page.evaluate(() =>
    window.__messages.filter((m) => m.startsWith('plugin-open-ref:')).map((m) => JSON.parse(m.slice('plugin-open-ref:'.length)))
  );
  check(
    '点击 proto import 与跨文件类型触发 plugin-open-ref 跳转请求',
    refMsgs.length === 2 &&
      refMsgs[0].kind === 'file' &&
      refMsgs[0].target === 'object/client_setting.proto' &&
      refMsgs[1].kind === 'symbol' &&
      refMsgs[1].target === 'gtproto.object.PcSetting' &&
      refMsgs[1].anchor === 'proto-PcSetting' &&
      refMsgs[1].imports.includes('object/client_setting.proto'),
    JSON.stringify(refMsgs)
  );

  // 5. 验证沙箱隔离：无 fetch/XHR/window/document/ipc，XSS 脚本和事件被消毒剥离
  await page.evaluate(() => {
    window.__setActiveFileMeta('D:/proj/a.evil', 'a.evil', 'evil');
    window.__setContent('<div class="mdp-plain-text">raw</div>', 'test', '', false, false);
  });
  await page.waitForSelector('#preview .mdp-plugin-root[data-plugin-id="evil-probe"]', { timeout: 3000 });
  const sandboxResult = await page.evaluate(() => ({
    probe: document.querySelector('#preview .probe')?.textContent,
    xss: window.__xss,
    hasScript: !!document.querySelector('#preview script'),
    hasOnerror: !!document.querySelector('#preview [onerror]'),
    badHref: document.querySelector('#preview a')?.getAttribute('href'),
  }));
  check(
    '沙箱内禁止 fetch/XHR/DOM/IPC 且消毒剥离 XSS',
    sandboxResult.probe === 'undefined,undefined,undefined,undefined,undefined' &&
      sandboxResult.xss === undefined &&
      !sandboxResult.hasScript &&
      !sandboxResult.hasOnerror &&
      !sandboxResult.badHref,
    JSON.stringify(sandboxResult)
  );

  // 6. 验证 Level 2 权限桥接：未批准 export:file 时命令导出被拦截
  await page.evaluate(() => {
    window.__messages = [];
    window.__mdp.runPluginCommand('cap-exporter', 'do-export');
  });
  await page.waitForTimeout(250);
  const blockedExport = await page.evaluate(() => ({
    posted: window.__messages.some((m) => m.startsWith('plugin-export:')),
    toast: document.getElementById('mdp-toast')?.textContent || '',
  }));
  check('未批准 export:file 的能力插件被拦截', !blockedExport.posted && blockedExport.toast.includes('export:file'), JSON.stringify(blockedExport));

  // 7. 打开独立设置中心 → 切到插件市场才触发按需拉取，并验证搜索/分类/权限确认安装 + 窄视口无溢出
  await page.click('#btn-settings', { force: true });
  await page.click('.settings-tab-btn[data-settings-tab="marketplace"]', { force: true });
  const lazyFetchSent = await page.evaluate(() => window.__messages.includes('plugin-registry-fetch:0'));
  check('进入「插件市场」页才触发按需拉取索引', lazyFetchSent);

  await page.evaluate((reg) => {
    window.__setPluginMarket({
      fetchedAtUnix: 1700000000,
      sources: [{ id: 'official', name: 'MD Previewer 官方源', ok: true, error: null, count: reg.plugins.length }],
      plugins: reg.plugins.map((p) => ({ ...p, sourceId: 'official', sourceName: 'MD Previewer 官方源', official: true })),
    });
  }, sampleRegistry);

  await page.click('[data-market-install="code-highlight"]', { force: true });
  await page.click('[data-market-confirm-install="code-highlight"]', { force: true });
  const installPosted = await page.evaluate(() =>
    window.__messages.some((m) => m.startsWith('plugin-install-market:') && m.includes('"code-highlight"'))
  );
  check('市场确认安装后发送 plugin-install-market IPC', installPosted);

  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(vp);
    const ov = await page.evaluate(() => {
      const dialog = document.querySelector('#settings-modal .settings-dialog');
      const body = document.getElementById('settings-body');
      return {
        dialogOv: dialog.scrollWidth - dialog.clientWidth,
        bodyOv: body.scrollWidth - body.clientWidth,
      };
    });
    check(`${vp.width}x${vp.height} 独立设置中心市场页无横向溢出`, ov.dialogOv <= 1 && ov.bodyOv <= 1, JSON.stringify(ov));
  }

  check('全程无未捕获 JS 运行时报错', pageErrors.length === 0, pageErrors.join('; '));
} finally {
  await browser.close();
}

if (failures.length) {
  throw new Error(`plugins/settings checks failed: ${failures.join(', ')}`);
}
console.log('[verify-plugins-and-settings] OK');
