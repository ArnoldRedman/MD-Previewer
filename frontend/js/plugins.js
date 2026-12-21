// 插件宿主运行时（两级 Worker 沙箱 + 权限桥接）与独立设置中心内的「已安装插件 / 插件市场」界面
(function(M) {
  var dom = M.dom;
  var state = M.state;

  var WORKER_TIMEOUT_MS = 2000;
  var PERMISSION_LABELS = {
    'doc:read': '读取当前文档内容',
    'doc:transform': '修改当前编辑器内容（可撤销）',
    'ui:command': '注册可执行命令',
    'export:file': '通过保存对话框导出文件',
    'clipboard:write': '写入系统剪贴板'
  };
  var CATEGORY_LABELS = {
    all: '全部',
    format: '格式预览',
    highlight: '语法高亮',
    theme: '主题外观',
    tool: '工具与导出'
  };

  var pluginState = {
    appVersion: '2.0.1',
    activeTheme: null,
    registries: [],
    plugins: []
  };
  var marketState = {
    fetchedAtUnix: 0,
    sources: [],
    plugins: []
  };
  var marketUi = {
    query: '',
    category: 'all',
    showRegistries: false,
    selectedId: '',
    loading: false,
    fetchedOnce: false,
    installing: {}
  };

  var activeRenderSeq = 0;
  var activeWorker = null;
  var activeWorkerTimer = 0;
  var pendingSanitize = {};
  var pendingCommandRuns = {};

  function postIpc(msg) {
    if (window.ipc && window.ipc.postMessage) {
      window.ipc.postMessage(msg);
      return true;
    }
    return false;
  }

  function showNotice(msg, isError) {
    if (M.showToast) {
      M.showToast(msg, !!isError);
      return;
    }
    if (dom.toastEl) {
      dom.toastEl.textContent = msg;
      dom.toastEl.classList.toggle('error', !!isError);
      dom.toastEl.style.display = 'block';
    }
  }
  window.__onPluginNotice = showNotice;

  function compareSemver(a, b) {
    var pa = String(a || '0.0.0').replace(/^v/, '').split('-')[0].split('.');
    var pb = String(b || '0.0.0').replace(/^v/, '').split('-')[0].split('.');
    for (var i = 0; i < 3; i++) {
      var na = parseInt(pa[i] || '0', 10) || 0;
      var nb = parseInt(pb[i] || '0', 10) || 0;
      if (na !== nb) return na > nb ? 1 : -1;
    }
    return 0;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function findPluginById(id) {
    for (var i = 0; i < pluginState.plugins.length; i++) {
      if (pluginState.plugins[i].id === id) return pluginState.plugins[i];
    }
    return null;
  }

  function findRendererPluginForExt(ext) {
    if (!ext) return null;
    var target = String(ext).toLowerCase();
    for (var i = 0; i < pluginState.plugins.length; i++) {
      var p = pluginState.plugins[i];
      if (!p.enabled || p.error || !p.scriptSource) continue;
      var exts = (p.contributes && p.contributes.extensions) || [];
      if (exts.indexOf(target) >= 0) return p;
    }
    return null;
  }

  // 构建隔离沙箱 Worker 源码：物理无 window/document/ipc，并屏蔽所有网络 API
  function buildWorkerSource(pluginScript) {
    return [
      '(function(){',
      '"use strict";',
      'var blocked=["fetch","XMLHttpRequest","WebSocket","EventSource","importScripts","caches","indexedDB"];',
      'for(var i=0;i<blocked.length;i++){',
      '  try{Object.defineProperty(self,blocked[i],{value:undefined,writable:false,configurable:false});}catch(_){try{self[blocked[i]]=undefined;}catch(_2){}}',
      '}',
      'var __renderer=null;',
      'var __commands={};',
      'var plugin={',
      '  registerRenderer:function(fn){if(typeof fn==="function")__renderer=fn;},',
      '  registerCommand:function(id,fn){if(typeof id==="string"&&typeof fn==="function")__commands[id]=fn;}',
      '};',
      'try{',
      pluginScript,
      '}catch(err){',
      '  self.postMessage({type:"init-error",error:String(err&&err.message||err)});',
      '}',
      'self.onmessage=function(ev){',
      '  var msg=ev.data||{};',
      '  if(msg.type==="render"){',
      '    if(!__renderer){self.postMessage({type:"render-result",reqId:msg.reqId,ok:false,error:"插件未注册渲染器"});return;}',
      '    try{',
      '      var out=__renderer(msg.ctx||{});',
      '      if(typeof out==="string")out={html:out};',
      '      self.postMessage({type:"render-result",reqId:msg.reqId,ok:true,html:String((out&&out.html)||""),fullWidth:!!(out&&out.fullWidth)});',
      '    }catch(err){',
      '      self.postMessage({type:"render-result",reqId:msg.reqId,ok:false,error:String(err&&err.message||err)});',
      '    }',
      '    return;',
      '  }',
      '  if(msg.type==="command"){',
      '    var fn=__commands[msg.commandId];',
      '    if(!fn){self.postMessage({type:"command-done",reqId:msg.reqId,ok:false,error:"插件未实现该命令"});return;}',
      '    var actions=[];',
      '    var api={',
      '      transformDocument:function(text){actions.push({op:"doc:transform",text:String(text||"")});},',
      '      exportFile:function(suggestedName,content){actions.push({op:"export:file",suggestedName:String(suggestedName||"export.txt"),content:String(content||"")});},',
      '      copyText:function(text){actions.push({op:"clipboard:write",text:String(text||"")});},',
      '      notify:function(text){actions.push({op:"notify",text:String(text||"")});}',
      '    };',
      '    try{',
      '      fn(msg.ctx||{},api);',
      '      self.postMessage({type:"command-done",reqId:msg.reqId,ok:true,actions:actions});',
      '    }catch(err){',
      '      self.postMessage({type:"command-done",reqId:msg.reqId,ok:false,error:String(err&&err.message||err)});',
      '    }',
      '  }',
      '};',
      '})();'
    ].join('\n');
  }

  function createSandboxWorker(scriptSource) {
    var blob = new Blob([buildWorkerSource(scriptSource)], { type: 'application/javascript' });
    var url = URL.createObjectURL(blob);
    var worker = new Worker(url);
    // 延迟到 Worker 结束再回收 Blob URL，避免冷启动异步拉取脚本时与同步 revokeObjectURL 竞态
    worker.__blobUrl = url;
    return worker;
  }

  function disposeSandboxWorker(worker) {
    if (!worker) return;
    if (worker.__blobUrl) {
      try { URL.revokeObjectURL(worker.__blobUrl); } catch (e) {}
      worker.__blobUrl = '';
    }
    try { worker.terminate(); } catch (e) {}
  }

  function stopActiveRenderWorker() {
    if (activeWorkerTimer) {
      clearTimeout(activeWorkerTimer);
      activeWorkerTimer = 0;
    }
    if (activeWorker) {
      disposeSandboxWorker(activeWorker);
      activeWorker = null;
    }
  }

  // 无 Rust IPC 时的最小客户端回退消毒（真实桌面运行期一律走 Rust sanitize.rs）
  function fallbackSanitizeHtml(rawHtml) {
    var doc = new DOMParser().parseFromString(String(rawHtml || ''), 'text/html');
    var forbidden = doc.querySelectorAll('script,style,iframe,object,embed,svg,math,link,meta,base');
    for (var i = 0; i < forbidden.length; i++) forbidden[i].remove();
    var all = doc.body.querySelectorAll('*');
    for (var j = 0; j < all.length; j++) {
      var attrs = Array.prototype.slice.call(all[j].attributes);
      for (var k = 0; k < attrs.length; k++) {
        var name = attrs[k].name.toLowerCase();
        var val = attrs[k].value || '';
        if (name.indexOf('on') === 0 || name.indexOf('data-') === 0 || name === 'srcdoc') {
          all[j].removeAttribute(attrs[k].name);
        } else if ((name === 'href' || name === 'src') && /^\s*(javascript|vbscript|data):/i.test(val)) {
          all[j].removeAttribute(attrs[k].name);
        }
      }
    }
    return doc.body.innerHTML;
  }

  function mountSanitizedPluginHtml(pluginId, safeHtml, fullWidth) {
    if (!dom.previewEl) return;
    dom.previewEl.innerHTML =
      '<div class="mdp-plugin-root' + (fullWidth ? ' mdp-plugin-fullwidth' : '') + '">' +
      safeHtml +
      '</div>';
    var root = dom.previewEl.firstElementChild;
    if (root) root.setAttribute('data-plugin-id', pluginId);
    if (typeof hljs !== 'undefined' && hljs.highlightAll) {
      try { hljs.highlightAll(); } catch (e) {}
    }
    if (M.setupCodeBlockCopyButtons) M.setupCodeBlockCopyButtons();
    state.outlineHeadings = Array.prototype.slice.call(dom.previewEl.querySelectorAll('h1, h2, h3, h4, h5, h6'));
    state.lastOutlineActiveId = '';
    if (state.sidebarSection === 'outline' && M.renderSidebar) M.renderSidebar();
    if (M.invalidateSplitAnchors) M.invalidateSplitAnchors();
    if (M.tryApplyPendingAnchorJump) M.tryApplyPendingAnchorJump();
  }

  window.__onPluginSanitized = function(reqId, safeHtml) {
    var entry = pendingSanitize[reqId];
    if (!entry) return;
    delete pendingSanitize[reqId];
    if (entry.seq !== activeRenderSeq) return;
    mountSanitizedPluginHtml(entry.pluginId, safeHtml, entry.fullWidth);
  };

  function requestSanitizeAndMount(seq, pluginId, rawHtml, fullWidth) {
    var reqId = 'ps-' + seq;
    pendingSanitize[reqId] = { seq: seq, pluginId: pluginId, fullWidth: !!fullWidth };
    if (!postIpc('plugin-sanitize:' + reqId + '\n' + rawHtml)) {
      var safe = fallbackSanitizeHtml(rawHtml);
      window.__onPluginSanitized(reqId, safe);
    }
  }

  function renderActiveDocumentWithPlugin(rawText) {
    stopActiveRenderWorker();
    var plugin = findRendererPluginForExt(state.activeFileExt);
    if (!plugin) return false;
    var seq = ++activeRenderSeq;
    var reqId = 'r-' + seq;
    var worker;
    try {
      worker = createSandboxWorker(plugin.scriptSource);
    } catch (err) {
      showNotice('插件「' + plugin.name + '」沙箱启动失败，已降级纯文本', true);
      return false;
    }
    activeWorker = worker;
    activeWorkerTimer = setTimeout(function() {
      if (activeWorker !== worker) return;
      stopActiveRenderWorker();
      showNotice('插件「' + plugin.name + '」渲染超时（>2s），已降级纯文本', true);
    }, WORKER_TIMEOUT_MS);

    worker.onmessage = function(ev) {
      var msg = ev.data || {};
      if (msg.type === 'init-error') {
        stopActiveRenderWorker();
        showNotice('插件「' + plugin.name + '」初始化错误：' + msg.error, true);
        return;
      }
      if (msg.type !== 'render-result' || msg.reqId !== reqId) return;
      stopActiveRenderWorker();
      if (seq !== activeRenderSeq) return;
      if (!msg.ok) {
        showNotice('插件「' + plugin.name + '」渲染失败：' + (msg.error || '未知错误'), true);
        return;
      }
      requestSanitizeAndMount(seq, plugin.id, msg.html || '', !!msg.fullWidth);
    };
    worker.onerror = function(err) {
      stopActiveRenderWorker();
      showNotice('插件「' + plugin.name + '」运行异常：' + (err && err.message ? err.message : 'Worker error'), true);
    };
    var isDark = document.documentElement.getAttribute('data-theme') === 'dark' ||
      (document.documentElement.getAttribute('data-theme') !== 'light' &&
        window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    worker.postMessage({
      type: 'render',
      reqId: reqId,
      ctx: {
        raw: String(rawText || ''),
        fileName: state.activeFileName || '',
        ext: state.activeFileExt || '',
        theme: isDark ? 'dark' : 'light',
        settings: plugin.settings || {}
      }
    });
    return true;
  }
  M.renderActiveDocumentWithPlugin = renderActiveDocumentWithPlugin;

  function pluginHasApprovedPermission(plugin, perm) {
    if (!plugin || !plugin.enabled || plugin.error) return false;
    var declared = plugin.permissions || [];
    var approved = plugin.approvedPermissions || [];
    return declared.indexOf(perm) >= 0 && approved.indexOf(perm) >= 0;
  }

  // Level 2 受控能力执行：全部动作按 approvedPermissions 白名单放行
  function runPluginCommand(pluginId, commandId) {
    var plugin = findPluginById(pluginId);
    if (!plugin || !plugin.enabled || !plugin.scriptSource) {
      showNotice('插件未启用或缺少脚本入口', true);
      return;
    }
    if (!pluginHasApprovedPermission(plugin, 'ui:command')) {
      showNotice('插件未获得 ui:command 权限，已拦截执行', true);
      return;
    }
    var reqId = 'cmd-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    var worker;
    try {
      worker = createSandboxWorker(plugin.scriptSource);
    } catch (err) {
      showNotice('命令沙箱启动失败', true);
      return;
    }
    var timer = setTimeout(function() {
      delete pendingCommandRuns[reqId];
      disposeSandboxWorker(worker);
      showNotice('插件命令执行超时（>2s），已终止', true);
    }, WORKER_TIMEOUT_MS);
    pendingCommandRuns[reqId] = { worker: worker, timer: timer };

    worker.onmessage = function(ev) {
      var msg = ev.data || {};
      if (msg.type === 'init-error') {
        clearTimeout(timer);
        delete pendingCommandRuns[reqId];
        disposeSandboxWorker(worker);
        showNotice('插件命令初始化失败：' + msg.error, true);
        return;
      }
      if (msg.type !== 'command-done' || msg.reqId !== reqId) return;
      clearTimeout(timer);
      delete pendingCommandRuns[reqId];
      disposeSandboxWorker(worker);
      if (!msg.ok) {
        showNotice('插件命令失败：' + (msg.error || '未知错误'), true);
        return;
      }
      var actions = Array.isArray(msg.actions) ? msg.actions : [];
      for (var i = 0; i < actions.length; i++) {
        var act = actions[i] || {};
        if (act.op === 'notify') {
          showNotice(String(act.text || ''), false);
        } else if (act.op === 'doc:transform') {
          if (!pluginHasApprovedPermission(plugin, 'doc:transform')) {
            showNotice('插件未获得 doc:transform 权限，已拦截修改正文', true);
            continue;
          }
          if (dom.ta) {
            dom.ta.value = String(act.text || '');
            if (M.setDirty) M.setDirty(true);
            if (M.scheduleLiveRender) M.scheduleLiveRender(0);
            if (M.scheduleAutosave) M.scheduleAutosave();
          }
        } else if (act.op === 'export:file') {
          if (!pluginHasApprovedPermission(plugin, 'export:file')) {
            showNotice('插件未获得 export:file 权限，已拦截导出', true);
            continue;
          }
          postIpc('plugin-export:' + JSON.stringify({
            pluginId: plugin.id,
            suggestedName: String(act.suggestedName || 'export.txt'),
            content: String(act.content || '')
          }));
        } else if (act.op === 'clipboard:write') {
          if (!pluginHasApprovedPermission(plugin, 'clipboard:write')) {
            showNotice('插件未获得 clipboard:write 权限，已拦截复制', true);
            continue;
          }
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(String(act.text || '')).then(function() {
              showNotice('已复制到剪贴板', false);
            }).catch(function() {
              showNotice('剪贴板写入失败', true);
            });
          }
        }
      }
    };

    var ctx = {
      fileName: state.activeFileName || '',
      ext: state.activeFileExt || '',
      settings: plugin.settings || {}
    };
    if (pluginHasApprovedPermission(plugin, 'doc:read') && dom.ta) {
      ctx.raw = dom.ta.value || '';
    }
    worker.postMessage({ type: 'command', reqId: reqId, commandId: commandId, ctx: ctx });
  }
  M.runPluginCommand = runPluginCommand;

  // 同步已启用插件的样式与当前选中插件主题
  function syncPluginStylesAndThemes() {
    var existing = document.querySelectorAll('style[data-plugin-style]');
    for (var i = 0; i < existing.length; i++) existing[i].remove();

    var themeStyleEl = document.getElementById('mdp-plugin-theme-style');
    if (themeStyleEl) themeStyleEl.remove();

    var availableThemes = [];
    for (var p = 0; p < pluginState.plugins.length; p++) {
      var plugin = pluginState.plugins[p];
      if (!plugin.enabled || plugin.error) continue;
      var themes = (plugin.contributes && plugin.contributes.themes) || [];
      if (themes.length > 0) {
        for (var t = 0; t < themes.length; t++) {
          var ref = plugin.id + ':' + themes[t].id;
          availableThemes.push({ ref: ref, name: themes[t].name, plugin: plugin });
          if (pluginState.activeTheme === ref && plugin.styleSource) {
            var ts = document.createElement('style');
            ts.id = 'mdp-plugin-theme-style';
            ts.textContent = plugin.styleSource;
            document.head.appendChild(ts);
          }
        }
      } else if (plugin.styleSource) {
        var st = document.createElement('style');
        st.setAttribute('data-plugin-style', plugin.id);
        st.textContent = plugin.styleSource;
        document.head.appendChild(st);
      }
    }

    var row = document.getElementById('plugin-theme-row');
    if (!row) return;
    row.textContent = '';
    if (!availableThemes.length) {
      row.hidden = true;
      return;
    }
    row.hidden = false;
    row.appendChild(el('span', 'settings-label', '插件主题'));
    var select = document.createElement('select');
    select.className = 'plugin-select';
    select.id = 'plugin-theme-select';
    var defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = '默认内置';
    select.appendChild(defaultOpt);
    for (var k = 0; k < availableThemes.length; k++) {
      var opt = document.createElement('option');
      opt.value = availableThemes[k].ref;
      opt.textContent = availableThemes[k].name;
      if (pluginState.activeTheme === availableThemes[k].ref) opt.selected = true;
      select.appendChild(opt);
    }
    select.addEventListener('change', function() {
      postIpc('plugin-set-theme:' + select.value);
    });
    row.appendChild(select);
  }

  function updateNavBadges() {
    var installedBadge = document.getElementById('plugins-installed-badge');
    if (installedBadge) {
      var enabledCount = 0;
      for (var i = 0; i < pluginState.plugins.length; i++) {
        if (pluginState.plugins[i].enabled && !pluginState.plugins[i].error) enabledCount++;
      }
      installedBadge.textContent = String(enabledCount);
      installedBadge.hidden = enabledCount === 0;
    }
    var updatesBadge = document.getElementById('plugins-updates-badge');
    if (updatesBadge) {
      var updateCount = 0;
      var marketList = marketState.plugins || [];
      for (var j = 0; j < marketList.length; j++) {
        var installed = findPluginById(marketList[j].id);
        if (installed && compareSemver(marketList[j].latestVersion, installed.version) > 0) {
          updateCount++;
        }
      }
      updatesBadge.textContent = String(updateCount);
      updatesBadge.hidden = updateCount === 0;
    }
  }

  function renderPermissionChips(permissions, extraClass) {
    var wrap = el('div', 'plugin-chips');
    if (!permissions || !permissions.length) {
      wrap.appendChild(el('span', 'plugin-chip safe', '零敏感权限 · 隔离沙箱'));
      return wrap;
    }
    for (var i = 0; i < permissions.length; i++) {
      var code = permissions[i];
      var text = PERMISSION_LABELS[code] || code;
      wrap.appendChild(el('span', 'plugin-chip ' + (extraClass || 'perm'), text));
    }
    return wrap;
  }

  function renderInstalledPluginsUi() {
    var root = document.getElementById('plugins-installed-root');
    if (!root) return;
    root.textContent = '';

    var bar = el('div', 'plugins-toolbar');
    var btnZip = el('button', 'settings-action-btn', '导入 .zip 包');
    btnZip.type = 'button';
    btnZip.addEventListener('click', function() { postIpc('plugin-install-local:zip'); });
    var btnDir = el('button', 'settings-action-btn', '导入文件夹');
    btnDir.type = 'button';
    btnDir.addEventListener('click', function() { postIpc('plugin-install-local:dir'); });
    var btnLink = el('button', 'settings-action-btn', '链接开发目录');
    btnLink.type = 'button';
    btnLink.addEventListener('click', function() { postIpc('plugin-install-local:link'); });
    var btnReload = el('button', 'settings-action-btn', '热重载');
    btnReload.type = 'button';
    btnReload.addEventListener('click', function() { postIpc('plugin-reload-all'); });
    var btnDirOpen = el('button', 'settings-action-btn', '打开插件目录');
    btnDirOpen.type = 'button';
    btnDirOpen.addEventListener('click', function() { postIpc('plugin-open-dir'); });
    bar.appendChild(btnZip);
    bar.appendChild(btnDir);
    bar.appendChild(btnLink);
    bar.appendChild(btnReload);
    bar.appendChild(btnDirOpen);
    root.appendChild(bar);

    if (!pluginState.plugins.length) {
      root.appendChild(el('div', 'settings-empty-state', '尚未安装任何插件，可切换到「插件市场」浏览安装，或点击上方按钮从本地导入。'));
      return;
    }

    var list = el('div', 'plugin-list');
    pluginState.plugins.forEach(function(plugin) {
      var card = el('div', 'plugin-card' + (plugin.enabled ? ' is-enabled' : ''));
      card.setAttribute('data-plugin-card', plugin.id);

      var head = el('div', 'plugin-card-head');
      var titleBox = el('div', 'plugin-card-title-box');
      var titleLine = el('div', 'plugin-card-title-line');
      titleLine.appendChild(el('span', 'plugin-card-name', plugin.name));
      titleLine.appendChild(el('span', 'plugin-badge version', 'v' + plugin.version));
      titleLine.appendChild(el('span', 'plugin-badge tier', plugin.tier === 'capability' ? '声明能力' : '沙箱'));
      if (plugin.linked) titleLine.appendChild(el('span', 'plugin-badge link', '开发链接'));
      else if (plugin.source === 'official') titleLine.appendChild(el('span', 'plugin-badge official', '官方源'));
      else titleLine.appendChild(el('span', 'plugin-badge local', plugin.source || '本地'));
      titleBox.appendChild(titleLine);
      if (plugin.description) titleBox.appendChild(el('div', 'plugin-card-desc', plugin.description));
      head.appendChild(titleBox);

      var actions = el('div', 'plugin-card-actions');
      var toggleBtn = el('button', 'settings-action-btn' + (plugin.enabled ? ' has-update' : ''), plugin.enabled ? '已启用' : '已停用');
      toggleBtn.type = 'button';
      toggleBtn.setAttribute('data-plugin-toggle', plugin.id);
      toggleBtn.addEventListener('click', function() {
        postIpc('plugin-toggle:' + JSON.stringify({
          id: plugin.id,
          enable: !plugin.enabled,
          approvePermissions: false
        }));
      });
      var uninstallBtn = el('button', 'settings-action-btn danger', plugin.linked ? '取消链接' : '卸载');
      uninstallBtn.type = 'button';
      uninstallBtn.setAttribute('data-plugin-uninstall', plugin.id);
      uninstallBtn.addEventListener('click', function() {
        postIpc('plugin-uninstall:' + plugin.id);
      });
      actions.appendChild(toggleBtn);
      actions.appendChild(uninstallBtn);
      head.appendChild(actions);
      card.appendChild(head);

      var exts = (plugin.contributes && plugin.contributes.extensions) || [];
      if (exts.length) {
        var extRow = el('div', 'plugin-chips');
        exts.forEach(function(ext) { extRow.appendChild(el('span', 'plugin-chip ext', '.' + ext)); });
        card.appendChild(extRow);
      }

      card.appendChild(renderPermissionChips(plugin.permissions));

      if (plugin.error) {
        card.appendChild(el('div', 'plugin-alert error', '加载失败：' + plugin.error));
      }

      if (plugin.pendingPermissions && plugin.pendingPermissions.length) {
        var warn = el('div', 'plugin-alert warn');
        warn.appendChild(el('div', 'plugin-alert-text', '该插件请求以下尚未批准的新权限，当前已自动暂停：'));
        warn.appendChild(renderPermissionChips(plugin.pendingPermissions, 'warn'));
        var approveBtn = el('button', 'settings-action-btn has-update', '批准权限并启用');
        approveBtn.type = 'button';
        approveBtn.setAttribute('data-plugin-approve', plugin.id);
        approveBtn.addEventListener('click', function() {
          postIpc('plugin-toggle:' + JSON.stringify({
            id: plugin.id,
            enable: true,
            approvePermissions: true
          }));
        });
        warn.appendChild(approveBtn);
        card.appendChild(warn);
      }

      var commands = (plugin.contributes && plugin.contributes.commands) || [];
      if (plugin.enabled && commands.length) {
        var cmdRow = el('div', 'plugin-commands-row');
        commands.forEach(function(cmd) {
          var cBtn = el('button', 'settings-action-btn', '运行：' + cmd.title);
          cBtn.type = 'button';
          cBtn.setAttribute('data-plugin-run-cmd', plugin.id + ':' + cmd.id);
          cBtn.addEventListener('click', function() {
            runPluginCommand(plugin.id, cmd.id);
          });
          cmdRow.appendChild(cBtn);
        });
        card.appendChild(cmdRow);
      }

      var schema = plugin.settingsSchema || [];
      if (schema.length && !plugin.error) {
        var cfgBox = el('div', 'plugin-settings-box');
        schema.forEach(function(field) {
          var row = el('div', 'plugin-setting-row');
          row.appendChild(el('span', 'settings-label', field.label));
          var curVal = (plugin.settings && Object.prototype.hasOwnProperty.call(plugin.settings, field.key))
            ? plugin.settings[field.key]
            : field.default;
          if (field.type === 'boolean') {
            var seg = el('div', 'settings-seg');
            var onBtn = el('button', '', '开');
            onBtn.type = 'button';
            onBtn.setAttribute('aria-pressed', curVal ? 'true' : 'false');
            onBtn.addEventListener('click', function() {
              postIpc('plugin-set-setting:' + JSON.stringify({ id: plugin.id, key: field.key, value: true }));
            });
            var offBtn = el('button', '', '关');
            offBtn.type = 'button';
            offBtn.setAttribute('aria-pressed', curVal ? 'false' : 'true');
            offBtn.addEventListener('click', function() {
              postIpc('plugin-set-setting:' + JSON.stringify({ id: plugin.id, key: field.key, value: false }));
            });
            seg.appendChild(onBtn);
            seg.appendChild(offBtn);
            row.appendChild(seg);
          } else if (field.type === 'select') {
            var sel = document.createElement('select');
            sel.className = 'plugin-select';
            (field.options || []).forEach(function(optDef) {
              var opt = document.createElement('option');
              opt.value = optDef.value;
              opt.textContent = optDef.label;
              if (String(curVal) === String(optDef.value)) opt.selected = true;
              sel.appendChild(opt);
            });
            sel.addEventListener('change', function() {
              postIpc('plugin-set-setting:' + JSON.stringify({ id: plugin.id, key: field.key, value: sel.value }));
            });
            row.appendChild(sel);
          } else {
            var inp = document.createElement('input');
            inp.type = 'text';
            inp.className = 'plugin-text-input';
            inp.value = curVal === undefined || curVal === null ? '' : String(curVal);
            inp.addEventListener('change', function() {
              postIpc('plugin-set-setting:' + JSON.stringify({ id: plugin.id, key: field.key, value: inp.value }));
            });
            row.appendChild(inp);
          }
          cfgBox.appendChild(row);
        });
        card.appendChild(cfgBox);
      }

      list.appendChild(card);
    });
    root.appendChild(list);
  }

  function renderRegistriesEditor(container) {
    var box = el('div', 'plugin-registries-box');
    box.appendChild(el('div', 'settings-card-title', '插件市场源（仅支持 HTTPS，官方源同 ID 优先）'));

    var regs = (pluginState.registries || []).map(function(r) {
      return { id: r.id, name: r.name, url: r.url, builtin: !!r.builtin, enabled: !!r.enabled };
    });

    regs.forEach(function(src, idx) {
      var row = el('div', 'plugin-registry-row');
      var info = el('div', 'plugin-registry-info');
      info.appendChild(el('strong', '', src.name + (src.builtin ? '（内置）' : '')));
      info.appendChild(el('div', 'plugin-registry-url', src.url));
      row.appendChild(info);

      var btns = el('div', 'plugin-card-actions');
      var toggle = el('button', 'settings-action-btn', src.enabled ? '已启用' : '已停用');
      toggle.type = 'button';
      toggle.addEventListener('click', function() {
        regs[idx].enabled = !regs[idx].enabled;
        postIpc('plugin-registry-save:' + JSON.stringify(regs));
      });
      btns.appendChild(toggle);
      if (!src.builtin) {
        var del = el('button', 'settings-action-btn danger', '删除');
        del.type = 'button';
        del.addEventListener('click', function() {
          regs.splice(idx, 1);
          postIpc('plugin-registry-save:' + JSON.stringify(regs));
        });
        btns.appendChild(del);
      }
      row.appendChild(btns);
      box.appendChild(row);
    });

    var addForm = el('div', 'plugin-registry-add');
    var nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'plugin-text-input';
    nameInput.placeholder = '源名称（如：团队内部源）';
    var urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.className = 'plugin-text-input';
    urlInput.placeholder = 'https://.../registry.json';
    var addBtn = el('button', 'settings-action-btn has-update', '添加源');
    addBtn.type = 'button';
    addBtn.addEventListener('click', function() {
      var name = nameInput.value.trim();
      var url = urlInput.value.trim();
      if (!name || !url) {
        showNotice('请填写市场源名称与 HTTPS 地址', true);
        return;
      }
      var slug = 'src-' + Date.now().toString(36);
      regs.push({ id: slug, name: name, url: url, builtin: false, enabled: true });
      postIpc('plugin-registry-save:' + JSON.stringify(regs));
    });
    addForm.appendChild(nameInput);
    addForm.appendChild(urlInput);
    addForm.appendChild(addBtn);
    box.appendChild(addForm);
    container.appendChild(box);
  }

  function renderMarketplaceUi() {
    var root = document.getElementById('plugins-marketplace-root');
    if (!root) return;
    root.textContent = '';

    var bar = el('div', 'plugins-toolbar market-toolbar');
    var search = document.createElement('input');
    search.type = 'search';
    search.id = 'market-search-input';
    search.className = 'settings-search-input market-search';
    search.placeholder = '搜索插件名称、后缀（如 proto）或标签…';
    search.value = marketUi.query;
    search.addEventListener('input', function() {
      marketUi.query = search.value;
      renderMarketplaceUi();
      var refocused = document.getElementById('market-search-input');
      if (refocused) {
        refocused.focus();
        try { refocused.setSelectionRange(refocused.value.length, refocused.value.length); } catch (e) {}
      }
    });
    bar.appendChild(search);

    var refreshBtn = el('button', 'settings-action-btn', marketUi.loading ? '拉取中…' : '刷新市场');
    refreshBtn.type = 'button';
    refreshBtn.disabled = !!marketUi.loading;
    refreshBtn.addEventListener('click', function() {
      marketUi.loading = true;
      renderMarketplaceUi();
      postIpc('plugin-registry-fetch:1');
    });
    var regBtn = el('button', 'settings-action-btn', marketUi.showRegistries ? '收起源管理' : '管理市场源');
    regBtn.type = 'button';
    regBtn.addEventListener('click', function() {
      marketUi.showRegistries = !marketUi.showRegistries;
      renderMarketplaceUi();
    });
    bar.appendChild(refreshBtn);
    bar.appendChild(regBtn);
    root.appendChild(bar);

    var cats = el('div', 'market-categories');
    ['all', 'format', 'highlight', 'theme', 'tool'].forEach(function(cat) {
      var pill = el('button', 'market-cat-btn' + (marketUi.category === cat ? ' active' : ''), CATEGORY_LABELS[cat]);
      pill.type = 'button';
      pill.addEventListener('click', function() {
        marketUi.category = cat;
        renderMarketplaceUi();
      });
      cats.appendChild(pill);
    });
    root.appendChild(cats);

    if (marketUi.showRegistries) {
      renderRegistriesEditor(root);
    }

    var failedSources = (marketState.sources || []).filter(function(s) { return !s.ok; });
    if (failedSources.length) {
      var errText = failedSources.map(function(s) { return s.name + '：' + (s.error || '拉取失败'); }).join('；');
      root.appendChild(el('div', 'plugin-alert warn', '部分市场源暂时不可用（可开启更新镜像或改用本地导入）：' + errText));
    }

    var q = marketUi.query.trim().toLowerCase();
    var items = (marketState.plugins || []).filter(function(item) {
      if (marketUi.category !== 'all' && item.category !== marketUi.category) return false;
      if (!q) return true;
      var hay = [
        item.id, item.name, item.author, item.summary,
        (item.tags || []).join(' '),
        (item.extensions || []).join(' ')
      ].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });

    if (!items.length) {
      var emptyMsg = marketUi.loading
        ? '正在拉取插件市场索引…'
        : ((marketState.plugins || []).length === 0
          ? '当前暂无市场索引数据。点击「刷新市场」联网获取，或前往「已安装插件」导入本地插件包。'
          : '没有匹配筛选条件的插件');
      root.appendChild(el('div', 'settings-empty-state', emptyMsg));
      return;
    }

    var list = el('div', 'plugin-list');
    items.forEach(function(item) {
      var installed = findPluginById(item.id);
      var hasUpdate = !!(installed && compareSemver(item.latestVersion, installed.version) > 0);
      var compat = compareSemver(pluginState.appVersion, item.minAppVersion) >= 0;
      var busy = marketUi.installing[item.id] === 'installing';

      var card = el('div', 'plugin-card');
      card.setAttribute('data-market-card', item.id);

      var head = el('div', 'plugin-card-head');
      var titleBox = el('div', 'plugin-card-title-box');
      var titleLine = el('div', 'plugin-card-title-line');
      titleLine.appendChild(el('span', 'plugin-card-name', item.name));
      titleLine.appendChild(el('span', 'plugin-badge version', 'v' + item.latestVersion));
      titleLine.appendChild(el('span', 'plugin-badge tier', item.tier === 'capability' ? '声明能力' : '沙箱'));
      titleLine.appendChild(el('span', 'plugin-badge ' + (item.official ? 'official' : 'local'), item.official ? '官方源' : ('第三方：' + item.sourceName)));
      titleBox.appendChild(titleLine);
      if (item.summary) titleBox.appendChild(el('div', 'plugin-card-desc', item.summary));
      head.appendChild(titleBox);

      var actions = el('div', 'plugin-card-actions');
      var btnLabel = busy ? '安装中…' : (!compat ? ('需 v' + item.minAppVersion + '+') : (hasUpdate ? '升级' : (installed ? '已安装' : '安装')));
      var actBtn = el('button', 'settings-action-btn' + ((!installed || hasUpdate) && compat ? ' has-update' : ''), btnLabel);
      actBtn.type = 'button';
      actBtn.disabled = busy || !compat || (!!installed && !hasUpdate);
      actBtn.setAttribute('data-market-install', item.id);
      actBtn.addEventListener('click', function() {
        marketUi.selectedId = marketUi.selectedId === item.id ? '' : item.id;
        renderMarketplaceUi();
      });
      actions.appendChild(actBtn);
      head.appendChild(actions);
      card.appendChild(head);

      if (item.extensions && item.extensions.length) {
        var extRow = el('div', 'plugin-chips');
        item.extensions.forEach(function(ext) { extRow.appendChild(el('span', 'plugin-chip ext', '.' + ext)); });
        card.appendChild(extRow);
      }

      card.appendChild(renderPermissionChips(item.permissions));

      if (marketUi.selectedId === item.id && compat) {
        var confirmBox = el('div', 'plugin-confirm-box');
        confirmBox.appendChild(el('div', 'plugin-confirm-meta', '来源：' + item.sourceName + ' · SHA256：' + String(item.sha256 || '').slice(0, 16) + '…'));
        confirmBox.appendChild(el('div', 'plugin-confirm-meta',
          (item.permissions && item.permissions.length)
            ? '安装并启用将授予上述声明权限，请确认来源可信。'
            : '该插件为纯沙箱插件，不请求任何敏感权限。'));
        var confirmActions = el('div', 'plugin-card-actions');
        var goBtn = el('button', 'settings-action-btn has-update', hasUpdate ? '确认升级' : '确认安装');
        goBtn.type = 'button';
        goBtn.setAttribute('data-market-confirm-install', item.id);
        goBtn.addEventListener('click', function() {
          marketUi.selectedId = '';
          marketUi.installing[item.id] = 'installing';
          renderMarketplaceUi();
          postIpc('plugin-install-market:' + JSON.stringify({
            id: item.id,
            approvePermissions: true
          }));
        });
        var cancelBtn = el('button', 'settings-action-btn', '取消');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', function() {
          marketUi.selectedId = '';
          renderMarketplaceUi();
        });
        confirmActions.appendChild(cancelBtn);
        confirmActions.appendChild(goBtn);
        confirmBox.appendChild(confirmActions);
        card.appendChild(confirmBox);
      }

      list.appendChild(card);
    });
    root.appendChild(list);
  }

  window.__setPlugins = function(data) {
    pluginState = data || { appVersion: '2.0.1', activeTheme: null, registries: [], plugins: [] };
    syncPluginStylesAndThemes();
    updateNavBadges();
    renderInstalledPluginsUi();
    renderMarketplaceUi();
    if (state.activeFileExt && dom.ta && !M.inEdit()) {
      renderActiveDocumentWithPlugin(dom.ta.value);
    }
  };

  window.__setPluginMarket = function(cache) {
    marketState = cache || { fetchedAtUnix: 0, sources: [], plugins: [] };
    marketUi.loading = false;
    updateNavBadges();
    renderMarketplaceUi();
  };

  window.__onPluginInstallState = function(id, status) {
    if (status === 'installing') marketUi.installing[id] = 'installing';
    else delete marketUi.installing[id];
    renderMarketplaceUi();
  };

  M.onSettingsTabChanged = function(tabId) {
    if (tabId === 'marketplace' && !marketUi.fetchedOnce) {
      marketUi.fetchedOnce = true;
      marketUi.loading = true;
      renderMarketplaceUi();
      postIpc('plugin-registry-fetch:0');
    }
  };
})(window.__mdp);
