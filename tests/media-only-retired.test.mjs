import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const payload = createRequire(import.meta.url)('../vault-payload.js');
const path = name => new URL('../' + name, import.meta.url);
const retired = ['images.html','drive-gallery.html','statutes.html','definition-cards.html','game/index.html','fsrs-trainer/index.html','fsrs-trainer/build/optimizer.js'];
test('old direct paths and retired FSRS build no longer ship a feature', () => {
  for (const file of retired) assert.equal(existsSync(path(file)), false, file);
});
test('legacy scoped optimizer service worker unregisters itself without intercepting or clearing user data', async () => {
  const handlers=new Map();
  let unregistered=0;
  const self={addEventListener:(name,fn)=>handlers.set(name,fn),skipWaiting:async()=>{},registration:{unregister:async()=>{unregistered++;}}};
  vm.runInNewContext(readFileSync(path('fsrs-trainer/coi-sw.js'),'utf8'),{self});
  assert.equal(handlers.has('fetch'), false);
  let task;
  handlers.get('activate')({waitUntil:p=>task=p});
  await task;
  assert.equal(unregistered,1);
});
test('legacy fields remain represented in the Vault after retiring their features', () => {
  for (const field of ['study','indexSearchSettings','roppoState','statuteNotes','statuteDefinitions','driveGalleryEncrypted','gameSave']) {
    assert.equal(typeof payload.DATA_KEYS[field], 'string', field);
    assert.ok(Object.hasOwn(payload.normalize({}), field), field);
  }
});
