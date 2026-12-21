// Protobuf 结构化预览插件（运行在隔离 Worker 沙箱内）
var SCALAR_TYPES = {
  double: 1, float: 1, int32: 1, int64: 1, uint32: 1, uint64: 1,
  sint32: 1, sint64: 1, fixed32: 1, fixed64: 1, sfixed32: 1, sfixed64: 1,
  bool: 1, string: 1, bytes: 1
};

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseProto(raw) {
  var lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
  var meta = { syntax: '', pkg: '', imports: [], options: [] };
  var blocks = [];
  var pendingComments = [];

  for (var i = 0; i < lines.length; i++) {
    var trimmed = lines[i].trim();
    if (!trimmed) {
      pendingComments = [];
      continue;
    }
    if (trimmed.indexOf('//') === 0) {
      pendingComments.push(trimmed.slice(2).trim());
      continue;
    }
    var mSyn = trimmed.match(/^syntax\s*=\s*"([^"]+)"\s*;/);
    if (mSyn) { meta.syntax = mSyn[1]; pendingComments = []; continue; }
    var mPkg = trimmed.match(/^package\s+([^;]+);/);
    if (mPkg) { meta.pkg = mPkg[1].trim(); pendingComments = []; continue; }
    var mImp = trimmed.match(/^import\s+(?:public\s+|weak\s+)?"([^"]+)"\s*;/);
    if (mImp) { meta.imports.push(mImp[1]); pendingComments = []; continue; }
    var mOpt = trimmed.match(/^option\s+([^=]+?)\s*=\s*(.+);$/);
    if (mOpt) { meta.options.push({ key: mOpt[1].trim(), val: mOpt[2].trim() }); pendingComments = []; continue; }

    var mBlock = trimmed.match(/^(message|enum|service)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/);
    if (mBlock) {
      var kind = mBlock[1];
      var name = mBlock[2];
      var doc = pendingComments.slice();
      pendingComments = [];
      var depth = (trimmed.match(/\{/g) || []).length - (trimmed.match(/\}/g) || []).length;
      var bodyLines = [];
      while (depth > 0 && i + 1 < lines.length) {
        i++;
        var inner = lines[i];
        var opens = (inner.match(/\{/g) || []).length;
        var closes = (inner.match(/\}/g) || []).length;
        depth += opens - closes;
        if (depth > 0 || inner.trim() !== '}') bodyLines.push(inner);
      }
      blocks.push({ kind: kind, name: name, doc: doc, lines: bodyLines });
      continue;
    }
    pendingComments = [];
  }
  return { meta: meta, blocks: blocks };
}

function buildLocalSymbolIndex(parsed) {
  var local = {};
  var pkg = parsed.meta.pkg || '';
  for (var i = 0; i < parsed.blocks.length; i++) {
    var name = parsed.blocks[i].name;
    local[name] = 'proto-' + name;
    if (pkg) local[pkg + '.' + name] = 'proto-' + name;
  }
  return local;
}

function renderSingleType(typeText, localSymbols, imports) {
  var cleaned = String(typeText || '').trim();
  var normalized = cleaned.replace(/^\./, '');
  if (!normalized || SCALAR_TYPES[normalized]) {
    return '<code class="pv-type">' + esc(cleaned) + '</code>';
  }
  if (Object.prototype.hasOwnProperty.call(localSymbols, normalized)) {
    return '<a class="pv-link" href="#' + esc(localSymbols[normalized]) + '" title="跳��到本文件定义 ' + esc(cleaned) + '"><code class="pv-type">' + esc(cleaned) + '</code></a>';
  }
  var shortName = normalized.split('.').pop();
  var query = 'anchor=' + encodeURIComponent('proto-' + shortName);
  if (imports && imports.length) {
    query = 'imports=' + encodeURIComponent(imports.join(',')) + '&' + query;
  }
  var href = '#mdp-goto-symbol:' + encodeURIComponent(normalized) + '?' + query;
  return '<a class="pv-link" href="' + esc(href) + '" title="跳转到定义 ' + esc(cleaned) + '"><code class="pv-type">' + esc(cleaned) + '</code></a>';
}

function renderTypeRef(rawType, localSymbols, imports) {
  var trimmed = String(rawType || '').trim();
  var mapMatch = trimmed.match(/^map\s*<\s*([^,]+?)\s*,\s*([^>]+?)\s*>$/);
  if (mapMatch) {
    return '<code class="pv-kw">map&lt;</code>' +
      renderSingleType(mapMatch[1], localSymbols, imports) +
      '<code class="pv-kw">, </code>' +
      renderSingleType(mapMatch[2], localSymbols, imports) +
      '<code class="pv-kw">&gt;</code>';
  }
  return renderSingleType(trimmed, localSymbols, imports);
}

function renderBlockItems(block, showNumbers, localSymbols, imports) {
  var rows = [];
  var itemDoc = [];
  for (var i = 0; i < block.lines.length; i++) {
    var t = block.lines[i].trim();
    if (!t || t === '}') { itemDoc = []; continue; }
    if (t.indexOf('//') === 0) { itemDoc.push(t.slice(2).trim()); continue; }

    var inlineComment = '';
    var slash = t.indexOf('//');
    if (slash >= 0) {
      inlineComment = t.slice(slash + 2).trim();
      t = t.slice(0, slash).trim();
    }
    var comment = itemDoc.concat(inlineComment ? [inlineComment] : []).join(' · ');
    itemDoc = [];

    if (block.kind === 'service') {
      var mRpc = t.match(/^rpc\s+([A-Za-z0-9_]+)\s*\(([^)]*)\)\s*returns\s*\(([^)]*)\)/);
      if (mRpc) {
        var reqType = mRpc[2].trim().replace(/^stream\s+/, '');
        var resType = mRpc[3].trim().replace(/^stream\s+/, '');
        rows.push(
          '<tr>' +
          '<td><code class="pv-kw">rpc</code> <strong>' + esc(mRpc[1]) + '</strong></td>' +
          '<td>' + renderTypeRef(reqType, localSymbols, imports) + ' → ' + renderTypeRef(resType, localSymbols, imports) + '</td>' +
          '<td class="pv-comment">' + esc(comment) + '</td>' +
          '</tr>'
        );
      }
    } else if (block.kind === 'enum') {
      var mEnum = t.match(/^([A-Za-z0-9_]+)\s*=\s*(-?\d+)/);
      if (mEnum) {
        rows.push(
          '<tr>' +
          '<td><strong>' + esc(mEnum[1]) + '</strong></td>' +
          (showNumbers ? '<td><code class="pv-num">' + esc(mEnum[2]) + '</code></td>' : '') +
          '<td class="pv-comment">' + esc(comment) + '</td>' +
          '</tr>'
        );
      }
    } else {
      var mField = t.match(/^(?:(repeated|optional|required)\s+)?(map\s*<[^>]+>|[A-Za-z0-9_.]+)\s+([A-Za-z0-9_]+)\s*=\s*(\d+)/);
      if (mField) {
        var mod = mField[1] ? '<span class="pv-kw">' + esc(mField[1]) + '</span> ' : '';
        rows.push(
          '<tr>' +
          '<td>' + mod + renderTypeRef(mField[2], localSymbols, imports) + '</td>' +
          '<td><strong>' + esc(mField[3]) + '</strong></td>' +
          (showNumbers ? '<td><code class="pv-num">#' + esc(mField[4]) + '</code></td>' : '') +
          '<td class="pv-comment">' + esc(comment) + '</td>' +
          '</tr>'
        );
      }
    }
  }
  if (!rows.length) {
    return '<div class="pv-empty">（空定义）</div>';
  }
  var header = block.kind === 'service'
    ? '<tr><th>RPC</th><th>请求 → 响应</th><th>说明</th></tr>'
    : block.kind === 'enum'
      ? ('<tr><th>枚举值</th>' + (showNumbers ? '<th>数值</th>' : '') + '<th>说明</th></tr>')
      : ('<tr><th>类型</th><th>字段名</th>' + (showNumbers ? '<th>编号</th>' : '') + '<th>说明</th></tr>');
  return '<table class="pv-table"><thead>' + header + '</thead><tbody>' + rows.join('') + '</tbody></table>';
}

plugin.registerRenderer(function(ctx) {
  var parsed = parseProto(ctx.raw);
  var localSymbols = buildLocalSymbolIndex(parsed);
  var imports = parsed.meta.imports;
  var showNumbers = !ctx.settings || ctx.settings.showFieldNumbers !== false;
  var showRaw = !!(ctx.settings && ctx.settings.showRawSource);
  var parts = [];

  parts.push('<div class="pv-header">');
  parts.push('<h1>' + esc(ctx.fileName || 'Protobuf') + '</h1>');
  parts.push('<div class="pv-meta">');
  if (parsed.meta.syntax) parts.push('<span class="pv-pill">syntax: ' + esc(parsed.meta.syntax) + '</span>');
  if (parsed.meta.pkg) parts.push('<span class="pv-pill">package: ' + esc(parsed.meta.pkg) + '</span>');
  parts.push('<span class="pv-pill">' + parsed.blocks.length + ' 个定义</span>');
  parts.push('</div>');
  if (imports.length) {
    parts.push('<div class="pv-imports"><strong>Imports:</strong> ' +
      imports.map(function(imp) {
        return '<a class="pv-link pv-import-link" href="#mdp-open-file:' + esc(encodeURIComponent(imp)) + '" title="打开 ' + esc(imp) + '"><code>' + esc(imp) + '</code></a>';
      }).join(' ') +
      '</div>');
  }
  parts.push('</div>');

  for (var i = 0; i < parsed.blocks.length; i++) {
    var b = parsed.blocks[i];
    parts.push('<section class="pv-block">');
    parts.push('<h2 id="proto-' + esc(b.name) + '"><span class="pv-kind pv-kind-' + esc(b.kind) + '">' + esc(b.kind) + '</span> ' + esc(b.name) + '</h2>');
    if (b.doc.length) parts.push('<p class="pv-doc">' + esc(b.doc.join(' ')) + '</p>');
    parts.push('<details open><summary class="pv-summary">展开 / 收起字段</summary>' + renderBlockItems(b, showNumbers, localSymbols, imports) + '</details>');
    parts.push('</section>');
  }

  if (showRaw || !parsed.blocks.length) {
    parts.push('<section class="pv-block"><h3>源码</h3><pre><code class="language-protobuf">' + esc(ctx.raw) + '</code></pre></section>');
  }

  return { html: parts.join('\n'), fullWidth: true };
});
