// 通用源码高亮预览插件（复用宿主内置 highlight.js）
var EXT_LANG = {
  rs: 'rust', go: 'go', ts: 'typescript', tsx: 'typescript', js: 'javascript',
  py: 'python', sql: 'sql', yaml: 'yaml', yml: 'yaml', toml: 'ini',
  sh: 'bash', java: 'java', kt: 'kotlin', cs: 'csharp', cpp: 'cpp', c: 'c', h: 'c'
};

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

plugin.registerRenderer(function(ctx) {
  var lang = EXT_LANG[ctx.ext] || ctx.ext || 'plaintext';
  var lines = String(ctx.raw || '').replace(/\r\n/g, '\n').split('\n').length;
  var html =
    '<div class="ch-bar"><span>' + esc(ctx.fileName) + '</span><span>' + esc(lang) + ' · ' + lines + ' 行</span></div>' +
    '<pre class="ch-pre"><code class="language-' + esc(lang) + '">' + esc(ctx.raw) + '</code></pre>';
  return { html: html, fullWidth: true };
});
