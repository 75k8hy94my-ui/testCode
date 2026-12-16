import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = path => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('cache-free deletion removes all manifest objects after server tombstone', async () => {
  const removed=[], cacheRemovals=[];
  const backend={
    fetchRemoteAsset:async()=>({revision:1,deletedAt:'deleted'}),
    buildStorageObjectPath:(user,id,rev,obj)=>[user,id,rev,obj].join('/'),
    objectId:id=>id
  };
  const module = { exports:{} };
  vm.runInNewContext(read('encrypted-asset-sync.js'), {
    module,
    require:path=>path==='./encrypted-asset-backend.js'?backend:({}),
  });
  const sync=module.exports;
  const result=await sync.discardImportedAsset({
    vault:{withSession:async fn=>fn('token',{id:'user'})},
    storage:{remove:async(path)=>{removed.push(path);}},
    cache:{list:async()=>[],removeAsset:async id=>{cacheRemovals.push(id);}},
    assetId:'asset',expectedRevision:1,objectIds:['preview','tile-0-0-0']
  });
  assert.deepEqual(removed,['user/asset/1/preview','user/asset/1/tile-0-0-0']);
  assert.deepEqual(cacheRemovals,['asset']);
  assert.equal(result.removedObjects,2);
});

test('storage deletion failure retains local encrypted cache for retry', async () => {
  const backend={fetchRemoteAsset:async()=>({revision:1,deletedAt:'deleted'}),
    buildStorageObjectPath:(_user,_id,_rev,obj)=>obj,
    objectId:id=>id};
  const module={exports:{}};
  vm.runInNewContext(read('encrypted-asset-sync.js'),{
    module,require:path=>path==='./encrypted-asset-backend.js'?backend:({})
  });
  let erased=false;
  await assert.rejects(module.exports.discardImportedAsset({
    vault:{withSession:async fn=>fn('token',{id:'user'})},
    storage:{remove:async()=>{throw new Error('offline');}},
    cache:{list:async()=>[],removeAsset:async()=>{erased=true;}},
    assetId:'asset',expectedRevision:1,objectIds:['preview']
  }),/offline/);
  assert.equal(erased,false);
});
