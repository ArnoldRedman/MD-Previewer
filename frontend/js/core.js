window.__mdp = window.__mdp || {};

(function(M) {
  // 渲染期由 Rust 注入的界面文案与特性开关，全部集中在这里读取
  var CFG = window.__mdPreviewerConfig;
  M.CFG = CFG;

  window.addEventListener('error', function(e) {
    var msg = 'JS Error: ' + (e.message || 'unknown') + ' at ' + (e.filename || '') + ':' + (e.lineno || 0) + ':' + (e.colno || 0);
    if (window.ipc) window.ipc.postMessage('log-error:' + msg);
  });
  window.addEventListener('unhandledrejection', function(e) {
    var reason = e.reason ? (e.reason.stack || e.reason.message || String(e.reason)) : 'unknown';
    if (window.ipc) window.ipc.postMessage('log-error:Unhandled Rejection: ' + reason);
  });

  var icons = {
    edit: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
    view: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
    open: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6A2 2 0 0 1 18.45 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    // 记住阅读位置：书签描边是没记住，记住后由 CSS 变实心
    remember: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h10a1 1 0 0 1 1 1v17l-6-4-6 4V4a1 1 0 0 1 1-1z"/></svg>',
    print: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
    exportDoc: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    zoom: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M8 11h6"/><path d="M11 8v6"/></svg>',
    sidebar: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/></svg>',
    settings: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    up: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    split: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="3" x2="12" y2="21"/></svg>',
    stripeFolder: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    stripeRecent: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>',
    stripeOutline: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="20" y2="6"/><line x1="11" y1="12" x2="20" y2="12"/><line x1="11" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r="1"/><circle cx="7.5" cy="12" r="1"/><circle cx="7.5" cy="18" r="1"/></svg>',
    sbUp: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></svg>',
    sbOpenFolder: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6A2 2 0 0 1 18.45 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></svg>',
    sbLocate: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="6"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg>',
    sbCollapse: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 4 5 5 5-5"/><path d="m7 20 5-5 5 5"/><line x1="4" y1="12" x2="20" y2="12"/></svg>',
    sbRefresh: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>',
    treeChevron: '<svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 4 4 4-4 4"/></svg>',
    treeFolder: '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><path d="M1.5 3A1.5 1.5 0 0 1 3 1.5h3.17a1.5 1.5 0 0 1 1.06.44l.83.83c.14.14.33.23.53.23H13A1.5 1.5 0 0 1 14.5 4.5v8A1.5 1.5 0 0 1 13 14H3a1.5 1.5 0 0 1-1.5-1.5V3z"/></svg>',
    treeFile: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 1.5h5l3.5 3.5v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z"/><path d="M9 1.5V5h3.5"/></svg>',
    tabPin: '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.8 2.2 13.8 6.2l-1.5 1.5-.8-.8-2.6 2.6.5 2-1.1 1.1L5.8 10 2.5 13.3 2.7 13.5 6 10.2 3.4 7.7l1.1-1.1 2 .5 2.6-2.6-.8-.8z"/></svg>'
  };
  M.icons = icons;

  var dom = {
    btnOpen: document.getElementById('btn-open'),
    btnSearch: document.getElementById('btn-search'),
    btnRemember: document.getElementById('btn-remember'),
    docNotice: document.getElementById('doc-notice'),
    docNoticeAction: document.getElementById('doc-notice-action'),
    conflictNotice: document.getElementById('conflict-notice'),
    conflictOverwrite: document.getElementById('conflict-overwrite'),
    conflictReload: document.getElementById('conflict-reload'),
    btnToggle: document.getElementById('btn-toggle'),
    btnSplit: document.getElementById('btn-split'),
    btnPrint: document.getElementById('btn-print'),
    exportControl: document.getElementById('export-control'),
    btnExport: document.getElementById('btn-export'),
    exportPopover: document.getElementById('export-popover'),
    btnCopyRich: document.getElementById('btn-copy-rich'),
    btnExportHtml: document.getElementById('btn-export-html'),
    btnExportImage: document.getElementById('btn-export-image'),
    exportImageModal: document.getElementById('export-image-modal'),
    exportImageBackdrop: document.getElementById('export-image-backdrop'),
    exportImageCancel: document.getElementById('export-image-cancel'),
    exportImageConfirm: document.getElementById('export-image-confirm'),
    toastEl: document.getElementById('mdp-toast'),
    btnZoom: document.getElementById('btn-zoom'),
    btnZoomOut: document.getElementById('btn-zoom-out'),
    btnZoomReset: document.getElementById('btn-zoom-reset'),
    btnZoomIn: document.getElementById('btn-zoom-in'),
    zoomControl: document.getElementById('zoom-control'),
    btnSettings: document.getElementById('btn-settings'),
    settingsControl: document.getElementById('settings-control'),
    settingsModal: document.getElementById('settings-modal'),
    settingsBackdrop: document.getElementById('settings-backdrop'),
    settingsClose: document.getElementById('settings-close'),
    settingsSearch: document.getElementById('settings-search'),
    settingsBody: document.getElementById('settings-body'),
    settingsSearchEmpty: document.getElementById('settings-search-empty'),
    btnSidebar: document.getElementById('btn-sidebar'),
    sidebarEl: document.getElementById('sidebar'),
    sidebarPeekEdge: document.getElementById('sidebar-peek-edge'),
    sidebarTitleEl: document.getElementById('sidebar-title'),
    sidebarActionsEl: document.getElementById('sidebar-actions'),
    sidebarRootBar: document.getElementById('sidebar-root-bar'),
    sidebarRootName: document.getElementById('sidebar-root-name'),
    btnSidebarUp: document.getElementById('btn-sidebar-up'),
    btnSidebarOpenFolder: document.getElementById('btn-sidebar-open-folder'),
    btnSidebarLocate: document.getElementById('btn-sidebar-locate'),
    btnSidebarCollapse: document.getElementById('btn-sidebar-collapse'),
    btnSidebarRefresh: document.getElementById('btn-sidebar-refresh'),
    sidebarFilterWrap: document.getElementById('sidebar-filter-wrap'),
    sidebarFilterInput: document.getElementById('sidebar-filter'),
    sidebarList: document.getElementById('sidebar-list'),
    sidebarFooter: document.getElementById('sidebar-footer'),
    sidebarClearRecent: document.getElementById('sidebar-clear-recent'),
    sidebarTooltip: document.getElementById('sidebar-tooltip'),
    bmGutterBtn: document.getElementById('bm-gutter-btn'),
    sidebarResizer: document.getElementById('sidebar-resizer'),
    recentContextMenu: document.getElementById('recent-context-menu'),
    folderContextMenu: document.getElementById('folder-context-menu'),
    inputModal: document.getElementById('input-modal'),
    inputModalBackdrop: document.getElementById('input-modal-backdrop'),
    inputModalForm: document.getElementById('input-modal-form'),
    inputModalTitle: document.getElementById('input-modal-title'),
    inputModalField: document.getElementById('input-modal-field'),
    inputModalError: document.getElementById('input-modal-error'),
    inputModalCancel: document.getElementById('input-modal-cancel'),
    findInput: document.getElementById('find-input'),
    findState: document.getElementById('find-state'),
    findPrev: document.getElementById('find-prev'),
    findNext: document.getElementById('find-next'),
    findClose: document.getElementById('find-close'),
    tabsEl: document.getElementById('tabs'),
    docStats: document.getElementById('doc-stats'),
    btnEncoding: document.getElementById('btn-encoding'),
    encodingPopover: document.getElementById('encoding-popover'),
    tabOpen: document.getElementById('tab-open'),
    ta: document.getElementById('editor'),
    previewEl: document.getElementById('preview'),
    splitResizer: document.getElementById('split-resizer'),
    tabContextMenu: document.getElementById('tab-context-menu'),
    tabSwitcher: document.getElementById('tab-switcher'),
    tabSwitcherList: document.getElementById('tab-switcher-list'),
    quickOpen: document.getElementById('quick-open'),
    quickOpenBackdrop: document.getElementById('quick-open-backdrop'),
    quickOpenInput: document.getElementById('quick-open-input'),
    quickOpenList: document.getElementById('quick-open-list'),
    lightbox: document.getElementById('lightbox'),
    lbImg: document.getElementById('lb-img'),
    lbCaption: document.getElementById('lb-caption'),
    lbPrev: document.getElementById('lb-prev'),
    lbNext: document.getElementById('lb-next'),
    lbCounter: document.getElementById('lb-counter'),
    lbClose: document.getElementById('lb-close'),
    lbZoomIn: document.getElementById('lb-zoom-in'),
    lbZoomOut: document.getElementById('lb-zoom-out'),
    lbZoomReset: document.getElementById('lb-zoom-reset'),
    btnUpdateAvailable: document.getElementById('btn-update-available'),
    btnCheckUpdate: document.getElementById('btn-check-update'),
    updateStatusMsg: document.getElementById('update-status-msg'),
    updateModal: document.getElementById('update-modal'),
    updateBackdrop: document.getElementById('update-backdrop'),
    updateClose: document.getElementById('update-close'),
    updateBadge: document.getElementById('update-badge'),
    updateReleaseName: document.getElementById('update-release-name'),
    updateNotesBox: document.getElementById('update-notes-box'),
    updateProgressTip: document.getElementById('update-progress-tip'),
    updateProgress: document.getElementById('update-progress'),
    updateProgressFill: document.getElementById('update-progress-fill'),
    updateProgressMeta: document.getElementById('update-progress-meta'),
    btnDoUpdate: document.getElementById('btn-do-update'),
    btnViewRelease: document.getElementById('btn-view-release'),
    btnDismissUpdate: document.getElementById('btn-dismiss-update'),
    shortcutHint: document.getElementById('shortcut-hint')
  };
  M.dom = dom;

  M.CONST = {
    TOOLTIP_DELAY_MS: 300,
    COPY_FLASH_MS: 1500,
    AUTHOR_FLASH_MS: 1200,
    OVERLAY_MARGIN_PX: 8,
    OUTLINE_ACTIVE_OFFSET_PX: 120,
    ZOOM_STEP: 10,
    LIVE_RENDER_DEBOUNCE_MS: 150,
    AUTOSAVE_DEBOUNCE_MS: 700
  };

  var state = {
    dirty: false,
    autosavePaused: false,
    activeTabId: 0,
    currentTabs: [],
    contentInstalled: false,
    pendingRestoreProgress: null,
    zoomPercent: 100,
    rememberPosition: false,
    disableAllShortcuts: false,
    disabledShortcuts: [],
    customShortcuts: {},
    updateMirror: false,
    updateDownloading: false,
    sidebarData: { root: '', rootName: '', canGoUp: false, folder: [], recent: [] },
    sidebarSection: 'folder',
    selectedSidebarPath: '',
    sidebarFilterQuery: '',
    outlineHeadings: [],
    lastOutlineActiveId: '',
    findHits: [],
    editorFindHits: [],
    findHitsTruncated: false,
    currentFindHit: -1,
    lastFindQuery: ''
  };
  M.state = state;

  var L_EDIT = CFG.btnEditJs;
  var STAT_WORDS = CFG.statWordsJs;
  var STAT_CHARS = CFG.statCharsJs;
  var ZOOM_STORAGE_KEY = 'md-previewer-content-zoom-v1';
  var ZOOM_MIN = 70;
  var ZOOM_MAX = 200;

  // 事件委托统一取命中元素；e.target 可能是文本节点或没有 closest 的对象
  M.hit = function(e, selector) {
    var target = e.target;
    return target && target.closest ? target.closest(selector) : null;
  };

  M.isShortcutEnabled = function(id) {
    if (state.disableAllShortcuts) return false;
    if (state.disabledShortcuts.indexOf(id) >= 0) return false;
    return true;
  };

  M.inEdit = function() {
    return document.body.classList.contains('editing');
  };

  // 路径太长，只留目录部分（Windows 和 POSIX 分隔符都要认），太长就从左边截
  M.parentFolder = function(path) {
    var cut = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
    var folder = cut > 0 ? path.slice(0, cut) : path;
    return folder.length > 42 ? '…' + folder.slice(-41) : folder;
  };

  // 页面由 with_html 载入，不是安全上下文，navigator.clipboard 未必可用，所以留一条 execCommand 退路
  function copyFallback(text) {
    var holder = document.createElement('textarea');
    holder.value = text;
    holder.setAttribute('readonly', '');
    holder.style.position = 'fixed';
    holder.style.top = '-1000px';
    document.body.appendChild(holder);
    holder.select();
    var ok;
    try {
      ok = document.execCommand('copy');
    } catch (err) {
      ok = false;
    }
    document.body.removeChild(holder);
    return ok;
  }

  M.copyText = function(text, callback) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function() {
        if (callback) callback();
      }, function() {
        if (copyFallback(text) && callback) callback();
      });
    } else {
      if (copyFallback(text) && callback) callback();
    }
  };

  if (dom.btnOpen) dom.btnOpen.innerHTML = icons.open;
  if (dom.btnSearch) dom.btnSearch.innerHTML = icons.search;
  if (dom.btnRemember) dom.btnRemember.innerHTML = icons.remember;
  if (dom.btnToggle) dom.btnToggle.innerHTML = icons.edit;
  if (dom.btnSplit) dom.btnSplit.innerHTML = icons.split;
  if (dom.btnPrint) dom.btnPrint.innerHTML = icons.print;
  if (dom.btnExport) dom.btnExport.innerHTML = icons.exportDoc;
  if (dom.btnZoom) dom.btnZoom.innerHTML = icons.zoom;
  if (dom.btnSettings) dom.btnSettings.innerHTML = icons.settings;
  if (dom.btnSidebar) dom.btnSidebar.innerHTML = icons.sidebar;
  if (dom.findPrev) dom.findPrev.innerHTML = icons.up;
  if (dom.findNext) dom.findNext.innerHTML = icons.down;
  if (dom.findClose) dom.findClose.innerHTML = icons.close;
  if (dom.sidebarEl) {
    var stripeFolder = dom.sidebarEl.querySelector('.stripe-btn[data-sidebar-section="folder"]');
    var stripeRecent = dom.sidebarEl.querySelector('.stripe-btn[data-sidebar-section="recent"]');
    var stripeOutline = dom.sidebarEl.querySelector('.stripe-btn[data-sidebar-section="outline"]');
    if (stripeFolder) stripeFolder.innerHTML = icons.stripeFolder;
    if (stripeRecent) stripeRecent.innerHTML = icons.stripeRecent;
    if (stripeOutline) stripeOutline.innerHTML = icons.stripeOutline;
  }
  if (dom.btnSidebarUp) dom.btnSidebarUp.innerHTML = icons.sbUp;
  if (dom.btnSidebarOpenFolder) dom.btnSidebarOpenFolder.innerHTML = icons.sbOpenFolder;
  if (dom.btnSidebarLocate) dom.btnSidebarLocate.innerHTML = icons.sbLocate;
  if (dom.btnSidebarCollapse) dom.btnSidebarCollapse.innerHTML = icons.sbCollapse;
  if (dom.btnSidebarRefresh) dom.btnSidebarRefresh.innerHTML = icons.sbRefresh;

  function showExternalConflictNotice(show) {
    if (dom.conflictNotice) dom.conflictNotice.style.display = show ? 'flex' : 'none';
  }
  M.showExternalConflictNotice = showExternalConflictNotice;
  window.__showExternalConflictNotice = showExternalConflictNotice;

  if (dom.docNoticeAction) {
    // 提示条上的出口：这个标签之后都按 Markdown 渲染（可能较慢）
    dom.docNoticeAction.addEventListener('click', function() {
      window.ipc.postMessage('render-markdown-anyway');
    });
  }
  if (dom.conflictOverwrite) {
    dom.conflictOverwrite.addEventListener('click', function() {
      showExternalConflictNotice(false);
      if (M.save) M.save();
    });
  }
  if (dom.conflictReload) {
    dom.conflictReload.addEventListener('click', function() {
      showExternalConflictNotice(false);
      if (M.cancelPendingAutosave) M.cancelPendingAutosave();
      state.autosavePaused = false;
      if (window.ipc) window.ipc.postMessage('external-change:discard');
    });
  }

  // 大 Markdown 的顶层块在 Rust 侧按组包了 .mdp-md-chunk，屏外的组不参与布局。
  // 预估高度直接决定总高度（也就是滚动条和阅读位置比例），所以拿第一组的实测高当基准。
  function calibrateMarkdownChunks() {
    var first = dom.previewEl.querySelector('.mdp-md-chunk');
    if (!first) {
      dom.previewEl.style.removeProperty('--md-chunk-height');
      state.pendingRestoreProgress = null;
      return;
    }
    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        // 只在文档停在顶部时校准：这时第一组一定排过版，量到的是真实高度
        if (window.scrollY <= 1) {
          var height = Math.round(first.getBoundingClientRect().height);
          if (height > 0) dom.previewEl.style.setProperty('--md-chunk-height', height + 'px');
        }
        // 校准改了总高度，记住阅读位置的那次恢复要按新总高度重新落一次
        if (state.pendingRestoreProgress !== null) {
          var progress = state.pendingRestoreProgress;
          state.pendingRestoreProgress = null;
          restoreScrollProgress(progress);
        }
      });
    });
  }
  M.calibrateMarkdownChunks = calibrateMarkdownChunks;

  var SINGLE_SPACE = /^\s$/u;
  // 字数统计只是状态栏展示：十四 MB 的文档一次扫完要几百毫秒，按时间片在空闲时间算
  var STATS_SLICE_MS = 8;
  var statsToken = 0;
  function updateDocumentStats(raw) {
    var text = String(raw || '');
    var segmenter = (typeof Intl !== 'undefined' && Intl.Segmenter)
      ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      : null;
    var items = (segmenter ? segmenter.segment(text) : text)[Symbol.iterator]();
    var token = (statsToken = statsToken + 1);
    var words = 0;
    var chars = 0;
    var idle = window.requestIdleCallback || function(fn) { return setTimeout(fn, 0); };
    idle(function count() {
      var deadline = performance.now() + STATS_SLICE_MS;
      var ticks = 0;
      for (;;) {
        var step = items.next();
        if (step.done) {
          if (token === statsToken) {
            var number = new Intl.NumberFormat().format;
            dom.docStats.textContent =
              number(words) + ' ' + STAT_WORDS + ' · ' + number(chars) + ' ' + STAT_CHARS;
          }
          return;
        }
        var segment = segmenter ? step.value.segment : step.value;
        chars += 1;
        if (!(segment.length === 1 && SINGLE_SPACE.test(segment))) words += 1;
        // 每 4096 段看一次时钟，避免 performance.now() 成为统计本身的开销
        if ((ticks++ & 0xfff) === 0 && performance.now() > deadline) {
          if (token === statsToken) idle(count);
          return;
        }
      }
    });
  }
  M.updateDocumentStats = updateDocumentStats;

  function loadZoomPercent() {
    try {
      var stored = Number(localStorage.getItem(ZOOM_STORAGE_KEY));
      if (Number.isFinite(stored) && stored >= ZOOM_MIN && stored <= ZOOM_MAX) return stored;
    } catch (_) {}
    return 100;
  }
  M.loadZoomPercent = loadZoomPercent;

  function applyZoom(percent, persist) {
    state.zoomPercent = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, percent));
    document.documentElement.style.setProperty('--content-scale', String(state.zoomPercent / 100));
    if (dom.btnZoomReset) dom.btnZoomReset.textContent = state.zoomPercent + '%';
    if (persist) {
      // 记住阅读位置的文件：缩放跟着书签按路径存，不写全局默认值
      if (state.rememberPosition && state.activeTabId) {
        window.ipc.postMessage('reading-zoom:' + state.activeTabId + ':' + state.zoomPercent);
      } else {
        try { localStorage.setItem(ZOOM_STORAGE_KEY, String(state.zoomPercent)); } catch (_) {}
      }
    }
    if (M.inEdit() && M.autoResize) M.autoResize();
    if (M.invalidateSplitAnchors) M.invalidateSplitAnchors();
  }
  M.applyZoom = applyZoom;

  function changeZoom(delta) {
    applyZoom(state.zoomPercent + delta, true);
  }
  M.changeZoom = changeZoom;

  function currentScrollProgress() {
    var root = document.documentElement;
    var max = Math.max(root.scrollHeight - window.innerHeight, 0);
    var y = window.scrollY || root.scrollTop || 0;
    return max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
  }
  M.currentScrollProgress = currentScrollProgress;

  function restoreScrollProgress(progress) {
    function restore() {
      var max = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
      window.scrollTo(window.scrollX || 0, max * progress);
    }
    restore();
    requestAnimationFrame(function() {
      restore();
      requestAnimationFrame(restore);
    });
  }
  M.restoreScrollProgress = restoreScrollProgress;

  // 阅读位置：滚动停下来后上报一次比例，只给已记住位置的文件落盘
  var SCROLL_REPORT_DEBOUNCE_MS = 250;
  var SCROLL_REPORT_SETTLE_MS = 400;
  var scrollReportTimer = 0;
  var suppressScrollReports = false;
  var pendingScrollReport = '';
  window.addEventListener('scroll', function() {
    if (suppressScrollReports || !state.activeTabId) return;
    pendingScrollReport = state.activeTabId + ':' + currentScrollProgress().toFixed(4);
    if (scrollReportTimer) clearTimeout(scrollReportTimer);
    scrollReportTimer = setTimeout(function() {
      scrollReportTimer = 0;
      if (!pendingScrollReport) return;
      window.ipc.postMessage('reading-progress:' + pendingScrollReport);
      pendingScrollReport = '';
    }, SCROLL_REPORT_DEBOUNCE_MS);
  }, { passive: true });

  // 换文档：既要结束上一份的上报，也要吃掉归零/恢复产生的滚动事件
  function beginDocumentSwitch() {
    suppressScrollReports = true;
    if (scrollReportTimer) {
      clearTimeout(scrollReportTimer);
      scrollReportTimer = 0;
    }
    pendingScrollReport = '';
    setTimeout(function() { suppressScrollReports = false; }, SCROLL_REPORT_SETTLE_MS);
  }
  M.beginDocumentSwitch = beginDocumentSwitch;

  // 书签按钮：高亮（实心）表示这个文件下次从上次的位置打开，灰色则从头打开
  var L_REMEMBER = CFG.btnRememberJs;
  var L_REMEMBER_CLEAR = CFG.btnRememberClearJs;
  function applyRememberState() {
    if (!dom.btnRemember) return;
    dom.btnRemember.classList.toggle('on', state.rememberPosition);
    dom.btnRemember.setAttribute('aria-pressed', state.rememberPosition ? 'true' : 'false');
    var label = state.rememberPosition ? L_REMEMBER_CLEAR : L_REMEMBER;
    dom.btnRemember.title = label;
    dom.btnRemember.setAttribute('aria-label', label);
  }
  window.__setRememberPosition = function(on) {
    state.rememberPosition = !!on;
    applyRememberState();
  };
  if (dom.btnRemember) {
    applyRememberState();
    dom.btnRemember.addEventListener('click', function() {
      window.ipc.postMessage(
        'remember-position:' + (state.rememberPosition ? '0' : '1') + '\n' +
        currentScrollProgress().toFixed(4) + '\n' + state.zoomPercent
      );
    });
  }

  applyZoom(loadZoomPercent(), false);
  updateDocumentStats(dom.ta ? dom.ta.value : '');

  var currentEncoding = (dom.btnEncoding && dom.btnEncoding.textContent.trim()) || 'UTF-8';
  function setEncodingUi(enc) {
    if (!enc) return;
    currentEncoding = enc;
    if (dom.btnEncoding) dom.btnEncoding.textContent = enc;
    if (!dom.encodingPopover) return;
    var options = dom.encodingPopover.querySelectorAll('[data-encoding]');
    for (var i = 0; i < options.length; i++) {
      options[i].classList.toggle('active', options[i].getAttribute('data-encoding') === enc);
    }
    // 转换组里当前编码没有意义，置灰防止误点
    var converts = dom.encodingPopover.querySelectorAll('[data-convert-encoding]');
    for (var j = 0; j < converts.length; j++) {
      converts[j].disabled = converts[j].getAttribute('data-convert-encoding') === enc;
    }
  }
  setEncodingUi(currentEncoding);
  window.__setEncoding = setEncodingUi;

  if (dom.btnEncoding && dom.encodingPopover) {
    dom.btnEncoding.addEventListener('click', function() {
      var isOpen = dom.encodingPopover.style.display !== 'none';
      dom.encodingPopover.style.display = isOpen ? 'none' : 'block';
    });
    dom.encodingPopover.addEventListener('click', function(e) {
      var convert = e.target.closest('[data-convert-encoding]');
      if (convert) {
        dom.encodingPopover.style.display = 'none';
        if (M.convertEncoding) M.convertEncoding(convert.getAttribute('data-convert-encoding'));
        return;
      }
      if (e.target.closest('#btn-save-as')) {
        dom.encodingPopover.style.display = 'none';
        if (M.saveAs) M.saveAs();
        return;
      }
      var opt = e.target.closest('[data-encoding]');
      if (opt) {
        var enc = opt.getAttribute('data-encoding');
        dom.encodingPopover.style.display = 'none';
        if (enc && enc !== currentEncoding && window.ipc) {
          // 先把未保存的编辑写回再切换编码重读；Rust 按消息顺序处理，保存一定先落盘
          if (state.dirty && M.save) M.save();
          window.ipc.postMessage('set-encoding:' + enc);
        }
      }
    });
  }

  document.addEventListener('contextmenu', function(e) {
    if (!M.inEdit() || e.target !== dom.ta) e.preventDefault();
  });

  M.setDirty = function(d) {
    if (state.dirty === d) return;
    state.dirty = d;
    window.ipc.postMessage(d ? 'dirty:1' : 'dirty:0');
  };

  if (dom.btnZoomOut) dom.btnZoomOut.addEventListener('click', function() { changeZoom(-M.CONST.ZOOM_STEP); });
  if (dom.btnZoomReset) dom.btnZoomReset.addEventListener('click', function() { applyZoom(100, true); });
  if (dom.btnZoomIn) dom.btnZoomIn.addEventListener('click', function() { changeZoom(M.CONST.ZOOM_STEP); });
  if (dom.btnPrint) {
    dom.btnPrint.addEventListener('click', function() {
      if (M.inEdit() && M.leaveEdit) M.leaveEdit();
      // Route through Rust: WKWebView ignores window.print(); wry's
      // WebView::print() calls the right native API on each platform.
      setTimeout(function() { window.ipc.postMessage('print'); }, 0);
    });
  }

  // 所有浮层的统一关闭入口：Escape 和点击空白处都走这里，新增浮层只需登记一处
  function closeAllOverlays() {
    var closed = false;
    if (dom.encodingPopover && dom.encodingPopover.style.display !== 'none') { dom.encodingPopover.style.display = 'none'; closed = true; }
    if (dom.zoomControl && dom.zoomControl.classList.contains('open')) { dom.zoomControl.classList.remove('open'); closed = true; }
    if (dom.exportControl && dom.exportControl.classList.contains('open')) { dom.exportControl.classList.remove('open'); closed = true; }
    if (dom.exportImageModal && dom.exportImageModal.style.display !== 'none') { dom.exportImageModal.style.display = 'none'; closed = true; }
    if ((M.isSettingsOpen && M.isSettingsOpen()) || (dom.settingsControl && dom.settingsControl.classList.contains('open'))) {
      if (M.closeSettingsModal) M.closeSettingsModal();
      else {
        if (dom.settingsControl) dom.settingsControl.classList.remove('open');
        if (M.cancelShortcutRecording) M.cancelShortcutRecording();
      }
      closed = true;
    }
    if (dom.tabContextMenu && dom.tabContextMenu.style.display !== 'none' && M.hideTabContextMenu) { M.hideTabContextMenu(); closed = true; }
    if (dom.recentContextMenu && dom.recentContextMenu.style.display !== 'none' && M.hideRecentContextMenu) { M.hideRecentContextMenu(); closed = true; }
    if (dom.folderContextMenu && dom.folderContextMenu.style.display !== 'none' && M.hideFolderContextMenu) { M.hideFolderContextMenu(); closed = true; }
    if (dom.inputModal && dom.inputModal.style.display !== 'none' && M.hideInputModal) { M.hideInputModal(); closed = true; }
    if (dom.lightbox && dom.lightbox.style.display !== 'none' && M.closeLightbox) { M.closeLightbox(); closed = true; }
    if (dom.updateModal && dom.updateModal.style.display !== 'none' && M.hideUpdateModal) { M.hideUpdateModal(); closed = true; }
    if (M.isQuickOpenVisible && M.isQuickOpenVisible() && M.hideQuickOpen) { M.hideQuickOpen(); closed = true; }
    if (document.body.classList.contains('sidebar-peeking') && M.closeSidebarPeek) { M.closeSidebarPeek(true); closed = true; }
    return closed;
  }
  M.closeAllOverlays = closeAllOverlays;

  // 点击浮层自身以外的地方就关掉它；各按钮不再 stopPropagation，右键菜单等才会在点击工具栏时一并收起
  function closeOverlaysOutside(target) {
    if (dom.zoomControl && !dom.zoomControl.contains(target)) dom.zoomControl.classList.remove('open');
    if (dom.exportControl && !dom.exportControl.contains(target)) dom.exportControl.classList.remove('open');
    // 独立设置面板由遮罩与关闭按钮关闭；仅最小桩测试无 #settings-modal 时沿用点外部关闭
    if (dom.settingsControl && !dom.settingsModal && !dom.settingsControl.contains(target)) {
      if (M.closeSettingsModal) M.closeSettingsModal();
      else {
        dom.settingsControl.classList.remove('open');
        if (M.cancelShortcutRecording) M.cancelShortcutRecording();
      }
    }
    if (dom.encodingPopover && !dom.encodingPopover.contains(target) && (!dom.btnEncoding || !dom.btnEncoding.contains(target))) {
      dom.encodingPopover.style.display = 'none';
    }
    if (dom.tabContextMenu && !dom.tabContextMenu.contains(target) && M.hideTabContextMenu) M.hideTabContextMenu();
    if (dom.recentContextMenu && !dom.recentContextMenu.contains(target) && M.hideRecentContextMenu) M.hideRecentContextMenu();
    if (dom.folderContextMenu && !dom.folderContextMenu.contains(target) && M.hideFolderContextMenu) M.hideFolderContextMenu();
  }
  M.closeOverlaysOutside = closeOverlaysOutside;

  // 文档切换时所有与旧文档绑定的临时状态都要归零：搜索、浮层、菜单、悬浮框和待触发的实时渲染
  function resetTransientUi() {
    if (M.hideFind) M.hideFind();
    if (M.clearWordHits) M.clearWordHits();
    closeAllOverlays();
    if (M.hideSidebarTooltip) M.hideSidebarTooltip();
    if (M.closeSidebarPeek) M.closeSidebarPeek(true);
    if (M.hideBookmarkGutter) M.hideBookmarkGutter();
    if (M.cancelLiveRender) M.cancelLiveRender();
  }
  M.resetTransientUi = resetTransientUi;

  // Called by Rust after a save (only preview is refreshed) or after an
  // external file change (both preview + textarea are refreshed).
  window.__setPreview = function(previewHtml, needsMath, needsMermaid) {
    if (arguments.length > 1 && window.__setFeatureFlags) {
      window.__setFeatureFlags(needsMath, needsMermaid);
    }
    // 旧的搜索高亮节点随 innerHTML 一起没了，命中列表必须重建，否则 n/m 和跳转都指向已脱离的节点
    state.findHits = [];
    state.currentFindHit = -1;
    state.lastFindQuery = '';
    dom.previewEl.innerHTML = previewHtml;
    state.outlineHeadings = Array.prototype.slice.call(dom.previewEl.querySelectorAll('h1, h2, h3, h4, h5, h6'));
    state.lastOutlineActiveId = '';
    if (document.body.classList.contains('finding') && dom.findInput.value.trim() && M.runFindQuery) {
      M.runFindQuery(dom.findInput.value);
    } else if (M.updateFindState) {
      M.updateFindState();
    }
    if (window.__applyAuthorMode) window.__applyAuthorMode();
    if (M.applyDocumentBookmarks) M.applyDocumentBookmarks();
    if (M.setupStructuredPreview) M.setupStructuredPreview();
    if (M.setupCodeBlockCopyButtons) M.setupCodeBlockCopyButtons();
    calibrateMarkdownChunks();
    if (M.invalidateSplitAnchors) M.invalidateSplitAnchors();
    if (state.sidebarSection === 'outline' && M.renderSidebar) M.renderSidebar();
    (window.requestIdleCallback || function(fn) { return setTimeout(fn, 0); })(function() {
      if (typeof hljs !== 'undefined') hljs.highlightAll();
      if (window.__enhancePreview) window.__enhancePreview();
    });
    // 保存后由 Rust 单独调 __setPreview 刷新正文时，同步重跑格式插件渲染，避免退回原始纯文本
    if (state.contentInstalled && dom.ta && M.renderActiveDocumentWithPlugin) {
      M.renderActiveDocumentWithPlugin(dom.ta.value);
    }
  };

  window.__setBaseHref = function(baseHref) {
    var base = document.getElementById('base-href');
    if (!base) {
      base = document.createElement('base');
      base.id = 'base-href';
      document.head.insertBefore(base, document.head.firstChild);
    }
    if (baseHref) base.setAttribute('href', baseHref);
    else base.removeAttribute('href');
  };

  window.__setActiveFileMeta = function(path, name, ext) {
    state.activeFilePath = path || '';
    state.activeFileName = name || '';
    state.activeFileExt = (ext || '').toLowerCase();
  };

  window.__setContent = function(previewHtml, rawMd, baseHref, needsMath, needsMermaid, restoreProgress, largeDocDegraded, fileZoom) {
    state.contentInstalled = false;
    if (dom.docNotice) dom.docNotice.style.display = largeDocDegraded ? 'flex' : 'none';
    showExternalConflictNotice(false);
    document.body.classList.remove('empty');
    document.body.classList.remove('missing');
    resetTransientUi();
    window.__setBaseHref(baseHref);
    // 换文档期间不上报：应用缩放、归零和恢复都是程序性滚动
    beginDocumentSwitch();
    // 缩放要在正文写入之前应用：分组懒布局的预估高度是按写入当时的字号量的
    applyZoom(typeof fileZoom === 'number' ? fileZoom : loadZoomPercent(), false);
    // 组高预估的校准在下一帧完成，校准之后要按新总高度重落一次阅读位置
    state.pendingRestoreProgress = typeof restoreProgress === 'number' ? restoreProgress : null;
    window.__setPreview(previewHtml, needsMath, needsMermaid);
    if (typeof restoreProgress === 'number') restoreScrollProgress(restoreProgress);
    else window.scrollTo(0, 0);
    // 编辑中且有未保存内容时保留编辑框，只刷新预览；待触发的自动保存也必须留着
    if (!M.inEdit() || !state.dirty) {
      if (M.cancelPendingAutosave) M.cancelPendingAutosave();
      state.autosavePaused = false;
      dom.ta.value = rawMd;
      updateDocumentStats(rawMd);
      M.setDirty(false);
      if (M.inEdit() && M.autoResize) M.autoResize();
    }
    state.contentInstalled = true;
    if (M.renderActiveDocumentWithPlugin) M.renderActiveDocumentWithPlugin(rawMd);
    if (M.tryApplyPendingAnchorJump) M.tryApplyPendingAnchorJump();
  };

  function flashAnchorTarget(el) {
    if (!el || !el.classList) return;
    el.classList.remove('mdp-anchor-flash');
    void el.offsetWidth;
    el.classList.add('mdp-anchor-flash');
    setTimeout(function() { el.classList.remove('mdp-anchor-flash'); }, 1500);
  }

  function tryApplyPendingAnchorJump() {
    var fragment = state.pendingAnchorJump;
    if (!fragment) return false;
    var decoded = fragment;
    try { decoded = decodeURIComponent(fragment); } catch (e) {}
    var target = document.getElementById(decoded) || document.getElementById(fragment);
    if (!target) return false;
    state.pendingAnchorJump = '';
    // 明确按锚点定位后取消延迟的阅读位置恢复，防止下一帧校准把滚动条拉回旧位置
    state.pendingRestoreProgress = null;
    if (M.inEdit() && !document.body.classList.contains('split-view') && M.leaveEdit) {
      M.leaveEdit();
    }
    target.scrollIntoView({ block: 'start' });
    flashAnchorTarget(target);
    return true;
  }
  M.tryApplyPendingAnchorJump = tryApplyPendingAnchorJump;

  window.__jumpToAnchor = function(fragment) {
    state.pendingAnchorJump = String(fragment || '').replace(/^#/, '');
    tryApplyPendingAnchorJump();
  };

  // 空白页与缺失页共用一套复位：退出编辑、收起所有浮层和定时器、清空编辑框
  function showPlaceholder(kind, previewHtml) {
    document.body.classList.toggle('empty', kind === 'empty');
    document.body.classList.toggle('missing', kind === 'missing');
    document.body.classList.remove('editing');
    if (dom.btnToggle) {
      dom.btnToggle.innerHTML = icons.edit;
      dom.btnToggle.title = L_EDIT;
      dom.btnToggle.setAttribute('aria-label', L_EDIT);
    }
    resetTransientUi();
    showExternalConflictNotice(false);
    state.docBookmarks = [];
    if (M.cancelPendingAutosave) M.cancelPendingAutosave();
    state.autosavePaused = false;
    window.__setBaseHref('');
    dom.previewEl.innerHTML = previewHtml;
    dom.ta.value = '';
    updateDocumentStats('');
    M.setDirty(false);
    window.scrollTo(0, 0);
  }
  window.__setEmptyPreview = function(previewHtml) { showPlaceholder('empty', previewHtml); };
  window.__setMissing = function(previewHtml) { showPlaceholder('missing', previewHtml); };
})(window.__mdp);
