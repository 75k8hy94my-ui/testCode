const { test } = require('node:test');
const assert = require('node:assert/strict');
const { create } = require('../video-direct-availability.js');

function fixture() {
  const videos = [], changes = [], tasks = new Map();
  let id = 0, allowed = true;
  const probe = create({
    documentRef: { createElement() {
      const video = { load() {}, removeAttribute() { delete this.src; } };
      videos.push(video);
      return video;
    } },
    allowed: () => allowed,
    onChange: status => changes.push(status),
    setTimeout: fn => { tasks.set(++id, fn); return id; },
    clearTimeout: key => tasks.delete(key),
  });
  return { probe, videos, changes, tasks, block: () => { allowed = false; } };
}

test('only native media failures hide direct video; timeouts, aborted and network errors remain unknown', () => {
  const { probe, videos, changes, tasks } = fixture();
  const paths = ['bad', 'good', 'network', 'slow'].map(x => 'https://example.test/' + x + '.mp4');
  probe.review(paths);
  assert.equal(videos.length, 2);
  assert.equal(videos[0].crossOrigin, undefined);
  assert.equal(videos[0].preload, 'metadata');
  videos[0].error = { code: 4 }; videos[0].onerror();
  videos[1].videoWidth = 16; videos[1].onloadedmetadata();
  videos[2].error = { code: 2 }; videos[2].onerror();
  [...tasks.values()][0]();
  assert.deepEqual(paths.map(probe.status), ['unavailable', 'available', 'unknown', 'unknown']);
  assert.deepEqual(changes, ['unavailable', 'available', 'unknown', 'unknown']);
});

test('moving away, disabling permission, or rechecking invalidates pending work', () => {
  const { probe, videos, block } = fixture();
  const a = 'https://example.test/a.mp4', b = 'https://example.test/b.webm';
  probe.review([a, b, 'blob:do-not-probe']);
  const late = videos[0].onerror;
  probe.review([b]);
  late();
  assert.equal(probe.status(a), undefined);
  assert.equal(probe.pending(), 1);
  const blocked = videos[1].onloadedmetadata;
  block(); probe.review([b]);
  blocked();
  assert.equal(probe.status(b), undefined);
  assert.equal(probe.pending(), 0);
  probe.reset();
});

test('TS sequences use only a HEAD against the first segment without sending fragments', async () => {
  const calls = [];
  const probe = create({ fetch: async (url, opts) => {
    calls.push([url, opts.method]);
    return { status: 410, ok: false };
  } });
  const url = 'https://example.test/a/001.ts#ts=1-6';
  probe.review([url]);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, [['https://example.test/a/001.ts', 'HEAD']]);
  assert.equal(probe.status(url), 'unavailable');
});
