import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import Export from '../migration-export-format.js';

const cryptoRef = globalThis.crypto || webcrypto;
const encoder = new TextEncoder();

function u32(bytes, offset) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, false); }

async function readEncrypted(stream, passphrase) {
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  assert.equal(new TextDecoder().decode(bytes.subarray(0, 8)), Export.MAGIC_TEXT);
  assert.equal(bytes[8], Export.VERSION);
  const fixedLength = Export.FIXED_HEADER_BYTES;
  const saltLength = bytes[11];
  const ivLength = bytes[12];
  const iterations = u32(bytes, 13);
  const chunkBytes = u32(bytes, 17);
  assert.equal(ivLength, 12);
  const header = bytes.subarray(0, fixedLength + saltLength);
  const salt = bytes.subarray(fixedLength, fixedLength + saltLength);
  const base = await cryptoRef.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await cryptoRef.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base,
    { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  let cursor = header.byteLength, expectedIndex = 0, total = 0;
  const plain = [];
  while (cursor < bytes.byteLength) {
    const prefix = bytes.subarray(cursor, cursor + 8); cursor += 8;
    const index = u32(prefix, 0), length = u32(prefix, 4);
    const iv = bytes.subarray(cursor, cursor + ivLength); cursor += ivLength;
    const cipherLength = (length || Export.FINAL_PLAINTEXT_BYTES) + Export.TAG_BYTES;
    const ciphertext = bytes.subarray(cursor, cursor + cipherLength); cursor += cipherLength;
    assert.equal(index, expectedIndex);
    const kind = length === 0 ? 255 : 1;
    const aad = new Uint8Array(header.byteLength + prefix.byteLength + 1);
    aad.set(header); aad.set(prefix, header.byteLength); aad[aad.length - 1] = kind;
    const value = new Uint8Array(await cryptoRef.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, ciphertext));
    if (length === 0) {
      assert.equal(cursor, bytes.byteLength);
      const view = new DataView(value.buffer, value.byteOffset, value.byteLength);
      assert.equal(view.getUint32(0, false), expectedIndex);
      assert.equal(Number(view.getBigUint64(4, false)), total);
      break;
    }
    assert.equal(value.byteLength, length);
    assert.ok(length <= chunkBytes);
    plain.push(value); total += value.byteLength; expectedIndex++;
  }
  return { bytes, plaintext: Buffer.concat(plain.map((part) => Buffer.from(part))) };
}

test('v1 container binds header and chunk ordering, then authenticates a final byte/count marker', async () => {
  const input = [encoder.encode('metadata with harmless URL'), Uint8Array.from({ length: 70000 }, (_, i) => i % 251)];
  const stream = Export.createEncryptedContainer(new ReadableStream({
    start(controller) { for (const chunk of input) controller.enqueue(chunk); controller.close(); }
  }), { passphrase: 'separate-export-passphrase', crypto: cryptoRef, chunkBytes: 4096 });
  const result = await readEncrypted(stream, 'separate-export-passphrase');
  assert.equal(result.plaintext.byteLength, input.reduce((sum, item) => sum + item.byteLength, 0));
  assert.deepEqual(new Uint8Array(result.plaintext.subarray(0, input[0].length)), input[0]);
  assert.equal(result.bytes.includes(encoder.encode('metadata with harmless URL')[0]), true);
  const altered = result.bytes.slice(); altered[18] ^= 1;
  await assert.rejects(() => readEncrypted(new Blob([altered]).stream(), 'separate-export-passphrase'));
  await assert.rejects(() => readEncrypted(new Blob([result.bytes.subarray(0, result.bytes.length - 1)]).stream(), 'separate-export-passphrase'));
});

test('v1 archive rejects oversize, missing passphrase, and aborts without emitting a final marker', async () => {
  const source = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(1024)); c.close(); } });
  assert.throws(() => Export.createEncryptedContainer(source, { passphrase: 'short', crypto: cryptoRef }), /12/);
  const tooBig = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(64)); c.close(); } });
  const stream = Export.createEncryptedContainer(tooBig, { passphrase: 'separate-export-passphrase', crypto: cryptoRef, maxBytes: 110 });
  await assert.rejects(() => new Response(stream).arrayBuffer(), /limit|size|large/i);
  const controller = new AbortController();
  const delayed = new ReadableStream({ async pull(c) { await new Promise((resolve) => setTimeout(resolve, 15)); c.enqueue(new Uint8Array(64)); } });
  const cancelled = Export.createEncryptedContainer(delayed, { passphrase: 'separate-export-passphrase', crypto: cryptoRef, signal: controller.signal });
  const reader = cancelled.getReader(); await reader.read(); controller.abort();
  await assert.rejects(() => reader.read(), /abort|cancel/i);
});

test('bundle stream preserves unknown owner payload fields, references external URLs, embeds legacy and decrypted asset bytes, and omits secrets', async () => {
  const payload = {
    folders: [{ id: 'f1', title: 'Folder', futureField: { retain: true } }],
    items: [{ id: 'm1', pages: ['https://project.supabase.co/storage/v1/object/public/local-manga/u1/book/1.jpg', 'https://example.test/page.jpg'],
      encryptedAssets: { schemaVersion: 1, pages: [{ assetId: 'asset-a', revision: 2, manifest: { preview: { mimeType: 'image/jpeg', bytes: 3 } } }] } }],
    videos: [{ id: 'v', url: 'https://example.test/watch?v=123' }], lastPages: { m1: 4 }, access_token: 'must-not-leak', unknownFuture: { token: 'must-not-leak-either' }
  };
  const references = [
    { kind: 'local-manga', path: 'u1/book/1.jpg', id: 'local:1' },
    { kind: 'vault-asset', path: null, id: 'vault:asset-a:2:preview', assetId: 'asset-a', revision: 2, objectId: 'preview', mimeType: 'image/jpeg' }
  ];
  const bundle = Export.createMigrationBundle({
    snapshot: { payload, revision: 7, updatedAt: '2026-01-01T00:00:00Z' }, references,
    loadAsset: async (ref) => ref.kind === 'local-manga' ? new Blob([Uint8Array.of(1,2,3)], { type: 'image/jpeg' }) : Uint8Array.of(4,5,6),
    passphrase: 'separate-export-passphrase', crypto: cryptoRef,
    verifyCurrent: async () => true,
    isAuthorized: () => true,
    exportedAt: '2026-01-02T00:00:00.000Z'
  });
  const opened = await readEncrypted(bundle, 'separate-export-passphrase');
  const plain = opened.plaintext;
  assert.equal(new TextDecoder().decode(plain.subarray(0, 8)), Export.BUNDLE_MAGIC_TEXT);
  const manifestLength = u32(plain, 8);
  const manifest = JSON.parse(new TextDecoder().decode(plain.subarray(12, 12 + manifestLength)));
  assert.equal(manifest.sourceSnapshot.revision, 7);
  assert.equal(manifest.payload.folders[0].futureField.retain, true);
  assert.equal(manifest.payload.videos[0].url, 'https://example.test/watch?v=123');
  assert.equal('access_token' in manifest.payload, false);
  assert.equal('token' in manifest.payload.unknownFuture, false);
  assert.equal(manifest.security.redactedFieldCount, 2);
  assert.deepEqual(manifest.security.excludedSources, ['manga_reader_vault_history', 'testcode_statute_vaults']);
  const scrubbedSyncMarkers = Export.scrubSensitiveFields({ vaultSyncTombstones: ['/items/old'] });
  assert.equal('vaultSyncTombstones' in scrubbedSyncMarkers.payload, false);
  const scrubbedKeys = Export.scrubSensitiveFields({ wrapped_key: 'wrapped-secret', refresh_token: 'refresh-secret' });
  assert.deepEqual(scrubbedKeys.payload, {});
  const records = plain.subarray(12 + manifestLength);
  assert.ok(records.includes(1) && records.includes(6));
});

test('bundle fails closed on missing files, locked/logout state, stale cloud revision, and archive cap', async () => {
  const base = {
    snapshot: { payload: { items: [] }, revision: 9 }, references: [{ id: 'missing', kind: 'local-manga', path: 'u1/missing.jpg' }],
    loadAsset: async () => null, passphrase: 'separate-export-passphrase', crypto: cryptoRef,
    verifyCurrent: async () => true, isAuthorized: () => true
  };
  const missing = await Export.createMigrationBundle(base);
  await assert.rejects(() => new Response(missing).arrayBuffer(), /missing|unavailable|download/i);
  const locked = await Export.createMigrationBundle({ ...base, references: [], isAuthorized: () => false });
  await assert.rejects(() => new Response(locked).arrayBuffer(), /locked|authorized|access/i);
  const stale = await Export.createMigrationBundle({ ...base, references: [], verifyCurrent: async () => false });
  await assert.rejects(() => new Response(stale).arrayBuffer(), /revision|snapshot|changed/i);
  const bounded = await Export.createMigrationBundle({ ...base, references: [], snapshot: { payload: { text: 'x'.repeat(4096) }, revision: 9 }, maxBytes: 128 });
  await assert.rejects(() => new Response(bounded).arrayBuffer(), /limit|size|large/i);
});

test('asset discovery includes only current-owner local files and every validated encrypted preview/tile', () => {
  const owner = '123e4567-e89b-42d3-a456-426614174000';
  const asset = '123e4567-e89b-42d3-a456-426614174001';
  const manifest = { schemaVersion: 1, compressionProfileVersion: 1,
    preview: { width: 10, height: 10, mimeType: 'image/jpeg', bytes: 20 },
    zoom: { tileSize: 256, levels: [{ level: 0, width: 256, height: 256, columns: 1, rows: 1,
      tiles: [{ x: 0, y: 0, pixelX: 0, pixelY: 0, width: 256, height: 256, bytes: 30, mimeType: 'image/webp' }] }] } };
  const payload = { items: [{ pages: [
    `https://vault.test/storage/v1/object/public/local-manga/${owner}/comic/one.jpg`,
    `https://vault.test/storage/v1/object/public/local-manga/other-owner/private.jpg`,
    'https://external.test/image.jpg'
  ], encryptedAssets: { schemaVersion: 1, pages: [{ assetId: asset, revision: 4, manifest }] } }] };
  const refs = Export.extractAssetReferences(payload, { supabaseUrl: 'https://vault.test', userId: owner, validateManifest: (value) => value });
  assert.deepEqual(refs.map((ref) => ref.id), [
    `local:${owner}/comic/one.jpg`, `vault:${asset}:4:L0:0:0`, `vault:${asset}:4:preview`
  ].sort((a, b) => a.localeCompare(b)));
  assert.equal(refs.filter((ref) => ref.kind === 'vault-asset').length, 2);
  assert.throws(() => Export.extractAssetReferences({ items: [{ pages: [`https://vault.test/storage/v1/object/public/local-manga/${owner}/../elsewhere.jpg`] }] }, {
    supabaseUrl: 'https://vault.test', userId: owner
  }), /path|encoding|storage/i);
});

test('assets referenced by separately stored decrypted application chunks are included too', () => {
  const owner = '123e4567-e89b-42d3-a456-426614174000';
  const asset = '123e4567-e89b-42d3-a456-426614174001';
  const manifest = { schemaVersion: 1, compressionProfileVersion: 1,
    preview: { width: 10, height: 10, mimeType: 'image/jpeg', bytes: 20 },
    zoom: { tileSize: 256, levels: [] } };
  const refs = Export.extractAssetReferences({ payload: {}, applicationData: { encryptedChunks: [{ payload: {
    page: { url: `https://vault.test/storage/v1/object/public/local-manga/${owner}/legacy/chunk-image.png` },
    encryptedAssets: { schemaVersion: 1, pages: [{ assetId: asset, revision: 2, manifest }] }
  } }] } }, { supabaseUrl: 'https://vault.test', userId: owner, validateManifest: (value) => value });
  assert.ok(refs.some((ref) => ref.kind === 'local-manga' && ref.path === `${owner}/legacy/chunk-image.png`));
  assert.ok(refs.some((ref) => ref.kind === 'vault-asset' && ref.assetId === asset && ref.objectId === 'preview'));
});

test('metadata-only export keeps URLs and settings, removes inlined image bytes, and has no image records', async () => {
  const url = 'https://external.example/page.jpg';
  const input = Export.createMigrationBundle({
    snapshot: {revision: 1, payload: {items:[{pages:[url], cover:'data:image/png;base64,QUJD', encryptedAssets:{schemaVersion:1,pages:[]}}], settings:{direction:'rtl'}}},
    references: [], imageFilesOmitted: true, additionalData:{encryptedChunks:[{payload:{cover:'data:image/jpeg;base64,QUJD'}}]},
    passphrase:'fixture-passphrase', crypto:cryptoRef,
  });
  const { plaintext } = await readEncrypted(input,'fixture-passphrase');
  const size = u32(plaintext,8);
  const manifest = JSON.parse(plaintext.subarray(12,12+size));
  assert.equal(manifest.security.imageFilesOmitted,true);
  assert.deepEqual(manifest.assets,[]);
  assert.deepEqual(manifest.payload.items[0].pages,[url]);
  assert.deepEqual(manifest.payload.items[0].encryptedAssets,{schemaVersion:1,pages:[]});
  assert.equal(manifest.payload.items[0].cover,'');
  assert.equal(manifest.applicationData.encryptedChunks[0].payload.cover,'');
  assert.equal(manifest.payload.settings.direction,'rtl');
  assert.equal(plaintext.length,12+size+4);
  assert.equal(u32(plaintext,12+size),0xffffffff);
});
