(function() {
  var titleEl = document.getElementById('title');
  var previewEl = document.getElementById('preview');
  var baseEl = document.getElementById('base-href');
  var openButtons = document.querySelectorAll('.open-file');
  var printButton = document.getElementById('print-file');
  var searchToggle = document.getElementById('search-toggle');
  var searchBox = document.getElementById('search-box');
  var searchInput = document.getElementById('search-input');
  var searchCount = document.getElementById('search-count');
  var searchPrev = document.getElementById('search-prev');
  var searchNext = document.getElementById('search-next');
  var searchClose = document.getElementById('search-close');
  var tocToggle = document.getElementById('toc-toggle');
  var tocBackdrop = document.getElementById('toc-backdrop');
  var tocDrawer = document.getElementById('toc-drawer');
  var tocClose = document.getElementById('toc-close');
  var tocList = document.getElementById('toc-list');
  var mobileLb = document.getElementById('mobile-lightbox');
  var mobileLbImg = document.getElementById('mobile-lb-img');
  var mobileLbCaption = document.getElementById('mobile-lb-caption');
  var mobileLbOut = document.getElementById('mobile-lb-out');
  var mobileLbReset = document.getElementById('mobile-lb-reset');
  var mobileLbIn = document.getElementById('mobile-lb-in');
  var mobileLbClose = document.getElementById('mobile-lb-close');
  var recentSection = document.getElementById('recent-section');
  var recentList = document.getElementById('recent-list');
  var darkSheet = document.getElementById('hljs-dark');
  var lightSheet = document.getElementById('hljs-light');
  var loaded = { katex: false, mermaid: false };
  var MAX_SEARCH_HITS = 2000;
  var SEARCH_DEBOUNCE_MS = 120;
  var searchHits = [];
  var searchHitsTruncated = false;
  var searchTimer = 0;
  var currentHit = -1;
  var lbScale = 1;
  var recentItems = [];
  var searchOriginScroll = null;
  var assetBase = new URL('.', window.location.href).href;
  var ICON_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6A2 2 0 0 1 18.45 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></svg>';
  var ICON_TOC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>';
  var ICON_SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>';
  var ICON_PRINT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>';
  var ICON_UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>';
  var ICON_DOWN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

  document.getElementById('top-open').innerHTML = ICON_OPEN;
  if (tocToggle) tocToggle.innerHTML = ICON_TOC;
  if (tocClose) tocClose.innerHTML = ICON_CLOSE;
  searchToggle.innerHTML = ICON_SEARCH;
  printButton.innerHTML = ICON_PRINT;
  if (searchPrev) searchPrev.innerHTML = ICON_UP;
  if (searchNext) searchNext.innerHTML = ICON_DOWN;
  searchClose.innerHTML = ICON_CLOSE;

  if (window.marked && window.marked.setOptions) {
    window.marked.setOptions({
      gfm: true,
      breaks: false,
      mangle: false,
      headerIds: false,
      highlight: function(code, lang) {
        if (!window.hljs) return code;
        if (lang && window.hljs.getLanguage(lang)) {
          return window.hljs.highlight(code, { language: lang }).value;
        }
        return window.hljs.highlightAuto(code).value;
      }
    });
  }

  function applyTheme(e) {
    var dark = !!e.matches;
    lightSheet.media = dark ? 'not all' : '';
    darkSheet.media = dark ? '' : 'not all';
  }

  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    applyTheme(mq);
    if (mq.addEventListener) mq.addEventListener('change', applyTheme);
  }

  // 逐次只找「下一个开符号」，命中条件就是它后面那个闭符号在开符号结尾之后：
  // 一次成功搜索就会结束循环，一次失败搜索只花 O(1)（闭符号就在结尾位置上），
  // 所以整体是线性的；老的写法在尾巴上一遍遍重扫，大文档会退化成 O(n²)
  function hasUnescapedPair(text, open, close) {
    var pos = 0;
    while (true) {
      var start = text.indexOf(open, pos);
      if (start < 0) return false;
      var body = start + open.length;
      var end = text.indexOf(close, body);
      if (end > body) return true;
      // end < 0：后面已经没有闭符号了，更靠后的开符号也找不到
      if (end < 0) return false;
      pos = body;
    }
  }

  // 等价于 /\(^|[^\\])\$[^\s$][\s\S]*?[^\s\\]\$/（老正则在大文档上是 O(n²)，
  // 因为每个 `$` 都会让惰性量词一直扩到串尾），但不能改判定口径
  function hasInlineDollarMath(markdown) {
    for (var i = markdown.indexOf('$'); i >= 0; i = markdown.indexOf('$', i + 1)) {
      if (i > 0 && markdown.charAt(i - 1) === '\\') continue;
      var next = markdown.charAt(i + 1);
      if (!next || next === '$' || /\s/.test(next)) continue;
      // 开符号后面至少还要有「一个非空白非反斜杠字符 + 一个 $」，所以从 i+3 开始找
      for (var j = markdown.indexOf('$', i + 3); j > 0; j = markdown.indexOf('$', j + 1)) {
        var before = markdown.charAt(j - 1);
        if (before !== '\\' && !/\s/.test(before)) return true;
      }
      // 第一个合法开符号都找不到闭符号时，后面更靠右的开符号只会有更小的候选范围
      return false;
    }
    return false;
  }

  function featureFlags(markdown) {
    return {
      math: hasUnescapedPair(markdown, '$$', '$$') ||
        hasUnescapedPair(markdown, '\\[', '\\]') ||
        hasUnescapedPair(markdown, '\\(', '\\)') ||
        hasInlineDollarMath(markdown),
      mermaid: /(^|\n)\s*(```|~~~)\s*mermaid(\s|\n|$)/i.test(markdown)
    };
  }

  function loadScript(src, key) {
    if (loaded[key]) return Promise.resolve();
    loaded[key] = true;
    return new Promise(function(resolve, reject) {
      var script = document.createElement('script');
      script.src = new URL(src, assetBase).href;
      script.async = true;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  function loadCss(href, id) {
    if (document.getElementById(id)) return;
    var link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = new URL(href, assetBase).href;
    document.head.appendChild(link);
  }

  function idle(fn) {
    return (window.requestIdleCallback || function(cb) { return setTimeout(cb, 0); })(fn);
  }

  function enhance(flags) {
    if (window.__setFeatureFlags) window.__setFeatureFlags(flags.math, flags.mermaid);
    var tasks = [];
    if (flags.math && !window.katex) {
      loadCss('vendor/katex.inline.css', 'katex-css-link');
      tasks.push(loadScript('vendor/katex.min.js', 'katex'));
    }
    if (flags.mermaid && !window.mermaid) {
      tasks.push(loadScript('vendor/mermaid.min.js', 'mermaid'));
    }
    Promise.all(tasks).then(function() {
      if (window.__enhancePreview) window.__enhancePreview();
    });
  }

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // 白名单 HTML 消毒：手机常打开陌生来源的 Markdown，渲染前清理危险标签、事件属性、内联样式与非法协议
  var DROP_TAGS = {
    SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, LINK: 1, META: 1,
    BASE: 1, APPLET: 1, FRAME: 1, FRAMESET: 1, PARAM: 1, SVG: 1, MATH: 1,
    FORM: 1, BUTTON: 1, TEXTAREA: 1, SELECT: 1, OPTION: 1, NOSCRIPT: 1, TEMPLATE: 1
  };
  var URL_ATTRS = { href: 1, src: 1, cite: 1, poster: 1, action: 1, background: 1, data: 1, srcset: 1 };

  function stripControlAndSpace(value) {
    var s = String(value || '');
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code > 32 && code !== 127) out += s.charAt(i);
    }
    return out;
  }

  function isSafeUrl(value, attrName) {
    var trimmed = stripControlAndSpace(value);
    if (!trimmed || trimmed.charAt(0) === '#') return true;
    var colon = trimmed.indexOf(':');
    var slash = trimmed.indexOf('/');
    // 无协议前缀的相对路径（如 ./a.png、images/pic.jpg）放行
    if (colon < 0 || (slash >= 0 && slash < colon)) return true;
    var scheme = trimmed.slice(0, colon + 1).toLowerCase();
    if (scheme === 'http:' || scheme === 'https:' || scheme === 'mailto:') return true;
    if (attrName === 'src' && /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(trimmed)) return true;
    return false;
  }

  function sanitizeNode(node) {
    var children = Array.prototype.slice.call(node.childNodes);
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      var tag = child.tagName;
      if (DROP_TAGS[tag]) {
        child.parentNode.removeChild(child);
        continue;
      }
      if (tag === 'INPUT') {
        if ((child.getAttribute('type') || '').toLowerCase() !== 'checkbox') {
          child.parentNode.removeChild(child);
          continue;
        }
        child.setAttribute('disabled', '');
      }
      var attrs = Array.prototype.slice.call(child.attributes);
      for (var a = 0; a < attrs.length; a++) {
        var name = attrs[a].name.toLowerCase();
        var val = attrs[a].value;
        if (name.indexOf('on') === 0 || name === 'style' || name === 'srcdoc' || name.indexOf('data-') === 0) {
          child.removeAttribute(attrs[a].name);
          continue;
        }
        if (URL_ATTRS[name] && !isSafeUrl(val, name)) {
          child.removeAttribute(attrs[a].name);
        }
      }
      sanitizeNode(child);
    }
  }

  function sanitizeHtml(html) {
    var parser = new DOMParser();
    var doc = parser.parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
    sanitizeNode(doc.body);
    return doc.body.innerHTML;
  }

  function closeToc() {
    if (tocDrawer) tocDrawer.hidden = true;
    if (tocBackdrop) tocBackdrop.hidden = true;
  }

  function openToc() {
    if (!tocDrawer || !tocBackdrop) return;
    tocDrawer.hidden = false;
    tocBackdrop.hidden = false;
  }

  function buildToc() {
    if (!tocList || !tocToggle) return;
    tocList.textContent = '';
    var headings = previewEl ? previewEl.querySelectorAll('h1, h2, h3, h4, h5, h6') : [];
    tocToggle.hidden = headings.length === 0;
    for (var i = 0; i < headings.length; i++) {
      var h = headings[i];
      if (!h.id) h.id = 'm-heading-' + i;
      var level = parseInt(h.tagName.substring(1), 10) || 1;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toc-item toc-level-' + level;
      btn.setAttribute('data-toc-id', h.id);
      btn.textContent = (h.textContent || '').trim();
      tocList.appendChild(btn);
    }
  }

  function updateMobileLightbox() {
    if (!mobileLbImg) return;
    mobileLbImg.style.transform = 'scale(' + lbScale + ')';
    if (mobileLbReset) mobileLbReset.textContent = Math.round(lbScale * 100) + '%';
  }

  function openMobileLightbox(src, caption) {
    if (!mobileLb || !mobileLbImg) return;
    mobileLbImg.src = src;
    if (mobileLbCaption) mobileLbCaption.textContent = caption || '';
    lbScale = 1;
    updateMobileLightbox();
    mobileLb.hidden = false;
  }

  function closeMobileLightbox() {
    if (!mobileLb) return;
    mobileLb.hidden = true;
    if (mobileLbImg) mobileLbImg.src = '';
  }

  function copyCodeFallback(text) {
    var holder = document.createElement('textarea');
    holder.value = text;
    holder.setAttribute('readonly', '');
    holder.style.position = 'fixed';
    holder.style.top = '-1000px';
    document.body.appendChild(holder);
    holder.select();
    var ok;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    document.body.removeChild(holder);
    return ok;
  }

  function copyCodeText(text, onDone) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onDone, function() {
        if (copyCodeFallback(text)) onDone();
      });
    } else if (copyCodeFallback(text)) {
      onDone();
    }
  }

  function splitYamlFrontMatter(markdown) {
    var firstBreak = markdown.indexOf('\n');
    if (firstBreak < 0) return null;
    var firstLine = markdown.slice(0, firstBreak).replace(/\r$/, '');
    if (firstLine !== '---') return null;
    var offset = firstBreak + 1;
    while (offset <= markdown.length) {
      var nextBreak = markdown.indexOf('\n', offset);
      var lineEnd = nextBreak < 0 ? markdown.length : nextBreak;
      var line = markdown.slice(offset, lineEnd).replace(/\r$/, '');
      if (line === '---' || line === '...') {
        return {
          metadata: markdown.slice(firstBreak + 1, offset),
          body: nextBreak < 0 ? '' : markdown.slice(nextBreak + 1)
        };
      }
      if (nextBreak < 0) break;
      offset = nextBreak + 1;
    }
    return null;
  }

  function unquoteYamlScalar(raw) {
    var s = String(raw || '').trim();
    if (s.length >= 2 && s.charAt(0) === '"' && s.charAt(s.length - 1) === '"') {
      return s.slice(1, -1).replace(/\\(["\\nt])/g, function(_, ch) {
        if (ch === 'n') return '\n';
        if (ch === 't') return '\t';
        return ch;
      });
    }
    if (s.length >= 2 && s.charAt(0) === "'" && s.charAt(s.length - 1) === "'") {
      return s.slice(1, -1).replace(/''/g, "'");
    }
    return s;
  }

  function parseYamlInlineList(inner) {
    var items = [];
    var cur = '';
    var quote = '';
    var esc = false;
    for (var i = 0; i < inner.length; i++) {
      var ch = inner.charAt(i);
      if (esc) { cur += ch; esc = false; continue; }
      if (quote) {
        if (quote === '"' && ch === '\\') { esc = true; cur += ch; }
        else if (ch === quote) { quote = ''; cur += ch; }
        else cur += ch;
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; cur += ch; }
      else if (ch === ',') {
        var item = unquoteYamlScalar(cur);
        if (item) items.push(item);
        cur = '';
      } else cur += ch;
    }
    var tail = unquoteYamlScalar(cur);
    if (tail) items.push(tail);
    return items;
  }

  function parseYamlFrontMatter(raw) {
    var lines = String(raw || '').split(/\r?\n/);
    var entries = [];
    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();
      if (!trimmed || trimmed.charAt(0) === '#') { i++; continue; }
      if (/^[ \t]/.test(line)) return null;
      var colon = -1;
      for (var c = 0; c < line.length; c++) {
        if (line.charAt(c) === ':' && (c + 1 === line.length || /[ \t]/.test(line.charAt(c + 1)))) {
          colon = c;
          break;
        }
      }
      if (colon <= 0) return null;
      var key = line.slice(0, colon).trim();
      if (!key || /^[-[{"']/.test(key)) return null;
      var rest = line.slice(colon + 1).trim();
      i++;
      var val;
      if (!rest) {
        var cont = [];
        while (i < lines.length) {
          var next = lines[i];
          var nt = next.trim();
          if (!nt || /^[ \t]/.test(next) || nt === '-' || nt.indexOf('- ') === 0) {
            cont.push(next);
            i++;
          } else break;
        }
        var nonEmpty = cont.filter(function(l) {
          var t = l.trim();
          return t && t.charAt(0) !== '#';
        });
        if (!nonEmpty.length) {
          val = { kind: 'empty' };
        } else if (nonEmpty.every(function(l) { var t = l.trim(); return t === '-' || t.indexOf('- ') === 0; })) {
          var list = [];
          for (var li = 0; li < nonEmpty.length; li++) {
            var entryText = unquoteYamlScalar(nonEmpty[li].trim().slice(1));
            if (entryText) list.push(entryText);
          }
          val = list.length ? { kind: 'list', items: list } : { kind: 'empty' };
        } else {
          val = { kind: 'block', text: nonEmpty.map(function(l) { return l.trim(); }).join('\n') };
        }
      } else if (/^[|>][+-]?$/.test(rest)) {
        var folded = rest.charAt(0) === '>';
        var blockLines = [];
        while (i < lines.length) {
          var bl = lines[i];
          if (!bl.trim() || /^[ \t]/.test(bl)) { blockLines.push(bl.trim()); i++; }
          else break;
        }
        var joined = blockLines.join(folded ? ' ' : '\n').trim();
        val = joined ? { kind: 'block', text: joined } : { kind: 'empty' };
      } else if (rest.charAt(0) === '[' && rest.charAt(rest.length - 1) === ']') {
        var inlineItems = parseYamlInlineList(rest.slice(1, -1));
        val = inlineItems.length ? { kind: 'list', items: inlineItems } : { kind: 'empty' };
      } else if (rest === 'true' || rest === 'false') {
        val = { kind: 'bool', value: rest === 'true' };
      } else {
        val = { kind: 'scalar', text: unquoteYamlScalar(rest) };
      }
      entries.push({ key: key, val: val });
    }
    return entries.length ? entries : null;
  }

  function renderFrontMatterHtml(metadata) {
    var trimmed = String(metadata || '').replace(/[\r\n]+$/, '');
    var label = /^zh/i.test(navigator.language || '') ? '属性' : 'Properties';
    var entries = parseYamlFrontMatter(trimmed);
    if (!entries) {
      return '<aside class="front-matter"><details class="fm-card" open><summary class="fm-summary"><span class="fm-title">' +
        escapeHtml(label) + '</span></summary><pre class="fm-raw">' + escapeHtml(trimmed) + '</pre></details></aside>';
    }
    var rows = '';
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      var valHtml;
      if (e.val.kind === 'scalar') valHtml = escapeHtml(e.val.text);
      else if (e.val.kind === 'bool') {
        valHtml = '<span class="fm-bool ' + (e.val.value ? 'fm-bool-true' : 'fm-bool-false') + '">' +
          (e.val.value ? 'true' : 'false') + '</span>';
      } else if (e.val.kind === 'list') {
        valHtml = '<span class="fm-tags">' + e.val.items.map(function(item) {
          return '<span class="fm-tag">' + escapeHtml(item) + '</span>';
        }).join('') + '</span>';
      } else if (e.val.kind === 'block') {
        valHtml = '<div class="fm-block">' + escapeHtml(e.val.text) + '</div>';
      } else {
        valHtml = '<span class="fm-empty">—</span>';
      }
      rows += '<div class="fm-row"><dt class="fm-key">' + escapeHtml(e.key) +
        '</dt><dd class="fm-val">' + valHtml + '</dd></div>';
    }
    return '<aside class="front-matter"><details class="fm-card" open><summary class="fm-summary"><span class="fm-title">' +
      escapeHtml(label) + '</span><span class="fm-count">' + entries.length +
      '</span></summary><dl class="fm-list">' + rows + '</dl></details></aside>';
  }

  function render(payload) {
    closeSearch();
    closeToc();
    closeMobileLightbox();
    var markdown = payload && payload.markdown ? String(payload.markdown) : '';
    var name = payload && payload.name ? String(payload.name) : 'Untitled.md';
    var baseHref = payload && payload.baseHref ? String(payload.baseHref) : '';
    var isTxt = Boolean(payload && (payload.isTxt || /\.txt$/i.test(name)));
    document.body.classList.remove('empty');
    titleEl.textContent = name;
    document.title = name + ' - MD Previewer';
    if (baseHref && !isTxt) baseEl.setAttribute('href', baseHref);
    else baseEl.removeAttribute('href');
    if (isTxt) {
      previewEl.innerHTML = '<div class="mdp-plain-text">' + escapeHtml(markdown) + '</div>';
      buildToc();
    } else {
      var fm = splitYamlFrontMatter(markdown);
      var body = fm ? fm.body : markdown;
      var flags = featureFlags(body);
      var rendered = window.marked ? window.marked.parse(body) : escapeHtml(body);
      var fmHtml = fm ? renderFrontMatterHtml(fm.metadata) : '';
      previewEl.innerHTML = fmHtml + sanitizeHtml(rendered);
      setupCodeBlockCopyButtons();
      buildToc();
      idle(function() {
        if (window.hljs && window.hljs.highlightAll) window.hljs.highlightAll();
        enhance(flags);
      });
    }
  }

  function setupCodeBlockCopyButtons() {
    if (!previewEl) return;
    var pres = previewEl.querySelectorAll('pre');
    for (var i = 0; i < pres.length; i++) {
      var pre = pres[i];
      if (pre.classList && (pre.classList.contains('front-matter') || pre.classList.contains('mdp-mermaid'))) continue;
      if (pre.closest && pre.closest('.front-matter')) continue;
      if (pre.querySelector('.code-copy-btn')) continue;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'code-copy-btn';
      btn.textContent = 'Copy';
      btn.setAttribute('aria-label', 'Copy');
      pre.appendChild(btn);
    }
  }

  previewEl.addEventListener('click', function(e) {
    var copyBtn = e.target && e.target.closest ? e.target.closest('.code-copy-btn') : null;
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
      copyCodeText(text, function() {
        copyBtn.textContent = 'Copied';
        copyBtn.classList.add('copied');
        setTimeout(function() {
          copyBtn.textContent = 'Copy';
          copyBtn.classList.remove('copied');
        }, 1500);
      });
      return;
    }
    var img = e.target && e.target.closest ? e.target.closest('#preview img') : null;
    if (img) {
      e.preventDefault();
      openMobileLightbox(img.src, img.alt || img.title || '');
    }
  });

  function sendNative(action, payload) {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mdPreviewer) {
      var message = payload || {};
      message.action = action;
      window.webkit.messageHandlers.mdPreviewer.postMessage(message);
      return true;
    }
    if (window.MDPreviewerAndroid) {
      if (action === 'open' && window.MDPreviewerAndroid.openFile) {
        window.MDPreviewerAndroid.openFile();
        return true;
      }
      if (action === 'print' && window.MDPreviewerAndroid.printDocument) {
        window.MDPreviewerAndroid.printDocument();
        return true;
      }
      if (action === 'recent' && window.MDPreviewerAndroid.getRecent) {
        window.MDPreviewerAndroid.getRecent();
        return true;
      }
      if (action === 'openRecent' && window.MDPreviewerAndroid.openRecent) {
        window.MDPreviewerAndroid.openRecent(String(payload.id));
        return true;
      }
    }
    return false;
  }

  function clearSearch() {
    searchHits.forEach(function(mark) {
      var parent = mark.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(mark.textContent), mark);
      parent.normalize();
    });
    searchHits = [];
    searchHitsTruncated = false;
    currentHit = -1;
    updateSearchCount();
  }

  function updateSearchCount() {
    var total = searchHits.length + (searchHitsTruncated ? '+' : '');
    searchCount.textContent = searchHits.length ? (currentHit + 1) + '/' + total : '0';
  }

  function selectHit(index) {
    if (!searchHits.length) {
      updateSearchCount();
      return;
    }
    if (currentHit >= 0 && searchHits[currentHit]) {
      searchHits[currentHit].classList.remove('current');
    }
    currentHit = (index + searchHits.length) % searchHits.length;
    var hit = searchHits[currentHit];
    hit.classList.add('current');
    hit.scrollIntoView({ block: 'center', inline: 'nearest' });
    updateSearchCount();
  }

  function currentScroll() {
    return { x: window.scrollX || 0, y: window.scrollY || 0 };
  }

  function restoreScroll(position) {
    if (!position) return;
    window.scrollTo(position.x, position.y);
    requestAnimationFrame(function() {
      window.scrollTo(position.x, position.y);
    });
  }

  function focusSearchInput(position) {
    try {
      searchInput.focus({ preventScroll: true });
    } catch (_) {
      searchInput.focus();
    }
    restoreScroll(position);
  }

  function runSearch(query) {
    clearSearch();
    query = String(query || '').trim();
    if (!query) return;
    var needle = query.toLowerCase();
    var walker = document.createTreeWalker(previewEl, NodeFilter.SHOW_TEXT, {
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
    var truncated = false;
    nodes.forEach(function(node) {
      if (truncated) return;
      var text = node.nodeValue;
      var lower = text.toLowerCase();
      var fragment = document.createDocumentFragment();
      var start = 0;
      var index;
      while ((index = lower.indexOf(needle, start)) >= 0) {
        if (searchHits.length >= MAX_SEARCH_HITS) {
          truncated = true;
          break;
        }
        if (index > start) fragment.appendChild(document.createTextNode(text.slice(start, index)));
        var mark = document.createElement('mark');
        mark.className = 'search-hit';
        mark.textContent = text.slice(index, index + query.length);
        searchHits.push(mark);
        fragment.appendChild(mark);
        start = index + query.length;
      }
      if (start < text.length) fragment.appendChild(document.createTextNode(text.slice(start)));
      node.parentNode.replaceChild(fragment, node);
    });
    searchHitsTruncated = truncated;
    selectHit(0);
  }

  function renderRecent(items) {
    recentItems = Array.isArray(items) ? items.slice(0, 8) : [];
    recentList.innerHTML = '';
    recentSection.hidden = recentItems.length === 0;
    recentItems.forEach(function(item) {
      var button = document.createElement('button');
      button.className = 'recent-item';
      button.type = 'button';
      button.textContent = item.name || 'Untitled.md';
      button.addEventListener('click', function() {
        sendNative('openRecent', { id: item.id });
      });
      recentList.appendChild(button);
    });
  }

  document.addEventListener('click', function(event) {
    var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link) return;
    var href = link.getAttribute('href') || '';
    if (/^\s*(javascript:|data:|vbscript:)/i.test(href)) {
      event.preventDefault();
      return;
    }
    if (!/^(https?:|mailto:)/i.test(href)) return;
    event.preventDefault();
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mdPreviewer) {
      window.webkit.messageHandlers.mdPreviewer.postMessage({ action: 'openExternal', url: href });
      return;
    }
    if (window.MDPreviewerAndroid && window.MDPreviewerAndroid.openExternal) {
      window.MDPreviewerAndroid.openExternal(href);
    }
  });

  openButtons.forEach(function(button) {
    button.addEventListener('click', function() {
      sendNative('open');
    });
  });

  printButton.addEventListener('click', function() {
    if (!sendNative('print')) window.print();
  });

  if (tocToggle) tocToggle.addEventListener('click', openToc);
  if (tocClose) tocClose.addEventListener('click', closeToc);
  if (tocBackdrop) tocBackdrop.addEventListener('click', closeToc);
  if (tocList) {
    tocList.addEventListener('click', function(event) {
      var item = event.target && event.target.closest ? event.target.closest('[data-toc-id]') : null;
      if (!item) return;
      var target = document.getElementById(item.getAttribute('data-toc-id'));
      closeToc();
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  if (mobileLbOut) mobileLbOut.addEventListener('click', function(e) {
    e.stopPropagation();
    lbScale = Math.max(0.5, lbScale - 0.25);
    updateMobileLightbox();
  });
  if (mobileLbIn) mobileLbIn.addEventListener('click', function(e) {
    e.stopPropagation();
    lbScale = Math.min(4, lbScale + 0.25);
    updateMobileLightbox();
  });
  if (mobileLbReset) mobileLbReset.addEventListener('click', function(e) {
    e.stopPropagation();
    lbScale = 1;
    updateMobileLightbox();
  });
  if (mobileLbClose) mobileLbClose.addEventListener('click', function(e) {
    e.stopPropagation();
    closeMobileLightbox();
  });
  if (mobileLb) {
    mobileLb.addEventListener('click', function(e) {
      if (e.target === mobileLb || (e.target && e.target.classList && e.target.classList.contains('mobile-lb-stage'))) {
        closeMobileLightbox();
      }
    });
  }
  if (mobileLbImg) {
    mobileLbImg.addEventListener('dblclick', function(e) {
      e.stopPropagation();
      lbScale = Math.abs(lbScale - 1) < 0.05 ? 2 : 1;
      updateMobileLightbox();
    });
  }

  searchToggle.addEventListener('click', function() {
    var position = currentScroll();
    searchOriginScroll = position;
    document.body.classList.add('searching');
    searchBox.hidden = false;
    focusSearchInput(position);
  });

  searchInput.addEventListener('input', function() {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(function() {
      searchTimer = 0;
      runSearch(searchInput.value);
    }, SEARCH_DEBOUNCE_MS);
  });

  if (searchPrev) searchPrev.addEventListener('click', function() { selectHit(currentHit - 1); });
  if (searchNext) searchNext.addEventListener('click', function() { selectHit(currentHit + 1); });

  searchInput.addEventListener('keydown', function(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (searchTimer) {
        clearTimeout(searchTimer);
        searchTimer = 0;
        runSearch(searchInput.value);
        return;
      }
      selectHit(currentHit + (event.shiftKey ? -1 : 1));
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSearch();
    }
  });

  function closeSearch() {
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = 0; }
    var position = searchHits.length ? currentScroll() : searchOriginScroll;
    searchInput.blur();
    document.body.classList.remove('searching');
    searchBox.hidden = true;
    searchInput.value = '';
    clearSearch();
    restoreScroll(position);
    searchOriginScroll = null;
  }

  searchClose.addEventListener('click', closeSearch);

  window.MDPreviewer = {
    render: render,
    setRecent: renderRecent,
    setEmpty: function() {
      closeSearch();
      closeToc();
      closeMobileLightbox();
      if (tocToggle) tocToggle.hidden = true;
      document.body.classList.add('empty');
      titleEl.textContent = 'MD Previewer';
      previewEl.innerHTML = '';
    }
  };

  sendNative('recent');
})();
