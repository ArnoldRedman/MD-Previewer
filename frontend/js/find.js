(function(M) {
  var dom = M.dom;
  var state = M.state;

  var composingFind = false;
  var pendingFindTimer = 0;
  var FIND_DEBOUNCE_MS = 300;
  // 每个命中都是一个真实 DOM 节点，超过上限就停下，计数上标个 + 说明后面还有
  var MAX_FIND_HITS = 2000;

  function showFind() {
    if (document.body.classList.contains('empty')) return;
    document.body.classList.add('finding');
    setTimeout(function() { dom.findInput.focus(); dom.findInput.select(); }, 0);
  }
  M.showFind = showFind;
  window.__mdPreviewerShowFind = showFind;

  function currentFindCount() {
    return M.inEdit() ? state.editorFindHits.length : state.findHits.length;
  }

  function updateFindState() {
    var count = currentFindCount();
    var total = count ? count + (state.findHitsTruncated ? '+' : '') : '';
    dom.findState.textContent = count ? (state.currentFindHit + 1) + '/' + total : '';
  }
  M.updateFindState = updateFindState;

  function clearFindHits() {
    state.findHits.forEach(function(mark) {
      var parent = mark.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(mark.textContent), mark);
      parent.normalize();
    });
    state.findHits = [];
    state.editorFindHits = [];
    state.findHitsTruncated = false;
    state.currentFindHit = -1;
    state.lastFindQuery = '';
    updateFindState();
  }
  M.clearFindHits = clearFindHits;

  function hideFind() {
    var wasFinding = document.body.classList.contains('finding');
    document.body.classList.remove('finding');
    dom.findInput.value = '';
    clearFindHits();
    if (pendingFindTimer) { clearTimeout(pendingFindTimer); pendingFindTimer = 0; }
    var sel = window.getSelection && window.getSelection();
    if (sel && sel.removeAllRanges) sel.removeAllRanges();
    if (wasFinding && M.inEdit() && dom.ta) {
      try { dom.ta.focus({ preventScroll: true }); } catch (_) { dom.ta.focus(); }
    }
  }
  M.hideFind = hideFind;

  function focusFindInput(selectionStart, selectionEnd) {
    if (!document.body.classList.contains('finding')) return;
    try {
      dom.findInput.focus({ preventScroll: true });
    } catch (_) {
      dom.findInput.focus();
    }
    if (typeof selectionStart === 'number' && typeof selectionEnd === 'number') {
      try { dom.findInput.setSelectionRange(selectionStart, selectionEnd); } catch (_) {}
    }
  }

  function restoreFindInput(selectionStart, selectionEnd) {
    setTimeout(function() { focusFindInput(selectionStart, selectionEnd); }, 0);
    requestAnimationFrame(function() {
      focusFindInput(selectionStart, selectionEnd);
      setTimeout(function() { focusFindInput(selectionStart, selectionEnd); }, 80);
    });
  }

  function scrollEditorToOffset(offset) {
    if (!dom.ta) return;
    var before = dom.ta.value.slice(0, offset);
    var lineIndex = before.split('\n').length - 1;
    var totalLines = Math.max(dom.ta.value.split('\n').length, 1);
    var ratio = lineIndex / totalLines;
    if (document.body.classList.contains('split-view')) {
      dom.ta.scrollTop = Math.max(0, ratio * dom.ta.scrollHeight - dom.ta.clientHeight * 0.4);
    } else {
      var targetY = dom.ta.offsetTop + ratio * dom.ta.scrollHeight - window.innerHeight * 0.4;
      window.scrollTo(window.scrollX || 0, Math.max(0, targetY));
    }
  }

  function selectFindHit(index) {
    if (M.inEdit()) {
      if (!state.editorFindHits.length) {
        state.currentFindHit = -1;
        updateFindState();
        return;
      }
      state.currentFindHit = (index + state.editorFindHits.length) % state.editorFindHits.length;
      var match = state.editorFindHits[state.currentFindHit];
      if (dom.ta) {
        try { dom.ta.setSelectionRange(match.start, match.end); } catch (_) {}
        scrollEditorToOffset(match.start);
      }
      updateFindState();
      return;
    }
    if (!state.findHits.length) {
      state.currentFindHit = -1;
      updateFindState();
      return;
    }
    if (state.currentFindHit >= 0 && state.findHits[state.currentFindHit]) {
      state.findHits[state.currentFindHit].classList.remove('current');
    }
    state.currentFindHit = (index + state.findHits.length) % state.findHits.length;
    var hitEl = state.findHits[state.currentFindHit];
    hitEl.classList.add('current');
    hitEl.scrollIntoView({ block: 'center', inline: 'nearest' });
    updateFindState();
  }

  function runFindQuery(query) {
    clearFindHits();
    query = String(query || '').trim();
    if (!query) return;
    state.lastFindQuery = query;
    var needle = query.toLowerCase();

    if (M.inEdit()) {
      var source = (dom.ta && dom.ta.value) || '';
      var lowerSource = source.toLowerCase();
      var pos = 0;
      var found;
      var editTruncated = false;
      while ((found = lowerSource.indexOf(needle, pos)) >= 0) {
        if (state.editorFindHits.length >= MAX_FIND_HITS) {
          editTruncated = true;
          break;
        }
        state.editorFindHits.push({ start: found, end: found + query.length });
        pos = found + query.length;
      }
      state.findHitsTruncated = editTruncated;
      selectFindHit(0);
      return;
    }

    var walker = document.createTreeWalker(dom.previewEl, NodeFilter.SHOW_TEXT, {
      acceptNode: function(node) {
        if (!node.nodeValue || node.nodeValue.toLowerCase().indexOf(needle) < 0) {
          return NodeFilter.FILTER_REJECT;
        }
        var parent = node.parentElement;
        if (!parent || parent.closest('script,style,svg,mark.search-hit,mark.mdp-word-hit,.katex,.mdp-mermaid')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    var truncated = false;
    nodes.forEach(function(node) {
      if (truncated) return;
      var text = node.nodeValue;
      var lower = text.toLowerCase();
      var fragment = document.createDocumentFragment();
      var start = 0;
      var index;
      while ((index = lower.indexOf(needle, start)) >= 0) {
        if (state.findHits.length >= MAX_FIND_HITS) {
          truncated = true;
          break;
        }
        if (index > start) fragment.appendChild(document.createTextNode(text.slice(start, index)));
        var mark = document.createElement('mark');
        mark.className = 'search-hit';
        mark.textContent = text.slice(index, index + query.length);
        state.findHits.push(mark);
        fragment.appendChild(mark);
        start = index + query.length;
      }
      if (start < text.length) fragment.appendChild(document.createTextNode(text.slice(start)));
      node.parentNode.replaceChild(fragment, node);
    });
    state.findHitsTruncated = truncated;
    selectFindHit(0);
  }
  M.runFindQuery = runFindQuery;

  function runFind(backward) {
    var q = dom.findInput.value;
    if (!q) { clearFindHits(); return; }
    var hadFocus = document.activeElement === dom.findInput;
    var selectionStart = dom.findInput.selectionStart;
    var selectionEnd = dom.findInput.selectionEnd;
    var normalized = String(q || '').trim();
    if (!normalized) {
      clearFindHits();
    } else if (normalized !== state.lastFindQuery) {
      runFindQuery(normalized);
    } else {
      selectFindHit(state.currentFindHit + (backward ? -1 : 1));
    }
    if (hadFocus) restoreFindInput(selectionStart, selectionEnd);
  }

  function scheduleFind() {
    if (pendingFindTimer) clearTimeout(pendingFindTimer);
    pendingFindTimer = setTimeout(function() {
      pendingFindTimer = 0;
      if (!composingFind) runFindQuery(dom.findInput.value);
    }, FIND_DEBOUNCE_MS);
  }
  M.scheduleFind = scheduleFind;

  if (dom.btnSearch) dom.btnSearch.addEventListener('click', showFind);
  if (dom.findInput) {
    dom.findInput.addEventListener('compositionstart', function() { composingFind = true; });
    dom.findInput.addEventListener('compositionend', function() { composingFind = false; scheduleFind(); });
    dom.findInput.addEventListener('input', function(e) {
      if (composingFind || e.isComposing) return;
      scheduleFind();
    });
    dom.findInput.addEventListener('keydown', function(e) {
      if (composingFind || e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); runFind(e.shiftKey); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hideFind(); }
    });
  }
  if (dom.findPrev) dom.findPrev.addEventListener('click', function() { runFind(true); });
  if (dom.findNext) dom.findNext.addEventListener('click', function() { runFind(false); });
  if (dom.findClose) dom.findClose.addEventListener('click', hideFind);

  // 双击取词高亮（Notepad++ 的 smart highlight）：把选中词在正文里的其它出现位置一起标出来
  var wordHits = [];
  var WORD_HIT_MAX_LEN = 64;

  function clearWordHits() {
    wordHits.forEach(function(mark) {
      var parent = mark.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(mark.textContent), mark);
      parent.normalize();
    });
    wordHits = [];
  }
  M.clearWordHits = clearWordHits;

  function textOffsetOf(node, offset) {
    var walker = document.createTreeWalker(dom.previewEl, NodeFilter.SHOW_TEXT);
    var seen = 0;
    while (walker.nextNode()) {
      if (walker.currentNode === node) return seen + offset;
      seen += walker.currentNode.nodeValue.length;
    }
    return -1;
  }

  function pointAtChar(index) {
    var walker = document.createTreeWalker(dom.previewEl, NodeFilter.SHOW_TEXT);
    var seen = 0;
    while (walker.nextNode()) {
      var length = walker.currentNode.nodeValue.length;
      if (seen + length >= index) return { node: walker.currentNode, offset: index - seen };
      seen += length;
    }
    return null;
  }

  function currentSelectionOffsets() {
    var sel = window.getSelection && window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    var range = sel.getRangeAt(0);
    var start = textOffsetOf(range.startContainer, range.startOffset);
    var end = textOffsetOf(range.endContainer, range.endOffset);
    if (start < 0 || end < 0) return null;
    var raw = String(sel);
    var lead = raw.length - raw.replace(/^\s+/, '').length;
    var trail = raw.length - raw.replace(/\s+$/, '').length;
    return [start + lead, end - trail];
  }

  function restoreSelection(offsets) {
    var from = pointAtChar(offsets[0]);
    var to = pointAtChar(offsets[1]);
    if (!from || !to) return;
    var sel = window.getSelection && window.getSelection();
    if (!sel) return;
    var range = document.createRange();
    range.setStart(from.node, from.offset);
    range.setEnd(to.node, to.offset);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function highlightWord(word, keepSelection) {
    var offsets = keepSelection ? currentSelectionOffsets() : null;
    clearWordHits();
    var needle = word.toLowerCase();
    var walker = document.createTreeWalker(dom.previewEl, NodeFilter.SHOW_TEXT, {
      acceptNode: function(node) {
        if (!node.nodeValue || node.nodeValue.toLowerCase().indexOf(needle) < 0) {
          return NodeFilter.FILTER_REJECT;
        }
        var parent = node.parentElement;
        if (!parent || parent.closest('script,style,svg,mark.search-hit,.katex,.mdp-mermaid')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function(node) {
      var text = node.nodeValue;
      var lower = text.toLowerCase();
      var fragment = document.createDocumentFragment();
      var start = 0;
      var index;
      while ((index = lower.indexOf(needle, start)) >= 0) {
        if (index > start) fragment.appendChild(document.createTextNode(text.slice(start, index)));
        var mark = document.createElement('mark');
        mark.className = 'mdp-word-hit';
        mark.textContent = text.slice(index, index + word.length);
        wordHits.push(mark);
        fragment.appendChild(mark);
        start = index + word.length;
      }
      if (start < text.length) fragment.appendChild(document.createTextNode(text.slice(start)));
      node.parentNode.replaceChild(fragment, node);
    });
    if (offsets) restoreSelection(offsets);
  }

  function selectedWord() {
    var sel = window.getSelection && window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return '';
    if (!dom.previewEl.contains(sel.getRangeAt(0).commonAncestorContainer)) return '';
    var word = String(sel).trim();
    if (!word || word.length > WORD_HIT_MAX_LEN || /\s/.test(word)) return '';
    return word;
  }

  document.addEventListener('mouseup', function(e) {
    if (e.button !== 0) return;
    var word = selectedWord();
    if (word) highlightWord(word, true);
  });
  document.addEventListener('mousedown', function() {
    if (wordHits.length) clearWordHits();
  });
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') clearWordHits();
  });
})(window.__mdp);
