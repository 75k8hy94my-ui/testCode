(function (root) {
  'use strict';

  const MAGIC_TEXT = 'TCMIGR01';
  const BUNDLE_MAGIC_TEXT = 'TCBNDL01';
  const VERSION = 1;
  const KDF_ID = 1; // PBKDF2-HMAC-SHA-256
  const CIPHER_ID = 1; // AES-256-GCM
  const SALT_BYTES = 16;
  const IV_BYTES = 12;
  const TAG_BYTES = 16;
  const FIXED_HEADER_BYTES = 21;
  const HEADER_BYTES = FIXED_HEADER_BYTES + SALT_BYTES;
  const DEFAULT_ITERATIONS = 600000;
  const DEFAULT_CHUNK_BYTES = 1024 * 1024;
  const MAX_CHUNK_BYTES = 4 * 1024 * 1024;
  const ASSET_CHUNK_BYTES = 1024 * 1024;
  const FINAL_PLAINTEXT_BYTES = 12;
  const DEFAULT_MAX_ARCHIVE_BYTES = 256 * 1024 * 1024;
  const MAX_MANIFEST_BYTES = 32 * 1024 * 1024;
  const utf8 = new TextEncoder();
  const secretKeyNames = new Set([
    'password', 'passphrase', 'recoverycode', 'recoverykey', 'rawkey', 'wrappedkey', 'keywrap', 'keywraps', 'token',
    'accesstoken', 'refreshtoken', 'idtoken', 'authorization', 'credential',
    'clientsecret', 'apikey', 'secret', 'sessiontoken', 'sessionid', 'authtoken'
  ]);
  const excludedSyncMetadataKeys = new Set(['vaultsynctombstones', 'synctombstones', 'vaultdeletionjournal']);
  const sensitiveUrlParams = new Set(['token', 'accesstoken', 'refreshtoken', 'authorization', 'auth', 'signature', 'sig', 'apikey', 'xamzsignature', 'xamzcredential', 'xamzsecuritytoken', 'xgoogsignature', 'xgoogcredential', 'xgoogaccesstoken']);

  function getCrypto(value) {
    const cryptoApi = value || root.crypto || globalThis.crypto;
    if (!cryptoApi?.subtle || typeof cryptoApi.getRandomValues !== 'function') throw new Error('Web Crypto is unavailable');
    return cryptoApi;
  }
  function abortError() { const error = new Error('Export cancelled'); error.name = 'AbortError'; return error; }
  function checkAbort(signal) { if (signal?.aborted) throw abortError(); }
  function u32(value) {
    const out = new Uint8Array(4);
    new DataView(out.buffer).setUint32(0, value, false);
    return out;
  }
  function readU32(bytes, offset = 0) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, false); }
  function writeU64(view, offset, value) { view.setBigUint64(offset, BigInt(value), false); }
  function equalText(a, b) { return String(a || '') === String(b || ''); }
  function keyName(value) { return String(value).toLowerCase().replace(/[\s_-]/g, ''); }

  function scrubUrl(value, state) {
    if (!/^https?:\/\//i.test(value)) return value;
    try {
      const url = new URL(value);
      let changed = false;
      for (const key of [...url.searchParams.keys()]) {
        if (sensitiveUrlParams.has(keyName(key))) {
          url.searchParams.delete(key); changed = true;
        }
      }
      if (url.username || url.password) { url.username = ''; url.password = ''; changed = true; }
      if (changed) state.redactedFieldCount += 1;
      return url.href;
    } catch (_) { return value; }
  }

  function scrubSensitiveFields(value, { imageFilesOmitted = false } = {}) {
    const state = { redactedFieldCount: 0 };
    const seen = new WeakSet();
    function visit(input, depth = 0) {
      if (typeof input === 'string') {
        if (imageFilesOmitted && /^\s*data:image\//i.test(input)) return '';
        if (/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/i.test(input) || /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/.test(input)) {
          state.redactedFieldCount += 1;
          return input.replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/ig, 'Bearer [redacted]').replace(/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[redacted token]');
        }
        return scrubUrl(input, state);
      }
      if (input === null || typeof input !== 'object') return input;
      if (depth > 100) throw new Error('Vault data nesting is too deep for export');
      if (seen.has(input)) throw new Error('Vault data contains a cycle and cannot be exported safely');
      seen.add(input);
      let result;
      if (Array.isArray(input)) result = input.map((item) => visit(item, depth + 1));
      else {
        result = {};
        for (const [key, child] of Object.entries(input)) {
          if (excludedSyncMetadataKeys.has(keyName(key))) { state.redactedFieldCount += 1; continue; }
          if (secretKeyNames.has(keyName(key))) { state.redactedFieldCount += 1; continue; }
          result[key] = visit(child, depth + 1);
        }
      }
      seen.delete(input);
      return result;
    }
    return { payload: visit(value), redactedFieldCount: state.redactedFieldCount };
  }

  function extractAssetReferences(payload, { supabaseUrl, userId, validateManifest } = {}) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new TypeError('Vault payload is invalid');
    if (typeof supabaseUrl !== 'string' || !supabaseUrl || typeof userId !== 'string' || !userId) throw new TypeError('owner-scoped storage context is required');
    const base = new URL(supabaseUrl);
    const pathSet = new Set();
    const encryptedObjects = new Map();
    const seen = new WeakSet();
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const addEncryptedPage = (page) => {
      if (!page || typeof page !== 'object' || !uuid.test(page.assetId || '') || !Number.isInteger(page.revision) || page.revision < 1 || !page.manifest) throw new Error('Referenced encrypted manga page metadata is invalid');
      const manifest = typeof validateManifest === 'function' ? validateManifest(page.manifest) : page.manifest;
      const objects = [{ objectId: 'preview', mimeType: manifest.preview.mimeType, expectedBytes: manifest.preview.bytes }];
      for (const level of manifest.zoom.levels) {
        for (const tile of level.tiles) objects.push({ objectId: `L${level.level}:${tile.x}:${tile.y}`, mimeType: tile.mimeType, expectedBytes: tile.bytes });
      }
      for (const object of objects) {
        const assetId = page.assetId.toLowerCase();
        const id = `vault:${assetId}:${page.revision}:${object.objectId}`;
        encryptedObjects.set(id, { id, kind: 'vault-asset', assetId, revision: page.revision, objectId: object.objectId, mimeType: object.mimeType, expectedBytes: object.expectedBytes });
      }
    };
    function addLegacyUrl(value) {
      if (typeof value !== 'string' || !value) return;
      const rawMatch = value.match(/^https?:\/\/[^/?#]+([^?#]*)/i);
      const rawPath = rawMatch ? rawMatch[1] : '';
      const localPrefix = '/storage/v1/object/public/local-manga/';
      const rawAt = rawPath.indexOf(localPrefix);
      if (rawAt >= 0) {
        const rawTail = rawPath.slice(rawAt + localPrefix.length);
        for (const part of rawTail.split('/')) {
          let decoded;
          try { decoded = decodeURIComponent(part); } catch (_) { throw new Error('A local manga reference has invalid path encoding'); }
          if (!decoded || decoded === '.' || decoded === '..' || /[\\/\0]/.test(decoded)) throw new Error('A local manga reference has an unsafe storage path');
        }
      }
      let url;
      try { url = new URL(value); } catch (_) { return; }
      if (url.origin !== base.origin) return;
      const prefix = localPrefix;
      const at = url.pathname.indexOf(prefix);
      if (at < 0) return;
      const rawTail = url.pathname.slice(at + prefix.length);
      const rawSegments = rawTail.split('/');
      if (rawSegments.length < 2) return;
      let segments;
      try { segments = rawSegments.map((part) => decodeURIComponent(part)); } catch (_) { throw new Error('A local manga reference has invalid path encoding'); }
      if (segments[0] !== userId || segments.some((part) => !part || part === '.' || part === '..' || /[\\/\0]/.test(part))) return;
      const path = segments.join('/');
      pathSet.add(path);
    }
    function visit(node) {
      if (typeof node === 'string') { addLegacyUrl(node); return; }
      if (!node || typeof node !== 'object' || seen.has(node)) return;
      seen.add(node);
      if (node.encryptedAssets && node.encryptedAssets.schemaVersion === 1 && Array.isArray(node.encryptedAssets.pages)) {
        for (const page of node.encryptedAssets.pages) addEncryptedPage(page);
      }
      if (!Array.isArray(node)) for (const [key, value] of Object.entries(node)) {
        if (key === 'encryptedAssets') continue;
        visit(value);
      } else node.forEach(visit);
      seen.delete(node);
    }
    visit(payload);
    const local = [...pathSet].sort().map((path) => ({ id: `local:${path}`, kind: 'local-manga', path }));
    return [...local, ...[...encryptedObjects.values()].sort((a, b) => a.id.localeCompare(b.id))];
  }

  function bytesOf(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    return null;
  }
  function asStream(value) {
    if (value?.ok === false) throw new Error('Referenced stored asset could not be downloaded');
    if (value && typeof value.getReader === 'function') return value;
    if (value?.body && typeof value.body.getReader === 'function') return value.body;
    if (value instanceof Blob) return value.stream();
    const bytes = bytesOf(value);
    if (bytes) return new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } });
    throw new Error('Referenced stored asset is unavailable');
  }

  function concat(parts) {
    const length = parts.reduce((total, part) => total + part.byteLength, 0);
    const output = new Uint8Array(length);
    let offset = 0;
    for (const part of parts) { output.set(part, offset); offset += part.byteLength; }
    return output;
  }
  function recordPrefix(index, length) { return concat([u32(index), u32(length)]); }

  function buildBundleStream({ snapshot, references, additionalData = {}, loadAsset, isAuthorized, verifyCurrent, exportedAt, signal, onProgress, imageFilesOmitted = false }) {
    if (!snapshot || !snapshot.payload || !Number.isSafeInteger(Number(snapshot.revision)) || Number(snapshot.revision) < 1) throw new TypeError('A current cloud snapshot is required');
    if (!Array.isArray(references)) throw new TypeError('Asset references must be an array');
    if (references.length && typeof loadAsset !== 'function') throw new TypeError('Asset download helper is required');
    if (imageFilesOmitted && references.length) throw new TypeError('Metadata-only export cannot contain image files');
    const sanitized = scrubSensitiveFields({ payload: snapshot.payload, additionalData }, { imageFilesOmitted });
    const assetEntries = references.map((reference, index) => {
      if (!reference || typeof reference.id !== 'string' || !reference.id || !['local-manga', 'vault-asset'].includes(reference.kind)) throw new TypeError('Asset reference is invalid');
      const entry = reference.kind === 'local-manga'
        ? { id: reference.id, kind: reference.kind, path: String(reference.path || '') }
        : { id: reference.id, kind: reference.kind, assetId: String(reference.assetId || ''), revision: Number(reference.revision), objectId: String(reference.objectId || ''), mimeType: String(reference.mimeType || 'application/octet-stream') };
      return { index, entry, source: reference };
    });
    const manifest = {
      format: 'testcode-migration-bundle', version: VERSION, exportedAt: exportedAt || new Date().toISOString(),
      sourceSnapshot: { revision: Number(snapshot.revision), updatedAt: typeof snapshot.updatedAt === 'string' ? snapshot.updatedAt : null },
      payload: sanitized.payload.payload,
      applicationData: sanitized.payload.additionalData,
      assets: assetEntries.map(({ entry }) => entry),
      security: {
        encryption: 'outer-tcmigr01-aes-256-gcm', redactedFieldCount: sanitized.redactedFieldCount,
        externalUrlsAreReferencesOnly: true,
        ...(imageFilesOmitted ? { imageFilesOmitted: true } : {}),
        excludedSources: ['manga_reader_vault_history', 'testcode_statute_vaults']
      }
    };
    const manifestBytes = utf8.encode(JSON.stringify(manifest));
    if (manifestBytes.byteLength > MAX_MANIFEST_BYTES) throw new Error('Vault metadata exceeds the safe export limit');
    const prefix = new Uint8Array(12 + manifestBytes.byteLength);
    prefix.set(utf8.encode(BUNDLE_MAGIC_TEXT), 0);
    prefix.set(u32(manifestBytes.byteLength), 8);
    prefix.set(manifestBytes, 12);
    const ensure = () => {
      checkAbort(signal);
      if (typeof isAuthorized === 'function' && isAuthorized() !== true) throw new Error('Vault locked or protected-data access was lost during export');
    };
    async function* source() {
      ensure();
      yield prefix;
      let completedFiles = 0;
      for (const asset of assetEntries) {
        ensure();
        yield recordPrefix(asset.index, 0xffffffff);
        const loaded = await loadAsset(asset.source, { signal });
        ensure();
        const stream = asStream(loaded);
        const reader = stream.getReader();
        try {
          while (true) {
            ensure();
            const { value, done } = await reader.read();
            if (done) break;
            const chunk = bytesOf(value);
            if (!chunk) throw new Error('Stored asset returned invalid binary data');
            for (let offset = 0; offset < chunk.byteLength; offset += ASSET_CHUNK_BYTES) {
              ensure();
              const part = chunk.subarray(offset, Math.min(chunk.byteLength, offset + ASSET_CHUNK_BYTES));
              yield recordPrefix(asset.index, part.byteLength);
              try { yield part; } finally { part.fill(0); }
            }
          }
        } catch (error) {
          try { await reader.cancel(error); } catch (_) {}
          throw error;
      } finally { try { reader.releaseLock(); } catch (_) {} }
        yield recordPrefix(asset.index, 0);
        completedFiles += 1;
        onProgress?.({ phase: 'download', completedFiles, totalFiles: assetEntries.length });
      }
      ensure();
      if (typeof verifyCurrent === 'function' && await verifyCurrent(Number(snapshot.revision)) !== true) throw new Error('Cloud snapshot changed during export; download was stopped');
      ensure();
      yield u32(0xffffffff);
    }
    const iterator = source();
    return new ReadableStream({
      async pull(controller) {
        try {
          const next = await iterator.next();
          if (next.done) controller.close(); else controller.enqueue(next.value);
        } catch (error) { controller.error(error); }
      },
      async cancel(reason) { try { await iterator.return(reason); } catch (_) {} }
    });
  }

  function createEncryptedContainer(plaintext, { passphrase, crypto: cryptoOption, signal, chunkBytes = DEFAULT_CHUNK_BYTES, maxBytes = DEFAULT_MAX_ARCHIVE_BYTES, iterations = DEFAULT_ITERATIONS } = {}) {
    if (typeof passphrase !== 'string' || passphrase.length < 12) throw new Error('Export passphrase must be at least 12 characters');
    if (!Number.isSafeInteger(chunkBytes) || chunkBytes < 1 || chunkBytes > MAX_CHUNK_BYTES) throw new RangeError('Encryption chunk size is invalid');
    if (!Number.isSafeInteger(maxBytes) || maxBytes < HEADER_BYTES + 64) throw new RangeError('Archive size limit is invalid');
    if (!Number.isSafeInteger(iterations) || iterations < 100000 || iterations > 2000000) throw new RangeError('PBKDF2 iteration count is invalid');
    const cryptoApi = getCrypto(cryptoOption);
    if (!plaintext || typeof plaintext.getReader !== 'function') throw new TypeError('Plaintext must be a ReadableStream');
    const salt = cryptoApi.getRandomValues(new Uint8Array(SALT_BYTES));
    const fixed = new Uint8Array(FIXED_HEADER_BYTES);
    fixed.set(utf8.encode(MAGIC_TEXT), 0);
    fixed[8] = VERSION; fixed[9] = KDF_ID; fixed[10] = CIPHER_ID; fixed[11] = SALT_BYTES; fixed[12] = IV_BYTES;
    new DataView(fixed.buffer).setUint32(13, iterations, false);
    new DataView(fixed.buffer).setUint32(17, chunkBytes, false);
    const header = concat([fixed, salt]);
    async function deriveKey() {
      const material = await cryptoApi.subtle.importKey('raw', utf8.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
      return cryptoApi.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    }
    async function* encryptedParts() {
      let reader = null;
      let pending = null;
      try {
        checkAbort(signal);
        const key = await deriveKey();
        reader = plaintext.getReader();
        yield header;
        pending = new Uint8Array(chunkBytes);
        let used = 0, index = 0, totalPlain = 0, totalArchive = header.byteLength;
        const encryptRecord = async (part, isFinal = false) => {
          checkAbort(signal);
          const length = isFinal ? 0 : part.byteLength;
          const pre = recordPrefix(index, length);
          const iv = cryptoApi.getRandomValues(new Uint8Array(IV_BYTES));
          const aad = concat([header, pre, Uint8Array.of(isFinal ? 255 : 1)]);
          const ciphertext = new Uint8Array(await cryptoApi.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, key, part));
          const record = concat([pre, iv, ciphertext]);
          if (totalArchive + record.byteLength > maxBytes) throw new Error('Migration archive exceeds the configured size limit; no partial file was downloaded');
          totalArchive += record.byteLength;
          index += 1;
          return record;
        };
        while (true) {
          checkAbort(signal);
          const { value, done } = await reader.read();
          if (done) break;
          const incoming = bytesOf(value);
          if (!incoming) throw new Error('Bundle stream yielded invalid bytes');
          let offset = 0;
          while (offset < incoming.byteLength) {
            checkAbort(signal);
            const take = Math.min(chunkBytes - used, incoming.byteLength - offset);
            // Reserve room for one GCM record overhead and the authenticated terminal marker.
            if (totalArchive + used + take + 80 > maxBytes) throw new Error('Migration archive exceeds the configured size limit; no partial file was downloaded');
            pending.set(incoming.subarray(offset, offset + take), used);
            used += take; offset += take; totalPlain += take;
            if (used === chunkBytes) {
              const fullRecord = await encryptRecord(pending);
              pending.fill(0);
              yield fullRecord;
              pending = new Uint8Array(chunkBytes); used = 0;
            }
          }
        }
        if (used) {
          const finalRecord = await encryptRecord(pending.subarray(0, used));
          pending.fill(0);
          yield finalRecord;
        }
        checkAbort(signal);
        const final = new Uint8Array(FINAL_PLAINTEXT_BYTES);
        const finalView = new DataView(final.buffer);
        finalView.setUint32(0, index, false); writeU64(finalView, 4, totalPlain);
        const finalRecord = await encryptRecord(final, true);
        final.fill(0);
        yield finalRecord;
      } catch (error) {
        if (reader) { try { await reader.cancel(error); } catch (_) {} }
        throw error;
      } finally { pending?.fill(0); if (reader) { try { await reader.cancel(); } catch (_) {} try { reader.releaseLock(); } catch (_) {} } }
    }
    const iterator = encryptedParts();
    return new ReadableStream({
      async pull(controller) { try { const next = await iterator.next(); if (next.done) controller.close(); else controller.enqueue(next.value); } catch (error) { controller.error(error); } },
      async cancel(reason) { try { await iterator.return(reason); } catch (_) {} }
    });
  }

  function createMigrationBundle(options = {}) {
    const plaintext = buildBundleStream(options);
    return createEncryptedContainer(plaintext, options);
  }

  const api = Object.freeze({
    MAGIC_TEXT, BUNDLE_MAGIC_TEXT, VERSION, KDF_ID, CIPHER_ID, SALT_BYTES, IV_BYTES, TAG_BYTES,
    FIXED_HEADER_BYTES, HEADER_BYTES, DEFAULT_ITERATIONS, DEFAULT_CHUNK_BYTES, MAX_CHUNK_BYTES,
    ASSET_CHUNK_BYTES, FINAL_PLAINTEXT_BYTES, DEFAULT_MAX_ARCHIVE_BYTES, MAX_MANIFEST_BYTES,
    scrubSensitiveFields, extractAssetReferences, buildBundleStream, createEncryptedContainer, createMigrationBundle
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.TestCodeMigrationExportFormat = api;
})(typeof window !== 'undefined' ? window : globalThis);
