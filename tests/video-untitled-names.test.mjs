import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Data = require('../video-data.js');
const read = file => fs.readFileSync(new URL('../'+file, import.meta.url),'utf8');

test('assigns memorable names only to untitled videos and saves no unrelated metadata', () => {
  const videos = [{ id: 'b', title: '手入力' }, { id: 'c', title: ' ' }, { id: 'd' }, { id: 'a', title: '元のタイトル' }];
  const meta = { c: { tags: ['保存済み'], updatedAt: 42 }, a: { title: '別の手入力' }, orphan: { note: 2 } };
  const result = Data.planAutomaticVideoTitles(videos, meta);
  assert.equal(result.b, undefined);
  assert.deepEqual(result.a, meta.a);
  assert.deepEqual(result.orphan, meta.orphan);
  assert.equal(meta.c.autoTitle, undefined);
  assert.equal(result.c.updatedAt, 42);
  assert.deepEqual(result.c.tags, ['保存済み']);
  assert.notEqual(result.c.autoTitle, result.d.autoTitle);
  assert.match(result.c.autoTitle, /^[ぁ-んァ-ヶ一-龠ー]+$/u);
  assert.deepEqual(result, Data.planAutomaticVideoTitles([...videos].reverse(), meta));
  assert.equal(Data.planAutomaticVideoTitles(videos, result), null);
});

test('existing auto titles are stable after reload, insert, rename, clear or reorder', () => {
  const videos = [{ id: 'a' }, { id: 'b' }];
  const first = JSON.parse(JSON.stringify(Data.planAutomaticVideoTitles(videos, {})));
  const assigned = first.a.autoTitle;
  first.a.title = '新しい手入力';
  const result = Data.planAutomaticVideoTitles([{ id: '0' }, ...videos.reverse()], first);
  assert.equal(result.a.autoTitle, assigned);
  assert.equal(Data.displayTitle(result.a), '新しい手入力');
  assert.equal(Data.displayTitle({ ...result.a, title: '' }), assigned);
  assert.ok(Data.buildSearchText(Data.normalizeVideo({ id: 'a', autoTitle: assigned }), []).includes(assigned));
  assert.equal(Data.displayTitle({ id: 'z' }), '動画');
  assert.equal(Data.mergeVideoMetaPreservingThumbnailTime(result, { a: { title: '編集した名前' } }).a.autoTitle, assigned);
});

test('generated names skip collisions with manual titles and repair merged automatic collisions only', () => {
  const generated = Data.planAutomaticVideoTitles([{ id: 'c' }], {}).c.autoTitle;
  const videos = [{ id: 'a', title: generated }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const baseline = { b: { autoTitle: 'かわいい緑のリンゴ' }, d: { autoTitle: 'かわいい緑のリンゴ' } };
  const result = Data.planAutomaticVideoTitles(videos, baseline);
  assert.equal(result.a, undefined);
  assert.equal(result.b.autoTitle, baseline.b.autoTitle);
  assert.equal(new Set([generated, result.b.autoTitle, result.c.autoTitle, result.d.autoTitle]).size, 4);
  assert.equal(Data.planAutomaticVideoTitles(videos, result), null);
});

test('a large batch has unique names and no placeholders', () => {
  const videos = Array.from({ length: 3000 }, (_, i) => ({ id: String(i) }));
  const names = Object.values(Data.planAutomaticVideoTitles(videos, {})).map(value => value.autoTitle);
  assert.equal(new Set(names).size, videos.length);
  assert.ok(names.every(name => name && !name.includes('名称未設定')));
});

test('related player and video list display the same saved title', () => {
  assert.match(read('video-library-view.js'), /Data\.displayTitle\(video\)/);
  assert.match(read('video-player-page.js'), /videos\.displayTitle\(normalized\)/);
  assert.match(read('video-player-page.js'), /videos\.displayTitle\(itemVideo\)/);
  assert.match(read('video-library.js'), /storage\.writeBatch\(before, \[\[META_KEY, next\]\]\)/);
  assert.match(read('video-list-route.js'), /video-data\.js\?v=[\w-]+/);
  assert.match(read('video-player.html'), /video-data\.js\?v=[\w-]+/);
});
