(function(M) {
  var CFG = M.CFG;
  var dom = M.dom;
  var state = M.state;
  var hit = M.hit;

  var toastTimer = 0;
  var selectedImageWidth = 820;
  var selectedImageTheme = 'auto';

  function showToast(text) {
    if (!dom.toastEl || !text) return;
    if (toastTimer) clearTimeout(toastTimer);
    dom.toastEl.textContent = text;
    dom.toastEl.style.display = 'block';
    toastTimer = setTimeout(function() {
      toastTimer = 0;
      if (dom.toastEl) dom.toastEl.style.display = 'none';
    }, 2000);
  }
  M.showToast = showToast;
  window.__showToast = showToast;

  function escapeHtmlText(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function activeDocTitle() {
    var tabs = state.currentTabs || [];
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i] && tabs[i].active && tabs[i].name) return tabs[i].name;
    }
    var h = dom.previewEl ? dom.previewEl.querySelector('h1, h2') : null;
    if (h && h.textContent) return h.textContent.trim().slice(0, 80);
    return 'MD Previewer';
  }

  // 克隆正文并剥离交互工具条、高亮选区、书签修饰及分块包装，保证导出干净纯粹
  function cloneCleanPreview() {
    if (!dom.previewEl) return document.createElement('div');
    var clone = dom.previewEl.cloneNode(true);
    var strip = clone.querySelectorAll(
      '.code-copy-btn, .author-actions, .author-body-actions, .mdp-json-toolbar, .mdp-csv-toolbar, .bm-gutter-btn'
    );
    for (var i = 0; i < strip.length; i++) {
      if (strip[i].parentNode) strip[i].parentNode.removeChild(strip[i]);
    }
    var marks = clone.querySelectorAll('mark.search-hit, mark.mdp-word-hit');
    for (var m = 0; m < marks.length; m++) {
      var mark = marks[m];
      if (mark.parentNode) {
        mark.parentNode.replaceChild(document.createTextNode(mark.textContent || ''), mark);
      }
    }
    var chunks = clone.querySelectorAll('.mdp-md-chunk');
    for (var c = 0; c < chunks.length; c++) {
      var chunk = chunks[c];
      var parent = chunk.parentNode;
      if (!parent) continue;
      while (chunk.firstChild) parent.insertBefore(chunk.firstChild, chunk);
      parent.removeChild(chunk);
    }
    var bookmarked = clone.querySelectorAll('.mdp-bookmarked, .mdp-bm-flash');
    for (var b = 0; b < bookmarked.length; b++) {
      bookmarked[b].classList.remove('mdp-bookmarked', 'mdp-bm-flash');
      bookmarked[b].removeAttribute('data-bm-id');
    }
    clone.normalize();
    return clone;
  }

  function paletteTokens(palette, dark) {
    if (palette === 'sepia') {
      return dark
        ? { bg: '#1d1a16', fg: '#e5dccb', muted: '#b8ac99', surface: '#27221c', border: '#3d352b', link: '#d9a05b', quote: '#3d352b' }
        : { bg: '#f8f2e4', fg: '#3b2f21', muted: '#6f5e4b', surface: '#efe7d5', border: '#d8ccb4', link: '#8f4e12', quote: '#ccbca0' };
    }
    if (palette === 'slate') {
      return dark
        ? { bg: '#0f172a', fg: '#e2e8f0', muted: '#94a3b8', surface: '#1e293b', border: '#334155', link: '#60a5fa', quote: '#334155' }
        : { bg: '#f1f5f9', fg: '#1e293b', muted: '#475569', surface: '#e2e8f0', border: '#cbd5e1', link: '#1d4ed8', quote: '#cbd5e1' };
    }
    return dark
      ? { bg: '#0d1117', fg: '#d4d4d4', muted: '#8b949e', surface: '#161b22', border: '#30363d', link: '#58a6ff', quote: '#30363d' }
      : { bg: '#ffffff', fg: '#24292f', muted: '#57606a', surface: '#f6f8fa', border: '#d0d7de', link: '#0969da', quote: '#d0d7de' };
  }

  function currentPaletteName() {
    var attr = document.documentElement.getAttribute('data-palette');
    return (attr === 'sepia' || attr === 'slate') ? attr : 'default';
  }

  function currentWidthCssValue() {
    if (dom.previewEl && dom.previewEl.querySelector('.mdp-plain-text, .mdp-json-viewer, .mdp-csv-viewer')) {
      return 'none';
    }
    var w = document.documentElement.getAttribute('data-reading-width');
    if (w === 'narrow') return '680px';
    if (w === 'wide') return '1080px';
    if (w === 'full') return 'none';
    return '820px';
  }

  function sharedDocCss(light, dark, maxWidthCss) {
    var katexEl = dom.previewEl && dom.previewEl.querySelector('.katex')
      ? document.getElementById('katex-css')
      : null;
    var hljsLight = document.getElementById('hljs-light');
    var hljsDark = document.getElementById('hljs-dark');
    var parts = [
      ':root { color-scheme: light dark; --bg:' + light.bg + '; --fg:' + light.fg + '; --muted:' + light.muted + '; --surface:' + light.surface + '; --border:' + light.border + '; --link:' + light.link + '; --quote:' + light.quote + '; }',
      'body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.65 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }',
      'article.mdp-export-doc { max-width: ' + maxWidthCss + '; margin: 0 auto; padding: 36px 28px 64px; box-sizing: border-box; color: var(--fg); }',
      'h1, h2, h3, h4, h5, h6 { margin: 1.35em 0 0.55em; line-height: 1.3; }',
      'h1 { border-bottom: 1px solid var(--border); padding-bottom: 0.3em; }',
      'h2 { border-bottom: 1px solid var(--border); padding-bottom: 0.2em; }',
      'p { margin: 0.65em 0; }',
      'a { color: var(--link); text-decoration: none; }',
      'a:hover { text-decoration: underline; }',
      'blockquote { border-left: 4px solid var(--quote); margin: 0.9em 0; padding: 0.1em 1em; color: var(--muted); }',
      'code { font-family: "SF Mono", Menlo, Consolas, monospace; background: var(--surface); padding: 2px 6px; border-radius: 4px; font-size: 90%; }',
      'pre { background: var(--surface); padding: 14px 16px; border-radius: 8px; overflow-x: auto; }',
      'pre code { background: none; padding: 0; font-size: 13.5px; }',
      'table { border-collapse: collapse; width: 100%; margin: 1em 0; }',
      'th, td { border: 1px solid var(--border); padding: 7px 12px; text-align: left; vertical-align: top; }',
      'th { background: var(--surface); font-weight: 600; }',
      'img { max-width: 100%; height: auto; border-radius: 6px; }',
      'hr { border: none; border-top: 1px solid var(--border); margin: 1.8em 0; }',
      'ul, ol { padding-left: 1.8em; }',
      '.mdp-mark { background: #fff2a8; color: #1f2329; padding: 0 0.15em; border-radius: 3px; }',
      '.mdp-mermaid { margin: 1.2em 0; text-align: center; }',
      '.mdp-mermaid svg { max-width: 100%; height: auto; }',
      '.markdown-alert-note, .markdown-alert-tip, .markdown-alert-important, .markdown-alert-warning, .markdown-alert-caution { border-left: 4px solid var(--link); padding: 8px 14px; border-radius: 6px; margin: 1em 0; background: var(--surface); }',
      '.markdown-alert-title { display: flex; align-items: center; gap: 6px; font-weight: 600; margin-bottom: 4px; }',
      '.mdp-plain-text { font-family: "SF Mono", Menlo, Consolas, monospace; font-size: 13px; white-space: pre-wrap; overflow-wrap: anywhere; }',
      '.fm-card { border: 1px solid var(--border); border-radius: 8px; background: var(--surface); margin-bottom: 1.2em; }',
      '.fm-summary { padding: 8px 12px; font-weight: 600; cursor: pointer; }',
      '.fm-list { margin: 0; padding: 4px 12px 10px; }',
      '.fm-row { display: flex; gap: 12px; padding: 4px 0; border-top: 1px solid var(--border); }',
      '.fm-key { min-width: 110px; color: var(--muted); }',
      '.fm-val { margin: 0; }'
    ];
    if (hljsLight && hljsLight.textContent) parts.push(hljsLight.textContent);
    if (katexEl && katexEl.textContent) parts.push(katexEl.textContent);
    if (dark) {
      parts.push('@media (prefers-color-scheme: dark) {');
      parts.push(':root { --bg:' + dark.bg + '; --fg:' + dark.fg + '; --muted:' + dark.muted + '; --surface:' + dark.surface + '; --border:' + dark.border + '; --link:' + dark.link + '; --quote:' + dark.quote + '; }');
      if (hljsDark && hljsDark.textContent) parts.push(hljsDark.textContent);
      parts.push('}');
    }
    return parts.join('\n');
  }

  function buildStandaloneHtml() {
    var pal = currentPaletteName();
    var light = paletteTokens(pal, false);
    var dark = paletteTokens(pal, true);
    var clone = cloneCleanPreview();
    var title = escapeHtmlText(activeDocTitle());
    var css = sharedDocCss(light, dark, currentWidthCssValue());
    return [
      '<!DOCTYPE html>',
      '<html lang="zh-CN">',
      '<head>',
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      '<title>' + title + '</title>',
      '<style>',
      css,
      '</style>',
      '</head>',
      '<body>',
      '<article class="mdp-export-doc">',
      clone.innerHTML,
      '</article>',
      '</body>',
      '</html>'
    ].join('\n');
  }
  M.buildStandaloneHtml = buildStandaloneHtml;
  window.__buildStandaloneHtml = buildStandaloneHtml;

  // 把关键排版和 hljs 令牌颜色内联到富文本克隆节点，粘贴进飞书/微信/Word 后仍保留格式
  function buildRichCopyHtml() {
    var clone = cloneCleanPreview();
    if (dom.previewEl) {
      var origSpans = dom.previewEl.querySelectorAll('pre code span');
      var cloneSpans = clone.querySelectorAll('pre code span');
      var len = Math.min(origSpans.length, cloneSpans.length);
      for (var s = 0; s < len; s++) {
        var col = getComputedStyle(origSpans[s]).color;
        if (col) cloneSpans[s].style.color = col;
      }
    }
    var styleRules = [
      ['h1, h2', 'margin:1.2em 0 0.5em;border-bottom:1px solid #e5e8ec;padding-bottom:0.25em;'],
      ['h3, h4, h5, h6', 'margin:1.1em 0 0.45em;'],
      ['p', 'margin:0.6em 0;line-height:1.65;'],
      ['blockquote', 'margin:0.8em 0;padding:0.2em 1em;border-left:4px solid #d0d7de;color:#57606a;'],
      ['pre', 'margin:0.8em 0;padding:12px 14px;background:#f6f8fa;border-radius:6px;font-family:Consolas,Menlo,monospace;font-size:13px;'],
      ['code', 'background:#f6f8fa;padding:1px 5px;border-radius:4px;font-family:Consolas,Menlo,monospace;font-size:90%;'],
      ['pre code', 'background:transparent;padding:0;'],
      ['table', 'border-collapse:collapse;width:100%;margin:0.9em 0;'],
      ['th, td', 'border:1px solid #d0d7de;padding:6px 10px;text-align:left;'],
      ['th', 'background:#f6f8fa;font-weight:600;'],
      ['mark.mdp-mark', 'background:#fff2a8;padding:0 2px;border-radius:2px;'],
      ['img', 'max-width:100%;height:auto;']
    ];
    for (var r = 0; r < styleRules.length; r++) {
      var matched = clone.querySelectorAll(styleRules[r][0]);
      for (var k = 0; k < matched.length; k++) {
        var prevCss = matched[k].getAttribute('style') || '';
        matched[k].setAttribute('style', styleRules[r][1] + prevCss);
      }
    }
    return {
      html: '<div>' + clone.innerHTML + '</div>',
      text: (clone.textContent || '').trim()
    };
  }
  window.__buildRichCopyHtml = buildRichCopyHtml;

  function copyRichViaSelection(html, text) {
    var holder = document.createElement('div');
    holder.contentEditable = 'true';
    holder.style.cssText = 'position:fixed;left:-99999px;top:0;opacity:0;';
    holder.innerHTML = html;
    document.body.appendChild(holder);
    var sel = window.getSelection();
    var ok;
    try {
      var range = document.createRange();
      range.selectNodeContents(holder);
      sel.removeAllRanges();
      sel.addRange(range);
      ok = document.execCommand('copy');
      sel.removeAllRanges();
    } catch (_) {
      ok = false;
    }
    document.body.removeChild(holder);
    if (!ok && text && M.copyText) {
      M.copyText(text);
      return true;
    }
    return ok;
  }

  function copyRichText() {
    var payload = buildRichCopyHtml();
    if (!payload.html && !payload.text) return;
    if (navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem !== 'undefined') {
      var htmlBlob = new Blob([payload.html], { type: 'text/html' });
      var textBlob = new Blob([payload.text], { type: 'text/plain' });
      navigator.clipboard.write([new ClipboardItem({ 'text/html': htmlBlob, 'text/plain': textBlob })]).then(
        function() { showToast(CFG.copyRichDoneJs); },
        function() {
          if (copyRichViaSelection(payload.html, payload.text)) showToast(CFG.copyRichDoneJs);
          else showToast(CFG.copyRichFailedJs);
        }
      );
      return;
    }
    if (copyRichViaSelection(payload.html, payload.text)) showToast(CFG.copyRichDoneJs);
    else showToast(CFG.copyRichFailedJs);
  }

  // 把克隆节点里的非 data: 图片转为内联 data: URL，无法转换则替换成占位框避免污染 canvas
  function sanitizeImagesForCanvas(root, tokens) {
    var imgs = root.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      var src = img.getAttribute('src') || '';
      if (src.indexOf('data:') === 0) continue;
      var inlined = '';
      if (img.complete && img.naturalWidth > 0) {
        try {
          var c = document.createElement('canvas');
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          var cx = c.getContext('2d');
          cx.drawImage(img, 0, 0);
          inlined = c.toDataURL('image/png');
        } catch (_) {
          inlined = '';
        }
      }
      if (inlined) {
        img.setAttribute('src', inlined);
      } else if (img.parentNode) {
        var box = document.createElement('div');
        box.textContent = '[Image' + (img.alt ? ': ' + img.alt : '') + ']';
        box.style.cssText = 'padding:10px 14px;border:1px dashed ' + tokens.border + ';border-radius:6px;background:' + tokens.surface + ';color:' + tokens.muted + ';font-size:12px;margin:8px 0;';
        img.parentNode.replaceChild(box, img);
      }
    }
  }

  function resolveIsDark(themeMode) {
    if (themeMode === 'dark') return true;
    if (themeMode === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function renderLongImagePng(widthPx, themeMode) {
    var targetW = Number(widthPx) || 820;
    var dark = resolveIsDark(themeMode);
    var pal = currentPaletteName();
    var tokens = paletteTokens(pal, dark);
    var clone = cloneCleanPreview();
    sanitizeImagesForCanvas(clone, tokens);

    var ns = 'http://www.w3.org/1999/xhtml';
    var wrapper = document.createElementNS(ns, 'div');
    wrapper.setAttribute('xmlns', ns);
    wrapper.className = 'mdp-export-doc';
    wrapper.style.cssText = 'width:' + targetW + 'px;margin:0;padding:32px 28px;box-sizing:border-box;background:' + tokens.bg + ';color:' + tokens.fg + ';font:15px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;';

    var styleEl = document.createElementNS(ns, 'style');
    var cssLines = [
      'h1,h2,h3,h4,h5,h6{margin:1.2em 0 0.5em;line-height:1.3;color:' + tokens.fg + ';}',
      'h1,h2{border-bottom:1px solid ' + tokens.border + ';padding-bottom:0.25em;}',
      'p{margin:0.65em 0;}',
      'a{color:' + tokens.link + ';text-decoration:none;}',
      'blockquote{border-left:4px solid ' + tokens.quote + ';margin:0.8em 0;padding:0.1em 1em;color:' + tokens.muted + ';}',
      'code{font-family:"SF Mono",Menlo,Consolas,monospace;background:' + tokens.surface + ';padding:2px 6px;border-radius:4px;font-size:90%;}',
      'pre{background:' + tokens.surface + ';padding:14px 16px;border-radius:8px;white-space:pre-wrap;overflow-wrap:anywhere;}',
      'pre code{background:none;padding:0;font-size:13.5px;}',
      'table{border-collapse:collapse;width:100%;margin:0.9em 0;}',
      'th,td{border:1px solid ' + tokens.border + ';padding:6px 10px;text-align:left;vertical-align:top;overflow-wrap:anywhere;}',
      'th{background:' + tokens.surface + ';font-weight:600;}',
      'img{max-width:100%;height:auto;border-radius:6px;}',
      'hr{border:none;border-top:1px solid ' + tokens.border + ';margin:1.6em 0;}',
      'ul,ol{padding-left:1.8em;}',
      '.mdp-mark{background:#fff2a8;color:#1f2329;padding:0 2px;border-radius:3px;}',
      '.mdp-mermaid{margin:1.1em 0;text-align:center;}',
      '.mdp-mermaid svg{max-width:100%;height:auto;}',
      '.markdown-alert-note,.markdown-alert-tip,.markdown-alert-important,.markdown-alert-warning,.markdown-alert-caution{border-left:4px solid ' + tokens.link + ';padding:8px 14px;border-radius:6px;margin:0.9em 0;background:' + tokens.surface + ';}',
      '.markdown-alert-title{font-weight:600;margin-bottom:4px;}',
      '.mdp-plain-text{font-family:"SF Mono",Menlo,Consolas,monospace;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;}'
    ];
    var hljsEl = document.getElementById(dark ? 'hljs-dark' : 'hljs-light');
    if (hljsEl && hljsEl.textContent) cssLines.push(hljsEl.textContent);
    styleEl.textContent = cssLines.join('\n');
    wrapper.appendChild(styleEl);

    while (clone.firstChild) wrapper.appendChild(clone.firstChild);

    var host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-99999px;top:0;width:' + targetW + 'px;pointer-events:none;opacity:0;';
    host.appendChild(wrapper);
    document.body.appendChild(host);
    var measuredH = Math.max(120, Math.ceil(wrapper.getBoundingClientRect().height));
    document.body.removeChild(host);

    var MAX_CANVAS_PX = 16000;
    var drawH = Math.min(measuredH, MAX_CANVAS_PX);
    var scale = 2;
    if (drawH * scale > MAX_CANVAS_PX) scale = 1.5;
    if (drawH * scale > MAX_CANVAS_PX) scale = 1;

    var xhtml = new XMLSerializer().serializeToString(wrapper);
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + targetW + '" height="' + drawH + '">' +
      '<foreignObject width="100%" height="100%">' + xhtml + '</foreignObject></svg>';
    var svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

    return new Promise(function(resolve, reject) {
      var img = new Image();
      img.onload = function() {
        try {
          var canvas = document.createElement('canvas');
          canvas.width = Math.round(targetW * scale);
          canvas.height = Math.round(drawH * scale);
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = tokens.bg;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.scale(scale, scale);
          ctx.drawImage(img, 0, 0);
          var dataUrl = canvas.toDataURL('image/png');
          var base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
          resolve({ base64: base64, width: canvas.width, height: canvas.height });
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = function() {
        reject(new Error('svg image load failed'));
      };
      img.src = svgUrl;
    });
  }
  window.__renderLongImagePng = renderLongImagePng;

  function closeExportPopover() {
    if (dom.exportControl) dom.exportControl.classList.remove('open');
  }

  function openExportImageModal() {
    if (!dom.exportImageModal) return;
    if (M.closeAllOverlays) M.closeAllOverlays();
    dom.exportImageModal.style.display = 'flex';
  }

  function hideExportImageModal() {
    if (dom.exportImageModal) dom.exportImageModal.style.display = 'none';
  }

  if (dom.btnExport) {
    dom.btnExport.addEventListener('click', function() {
      if (dom.zoomControl) dom.zoomControl.classList.remove('open');
      if (dom.settingsControl) dom.settingsControl.classList.remove('open');
      if (dom.exportControl) dom.exportControl.classList.toggle('open');
    });
  }
  if (dom.btnCopyRich) {
    dom.btnCopyRich.addEventListener('click', function() {
      closeExportPopover();
      copyRichText();
    });
  }
  if (dom.btnExportHtml) {
    dom.btnExportHtml.addEventListener('click', function() {
      closeExportPopover();
      var html = buildStandaloneHtml();
      if (window.ipc) window.ipc.postMessage('export-html\n' + html);
    });
  }
  if (dom.btnExportImage) {
    dom.btnExportImage.addEventListener('click', function() {
      closeExportPopover();
      openExportImageModal();
    });
  }
  if (dom.exportImageBackdrop) dom.exportImageBackdrop.addEventListener('click', hideExportImageModal);
  if (dom.exportImageCancel) dom.exportImageCancel.addEventListener('click', hideExportImageModal);

  if (dom.exportImageModal) {
    dom.exportImageModal.addEventListener('click', function(e) {
      var wBtn = hit(e, '[data-export-width]');
      if (wBtn) {
        selectedImageWidth = Number(wBtn.getAttribute('data-export-width')) || 820;
        var allW = dom.exportImageModal.querySelectorAll('[data-export-width]');
        for (var i = 0; i < allW.length; i++) {
          allW[i].setAttribute('aria-pressed', allW[i] === wBtn ? 'true' : 'false');
        }
        return;
      }
      var tBtn = hit(e, '[data-export-theme]');
      if (tBtn) {
        selectedImageTheme = tBtn.getAttribute('data-export-theme') || 'auto';
        var allT = dom.exportImageModal.querySelectorAll('[data-export-theme]');
        for (var j = 0; j < allT.length; j++) {
          allT[j].setAttribute('aria-pressed', allT[j] === tBtn ? 'true' : 'false');
        }
      }
    });
  }

  if (dom.exportImageConfirm) {
    dom.exportImageConfirm.addEventListener('click', function() {
      var btn = dom.exportImageConfirm;
      var origLabel = btn.textContent;
      btn.disabled = true;
      if (CFG.exportImageRenderingJs) btn.textContent = CFG.exportImageRenderingJs;
      renderLongImagePng(selectedImageWidth, selectedImageTheme).then(
        function(res) {
          btn.disabled = false;
          btn.textContent = origLabel;
          hideExportImageModal();
          if (res && res.base64 && window.ipc) {
            window.ipc.postMessage('export-image\n' + res.base64);
          }
        },
        function() {
          btn.disabled = false;
          btn.textContent = origLabel;
          showToast(CFG.exportImageFailedJs);
        }
      );
    });
  }
})(window.__mdp);
