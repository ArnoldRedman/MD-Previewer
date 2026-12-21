import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

import { appSource, configJson, desktopCss, desktopScript, pageHtml } from './desktop-page.mjs';

// 1. Static checks on Rust and frontend sources
console.log('Verifying 1: Static checks on source...');

if (!appSource.includes('IpcMessage::LogError')) {
  throw new Error('Expected IpcMessage::LogError in Rust sources');
}
if (!appSource.includes('IpcMessage::OpenLog')) {
  throw new Error('Expected IpcMessage::OpenLog in Rust sources');
}
if (!appSource.includes('IpcMessage::ClearLog')) {
  throw new Error('Expected IpcMessage::ClearLog in Rust sources');
}
if (!appSource.includes('MAX_LOG_SIZE')) {
  throw new Error('Expected MAX_LOG_SIZE in logger.rs');
}
if (!appSource.includes('data-settings-tab="shortcuts"')) {
  throw new Error('Expected data-settings-tab="shortcuts" in page template');
}
if (!appSource.includes('disable-all-shortcuts')) {
  throw new Error('Expected disable-all-shortcuts toggle in page template');
}
if (!appSource.includes('data-shortcut-toggle="toggle-edit"')) {
  throw new Error('Expected data-shortcut-toggle="toggle-edit" in page template');
}
if (!appSource.includes('data-shortcut-toggle="escape"')) {
  throw new Error('Expected data-shortcut-toggle="escape" in page template');
}
// 侧栏开合：开关行和实际按下的 id 必须一致，否则设置里禁用不了
if (!appSource.includes('data-shortcut-toggle="switch-tab"')) {
  throw new Error('Expected data-shortcut-toggle="switch-tab" in page template');
}
if (!appSource.includes("window.__setTabs = function")) {
  throw new Error('Expected tab state push in page.js');
}
if (!appSource.includes('data-shortcut-toggle="toggle-sidebar"')) {
  throw new Error('Expected data-shortcut-toggle="toggle-sidebar" in page template');
}
if (!appSource.includes('data-shortcut-bind="quick-open"')) {
  throw new Error('Expected data-shortcut-bind="quick-open" in page template');
}
if (!appSource.includes('id="btn-reset-shortcuts"')) {
  throw new Error('Expected btn-reset-shortcuts in page template');
}
if (!appSource.includes("isShortcutEnabled('toggle-sidebar')")) {
  throw new Error("Expected isShortcutEnabled('toggle-sidebar') in page.js keydown handler");
}
if (!appSource.includes('isShortcutEnabled')) {
  throw new Error('Expected isShortcutEnabled helper in page.js');
}
if (!appSource.includes('e.isComposing || e.keyCode === 229')) {
  throw new Error('Expected IME composition guard in page.js keydown handler');
}

// 2. Playwright in-browser checks
console.log('Verifying 2: In-browser settings, shortcuts and logging UI & behavior...');
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1000, height: 750 } });

// Inject styles for headless testing: the topbar is a real row in the flow
const testExtraCss = '';

// Assemble HTML from pageHtml template
let html = pageHtml
  .replace('{{base_tag}}', '')
  .replace('{{css_light}}', '')
  .replace('{{css_dark}}', '')
  .replace('{{sidebar_width}}', '260')
  .replace('{{css}}', desktopCss + testExtraCss)
  .replace('{{body_class}}', 'has-tabs')
  .replace('{{config_json}}', configJson())
  .replace('{{preview_html}}', '<p>Testing shortcuts and settings</p>')
  .replace('{{raw_md_escaped}}', 'Testing shortcuts and settings')
  .replace('{{needs_math}}', 'false')
  .replace('{{needs_mermaid}}', 'false')
  .replace('{{preview_enhance_js}}', '')
  .replace('{{js}}', desktopScript)
  .replace(/\{\{shortcut_quick_open\}\}/g, 'Quick Open')
  .replace(/\{\{shortcut_find\}\}/g, 'Find in Page')
  .replace(/\{\{shortcut_bind_hint\}\}/g, 'Click a key badge to rebind (supports Shift+Shift), Esc to cancel')
  .replace(/\{\{btn_reset_shortcuts\}\}/g, 'Reset Shortcuts')
  .replace(/\{\{shortcut_reset_one\}\}/g, 'Reset to default')
  .replace(/\{\{[a-zA-Z0-9_]+\}\}/g, 'label');

// Inject mock IPC before page.js runs
const mockIpcSnippet = `
<script>
  window.__messages = [];
  window.ipc = {
    postMessage: function(msg) {
      window.__messages.push(msg);
    }
  };
</script>
`;
html = html.replace('<body class="has-tabs">', `<body class="has-tabs">${mockIpcSnippet}`);

await page.setContent(html);

// Step A: Independent Settings Center modal, 6-category navigation, search & Ctrl+,
console.log('Testing Step A: Independent Settings Center modal & Tab switching...');
const isSettingsOpenInitially = await page.evaluate(() => {
  const modal = document.getElementById('settings-modal');
  return modal.style.display !== 'none' || document.getElementById('settings-control').classList.contains('open');
});
if (isSettingsOpenInitially) {
  throw new Error('Settings modal should be closed initially');
}

// Open settings via Ctrl+, shortcut and close via backdrop
await page.keyboard.press('Control+,');
const openedByShortcut = await page.evaluate(() => {
  const modal = document.getElementById('settings-modal');
  return modal.style.display === 'flex' && document.getElementById('settings-control').classList.contains('open');
});
if (!openedByShortcut) {
  throw new Error('Ctrl+, should open independent settings modal');
}
await page.click('#settings-backdrop', { position: { x: 8, y: 8 }, force: true });
const closedByBackdrop = await page.evaluate(() => document.getElementById('settings-modal').style.display === 'none');
if (!closedByBackdrop) {
  throw new Error('Clicking settings backdrop should close modal');
}

// Open settings via toolbar button
await page.click('#btn-settings', { force: true });
const isSettingsOpenAfterClick = await page.evaluate(() => {
  const modal = document.getElementById('settings-modal');
  return modal.style.display === 'flex' && document.getElementById('settings-control').classList.contains('open');
});
if (!isSettingsOpenAfterClick) {
  throw new Error('Settings modal should be open after clicking #btn-settings');
}

// Appearance tab is active by default
const appearanceTabActive = await page.evaluate(() => {
  const btn = document.querySelector('.settings-tab-btn[data-settings-tab="appearance"]');
  const pane = document.getElementById('settings-tab-appearance');
  return btn.classList.contains('active') && pane.classList.contains('active');
});
if (!appearanceTabActive) {
  throw new Error('Appearance tab should be active by default');
}

// Cross-category settings search filters rows and clears cleanly on tab switch
await page.fill('#settings-search', 'Quick Open');
const searchResult = await page.evaluate(() => {
  const visibleShortcuts = Array.from(document.querySelectorAll('#settings-tab-shortcuts .shortcut-row'))
    .filter((el) => !el.classList.contains('search-hidden'));
  const emptyHidden = document.getElementById('settings-search-empty').hidden;
  return { count: visibleShortcuts.length, emptyHidden };
});
if (searchResult.count !== 1 || !searchResult.emptyHidden) {
  throw new Error(`Expected settings search to narrow to 1 shortcut row, got ${JSON.stringify(searchResult)}`);
}

// Switch to Shortcuts tab (also clears search)
await page.click('.settings-tab-btn[data-settings-tab="shortcuts"]', { force: true });
const shortcutsTabActive = await page.evaluate(() => {
  const btn = document.querySelector('.settings-tab-btn[data-settings-tab="shortcuts"]');
  const pane = document.getElementById('settings-tab-shortcuts');
  const oldPane = document.getElementById('settings-tab-appearance');
  const searchCleared = document.getElementById('settings-search').value === '';
  return btn.classList.contains('active') && pane.classList.contains('active') && !oldPane.classList.contains('active') && searchCleared;
});
if (!shortcutsTabActive) {
  throw new Error('Shortcuts tab should become active when clicked and clear search');
}

// Step B: Shortcuts Master Switch
console.log('Testing Step B: Shortcuts Master Switch...');
await page.click('button[data-setting="disable-all-shortcuts"][data-value="on"]', { force: true });
const disableAllMsgSent = await page.evaluate(() => {
  return window.__messages.includes('set-setting:disable-all-shortcuts=on');
});
if (!disableAllMsgSent) {
  throw new Error('Expected "set-setting:disable-all-shortcuts=on" to be posted');
}

// Simulate settings update arriving from backend
await page.evaluate(() => {
  window.__setSettings({ disableAllShortcuts: true, disabledShortcuts: [] });
});

// Verify shortcuts-list has .disabled class
const hasDisabledClass = await page.evaluate(() => {
  return document.getElementById('shortcuts-list').classList.contains('disabled');
});
if (!hasDisabledClass) {
  throw new Error('Expected #shortcuts-list to have .disabled class');
}

// Close settings popover so keydowns target page
await page.click('#btn-settings', { force: true });

// Press Ctrl+E while all shortcuts disabled -> must NOT enter edit mode
await page.keyboard.press('Control+e');
const isEditingWhileDisabled = await page.evaluate(() => {
  return document.body.classList.contains('editing');
});
if (isEditingWhileDisabled) {
  throw new Error('Expected Ctrl+E to be suppressed when all shortcuts are disabled');
}

// Re-open settings to re-enable all shortcuts
await page.click('#btn-settings', { force: true });
await page.click('.settings-tab-btn[data-settings-tab="shortcuts"]', { force: true });
await page.click('button[data-setting="disable-all-shortcuts"][data-value="off"]', { force: true });
const enableAllMsgSent = await page.evaluate(() => {
  return window.__messages.includes('set-setting:disable-all-shortcuts=off');
});
if (!enableAllMsgSent) {
  throw new Error('Expected "set-setting:disable-all-shortcuts=off" to be posted');
}
await page.evaluate(() => {
  window.__setSettings({ disableAllShortcuts: false, disabledShortcuts: [] });
});

// Step C: Granular Shortcut Disabling
console.log('Testing Step C: Granular Shortcut Disabling...');
// Disable only "toggle-edit"
await page.click('button[data-shortcut-toggle="toggle-edit"][data-value="disable"]', { force: true });
const disableToggleEditMsg = await page.evaluate(() => {
  return window.__messages.includes('set-setting:disable-shortcut=toggle-edit');
});
if (!disableToggleEditMsg) {
  throw new Error('Expected "set-setting:disable-shortcut=toggle-edit" to be posted');
}

await page.evaluate(() => {
  window.__setSettings({ disableAllShortcuts: false, disabledShortcuts: ['toggle-edit'] });
});

// Close settings popover so keydowns target page
await page.click('#btn-settings', { force: true });

// Press Ctrl+E -> must NOT enter edit mode
await page.keyboard.press('Control+e');
const isEditingWithToggleDisabled = await page.evaluate(() => {
  return document.body.classList.contains('editing');
});
if (isEditingWithToggleDisabled) {
  throw new Error('Expected Ctrl+E to be suppressed when toggle-edit is disabled');
}

// But other shortcut (Ctrl+F) should still work!
await page.keyboard.press('Control+f');
const isFindingOpen = await page.evaluate(() => {
  return document.body.classList.contains('finding');
});
if (!isFindingOpen) {
  throw new Error('Expected Ctrl+F to still work when only toggle-edit is disabled');
}
// Close findbar
await page.keyboard.press('Escape');

// Re-open settings and re-enable toggle-edit
await page.click('#btn-settings', { force: true });
await page.click('.settings-tab-btn[data-settings-tab="shortcuts"]', { force: true });
await page.click('button[data-shortcut-toggle="toggle-edit"][data-value="enable"]', { force: true });
const enableToggleEditMsg = await page.evaluate(() => {
  return window.__messages.includes('set-setting:enable-shortcut=toggle-edit');
});
if (!enableToggleEditMsg) {
  throw new Error('Expected "set-setting:enable-shortcut=toggle-edit" to be posted');
}
await page.evaluate(() => {
  window.__setSettings({ disableAllShortcuts: false, disabledShortcuts: [] });
});

// Close settings
await page.click('#btn-settings', { force: true });

// Now Ctrl+E should enter edit mode
await page.keyboard.press('Control+e');
const isEditingNow = await page.evaluate(() => {
  return document.body.classList.contains('editing');
});
if (!isEditingNow) {
  throw new Error('Expected Ctrl+E to enter edit mode when toggle-edit is re-enabled');
}

// Step D: IME Composition & Escape Protection (Root cause test)
console.log('Testing Step D: IME Composition & Escape Protection...');
// In edit mode, trigger keydown Escape with isComposing = true (Chinese/CJK IME dismissing candidate window)
await page.evaluate(() => {
  const event = new KeyboardEvent('keydown', {
    key: 'Escape',
    code: 'Escape',
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperty(event, 'isComposing', { value: true });
  document.dispatchEvent(event);
});

const isStillEditingAfterImeEscape = await page.evaluate(() => {
  return document.body.classList.contains('editing');
});
if (!isStillEditingAfterImeEscape) {
  throw new Error('IME candidate dismissal with Escape must NOT leave edit mode!');
}

// Also test keyCode 229
await page.evaluate(() => {
  const event = new KeyboardEvent('keydown', {
    key: 'Process',
    keyCode: 229,
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(event);
});
const isStillEditingAfter229 = await page.evaluate(() => {
  return document.body.classList.contains('editing');
});
if (!isStillEditingAfter229) {
  throw new Error('IME composition keyCode 229 must NOT leave edit mode!');
}

// Step E: Disable Escape shortcut granularly
console.log('Testing Step E: Disable Escape shortcut granularly...');
await page.evaluate(() => {
  window.__setSettings({ disableAllShortcuts: false, disabledShortcuts: ['escape'] });
});
// Plain Escape keydown should NOT leave edit mode now
await page.keyboard.press('Escape');
const isStillEditingAfterDisabledEscape = await page.evaluate(() => {
  return document.body.classList.contains('editing');
});
if (!isStillEditingAfterDisabledEscape) {
  throw new Error('Escape shortcut disabled must NOT leave edit mode!');
}

// Re-enable escape shortcut and normal Escape leaves edit mode
await page.evaluate(() => {
  window.__setSettings({ disableAllShortcuts: false, disabledShortcuts: [] });
});
await page.keyboard.press('Escape');
const isNotEditingAfterEscape = await page.evaluate(() => {
  return !document.body.classList.contains('editing');
});
if (!isNotEditingAfterEscape) {
  throw new Error('Escape shortcut re-enabled should leave edit mode');
}

// Step F: Logs UI & Uncaught Error Forwarder
console.log('Testing Step F: Logs UI & Uncaught Error Forwarder...');
// Open settings modal
await page.click('#btn-settings', { force: true });
// Switch to Updates & Diagnostics tab
await page.click('.settings-tab-btn[data-settings-tab="about"]', { force: true });

// Click Open Log button
await page.click('#btn-open-log', { force: true });
const openLogMsgSent = await page.evaluate(() => {
  return window.__messages.includes('open-log');
});
if (!openLogMsgSent) {
  throw new Error('Expected "open-log" message to be posted');
}

// Click Clear Log button
await page.click('#btn-clear-log', { force: true });
const clearLogMsgSent = await page.evaluate(() => {
  return window.__messages.includes('clear-log');
});
if (!clearLogMsgSent) {
  throw new Error('Expected "clear-log" message to be posted');
}

// Dispatch an uncaught error on window
await page.evaluate(() => {
  window.dispatchEvent(new ErrorEvent('error', {
    message: 'Test frontend crash simulated',
    filename: 'page.js',
    lineno: 42,
    colno: 7,
  }));
});

const errorLogged = await page.evaluate(() => {
  return window.__messages.some((msg) => msg.startsWith('log-error:') && msg.includes('Test frontend crash simulated'));
});
if (!errorLogged) {
  throw new Error('Expected uncaught error to be forwarded to IPC via log-error');
}

// Step G: Custom Shortcut Recording, Conflict Guard, Single/All Reset & Viewport Check
console.log('Testing Step G: Custom shortcut recording & conflict validation...');
await page.click('.settings-tab-btn[data-settings-tab="shortcuts"]', { force: true });

const initialQuickOpen = await page.evaluate(() => {
  const btn = document.querySelector('[data-shortcut-bind="quick-open"]');
  const resetBtn = document.querySelector('[data-shortcut-reset="quick-open"]');
  return {
    text: btn?.textContent,
    custom: btn?.classList.contains('is-custom'),
    resetHidden: resetBtn?.hidden,
  };
});
if (initialQuickOpen.text !== 'Ctrl+T' || initialQuickOpen.custom || !initialQuickOpen.resetHidden) {
  throw new Error(`Expected quick-open default Ctrl+T with hidden reset, got ${JSON.stringify(initialQuickOpen)}`);
}

// Start recording then cancel with Esc (must keep settings popover open)
await page.click('[data-shortcut-bind="quick-open"]', { force: true });
const recordingState = await page.evaluate(() => ({
  text: document.querySelector('[data-shortcut-bind="quick-open"]')?.textContent,
  recording: document.querySelector('[data-shortcut-bind="quick-open"]')?.classList.contains('recording'),
}));
if (!recordingState.recording || recordingState.text !== 'Press keys…') {
  throw new Error(`Expected recording state on quick-open badge, got ${JSON.stringify(recordingState)}`);
}
await page.keyboard.press('Escape');
const afterEscCancel = await page.evaluate(() => ({
  popoverOpen: document.getElementById('settings-control').classList.contains('open'),
  recording: document.querySelector('[data-shortcut-bind="quick-open"]')?.classList.contains('recording'),
  text: document.querySelector('[data-shortcut-bind="quick-open"]')?.textContent,
}));
if (!afterEscCancel.popoverOpen || afterEscCancel.recording || afterEscCancel.text !== 'Ctrl+T') {
  throw new Error(`Escape during recording should cancel recording without closing popover: ${JSON.stringify(afterEscCancel)}`);
}

// Conflict validation & bare-key validation, then valid rebind to Ctrl+K
await page.evaluate(() => { window.__messages = []; });
await page.click('[data-shortcut-bind="quick-open"]', { force: true });
await page.keyboard.press('Control+f');
const afterConflict = await page.evaluate(() => ({
  recording: document.querySelector('[data-shortcut-bind="quick-open"]')?.classList.contains('recording'),
  hintError: document.getElementById('shortcut-hint')?.classList.contains('error'),
  hintText: document.getElementById('shortcut-hint')?.textContent,
  bindSent: window.__messages.some((m) => m.startsWith('set-setting:bind-shortcut=')),
}));
if (!afterConflict.recording || !afterConflict.hintError || !afterConflict.hintText.includes('Find in Page') || afterConflict.bindSent) {
  throw new Error(`Conflict key should fail loudly without posting bind-shortcut: ${JSON.stringify(afterConflict)}`);
}

await page.keyboard.press('a');
const afterBareKey = await page.evaluate(() => ({
  recording: document.querySelector('[data-shortcut-bind="quick-open"]')?.classList.contains('recording'),
  hintError: document.getElementById('shortcut-hint')?.classList.contains('error'),
  hintText: document.getElementById('shortcut-hint')?.textContent,
  bindSent: window.__messages.some((m) => m.startsWith('set-setting:bind-shortcut=')),
}));
if (!afterBareKey.recording || !afterBareKey.hintError || afterBareKey.hintText !== 'Use Ctrl/Alt, F1–F12, or double-tap Shift' || afterBareKey.bindSent) {
  throw new Error(`Bare key without Ctrl/Alt should be rejected: ${JSON.stringify(afterBareKey)}`);
}

await page.keyboard.press('Control+k');
const afterValidBind = await page.evaluate(() => ({
  recording: document.querySelector('[data-shortcut-bind="quick-open"]')?.classList.contains('recording'),
  messages: window.__messages.slice(),
}));
if (afterValidBind.recording || !afterValidBind.messages.includes('set-setting:bind-shortcut=quick-open:Ctrl+K')) {
  throw new Error(`Valid rebind should stop recording and post bind-shortcut: ${JSON.stringify(afterValidBind)}`);
}

// Apply custom binding from Rust side and verify layout overflow in desktop & narrow mobile viewports
await page.evaluate(() => {
  window.__messages = [];
  window.__setSettings({
    disableAllShortcuts: false,
    disabledShortcuts: [],
    customShortcuts: { 'quick-open': 'Ctrl+K' },
  });
});

for (const vp of [{ width: 1000, height: 750 }, { width: 390, height: 844 }]) {
  await page.setViewportSize(vp);
  const layoutCheck = await page.evaluate(() => {
    const dialog = document.querySelector('#settings-modal .settings-dialog');
    const body = document.getElementById('settings-body');
    const row = document.querySelector('[data-shortcut-bind="quick-open"]')?.closest('.shortcut-row');
    const bindBtn = document.querySelector('[data-shortcut-bind="quick-open"]');
    const resetBtn = document.querySelector('[data-shortcut-reset="quick-open"]');
    return {
      text: bindBtn?.textContent,
      isCustom: bindBtn?.classList.contains('is-custom'),
      resetVisible: resetBtn ? !resetBtn.hidden : false,
      popOverflow: dialog.scrollWidth > dialog.clientWidth + 1 || body.scrollWidth > body.clientWidth + 1,
      rowOverflow: row.scrollWidth > row.clientWidth + 1,
      popW: `${dialog.scrollWidth}/${dialog.clientWidth} body=${body.scrollWidth}/${body.clientWidth}`,
      rowW: `${row.scrollWidth}/${row.clientWidth}`,
    };
  });
  if (
    layoutCheck.text !== 'Ctrl+K' ||
    !layoutCheck.isCustom ||
    !layoutCheck.resetVisible ||
    layoutCheck.popOverflow ||
    layoutCheck.rowOverflow
  ) {
    throw new Error(`Shortcut custom state or overflow check failed at ${vp.width}x${vp.height}: ${JSON.stringify(layoutCheck)}`);
  }
}

await page.setViewportSize({ width: 1000, height: 750 });
// Close settings popover and test runtime custom Ctrl+K vs unbound Ctrl+T
await page.keyboard.press('Escape');
await page.keyboard.press('Control+t');
const oldKeyBlocked = await page.evaluate(() => getComputedStyle(document.getElementById('quick-open')).display === 'none');
if (!oldKeyBlocked) {
  throw new Error('Old Ctrl+T must not open Quick Open once rebound to Ctrl+K');
}
await page.keyboard.press('Control+k');
const newKeyOpens = await page.evaluate(() => getComputedStyle(document.getElementById('quick-open')).display === 'flex');
if (!newKeyOpens) {
  throw new Error('Custom Ctrl+K should open Quick Open');
}
await page.keyboard.press('Control+k');
const newKeyCloses = await page.evaluate(() => getComputedStyle(document.getElementById('quick-open')).display === 'none');
if (!newKeyCloses) {
  throw new Error('Custom Ctrl+K should toggle Quick Open closed');
}

// Test double-tap Shift recording, conflict rejection, uppercase typing guard, and toggle behavior
await page.click('#btn-settings', { force: true });
await page.click('.settings-tab-btn[data-settings-tab="shortcuts"]', { force: true });
await page.evaluate(() => { window.__messages = []; });
await page.click('[data-shortcut-bind="quick-open"]', { force: true });
await page.keyboard.press('Shift');
await page.keyboard.press('Shift');
const afterDoubleShiftBind = await page.evaluate(() => ({
  recording: document.querySelector('[data-shortcut-bind="quick-open"]')?.classList.contains('recording'),
  messages: window.__messages.slice(),
}));
if (afterDoubleShiftBind.recording || !afterDoubleShiftBind.messages.includes('set-setting:bind-shortcut=quick-open:Shift+Shift')) {
  throw new Error(`Double-tap Shift should bind quick-open to Shift+Shift: ${JSON.stringify(afterDoubleShiftBind)}`);
}

await page.evaluate(() => {
  window.__messages = [];
  window.__setSettings({
    disableAllShortcuts: false,
    disabledShortcuts: [],
    customShortcuts: { 'quick-open': 'Shift+Shift' },
  });
});
const doubleShiftBadge = await page.evaluate(() => ({
  text: document.querySelector('[data-shortcut-bind="quick-open"]')?.textContent,
  isCustom: document.querySelector('[data-shortcut-bind="quick-open"]')?.classList.contains('is-custom'),
}));
if (doubleShiftBadge.text !== 'Shift+Shift' || !doubleShiftBadge.isCustom) {
  throw new Error(`Expected quick-open badge to show Shift+Shift: ${JSON.stringify(doubleShiftBadge)}`);
}

await page.click('[data-shortcut-bind="find"]', { force: true });
await page.keyboard.press('Shift');
await page.keyboard.press('Shift');
const afterDoubleShiftConflict = await page.evaluate(() => ({
  recording: document.querySelector('[data-shortcut-bind="find"]')?.classList.contains('recording'),
  hintError: document.getElementById('shortcut-hint')?.classList.contains('error'),
  hintText: document.getElementById('shortcut-hint')?.textContent,
  bindSent: window.__messages.some((m) => m.startsWith('set-setting:bind-shortcut=')),
}));
if (!afterDoubleShiftConflict.recording || !afterDoubleShiftConflict.hintError || !afterDoubleShiftConflict.hintText.includes('Quick Open') || afterDoubleShiftConflict.bindSent) {
  throw new Error(`Duplicate Shift+Shift should be rejected with conflict hint: ${JSON.stringify(afterDoubleShiftConflict)}`);
}
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');

// Typing uppercase letters with Shift must NEVER trigger double-Shift Quick Open
for (let i = 0; i < 2; i += 1) {
  await page.keyboard.down('Shift');
  await page.keyboard.press('A');
  await page.keyboard.up('Shift');
}
const shiftUpperIgnored = await page.evaluate(() => getComputedStyle(document.getElementById('quick-open')).display === 'none');
if (!shiftUpperIgnored) {
  throw new Error('Typing uppercase Shift+A twice must not trigger Shift+Shift Quick Open');
}

// Double-tap bare Shift opens Quick Open and double-tap again closes it
await page.keyboard.press('Shift');
await page.keyboard.press('Shift');
const doubleShiftOpens = await page.evaluate(() => getComputedStyle(document.getElementById('quick-open')).display === 'flex');
if (!doubleShiftOpens) {
  throw new Error('Double-tap Shift should open Quick Open when bound to Shift+Shift');
}
await page.keyboard.press('Shift');
await page.keyboard.press('Shift');
const doubleShiftCloses = await page.evaluate(() => getComputedStyle(document.getElementById('quick-open')).display === 'none');
if (!doubleShiftCloses) {
  throw new Error('Double-tap Shift again should close Quick Open');
}

// Test single-row reset and Reset All Shortcuts button
await page.click('#btn-settings', { force: true });
await page.click('.settings-tab-btn[data-settings-tab="shortcuts"]', { force: true });
await page.click('[data-shortcut-reset="quick-open"]', { force: true });
await page.click('#btn-reset-shortcuts', { force: true });
const resetMsgs = await page.evaluate(() => window.__messages.slice());
if (!resetMsgs.includes('set-setting:unbind-shortcut=quick-open') || !resetMsgs.includes('set-setting:reset-shortcuts=1')) {
  throw new Error(`Expected unbind-shortcut and reset-shortcuts IPC messages: ${JSON.stringify(resetMsgs)}`);
}

await browser.close();
console.log('All shortcut settings and logging checks passed successfully!');
