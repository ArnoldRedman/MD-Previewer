(function(){
  // 渲染期由 Rust 注入的界面文案与特性开关，全部集中在这里读取
  var CFG = window.__mdPreviewerConfig;
  window.addEventListener('error', function(e) {
    var msg = 'JS Error: ' + (e.message || 'unknown') + ' at ' + (e.filename || '') + ':' + (e.lineno || 0) + ':' + (e.colno || 0);
    if (window.ipc) window.ipc.postMessage('log-error:' + msg);
  });
  window.addEventListener('unhandledrejection', function(e) {
    var reason = e.reason ? (e.reason.stack || e.reason.message || String(e.reason)) : 'unknown';
    if (window.ipc) window.ipc.postMessage('log-error:Unhandled Rejection: ' + reason);
  });
	  var ICON_EDIT = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
	  var ICON_VIEW = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
	  var ICON_OPEN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6A2 2 0 0 1 18.45 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></svg>';
	  var ICON_SEARCH = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>';
	  // 记住阅读位置：书签描边是没记住，记住后由 CSS 变实心
	  var ICON_REMEMBER = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h10a1 1 0 0 1 1 1v17l-6-4-6 4V4a1 1 0 0 1 1-1z"/></svg>';
	  var ICON_PRINT = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>';
	  var ICON_ZOOM = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M8 11h6"/><path d="M11 8v6"/></svg>';
	  var ICON_SIDEBAR = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/></svg>';
	  var ICON_SETTINGS = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
	  var ICON_UP = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>';
	  var ICON_DOWN = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
	  var ICON_CLOSE = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
	  var ICON_SPLIT = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="3" x2="12" y2="21"/></svg>';
	  var ICON_STRIPE_FOLDER = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
	  var ICON_STRIPE_RECENT = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>';
	  var ICON_STRIPE_OUTLINE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="20" y2="6"/><line x1="11" y1="12" x2="20" y2="12"/><line x1="11" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r="1"/><circle cx="7.5" cy="12" r="1"/><circle cx="7.5" cy="18" r="1"/></svg>';
	  var ICON_SB_UP = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></svg>';
	  var ICON_SB_OPEN_FOLDER = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6A2 2 0 0 1 18.45 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></svg>';
	  var ICON_SB_LOCATE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="6"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg>';
	  var ICON_SB_COLLAPSE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 4 5 5 5-5"/><path d="m7 20 5-5 5 5"/><line x1="4" y1="12" x2="20" y2="12"/></svg>';
	  var ICON_SB_REFRESH = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>';
	  var ICON_TREE_CHEVRON = '<svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 4 4 4-4 4"/></svg>';
	  var ICON_TREE_FOLDER = '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><path d="M1.5 3A1.5 1.5 0 0 1 3 1.5h3.17a1.5 1.5 0 0 1 1.06.44l.83.83c.14.14.33.23.53.23H13A1.5 1.5 0 0 1 14.5 4.5v8A1.5 1.5 0 0 1 13 14H3a1.5 1.5 0 0 1-1.5-1.5V3z"/></svg>';
	  var ICON_TREE_FILE = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 1.5h5l3.5 3.5v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1z"/><path d="M9 1.5V5h3.5"/></svg>';
	  var ICON_TAB_PIN = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.8 2.2 13.8 6.2l-1.5 1.5-.8-.8-2.6 2.6.5 2-1.1 1.1L5.8 10 2.5 13.3 2.7 13.5 6 10.2 3.4 7.7l1.1-1.1 2 .5 2.6-2.6-.8-.8z"/></svg>';
	  var L_EDIT = CFG.btnEditJs, L_VIEW = CFG.btnPreviewJs;
	  var L_COPY = CFG.codeCopyJs, L_COPIED = CFG.codeCopiedJs;
	  var SIDEBAR_OUTLINE_EMPTY = CFG.sidebarOutlineEmptyJs;

	  var btnOpen = document.getElementById('btn-open');
	  var btnSearch = document.getElementById('btn-search');
	  var btnRemember = document.getElementById('btn-remember');
	  var docNotice = document.getElementById('doc-notice');
	  var docNoticeAction = document.getElementById('doc-notice-action');
	  if (docNoticeAction) {
	    // 提示条上的出口：这个标签之后都按 Markdown 渲染（可能较慢）
	    docNoticeAction.addEventListener('click', function() {
	      window.ipc.postMessage('render-markdown-anyway');
	    });
	  }
	  var conflictNotice = document.getElementById('conflict-notice');
	  var conflictOverwrite = document.getElementById('conflict-overwrite');
	  var conflictReload = document.getElementById('conflict-reload');
	  function showExternalConflictNotice(show) {
	    if (conflictNotice) conflictNotice.style.display = show ? 'flex' : 'none';
	  }
	  window.__showExternalConflictNotice = showExternalConflictNotice;
	  if (conflictOverwrite) {
	    conflictOverwrite.addEventListener('click', function() {
	      showExternalConflictNotice(false);
	      save();
	    });
	  }
	  if (conflictReload) {
	    conflictReload.addEventListener('click', function() {
	      showExternalConflictNotice(false);
	      cancelPendingAutosave();
	      autosavePaused = false;
	      if (window.ipc) window.ipc.postMessage('external-change:discard');
	    });
	  }
	  var btnToggle = document.getElementById('btn-toggle');
	  var btnSplit = document.getElementById('btn-split');
	  var btnPrint = document.getElementById('btn-print');
	  var btnZoom = document.getElementById('btn-zoom');
	  var btnZoomOut = document.getElementById('btn-zoom-out');
	  var btnZoomReset = document.getElementById('btn-zoom-reset');
	  var btnZoomIn = document.getElementById('btn-zoom-in');
	  var zoomControl = document.getElementById('zoom-control');
	  var btnSettings = document.getElementById('btn-settings');
	  var settingsControl = document.getElementById('settings-control');
	  var btnSidebar = document.getElementById('btn-sidebar');
	  var sidebarEl = document.getElementById('sidebar');
	  var sidebarTitleEl = document.getElementById('sidebar-title');
	  var sidebarActionsEl = document.getElementById('sidebar-actions');
	  var sidebarRootBar = document.getElementById('sidebar-root-bar');
	  var sidebarRootName = document.getElementById('sidebar-root-name');
	  var btnSidebarUp = document.getElementById('btn-sidebar-up');
	  var btnSidebarOpenFolder = document.getElementById('btn-sidebar-open-folder');
	  var btnSidebarLocate = document.getElementById('btn-sidebar-locate');
	  var btnSidebarCollapse = document.getElementById('btn-sidebar-collapse');
	  var btnSidebarRefresh = document.getElementById('btn-sidebar-refresh');
	  var sidebarFilterWrap = document.getElementById('sidebar-filter-wrap');
	  var sidebarFilterInput = document.getElementById('sidebar-filter');
	  var sidebarFilterQuery = '';
	  var sidebarList = document.getElementById('sidebar-list');
	  var outlineHeadings = [];
	  var lastOutlineActiveId = '';
	  var outlineScrollRaf = 0;
	  var sidebarFooter = document.getElementById('sidebar-footer');
	  var sidebarClearRecent = document.getElementById('sidebar-clear-recent');
	  var sidebarTooltip = document.getElementById('sidebar-tooltip');
	  var sidebarTooltipTimer = 0;
	  var recentContextMenu = document.getElementById('recent-context-menu');
	  var recentContextPath = '';
	  var folderContextMenu = document.getElementById('folder-context-menu');
	  var folderContextTarget = null;
	  var inputModal = document.getElementById('input-modal');
	  var inputModalBackdrop = document.getElementById('input-modal-backdrop');
	  var inputModalForm = document.getElementById('input-modal-form');
	  var inputModalTitle = document.getElementById('input-modal-title');
	  var inputModalField = document.getElementById('input-modal-field');
	  var inputModalError = document.getElementById('input-modal-error');
	  var inputModalCancel = document.getElementById('input-modal-cancel');
	  var inputModalSubmitHandler = null;
	  var selectedSidebarPath = '';
	  var sidebarData = { root: '', rootName: '', canGoUp: false, folder: [], recent: [] };
	  var sidebarSection = 'folder';
	  var SIDEBAR_EMPTY = CFG.sidebarEmptyJs;
	  var SIDEBAR_SECTION_TITLES = {
	    folder: CFG.sidebarFolderJs,
	    recent: CFG.sidebarRecentJs,
	    outline: CFG.sidebarOutlineJs
	  };
	  var currentTabs = [];
	  var findInput = document.getElementById('find-input');
	  var findState = document.getElementById('find-state');
	  var findPrev = document.getElementById('find-prev');
	  var findNext = document.getElementById('find-next');
	  var findClose = document.getElementById('find-close');
	  var tabsEl = document.getElementById('tabs');
	  var docStats = document.getElementById('doc-stats');
	  var btnEncoding = document.getElementById('btn-encoding');
	  var encodingPopover = document.getElementById('encoding-popover');
	  var currentEncoding = (btnEncoding && btnEncoding.textContent.trim()) || 'UTF-8';
	  var tabOpen = document.getElementById('tab-open');
	  var ta = document.getElementById('editor');
	  var previewEl = document.getElementById('preview');
	  var splitResizer = document.getElementById('split-resizer');
	  var SPLIT_RATIO_KEY = 'mdp:split-ratio';
	  var editorFindHits = [];
	  var tabContextMenu = document.getElementById('tab-context-menu');
	  var contextMenuTabId = null;
	  var contextMenuTabPath = '';
	  var lightbox = document.getElementById('lightbox');
	  var lbImg = document.getElementById('lb-img');
	  var lbCaption = document.getElementById('lb-caption');
	  var lbPrev = document.getElementById('lb-prev');
	  var lbNext = document.getElementById('lb-next');
	  var lbCounter = document.getElementById('lb-counter');
	  var lbClose = document.getElementById('lb-close');
	  var lbZoomIn = document.getElementById('lb-zoom-in');
	  var lbZoomOut = document.getElementById('lb-zoom-out');
	  var lbZoomReset = document.getElementById('lb-zoom-reset');
	  var lbItems = [];
	  var lbIndex = -1;
	  var lbScale = 1.0;
	  var lbTranslateX = 0;
	  var lbTranslateY = 0;
	  var lbIsDragging = false;
	  var lbStartX = 0;
	  var lbStartY = 0;
	  var pendingLiveRenderTimer = 0;
	  var liveRenderInFlight = false;
	  var LIVE_RENDER_DEBOUNCE_MS = 150;
	  var TOOLTIP_DELAY_MS = 300;
	  var COPY_FLASH_MS = 1500;
	  var AUTHOR_FLASH_MS = 1200;
	  var OVERLAY_MARGIN_PX = 8;
	  var OUTLINE_ACTIVE_OFFSET_PX = 120;
	  // 事件委托统一取命中元素；e.target 可能是文本节点或没有 closest 的对象
	  function hit(e, selector) {
	    var target = e.target;
	    return target && target.closest ? target.closest(selector) : null;
	  }
	  var dirty = false;
	  var activeTabId = 0;
	  // Ctrl+Tab 的切换顺序：最近用过的标签在前，第一个就是当前标签
	  var tabMru = [];
	  var pendingAutosaveTimer = 0;
	  var autosavePaused = false;
	  var AUTOSAVE_DEBOUNCE_MS = 700;
	  var composingFind = false;
	  var pendingFindTimer = 0;
	  var FIND_DEBOUNCE_MS = 300;
	  // 每个命中都是一个真实 DOM 节点，大文档里搜一个常见字母能造出几万个，
	  // 界面会卡住好几秒。超过上限就停下，计数上标个 + 说明后面还有
	  var MAX_FIND_HITS = 2000;
	  var findHits = [];
	  var findHitsTruncated = false;
	  var currentFindHit = -1;
	  var lastFindQuery = '';
	  var STAT_WORDS = CFG.statWordsJs;
	  var STAT_CHARS = CFG.statCharsJs;
	  var ZOOM_STORAGE_KEY = 'md-previewer-content-zoom-v1';
	  var ZOOM_MIN = 70;
	  var ZOOM_MAX = 200;
	  var ZOOM_STEP = 10;
	  var zoomPercent = 100;
	  var disableAllShortcuts = false;
	  var disabledShortcuts = [];
	  function isShortcutEnabled(id) {
	    if (disableAllShortcuts) return false;
	    if (disabledShortcuts.indexOf(id) >= 0) return false;
	    return true;
	  }

	  btnOpen.innerHTML = ICON_OPEN;
	  btnSearch.innerHTML = ICON_SEARCH;
	  if (btnRemember) btnRemember.innerHTML = ICON_REMEMBER;
	  btnToggle.innerHTML = ICON_EDIT;
	  if (btnSplit) btnSplit.innerHTML = ICON_SPLIT;
	  btnPrint.innerHTML = ICON_PRINT;
	  btnZoom.innerHTML = ICON_ZOOM;
	  btnSettings.innerHTML = ICON_SETTINGS;
	  btnSidebar.innerHTML = ICON_SIDEBAR;
	  findPrev.innerHTML = ICON_UP;
	  findNext.innerHTML = ICON_DOWN;
	  findClose.innerHTML = ICON_CLOSE;
	  if (sidebarEl) {
	    var stripeFolder = sidebarEl.querySelector('.stripe-btn[data-sidebar-section="folder"]');
	    var stripeRecent = sidebarEl.querySelector('.stripe-btn[data-sidebar-section="recent"]');
	    var stripeOutline = sidebarEl.querySelector('.stripe-btn[data-sidebar-section="outline"]');
	    if (stripeFolder) stripeFolder.innerHTML = ICON_STRIPE_FOLDER;
	    if (stripeRecent) stripeRecent.innerHTML = ICON_STRIPE_RECENT;
	    if (stripeOutline) stripeOutline.innerHTML = ICON_STRIPE_OUTLINE;
	  }
	  if (btnSidebarUp) btnSidebarUp.innerHTML = ICON_SB_UP;
	  if (btnSidebarOpenFolder) btnSidebarOpenFolder.innerHTML = ICON_SB_OPEN_FOLDER;
	  if (btnSidebarLocate) btnSidebarLocate.innerHTML = ICON_SB_LOCATE;
	  if (btnSidebarCollapse) btnSidebarCollapse.innerHTML = ICON_SB_COLLAPSE;
	  if (btnSidebarRefresh) btnSidebarRefresh.innerHTML = ICON_SB_REFRESH;

  // 大 Markdown 的顶层块在 Rust 侧按组包了 .mdp-md-chunk，屏外的组不参与布局。
  // 预估高度直接决定总高度（也就是滚动条和阅读位置比例），所以拿第一组的实测高当基准。
  // 刚写入 innerHTML 时 content-visibility 还没判定哪一组在视口内，量到的是预估高度本身；
  // 而 rAF 回调跑在这一帧的 layout 之前，所以要等第二帧才量得准。
  // 每组真实高度之后由 contain-intrinsic-size 的 auto 记住
  function calibrateMarkdownChunks() {
    var first = previewEl.querySelector('.mdp-md-chunk');
    if (!first) {
      previewEl.style.removeProperty('--md-chunk-height');
      pendingRestoreProgress = null;
      return;
    }
    requestAnimationFrame(function() {
      requestAnimationFrame(function() {
        // 只在文档停在顶部时校准：这时第一组一定排过版，量到的是真实高度
        if (window.scrollY <= 1) {
          var height = Math.round(first.getBoundingClientRect().height);
          if (height > 0) previewEl.style.setProperty('--md-chunk-height', height + 'px');
        }
        // 校准改了总高度，记住阅读位置的那次恢复要按新总高度重新落一次
        if (pendingRestoreProgress !== null) {
          var progress = pendingRestoreProgress;
          pendingRestoreProgress = null;
          restoreScrollProgress(progress);
        }
      });
    });
  }
  function inEdit() { return document.body.classList.contains('editing'); }
  var SINGLE_SPACE = /^\s$/u;
  // 打开大 Markdown 时，组高预估校准完之后要把「记住的阅读位置」重落一次
  var pendingRestoreProgress = null;
  // 字数统计只是状态栏展示：十四 MB 的文档一次扫完要几百毫秒，会把打开文件和每次
  // 输入都卡住，所以按时间片在空闲时间算，算完再写进去；期间有新请求就丢掉旧的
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
            docStats.textContent =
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
  function loadZoomPercent() {
    try {
      var stored = Number(localStorage.getItem(ZOOM_STORAGE_KEY));
      if (Number.isFinite(stored) && stored >= ZOOM_MIN && stored <= ZOOM_MAX) return stored;
    } catch (_) {}
    return 100;
  }
  function applyZoom(percent, persist) {
    zoomPercent = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, percent));
    document.documentElement.style.setProperty('--content-scale', String(zoomPercent / 100));
    btnZoomReset.textContent = zoomPercent + '%';
    if (persist) {
      // 记住阅读位置的文件：缩放跟着书签按路径存，不写全局默认值，
      // 否则给一个书签文件调缩放会把没记住位置的文件一起改掉
      if (rememberPosition && activeTabId) {
        window.ipc.postMessage('reading-zoom:' + activeTabId + ':' + zoomPercent);
      } else {
        try { localStorage.setItem(ZOOM_STORAGE_KEY, String(zoomPercent)); } catch (_) {}
      }
    }
    if (inEdit()) autoResize();
  }
  function changeZoom(delta) {
    applyZoom(zoomPercent + delta, true);
  }
  function currentScrollProgress() {
    var root = document.documentElement;
    var max = Math.max(root.scrollHeight - window.innerHeight, 0);
    var y = window.scrollY || root.scrollTop || 0;
    return max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
  }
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
  // 阅读位置：滚动停下来后上报一次比例，只给已记住位置的文件落盘。
  // 标签 id 和比例都在滚动发生时就取好：防抖到期时可能已经切到别的文档，
  // 那时再读会把这一份的位置算到另一份头上（会把别人的书签覆盖掉）
  var SCROLL_REPORT_DEBOUNCE_MS = 250;
  // 换文档时页面要先归零再按记住的比例恢复，这些程序性滚动不是阅读位置，
  // 一律不上报（否则会把书签改成顶部或恢复过程中的半路值）
  var SCROLL_REPORT_SETTLE_MS = 400;
  var scrollReportTimer = 0;
  var suppressScrollReports = false;
  var pendingScrollReport = '';
  window.addEventListener('scroll', function() {
    if (suppressScrollReports || !activeTabId) return;
    // 标签 id 和比例一起在滚动发生时取好：防抖到期时可能已经切到别的文档，
    // 那时再读会把这一份的位置算到另一份头上
    pendingScrollReport = activeTabId + ':' + currentScrollProgress().toFixed(4);
    if (scrollReportTimer) clearTimeout(scrollReportTimer);
    scrollReportTimer = setTimeout(function() {
      scrollReportTimer = 0;
      if (!pendingScrollReport) return;
      window.ipc.postMessage('reading-progress:' + pendingScrollReport);
      pendingScrollReport = '';
    }, SCROLL_REPORT_DEBOUNCE_MS);
  }, { passive: true });

  /// 换文档：既要结束上一份的上报，也要吃掉归零/恢复产生的滚动事件
  function beginDocumentSwitch() {
    suppressScrollReports = true;
    if (scrollReportTimer) {
      clearTimeout(scrollReportTimer);
      scrollReportTimer = 0;
    }
    pendingScrollReport = '';
    setTimeout(function() { suppressScrollReports = false; }, SCROLL_REPORT_SETTLE_MS);
  }

  // 书签按钮：高亮（实心）表示这个文件下次从上次的位置打开，灰色则从头打开
  var L_REMEMBER = CFG.btnRememberJs;
  var L_REMEMBER_CLEAR = CFG.btnRememberClearJs;
  var rememberPosition = false;
  function applyRememberState() {
    if (!btnRemember) return;
    btnRemember.classList.toggle('on', rememberPosition);
    btnRemember.setAttribute('aria-pressed', rememberPosition ? 'true' : 'false');
    var label = rememberPosition ? L_REMEMBER_CLEAR : L_REMEMBER;
    btnRemember.title = label;
    btnRemember.setAttribute('aria-label', label);
  }
  window.__setRememberPosition = function(on) {
    rememberPosition = !!on;
    applyRememberState();
  };
  if (btnRemember) {
    applyRememberState();
    btnRemember.addEventListener('click', function() {
      // 点击时的位置和缩放一起报过去，不用等下一次变化
      window.ipc.postMessage(
        'remember-position:' + (rememberPosition ? '0' : '1') + '\n' +
        currentScrollProgress().toFixed(4) + '\n' + zoomPercent,
      );
    });
  }
  applyZoom(loadZoomPercent(), false);
  updateDocumentStats(ta.value);
  function setEncodingUi(enc) {
    if (!enc) return;
    currentEncoding = enc;
    if (btnEncoding) btnEncoding.textContent = enc;
    if (!encodingPopover) return;
    var options = encodingPopover.querySelectorAll('[data-encoding]');
    for (var i = 0; i < options.length; i++) {
      options[i].classList.toggle('active', options[i].getAttribute('data-encoding') === enc);
    }
    // 转换组里当前编码没有意义，置灰防止误点
    var converts = encodingPopover.querySelectorAll('[data-convert-encoding]');
    for (var j = 0; j < converts.length; j++) {
      converts[j].disabled = converts[j].getAttribute('data-convert-encoding') === enc;
    }
  }
  setEncodingUi(currentEncoding);
  window.__setEncoding = setEncodingUi;
  if (btnEncoding && encodingPopover) {
    btnEncoding.addEventListener('click', function() {
      var isOpen = encodingPopover.style.display !== 'none';
      encodingPopover.style.display = isOpen ? 'none' : 'block';
    });
    encodingPopover.addEventListener('click', function(e) {
      var convert = e.target.closest('[data-convert-encoding]');
      if (convert) {
        encodingPopover.style.display = 'none';
        convertEncoding(convert.getAttribute('data-convert-encoding'));
        return;
      }
      if (e.target.closest('#btn-save-as')) {
        encodingPopover.style.display = 'none';
        saveAs();
        return;
      }
      var opt = e.target.closest('[data-encoding]');
      if (opt) {
        var enc = opt.getAttribute('data-encoding');
        encodingPopover.style.display = 'none';
        if (enc && enc !== currentEncoding && window.ipc) {
          // 先把未保存的编辑写回再切换编码重读；Rust 按消息顺序处理，保存一定先落盘
          if (dirty) save();
          window.ipc.postMessage('set-encoding:' + enc);
        }
      }
    });
  }
  document.addEventListener('contextmenu', function(e) {
    if (!inEdit() || e.target !== ta) e.preventDefault();
  });
  function setDirty(d) {
    if (dirty === d) return;
    dirty = d;
    window.ipc.postMessage(d ? 'dirty:1' : 'dirty:0');
  }
	  function cancelPendingAutosave() {
	    if (!pendingAutosaveTimer) return;
	    clearTimeout(pendingAutosaveTimer);
	    pendingAutosaveTimer = 0;
	  }
	  function save() {
	    cancelPendingAutosave();
	    if (!dirty) return;
	    window.ipc.postMessage('save:' + ta.value);
	  }
	  // 转码与另存为都把编辑器全文随消息带上，未保存的编辑不会丢；先取消待触发的自动保存，避免两次写盘交错
	  function convertEncoding(enc) {
	    cancelPendingAutosave();
	    window.ipc.postMessage('convert-encoding:' + enc + '\n' + ta.value);
	  }
	  function saveAs() {
	    if (document.body.classList.contains('empty')) return;
	    cancelPendingAutosave();
	    window.ipc.postMessage('save-as\n' + ta.value);
	  }
	  function scheduleAutosave() {
	    cancelPendingAutosave();
	    if (autosavePaused) return;
	    pendingAutosaveTimer = setTimeout(function() {
	      pendingAutosaveTimer = 0;
	      if (dirty) save();
	    }, AUTOSAVE_DEBOUNCE_MS);
	  }
	  // 关窗前由 Rust 调用：没有脏内容时也要回一句，否则 Rust 会一直等保存结果、窗口关不掉
	  window.__mdPreviewerSave = function() {
	    if (dirty) {
	      save();
	      return;
	    }
	    cancelPendingAutosave();
	    window.ipc.postMessage('save-skipped');
	  };
	  function requestTabAction(action, id) {
	    cancelPendingAutosave();
	    cancelLiveRender();
	    var message = 'tab-action:' + action + ':' + id;
	    if (dirty) message += '\n' + ta.value;
	    window.ipc.postMessage(message);
	  }

  // 拖动状态挂在稳定容器上，标签 DOM 因保存或脏状态重建时不会中断手势
  var tabDragEnabled = false;
  var tabDragCandidate = null;
  var tabTransferLocked = false;
  var contentInstalled = false;
  var suppressTabClickUntil = 0;
  function reportTabBar() {
    if (!tabDragEnabled) return;
    var rect = tabsEl.parentElement.getBoundingClientRect();
    window.ipc.postMessage('tabbar-rect:' + JSON.stringify({ x: rect.x, y: rect.y, width: rect.width, height: rect.height }));
  }
  window.__enableTabDrag = function() {
    tabDragEnabled = true;
    document.body.classList.add('tab-drag-enabled');
    reportTabBar();
  };
  function lockTabTransfer() {
    tabTransferLocked = true;
    cancelPendingAutosave();
    cancelLiveRender();
    ta.readOnly = true;
    document.body.classList.add('tab-transferring');
  }
  window.__endTabTransfer = function() {
    tabTransferLocked = false;
    tabDragCandidate = null;
    ta.readOnly = false;
    document.body.classList.remove('tab-transferring');
    suppressTabClickUntil = performance.now() + 150;
    if (dirty) scheduleAutosave();
    reportTabBar();
  };
  window.__prepareTabReceive = function(token) {
    lockTabTransfer();
    window.ipc.postMessage('tab-receive-ready:' + JSON.stringify({
      token: token, activeId: activeTabId, content: dirty ? ta.value : null
    }));
  };
  window.__discardTransferredTab = function() { setDirty(false); };
  window.__restoreTransferredTab = function(state, token, tabId) {
    if (!contentInstalled || activeTabId !== tabId) return;
    if (state) {
      applyZoom(state.zoom, false);
      pendingRestoreProgress = state.progress;
      restoreScrollProgress(state.progress);
      ta.setSelectionRange(state.selectionStart, state.selectionEnd);
      setDirty(state.dirty);
      autosavePaused = state.autosavePaused;
    }
    // 确认正文已经装进页面后，宿主才允许移除源标签
    window.ipc.postMessage('tab-received:' + token);
  };
  tabsEl.addEventListener('pointerdown', function(e) {
    if (!tabDragEnabled || tabTransferLocked || e.button !== 0 || e.target.closest('[data-close-tab], [data-unpin-tab]')) return;
    var tab = e.target.closest('[data-tab-id]');
    if (!tab) return;
    tabDragCandidate = { id: Number(tab.getAttribute('data-tab-id')), x: e.clientX, y: e.clientY };
  });
  document.addEventListener('pointermove', function(e) {
    var candidate = tabDragCandidate;
    if (!candidate || tabTransferLocked) return;
    if (!(e.buttons & 1)) { tabDragCandidate = null; return; }
    if (Math.hypot(e.clientX - candidate.x, e.clientY - candidate.y) < 8) return;
    var snapshot = candidate.id === activeTabId ? {
      raw: ta.value, dirty: dirty, editMode: inEdit(), autosavePaused: autosavePaused, progress: currentScrollProgress(), zoom: zoomPercent,
      selectionStart: ta.selectionStart, selectionEnd: ta.selectionEnd
    } : null;
    lockTabTransfer();
    window.ipc.postMessage('tab-drag:' + JSON.stringify({ id: candidate.id, snapshot: snapshot }));
  });
  document.addEventListener('pointerup', function() { tabDragCandidate = null; });
  document.addEventListener('dragstart', function(e) {
    if (e.target.closest && e.target.closest('#tabs')) e.preventDefault();
  });
  ['click', 'dblclick', 'contextmenu', 'keydown', 'beforeinput'].forEach(function(type) {
    document.addEventListener(type, function(e) {
      if (!tabTransferLocked && !(type === 'click' && performance.now() < suppressTabClickUntil && e.target.closest('#tabs'))) return;
      if (type === 'keydown' && e.key === 'Escape') window.ipc.postMessage('tab-drag-cancel');
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  });
  window.addEventListener('resize', reportTabBar);

	  // ---- Ctrl+Tab 切换浮层：按住 Ctrl 停留，连按 Tab 选中，松开 Ctrl 才真正切 ----
	  var tabSwitcher = document.getElementById('tab-switcher');
	  var tabSwitcherList = document.getElementById('tab-switcher-list');
	  var tabListCache = [];
	  // -1 表示浮层关着；否则是 tabMru 里的下标
	  var tabSwitcherIndex = -1;

	  // MRU 顺序：当前标签第一，然后是之前用过的，关掉的标签立刻摘掉
	  function updateTabMru(tabs, activeId) {
	    tabListCache = tabs;
	    var present = tabs.map(function(tab) { return tab.id; });
	    var next = [];
	    if (activeId) next.push(activeId);
	    tabMru.concat(present).forEach(function(id) {
	      if (present.indexOf(id) >= 0 && next.indexOf(id) < 0) next.push(id);
	    });
	    tabMru = next;
	  }
	  function tabSwitcherItem(index) {
	    var id = tabMru[index];
	    for (var i = 0; i < tabListCache.length; i++) {
	      if (tabListCache[i].id === id) return tabListCache[i];
	    }
	    return null;
	  }
	  // 路径太长，只留目录部分（Windows 和 POSIX 分隔符都要认）
	  // 路径太长，只留目录部分（Windows 和 POSIX 分隔符都要认），太长就从左边截
	  function parentFolder(path) {
	    var cut = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
	    var folder = cut > 0 ? path.slice(0, cut) : path;
	    return folder.length > 42 ? '…' + folder.slice(-41) : folder;
	  }
	  function renderTabSwitcher() {
	    if (!tabSwitcherList || !tabSwitcher) return;
	    tabSwitcherList.textContent = '';
	    for (var index = 0; index < tabMru.length; index++) {
	      var tab = tabSwitcherItem(index);
	      if (!tab) continue;
	      var item = document.createElement('div');
	      var selected = index === tabSwitcherIndex;
	      item.className = 'tab-switcher-item' + (selected ? ' selected' : '');
	      item.id = 'tab-switcher-item-' + index;
	      item.setAttribute('data-switcher-index', String(index));
	      item.setAttribute('role', 'option');
	      item.setAttribute('aria-selected', selected ? 'true' : 'false');
	      var name = document.createElement('span');
	      name.className = 'tab-switcher-name';
	      name.textContent = tab.missing ? tab.name + ' !' : tab.name;
	      var path = document.createElement('span');
	      path.className = 'tab-switcher-path';
	      path.textContent = parentFolder(tab.path);
	      item.appendChild(name);
	      item.appendChild(path);
	      if (tab.dirty) {
	        var dot = document.createElement('span');
	        dot.className = 'tab-switcher-dirty';
	        dot.textContent = '•';
	        item.appendChild(dot);
	      }
	      tabSwitcherList.appendChild(item);
	    }
	    selectTabSwitcher(tabSwitcherIndex);
	  }
	  // 只改选中态、不重建列表：鼠标划过每一项时会频繁调用
	  function selectTabSwitcher(index) {
	    tabSwitcherIndex = index;
	    if (!tabSwitcherList || !tabSwitcher) return;
	    var items = tabSwitcherList.children;
	    for (var i = 0; i < items.length; i++) {
	      var selected = i === index;
	      items[i].classList.toggle('selected', selected);
	      items[i].setAttribute('aria-selected', selected ? 'true' : 'false');
	      if (selected) items[i].scrollIntoView({ block: 'nearest' });
	    }
	    tabSwitcher.setAttribute('aria-activedescendant', 'tab-switcher-item-' + index);
	  }
	  // 鼠标也能直接用：移到哪一项就选它，点一下就切过去
	  if (tabSwitcherList) tabSwitcherList.addEventListener('mousemove', function(e) {
	    if (tabSwitcherIndex < 0 || !e.target.closest) return;
	    var item = e.target.closest('[data-switcher-index]');
	    if (!item) return;
	    var index = Number(item.getAttribute('data-switcher-index'));
	    if (index !== tabSwitcherIndex) selectTabSwitcher(index);
	  });
	  if (tabSwitcherList) tabSwitcherList.addEventListener('click', function(e) {
	    if (!e.target.closest) return;
	    var item = e.target.closest('[data-switcher-index]');
	    if (!item) return;
	    selectTabSwitcher(Number(item.getAttribute('data-switcher-index')));
	    commitTabSwitcher();
	  });
	  function showTabSwitcher() {
	    // 只有一个标签时没有可切的目标，浮层不出现
	    if (!tabSwitcher || tabMru.length < 2) return false;
	    // 默认选“上次看的那个”，所以按一下再松开就是回上一个文件
	    tabSwitcherIndex = 1;
	    tabSwitcher.style.display = 'block';
	    tabSwitcher.setAttribute('aria-hidden', 'false');
	    renderTabSwitcher();
	    return true;
	  }
	  function hideTabSwitcher() {
	    if (tabSwitcherIndex < 0 || !tabSwitcher) return;
	    tabSwitcherIndex = -1;
	    tabSwitcher.style.display = 'none';
	    tabSwitcher.setAttribute('aria-hidden', 'true');
	  }
	  function stepTabSwitcher(backwards) {
	    if (tabSwitcherIndex < 0) return showTabSwitcher();
	    var count = tabMru.length;
	    selectTabSwitcher((tabSwitcherIndex + (backwards ? -1 : 1) + count) % count);
	    return true;
	  }
	  // 松开 Ctrl 才切；Escape 或点到别处就放弃
	  function commitTabSwitcher() {
	    if (tabSwitcherIndex < 0) return;
	    var target = tabSwitcherItem(tabSwitcherIndex);
	    hideTabSwitcher();
	    if (!target || target.id === activeTabId) return;
	    if (!isShortcutEnabled('switch-tab')) return;
	    requestTabAction('activate', target.id);
	  }
	  function openFile() {
	    if (inEdit()) leaveEdit();
	    window.ipc.postMessage('open');
	  }
	  window.__mdPreviewerOpenFile = openFile;
	  function newFile() {
	    if (inEdit()) leaveEdit();
	    window.ipc.postMessage('new-file');
	  }
	  window.__mdPreviewerNewFile = newFile;
	  function showFind() {
	    if (document.body.classList.contains('empty')) return;
	    document.body.classList.add('finding');
	    setTimeout(function(){ findInput.focus(); findInput.select(); }, 0);
	  }
	  window.__mdPreviewerShowFind = showFind;
	  function hideFind() {
	    var wasFinding = document.body.classList.contains('finding');
	    document.body.classList.remove('finding');
	    findInput.value = '';
	    clearFindHits();
	    if (pendingFindTimer) { clearTimeout(pendingFindTimer); pendingFindTimer = 0; }
	    var sel = window.getSelection && window.getSelection();
	    if (sel && sel.removeAllRanges) sel.removeAllRanges();
	    if (wasFinding && inEdit() && ta) {
	      try { ta.focus({ preventScroll: true }); } catch (_) { ta.focus(); }
	    }
	  }
	  function currentFindCount() {
	    return inEdit() ? editorFindHits.length : findHits.length;
	  }
	  function updateFindState() {
	    var count = currentFindCount();
	    var total = count ? count + (findHitsTruncated ? '+' : '') : '';
	    findState.textContent = count ? (currentFindHit + 1) + '/' + total : '';
	  }
	  function clearFindHits() {
	    findHits.forEach(function(mark) {
	      var parent = mark.parentNode;
	      if (!parent) return;
	      parent.replaceChild(document.createTextNode(mark.textContent), mark);
	      parent.normalize();
	    });
	    findHits = [];
	    editorFindHits = [];
	    findHitsTruncated = false;
	    currentFindHit = -1;
	    lastFindQuery = '';
	    updateFindState();
	  }
	  function focusFindInput(selectionStart, selectionEnd) {
	    if (!document.body.classList.contains('finding')) return;
	    try {
	      findInput.focus({ preventScroll: true });
	    } catch (_) {
	      findInput.focus();
	    }
	    if (typeof selectionStart === 'number' && typeof selectionEnd === 'number') {
	      try { findInput.setSelectionRange(selectionStart, selectionEnd); } catch (_) {}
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
	    if (!ta) return;
	    var before = ta.value.slice(0, offset);
	    var lineIndex = before.split('\n').length - 1;
	    var totalLines = Math.max(ta.value.split('\n').length, 1);
	    var ratio = lineIndex / totalLines;
	    if (document.body.classList.contains('split-view')) {
	      ta.scrollTop = Math.max(0, ratio * ta.scrollHeight - ta.clientHeight * 0.4);
	    } else {
	      var targetY = ta.offsetTop + ratio * ta.scrollHeight - window.innerHeight * 0.4;
	      window.scrollTo(window.scrollX || 0, Math.max(0, targetY));
	    }
	  }
	  function selectFindHit(index) {
	    if (inEdit()) {
	      if (!editorFindHits.length) {
	        currentFindHit = -1;
	        updateFindState();
	        return;
	      }
	      currentFindHit = (index + editorFindHits.length) % editorFindHits.length;
	      var match = editorFindHits[currentFindHit];
	      if (ta) {
	        try { ta.setSelectionRange(match.start, match.end); } catch (_) {}
	        scrollEditorToOffset(match.start);
	      }
	      updateFindState();
	      return;
	    }
	    if (!findHits.length) {
	      currentFindHit = -1;
	      updateFindState();
	      return;
	    }
	    if (currentFindHit >= 0 && findHits[currentFindHit]) {
	      findHits[currentFindHit].classList.remove('current');
	    }
	    currentFindHit = (index + findHits.length) % findHits.length;
	    var hit = findHits[currentFindHit];
	    hit.classList.add('current');
	    hit.scrollIntoView({ block: 'center', inline: 'nearest' });
	    updateFindState();
	  }
	  function runFindQuery(query) {
	    clearFindHits();
	    query = String(query || '').trim();
	    if (!query) return;
	    lastFindQuery = query;
	    var needle = query.toLowerCase();

	    if (inEdit()) {
	      var source = (ta && ta.value) || '';
	      var lowerSource = source.toLowerCase();
	      var pos = 0;
	      var found;
	      var editTruncated = false;
	      while ((found = lowerSource.indexOf(needle, pos)) >= 0) {
	        if (editorFindHits.length >= MAX_FIND_HITS) {
	          editTruncated = true;
	          break;
	        }
	        editorFindHits.push({ start: found, end: found + query.length });
	        pos = found + query.length;
	      }
	      findHitsTruncated = editTruncated;
	      selectFindHit(0);
	      return;
	    }

	    var walker = document.createTreeWalker(previewEl, NodeFilter.SHOW_TEXT, {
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
	        if (findHits.length >= MAX_FIND_HITS) {
	          truncated = true;
	          break;
	        }
	        if (index > start) fragment.appendChild(document.createTextNode(text.slice(start, index)));
	        var mark = document.createElement('mark');
	        mark.className = 'search-hit';
	        mark.textContent = text.slice(index, index + query.length);
	        findHits.push(mark);
	        fragment.appendChild(mark);
	        start = index + query.length;
	      }
	      if (start < text.length) fragment.appendChild(document.createTextNode(text.slice(start)));
	      node.parentNode.replaceChild(fragment, node);
	    });
	    findHitsTruncated = truncated;
	    selectFindHit(0);
	  }
	  function runFind(backward) {
	    var q = findInput.value;
	    if (!q) { clearFindHits(); return; }
	    var hadFocus = document.activeElement === findInput;
	    var selectionStart = findInput.selectionStart;
	    var selectionEnd = findInput.selectionEnd;
	    var normalized = String(q || '').trim();
	    if (!normalized) {
	      clearFindHits();
	    } else if (normalized !== lastFindQuery) {
	      runFindQuery(normalized);
	    } else {
	      selectFindHit(currentFindHit + (backward ? -1 : 1));
	    }
	    if (hadFocus) restoreFindInput(selectionStart, selectionEnd);
	  }
	  function scheduleFind() {
	    if (pendingFindTimer) clearTimeout(pendingFindTimer);
	    pendingFindTimer = setTimeout(function() {
	      pendingFindTimer = 0;
	      if (!composingFind) runFindQuery(findInput.value);
	    }, FIND_DEBOUNCE_MS);
	  }
  // Grow textarea height to its content so the page (html) owns the sole
  // scrollbar; avoids the double-scrollbar you see if textarea keeps its
  // own internal scroll. In split-view each pane scrolls independently.
  function autoResize() {
    if (document.body.classList.contains('split-view')) {
      ta.style.height = '';
      return;
    }
    var x = window.scrollX || document.documentElement.scrollLeft || 0;
    var y = window.scrollY || document.documentElement.scrollTop || 0;
    ta.style.height = 'auto';
    var h = Math.max(ta.scrollHeight, window.innerHeight);
    ta.style.height = h + 'px';
    window.scrollTo(x, y);
  }
  function applySplitRatio(percent, persist) {
    var clamped = Math.min(75, Math.max(25, Math.round(Number(percent) * 10) / 10));
    if (!isFinite(clamped)) clamped = 50;
    document.documentElement.style.setProperty('--split-ratio', clamped + '%');
    if (splitResizer) splitResizer.setAttribute('aria-valuenow', Math.round(clamped));
    if (persist) {
      try { localStorage.setItem(SPLIT_RATIO_KEY, String(clamped)); } catch (_) {}
    }
  }
  (function initSplitResizer() {
    try {
      var saved = parseFloat(localStorage.getItem(SPLIT_RATIO_KEY));
      if (isFinite(saved)) applySplitRatio(saved, false);
    } catch (_) {}
    if (!splitResizer) return;
    splitResizer.setAttribute('aria-valuemin', '25');
    splitResizer.setAttribute('aria-valuemax', '75');
    splitResizer.addEventListener('mousedown', function(e) {
      if (e.button !== 0 || !document.body.classList.contains('split-view')) return;
      e.preventDefault();
      var appEl = document.getElementById('app');
      if (!appEl) return;
      splitResizer.classList.add('dragging');
      document.body.classList.add('split-resizing');
      function onMove(moveEvent) {
        var rect = appEl.getBoundingClientRect();
        if (rect.width <= 0) return;
        applySplitRatio(((moveEvent.clientX - rect.left) / rect.width) * 100, false);
      }
      function onUp() {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        splitResizer.classList.remove('dragging');
        document.body.classList.remove('split-resizing');
        var current = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--split-ratio'));
        applySplitRatio(isFinite(current) ? current : 50, true);
      }
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
    splitResizer.addEventListener('keydown', function(e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      var current = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--split-ratio'));
      if (!isFinite(current)) current = 50;
      var step = e.shiftKey ? 10 : 2;
      applySplitRatio(current + (e.key === 'ArrowLeft' ? -step : step), true);
    });
    splitResizer.addEventListener('dblclick', function() {
      applySplitRatio(50, true);
    });
  })();
  // 分屏模式下的左右独立滚动比例同步，用互斥锁避免双向滚动回环
  var splitSyncLock = '';
  function syncSplitScroll(source, target, lockName) {
    if (!document.body.classList.contains('split-view') || !inEdit()) return;
    if (splitSyncLock && splitSyncLock !== lockName) return;
    var maxSource = source.scrollHeight - source.clientHeight;
    var maxTarget = target.scrollHeight - target.clientHeight;
    if (maxSource <= 0 || maxTarget <= 0) return;
    splitSyncLock = lockName;
    target.scrollTop = (source.scrollTop / maxSource) * maxTarget;
    requestAnimationFrame(function() {
      if (splitSyncLock === lockName) splitSyncLock = '';
    });
  }
  if (ta && previewEl) {
    ta.addEventListener('scroll', function() { syncSplitScroll(ta, previewEl, 'editor'); }, { passive: true });
    previewEl.addEventListener('scroll', function() { syncSplitScroll(previewEl, ta, 'preview'); }, { passive: true });
  }
	  function enterEdit() {
	    // 空白页和文件缺失页没有可编辑的文档，进入编辑只会把输入保存到虚空
	    if (document.body.classList.contains('empty') || document.body.classList.contains('missing')) return;
	    hideFind();
	    var progress = currentScrollProgress();
	    document.body.classList.add('editing');
	    btnToggle.innerHTML = ICON_VIEW;
	    btnToggle.title = L_VIEW;
	    btnToggle.setAttribute('aria-label', L_VIEW);
	    if (document.body.classList.contains('split-view')) scheduleLiveRender(0);
	    autoResize();
	    try {
	      ta.focus({ preventScroll: true });
	    } catch (_) {
	      ta.focus();
	    }
	    restoreScrollProgress(progress);
	  }
  function leaveEdit() {
    var progress = currentScrollProgress();
    if (dirty) save();
    document.body.classList.remove('editing');
    btnToggle.innerHTML = ICON_EDIT;
    btnToggle.title = L_EDIT;
    btnToggle.setAttribute('aria-label', L_EDIT);
    cancelLiveRender();
    restoreScrollProgress(progress);
  }
  // 用户手动切换预览/编辑后回报给 Rust：切标签时按这个标签记住的模式恢复；
  // 打开/新建文件前的收尾退出不算用户选择，那些地方不回报
  function reportEditModeChange(wasEditing) {
    if (inEdit() === wasEditing) return;
    window.ipc.postMessage('edit-mode:' + (inEdit() ? '1' : '0'));
  }
  function toggleSplitView() {
    var split = !document.body.classList.contains('split-view');
    document.body.classList.toggle('split-view', split);
    if (btnSplit) btnSplit.setAttribute('aria-pressed', split ? 'true' : 'false');
    autoResize();
    if (split) {
      scheduleLiveRender(0);
    }
  }
  function cancelLiveRender() {
    if (pendingLiveRenderTimer) {
      clearTimeout(pendingLiveRenderTimer);
      pendingLiveRenderTimer = 0;
    }
    liveRenderInFlight = false;
  }
  function scheduleLiveRender(delay) {
    if (!document.body.classList.contains('split-view')) return;
    if (pendingLiveRenderTimer) clearTimeout(pendingLiveRenderTimer);
    pendingLiveRenderTimer = setTimeout(function() {
      pendingLiveRenderTimer = 0;
      liveRenderInFlight = true;
      if (window.ipc) window.ipc.postMessage('render-preview:' + ta.value);
    }, typeof delay === 'number' ? delay : LIVE_RENDER_DEBOUNCE_MS);
  }
  // 只接受自己发起且仍在等待的渲染结果；切换标签或退出编辑后迟到的回包直接丢弃，不能盖掉新文档
  window.__setLivePreview = function(html, needsMath, needsMermaid) {
    if (!liveRenderInFlight || !inEdit() || !document.body.classList.contains('split-view')) return;
    liveRenderInFlight = false;
    if (arguments.length > 1 && window.__setFeatureFlags) {
      window.__setFeatureFlags(needsMath, needsMermaid);
    }
    previewEl.innerHTML = html;
    if (typeof hljs !== 'undefined') hljs.highlightAll();
    setupCodeBlockCopyButtons();
    if (window.__enhancePreview) window.__enhancePreview({ immediate: true });
    if (sidebarSection === 'outline') renderSidebar();
  };
  window.__mdPreviewerToggleEdit = function() {
    var wasEditing = inEdit();
    if (wasEditing) leaveEdit(); else enterEdit();
    reportEditModeChange(wasEditing);
  };
	window.__mdPreviewerEnterEdit = function() {
	  if (!inEdit()) enterEdit();
	};
	// Rust 切到别的文档后按那个标签记住的模式恢复视图；有未保存内容时保持编辑，
	// 免得编辑器里旧文档的正文被写进新文档
	window.__mdPreviewerExitEdit = function() {
	  if (inEdit() && !dirty) leaveEdit();
	};
	window.__mdPreviewerCloseActiveTab = function() {
	  if (activeTabId) requestTabAction('close', activeTabId);
	};

	  btnOpen.addEventListener('click', openFile);
	  tabOpen.addEventListener('click', newFile);
	  if (btnSplit) {
	    btnSplit.addEventListener('click', function() {
	      toggleSplitView();
	    });
	  }
	  btnSearch.addEventListener('click', showFind);
	  document.addEventListener('click', function(e) {
	    closeOverlaysOutside(e.target);
	    var unpinTab = hit(e, '#tabs [data-unpin-tab]');
	    if (unpinTab) {
	      e.preventDefault();
	      e.stopPropagation();
	      requestTabAction('toggle-pin', unpinTab.getAttribute('data-unpin-tab'));
	      return;
	    }
	    var closeTab = hit(e, '#tabs [data-close-tab], .missing-file [data-close-tab]');
	    if (closeTab) {
	      e.preventDefault();
	      e.stopPropagation();
	      requestTabAction('close', closeTab.getAttribute('data-close-tab'));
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
	      requestTabAction('activate', tab.getAttribute('data-tab-id'));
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
	      copyText(text, function() {
	        var orig = copyBtn.textContent;
	        copyBtn.textContent = L_COPIED;
	        copyBtn.classList.add('copied');
	        setTimeout(function() {
	          copyBtn.textContent = orig;
	          copyBtn.classList.remove('copied');
	        }, COPY_FLASH_MS);
	      });
	      return;
	    }
	    var img = hit(e, '#preview img');
	    if (img && (!inEdit() || document.body.classList.contains('split-view'))) {
	      e.preventDefault();
	      openLightbox(img.src, img.alt || img.title || '', img);
	      return;
	    }
	    var openBtn = hit(e, '.empty [data-open-file]');
	    if (openBtn) {
	      e.preventDefault();
	      openFile();
	      return;
	    }
	    var recentBtn = hit(e, '.empty [data-recent-index]');
	    if (recentBtn) {
	      e.preventDefault();
	      window.ipc.postMessage('open-recent:' + recentBtn.getAttribute('data-recent-index'));
	    }
	  });
	  findInput.addEventListener('compositionstart', function() { composingFind = true; });
	  findInput.addEventListener('compositionend', function() { composingFind = false; scheduleFind(); });
	  findInput.addEventListener('input', function(e) {
	    if (composingFind || e.isComposing) return;
	    scheduleFind();
	  });
	  findInput.addEventListener('keydown', function(e) {
	    if (composingFind || e.isComposing) return;
	    if (e.key === 'Enter') { e.preventDefault(); runFind(e.shiftKey); }
	    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hideFind(); }
	  });
	  findPrev.addEventListener('click', function() { runFind(true); });
	  findNext.addEventListener('click', function() { runFind(false); });
	  findClose.addEventListener('click', hideFind);

	  btnToggle.addEventListener('click', function() {
	    window.__mdPreviewerToggleEdit();
	  });
	  btnZoom.addEventListener('click', function() {
	    settingsControl.classList.remove('open');
	    zoomControl.classList.toggle('open');
	  });
	  btnSettings.addEventListener('click', function() {
	    zoomControl.classList.remove('open');
	    settingsControl.classList.toggle('open');
	  });
	  // 只上报点击，选中态一律等 Rust 存盘后通过 __setSettings 回显，避免界面和实际配置不一致
	  settingsControl.addEventListener('click', function(e) {
	    var tabBtn = hit(e, '.settings-tab-btn');
	    if (tabBtn) {
	      e.preventDefault();
	      var targetTab = tabBtn.getAttribute('data-settings-tab');
	      var allTabBtns = settingsControl.querySelectorAll('.settings-tab-btn');
	      var allContents = settingsControl.querySelectorAll('.settings-tab-content');
	      for (var t = 0; t < allTabBtns.length; t++) {
	        allTabBtns[t].classList.toggle('active', allTabBtns[t].getAttribute('data-settings-tab') === targetTab);
	      }
	      for (var c = 0; c < allContents.length; c++) {
	        allContents[c].classList.toggle('active', allContents[c].id === 'settings-tab-' + targetTab);
	      }
	      return;
	    }
	    var shortcutBtn = hit(e, '[data-shortcut-toggle]');
	    if (shortcutBtn) {
	      e.preventDefault();
	      var scId = shortcutBtn.getAttribute('data-shortcut-toggle');
	      var action = shortcutBtn.getAttribute('data-value');
	      if (window.ipc) {
	        if (action === 'disable') {
	          window.ipc.postMessage('set-setting:disable-shortcut=' + scId);
	        } else {
	          window.ipc.postMessage('set-setting:enable-shortcut=' + scId);
	        }
	      }
	      return;
	    }
	    var openLogBtn = hit(e, '#btn-open-log');
	    if (openLogBtn) {
	      e.preventDefault();
	      if (window.ipc) window.ipc.postMessage('open-log');
	      return;
	    }
	    var clearLogBtn = hit(e, '#btn-clear-log');
	    if (clearLogBtn) {
	      e.preventDefault();
	      if (window.ipc) window.ipc.postMessage('clear-log');
	      return;
	    }
	    var btn = hit(e, '[data-setting]');
	    if (!btn) return;
	    e.preventDefault();
	    window.ipc.postMessage('set-setting:' + btn.getAttribute('data-setting') + '=' + btn.getAttribute('data-value'));
	  });
	  // 侧栏空状态提示条，大纲和文件列表共用同一份结构
  function emptyNote(text) {
    var el = document.createElement('div');
    el.className = 'sidebar-empty';
    el.textContent = text;
    return el;
  }
  function renderSidebar() {
	    var sections = sidebarEl.querySelectorAll('[data-sidebar-section]');
	    for (var s = 0; s < sections.length; s++) {
	      sections[s].setAttribute('aria-pressed', sections[s].getAttribute('data-sidebar-section') === sidebarSection ? 'true' : 'false');
	    }
	    if (sidebarTitleEl) {
	      sidebarTitleEl.textContent = SIDEBAR_SECTION_TITLES[sidebarSection] || '';
	    }
	    if (sidebarActionsEl) {
	      sidebarActionsEl.style.display = sidebarSection === 'folder' ? '' : 'none';
	    }
	    if (sidebarRootBar) {
	      sidebarRootBar.style.display = sidebarSection === 'folder' && sidebarData.root ? 'flex' : 'none';
	    }
	    if (sidebarRootName) {
	      sidebarRootName.textContent = sidebarData.rootName || '';
	      sidebarRootName.title = sidebarData.root || '';
	    }
	    if (btnSidebarUp) {
	      btnSidebarUp.disabled = !sidebarData.canGoUp;
	    }
	    if (sidebarFilterWrap) {
	      sidebarFilterWrap.style.display = sidebarSection === 'outline' ? 'none' : 'block';
	    }
	    sidebarList.textContent = '';
	    hideSidebarTooltip();
	    // 清空按钮只在最近打开分区且有记录时出现，空列表没有可清的内容
	    var hasRecent = sidebarSection === 'recent' && (sidebarData.recent || []).length > 0;
	    if (sidebarFooter) sidebarFooter.style.display = hasRecent ? 'block' : 'none';
	    if (sidebarSection === 'outline') {
	      var preview = previewEl;
	      outlineHeadings = preview ? Array.prototype.slice.call(preview.querySelectorAll('h1, h2, h3, h4, h5, h6')) : [];
	      lastOutlineActiveId = '';
	      if (!outlineHeadings.length) {
	        sidebarList.appendChild(emptyNote(SIDEBAR_OUTLINE_EMPTY));
	        return;
	      }
	      for (var i = 0; i < outlineHeadings.length; i++) {
	        var h = outlineHeadings[i];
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
	        sidebarList.appendChild(btn);
	      }
	      updateOutlineActive();
	      return;
	    }
	    var items = sidebarData[sidebarSection] || [];
	    var filter = sidebarFilterQuery.trim().toLowerCase();
	    if (filter) {
	      items = items.filter(function(item) {
	        var hay = ((item.name || '') + ' ' + (item.dir || '')).toLowerCase();
	        return hay.indexOf(filter) >= 0;
	      });
	    }
	    if (!items.length) {
	      sidebarList.appendChild(emptyNote(SIDEBAR_EMPTY));
	      return;
	    }
	    items.forEach(function(item) {
	      var btn = document.createElement('button');
	      btn.type = 'button';
	      var isFolderSection = sidebarSection === 'folder';
	      var isDir = isFolderSection && item.kind === 'dir';
	      var isTree = isFolderSection && (item.kind === 'dir' || item.kind === 'file');
	      btn.className = 'sidebar-item' + (isTree ? ' tree-item' : '') + (item.expanded ? ' expanded' : '') + (item.active ? ' active' : '') + (selectedSidebarPath === item.path ? ' selected' : '');
	      btn.setAttribute('data-sidebar-path', item.path);
	      if (isFolderSection) {
	        btn.setAttribute('data-sidebar-kind', isDir ? 'dir' : 'file');
	      }
	      if (isTree) {
	        var depth = filter ? 0 : (item.depth || 0);
	        btn.style.paddingLeft = (8 + depth * 14) + 'px';
	        var chev = document.createElement('span');
	        chev.className = 'tree-chevron' + (isDir ? '' : ' spacer');
	        if (isDir) chev.innerHTML = ICON_TREE_CHEVRON;
	        var icon = document.createElement('span');
	        icon.className = 'tree-icon';
	        icon.innerHTML = isDir ? ICON_TREE_FOLDER : ICON_TREE_FILE;
	        btn.appendChild(chev);
	        btn.appendChild(icon);
	      }
	      var name = document.createElement('span');
	      name.className = 'sidebar-name';
	      name.textContent = item.name;
	      btn.appendChild(name);
	      // 最近打开会跨目录，补一行所在目录才分得清同名文件
	      if (sidebarSection === 'recent') {
	        var dir = document.createElement('span');
	        dir.className = 'sidebar-dir';
	        dir.textContent = item.dir;
	        btn.appendChild(dir);
	      }
	      sidebarList.appendChild(btn);
	    });
	  }
	  if (sidebarFilterInput) {
	    sidebarFilterInput.addEventListener('input', function() {
	      sidebarFilterQuery = sidebarFilterInput.value || '';
	      renderSidebar();
	    });
	    sidebarFilterInput.addEventListener('keydown', function(e) {
	      if (e.key === 'Escape' && sidebarFilterInput.value) {
	        e.stopPropagation();
	        sidebarFilterInput.value = '';
	        sidebarFilterQuery = '';
	        renderSidebar();
	      }
	    });
	  }
	  function updateOutlineActive() {
	    if (sidebarSection !== 'outline') return;
	    if (!outlineHeadings.length && previewEl) {
	      outlineHeadings = Array.prototype.slice.call(previewEl.querySelectorAll('h1, h2, h3, h4, h5, h6'));
	    }
	    if (!outlineHeadings.length) return;
	    var activeId = null;
	    for (var i = 0; i < outlineHeadings.length; i++) {
	      var rect = outlineHeadings[i].getBoundingClientRect();
	      if (rect.top <= OUTLINE_ACTIVE_OFFSET_PX) {
	        activeId = outlineHeadings[i].id;
	      } else {
	        break;
	      }
	    }
	    if (!activeId && outlineHeadings.length > 0) activeId = outlineHeadings[0].id;
	    if (activeId === lastOutlineActiveId) return;
	    lastOutlineActiveId = activeId;
	    var items = sidebarList.querySelectorAll('.outline-item');
	    for (var j = 0; j < items.length; j++) {
	      var match = items[j].getAttribute('data-outline-id') === activeId;
	      items[j].classList.toggle('active', match);
	      if (match && items[j].scrollIntoView) {
	        items[j].scrollIntoView({ block: 'nearest' });
	      }
	    }
	  }
	  window.addEventListener('scroll', function() {
	    if (sidebarSection !== 'outline' || outlineScrollRaf) return;
	    outlineScrollRaf = requestAnimationFrame(function() {
	      outlineScrollRaf = 0;
	      updateOutlineActive();
	    });
	  }, { passive: true });
	  // 侧栏宽度：默认值由 Rust 注入到 --sidebar-width，拖动只改这个 CSS 变量，
	  // 松手才把结果报给 Rust 落盘；这里的范围只为拖动手感，权威范围在 window.rs
	  var SIDEBAR_MIN_W = 180;
	  var SIDEBAR_MAX_W = 560;
	  // 默认宽度不在前端写第二份：直接取页面初始的 --sidebar-width
	  var SIDEBAR_DEFAULT_W = parseFloat(
	    getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width'),
	  );
	  function applySidebarWidth(px) {
	    var width = Math.round(Number(px));
	    if (!isFinite(width)) return;
	    width = Math.min(SIDEBAR_MAX_W, Math.max(SIDEBAR_MIN_W, width));
	    document.documentElement.style.setProperty('--sidebar-width', width + 'px');
	    // 拖拽条是可聚焦的 separator，读屏靠 valuenow 播报当前宽度
	    if (sidebarResizer) sidebarResizer.setAttribute('aria-valuenow', width);
	  }
	  function reportSidebarWidth() {
	    window.ipc.postMessage(
	      'set-setting:sidebar-width=' + Math.round(sidebarEl.getBoundingClientRect().width),
	    );
	  }
	  var sidebarResizer = document.getElementById('sidebar-resizer');
	  if (sidebarResizer) {
	    sidebarResizer.setAttribute('aria-valuemin', SIDEBAR_MIN_W);
	    sidebarResizer.setAttribute('aria-valuemax', SIDEBAR_MAX_W);
	    sidebarResizer.addEventListener('mousedown', function(e) {
	      if (e.button !== 0) return;
	      e.preventDefault();
	      sidebarResizer.classList.add('dragging');
	      document.body.classList.add('sidebar-resizing');
	      function onMove(moveEvent) { applySidebarWidth(moveEvent.clientX); }
	      function onUp() {
	        window.removeEventListener('mousemove', onMove);
	        window.removeEventListener('mouseup', onUp);
	        sidebarResizer.classList.remove('dragging');
	        document.body.classList.remove('sidebar-resizing');
	        reportSidebarWidth();
	      }
	      window.addEventListener('mousemove', onMove);
	      window.addEventListener('mouseup', onUp);
	    });
	    // 键盘入口：拖拽条能 Tab 聚焦，方向键微调（Shift 加大步长），双击回默认宽度
	    sidebarResizer.addEventListener('keydown', function(e) {
	      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
	      e.preventDefault();
	      var step = e.shiftKey ? 64 : 16;
	      var current = sidebarEl.getBoundingClientRect().width;
	      applySidebarWidth(current + (e.key === 'ArrowLeft' ? -step : step));
	      reportSidebarWidth();
	    });
	    sidebarResizer.addEventListener('dblclick', function() {
	      applySidebarWidth(SIDEBAR_DEFAULT_W);
	      reportSidebarWidth();
	    });
	  }
	  window.__setSidebar = function(data) {
	    sidebarData = data || { root: '', rootName: '', canGoUp: false, folder: [], recent: [] };
	    renderSidebar();
	  };
	  window.__revealSidebarActive = function() {
	    var active = sidebarList && sidebarList.querySelector('.sidebar-item.active');
	    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
	  };
	  if (btnSidebarUp) btnSidebarUp.addEventListener('click', function() { window.ipc.postMessage('sidebar-up'); });
	  if (btnSidebarOpenFolder) btnSidebarOpenFolder.addEventListener('click', function() { window.ipc.postMessage('sidebar-open-folder'); });
	  if (btnSidebarLocate) btnSidebarLocate.addEventListener('click', function() { window.ipc.postMessage('sidebar-locate-active'); });
	  if (btnSidebarCollapse) btnSidebarCollapse.addEventListener('click', function() { window.ipc.postMessage('sidebar-collapse-all'); });
	  if (btnSidebarRefresh) btnSidebarRefresh.addEventListener('click', function() { window.ipc.postMessage('sidebar-refresh'); });
	  // 侧栏开合：按钮和 Ctrl+B 走同一条路。
	  // 立刻切换视觉状态，落盘交给 Rust；回显时状态一致，不会来回跳
	  function toggleSidebar() {
	    var open = !document.body.classList.contains('sidebar-open');
	    document.body.classList.toggle('sidebar-open', open);
	    window.ipc.postMessage('set-setting:sidebar=' + (open ? '1' : '0'));
	  }
	  btnSidebar.addEventListener('click', toggleSidebar);
	  sidebarEl.addEventListener('click', function(e) {
	    var section = hit(e, '[data-sidebar-section]');
	    if (section) {
	      sidebarSection = section.getAttribute('data-sidebar-section');
	      renderSidebar();
	      return;
	    }
	    var outlineItem = hit(e, '[data-outline-id]');
	    if (outlineItem) {
	      var targetHeading = document.getElementById(outlineItem.getAttribute('data-outline-id'));
	      if (targetHeading) {
	        // 大文档的组高是预估的，平滑滚动会边滚边重排、实测八秒都落不下来；
	        // 直接跳一帧到位，所以这类文档不开动画
	        var lazy = !!previewEl.querySelector('.mdp-md-chunk');
	        targetHeading.scrollIntoView({ behavior: lazy ? 'auto' : 'smooth', block: 'start' });
	      }
	      return;
	    }
	    var item = hit(e, '[data-sidebar-path]');
	    if (item) {
	      var path = item.getAttribute('data-sidebar-path');
	      selectedSidebarPath = path;
	      if (item.getAttribute('data-sidebar-kind') === 'dir') {
	        window.ipc.postMessage('sidebar-toggle-dir:' + path);
	      } else {
	        window.ipc.postMessage('open-doc:' + path);
	      }
	    }
	  });
	  renderSidebar();
	  // 完整路径用自定义悬浮框展示：侧栏条目只放得下文件名和目录名，原生 title 样式不可控且长路径会被截断
	  function showSidebarTooltip(item) {
	    if (!sidebarTooltip) return;
	    var rect = item.getBoundingClientRect();
	    sidebarTooltip.textContent = item.getAttribute('data-sidebar-path');
	    sidebarTooltip.style.display = 'block';
	    var width = sidebarTooltip.offsetWidth || 200;
	    var height = sidebarTooltip.offsetHeight || 40;
	    var left = Math.min(rect.right + OVERLAY_MARGIN_PX, window.innerWidth - width - OVERLAY_MARGIN_PX);
	    var top = Math.min(rect.top, window.innerHeight - height - OVERLAY_MARGIN_PX);
	    sidebarTooltip.style.left = Math.max(OVERLAY_MARGIN_PX, left) + 'px';
	    sidebarTooltip.style.top = Math.max(OVERLAY_MARGIN_PX, top) + 'px';
	  }
	  function hideSidebarTooltip() {
	    if (sidebarTooltipTimer) {
	      clearTimeout(sidebarTooltipTimer);
	      sidebarTooltipTimer = 0;
	    }
	    if (sidebarTooltip) sidebarTooltip.style.display = 'none';
	  }
	  sidebarList.addEventListener('mouseover', function(e) {
	    var item = hit(e, '[data-sidebar-path]');
	    if (!item) return;
	    // 在同一条目内部的子元素之间移动不算重新进入
	    if (e.relatedTarget && item.contains(e.relatedTarget)) return;
	    hideSidebarTooltip();
	    sidebarTooltipTimer = setTimeout(function() {
	      sidebarTooltipTimer = 0;
	      showSidebarTooltip(item);
	    }, TOOLTIP_DELAY_MS);
	  });
	  sidebarList.addEventListener('mouseout', function(e) {
	    var item = hit(e, '[data-sidebar-path]');
	    if (!item) return;
	    if (e.relatedTarget && item.contains(e.relatedTarget)) return;
	    hideSidebarTooltip();
	  });
	  sidebarList.addEventListener('scroll', hideSidebarTooltip, { passive: true });
	  function showRecentContextMenu(path, x, y) {
	    if (!recentContextMenu) return;
	    hideSidebarTooltip();
	    hideTabContextMenu();
	    hideFolderContextMenu();
	    recentContextPath = path;
	    recentContextMenu.style.display = 'block';
	    var menuWidth = recentContextMenu.offsetWidth || 160;
	    var menuHeight = recentContextMenu.offsetHeight || 110;
	    recentContextMenu.style.left = Math.max(OVERLAY_MARGIN_PX, Math.min(x, window.innerWidth - menuWidth - OVERLAY_MARGIN_PX)) + 'px';
	    recentContextMenu.style.top = Math.max(OVERLAY_MARGIN_PX, Math.min(y, window.innerHeight - menuHeight - OVERLAY_MARGIN_PX)) + 'px';
	  }
	  function hideRecentContextMenu() {
	    if (recentContextMenu) recentContextMenu.style.display = 'none';
	    recentContextPath = '';
	  }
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
	    if (inputModal) inputModal.style.display = 'none';
	    if (inputModalError) inputModalError.style.display = 'none';
	    inputModalSubmitHandler = null;
	  }
	  function openInputModal(title, initialValue, placeholder, selectStem, onSubmit) {
	    if (!inputModal || !inputModalField) return;
	    hideFolderContextMenu();
	    hideRecentContextMenu();
	    hideTabContextMenu();
	    if (inputModalTitle) inputModalTitle.textContent = title || '';
	    inputModalField.value = initialValue || '';
	    inputModalField.placeholder = placeholder || '';
	    if (inputModalError) {
	      inputModalError.textContent = '';
	      inputModalError.style.display = 'none';
	    }
	    inputModalSubmitHandler = onSubmit;
	    inputModal.style.display = 'flex';
	    inputModalField.focus();
	    if (selectStem && initialValue) {
	      var dot = initialValue.lastIndexOf('.');
	      if (dot > 0) inputModalField.setSelectionRange(0, dot);
	      else inputModalField.select();
	    } else {
	      inputModalField.select();
	    }
	  }
	  if (inputModalCancel) inputModalCancel.addEventListener('click', hideInputModal);
	  if (inputModalBackdrop) inputModalBackdrop.addEventListener('click', hideInputModal);
	  if (inputModalForm) {
	    inputModalForm.addEventListener('submit', function(e) {
	      e.preventDefault();
	      var val = (inputModalField && inputModalField.value ? inputModalField.value : '').trim();
	      if (!isValidEntryName(val)) {
	        if (inputModalError) {
	          inputModalError.textContent = CFG.inputInvalidNameJs || '';
	          inputModalError.style.display = 'block';
	        }
	        if (inputModalField) inputModalField.focus();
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
	  function showFolderContextMenu(target, x, y) {
	    if (!folderContextMenu) return;
	    hideSidebarTooltip();
	    hideTabContextMenu();
	    hideRecentContextMenu();
	    folderContextTarget = target;
	    var isRoot = target.kind === 'root';
	    ['rename', 'delete', 'copy-rel-path'].forEach(function(act) {
	      var btn = folderContextMenu.querySelector('[data-folder-action="' + act + '"]');
	      if (btn) btn.disabled = isRoot;
	    });
	    folderContextMenu.style.display = 'block';
	    var menuWidth = folderContextMenu.offsetWidth || 170;
	    var menuHeight = folderContextMenu.offsetHeight || 220;
	    folderContextMenu.style.left = Math.max(OVERLAY_MARGIN_PX, Math.min(x, window.innerWidth - menuWidth - OVERLAY_MARGIN_PX)) + 'px';
	    folderContextMenu.style.top = Math.max(OVERLAY_MARGIN_PX, Math.min(y, window.innerHeight - menuHeight - OVERLAY_MARGIN_PX)) + 'px';
	  }
	  function hideFolderContextMenu() {
	    if (folderContextMenu) folderContextMenu.style.display = 'none';
	    folderContextTarget = null;
	  }
	  sidebarList.addEventListener('contextmenu', function(e) {
	    var item = hit(e, '[data-sidebar-path]');
	    if (sidebarSection === 'recent') {
	      if (!item) return;
	      e.preventDefault();
	      e.stopPropagation();
	      showRecentContextMenu(item.getAttribute('data-sidebar-path'), e.clientX, e.clientY);
	      return;
	    }
	    if (sidebarSection === 'folder' && folderContextMenu) {
	      var target = item
	        ? { path: item.getAttribute('data-sidebar-path'), kind: item.getAttribute('data-sidebar-kind') || 'file' }
	        : (sidebarData.root ? { path: sidebarData.root, kind: 'root' } : null);
	      if (!target) return;
	      if (item) selectedSidebarPath = target.path;
	      e.preventDefault();
	      e.stopPropagation();
	      showFolderContextMenu(target, e.clientX, e.clientY);
	    }
	  });
	  if (folderContextMenu) {
	    folderContextMenu.addEventListener('click', function(e) {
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
	        copyText(target.path);
	      } else if (action === 'copy-rel-path') {
	        copyText(computeRelativePath(sidebarData.root, target.path));
	      } else if (action === 'reveal') {
	        window.ipc.postMessage('reveal-path:' + target.path);
	      }
	    });
	  }
	  if (recentContextMenu) {
	    recentContextMenu.addEventListener('click', function(e) {
	      var item = hit(e, '[data-recent-action]');
	      if (!item) return;
	      var action = item.getAttribute('data-recent-action');
	      var path = recentContextPath;
	      hideRecentContextMenu();
	      if (!path) return;
	      if (action === 'reveal') {
	        window.ipc.postMessage('reveal-path:' + path);
	      } else if (action === 'copy-path') {
	        copyText(path);
	      } else if (action === 'remove') {
	        window.ipc.postMessage('forget-recent:' + path);
	      }
	    });
	  }
	  if (sidebarClearRecent) {
	    sidebarClearRecent.addEventListener('click', function() {
	      window.ipc.postMessage('clear-recent');
	    });
	  }
	  var authorDoc = { titleLine: '', title: '' };
	  var authorMode = false;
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
	  // 正文按屏幕上看到的取：逐个顶层块读 innerText，段落之间留空行。
	  // 用渲染结果而不是 Markdown 原文，复制出来才不会带 # * ` 这些语法
	  function authorBodyText() {
	    var preview = previewEl;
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
	    var preview = previewEl;
	    if (!preview) return;
	    var stale = preview.querySelectorAll('.author-actions, .author-body-actions');
	    for (var i = 0; i < stale.length; i++) {
	      stale[i].parentNode.removeChild(stale[i]);
	    }
	    if (!authorMode) return;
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
	    // 标题可能在大文档的分组里，按钮要插到标题自己的那一层，不能假定标题是 #preview 的直接子节点
	    if (heading) heading.parentNode.insertBefore(bodyActions, heading.nextSibling);
	    else preview.insertBefore(bodyActions, preview.firstChild);
	  }
	  window.__applyAuthorMode = applyAuthorMode;
	  window.__setAuthorDoc = function(doc) {
	    authorDoc = doc || { titleLine: '', title: '' };
	    applyAuthorMode();
	  };
	  // 页面由 with_html 载入，不是安全上下文，navigator.clipboard 未必可用，所以留一条 execCommand 退路
	  function authorCopyFallback(text) {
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
	  function copyText(text, callback) {
	    if (!text) return;
	    if (navigator.clipboard && navigator.clipboard.writeText) {
	      navigator.clipboard.writeText(text).then(function() {
	        if (callback) callback();
	      }, function() {
	        if (authorCopyFallback(text) && callback) callback();
	      });
	    } else {
	      if (authorCopyFallback(text) && callback) callback();
	    }
	  }
	  function setupCodeBlockCopyButtons() {
	    var preview = previewEl;
	    if (!preview) return;
	    var pres = preview.querySelectorAll('pre');
	    for (var i = 0; i < pres.length; i++) {
	      var pre = pres[i];
	      if (pre.classList && (pre.classList.contains('front-matter') || pre.classList.contains('mdp-mermaid'))) continue;
	      if (pre.querySelector('.code-copy-btn')) continue;
	      var btn = document.createElement('button');
	      btn.type = 'button';
	      btn.className = 'code-copy-btn';
	      btn.textContent = L_COPY;
	      btn.setAttribute('aria-label', L_COPY);
	      pre.appendChild(btn);
	    }
	  }
	  function showTabContextMenu(id, path, x, y) {
	    if (!tabContextMenu) return;
	    hideRecentContextMenu();
	    hideFolderContextMenu();
	    contextMenuTabId = id;
	    contextMenuTabPath = path || '';
	    var tabIndex = -1;
	    var tabObj = null;
	    for (var i = 0; i < currentTabs.length; i++) {
	      if (String(currentTabs[i].id) === String(id)) {
	        tabIndex = i;
	        tabObj = currentTabs[i];
	        break;
	      }
	    }
	    var pinBtn = tabContextMenu.querySelector('[data-tab-action="toggle-pin"]');
	    if (pinBtn) {
	      pinBtn.textContent = (tabObj && tabObj.pinned) ? (CFG.tabUnpinJs || 'Unpin Tab') : (CFG.tabPinJs || 'Pin Tab');
	    }
	    var closeOthersBtn = tabContextMenu.querySelector('[data-tab-action="close-others"]');
	    if (closeOthersBtn) {
	      closeOthersBtn.disabled = !currentTabs.some(function(t) { return String(t.id) !== String(id) && !t.pinned; });
	    }
	    var closeLeftBtn = tabContextMenu.querySelector('[data-tab-action="close-left"]');
	    if (closeLeftBtn) {
	      closeLeftBtn.disabled = tabIndex <= 0 || !currentTabs.slice(0, tabIndex).some(function(t) { return !t.pinned; });
	    }
	    var closeRightBtn = tabContextMenu.querySelector('[data-tab-action="close-right"]');
	    if (closeRightBtn) {
	      closeRightBtn.disabled = tabIndex < 0 || !currentTabs.slice(tabIndex + 1).some(function(t) { return !t.pinned; });
	    }
	    var closeAllBtn = tabContextMenu.querySelector('[data-tab-action="close-all"]');
	    if (closeAllBtn) {
	      closeAllBtn.disabled = !currentTabs.some(function(t) { return !t.pinned; });
	    }
	    tabContextMenu.style.display = 'block';
	    var menuWidth = tabContextMenu.offsetWidth || 160;
	    var menuHeight = tabContextMenu.offsetHeight || 130;
	    var posX = Math.min(x, window.innerWidth - menuWidth - OVERLAY_MARGIN_PX);
	    var posY = Math.min(y, window.innerHeight - menuHeight - OVERLAY_MARGIN_PX);
	    tabContextMenu.style.left = Math.max(OVERLAY_MARGIN_PX, posX) + 'px';
	    tabContextMenu.style.top = Math.max(OVERLAY_MARGIN_PX, posY) + 'px';
	  }
	  function hideTabContextMenu() {
	    if (tabContextMenu) tabContextMenu.style.display = 'none';
	    contextMenuTabId = null;
	    contextMenuTabPath = '';
	  }
	  if (tabsEl) {
	    tabsEl.addEventListener('contextmenu', function(e) {
	      var tab = hit(e, '[data-tab-id]');
	      if (!tab) return;
	      e.preventDefault();
	      e.stopPropagation();
	      showTabContextMenu(tab.getAttribute('data-tab-id'), tab.title, e.clientX, e.clientY);
	    });
	    tabsEl.addEventListener('auxclick', function(e) {
	      if (e.button === 1) {
	        var tab = hit(e, '[data-tab-id]');
	        if (tab) {
	          e.preventDefault();
	          e.stopPropagation();
	          requestTabAction('close', tab.getAttribute('data-tab-id'));
	        }
	      }
	    });
	  }
	  if (tabContextMenu) {
	    tabContextMenu.addEventListener('click', function(e) {
	      var item = hit(e, '[data-tab-action]');
	      if (!item || item.disabled) return;
	      var action = item.getAttribute('data-tab-action');
	      var id = contextMenuTabId;
	      var path = contextMenuTabPath;
	      hideTabContextMenu();
	      if (!id) return;
	      if (action === 'toggle-pin') {
	        requestTabAction('toggle-pin', id);
	      } else if (action === 'close') {
	        requestTabAction('close', id);
	      } else if (action === 'close-others') {
	        requestTabAction('close-others', id);
	      } else if (action === 'close-left') {
	        requestTabAction('close-left', id);
	      } else if (action === 'close-right') {
	        requestTabAction('close-right', id);
	      } else if (action === 'close-all') {
	        requestTabAction('close-all', id);
	      } else if (action === 'copy-path') {
	        if (path) copyText(path);
	      } else if (action === 'reveal') {
	        window.ipc.postMessage('reveal-tab:' + id);
	      }
	    });
	  }
	  function updateLightboxTransform() {
	    if (!lbImg) return;
	    lbImg.style.transform = 'translate(' + lbTranslateX + 'px, ' + lbTranslateY + 'px) scale(' + lbScale + ')';
	    if (lbZoomReset) lbZoomReset.textContent = Math.round(lbScale * 100) + '%';
	  }
	  function updateLightboxNav() {
	    var multi = lbItems.length > 1;
	    if (lbPrev) lbPrev.style.display = multi ? '' : 'none';
	    if (lbNext) lbNext.style.display = multi ? '' : 'none';
	    if (lbCounter) {
	      lbCounter.style.display = multi ? '' : 'none';
	      lbCounter.textContent = multi ? (lbIndex + 1) + ' / ' + lbItems.length : '';
	    }
	  }
	  function showLightboxItem(index) {
	    if (!lbImg || !lbItems.length) return;
	    lbIndex = (index + lbItems.length) % lbItems.length;
	    var item = lbItems[lbIndex];
	    lbImg.src = item.src;
	    if (lbCaption) lbCaption.textContent = item.caption || '';
	    lbScale = 1.0;
	    lbTranslateX = 0;
	    lbTranslateY = 0;
	    updateLightboxTransform();
	    updateLightboxNav();
	  }
	  function openLightbox(src, caption, sourceImg) {
	    if (!lightbox || !lbImg) return;
	    var imgs = previewEl ? Array.prototype.slice.call(previewEl.querySelectorAll('img')) : [];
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
	    lightbox.style.display = 'flex';
	    document.body.classList.add('lightbox-open');
	  }
	  function closeLightbox() {
	    if (!lightbox) return;
	    lightbox.style.display = 'none';
	    document.body.classList.remove('lightbox-open');
	    if (lbImg) lbImg.src = '';
	    lbItems = [];
	    lbIndex = -1;
	  }
	  if (lbPrev) lbPrev.addEventListener('click', function(e) {
	    e.stopPropagation();
	    if (lbItems.length > 1) showLightboxItem(lbIndex - 1);
	  });
	  if (lbNext) lbNext.addEventListener('click', function(e) {
	    e.stopPropagation();
	    if (lbItems.length > 1) showLightboxItem(lbIndex + 1);
	  });
	  if (lbClose) lbClose.addEventListener('click', function(e) { e.stopPropagation(); closeLightbox(); });
	  if (lbZoomIn) lbZoomIn.addEventListener('click', function(e) {
	    e.stopPropagation();
	    lbScale = Math.min(5.0, lbScale + 0.25);
	    updateLightboxTransform();
	  });
	  if (lbZoomOut) lbZoomOut.addEventListener('click', function(e) {
	    e.stopPropagation();
	    lbScale = Math.max(0.2, lbScale - 0.25);
	    updateLightboxTransform();
	  });
	  if (lbZoomReset) lbZoomReset.addEventListener('click', function(e) {
	    e.stopPropagation();
	    lbScale = 1.0;
	    lbTranslateX = 0;
	    lbTranslateY = 0;
	    updateLightboxTransform();
	  });
	  if (lightbox) {
	    lightbox.addEventListener('click', function(e) {
	      if (e.target === lightbox || (e.target && e.target.classList && (e.target.classList.contains('lightbox-backdrop') || e.target.classList.contains('lightbox-stage')))) {
	        closeLightbox();
	      }
	    });
	    lightbox.addEventListener('wheel', function(e) {
	      e.preventDefault();
	      var delta = e.deltaY < 0 ? 0.2 : -0.2;
	      lbScale = Math.min(5.0, Math.max(0.2, lbScale + delta));
	      updateLightboxTransform();
	    }, { passive: false });
	  }
	  if (lbImg) {
	    lbImg.addEventListener('dblclick', function(e) {
	      e.stopPropagation();
	      lbScale = Math.abs(lbScale - 1.0) < 0.05 ? 2.0 : 1.0;
	      lbTranslateX = 0;
	      lbTranslateY = 0;
	      updateLightboxTransform();
	    });
	    lbImg.addEventListener('mousedown', function(e) {
	      if (e.button !== 0) return;
	      e.preventDefault();
	      lbIsDragging = true;
	      lbStartX = e.clientX - lbTranslateX;
	      lbStartY = e.clientY - lbTranslateY;
	      var stage = lbImg.closest('.lightbox-stage');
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
	    if (lbImg) {
	      var stage = lbImg.closest('.lightbox-stage');
	      if (stage) stage.classList.remove('dragging');
	    }
	  });
	  function flashCopied(btn) {
	    var original = btn.textContent;
	    btn.textContent = AUTHOR_COPIED;
	    btn.classList.add('done');
	    setTimeout(function() {
	      btn.textContent = original;
	      btn.classList.remove('done');
	    }, AUTHOR_FLASH_MS);
	  }
	  document.addEventListener('click', function(e) {
	    var btn = hit(e, '.author-actions [data-author-copy], .author-body-actions [data-author-copy]');
	    if (!btn) return;
	    e.preventDefault();
	    var kind = btn.getAttribute('data-author-copy');
	    var text = kind === 'title-line' ? authorDoc.titleLine : (kind === 'title' ? authorDoc.title : authorBodyText());
	    if (!text) return;
	    copyText(text, function() { flashCopied(btn); });
	  });
	  window.__setSettings = function(settings) {
	    settings = settings || {};
	    authorMode = !!settings.authorMode;
	    applyAuthorMode();
	    document.body.classList.toggle('sidebar-open', !!settings.sidebarOpen);
	    applySidebarWidth(settings.sidebarWidth);
	    document.body.classList.toggle('no-wrap', settings.wordWrap === false);
	    disableAllShortcuts = !!settings.disableAllShortcuts;
	    disabledShortcuts = Array.isArray(settings.disabledShortcuts) ? settings.disabledShortcuts : [];
	    var current = {
	      'open-mode': settings.openMode,
	      'tab-mode': settings.tabMode,
	      'word-wrap': settings.wordWrap === false ? 'off' : 'on',
	      'author-mode': settings.authorMode ? 'on' : 'off',
	      'theme': settings.theme,
	      'update-mirror': settings.updateMirror ? 'on' : 'off',
	      'disable-all-shortcuts': settings.disableAllShortcuts ? 'on' : 'off'
	    };
	    updateMirror = !!settings.updateMirror;
	    var buttons = settingsControl.querySelectorAll('[data-setting]');
	    for (var i = 0; i < buttons.length; i++) {
	      var btn = buttons[i];
	      var selected = current[btn.getAttribute('data-setting')] === btn.getAttribute('data-value');
	      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
	    }
	    var shortcutsList = document.getElementById('shortcuts-list');
	    if (shortcutsList) {
	      shortcutsList.classList.toggle('disabled', disableAllShortcuts);
	    }
	    var scButtons = settingsControl.querySelectorAll('[data-shortcut-toggle]');
	    for (var s = 0; s < scButtons.length; s++) {
	      var scBtn = scButtons[s];
	      var scId = scBtn.getAttribute('data-shortcut-toggle');
	      var val = scBtn.getAttribute('data-value');
	      var isDisabled = disabledShortcuts.indexOf(scId) >= 0;
	      var isSelected = (val === 'disable' && isDisabled) || (val === 'enable' && !isDisabled);
	      scBtn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
	    }
	  };
	  btnZoomOut.addEventListener('click', function() { changeZoom(-ZOOM_STEP); });
	  btnZoomReset.addEventListener('click', function() { applyZoom(100, true); });
	  btnZoomIn.addEventListener('click', function() { changeZoom(ZOOM_STEP); });
  btnPrint.addEventListener('click', function() {
    if (inEdit()) leaveEdit();
    // Route through Rust: WKWebView ignores window.print(); wry's
    // WebView::print() calls the right native API on each platform.
    setTimeout(function(){ window.ipc.postMessage('print'); }, 0);
  });
	  ta.addEventListener('keydown', function(e) {
	    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
	    e.preventDefault();
	    var start = ta.selectionStart;
	    var end = ta.selectionEnd;
	    var val = ta.value;
	    if (start === end && !e.shiftKey) {
	      var inserted = false;
	      try { inserted = document.execCommand('insertText', false, '  '); } catch (_) {}
	      if (!inserted) {
	        ta.value = val.slice(0, start) + '  ' + val.slice(end);
	        ta.setSelectionRange(start + 2, start + 2);
	        ta.dispatchEvent(new Event('input', { bubbles: true }));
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
	    ta.setSelectionRange(lineStart, lineEnd);
	    var replaced = false;
	    try { replaced = document.execCommand('insertText', false, updated); } catch (_) {}
	    if (!replaced) {
	      ta.value = val.slice(0, lineStart) + updated + val.slice(lineEnd);
	      ta.dispatchEvent(new Event('input', { bubbles: true }));
	    }
	    ta.setSelectionRange(newStart, newEnd);
	  });
	  ta.addEventListener('input', function() {
	    setDirty(true);
	    scheduleAutosave();
	    if (document.body.classList.contains('split-view')) scheduleLiveRender();
	    autoResize();
	    updateDocumentStats(ta.value);
	    if (document.body.classList.contains('finding') && findInput.value.trim()) scheduleFind();
	  });
  window.addEventListener('resize', function() { if (inEdit()) autoResize(); });
  // 所有浮层的统一关闭入口：Escape 和点击空白处都走这里，新增浮层只需登记一处
  function closeAllOverlays() {
    var closed = false;
    if (encodingPopover && encodingPopover.style.display !== 'none') { encodingPopover.style.display = 'none'; closed = true; }
    if (zoomControl.classList.contains('open')) { zoomControl.classList.remove('open'); closed = true; }
    if (settingsControl.classList.contains('open')) { settingsControl.classList.remove('open'); closed = true; }
    if (tabContextMenu && tabContextMenu.style.display !== 'none') { hideTabContextMenu(); closed = true; }
    if (recentContextMenu && recentContextMenu.style.display !== 'none') { hideRecentContextMenu(); closed = true; }
    if (folderContextMenu && folderContextMenu.style.display !== 'none') { hideFolderContextMenu(); closed = true; }
    if (inputModal && inputModal.style.display !== 'none') { hideInputModal(); closed = true; }
    if (lightbox && lightbox.style.display !== 'none') { closeLightbox(); closed = true; }
    if (updateModal && updateModal.style.display !== 'none') { hideUpdateModal(); closed = true; }
    return closed;
  }
  // 点击浮层自身以外的地方就关掉它；各按钮不再 stopPropagation，右键菜单等才会在点击工具栏时一并收起
  function closeOverlaysOutside(target) {
    if (!zoomControl.contains(target)) zoomControl.classList.remove('open');
    if (!settingsControl.contains(target)) settingsControl.classList.remove('open');
    if (encodingPopover && !encodingPopover.contains(target) && (!btnEncoding || !btnEncoding.contains(target))) {
      encodingPopover.style.display = 'none';
    }
    if (tabContextMenu && !tabContextMenu.contains(target)) hideTabContextMenu();
    if (recentContextMenu && !recentContextMenu.contains(target)) hideRecentContextMenu();
    if (folderContextMenu && !folderContextMenu.contains(target)) hideFolderContextMenu();
  }
  // 双击取词高亮（Notepad++ 的 smart highlight）：把选中词在正文里的其它出现位置一起标出来，
  // 长文里就不用反复搜索去数它出现在哪。点别处、按 Esc、切文档都会清掉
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
  // 标记要拆掉原来的文本节点，压在里面的选区会跟着散掉，所以先按"第几个字符"记住选区再放回。
  // 标记不增删任何字符，改写前后正文的字符总数一致，按字符数就能重新定位
  function textOffsetOf(node, offset) {
    var walker = document.createTreeWalker(previewEl, NodeFilter.SHOW_TEXT);
    var seen = 0;
    while (walker.nextNode()) {
      if (walker.currentNode === node) return seen + offset;
      seen += walker.currentNode.nodeValue.length;
    }
    return -1;
  }
  function pointAtChar(index) {
    var walker = document.createTreeWalker(previewEl, NodeFilter.SHOW_TEXT);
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
    // 选区边界不在文本节点上（比如整段选中）时不折腾，留给浏览器自己处理
    if (start < 0 || end < 0) return null;
    // 双击选词常常把词前后的空白一起带上，收回去，让放回来的选区正好是那个词（Ctrl+C 不带多余空格）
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
    var walker = document.createTreeWalker(previewEl, NodeFilter.SHOW_TEXT, {
      acceptNode: function(node) {
        if (!node.nodeValue || node.nodeValue.toLowerCase().indexOf(needle) < 0) {
          return NodeFilter.FILTER_REJECT;
        }
        var parent = node.parentElement;
        // 搜索命中的 mark 不能重复包一层，否则清搜索结果时会把取词标记一起抹掉；
        // 公式和图表是渲染出来的画布，进去改写文本会破坏它们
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
    // 自己划的那段保留原生选中色，绿的只是其它出现位置
    if (offsets) restoreSelection(offsets);
  }
  // 取词范围：双击选中的词，或自己拖拽划出来的几个字。
  // 只要是一段不带空白的短文本就当"一个词"，返回空串表示这次不取词
  function selectedWord() {
    var sel = window.getSelection && window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return '';
    // 只认落在正文预览里的选区：编辑框、侧栏、搜索框里的选中不参与
    if (!previewEl.contains(sel.getRangeAt(0).commonAncestorContainer)) return '';
    // Chromium 双击选词常常把词后面的空格一起带上，先去空白再判断
    var word = String(sel).trim();
    if (!word || word.length > WORD_HIT_MAX_LEN || /\s/.test(word)) return '';
    return word;
  }
  // 松手时取词：拖拽划选（不管几个字）和双击都走这一条；
  // 双击自带的两次 mousedown 先清后标，接着这次 mouseup 再标一遍，结果一致
  document.addEventListener('mouseup', function(e) {
    if (e.button !== 0) return;
    var word = selectedWord();
    if (word) highlightWord(word, true);
  });
  // 双击自带的两次 mousedown 先清后标，顺序天然正确；点侧栏条目时也要清掉旧词
  document.addEventListener('mousedown', function() {
    if (wordHits.length) clearWordHits();
  });
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') clearWordHits();
  });
  // Ctrl+Tab 浮层：松开 Ctrl 才切，点到别处或窗口失焦就放弃
  document.addEventListener('keyup', function(e) {
    if (e.key === 'Control' || e.key === 'Meta') commitTabSwitcher();
  });
  // 点浮层里面交给它自己的 click 处理，点到别处才关闭
  document.addEventListener('mousedown', function(e) {
    // 只装了部分 DOM 的测试页没有浮层，这里必须容忍它不存在
    if (tabSwitcher && tabSwitcher.contains(e.target)) return;
    hideTabSwitcher();
  }, true);
  window.addEventListener('blur', hideTabSwitcher);
  // 文档切换时所有与旧文档绑定的临时状态都要归零：搜索、浮层、菜单、悬浮框和待触发的实时渲染
  function resetTransientUi() {
    hideFind();
    clearWordHits();
    closeAllOverlays();
    hideSidebarTooltip();
    cancelLiveRender();
  }

  document.addEventListener('keydown', function(e) {
	if (e.isComposing || e.keyCode === 229) return;
	// Ctrl+Tab 浮层是模态的：开着的时候只认 Tab / Shift+Tab / Esc，别的键不往下走
	if (tabSwitcherIndex >= 0) {
	  if (e.key === 'Tab' || e.keyCode === 9) {
	    e.preventDefault();
	    stepTabSwitcher(e.shiftKey);
	    return;
	  }
	  if (e.key === 'Escape') {
	    e.preventDefault();
	    hideTabSwitcher();
	    return;
	  }
	}
	// 只认真正的 Ctrl：macOS 上 Cmd+Tab 是系统切应用，页面拿不到，VS Code 同样只给 Ctrl+Tab
	if (e.ctrlKey && !e.metaKey && (e.key === 'Tab' || e.keyCode === 9)) {
	  if (!isShortcutEnabled('switch-tab')) return;
	  e.preventDefault();
	  if (tabSwitcherIndex >= 0) stepTabSwitcher(e.shiftKey);
	  else showTabSwitcher();
	  return;
	}
	if (lightbox && lightbox.style.display !== 'none') {
	  if (e.key === 'ArrowLeft' && lbItems.length > 1) {
	    e.preventDefault();
	    showLightboxItem(lbIndex - 1);
	    return;
	  }
	  if (e.key === 'ArrowRight' && lbItems.length > 1) {
	    e.preventDefault();
	    showLightboxItem(lbIndex + 1);
	    return;
	  }
	}
	if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 't' || e.key === 'T')) {
	  if (!isShortcutEnabled('reopen-tab')) return;
	  e.preventDefault();
	  if (window.ipc) window.ipc.postMessage('reopen-tab');
	  return;
	}
	if ((e.metaKey || e.ctrlKey) && (e.key === 'w' || e.key === 'W')) {
	  if (!isShortcutEnabled('close-tab')) return;
	  if (activeTabId) {
	    e.preventDefault();
	    requestTabAction('close', activeTabId);
	  }
	  return;
	}
	if ((e.metaKey || e.ctrlKey) && (e.key === 'n' || e.key === 'N')) {
	  if (!isShortcutEnabled('new-file')) return;
	  e.preventDefault();
	  newFile();
	  return;
	}
    if ((e.metaKey || e.ctrlKey) && (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd')) {
      if (!isShortcutEnabled('zoom-in')) return;
      e.preventDefault();
      changeZoom(ZOOM_STEP);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === '-' || e.code === 'NumpadSubtract')) {
      if (!isShortcutEnabled('zoom-out')) return;
      e.preventDefault();
      changeZoom(-ZOOM_STEP);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === '0' || e.code === 'Numpad0')) {
      if (!isShortcutEnabled('zoom-reset')) return;
      e.preventDefault();
      applyZoom(100, true);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'r' || e.key === 'R')) {
      if (!isShortcutEnabled('refresh')) return;
      e.preventDefault();
      if (!inEdit()) window.ipc.postMessage('refresh');
      return;
    }
	    if ((e.metaKey || e.ctrlKey) && (e.key === 'o' || e.key === 'O')) {
	      if (!isShortcutEnabled('open-file')) return;
	      e.preventDefault();
	      openFile();
	      return;
	    }
	    if ((e.metaKey || e.ctrlKey) && (e.key === 'b' || e.key === 'B')) {
	      if (!isShortcutEnabled('toggle-sidebar')) return;
	      e.preventDefault();
	      var wasOpen = document.body.classList.contains('sidebar-open');
	      toggleSidebar();
	      // 刚展开时把焦点直接放到拖拽条上，接着按 ←/→ 就能调宽度，不用先去 Tab 顺序里找它。
	      // 正在输入框里打字时不动焦点，免得把光标挪走
	      var active = document.activeElement;
	      var typing = active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT');
	      if (!wasOpen && !typing && sidebarResizer) sidebarResizer.focus();
	      return;
	    }
	    if ((e.metaKey || e.ctrlKey) && (e.key === 'f' || e.key === 'F')) {
	      if (!isShortcutEnabled('find')) return;
	      e.preventDefault();
	      showFind();
	      return;
	    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'e' || e.key === 'E')) {
      if (!isShortcutEnabled('toggle-edit')) return;
      e.preventDefault();
      window.__mdPreviewerToggleEdit();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 's' || e.key === 'S')) {
      if (!isShortcutEnabled('save-as')) return;
      e.preventDefault();
      saveAs();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 's' || e.key === 'S')) {
      if (!isShortcutEnabled('save')) return;
      if (inEdit()) { e.preventDefault(); save(); }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === 'p' || e.key === 'P')) {
      if (!isShortcutEnabled('print')) return;
      e.preventDefault();
      if (inEdit()) {
        leaveEdit();
        reportEditModeChange(true);
      }
      setTimeout(function(){ window.ipc.postMessage('print'); }, 0);
      return;
    }
	    if ((e.metaKey || e.ctrlKey) && (e.key === '\\' || e.code === 'Backslash')) {
	      if (!isShortcutEnabled('split-view')) return;
	      e.preventDefault();
	      if (!inEdit()) {
	        enterEdit();
	        reportEditModeChange(false);
	      }
	      toggleSplitView();
	      return;
	    }
	    if (e.key === 'F2' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
	      if (inputModal && inputModal.style.display !== 'none') return;
	      var activeEl = document.activeElement;
	      var inInput = activeEl && (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT');
	      if (!inInput && document.body.classList.contains('sidebar-open') && sidebarSection === 'folder' && selectedSidebarPath && (sidebarEl && (sidebarEl.contains(activeEl) || activeEl === document.body))) {
	        var found = (sidebarData.folder || []).filter(function(entry) { return entry.path === selectedSidebarPath; })[0];
	        if (found) {
	          e.preventDefault();
	          startSidebarRename(found.path, found.kind || 'file');
	          return;
	        }
	      }
	    }
	    if (e.key === 'Escape') {
	      if (!isShortcutEnabled('escape')) return;
	      if (closeAllOverlays()) return;
	      if (document.body.classList.contains('finding')) { hideFind(); return; }
	      if (inEdit()) {
	        leaveEdit();
	        reportEditModeChange(true);
	      }
	    }
  });

  // Called by Rust after a save (only preview is refreshed) or after an
  // external file change (both preview + textarea are refreshed).
  window.__setPreview = function(previewHtml, needsMath, needsMermaid) {
    if (arguments.length > 1 && window.__setFeatureFlags) {
      window.__setFeatureFlags(needsMath, needsMermaid);
    }
    // 旧的搜索高亮节点随 innerHTML 一起没了，命中列表必须重建，否则 n/m 和跳转都指向已脱离的节点
    findHits = [];
    currentFindHit = -1;
    lastFindQuery = '';
    previewEl.innerHTML = previewHtml;
    outlineHeadings = Array.prototype.slice.call(previewEl.querySelectorAll('h1, h2, h3, h4, h5, h6'));
    lastOutlineActiveId = '';
    if (document.body.classList.contains('finding') && findInput.value.trim()) runFindQuery(findInput.value);
    else updateFindState();
    if (window.__applyAuthorMode) window.__applyAuthorMode();
    setupCodeBlockCopyButtons();
    calibrateMarkdownChunks();
    if (sidebarSection === 'outline') renderSidebar();
    (window.requestIdleCallback || function(fn){ return setTimeout(fn, 0); })(function() {
      if (typeof hljs !== 'undefined') hljs.highlightAll();
      if (window.__enhancePreview) window.__enhancePreview();
    });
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
	window.__markSaved = function(savedRaw) {
	  if (typeof savedRaw === 'string' && ta.value !== savedRaw) {
	    window.ipc.postMessage('dirty:1');
	    return;
	  }
	  autosavePaused = false;
	  showExternalConflictNotice(false);
	  setDirty(false);
	};
	window.__mdPreviewerPauseAutosave = function() {
	  cancelPendingAutosave();
	  autosavePaused = true;
	};
	window.__mdPreviewerResolveExternalChange = function() {
	  cancelPendingAutosave();
	  window.ipc.postMessage('external-change:' + (dirty ? 'dirty' : 'clean'));
	};
	window.__setTabs = function(tabs) {
	  tabs = Array.isArray(tabs) ? tabs : [];
	  currentTabs = tabs;
	  // 清空标签会把 scrollLeft 夹到 0，重建完再放回去：横向滚到哪儿是用户的位置，
	  // 而打开文件、保存、外部改动、关标签都会走到这里重建一次
	  var keptScrollLeft = tabsEl.scrollLeft;
	  // 上一次渲染的当前标签，用来分辨“换标签”和“只是重建”
	  var previousActiveId = activeTabId;
	  tabsEl.textContent = '';
	  activeTabId = 0;
	  document.body.classList.toggle('has-tabs', tabs.length > 0);
	  // 切换标签的顺序按“最近用过”排：当前标签永远排第一，其余按之前用过的先后
	  var mruActive = 0;
	  for (var m = 0; m < tabs.length; m++) {
	    if (tabs[m].active) mruActive = tabs[m].id;
	  }
	  updateTabMru(tabs, mruActive);
	  // 只有“当前标签真的换了”才把它滚进可视区（点标签、Ctrl+Tab、打开新文件）。
	  // 关一个别的标签时当前标签没变，滚过去等于把用户滚到后面的位置拽回当前标签，
	  // 看起来就是“叉掉一个标签又回到开头”
	  var revealActive = mruActive !== 0 && mruActive !== previousActiveId;
	  tabs.forEach(function(tab) {
	    var item = document.createElement('div');
	    item.className = 'tab' + (tab.active ? ' active' : '') + (tab.missing ? ' missing' : '') + (tab.dirty ? ' dirty' : '') + (tab.pinned ? ' pinned' : '');
	    item.setAttribute('data-tab-id', tab.id);
	    item.setAttribute('role', 'button');
	    item.setAttribute('tabindex', '0');
	    item.title = tab.path;
	    if (tab.active) activeTabId = tab.id;
	    var status = document.createElement('span');
	    status.className = 'tab-status';
	    status.textContent = tab.missing ? '!' : '';
	    var name = document.createElement('span');
	    name.className = 'tab-name';
	    name.textContent = tab.name;
	    item.appendChild(status);
	    item.appendChild(name);
	    if (tab.pinned) {
	      var pinBtn = document.createElement('button');
	      pinBtn.className = 'tab-pin';
	      pinBtn.type = 'button';
	      pinBtn.setAttribute('data-unpin-tab', tab.id);
	      pinBtn.title = CFG.tabUnpinJs || 'Unpin Tab';
	      pinBtn.setAttribute('aria-label', (CFG.tabUnpinJs || 'Unpin Tab') + ' ' + tab.name);
	      pinBtn.innerHTML = ICON_TAB_PIN;
	      item.appendChild(pinBtn);
	    } else {
	      var close = document.createElement('button');
	      close.className = 'tab-close';
	      close.type = 'button';
	      close.setAttribute('data-close-tab', tab.id);
	      close.setAttribute('aria-label', 'Close ' + tab.name);
	      close.textContent = '×';
	      item.appendChild(close);
	    }
	    tabsEl.appendChild(item);
	    if (revealActive && tab.active) requestAnimationFrame(function() { item.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
	  });
	  // 当前标签本来就在视野里时上面的 scrollIntoView 什么都不做，不在时才会把它滚进来
	  tabsEl.scrollLeft = keptScrollLeft;
    reportTabBar();
	};
	// 标签放不下时横向滚动；鼠标的纵向滚轮在标签栏上也转成横向（滚动条本身是隐藏的）
	tabsEl.addEventListener('wheel', function(e) {
	  if (tabsEl.scrollWidth <= tabsEl.clientWidth) return;
	  var delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
	  if (!delta) return;
	  e.preventDefault();
	  tabsEl.scrollLeft += delta;
	}, { passive: false });
	tabsEl.addEventListener('keydown', function(e) {
	  if (e.key !== 'Enter' && e.key !== ' ') return;
	  var tab = hit(e, '[data-tab-id]');
	  if (!tab) return;
	  e.preventDefault();
	  requestTabAction('activate', tab.getAttribute('data-tab-id'));
	});
	  window.__setContent = function(previewHtml, rawMd, baseHref, needsMath, needsMermaid, restoreProgress, largeDocDegraded, fileZoom) {
      contentInstalled = false;
	    if (docNotice) docNotice.style.display = largeDocDegraded ? 'flex' : 'none';
	    showExternalConflictNotice(false);
	    document.body.classList.remove('empty');
	    document.body.classList.remove('missing');
	    resetTransientUi();
	    window.__setBaseHref(baseHref);
	    // 换文档期间不上报：应用缩放、归零和恢复都是程序性滚动
	    beginDocumentSwitch();
	    // 缩放要在正文写入之前应用：分组懒布局的预估高度是按写入当时的字号量的。
	    // 书签里有缩放的按书签来，没有的退回全局默认值（全局值不会因为书签文件改缩放而变）
	    applyZoom(typeof fileZoom === 'number' ? fileZoom : loadZoomPercent(), false);
	    // 组高预估的校准在下一帧完成，校准之后要按新总高度重落一次阅读位置
	    pendingRestoreProgress = typeof restoreProgress === 'number' ? restoreProgress : null;
	    window.__setPreview(previewHtml, needsMath, needsMermaid);
	    // 已记住阅读位置的文件恢复到上次的比例，其余文件停在开头。
	    // 归零交给页面做：Rust 那边在内容还没换的时候就归零，会被记成上一份文档的位置
	    if (typeof restoreProgress === 'number') restoreScrollProgress(restoreProgress);
	    else window.scrollTo(0, 0);
	    // 编辑中且有未保存内容时保留编辑框，只刷新预览；待触发的自动保存也必须留着
	    if (!inEdit() || !dirty) {
	      cancelPendingAutosave();
	      autosavePaused = false;
	      ta.value = rawMd;
	      updateDocumentStats(rawMd);
      setDirty(false);
      if (inEdit()) autoResize();
    }
    contentInstalled = true;
  };
	  // 空白页与缺失页共用一套复位：退出编辑、收起所有浮层和定时器、清空编辑框
	  function showPlaceholder(state, previewHtml) {
	    document.body.classList.toggle('empty', state === 'empty');
	    document.body.classList.toggle('missing', state === 'missing');
	    document.body.classList.remove('editing');
	    btnToggle.innerHTML = ICON_EDIT;
	    btnToggle.title = L_EDIT;
	    btnToggle.setAttribute('aria-label', L_EDIT);
	    resetTransientUi();
	    showExternalConflictNotice(false);
	    cancelPendingAutosave();
	    autosavePaused = false;
	    window.__setBaseHref('');
	    previewEl.innerHTML = previewHtml;
	    ta.value = '';
	    updateDocumentStats('');
	    setDirty(false);
	    window.scrollTo(0, 0);
	  }
	  window.__setEmptyPreview = function(previewHtml) { showPlaceholder('empty', previewHtml); };
	  window.__setMissing = function(previewHtml) { showPlaceholder('missing', previewHtml); };

  // Defer hljs parse + initial highlight to idle time.
  // hljs itself is NOT inlined in this page — Rust injects it via
  // evaluate_script once we tell it we're painted. Until that injection
  // runs, typeof hljs === 'undefined' and highlightAll is skipped; once
  // it lands, hljs.highlightAll() gets called by the injected bootstrap
  // and __setPreview.

  // -------------------------------------------------------------
  // 自动更新检测与弹窗交互逻辑 (Auto-Update Check & Modal)
  // -------------------------------------------------------------
  var UPDATE_API_URL = 'https://api.github.com/repos/ArnoldRedman/MD-Previewer/releases/latest';
  // gh-proxy 镜像：前缀 + 原始 GitHub 地址。默认值以 Rust 推过来的设置为准，
  // 这里先按直连初始化，不在页面里再存一份默认值
  var UPDATE_MIRROR_PREFIX = 'https://gh-proxy.com/';
  var updateMirror = false;
  var UPDATE_STORAGE_KEY = 'mdp:update-status';
  var UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
  // 由 Rust 按平台和安装方式算好：Windows 是 exe，Linux 是 tar.gz 或 deb，空表示只能去发布页
  var UPDATE_ASSET_SUFFIXES = CFG.updateAssetSuffixes || [];
  var CURRENT_VERSION = CFG.cargoVersion;
  var L_CHECKING_UPDATE = CFG.updateStatusCheckingJs;
  var L_LATEST_UPDATE = CFG.updateStatusLatestJs;
  var L_FAILED_UPDATE = CFG.updateStatusFailedJs;
  var L_DOWNLOADING_UPDATE = CFG.updateDownloadingJs;
  var L_INSTALLING_UPDATE = CFG.updateInstallingJs;
  var L_UPDATE_FAILED = CFG.updateFailedJs;
  var L_UPDATE_TEXT = CFG.btnUpdateTextJs;
  var L_CHECK_UPDATE = CFG.btnCheckUpdateJs;

  var btnUpdateAvailable = document.getElementById('btn-update-available');
  var btnCheckUpdate = document.getElementById('btn-check-update');
  var updateStatusMsg = document.getElementById('update-status-msg');
  var updateModal = document.getElementById('update-modal');
  var updateBackdrop = document.getElementById('update-backdrop');
  var updateClose = document.getElementById('update-close');
  var updateBadge = document.getElementById('update-badge');
  var updateReleaseName = document.getElementById('update-release-name');
  var updateNotesBox = document.getElementById('update-notes-box');
  var updateProgressTip = document.getElementById('update-progress-tip');
  var updateProgress = document.getElementById('update-progress');
  var updateProgressFill = document.getElementById('update-progress-fill');
  var updateProgressMeta = document.getElementById('update-progress-meta');
  // 下载由 Rust 在后台线程进行；弹窗关掉再打开也要继续显示进度，所以状态放在这里
  var updateDownloading = false;
  var btnDoUpdate = document.getElementById('btn-do-update');
  var btnViewRelease = document.getElementById('btn-view-release');
  var btnDismissUpdate = document.getElementById('btn-dismiss-update');
  var activeReleaseData = null;

  function parseVersion(v) {
    if (!v || typeof v !== 'string') return null;
    var s = v.trim().replace(/^v/i, '');
    var parts = s.split('.');
    var nums = [];
    for (var i = 0; i < parts.length; i++) {
      var n = parseInt(parts[i], 10);
      if (isNaN(n)) return null;
      nums.push(n);
    }
    return nums;
  }

  function isNewerVersion(candidate, current) {
    var next = parseVersion(candidate);
    var now = parseVersion(current);
    if (!next || !now) return false;
    var len = Math.max(next.length, now.length);
    for (var i = 0; i < len; i++) {
      var a = next[i] || 0;
      var b = now[i] || 0;
      if (a > b) return true;
      if (a < b) return false;
    }
    return false;
  }

  var requestedNotesTag = null;

  // 发布说明是 GitHub Markdown，交给 Rust 侧与正文相同的渲染器转成 HTML 后回填；
  // 换了版本才清空旧内容，同一版本重新打开弹窗时不闪烁
  function renderUpdateNotes(release) {
    var tag = release.tag_name || '';
    if (requestedNotesTag !== tag) updateNotesBox.textContent = '';
    requestedNotesTag = tag;
    if (window.ipc) window.ipc.postMessage('render-release-notes:' + (release.body || ''));
  }

  // 去掉渲染结果里的 id：弹窗位于 #preview 之前，重名 id 会让大纲跳转落到弹窗里
  function setUpdateNotes(html) {
    if (!updateNotesBox) return;
    updateNotesBox.innerHTML = html;
    var withIds = updateNotesBox.querySelectorAll('[id]');
    for (var i = 0; i < withIds.length; i++) withIds[i].removeAttribute('id');
  }

  function formatBytes(n) {
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }

  function setUpdateTip(text, failed) {
    if (!updateProgressTip) return;
    updateProgressTip.style.display = 'flex';
    updateProgressTip.textContent = text;
    updateProgressTip.classList.toggle('failed', !!failed);
  }

  function resetUpdateProgress() {
    updateDownloading = false;
    if (updateProgress) updateProgress.style.display = 'none';
    if (updateProgressTip) { updateProgressTip.style.display = 'none'; updateProgressTip.classList.remove('failed'); }
    if (btnDoUpdate) btnDoUpdate.disabled = false;
  }

  function setUpdateProgress(downloaded, total) {
    updateDownloading = true;
    if (btnDoUpdate) btnDoUpdate.disabled = true;
    if (updateProgress) updateProgress.style.display = 'flex';
    var known = typeof total === 'number' && total > 0;
    var pct = known ? Math.min(100, Math.floor(downloaded * 100 / total)) : 0;
    if (updateProgressFill) {
      updateProgressFill.classList.toggle('indeterminate', !known);
      updateProgressFill.style.width = known ? pct + '%' : '';
    }
    if (updateProgressMeta) {
      updateProgressMeta.textContent = known
        ? formatBytes(downloaded) + ' / ' + formatBytes(total) + ' (' + pct + '%)'
        : formatBytes(downloaded);
    }
    setUpdateTip(L_DOWNLOADING_UPDATE, false);
  }

  function setUpdateInstalling() {
    updateDownloading = true;
    if (updateProgressFill) { updateProgressFill.classList.remove('indeterminate'); updateProgressFill.style.width = '100%'; }
    setUpdateTip(L_INSTALLING_UPDATE, false);
  }

  function setUpdateFailed(message) {
    resetUpdateProgress();
    setUpdateTip(L_UPDATE_FAILED + (message || ''), true);
  }

  window.__setUpdateProgress = setUpdateProgress;
  window.__setUpdateInstalling = setUpdateInstalling;
  window.__setUpdateFailed = setUpdateFailed;

  function showUpdateModal(release) {
    if (!release) return;
    activeReleaseData = release;
    if (updateBadge) updateBadge.textContent = release.tag_name || ('v' + CURRENT_VERSION);
    if (updateReleaseName) updateReleaseName.textContent = release.name || '';
    if (updateNotesBox) renderUpdateNotes(release);
    // 下载进行中重新打开弹窗时保留进度条，只有空闲状态才清掉上次的提示
    if (!updateDownloading) resetUpdateProgress();
    if (updateModal) updateModal.style.display = 'flex';
  }

  function hideUpdateModal() {
    if (updateModal) updateModal.style.display = 'none';
  }

  function applyDetectedRelease(release) {
    if (!release || !isNewerVersion(release.tag_name, CURRENT_VERSION)) {
      if (btnUpdateAvailable) btnUpdateAvailable.style.display = 'none';
      if (btnCheckUpdate) {
        btnCheckUpdate.textContent = L_CHECK_UPDATE;
        btnCheckUpdate.classList.remove('has-update');
      }
      return false;
    }
    activeReleaseData = release;
    if (btnUpdateAvailable) {
      btnUpdateAvailable.style.display = 'inline-flex';
      var textEl = btnUpdateAvailable.querySelector('.update-text');
      if (textEl) textEl.textContent = release.tag_name;
    }
    if (btnCheckUpdate) {
      btnCheckUpdate.textContent = '🚀 ' + (release.tag_name || '') + ' ' + L_UPDATE_TEXT;
      btnCheckUpdate.classList.add('has-update');
    }
    return true;
  }

  window.__showUpdateModal = showUpdateModal;
  window.__setUpdateNotes = setUpdateNotes;
  window.__applyDetectedRelease = applyDetectedRelease;
  window.__isNewerVersion = isNewerVersion;
  window.__queryLatestRelease = queryLatestRelease;

  // 开关打开就走镜像查版本（默认是打开的），关掉才直连 GitHub
  function resolveUpdateApiUrl() {
    return updateMirror ? UPDATE_MIRROR_PREFIX + UPDATE_API_URL : UPDATE_API_URL;
  }
  window.__resolveUpdateApiUrl = resolveUpdateApiUrl;

  function queryLatestRelease(manual) {
    if (manual && updateStatusMsg) {
      updateStatusMsg.textContent = L_CHECKING_UPDATE;
      updateStatusMsg.style.color = '#1a73e8';
    }

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function() { controller.abort(); }, 8000) : null;
    var opts = {
      cache: 'no-store',
      headers: { 'Accept': 'application/vnd.github+json' }
    };
    if (controller) opts.signal = controller.signal;

    fetch(resolveUpdateApiUrl(), opts)
      .then(function(res) {
        if (!res.ok) throw new Error('status ' + res.status);
        return res.json();
      })
      .then(function(data) {
        if (timer) clearTimeout(timer);
        var isNewer = isNewerVersion(data.tag_name, CURRENT_VERSION);
        try {
          localStorage.setItem(UPDATE_STORAGE_KEY, JSON.stringify({
            checkedAt: Date.now(),
            tag_name: data.tag_name,
            name: data.name,
            body: data.body,
            html_url: data.html_url,
            assets: data.assets
          }));
        } catch (e) {}

        if (isNewer) {
          applyDetectedRelease(data);
          if (manual) {
            if (updateStatusMsg) {
              updateStatusMsg.textContent = data.tag_name;
              updateStatusMsg.style.color = '#1a73e8';
            }
            showUpdateModal(data);
          }
        } else {
          if (btnUpdateAvailable) btnUpdateAvailable.style.display = 'none';
          if (btnCheckUpdate) {
            btnCheckUpdate.textContent = L_CHECK_UPDATE;
            btnCheckUpdate.classList.remove('has-update');
          }
          if (manual && updateStatusMsg) {
            updateStatusMsg.textContent = L_LATEST_UPDATE;
            updateStatusMsg.style.color = '#2e7d32';
          }
        }
      })
      .catch(function() {
        if (timer) clearTimeout(timer);
        if (manual && updateStatusMsg) {
          updateStatusMsg.textContent = L_FAILED_UPDATE;
          updateStatusMsg.style.color = '#c62828';
        }
      });
  }

  if (btnUpdateAvailable) {
    btnUpdateAvailable.addEventListener('click', function(e) {
      e.stopPropagation();
      showUpdateModal(activeReleaseData);
    });
  }
  if (btnCheckUpdate) {
    btnCheckUpdate.addEventListener('click', function(e) {
      e.stopPropagation();
      if (activeReleaseData && isNewerVersion(activeReleaseData.tag_name, CURRENT_VERSION)) {
        showUpdateModal(activeReleaseData);
      } else {
        queryLatestRelease(true);
      }
    });
  }
  if (updateClose) updateClose.addEventListener('click', hideUpdateModal);
  if (updateBackdrop) updateBackdrop.addEventListener('click', hideUpdateModal);
  if (btnDismissUpdate) btnDismissUpdate.addEventListener('click', hideUpdateModal);

  if (btnViewRelease) {
    btnViewRelease.addEventListener('click', function() {
      var url = (activeReleaseData && activeReleaseData.html_url) || 'https://github.com/ArnoldRedman/MD-Previewer/releases';
      window.location.href = url;
    });
  }

  // 按 Rust 给的后缀顺序挑更新包：只认本平台、本安装方式的包，
  // 不能只看 exe，否则 Linux 上会去下 Windows 安装器
  function pickUpdateAsset(release) {
    var assets = (release && release.assets) || [];
    for (var s = 0; s < UPDATE_ASSET_SUFFIXES.length; s++) {
      var suffix = UPDATE_ASSET_SUFFIXES[s];
      if (!suffix) continue;
      for (var i = 0; i < assets.length; i++) {
        var name = assets[i].name || '';
        if (name.length > suffix.length && name.slice(-suffix.length) === suffix) return assets[i];
      }
    }
    return null;
  }

  window.__pickUpdateAsset = pickUpdateAsset;

  if (btnDoUpdate) {
    btnDoUpdate.addEventListener('click', function() {
      if (!activeReleaseData) return;
      var chosenAsset = pickUpdateAsset(activeReleaseData);
      if (chosenAsset && window.ipc) {
        if (updateDownloading) return;
        // 先按未知总量显示动画，Rust 拿到 Content-Length 后会推真实进度
        setUpdateProgress(0, null);
        window.ipc.postMessage('self-update:' + chosenAsset.browser_download_url);
      } else {
        // 本平台没有能自动安装的包：回发布页自己挑安装方式
        window.location.href = (activeReleaseData && activeReleaseData.html_url) || 'https://github.com/ArnoldRedman/MD-Previewer/releases';
      }
    });
  }

  function scheduleUpdateCheck() {
    try {
      var cached = JSON.parse(localStorage.getItem(UPDATE_STORAGE_KEY) || 'null');
      if (cached && cached.tag_name && isNewerVersion(cached.tag_name, CURRENT_VERSION)) {
        applyDetectedRelease(cached);
      }
      var lastChecked = cached && cached.checkedAt ? cached.checkedAt : 0;
      var now = Date.now();
      if (now - lastChecked >= UPDATE_CHECK_INTERVAL_MS) {
        setTimeout(function() { queryLatestRelease(false); }, 2500);
      }
    } catch(e) {
      setTimeout(function() { queryLatestRelease(false); }, 2500);
    }

    setInterval(function() {
      try {
        var cached = JSON.parse(localStorage.getItem(UPDATE_STORAGE_KEY) || 'null');
        var lastChecked = cached && cached.checkedAt ? cached.checkedAt : 0;
        if (Date.now() - lastChecked >= UPDATE_CHECK_INTERVAL_MS) {
          queryLatestRelease(false);
        }
      } catch(e) {}
    }, 60 * 60 * 1000);
  }

  scheduleUpdateCheck();

  setupCodeBlockCopyButtons();

  // Signal Rust after first paint (triggers hljs inject; bench mode exits).
  requestAnimationFrame(function() {
    requestAnimationFrame(function() {
      if (window.ipc) window.ipc.postMessage('ready');
    });
  });
})();
