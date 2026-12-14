(() => {
  'use strict';
  const page = document.getElementById('videoPlayerPage');
  const playerParams = new URLSearchParams(location.search);
  const returnVideoId = playerParams.get('id') || '';
  const returnPageValue = playerParams.get('fromPage');
  const returnPage = returnPageValue == null ? null : Number(returnPageValue);
  const validReturnPage = Number.isSafeInteger(returnPage) && returnPage > 0 ? returnPage : null;
  const RETURN_INTENT_KEY = 'testcode.video.returnIntent';
  const RETURN_VIEW_KEY = 'testcode.video.listReturnContext';
  function isReturnVideoHidden() {
    if (!returnVideoId || !canReadProtectedData()) return false;
    try {
      const meta = JSON.parse(localStorage.getItem('mangaReaderVideoMeta') || '{}');
      const entry = meta && meta[returnVideoId];
      if (entry && Object.prototype.hasOwnProperty.call(entry, 'hidden')) return entry.hidden === true;
      const videos = JSON.parse(localStorage.getItem('mangaReaderVideos') || '[]');
      return Array.isArray(videos) && videos.some(video => String(video.id) === returnVideoId && video.hidden === true);
    } catch (_) { return false; }
  }
  function videoListReturnUrl(href = 'video.html') {
    const destination = new URL(href, location.href);
    if (isReturnVideoHidden()) {
      destination.searchParams.delete('returnVideo');
      destination.searchParams.delete('returnPage');
      return destination;
    }
    if (returnVideoId) destination.searchParams.set('returnVideo', returnVideoId);
    if (validReturnPage != null) destination.searchParams.set('returnPage', String(validReturnPage));
    return destination;
  }
  // The top title and the desktop/mobile "動画" navigation must behave alike.
  // Amend the destination before ordinary anchor navigation (including links
  // inserted after this script), and retain a same-tab fallback for SPA routing.
  document.addEventListener('click', (event) => {
    const link = event.target?.closest?.('a[href]');
    if (!link || link.hasAttribute('download') || link.target) return;
    let destination;
    try { destination = new URL(link.href, location.href); } catch (_) { return; }
    if (destination.origin !== location.origin || destination.pathname.split('/').pop() !== 'video.html') return;
    link.href = videoListReturnUrl(destination.href).href;
    if (isReturnVideoHidden()) {
      try { sessionStorage.removeItem(RETURN_INTENT_KEY); sessionStorage.removeItem(RETURN_VIEW_KEY); }
      catch (_) { /* No stale return context will be used when storage is unavailable. */ }
    } else if (returnVideoId) {
      try { sessionStorage.setItem(RETURN_INTENT_KEY, JSON.stringify({ id: returnVideoId, page: validReturnPage })); }
      catch (_) { /* The URL itself remains sufficient when storage is unavailable. */ }
    }
  }, true);
  const mediaAccess = window.MangaReaderMediaAccess;
  let initialized = false;
  const windowCleanups = [];
  let syncRunning = false;
  let syncRequestedWhileRunning = false;
  let syncStatusNode = null;
  function setSyncStatus(message, isError) {
    if (!syncStatusNode) return;
    syncStatusNode.textContent = message || '';
    syncStatusNode.dataset.error = isError ? '1' : '0';
    syncStatusNode.hidden = !message;
  }
  function canReadProtectedData() {
    return !!mediaAccess && typeof mediaAccess.canReadProtectedData === 'function' && mediaAccess.canReadProtectedData() === true;
  }
  function showProtectedDataGate() {
    if (!page) return;
    const section = document.createElement('section'); section.className = 'profileContent vpnRouteGate';
    const heading = document.createElement('h2'); heading.textContent = 'VPN接続が必要です';
    const message = document.createElement('p'); message.className = 'profileLead'; message.textContent = 'VPN接続を確認できるまで、動画情報を読み込みません。';
    const status = document.createElement('button'); status.type = 'button'; status.className = 'glassBtn vpnStatusButton'; status.dataset.vpnStatusButton = '1'; status.dataset.vpnRecheckButton = '1'; status.textContent = 'VPN接続を再確認';
    const diagnostics = document.createElement('button'); diagnostics.type = 'button'; diagnostics.className = 'glassBtn vpnDiagnosticsButton'; diagnostics.dataset.vpnDiagnosticsButton = '1'; diagnostics.textContent = 'VPN診断';
    section.append(heading, message, status, diagnostics); page.replaceChildren(section);
    if (mediaAccess && typeof mediaAccess.syncUi === 'function') mediaAccess.syncUi();
  }
  function disposePlayer() {
    while (windowCleanups.length) windowCleanups.pop()();
    if (window.MangaReaderVideoPlayerControls && typeof window.MangaReaderVideoPlayerControls.destroy === 'function') window.MangaReaderVideoPlayerControls.destroy();
    page.querySelectorAll('video').forEach((video) => { try { video.pause(); video.removeAttribute('src'); video.load(); } catch (_) {} });
    page.replaceChildren(); document.title = '動画'; initialized = false;
  }
  function handleAccessStatus() {
    if (canReadProtectedData()) {
      if (!initialized) initializePlayer();
      else resumePendingLocalSync();
      return;
    }
    if (initialized) disposePlayer();
    showProtectedDataGate();
  }
  function listenWindow(type, handler) {
    window.addEventListener(type, handler);
    windowCleanups.push(() => window.removeEventListener(type, handler));
  }
  function hasPendingLocalSync() {
    const vault = window.MangaVault;
    if (!vault || typeof vault.hasPendingLocalChanges !== 'function') return false;
    try { return vault.hasPendingLocalChanges() === true; } catch (_) { return false; }
  }
  async function resumePendingLocalSync() {
    if (window.TestCodeGuest?.isActive() || !hasPendingLocalSync()) return false;
    if (syncRunning) { syncRequestedWhileRunning = true; return false; }
    if (!canReadProtectedData()) { setSyncStatus('端末保存済み・クラウド未同期（VPN接続後に同期します）', true); return false; }
    const vault = window.MangaVault;
    if (!vault || typeof vault.saveLocalChanges !== 'function' || typeof vault.loadActive !== 'function' || !vault.loadActive()) {
      setSyncStatus('端末保存済み・クラウド未同期（保管庫を開くと同期します）', true); return false;
    }
    syncRunning = true;
    setSyncStatus('クラウド同期中…', false);
    try {
      let attempts = 0;
      do {
        await vault.saveLocalChanges();
        attempts += 1;
      } while (hasPendingLocalSync() && attempts < 3 && canReadProtectedData());
      const synced = !hasPendingLocalSync();
      setSyncStatus(synced ? '' : '端末保存済み・クラウド未同期（後で再試行します）', !synced);
      return synced;
    } catch (_) {
      setSyncStatus('端末保存済み・クラウド未同期（通信復旧後に再試行します）', true);
      return false;
    } finally {
      syncRunning = false;
      if (syncRequestedWhileRunning && hasPendingLocalSync() && canReadProtectedData()) {
        syncRequestedWhileRunning = false;
        resumePendingLocalSync();
      }
    }
  }
  document.addEventListener('manga-reader-vpn-status', handleAccessStatus);
  function initializePlayer() {
    if (initialized || !canReadProtectedData()) return;
    initialized = true;
  listenWindow('online', () => { resumePendingLocalSync(); });
  const id = new URLSearchParams(location.search).get('id') || '';
  const headerTitle = document.getElementById('shellTitle');
  if (headerTitle) {
    const link = document.createElement('a');
    const destination = videoListReturnUrl();
    link.href = destination.href;
    link.textContent = '動画';
    link.setAttribute('aria-label', '動画一覧へ戻る');
    link.style.color = 'inherit'; link.style.textDecoration = 'none';
    headerTitle.replaceChildren(link);
  }
  const VIDEO_KEY = 'mangaReaderVideos';
  const META_KEY = 'mangaReaderVideoMeta';
  const read = (key, fallback) => { try { const value = JSON.parse(localStorage.getItem(key) || 'null'); return value == null ? fallback : value; } catch (_) { return fallback; } };
  const baseVideos = read(VIDEO_KEY, []);
  const base = baseVideos.find((item) => String(item.id) === id);
  const allMeta = read(META_KEY, {});
  if (!base) { page.innerHTML = '<section class="profileContent"><h2>動画が見つかりません</h2></section>'; return; }

  const meta = allMeta[id] && typeof allMeta[id] === 'object' ? allMeta[id] : {};
  // The video card, detail page and controls are shared for raw MP4s and
  // published virtual edits. Only the decoding / seek implementation differs.
  const publishedEdit = meta.virtualPublishedEdit && typeof meta.virtualPublishedEdit === 'object'
    ? meta.virtualPublishedEdit : null;
  const videos = window.MangaReaderVideoData;
  const normalized = videos ? videos.normalizeVideo({ ...base, ...meta, id: base.id, a: base.a, b: base.b, addedAt: base.addedAt }) : { ...base, ...meta };
  const title = videos ? videos.displayTitle(normalized) : (normalized.title || '動画');
  const syncTabTitle = (nextTitle) => { document.title = window.TestCodeVideoPlaybackPrivacy?.getSettings()?.maskMetadata ? '動画' : (nextTitle || '動画'); };
  syncTabTitle(title);
  const tags = Array.isArray(normalized.tags) ? normalized.tags : [];
  const words = new Set(title.toLocaleLowerCase('ja').split(/[\s/・、,._-]+/).filter((word) => word.length >= 2));
  const related = baseVideos.filter((item) => String(item.id) !== id).map((item) => { const itemMeta = allMeta[item.id] || {}; const itemVideo = videos ? videos.normalizeVideo({ ...item, ...itemMeta, id: item.id, a: item.a, b: item.b, addedAt: item.addedAt }) : { ...item, ...itemMeta }; const itemTitle = videos ? videos.displayTitle(itemVideo) : (itemVideo.title || '動画'); const itemTags = Array.isArray(itemVideo.tags) ? itemVideo.tags : []; const sharedTags = itemTags.filter((tag) => tags.includes(tag)).length; const sharedWords = [...words].filter((word) => itemTitle.toLocaleLowerCase('ja').includes(word)).length; return { item, itemVideo, itemTitle, itemTags, score: sharedTags * 100 + sharedWords }; }).sort((a, b) => b.score - a.score).slice(0, 12);

  const heading = document.createElement('h2'); heading.className = 'videoPlayerTitle'; heading.textContent = title; heading.contentEditable = 'false'; heading.setAttribute('role', 'button'); heading.setAttribute('tabindex', '0'); heading.setAttribute('aria-label', 'タイトルをクリックして編集'); heading.title = 'クリックしてタイトルを編集';
  listenWindow('testcode-video-playback-privacy-change', () => syncTabTitle(heading.textContent));
  const info = document.createElement('div'); info.className = 'videoPlayerInfo';
  const category = document.createElement('span'); category.className = 'videoPlayerCategory'; category.textContent = [base.a, base.b].filter(Boolean).join(' / ') || '動画'; info.append(category);
  syncStatusNode = document.createElement('small'); syncStatusNode.className = 'videoPlayerSyncStatus'; syncStatusNode.setAttribute('role', 'status');
  const edit = document.createElement('a'); edit.className = 'videoPlayerEdit'; edit.textContent = '詳細を編集'; edit.href = 'video-edit.html?id=' + encodeURIComponent(id) + '&return=player';
  const actionBar = document.createElement('div'); actionBar.className = 'videoPlayerActionBar'; actionBar.setAttribute('aria-label', '動画の操作'); actionBar.append(edit);
  const tagLine = document.createElement('div'); tagLine.className = 'videoPlayerTags';
  const renderTags = (nextTags) => { tagLine.textContent = nextTags.map((tag) => '#' + tag).join(' '); tagLine.hidden = !nextTags.length; };
  renderTags(tags); info.append(tagLine, syncStatusNode);
  const saveMetaPatch = async (patch) => {
    const storage = window.MangaReaderStorage;
    const guest = window.TestCodeGuest?.isActive();
    const saved = await storage.withWriteLock(() => {
      if (!canReadProtectedData()) throw new Error('VPN接続を確認できるまで動画を編集できません。');
      const before = storage.snapshot([VIDEO_KEY, META_KEY]);
      const latest = JSON.parse(before.get(VIDEO_KEY) ?? '[]').find(video => String(video.id) === id);
      if (!latest) throw new Error('動画が削除されたか、見つかりません。');
      const nextMeta = JSON.parse(before.get(META_KEY) ?? '{}');
      if (!nextMeta || typeof nextMeta !== 'object' || Array.isArray(nextMeta)) throw new Error('動画メタデータを読み込めません。');
      const current = nextMeta[id] && typeof nextMeta[id] === 'object' ? nextMeta[id] : {};
      if (String(({ ...latest, ...current }).title ?? '').trim() !== savedTitle) throw new Error('別の画面で動画タイトルが更新されました。');
      nextMeta[id] = { ...current, ...patch, updatedAt: Date.now() };
      if (!guest && window.MangaVault?.markLocalChangesPending?.() !== true) {
        throw new Error('未同期状態を記録できませんでした。動画は変更していません。');
      }
      storage.writeBatch(before, [[META_KEY, nextMeta]]);
      savedTitle = nextMeta[id].title;
      Object.assign(allMeta, nextMeta);
      return nextMeta[id];
    });
    if (!guest && canReadProtectedData()) resumePendingLocalSync();
    return saved;
  };
  let savedTitle = String(normalized.title ?? '').trim();
  let titleComposing = false;
  let titleJustComposed = false;
  const beginTitleEdit = () => {
    if (!canReadProtectedData()) return;
    if (heading.contentEditable === 'true') return;
    heading.dataset.previousTitle = heading.textContent;
    heading.contentEditable = 'true'; heading.setAttribute('role', 'textbox'); heading.setAttribute('aria-label', '動画タイトル'); heading.setAttribute('aria-multiline', 'false'); heading.focus();
    const range = document.createRange(); range.selectNodeContents(heading); const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
  };
  const saveTitle = async () => {
    if (heading.contentEditable !== 'true') return;
    const previous = heading.dataset.previousTitle || title;
    const next = heading.textContent.replace(/[\r\n]+/g, ' ').trim();
    heading.contentEditable = 'false'; heading.removeAttribute('aria-multiline'); heading.setAttribute('role', 'button'); heading.setAttribute('aria-label', 'タイトルをクリックして編集');
    if (!next || next === previous) { heading.textContent = previous; return; }
    try {
      const saved = await saveMetaPatch({ title: next });
      if (!canReadProtectedData()) return;
      heading.textContent = saved.title; syncTabTitle(saved.title);
    } catch (error) {
      heading.textContent = previous;
      if (canReadProtectedData()) setSyncStatus(error.message || '動画タイトルを保存できませんでした。', true);
    }
  };
  heading.addEventListener('click', beginTitleEdit);
  heading.addEventListener('compositionstart', () => { titleComposing = true; titleJustComposed = false; });
  heading.addEventListener('compositionend', () => {
    titleComposing = false;
    // Some IMEs dispatch compositionend immediately before the confirming Enter.
    // Ignore that one keydown without closing the title editor.
    titleJustComposed = true;
    setTimeout(() => { titleJustComposed = false; }, 0);
  });
  heading.addEventListener('keydown', (event) => {
    if (heading.contentEditable !== 'true') { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); beginTitleEdit(); } return; }
    if (event.key === 'Enter') {
      if (event.isComposing || titleComposing || event.keyCode === 229) return;
      if (titleJustComposed) { event.preventDefault(); return; }
      event.preventDefault(); heading.blur();
    }
    if (event.key === 'Escape' && !event.isComposing && !titleComposing) { event.preventDefault(); heading.textContent = heading.dataset.previousTitle || title; heading.contentEditable = 'false'; heading.removeAttribute('aria-multiline'); heading.setAttribute('role', 'button'); heading.setAttribute('aria-label', 'タイトルをクリックして編集'); }
  });
  heading.addEventListener('blur', saveTitle);
  const frame = document.createElement('div'); frame.className = 'videoPlayerFrame'; frame.style.height = 'min(540px, calc(100svh - 150px))'; frame.style.minHeight = '240px';
  const sourceUrl = normalized.url || base.url || '';
  const linkHealth = window.MangaReaderVideoAvailability;
  const linkCheck = new AbortController();
  windowCleanups.push(() => linkCheck.abort());
  let linkChecked = false;
  async function checkOpenedLink() {
    const allowed = () => canReadProtectedData() && !linkCheck.signal.aborted;
    if (publishedEdit || !linkHealth || !allowed() || linkChecked) return;
    linkChecked = true;
    try {
      const result = await linkHealth.probe(sourceUrl, { signal: linkCheck.signal });
      if (result !== 'broken' || !allowed()) return;
      const moved = await linkHealth.fileBrokenLinks([{ id, url: sourceUrl, result }], { allowed });
      if (!allowed()) return;
      if (moved) {
        if (!window.TestCodeGuest?.isActive()) resumePendingLocalSync();
        const message = document.createElement('small');
        message.setAttribute('role', 'status');
        message.textContent = '「リンク切れ」フォルダに移動しました。';
        info.append(message);
      }
    } catch (error) {
      if (allowed()) setSyncStatus(error.message || 'リンク切れフォルダに保存できませんでした。', true);
    }
  }
  const MP4 = window.MangaReaderVideoVirtualEdit;
  if (MP4 && (MP4.isMp4Url(sourceUrl) || publishedEdit)) {
    const virtualEdit = document.createElement('a');
    virtualEdit.className = 'videoPlayerEdit';
    virtualEdit.textContent = '区間を編集・結合';
    virtualEdit.href = 'video-virtual-editor.html?'
      + (publishedEdit ? 'published=' : 'id=') + encodeURIComponent(id);
    actionBar.append(virtualEdit);
  }
  if (publishedEdit && publishedEdit.kind === 'overwrite') {
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.className = 'videoPlayerEdit';
    restore.textContent = '上書き前の動画に戻す';
    restore.addEventListener('click', async () => {
      if (!canReadProtectedData() || !confirm('この動画の上書き編集を解除して、上書き前の状態へ戻しますか？')) return;
      restore.disabled = true;
      try {
        await window.MangaReaderVideoVirtualPublish.createPublisher().restore(id);
        location.reload();
      } catch (error) {
        restore.disabled = false;
        setSyncStatus(error && error.message || '元動画への復元に失敗しました。', true);
      }
    });
    actionBar.append(restore);
  }
  const rotationTimeline = window.TestCodeVideoRotationTimeline;
  function installPlaybackRotation(video) {
    if (rotationTimeline && Array.isArray(normalized.rotationKeyframes) && normalized.rotationKeyframes.length) {
      return rotationTimeline.attach(frame, video, normalized.rotationKeyframes, normalized.rotate90Direction, window.MangaReaderVideoRotation);
    }
    return window.MangaReaderVideoRotation.install(frame, video, normalized.rotate90Direction, { expandFrame: true });
  }
  const tsSequence = window.TestCodeTsSequence?.parse(sourceUrl);
  const directVideo = /\.(?:mp4|webm|ogg|ogv|m4v|mov)(?:[?#].*)?$/i.test(sourceUrl); 
  if (publishedEdit || directVideo || tsSequence) {
    const video = document.createElement('video');
    video.controls = true; video.playsInline = true; video.preload = 'metadata';
    video.style.display = 'block'; video.style.width = '100%'; video.style.height = '100%';
    video.style.maxWidth = '100%'; video.style.maxHeight = '100%';
    video.style.objectFit = 'contain';
    frame.append(video);
    const startValue = new URLSearchParams(location.search).get('start');
    const startTime = startValue == null ? null : Number(startValue);
    if (publishedEdit) {
      try {
        const Publish = window.MangaReaderVideoVirtualPublish;
        const Adapter = window.MangaReaderVideoVirtualAdapter;
        if (!Publish || !Adapter) throw new Error('編集済み動画の再生コンポーネントを読み込めません。');
        const publication = Publish.createPublisher().inspect(id);
        const sources = baseVideos.map((entry) => {
          const m = allMeta[entry.id] && typeof allMeta[entry.id] === 'object' ? allMeta[entry.id] : {};
          const record = videos.normalizeVideo({ ...entry, ...m, id: entry.id,
            a: entry.a, b: entry.b, addedAt: entry.addedAt });
          return { id: String(entry.id), url: record.url, title: record.title || String(entry.id) };
        });
        const playback = Adapter.attach({ video, edit: publication.edit, sources });
        windowCleanups.push(() => playback.destroy());
        const feedback = document.createElement('p');
        feedback.className = 'videoPlayerVirtualStatus';
        feedback.setAttribute('role', 'status');
        feedback.setAttribute('aria-live', 'polite');
        frame.append(feedback);
        video.addEventListener('virtual-edit-state', (event) => {
          const snapshot = event.detail;
          feedback.textContent = snapshot.phase === 'error' ? snapshot.error
            : snapshot.phase === 'loading' || snapshot.phase === 'seeking' ? snapshot.message : '';
        });
        playback.currentTime = Number.isFinite(startTime) && startTime >= 0 ? startTime : 0;
        windowCleanups.push(installPlaybackRotation(video));
      } catch (error) {
        const feedback = document.createElement('p');
        feedback.className = 'videoPlayerVirtualStatus';
        feedback.setAttribute('role', 'alert');
        feedback.textContent = '編集版の再生に失敗しました：' + (error.message || '参照元MP4を確認してください。');
        frame.replaceChildren(feedback);
      }
    } else if (tsSequence) {
      const abortController = new AbortController();
      let active = true;
      let playbackCleanup = null;
      windowCleanups.push(() => {
        active = false;
        abortController.abort();
        if (playbackCleanup) playbackCleanup();
      });
      const feedback = document.createElement('p');
      feedback.className = 'videoPlayerVirtualStatus';
      feedback.setAttribute('role', 'status');
      feedback.setAttribute('aria-live', 'polite');
      feedback.textContent = 'TS動画の終端を確認しています…';
      frame.append(feedback);
      (async () => {
        try {
          if (!window.TestCodeTsSequence || !window.Hls) throw new Error('TS再生ライブラリを読み込めません。');
          const cleanup = await window.TestCodeTsSequence.attach(
            video, sourceUrl, window.Hls, { signal: abortController.signal });
          if (!active || !canReadProtectedData()) {
            cleanup();
            return;
          }
          playbackCleanup = cleanup;
          feedback.textContent = '';
          if (window.TestCodeVideoLoading) windowCleanups.push(window.TestCodeVideoLoading.attach(video, frame));
          if (Number.isFinite(startTime) && startTime >= 0) {
            video.addEventListener('loadedmetadata', () => { video.currentTime = startTime; }, { once: true });
          }
          windowCleanups.push(installPlaybackRotation(video));
        } catch (error) {
          if (!active || abortController.signal.aborted) return;
          feedback.setAttribute('role', 'alert');
          feedback.textContent = 'TS動画を再生できません：' + error.message;
          void checkOpenedLink();
        }
      })();
    } else {
      if (Number.isFinite(startTime) && startTime >= 0) {
        video.addEventListener('loadedmetadata', () => {
          if (canReadProtectedData()) video.currentTime = Math.min(startTime,
            Number.isFinite(video.duration) ? video.duration : startTime);
        }, { once: true });
      }
      // Native media events expose buffered playback time without fetching the
      // external URL ourselves or changing the existing streaming/seek behavior.
      if (window.TestCodeVideoLoading) {
        windowCleanups.push(window.TestCodeVideoLoading.attach(video, frame));
      }
      video.addEventListener('error', () => void checkOpenedLink(), { once: true });
      video.src = sourceUrl;
      const cleanupRotation = installPlaybackRotation(video);
      windowCleanups.push(cleanupRotation);
    }
  }
  else if (normalized.embedPage === true && sourceUrl && /^https?:\/\//i.test(sourceUrl) && videos?.classifyVideoUrl(sourceUrl).kind !== 'direct') {
    const iframe = document.createElement('iframe');
    iframe.src = sourceUrl;
    iframe.title = window.TestCodeVideoPlaybackPrivacy?.getSettings()?.maskMetadata ? '動画' : title;
    iframe.loading = 'eager';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-presentation allow-popups');
    iframe.allow = 'autoplay; fullscreen; picture-in-picture';
    iframe.allowFullscreen = true;
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.border = '0';
    frame.append(iframe);
    windowCleanups.push(() => { iframe.src = 'about:blank'; iframe.remove(); });
    const external = document.createElement('a');
    external.href = sourceUrl; external.target = '_blank'; external.rel = 'noopener noreferrer';
    external.textContent = '埋め込み表示できない場合は元ページを開く';
    external.className = 'videoPlayerEdit';
    actionBar.append(external);
  }
  else if (base.a && base.b && base.a !== 'url') { const iframe = document.createElement('iframe'); iframe.src = 'https://www.' + base.a + '.com/embed/' + base.b; iframe.title = window.TestCodeVideoPlaybackPrivacy?.getSettings()?.maskMetadata ? '動画' : title; listenWindow('testcode-video-playback-privacy-change', () => { iframe.title = window.TestCodeVideoPlaybackPrivacy?.getSettings()?.maskMetadata ? '動画' : title; }); iframe.allowFullscreen = true; frame.append(iframe); }
  else { const link = document.createElement('a'); link.className = 'glassBtn'; link.href = sourceUrl || '#'; link.target = '_blank'; link.rel = 'noopener'; link.textContent = '元ページを開く'; frame.append(link); }
  if (!publishedEdit && !directVideo && !tsSequence) void checkOpenedLink();

  const markerList = document.createElement('div'); markerList.className = 'videoPlayerMarkerList'; markerList.innerHTML = '<h3>登録した秒数</h3><div class="videoMarkerList"></div>';
  const markerItems = markerList.querySelector('.videoMarkerList');
  const markerStore = () => { try { const value = JSON.parse(localStorage.getItem('mangaReaderVideoMarkers') || '{}'); const source = value && Array.isArray(value[id]) ? value[id] : []; const normalize = window.MangaVaultPayload && window.MangaVaultPayload.normalizeVideoMarkers; return normalize ? (normalize({ [id]: source })[id] || []) : source.map((marker) => ({ seconds: Number(marker.seconds) || 0, icon: ['water', 'triangle', 'toilet', 'hand'].includes(marker.icon) ? marker.icon : 'triangle' })); } catch (_) { return []; } };
  const formatMarker = (seconds) => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
  const markerSvg = (icon) => ({ water: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C9.2 6 5 10.1 5 14a7 7 0 0 0 14 0c0-3.9-4.2-8-7-12Zm-3.5 12a3.5 3.5 0 0 0 3.5 3.5"/></svg>', triangle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 4 9 16H3L12 4Z"/></svg>', toilet: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h8v6H5zM4 9h14l-2 7a4 4 0 0 1-4 3h-2a5 5 0 0 1-5-4L4 9Zm9 10v2m4-2 2 2"/></svg>' , hand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.8 21c-1.2-1.7-2.5-3.7-3.4-5.4-.6-1.2-.2-2.2.7-2.6.9-.4 1.7 0 2.3.8l1.4 1.8V4.2a1.5 1.5 0 0 1 3 0v8.1c.2-1.1.8-1.6 1.6-1.6 1 0 1.5.6 1.5 1.6v1.1c.2-1.2.8-1.7 1.6-1.7 1 0 1.5.7 1.5 1.7v.7l.6-9.4a1.5 1.5 0 0 1 3 .2l-.5 11.4c-.2 3-2.1 4.7-4.8 4.7H5.8Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>' })[icon] || '';
  const markerNames = { water: '水しぶき', triangle: '上向き三角', toilet: 'トイレマーク', hand: '人差し指・小指・親指を伸ばした手' };
  const renderPageMarkers = () => { markerItems.replaceChildren(); markerStore().slice().sort((a, b) => a.seconds - b.seconds).forEach((marker) => { const button = document.createElement('button'); button.type = 'button'; button.className = 'videoPlayerMarkerButton'; button.setAttribute('aria-label', markerNames[marker.icon] + ' ' + formatMarker(Number(marker.seconds) || 0) + (marker.endSeconds != null ? '〜' + formatMarker(marker.endSeconds) : '') + 'へ移動'); button.innerHTML = markerSvg(marker.icon); button.addEventListener('click', () => { const media = frame.querySelector('video'); const target = media && (media.__virtualPlaybackAdapter || media); if (target) { target.currentTime = marker.seconds; target.play(); } }); markerItems.append(button); }); markerList.hidden = !markerItems.children.length; };
  renderPageMarkers();
  listenWindow('manga-video-markers-changed', renderPageMarkers);

  const relatedBox = document.createElement('aside'); relatedBox.className = 'videoRelated'; const relatedHeading = document.createElement('h3'); relatedHeading.textContent = '関連動画'; relatedBox.append(relatedHeading);
  const VideoCard = window.MangaReaderVideoCard;
  if (!VideoCard || typeof VideoCard.create !== 'function') throw new Error('video card component is unavailable');
  related.forEach(({ item, itemVideo, itemTitle, itemTags }) => {
    const relatedCard = VideoCard.create(itemVideo, {
      documentRef: document, layout: 'related', title: itemTitle, tags: itemTags.slice(0, 3),
      durationSeconds: itemVideo.durationSeconds,
      thumbnailRenderer: window.MangaReaderVideoThumbnailRenderer,
      thumbnailOptions: { serviceLabel: videos ? videos.deriveService(itemVideo.url, itemVideo.a) : itemVideo.a || 'VIDEO' },
      openHref: 'video-player.html?id=' + encodeURIComponent(item.id),
      editHref: 'video-edit.html?id=' + encodeURIComponent(item.id) + '&return=player',
    });
    relatedBox.append(relatedCard);
  });
  const description = document.createElement('details'); description.className = 'videoPlayerDescription';
  const descriptionSummary = document.createElement('summary'); descriptionSummary.textContent = normalized.memo ? '動画のメモ' : '動画情報';
  const descriptionText = document.createElement('p'); descriptionText.textContent = normalized.memo || [base.a, base.b].filter(Boolean).join(' / ') || '動画'; description.append(descriptionSummary, descriptionText);
  let customPropertyDetails = null;
  const propertyStore = window.MangaReaderVideoCustomPropertyStore;
  if (canReadProtectedData() && propertyStore) {
    const propertyState = propertyStore.read();
    const saved = propertyState.values[String(id)] || {};
    const visible = Object.values(propertyState.definitions.properties || {}).filter((property) => property && property.deleted !== true && property.hidden !== true && Object.prototype.hasOwnProperty.call(saved, property.id) && saved[property.id] !== null && saved[property.id] !== '').sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    if (visible.length) {
      customPropertyDetails = document.createElement('details'); customPropertyDetails.className = 'videoPlayerDescription videoPlayerCustomProperties';
      const summary = document.createElement('summary'); summary.textContent = 'プロパティ'; customPropertyDetails.append(summary);
      visible.forEach((property) => { const row = document.createElement('p'); const name = document.createElement('strong'); name.textContent = property.name + '：'; const value = document.createElement('span'); value.textContent = window.MangaReaderVideoCustomProperties.formatValue(property, saved[property.id], propertyState.definitions); row.append(name, value); customPropertyDetails.append(row); });
    }
  }
  const main = document.createElement('section'); main.className = 'videoPlayerMain'; main.append(frame, heading, info, actionBar, description); if (customPropertyDetails) main.append(customPropertyDetails); main.append(markerList); const layout = document.createElement('div'); layout.className = 'videoPlayerLayout'; layout.append(main, relatedBox); page.replaceChildren(layout);
  resumePendingLocalSync();
  }
  handleAccessStatus();
})();

