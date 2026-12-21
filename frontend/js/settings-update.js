(function(M) {
  var CFG = M.CFG;
  var dom = M.dom;
  var state = M.state;
  var hit = M.hit;

  var DEFAULT_SHORTCUTS = (CFG.defaultShortcuts && typeof CFG.defaultShortcuts === 'object')
    ? CFG.defaultShortcuts
    : {};
  var L_SHORTCUT_HINT = CFG.shortcutBindHintJs;
  var L_SHORTCUT_RECORDING = CFG.shortcutRecordingJs;
  var L_SHORTCUT_NEED_MOD = CFG.shortcutNeedModifierJs;
  var L_SHORTCUT_RESERVED = CFG.shortcutReservedJs;
  var L_SHORTCUT_CONFLICT = CFG.shortcutConflictJs;
  var recordingShortcutId = null;
  var DOUBLE_SHIFT_WINDOW_MS = 450;
  var shiftTapActive = false;
  var lastShiftTapAt = 0;
  var activeSyntheticCombo = '';

  function isShiftKeyEvent(e) {
    return e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight';
  }

  function resetShiftTap() {
    shiftTapActive = false;
    lastShiftTapAt = 0;
  }

  var CODE_TO_KEY = {
    Equal: '=',
    Minus: '-',
    Backslash: '\\',
    Slash: '/',
    BracketLeft: '[',
    BracketRight: ']',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Backquote: '`',
    NumpadAdd: '=',
    NumpadSubtract: '-',
    Space: 'Space',
    Tab: 'Tab',
    Enter: 'Enter',
    NumpadEnter: 'Enter',
    Backspace: 'Backspace',
    Delete: 'Delete',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    ArrowUp: 'ArrowUp',
    ArrowDown: 'ArrowDown',
    ArrowLeft: 'ArrowLeft',
    ArrowRight: 'ArrowRight',
    Escape: 'Escape'
  };

  var NAMED_KEY_ALIASES = {
    ' ': 'Space',
    spacebar: 'Space',
    space: 'Space',
    tab: 'Tab',
    enter: 'Enter',
    'return': 'Enter',
    backspace: 'Backspace',
    'delete': 'Delete',
    del: 'Delete',
    home: 'Home',
    end: 'End',
    pageup: 'PageUp',
    pagedown: 'PageDown',
    arrowup: 'ArrowUp',
    up: 'ArrowUp',
    arrowdown: 'ArrowDown',
    down: 'ArrowDown',
    arrowleft: 'ArrowLeft',
    left: 'ArrowLeft',
    arrowright: 'ArrowRight',
    right: 'ArrowRight',
    escape: 'Escape',
    esc: 'Escape'
  };

  function eventToShortcutKey(e) {
    var key = e.key || '';
    if (
      key === 'Control' || key === 'Shift' || key === 'Alt' || key === 'Meta' ||
      key === 'OS' || key === 'CapsLock' || key === 'NumLock' || key === 'ScrollLock' ||
      key === 'Dead' || key === 'Process' || key === 'Unidentified'
    ) {
      return null;
    }
    // 优先取物理 e.code，避免 Shift 改写字符后把 Ctrl+Shift+1 识别成 !
    var code = e.code || '';
    if (code) {
      if (/^Key[A-Z]$/.test(code)) return code.slice(3);
      if (/^Digit[0-9]$/.test(code)) return code.slice(5);
      if (/^F([1-9]|1[0-2])$/.test(code)) return code;
      if (/^Numpad[0-9]$/.test(code)) return code.slice(6);
      if (Object.prototype.hasOwnProperty.call(CODE_TO_KEY, code)) return CODE_TO_KEY[code];
    }
    if (!key) return null;
    if (/^[a-zA-Z]$/.test(key)) return key.toUpperCase();
    if (/^[0-9]$/.test(key)) return key;
    if (key === '+' || key === '=') return '=';
    if (key.length === 1 && '-\\/[];\',.`'.indexOf(key) >= 0) return key;
    if (/^F([1-9]|1[0-2])$/i.test(key)) return 'F' + key.slice(1);
    var lower = key.toLowerCase();
    return Object.prototype.hasOwnProperty.call(NAMED_KEY_ALIASES, lower)
      ? NAMED_KEY_ALIASES[lower]
      : null;
  }

  function eventToShortcutCombo(e) {
    var mainKey = eventToShortcutKey(e);
    if (!mainKey) return null;
    var parts = [];
    if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    parts.push(mainKey);
    return {
      combo: parts.join('+'),
      mainKey: mainKey,
      hasPrimaryMod: !!(e.ctrlKey || e.metaKey || e.altKey)
    };
  }

  function validateCombo(parsed) {
    if (!parsed) return { ok: false, reason: '' };
    var combo = parsed.combo;
    var isFn = /^F([1-9]|1[0-2])$/.test(parsed.mainKey);
    if (
      parsed.mainKey === 'Escape' ||
      combo === 'Ctrl+Tab' ||
      combo === 'Ctrl+Shift+Tab' ||
      combo === 'F2'
    ) {
      return { ok: false, reason: L_SHORTCUT_RESERVED };
    }
    if (!isFn && !parsed.hasPrimaryMod) {
      return { ok: false, reason: L_SHORTCUT_NEED_MOD };
    }
    return { ok: true, reason: '' };
  }

  function effectiveShortcut(id) {
    if (state.customShortcuts && Object.prototype.hasOwnProperty.call(state.customShortcuts, id)) {
      return state.customShortcuts[id];
    }
    return Object.prototype.hasOwnProperty.call(DEFAULT_SHORTCUTS, id) ? DEFAULT_SHORTCUTS[id] : '';
  }

  function isComboClaimedByOther(otherId, combo) {
    var ids = Object.keys(DEFAULT_SHORTCUTS);
    for (var i = 0; i < ids.length; i++) {
      if (ids[i] !== otherId && effectiveShortcut(ids[i]) === combo) return true;
    }
    return false;
  }

  function settingsRoot() {
    return dom.settingsModal || dom.settingsControl;
  }

  function shortcutDisplayName(id) {
    var root = settingsRoot();
    if (!root) return id;
    var btn = root.querySelector('[data-shortcut-bind="' + id + '"]');
    var row = btn && btn.closest ? btn.closest('.shortcut-row') : null;
    var nameEl = row ? row.querySelector('.shortcut-name') : null;
    return (nameEl && nameEl.textContent) ? nameEl.textContent : id;
  }

  function findShortcutConflict(targetId, combo) {
    var ids = Object.keys(DEFAULT_SHORTCUTS);
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (id !== targetId && effectiveShortcut(id) === combo) {
        return shortcutDisplayName(id);
      }
    }
    return '';
  }

  function matchesShortcut(e, id) {
    var target = effectiveShortcut(id);
    if (!target) return false;
    if (activeSyntheticCombo) return activeSyntheticCombo === target;
    var parsed = eventToShortcutCombo(e);
    if (!parsed) return false;
    if (parsed.combo === target) return true;
    // 主键盘按 Ctrl++ 实为 Ctrl+Shift+=；zoom-in 处于默认键位且未被其他命令占用时一并兼容
    if (
      id === 'zoom-in' &&
      target === 'Ctrl+=' &&
      parsed.combo === 'Ctrl+Shift+=' &&
      !isComboClaimedByOther('zoom-in', 'Ctrl+Shift+=')
    ) {
      return true;
    }
    return false;
  }

  function setShortcutHint(msg, isError) {
    if (!dom.shortcutHint) return;
    dom.shortcutHint.textContent = msg || L_SHORTCUT_HINT;
    dom.shortcutHint.classList.toggle('error', !!isError);
  }

  function syncShortcutBindingsUi() {
    var root = settingsRoot();
    if (!root) return;
    var bindBtns = root.querySelectorAll('[data-shortcut-bind]');
    for (var i = 0; i < bindBtns.length; i++) {
      var btn = bindBtns[i];
      var id = btn.getAttribute('data-shortcut-bind');
      var defCombo = DEFAULT_SHORTCUTS[id] || '';
      var curCombo = effectiveShortcut(id);
      var isCustom = !!curCombo && curCombo !== defCombo;
      var isRecording = recordingShortcutId === id;
      btn.textContent = isRecording ? L_SHORTCUT_RECORDING : curCombo;
      btn.classList.toggle('recording', isRecording);
      btn.classList.toggle('is-custom', !isRecording && isCustom);
      var resetBtn = root.querySelector('[data-shortcut-reset="' + id + '"]');
      if (resetBtn) resetBtn.hidden = !isCustom;
    }
  }

  function cancelShortcutRecording() {
    resetShiftTap();
    if (!recordingShortcutId) return;
    recordingShortcutId = null;
    setShortcutHint(L_SHORTCUT_HINT, false);
    syncShortcutBindingsUi();
  }
  M.cancelShortcutRecording = cancelShortcutRecording;

  function startShortcutRecording(id) {
    resetShiftTap();
    if (state.disableAllShortcuts) return;
    recordingShortcutId = id;
    setShortcutHint(L_SHORTCUT_HINT, false);
    syncShortcutBindingsUi();
  }

  function isSettingsOpen() {
    if (dom.settingsModal) return dom.settingsModal.style.display !== 'none';
    return !!(dom.settingsControl && dom.settingsControl.classList.contains('open'));
  }
  M.isSettingsOpen = isSettingsOpen;

  function applySettingsSearch(rawQuery) {
    if (!dom.settingsBody) return;
    var query = (rawQuery || '').trim().toLowerCase();
    var isSearching = query.length > 0;
    dom.settingsBody.classList.toggle('is-searching', isSearching);
    var panes = dom.settingsBody.querySelectorAll('.settings-tab-content');
    var totalMatched = 0;
    for (var p = 0; p < panes.length; p++) {
      var pane = panes[p];
      var paneId = pane.id;
      if (!isSearching) {
        pane.classList.remove('search-hidden');
        var allHidden = pane.querySelectorAll('.search-hidden');
        for (var h = 0; h < allHidden.length; h++) allHidden[h].classList.remove('search-hidden');
        continue;
      }
      // 插件/市场页有独立搜索逻辑，全局设置搜索聚焦常规、外观、快捷键与更新诊断
      if (paneId === 'settings-tab-plugins' || paneId === 'settings-tab-marketplace') {
        pane.classList.add('search-hidden');
        continue;
      }
      var paneMatched = 0;
      var cards = pane.querySelectorAll('.settings-card');
      for (var c = 0; c < cards.length; c++) {
        var card = cards[c];
        var rows = card.querySelectorAll('.settings-row, .shortcut-row');
        var cardMatched = 0;
        for (var r = 0; r < rows.length; r++) {
          var row = rows[r];
          var hay = (row.textContent || '').toLowerCase();
          var matched = hay.indexOf(query) >= 0;
          row.classList.toggle('search-hidden', !matched);
          if (matched) cardMatched++;
        }
        card.classList.toggle('search-hidden', cardMatched === 0);
        paneMatched += cardMatched;
      }
      pane.classList.toggle('search-hidden', paneMatched === 0);
      totalMatched += paneMatched;
    }
    if (dom.settingsSearchEmpty) {
      dom.settingsSearchEmpty.hidden = !isSearching || totalMatched > 0;
    }
  }

  function switchSettingsTab(targetTab) {
    var root = settingsRoot();
    if (!root || !targetTab) return;
    cancelShortcutRecording();
    if (dom.settingsSearch && dom.settingsSearch.value) {
      dom.settingsSearch.value = '';
      applySettingsSearch('');
    }
    var allTabBtns = root.querySelectorAll('.settings-tab-btn');
    var allContents = root.querySelectorAll('.settings-tab-content');
    for (var t = 0; t < allTabBtns.length; t++) {
      var active = allTabBtns[t].getAttribute('data-settings-tab') === targetTab;
      allTabBtns[t].classList.toggle('active', active);
      allTabBtns[t].setAttribute('aria-selected', active ? 'true' : 'false');
    }
    for (var c = 0; c < allContents.length; c++) {
      allContents[c].classList.toggle('active', allContents[c].id === 'settings-tab-' + targetTab);
    }
    if (dom.settingsBody) dom.settingsBody.scrollTop = 0;
    if (M.onSettingsTabChanged) M.onSettingsTabChanged(targetTab);
  }
  M.switchSettingsTab = switchSettingsTab;

  function openSettingsModal(targetTab) {
    if (dom.exportControl) dom.exportControl.classList.remove('open');
    if (dom.zoomControl) dom.zoomControl.classList.remove('open');
    if (dom.settingsControl) dom.settingsControl.classList.add('open');
    if (dom.settingsModal) dom.settingsModal.style.display = 'flex';
    if (targetTab) switchSettingsTab(targetTab);
    if (M.onSettingsOpened) M.onSettingsOpened();
  }
  M.openSettingsModal = openSettingsModal;

  function closeSettingsModal() {
    cancelShortcutRecording();
    if (dom.settingsSearch && dom.settingsSearch.value) {
      dom.settingsSearch.value = '';
      applySettingsSearch('');
    }
    if (dom.settingsControl) dom.settingsControl.classList.remove('open');
    if (dom.settingsModal) dom.settingsModal.style.display = 'none';
  }
  M.closeSettingsModal = closeSettingsModal;

  if (dom.btnZoom) {
    dom.btnZoom.addEventListener('click', function() {
      if (dom.exportControl) dom.exportControl.classList.remove('open');
      closeSettingsModal();
      if (dom.zoomControl) dom.zoomControl.classList.toggle('open');
    });
  }
  if (dom.btnSettings) {
    dom.btnSettings.addEventListener('click', function() {
      if (isSettingsOpen()) closeSettingsModal();
      else openSettingsModal();
    });
  }
  if (dom.settingsBackdrop) {
    dom.settingsBackdrop.addEventListener('click', closeSettingsModal);
  }
  if (dom.settingsClose) {
    dom.settingsClose.addEventListener('click', closeSettingsModal);
  }
  if (dom.settingsSearch) {
    dom.settingsSearch.addEventListener('input', function() {
      applySettingsSearch(dom.settingsSearch.value);
    });
  }

  // 只上报点击，选中态一律等 Rust 存盘后通过 __setSettings 回显，避免界面和实际配置不一致
  var settingsContainer = settingsRoot();
  if (settingsContainer) {
    settingsContainer.addEventListener('click', function(e) {
      var tabBtn = hit(e, '.settings-tab-btn');
      if (tabBtn) {
        e.preventDefault();
        switchSettingsTab(tabBtn.getAttribute('data-settings-tab'));
        return;
      }
      var bindBtn = hit(e, '[data-shortcut-bind]');
      if (bindBtn) {
        e.preventDefault();
        var bindId = bindBtn.getAttribute('data-shortcut-bind');
        if (recordingShortcutId === bindId) cancelShortcutRecording();
        else startShortcutRecording(bindId);
        return;
      }
      var resetOneBtn = hit(e, '[data-shortcut-reset]');
      if (resetOneBtn) {
        e.preventDefault();
        cancelShortcutRecording();
        var resetId = resetOneBtn.getAttribute('data-shortcut-reset');
        if (window.ipc && resetId) {
          window.ipc.postMessage('set-setting:unbind-shortcut=' + resetId);
        }
        return;
      }
      var shortcutBtn = hit(e, '[data-shortcut-toggle]');
      if (shortcutBtn) {
        e.preventDefault();
        cancelShortcutRecording();
        var scId = shortcutBtn.getAttribute('data-shortcut-toggle');
        var action = shortcutBtn.getAttribute('data-value');
        if (window.ipc) {
          if (action === 'disable') {
            window.ipc.postMessage('set-setting:disable-shortcut=' + scId);
          } else {
            window.ipc.postMessage('set-setting:enable-shortcut=' + scId);
          }
        }
        return;
      }
      var openLogBtn = hit(e, '#btn-open-log');
      if (openLogBtn) {
        e.preventDefault();
        cancelShortcutRecording();
        if (window.ipc) window.ipc.postMessage('open-log');
        return;
      }
      var clearLogBtn = hit(e, '#btn-clear-log');
      if (clearLogBtn) {
        e.preventDefault();
        cancelShortcutRecording();
        if (window.ipc) window.ipc.postMessage('clear-log');
        return;
      }
      var btn = hit(e, '[data-setting]');
      if (!btn) return;
      e.preventDefault();
      cancelShortcutRecording();
      window.ipc.postMessage('set-setting:' + btn.getAttribute('data-setting') + '=' + btn.getAttribute('data-value'));
    });
  }

  window.__setSettings = function(settings) {
    settings = settings || {};
    state.authorMode = !!settings.authorMode;
    if (M.applyAuthorMode) M.applyAuthorMode();
    document.body.classList.toggle('sidebar-open', !!settings.sidebarOpen);
    if (settings.sidebarOpen && M.closeSidebarPeek) M.closeSidebarPeek(true);
    if (M.applySidebarWidth) M.applySidebarWidth(settings.sidebarWidth);
    document.body.classList.toggle('no-wrap', settings.wordWrap === false);
    state.disableAllShortcuts = !!settings.disableAllShortcuts;
    state.disabledShortcuts = Array.isArray(settings.disabledShortcuts) ? settings.disabledShortcuts : [];
    state.customShortcuts = (settings.customShortcuts && typeof settings.customShortcuts === 'object')
      ? settings.customShortcuts
      : {};
    if (state.disableAllShortcuts) cancelShortcutRecording();
    var palette = settings.palette === 'sepia' || settings.palette === 'slate' ? settings.palette : 'default';
    document.documentElement.setAttribute('data-palette', palette);
    var readingWidth = settings.readingWidth === 'narrow' || settings.readingWidth === 'wide' || settings.readingWidth === 'full'
      ? settings.readingWidth
      : 'standard';
    document.documentElement.setAttribute('data-reading-width', readingWidth);
    if (M.invalidateSplitAnchors) M.invalidateSplitAnchors();
    var current = {
      'open-mode': settings.openMode,
      'tab-mode': settings.tabMode,
      'word-wrap': settings.wordWrap === false ? 'off' : 'on',
      'author-mode': settings.authorMode ? 'on' : 'off',
      'theme': settings.theme,
      'palette': palette,
      'reading-width': readingWidth,
      'update-mirror': settings.updateMirror ? 'on' : 'off',
      'disable-all-shortcuts': settings.disableAllShortcuts ? 'on' : 'off'
    };
    state.updateMirror = !!settings.updateMirror;
    var root = settingsRoot();
    if (root) {
      var buttons = root.querySelectorAll('[data-setting]');
      for (var i = 0; i < buttons.length; i++) {
        var btn = buttons[i];
        var selected = current[btn.getAttribute('data-setting')] === btn.getAttribute('data-value');
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      }
      var shortcutsList = document.getElementById('shortcuts-list');
      if (shortcutsList) {
        shortcutsList.classList.toggle('disabled', state.disableAllShortcuts);
      }
      var scButtons = root.querySelectorAll('[data-shortcut-toggle]');
      for (var s = 0; s < scButtons.length; s++) {
        var scBtn = scButtons[s];
        var scId = scBtn.getAttribute('data-shortcut-toggle');
        var val = scBtn.getAttribute('data-value');
        var isDisabled = state.disabledShortcuts.indexOf(scId) >= 0;
        var isSelected = (val === 'disable' && isDisabled) || (val === 'enable' && !isDisabled);
        scBtn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      }
      syncShortcutBindingsUi();
    }
  };

  function dispatchCustomShortcuts(e) {
    if (M.isQuickOpenVisible && M.isQuickOpenVisible()) {
      if (matchesShortcut(e, 'quick-open')) {
        if (!M.isShortcutEnabled('quick-open')) return;
        e.preventDefault();
        if (M.hideQuickOpen) M.hideQuickOpen();
        return true;
      }
      return true;
    }
    if (matchesShortcut(e, 'quick-open')) {
      if (!M.isShortcutEnabled('quick-open')) return;
      e.preventDefault();
      if (M.showQuickOpen) M.showQuickOpen();
      return true;
    }
    if (matchesShortcut(e, 'reopen-tab')) {
      if (!M.isShortcutEnabled('reopen-tab')) return;
      e.preventDefault();
      if (window.ipc) window.ipc.postMessage('reopen-tab');
      return true;
    }
    if (matchesShortcut(e, 'close-tab')) {
      if (!M.isShortcutEnabled('close-tab')) return;
      if (state.activeTabId && M.requestTabAction) {
        e.preventDefault();
        M.requestTabAction('close', state.activeTabId);
      }
      return true;
    }
    if (matchesShortcut(e, 'new-file')) {
      if (!M.isShortcutEnabled('new-file')) return;
      e.preventDefault();
      if (M.newFile) M.newFile();
      return true;
    }
    if (matchesShortcut(e, 'zoom-in')) {
      if (!M.isShortcutEnabled('zoom-in')) return;
      e.preventDefault();
      M.changeZoom(M.CONST.ZOOM_STEP);
      return true;
    }
    if (matchesShortcut(e, 'zoom-out')) {
      if (!M.isShortcutEnabled('zoom-out')) return;
      e.preventDefault();
      M.changeZoom(-M.CONST.ZOOM_STEP);
      return true;
    }
    if (matchesShortcut(e, 'zoom-reset')) {
      if (!M.isShortcutEnabled('zoom-reset')) return;
      e.preventDefault();
      M.applyZoom(100, true);
      return true;
    }
    if (matchesShortcut(e, 'refresh')) {
      if (!M.isShortcutEnabled('refresh')) return;
      e.preventDefault();
      if (!M.inEdit()) window.ipc.postMessage('refresh');
      return true;
    }
    if (matchesShortcut(e, 'open-file')) {
      if (!M.isShortcutEnabled('open-file')) return;
      e.preventDefault();
      if (M.openFile) M.openFile();
      return true;
    }
    if (matchesShortcut(e, 'toggle-sidebar')) {
      if (!M.isShortcutEnabled('toggle-sidebar')) return;
      e.preventDefault();
      var wasOpen = document.body.classList.contains('sidebar-open');
      if (M.toggleSidebar) M.toggleSidebar();
      // 刚展开时把焦点直接放到拖拽条上，正在输入框里打字时不动焦点
      var active = document.activeElement;
      var typing = active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT');
      if (!wasOpen && !typing && dom.sidebarResizer) dom.sidebarResizer.focus();
      return true;
    }
    if (matchesShortcut(e, 'find')) {
      if (!M.isShortcutEnabled('find')) return;
      e.preventDefault();
      if (M.showFind) M.showFind();
      return true;
    }
    if (matchesShortcut(e, 'toggle-edit')) {
      if (!M.isShortcutEnabled('toggle-edit')) return;
      e.preventDefault();
      window.__mdPreviewerToggleEdit();
      return true;
    }
    if (matchesShortcut(e, 'save-as')) {
      if (!M.isShortcutEnabled('save-as')) return;
      e.preventDefault();
      if (M.saveAs) M.saveAs();
      return true;
    }
    if (matchesShortcut(e, 'save')) {
      if (!M.isShortcutEnabled('save')) return;
      if (M.inEdit() && M.save) { e.preventDefault(); M.save(); }
      return true;
    }
    if (matchesShortcut(e, 'print')) {
      if (!M.isShortcutEnabled('print')) return;
      e.preventDefault();
      if (M.inEdit() && M.leaveEdit) {
        M.leaveEdit();
        if (M.reportEditModeChange) M.reportEditModeChange(true);
      }
      setTimeout(function() { window.ipc.postMessage('print'); }, 0);
      return true;
    }
    if (matchesShortcut(e, 'toggle-bookmark')) {
      if (!M.isShortcutEnabled('toggle-bookmark')) return;
      if (M.inEdit() && !document.body.classList.contains('split-view')) return false;
      e.preventDefault();
      if (M.toggleViewportBookmark) M.toggleViewportBookmark();
      return true;
    }
    if (matchesShortcut(e, 'open-settings')) {
      if (!M.isShortcutEnabled('open-settings')) return;
      e.preventDefault();
      if (isSettingsOpen()) closeSettingsModal();
      else openSettingsModal();
      return true;
    }
    if (matchesShortcut(e, 'split-view')) {
      if (!M.isShortcutEnabled('split-view')) return;
      e.preventDefault();
      if (!M.inEdit() && M.enterEdit) {
        M.enterEdit();
        if (M.reportEditModeChange) M.reportEditModeChange(false);
      }
      if (M.toggleSplitView) M.toggleSplitView();
      return true;
    }
    return false;
  }

  function handleDoubleShift(e) {
    if (recordingShortcutId) {
      var conflictName = findShortcutConflict(recordingShortcutId, 'Shift+Shift');
      if (conflictName) {
        setShortcutHint(L_SHORTCUT_CONFLICT + conflictName, true);
        return;
      }
      var targetId = recordingShortcutId;
      cancelShortcutRecording();
      if (window.ipc) {
        window.ipc.postMessage('set-setting:bind-shortcut=' + targetId + ':Shift+Shift');
      }
      return;
    }
    if (M.isTabSwitcherOpen && M.isTabSwitcherOpen()) return;
    activeSyntheticCombo = 'Shift+Shift';
    try {
      dispatchCustomShortcuts(e);
    } finally {
      activeSyntheticCombo = '';
    }
  }

  document.addEventListener('mousedown', resetShiftTap);
  window.addEventListener('blur', resetShiftTap);

  document.addEventListener('keyup', function(e) {
    if (e.isComposing || e.keyCode === 229 || !isShiftKeyEvent(e)) return;
    if (!shiftTapActive) return;
    shiftTapActive = false;
    var now = Date.now();
    if (lastShiftTapAt && (now - lastShiftTapAt) <= DOUBLE_SHIFT_WINDOW_MS) {
      lastShiftTapAt = 0;
      handleDoubleShift(e);
    } else {
      lastShiftTapAt = now;
    }
  });

  // 全局快捷键统一分发
  document.addEventListener('keydown', function(e) {
    if (e.isComposing || e.keyCode === 229) return;
    // 只统计两次独立的纯 Shift 按下-松开，打大写字母、Ctrl+Shift+*、长按 repeat 全部立即重置
    if (isShiftKeyEvent(e)) {
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        shiftTapActive = true;
      } else {
        resetShiftTap();
      }
    } else {
      resetShiftTap();
    }
    if (recordingShortcutId) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelShortcutRecording();
        return;
      }
      var recorded = eventToShortcutCombo(e);
      if (!recorded) return;
      e.preventDefault();
      e.stopPropagation();
      var checked = validateCombo(recorded);
      if (!checked.ok) {
        setShortcutHint(checked.reason, true);
        return;
      }
      var conflictName = findShortcutConflict(recordingShortcutId, recorded.combo);
      if (conflictName) {
        setShortcutHint(L_SHORTCUT_CONFLICT + conflictName, true);
        return;
      }
      var targetId = recordingShortcutId;
      cancelShortcutRecording();
      if (window.ipc) {
        window.ipc.postMessage('set-setting:bind-shortcut=' + targetId + ':' + recorded.combo);
      }
      return;
    }
    // Ctrl+Tab 浮层是模态的：开着的时候只认 Tab / Shift+Tab / Esc，别的键不往下走
    if (M.isTabSwitcherOpen && M.isTabSwitcherOpen()) {
      if (e.key === 'Tab' || e.keyCode === 9) {
        e.preventDefault();
        if (M.stepTabSwitcher) M.stepTabSwitcher(e.shiftKey);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (M.hideTabSwitcher) M.hideTabSwitcher();
        return;
      }
    }
    // 快速打开浮层处于打开状态时，Esc 始终允许关闭它，其余键交给输入框或快捷切换
    if (M.isQuickOpenVisible && M.isQuickOpenVisible()) {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (M.hideQuickOpen) M.hideQuickOpen();
        return;
      }
      dispatchCustomShortcuts(e);
      return;
    }
    if (dispatchCustomShortcuts(e)) return;
    // 只认真正的 Ctrl：macOS 上 Cmd+Tab 是系统切应用，页面拿不到，VS Code 同样只给 Ctrl+Tab
    if (e.ctrlKey && !e.metaKey && (e.key === 'Tab' || e.keyCode === 9)) {
      if (!M.isShortcutEnabled('switch-tab')) return;
      e.preventDefault();
      if (M.isTabSwitcherOpen && M.isTabSwitcherOpen()) M.stepTabSwitcher(e.shiftKey);
      else if (M.showTabSwitcher) M.showTabSwitcher();
      return;
    }
    if (dom.lightbox && dom.lightbox.style.display !== 'none' && M.getLightboxState) {
      var lbState = M.getLightboxState();
      if (e.key === 'ArrowLeft' && lbState.items.length > 1) {
        e.preventDefault();
        M.showLightboxItem(lbState.index - 1);
        return;
      }
      if (e.key === 'ArrowRight' && lbState.items.length > 1) {
        e.preventDefault();
        M.showLightboxItem(lbState.index + 1);
        return;
      }
    }
    if (e.key === 'F2' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      if (dom.inputModal && dom.inputModal.style.display !== 'none') return;
      var activeEl = document.activeElement;
      var inInput = activeEl && (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT');
      if (!inInput && document.body.classList.contains('sidebar-open') && state.sidebarSection === 'folder' && state.selectedSidebarPath && (dom.sidebarEl && (dom.sidebarEl.contains(activeEl) || activeEl === document.body))) {
        var found = (state.sidebarData.folder || []).filter(function(entry) { return entry.path === state.selectedSidebarPath; })[0];
        if (found && M.startSidebarRename) {
          e.preventDefault();
          M.startSidebarRename(found.path, found.kind || 'file');
          return;
        }
      }
    }
    if (e.key === 'Escape') {
      if (!M.isShortcutEnabled('escape')) return;
      if (M.closeAllOverlays()) return;
      if (document.body.classList.contains('finding') && M.hideFind) { M.hideFind(); return; }
      if (M.inEdit() && M.leaveEdit) {
        M.leaveEdit();
        if (M.reportEditModeChange) M.reportEditModeChange(true);
      }
    }
  });

  // -------------------------------------------------------------
  // 自动更新检测与弹窗交互逻辑 (Auto-Update Check & Modal)
  // -------------------------------------------------------------
  var UPDATE_API_URL = 'https://api.github.com/repos/ArnoldRedman/MD-Previewer/releases/latest';
  var UPDATE_MIRROR_PREFIX = 'https://gh-proxy.com/';
  var UPDATE_STORAGE_KEY = 'mdp:update-status';
  var UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
  var UPDATE_ASSET_SUFFIXES = CFG.updateAssetSuffixes || [];
  var CURRENT_VERSION = CFG.cargoVersion;
  var L_CHECKING_UPDATE = CFG.updateStatusCheckingJs;
  var L_LATEST_UPDATE = CFG.updateStatusLatestJs;
  var L_FAILED_UPDATE = CFG.updateStatusFailedJs;
  var L_DOWNLOADING_UPDATE = CFG.updateDownloadingJs;
  var L_INSTALLING_UPDATE = CFG.updateInstallingJs;
  var L_UPDATE_FAILED = CFG.updateFailedJs;
  var L_UPDATE_TEXT = CFG.btnUpdateTextJs;
  var L_CHECK_UPDATE = CFG.btnCheckUpdateJs;

  var activeReleaseData = null;
  var requestedNotesTag = null;

  function parseVersion(v) {
    if (!v || typeof v !== 'string') return null;
    var s = v.trim().replace(/^v/i, '');
    var parts = s.split('.');
    var nums = [];
    for (var i = 0; i < parts.length; i++) {
      var n = parseInt(parts[i], 10);
      if (isNaN(n)) return null;
      nums.push(n);
    }
    return nums;
  }

  function isNewerVersion(candidate, current) {
    var next = parseVersion(candidate);
    var now = parseVersion(current);
    if (!next || !now) return false;
    var len = Math.max(next.length, now.length);
    for (var i = 0; i < len; i++) {
      var a = next[i] || 0;
      var b = now[i] || 0;
      if (a > b) return true;
      if (a < b) return false;
    }
    return false;
  }

  function renderUpdateNotes(release) {
    var tag = release.tag_name || '';
    if (requestedNotesTag !== tag) dom.updateNotesBox.textContent = '';
    requestedNotesTag = tag;
    if (window.ipc) window.ipc.postMessage('render-release-notes:' + (release.body || ''));
  }

  // 去掉渲染结果里的 id：弹窗位于 #preview 之前，重名 id 会让大纲跳转落到弹窗里
  function setUpdateNotes(html) {
    if (!dom.updateNotesBox) return;
    dom.updateNotesBox.innerHTML = html;
    var withIds = dom.updateNotesBox.querySelectorAll('[id]');
    for (var i = 0; i < withIds.length; i++) withIds[i].removeAttribute('id');
  }

  function formatBytes(n) {
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }

  function setUpdateTip(text, failed) {
    if (!dom.updateProgressTip) return;
    dom.updateProgressTip.style.display = 'flex';
    dom.updateProgressTip.textContent = text;
    dom.updateProgressTip.classList.toggle('failed', !!failed);
  }

  function resetUpdateProgress() {
    state.updateDownloading = false;
    if (dom.updateProgress) dom.updateProgress.style.display = 'none';
    if (dom.updateProgressTip) { dom.updateProgressTip.style.display = 'none'; dom.updateProgressTip.classList.remove('failed'); }
    if (dom.btnDoUpdate) dom.btnDoUpdate.disabled = false;
  }

  function setUpdateProgress(downloaded, total) {
    state.updateDownloading = true;
    if (dom.btnDoUpdate) dom.btnDoUpdate.disabled = true;
    if (dom.updateProgress) dom.updateProgress.style.display = 'flex';
    var known = typeof total === 'number' && total > 0;
    var pct = known ? Math.min(100, Math.floor(downloaded * 100 / total)) : 0;
    if (dom.updateProgressFill) {
      dom.updateProgressFill.classList.toggle('indeterminate', !known);
      dom.updateProgressFill.style.width = known ? pct + '%' : '';
    }
    if (dom.updateProgressMeta) {
      dom.updateProgressMeta.textContent = known
        ? formatBytes(downloaded) + ' / ' + formatBytes(total) + ' (' + pct + '%)'
        : formatBytes(downloaded);
    }
    setUpdateTip(L_DOWNLOADING_UPDATE, false);
  }

  function setUpdateInstalling() {
    state.updateDownloading = true;
    if (dom.updateProgressFill) { dom.updateProgressFill.classList.remove('indeterminate'); dom.updateProgressFill.style.width = '100%'; }
    setUpdateTip(L_INSTALLING_UPDATE, false);
  }

  function setUpdateFailed(message) {
    resetUpdateProgress();
    setUpdateTip(L_UPDATE_FAILED + (message || ''), true);
  }

  window.__setUpdateProgress = setUpdateProgress;
  window.__setUpdateInstalling = setUpdateInstalling;
  window.__setUpdateFailed = setUpdateFailed;

  function showUpdateModal(release) {
    if (!release) return;
    activeReleaseData = release;
    if (dom.updateBadge) dom.updateBadge.textContent = release.tag_name || ('v' + CURRENT_VERSION);
    if (dom.updateReleaseName) dom.updateReleaseName.textContent = release.name || '';
    if (dom.updateNotesBox) renderUpdateNotes(release);
    if (!state.updateDownloading) resetUpdateProgress();
    if (dom.updateModal) dom.updateModal.style.display = 'flex';
  }

  function hideUpdateModal() {
    if (dom.updateModal) dom.updateModal.style.display = 'none';
  }
  M.hideUpdateModal = hideUpdateModal;

  function applyDetectedRelease(release) {
    if (!release || !isNewerVersion(release.tag_name, CURRENT_VERSION)) {
      if (dom.btnUpdateAvailable) dom.btnUpdateAvailable.style.display = 'none';
      if (dom.btnCheckUpdate) {
        dom.btnCheckUpdate.textContent = L_CHECK_UPDATE;
        dom.btnCheckUpdate.classList.remove('has-update');
      }
      return false;
    }
    activeReleaseData = release;
    if (dom.btnUpdateAvailable) {
      dom.btnUpdateAvailable.style.display = 'inline-flex';
      var textEl = dom.btnUpdateAvailable.querySelector('.update-text');
      if (textEl) textEl.textContent = release.tag_name;
    }
    if (dom.btnCheckUpdate) {
      dom.btnCheckUpdate.textContent = '🚀 ' + (release.tag_name || '') + ' ' + L_UPDATE_TEXT;
      dom.btnCheckUpdate.classList.add('has-update');
    }
    return true;
  }

  window.__showUpdateModal = showUpdateModal;
  window.__setUpdateNotes = setUpdateNotes;
  window.__applyDetectedRelease = applyDetectedRelease;
  window.__isNewerVersion = isNewerVersion;
  window.__queryLatestRelease = queryLatestRelease;

  function resolveUpdateApiUrl() {
    return state.updateMirror ? UPDATE_MIRROR_PREFIX + UPDATE_API_URL : UPDATE_API_URL;
  }
  window.__resolveUpdateApiUrl = resolveUpdateApiUrl;

  function queryLatestRelease(manual) {
    if (manual && dom.updateStatusMsg) {
      dom.updateStatusMsg.textContent = L_CHECKING_UPDATE;
      dom.updateStatusMsg.style.color = '#1a73e8';
    }

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function() { controller.abort(); }, 8000) : null;
    var opts = {
      cache: 'no-store',
      headers: { 'Accept': 'application/vnd.github+json' }
    };
    if (controller) opts.signal = controller.signal;

    fetch(resolveUpdateApiUrl(), opts)
      .then(function(res) {
        if (!res.ok) throw new Error('status ' + res.status);
        return res.json();
      })
      .then(function(data) {
        if (timer) clearTimeout(timer);
        var isNewer = isNewerVersion(data.tag_name, CURRENT_VERSION);
        try {
          localStorage.setItem(UPDATE_STORAGE_KEY, JSON.stringify({
            checkedAt: Date.now(),
            tag_name: data.tag_name,
            name: data.name,
            body: data.body,
            html_url: data.html_url,
            assets: data.assets
          }));
        } catch (e) {}

        if (isNewer) {
          applyDetectedRelease(data);
          if (manual) {
            if (dom.updateStatusMsg) {
              dom.updateStatusMsg.textContent = data.tag_name;
              dom.updateStatusMsg.style.color = '#1a73e8';
            }
            showUpdateModal(data);
          }
        } else {
          if (dom.btnUpdateAvailable) dom.btnUpdateAvailable.style.display = 'none';
          if (dom.btnCheckUpdate) {
            dom.btnCheckUpdate.textContent = L_CHECK_UPDATE;
            dom.btnCheckUpdate.classList.remove('has-update');
          }
          if (manual && dom.updateStatusMsg) {
            dom.updateStatusMsg.textContent = L_LATEST_UPDATE;
            dom.updateStatusMsg.style.color = '#2e7d32';
          }
        }
      })
      .catch(function() {
        if (timer) clearTimeout(timer);
        if (manual && dom.updateStatusMsg) {
          dom.updateStatusMsg.textContent = L_FAILED_UPDATE;
          dom.updateStatusMsg.style.color = '#c62828';
        }
      });
  }

  if (dom.btnUpdateAvailable) {
    dom.btnUpdateAvailable.addEventListener('click', function(e) {
      e.stopPropagation();
      showUpdateModal(activeReleaseData);
    });
  }
  if (dom.btnCheckUpdate) {
    dom.btnCheckUpdate.addEventListener('click', function(e) {
      e.stopPropagation();
      if (activeReleaseData && isNewerVersion(activeReleaseData.tag_name, CURRENT_VERSION)) {
        showUpdateModal(activeReleaseData);
      } else {
        queryLatestRelease(true);
      }
    });
  }
  if (dom.updateClose) dom.updateClose.addEventListener('click', hideUpdateModal);
  if (dom.updateBackdrop) dom.updateBackdrop.addEventListener('click', hideUpdateModal);
  if (dom.btnDismissUpdate) dom.btnDismissUpdate.addEventListener('click', hideUpdateModal);

  if (dom.btnViewRelease) {
    dom.btnViewRelease.addEventListener('click', function() {
      var url = (activeReleaseData && activeReleaseData.html_url) || 'https://github.com/ArnoldRedman/MD-Previewer/releases';
      window.location.href = url;
    });
  }

  function pickUpdateAsset(release) {
    var assets = (release && release.assets) || [];
    for (var s = 0; s < UPDATE_ASSET_SUFFIXES.length; s++) {
      var suffix = UPDATE_ASSET_SUFFIXES[s];
      if (!suffix) continue;
      for (var i = 0; i < assets.length; i++) {
        var name = assets[i].name || '';
        if (name.length > suffix.length && name.slice(-suffix.length) === suffix) return assets[i];
      }
    }
    return null;
  }
  window.__pickUpdateAsset = pickUpdateAsset;

  if (dom.btnDoUpdate) {
    dom.btnDoUpdate.addEventListener('click', function() {
      if (!activeReleaseData) return;
      var chosenAsset = pickUpdateAsset(activeReleaseData);
      if (chosenAsset && window.ipc) {
        if (state.updateDownloading) return;
        setUpdateProgress(0, null);
        window.ipc.postMessage('self-update:' + chosenAsset.browser_download_url);
      } else {
        window.location.href = (activeReleaseData && activeReleaseData.html_url) || 'https://github.com/ArnoldRedman/MD-Previewer/releases';
      }
    });
  }

  function scheduleUpdateCheck() {
    try {
      var cached = JSON.parse(localStorage.getItem(UPDATE_STORAGE_KEY) || 'null');
      if (cached && cached.tag_name && isNewerVersion(cached.tag_name, CURRENT_VERSION)) {
        applyDetectedRelease(cached);
      }
      var lastChecked = cached && cached.checkedAt ? cached.checkedAt : 0;
      var now = Date.now();
      if (now - lastChecked >= UPDATE_CHECK_INTERVAL_MS) {
        setTimeout(function() { queryLatestRelease(false); }, 2500);
      }
    } catch (e) {
      setTimeout(function() { queryLatestRelease(false); }, 2500);
    }

    setInterval(function() {
      try {
        var cached = JSON.parse(localStorage.getItem(UPDATE_STORAGE_KEY) || 'null');
        var lastChecked = cached && cached.checkedAt ? cached.checkedAt : 0;
        if (Date.now() - lastChecked >= UPDATE_CHECK_INTERVAL_MS) {
          queryLatestRelease(false);
        }
      } catch (e) {}
    }, 60 * 60 * 1000);
  }

  scheduleUpdateCheck();
  if (M.setupCodeBlockCopyButtons) M.setupCodeBlockCopyButtons();

  // Signal Rust after first paint (triggers hljs inject; bench mode exits).
  requestAnimationFrame(function() {
    requestAnimationFrame(function() {
      if (window.ipc) window.ipc.postMessage('ready');
    });
  });
})(window.__mdp);
