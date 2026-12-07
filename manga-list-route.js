(function (root) {
  'use strict';

  const STYLESHEET_URL = 'manga-list.css?v=20261207-cover-only';
  const SCRIPT_URLS = [
    ['manga-source-type.js?v=20261119-hitomi-classification', 'mangaSourceType'],
    ['manga-list-template.js?v=20261119-preview-visibility', 'mangaRouteTemplate'],
    ['manga-import-author-sync.js?v=20261007-momon-import', 'mangaImportAuthorSync'],
    ['manga-json-import.js?v=20261119-preview-visibility', 'mangaJsonImport'],
    ['manga-spreadsheet.js?v=20261115-page-range', 'mangaSpreadsheet'],
    ['manga-item-editor.js?v=20261119-remote-pages', 'mangaItemEditor'],
    ['manga-card-context-menu.js?v=20261115-touch-sheet', 'mangaCardContextMenu'],
    ['image-transfer-settings.js?v=20261004-encrypted-image-import', 'encryptedImageImportSettings'],
    ['image-remote-access.js?v=20261004-encrypted-image-import', 'encryptedImageImportRemoteAccess'],
    ['encrypted-asset-crypto.js?v=20261004-encrypted-image-import', 'encryptedImageImportCrypto'],
    ['encrypted-asset-cache.js?v=20261004-encrypted-image-import', 'encryptedImageImportCache'],
    ['encrypted-asset-backend.js?v=20261004-encrypted-image-import', 'encryptedImageImportBackend'],
    ['encrypted-asset-storage.js?v=20261004-encrypted-image-import', 'encryptedImageImportStorage'],
    ['encrypted-asset-sync.js?v=20261004-encrypted-image-import', 'encryptedImageImportSync'],
    ['image-compression-profile.js?v=20261004-encrypted-image-import', 'encryptedImageImportProfile'],
    ['image-pyramid-builder.js?v=20261004-encrypted-image-import', 'encryptedImageImportPyramid'],
    ['image-photo-processor.js?v=20261004-encrypted-image-import', 'encryptedImageImportProcessor'],
    ['encrypted-asset-reader.js?v=20261004-encrypted-image-import', 'encryptedImageImportReader'],
    ['encrypted-asset-item.js?v=20261004-encrypted-image-import', 'encryptedImageImportItem'],
    ['encrypted-asset-import.js?v=20261004-import-ui', 'encryptedImageImport'],
    ['manga-list-search-events.js?v=20260922-search-events', 'mangaRouteSearchEvents'],
    ['manga-list-sort-events.js?v=20260922-sort-events', 'mangaRouteSortEvents'],
    ['manga-list-filter-events.js?v=20260922-filter-events', 'mangaRouteFilterEvents'],
    ['manga-list-folder-events.js?v=20260922-folder-events', 'mangaRouteFolderEvents'],
    ['manga-list-smart-list-events.js?v=20260922-smart-events', 'mangaRouteSmartEvents'],
    ['manga-list-pagination-events.js?v=20261115-finger-drag', 'mangaRoutePaginationEvents'],
    ['manga-list-navigation-events.js?v=20260922-navigation-events', 'mangaRouteNavigationEvents'],
    ['manga-list-bulk-events.js?v=20260922-bulk-events', 'mangaRouteBulkEvents'],
    ['manga-list-dom-resolver.js?v=20260922-dom-resolver', 'mangaRouteResolver'],
    ['manga-list-elements.js?v=20260922-elements', 'mangaRouteElements'],
    ['manga-list-mount.js?v=20260922-mount', 'mangaRouteMount'],
    ['manga-list-card.js?v=20261207-cover-only', 'mangaRouteCard'],
    ['manga-list-state.js?v=20260922-state', 'mangaRouteState'],
    ['manga-list-view-model.js?v=20261119-preview-visibility', 'mangaRouteViewModel'],
    ['manga-list-renderer.js?v=20261009-desktop-liquid-pager', 'mangaRouteRenderer'],
    ['manga-list-state-runtime.js?v=20260922-state-runtime', 'mangaRouteStateRuntime'],
    ['manga-list-render-runtime.js?v=20260922-render-runtime', 'mangaRouteRenderRuntime'],
    ['manga-list-bootstrap.js?v=20260922-bootstrap', 'mangaRouteBootstrap'],
    ['manga-list-controller.js?v=20260922-controller', 'mangaRouteController'],
    ['manga-list-runtime-context.js?v=20261010-vault-sync-v4-delete', 'mangaRouteContext'],
    ['manga-list-cover-cache.js?v=20261008-cover-cache', 'mangaRouteCoverCache'],
    ['manga-list-image-cache.js?v=20261011-encrypted-cache', 'mangaRouteImageCache'],
    ['reader-target.js?v=20261207-bookshelf-return-page', 'mangaReaderTarget'],
    ['manga-hash-cover-preview.js?v=20261114-hash-cover-preview', 'mangaHashCoverPreview'],
    ['manga-list-host-runtime.js?v=20261119-hitomi-classification', 'mangaRouteHost'],
    ['manga-list-runtime.js?v=20261115-finger-drag', 'mangaRouteRuntime'],
    ['manga-list-entry.js?v=20260922-entry', 'mangaRouteEntry'],
  ];

  let dependencyPromise = null;
  let stylesheetPromise = null;

  function ensureStylesheet(documentRef) {
    // If this route already started loading its stylesheet, every concurrent
    // route start must wait for that same load. Resolving merely because the
    // <link> exists would reintroduce an unstyled-mount race.
    if (stylesheetPromise) return stylesheetPromise;
    const existing = Array.from(documentRef.querySelectorAll('link[rel="stylesheet"]')).find((link) => {
      return String(link.getAttribute('href') || '').includes('manga-list.css');
    });
    if (existing) return Promise.resolve(existing);
    stylesheetPromise = new Promise((resolve, reject) => {
      const link = documentRef.createElement('link');
      link.rel = 'stylesheet';
      link.href = STYLESHEET_URL;
      link.dataset.mangaListRouteStyle = '1';
      link.addEventListener('load', () => resolve(link), { once: true });
      link.addEventListener('error', () => {
        link.remove();
        stylesheetPromise = null;
        reject(new Error('manga list stylesheet failed to load'));
      }, { once: true });
      documentRef.head.appendChild(link);
    });
    return stylesheetPromise;
  }

  function loadScript(src, id, documentRef) {
    const existing = documentRef.getElementById(id);
    if (existing) {
      if (existing.dataset.loaded === '1') return Promise.resolve();
      if (existing.dataset.failed === '1') { existing.remove(); return loadScript(src, id, documentRef); }
      return new Promise((resolve, reject) => {
        existing.addEventListener('load', resolve, { once: true });
        existing.addEventListener('error', (event) => { existing.dataset.failed = '1'; existing.remove(); reject(event); }, { once: true });
      });
    }
    return new Promise((resolve, reject) => {
      const script = documentRef.createElement('script');
      script.id = id;
      script.src = src;
      // Ordered dynamic classic scripts download in parallel but execute in
      // insertion order, preserving the module graph without serial RTTs.
      script.async = false;
      script.addEventListener('load', () => { script.dataset.loaded = '1'; resolve(); }, { once: true });
      script.addEventListener('error', (event) => { script.dataset.failed = '1'; script.remove(); reject(event); }, { once: true });
      documentRef.body.appendChild(script);
    });
  }

  function loadDependencies(documentRef) {
    if (!dependencyPromise) {
      dependencyPromise = Promise.all(SCRIPT_URLS.map(([src, id]) => loadScript(src, id, documentRef)))
        .catch((error) => { dependencyPromise = null; throw error; });
    }
    return dependencyPromise;
  }

  function createState(storage, keys, canReadProtectedData, initialBookshelfPage) {
    let legacyMigrated = false;
    let state = {
      savedItems: [], savedFolders: [], authorCards: [], savedVideos: [],
      currentFolderView: null, currentSeriesView: null, currentAuthorView: null,
      shelfSearchQuery: '', shelfFilters: { series: '', author: '', tags: '', source: '' },
      shelfSort: 'added-desc', bookshelfPage: initialBookshelfPage, reorderMode: false,
      bulkEditMode: false, bulkSelectedIds: new Set(), recentlyClosedItemId: null,
      showPreviewWorks: false,
      recentlyClosedFolderId: null, groupByAuthorEnabled: false,
    };
    return {
      get() { return state; },
      set(next) { state = Object.assign(state, next); return state; },
      load() {
        if (!canReadProtectedData()) {
          state = Object.assign(state, { savedItems: [], savedFolders: [], authorCards: [], savedVideos: [] });
          legacyMigrated = false;
          return state;
        }
        const loaded = MangaListState.load({ storage, keys });
        if (!loaded.savedItems.length) {
          try {
            const legacy = JSON.parse(storage.getItem('mangaReaderSavedUrls') || '[]');
            if (Array.isArray(legacy) && legacy.length) {
              legacyMigrated = true;
              loaded.savedItems = legacy.map((item) => ({
                id: 'i-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
                url: item.url,
                title: item.title || item.url,
                folderId: null,
                addedAt: item.addedAt || Date.now(),
              }));
            }
          } catch (_) {}
        }
        let videos = [];
        try { videos = JSON.parse(storage.getItem(keys.savedVideos) || '[]'); } catch (_) {}
        state = Object.assign(state, loaded, {
          savedVideos: Array.isArray(videos) ? videos : [],
          showPreviewWorks: storage.getItem('mangaReaderShowPreviewWorks') === 'true',
        });
        return state;
      },
      wasLegacyMigrated() { return legacyMigrated; },
    };
  }

  function createRoute(deps) {
    if (!deps || typeof deps !== 'object' || !deps.documentRef || !deps.windowRef) {
      throw new TypeError('MangaListRouteFactory requires documentRef and windowRef');
    }
    const documentRef = deps.documentRef;
    const windowRef = deps.windowRef;
    const mediaAccess = deps.mediaAccess || windowRef.MangaReaderMediaAccess;
    const canReadProtectedData = () => !!mediaAccess && typeof mediaAccess.canReadProtectedData === 'function' && mediaAccess.canReadProtectedData() === true;
    let activeEntry = null;
    let lifecycle = 0;
    let encryptedCoverLoader = null;
    let encryptedCoverCache = null;
    let hashCoverPreview = null;

    async function start(input) {
      if (!input || !input.mountElement) throw new TypeError('MangaListRouteFactory requires mountElement');
      const token = ++lifecycle;
      if (activeEntry) {
        activeEntry.cleanup();
        activeEntry = null;
      }
      encryptedCoverLoader?.destroy();
      encryptedCoverLoader = null;
      hashCoverPreview?.destroy();
      hashCoverPreview = null;
      await Promise.all([ensureStylesheet(documentRef), loadDependencies(documentRef)]);
      if (token !== lifecycle) return null;
      const storage = windowRef.localStorage;
      const keys = {
        savedItems: 'mangaReaderSavedItems',
        savedFolders: 'mangaReaderSavedFolders',
        authorCards: 'mangaReaderAuthorCards',
        savedVideos: 'mangaReaderVideos',
      };
      const readerTarget = windowRef.MangaReaderTarget;
      const data = createState(storage, keys, canReadProtectedData,
        readerTarget.bookshelfPageFromLocation(windowRef.location));
      // Only opaque IDs are recorded. Network cleanup is deferred while VPN access is blocked.
      const cleanupQueueKey = 'mangaReaderPendingEncryptedAssetCleanup';
      const sessionUserId = () => {
        const session = windowRef.MangaVault?.loadSession?.();
        return String(session?.user?.id || session?.user_id || '');
      };
      const readCleanupQueue = () => {
        try {
          const value = JSON.parse(storage.getItem(cleanupQueueKey) || '[]');
          return Array.isArray(value) ? value.filter(item => item && typeof item.assetId === 'string' && Number.isInteger(item.revision) && typeof item.userId === 'string') : [];
        } catch (_) { return []; }
      };
      const writeCleanupQueue = (entries) => storage.setItem(cleanupQueueKey, JSON.stringify(entries));
      const enqueueCleanup = (assetId, revision) => {
        const userId = sessionUserId();
        if (!userId) return;
        const current = readCleanupQueue();
        if (!current.some(item => item.userId === userId && item.assetId === assetId && item.revision === revision)) {
          writeCleanupQueue([...current, { userId, assetId, revision }].slice(-2000));
        }
      };
      const discardOrQueue = async ({ assetId, revision, cache, storageTransport }) => {
        try {
          if (!canReadProtectedData()) throw new Error('VPN切断のため画像の後始末を保留しました。');
          await windowRef.EncryptedAssetSync.discardImportedAsset({
            vault: windowRef.MangaVault, storage: storageTransport, cache, assetId, expectedRevision: revision
          });
        } catch (error) {
          enqueueCleanup(assetId, revision);
          throw error;
        }
      };
      let cleanupRetry = null;
      const retryPendingCleanup = () => {
        if (cleanupRetry || !canReadProtectedData() || !windowRef.MangaVault?.loadActive?.()) return cleanupRetry;
        cleanupRetry = (async () => {
          const userId = sessionUserId();
          const records = readCleanupQueue().filter(item => item.userId === userId);
          if (!userId || !records.length) return;
          const config = windowRef.MANGA_READER_SUPABASE || {};
          const cache = windowRef.EncryptedAssetCache.createCache();
          const storageTransport = windowRef.EncryptedAssetStorage.createStorageTransport({ baseUrl: config.url, publishableKey: config.publishableKey });
          for (const entry of records) {
            if (!canReadProtectedData()) break;
            try {
              await discardOrQueue({ assetId: entry.assetId, revision: entry.revision, cache, storageTransport });
              writeCleanupQueue(readCleanupQueue().filter(item => !(item.userId === userId && item.assetId === entry.assetId && item.revision === entry.revision)));
            } catch (_) { /* Keep the item for the next authorized retry. */ }
          }
        })().catch(() => { /* Keep queued cleanup for the next authorized retry. */ }).finally(() => { cleanupRetry = null; });
        return cleanupRetry;
      };
      let runtime = null;
      let elements = null;
      const coverCache = windowRef.MangaListCoverCache;
      if (!coverCache) throw new Error('manga cover cache failed to load');
      const loadEncryptedCover = (item, img) => {
        const first = item?.encryptedAssets?.pages?.[0];
        const active = windowRef.MangaVault?.loadActive?.();
        if (!first || !active?.rawKey || !canReadProtectedData()) return Promise.resolve();
        const config = windowRef.MANGA_READER_SUPABASE || {};
        const cache = (encryptedCoverCache ||= windowRef.EncryptedAssetCache.createCache());
        const loader = (encryptedCoverLoader ||= windowRef.EncryptedAssetReader.createPreviewLoader({ maxEntries: 64 }));
        const storageTransport = windowRef.EncryptedAssetStorage.createStorageTransport({ baseUrl: config.url, publishableKey: config.publishableKey });
        return loader.load({
          manifest: first.manifest, assetId: first.assetId, revision: first.revision,
          masterKey: active.rawKey, vault: windowRef.MangaVault, storage: storageTransport,
          cache, transferStorage: windowRef.localStorage, mediaAccess: windowRef.MangaReaderMediaAccess,
          sync: windowRef.EncryptedAssetSync, crypto: windowRef.EncryptedAssetCrypto,
        }).then(({ url }) => {
          // A new card may not yet be attached when a cached preview settles.
          if (canReadProtectedData()) img.src = url;
        }).catch(() => {
          if (canReadProtectedData() && img.dataset) img.dataset.coverState = 'failed';
          // Never fall back to a public URL for a protected encrypted asset.
        });
      };
      const coverFailedCache = new Set();
      const extCandidates = ['jpg', 'jpeg', 'png', 'webp'];
      const iconFolder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E%3Cpath d="M3 6a2 2 0 0 1 2-2h4.5a2 2 0 0 1 1.6.8L12.5 6H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z" fill="%238d93a3"/%3E%3C/svg%3E';
      const iconBooks = iconFolder;
      const config = {
        ICON_FOLDER: iconFolder, ICON_HEART_FILLED: iconFolder, ICON_BOOKS: iconBooks,
        HISTORY_FOLDER_ID: '__history__', HISTORY_FOLDER_NAME: '履歴',
        FAVORITES_FOLDER_ID: '__favorites__', FAVORITES_FOLDER_NAME: 'お気に入り',
        SERIES_FOLDER_ID: '__series__', SERIES_FOLDER_NAME: 'シリーズ',
        UNREAD_FOLDER_ID: '__unread_order__', UNREAD_FOLDER_NAME: '読んでいない順',
        BOOKSHELF_PAGE_SIZE: 25,
      };
      const safeWriteJson = (key, value) => {
        if (windowRef.MangaReaderStorage && typeof windowRef.MangaReaderStorage.safeWriteJson === 'function') {
          return windowRef.MangaReaderStorage.safeWriteJson(key, value);
        }
        try { storage.setItem(key, JSON.stringify(value)); return true; }
        catch (_) { return false; }
      };
      const markLocalChangesPending = () => {
        if (windowRef.TestCodeGuest?.isActive()) return true;
        const vault = windowRef.MangaVault;
        const session = vault?.loadSession?.();
        if (!session?.user?.id) return true;
        return typeof vault.markLocalChangesPending === 'function' && vault.markLocalChangesPending() === true;
      };
      const parseInputUrl = (value) => {
        let url = String(value || '').trim();
        if (!url) return null;
        if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
        try {
          const parsed = new URL(url);
          if (!/^https?:$/.test(parsed.protocol)) return null;
          const path = parsed.pathname.replace(/[^/]+$/, '');
          return { baseUrl: new URL(path, parsed.origin).href, pattern: null };
        } catch (_) { return null; }
      };
      const pageUrlFor = (base, page, index, width, pattern) =>
        base + (pattern?.prefix || '') + String(page).padStart(Math.max(1, Number(width) || 1), '0') +
        (pattern?.suffix || '') + '.' + extCandidates[index];
      const readInfo = (key) => { try { const value = JSON.parse(storage.getItem(key) || '{}'); return value && typeof value === 'object' ? value : {}; } catch (_) { return {}; } };
      const getCachedMangaInfo = (identityKey, legacySourceKey) => {
        const cache = readInfo('mangaReaderInfoCache');
        if (cache[identityKey]) return cache[identityKey];
        if (String(identityKey || '').startsWith('item:') && legacySourceKey && cache[legacySourceKey]) {
          cache[identityKey] = cache[legacySourceKey];
          safeWriteJson('mangaReaderInfoCache', cache);
          return cache[identityKey];
        }
        return null;
      };
      const getLocalStoragePathFromUrl = (value) => {
        try { const path = new URL(value).pathname; const marker = '/storage/v1/object/public/local-manga/'; return path.includes(marker) ? path.slice(path.indexOf(marker) + marker.length) : ''; } catch (_) { return ''; }
      };
      const imageCache = MangaListImageCacheFactory.create({
        indexedDB: windowRef.indexedDB,
        urlApi: windowRef.URL,
        fetch: windowRef.fetch.bind(windowRef),
        readStorageItem: (key) => storage.getItem(key),
        sessionKey: 'mangaReaderSupabaseSession',
        remoteAccess: windowRef.ImageRemoteAccess,
        mediaAccess,
        crypto: windowRef.crypto,
        getEncryptionKey: () => windowRef.MangaVault?.loadActive?.()?.rawKey || null,
      });
      hashCoverPreview = windowRef.MangaHashCoverPreview.create({
        documentRef, windowRef, canReadProtectedData
      });
      const host = MangaListHostRuntimeFactory.create({
        safeWriteJson, getState: data.get, canReadProtectedData, keys,
        sync: {
          hasActiveVault: () => !!(windowRef.MangaVault && windowRef.MangaVault.loadActive()),
          clearTimer: (timer) => { if (timer) windowRef.clearTimeout(timer); },
          setTimer: (callback, delay) => windowRef.setTimeout(callback, delay),
          saveLocalChanges: () => windowRef.MangaVault.saveLocalChanges(),
          markLocalChangesPending,
          buildBasePayload: () => windowRef.MangaVaultPayload.buildFromLocalStorage(),
          getSavedVideos: () => data.get().savedVideos,
          readStorageItem: (key) => storage.getItem(key),
          getMangaInfo: () => readInfo('mangaReaderInfoCache'),
          getToc: () => readInfo('mangaReaderToc'),
          getTheme: () => documentRef.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
          getDashboardVisibility: () => ({}),
          onSyncError: (message) => {
            let notice = documentRef.getElementById('mangaCloudSyncError');
            if (!notice) {
              notice = documentRef.createElement('p');
              notice.id = 'mangaCloudSyncError';
              notice.setAttribute('role', 'status');
              notice.setAttribute('aria-live', 'polite');
              notice.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:1600;padding:12px 16px;border-radius:12px;background:#7b2d24;color:#fff;box-shadow:0 8px 24px #0005';
              documentRef.body.appendChild(notice);
            }
            notice.textContent = '端末には保存済みですが、クラウド同期に失敗しました。変更は未同期として保持されています。' + (message ? ' ' + message : '');
            windowRef.clearTimeout(notice._hideTimer);
            notice._hideTimer = windowRef.setTimeout(() => notice.remove(), 10000);
          },
        },
        images: {
          parseInputUrl, getCachedMangaInfo, getCoverSourceCache: coverCache.getSourceCache,
          getCoverFailedCache: () => coverFailedCache, pageUrlFor, extCandidates, loadTimeoutMs: 60000,
          mountHashCover: (img, url) => hashCoverPreview?.attach(img, url),
          sessionKey: 'mangaReaderSupabaseSession', readStorageItem: (key) => storage.getItem(key),
          getSupabaseConfig: () => windowRef.MANGA_READER_SUPABASE || {}, getLocalStoragePathFromUrl, loadEncryptedCover,
          loadCachedLocalImage: imageCache.loadCachedLocalImage,
          getLocalCoverObjectUrl: coverCache.getLocalCover, rememberLocalCoverObjectUrl: coverCache.rememberLocalCover,
          revokeLocalCoverObjectUrl: (url) => { if (url) windowRef.URL.revokeObjectURL(url); },
          setTimer: (callback, delay) => windowRef.setTimeout(callback, delay),
          clearTimer: (timer) => windowRef.clearTimeout(timer),
        },
        navigation: {
          readerUrl: 'reader.html',
          buildReaderUrl: (itemId, base) => readerTarget.buildReaderUrl(itemId, base, data.get().bookshelfPage),
          // Reader is a separate document; the URL item id is its only route identity.
          navigate: (url) => {
            if (windowRef.location && typeof windowRef.location.assign === 'function') windowRef.location.assign(url);
            else windowRef.location.href = url;
          },
        },
      });
      const state = data.get;
      const setState = (next) => {
        const value = data.set(next);
        const page = next.bookshelfPage;
        if (canReadProtectedData() && Number.isSafeInteger(page) && page > 0) {
          try {
            const href = new URL(windowRef.location.href);
            if (!href.pathname.endsWith('/manga.html')) return value;
            const key = readerTarget.BOOKSHELF_PAGE_QUERY;
            if (page === 1) href.searchParams.delete(key);
            else href.searchParams.set(key, String(page));
            if (href.href !== windowRef.location.href) {
              windowRef.history.replaceState(windowRef.history.state, '', href.href);
            }
          } catch (_) { /* The shelf remains available even if history is unavailable. */ }
        }
        return value;
      };
      const renderList = () => runtime.renderSavedList();
      const title = (item) => item.title || item.url || '無題';
      const itemSubtext = (item) => {
        const urls = windowRef.MangaSourceType?.getSourceUrls(item) || [];
        return urls.length > 1 ? '登録URL ' + urls.length + '件' : urls[0] || item.url || '';
      };
      const readingRecordText = (item) => item.lastReadAt ? '既読' : '未読';
      const pageCount = (item) => Array.isArray(item.encryptedAssets?.pages)
        ? item.encryptedAssets.pages.length + 'ページ'
        : Array.isArray(item.pages) ? item.pages.length + 'ページ' : '';
      const visibleItems = () => {
        return state().savedItems.filter((item) =>
          !item.localSync && !item.encryptedAssets?.pages?.length &&
          (state().showPreviewWorks || !MangaListViewModel.isPreviewOnly(item))
        ).slice();
      };
      const appendFolderPreview = (cover, items, emptyIcon, emptyAlt, kindLabel) => {
        const preview = items.slice(0, 4); if (!preview.length) { const img = documentRef.createElement('img'); img.src = emptyIcon; img.alt = emptyAlt; cover.appendChild(img); return; }
        const box = documentRef.createElement('div'); box.className = 'folder-preview preview-count-' + preview.length;
        preview.forEach((item) => {
          const cell = documentRef.createElement('div');
          cell.className = 'folder-preview-cell';
          const img = documentRef.createElement('img');
          img.alt = title(item);
          img.fetchPriority = 'auto';
          cell.appendChild(img);
          const first = item.pageManifest?.version === 1 && item.pageManifest.pages?.[0]
            || item.pages?.[0] || '';
          if (item.encryptedAssets?.pages?.length || item.localSync) {
            img.addEventListener('load', () => { if (img.dataset) img.dataset.coverState = 'loaded'; });
            img.addEventListener('error', () => { if (img.dataset) img.dataset.coverState = 'failed'; });
            void host.loadLocalCover(item, img);
          } else host.setupFeedImage(img, windowRef.MangaSourceType?.getSourceCandidates(item)?.[0] || item.url, item.numberWidth, item.pagePattern, item.id, windowRef.MangaSourceType?.getSourceUrls(item)?.length > 1 ? '' : first);
          box.appendChild(cell);
        });
        cover.appendChild(box); const badge = documentRef.createElement('span'); badge.className = 'folder-kind-badge'; badge.textContent = kindLabel || 'フォルダ'; cover.appendChild(badge);
      };
      const makeHeartIcon = (active) => {
        // The previous icon was an <img> without a src, so every favorite
        // control rendered a broken image. Use a self-contained SVG with an
        // explicit filled/outline state and no extra asset request.
        const img = documentRef.createElement('img');
        const fill = active ? '#ff6b4a' : 'none';
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
          '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z" ' +
          'fill="' + fill + '" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        img.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
        img.alt = '';
        img.setAttribute('aria-hidden', 'true');
        img.width = 18;
        img.height = 18;
        return img;
      };
      const moveItemInList = (item, list, direction) => { const index = list.indexOf(item); const other = list[index + direction]; if (!other) return; const items = state().savedItems; const a = items.indexOf(item); const b = items.indexOf(other); if (a < 0 || b < 0) return; [items[a], items[b]] = [items[b], items[a]]; if (!host.persistAll()) { [items[a], items[b]] = [items[b], items[a]]; reportPersistenceError(); } renderList(); };
      const moveFolderInList = (folder, list, direction) => { const index = list.indexOf(folder); const other = list[index + direction]; if (!other) return; const folders = state().savedFolders; const a = folders.indexOf(folder); const b = folders.indexOf(other); if (a < 0 || b < 0) return; [folders[a], folders[b]] = [folders[b], folders[a]]; if (!host.persistFolders()) { [folders[a], folders[b]] = [folders[b], folders[a]]; reportPersistenceError(); } renderList(); };
      const updateBulkEditButton = () => {
        if (!elements) return;
        const current = state();
        elements.bulkEditBtn.textContent = current.bulkEditMode ? '選択完了 (' + current.bulkSelectedIds.size + ')' : '一括編集';
        elements.bulkEditBtn.classList.toggle('active', current.bulkEditMode);
        elements.undoBulkEditBtn.style.display = 'none';
      };
      const buildVirtualCard = (label, icon, items, update) => { const card = documentRef.createElement('div'); card.className = 'book-card folder-card'; const cover = documentRef.createElement('div'); cover.className = 'book-cover folder-cover'; appendFolderPreview(cover, items, icon, label, label); const text = documentRef.createElement('div'); text.className = 'book-title'; text.textContent = label; card.append(cover, text); card.addEventListener('click', () => { update(); renderList(); }); return card; };
      const buildFavoritesFolderCard = () => buildVirtualCard('お気に入り', iconFolder, visibleItems().filter((item) => item.favorite), () => setState({ currentFolderView: config.FAVORITES_FOLDER_ID, currentSeriesView: null, bookshelfPage: 1 }));
      const buildSeriesFolderCard = () => buildVirtualCard('シリーズ', iconBooks, visibleItems().filter((item) => item.series), () => setState({ currentFolderView: config.SERIES_FOLDER_ID, currentSeriesView: null, bookshelfPage: 1 }));
      const buildSeriesGroupCard = (group) => buildVirtualCard(group.name, iconBooks, group.items, () => setState({ currentFolderView: config.SERIES_FOLDER_ID, currentSeriesView: group.name, bookshelfPage: 1 }));
      const buildAuthorGroupCard = (group) => buildVirtualCard(group.name, iconFolder, group.items, () => setState({ currentAuthorView: group.name, bookshelfPage: 1 }));
      const buildSearchText = (item) => [title(item), item.author, item.series, ...(Array.isArray(item.tags) ? item.tags : []), ...(windowRef.MangaSourceType?.getSourceUrls(item) || [item.url])].filter(Boolean).join(' ');
      const reportDeletionError = (message) => {
        let notice = documentRef.getElementById('mangaDeletionError');
        if (!notice) {
          notice = documentRef.createElement('p'); notice.id = 'mangaDeletionError';
          notice.setAttribute('role', 'status'); notice.setAttribute('aria-live', 'polite');
          notice.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:1600;padding:12px 16px;border-radius:12px;background:#7b2d24;color:#fff;box-shadow:0 8px 24px #0005';
          documentRef.body.appendChild(notice);
        }
        notice.textContent = '削除を保全できませんでした。端末のデータは変更していません。' + (message ? ' ' + message : '');
        windowRef.clearTimeout(notice._hideTimer); notice._hideTimer = windowRef.setTimeout(() => notice.remove(), 10000);
      };
      const reportPersistenceError = () => {
        let notice = documentRef.getElementById('mangaPersistenceError');
        if (!notice) {
          notice = documentRef.createElement('p'); notice.id = 'mangaPersistenceError';
          notice.setAttribute('role', 'status'); notice.setAttribute('aria-live', 'polite');
          notice.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:1600;padding:12px 16px;border-radius:12px;background:#7b2d24;color:#fff;box-shadow:0 8px 24px #0005';
          documentRef.body.appendChild(notice);
        }
        notice.textContent = '変更を端末に保存できませんでした。未保存の変更を元に戻しました。ブラウザの保存領域を確認してください。';
        windowRef.clearTimeout(notice._hideTimer); notice._hideTimer = windowRef.setTimeout(() => notice.remove(), 10000);
      };
      const renderDashboard = (show) => {
        if (!elements || !elements.dashboard) return;
        elements.dashboard.hidden = !show;
        if (!show) { elements.dashboard.replaceChildren(); return; }
        elements.dashboard.replaceChildren();
        const recent = visibleItems().slice().sort((a, b) => (Number(b.addedAt) || 0) - (Number(a.addedAt) || 0)).slice(0, 4);
        if (!recent.length) return;
        const heading = documentRef.createElement('strong'); heading.textContent = '最近追加';
        const row = documentRef.createElement('div'); row.className = 'dashboard-row';
        recent.forEach((item) => { const button = documentRef.createElement('button'); button.type = 'button'; button.className = 'ctrlBtn'; button.textContent = title(item); button.addEventListener('click', () => host.navigateToReader(item)); row.appendChild(button); });
        elements.dashboard.append(heading, row);
      };
      const renderAuthorDashboard = (show) => { if (elements && elements.dashboard && !show) elements.dashboard.replaceChildren(); };
      const contextDeps = {
        // Rendering may temporarily clamp against an empty list (VPN check/hydration).
        // Only navigation changes the URL; keep the requested page for the next mount.
        getState: state, setState: data.set, getElements: () => elements, getDocument: () => documentRef, getConfig: () => config,
        getSavedVideos: () => state().savedVideos, clearLocalCoverObjectUrls: coverCache.clear,
        confirmAction: (message) => windowRef.confirm(message), setTimeout: windowRef.setTimeout.bind(windowRef),
        persistItems: host.persistItems, persistFolders: host.persistFolders, persistAuthorCards: host.persistAuthorCards, persistAll: host.persistAll, scheduleCloudSync: host.scheduleCloudSync,
        recordSyncDeletion: (paths, mutate) => {
          if (windowRef.TestCodeGuest?.isActive()) { mutate(); return Promise.resolve(); }
          if (!windowRef.MangaVault || typeof windowRef.MangaVault.recordSyncDeletion !== 'function') return Promise.reject(new Error('保管庫を開いてから削除してください。'));
          return windowRef.MangaVault.recordSyncDeletion(paths, mutate);
        },
        onDeletionError: reportDeletionError,
        onPersistenceError: reportPersistenceError,
        pointerPath: (collection, id) => windowRef.MangaVaultPayload.pointerPath(collection, id),
        openReader: (item) => host.navigateToReader(item), accessMedia: host.setupFeedImage,
        renderDashboard, renderAuthorDashboard,
        getVisibleItems: visibleItems, appendFolderPreview, createStaticCard: (input) => MangaListCardBoundary.createStaticCard(input), loadLocalCover: host.loadLocalCover, getCoverSourceCache: coverCache.getSourceCache, setupFeedImage: host.setupFeedImage,
        makeHeartIcon, moveItemInList, moveFolderInList, renderList,
        updateBulkEditButton, shelfVisibleItems: visibleItems, unreadOrderItems: () => visibleItems().filter((item) => !item.lastReadAt), itemDisplayTitle: title, itemSubtext, readingRecordText, itemPageCountText: pageCount,
        buildFavoritesFolderCard, buildSeriesFolderCard, buildSeriesGroupCard, buildAuthorGroupCard, buildSearchText,
        deriveViewModel: (input) => MangaListViewModel.derive(input), renderCards: (input) => MangaListRenderer.render(input), createDocumentFragment: () => documentRef.createDocumentFragment(),
      };
      const context = MangaListRuntimeContextFactory.create(contextDeps);
      runtime = MangaListRuntimeFactory.create(context);
      const synchronizeAuthors = (loaded) => {
        const existingCount = loaded.authorCards.length;
        const synced = windowRef.MangaImportAuthorSync.synchronize({
          savedItems: loaded.savedItems,
          authorCards: loaded.authorCards,
          createId: () => 'a-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
          now: () => Date.now(),
        });
        // Preserve the previous route's newest-first order for newly discovered authors.
        const added = synced.authorCards.slice(existingCount).reverse();
        loaded.authorCards = [...added, ...synced.authorCards.slice(0, existingCount)];
        Object.assign(state(), loaded);
        if (data.wasLegacyMigrated()) host.persistItems();
        if (synced.changed) host.persistAuthorCards();
        return loaded;
      };
      const eventBindings = () => {
        const cleanups = [];
        const bind = (node, type, handler) => { node.addEventListener(type, handler); cleanups.push(() => node.removeEventListener(type, handler)); };
        const bindFactory = (factory, deps, factoryElements) => {
          const cleanup = factory.create(deps).bind(factoryElements);
          cleanups.push(cleanup);
        };
        const rootElement = elements.savedListItems.closest('#mangaListSection');
        const search = rootElement.querySelector('#shelfSearchInput');
        const sort = rootElement.querySelector('#shelfSortSelect');
        const filter = rootElement.querySelector('#filterBtn');
        const previewToggle = rootElement.querySelector('#previewWorksToggleBtn');
        const apply = rootElement.querySelector('#applyFilterBtn');
        const clear = rootElement.querySelector('#clearFilterBtn');
        const newFolder = elements.listNewFolderBtn;
        const newFolderRow = elements.listNewFolderRow;
        const newFolderInput = rootElement.querySelector('#listNewFolderInput');
        const newFolderConfirm = rootElement.querySelector('#listNewFolderConfirmBtn');
        const editShelf = elements.editShelfBtn;
        const groupAuthor = elements.groupAuthorBtn;
        const history = elements.historyListBtn;
        const unread = elements.unreadListBtn;
        const back = elements.listBackBtn;
        const prev = elements.bookshelfPrevBtn;
        const next = elements.bookshelfNextBtn;
        bind(documentRef, 'manga-reader-vpn-status', (event) => {
          if (event?.detail?.status === 'allowed') void retryPendingCleanup();
        });
        const jsonButton = rootElement.querySelector('#jsonImportButton');
        const jsonFile = rootElement.querySelector('#jsonImportFile');
        const jsonCancel = rootElement.querySelector('#mangaJsonImportCancelButton');
        const jsonRegister = rootElement.querySelector('#mangaJsonImportRegisterButton');
        const jsonController = windowRef.MangaJsonImport.create({
          documentRef,
          getState: state,
          setState,
          authorSync: windowRef.MangaImportAuthorSync,
          persistItems: host.persistItems,
          persistAuthorCards: host.persistAuthorCards,
          render: renderList,
          createId: () => 'i-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10),
          now: () => Date.now(),
        });
        bind(jsonButton, 'click', () => {
          if (!canReadProtectedData()) return;
          jsonFile.click();
        });
        bind(jsonFile, 'change', async () => {
          const file = jsonFile.files?.[0];
          jsonFile.value = '';
          if (!file || !canReadProtectedData()) return;
          const startedAtLifecycle = lifecycle;
          jsonButton.disabled = true;
          try {
            if (file.size > windowRef.MangaJsonImport.MAX_BYTES) throw new Error('JSONファイルは4MB以下にしてください。');
            const items = windowRef.MangaJsonImport.parse(await file.text());
            if (!canReadProtectedData() || startedAtLifecycle !== lifecycle) return;
            jsonController.open(items);
          } catch (error) {
            if (startedAtLifecycle === lifecycle) windowRef.alert(error?.message || 'JSONを読み込めませんでした。');
          } finally {
            if (startedAtLifecycle === lifecycle) jsonButton.disabled = !canReadProtectedData();
          }
        });
        bind(jsonCancel, 'click', () => jsonController.close());
        bind(jsonRegister, 'click', () => {
          if (!canReadProtectedData()) return;
          jsonRegister.disabled = true;
          try { jsonController.register(); }
          finally { jsonRegister.disabled = !canReadProtectedData(); }
        });
        const spreadsheet = windowRef.MangaSpreadsheet.create({
          windowRef,
          documentRef,
          mountElement: rootElement,
          getState: state,
          setState,
          persistItems: host.persistItems,
          persistAuthorCards: host.persistAuthorCards,
          authorSync: windowRef.MangaImportAuthorSync,
          render: renderList,
          openReader: host.navigateToReader,
          canReadProtectedData,
        });
        cleanups.push(() => spreadsheet.destroy());
        const individualEditor = windowRef.MangaItemEditor.create({
          documentRef, windowRef,
          getState: state, setState,
          persistItems: host.persistItems,
          persistAuthorCards: host.persistAuthorCards,
          authorSync: windowRef.MangaImportAuthorSync,
          render: renderList,
          canReadProtectedData,
        });
        cleanups.push(() => individualEditor.destroy());
        const cardContextMenu = windowRef.MangaCardContextMenu.create({
          documentRef, windowRef, mountElement: rootElement,
          getItem: (id) => state().savedItems.find((item) => String(item.id) === String(id)),
          canReadProtectedData,
          onEdit: (item) => individualEditor.open(item.id),
          onSafeOpen: (item) => host.navigateToReader(item, { safeMode: true }),
        });
        cleanups.push(() => cardContextMenu.destroy());
        bindFactory(MangaListSearchEventsFactory, { onSearchChange: (value) => { setState({ shelfSearchQuery: value, bookshelfPage: 1 }); renderList(); } }, { searchInput: search });
        bind(documentRef, 'testcode-context-search-change', (event) => {
          if (event.detail?.page !== 'manga') return;
          const query = String(event.detail.query || '');
          search.value = query;
          setState({ shelfSearchQuery: query, bookshelfPage: 1 });
          renderList();
        });
        bindFactory(MangaListSortEventsFactory, { onSortChange: (value) => { setState({ shelfSort: value, bookshelfPage: 1 }); renderList(); } }, { sortSelect: sort });
        if (previewToggle) {
          const updatePreviewToggle = () => {
            const showing = !!state().showPreviewWorks;
            previewToggle.textContent = showing ? 'プレビュー作品を隠す' : 'プレビュー作品を表示';
            previewToggle.setAttribute('aria-pressed', String(showing));
            previewToggle.classList.toggle('active', showing);
          };
          updatePreviewToggle();
          bind(previewToggle, 'click', () => {
            const next = !state().showPreviewWorks;
            try { storage.setItem('mangaReaderShowPreviewWorks', String(next)); }
            catch (_) {
              windowRef.alert('プレビュー表示設定を保存できませんでした。ブラウザの保存容量を確認してください。');
              return;
            }
            setState({ showPreviewWorks: next, bookshelfPage: 1 });
            updatePreviewToggle();
            renderList();
          });
        }
        bindFactory(MangaListFilterEventsFactory, {
          onToggle: () => { rootElement.querySelector('#filterRow').style.display = ''; },
          onApply: () => { setState({ shelfFilters: { series: rootElement.querySelector('#filterSeriesInput').value, author: rootElement.querySelector('#filterAuthorInput').value, tags: rootElement.querySelector('#filterTagsInput').value, source: rootElement.querySelector('#filterSourceInput').value }, bookshelfPage: 1 }); renderList(); },
          onClear: () => { setState({ shelfFilters: { series: '', author: '', tags: '', source: '' }, bookshelfPage: 1 }); renderList(); },
        }, { filterButton: filter, applyButton: apply, clearButton: clear });
        bindFactory(MangaListFolderEventsFactory, {
          onCreateStart: () => { newFolderRow.style.display = 'flex'; if (newFolderInput) newFolderInput.focus(); },
          onCreateConfirm: () => {
            if (!canReadProtectedData()) return;
            const name = newFolderInput && newFolderInput.value.trim();
            if (!name) return;
            const folders = state().savedFolders.slice();
            folders.push({ id: 'f-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name });
            const previousFolders = state().savedFolders;
            setState({ savedFolders: folders });
            if (!host.persistFolders()) {
              setState({ savedFolders: previousFolders });
              windowRef.alert('フォルダーを端末に保存できませんでした。ブラウザの保存容量を確認してください。');
              renderList();
              return;
            }
            if (newFolderInput) newFolderInput.value = '';
            newFolderRow.style.display = 'none'; renderList();
          },
        }, { createButton: newFolder, confirmButton: newFolderConfirm });
        if (editShelf) bind(editShelf, 'click', () => { setState({ reorderMode: !state().reorderMode, bookshelfPage: 1 }); renderList(); });
        if (groupAuthor) bind(groupAuthor, 'click', () => { setState({ groupByAuthorEnabled: !state().groupByAuthorEnabled, bookshelfPage: 1 }); renderList(); });
        bindFactory(MangaListSmartListEventsFactory, {
          onHistory: () => { setState({ currentFolderView: config.HISTORY_FOLDER_ID, currentSeriesView: null, currentAuthorView: null, bookshelfPage: 1 }); renderList(); },
          onUnread: () => { setState({ currentFolderView: config.UNREAD_FOLDER_ID, currentSeriesView: null, currentAuthorView: null, bookshelfPage: 1 }); renderList(); },
        }, { historyButton: history, unreadButton: unread });
        bindFactory(MangaListPaginationEventsFactory, {
          onPageChange: (delta) => {
            if ((delta < 0 && prev.disabled) || (delta > 0 && next.disabled)) return;
            const previousPage = state().bookshelfPage;
            setState({ bookshelfPage: previousPage + delta });
            // Only pagination animates; ordinary list updates remain instant.
            // Do not snap the viewport back to the toolbar when the user
            // swipes sideways or uses the page buttons. Keep their vertical
            // scroll position; only the bookshelf page changes.
            runtime.renderSavedList(delta);
          },
          onSwipeMove: (dx) => runtime.previewPageSwipe(dx),
          onSwipeFinish: (direction) => runtime.finishPageSwipe(direction !== 0, (delta) => {
            if ((delta < 0 && prev.disabled) || (delta > 0 && next.disabled)) return;
            setState({ bookshelfPage: state().bookshelfPage + delta });
            // The two live pages already slid with the finger. Re-render
            // without starting a second, release-only animation.
            runtime.renderSavedList();
          })
        }, { prevButton: prev, nextButton: next, swipeSurface: elements.savedListItems });
        bindFactory(MangaListNavigationEventsFactory, { onBack: () => { setState({ currentFolderView: null, currentSeriesView: null, currentAuthorView: null, bookshelfPage: 1 }); renderList(); } }, { backButton: back });
        bindFactory(MangaListBulkEventsFactory, {
          onEdit: () => { setState({ bulkEditMode: !state().bulkEditMode, bookshelfPage: 1 }); updateBulkEditButton(); renderList(); },
          onUndo: () => {},
        }, { editButton: elements.bulkEditBtn, undoButton: elements.undoBulkEditBtn });
        return () => { while (cleanups.length) cleanups.pop()(); };
      };
      const entry = MangaListEntryFactory.create({
        mountFactory: MangaListMountFactory,
        mountDeps: { template: MangaListTemplate, resolver: MangaListDomResolver, elementsFactory: MangaListElementsFactory },
        stateRuntimeFactory: MangaListStateRuntimeFactory,
        renderRuntimeFactory: MangaListRenderRuntimeFactory,
        controllerFactory: MangaListControllerFactory,
        bootstrapFactory: MangaListBootstrapFactory,
        runtimeFactory: MangaListRuntimeFactory,
        contextFactory: MangaListRuntimeContextFactory,
        createContextDeps: ({ elements: mountedElements }) => { elements = mountedElements; return contextDeps; },
        createStateDeps: () => ({ load: data.load, migrate: (loaded) => Object.assign(state(), loaded), removeHistoryFolder: (loaded) => { loaded.savedFolders = loaded.savedFolders.filter((folder) => folder.id !== config.HISTORY_FOLDER_ID); return loaded; }, synchronizeAuthors }),
        createRenderDeps: () => ({ getState: state, getElements: () => elements, deriveViewModel: (value) => value, render: () => runtime.renderSavedList() }),
        createControllerDeps: ({ stateRuntime: entryStateRuntime, renderRuntime: entryRenderRuntime }) => ({ init: entryStateRuntime.initialize, render: entryRenderRuntime.render, open: () => entryRenderRuntime.render(), activate: () => {}, getElements: () => elements }),
        createEventBindings: eventBindings,
        createActivation: () => () => {},
      });
      const result = entry.start({ mountElement: input.mountElement });
      if (token !== lifecycle) {
        entry.cleanup();
        hashCoverPreview?.destroy();
        hashCoverPreview = null;
        return null;
      }
      const notice = documentRef.createElement('p');
      notice.className = 'vpnProtectedDataNotice';
      notice.setAttribute('aria-live', 'polite');
      notice.textContent = 'VPN接続を確認できるまで、同期データと追加・編集機能を停止しています。';
      notice.hidden = canReadProtectedData();
      result.root.insertBefore(notice, result.root.firstChild);
      result.root.dataset.protectedDataAccess = canReadProtectedData() ? 'allowed' : 'blocked';
      result.root.querySelectorAll('button, input, select, textarea, a[href*="reader.html"]').forEach((control) => {
        if ('disabled' in control) control.disabled = !canReadProtectedData();
        if (control.matches('a[href*="reader.html"]')) {
          if (canReadProtectedData()) {
            control.removeAttribute('aria-disabled');
            control.removeAttribute('tabindex');
          } else {
            control.setAttribute('aria-disabled', 'true');
            control.setAttribute('tabindex', '-1');
          }
        }
      });
      if (windowRef.MangaReaderMediaAccess && typeof windowRef.MangaReaderMediaAccess.syncUi === 'function') {
        windowRef.MangaReaderMediaAccess.syncUi();
      }
      elements = result.elements;
      activeEntry = entry;
      if (canReadProtectedData()) void retryPendingCleanup();
      return Object.freeze({ root: result.root, elements: result.elements, cleanup: entry.cleanup });
    }
    function cleanup() {
      lifecycle += 1;
      hashCoverPreview?.destroy();
      hashCoverPreview = null;
      if (encryptedCoverLoader) {
        encryptedCoverLoader.destroy();
        encryptedCoverLoader = null;
      }
      if (activeEntry) {
        activeEntry.cleanup();
        activeEntry = null;
      }
    }
    return Object.freeze({ start, cleanup });
  }

  root.MangaListRouteFactory = Object.freeze({ create: createRoute });
})(typeof self !== 'undefined' ? self : this);
