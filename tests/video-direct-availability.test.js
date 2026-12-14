const { test } = require('node:test');
const assert = require('node:assert/strict');
const { probe, scan, moveToBrokenFolder } = require('../video-direct-availability.js');

test('only explicit not-found or gone is broken; delays, CORS, permissions and HTML are inconclusive', async () => {
  const u = 'https://media.example/movie.mp4#t=3';
  for (const [status, expected] of [[404,'broken'],[410,'broken'],[403,'unknown'],[429,'unknown'],[500,'unknown'],[200,'unknown']]) {
    assert.equal(await probe(u, { fetch: async (url, options) => {
      assert.equal(url, 'https://media.example/movie.mp4');
      assert.equal(options.method, 'GET');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      return { status, ok: status === 200, headers: new Headers({'content-type':'text/html'}) };
    }}), expected);
  }
  assert.equal(await probe(u,{fetch:async()=>{throw new TypeError('CORS');}}),'unknown');
  assert.equal(await probe(u,{timeoutMs:5,fetch:()=>new Promise(()=>{})}),'unknown');
  assert.equal(await probe(u,{timeoutMs:100,fetch:async()=>{await new Promise(r=>setTimeout(r,15));return new Response(null,{status:206,headers:{'content-type':'video/mp4'}});}}),'reachable');
});

test('batch checks each distinct URL once and waits for the whole list', async () => {
  const videos=[{id:'1',url:'https://a.example/a.mp4'},{id:'2',url:'https://a.example/a.mp4'},{id:'3',url:'https://a.example/b.mp4'}];
  const calls=[];
  const results=await scan(videos, {check:async url=>{calls.push(url);return url.endsWith('a.mp4')?'broken':'unknown';}});
  assert.equal(calls.length,2);
  assert.deepEqual(results.map(x=>[x.id,x.result]),[['1','broken'],['2','broken'],['3','unknown']]);
  const controller=new AbortController(); controller.abort();
  assert.deepEqual(await scan(videos,{signal:controller.signal,check:async()=>assert.fail('cancelled')}),[]);
});

test('moves only still-current broken records, keeps other data and avoids duplicate folders', () => {
  const videos=[{id:'a',url:'https://a.example/a.mp4'},{id:'b',url:'https://a.example/new.mp4'}];
  const meta={a:{folderId:'old',memo:'keep',hidden:true},b:{title:'B'}};
  const evidence=[{id:'a',url:videos[0].url,result:'broken'},{id:'b',url:'https://a.example/old.mp4',result:'broken'}];
  const input={videos,meta,folders:[{id:'old',name:'前のフォルダ'},{id:'existing',name:'リンク切れ'}],evidence,now:10};
  const r=moveToBrokenFolder(input);
  assert.equal(r.moved,1);
  assert.equal(r.folders.length,2);
  assert.deepEqual(r.meta.a,{folderId:'existing',memo:'keep',hidden:true,updatedAt:10});
  assert.equal(r.meta.b,meta.b);
  assert.equal(meta.a.folderId,'old');
  assert.equal(moveToBrokenFolder({...input,meta:r.meta}).moved,0);
});

test('batch recognizes metadata on a cross-origin direct video even when HTTP headers cannot be read', async () => {
  const { checkLink } = require('../video-direct-availability.js');
  let media, released = false;
  const documentRef = { createElement: () => (media = {
    videoWidth: 320,
    load() { if (this.src) queueMicrotask(() => this.onloadedmetadata?.()); },
    removeAttribute() { this.src = ''; released = true; },
  }) };
  const result = await checkLink('https://media.example/cors.mp4', {
    documentRef,
    fetch: async () => { throw new TypeError('CORS blocked'); },
  });
  assert.equal(result,'reachable');
  assert.equal(released,true);
  assert.equal(media.crossOrigin,undefined);
});

test('native failure alone is not a broken verdict, but explicit HTTP 410 still is', async () => {
  const { checkLink } = require('../video-direct-availability.js');
  const documentRef = { createElement: () => ({
    error: { code: 4 },
    load() { if (this.src) queueMicrotask(() => this.onerror?.()); },
    removeAttribute() { this.src = ''; },
  }) };
  const url = 'https://media.example/no-such.mp4';
  for (const [status, expected] of [[403,'unknown'],[410,'broken']]) {
    assert.equal(await checkLink(url, { documentRef, fetch: async () => ({status}) }),expected);
  }
});
