(function (root) {
  'use strict';
  const folderName = 'リンク切れ';
  const folderId = 'vf-broken-links';
  async function probe(value, { signal, timeoutMs = 15000, fetch = root.fetch?.bind(root) } = {}) {
    let url;
    try { url = new URL(value); } catch (_) { return 'unknown'; }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || !fetch ||
        signal?.aborted || root.navigator?.onLine === false) return 'unknown';
    url.hash = '';
    const controller = new AbortController();
    let timer, cancel;
    const deadline = new Promise(resolve => {
      cancel = () => { resolve('unknown'); controller.abort(); };
      timer = setTimeout(cancel, timeoutMs);
      signal?.addEventListener('abort', cancel, { once: true });
    });
    try {
      const request = Promise.resolve().then(() => fetch(url.href, {
        method: 'GET', headers: { Range: 'bytes=0-0' }, credentials: 'omit',
        redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer', signal: controller.signal,
      })).then(response => {
        response.body?.cancel().catch(() => {});
        if (controller.signal.aborted || response.redirected) return 'unknown';
        if (response.status === 404 || response.status === 410) return 'broken';
        const type = response.headers?.get('content-type') || '';
        return response.ok && /^(video\/|audio\/|application\/(?:octet-stream|vnd\.apple\.mpegurl|x-mpegurl)\b)/i.test(type)
          ? 'reachable' : 'unknown';
      }).catch(() => 'unknown');
      return await Promise.race([request, deadline]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }

  function probeNative(url, { signal, documentRef = root.document, nativeTimeoutMs = 10000 } = {}) {
    if (!documentRef || signal?.aborted) return Promise.resolve('unknown');
    return new Promise(resolve => {
      let media, timer, finished = false;
      const finish = (result = 'unknown') => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        if (media) {
          media.onloadedmetadata = media.onerror = null;
          media.removeAttribute('src');
          try { media.load(); } catch (_) {}
        }
        resolve(result);
      };
      const cancel = () => finish();
      try {
        media = documentRef.createElement('video');
        media.preload = 'metadata';
        media.muted = true;
        media.playsInline = true;
        // Like the player, do not request CORS access or inspect media bytes.
        media.onloadedmetadata = () => finish(media.videoWidth > 0 ? 'reachable' : 'unknown');
        media.onerror = cancel;
        signal?.addEventListener('abort', cancel, { once: true });
        timer = setTimeout(cancel, nativeTimeoutMs);
        media.src = url;
        media.load();
      } catch (_) { finish(); }
    });
  }

  async function checkLink(value, options = {}) {
    let url;
    try { url = new URL(value); } catch (_) { return 'unknown'; }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password ||
        options.signal?.aborted || root.navigator?.onLine === false) return 'unknown';
    if (!/\.(mp4|webm|ogg|ogv|m4v|mov)$/i.test(url.pathname)) return probe(value, options);
    const controller = new AbortController();
    const cancel = () => controller.abort();
    options.signal?.addEventListener('abort', cancel, { once: true });
    try {
      const args = { ...options, signal: controller.signal };
      const requests = [probeNative(value, args), probe(value, args)];
      // Finish immediately on affirmative evidence. The media check can succeed
      // even after fetch fails, or contradict a cookie-less 404.
      const success = Promise.race(requests.map(p => p.then(result =>
        result === 'reachable' ? result : new Promise(() => {}))));
      const result = await Promise.race([success, Promise.all(requests).then(results =>
        results.includes('broken') ? 'broken' : 'unknown')]);
      return options.signal?.aborted ? 'unknown' : result;
    } finally {
      options.signal?.removeEventListener('abort', cancel);
      cancel();
    }
  }

  async function scan(videos, { signal, check = checkLink, onProgress = () => {} } = {}) {
    const groups = new Map();
    for (const { id, url } of videos) {
      if (!groups.has(url)) groups.set(url, []);
      groups.get(url).push(id);
    }
    const queue = Array.from(groups);
    const results = new Map();
    let cursor = 0, processed = 0;
    async function worker() {
      while (!signal?.aborted && cursor < queue.length) {
        const [url, ids] = queue[cursor++];
        const result = await check(url, { signal });
        if (signal?.aborted) return;
        results.set(url, result);
        processed += ids.length;
        onProgress(processed, videos.length);
      }
    }
    await Promise.all([worker(), worker()]);
    return signal?.aborted ? [] : videos.map(({id,url}) => ({ id, url, result: results.get(url) }));
  }

  function moveToBrokenFolder({ videos, folders, meta, evidence, now = Date.now() }) {
    const current = new Map(videos.map(v => [String(v.id), v]));
    const candidates = new Set();
    for (const { id, url, result } of evidence) {
      const video = current.get(String(id));
      if (result === 'broken' && video?.url === url && !meta[id]?.virtualPublishedEdit) candidates.add(String(id));
    }
    if (!candidates.size) return { folders, meta, moved: 0 };
    let folder = folders.find(f => f.name === folderName);
    if (!folder) {
      let id = folderId, suffix = 1;
      while (folders.some(f => f.id === id)) id = folderId + '-' + suffix++;
      folder = { id, name: folderName, createdAt: now };
      folders = [...folders, folder];
    }
    meta = { ...meta };
    let moved = 0;
    for (const id of candidates) {
      if (meta[id]?.folderId === folder.id) continue;
      meta[id] = { ...meta[id], folderId: folder.id, updatedAt: now };
      moved++;
    }
    return { folders, meta, moved };
  }

  async function fileBrokenLinks(evidence, { allowed }) {
    if (!allowed() || !evidence.some(item => item.result === 'broken')) return 0;
    const storage = root.MangaReaderStorage;
    const data = root.MangaReaderVideoData;
    const keys = ['mangaReaderVideos', 'mangaReaderVideoFolders', 'mangaReaderVideoMeta'];
    return storage.withWriteLock(() => {
      if (!allowed()) return 0;
      const before = storage.snapshot(keys);
      const folders = data.normalizeFolders(JSON.parse(before.get(keys[1]) ?? '[]'));
      const meta = JSON.parse(before.get(keys[2]) ?? '{}');
      if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new Error('動画情報を読み込めませんでした。');
      const videos = JSON.parse(before.get(keys[0]) ?? '[]').map(base => data.normalizeVideo({
        ...base, ...meta[base.id], id: base.id, a: base.a, b: base.b, addedAt: base.addedAt,
      }));
      const next = moveToBrokenFolder({ videos, folders, meta, evidence });
      if (!next.moved) return 0;
      if (!root.TestCodeGuest?.isActive() && root.MangaVault?.markLocalChangesPending?.() !== true) {
        throw new Error('未同期状態を記録できなかったため、動画は移動していません。');
      }
      storage.writeBatch(before, [[keys[1], next.folders], [keys[2], next.meta]]);
      return next.moved;
    });
  }

  const api = Object.freeze({ probe, checkLink, scan, moveToBrokenFolder, fileBrokenLinks });
  root.MangaReaderVideoAvailability = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
