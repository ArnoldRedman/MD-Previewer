(function(M) {
  var CFG = M.CFG;
  var dom = M.dom;
  var state = M.state;
  var hit = M.hit;

  var L_COPY = CFG.codeCopyJs;
  var L_COPIED = CFG.codeCopiedJs;

  // 作者模式：章节标题行、去序号标题和正文一键复制
  var authorDoc = { titleLine: '', title: '' };
  state.authorMode = false;
  var AUTHOR_LABELS = {
    'title-line': CFG.copyTitleLineJs,
    'title': CFG.copyTitleJs,
    'body': CFG.copyBodyJs
  };
  var AUTHOR_COPIED = CFG.copiedJs;

  function authorButton(kind) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'author-copy';
    btn.setAttribute('data-author-copy', kind);
    btn.textContent = AUTHOR_LABELS[kind];
    return btn;
  }

  // 大文档的顶层块被包在 .mdp-md-chunk 里，取正文时要拆开当成平的
  function topLevelBlocks(preview) {
    var blocks = [];
    for (var i = 0; i < preview.children.length; i++) {
      var node = preview.children[i];
      if (node.classList && node.classList.contains('mdp-md-chunk')) {
        for (var j = 0; j < node.children.length; j++) blocks.push(node.children[j]);
        continue;
      }
      blocks.push(node);
    }
    return blocks;
  }

  function authorBodyText() {
    var preview = dom.previewEl;
    if (!preview) return '';
    var heading = preview.querySelector('h1, h2, h3, h4, h5, h6');
    var reached = !heading;
    var blocks = [];
    var nodes = topLevelBlocks(preview);
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (!reached) {
        if (node === heading) reached = true;
        continue;
      }
      if (node.classList && node.classList.contains('author-body-actions')) continue;
      var text = (node.innerText || node.textContent || '').replace(/\s+$/, '');
      if (text) blocks.push(text);
    }
    return blocks.join('\n\n');
  }

  function applyAuthorMode() {
    var preview = dom.previewEl;
    if (!preview) return;
    var stale = preview.querySelectorAll('.author-actions, .author-body-actions');
    for (var i = 0; i < stale.length; i++) {
      stale[i].parentNode.removeChild(stale[i]);
    }
    if (!state.authorMode) return;
    var heading = preview.querySelector('h1, h2, h3, h4, h5, h6');
    if (heading && authorDoc.titleLine) {
      var actions = document.createElement('span');
      actions.className = 'author-actions';
      actions.appendChild(authorButton('title-line'));
      actions.appendChild(authorButton('title'));
      heading.appendChild(actions);
    }
    if (!authorBodyText()) return;
    var bodyActions = document.createElement('div');
    bodyActions.className = 'author-body-actions';
    bodyActions.appendChild(authorButton('body'));
    if (heading) heading.parentNode.insertBefore(bodyActions, heading.nextSibling);
    else preview.insertBefore(bodyActions, preview.firstChild);
  }
  M.applyAuthorMode = applyAuthorMode;
  window.__applyAuthorMode = applyAuthorMode;

  window.__setAuthorDoc = function(doc) {
    authorDoc = doc || { titleLine: '', title: '' };
    applyAuthorMode();
  };

  function flashCopied(btn) {
    var original = btn.textContent;
    btn.textContent = AUTHOR_COPIED;
    btn.classList.add('done');
    setTimeout(function() {
      btn.textContent = original;
      btn.classList.remove('done');
    }, M.CONST.AUTHOR_FLASH_MS);
  }

  document.addEventListener('click', function(e) {
    var btn = hit(e, '.author-actions [data-author-copy], .author-body-actions [data-author-copy]');
    if (!btn) return;
    e.preventDefault();
    var kind = btn.getAttribute('data-author-copy');
    var text = kind === 'title-line' ? authorDoc.titleLine : (kind === 'title' ? authorDoc.title : authorBodyText());
    if (!text) return;
    M.copyText(text, function() { flashCopied(btn); });
  });

  function setupStructuredPreview() {
    if (!dom.previewEl) return;
    var fmTitle = dom.previewEl.querySelector('[data-fm-title]');
    if (fmTitle && CFG.fmPropertiesJs) fmTitle.textContent = CFG.fmPropertiesJs;
    var jsonLabels = {
      tree: CFG.jsonViewTreeJs,
      raw: CFG.jsonViewRawJs,
      expand: CFG.jsonExpandAllJs,
      collapse: CFG.jsonCollapseAllJs
    };
    var jsonBtns = dom.previewEl.querySelectorAll('[data-json-action]');
    for (var i = 0; i < jsonBtns.length; i++) {
      var label = jsonLabels[jsonBtns[i].getAttribute('data-json-action')];
      if (label) jsonBtns[i].textContent = label;
    }
    var csvLabels = {
      table: CFG.csvViewTableJs,
      raw: CFG.jsonViewRawJs
    };
    var csvBtns = dom.previewEl.querySelectorAll('[data-csv-action]');
    for (var c = 0; c < csvBtns.length; c++) {
      var csvLabel = csvLabels[csvBtns[c].getAttribute('data-csv-action')];
      if (csvLabel) csvBtns[c].textContent = csvLabel;
    }
  }
  M.setupStructuredPreview = setupStructuredPreview;

  function setupCodeBlockCopyButtons() {
    var preview = dom.previewEl;
    if (!preview) return;
    var pres = preview.querySelectorAll('pre');
    for (var i = 0; i < pres.length; i++) {
      var pre = pres[i];
      if (pre.classList && (pre.classList.contains('front-matter') || pre.classList.contains('mdp-mermaid'))) continue;
      if (pre.closest && pre.closest('.front-matter')) continue;
      if (pre.querySelector('.code-copy-btn')) continue;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'code-copy-btn';
      btn.textContent = L_COPY;
      btn.setAttribute('aria-label', L_COPY);
      pre.appendChild(btn);
    }
  }
  M.setupCodeBlockCopyButtons = setupCodeBlockCopyButtons;

  // 图片灯箱
  var lbItems = [];
  var lbIndex = -1;
  var lbScale = 1.0;
  var lbTranslateX = 0;
  var lbTranslateY = 0;
  var lbIsDragging = false;
  var lbStartX = 0;
  var lbStartY = 0;

  function updateLightboxTransform() {
    if (!dom.lbImg) return;
    dom.lbImg.style.transform = 'translate(' + lbTranslateX + 'px, ' + lbTranslateY + 'px) scale(' + lbScale + ')';
    if (dom.lbZoomReset) dom.lbZoomReset.textContent = Math.round(lbScale * 100) + '%';
  }

  function updateLightboxNav() {
    var multi = lbItems.length > 1;
    if (dom.lbPrev) dom.lbPrev.style.display = multi ? '' : 'none';
    if (dom.lbNext) dom.lbNext.style.display = multi ? '' : 'none';
    if (dom.lbCounter) {
      dom.lbCounter.style.display = multi ? '' : 'none';
      dom.lbCounter.textContent = multi ? (lbIndex + 1) + ' / ' + lbItems.length : '';
    }
  }

  function showLightboxItem(index) {
    if (!dom.lbImg || !lbItems.length) return;
    lbIndex = (index + lbItems.length) % lbItems.length;
    var item = lbItems[lbIndex];
    dom.lbImg.src = item.src;
    if (dom.lbCaption) dom.lbCaption.textContent = item.caption || '';
    lbScale = 1.0;
    lbTranslateX = 0;
    lbTranslateY = 0;
    updateLightboxTransform();
    updateLightboxNav();
  }
  M.showLightboxItem = showLightboxItem;
  M.getLightboxState = function() { return { items: lbItems, index: lbIndex }; };

  function openLightbox(src, caption, sourceImg) {
    if (!dom.lightbox || !dom.lbImg) return;
    var imgs = dom.previewEl ? Array.prototype.slice.call(dom.previewEl.querySelectorAll('img')) : [];
    lbItems = imgs.map(function(el) {
      return { src: el.src, caption: el.alt || el.title || '', el: el };
    });
    lbIndex = -1;
    if (sourceImg) {
      for (var i = 0; i < lbItems.length; i++) {
        if (lbItems[i].el === sourceImg) { lbIndex = i; break; }
      }
    }
    if (lbIndex < 0) {
      lbItems = [{ src: src, caption: caption || '', el: null }];
      lbIndex = 0;
    }
    showLightboxItem(lbIndex);
    dom.lightbox.style.display = 'flex';
    document.body.classList.add('lightbox-open');
  }

  function closeLightbox() {
    if (!dom.lightbox) return;
    dom.lightbox.style.display = 'none';
    document.body.classList.remove('lightbox-open');
    if (dom.lbImg) dom.lbImg.src = '';
    lbItems = [];
    lbIndex = -1;
  }
  M.closeLightbox = closeLightbox;

  if (dom.lbPrev) dom.lbPrev.addEventListener('click', function(e) {
    e.stopPropagation();
    if (lbItems.length > 1) showLightboxItem(lbIndex - 1);
  });
  if (dom.lbNext) dom.lbNext.addEventListener('click', function(e) {
    e.stopPropagation();
    if (lbItems.length > 1) showLightboxItem(lbIndex + 1);
  });
  if (dom.lbClose) dom.lbClose.addEventListener('click', function(e) { e.stopPropagation(); closeLightbox(); });
  if (dom.lbZoomIn) dom.lbZoomIn.addEventListener('click', function(e) {
    e.stopPropagation();
    lbScale = Math.min(5.0, lbScale + 0.25);
    updateLightboxTransform();
  });
  if (dom.lbZoomOut) dom.lbZoomOut.addEventListener('click', function(e) {
    e.stopPropagation();
    lbScale = Math.max(0.2, lbScale - 0.25);
    updateLightboxTransform();
  });
  if (dom.lbZoomReset) dom.lbZoomReset.addEventListener('click', function(e) {
    e.stopPropagation();
    lbScale = 1.0;
    lbTranslateX = 0;
    lbTranslateY = 0;
    updateLightboxTransform();
  });

  if (dom.lightbox) {
    dom.lightbox.addEventListener('click', function(e) {
      if (e.target === dom.lightbox || (e.target && e.target.classList && (e.target.classList.contains('lightbox-backdrop') || e.target.classList.contains('lightbox-stage')))) {
        closeLightbox();
      }
    });
    dom.lightbox.addEventListener('wheel', function(e) {
      e.preventDefault();
      var delta = e.deltaY < 0 ? 0.2 : -0.2;
      lbScale = Math.min(5.0, Math.max(0.2, lbScale + delta));
      updateLightboxTransform();
    }, { passive: false });
  }
  if (dom.lbImg) {
    dom.lbImg.addEventListener('dblclick', function(e) {
      e.stopPropagation();
      lbScale = Math.abs(lbScale - 1.0) < 0.05 ? 2.0 : 1.0;
      lbTranslateX = 0;
      lbTranslateY = 0;
      updateLightboxTransform();
    });
    dom.lbImg.addEventListener('mousedown', function(e) {
      if (e.button !== 0) return;
      e.preventDefault();
      lbIsDragging = true;
      lbStartX = e.clientX - lbTranslateX;
      lbStartY = e.clientY - lbTranslateY;
      var stage = dom.lbImg.closest('.lightbox-stage');
      if (stage) stage.classList.add('dragging');
    });
  }
  window.addEventListener('mousemove', function(e) {
    if (!lbIsDragging) return;
    lbTranslateX = e.clientX - lbStartX;
    lbTranslateY = e.clientY - lbStartY;
    updateLightboxTransform();
  });
  window.addEventListener('mouseup', function() {
    if (!lbIsDragging) return;
    lbIsDragging = false;
    if (dom.lbImg) {
      var stage = dom.lbImg.closest('.lightbox-stage');
      if (stage) stage.classList.remove('dragging');
    }
  });

  // 全局点击委托：标签操作、结构化视图、代码复制、灯箱与空态入口
  document.addEventListener('click', function(e) {
    M.closeOverlaysOutside(e.target);
    var unpinTab = hit(e, '#tabs [data-unpin-tab]');
    if (unpinTab) {
      e.preventDefault();
      e.stopPropagation();
      if (M.requestTabAction) M.requestTabAction('toggle-pin', unpinTab.getAttribute('data-unpin-tab'));
      return;
    }
    var closeTab = hit(e, '#tabs [data-close-tab], .missing-file [data-close-tab]');
    if (closeTab) {
      e.preventDefault();
      e.stopPropagation();
      if (M.requestTabAction) M.requestTabAction('close', closeTab.getAttribute('data-close-tab'));
      return;
    }
    var locateTab = hit(e, '.missing-file [data-locate-tab]');
    if (locateTab) {
      e.preventDefault();
      window.ipc.postMessage('locate-tab:' + locateTab.getAttribute('data-locate-tab'));
      return;
    }
    var tab = hit(e, '#tabs [data-tab-id]');
    if (tab) {
      e.preventDefault();
      if (M.requestTabAction) M.requestTabAction('activate', tab.getAttribute('data-tab-id'));
      return;
    }
    var jsonBtn = hit(e, '[data-json-action]');
    if (jsonBtn) {
      e.preventDefault();
      var viewer = jsonBtn.closest('.mdp-json-viewer');
      if (!viewer) return;
      var action = jsonBtn.getAttribute('data-json-action');
      if (action === 'tree' || action === 'raw') {
        viewer.setAttribute('data-view', action);
        var modeButtons = viewer.querySelectorAll('[data-json-action="tree"], [data-json-action="raw"]');
        for (var j = 0; j < modeButtons.length; j++) {
          var isActive = modeButtons[j].getAttribute('data-json-action') === action;
          modeButtons[j].classList.toggle('active', isActive);
          modeButtons[j].setAttribute('aria-pressed', isActive ? 'true' : 'false');
        }
      } else if (action === 'expand' || action === 'collapse') {
        var expand = action === 'expand';
        var nodes = viewer.querySelectorAll('details.jt-node');
        for (var k = 0; k < nodes.length; k++) {
          // 全部折叠时保留根节点展开，只收起其下分支，避免整份 JSON 缩成一行
          if (!expand && nodes[k].classList.contains('jt-root')) {
            nodes[k].open = true;
          } else {
            nodes[k].open = expand;
          }
        }
      }
      return;
    }
    var csvBtn = hit(e, '[data-csv-action]');
    if (csvBtn) {
      e.preventDefault();
      var csvViewer = csvBtn.closest('.mdp-csv-viewer');
      if (!csvViewer) return;
      var csvAction = csvBtn.getAttribute('data-csv-action');
      if (csvAction === 'table' || csvAction === 'raw') {
        csvViewer.setAttribute('data-view', csvAction);
        var csvModeButtons = csvViewer.querySelectorAll('[data-csv-action="table"], [data-csv-action="raw"]');
        for (var m = 0; m < csvModeButtons.length; m++) {
          var csvActive = csvModeButtons[m].getAttribute('data-csv-action') === csvAction;
          csvModeButtons[m].classList.toggle('active', csvActive);
          csvModeButtons[m].setAttribute('aria-pressed', csvActive ? 'true' : 'false');
        }
      }
      return;
    }
    var copyBtn = hit(e, '.code-copy-btn');
    if (copyBtn) {
      e.preventDefault();
      e.stopPropagation();
      var pre = copyBtn.closest('pre');
      if (!pre) return;
      var code = pre.querySelector('code');
      var text = code ? code.innerText : pre.innerText;
      if (!code && text.endsWith(copyBtn.innerText)) {
        text = text.slice(0, text.length - copyBtn.innerText.length).trimEnd();
      }
      M.copyText(text, function() {
        var orig = copyBtn.textContent;
        copyBtn.textContent = L_COPIED;
        copyBtn.classList.add('copied');
        setTimeout(function() {
          copyBtn.textContent = orig;
          copyBtn.classList.remove('copied');
        }, M.CONST.COPY_FLASH_MS);
      });
      return;
    }
    var img = hit(e, '#preview img');
    if (img && (!M.inEdit() || document.body.classList.contains('split-view'))) {
      e.preventDefault();
      openLightbox(img.src, img.alt || img.title || '', img);
      return;
    }
    var openBtn = hit(e, '.empty [data-open-file]');
    if (openBtn) {
      e.preventDefault();
      if (M.openFile) M.openFile();
      return;
    }
    var recentBtn = hit(e, '.empty [data-recent-index]');
    if (recentBtn) {
      e.preventDefault();
      window.ipc.postMessage('open-recent:' + recentBtn.getAttribute('data-recent-index'));
    }
  });

  // -------------------------------------------------------------
  // 非侵入式页边段落书签：全局只维护一个浮动按钮，零常驻 DOM 开销
  // -------------------------------------------------------------
  var BOOKMARKABLE_TAGS = {
    H1: true, H2: true, H3: true, H4: true, H5: true, H6: true,
    P: true, BLOCKQUOTE: true, PRE: true, UL: true, OL: true, TABLE: true
  };
  var hoveredBookmarkBlock = null;
  var bmFlashTimer = 0;
  var bmHideTimer = 0;

  function isBookmarkableBlock(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.classList && (
      el.classList.contains('front-matter') ||
      el.classList.contains('author-body-actions') ||
      el.classList.contains('mdp-plain-text') ||
      el.classList.contains('mdp-json-viewer') ||
      el.classList.contains('mdp-csv-viewer') ||
      el.classList.contains('empty') ||
      el.classList.contains('missing-file')
    )) {
      return false;
    }
    if (BOOKMARKABLE_TAGS[el.tagName]) return true;
    return !!(el.classList && (el.classList.contains('mdp-table-wrap') || el.classList.contains('mdp-mermaid')));
  }

  function getBookmarkableBlocks() {
    if (!dom.previewEl) return [];
    return topLevelBlocks(dom.previewEl).filter(isBookmarkableBlock);
  }

  function normalizeBmExcerpt(text) {
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  }

  function blockExcerpt(el) {
    if (!el) return '';
    if (el.classList && el.classList.contains('mdp-mermaid')) return '[Mermaid]';
    var clone = el.cloneNode(true);
    var ignore = clone.querySelectorAll('.code-copy-btn, .author-actions, .author-body-actions');
    for (var i = 0; i < ignore.length; i++) {
      if (ignore[i].parentNode) ignore[i].parentNode.removeChild(ignore[i]);
    }
    var txt = normalizeBmExcerpt(clone.textContent || '');
    if (txt) return txt;
    var img = el.querySelector && el.querySelector('img');
    if (img) return normalizeBmExcerpt(img.alt || '') || '[Image]';
    return '[Block]';
  }

  function resolveBookmarkBlock(bm, blocks) {
    if (!bm || !blocks.length) return null;
    var target = normalizeBmExcerpt(bm.excerpt || '');
    var idx = typeof bm.blockIndex === 'number' ? bm.blockIndex : -1;
    if (idx >= 0 && idx < blocks.length && target) {
      var direct = blockExcerpt(blocks[idx]);
      if (direct === target || direct.indexOf(target.slice(0, 24)) >= 0 || target.indexOf(direct.slice(0, 24)) >= 0) {
        return blocks[idx];
      }
    }
    if (target) {
      var best = null;
      var bestDist = Infinity;
      for (var i = 0; i < blocks.length; i++) {
        var cur = blockExcerpt(blocks[i]);
        if (cur === target || (target.length >= 8 && cur.indexOf(target) >= 0) || (cur.length >= 8 && target.indexOf(cur) >= 0)) {
          var dist = idx >= 0 ? Math.abs(i - idx) : i;
          if (dist < bestDist) {
            bestDist = dist;
            best = blocks[i];
          }
        }
      }
      if (best) return best;
    }
    if (idx >= 0 && idx < blocks.length) return blocks[idx];
    return null;
  }

  function findBookmarkForBlock(el, blocks) {
    var list = Array.isArray(state.docBookmarks) ? state.docBookmarks : [];
    for (var i = 0; i < list.length; i++) {
      if (resolveBookmarkBlock(list[i], blocks) === el) return list[i];
    }
    return null;
  }

  function updateGutterButtonState(block, blocks) {
    if (!dom.bmGutterBtn || !block) return;
    var activeBm = findBookmarkForBlock(block, blocks);
    var isActive = !!activeBm;
    if (M.icons && M.icons.remember) {
      dom.bmGutterBtn.innerHTML = M.icons.remember.replace('width="18" height="18"', 'width="14" height="14"');
    }
    dom.bmGutterBtn.classList.toggle('active', isActive);
    dom.bmGutterBtn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    var label = isActive ? (CFG.bookmarkRemoveJs || '') : (CFG.bookmarkAddJs || '');
    dom.bmGutterBtn.title = label;
    dom.bmGutterBtn.setAttribute('aria-label', label);
  }

  function hideBookmarkGutter() {
    if (bmHideTimer) { clearTimeout(bmHideTimer); bmHideTimer = 0; }
    hoveredBookmarkBlock = null;
    if (dom.bmGutterBtn) dom.bmGutterBtn.style.display = 'none';
  }
  M.hideBookmarkGutter = hideBookmarkGutter;

  function scheduleHideBookmarkGutter() {
    if (bmHideTimer) clearTimeout(bmHideTimer);
    bmHideTimer = setTimeout(function() {
      bmHideTimer = 0;
      hideBookmarkGutter();
    }, 120);
  }

  function showBookmarkGutterFor(block, blocks) {
    if (bmHideTimer) { clearTimeout(bmHideTimer); bmHideTimer = 0; }
    if (!dom.bmGutterBtn || !block) return;
    var rect = block.getBoundingClientRect();
    var topbar = document.getElementById('topbar');
    var minTop = topbar ? topbar.getBoundingClientRect().bottom + 2 : 2;
    if (rect.height <= 0 || rect.bottom <= minTop || rect.top >= window.innerHeight) {
      hideBookmarkGutter();
      return;
    }
    hoveredBookmarkBlock = block;
    updateGutterButtonState(block, blocks);
    var left = Math.max(4, Math.round(rect.left - 24));
    var top = Math.max(minTop, Math.round(rect.top + 2));
    dom.bmGutterBtn.style.left = left + 'px';
    dom.bmGutterBtn.style.top = top + 'px';
    dom.bmGutterBtn.style.display = 'flex';
  }

  function applyDocumentBookmarks() {
    if (!dom.previewEl) return;
    var prevMarked = dom.previewEl.querySelectorAll('.mdp-bookmarked');
    for (var i = 0; i < prevMarked.length; i++) {
      prevMarked[i].classList.remove('mdp-bookmarked');
      prevMarked[i].removeAttribute('data-bm-id');
    }
    var blocks = getBookmarkableBlocks();
    var list = Array.isArray(state.docBookmarks) ? state.docBookmarks : [];
    for (var j = 0; j < list.length; j++) {
      var resolved = resolveBookmarkBlock(list[j], blocks);
      if (resolved) {
        resolved.classList.add('mdp-bookmarked');
        resolved.setAttribute('data-bm-id', list[j].id);
      }
    }
    if (hoveredBookmarkBlock && document.contains(hoveredBookmarkBlock)) {
      updateGutterButtonState(hoveredBookmarkBlock, blocks);
    }
  }
  M.applyDocumentBookmarks = applyDocumentBookmarks;

  window.__setBookmarks = function(list) {
    state.docBookmarks = Array.isArray(list) ? list : [];
    applyDocumentBookmarks();
    if (state.sidebarSection === 'outline' && M.renderSidebar) M.renderSidebar();
  };

  function postToggleForBlock(block, blocks) {
    var index = blocks.indexOf(block);
    if (index < 0 || !window.ipc) return;
    window.ipc.postMessage('toggle-bookmark:' + index + '\n' + blockExcerpt(block));
  }

  function toggleViewportBookmark() {
    if (document.body.classList.contains('empty') || document.body.classList.contains('missing')) return;
    var blocks = getBookmarkableBlocks();
    if (!blocks.length) return;
    var topbar = document.getElementById('topbar');
    var anchorY = (topbar ? topbar.getBoundingClientRect().bottom : 0) + 32;
    var chosen = blocks[0];
    var bestDist = Infinity;
    for (var i = 0; i < blocks.length; i++) {
      var r = blocks[i].getBoundingClientRect();
      if (r.height <= 0) continue;
      var dist = (r.top <= anchorY && r.bottom >= anchorY) ? 0 : Math.abs(r.top - anchorY);
      if (dist < bestDist) {
        bestDist = dist;
        chosen = blocks[i];
        if (dist === 0) break;
      }
    }
    postToggleForBlock(chosen, blocks);
  }
  M.toggleViewportBookmark = toggleViewportBookmark;

  function jumpToBookmark(id) {
    var list = Array.isArray(state.docBookmarks) ? state.docBookmarks : [];
    var bm = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { bm = list[i]; break; }
    }
    if (!bm) return;
    var blocks = getBookmarkableBlocks();
    var target = resolveBookmarkBlock(bm, blocks);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (bmFlashTimer) { clearTimeout(bmFlashTimer); bmFlashTimer = 0; }
    var oldFlash = dom.previewEl ? dom.previewEl.querySelectorAll('.mdp-bm-flash') : [];
    for (var f = 0; f < oldFlash.length; f++) oldFlash[f].classList.remove('mdp-bm-flash');
    target.classList.add('mdp-bm-flash');
    bmFlashTimer = setTimeout(function() {
      bmFlashTimer = 0;
      target.classList.remove('mdp-bm-flash');
    }, 1200);
  }
  M.jumpToBookmark = jumpToBookmark;

  if (dom.previewEl) {
    dom.previewEl.addEventListener('mousemove', function(e) {
      if ((M.inEdit() && !document.body.classList.contains('split-view')) ||
          document.body.classList.contains('empty') ||
          document.body.classList.contains('missing')) {
        hideBookmarkGutter();
        return;
      }
      var blocks = getBookmarkableBlocks();
      if (!blocks.length) {
        hideBookmarkGutter();
        return;
      }
      var el = e.target && e.target.nodeType === 1 ? e.target : (e.target ? e.target.parentElement : null);
      while (el && el !== dom.previewEl) {
        if (blocks.indexOf(el) >= 0) {
          showBookmarkGutterFor(el, blocks);
          return;
        }
        el = el.parentElement;
      }
      var py = e.clientY;
      for (var i = 0; i < blocks.length; i++) {
        var r = blocks[i].getBoundingClientRect();
        if (py >= r.top && py <= r.bottom) {
          showBookmarkGutterFor(blocks[i], blocks);
          return;
        }
      }
      hideBookmarkGutter();
    });
    dom.previewEl.addEventListener('mouseleave', function(e) {
      if (dom.bmGutterBtn && e.relatedTarget === dom.bmGutterBtn) return;
      scheduleHideBookmarkGutter();
    });
    dom.previewEl.addEventListener('scroll', hideBookmarkGutter, { passive: true });
  }
  if (dom.bmGutterBtn) {
    dom.bmGutterBtn.addEventListener('mouseenter', function() {
      if (bmHideTimer) { clearTimeout(bmHideTimer); bmHideTimer = 0; }
    });
    dom.bmGutterBtn.addEventListener('mouseleave', function(e) {
      if (dom.previewEl && e.relatedTarget && dom.previewEl.contains(e.relatedTarget)) return;
      scheduleHideBookmarkGutter();
    });
    dom.bmGutterBtn.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      if (!hoveredBookmarkBlock) return;
      postToggleForBlock(hoveredBookmarkBlock, getBookmarkableBlocks());
    });
  }
  window.addEventListener('scroll', hideBookmarkGutter, { passive: true });
})(window.__mdp);
