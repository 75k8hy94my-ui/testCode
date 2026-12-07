(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MangaReaderVideoData = api;
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const WATCH_STATUSES = new Set(['', 'later', 'watching', 'watched']);
  const asText = (value) => String(value == null ? '' : value).trim();
  const asTime = (value, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  function normalizeCounterMap(value) {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const result = {};
    Object.entries(source).forEach(([client, raw]) => {
      const count = Number(raw);
      if (/^[A-Za-z0-9_-]{1,128}$/.test(client) && Number.isSafeInteger(count) && count >= 0) result[client] = count;
    });
    return result;
  }
  const sumCounters = (counters) => Object.values(counters).reduce((sum, count) => Math.min(Number.MAX_SAFE_INTEGER, sum + count), 0);
  function normalizeShorts(value) {
    const x = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const playCountByClient = normalizeCounterMap(x.playCountByClient);
    const earlySwipeCountByClient = normalizeCounterMap(x.earlySwipeCountByClient);
    const rawPlayCount = Math.max(0, Math.trunc(asTime(x.playCount, 0)));
    const rawEarlySwipeCount = Math.max(0, Math.trunc(asTime(x.earlySwipeCount, 0)));
    const playCountBase = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.trunc(asTime(x.playCountBase, Math.max(0, rawPlayCount - sumCounters(playCountByClient)))), rawPlayCount - sumCounters(playCountByClient)));
    const earlySwipeCountBase = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.trunc(asTime(x.earlySwipeCountBase, Math.max(0, rawEarlySwipeCount - sumCounters(earlySwipeCountByClient)))), rawEarlySwipeCount - sumCounters(earlySwipeCountByClient)));
    return {
      liked: x.liked === true,
      playCount: Math.min(Number.MAX_SAFE_INTEGER, playCountBase + sumCounters(playCountByClient)),
      earlySwipeCount: Math.min(Number.MAX_SAFE_INTEGER, earlySwipeCountBase + sumCounters(earlySwipeCountByClient)),
      updatedAt: asTime(x.updatedAt, 0),
      playCountBase,
      earlySwipeCountBase,
      playCountByClient,
      earlySwipeCountByClient,
    };
  }

  function parseMediaTime(value) {
    const raw = asText(value);
    if (!raw) return null;
    if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
    const parts = raw.split(':');
    if (parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d+$/.test(part))) return null;
    const nums = parts.map(Number);
    if (parts.length === 2) {
      if (nums[1] >= 60) return null;
      return nums[0] * 60 + nums[1];
    }
    if (nums[1] >= 60 || nums[2] >= 60) return null;
    return nums[0] * 3600 + nums[1] * 60 + nums[2];
  }

  function formatMediaTime(value) {
    const total = Math.max(0, Math.floor(asTime(value, 0)));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    if (hours) return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  const VIRTUAL_EDIT_PROJECTS_KEY = '__testCodeVirtualMp4ProjectsV1__';
  function mergeVideoMetaPreservingThumbnailTime(existingValue, incomingValue) {
    const existing = existingValue && typeof existingValue === 'object' && !Array.isArray(existingValue) ? existingValue : {};
    const incoming = incomingValue && typeof incomingValue === 'object' && !Array.isArray(incomingValue) ? incomingValue : {};
    const merged = {};
    Object.entries(incoming).forEach(([id, raw]) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        merged[id] = raw;
        return;
      }
      const next = { ...raw };
      const previous = existing[id] && typeof existing[id] === 'object' && !Array.isArray(existing[id]) ? existing[id] : null;
      const preservedFields = ['autoTitle', 'thumbnailTimeSeconds', 'rotate90', 'rotate90Direction', 'rotationKeyframes', 'durationSeconds', 'videoWidth', 'videoHeight', 'shortsMediaInfoUrlKey', 'virtualPublishedEdit', 'virtualPublishedPrevious'];
      preservedFields.forEach((field) => {
        if (!Object.prototype.hasOwnProperty.call(next, field) && previous && Object.prototype.hasOwnProperty.call(previous, field)) {
          next[field] = previous[field];
        }
      });
      const incomingShorts = next.shorts && typeof next.shorts === 'object' && !Array.isArray(next.shorts) ? next.shorts : null;
      const previousShorts = previous && previous.shorts && typeof previous.shorts === 'object' && !Array.isArray(previous.shorts) ? previous.shorts : null;
      if (incomingShorts && previousShorts) {
        const nextShorts = normalizeShorts(incomingShorts);
        const oldShorts = normalizeShorts(previousShorts);
        const incomingTime = nextShorts.updatedAt;
        const previousTime = oldShorts.updatedAt;
        const mergeCounters = (left, right) => {
          const mergedCounters = { ...left };
          Object.entries(right).forEach(([client, count]) => { mergedCounters[client] = Math.max(mergedCounters[client] || 0, count); });
          return mergedCounters;
        };
        const playCountByClient = mergeCounters(oldShorts.playCountByClient, nextShorts.playCountByClient);
        const earlySwipeCountByClient = mergeCounters(oldShorts.earlySwipeCountByClient, nextShorts.earlySwipeCountByClient);
        const playCountBase = Math.max(oldShorts.playCountBase, nextShorts.playCountBase);
        const earlySwipeCountBase = Math.max(oldShorts.earlySwipeCountBase, nextShorts.earlySwipeCountBase);
        next.shorts = {
          liked: incomingTime >= previousTime ? incomingShorts.liked === true : previousShorts.liked === true,
          playCount: Math.min(Number.MAX_SAFE_INTEGER, playCountBase + sumCounters(playCountByClient)),
          earlySwipeCount: Math.min(Number.MAX_SAFE_INTEGER, earlySwipeCountBase + sumCounters(earlySwipeCountByClient)),
          updatedAt: Math.max(incomingTime, previousTime),
          playCountBase,
          earlySwipeCountBase,
          playCountByClient,
          earlySwipeCountByClient,
        };
      } else if (!incomingShorts && previousShorts) {
        next.shorts = normalizeShorts(previousShorts);
      } else if (incomingShorts) {
        next.shorts = normalizeShorts(incomingShorts);
      }
      merged[id] = next;
    });
    // Video list and editor pages may write metadata based on an older snapshot.
    // Keep the newest virtual-project registry while preserving ordinary delete
    // semantics for individual video metadata entries.
    const previousProjects = existing[VIRTUAL_EDIT_PROJECTS_KEY];
    const incomingProjects = merged[VIRTUAL_EDIT_PROJECTS_KEY];
    const revision = (value) => value && value.schemaVersion === 1
      && Number.isSafeInteger(value.revision) && value.revision >= 0 ? value.revision : -1;
    if (revision(previousProjects) >= 0 && revision(previousProjects) > revision(incomingProjects)) {
      merged[VIRTUAL_EDIT_PROJECTS_KEY] = previousProjects;
    }
    return merged;
  }

  function parseTags(value) {
    const source = Array.isArray(value) ? value : asText(value).split(/[,、]/);
    const seen = new Set();
    const result = [];
    source.forEach((raw) => {
      const tag = asText(raw);
      const key = tag.toLocaleLowerCase('ja');
      if (!tag || seen.has(key)) return;
      seen.add(key);
      result.push(tag);
    });
    return result;
  }

  function legacyUrl(a, b) {
    const service = asText(a);
    const id = asText(b);
    return service && id ? `https://www.${service}.com/v/${encodeURIComponent(id)}` : '';
  }

  function parseLegacyUrl(value) {
    const url = asText(value);
    try {
      const parsed = new URL(url);
      if (!/^https?:$/.test(parsed.protocol)) return null;
      const hostParts = parsed.hostname.split('.');
      if (hostParts[0] === 'www') hostParts.shift();
      const a = asText(hostParts[0]);
      const match = parsed.pathname.match(/\/v\/(\d+)(?:\/|$)/);
      const b = match ? asText(match[1]) : '';
      if (!a || !/^[a-zA-Z0-9]+$/.test(a) || !b) return null;
      return { a, b };
    } catch (_) {
      return null;
    }
  }

  function isDirectVideoUrl(value) {
    const url = asText(value);
    try {
      const parsed = new URL(url);
      if (!/^https?:$/.test(parsed.protocol)) return false;
      return /\.(?:mp4|webm|ogg|ogv|m4v|mov)$/i.test(parsed.pathname) || (/\/\d+\.ts$/i.test(parsed.pathname) && (!parsed.hash || /^#ts=\d+-\d+(?:&seconds=\d+(?:\.\d+)?)?$/.test(parsed.hash) || /^#seconds=\d+(?:\.\d+)?$/.test(parsed.hash)));
    } catch (_) {
      return false;
    }
  }

  function classifyVideoUrl(value) {
    const url = asText(value);
    try {
      const parsed = new URL(url);
      if (!/^https?:$/.test(parsed.protocol)) return { kind: 'invalid', url, a: '', b: '' };
    } catch (_) {
      return { kind: 'invalid', url, a: '', b: '' };
    }
    if (isDirectVideoUrl(url)) return { kind: 'direct', url, a: '', b: '' };
    const legacy = parseLegacyUrl(url);
    if (legacy) return { kind: 'legacy', url, a: legacy.a, b: legacy.b };
    return { kind: 'link', url, a: '', b: '' };
  }

  // Older records do not store a kind. Determine it from the current URL every
  // time so edits, imported records and existing Vault data stay compatible.
  // Published virtual edits use an internal playback page, not an external bookmark.
  function videoEntryKind(video, meta) {
    if (meta && meta.virtualPublishedEdit) return 'direct';
    const record = video && typeof video === 'object' ? video : {};
    const kind = classifyVideoUrl(asText(record.url) || legacyUrl(record.a, record.b)).kind;
    return kind === 'link' || kind === 'legacy' ? 'bookmark' : 'direct';
  }

  function stableUrlToken(value) {
    const url = asText(value);
    let hash = 2166136261;
    for (let i = 0; i < url.length; i += 1) {
      hash ^= url.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return String(hash >>> 0 || 1) + String(url.length).padStart(6, '0');
  }

  function storageFieldsForVideoUrl(value) {
    const classified = classifyVideoUrl(value);
    if (classified.kind === 'invalid') return null;
    if (classified.kind === 'legacy') return { a: classified.a, b: classified.b };
    return { a: 'url', b: stableUrlToken(classified.url) };
  }

  function videoUrlIdentity(value) {
    try {
      const url = new URL(String(value || ''));
      if (!/^https?:$/.test(url.protocol)) return String(value || '').trim();
      // Direct media links often vary only by signed URL or start-time query parameters.
      if (/\.(?:mp4|webm|ogg|ogv|m4v|mov)$/i.test(url.pathname)) return url.origin + url.pathname;
      for (const key of ['st', 'start', 't', 'utm_source', 'utm_medium', 'utm_campaign']) url.searchParams.delete(key);
      url.hash = '';
      return url.origin + url.pathname + url.search;
    } catch (_) { return String(value || '').trim(); }
  }
  function findDuplicateVideoUrls(videos, meta) {
    const groups = new Map();
    videos.forEach((video, index) => {
      // Published editions have independent IDs even if they play the same MP4
      // bytes. URL-based duplicate consolidation must never merge them.
      if (video.virtualEdition === true || (meta[String(video.id)]?.virtualPublishedEdit)) return;
      const key = videoUrlIdentity(video.url);
      if (!key) return;
      const group = groups.get(key) || [];
      group.push({ video, index });
      groups.set(key, group);
    });
    return [...groups.values()].filter(group => group.length > 1);
  }

  function planVideoUrlConsolidation({ videos, duplicates, meta, markers, properties, now = Date.now }) {
    const nextMeta = { ...meta }, nextMarkers = { ...markers }, nextProperties = { ...properties };
    const removed = new Set();
    const nextVideos = videos.slice();
    for (const group of duplicates) {
      // The most recently added entry supplies the default playback URL.
      const newest = group.slice().sort((a, b) =>
        (Number(b.video.addedAt) || 0) - (Number(a.video.addedAt) || 0) || b.index - a.index)[0];
      const keeper = { ...nextVideos[newest.index] };
      nextVideos[newest.index] = keeper;
      const keeperId = String(keeper.id);
      const all = group.slice().sort((a, b) =>
        (Number(a.video.addedAt) || 0) - (Number(b.video.addedAt) || 0) || a.index - b.index);
      keeper.alternateUrls = [...new Set(all.flatMap(entry =>
        [entry.video.url, ...(Array.isArray(entry.video.alternateUrls) ? entry.video.alternateUrls : [])]))]
        .filter(url => url && url !== keeper.url);
      let combined = { ...(nextMeta[keeperId] || {}) };
      let mergedMarkers = Array.isArray(nextMarkers[keeperId]) ? [...nextMarkers[keeperId]] : [];
      let mergedProps = { ...(nextProperties[keeperId] || {}) };
      for (const entry of all) {
        const item = entry.video;
        if (String(item.id) === keeperId) continue;
        const oldId = String(item.id);
        const old = nextMeta[oldId] || {};
        // Preserve the keeper's existing values, filling blank fields from removed entries.
        for (const [key, value] of Object.entries(old)) {
          if ((combined[key] == null || combined[key] === '' || (Array.isArray(combined[key]) && !combined[key].length))
            && value != null && value !== '') combined[key] = value;
        }
        combined.tags = [...new Set([...(Array.isArray(combined.tags) ? combined.tags : []), ...(Array.isArray(old.tags) ? old.tags : [])])];
        combined.favorite = combined.favorite === true || old.favorite === true;
        combined.openCount = (Number(combined.openCount) || 0) + (Number(old.openCount) || 0);
        combined.lastOpenedAt = Math.max(Number(combined.lastOpenedAt) || 0, Number(old.lastOpenedAt) || 0);
        combined.progressSeconds = Math.max(Number(combined.progressSeconds) || 0, Number(old.progressSeconds) || 0);
        if (Array.isArray(nextMarkers[oldId])) mergedMarkers.push(...nextMarkers[oldId]);
        for (const [key, value] of Object.entries(nextProperties[oldId] || {})) {
          if (mergedProps[key] == null || mergedProps[key] === '') mergedProps[key] = value;
        }
        delete nextMeta[oldId]; delete nextMarkers[oldId]; delete nextProperties[oldId];
        removed.add(oldId);
      }
      combined.updatedAt = now();
      nextMeta[keeperId] = combined;
      nextMarkers[keeperId] = mergedMarkers.filter((marker, index, list) =>
        list.findIndex(m => (m.id && marker.id ? m.id === marker.id : JSON.stringify(m) === JSON.stringify(marker))) === index);
      nextProperties[keeperId] = mergedProps;
    }
    return { videos: nextVideos.filter(item => !removed.has(String(item.id))),
      meta: nextMeta, markers: nextMarkers, properties: nextProperties, removedIds: [...removed] };
  }

  function alternateUrls(value) {
    const x = value && typeof value === 'object' ? value : {};
    const primary = String(x.url || '').trim();
    const input = Array.isArray(x.alternateUrls) ? x.alternateUrls : [];
    return [...new Set(input.filter(url => typeof url === 'string').map(url => url.trim()).filter(url => url && url !== primary))];
  }
  function promoteVideoUrl(video, url) {
    const normalized = normalizeVideo(video);
    const next = String(url || '').trim();
    const variants = [...new Set([normalized.url, ...normalized.alternateUrls].filter(Boolean))].filter(item => item !== next);
    const fields = storageFieldsForVideoUrl(next);
    return { ...video, url: next, a: fields ? fields.a : normalized.a, b: fields ? fields.b : normalized.b, alternateUrls: variants, updatedAt: Date.now() };
  }

  function normalizeVideo(value, now = Date.now()) {
    const x = value && typeof value === 'object' ? value : {};
    const a = asText(x.a);
    const b = asText(x.b);
    const addedAt = asTime(x.addedAt || x.createdAt, now);
    const updatedAt = asTime(x.updatedAt, addedAt);
    const watchStatus = WATCH_STATUSES.has(asText(x.watchStatus)) ? asText(x.watchStatus) : '';
    const rotate90Direction = x.rotate90Direction === 'right' ? 'right' : (x.rotate90Direction === 'left' || x.rotate90 === true ? 'left' : 'none');
    return {
      id: asText(x.id) || `v-${Math.random().toString(36).slice(2)}-${now}`,
      title: asText(x.title),
      autoTitle: asText(x.autoTitle),
      url: asText(x.url) || legacyUrl(a, b),
      alternateUrls: alternateUrls(x),
      a,
      b,
      folderId: asText(x.folderId) || null,
      // A series is an unnamed grouping, identified only by a shared opaque ID.
      seriesId: asText(x.seriesId) || null,
      tags: parseTags(x.tags),
      favorite: x.favorite === true,
      hidden: x.hidden === true,
      embedPage: x.embedPage === true,
      memo: asText(x.memo),
      thumbnailUrl: asText(x.thumbnailUrl),
      thumbnailTimeSeconds: x.thumbnailTimeSeconds == null ? null : asTime(x.thumbnailTimeSeconds, 0),
      videoWidth: x.videoWidth == null ? null : asTime(x.videoWidth, 0),
      videoHeight: x.videoHeight == null ? null : asTime(x.videoHeight, 0),
      shortsMediaInfoUrlKey: asText(x.shortsMediaInfoUrlKey),
      rotate90: x.rotate90 === true,
      rotate90Direction,
      rotationKeyframes: Array.isArray(x.rotationKeyframes) ? x.rotationKeyframes.filter(row => row && Number.isFinite(Number(row.seconds)) && Number(row.seconds) >= 0 && Number(row.seconds) <= 864000 && ['none', 'left', 'right', 'half'].includes(row.direction)).slice(0, 200).map(row => ({ seconds: Number(row.seconds), direction: row.direction })).sort((a, b) => a.seconds - b.seconds) : [],
      watchStatus,
      progressSeconds: x.progressSeconds == null ? null : asTime(x.progressSeconds, 0),
      durationSeconds: x.durationSeconds == null ? null : asTime(x.durationSeconds, 0),
      openCount: Math.max(0, Math.trunc(asTime(x.openCount, 0))),
      lastOpenedAt: x.lastOpenedAt == null ? null : asTime(x.lastOpenedAt, 0),
      shorts: normalizeShorts(x.shorts),
      addedAt,
      updatedAt,
    };
  }

  function getRotationDirection(value) {
    const video = value && typeof value === 'object' ? value : {};
    if (video.rotate90Direction === 'left' || video.rotate90Direction === 'right') return video.rotate90Direction;
    return video.rotate90 === true ? 'left' : 'none';
  }

  function getDisplayDimensions(value) {
    const video = value && typeof value === 'object' ? value : {};
    const width = asTime(video.videoWidth, 0);
    const height = asTime(video.videoHeight, 0);
    if (getRotationDirection(video) === 'none') return { width, height };
    return { width: height, height: width };
  }

  function normalizeVideos(value) {
    return Array.isArray(value) ? value.map((item) => normalizeVideo(item)) : [];
  }

  function normalizeFolders(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const result = [];
    value.forEach((raw) => {
      const x = raw && typeof raw === 'object' ? raw : {};
      const id = asText(x.id);
      const name = asText(x.name);
      if (!id || !name || seen.has(id)) return;
      seen.add(id);
      result.push({ id, name, createdAt: asTime(x.createdAt || x.addedAt, Date.now()) });
    });
    return result;
  }

  function deriveService(url, fallback) {
    try {
      const host = new URL(asText(url)).hostname.toLocaleLowerCase('en-US');
      return host.replace(/^www\./, '') || asText(fallback);
    } catch (_) {
      return asText(fallback);
    }
  }

  // The primary registered URL determines the domain; match the existing
  // service filter's hostname normalization without using a legacy label.
  function videoDomain(video) {
    return deriveService(video.url, '');
  }

  function videoDomainCounts(videos) {
    const counts = new Map();
    for (const video of normalizeVideos(videos)) {
      const domain = videoDomain(video);
      counts.set(domain, (counts.get(domain) || 0) + 1);
    }
    return [...counts].sort(([a], [b]) => a.localeCompare(b));
  }

  function buildSearchText(video, folders) {
    const folderMap = new Map(normalizeFolders(folders).map((folder) => [folder.id, folder.name]));
    const v = normalizeVideo(video);
    return [displayTitle(v), v.memo, v.tags.join(' '), folderMap.get(v.folderId) || '', deriveService(v.url, v.a), v.url, v.a, v.b]
      .join(' ')
      .toLocaleLowerCase('ja');
  }

  function filterVideos(videos, options) {
    const config = options || {};
    const query = asText(config.query).toLocaleLowerCase('ja');
    const folderId = asText(config.folderId);
    const tag = asText(config.tag).toLocaleLowerCase('ja');
    const service = asText(config.service).toLocaleLowerCase('ja');
    const excludedDomains = new Set(Array.isArray(config.excludedDomains) ? config.excludedDomains : []);
    const quick = asText(config.quick);
    const entryKind = asText(config.kind);
    const entryMeta = config.videoMeta && typeof config.videoMeta === 'object' ? config.videoMeta : {};
    // Search only the currently displayed visibility group: ordinary videos by
    // default, or hidden videos only when explicitly browsing the hidden list.
    const showHidden = config.showHidden === true;
    return normalizeVideos(videos).filter((video) => {
      if (video.hidden !== showHidden) return false;
      if (excludedDomains.has(videoDomain(video))) return false;
      if (['direct', 'bookmark'].includes(entryKind) && videoEntryKind(video, entryMeta[video.id]) !== entryKind) return false;
      if (query && !buildSearchText(video, config.folders).includes(query)) return false;
      if (folderId && video.folderId !== folderId) return false;
      if (tag && !video.tags.some((item) => item.toLocaleLowerCase('ja') === tag)) return false;
      if (service && deriveService(video.url, video.a).toLocaleLowerCase('ja') !== service) return false;
      if (quick === 'favorite' && !video.favorite) return false;
      if (['later', 'watching', 'watched'].includes(quick) && video.watchStatus !== quick) return false;
      return true;
    });
  }

  function sortVideos(videos, mode) {
    const list = normalizeVideos(videos).slice();
    const selected = asText(mode) || 'recent-added';
    const cmpText = (a, b) => displayTitle(a).localeCompare(displayTitle(b), 'ja', { sensitivity: 'base' }) || a.id.localeCompare(b.id);
    list.sort((a, b) => {
      if (selected === 'oldest') return a.addedAt - b.addedAt || cmpText(a, b);
      if (selected === 'recent-opened') return (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0) || b.addedAt - a.addedAt || cmpText(a, b);
      if (selected === 'most-opened') return b.openCount - a.openCount || (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0) || cmpText(a, b);
      if (selected === 'title') return cmpText(a, b);
      return b.addedAt - a.addedAt || cmpText(a, b);
    });
    return list;
  }


  function groupVideosBySeries(videos) {
    const list = normalizeVideos(videos);
    const counts = new Map();
    list.forEach((video) => { if (video.seriesId) counts.set(video.seriesId, (counts.get(video.seriesId) || 0) + 1); });
    const groups = new Map();
    const result = [];
    list.forEach((video) => {
      if (!video.seriesId || counts.get(video.seriesId) < 2) {
        result.push({ kind: 'video', video });
        return;
      }
      let group = groups.get(video.seriesId);
      if (!group) {
        group = { kind: 'series', id: video.seriesId, videos: [] };
        groups.set(video.seriesId, group);
        result.push(group);
      }
      group.videos.push(video);
    });
    return result;
  }

  // Compute all membership changes before writing anything. A series has no
  // separate folder object or name; the same ID on two or more videos is enough.
  function planSeriesChanges(videos, videoIds, action, createId) {
    const all = normalizeVideos(videos);
    const idSet = new Set((Array.isArray(videoIds) ? videoIds : []).map(asText).filter(Boolean));
    const selected = all.filter((video) => idSet.has(video.id));
    if (selected.length !== idSet.size || !selected.length) return { error: 'selection', changes: {} };
    const changes = {};
    if (action === 'group') {
      if (selected.length < 2) return { error: 'minimum', changes };
      const existing = [...new Set(selected.map((video) => video.seriesId).filter(Boolean))];
      if (existing.length > 1) return { error: 'multiple', changes };
      const seriesId = existing[0] || (typeof createId === 'function' ? asText(createId()) : '');
      if (!seriesId) return { error: 'id', changes };
      selected.forEach((video) => { if (video.seriesId !== seriesId) changes[video.id] = seriesId; });
      return { seriesId, changes };
    }
    if (action !== 'remove') return { error: 'action', changes };
    selected.forEach((video) => { if (video.seriesId) changes[video.id] = null; });
    // Do not leave a phantom series attached to its final member.
    const affected = new Set(selected.map((video) => video.seriesId).filter(Boolean));
    affected.forEach((seriesId) => {
      const remaining = all.filter((video) => video.seriesId === seriesId && !Object.prototype.hasOwnProperty.call(changes, video.id));
      if (remaining.length === 1) changes[remaining[0].id] = null;
    });
    return { changes };
  }

  function removeFolder(folders, videos, folderId) {
    const id = asText(folderId);
    return {
      folders: normalizeFolders(folders).filter((folder) => folder.id !== id),
      videos: normalizeVideos(videos).map((video) => video.folderId === id ? { ...video, folderId: null, updatedAt: Date.now() } : video),
    };
  }

  const TITLE_ADJECTIVES = 'かわいい 小さな 大きな まるい やわらかい かるい あたたかい つめたい あまい すっぱい からい しょっぱい にがい おいしい ふわふわの もちもちの さらさらの きらきらの のんびりした すばやい しずかな にぎやかな げんきな ねむたい おおらかな すなおな おだやかな まじめな なかよしの ゆかいな はずかしがりの たのしい うれしい めずらしい あたらしい なつかしい かしこい やさしい さわやかな みずみずしい'.split(' ');
  const TITLE_COLORS = '緑の 赤い 青い 黄色い 白い 黒い 茶色の 桃色の 紫の 水色の 金色の 銀色の 橙色の 虹色の 深緑の 紺色の 若草色の 空色の 桜色の 朱色の 琥珀色の 藤色の 山吹色の すみれ色の 薄紅の クリーム色の ミント色の レモン色の チョコ色の 雪色の 海色の 夕焼け色の'.split(' ');
  const TITLE_NOUNS = 'リンゴ バナナ イチゴ オレンジ ミカン ブドウ モモ メロン スイカ ナシ キウイ レモン パイナップル マンゴー サクランボ ブルーベリー パン ケーキ プリン ドーナツ ワッフル クッキー パフェ ゼリー アイス チョコレート おにぎり おもち うどん そば ラーメン カレー おすし たまご チーズ トマト ニンジン カボチャ ジャガイモ ナス トウモロコシ ウサギ ネコ イヌ ハムスター リス キツネ タヌキ クマ パンダ コアラ シカ ゾウ キリン ライオン トラ ヒツジ ヤギ ウマ ウシ ブタ カピバラ アルパカ ハリネズミ ラッコ アザラシ イルカ クジラ ペンギン カメ カエル フクロウ スズメ ツバメ アヒル インコ カモ タコ クラゲ'.split(' ');
  function titleSeed(id) {
    let hash = 2166136261;
    for (const letter of id) hash = Math.imul(hash ^ letter.codePointAt(0), 16777619);
    return hash >>> 0;
  }
  function generatedTitle(index) {
    const noun = TITLE_NOUNS[index % TITLE_NOUNS.length];
    index = Math.floor(index / TITLE_NOUNS.length);
    const color = TITLE_COLORS[index % TITLE_COLORS.length];
    index = Math.floor(index / TITLE_COLORS.length);
    const adjective = TITLE_ADJECTIVES[index % TITLE_ADJECTIVES.length];
    const cycle = Math.floor(index / TITLE_ADJECTIVES.length);
    return (cycle ? cycle.toLocaleString('ja-JP', {useGrouping: false}) + '番目の' : '') + adjective + color + noun;
  }

  // Only metadata for real, currently registered IDs is changed. Keep the
  // generated title separate so a handwritten or fetched title can override it.
  function planAutomaticVideoTitles(videos, meta) {
    const byId = new Map();
    for (const video of videos) {
      const id = asText(video?.id);
      if (id && !byId.has(id)) byId.set(id, video);
    }
    const manualTitles = new Set();
    const autoTitles = new Set();
    const pending = [];
    const ids = [...byId.keys()].sort();
    for (const id of ids) {
      const entry = Object.hasOwn(meta, id) ? meta[id] : null;
      const metadata = entry && typeof entry === 'object' && !Array.isArray(entry) ? entry : {};
      const title = asText(Object.hasOwn(metadata, 'title') ? metadata.title : byId.get(id).title);
      const autoTitle = asText(metadata.autoTitle);
      if (title) manualTitles.add(title);
      // If separate offline devices create a collision, retain the first
      // owner by ID and allocate a new name only to the other owner.
      if (autoTitle && !autoTitles.has(autoTitle)) autoTitles.add(autoTitle);
      else if (autoTitle || !title) pending.push([id, metadata]);
    }
    if (!pending.length) return null;
    const next = { ...meta };
    const capacity = TITLE_ADJECTIVES.length * TITLE_COLORS.length * TITLE_NOUNS.length;
    for (const [id, metadata] of pending) {
      const offset = titleSeed(id) % capacity;
      let step = 0;
      let candidate;
      do {
        const index = step < capacity ? (offset + step) % capacity : step;
        candidate = generatedTitle(index);
        step += 1;
      } while (autoTitles.has(candidate) || manualTitles.has(candidate));
      autoTitles.add(candidate);
      Object.defineProperty(next, id, { value: { ...metadata, autoTitle: candidate }, enumerable: true, writable: true, configurable: true });
    }
    return next;
  }

  function displayTitle(video) {
    return asText(video?.title) || asText(video?.autoTitle) || '動画';
  }
  return { displayTitle, planAutomaticVideoTitles, WATCH_STATUSES, parseMediaTime, formatMediaTime, mergeVideoMetaPreservingThumbnailTime, parseTags, normalizeVideo, normalizeVideos, normalizeFolders, deriveService, videoDomainCounts, buildSearchText, filterVideos, sortVideos, groupVideosBySeries, planSeriesChanges, removeFolder, legacyUrl, parseLegacyUrl, isDirectVideoUrl, classifyVideoUrl, videoEntryKind, storageFieldsForVideoUrl, stableUrlToken, videoUrlIdentity, findDuplicateVideoUrls, planVideoUrlConsolidation, alternateUrls, promoteVideoUrl, getRotationDirection, getDisplayDimensions };
}));
