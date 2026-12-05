import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../video-data.js';

const { normalizeVideo, normalizeFolders, parseTags, filterVideos, sortVideos, removeFolder, deriveService, parseMediaTime, formatMediaTime, mergeVideoMetaPreservingThumbnailTime } = data;

test('plans URL consolidation without merging published versions or mutating saved records', () => {
  const url = 'https://media.example/a.mp4';
  const videos = [
    { id: 'old', url: url + '?start=1', addedAt: 1, alternateUrls: [url] },
    { id: 'keep', url: url + '?start=2', addedAt: 2, legacy: 'preserved' },
    { id: 'edition', url, addedAt: 3, virtualEdition: true },
    { id: 'overwrite', url, addedAt: 4 },
  ];
  const meta = {
    old: { title: 'Fill missing title', tags: ['old', 'shared'], favorite: true, openCount: 2, progressSeconds: 30 },
    keep: { title: '', tags: ['shared'], openCount: 3, progressSeconds: 15, thumbnailTimeSeconds: 10 },
    overwrite: { virtualPublishedEdit: {} },
  };
  const markers = { old: [{ id: 'same', seconds: 5 }, { seconds: 30 }], keep: [{ id: 'same', seconds: 10 }] };
  const properties = { old: { rating: 3, notes: 'keep note' }, keep: { rating: 5, notes: '' } };
  const before = structuredClone({ videos, meta, markers, properties });

  const duplicates = data.findDuplicateVideoUrls(videos, meta);
  const result = data.planVideoUrlConsolidation({ videos, duplicates, meta, markers, properties, now: () => 123 });

  assert.deepEqual(result.removedIds, ['old']);
  assert.deepEqual(result.videos, [
    { ...videos[1], alternateUrls: [videos[0].url, url] }, videos[2], videos[3],
  ]);
  assert.deepEqual(result.meta, {
    keep: { title: 'Fill missing title', tags: ['shared', 'old'], favorite: true, openCount: 5,
      progressSeconds: 30, thumbnailTimeSeconds: 10, lastOpenedAt: 0, updatedAt: 123 },
    overwrite: meta.overwrite,
  });
  assert.deepEqual(result.markers, { keep: [{ id: 'same', seconds: 10 }, { seconds: 30 }] });
  assert.deepEqual(result.properties, { keep: { rating: 5, notes: 'keep note' } });
  assert.deepEqual({ videos, meta, markers, properties }, before);
});

test('finds no URL duplicates among unrelated and separately published records', () => {
  const url = 'https://media.example/a.mp4';
  assert.deepEqual(data.findDuplicateVideoUrls([
    { id: 'base', url }, { id: 'edition', url, virtualEdition: true },
    { id: 'overwrite', url }, { id: 'different', url: 'https://media.example/b.mp4' },
  ], { overwrite: { virtualPublishedEdit: {} } }), []);
});

test('normalizes legacy video records without losing legacy playback fields', () => {
  const video = normalizeVideo({ id:'v1', a:'example', b:'123', title:'Legacy', addedAt:100 });
  assert.equal(video.id, 'v1');
  assert.equal(video.a, 'example');
  assert.equal(video.b, '123');
  assert.equal(video.title, 'Legacy');
  assert.equal(video.url, 'https://www.example.com/v/123');
  assert.equal(video.folderId, null);
  assert.deepEqual(video.tags, []);
  assert.equal(video.favorite, false);
  assert.equal(video.watchStatus, '');
  assert.equal(video.openCount, 0);
  assert.equal(video.addedAt, 100);
});

test('display dimensions account for configured and legacy 90-degree rotation', () => {
  assert.deepEqual(data.getDisplayDimensions({ videoWidth: 1920, videoHeight: 1080, rotate90Direction: 'left' }), { width: 1080, height: 1920 });
  assert.deepEqual(data.getDisplayDimensions({ videoWidth: 720, videoHeight: 1280, rotate90Direction: 'right' }), { width: 1280, height: 720 });
  assert.deepEqual(data.getDisplayDimensions({ videoWidth: 1920, videoHeight: 1080, rotate90: true }), { width: 1080, height: 1920 });
  assert.deepEqual(data.getDisplayDimensions({ videoWidth: 1920, videoHeight: 1080, rotate90Direction: 'none' }), { width: 1920, height: 1080 });
  assert.equal(data.getRotationDirection({ rotate90: true }), 'left');
  assert.equal(data.getRotationDirection({ rotate90Direction: 'right', rotate90: true }), 'right');
});

test('normalizes and preserves the selected thumbnail timestamp', () => {
  assert.equal(normalizeVideo({ id:'v1', thumbnailTimeSeconds:42.5 }).thumbnailTimeSeconds, 42.5);
  assert.equal(normalizeVideo({ id:'v2' }).thumbnailTimeSeconds, null);
  assert.equal(normalizeVideo({ id:'v3', thumbnailTimeSeconds:-2 }).thumbnailTimeSeconds, 0);
});

test('normalizes only the persistent rotation direction', () => {
  const video = normalizeVideo({ id:'v1', rotateLeftStartSeconds:12.5, rotateLeftEndSeconds:28, rotate90Direction:'right' });
  assert.equal(video.rotate90Direction, 'right');
  assert.equal(Object.hasOwn(video, 'rotateLeftStartSeconds'), false);
  assert.equal(Object.hasOwn(video, 'rotateLeftEndSeconds'), false);
});

test('normalizes cached Shorts media dimensions and source key without storing another URL copy', () => {
  const video = normalizeVideo({ id: 'cached', url: 'https://cdn.example/video.mp4?token=secret', videoWidth: 1080, videoHeight: 1920, durationSeconds: 42, shortsMediaInfoUrlKey: data.stableUrlToken('https://cdn.example/video.mp4?token=secret') });
  assert.equal(video.videoWidth, 1080);
  assert.equal(video.videoHeight, 1920);
  assert.equal(video.durationSeconds, 42);
  assert.equal(video.shortsMediaInfoUrlKey, data.stableUrlToken(video.url));
  assert.notEqual(video.shortsMediaInfoUrlKey, video.url, 'cache invalidation stores a compact token, not another URL copy');
});

test('normalizes Shorts likes and counters separately from ordinary opens', () => {
  const video = normalizeVideo({
    id: 'shorts-v1', openCount: 8,
    shorts: { liked: true, playCount: 11.8, earlySwipeCount: -2, updatedAt: 123 },
  });
  assert.deepEqual(video.shorts, { liked: true, playCount: 11, earlySwipeCount: 0, updatedAt: 123, playCountBase: 11, earlySwipeCountBase: 0, playCountByClient: {}, earlySwipeCountByClient: {} });
  assert.equal(video.openCount, 8);
});

test('stale video metadata cannot lower Shorts counters or undo a newer like change', () => {
  const merged = mergeVideoMetaPreservingThumbnailTime(
    { v1: { shorts: { liked: false, playCount: 9, earlySwipeCount: 4, updatedAt: 200 } } },
    { v1: { shorts: { liked: true, playCount: 3, earlySwipeCount: 1, updatedAt: 100 } } },
  );
  assert.deepEqual(merged.v1.shorts, { liked: false, playCount: 9, earlySwipeCount: 4, updatedAt: 200, playCountBase: 9, earlySwipeCountBase: 4, playCountByClient: {}, earlySwipeCountByClient: {} });
});

test('merges concurrent Shorts counter increments from different clients additively', () => {
  const merged = mergeVideoMetaPreservingThumbnailTime(
    { v1: { shorts: { liked: false, playCount: 11, earlySwipeCount: 5, playCountBase: 10, earlySwipeCountBase: 4, playCountByClient: { tabA: 1 }, earlySwipeCountByClient: { tabA: 1 }, updatedAt: 200 } } },
    { v1: { shorts: { liked: false, playCount: 11, earlySwipeCount: 5, playCountBase: 10, earlySwipeCountBase: 4, playCountByClient: { tabB: 1 }, earlySwipeCountByClient: { tabB: 1 }, updatedAt: 201 } } },
  );
  assert.equal(merged.v1.shorts.playCount, 12);
  assert.equal(merged.v1.shorts.earlySwipeCount, 6);
  assert.deepEqual(merged.v1.shorts.playCountByClient, { tabA: 1, tabB: 1 });
  assert.deepEqual(merged.v1.shorts.earlySwipeCountByClient, { tabA: 1, tabB: 1 });
});

test('parses and formats thumbnail timestamps for editor input', () => {
  assert.equal(parseMediaTime('90'), 90);
  assert.equal(parseMediaTime('1:30'), 90);
  assert.equal(parseMediaTime('1:02:03'), 3723);
  assert.equal(parseMediaTime('bad'), null);
  assert.equal(formatMediaTime(90), '1:30');
  assert.equal(formatMediaTime(3723), '1:02:03');
});

test('preserves thumbnail timestamps when older in-memory video meta is written back', () => {
  assert.equal(typeof mergeVideoMetaPreservingThumbnailTime, 'function');
  const existing = {
    keep: { thumbnailTimeSeconds: 42, rotate90Direction: 'right', videoWidth: 1080, videoHeight: 1920, durationSeconds: 42, shortsMediaInfoUrlKey: 'url-key', memo: 'old' },
    removed: { thumbnailTimeSeconds: 9 },
    override: { thumbnailTimeSeconds: 12 },
  };
  const incoming = {
    keep: { memo: 'new' },
    override: { thumbnailTimeSeconds: 30 },
  };
  const merged = mergeVideoMetaPreservingThumbnailTime(existing, incoming);
  assert.deepEqual(merged.keep, { memo: 'new', thumbnailTimeSeconds: 42, rotate90Direction: 'right', videoWidth: 1080, videoHeight: 1920, durationSeconds: 42, shortsMediaInfoUrlKey: 'url-key' });
  assert.equal(merged.override.thumbnailTimeSeconds, 30);
  assert.equal(Object.hasOwn(merged, 'removed'), false);
});

test('parseTags trims, de-duplicates, and accepts comma or Japanese comma separators', () => {
  assert.deepEqual(parseTags(' music, live、music ,  海外 '), ['music','live','海外']);
});

test('filters across title memo tags folder service and quick status', () => {
  const folders = normalizeFolders([{ id:'f1', name:'Music' }]);
  const videos = [
    normalizeVideo({ id:'1', title:'Live Session', url:'https://youtube.com/watch?v=x', folderId:'f1', tags:['acoustic'], memo:'favorite singer', favorite:true, watchStatus:'later', addedAt:2 }),
    normalizeVideo({ id:'2', title:'Game clip', url:'https://example.com/v/9', tags:['funny'], watchStatus:'watched', addedAt:1 }),
  ];
  assert.deepEqual(filterVideos(videos,{ query:'acoustic', folders }).map(v=>v.id), ['1']);
  assert.deepEqual(filterVideos(videos,{ query:'music', folders }).map(v=>v.id), ['1']);
  assert.deepEqual(filterVideos(videos,{ query:'youtube', folders }).map(v=>v.id), ['1']);
  assert.deepEqual(filterVideos(videos,{ quick:'favorite', folders }).map(v=>v.id), ['1']);
  assert.deepEqual(filterVideos(videos,{ quick:'watched', folders }).map(v=>v.id), ['2']);
});

test('search respects the active visibility group, including the hidden-only list', () => {
  const videos = [
    normalizeVideo({ id: 'normal', title: 'keyword normal', hidden: false }),
    normalizeVideo({ id: 'private', title: 'keyword private', hidden: true }),
  ];
  assert.deepEqual(filterVideos(videos, { query: 'keyword' }).map(video => video.id), ['normal']);
  assert.deepEqual(filterVideos(videos, { query: 'private' }).map(video => video.id), []);
  assert.deepEqual(filterVideos(videos, { showHidden: true, query: 'keyword' }).map(video => video.id), ['private']);
  assert.deepEqual(filterVideos(videos, { showHidden: true, query: 'normal' }).map(video => video.id), []);
});

test('sorts videos by recent open, open count, title, added and oldest', () => {
  const videos = [
    normalizeVideo({ id:'a', title:'Zulu', addedAt:10, lastOpenedAt:20, openCount:1 }),
    normalizeVideo({ id:'b', title:'Alpha', addedAt:30, lastOpenedAt:5, openCount:7 }),
  ];
  assert.deepEqual(sortVideos(videos,'recent-opened').map(v=>v.id), ['a','b']);
  assert.deepEqual(sortVideos(videos,'most-opened').map(v=>v.id), ['b','a']);
  assert.deepEqual(sortVideos(videos,'title').map(v=>v.id), ['b','a']);
  assert.deepEqual(sortVideos(videos,'recent-added').map(v=>v.id), ['b','a']);
  assert.deepEqual(sortVideos(videos,'oldest').map(v=>v.id), ['a','b']);
});

test('removing a folder unfiles its videos instead of deleting them', () => {
  const result = removeFolder([{id:'f1',name:'One'},{id:'f2',name:'Two'}],[normalizeVideo({id:'v1',folderId:'f1'}),normalizeVideo({id:'v2',folderId:'f2'})],'f1');
  assert.deepEqual(result.folders.map(f=>f.id), ['f2']);
  assert.equal(result.videos.length, 2);
  assert.equal(result.videos.find(v=>v.id==='v1').folderId, null);
});

test('deriveService returns a stable host label for arbitrary URLs', () => {
  assert.equal(deriveService('https://www.youtube.com/watch?v=x'), 'youtube.com');
  assert.equal(deriveService('https://sub.example.co.jp/path'), 'sub.example.co.jp');
  assert.equal(deriveService('not a url','legacy'), 'legacy');
});

test('normalizes and preserves the persistent 90-degree rotation setting', () => {
  assert.equal(normalizeVideo({ id: 'v1', rotate90: true }).rotate90, true);
  assert.equal(normalizeVideo({ id: 'v2', rotate90: false }).rotate90, false);
  assert.equal(normalizeVideo({ id: 'v3', rotate90: 'yes' }).rotate90, false);
  const merged = mergeVideoMetaPreservingThumbnailTime({ v1: { rotate90: true } }, { v1: { title: '更新' } });
  assert.equal(merged.v1.rotate90, true);
  assert.equal(normalizeVideo({ id: 'v4', rotate90Direction: 'right' }).rotate90Direction, 'right');
  assert.equal(normalizeVideo({ id: 'v5', rotate90Direction: 'invalid' }).rotate90Direction, 'none');
});


test('URL variants of the same direct video share an identity', () => {
  assert.equal(data.videoUrlIdentity('https://media.example/watch/movie.mp4?st=10'), data.videoUrlIdentity('https://media.example/watch/movie.mp4?st=30'));
  assert.notEqual(data.videoUrlIdentity('https://media.example/watch/other.mp4?st=10'), data.videoUrlIdentity('https://media.example/watch/movie.mp4?st=30'));
  assert.notEqual(data.videoUrlIdentity('https://youtube.com/watch?v=abc'), data.videoUrlIdentity('https://youtube.com/watch?v=def'));
});
test('new URL becomes primary while the old and other variants remain alternatives', () => {
  const original = { id:'v1', url:'https://media.example/a.mp4?st=10', alternateUrls:['https://media.example/a.mp4?st=5'], title:'keep', addedAt:100 };
  const promoted = data.promoteVideoUrl(original, 'https://media.example/a.mp4?st=30');
  assert.equal(promoted.id, 'v1');
  assert.equal(promoted.url, 'https://media.example/a.mp4?st=30');
  assert.deepEqual(promoted.alternateUrls, ['https://media.example/a.mp4?st=10','https://media.example/a.mp4?st=5']);
  assert.equal(data.normalizeVideo(promoted).title, 'keep');
});

test('domain visibility combines with other filters and keeps excluded domains available', () => {
  const videos = [
    { id:'a', url:'https://www.alpha.test/a.mp4', tags:['keep'] },
    { id:'b', url:'https://alpha.test/b', tags:['keep'] },
    { id:'c', url:'https://beta.test/c', tags:['keep'] },
    { id:'d', url:'https://sub.alpha.test/d', tags:['other'] },
    { id:'e', url:'https://beta.test/e', hidden:true },
  ];
  const before = structuredClone(videos);
  assert.deepEqual(data.videoDomainCounts(videos), [['alpha.test',2],['beta.test',2],['sub.alpha.test',1]]);
  assert.deepEqual(filterVideos(videos, { excludedDomains:['alpha.test'], tag:'keep' }).map(v=>v.id), ['c']);
  assert.deepEqual(filterVideos(videos, { excludedDomains:['alpha.test','beta.test','sub.alpha.test'] }), []);
  assert.deepEqual(filterVideos(videos, { excludedDomains:[], showHidden:true }).map(v=>v.id), ['e']);
  assert.deepEqual(filterVideos(videos, { excludedDomains:['beta.test'], showHidden:true }), []);
  assert.deepEqual(videos,before);
});
