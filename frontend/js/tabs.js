(function(M) {
  var CFG = M.CFG;
  var dom = M.dom;
  var state = M.state;
  var hit = M.hit;

  // Ctrl+Tab 的切换顺序：最近用过的标签在前，第一个就是当前标签
  var tabMru = [];
  var tabListCache = [];
  // -1 表示浮层关着；否则是 tabMru 里的下标
  var tabSwitcherIndex = -1;

  function requestTabAction(action, id) {
    if (M.cancelPendingAutosave) M.cancelPendingAutosave();
    if (M.cancelLiveRender) M.cancelLiveRender();
    var message = 'tab-action:' + action + ':' + id;
    if (state.dirty) message += '\n' + dom.ta.value;
    window.ipc.postMessage(message);
  }
  M.requestTabAction = requestTabAction;

  // 拖动状态挂在稳定容器上，标签 DOM 因保存或脏状态重建时不会中断手势
  var tabDragEnabled = false;
  var tabDragCandidate = null;
  var tabTransferLocked = false;
  var suppressTabClickUntil = 0;

  function reportTabBar() {
    if (!tabDragEnabled || !dom.tabsEl || !dom.tabsEl.parentElement) return;
    var rect = dom.tabsEl.parentElement.getBoundingClientRect();
    window.ipc.postMessage('tabbar-rect:' + JSON.stringify({ x: rect.x, y: rect.y, width: rect.width, height: rect.height }));
  }
  M.reportTabBar = reportTabBar;

  window.__enableTabDrag = function() {
    tabDragEnabled = true;
    document.body.classList.add('tab-drag-enabled');
    reportTabBar();
  };

  function lockTabTransfer() {
    tabTransferLocked = true;
    if (M.cancelPendingAutosave) M.cancelPendingAutosave();
    if (M.cancelLiveRender) M.cancelLiveRender();
    dom.ta.readOnly = true;
    document.body.classList.add('tab-transferring');
  }

  window.__endTabTransfer = function() {
    tabTransferLocked = false;
    tabDragCandidate = null;
    dom.ta.readOnly = false;
    document.body.classList.remove('tab-transferring');
    suppressTabClickUntil = performance.now() + 150;
    if (state.dirty && M.scheduleAutosave) M.scheduleAutosave();
    reportTabBar();
  };

  window.__prepareTabReceive = function(token) {
    lockTabTransfer();
    window.ipc.postMessage('tab-receive-ready:' + JSON.stringify({
      token: token, activeId: state.activeTabId, content: state.dirty ? dom.ta.value : null
    }));
  };

  window.__discardTransferredTab = function() { M.setDirty(false); };

  window.__restoreTransferredTab = function(tabState, token, tabId) {
    if (!state.contentInstalled || state.activeTabId !== tabId) return;
    if (tabState) {
      M.applyZoom(tabState.zoom, false);
      state.pendingRestoreProgress = tabState.progress;
      M.restoreScrollProgress(tabState.progress);
      dom.ta.setSelectionRange(tabState.selectionStart, tabState.selectionEnd);
      M.setDirty(tabState.dirty);
      state.autosavePaused = tabState.autosavePaused;
    }
    // 确认正文已经装进页面后，宿主才允许移除源标签
    window.ipc.postMessage('tab-received:' + token);
  };

  if (dom.tabsEl) {
    dom.tabsEl.addEventListener('pointerdown', function(e) {
      if (!tabDragEnabled || tabTransferLocked || e.button !== 0 || e.target.closest('[data-close-tab], [data-unpin-tab]')) return;
      var tab = e.target.closest('[data-tab-id]');
      if (!tab) return;
      tabDragCandidate = { id: Number(tab.getAttribute('data-tab-id')), x: e.clientX, y: e.clientY };
    });
  }

  document.addEventListener('pointermove', function(e) {
    var candidate = tabDragCandidate;
    if (!candidate || tabTransferLocked) return;
    if (!(e.buttons & 1)) { tabDragCandidate = null; return; }
    if (Math.hypot(e.clientX - candidate.x, e.clientY - candidate.y) < 8) return;
    var snapshot = candidate.id === state.activeTabId ? {
      raw: dom.ta.value, dirty: state.dirty, editMode: M.inEdit(), autosavePaused: state.autosavePaused,
      progress: M.currentScrollProgress(), zoom: state.zoomPercent,
      selectionStart: dom.ta.selectionStart, selectionEnd: dom.ta.selectionEnd
    } : null;
    lockTabTransfer();
    window.ipc.postMessage('tab-drag:' + JSON.stringify({ id: candidate.id, snapshot: snapshot }));
  });

  document.addEventListener('pointerup', function() { tabDragCandidate = null; });
  document.addEventListener('dragstart', function(e) {
    if (e.target.closest && e.target.closest('#tabs')) e.preventDefault();
  });

  ['click', 'dblclick', 'contextmenu', 'keydown', 'beforeinput'].forEach(function(type) {
    document.addEventListener(type, function(e) {
      if (!tabTransferLocked && !(type === 'click' && performance.now() < suppressTabClickUntil && e.target.closest('#tabs'))) return;
      if (type === 'keydown' && e.key === 'Escape') window.ipc.postMessage('tab-drag-cancel');
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  });
  window.addEventListener('resize', reportTabBar);

  // MRU 顺序：当前标签第一，然后是之前用过的，关掉的标签立刻摘掉
  function updateTabMru(tabs, activeId) {
    tabListCache = tabs;
    var present = tabs.map(function(tab) { return tab.id; });
    var next = [];
    if (activeId) next.push(activeId);
    tabMru.concat(present).forEach(function(id) {
      if (present.indexOf(id) >= 0 && next.indexOf(id) < 0) next.push(id);
    });
    tabMru = next;
  }

  function tabSwitcherItem(index) {
    var id = tabMru[index];
    for (var i = 0; i < tabListCache.length; i++) {
      if (tabListCache[i].id === id) return tabListCache[i];
    }
    return null;
  }

  function renderTabSwitcher() {
    if (!dom.tabSwitcherList || !dom.tabSwitcher) return;
    dom.tabSwitcherList.textContent = '';
    for (var index = 0; index < tabMru.length; index++) {
      var tab = tabSwitcherItem(index);
      if (!tab) continue;
      var item = document.createElement('div');
      var selected = index === tabSwitcherIndex;
      item.className = 'tab-switcher-item' + (selected ? ' selected' : '');
      item.id = 'tab-switcher-item-' + index;
      item.setAttribute('data-switcher-index', String(index));
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', selected ? 'true' : 'false');
      var name = document.createElement('span');
      name.className = 'tab-switcher-name';
      name.textContent = tab.missing ? tab.name + ' !' : tab.name;
      var path = document.createElement('span');
      path.className = 'tab-switcher-path';
      path.textContent = M.parentFolder(tab.path);
      item.appendChild(name);
      item.appendChild(path);
      if (tab.dirty) {
        var dot = document.createElement('span');
        dot.className = 'tab-switcher-dirty';
        dot.textContent = '•';
        item.appendChild(dot);
      }
      dom.tabSwitcherList.appendChild(item);
    }
    selectTabSwitcher(tabSwitcherIndex);
  }

  // 只改选中态、不重建列表：鼠标划过每一项时会频繁调用
  function selectTabSwitcher(index) {
    tabSwitcherIndex = index;
    if (!dom.tabSwitcherList || !dom.tabSwitcher) return;
    var items = dom.tabSwitcherList.children;
    for (var i = 0; i < items.length; i++) {
      var selected = i === index;
      items[i].classList.toggle('selected', selected);
      items[i].setAttribute('aria-selected', selected ? 'true' : 'false');
      if (selected) items[i].scrollIntoView({ block: 'nearest' });
    }
    dom.tabSwitcher.setAttribute('aria-activedescendant', 'tab-switcher-item-' + index);
  }

  if (dom.tabSwitcherList) {
    dom.tabSwitcherList.addEventListener('mousemove', function(e) {
      if (tabSwitcherIndex < 0 || !e.target.closest) return;
      var item = e.target.closest('[data-switcher-index]');
      if (!item) return;
      var index = Number(item.getAttribute('data-switcher-index'));
      if (index !== tabSwitcherIndex) selectTabSwitcher(index);
    });
    dom.tabSwitcherList.addEventListener('click', function(e) {
      if (!e.target.closest) return;
      var item = e.target.closest('[data-switcher-index]');
      if (!item) return;
      selectTabSwitcher(Number(item.getAttribute('data-switcher-index')));
      commitTabSwitcher();
    });
  }

  function showTabSwitcher() {
    // 只有一个标签时没有可切的目标，浮层不出现
    if (!dom.tabSwitcher || tabMru.length < 2) return false;
    // 默认选“上次看的那个”，所以按一下再松开就是回上一个文件
    tabSwitcherIndex = 1;
    dom.tabSwitcher.style.display = 'block';
    dom.tabSwitcher.setAttribute('aria-hidden', 'false');
    renderTabSwitcher();
    return true;
  }
  M.showTabSwitcher = showTabSwitcher;

  function hideTabSwitcher() {
    if (tabSwitcherIndex < 0 || !dom.tabSwitcher) return;
    tabSwitcherIndex = -1;
    dom.tabSwitcher.style.display = 'none';
    dom.tabSwitcher.setAttribute('aria-hidden', 'true');
  }
  M.hideTabSwitcher = hideTabSwitcher;

  function stepTabSwitcher(backwards) {
    if (tabSwitcherIndex < 0) return showTabSwitcher();
    var count = tabMru.length;
    selectTabSwitcher((tabSwitcherIndex + (backwards ? -1 : 1) + count) % count);
    return true;
  }
  M.stepTabSwitcher = stepTabSwitcher;

  // 松开 Ctrl 才切；Escape 或点到别处就放弃
  function commitTabSwitcher() {
    if (tabSwitcherIndex < 0) return;
    var target = tabSwitcherItem(tabSwitcherIndex);
    hideTabSwitcher();
    if (!target || target.id === state.activeTabId) return;
    if (!M.isShortcutEnabled('switch-tab')) return;
    requestTabAction('activate', target.id);
  }
  M.commitTabSwitcher = commitTabSwitcher;
  M.isTabSwitcherOpen = function() { return tabSwitcherIndex >= 0; };

  document.addEventListener('keyup', function(e) {
    if (e.key === 'Control' || e.key === 'Meta') commitTabSwitcher();
  });
  document.addEventListener('mousedown', function(e) {
    // 只装了部分 DOM 的测试页没有浮层，这里必须容忍它不存在
    if (dom.tabSwitcher && dom.tabSwitcher.contains(e.target)) return;
    hideTabSwitcher();
  }, true);
  window.addEventListener('blur', hideTabSwitcher);

  var contextMenuTabId = null;
  var contextMenuTabPath = '';

  function showTabContextMenu(id, path, x, y) {
    if (!dom.tabContextMenu) return;
    if (M.hideRecentContextMenu) M.hideRecentContextMenu();
    if (M.hideFolderContextMenu) M.hideFolderContextMenu();
    contextMenuTabId = id;
    contextMenuTabPath = path || '';
    var tabIndex = -1;
    var tabObj = null;
    for (var i = 0; i < state.currentTabs.length; i++) {
      if (String(state.currentTabs[i].id) === String(id)) {
        tabIndex = i;
        tabObj = state.currentTabs[i];
        break;
      }
    }
    var pinBtn = dom.tabContextMenu.querySelector('[data-tab-action="toggle-pin"]');
    if (pinBtn) {
      pinBtn.textContent = (tabObj && tabObj.pinned) ? (CFG.tabUnpinJs || 'Unpin Tab') : (CFG.tabPinJs || 'Pin Tab');
    }
    var closeOthersBtn = dom.tabContextMenu.querySelector('[data-tab-action="close-others"]');
    if (closeOthersBtn) {
      closeOthersBtn.disabled = !state.currentTabs.some(function(t) { return String(t.id) !== String(id) && !t.pinned; });
    }
    var closeLeftBtn = dom.tabContextMenu.querySelector('[data-tab-action="close-left"]');
    if (closeLeftBtn) {
      closeLeftBtn.disabled = tabIndex <= 0 || !state.currentTabs.slice(0, tabIndex).some(function(t) { return !t.pinned; });
    }
    var closeRightBtn = dom.tabContextMenu.querySelector('[data-tab-action="close-right"]');
    if (closeRightBtn) {
      closeRightBtn.disabled = tabIndex < 0 || !state.currentTabs.slice(tabIndex + 1).some(function(t) { return !t.pinned; });
    }
    var closeAllBtn = dom.tabContextMenu.querySelector('[data-tab-action="close-all"]');
    if (closeAllBtn) {
      closeAllBtn.disabled = !state.currentTabs.some(function(t) { return !t.pinned; });
    }
    dom.tabContextMenu.style.display = 'block';
    var margin = M.CONST.OVERLAY_MARGIN_PX;
    var menuWidth = dom.tabContextMenu.offsetWidth || 160;
    var menuHeight = dom.tabContextMenu.offsetHeight || 130;
    var posX = Math.min(x, window.innerWidth - menuWidth - margin);
    var posY = Math.min(y, window.innerHeight - menuHeight - margin);
    dom.tabContextMenu.style.left = Math.max(margin, posX) + 'px';
    dom.tabContextMenu.style.top = Math.max(margin, posY) + 'px';
  }

  function hideTabContextMenu() {
    if (dom.tabContextMenu) dom.tabContextMenu.style.display = 'none';
    contextMenuTabId = null;
    contextMenuTabPath = '';
  }
  M.hideTabContextMenu = hideTabContextMenu;

  if (dom.tabsEl) {
    dom.tabsEl.addEventListener('contextmenu', function(e) {
      var tab = hit(e, '[data-tab-id]');
      if (!tab) return;
      e.preventDefault();
      e.stopPropagation();
      showTabContextMenu(tab.getAttribute('data-tab-id'), tab.title, e.clientX, e.clientY);
    });
    dom.tabsEl.addEventListener('auxclick', function(e) {
      if (e.button === 1) {
        var tab = hit(e, '[data-tab-id]');
        if (tab) {
          e.preventDefault();
          e.stopPropagation();
          requestTabAction('close', tab.getAttribute('data-tab-id'));
        }
      }
    });
    // 标签放不下时横向滚动；鼠标的纵向滚轮在标签栏上也转成横向（滚动条本身是隐藏的）
    dom.tabsEl.addEventListener('wheel', function(e) {
      if (dom.tabsEl.scrollWidth <= dom.tabsEl.clientWidth) return;
      var delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!delta) return;
      e.preventDefault();
      dom.tabsEl.scrollLeft += delta;
    }, { passive: false });
    dom.tabsEl.addEventListener('keydown', function(e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var tab = hit(e, '[data-tab-id]');
      if (!tab) return;
      e.preventDefault();
      requestTabAction('activate', tab.getAttribute('data-tab-id'));
    });
  }

  if (dom.tabContextMenu) {
    dom.tabContextMenu.addEventListener('click', function(e) {
      var item = hit(e, '[data-tab-action]');
      if (!item || item.disabled) return;
      var action = item.getAttribute('data-tab-action');
      var id = contextMenuTabId;
      var path = contextMenuTabPath;
      hideTabContextMenu();
      if (!id) return;
      if (action === 'toggle-pin') {
        requestTabAction('toggle-pin', id);
      } else if (action === 'close') {
        requestTabAction('close', id);
      } else if (action === 'close-others') {
        requestTabAction('close-others', id);
      } else if (action === 'close-left') {
        requestTabAction('close-left', id);
      } else if (action === 'close-right') {
        requestTabAction('close-right', id);
      } else if (action === 'close-all') {
        requestTabAction('close-all', id);
      } else if (action === 'copy-path') {
        if (path) M.copyText(path);
      } else if (action === 'reveal') {
        window.ipc.postMessage('reveal-tab:' + id);
      }
    });
  }

  window.__setTabs = function(tabs) {
    tabs = Array.isArray(tabs) ? tabs : [];
    state.currentTabs = tabs;
    // 清空标签会把 scrollLeft 夹到 0，重建完再放回去
    var keptScrollLeft = dom.tabsEl.scrollLeft;
    var previousActiveId = state.activeTabId;
    dom.tabsEl.textContent = '';
    state.activeTabId = 0;
    document.body.classList.toggle('has-tabs', tabs.length > 0);
    var mruActive = 0;
    for (var m = 0; m < tabs.length; m++) {
      if (tabs[m].active) mruActive = tabs[m].id;
    }
    updateTabMru(tabs, mruActive);
    var revealActive = mruActive !== 0 && mruActive !== previousActiveId;
    tabs.forEach(function(tab) {
      var item = document.createElement('div');
      item.className = 'tab' + (tab.active ? ' active' : '') + (tab.missing ? ' missing' : '') + (tab.dirty ? ' dirty' : '') + (tab.pinned ? ' pinned' : '');
      item.setAttribute('data-tab-id', tab.id);
      item.setAttribute('role', 'button');
      item.setAttribute('tabindex', '0');
      item.title = tab.path;
      if (tab.active) state.activeTabId = tab.id;
      var status = document.createElement('span');
      status.className = 'tab-status';
      status.textContent = tab.missing ? '!' : '';
      var name = document.createElement('span');
      name.className = 'tab-name';
      name.textContent = tab.name;
      item.appendChild(status);
      item.appendChild(name);
      if (tab.pinned) {
        var pinBtn = document.createElement('button');
        pinBtn.className = 'tab-pin';
        pinBtn.type = 'button';
        pinBtn.setAttribute('data-unpin-tab', tab.id);
        pinBtn.title = CFG.tabUnpinJs || 'Unpin Tab';
        pinBtn.setAttribute('aria-label', (CFG.tabUnpinJs || 'Unpin Tab') + ' ' + tab.name);
        pinBtn.innerHTML = M.icons.tabPin;
        item.appendChild(pinBtn);
      } else {
        var close = document.createElement('button');
        close.className = 'tab-close';
        close.type = 'button';
        close.setAttribute('data-close-tab', tab.id);
        close.setAttribute('aria-label', 'Close ' + tab.name);
        close.textContent = '×';
        item.appendChild(close);
      }
      dom.tabsEl.appendChild(item);
      if (revealActive && tab.active) requestAnimationFrame(function() { item.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
    });
    dom.tabsEl.scrollLeft = keptScrollLeft;
    reportTabBar();
  };
})(window.__mdp);
