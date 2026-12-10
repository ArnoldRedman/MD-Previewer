(function(M) {
  var CFG = M.CFG;
  var dom = M.dom;
  var state = M.state;
  var hit = M.hit;

  var L_EMPTY = CFG.quickOpenEmptyJs;
  var TAG_LABELS = {
    tab: CFG.quickOpenTagTabJs,
    folder: CFG.quickOpenTagFolderJs,
    recent: CFG.quickOpenTagRecentJs
  };
  var QUICK_OPEN_LIMIT = 50;

  var allItems = [];
  var filteredItems = [];
  var selectedIndex = 0;
  var lastFocusEl = null;

  function buildLocalItems() {
    var items = [];
    var seen = {};
    var tabs = state.currentTabs || [];
    for (var i = 0; i < tabs.length; i++) {
      var tab = tabs[i];
      if (!tab || !tab.path || seen[tab.path]) continue;
      seen[tab.path] = true;
      items.push({
        kind: 'tab',
        tabId: tab.id,
        name: tab.name || '',
        path: tab.path,
        dir: M.parentFolder(tab.path),
        active: !!tab.active
      });
    }
    var folder = (state.sidebarData && state.sidebarData.folder) || [];
    for (var j = 0; j < folder.length; j++) {
      var entry = folder[j];
      if (!entry || entry.kind === 'dir' || !entry.path || seen[entry.path]) continue;
      seen[entry.path] = true;
      items.push({
        kind: 'folder',
        name: entry.name || '',
        path: entry.path,
        dir: entry.dir || ''
      });
    }
    var recent = (state.sidebarData && state.sidebarData.recent) || [];
    for (var k = 0; k < recent.length; k++) {
      var rec = recent[k];
      if (!rec || !rec.path || seen[rec.path]) continue;
      seen[rec.path] = true;
      items.push({
        kind: 'recent',
        name: rec.name || '',
        path: rec.path,
        dir: rec.dir || ''
      });
    }
    return items;
  }

  function isSubsequence(needle, haystack) {
    var ni = 0;
    for (var hi = 0; hi < haystack.length && ni < needle.length; hi++) {
      if (haystack.charCodeAt(hi) === needle.charCodeAt(ni)) ni++;
    }
    return ni === needle.length;
  }

  function matchScore(item, rawQuery) {
    var q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return 1;
    var name = String(item.name || '').toLowerCase();
    var pathText = String(item.dir || item.path || '').toLowerCase();
    if (name === q) return 5000;
    if (name.indexOf(q) === 0) return 4000 - name.length;
    var subIdx = name.indexOf(q);
    if (subIdx > 0) return 3000 - subIdx * 10 - name.length;
    var namePinyin = M.pinyinMatchScore ? M.pinyinMatchScore(item.name || '', q) : 0;
    if (namePinyin > 0) return namePinyin;
    var dirIdx = pathText.indexOf(q);
    if (dirIdx >= 0) return 2000 - dirIdx;
    var dirPinyin = M.pinyinMatchScore ? M.pinyinMatchScore(item.dir || item.path || '', q) : 0;
    if (dirPinyin > 0) return Math.floor(dirPinyin * 0.55);
    if (isSubsequence(q, name)) return 1000 - name.length;
    return 0;
  }

  function filterItems(query) {
    var scored = [];
    for (var i = 0; i < allItems.length; i++) {
      var score = matchScore(allItems[i], query);
      if (score > 0) scored.push({ item: allItems[i], score: score, order: i });
    }
    scored.sort(function(a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.order - b.order;
    });
    return scored.slice(0, QUICK_OPEN_LIMIT).map(function(entry) { return entry.item; });
  }

  function renderList(keepIndex) {
    if (!dom.quickOpenList) return;
    var query = dom.quickOpenInput ? dom.quickOpenInput.value : '';
    filteredItems = filterItems(query);
    if (keepIndex && filteredItems.length > 0) {
      selectedIndex = Math.max(0, Math.min(selectedIndex, filteredItems.length - 1));
    } else {
      selectedIndex = 0;
    }

    dom.quickOpenList.textContent = '';
    if (!filteredItems.length) {
      var empty = document.createElement('div');
      empty.className = 'quick-open-empty';
      empty.textContent = L_EMPTY;
      dom.quickOpenList.appendChild(empty);
      return;
    }

    var frag = document.createDocumentFragment();
    for (var i = 0; i < filteredItems.length; i++) {
      var item = filteredItems[i];
      var row = document.createElement('button');
      var active = i === selectedIndex;
      row.type = 'button';
      row.className = 'quick-open-item' + (active ? ' active' : '');
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', active ? 'true' : 'false');
      row.setAttribute('data-quick-index', String(i));
      row.title = item.path || '';

      var nameEl = document.createElement('span');
      nameEl.className = 'quick-open-name';
      nameEl.textContent = item.name || item.path;
      row.appendChild(nameEl);

      if (item.dir) {
        var dirEl = document.createElement('span');
        dirEl.className = 'quick-open-dir';
        dirEl.textContent = item.dir;
        row.appendChild(dirEl);
      }

      var tagEl = document.createElement('span');
      var kind = item.kind || 'folder';
      tagEl.className = 'quick-open-tag quick-open-tag-' + kind;
      tagEl.textContent = TAG_LABELS[kind] || kind;
      row.appendChild(tagEl);

      frag.appendChild(row);
    }
    dom.quickOpenList.appendChild(frag);
  }

  function updateActiveRow() {
    if (!dom.quickOpenList) return;
    var rows = dom.quickOpenList.querySelectorAll('.quick-open-item');
    for (var i = 0; i < rows.length; i++) {
      var active = i === selectedIndex;
      rows[i].classList.toggle('active', active);
      rows[i].setAttribute('aria-selected', active ? 'true' : 'false');
      if (active && rows[i].scrollIntoView) rows[i].scrollIntoView({ block: 'nearest' });
    }
  }

  function isQuickOpenVisible() {
    return !!(dom.quickOpen && dom.quickOpen.style.display !== 'none');
  }
  M.isQuickOpenVisible = isQuickOpenVisible;

  function hideQuickOpen() {
    if (!isQuickOpenVisible()) return;
    dom.quickOpen.style.display = 'none';
    if (lastFocusEl && lastFocusEl.focus && document.contains(lastFocusEl)) {
      lastFocusEl.focus();
    }
    lastFocusEl = null;
  }
  M.hideQuickOpen = hideQuickOpen;

  function openSelectedItem(index) {
    var item = filteredItems[index];
    if (!item) return;
    hideQuickOpen();
    if (item.kind === 'tab' && item.tabId) {
      if (M.requestTabAction) M.requestTabAction('activate', item.tabId);
      else if (window.ipc) window.ipc.postMessage('tab-action:activate:' + item.tabId);
    } else if (item.path && window.ipc) {
      window.ipc.postMessage('open-doc:' + item.path);
    }
  }

  function showQuickOpen() {
    if (!dom.quickOpen) return;
    if (M.hideTabSwitcher) M.hideTabSwitcher();
    if (M.closeAllOverlays) M.closeAllOverlays();
    lastFocusEl = document.activeElement;
    allItems = buildLocalItems();
    if (dom.quickOpenInput) dom.quickOpenInput.value = '';
    renderList(false);
    dom.quickOpen.style.display = 'flex';
    if (dom.quickOpenInput) {
      dom.quickOpenInput.focus();
      dom.quickOpenInput.select();
    }
    if (window.ipc) window.ipc.postMessage('quick-open-list');
  }
  M.showQuickOpen = showQuickOpen;

  window.__setQuickOpen = function(items) {
    allItems = Array.isArray(items) ? items : [];
    if (isQuickOpenVisible()) renderList(true);
  };

  if (dom.quickOpenBackdrop) {
    dom.quickOpenBackdrop.addEventListener('click', hideQuickOpen);
  }
  if (dom.quickOpenList) {
    dom.quickOpenList.addEventListener('click', function(e) {
      var row = hit(e, '[data-quick-index]');
      if (!row) return;
      e.preventDefault();
      var idx = Number(row.getAttribute('data-quick-index'));
      if (Number.isFinite(idx)) openSelectedItem(idx);
    });
  }
  if (dom.quickOpenInput) {
    dom.quickOpenInput.addEventListener('input', function() {
      renderList(false);
    });
    dom.quickOpenInput.addEventListener('keydown', function(e) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        if (filteredItems.length) {
          selectedIndex = (selectedIndex + 1) % filteredItems.length;
          updateActiveRow();
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        if (filteredItems.length) {
          selectedIndex = (selectedIndex - 1 + filteredItems.length) % filteredItems.length;
          updateActiveRow();
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        openSelectedItem(selectedIndex);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        hideQuickOpen();
      }
    });
  }
})(window.__mdp);
