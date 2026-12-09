(function(M) {
  var CFG = M.CFG;
  var dom = M.dom;
  var state = M.state;
  var hit = M.hit;

  if (dom.btnZoom) {
    dom.btnZoom.addEventListener('click', function() {
      if (dom.settingsControl) dom.settingsControl.classList.remove('open');
      if (dom.zoomControl) dom.zoomControl.classList.toggle('open');
    });
  }
  if (dom.btnSettings) {
    dom.btnSettings.addEventListener('click', function() {
      if (dom.zoomControl) dom.zoomControl.classList.remove('open');
      if (dom.settingsControl) dom.settingsControl.classList.toggle('open');
    });
  }

  // 只上报点击，选中态一律等 Rust 存盘后通过 __setSettings 回显，避免界面和实际配置不一致
  if (dom.settingsControl) {
    dom.settingsControl.addEventListener('click', function(e) {
      var tabBtn = hit(e, '.settings-tab-btn');
      if (tabBtn) {
        e.preventDefault();
        var targetTab = tabBtn.getAttribute('data-settings-tab');
        var allTabBtns = dom.settingsControl.querySelectorAll('.settings-tab-btn');
        var allContents = dom.settingsControl.querySelectorAll('.settings-tab-content');
        for (var t = 0; t < allTabBtns.length; t++) {
          allTabBtns[t].classList.toggle('active', allTabBtns[t].getAttribute('data-settings-tab') === targetTab);
        }
        for (var c = 0; c < allContents.length; c++) {
          allContents[c].classList.toggle('active', allContents[c].id === 'settings-tab-' + targetTab);
        }
        return;
      }
      var shortcutBtn = hit(e, '[data-shortcut-toggle]');
      if (shortcutBtn) {
        e.preventDefault();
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
        if (window.ipc) window.ipc.postMessage('open-log');
        return;
      }
      var clearLogBtn = hit(e, '#btn-clear-log');
      if (clearLogBtn) {
        e.preventDefault();
        if (window.ipc) window.ipc.postMessage('clear-log');
        return;
      }
      var btn = hit(e, '[data-setting]');
      if (!btn) return;
      e.preventDefault();
      window.ipc.postMessage('set-setting:' + btn.getAttribute('data-setting') + '=' + btn.getAttribute('data-value'));
    });
  }

  window.__setSettings = function(settings) {
    settings = settings || {};
    state.authorMode = !!settings.authorMode;
    if (M.applyAuthorMode) M.applyAuthorMode();
    document.body.classList.toggle('sidebar-open', !!settings.sidebarOpen);
    if (M.applySidebarWidth) M.applySidebarWidth(settings.sidebarWidth);
    document.body.classList.toggle('no-wrap', settings.wordWrap === false);
    state.disableAllShortcuts = !!settings.disableAllShortcuts;
    state.disabledShortcuts = Array.isArray(settings.disabledShortcuts) ? settings.disabledShortcuts : [];
    var palette = settings.palette === 'sepia' || settings.palette === 'slate' ? settings.palette : 'default';
    document.documentElement.setAttribute('data-palette', palette);
    var current = {
      'open-mode': settings.openMode,
      'tab-mode': settings.tabMode,
      'word-wrap': settings.wordWrap === false ? 'off' : 'on',
      'author-mode': settings.authorMode ? 'on' : 'off',
      'theme': settings.theme,
      'palette': palette,
      'update-mirror': settings.updateMirror ? 'on' : 'off',
      'disable-all-shortcuts': settings.disableAllShortcuts ? 'on' : 'off'
    };
    state.updateMirror = !!settings.updateMirror;
    if (dom.settingsControl) {
      var buttons = dom.settingsControl.querySelectorAll('[data-setting]');
      for (var i = 0; i < buttons.length; i++) {
        var btn = buttons[i];
        var selected = current[btn.getAttribute('data-setting')] === btn.getAttribute('data-value');
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      }
      var shortcutsList = document.getElementById('shortcuts-list');
      if (shortcutsList) {
        shortcutsList.classList.toggle('disabled', state.disableAllShortcuts);
      }
      var scButtons = dom.settingsControl.querySelectorAll('[data-shortcut-toggle]');
      for (var s = 0; s < scButtons.length; s++) {
        var scBtn = scButtons[s];
        var scId = scBtn.getAttribute('data-shortcut-toggle');
        var val = scBtn.getAttribute('data-value');
        var isDisabled = state.disabledShortcuts.indexOf(scId) >= 0;
        var isSelected = (val === 'disable' && isDisabled) || (val === 'enable' && !isDisabled);
        scBtn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      }
    }
  };

  // 全局快捷键统一分发
  document.addEventListener('keydown', function(e) {
    if (e.isComposing || e.keyCode === 229) return;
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
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (e.key === 'k' || e.key === 'K')) {
        if (!M.isShortcutEnabled('quick-open')) return;
        e.preventDefault();
        if (M.hideQuickOpen) M.hideQuickOpen();
        return;
      }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (e.key === 'k' || e.key === 'K')) {
      if (!M.isShortcutEnabled('quick-open')) return;
      e.preventDefault();
      if (M.showQuickOpen) M.showQuickOpen();
      return;
    }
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
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 't' || e.key === 'T')) {
      if (!M.isShortcutEnabled('reopen-tab')) return;
      e.preventDefault();
      if (window.ipc) window.ipc.postMessage('reopen-tab');
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'w' || e.key === 'W')) {
      if (!M.isShortcutEnabled('close-tab')) return;
      if (state.activeTabId && M.requestTabAction) {
        e.preventDefault();
        M.requestTabAction('close', state.activeTabId);
      }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'n' || e.key === 'N')) {
      if (!M.isShortcutEnabled('new-file')) return;
      e.preventDefault();
      if (M.newFile) M.newFile();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd')) {
      if (!M.isShortcutEnabled('zoom-in')) return;
      e.preventDefault();
      M.changeZoom(M.CONST.ZOOM_STEP);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === '-' || e.code === 'NumpadSubtract')) {
      if (!M.isShortcutEnabled('zoom-out')) return;
      e.preventDefault();
      M.changeZoom(-M.CONST.ZOOM_STEP);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === '0' || e.code === 'Numpad0')) {
      if (!M.isShortcutEnabled('zoom-reset')) return;
      e.preventDefault();
      M.applyZoom(100, true);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'r' || e.key === 'R')) {
      if (!M.isShortcutEnabled('refresh')) return;
      e.preventDefault();
      if (!M.inEdit()) window.ipc.postMessage('refresh');
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'o' || e.key === 'O')) {
      if (!M.isShortcutEnabled('open-file')) return;
      e.preventDefault();
      if (M.openFile) M.openFile();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'b' || e.key === 'B')) {
      if (!M.isShortcutEnabled('toggle-sidebar')) return;
      e.preventDefault();
      var wasOpen = document.body.classList.contains('sidebar-open');
      if (M.toggleSidebar) M.toggleSidebar();
      // 刚展开时把焦点直接放到拖拽条上，正在输入框里打字时不动焦点
      var active = document.activeElement;
      var typing = active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT');
      if (!wasOpen && !typing && dom.sidebarResizer) dom.sidebarResizer.focus();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'f' || e.key === 'F')) {
      if (!M.isShortcutEnabled('find')) return;
      e.preventDefault();
      if (M.showFind) M.showFind();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'e' || e.key === 'E')) {
      if (!M.isShortcutEnabled('toggle-edit')) return;
      e.preventDefault();
      window.__mdPreviewerToggleEdit();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 's' || e.key === 'S')) {
      if (!M.isShortcutEnabled('save-as')) return;
      e.preventDefault();
      if (M.saveAs) M.saveAs();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 's' || e.key === 'S')) {
      if (!M.isShortcutEnabled('save')) return;
      if (M.inEdit() && M.save) { e.preventDefault(); M.save(); }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'p' || e.key === 'P')) {
      if (!M.isShortcutEnabled('print')) return;
      e.preventDefault();
      if (M.inEdit() && M.leaveEdit) {
        M.leaveEdit();
        if (M.reportEditModeChange) M.reportEditModeChange(true);
      }
      setTimeout(function() { window.ipc.postMessage('print'); }, 0);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === '\\' || e.code === 'Backslash')) {
      if (!M.isShortcutEnabled('split-view')) return;
      e.preventDefault();
      if (!M.inEdit() && M.enterEdit) {
        M.enterEdit();
        if (M.reportEditModeChange) M.reportEditModeChange(false);
      }
      if (M.toggleSplitView) M.toggleSplitView();
      return;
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
