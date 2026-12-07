(function (root) {
  'use strict';
  // Read only media metadata. A cached image, pixel/CORS denial, network
  // interruption, or timeout alone is not a verdict about the video.
  function create(options = {}) {
    const doc = options.documentRef || root.document;
    const setTimer = options.setTimeout || root.setTimeout.bind(root);
    const clearTimer = options.clearTimeout || root.clearTimeout.bind(root);
    const fetcher = options.fetch || root.fetch?.bind(root);
    const timeoutMs = options.timeoutMs || 10000;
    const concurrency = Math.max(1, options.concurrency || 2);
    const allowed = options.allowed || (() => true);
    const onChange = options.onChange || (() => {});
    const settled = new Map();
    const active = new Map();
    let wanted = new Set();

    function pump() {
      if (!allowed()) return;
      for (const url of wanted) {
        if (active.size >= concurrency) break;
        if (active.has(url) || settled.has(url)) continue;
        start(url);
      }
    }

    function start(url) {
      let media, controller, timer;
      let ended = false;
      const finish = (result) => {
        if (ended) return;
        ended = true;
        active.delete(url);
        clearTimer(timer);
        controller?.abort();
        if (media) {
          media.onloadedmetadata = null;
          media.onerror = null;
          media.removeAttribute('src');
          try { media.load(); } catch (_) {}
        }
        if (result && allowed() && wanted.has(url)) {
          settled.set(url, result);
          // Limit session-only memory for very large libraries.
          if (settled.size > 1600) settled.delete(settled.keys().next().value);
          onChange(result);
        }
        pump();
      };
      active.set(url, () => finish(null));
      timer = setTimer(() => finish('unknown'), timeoutMs);
      if (/\/\d+\.ts(?:[?#]|$)/i.test(url)) {
        // These use the app's HLS TS-sequence player, not native video src.
        // A HEAD rejection/CORS failure is inconclusive; 404/410 is definitive.
        if (!fetcher || typeof root.AbortController !== 'function') { finish('unknown'); return; }
        controller = new root.AbortController();
        const segment = new URL(url); segment.hash = '';
        Promise.resolve().then(() => fetcher(segment.href, { method: 'HEAD', cache: 'no-store', signal: controller.signal })).then(response => {
          const type = response.headers?.get('content-type') || '';
          if (response.status === 404 || response.status === 410 ||
            (response.ok && /^(?:text\/html|application\/json)\b/i.test(type))) finish('unavailable');
          else finish(response.ok ? 'available' : 'unknown');
        }, () => finish('unknown'));
        return;
      }
      try {
        media = doc.createElement('video');
        media.preload = 'metadata';
        media.muted = true;
        media.playsInline = true;
        // Deliberately do not set crossOrigin or seek/capture a thumbnail.
        media.onloadedmetadata = () => finish(media.videoWidth > 0 ? 'available' : 'unknown');
        media.onerror = () => {
          const code = media.error?.code;
          finish(root.navigator?.onLine !== false && (code === 3 || code === 4) ? 'unavailable' : 'unknown');
        };
        media.src = url;
        media.load();
      } catch (_) { finish('unknown'); }
    }

    function review(urls) {
      wanted = new Set(allowed() ? urls.filter(url => /^https?:\/\//i.test(url)) : []);
      for (const [url, cancel] of active) if (!wanted.has(url)) cancel();
      pump();
    }

    function reset() {
      wanted = new Set();
      active.forEach(cancel => cancel());
      settled.clear();
    }
    return { review, reset, status: url => settled.get(url), pending: () => active.size };
  }

  const api = Object.freeze({ create });
  root.MangaReaderVideoAvailability = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
