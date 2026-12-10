(function(M) {
  var CFG = M.CFG;
  var dom = M.dom;
  var state = M.state;
  var hit = M.hit;
  var icons = M.icons;

  var SIDEBAR_EMPTY = CFG.sidebarEmptyJs;
  var SIDEBAR_OUTLINE_EMPTY = CFG.sidebarOutlineEmptyJs;
  var SIDEBAR_SECTION_TITLES = {
    folder: CFG.sidebarFolderJs,
    recent: CFG.sidebarRecentJs,
    outline: CFG.sidebarOutlineJs
  };

  var outlineScrollRaf = 0;
  var sidebarTooltipTimer = 0;
  var peekOpenTimer = 0;
  var peekCloseTimer = 0;
  var recentContextPath = '';
  var folderContextTarget = null;
  var inputModalSubmitHandler = null;

  function emptyNote(text) {
    var el = document.createElement('div');
    el.className = 'sidebar-empty';
    el.textContent = text;
    return el;
  }

  function renderSidebar() {
    if (!dom.sidebarEl || !dom.sidebarList) return;
    var sections = dom.sidebarEl.querySelectorAll('[data-sidebar-section]');
    for (var s = 0; s < sections.length; s++) {
      sections[s].setAttribute('aria-pressed', sections[s].getAttribute('data-sidebar-section') === state.sidebarSection ? 'true' : 'false');
    }
    if (dom.sidebarTitleEl) {
      dom.sidebarTitleEl.textContent = SIDEBAR_SECTION_TITLES[state.sidebarSection] || '';
    }
    if (dom.sidebarActionsEl) {
      dom.sidebarActionsEl.style.display = state.sidebarSection === 'folder' ? '' : 'none';
    }
    if (dom.sidebarRootBar) {
      dom.sidebarRootBar.style.display = state.sidebarSection === 'folder' && state.sidebarData.root ? 'flex' : 'none';
    }
    if (dom.sidebarRootName) {
      dom.sidebarRootName.textContent = state.sidebarData.rootName || '';
      dom.sidebarRootName.title = state.sidebarData.root || '';
    }
    if (dom.btnSidebarUp) {
      dom.btnSidebarUp.disabled = !state.sidebarData.canGoUp;
    }
    if (dom.sidebarFilterWrap) {
      dom.sidebarFilterWrap.style.display = state.sidebarSection === 'outline' ? 'none' : 'block';
    }
    dom.sidebarList.textContent = '';
    hideSidebarTooltip();
    var hasRecent = state.sidebarSection === 'recent' && (state.sidebarData.recent || []).length > 0;
    if (dom.sidebarFooter) dom.sidebarFooter.style.display = hasRecent ? 'block' : 'none';
    if (state.sidebarSection === 'outline') {
      var preview = dom.previewEl;
      state.outlineHeadings = preview ? Array.prototype.slice.call(preview.querySelectorAll('h1, h2, h3, h4, h5, h6')) : [];
      state.lastOutlineActiveId = '';
      var docBookmarks = Array.isArray(state.docBookmarks) ? state.docBookmarks : [];
      if (docBookmarks.length) {
        var bmSec = document.createElement('div');
        bmSec.className = 'outline-bookmarks';
        var bmHead = document.createElement('div');
        bmHead.className = 'outline-bm-header';
        var bmTitle = document.createElement('span');
        bmTitle.textContent = CFG.sidebarBookmarksJs;
        var bmCount = document.createElement('span');
        bmCount.className = 'outline-bm-count';
        bmCount.textContent = String(docBookmarks.length);
        bmHead.appendChild(bmTitle);
        bmHead.appendChild(bmCount);
        bmSec.appendChild(bmHead);
        for (var b = 0; b < docBookmarks.length; b++) {
          var bm = docBookmarks[b];
          var row = document.createElement('div');
          row.className = 'outline-bm-row';
          var jumpBtn = document.createElement('button');
          jumpBtn.type = 'button';
          jumpBtn.className = 'outline-bm-jump';
          jumpBtn.setAttribute('data-bookmark-jump', bm.id);
          jumpBtn.title = bm.excerpt || '';
          var iconSpan = document.createElement('span');
          iconSpan.className = 'outline-bm-icon';
          iconSpan.innerHTML = icons.remember.replace('width="18" height="18"', 'width="13" height="13"');
          var textSpan = document.createElement('span');
          textSpan.className = 'outline-bm-text';
          textSpan.textContent = bm.excerpt || '';
          jumpBtn.appendChild(iconSpan);
          jumpBtn.appendChild(textSpan);
          var rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'outline-bm-remove';
          rmBtn.setAttribute('data-bookmark-remove', bm.id);
          rmBtn.title = CFG.bookmarkRemoveJs;
          rmBtn.setAttribute('aria-label', CFG.bookmarkRemoveJs);
          rmBtn.textContent = '×';
          row.appendChild(jumpBtn);
          row.appendChild(rmBtn);
          bmSec.appendChild(row);
        }
        dom.sidebarList.appendChild(bmSec);
      }
      if (!state.outlineHeadings.length) {
        if (!docBookmarks.length) dom.sidebarList.appendChild(emptyNote(SIDEBAR_OUTLINE_EMPTY));
        return;
      }
      for (var i = 0; i < state.outlineHeadings.length; i++) {
        var h = state.outlineHeadings[i];
        if (!h.id) h.id = 'heading-' + i;
        var level = parseInt(h.tagName.substring(1), 10) || 1;
        var text = (h.innerText || h.textContent || '').replace(/\s+$/, '');
        var authorActions = h.querySelector('.author-actions');
        if (authorActions) {
          text = text.replace(authorActions.innerText, '').trim();
        }
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sidebar-item outline-item outline-level-' + level;
        btn.setAttribute('data-outline-id', h.id);
        btn.title = text;
        var name = document.createElement('span');
        name.className = 'sidebar-name';
        name.textContent = text;
        btn.appendChild(name);
        dom.sidebarList.appendChild(btn);
      }
      updateOutlineActive();
      return;
    }
    var items = state.sidebarData[state.sidebarSection] || [];
    var filter = state.sidebarFilterQuery.trim().toLowerCase();
    if (filter) {
      items = items.filter(function(item) {
        var nameText = item.name || '';
        var dirText = item.dir || '';
        var hay = (nameText + ' ' + dirText).toLowerCase();
        if (hay.indexOf(filter) >= 0) return true;
        return !!(M.matchesPinyinFilter && M.matchesPinyinFilter(nameText + ' ' + dirText, filter));
      });
    }
    if (!items.length) {
      dom.sidebarList.appendChild(emptyNote(SIDEBAR_EMPTY));
      return;
    }
    items.forEach(function(item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var isFolderSection = state.sidebarSection === 'folder';
      var isDir = isFolderSection && item.kind === 'dir';
      var isTree = isFolderSection && (item.kind === 'dir' || item.kind === 'file');
      btn.className = 'sidebar-item' + (isTree ? ' tree-item' : '') + (item.expanded ? ' expanded' : '') + (item.active ? ' active' : '') + (state.selectedSidebarPath === item.path ? ' selected' : '');
      btn.setAttribute('data-sidebar-path', item.path);
      if (isFolderSection) {
        btn.setAttribute('data-sidebar-kind', isDir ? 'dir' : 'file');
      }
      if (isTree) {
        var depth = filter ? 0 : (item.depth || 0);
        btn.style.paddingLeft = (8 + depth * 14) + 'px';
        var chev = document.createElement('span');
        chev.className = 'tree-chevron' + (isDir ? '' : ' spacer');
        if (isDir) chev.innerHTML = icons.treeChevron;
        var icon = document.createElement('span');
        icon.className = 'tree-icon';
        icon.innerHTML = isDir ? icons.treeFolder : icons.treeFile;
        btn.appendChild(chev);
        btn.appendChild(icon);
      }
      var name = document.createElement('span');
      name.className = 'sidebar-name';
      name.textContent = item.name;
      btn.appendChild(name);
      if (state.sidebarSection === 'recent') {
        var dir = document.createElement('span');
        dir.className = 'sidebar-dir';
        dir.textContent = item.dir;
        btn.appendChild(dir);
      }
      dom.sidebarList.appendChild(btn);
    });
  }
  M.renderSidebar = renderSidebar;

  if (dom.sidebarFilterInput) {
    dom.sidebarFilterInput.addEventListener('input', function() {
      state.sidebarFilterQuery = dom.sidebarFilterInput.value || '';
      renderSidebar();
    });
    dom.sidebarFilterInput.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && dom.sidebarFilterInput.value) {
        e.stopPropagation();
        dom.sidebarFilterInput.value = '';
        state.sidebarFilterQuery = '';
        renderSidebar();
      }
    });
  }

  function updateOutlineActive() {
    if (state.sidebarSection !== 'outline') return;
    if (!state.outlineHeadings.length && dom.previewEl) {
      state.outlineHeadings = Array.prototype.slice.call(dom.previewEl.querySelectorAll('h1, h2, h3, h4, h5, h6'));
    }
    if (!state.outlineHeadings.length) return;
    var activeId = null;
    for (var i = 0; i < state.outlineHeadings.length; i++) {
      var rect = state.outlineHeadings[i].getBoundingClientRect();
      if (rect.top <= M.CONST.OUTLINE_ACTIVE_OFFSET_PX) {
        activeId = state.outlineHeadings[i].id;
      } else {
        break;
      }
    }
    if (!activeId && state.outlineHeadings.length > 0) activeId = state.outlineHeadings[0].id;
    if (activeId === state.lastOutlineActiveId) return;
    state.lastOutlineActiveId = activeId;
    var items = dom.sidebarList.querySelectorAll('.outline-item');
    for (var j = 0; j < items.length; j++) {
      var match = items[j].getAttribute('data-outline-id') === activeId;
      items[j].classList.toggle('active', match);
      if (match && items[j].scrollIntoView) {
        items[j].scrollIntoView({ block: 'nearest' });
      }
    }
  }
  M.updateOutlineActive = updateOutlineActive;

  window.addEventListener('scroll', function() {
    if (state.sidebarSection !== 'outline' || outlineScrollRaf) return;
    outlineScrollRaf = requestAnimationFrame(function() {
      outlineScrollRaf = 0;
      updateOutlineActive();
    });
  }, { passive: true });

  // 侧栏宽度：默认值由 Rust 注入到 --sidebar-width，拖动只改这个 CSS 变量
  var SIDEBAR_MIN_W = 180;
  var SIDEBAR_MAX_W = 560;
  var SIDEBAR_DEFAULT_W = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width')
  );

  function applySidebarWidth(px) {
    var width = Math.round(Number(px));
    if (!isFinite(width)) return;
    width = Math.min(SIDEBAR_MAX_W, Math.max(SIDEBAR_MIN_W, width));
    document.documentElement.style.setProperty('--sidebar-width', width + 'px');
    if (dom.sidebarResizer) dom.sidebarResizer.setAttribute('aria-valuenow', width);
  }
  M.applySidebarWidth = applySidebarWidth;

  function reportSidebarWidth() {
    window.ipc.postMessage(
      'set-setting:sidebar-width=' + Math.round(dom.sidebarEl.getBoundingClientRect().width)
    );
  }

  if (dom.sidebarResizer) {
    dom.sidebarResizer.setAttribute('aria-valuemin', SIDEBAR_MIN_W);
    dom.sidebarResizer.setAttribute('aria-valuemax', SIDEBAR_MAX_W);
    dom.sidebarResizer.addEventListener('mousedown', function(e) {
      if (e.button !== 0) return;
      e.preventDefault();
      dom.sidebarResizer.classList.add('dragging');
      document.body.classList.add('sidebar-resizing');
      function onMove(moveEvent) { applySidebarWidth(moveEvent.clientX); }
      function onUp() {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        dom.sidebarResizer.classList.remove('dragging');
        document.body.classList.remove('sidebar-resizing');
        reportSidebarWidth();
      }
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
    dom.sidebarResizer.addEventListener('keydown', function(e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      var step = e.shiftKey ? 64 : 16;
      var current = dom.sidebarEl.getBoundingClientRect().width;
      applySidebarWidth(current + (e.key === 'ArrowLeft' ? -step : step));
      reportSidebarWidth();
    });
    dom.sidebarResizer.addEventListener('dblclick', function() {
      applySidebarWidth(SIDEBAR_DEFAULT_W);
      reportSidebarWidth();
    });
  }

  window.__setSidebar = function(data) {
    state.sidebarData = data || { root: '', rootName: '', canGoUp: false, folder: [], recent: [] };
    renderSidebar();
  };

  window.__revealSidebarActive = function() {
    var active = dom.sidebarList && dom.sidebarList.querySelector('.sidebar-item.active');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
  };

  if (dom.btnSidebarUp) dom.btnSidebarUp.addEventListener('click', function() { window.ipc.postMessage('sidebar-up'); });
  if (dom.btnSidebarOpenFolder) dom.btnSidebarOpenFolder.addEventListener('click', function() { window.ipc.postMessage('sidebar-open-folder'); });
  if (dom.btnSidebarLocate) dom.btnSidebarLocate.addEventListener('click', function() { window.ipc.postMessage('sidebar-locate-active'); });
  if (dom.btnSidebarCollapse) dom.btnSidebarCollapse.addEventListener('click', function() { window.ipc.postMessage('sidebar-collapse-all'); });
  if (dom.btnSidebarRefresh) dom.btnSidebarRefresh.addEventListener('click', function() { window.ipc.postMessage('sidebar-refresh'); });

  function canPeekSidebar() {
    if (!dom.sidebarEl) return false;
    if (document.body.classList.contains('sidebar-open') || document.body.classList.contains('empty')) return false;
    if (document.body.classList.contains('sidebar-resizing') || document.body.classList.contains('tab-dragging')) return false;
    if (M.isQuickOpenVisible && M.isQuickOpenVisible()) return false;
    if (dom.inputModal && dom.inputModal.style.display !== 'none') return false;
    if (dom.lightbox && dom.lightbox.style.display !== 'none') return false;
    if (dom.updateModal && dom.updateModal.style.display !== 'none') return false;
    return true;
  }

  function clearPeekTimers() {
    if (peekOpenTimer) { clearTimeout(peekOpenTimer); peekOpenTimer = 0; }
    if (peekCloseTimer) { clearTimeout(peekCloseTimer); peekCloseTimer = 0; }
  }

  function openSidebarPeek() {
    if (!canPeekSidebar()) return;
    if (peekCloseTimer) { clearTimeout(peekCloseTimer); peekCloseTimer = 0; }
    if (document.body.classList.contains('sidebar-peeking') || peekOpenTimer) return;
    peekOpenTimer = setTimeout(function() {
      peekOpenTimer = 0;
      if (canPeekSidebar()) document.body.classList.add('sidebar-peeking');
    }, 120);
  }

  function isPeekBusy() {
    if (dom.sidebarFilterInput && document.activeElement === dom.sidebarFilterInput) return true;
    if (dom.folderContextMenu && dom.folderContextMenu.style.display !== 'none') return true;
    if (dom.recentContextMenu && dom.recentContextMenu.style.display !== 'none') return true;
    return false;
  }

  function closeSidebarPeek(immediate) {
    if (peekOpenTimer) { clearTimeout(peekOpenTimer); peekOpenTimer = 0; }
    if (immediate) {
      if (peekCloseTimer) { clearTimeout(peekCloseTimer); peekCloseTimer = 0; }
      document.body.classList.remove('sidebar-peeking');
      return;
    }
    if (!document.body.classList.contains('sidebar-peeking') || peekCloseTimer) return;
    peekCloseTimer = setTimeout(function() {
      peekCloseTimer = 0;
      if (!isPeekBusy()) document.body.classList.remove('sidebar-peeking');
    }, 220);
  }
  M.closeSidebarPeek = closeSidebarPeek;

  if (dom.sidebarPeekEdge) {
    dom.sidebarPeekEdge.addEventListener('mouseenter', openSidebarPeek);
    dom.sidebarPeekEdge.addEventListener('mouseleave', function(e) {
      if (dom.sidebarEl && e.relatedTarget && dom.sidebarEl.contains(e.relatedTarget)) return;
      closeSidebarPeek(false);
    });
  }
  if (dom.sidebarEl) {
    dom.sidebarEl.addEventListener('mouseenter', function() {
      if (peekCloseTimer) { clearTimeout(peekCloseTimer); peekCloseTimer = 0; }
    });
    dom.sidebarEl.addEventListener('mouseleave', function(e) {
      if (!document.body.classList.contains('sidebar-peeking')) return;
      if (dom.sidebarPeekEdge && e.relatedTarget === dom.sidebarPeekEdge) return;
      if (e.relatedTarget && dom.sidebarEl.contains(e.relatedTarget)) return;
      closeSidebarPeek(false);
    });
  }
  if (dom.sidebarFilterInput) {
    dom.sidebarFilterInput.addEventListener('blur', function() {
      if (document.body.classList.contains('sidebar-peeking')) closeSidebarPeek(false);
    });
  }

  function toggleSidebar() {
    var open = !document.body.classList.contains('sidebar-open');
    clearPeekTimers();
    if (open) document.body.classList.remove('sidebar-peeking');
    document.body.classList.toggle('sidebar-open', open);
    window.ipc.postMessage('set-setting:sidebar=' + (open ? '1' : '0'));
  }
  M.toggleSidebar = toggleSidebar;

  if (dom.btnSidebar) dom.btnSidebar.addEventListener('click', toggleSidebar);

  if (dom.sidebarEl) {
    dom.sidebarEl.addEventListener('click', function(e) {
      var section = hit(e, '[data-sidebar-section]');
      if (section) {
        state.sidebarSection = section.getAttribute('data-sidebar-section');
        renderSidebar();
        return;
      }
      var bmJump = hit(e, '[data-bookmark-jump]');
      if (bmJump) {
        if (M.jumpToBookmark) M.jumpToBookmark(bmJump.getAttribute('data-bookmark-jump'));
        return;
      }
      var bmRemove = hit(e, '[data-bookmark-remove]');
      if (bmRemove) {
        e.stopPropagation();
        var bmId = bmRemove.getAttribute('data-bookmark-remove');
        if (bmId && window.ipc) window.ipc.postMessage('remove-bookmark:' + bmId);
        return;
      }
      var outlineItem = hit(e, '[data-outline-id]');
      if (outlineItem) {
        var targetHeading = document.getElementById(outlineItem.getAttribute('data-outline-id'));
        if (targetHeading) {
          var lazy = !!dom.previewEl.querySelector('.mdp-md-chunk');
          targetHeading.scrollIntoView({ behavior: lazy ? 'auto' : 'smooth', block: 'start' });
        }
        return;
      }
      var item = hit(e, '[data-sidebar-path]');
      if (item) {
        var path = item.getAttribute('data-sidebar-path');
        state.selectedSidebarPath = path;
        if (item.getAttribute('data-sidebar-kind') === 'dir') {
          window.ipc.postMessage('sidebar-toggle-dir:' + path);
        } else {
          window.ipc.postMessage('open-doc:' + path);
        }
      }
    });
  }
  renderSidebar();

  function showSidebarTooltip(item) {
    if (!dom.sidebarTooltip) return;
    var margin = M.CONST.OVERLAY_MARGIN_PX;
    var rect = item.getBoundingClientRect();
    dom.sidebarTooltip.textContent = item.getAttribute('data-sidebar-path');
    dom.sidebarTooltip.style.display = 'block';
    var width = dom.sidebarTooltip.offsetWidth || 200;
    var height = dom.sidebarTooltip.offsetHeight || 40;
    var left = Math.min(rect.right + margin, window.innerWidth - width - margin);
    var top = Math.min(rect.top, window.innerHeight - height - margin);
    dom.sidebarTooltip.style.left = Math.max(margin, left) + 'px';
    dom.sidebarTooltip.style.top = Math.max(margin, top) + 'px';
  }

  function hideSidebarTooltip() {
    if (sidebarTooltipTimer) {
      clearTimeout(sidebarTooltipTimer);
      sidebarTooltipTimer = 0;
    }
    if (dom.sidebarTooltip) dom.sidebarTooltip.style.display = 'none';
  }
  M.hideSidebarTooltip = hideSidebarTooltip;

  if (dom.sidebarList) {
    dom.sidebarList.addEventListener('mouseover', function(e) {
      var item = hit(e, '[data-sidebar-path]');
      if (!item) return;
      if (e.relatedTarget && item.contains(e.relatedTarget)) return;
      hideSidebarTooltip();
      sidebarTooltipTimer = setTimeout(function() {
        sidebarTooltipTimer = 0;
        showSidebarTooltip(item);
      }, M.CONST.TOOLTIP_DELAY_MS);
    });
    dom.sidebarList.addEventListener('mouseout', function(e) {
      var item = hit(e, '[data-sidebar-path]');
      if (!item) return;
      if (e.relatedTarget && item.contains(e.relatedTarget)) return;
      hideSidebarTooltip();
    });
    dom.sidebarList.addEventListener('scroll', hideSidebarTooltip, { passive: true });
  }

  function showRecentContextMenu(path, x, y) {
    if (!dom.recentContextMenu) return;
    hideSidebarTooltip();
    if (M.hideTabContextMenu) M.hideTabContextMenu();
    hideFolderContextMenu();
    recentContextPath = path;
    dom.recentContextMenu.style.display = 'block';
    var margin = M.CONST.OVERLAY_MARGIN_PX;
    var menuWidth = dom.recentContextMenu.offsetWidth || 160;
    var menuHeight = dom.recentContextMenu.offsetHeight || 110;
    dom.recentContextMenu.style.left = Math.max(margin, Math.min(x, window.innerWidth - menuWidth - margin)) + 'px';
    dom.recentContextMenu.style.top = Math.max(margin, Math.min(y, window.innerHeight - menuHeight - margin)) + 'px';
  }

  function hideRecentContextMenu() {
    if (dom.recentContextMenu) dom.recentContextMenu.style.display = 'none';
    recentContextPath = '';
  }
  M.hideRecentContextMenu = hideRecentContextMenu;

  function parentDirOf(path) {
    var sep = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
    return sep > 0 ? path.slice(0, sep) : path;
  }

  function baseNameOf(path) {
    var sep = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
    return sep >= 0 ? path.slice(sep + 1) : path;
  }

  function computeRelativePath(root, target) {
    if (!root) return target;
    var normRoot = root.replace(/[\\/]+$/, '');
    var normTarget = target;
    if (normTarget.length > normRoot.length && normTarget.slice(0, normRoot.length).toLowerCase() === normRoot.toLowerCase()) {
      var sep = normTarget.charAt(normRoot.length);
      if (sep === '/' || sep === '\\') {
        return normTarget.slice(normRoot.length + 1).replace(/\\/g, '/');
      }
    }
    return target.replace(/\\/g, '/');
  }

  function isValidEntryName(name) {
    var trimmed = (name || '').trim();
    if (!trimmed || trimmed === '.' || trimmed === '..' || trimmed.slice(-1) === '.') return false;
    return trimmed.indexOf('\0') < 0 && !/[\\/:*?"<>|]/.test(trimmed);
  }

  function hideInputModal() {
    if (dom.inputModal) dom.inputModal.style.display = 'none';
    if (dom.inputModalError) dom.inputModalError.style.display = 'none';
    inputModalSubmitHandler = null;
  }
  M.hideInputModal = hideInputModal;

  function openInputModal(title, initialValue, placeholder, selectStem, onSubmit) {
    if (!dom.inputModal || !dom.inputModalField) return;
    hideFolderContextMenu();
    hideRecentContextMenu();
    if (M.hideTabContextMenu) M.hideTabContextMenu();
    if (dom.inputModalTitle) dom.inputModalTitle.textContent = title || '';
    dom.inputModalField.value = initialValue || '';
    dom.inputModalField.placeholder = placeholder || '';
    if (dom.inputModalError) {
      dom.inputModalError.textContent = '';
      dom.inputModalError.style.display = 'none';
    }
    inputModalSubmitHandler = onSubmit;
    dom.inputModal.style.display = 'flex';
    dom.inputModalField.focus();
    if (selectStem && initialValue) {
      var dot = initialValue.lastIndexOf('.');
      if (dot > 0) dom.inputModalField.setSelectionRange(0, dot);
      else dom.inputModalField.select();
    } else {
      dom.inputModalField.select();
    }
  }

  if (dom.inputModalCancel) dom.inputModalCancel.addEventListener('click', hideInputModal);
  if (dom.inputModalBackdrop) dom.inputModalBackdrop.addEventListener('click', hideInputModal);
  if (dom.inputModalForm) {
    dom.inputModalForm.addEventListener('submit', function(e) {
      e.preventDefault();
      var val = (dom.inputModalField && dom.inputModalField.value ? dom.inputModalField.value : '').trim();
      if (!isValidEntryName(val)) {
        if (dom.inputModalError) {
          dom.inputModalError.textContent = CFG.inputInvalidNameJs || '';
          dom.inputModalError.style.display = 'block';
        }
        if (dom.inputModalField) dom.inputModalField.focus();
        return;
      }
      var cb = inputModalSubmitHandler;
      hideInputModal();
      if (cb) cb(val);
    });
  }

  function startSidebarRename(path, kind) {
    openInputModal(CFG.inputRenameTitleJs, baseNameOf(path), '', kind !== 'dir', function(val) {
      window.ipc.postMessage('sidebar-rename:' + path + '\n' + val);
    });
  }
  M.startSidebarRename = startSidebarRename;

  function showFolderContextMenu(target, x, y) {
    if (!dom.folderContextMenu) return;
    hideSidebarTooltip();
    if (M.hideTabContextMenu) M.hideTabContextMenu();
    hideRecentContextMenu();
    folderContextTarget = target;
    var isRoot = target.kind === 'root';
    ['rename', 'delete', 'copy-rel-path'].forEach(function(act) {
      var btn = dom.folderContextMenu.querySelector('[data-folder-action="' + act + '"]');
      if (btn) btn.disabled = isRoot;
    });
    dom.folderContextMenu.style.display = 'block';
    var margin = M.CONST.OVERLAY_MARGIN_PX;
    var menuWidth = dom.folderContextMenu.offsetWidth || 170;
    var menuHeight = dom.folderContextMenu.offsetHeight || 220;
    dom.folderContextMenu.style.left = Math.max(margin, Math.min(x, window.innerWidth - menuWidth - margin)) + 'px';
    dom.folderContextMenu.style.top = Math.max(margin, Math.min(y, window.innerHeight - menuHeight - margin)) + 'px';
  }

  function hideFolderContextMenu() {
    if (dom.folderContextMenu) dom.folderContextMenu.style.display = 'none';
    folderContextTarget = null;
  }
  M.hideFolderContextMenu = hideFolderContextMenu;

  if (dom.sidebarList) {
    dom.sidebarList.addEventListener('contextmenu', function(e) {
      var item = hit(e, '[data-sidebar-path]');
      if (state.sidebarSection === 'recent') {
        if (!item) return;
        e.preventDefault();
        e.stopPropagation();
        showRecentContextMenu(item.getAttribute('data-sidebar-path'), e.clientX, e.clientY);
        return;
      }
      if (state.sidebarSection === 'folder' && dom.folderContextMenu) {
        var target = item
          ? { path: item.getAttribute('data-sidebar-path'), kind: item.getAttribute('data-sidebar-kind') || 'file' }
          : (state.sidebarData.root ? { path: state.sidebarData.root, kind: 'root' } : null);
        if (!target) return;
        if (item) state.selectedSidebarPath = target.path;
        e.preventDefault();
        e.stopPropagation();
        showFolderContextMenu(target, e.clientX, e.clientY);
      }
    });
  }

  if (dom.folderContextMenu) {
    dom.folderContextMenu.addEventListener('click', function(e) {
      var item = hit(e, '[data-folder-action]');
      if (!item || item.disabled) return;
      var action = item.getAttribute('data-folder-action');
      var target = folderContextTarget;
      hideFolderContextMenu();
      if (!target || !target.path) return;
      var targetDir = (target.kind === 'dir' || target.kind === 'root') ? target.path : parentDirOf(target.path);
      if (action === 'new-file') {
        openInputModal(CFG.inputNewFileTitleJs, '', CFG.inputNewFilePlaceholderJs, false, function(val) {
          window.ipc.postMessage('sidebar-create-file:' + targetDir + '\n' + val);
        });
      } else if (action === 'new-dir') {
        openInputModal(CFG.inputNewDirTitleJs, '', CFG.inputNewDirPlaceholderJs, false, function(val) {
          window.ipc.postMessage('sidebar-create-dir:' + targetDir + '\n' + val);
        });
      } else if (action === 'rename') {
        startSidebarRename(target.path, target.kind);
      } else if (action === 'delete') {
        window.ipc.postMessage('sidebar-delete:' + target.path);
      } else if (action === 'copy-path') {
        M.copyText(target.path);
      } else if (action === 'copy-rel-path') {
        M.copyText(computeRelativePath(state.sidebarData.root, target.path));
      } else if (action === 'reveal') {
        window.ipc.postMessage('reveal-path:' + target.path);
      }
    });
  }

  if (dom.recentContextMenu) {
    dom.recentContextMenu.addEventListener('click', function(e) {
      var item = hit(e, '[data-recent-action]');
      if (!item) return;
      var action = item.getAttribute('data-recent-action');
      var path = recentContextPath;
      hideRecentContextMenu();
      if (!path) return;
      if (action === 'reveal') {
        window.ipc.postMessage('reveal-path:' + path);
      } else if (action === 'copy-path') {
        M.copyText(path);
      } else if (action === 'remove') {
        window.ipc.postMessage('forget-recent:' + path);
      }
    });
  }

  if (dom.sidebarClearRecent) {
    dom.sidebarClearRecent.addEventListener('click', function() {
      window.ipc.postMessage('clear-recent');
    });
  }
})(window.__mdp);
