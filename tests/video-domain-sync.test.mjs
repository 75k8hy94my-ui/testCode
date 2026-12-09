import test from 'node:test';
import assert from 'node:assert/strict';
import Vault from '../vault-payload.js';
import Merge from '../vault-sync-merge.js';

test('video domain preferences travel with the encrypted payload, preserve videos, and clear on logout', () => {
  const first = new Map();
  first.set('mangaReaderVideoDomainVisibility', '{"alpha.test":false,"":false,"beta.test":true,"wrong.test":"false","https://bad.test/a":false}');
  const payload = Vault.buildFromLocalStorage(first);
  assert.deepEqual(payload.videoDomainVisibility, { 'alpha.test':false, '':false, 'beta.test':true });
  const second = new Map();
  Vault.applyToLocalStorage({...payload, videos:[{id:'keep',url:'https://alpha.test/a'}]}, second);
  assert.deepEqual(Vault.buildFromLocalStorage(second).videoDomainVisibility, payload.videoDomainVisibility);
  assert.equal(JSON.parse(second.get('mangaReaderVideos'))[0].id, 'keep');
  Vault.clearDeviceData(second);
  assert.equal(second.has('mangaReaderVideoDomainVisibility'), false);
  assert.deepEqual(Vault.buildFromLocalStorage(second).videoDomainVisibility, {});
});

test('three-way sync combines distinct hosts and persists explicitly showing a previously hidden host', () => {
  const base = Vault.normalize({videoDomainVisibility:{'alpha.test':false}});
  const local = Vault.normalize({videoDomainVisibility:{'alpha.test':true}});
  const other = Vault.normalize({videoDomainVisibility:{'alpha.test':false,'beta.test':false}});
  const result = Merge.mergeVaultPayload(base, local, other);
  assert.equal(result.conflicts.length, 0);
  assert.deepEqual(result.payload.videoDomainVisibility, {'alpha.test':true,'beta.test':false});
});
