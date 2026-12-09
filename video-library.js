(() => {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const Data = window.MangaReaderVideoData;
  const Pagination = window.VideoLibraryPagination;
  const View = window.MangaReaderVideoLibraryView;
  if (!Data || !Pagination || !View) return;

  const VIDEO_KEY = 'mangaReaderVideos';
  const FOLDER_KEY = 'mangaReaderVideoFolders';
  const META_KEY = 'mangaReaderVideoMeta';
  const PropertyStore = window.MangaReaderVideoCustomPropertyStore;
  const CustomProperties = window.MangaReaderVideoCustomProperties;
  const PREF_KEY = 'mangaReaderVideoLibraryView';
  const DOMAIN_KEY = 'mangaReaderVideoDomainVisibility';
  const PROTECTED_DATA_KEYS = new Set([VIDEO_KEY, FOLDER_KEY, META_KEY, DOMAIN_KEY]);
  const SORT_LABELS = {
    'recent-added': '最近追加', oldest: '古い順', 'recent-opened': '最近開いた', 'most-opened': 'よく開く', title: 'タイトル'
  };

  const state = {
    baseVideos: [], folders: [], meta: {}, query: '', quick: 'all', folderId: '', tag: '', service: '', kind: 'all', sort: 'recent-added', view: 'card', thumbnailSize: 'normal', page: 1, totalPages: 1,
    excludedDomains: new Set(), hideUnavailable: false, seriesSelecting: false, seriesSelected: new Set(), expandedSeries: new Set(),
    syncTimer: null, syncRunning: false, syncDirty: false, syncPromise: null, editorSaving: false, editorId: null, sheetMode: null, showHidden: false, customDefinitions: { schemaVersion: 1, properties: {} }, customValues: {}, customFilters: {},
  };
  const dom = {};
  let eventsBound = false;
  let mediaAccess = window.MangaReaderMediaAccess || null;
  let renderedResultsKey = null;
  let availabilityTimer = null;
  let availabilityFilteredCount = 0;
  let needsAvailabilityRender = false;
  const availability = window.MangaReaderVideoAvailability?.create({
    documentRef: document,
    allowed: () => state.hideUnavailable && canReadProtectedData() && isListMounted(),
    onChange(result) {
      if (result === 'unavailable') needsAvailabilityRender = true;
      if (availabilityTimer !== null) return;
      availabilityTimer = window.setTimeout(() => {
        availabilityTimer = null;
        const refresh = needsAvailabilityRender;
        needsAvailabilityRender = false;
        if (!state.hideUnavailable || !canReadProtectedData() || !isListMounted()) return;
        if (refresh) render();
        else updateAvailabilityStatus();
      }, 100);
    },
  });

  function isAvailabilityCandidate(video) {
    return !state.meta[video.id]?.virtualPublishedEdit && Data.isDirectVideoUrl(video.url);
  }

  function updateAvailabilityStatus() {
    if (!dom.availabilityStatus) return;
    dom.availabilityStatus.textContent = state.hideUnavailable && canReadProtectedData()
      ? (availability?.pending() ? 'このページの直リンクを確認中 · ' : '') + '読めない直リンク ' + availabilityFilteredCount + ' 件を非表示'
      : '';
  }

  function stopAvailability(clearResults = false) {
    if (clearResults) availability?.reset();
    else availability?.review([]);
    if (availabilityTimer !== null) window.clearTimeout(availabilityTimer);
    availabilityTimer = null;
    needsAvailabilityRender = false;
  }
  let pageAnimation = null;
  let activePage = null;
  let paginationEventsBound = false;
  let cardRenderer = null;
  let domainOptionsKey = null;
  const savedMatches = window.history?.state?.videoDomainMatches;
  const reloadMatches = new Set(Array.isArray(savedMatches) ? savedMatches : []);
  const RETURN_INTENT_KEY = 'testcode.video.returnIntent';
  const RETURN_VIEW_KEY = 'testcode.video.listReturnContext';
  let returnIntent = null;

  // Capture the real list configuration, not just its page number. Restoring
  // a video against the unfiltered default list often opens the wrong page.
  function captureReturnContext(videoId) {
    if (!videoId) return;
    const scoped = effectiveVideos().filter(video => video.hidden === state.showHidden);
    const filtered = filterVisibleVideos(scoped);
    const ordered = Data.sortVideos(filtered, state.sort);
    const context = {
      id: String(videoId), page: state.page, sort: state.sort, view: state.view,
      // Reopening a video changes 'recent-opened' ordering. Retain the original
      // list order for this one return instead of moving it to page 1.
      orderIds: ordered.length <= 10000 ? ordered.map(video => String(video.id)) : null,
      showHidden: state.showHidden, query: state.query, quick: state.quick,
      folderId: state.folderId, tag: state.tag, service: state.service, kind: state.kind,
      customFilters: state.customFilters,
    };
    try { sessionStorage.setItem(RETURN_VIEW_KEY, JSON.stringify(context)); } catch (_) {}
  }

  function readReturnContext(targetId) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(RETURN_VIEW_KEY) || 'null');
      return saved && saved.id === targetId ? saved : null;
    } catch (_) { return null; }
  }

  function sortForReturn(videos) {
    const sorted = Data.sortVideos(videos, state.sort);
    const context = returnIntent && readReturnContext(returnIntent.id);
    if (!context || !Array.isArray(context.orderIds) || !context.orderIds.length) return sorted;
    const ranks = new Map(context.orderIds.map((id, index) => [String(id), index]));
    return sorted.sort((a, b) => {
      const first = ranks.get(String(a.id));
      const second = ranks.get(String(b.id));
      if (first != null && second != null) return first - second;
      if (first != null) return -1;
      if (second != null) return 1;
      return 0;
    });
  }

  function restoreReturnContext(targetId) {
    try {
      const saved = readReturnContext(targetId);
      if (!saved) return;
      // Use validated stored preferences to avoid malformed session state.
      if (Object.prototype.hasOwnProperty.call(SORT_LABELS, saved.sort)) state.sort = saved.sort;
      if (saved.view === 'card' || saved.view === 'compact') state.view = saved.view;
      state.showHidden = saved.showHidden === true;
      state.query = typeof saved.query === 'string' ? saved.query.slice(0, 300) : '';
      state.quick = ['all','favorite','later','watching','watched'].includes(saved.quick) ? saved.quick : 'all';
      state.folderId = typeof saved.folderId === 'string' ? saved.folderId : '';
      state.tag = typeof saved.tag === 'string' ? saved.tag : '';
      state.service = typeof saved.service === 'string' ? saved.service : '';
      state.kind = ['all', 'direct', 'bookmark'].includes(saved.kind) ? saved.kind : 'all';
      state.customFilters = saved.customFilters && typeof saved.customFilters === 'object' && !Array.isArray(saved.customFilters)
        ? saved.customFilters : {};
      if (dom.search) dom.search.value = state.query;
    } catch (_) { /* The target video alone still identifies its current page. */ }
  }


  function readReturnIntent() {
    const params = new URLSearchParams(location.search);
    const id = params.get('returnVideo');
    const requestedPage = Number(params.get('returnPage'));
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : null;
    if (id) {
      if (!returnIntent || returnIntent.id !== id) returnIntent = { id, page };
      else returnIntent.page = page;
      return;
    }
    if (returnIntent) return;
    try {
      const stored = JSON.parse(sessionStorage.getItem(RETURN_INTENT_KEY) || 'null');
      if (stored && typeof stored.id === 'string' && stored.id) {
        const storedPage = Number(stored.page);
        returnIntent = { id: stored.id, page: Number.isSafeInteger(storedPage) && storedPage > 0 ? storedPage : null };
      }
    } catch (_) { /* A missing session fallback does not affect URL navigation. */ }
  }

  function clearReturnIntent() {
    returnIntent = null;
    try {
      sessionStorage.removeItem(RETURN_INTENT_KEY);
      sessionStorage.removeItem(RETURN_VIEW_KEY);
    } catch (_) {}
    const params = new URLSearchParams(location.search);
    if (!params.has('returnVideo') && !params.has('returnPage')) return;
    params.delete('returnVideo');
    params.delete('returnPage');
    history.replaceState(history.state, '', location.pathname + (params.toString() ? '?' + params : '') + location.hash);
  }

  function acknowledgeReturnIntent(pageItems) {
    if (!returnIntent || !Pagination.containsVideo(pageItems, returnIntent.id)) return;
    // Only acknowledge a return once the matching card actually exists in the
    // displayed page. Retain returnIntent for later Vault/SPA re-render events.
    if (!Array.from(dom.results.querySelectorAll('.vl-card')).some(card => card.dataset.videoId === returnIntent.id)) return;
    try { sessionStorage.removeItem(RETURN_INTENT_KEY); } catch (_) {}
    const params = new URLSearchParams(location.search);
    if (params.get('returnVideo') !== returnIntent.id) return;
    params.delete('returnVideo');
    params.delete('returnPage');
    history.replaceState(history.state, '', location.pathname + (params.toString() ? '?' + params : '') + location.hash);
  }

  function isListMounted() { return dom.section?.isConnected === true; }

  function canReadProtectedData() {
    return !!mediaAccess && typeof mediaAccess.canReadProtectedData === 'function' && mediaAccess.canReadProtectedData() === true;
  }

  function isProtectedDataKey(key) { return PROTECTED_DATA_KEYS.has(key); }

  function readJson(key, fallback) {
    if (isProtectedDataKey(key) && !canReadProtectedData()) return fallback;
    try { const value = JSON.parse(localStorage.getItem(key) || 'null'); return value == null ? fallback : value; }
    catch (_) { return fallback; }
  }
  function writeJson(key, value) {
    if (isProtectedDataKey(key) && !canReadProtectedData()) return false;
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  }
  function markLocalChangesPending() {
    if (window.TestCodeGuest?.isActive()) return true;
    const vault = window.MangaVault;
    if (!vault?.loadSession?.()?.user?.id) return true;
    return typeof vault.markLocalChangesPending === 'function' && vault.markLocalChangesPending() === true;
  }
  function id(prefix) { return prefix + '-' + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now()); }
  function text(value) { return String(value == null ? '' : value).trim(); }

  function loadPrefs() {
    const prefs = readJson(PREF_KEY, {});
    state.sort = SORT_LABELS[prefs.sort] ? prefs.sort : 'recent-added';
    state.view = prefs.view === 'compact' ? 'compact' : 'card';
    state.thumbnailSize = ['small', 'normal', 'large'].includes(prefs.thumbnailSize) ? prefs.thumbnailSize : 'normal';
    state.quick = ['all', 'favorite', 'later', 'watching', 'watched'].includes(prefs.quick) ? prefs.quick : 'all';
    state.kind = ['all', 'direct', 'bookmark'].includes(prefs.kind) ? prefs.kind : 'all';
    state.hideUnavailable = prefs.hideUnavailable === true;
  }
  function savePrefs() { writeJson(PREF_KEY, { sort: state.sort, view: state.view, thumbnailSize: state.thumbnailSize, quick: state.quick, kind: state.kind, hideUnavailable: state.hideUnavailable }); }

  function loadLibraryState() {
    if (!canReadProtectedData()) {
      state.baseVideos = [];
      state.folders = [];
      state.meta = {};
      state.customDefinitions = { schemaVersion: 1, properties: {} };
      state.customValues = {};
      return;
    }
    state.excludedDomains = new Set(Object.entries(readDomainVisibility()).filter(([, visible]) => !visible).map(([domain]) => domain));
    const rawVideos = readJson(VIDEO_KEY, []);
    state.baseVideos = Array.isArray(rawVideos) ? rawVideos : [];
    state.folders = Data.normalizeFolders(readJson(FOLDER_KEY, []));
    const rawMeta = readJson(META_KEY, {});
    state.meta = rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta) ? rawMeta : {};
    if (canReadProtectedData() && PropertyStore && CustomProperties) { const custom = PropertyStore.read(); state.customDefinitions = custom.definitions; state.customValues = custom.values; }
  }

  let autoTitlesRunning = false;
  async function ensureAutomaticTitles() {
    const storage = window.MangaReaderStorage;
    if (autoTitlesRunning || !storage?.withWriteLock || !isListMounted() || !canReadProtectedData() ||
        !Data.planAutomaticVideoTitles(state.baseVideos, state.meta)) return;
    autoTitlesRunning = true;
    try {
      const saved = await storage.withWriteLock(() => {
        if (!isListMounted() || !canReadProtectedData()) return false;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const before = storage.snapshot([VIDEO_KEY, META_KEY]);
          const videos = JSON.parse(before.get(VIDEO_KEY) ?? '[]');
          const meta = JSON.parse(before.get(META_KEY) ?? '{}');
          if (!Array.isArray(videos) || !meta || typeof meta !== 'object' || Array.isArray(meta)) return false;
          const next = Data.planAutomaticVideoTitles(videos, meta);
          if (!next) return true; // another tab already saved the names
          if (!markLocalChangesPending()) return false;
          try { storage.writeBatch(before, [[META_KEY, next]]); return true; }
          catch (error) { if (error.code !== 'STORAGE_CHANGED') throw error; }
        }
        return false;
      });
      if (!saved) return;
      scheduleVaultSync();
      if (isListMounted() && canReadProtectedData()) render();
    } catch (_) {
      if (isListMounted() && canReadProtectedData()) setStatus('動画の自動タイトルを保存できませんでした。', true);
    } finally {
      autoTitlesRunning = false;
    }
  }

  let urlMigrationRunning = false;
  async function migrateExistingVideoUrls() {
    if (urlMigrationRunning || !canReadProtectedData()) return;
    const payload = window.MangaVaultPayload;
    const storage = window.MangaReaderStorage;
    const vault = window.MangaVault;
    const guest = window.TestCodeGuest?.isActive() === true;
    const collections = ['videos', 'videoMeta', 'videoMarkers', 'videoPropertyValues'];
    const keys = collections.map(name => payload?.DATA_KEYS?.[name]);
    if (!storage?.snapshot || keys.some(key => !key) || (!guest && !vault?.recordGuardedSyncDeletion)) return;
    urlMigrationRunning = true;
    try {
      let committed = false;
      for (let attempt = 0; attempt < 3 && canReadProtectedData(); attempt += 1) {
        const snapshot = storage.snapshot(keys);
        const [videos, meta, markers, properties] = keys.map((key, index) =>
          JSON.parse(snapshot.get(key) ?? (index === 0 ? '[]' : '{}')));
        if (!Array.isArray(videos) || [meta, markers, properties].some(value =>
          !value || typeof value !== 'object' || Array.isArray(value))) {
          throw new Error('動画の保存データ形式を確認できません。');
        }
        const duplicates = Data.findDuplicateVideoUrls(videos, meta);
        if (!duplicates.length) return;
        const plan = Data.planVideoUrlConsolidation({ videos, duplicates, meta, markers, properties });
        if (!plan.removedIds.length) return;
        const values = [plan.videos, plan.meta, plan.markers, plan.properties];
        const candidateIds = duplicates.flatMap(group => group.map(({ video }) => video.id));
        const candidatePaths = candidateIds.flatMap(id => collections.map(name => payload.pointerPath(name, id)));
        const validate = (pending = []) => canReadProtectedData() && storage.matchesSnapshot(snapshot)
          && !pending.some(path => candidatePaths.some(candidate => path === candidate || path.startsWith(candidate + '/')));
        const commit = () => storage.writeBatch(snapshot, keys.map((key, index) => [key, values[index]]));
        try {
          if (guest) {
            committed = await storage.withWriteLock(() => {
              if (!validate()) return false;
              commit();
              return true;
            });
          } else {
            const paths = plan.removedIds.flatMap(id => collections.map(name => payload.pointerPath(name, id)));
            committed = await vault.recordGuardedSyncDeletion(paths, validate, commit, storage.withWriteLock);
          }
        } catch (error) {
          if (error.code !== 'STORAGE_CHANGED') throw error;
        }
        if (committed) break;
      }
      if (!committed) return;
      loadLibraryState();
      // Finish the already-started storage migration, but never paint a detached route.
      if (isListMounted()) render();
      scheduleVaultSync();
    } catch (error) {
      console.error('Video URL migration failed; original records retained where possible', error);
      setStatus('既存URLの統合を保存できませんでした。', true);
    } finally { urlMigrationRunning = false; }
  }

  function effectiveVideo(base) {
    const meta = state.meta[base.id] && typeof state.meta[base.id] === 'object' ? state.meta[base.id] : {};
    return Data.normalizeVideo({ ...base, ...meta, id: base.id, a: base.a, b: base.b, addedAt: base.addedAt });
  }
  function effectiveVideos() { return state.baseVideos.map(effectiveVideo); }
  // A single filter contract is used for capture, restored-page lookup, and
  // ordinary rendering. Never allow return navigation to bypass custom filters.
  function filterVisibleVideos(scoped) {
    const visible = Data.filterVideos(scoped, { showHidden: state.showHidden, query: state.query, quick: state.quick === 'all' ? '' : state.quick, folderId: state.folderId, tag: state.tag, service: state.service, kind: state.kind, excludedDomains: [...state.excludedDomains], videoMeta: state.meta, folders: state.folders });
    const matches = CustomProperties ? visible.filter(video => CustomProperties.matchesFilters(video, state.customDefinitions, state.customValues, Object.values(state.customFilters))) : visible;
    if (!state.hideUnavailable) { availabilityFilteredCount = 0; return matches; }
    const available = matches.filter(video => !isAvailabilityCandidate(video) || availability?.status(video.url) !== 'unavailable');
    availabilityFilteredCount = matches.length - available.length;
    return available;
  }

  function baseById(videoId) { return state.baseVideos.find((video) => String(video.id) === String(videoId)) || null; }
  function folderName(folderId) { return (state.folders.find((folder) => folder.id === folderId) || {}).name || ''; }

  function setStatus(message, isError) {
    if (!dom.status) return;
    dom.status.textContent = message || '';
    dom.status.dataset.error = isError ? '1' : '0';
  }

  function hasPendingLocalSync() {
    const vault = window.MangaVault;
    if (!vault || typeof vault.hasPendingLocalChanges !== 'function') return false;
    try { return vault.hasPendingLocalChanges() === true; } catch (_) { return false; }
  }
  function resumePendingLocalSync() {
    if (window.TestCodeGuest?.isActive() || state.syncRunning || !hasPendingLocalSync()) return;
    if (!canReadProtectedData()) { setStatus('端末に保存済みです。VPN接続後にクラウド同期します。', true); return; }
    if (!window.MangaVault || !MangaVault.loadActive || !MangaVault.loadActive()) {
      setStatus('端末に保存済みです。保管庫を開くとクラウド同期します。', true); return;
    }
    clearTimeout(state.syncTimer);
    runVaultSync();
  }
  async function runVaultSync() {
    if (window.TestCodeGuest?.isActive()) {
      setStatus('端末内に保存しました（ゲスト・同期なし）');
      return true;
    }
    if (!canReadProtectedData()) return false;
    if (!window.MangaVault || !window.MangaVaultPayload || !MangaVault.loadActive || !MangaVault.loadActive()) {
      setStatus('端末に保存済みです。保管庫を開くとクラウド同期します。', true);
      return false;
    }
    if (state.syncRunning) { state.syncDirty = true; return; }
    state.syncRunning = true;
    setStatus('同期中…');
    const pending = (async () => {
      do {
        state.syncDirty = false;
        try {
          await MangaVault.saveLocalChanges();
        } catch (error) {
          setStatus('端末には保存済みです。クラウド未同期: ' + (error && error.message ? error.message : '同期に失敗しました。'), true);
          return false;
        }
      } while (state.syncDirty);
      setStatus('端末保存・クラウド同期が完了しました');
      setTimeout(() => { if (dom.status && dom.status.textContent === '端末保存・クラウド同期が完了しました') setStatus(''); }, 1800);
      return true;
    })();
    state.syncPromise = pending;
    try { return await pending; }
    finally {
      state.syncRunning = false;
      if (state.syncPromise === pending) state.syncPromise = null;
    }
  }
  function scheduleVaultSync() {
    if (!canReadProtectedData()) return;
    clearTimeout(state.syncTimer);
    state.syncTimer = setTimeout(runVaultSync, 450);
  }
  function persistAux({ sync = true } = {}) {
    if (!canReadProtectedData()) return false;
    let previousFolders = [];
    let previousFolderRaw = null, previousMetaRaw = null;
    const previousMetaState = state.meta;
    try {
      previousFolderRaw = localStorage.getItem(FOLDER_KEY);
      previousMetaRaw = localStorage.getItem(META_KEY);
      const storedFolders = previousFolderRaw == null ? [] : JSON.parse(previousFolderRaw);
      previousFolders = Array.isArray(storedFolders) ? storedFolders : [];
      if (!markLocalChangesPending()) throw new Error('pending marker write failed');
      if (!writeJson(FOLDER_KEY, state.folders)) throw new Error('folder write failed');
      // Other routes may have saved virtual edits since this list was loaded.
      // Merge the newest registry rather than overwriting it from stale state.
      state.meta = Data.mergeVideoMetaPreservingThumbnailTime(readJson(META_KEY, {}), state.meta);
      if (!writeJson(META_KEY, state.meta)) throw new Error('metadata write failed');
    } catch (_) {
      state.folders = previousFolders;
      state.meta = previousMetaState;
      try { if (previousFolderRaw == null) localStorage.removeItem(FOLDER_KEY); else localStorage.setItem(FOLDER_KEY, previousFolderRaw); } catch (_) {}
      try { if (previousMetaRaw == null) localStorage.removeItem(META_KEY); else localStorage.setItem(META_KEY, previousMetaRaw); } catch (_) {}
      return false;
    }
    if (sync) scheduleVaultSync();
    return true;
  }
  async function updateMeta(videoId, change) {
    const storage = window.MangaReaderStorage;
    try {
      const saved = await storage.withWriteLock(() => {
        if (!canReadProtectedData()) return false;
        const before = storage.snapshot([VIDEO_KEY, META_KEY]);
        const videos = JSON.parse(before.get(VIDEO_KEY) ?? '[]');
        const base = videos.find(video => String(video.id) === String(videoId));
        if (!base) return false;
        const meta = JSON.parse(before.get(META_KEY) ?? '{}');
        if (!meta || typeof meta !== 'object' || Array.isArray(meta) || !markLocalChangesPending()) return false;
        meta[videoId] = { ...meta[videoId], ...change(base, meta[videoId]), updatedAt: Date.now() };
        storage.writeBatch(before, [[META_KEY, meta]]);
        return true;
      });
      if (saved) scheduleVaultSync();
      return saved;
    } catch (_) {
      return false;
    }
  }

  function fillSelect(select, options, current, blankLabel) {
    const value = current || '';
    select.replaceChildren();
    const blank = document.createElement('option'); blank.value = ''; blank.textContent = blankLabel; select.append(blank);
    options.forEach((entry) => { const option = document.createElement('option'); option.value = entry.value; option.textContent = entry.label; select.append(option); });
    select.value = value;
  }

  // Visual card construction lives in video-library-view.js. Only the
  // library changes selection, favorites, series membership and storage.
  function createCard(video) { return cardRenderer.createCard(video); }
  function createSeriesCard(group) { return cardRenderer.createSeriesCard(group); }

  function commitSeries(action, videoIds) {
    if (!canReadProtectedData()) return false;
    // Rebase grouping on the latest local snapshot, including edits made on
    // the standalone video details page.
    loadLibraryState();
    const plan = Data.planSeriesChanges(effectiveVideos(), videoIds, action, () => id('vs'));
    const errors = {
      selection: '動画を選択してください。',
      minimum: 'シリーズにまとめるには2本以上選んでください。',
      multiple: '別々のシリーズの動画を同時にまとめることはできません。',
      id: 'シリーズを作成できませんでした。',
      action: '操作を確認してください。',
    };
    if (plan.error) { setStatus(errors[plan.error] || 'シリーズを変更できませんでした。', true); return false; }
    if (!Object.keys(plan.changes).length) { setStatus('シリーズの変更はありません。'); return false; }
    const original = state.meta;
    state.meta = { ...original };
    const now = Date.now();
    Object.entries(plan.changes).forEach(([videoId, seriesId]) => {
      state.meta[videoId] = { ...(state.meta[videoId] || {}), seriesId, updatedAt: now };
    });
    if (!persistAux()) {
      state.meta = original;
      setStatus('シリーズを保存できませんでした。端末の保存状態を確認してください。', true);
      return false;
    }
    state.seriesSelected.clear();
    state.seriesSelecting = false;
    render();
    setStatus(action === 'group' ? 'シリーズにまとめました。' : 'シリーズから外しました。');
    return true;
  }

  function updateSeriesControls() {
    const allowed = canReadProtectedData();
    dom.seriesMode.textContent = state.seriesSelecting ? '選択を終了' : 'シリーズ';
    dom.seriesMode.setAttribute('aria-pressed', String(state.seriesSelecting));
    dom.seriesBar.hidden = !state.seriesSelecting;
    dom.seriesCount.textContent = state.seriesSelected.size + '本選択中';
    dom.seriesGroup.disabled = !allowed || state.seriesSelected.size < 2;
    dom.seriesRemove.disabled = !allowed || !state.seriesSelected.size;
  }

  function renderFilterOptions(videos) {
    const currentFolder = state.folderId, currentTag = state.tag, currentService = state.service;
    fillSelect(dom.folder, state.folders.map((folder) => ({ value: folder.id, label: folder.name })), currentFolder, '全フォルダ');
    const tags = [...new Set(videos.flatMap((video) => video.tags))].sort((a, b) => a.localeCompare(b, 'ja'));
    fillSelect(dom.tag, tags.map((tag) => ({ value: tag, label: '#' + tag })), currentTag, '全タグ');
    const services = [...new Set(videos.map((video) => Data.deriveService(video.url, video.a)).filter(Boolean))].sort();
    fillSelect(dom.service, services.map((service) => ({ value: service, label: service })), currentService, '全サービス');
    dom.kind.value = state.kind;
    dom.sort.replaceChildren(); Object.entries(SORT_LABELS).forEach(([value, label]) => { const option = document.createElement('option'); option.value = value; option.textContent = label; dom.sort.append(option); }); dom.sort.value = state.sort;
    fillSelect(dom.editFolder, state.folders.map((folder) => ({ value: folder.id, label: folder.name })), dom.editFolder.value, '未分類');
  }

  function clearDomainFilter() {
    state.excludedDomains.clear();
    domainOptionsKey = null;
    if (dom.domainList) dom.domainList.replaceChildren();
    if (dom.domainSummary) dom.domainSummary.textContent = 'ドメインで絞り込む';
    if (dom.domainFilter) { dom.domainFilter.open = false; dom.domainFilter.hidden = true; }
  }

  // Keep reload state on this history entry. Store opaque matches for registered
  // videos so host names and URLs are not copied into browser history.
  function domainReloadToken(video, domain) {
    return Data.stableUrlToken(JSON.stringify([video.id, domain]));
  }

  function readDomainVisibility() {
    const value = readJson(DOMAIN_KEY, {});
    return window.MangaVaultPayload?.normalizeVideoDomainVisibility?.(value) || {};
  }

  function persistDomainVisibility(value) {
    try {
      if (!markLocalChangesPending() || !writeJson(DOMAIN_KEY, value)) throw new Error('domain preference write failed');
      scheduleVaultSync();
      return true;
    } catch (_) {
      setStatus('ドメインの絞り込みを保存できませんでした。', true);
      return false;
    }
  }

  function applyDomainFilter(change) {
    if (!canReadProtectedData() || !isListMounted()) return;
    const saved = readDomainVisibility();
    const before = new Set(Object.entries(saved).filter(([, visible]) => !visible).map(([domain]) => domain));
    state.excludedDomains = new Set(before);
    change();
    for (const domain of new Set([...before, ...state.excludedDomains])) {
      const visible = !state.excludedDomains.has(domain);
      // Keep explicit show values so a re-enable is a sync edit, not an
      // ambiguous deletion that an older client could fill from its baseline.
      if (visible !== !before.has(domain)) saved[domain] = visible;
    }
    if (!persistDomainVisibility(saved)) { render(); return; }
    clearReturnIntent();
    reloadMatches.clear();
    state.page = 1;
    state.seriesSelected.clear();
    render();
  }

  function renderDomainFilters(videos) {
    if (!dom.domainList) return;
    if (!canReadProtectedData()) { clearDomainFilter(); return; }
    // Upgrade an existing page's old opaque history filters once, without
    // copying host names or URLs into navigation history.
    if (reloadMatches.size && Object.keys(readDomainVisibility()).length === 0) {
      for (const video of videos) {
        const domain = Data.deriveService(video.url, '');
        if (reloadMatches.has(domainReloadToken(video, domain))) state.excludedDomains.add(domain);
      }
      if (state.excludedDomains.size && persistDomainVisibility(Object.fromEntries(
          [...state.excludedDomains].map((domain) => [domain, false])))) reloadMatches.clear();
    }
    const counts = Data.videoDomainCounts(videos);
    const excludedCount = counts.filter(([domain]) => state.excludedDomains.has(domain)).length;
    dom.domainFilter.hidden = !counts.length;
    dom.domainSummary.textContent = 'ドメインで絞り込む（' + (counts.length - excludedCount) + ' / ' + counts.length + ' 表示）';
    dom.domainsAll.disabled = !state.excludedDomains.size;
    dom.domainsNone.disabled = !counts.length || excludedCount === counts.length;
    const key = JSON.stringify(counts);
    if (key !== domainOptionsKey) {
      domainOptionsKey = key;
      dom.domainList.replaceChildren();
      for (const [domain, count] of counts) {
        const row = document.createElement('label');
        row.className = 'vl-domain-row';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = domain;
        const label = document.createElement('span');
        label.textContent = (domain || 'ドメイン不明') + ' (' + count + '件)';
        checkbox.addEventListener('change', () => applyDomainFilter(() => {
          if (checkbox.checked) state.excludedDomains.delete(domain);
          else state.excludedDomains.add(domain);
        }));
        row.append(checkbox, label);
        dom.domainList.append(row);
      }
    }
    dom.domainList.querySelectorAll('input').forEach(checkbox => {
      checkbox.checked = !state.excludedDomains.has(checkbox.value);
    });
  }

  function renderCustomFilters() {
    if (!dom.customFilters || !CustomProperties || !canReadProtectedData()) return;
    dom.customFilters.replaceChildren();
    const properties = Object.values(state.customDefinitions.properties || {}).filter((property) => property && property.deleted !== true && property.hidden !== true).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    properties.forEach((property) => {
      const row = document.createElement('label'); row.className = 'vl-custom-filter-row';
      const name = document.createElement('span'); name.textContent = property.name; row.append(name);
      const operator = document.createElement('select'); operator.setAttribute('aria-label', property.name + 'の条件');
      const operators = property.type === 'text' || property.type === 'long_text' ? [['contains','を含む'],['equals','完全一致'],['is_unset','未設定']] :
        property.type === 'single_select' ? [['equals','次の値'],['is_unset','未設定']] :
        property.type === 'multi_select' ? [['contains_any','いずれかを含む'],['contains_all','すべて含む']] :
        property.type === 'checkbox' ? [['true','ON'],['false','OFF'],['is_unset','未設定']] :
        property.type === 'number' ? [['equals','と等しい'],['gte','以上'],['lte','以下'],['is_unset','未設定']] : [['equals','と等しい'],['on_or_after','以降'],['on_or_before','以前'],['is_unset','未設定']];
      operators.forEach(([value,label]) => { const option = document.createElement('option'); option.value = value; option.textContent = label; operator.append(option); });
      const existing = state.customFilters[property.id] || { operator: operators[0][0] };
      operator.value = operators.some(([value]) => value === existing.operator) ? existing.operator : operators[0][0];
      const valueControl = document.createElement(property.type === 'long_text' ? 'textarea' : 'input');
      if (valueControl.tagName === 'INPUT') valueControl.type = property.type === 'number' ? 'number' : property.type === 'date' ? 'date' : 'search';
      valueControl.setAttribute('aria-label', property.name + 'の値');
      let valueNode = valueControl;
      if (property.type === 'single_select') { valueNode = document.createElement('select'); const blank = document.createElement('option'); blank.value=''; blank.textContent='選択'; valueNode.append(blank); Object.values(property.options || {}).filter((item)=>item && item.deleted!==true).sort((a,b)=>a.order-b.order).forEach((item)=>{const option=document.createElement('option');option.value=item.id;option.textContent=item.name;valueNode.append(option);}); valueNode.value=existing.value || ''; }
      else if (property.type === 'multi_select') { valueNode = document.createElement('select'); valueNode.multiple = true; valueNode.setAttribute('aria-label', property.name + 'の選択肢'); Object.values(property.options || {}).filter((item)=>item && item.deleted!==true).sort((a,b)=>a.order-b.order).forEach((item)=>{const option=document.createElement('option');option.value=item.id;option.textContent=item.name;option.selected=Array.isArray(existing.optionIds)&&existing.optionIds.includes(item.id);valueNode.append(option);}); }
      else if (property.type === 'checkbox') { valueNode = document.createElement('span'); valueNode.textContent = '条件を選択'; }
      else { valueNode.value = existing.value == null ? '' : String(existing.value); }
      valueNode.setAttribute('aria-label', property.name + 'の値');
      const clear = document.createElement('button'); clear.type='button'; clear.className='vl-icon-btn'; clear.textContent='解除'; clear.setAttribute('aria-label', property.name + 'の絞り込みを解除');
      const update = () => {
        clearReturnIntent();
        const op = operator.value;
        if (op === operators[0][0] && !['is_unset','true','false'].includes(op) && !String(valueNode.value || '').trim() && property.type !== 'multi_select') delete state.customFilters[property.id];
        else if (property.type === 'multi_select') { const optionIds=[...valueNode.selectedOptions].map((item)=>item.value); if (!optionIds.length) delete state.customFilters[property.id]; else state.customFilters[property.id]={propertyId:property.id,operator:op,optionIds}; }
        else if (['is_unset','true','false'].includes(op)) state.customFilters[property.id]={propertyId:property.id,operator:op};
        else { const raw=valueNode.value; if (!String(raw).trim()) delete state.customFilters[property.id]; else state.customFilters[property.id]={propertyId:property.id,operator:op,value:property.type==='number'?Number(raw):raw}; }
        render();
      };
      operator.addEventListener('change', update); valueNode.addEventListener('change', update);
      clear.addEventListener('click', () => { clearReturnIntent(); delete state.customFilters[property.id]; render(); });
      row.append(operator, valueNode, clear); dom.customFilters.append(row);
    });
    if (!properties.length) { const empty=document.createElement('span'); empty.textContent='表示可能なプロパティがありません。'; dom.customFilters.append(empty); }
  }

  function resetReturnFilters() {
    Object.assign(state, { showHidden: false, query: '', quick: 'all', folderId: '', tag: '', service: '', kind: 'all', customFilters: {} });
    if (dom.search) dom.search.value = '';
  }

  function restoreVideoPage() {
    readReturnIntent();
    const targetId = returnIntent && returnIntent.id;
    if (!targetId || !canReadProtectedData()) return;
    const all = effectiveVideos();
    // Retain the intent until local or Vault hydration provides the target.
    const target = all.find(video => String(video.id) === targetId);
    if (!target) return;
    // Returning from the hidden list always lands on the ordinary first page.
    if (target.hidden) {
      clearReturnIntent();
      resetReturnFilters();
      state.page = 1;
      return;
    }
    restoreReturnContext(targetId);
    const resolveCurrentView = () => {
      const scoped = all.filter(video => video.hidden === state.showHidden);
      const filtered = filterVisibleVideos(scoped);
      const boxes = Data.groupVideosBySeries(sortForReturn(filtered));
      return Pagination.resolveVideoReturn(boxes, targetId, returnIntent.page);
    };
    let destination = resolveCurrentView();
    if (!destination) {
      resetReturnFilters();
      destination = resolveCurrentView();
    }
    if (!destination) return;
    // Open the returned member once, but let the user collapse it afterward.
    if (destination.seriesId !== null && !returnIntent.seriesRevealed) {
      state.expandedSeries.add(destination.seriesId);
      returnIntent.seriesRevealed = true;
    }
    state.page = destination.page;
  }

  function cancelPageAnimation() {
    const animation = pageAnimation;
    pageAnimation = null;
    animation?.cancel();
  }

  function render(pageDirection = 0) {
    if (!isListMounted()) return;
    loadLibraryState();
    restoreVideoPage();
    syncAccessUi();
    const all = effectiveVideos();
    void ensureAutomaticTitles();
    const validIds = new Set(all.map(video => String(video.id)));
    for (const selectedId of state.seriesSelected) if (!validIds.has(selectedId)) state.seriesSelected.delete(selectedId);
    const scoped = all.filter((video) => video.hidden === state.showHidden);
    renderFilterOptions(scoped);
    renderDomainFilters(all);
    renderCustomFilters();
    const filtered = filterVisibleVideos(scoped);
    const videos = sortForReturn(filtered);
    dom.quick.querySelectorAll('[data-quick]').forEach((button) => button.classList.toggle('active', button.dataset.quick === state.quick));
    dom.thumbnailSize.value = state.thumbnailSize;
    dom.app.dataset.thumbnailSize = state.thumbnailSize;
    dom.view.textContent = state.view === 'card' ? '▤' : '▦'; dom.view.title = state.view === 'card' ? 'コンパクト表示へ' : 'カード表示へ';
    dom.hiddenBtn.textContent = state.showHidden ? '動画一覧' : '非表示 (' + all.filter((video) => video.hidden).length + ')';
    dom.hiddenBtn.setAttribute('aria-pressed', state.showHidden ? 'true' : 'false');
    dom.count.textContent = videos.length + ' / ' + scoped.length + '件';
    updateSeriesControls();
    const displayItems = Data.groupVideosBySeries(videos);
    const pageModel = Pagination.derive(displayItems, state.page, Pagination.PAGE_SIZE);
    state.page = pageModel.page;
    state.totalPages = pageModel.totalPages;
    dom.pagination.hidden = !pageModel.hasMultiplePages;
    dom.prevPage.disabled = state.page <= 1;
    dom.nextPage.disabled = state.page >= state.totalPages;
    dom.pageLabel.textContent = state.page + ' / ' + state.totalPages;
    // Reuse existing thumbnail nodes when only watch-count bookkeeping changes.
    const visualVideo = ({ openCount, lastOpenedAt, updatedAt, ...visual }) => ({
      ...visual, selected: state.seriesSelected.has(String(visual.id)), selectionMode: state.seriesSelecting,
    });
    const visibleItems = pageModel.items.map(item => item.kind === 'series'
      ? { kind: 'series', id: item.id, expanded: state.expandedSeries.has(item.id),
          videos: item.videos.map(visualVideo), selectionMode: state.seriesSelecting }
      : { kind: 'video', video: visualVideo(item.video) });
    // Probe the current results page only; untested entries stay visible.
    if (state.hideUnavailable && canReadProtectedData()) {
      const candidates = visibleItems.flatMap(item => item.kind === 'series' ? item.videos : [item.video]);
      availability?.review(candidates.filter(isAvailabilityCandidate).map(video => video.url));
    } else stopAvailability();
    updateAvailabilityStatus();
    const resultsKey = JSON.stringify([state.view, state.showHidden, state.page, visibleItems]);
    // Keep loaded thumbnail elements when returning to an unchanged video list.
    if (resultsKey === renderedResultsKey) { acknowledgeReturnIntent(pageModel.items); return; }
    renderedResultsKey = resultsKey;
    const outgoing = pageDirection && activePage && dom.results.contains(activePage) ? activePage : null;
    cancelPageAnimation();
    const frame = document.createElement('div'); frame.className = 'vl-page-frame';
    const incoming = document.createElement('div'); incoming.className = 'vl-page';
    activePage = incoming;
    if (!videos.length) {
      const empty = document.createElement('div'); empty.className = 'vl-empty'; empty.innerHTML = '<strong>' + (state.showHidden ? '非表示の動画はありません' : '該当する動画がありません') + '</strong><span>共通メニューの「探す」から検索条件を変更できます。</span>'; incoming.append(empty);
    } else {
      const grid = document.createElement('div'); grid.className = 'vl-grid' + (state.view === 'compact' ? ' compact' : ''); pageModel.items.forEach(item => grid.append(item.kind === 'series' ? createSeriesCard(item) : createCard(item.video))); incoming.append(grid);
    }
    const reduceMotion = document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (outgoing && pageDirection && !reduceMotion) {
      const track = document.createElement('div'); track.className = 'vl-slide-track';
      if (pageDirection > 0) track.append(outgoing, incoming); else track.append(incoming, outgoing);
      frame.append(track); dom.results.replaceChildren(frame);
      if (typeof track.animate === 'function') {
        const start = pageDirection > 0 ? 'translateX(0%)' : 'translateX(-50%)';
        const end = pageDirection > 0 ? 'translateX(-50%)' : 'translateX(0%)';
        const animation = track.animate([{ transform: start }, { transform: end }], { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
        pageAnimation = animation;
        const finish = () => {
          if (pageAnimation !== animation) return;
          pageAnimation = null;
          if (isListMounted()) frame.replaceChildren(incoming);
          animation.cancel();
        };
        animation.finished.then(finish, finish);
      } else frame.replaceChildren(incoming);
    } else { frame.append(incoming); dom.results.replaceChildren(frame); }
    acknowledgeReturnIntent(pageModel.items);
  }

  function invokeUrlAdd({ title, url }) {
    if (!canReadProtectedData()) throw new Error('VPN接続を確認できるまで動画を追加できません。');
    const fields = Data.storageFieldsForVideoUrl(url);
    if (!fields) throw new Error('動画URLを確認してください。');
    const videos = readJson(VIDEO_KEY, []);
    const list = Array.isArray(videos) ? videos : [];
    const matchingIndex = list.findIndex(item => item.virtualEdition !== true
      && !state.meta[String(item.id)]?.virtualPublishedEdit
      && [item.url, ...(item.alternateUrls || [])].some(candidate => Data.videoUrlIdentity(candidate) === Data.videoUrlIdentity(url)));
    if (matchingIndex >= 0) {
      if (list[matchingIndex].url === url) return Data.normalizeVideo(list[matchingIndex]);
      if (!markLocalChangesPending()) throw new Error('未同期状態を記録できませんでした。');
      list[matchingIndex] = Data.promoteVideoUrl(list[matchingIndex], url);
      if (!writeJson(VIDEO_KEY, list)) throw new Error('URLを保存できませんでした。');
      scheduleVaultSync();
      return Data.normalizeVideo(list[matchingIndex]);
    }
    if (!markLocalChangesPending()) throw new Error('未同期状態を記録できませんでした。動画は変更していません。');
    const created = Data.normalizeVideo({
      id: id('v'), title, url, a: fields.a, b: fields.b, addedAt: Date.now(), updatedAt: Date.now(),
    });
    list.unshift(created);
    if (!writeJson(VIDEO_KEY, list)) throw new Error('動画を端末に保存できませんでした。');
    scheduleVaultSync();
    return created;
  }

  function legacyNodeFor(base) {
    if (!dom.legacyItems || !base) return null;
    const groups = [...dom.legacyItems.querySelectorAll('.videoGroup')];
    const candidates = [];
    groups.forEach((group) => {
      const header = group.querySelector('.videoGroupHeader');
      if (!header || text(header.textContent) !== text(base.a)) return;
      group.querySelectorAll('.videoItem').forEach((item) => {
        const idLabel = item.querySelector('.videoItemId');
        if (idLabel && text(idLabel.textContent) === 'B: ' + text(base.b)) candidates.push(item);
      });
    });
    if (candidates.length <= 1) return candidates[0] || null;
    return candidates.find((item) => text((item.querySelector('.videoItemTitle') || {}).textContent) === text(base.title)) || candidates[0];
  }

  function invokeLegacyDelete(base) {
    const node = legacyNodeFor(base); const button = node && node.querySelector('.videoDeleteBtn');
    if (!button) return false;
    button.click(); return true;
  }

  async function deleteVideoRecords(base) {
    const remove = async () => {
      if (!invokeLegacyDelete(base)) throw new Error('動画を削除できませんでした。ページを再読み込みして再試行してください。');
      if (base && base.id) delete state.meta[base.id];
      const propertyStore = window.MangaReaderVideoCustomPropertyStore;
      if (base && base.id && propertyStore && typeof propertyStore.removeVideoValues === 'function') {
        await propertyStore.removeVideoValues({ storage: localStorage, videoId: base.id, guest: true, alreadyJournaled: true });
      }
      if (!persistAux({ sync: false })) throw new Error('端末に動画の削除を保存できませんでした。');
    };
    if (window.TestCodeGuest?.isActive()) { await remove(); return; }
    const vault = window.MangaVault;
    const pointerPath = window.MangaVaultPayload && window.MangaVaultPayload.pointerPath;
    if (!vault || typeof vault.recordSyncDeletion !== 'function' || typeof pointerPath !== 'function') throw new Error('保管庫を開いてから削除してください。');
    await vault.recordSyncDeletion([pointerPath('videos', base.id), pointerPath('videoMeta', base.id), pointerPath('videoPropertyValues', base.id)], remove);
  }

  function effectiveFieldsForEditor(videoId) {
    const base = baseById(videoId); return base ? effectiveVideo(base) : null;
  }

  function fillEditorFolders(selected) {
    fillSelect(dom.editFolder, state.folders.map((folder) => ({ value: folder.id, label: folder.name })), selected || '', '未分類');
  }

  function renderSuggestedTags(selectedTags) {
    if (!dom.suggestedTags) return;
    dom.suggestedTags.replaceChildren();
    const current = new Set(Data.parseTags(selectedTags || ''));
    const tags = [...new Set(effectiveVideos().flatMap((video) => video.tags))].sort((a, b) => a.localeCompare(b, 'ja'));
    tags.forEach((tag) => {
      const suggestedTag = document.createElement('button');
      suggestedTag.type = 'button'; suggestedTag.className = 'vl-suggested-tag'; suggestedTag.textContent = '#' + tag;
      suggestedTag.setAttribute('aria-label', 'タグ「' + tag + '」を追加');
      suggestedTag.addEventListener('click', () => {
        if (current.has(tag)) return;
        current.add(tag); dom.tags.value = [...current].join(', ');
      });
      dom.suggestedTags.append(suggestedTag);
    });
  }

  function setUrlEditing(enabled) {
    if (!dom.url || !dom.urlEdit) return;
    dom.url.readOnly = !enabled;
    dom.urlEdit.textContent = enabled ? '編集中' : '編集';
    dom.urlEdit.disabled = enabled;
  }

  function setSheetVisible(visible) {
    dom.sheet.hidden = !visible; dom.sheet.setAttribute('aria-hidden', visible ? 'false' : 'true');
    if (!visible) { state.editorId = null; state.sheetMode = null; dom.formError.textContent = ''; }
  }
  function pushSheetState() {
    const next = { ...(history.state || {}), videoLibrarySheet: true };
    history.pushState(next, '', location.href);
  }
  function closeSheet() {
    if (history.state && history.state.videoLibrarySheet) history.back(); else setSheetVisible(false);
  }

  function openEditor(videoId) {
    if (!canReadProtectedData()) return;
    state.sheetMode = videoId ? 'edit' : 'add'; state.editorId = videoId || null;
    dom.folderManager.hidden = true; dom.form.hidden = false; dom.sheetTitle.textContent = videoId ? '動画を編集' : '動画を追加'; dom.deleteBtn.hidden = !videoId;
    const video = videoId ? effectiveFieldsForEditor(videoId) : Data.normalizeVideo({ id: 'draft', addedAt: Date.now() });
    const base = videoId ? baseById(videoId) : null;
    dom.url.value = videoId ? video.url : '';
    setUrlEditing(!videoId);
    dom.title.value = videoId ? video.title : '';
    fillEditorFolders(videoId ? video.folderId : '');
    dom.statusSelect.value = videoId ? video.watchStatus : '';
    dom.tags.value = videoId ? video.tags.join(', ') : '';
    renderSuggestedTags(dom.tags.value);
    dom.memo.value = videoId ? video.memo : '';
    dom.favorite.checked = videoId ? video.favorite : false;
    dom.embedPage.checked = videoId ? video.embedPage === true : false;
    dom.legacyService.value = base ? text(base.a) : '';
    dom.legacyId.value = base ? text(base.b) : '';
    dom.thumbnail.value = videoId ? video.thumbnailUrl : '';
    dom.rotate90Direction.value = videoId ? (video.rotate90Direction || (video.rotate90 ? 'left' : 'none')) : 'none';
    dom.rotate90Direction.disabled = !Data.isDirectVideoUrl(video.url);
    dom.formError.textContent = '';
    setSheetVisible(true); pushSheetState(); setTimeout(() => dom.url.focus(), 30);
  }

  function openFolderManager() {
    if (!canReadProtectedData()) return;
    state.sheetMode = 'folders'; state.editorId = null; dom.form.hidden = true; dom.folderManager.hidden = false; dom.sheetTitle.textContent = '動画フォルダ'; dom.newFolder.value = ''; renderFolderManager(); setSheetVisible(true); pushSheetState(); setTimeout(() => dom.newFolder.focus(), 30);
  }

  function renderFolderManager() {
    dom.folderList.replaceChildren();
    if (!state.folders.length) { const empty = document.createElement('div'); empty.className = 'vl-empty'; empty.textContent = 'フォルダはまだありません'; dom.folderList.append(empty); return; }
    state.folders.forEach((folder) => {
      const row = document.createElement('div'); row.className = 'vl-folder-row'; const name = document.createElement('span'); name.textContent = folder.name;
      const rename = document.createElement('button'); rename.type = 'button'; rename.textContent = '名前変更'; rename.disabled = !canReadProtectedData(); rename.addEventListener('click', () => { if (!canReadProtectedData()) return; const next = prompt('フォルダ名', folder.name); if (next == null || !text(next)) return; folder.name = text(next); persistAux(); renderFolderManager(); render(); });
      const del = document.createElement('button'); del.type = 'button'; del.className = 'danger'; del.textContent = '削除'; del.disabled = !canReadProtectedData(); del.addEventListener('click', async () => { if (!canReadProtectedData() || !confirm('「' + folder.name + '」を削除しますか？動画自体は削除されません。')) return; const remove = () => { state.folders = state.folders.filter((entry) => entry.id !== folder.id); Object.keys(state.meta).forEach((videoId) => { if (state.meta[videoId] && state.meta[videoId].folderId === folder.id) state.meta[videoId] = { ...state.meta[videoId], folderId: null, updatedAt: Date.now() }; }); if (!persistAux({ sync: false })) throw new Error('端末にフォルダの削除を保存できませんでした。'); }; try { if (window.TestCodeGuest?.isActive()) remove(); else { const vault = window.MangaVault; const pointerPath = window.MangaVaultPayload && window.MangaVaultPayload.pointerPath; if (!vault || typeof vault.recordSyncDeletion !== 'function' || typeof pointerPath !== 'function') throw new Error('保管庫を開いてから削除してください。'); await vault.recordSyncDeletion(pointerPath('videoFolders', folder.id), remove); } state.folderId = state.folderId === folder.id ? '' : state.folderId; renderFolderManager(); render(); } catch (error) { setStatus(error.message || 'フォルダを削除できませんでした。', true); } });
      row.append(name, rename, del); dom.folderList.append(row);
    });
  }

  function createFolder() {
    if (!canReadProtectedData()) return;
    const name = text(dom.newFolder.value); if (!name) return;
    if (state.folders.some((folder) => folder.name.toLocaleLowerCase('ja') === name.toLocaleLowerCase('ja'))) { setStatus('同名のフォルダがあります', true); return; }
    state.folders.push({ id: id('vf'), name, createdAt: Date.now() }); dom.newFolder.value = ''; persistAux(); renderFolderManager(); render();
  }

  async function saveEditor(event) {
    event.preventDefault(); dom.formError.textContent = '';
    if (state.editorSaving || !canReadProtectedData()) return;
    const existingBase = state.editorId ? baseById(state.editorId) : null;
    const rawUrl = text(dom.url.value);
    const classified = Data.classifyVideoUrl(rawUrl);
    if (classified.kind === 'invalid') { dom.formError.textContent = '有効な動画URLを入力してください。'; return; }
    const a = text(dom.legacyService.value) || classified.a || (existingBase && text(existingBase.a)) || '';
    const b = text(dom.legacyId.value) || classified.b || (existingBase && text(existingBase.b)) || '';
    const title = text(dom.title.value);
    const url = text(dom.url.value) || Data.legacyUrl(a, b);
    const patch = {
      title, url, folderId: text(dom.editFolder.value) || null, tags: Data.parseTags(dom.tags.value), memo: text(dom.memo.value), favorite: !!dom.favorite.checked, embedPage: dom.embedPage.checked && classified.kind !== 'direct',
      watchStatus: text(dom.statusSelect.value), thumbnailUrl: text(dom.thumbnail.value),
      rotate90: Data.isDirectVideoUrl(url) && dom.rotate90Direction.value !== 'none', rotate90Direction: Data.isDirectVideoUrl(url) ? dom.rotate90Direction.value : 'none',
    };
    state.editorSaving = true;
    const submitButton = dom.form.querySelector('[type="submit"]');
    if (submitButton) submitButton.disabled = true;
    try {
      let targetId = state.editorId;
      if (!existingBase) {
        const created = invokeUrlAdd({ title, url }); targetId = created.id;
      } else if (text(existingBase.a) !== a || text(existingBase.b) !== b) {
        const created = invokeUrlAdd({ title: title || existingBase.title, url });
        await deleteVideoRecords(existingBase);
        targetId = created.id;
      }
      state.meta[targetId] = { ...(state.meta[targetId] || {}), ...patch, updatedAt: Date.now() };
      if (!persistAux({ sync: false })) throw new Error('端末データを保存できません。');
      loadLibraryState(); render();
      clearTimeout(state.syncTimer);
      closeSheet();
      runVaultSync();
    } catch (error) {
      dom.formError.textContent = error && error.message ? error.message : '保存できませんでした。';
    } finally {
      state.editorSaving = false;
      if (submitButton) submitButton.disabled = false;
    }
  }

  async function deleteVideoFromLibrary(videoId) {
    if (!canReadProtectedData()) return;
    const base = baseById(videoId); if (!base) return;
    const video = effectiveVideo(base); if (!confirm('「' + (video.title || 'この動画') + '」を削除しますか？')) return;
    try { await deleteVideoRecords(base); }
    catch (error) { setStatus(error && error.message ? error.message : '削除を保全できませんでした。', true); return; }
    loadLibraryState(); render();
    clearTimeout(state.syncTimer);
    if (!await runVaultSync()) { setStatus('端末には削除を保存しましたが、クラウド未同期です。保管庫を開いて再試行してください。', true); return; }
    if (state.editorId === videoId) closeSheet();
  }

  async function openVideo(videoId) {
    if (!canReadProtectedData()) return;
    if (!baseById(videoId)) return;
    const origin = location.href;
    const page = state.page;
    captureReturnContext(videoId);
    await updateMeta(videoId, (base, meta) => ({
      openCount: (Number(meta?.openCount ?? base.openCount) || 0) + 1, lastOpenedAt: Date.now(),
    }));
    if (location.href !== origin || !isListMounted() || !canReadProtectedData()) return;
    const target = new URL('video-player.html', origin);
    target.searchParams.set('id', videoId);
    target.searchParams.set('fromPage', String(page));
    window.location.href = target.href;
  }

  function bindEvents() {
    if (eventsBound) return;
    eventsBound = true;
    dom.search.addEventListener('input', () => { clearReturnIntent(); state.query = dom.search.value; render(); });
    document.addEventListener('testcode-context-search-change', (event) => {
      if (event.detail?.page !== 'video' || !isListMounted()) return;
      clearReturnIntent();
      state.query = String(event.detail.query || '');
      dom.search.value = state.query;
      state.page = 1;
      render();
    });
    // VideoListRoute persists across Home SPA transitions: discard transient
    // search terms when leaving the video list, even when its DOM is detached.
    document.addEventListener('manga-video-list-route-detach', (event) => {
      const preserveListState = event.detail?.preserveListState;
      if (pageAnimation || !preserveListState) renderedResultsKey = null;
      cancelPageAnimation();
      stopAvailability(!preserveListState);
      if (preserveListState) return;
      reloadMatches.clear();
      clearDomainFilter();
      state.seriesSelecting = false; state.seriesSelected.clear();
      state.query = '';
      if (dom.search) dom.search.value = '';
      state.page = 1;
    });
    if (!paginationEventsBound && window.MangaListPaginationEventsFactory) {
      const paginationEvents = window.MangaListPaginationEventsFactory.create({
        onPageChange(delta) {
          const nextPage = state.page + delta;
          if (nextPage < 1 || nextPage > state.totalPages || nextPage === state.page) return;
          clearReturnIntent();
          state.page = nextPage;
          render(delta);
        },
        allowSwipeTarget(node) { return !!node?.closest?.('.vl-open'); },
      });
      paginationEvents.bind({ prevButton: dom.prevPage, nextButton: dom.nextPage, swipeSurface: dom.results });
      paginationEventsBound = true;
    }
    dom.quick.addEventListener('click', (event) => { const button = event.target.closest('[data-quick]'); if (!button) return; clearReturnIntent(); state.quick = button.dataset.quick; savePrefs(); render(); });
    dom.folder.addEventListener('change', () => { clearReturnIntent(); state.folderId = dom.folder.value; render(); });
    dom.tag.addEventListener('change', () => { clearReturnIntent(); state.tag = dom.tag.value; render(); });
    dom.service.addEventListener('change', () => { clearReturnIntent(); state.service = dom.service.value; render(); });
    dom.domainsAll?.addEventListener('click', () => applyDomainFilter(() => state.excludedDomains.clear()));
    dom.domainsNone?.addEventListener('click', () => applyDomainFilter(() => {
      Data.videoDomainCounts(effectiveVideos()).forEach(([domain]) => state.excludedDomains.add(domain));
    }));
    dom.kind.addEventListener('change', () => { clearReturnIntent(); state.kind = dom.kind.value; state.page = 1; savePrefs(); render(); });
    dom.hideUnavailable?.addEventListener('click', () => {
      if (!canReadProtectedData()) return;
      clearReturnIntent();
      state.hideUnavailable = !state.hideUnavailable;
      if (!state.hideUnavailable) stopAvailability(true);
      state.seriesSelected.clear();
      state.page = 1;
      savePrefs();
      render();
    });
    dom.recheckUnavailable?.addEventListener('click', () => {
      if (!state.hideUnavailable || !canReadProtectedData()) return;
      stopAvailability(true);
      render();
    });
    dom.sort.addEventListener('change', () => { clearReturnIntent(); state.sort = dom.sort.value; savePrefs(); render(); });
    dom.view.addEventListener('click', () => { clearReturnIntent(); state.view = state.view === 'card' ? 'compact' : 'card'; savePrefs(); render(); });
    dom.thumbnailSize.addEventListener('change', () => { state.thumbnailSize = ['small', 'normal', 'large'].includes(dom.thumbnailSize.value) ? dom.thumbnailSize.value : 'normal'; savePrefs(); dom.app.dataset.thumbnailSize = state.thumbnailSize; });
    dom.hiddenBtn.addEventListener('click', () => { clearReturnIntent(); state.showHidden = !state.showHidden; state.seriesSelected.clear(); state.query = ''; dom.search.value = ''; state.folderId = ''; state.tag = ''; state.service = ''; render(); });
    dom.seriesMode.addEventListener('click', () => {
      if (!canReadProtectedData()) return;
      state.seriesSelecting = !state.seriesSelecting;
      state.seriesSelected.clear();
      render();
    });
    dom.seriesGroup.addEventListener('click', () => commitSeries('group', [...state.seriesSelected]));
    dom.seriesRemove.addEventListener('click', () => commitSeries('remove', [...state.seriesSelected]));
    dom.seriesCancel.addEventListener('click', () => { state.seriesSelecting = false; state.seriesSelected.clear(); render(); });
    dom.add.addEventListener('click', () => {
      if (!canReadProtectedData()) return;
      window.location.href = new URL('video-edit.html?mode=add&return=list', location.href).href;
    }); dom.shorts.addEventListener('click', () => { window.location.href = new URL('video-shorts.html', location.href).href; });
    dom.cancel.addEventListener('click', closeSheet); dom.form.addEventListener('submit', saveEditor); dom.deleteBtn.addEventListener('click', () => state.editorId && deleteVideoFromLibrary(state.editorId));
    dom.urlEdit.addEventListener('click', () => setUrlEditing(true));
    dom.url.addEventListener('input', () => { dom.rotate90Direction.disabled = !Data.isDirectVideoUrl(dom.url.value); });
    dom.createFolder.addEventListener('click', createFolder); dom.newFolder.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); createFolder(); } });
    dom.sheet.addEventListener('click', (event) => { if (event.target === dom.sheet) return; });
    window.addEventListener('online', resumePendingLocalSync);
    document.addEventListener('manga-vault-payload-applied', refreshFromStorage);
    window.addEventListener('storage', (event) => {
      if (event.key === DOMAIN_KEY) refreshFromStorage();
    });
    document.addEventListener('manga-reader-vpn-status', () => {
      if (!canReadProtectedData()) { clearDomainFilter(); stopAvailability(true); updateAvailabilityStatus(); return; }
      // Global listeners survive SPA transitions, but detached UI must not redraw.
      if (isListMounted()) render();
      resumePendingLocalSync(); // Encrypted queued sync remains permitted off-route.
    });
    window.addEventListener('popstate', () => { if (!(history.state && history.state.videoLibrarySheet)) setSheetVisible(false); });
  }

  function syncAccessUi() {
    const allowed = canReadProtectedData();
    if (dom.accessNotice) dom.accessNotice.hidden = allowed;
    if (dom.add) dom.add.disabled = !allowed;
    if (dom.hideUnavailable) {
      dom.hideUnavailable.disabled = !allowed || !availability;
      dom.hideUnavailable.setAttribute('aria-pressed', String(state.hideUnavailable));
      dom.hideUnavailable.classList.toggle('active', state.hideUnavailable);
    }
    if (dom.recheckUnavailable) dom.recheckUnavailable.hidden = !(allowed && state.hideUnavailable);
    if (!allowed) stopAvailability(true);
    if (dom.seriesMode) dom.seriesMode.disabled = !allowed;
    if (!allowed) { clearDomainFilter(); state.seriesSelecting = false; state.seriesSelected.clear(); }
    if (dom.deleteBtn) dom.deleteBtn.disabled = !allowed;
    if (dom.createFolder) dom.createFolder.disabled = !allowed;
    if (dom.form) dom.form.querySelectorAll('button[type="submit"]').forEach((button) => { button.disabled = !allowed; });
    if (!allowed && dom.sheet) setSheetVisible(false);
  }

  function init(access) {
    if (access) mediaAccess = access;
    if (!document.getElementById('videoListSection')) return;
    loadPrefs(); loadLibraryState(); if (!View.setupMarkup(document, dom)) return;
    if (!cardRenderer) cardRenderer = View.createCardRenderer({
      documentRef: document, data: Data, customProperties: CustomProperties, state,
      effectiveVideos, folderName, canReadProtectedData,
      actions: {
        openVideo,
        async toggleFavorite(videoId, favorite) { await updateMeta(videoId, () => ({ favorite })); render(); },
        removeSeries(videoIds) { return commitSeries('remove', videoIds); },
        selectVideo(videoId, selected) {
          if (selected) state.seriesSelected.add(String(videoId));
          else state.seriesSelected.delete(String(videoId));
          render();
        },
        selectSeries(videoIds, selected) {
          videoIds.forEach(videoId => {
            if (selected) state.seriesSelected.add(String(videoId));
            else state.seriesSelected.delete(String(videoId));
          });
          render();
        },
        toggleSeries(seriesId, expanded) {
          if (expanded) state.expandedSeries.add(seriesId);
          else state.expandedSeries.delete(seriesId);
          render();
        },
      },
    });
    bindEvents(); if (dom.search) dom.search.value = state.query; render(); resumePendingLocalSync(); migrateExistingVideoUrls();
  }

  function refreshFromStorage() {
    if (!canReadProtectedData() || !dom.results || !isListMounted()) return;
    loadLibraryState();
    render();
  }

  // video-list-route.js is the sole bootstrap owner. This module exposes the
  // API without scheduling an independent DOMContentLoaded/timer initialization.
  window.MangaReaderVideoLibrary = Object.freeze({ init, syncAccessUi, captureReturnContext, refreshFromStorage });
})();
