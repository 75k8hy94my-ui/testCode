import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ExportFormat from '../migration-export-format.js';

const pageSource = fs.readFileSync(new URL('../migration-export-page.js', import.meta.url), 'utf8');
const vaultSource = fs.readFileSync(new URL('../vault-session.js', import.meta.url), 'utf8');
const syncSource = fs.readFileSync(new URL('../sync.html', import.meta.url), 'utf8');
const navSource = fs.readFileSync(new URL('../app-desktop-rail.js', import.meta.url), 'utf8');

function pageApi() {
  const context = { URL, URLSearchParams, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, Blob, ReadableStream, Response, setTimeout, clearTimeout, AbortController, fetch: globalThis.fetch };
  context.window = context;
  vm.runInNewContext(pageSource, context);
  return context.TestCodeMigrationExportPage;
}

test('separate encrypted application rows are paged owner-only, decrypted in memory, and reject ambiguity', async () => {
  const page = pageApi();
  const owner = '123e4567-e89b-42d3-a456-426614174000';
  const chunkId = '123e4567-e89b-42d3-a456-426614174001';
  const calls = [];
  const vault = { api: async (path, options) => { calls.push({ path, options }); return calls.length === 1
    ? [{ user_id: owner, chunk_id: chunkId, payload: { ciphertext: 'cipher' }, revision: 4, updated_at: '2026-12-17T00:00:00Z', deleted_at: null }]
    : []; } };
  const data = await page.readCurrentEncryptedChunks({
    vault, ownerId: owner, tokenProvider: () => 'synthetic-token', masterKey: Uint8Array.of(9), batchSize: 1,
    isAuthorized: () => true,
    cryptoApi: { decryptChunk: async (key, id, envelope) => { assert.deepEqual([...key], [9]); assert.equal(id, chunkId); assert.deepEqual(envelope, { ciphertext: 'cipher' }); return { notes: ['kept'] }; } },
  });
  assert.equal(JSON.stringify(data), JSON.stringify([{ chunkId, revision: 4, updatedAt: '2026-12-17T00:00:00Z', payload: { notes: ['kept'] } }]));
  assert.match(calls[0].path, /user_id=eq\.123e4567-e89b-42d3-a456-426614174000/);
  assert.match(calls[0].path, /deleted_at=is\.null/);
  assert.equal(calls[0].options.cache, 'no-store');
  await assert.rejects(page.readCurrentEncryptedChunks({ vault, ownerId: owner, tokenProvider: () => 'x', masterKey: Uint8Array.of(1), cryptoApi: {}, isAuthorized: () => false }), /unavailable|safe export/i);
  await assert.rejects(page.readCurrentEncryptedChunks({
    vault: { api: async () => [{ user_id: owner, chunk_id: chunkId, payload: {}, revision: 0, deleted_at: null }] }, ownerId: owner,
    tokenProvider: () => 'x', masterKey: Uint8Array.of(1), isAuthorized: () => true,
    cryptoApi: { decryptChunk: async () => ({}) },
  }), /malformed|duplicated/i);
});

test('read-only export route bypasses automatic sync and ordinary unlock, and remains separate from legacy backup behavior', () => {
  const exportFn = vaultSource.match(/async function readLatestSnapshotForMigration\([\s\S]*?\n  async function verifyLatestSnapshotForMigration/);
  assert.ok(exportFn);
  assert.doesNotMatch(exportFn[0], /withSession\(|syncLatest\(|saveLocalChanges\(|applyToLocalStorage\(|setMeta\(|writeDeletionJournal\(/);
  const finalCheck = vaultSource.match(/async function verifyLatestSnapshotForMigration\([\s\S]*?\n  async function previewVaultHistoryRestore/);
  assert.ok(finalCheck);
  assert.match(vaultSource, /if \(!window\.TestCodeMigrationExportMode && typeof window\.addEventListener === 'function'\)/);
  assert.match(vaultSource, /if \(!window\.TestCodeMigrationExportMode && window\.document/);
  assert.ok(syncSource.indexOf('TestCodeMigrationExportMode =') < syncSource.indexOf('vault-session.js'));
  assert.ok(syncSource.indexOf('migration-export-page.js') < syncSource.indexOf('if (window.TestCodeMigrationExportMode)'));
  assert.match(navSource, /label: 'バックアップ', href: 'sync\.html'/);
  assert.match(navSource, /label: '移行用一括ＤＬ', href: 'sync\.html\?migration=1'/);
  assert.doesNotMatch(syncSource.slice(syncSource.indexOf("if (window.TestCodeMigrationExportMode)"), syncSource.indexOf("const { buildFromLocalStorage")), /MangaVault\.initialize\(|initializeWithPasskey\(/);
});

test('synthetic already-unlocked old-profile route creates encrypted download without storage writes or auth export', async () => {
  const elements = new Map();
  const writes = [];
  const downloads = [];
  const requests = [];
  let assetReads = 0;
  class SyntheticURL extends URL {
    static createObjectURL(blob) { root.blob = blob; return 'blob:synthetic-export'; }
    static revokeObjectURL(url) { root.revoked = url; }
  }
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, { id, hidden: false, value: '', disabled: false, textContent: '', dataset: {}, handlers: {},
      addEventListener(type, fn) { this.handlers[type] = fn; } });
    return elements.get(id);
  };
  const root = {
    URL: SyntheticURL,
    document: { getElementById: get, createElement: () => ({ click() { downloads.push(this); } }) },
    location: { replace: (url) => { root.redirect = url; } },
    addEventListener() {},
    setTimeout, clearTimeout,
    crypto: globalThis.crypto,
    AbortController,
    Response,
    MangaVault: {
      loadSession: () => ({ user: { id: '123e4567-e89b-42d3-a456-426614174000', email: 'owner@example.test' }, access_token: 'never-export-this', expires_at: Date.now() / 1000 + 3600 }),
      sessionIsFresh: () => true,
      loadActive: () => ({ rawKey: Uint8Array.of(3), keyWraps: { keyWrap: 'must-not-export' } }),
      hasPendingLocalChanges: () => false,
      readLatestSnapshotForMigration: async () => ({ payload: { folders: [], items: [{ page: 'https://vault.test/storage/v1/object/public/local-manga/123e4567-e89b-42d3-a456-426614174000/page.jpg' }], access_token: 'must-not-export' }, revision: 2, updatedAt: '2026-12-17T00:00:00.000Z' }),
      verifyLatestSnapshotForMigration: async () => true,
      api: async (path, options) => { requests.push({ path, options }); return []; },
    },
    MangaReaderMediaAccess: { canReadProtectedData: () => true },
    TestCodeGuest: { isActive: () => false },
    EncryptedChunkCrypto: { decryptChunk: async () => ({}) },
    EncryptedAssetReader: { validateManifest: (value) => value },
    fetch: async () => { assetReads++; throw new Error('Images must not be downloaded'); },
    EncryptedAssetStorage: { createStorageTransport: () => { throw new Error('Images must not be accessed'); } },
    MANGA_READER_SUPABASE: { url: 'https://vault.test', publishableKey: 'public-test-key' },
    TestCodeMigrationExportFormat: ExportFormat,
    localStorage: { getItem() { return null; }, setItem(...args) { writes.push(args); } },
  };
  root.window = root;
  vm.runInNewContext(pageSource, root);
  await root.TestCodeMigrationExportPage.start();
  assert.equal(root.redirect, undefined);
  assert.equal(get('migrationExportView').hidden, false);
  assert.equal(get('unlockView').hidden, true);
  get('migrationPassphrase').value = 'Synthetic-only-passphrase!';
  get('migrationPassphraseConfirm').value = 'Synthetic-only-passphrase!';
  await get('migrationExportStart').handlers.click();
  assert.notEqual(get('migrationExportStatus').dataset.error, 'true', get('migrationExportStatus').textContent);
  assert.equal(downloads.length, 0, 'preparing must not trigger an asynchronous download');
  assert.equal(get('migrationExportSave').hidden, false);
  get('migrationExportSave').handlers.click();
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].download, 'testcode-migration-v1.tcmigrate');
  assert.equal(get('migrationPassphrase').value, '');
  assert.equal(writes.length, 0);
  assert.equal(assetReads, 0);
  assert.equal(requests.length, 2);
  assert.ok(requests.every((request) => /manga_reader_encrypted_chunks/.test(request.path) && request.options.method !== 'POST'));
  assert.equal(root.revoked, undefined, 'do not revoke the URL while the browser is still saving');
  const output = new Uint8Array(await root.blob.arrayBuffer());
  assert.equal(new TextDecoder().decode(output.subarray(0, 8)), ExportFormat.MAGIC_TEXT);
  assert.equal(new TextDecoder().decode(output).includes('must-not-export'), false);
  assert.equal(new TextDecoder().decode(output).includes('never-export-this'), false);
});

test('signed-in export waits for first IP verdict, blocks a denial, and enables only on confirmed allowance', async () => {
  const elements = new Map();
  const events = new Map();
  let verdict = 'pending', redirects = 0, vaultReads = 0;
  const get = id => {
    if (!elements.has(id)) elements.set(id, { hidden: true, disabled: false, value: '', dataset: {}, addEventListener(name, fn) { this[name] = fn; } });
    return elements.get(id);
  };
  const doc = { getElementById: get, addEventListener(name, fn) { events.set(name, fn); } };
  const root = {
    AbortController, setTimeout, clearTimeout, document: doc, location: { replace() { redirects++; } }, addEventListener() {},
    MANGA_READER_SUPABASE: { url: 'https://vault.test', publishableKey: 'public' }, TestCodeMigrationExportFormat: {},
    MangaVault: { loadSession: () => ({ user: { id: 'fixture' } }), sessionIsFresh: () => true, loadActive: () => ({}), hasPendingLocalChanges: () => false,
      readLatestSnapshotForMigration() { vaultReads++; throw new Error('test sentinel'); } },
    MangaReaderMediaAccess: { canReadProtectedData: () => verdict === 'allowed', getStatus: () => verdict },
  };
  root.window = root;
  vm.runInNewContext(pageSource, root);
  await root.TestCodeMigrationExportPage.start();
  assert.equal(redirects, 0, 'pending IP lookup should not cause redirect');
  assert.equal(get('migrationExportView').hidden, false);
  assert.equal(get('migrationExportStart').disabled, true);
  assert.notEqual(get('migrationExportStatus').textContent, '');
  verdict = 'blocked'; events.get('manga-reader-vpn-status')();
  assert.equal(get('migrationExportStart').disabled, true);
  get('migrationPassphrase').value = get('migrationPassphraseConfirm').value = 'synthetic-phrase';
  await get('migrationExportStart').click();
  assert.equal(vaultReads, 0);
  verdict = 'allowed'; events.get('manga-reader-vpn-status')();
  assert.equal(get('migrationExportStart').disabled, false);
  get('migrationPassphrase').value = get('migrationPassphraseConfirm').value = 'synthetic-phrase';
  await get('migrationExportStart').click();
  assert.equal(vaultReads, 1);
  verdict = 'blocked'; events.get('manga-reader-vpn-status')();
  assert.equal(get('migrationExportStart').disabled, true);
});
test('read retry recovers from transient fetch failures without retrying permission denials', async () => {
  const page = pageApi();
  let attempts = 0;
  const opts = { label: 'Fixture', retryDelayMs: 0, timeoutMs: 40 };
  assert.equal(await page.readCloud(async () => { if (++attempts === 1) throw new TypeError('Failed to fetch'); return 12; }, opts), 12);
  assert.equal(attempts, 2);
  attempts = 0;
  await assert.rejects(page.readCloud(async () => { attempts++; throw Object.assign(new Error('sensitive-path'), { status: 403 }); }, opts), e => /403/.test(e.message) && !e.message.includes('sensitive-path'));
  assert.equal(attempts, 1);
});

test('read timeout aborts a stalled request and user cancellation never retries', async () => {
  const page = pageApi();
  const parent = new AbortController();
  let attempts = 0, signals = [];
  await assert.rejects(page.readCloud(signal => { attempts++; signals.push(signal); return new Promise(() => {}); }, { label: 'Fixture', timeoutMs: 15, retryDelayMs: 0 }), /Fixture/);
  assert.equal(attempts, 2);
  assert.ok(signals.every(signal => signal.aborted));
  let explicit = 0;
  const work = page.readCloud(() => { explicit++; return new Promise(() => {}); }, { signal: parent.signal, timeoutMs: 1000 });
  parent.abort();
  await assert.rejects(work, e => e.name === 'AbortError');
  assert.equal(explicit, 1);
});
