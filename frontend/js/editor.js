(function(M) {
  var CFG = M.CFG;
  var dom = M.dom;
  var state = M.state;
  var icons = M.icons;

  var L_EDIT = CFG.btnEditJs;
  var L_VIEW = CFG.btnPreviewJs;
  var SPLIT_RATIO_KEY = 'mdp:split-ratio';

  var pendingAutosaveTimer = 0;
  var pendingLiveRenderTimer = 0;
  var liveRenderInFlight = false;
  var splitSyncLock = '';
  var splitAnchorsCache = null;

  function invalidateSplitAnchors() {
    splitAnchorsCache = null;
  }
  M.invalidateSplitAnchors = invalidateSplitAnchors;

  function cancelPendingAutosave() {
    if (!pendingAutosaveTimer) return;
    clearTimeout(pendingAutosaveTimer);
    pendingAutosaveTimer = 0;
  }
  M.cancelPendingAutosave = cancelPendingAutosave;

  function save() {
    cancelPendingAutosave();
    if (!state.dirty) return;
    window.ipc.postMessage('save:' + dom.ta.value);
  }
  M.save = save;

  // 转码与另存为都把编辑器全文随消息带上，未保存的编辑不会丢；先取消待触发的自动保存，避免两次写盘交错
  function convertEncoding(enc) {
    cancelPendingAutosave();
    window.ipc.postMessage('convert-encoding:' + enc + '\n' + dom.ta.value);
  }
  M.convertEncoding = convertEncoding;

  function saveAs() {
    if (document.body.classList.contains('empty')) return;
    cancelPendingAutosave();
    window.ipc.postMessage('save-as\n' + dom.ta.value);
  }
  M.saveAs = saveAs;

  function scheduleAutosave() {
    cancelPendingAutosave();
    if (state.autosavePaused) return;
    pendingAutosaveTimer = setTimeout(function() {
      pendingAutosaveTimer = 0;
      if (state.dirty) save();
    }, M.CONST.AUTOSAVE_DEBOUNCE_MS);
  }
  M.scheduleAutosave = scheduleAutosave;

  // 关窗前由 Rust 调用：没有脏内容时也要回一句，否则 Rust 会一直等保存结果、窗口关不掉
  window.__mdPreviewerSave = function() {
    if (state.dirty) {
      save();
      return;
    }
    cancelPendingAutosave();
    window.ipc.postMessage('save-skipped');
  };

  window.__markSaved = function(savedRaw) {
    if (typeof savedRaw === 'string' && dom.ta.value !== savedRaw) {
      window.ipc.postMessage('dirty:1');
      return;
    }
    state.autosavePaused = false;
    if (M.showExternalConflictNotice) M.showExternalConflictNotice(false);
    M.setDirty(false);
  };

  window.__mdPreviewerPauseAutosave = function() {
    cancelPendingAutosave();
    state.autosavePaused = true;
  };

  window.__mdPreviewerResolveExternalChange = function() {
    cancelPendingAutosave();
    window.ipc.postMessage('external-change:' + (state.dirty ? 'dirty' : 'clean'));
  };

  // Grow textarea height to its content so the page (html) owns the sole
  // scrollbar; in split-view each pane scrolls independently.
  function autoResize() {
    if (document.body.classList.contains('split-view')) {
      dom.ta.style.height = '';
      return;
    }
    var x = window.scrollX || document.documentElement.scrollLeft || 0;
    var y = window.scrollY || document.documentElement.scrollTop || 0;
    dom.ta.style.height = 'auto';
    var h = Math.max(dom.ta.scrollHeight, window.innerHeight);
    dom.ta.style.height = h + 'px';
    window.scrollTo(x, y);
  }
  M.autoResize = autoResize;

  function applySplitRatio(percent, persist) {
    var clamped = Math.min(75, Math.max(25, Math.round(Number(percent) * 10) / 10));
    if (!isFinite(clamped)) clamped = 50;
    document.documentElement.style.setProperty('--split-ratio', clamped + '%');
    if (dom.splitResizer) dom.splitResizer.setAttribute('aria-valuenow', Math.round(clamped));
    invalidateSplitAnchors();
    if (persist) {
      try { localStorage.setItem(SPLIT_RATIO_KEY, String(clamped)); } catch (_) {}
    }
  }

  (function initSplitResizer() {
    try {
      var saved = parseFloat(localStorage.getItem(SPLIT_RATIO_KEY));
      if (isFinite(saved)) applySplitRatio(saved, false);
    } catch (_) {}
    if (!dom.splitResizer) return;
    dom.splitResizer.setAttribute('aria-valuemin', '25');
    dom.splitResizer.setAttribute('aria-valuemax', '75');
    dom.splitResizer.addEventListener('mousedown', function(e) {
      if (e.button !== 0 || !document.body.classList.contains('split-view')) return;
      e.preventDefault();
      var appEl = document.getElementById('app');
      if (!appEl) return;
      dom.splitResizer.classList.add('dragging');
      document.body.classList.add('split-resizing');
      function onMove(moveEvent) {
        var rect = appEl.getBoundingClientRect();
        if (rect.width <= 0) return;
        applySplitRatio(((moveEvent.clientX - rect.left) / rect.width) * 100, false);
      }
      function onUp() {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        dom.splitResizer.classList.remove('dragging');
        document.body.classList.remove('split-resizing');
        var current = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--split-ratio'));
        applySplitRatio(isFinite(current) ? current : 50, true);
      }
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
    dom.splitResizer.addEventListener('keydown', function(e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      var current = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--split-ratio'));
      if (!isFinite(current)) current = 50;
      var step = e.shiftKey ? 10 : 2;
      applySplitRatio(current + (e.key === 'ArrowLeft' ? -step : step), true);
    });
    dom.splitResizer.addEventListener('dblclick', function() {
      applySplitRatio(50, true);
    });
  })();

  // 从预览 DOM 中的 <!--mdp-line:N--> 注释提取顶层块锚点，并按需一次性测量源码对应 Y 坐标
  function collectPreviewLinePairs() {
    if (!dom.previewEl) return [];
    var pairs = [];
    function scanContainer(container) {
      for (var node = container.firstChild; node; node = node.nextSibling) {
        if (node.nodeType === 1 && node.classList && node.classList.contains('mdp-md-chunk')) {
          scanContainer(node);
          continue;
        }
        if (node.nodeType !== 8 || !node.nodeValue) continue;
        var match = /^mdp-line:(\d+)$/.exec(node.nodeValue.trim());
        if (!match) continue;
        var el = node.nextElementSibling;
        if (!el) continue;
        pairs.push({ line: parseInt(match[1], 10), el: el });
      }
    }
    scanContainer(dom.previewEl);
    // 超长文档均匀抽样上限 300 个锚点，避免单次测量节点过多
    if (pairs.length > 300) {
      var sampled = [];
      var step = (pairs.length - 1) / 299;
      for (var i = 0; i < 300; i++) {
        sampled.push(pairs[Math.round(i * step)]);
      }
      return sampled;
    }
    return pairs;
  }

  function measureEditorLineOffsets(lines) {
    var ta = dom.ta;
    if (!ta || !lines.length) return [];
    var taStyle = getComputedStyle(ta);
    var padTop = parseFloat(taStyle.paddingTop) || 0;
    var lineHeight = parseFloat(taStyle.lineHeight) || (parseFloat(taStyle.fontSize) * 1.6) || 22.4;
    if (document.body.classList.contains('no-wrap')) {
      return lines.map(function(line) { return Math.max(0, line * lineHeight); });
    }
    var text = ta.value || '';
    var maxLine = lines[lines.length - 1];
    var lineStarts = [0];
    for (var pos = 0; pos < text.length && lineStarts.length <= maxLine; pos++) {
      if (text.charCodeAt(pos) === 10) lineStarts.push(pos + 1);
    }
    var mirror = document.createElement('div');
    mirror.style.cssText = 'position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none;box-sizing:border-box;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:break-word;overflow:hidden;';
    mirror.style.width = ta.clientWidth + 'px';
    mirror.style.padding = taStyle.padding;
    mirror.style.font = taStyle.font;
    mirror.style.lineHeight = taStyle.lineHeight;
    mirror.style.letterSpacing = taStyle.letterSpacing;
    var prevOffset = 0;
    var spans = [];
    for (var i = 0; i < lines.length; i++) {
      var targetOffset = lines[i] < lineStarts.length ? lineStarts[lines[i]] : text.length;
      if (targetOffset > prevOffset) {
        mirror.appendChild(document.createTextNode(text.slice(prevOffset, targetOffset)));
      }
      var marker = document.createElement('span');
      marker.textContent = '\u200b';
      mirror.appendChild(marker);
      spans.push(marker);
      prevOffset = targetOffset;
    }
    document.body.appendChild(mirror);
    var ys = spans.map(function(span) {
      return Math.max(0, span.offsetTop - padTop);
    });
    document.body.removeChild(mirror);
    return ys;
  }

  function buildSplitAnchors() {
    if (!dom.ta || !dom.previewEl) return [];
    var maxSrc = Math.max(0, dom.ta.scrollHeight - dom.ta.clientHeight);
    var maxPrev = Math.max(0, dom.previewEl.scrollHeight - dom.previewEl.clientHeight);
    if (maxSrc <= 0 || maxPrev <= 0) return [];
    var pairs = collectPreviewLinePairs();
    if (!pairs.length) return [];

    var pvRect = dom.previewEl.getBoundingClientRect();
    var pvPadTop = parseFloat(getComputedStyle(dom.previewEl).paddingTop) || 0;
    var pvScroll = dom.previewEl.scrollTop;
    var lines = pairs.map(function(p) { return p.line; });
    var srcOffsets = measureEditorLineOffsets(lines);

    var anchors = [{ srcY: 0, prevY: 0 }];
    var lastSrc = 0;
    var lastPrev = 0;
    for (var i = 0; i < pairs.length; i++) {
      var srcY = Math.min(maxSrc, srcOffsets[i] || 0);
      var elTop = pairs[i].el.getBoundingClientRect().top - pvRect.top + pvScroll - pvPadTop;
      var prevY = Math.min(maxPrev, Math.max(0, elTop));
      // 保持双向严格非降，避免跨行折叠或空块导致插值回跳
      if (srcY > lastSrc + 1 && prevY >= lastPrev) {
        anchors.push({ srcY: srcY, prevY: prevY });
        lastSrc = srcY;
        lastPrev = prevY;
      }
    }
    if (maxSrc > lastSrc || maxPrev > lastPrev) {
      anchors.push({ srcY: maxSrc, prevY: maxPrev });
    }
    return anchors.length >= 2 ? anchors : [];
  }

  function getSplitAnchors() {
    if (!splitAnchorsCache) splitAnchorsCache = buildSplitAnchors();
    return splitAnchorsCache;
  }
  M.getSplitScrollAnchors = getSplitAnchors;
  window.__getSplitScrollAnchors = getSplitAnchors;

  function interpolateSplitScroll(anchors, fromKey, toKey, value) {
    if (!anchors || anchors.length < 2) return null;
    if (value <= anchors[0][fromKey]) return anchors[0][toKey];
    var last = anchors[anchors.length - 1];
    if (value >= last[fromKey]) return last[toKey];
    var lo = 0;
    var hi = anchors.length - 1;
    while (lo + 1 < hi) {
      var mid = (lo + hi) >> 1;
      if (anchors[mid][fromKey] <= value) lo = mid;
      else hi = mid;
    }
    var a = anchors[lo];
    var b = anchors[hi];
    var span = b[fromKey] - a[fromKey];
    if (span <= 0) return a[toKey];
    var t = (value - a[fromKey]) / span;
    return a[toKey] + t * (b[toKey] - a[toKey]);
  }

  // 分屏模式下的左右独立滚动同步：有源码行号锚点时按锚点分段线性插值，否则回退比例同步
  function syncSplitScroll(source, target, lockName) {
    if (!document.body.classList.contains('split-view') || !M.inEdit()) return;
    if (splitSyncLock && splitSyncLock !== lockName) return;
    var maxSource = source.scrollHeight - source.clientHeight;
    var maxTarget = target.scrollHeight - target.clientHeight;
    if (maxSource <= 0 || maxTarget <= 0) return;
    var anchors = getSplitAnchors();
    var mapped = null;
    if (anchors.length >= 2) {
      mapped = lockName === 'editor'
        ? interpolateSplitScroll(anchors, 'srcY', 'prevY', source.scrollTop)
        : interpolateSplitScroll(anchors, 'prevY', 'srcY', source.scrollTop);
    }
    splitSyncLock = lockName;
    target.scrollTop = mapped !== null ? mapped : (source.scrollTop / maxSource) * maxTarget;
    requestAnimationFrame(function() {
      if (splitSyncLock === lockName) splitSyncLock = '';
    });
  }
  if (dom.ta && dom.previewEl) {
    dom.ta.addEventListener('scroll', function() { syncSplitScroll(dom.ta, dom.previewEl, 'editor'); }, { passive: true });
    dom.previewEl.addEventListener('scroll', function() { syncSplitScroll(dom.previewEl, dom.ta, 'preview'); }, { passive: true });
  }

  function cancelLiveRender() {
    if (pendingLiveRenderTimer) {
      clearTimeout(pendingLiveRenderTimer);
      pendingLiveRenderTimer = 0;
    }
    liveRenderInFlight = false;
  }
  M.cancelLiveRender = cancelLiveRender;

  function scheduleLiveRender(delay) {
    if (!document.body.classList.contains('split-view')) return;
    if (pendingLiveRenderTimer) clearTimeout(pendingLiveRenderTimer);
    pendingLiveRenderTimer = setTimeout(function() {
      pendingLiveRenderTimer = 0;
      liveRenderInFlight = true;
      if (window.ipc) window.ipc.postMessage('render-preview:' + dom.ta.value);
    }, typeof delay === 'number' ? delay : M.CONST.LIVE_RENDER_DEBOUNCE_MS);
  }
  M.scheduleLiveRender = scheduleLiveRender;

  function enterEdit() {
    // 空白页和文件缺失页没有可编辑的文档，进入编辑只会把输入保存到虚空
    if (document.body.classList.contains('empty') || document.body.classList.contains('missing')) return;
    if (M.hideFind) M.hideFind();
    var progress = M.currentScrollProgress();
    document.body.classList.add('editing');
    if (dom.btnToggle) {
      dom.btnToggle.innerHTML = icons.view;
      dom.btnToggle.title = L_VIEW;
      dom.btnToggle.setAttribute('aria-label', L_VIEW);
    }
    if (document.body.classList.contains('split-view')) scheduleLiveRender(0);
    autoResize();
    try {
      dom.ta.focus({ preventScroll: true });
    } catch (_) {
      dom.ta.focus();
    }
    M.restoreScrollProgress(progress);
  }
  M.enterEdit = enterEdit;

  function leaveEdit() {
    var progress = M.currentScrollProgress();
    var wasDirty = state.dirty;
    if (wasDirty) save();
    document.body.classList.remove('editing');
    if (dom.btnToggle) {
      dom.btnToggle.innerHTML = icons.edit;
      dom.btnToggle.title = L_EDIT;
      dom.btnToggle.setAttribute('aria-label', L_EDIT);
    }
    cancelLiveRender();
    // 从编辑态切回预览态且未触发保存时，若预览区尚未挂载插件视图则补跑一次插件渲染
    if (!wasDirty && dom.ta && M.renderActiveDocumentWithPlugin &&
        (!dom.previewEl || !dom.previewEl.querySelector('.mdp-plugin-root'))) {
      M.renderActiveDocumentWithPlugin(dom.ta.value);
    }
    M.restoreScrollProgress(progress);
  }
  M.leaveEdit = leaveEdit;

  // 用户手动切换预览/编辑后回报给 Rust：切标签时按这个标签记住的模式恢复
  function reportEditModeChange(wasEditing) {
    if (M.inEdit() === wasEditing) return;
    window.ipc.postMessage('edit-mode:' + (M.inEdit() ? '1' : '0'));
  }
  M.reportEditModeChange = reportEditModeChange;

  function toggleSplitView() {
    var split = !document.body.classList.contains('split-view');
    document.body.classList.toggle('split-view', split);
    if (dom.btnSplit) dom.btnSplit.setAttribute('aria-pressed', split ? 'true' : 'false');
    invalidateSplitAnchors();
    autoResize();
    if (split) {
      scheduleLiveRender(0);
    }
  }
  M.toggleSplitView = toggleSplitView;

  // 只接受自己发起且仍在等待的渲染结果；切换标签或退出编辑后迟到的回包直接丢弃
  window.__setLivePreview = function(html, needsMath, needsMermaid) {
    if (!liveRenderInFlight || !M.inEdit() || !document.body.classList.contains('split-view')) return;
    liveRenderInFlight = false;
    if (arguments.length > 1 && window.__setFeatureFlags) {
      window.__setFeatureFlags(needsMath, needsMermaid);
    }
    dom.previewEl.innerHTML = html;
    if (typeof hljs !== 'undefined') hljs.highlightAll();
    if (M.setupStructuredPreview) M.setupStructuredPreview();
    if (M.setupCodeBlockCopyButtons) M.setupCodeBlockCopyButtons();
    if (window.__enhancePreview) window.__enhancePreview({ immediate: true });
    invalidateSplitAnchors();
    if (state.sidebarSection === 'outline' && M.renderSidebar) M.renderSidebar();
    if (M.renderActiveDocumentWithPlugin) M.renderActiveDocumentWithPlugin(dom.ta.value);
  };

  window.__mdPreviewerToggleEdit = function() {
    var wasEditing = M.inEdit();
    if (wasEditing) leaveEdit(); else enterEdit();
    reportEditModeChange(wasEditing);
  };

  window.__mdPreviewerEnterEdit = function() {
    if (!M.inEdit()) enterEdit();
  };

  // Rust 切到别的文档后按那个标签记住的模式恢复视图；有未保存内容时保持编辑
  window.__mdPreviewerExitEdit = function() {
    if (M.inEdit() && !state.dirty) leaveEdit();
  };

  window.__mdPreviewerCloseActiveTab = function() {
    if (state.activeTabId && M.requestTabAction) M.requestTabAction('close', state.activeTabId);
  };

  function openFile() {
    if (M.inEdit()) leaveEdit();
    window.ipc.postMessage('open');
  }
  M.openFile = openFile;
  window.__mdPreviewerOpenFile = openFile;

  function newFile() {
    if (M.inEdit()) leaveEdit();
    window.ipc.postMessage('new-file');
  }
  M.newFile = newFile;
  window.__mdPreviewerNewFile = newFile;

  if (dom.btnOpen) dom.btnOpen.addEventListener('click', openFile);
  if (dom.tabOpen) dom.tabOpen.addEventListener('click', newFile);
  if (dom.btnSplit) {
    dom.btnSplit.addEventListener('click', function() {
      toggleSplitView();
    });
  }
  if (dom.btnToggle) {
    dom.btnToggle.addEventListener('click', function() {
      window.__mdPreviewerToggleEdit();
    });
  }

  if (dom.ta) {
    dom.ta.addEventListener('keydown', function(e) {
      if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      e.preventDefault();
      var start = dom.ta.selectionStart;
      var end = dom.ta.selectionEnd;
      var val = dom.ta.value;
      if (start === end && !e.shiftKey) {
        var inserted = false;
        try { inserted = document.execCommand('insertText', false, '  '); } catch (_) {}
        if (!inserted) {
          dom.ta.value = val.slice(0, start) + '  ' + val.slice(end);
          dom.ta.setSelectionRange(start + 2, start + 2);
          dom.ta.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return;
      }
      var lineStart = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      var blockEnd = end > start && val.charAt(end - 1) === '\n' ? end - 1 : end;
      var lineEnd = val.indexOf('\n', blockEnd);
      if (lineEnd < 0) lineEnd = val.length;
      var lines = val.slice(lineStart, lineEnd).split('\n');
      var firstDelta = 0;
      var totalDelta = 0;
      var updated = lines.map(function(line, idx) {
        if (e.shiftKey) {
          var remove = line.slice(0, 2) === '  ' ? 2 : (line.charAt(0) === '\t' || line.charAt(0) === ' ' ? 1 : 0);
          if (idx === 0) firstDelta = -remove;
          totalDelta -= remove;
          return line.slice(remove);
        }
        if (idx === 0) firstDelta = 2;
        totalDelta += 2;
        return '  ' + line;
      }).join('\n');
      var newStart = Math.max(lineStart, start + firstDelta);
      var newEnd = Math.max(newStart, end + totalDelta);
      dom.ta.setSelectionRange(lineStart, lineEnd);
      var replaced = false;
      try { replaced = document.execCommand('insertText', false, updated); } catch (_) {}
      if (!replaced) {
        dom.ta.value = val.slice(0, lineStart) + updated + val.slice(lineEnd);
        dom.ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
      dom.ta.setSelectionRange(newStart, newEnd);
    });

    dom.ta.addEventListener('input', function() {
      M.setDirty(true);
      invalidateSplitAnchors();
      scheduleAutosave();
      if (document.body.classList.contains('split-view')) scheduleLiveRender();
      autoResize();
      M.updateDocumentStats(dom.ta.value);
      if (document.body.classList.contains('finding') && dom.findInput.value.trim() && M.scheduleFind) {
        M.scheduleFind();
      }
    });
  }

  window.addEventListener('resize', function() {
    invalidateSplitAnchors();
    if (M.inEdit()) autoResize();
  });
})(window.__mdp);
