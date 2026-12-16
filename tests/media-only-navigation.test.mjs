import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const home = require('../home-dashboard.js');
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const retired = /\b(?:images|drive-gallery|statutes|definition-cards)\.html\b|\b(?:game|fsrs-trainer)\/index\.html\b/;
test('home exposes only manga and video, including restored legacy layout', () => {
  assert.deepEqual(home.loadLayout(), ['manga', 'video']);
  assert.deepEqual(home.normalizeLayout(['statutes', 'definitions', 'video']), ['manga', 'video']);
  assert.deepEqual(Object.keys(home.CARD_CATALOG), ['manga', 'video']);
});
test('shared navigation and post-unlock routing do not direct users to retired surfaces', () => {
  for (const f of ['home-profile-spa.js', 'app-global-shell.js', 'app-desktop-rail.js', 'mobile-bottom-nav.js', 'sync.html']) {
    assert.doesNotMatch(read(f), retired, f);
  }
  assert.match(read('sync.html'), /if \(!alreadyActive\) autoUsePasskey\(\);/);
});
test('registration and standalone protected playback and reading are still wired', () => {
  assert.match(read('add.html'), /mangaAddForm/);
  assert.match(read('add.html'), /video-edit\.html\?mode=add/);
  assert.match(read('reader.html'), /reader-runtime\.js/);
  assert.match(read('video-player.html'), /video-player-page\.js/);
});
