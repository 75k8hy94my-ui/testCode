(function (root) {
  'use strict';
  const MAX_ARCHIVE_BYTES = 256 * 1024 * 1024;
  const MAX_ENCRYPTED_OBJECT_BYTES = 32 * 1024 * 1024;
  const MAX_CHUNK_ROWS = 5000;
  const MAX_CHUNK_DATA_BYTES = 16 * 1024 * 1024;
  const MAX_ENCRYPTED_CHUNK_ROW_BYTES = 1024 * 1024;
  const LOCAL_BUCKET = 'local-manga';


  function abortError() {
    return Object.assign(new Error('Export cancelled'), { name: 'AbortError' });
  }

  async function readCloud(operation, { signal, label = 'クラウド', timeoutMs = 20000, retryDelayMs = 350, attempts = 2, isAuthorized, onRetry } = {}) {
    for (let attempt = 1; attempt <= attempts; attempt++) {
      if (signal?.aborted) throw abortError();
      if (isAuthorized && !isAuthorized()) throw new Error('保護データにアクセスできなくなりました。再度解除してください。');
      const request = new AbortController();
      let timer, cancel;
      const interrupted = new Promise((_, reject) => {
        cancel = () => { reject(abortError()); request.abort(); };
        signal?.addEventListener('abort', cancel, { once: true });
        timer = setTimeout(() => {
          reject(Object.assign(new Error('Read timed out'), { name: 'TimeoutError' }));
          request.abort();
        }, timeoutMs);
      });
      let error;
      try {
        const result = await Promise.race([interrupted, new Promise((resolve) => resolve(operation(request.signal)))]);
        if (signal?.aborted) throw abortError();
        return result;
      } catch (caught) {
        if (signal?.aborted || caught?.name === 'AbortError') throw abortError();
        error = caught;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
      }
      const code = Number(error?.status);
      const transient = error?.name === 'TimeoutError' || error?.name === 'TypeError'
        || [408, 429, 500, 502, 503, 504].includes(code);
      if (transient && attempt < attempts) {
        onRetry?.(label);
        if (retryDelayMs) {
          await new Promise((resolve, reject) => {
            if (signal?.aborted) { reject(abortError()); return; }
            const stop = () => { clearTimeout(delay); reject(abortError()); };
            const delay = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, retryDelayMs);
            signal?.addEventListener('abort', stop, { once: true });
          });
        }
        continue;
      }
      if (code) throw new Error(label + 'の取得に失敗しました（HTTP ' + code + '）。');
      if (transient) throw new Error(label + (error.name === 'TimeoutError'
        ? 'の通信が応答しなかったため中止しました。'
        : 'の通信が切断されたか、接続できなかったため中止しました。') + ' 接続を確認してやり直してください。');
      throw error;
    }
  }

  function makeOwnerPath(path, ownerId) {
    if (typeof path !== 'string' || !path || path.startsWith('/') || path.includes('\\')) throw new Error('A stored image path is invalid');
    const parts = path.split('/');
    if (parts.length < 2 || parts[0] !== ownerId || parts.some((part) => !part || part === '.' || part === '..')) throw new Error('A stored image is not in the current owner scope');
    return parts.map((part) => encodeURIComponent(part)).join('/');
  }

  async function readCurrentEncryptedChunks({ vault, ownerId, tokenProvider, masterKey, cryptoApi = root.EncryptedChunkCrypto, isAuthorized, signal, batchSize = 250, onRetry }) {
    if (!vault || typeof vault.api !== 'function' || !ownerId || typeof tokenProvider !== 'function'
        || !masterKey || !cryptoApi || typeof cryptoApi.decryptChunk !== 'function') throw new Error('Separate encrypted application records are unavailable for safe export');
    const size = Math.max(1, Math.min(500, Number(batchSize) || 250));
    const seen = new Set();
    const rows = [];
    let totalBytes = 0;
    for (let offset = 0; ; offset += size) {
      if (typeof isAuthorized === 'function' && !isAuthorized()) throw new Error('Vault access was lost while reading encrypted application records');
      const query = `/rest/v1/manga_reader_encrypted_chunks?select=user_id,chunk_id,payload,revision,updated_at,deleted_at&user_id=eq.${encodeURIComponent(ownerId)}&deleted_at=is.null&order=chunk_id.asc&limit=${size}&offset=${offset}`;
      const page = await readCloud((readSignal) => vault.api(query, { token: tokenProvider(), cache: 'no-store', signal: readSignal }), { signal, label: '別保存データ', isAuthorized, onRetry });
      if (!Array.isArray(page) || page.length > size) throw new Error('The encrypted application record list could not be verified');
      for (const row of page) {
        if (!row || row.user_id !== ownerId || typeof row.chunk_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.chunk_id)
            || !Number.isSafeInteger(Number(row.revision)) || Number(row.revision) < 1 || row.deleted_at
            || !row.payload || typeof row.payload !== 'object' || seen.has(row.chunk_id.toLowerCase())) throw new Error('An encrypted application record is malformed or duplicated');
        seen.add(row.chunk_id.toLowerCase());
        let encryptedRowBytes;
        try { encryptedRowBytes = new TextEncoder().encode(JSON.stringify(row.payload)).byteLength; }
        catch (_) { throw new Error('An encrypted application record is malformed; export stopped'); }
        if (encryptedRowBytes > MAX_ENCRYPTED_CHUNK_ROW_BYTES) throw new Error('An encrypted application record exceeds the safe export limit');
        let payload;
        try { payload = await cryptoApi.decryptChunk(masterKey, row.chunk_id, row.payload); }
        catch (_) { throw new Error('An encrypted application record could not be decrypted with the unlocked vault; export stopped'); }
        if (typeof isAuthorized === 'function' && !isAuthorized()) throw new Error('Vault access was lost while decrypting application records');
        let payloadBytes;
        try { payloadBytes = new TextEncoder().encode(JSON.stringify(payload)).byteLength; }
        catch (_) { throw new Error('A decrypted application record is malformed; export stopped'); }
        totalBytes += payloadBytes;
        if (rows.length >= MAX_CHUNK_ROWS || totalBytes > MAX_CHUNK_DATA_BYTES) throw new Error('Separate application records exceed the safe migration export limit');
        rows.push({ chunkId: row.chunk_id, revision: Number(row.revision), updatedAt: row.updated_at || null, payload });
      }
      if (page.length < size) break;
    }
    return rows;
  }

  function createAssetLoader({ vault, config, userId, tokenProvider, fetchImpl = root.fetch, storageTransport, backend = root.EncryptedAssetBackend, cryptoApi = root.EncryptedAssetCrypto, isAuthorized, onRetry }) {
    const base = new URL(config.url);
    const checked = new Map();
    const transport = storageTransport || root.EncryptedAssetStorage.createStorageTransport({
      baseUrl: config.url,
      publishableKey: config.publishableKey,
      fetchImpl: (url, init = {}) => fetchImpl(url, { ...init, credentials: 'omit', cache: 'no-store', redirect: 'error' }),
    });

    async function loadLocal(reference, { signal } = {}) {
      const encoded = makeOwnerPath(reference.path, userId);
      const url = new URL(`/storage/v1/object/authenticated/${LOCAL_BUCKET}/${encoded}`, base);
      const response = await readCloud(async (readSignal) => {
        const response = await fetchImpl(url.href, {
        method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error', signal: readSignal,
        headers: { apikey: config.publishableKey, Authorization: `Bearer ${tokenProvider()}` },
      });
        if (!response.ok) throw Object.assign(new Error('Local storage read failed'), { status: response.status });
        return response;
      }, { signal, label: '旧形式の保存画像', isAuthorized, onRetry });
      if (new URL(response.url || url.href).origin !== base.origin) throw new Error('保存画像の接続先を確認できません。');
      const contentLength = Number(response.headers?.get?.('content-length'));
      if (Number.isFinite(contentLength) && contentLength > MAX_ARCHIVE_BYTES) throw new Error('A referenced image exceeds the archive size limit');
      if (!response.body) throw new Error('A referenced local image did not provide a readable stream');
      const reader = response.body.getReader();
      return new ReadableStream({
        async pull(output) {
          try {
            const { value, done } = await readCloud(() => reader.read(), { signal, label: '旧形式の保存画像', attempts: 1, isAuthorized });
            if (done) { reader.releaseLock(); output.close(); }
            else output.enqueue(value);
          } catch (error) {
            void reader.cancel().catch(() => {});
            output.error(error);
          }
        },
        cancel() { return reader.cancel(); }
      }, { highWaterMark: 0 });
    }

    async function checkAssetRevision(reference, signal) {
      const metadata = await readCloud((readSignal) => vault.api(`/rest/v1/manga_reader_encrypted_assets?select=user_id,asset_id,revision,deleted_at&user_id=eq.${encodeURIComponent(userId)}&asset_id=eq.${encodeURIComponent(reference.assetId)}&limit=2`, {
        token: tokenProvider(), cache: 'no-store', signal: readSignal,
      }), { signal, label: '保存画像の情報', isAuthorized, onRetry });
      if (!Array.isArray(metadata) || metadata.length !== 1 || metadata[0].user_id !== userId || metadata[0].asset_id !== reference.assetId || metadata[0].deleted_at
          || Number(metadata[0].revision) !== Number(reference.revision)) throw new Error('A referenced encrypted image is missing, deleted, or has changed revision');
    }

    async function loadVaultAsset(reference, { signal } = {}) {
      if (!Number.isSafeInteger(reference.expectedBytes) || reference.expectedBytes < 1 || reference.expectedBytes > MAX_ENCRYPTED_OBJECT_BYTES - 64) {
        throw new Error('A referenced encrypted image exceeds the supported per-object size limit');
      }
      const key = reference.assetId + ':' + reference.revision;
      if (!checked.has(key)) {
        await checkAssetRevision(reference, signal);
        checked.set(key, reference);
      }
      if (typeof isAuthorized === 'function' && !isAuthorized()) throw new Error('Protected-data access was lost during export');
      const path = backend.buildStorageObjectPath(userId, reference.assetId, reference.revision, reference.objectId);
      const ciphertext = await readCloud((readSignal) => transport.download(path, tokenProvider(), readSignal), { signal, label: '暗号化された保存画像', timeoutMs: 60000, isAuthorized, onRetry });
      if (!ciphertext) throw new Error('A referenced encrypted image is missing from cloud storage');
      if (ciphertext.byteLength > MAX_ENCRYPTED_OBJECT_BYTES) throw new Error('A referenced encrypted image exceeds the supported per-object size limit');
      cryptoApi.validateEncryptedAsset(ciphertext);
      const active = vault.loadActive();
      if (!active?.rawKey || !isAuthorized()) throw new Error('Vault was locked or protected-data access ended during export');
      const plaintext = await cryptoApi.decryptAssetObject(active.rawKey, reference.assetId, reference.objectId, ciphertext);
      if (plaintext.byteLength !== reference.expectedBytes) throw new Error('A referenced encrypted image did not match its authenticated manifest size');
      return plaintext;
    }

    const loadAsset = async function (reference, options = {}) {
      if (typeof isAuthorized === 'function' && !isAuthorized()) throw new Error('Protected-data access was lost during export');
      return reference.kind === 'local-manga' ? loadLocal(reference, options) : loadVaultAsset(reference, options);
    };
    loadAsset.verifyCurrent = async (signal) => {
      for (const reference of checked.values()) await checkAssetRevision(reference, signal);
      return true;
    };
    return loadAsset;
  }

  async function start() {
    const $ = (id) => root.document.getElementById(id);
    const view = $('migrationExportView');
    const unlock = $('unlockView');
    const status = $('migrationExportStatus');
    const startButton = $('migrationExportStart');
    const saveButton = $('migrationExportSave');
    const cancelButton = $('migrationExportCancel');
    const passphrase = $('migrationPassphrase');
    const confirmPassphrase = $('migrationPassphraseConfirm');
    const email = $('accountEmail');
    const vault = root.MangaVault;
    const exportFormat = root.TestCodeMigrationExportFormat;
    if (!vault || !exportFormat || !view || !status || !startButton || !saveButton || !cancelButton || !passphrase || !confirmPassphrase) throw new Error('Migration export page could not initialize');
    const session = vault.loadSession();
    const supabase = root.MANGA_READER_SUPABASE || {};
    const mediaAccess = root.MangaReaderMediaAccess;
    if (root.TestCodeGuest?.isActive() || !session?.user?.id || !vault.sessionIsFresh(session, 60)
        || !vault.loadActive() || typeof mediaAccess?.canReadProtectedData !== 'function'
        || !supabase.url || !supabase.publishableKey) {
      root.location.replace('home.html');
      return;
    }
    email.textContent = session.user.email || '';
    unlock.hidden = true;
    view.hidden = false;
    let controller = null;
    let objectUrl = null;
    let running = false;
    let preparedBlob = null;
    let exportedOwnerId = session.user.id;
    const isAuthorized = () => {
      const current = vault.loadSession();
      return !root.TestCodeGuest?.isActive() && Boolean(current && current.user?.id === exportedOwnerId
        && vault.sessionIsFresh(current, 10) && vault.loadActive()
        && mediaAccess?.canReadProtectedData?.() === true && !vault.hasPendingLocalChanges());
    };
    const setStatus = (message, error = false) => {
      status.textContent = message || '';
      status.dataset.error = error ? 'true' : 'false';
    };
    const clearSecrets = () => { passphrase.value = ''; confirmPassphrase.value = ''; };
    const releaseUrl = () => { if (objectUrl) root.URL.revokeObjectURL(objectUrl); objectUrl = null; };
    const invalidate = () => {
      const hadArchive = Boolean(preparedBlob);
      preparedBlob = null;
      saveButton.hidden = true;
      releaseUrl();
      return hadArchive;
    };
    const cancel = () => {
      if (controller && !controller.signal.aborted) controller.abort();
      if (invalidate()) setStatus('保存の準備を取り消しました。', true);
    };
    let lastIpState;
    const syncIpStatus = () => {
      const allowed = mediaAccess.canReadProtectedData() === true;
      const ipStatus = mediaAccess.getStatus?.();
      const state = allowed ? 'allowed' : ipStatus === 'checking' || ipStatus === 'pending' ? 'checking' : 'blocked';
      startButton.disabled = running || !allowed;
      if (!allowed && (running || preparedBlob)) cancel();
      if (!running && state !== lastIpState) {
        setStatus(state === 'checking' ? '公開IPを確認しています。'
          : state === 'blocked' ? '日本国外のIP範囲であることを確認できなかったため、書き出しできません。接続を確認して再読み込みしてください。'
          : '');
      }
      lastIpState = state;
    };
    root.document.addEventListener?.('manga-reader-vpn-status', syncIpStatus);
    syncIpStatus();
    cancelButton.addEventListener('click', cancel);
    root.addEventListener('pagehide', cancel, { once: true });
    root.addEventListener('manga-vault-cleared', cancel);
    root.addEventListener('storage', (event) => { if (event.key === vault.SESSION_KEY) cancel(); });

    saveButton.addEventListener('click', () => {
      if (!preparedBlob || !isAuthorized()) {
        invalidate();
        setStatus('保護データにアクセスできなくなったため、保存せず終了しました。', true);
        return;
      }
      if (!objectUrl) objectUrl = root.URL.createObjectURL(preparedBlob);
      const link = root.document.createElement('a');
      link.href = objectUrl;
      link.download = 'testcode-migration-v1.tcmigrate';
      link.rel = 'noopener';
      link.click();
      setStatus('ブラウザーに保存を依頼しました。完了はダウンロード一覧で確認してください。');
    });

    startButton.addEventListener('click', async () => {
      if (running) return;
      const password = passphrase.value;
      if (password.length < 12) { setStatus('移行用パスフレーズは１２文字以上にしてください。', true); return; }
      if (password !== confirmPassphrase.value) { setStatus('パスフレーズが一致しません。', true); return; }
      if (!isAuthorized()) { clearSecrets(); setStatus('ログイン・解除状態または保護データへのアクセスを確認できません。アプリに戻って再度解除してください。', true); return; }
      invalidate();
      running = true;
      controller = new AbortController();
      startButton.disabled = true;
      cancelButton.hidden = false;
      setStatus('最新のクラウド保存状態と参照画像を確認しています。');
      const signal = controller.signal;
      let stage = 'クラウドの保存状態', assetIndex = 0, assetTotal = 0;
      const onRetry = (label) => setStatus(label + 'を再取得しています。');
      const readSnapshot = () => readCloud((readSignal) => vault.readLatestSnapshotForMigration({
        expectedUserId: exportedOwnerId, signal: readSignal
      }), { signal, label: stage, isAuthorized, onRetry });
      try {
        const snapshot = await readSnapshot();
        stage = '別保存データ';
        setStatus('別保存データを確認しています。');
        const tokenProvider = () => {
          const current = vault.loadSession();
          if (!isAuthorized() || current.user.id !== exportedOwnerId) throw new Error('Sign-in or vault access changed during export');
          return current.access_token;
        };
        const activeVault = vault.loadActive();
        if (!activeVault?.rawKey) throw new Error('Vault was locked before exporting separate application records');
        const encryptedChunks = await readCurrentEncryptedChunks({
          vault, ownerId: exportedOwnerId, tokenProvider, masterKey: activeVault.rawKey,
          isAuthorized, signal, onRetry,
        });
        const references = exportFormat.extractAssetReferences({ payload: snapshot.payload, applicationData: { encryptedChunks } }, {
          supabaseUrl: supabase.url,
          userId: exportedOwnerId,
          validateManifest: (manifest) => root.EncryptedAssetReader.validateManifest(manifest),
        });
        const loadAsset = createAssetLoader({ vault, config: supabase, userId: exportedOwnerId, tokenProvider, isAuthorized, onRetry });
        stage = '保存画像';
        assetTotal = references.length;
        setStatus(`暗号化アーカイブを作成しています。保存画像 ${references.length} 件、別保存データ ${encryptedChunks.length} 件を確認します。`);
        const encrypted = exportFormat.createMigrationBundle({
          snapshot, references, additionalData: { encryptedChunks }, loadAsset, passphrase: password, signal: controller.signal,
          isAuthorized,
          verifyCurrent: async (revision) => {
            stage = 'クラウドの最終確認';
            setStatus('保存データに変更がないか最終確認しています。');
            await loadAsset.verifyCurrent(signal);
            if (Number((await readSnapshot()).revision) !== Number(revision)) return false;
            const latestActive = vault.loadActive();
            if (!latestActive?.rawKey || !isAuthorized()) return false;
            const latestChunks = await readCurrentEncryptedChunks({ vault, ownerId: exportedOwnerId, tokenProvider, masterKey: latestActive.rawKey, isAuthorized, signal: controller.signal });
            return JSON.stringify(latestChunks) === JSON.stringify(encryptedChunks);
          },
          maxBytes: MAX_ARCHIVE_BYTES,
          onProgress: ({ completedFiles, totalFiles }) => {
            assetIndex = completedFiles;
            setStatus(`保存画像を確認中：${completedFiles}／${totalFiles}`);
          },
        });
        const blob = await new Response(encrypted).blob();
        if (!isAuthorized() || controller.signal.aborted) throw new Error('Account, vault, or protected-data access changed before download');
        if (blob.size > MAX_ARCHIVE_BYTES) throw new Error('Migration archive exceeds the 256 MiB limit');
        preparedBlob = blob;
        saveButton.hidden = false;
        setStatus(`保存の準備ができました（${(blob.size / 1024 / 1024).toFixed(1)} MiB）。「暗号化ファイルを保存」を押してください。`);
      } catch (error) {
        invalidate();
        const message = error?.name === 'AbortError' ? 'ダウンロードをキャンセルしました。部分アーカイブは使用しないでください。' : (error?.message || '移行アーカイブを作成できませんでした。');
        const detail = stage === '保存画像' && assetTotal ? `（${assetIndex + 1}件目／全${assetTotal}件）` : '';
        setStatus(error?.name === 'AbortError' ? message : stage + detail + '：' + message, true);
      } finally {
        clearSecrets();
        controller = null;
        running = false;
        startButton.disabled = mediaAccess.canReadProtectedData() !== true;
        cancelButton.hidden = true;
      }
    });
  }

  root.TestCodeMigrationExportPage = Object.freeze({ start, createAssetLoader, makeOwnerPath, readCurrentEncryptedChunks, readCloud, MAX_ARCHIVE_BYTES, MAX_ENCRYPTED_OBJECT_BYTES, MAX_CHUNK_ROWS, MAX_CHUNK_DATA_BYTES, MAX_ENCRYPTED_CHUNK_ROW_BYTES });
})(typeof window !== 'undefined' ? window : globalThis);
