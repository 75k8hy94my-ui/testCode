(() => {
  'use strict';
  const page = document.getElementById('videoEditPage');
  const access = window.MangaReaderMediaAccess;
  const Data = window.MangaReaderVideoData;
  const VIDEO_KEY = 'mangaReaderVideos';
  const FOLDER_KEY = 'mangaReaderVideoFolders';
  const META_KEY = 'mangaReaderVideoMeta';
  const PropertyStore = window.MangaReaderVideoCustomPropertyStore;
  const CustomProperties = window.MangaReaderVideoCustomProperties;
  let initialized = false;
  const isAddMode = new URLSearchParams(location.search).get('mode') === 'add';
  const shellTitle = document.getElementById('shellTitle');
  if (shellTitle) shellTitle.textContent = isAddMode ? '動画を追加' : '動画を編集';
  document.title = isAddMode ? '動画を追加' : '動画を編集';

  function canReadProtectedData() {
    return !!access && typeof access.canReadProtectedData === 'function' && access.canReadProtectedData() === true;
  }
  function read(key, fallback) {
    if (!canReadProtectedData()) return fallback;
    try { const value = JSON.parse(localStorage.getItem(key) || 'null'); return value == null ? fallback : value; } catch (_) { return fallback; }
  }
  function writeVideoRecordsAtomically(videos, metadata, before) {
    if (!canReadProtectedData()) throw new Error('VPN接続を確認できるまで動画を編集できません。');
    const storage = window.MangaReaderStorage;
    storage.writeBatch(before, [[VIDEO_KEY, videos], [META_KEY, metadata]]);
  }
  function editableFields(video, metadata) {
    const editable = Data.normalizeVideo({ ...video, ...metadata, id: video.id, a: video.a, b: video.b });
    return JSON.stringify([editable.url, editable.title, editable.alternateUrls, editable.a, editable.b,
      editable.folderId, editable.watchStatus, editable.tags, editable.memo, editable.favorite, editable.hidden,
      editable.embedPage, editable.rotate90Direction, editable.rotationKeyframes, editable.thumbnailUrl,
      editable.thumbnailTimeSeconds, video.virtualEdition === true, metadata?.virtualPublishedEdit ?? null]);
  }
  function showGate() {
    const section = document.createElement('section'); section.className = 'videoEditNotice vpnRouteGate';
    const heading = document.createElement('h2'); heading.textContent = 'VPN接続が必要です';
    const message = document.createElement('p'); message.textContent = 'VPN接続を確認できるまで、動画情報の読み込みと追加・編集を停止しています。';
    const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'videoEditButton'; retry.dataset.vpnStatusButton = '1'; retry.dataset.vpnRecheckButton = '1'; retry.textContent = 'VPN接続を再確認';
    const diagnostics = document.createElement('button'); diagnostics.type = 'button'; diagnostics.className = 'videoEditButton'; diagnostics.dataset.vpnDiagnosticsButton = '1'; diagnostics.textContent = 'VPN診断';
    const back = document.createElement('a'); back.className = 'videoEditButton'; back.href = 'video.html'; back.textContent = '動画一覧へ戻る';
    section.replaceChildren(heading, message, retry, diagnostics, back); page.replaceChildren(section);
    if (access && typeof access.syncUi === 'function') access.syncUi();
  }
  function returnTarget(kind, id) {
    if (kind === 'player') return 'video-player.html?id=' + encodeURIComponent(id);
    return 'video.html';
  }
  function initialize() {
    if (initialized || !canReadProtectedData()) return;
    initialized = true;
    const params = new URLSearchParams(location.search);
    const videoId = isAddMode ? '' : (params.get('id') || '');
    const returnKind = params.get('return') === 'player' ? 'player' : 'list';
    const videos = read(VIDEO_KEY, []);
    const baseVideos = Array.isArray(videos) ? videos : [];
    const base = isAddMode ? null : baseVideos.find((item) => String(item.id) === videoId);
    if (!isAddMode && !base) {
      const missing = document.createElement('section'); missing.className = 'videoEditNotice';
      const heading = document.createElement('h2'); heading.textContent = '動画が見つかりません';
      const back = document.createElement('a'); back.className = 'videoEditButton'; back.href = 'video.html'; back.textContent = '動画一覧へ戻る';
      missing.replaceChildren(heading, back); page.replaceChildren(missing); return;
    }
    const allMeta = read(META_KEY, {});
    const originalMeta = !isAddMode && allMeta[videoId] && typeof allMeta[videoId] === 'object' ? allMeta[videoId] : {};
    const current = isAddMode
      ? Data.normalizeVideo({ id: 'draft', addedAt: Date.now() })
      : Data.normalizeVideo({ ...base, ...originalMeta, id: base.id, a: base.a, b: base.b, addedAt: base.addedAt });
    const folders = Data.normalizeFolders(read(FOLDER_KEY, []));
    const heading = document.createElement('h2'); heading.className = 'videoEditHeading'; heading.textContent = isAddMode ? '動画を追加' : '動画を編集'; heading.hidden = !isAddMode;
    const lead = document.createElement('p'); lead.className = 'videoEditLead'; lead.textContent = isAddMode ? '動画URLと情報を入力してください。' : '変更内容は自動的に保存されます。';
    const form = document.createElement('form'); form.className = 'videoEditForm ' + (isAddMode ? 'isAddMode' : 'isEditMode');
    form.innerHTML = `
      ${isAddMode ? '<details class="videoEditField videoEditJsonImport"><summary>複数の動画を一括追加</summary><p class="videoEditHelp">URLを1行につき1つ貼り付けるか、URL配列のJSONを選択してください。埋め込みONは外部ページのURLにのみ適用されます。</p><label for="videoEditBulkUrls">動画URL（改行区切り）</label><textarea id="videoEditBulkUrls" rows="6" placeholder="https://example.com/watch/1&#10;https://example.com/watch/2" data-bulk-urls></textarea><label class="videoEditCheck"><input id="videoEditBulkEmbed" type="checkbox" data-bulk-embed> 外部ページを埋め込む（全件共通）</label><button class="videoEditButton" type="button" data-bulk-add>このURLを一括追加</button><p class="videoEditHelp">またはJSONファイル</p><input id="videoEditJsonFile" type="file" accept="application/json,.json" data-json-import></details>' : ''}
      <div class="videoEditUrlRow videoEditMainUrl"><div class="videoEditField"><label for="videoEditUrl">動画URL</label><input id="videoEditUrl" name="url" type="url" autocomplete="off" required readonly></div><button class="videoEditButton" type="button" data-edit-url>URLを変更</button></div>
      <div class="videoEditField videoEditTitleField"><label for="videoEditTitle">タイトル</label><input id="videoEditTitle" name="title" type="text" maxlength="240" autocomplete="off"></div>
      <div class="videoEditField videoEditFolderField"><label for="videoEditFolder">フォルダ</label><select id="videoEditFolder" name="folder"></select><details class="videoEditFolderCreate"><summary>＋ 新しいフォルダ</summary><div class="videoEditUrlRow"><input id="videoEditNewFolder" type="text" maxlength="100" placeholder="フォルダ名" autocomplete="off"><button class="videoEditButton" type="button" data-create-folder>作成</button></div><p class="videoEditHelp" data-folder-feedback role="status" aria-live="polite"></p></details></div>
      <details class="videoEditField videoEditAlternates"><summary>サブURLの管理</summary><div class="videoEditFieldBody"><label for="videoEditAlternates">サブURL（１行につき１つ）</label><textarea id="videoEditAlternates" name="alternateUrls" placeholder="サブURLを入力"></textarea><div class="videoEditUrlRow"><select id="videoEditAlternateChoice" aria-label="切替先のサブURL"></select><button type="button" class="videoEditButton" data-promote-alternate>サブをメインに切替</button></div><p class="videoEditHelp">切替後はメインURLを自動保存します。</p></div></details>
       <div class="videoEditField videoEditStatusField"><label for="videoEditStatus">状態</label><select id="videoEditStatus" name="status"><option value="">未設定</option><option value="later">あとで見る</option><option value="watching">視聴中</option><option value="watched">視聴済み</option></select></div>
      <div class="videoEditField videoEditTagsField"><label for="videoEditTags">タグ（カンマ区切り）</label><input id="videoEditTags" name="tags" type="text" autocomplete="off"></div>
      <div class="videoEditField videoEditMemoField"><label for="videoEditMemo">メモ</label><textarea id="videoEditMemo" name="memo"></textarea></div>
      <div class="videoEditToggles"><label class="videoEditCheck"><input name="embedPage" type="checkbox"> 外部ページを埋め込む（直リンク以外）</label><label class="videoEditCheck"><input name="favorite" type="checkbox"> お気に入り</label><label class="videoEditCheck"><input name="hidden" type="checkbox"> 動画を非表示</label></div>
      <details class="videoEditField videoEditRotationTimeline"><summary>区間ごとの回転（切替時点を設定）</summary><p class="videoEditHelp">各時刻以降の回転方向を指定します。複数登録でき、元の動画は変更されません。</p><div data-rotation-rows></div><button class="videoEditButton" type="button" data-add-rotation>＋ 回転時点を追加</button></details>
      <div class="videoEditField videoEditRotateField"><label for="videoEditRotate">再生時の回転</label><select id="videoEditRotate" name="rotate"><option value="none">回転なし</option><option value="left">常に左90°回転</option><option value="right">常に右90°回転</option></select></div>
      <details class="videoEditField videoEditPlaybackMeta"><summary>再生情報・サムネイル</summary><div class="videoEditPlaybackFields"><div class="videoEditField"><label for="videoEditService">サービス名</label><input id="videoEditService" name="service" type="text" autocomplete="off"></div><div class="videoEditField"><label for="videoEditLegacyId">動画ID</label><input id="videoEditLegacyId" name="legacyId" type="text" autocomplete="off"></div><div class="videoEditField"><label for="videoEditThumbnail">サムネイルURL（任意）</label><input id="videoEditThumbnail" name="thumbnail" type="url" autocomplete="off"></div><div class="videoEditField"><label for="videoEditThumbnailTime">サムネイル時刻（mm:ss）</label><input id="videoEditThumbnailTime" name="thumbnailTime" type="text" inputmode="numeric" placeholder="0:00" autocomplete="off"></div></div></details>
      <p class="videoEditError" role="status" aria-live="polite"></p><div class="videoEditActions"><button class="videoEditButton danger" type="button" data-delete>動画を削除</button><span class="videoEditSaveStatus" role="status" aria-live="polite" ${isAddMode ? "hidden" : ""}>変更は自動保存されます</span><a class="videoEditButton" data-cancel>${isAddMode ? "キャンセル" : "戻る"}</a>${isAddMode ? '<button class="videoEditButton save" type="submit">追加</button>' : ""}</div>`;
    const elements = form.elements;
    const customValueInputs = new Map();
    if (PropertyStore && CustomProperties) {
      const customState = PropertyStore.read();
      const customSection = document.createElement('details'); customSection.className = 'videoEditCustomProperties';
      const customHeading = document.createElement('summary'); customHeading.textContent = 'カスタムプロパティ'; customSection.append(customHeading);
      const savedValues = customState.values[String(videoId)] || {};
      Object.values(customState.definitions.properties).filter((property) => property && property.deleted !== true && property.hidden !== true).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)).forEach((property) => {
        const wrapper = document.createElement('div'); wrapper.className = 'videoEditField';
        const label = document.createElement('div'); label.className = 'videoEditCustomPropertyName'; label.textContent = property.name; wrapper.append(label);
        const previous = Object.prototype.hasOwnProperty.call(savedValues, property.id) ? savedValues[property.id] : undefined;
        let control;
        if (property.type === 'long_text') { control = document.createElement('textarea'); control.value = typeof previous === 'string' ? previous : ''; }
        else if (property.type === 'checkbox') { control = document.createElement('input'); control.type = 'checkbox'; control.checked = previous === true; }
        else if (property.type === 'single_select' || property.type === 'multi_select') {
          const options = Object.values(property.options || {}).filter((option) => option && option.deleted !== true).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
          if (property.type === 'single_select' && options.length >= 2 && options.length <= 4) {
            control = document.createElement('div'); control.className = 'videoEditChoiceGroup'; control.setAttribute('role', 'group'); control.setAttribute('aria-label', property.name);
            const unset = document.createElement('button'); unset.type = 'button'; unset.textContent = '未設定'; unset.dataset.optionId = ''; unset.setAttribute('aria-pressed', previous == null ? 'true' : 'false'); control.append(unset);
            options.forEach((option) => { const choice = document.createElement('button'); choice.type = 'button'; choice.textContent = option.name; choice.dataset.optionId = option.id; choice.setAttribute('aria-pressed', previous === option.id ? 'true' : 'false'); control.append(choice); });
            const archived = property.options && property.options[previous];
            if (typeof previous === 'string' && archived && archived.deleted === true) { const choice = document.createElement('button'); choice.type = 'button'; choice.disabled = true; choice.textContent = archived.name + '（削除済み）'; choice.dataset.optionId = previous; choice.setAttribute('aria-pressed', 'true'); control.append(choice); }
            control.addEventListener('click', (event) => { const choice = event.target.closest('button[data-option-id]'); if (!choice) return; control.querySelectorAll('button').forEach((item) => item.setAttribute('aria-pressed', item === choice ? 'true' : 'false')); queueAutoSave(true); });
          } else {
            control = document.createElement(property.type === 'single_select' ? 'select' : 'div');
            if (property.type === 'single_select') { const empty = document.createElement('option'); empty.value = ''; empty.textContent = '未設定'; control.append(empty); }
            options.forEach((option) => { const input = property.type === 'single_select' ? document.createElement('option') : document.createElement('label'); if (property.type === 'single_select') { input.value = option.id; input.textContent = option.name; control.append(input); } else { const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.value = option.id; checkbox.checked = Array.isArray(previous) && previous.includes(option.id); input.append(checkbox, document.createTextNode(option.name)); input.className = 'videoEditCheck'; control.append(input); } });
            if (property.type === 'single_select' && typeof previous === 'string' && !options.some((option) => option.id === previous)) { const old = property.options && property.options[previous]; const stale = document.createElement('option'); stale.value = previous; stale.textContent = (old && old.name || '削除済みの選択肢') + '（削除済み）'; stale.disabled = true; control.append(stale); }
            if (property.type === 'multi_select' && Array.isArray(previous)) previous.filter((optionId) => !options.some((option) => option.id === optionId)).forEach((optionId) => { const old = property.options && property.options[optionId]; const archived = document.createElement('label'); const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = true; checkbox.disabled = true; checkbox.value = optionId; archived.className = 'videoEditCheck'; archived.append(checkbox, document.createTextNode((old && old.name || '削除済みの選択肢') + '（削除済み）')); control.append(archived); });
            if (property.type === 'single_select') control.value = typeof previous === 'string' ? previous : '';
          }
        } else {
          control = document.createElement('input');
          control.type = property.type === 'number' ? 'number' : property.type === 'date' ? 'date' : 'text';
          if (property.type === 'number') control.step = 'any';
          control.value = previous == null ? '' : String(previous);
        }
        control.setAttribute('aria-label', property.name);
        if (property.type === 'checkbox') control.className = 'videoEditCustomCheckbox';
        wrapper.append(control); customSection.append(wrapper);
        customValueInputs.set(property.id, { property, control, previous });
      });
      customSection.open = customValueInputs.size > 0;
      if (!customValueInputs.size) { const hint = document.createElement('p'); hint.textContent = '動画プロパティ設定から項目を追加できます。'; const settings = document.createElement('a'); settings.href = 'video-properties.html'; settings.textContent = 'プロパティ設定'; hint.append(' ', settings); customSection.append(hint); }
      const anchor = form.querySelector('.videoEditError'); form.insertBefore(customSection, anchor);
    }
    elements.url.value = current.url;
    elements.title.value = current.title;
    elements.title.placeholder = current.autoTitle || '';
    elements.alternateUrls.value = (current.alternateUrls || []).join('\n');
    const updateAlternateChoices = () => {
      const choice = form.querySelector('#videoEditAlternateChoice');
      const previous = choice.value;
      choice.replaceChildren();
      elements.alternateUrls.value.split(/\r?\n/).map(v => v.trim()).filter(v => v && v !== elements.url.value.trim()).forEach(url => {
        const option = document.createElement('option'); option.value = url; option.textContent = url; choice.append(option);
      });
      if ([...choice.options].some(o => o.value === previous)) choice.value = previous;
    };
    elements.alternateUrls.addEventListener('input', updateAlternateChoices);
    form.querySelector('[data-promote-alternate]').addEventListener('click', () => {
      const selected = form.querySelector('#videoEditAlternateChoice').value;
      if (!selected) return;
      const oldMain = elements.url.value.trim();
      const variants = elements.alternateUrls.value.split(/\r?\n/).map(v => v.trim()).filter(v => v && v !== selected);
      if (oldMain && !variants.includes(oldMain)) variants.unshift(oldMain);
      elements.url.value = selected;
      elements.alternateUrls.value = variants.join('\n');
      updateAlternateChoices();
      elements.url.dispatchEvent(new Event('change'));
    });
    updateAlternateChoices();

    elements.status.value = current.watchStatus;
    elements.tags.value = current.tags.join(', ');
    elements.memo.value = current.memo;
    elements.favorite.checked = current.favorite;
    elements.hidden.checked = current.hidden;
    elements.embedPage.checked = current.embedPage === true;
    elements.rotate.value = current.rotate90Direction;
    const rotationRows = form.querySelector('[data-rotation-rows]');
    const rotationOptions = [['none', '回転なし'], ['right', '右90°'], ['left', '左90°'], ['half', '180°']];
    let rotationRowsInitializing = true;
    function addRotationRow(seconds = '', direction = 'none') {
      const row = document.createElement('div');
      row.className = 'videoEditRotationRow';
      row.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0';
      const at = document.createElement('input');
      at.type = 'text'; at.inputMode = 'decimal'; at.placeholder = '例：1:30';
      at.setAttribute('aria-label', '回転切替時刻（分:秒）'); at.style.cssText = 'flex:1;min-width:100px';
      at.value = seconds === '' ? '' : Data.formatMediaTime(seconds);
      const select = document.createElement('select');
      select.setAttribute('aria-label', '指定時刻以降の回転方向');
      select.style.cssText = 'flex:1;min-width:120px';
      for (const [value, label] of rotationOptions) {
        const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option);
      }
      select.value = direction;
      const remove = document.createElement('button');
      remove.type = 'button'; remove.className = 'videoEditButton'; remove.textContent = '削除';
      remove.addEventListener('click', () => {
        row.remove();
        if (!isAddMode && !rotationRowsInitializing) queueAutoSave(true);
      });
      row.append(at, select, remove);
      rotationRows.append(row);
      if (!isAddMode && !rotationRowsInitializing) queueAutoSave(true);
    }
    function readRotationRows() {
      const rows = [];
      for (const row of rotationRows.children) {
        const input = row.querySelector('input');
        const select = row.querySelector('select');
        const time = Data.parseMediaTime(input.value);
        if (time == null || time > 864000) throw new Error('回転時刻は 0:00 や 1:30 の形式で入力してください。');
        rows.push({ seconds: time, direction: select.value });
      }
      if (rows.length > 200) throw new Error('回転の切替時点は最大200件までです。');
      if (new Set(rows.map(row => row.seconds)).size !== rows.length) throw new Error('同じ回転時刻が重複しています。');
      return rows.sort((a, b) => a.seconds - b.seconds);
    }
    (current.rotationKeyframes || []).forEach(row => addRotationRow(row.seconds, row.direction));
    rotationRowsInitializing = false;
    form.querySelector('[data-add-rotation]').addEventListener('click', () => {
      if (rotationRows.children.length >= 200) return;
      addRotationRow();
    });
    elements.service.value = base ? (base.a || '') : '';
    elements.legacyId.value = base ? (base.b || '') : '';
    if (isAddMode) {
      elements.url.readOnly = false;
      form.querySelector('[data-edit-url]').hidden = true;
      form.querySelector('[data-delete]').hidden = true;
      form.querySelector('button[type="submit"]').textContent = '追加';
    }
    elements.thumbnail.value = current.thumbnailUrl;
    elements.thumbnailTime.value = current.thumbnailTimeSeconds == null ? '' : Data.formatMediaTime(current.thumbnailTimeSeconds);
    elements.thumbnailTime.disabled = !Data.isDirectVideoUrl(current.url);
    // External page bookmarks can receive the page's public title without
    // altering MP4 entries or the user's existing notes and tags.
    const metadataLookup = window.TestCodeVideoLinkMetadata;
    let bookmarkTitleLookup = null;
    if (metadataLookup && typeof metadataLookup.attach === 'function') {
      const panel = document.createElement('div');
      panel.className = 'videoEditLinkLookup';
      panel.hidden = true;
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'videoEditButton';
      button.textContent = 'リンク先からタイトル取得';
      const message = document.createElement('p');
      message.className = 'videoEditHelp'; message.setAttribute('role', 'status');
      message.setAttribute('aria-live', 'polite');
      panel.append(button, message);
      form.querySelector('.videoEditTitleField').insertAdjacentElement('afterend', panel);
      bookmarkTitleLookup = metadataLookup.attach({
        urlInput: elements.url, titleInput: elements.title, panel, button, message,
        isBookmark: (url) => ['link', 'legacy'].includes(Data.classifyVideoUrl(url).kind),
      });
    }
    if (!isAddMode && /^https?:\/\//i.test(current.url)) {
      const source = document.createElement('a'); source.className = 'videoEditButton videoEditSource';
      source.href = current.url; source.target = '_blank'; source.rel = 'noopener noreferrer'; source.textContent = '元ページを開く ↗';
      form.querySelector('.videoEditActions').prepend(source);
    }
    const none = document.createElement('option'); none.value = ''; none.textContent = '未分類'; elements.folder.append(none);
    folders.forEach((folder) => { const option = document.createElement('option'); option.value = folder.id; option.textContent = folder.name; elements.folder.append(option); });
    elements.folder.value = current.folderId || '';
    form.querySelector('[data-create-folder]').addEventListener('click', async () => {
      const input = form.querySelector('#videoEditNewFolder');
      const feedback = form.querySelector('[data-folder-feedback]');
      const button = form.querySelector('[data-create-folder]');
      feedback.textContent = '';
      if (!canReadProtectedData()) { feedback.textContent = '保管庫を開いてから作成してください。'; return; }
      const name = input.value.trim();
      if (!name) { feedback.textContent = 'フォルダ名を入力してください。'; return; }
      const latest = Data.normalizeFolders(read(FOLDER_KEY, []));
      if (latest.some(folder => folder.name.toLocaleLowerCase('ja') === name.toLocaleLowerCase('ja'))) {
        feedback.textContent = '同じ名前のフォルダが存在します。'; return;
      }
      button.disabled = true;
      try {
        if (!window.TestCodeGuest?.isActive()) {
          if (!window.MangaVault || typeof window.MangaVault.markLocalChangesPending !== 'function' || !window.MangaVault.markLocalChangesPending()) {
            throw new Error('未同期状態を記録できません。フォルダは作成していません。');
          }
        }
        const newFolder = { id: 'vf-' + (window.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now()), name, createdAt: Date.now() };
        localStorage.setItem(FOLDER_KEY, JSON.stringify([...latest, newFolder]));
        const option = document.createElement('option'); option.value = newFolder.id; option.textContent = newFolder.name;
        elements.folder.append(option);
        elements.folder.value = newFolder.id;
        input.value = '';
        feedback.textContent = isAddMode ? 'フォルダを作成しました。「追加」で動画に割り当てます。' : 'フォルダを作成しました。割当ても自動保存します。';
        if (!isAddMode) queueAutoSave(true);
        if (!window.TestCodeGuest?.isActive()) {
          try { await window.MangaVault.saveLocalChanges(); }
          catch (_) { feedback.textContent += ' クラウドには未同期として保持しています。'; }
        }
      } catch (error) {
        feedback.textContent = error.message || 'フォルダの作成に失敗しました。';
      } finally { button.disabled = false; }
    });
    form.querySelector('[data-cancel]').href = returnTarget(returnKind, videoId);
    form.querySelector('[data-edit-url]').addEventListener('click', () => { if (!canReadProtectedData()) return; elements.url.readOnly = false; elements.url.focus(); });
    if (isAddMode) {
      const jsonImport = form.querySelector('[data-json-import]');
      const bulkUrlsInput = form.querySelector('[data-bulk-urls]');
      const bulkEmbed = form.querySelector('[data-bulk-embed]');
      const bulkAddButton = form.querySelector('[data-bulk-add]');
      async function importUrls(parsed, eventTarget) {
        const error = form.querySelector('.videoEditError');
        error.textContent = '';
        if (!canReadProtectedData()) return;
        if (!Array.isArray(parsed)) { error.textContent = 'URLの配列を指定してください。'; return; }
        if (!parsed.length) { error.textContent = '追加するURLがありません。'; return; }
        const urls = [];
        for (let index = 0; index < parsed.length; index += 1) {
          if (typeof parsed[index] !== 'string' || Data.classifyVideoUrl(parsed[index].trim()).kind === 'invalid') {
            error.textContent = (index + 1) + '件目に無効な動画URLがあります。';
            return;
          }
          urls.push(parsed[index].trim());
        }
        let before, savedVideos, currentMeta;
        try {
          before = window.MangaReaderStorage.snapshot([VIDEO_KEY, META_KEY]);
          savedVideos = JSON.parse(before.get(VIDEO_KEY) ?? '[]');
          currentMeta = JSON.parse(before.get(META_KEY) ?? '{}');
          if (!Array.isArray(savedVideos) || !currentMeta || typeof currentMeta !== 'object' || Array.isArray(currentMeta)) throw new Error();
        } catch (_) { error.textContent = '動画の保存データを読み込めません。'; return; }
        const updatedVideos = savedVideos.map(v => ({ ...v }));
        const newVideos = [];
        const newMeta = {};
        const embedPage = bulkEmbed.checked;
        const now = Date.now();
        let promoted = 0;
        urls.forEach((url) => {
          const identity = Data.videoUrlIdentity(url);
          const found = updatedVideos.find(v => v.virtualEdition !== true && !currentMeta[String(v.id)]?.virtualPublishedEdit && [v.url, ...(v.alternateUrls || [])].some(x => Data.videoUrlIdentity(x) === identity));
          if (found) {
            if (found.url !== url) { Object.assign(found, Data.promoteVideoUrl(found, url)); promoted++; }
            return;
          }
          const fields = Data.storageFieldsForVideoUrl(url);
          const videoId = 'v-' + (window.crypto && typeof window.crypto.randomUUID === 'function'
            ? window.crypto.randomUUID() : Math.random().toString(36).slice(2) + now) + '-import-' + newVideos.length;
          const added = Data.normalizeVideo({ id: videoId, title: '', url, ...fields, addedAt: now, updatedAt: now });
          newVideos.push(added);
          updatedVideos.push(added);
          newMeta[videoId] = { embedPage: embedPage && !Data.isDirectVideoUrl(url), title: '', folderId: null, watchStatus: '', tags: [], memo: '', favorite: false, hidden: false, rotate90: false, rotate90Direction: 'none', thumbnailUrl: '', thumbnailTimeSeconds: null, updatedAt: now };
        });
        if (!newVideos.length && !promoted) {
          error.textContent = '追加・切り替えできるURLがありません。';
          if (eventTarget) eventTarget.value = '';
          return;
        }
        const nextMeta = { ...currentMeta, ...newMeta };
        try {
          const saved = await window.MangaReaderStorage.withWriteLock(() => {
            if (!canReadProtectedData()) return false;
            if (!window.TestCodeGuest?.isActive() &&
                (!window.MangaVault || typeof window.MangaVault.markLocalChangesPending !== 'function' || !window.MangaVault.markLocalChangesPending())) {
              error.textContent = '未同期状態を記録できませんでした。動画は変更していません。';
              return false;
            }
            writeVideoRecordsAtomically([...newVideos, ...updatedVideos.filter(v => !newVideos.some(n => n.id === v.id))], nextMeta, before);
            return true;
          });
          if (!saved) { if (eventTarget) eventTarget.value = ''; return; }
        } catch (failure) {
          error.textContent = failure.code === 'STORAGE_CHANGED' ? failure.message : '端末に保存できませんでした。ブラウザの保存容量を確認してください。';
          if (eventTarget) eventTarget.value = '';
          return;
        }
        let syncMessage = '端末に保存しました。';
        if (!window.TestCodeGuest?.isActive()) {
          if (canReadProtectedData()) {
            try { await window.MangaVault.saveLocalChanges(); syncMessage = 'クラウド同期も完了しました。'; }
            catch (syncError) { syncMessage = '未同期として保持し、後で再試行します。 ' + (syncError?.message || ''); }
          } else syncMessage = 'VPN未許可のため未同期として保持しました。';
        } else syncMessage = 'ゲスト端末内に保存しました。';
        error.textContent = newVideos.length + '件追加、' + promoted + '件をメインURLに変更しました。' + syncMessage;
        if (eventTarget) eventTarget.value = '';
      }
      bulkAddButton.addEventListener('click', async () => {
        if (!canReadProtectedData()) return;
        const lines = bulkUrlsInput.value.split(/\r?\n/).map(url => url.trim()).filter(Boolean);
        if (!lines.length) { form.querySelector('.videoEditError').textContent = 'URLを入力してください。'; return; }
        bulkAddButton.disabled = true;
        try { await importUrls(lines, null); }
        finally { bulkAddButton.disabled = false; }
      });
      jsonImport.addEventListener('change', async (event) => {
        const file = event.target.files && event.target.files[0];
        if (!file || !canReadProtectedData()) return;
        const error = form.querySelector('.videoEditError');
        let parsed;
        try { parsed = JSON.parse(await file.text()); }
        catch (_) { error.textContent = 'JSONを読み込めませんでした。形式を確認してください。'; return; }
        await importUrls(parsed, event.target);
      });
    }
    const refreshUrlFields = () => {
      const classified = Data.classifyVideoUrl(elements.url.value);
      const fields = classified.kind === 'invalid' ? null : Data.storageFieldsForVideoUrl(elements.url.value);
      elements.thumbnailTime.disabled = !Data.isDirectVideoUrl(elements.url.value);
      if (!fields) return;
      elements.service.value = fields.a;
      elements.legacyId.value = fields.b;
    };
    elements.url.addEventListener('input', refreshUrlFields);
    elements.url.addEventListener('change', refreshUrlFields);
    let saving = false;
    let lookupSubmissionPending = false;
    let needsFollowUpSave = false;
    let autoSaveTimer = null;
    let syncTimer = null;
    let syncing = false;
    let syncRequested = false;
    let composing = false;
    const saveStatus = form.querySelector('.videoEditSaveStatus');
    function formSnapshot() {
      return JSON.stringify({
        fields: [elements.url.value, elements.title.value, elements.folder.value, elements.alternateUrls.value,
          elements.status.value, elements.tags.value, elements.memo.value, !!elements.favorite.checked,
          !!elements.hidden.checked, !!elements.embedPage.checked, elements.rotate.value, elements.service.value, elements.legacyId.value,
          elements.thumbnail.value, elements.thumbnailTime.value],
        rotationRows: [...rotationRows.children].map(row => [row.querySelector('input').value, row.querySelector('select').value]),
        custom: [...customValueInputs.values()].map(({ property, control }) => {
          if (property.type === 'checkbox') return !!control.checked;
          if (property.type === 'single_select' && !control.matches('select')) return control.querySelector('button[aria-pressed="true"]')?.dataset.optionId || null;
          if (property.type === 'multi_select') return [...control.querySelectorAll('input:checked')].map(item => item.value);
          return control.value;
        }),
      });
    }
    let lastSavedSnapshot = formSnapshot();
    let lastSavedFields = isAddMode ? null : editableFields(base, originalMeta);
    function setSaveStatus(message) { if (saveStatus && !isAddMode) saveStatus.textContent = message; }
    function scheduleCloudSync() {
      if (isAddMode || window.TestCodeGuest?.isActive()) return;
      clearTimeout(syncTimer);
      syncTimer = setTimeout(async () => {
        if (syncing) { syncRequested = true; return; }
        if (!canReadProtectedData() || typeof window.MangaVault?.saveLocalChanges !== 'function') {
          setSaveStatus('端末保存済み・クラウド同期保留中'); return;
        }
        syncing = true;
        try {
          await window.MangaVault.saveLocalChanges();
          if (formSnapshot() === lastSavedSnapshot) setSaveStatus('端末・クラウドに保存済み');
        } catch (_) {
          setSaveStatus('端末保存済み・クラウド未同期（再接続後に再試行）');
        } finally {
          syncing = false;
          if (syncRequested) { syncRequested = false; scheduleCloudSync(); }
        }
      }, 900);
    }
    function flushAutoSave() {
      clearTimeout(autoSaveTimer);
      autoSaveTimer = null;
      if (!isAddMode && canReadProtectedData() && formSnapshot() !== lastSavedSnapshot) {
        if (saving) { needsFollowUpSave = true; return; }
        form.requestSubmit();
      }
    }
    function queueAutoSave(immediate = false) {
      if (isAddMode || !canReadProtectedData()) return;
      clearTimeout(autoSaveTimer);
      if (formSnapshot() === lastSavedSnapshot) { setSaveStatus('保存済み'); return; }
      setSaveStatus('未保存の変更があります');
      autoSaveTimer = setTimeout(flushAutoSave, immediate ? 0 : 450);
    }
    if (!isAddMode) {
      form.addEventListener('input', () => { if (!composing) queueAutoSave(); });
      form.addEventListener('change', () => { if (!composing) queueAutoSave(true); });
      form.addEventListener('compositionstart', () => { composing = true; });
      form.addEventListener('compositionend', () => { composing = false; queueAutoSave(); });
      const backLink = form.querySelector('[data-cancel]');
      backLink.addEventListener('click', (event) => {
        if (formSnapshot() === lastSavedSnapshot && !saving) return;
        event.preventDefault();
        const destination = backLink.href;
        flushAutoSave();
        function finishNavigation() {
          if (saving || needsFollowUpSave || autoSaveTimer !== null) {
            setTimeout(finishNavigation, 40);
          } else if (formSnapshot() === lastSavedSnapshot) {
            location.href = destination;
          } else {
            setSaveStatus('変更を保存できませんでした。入力内容を確認してください。');
          }
        }
        setTimeout(finishNavigation, 40);
      });
      if (typeof window.addEventListener === 'function') {
        window.addEventListener('pagehide', flushAutoSave);
      }
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAutoSave(); });
    }
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const error = form.querySelector('.videoEditError'); error.textContent = '';
      if (!canReadProtectedData()) return;
      if (saving) { needsFollowUpSave = true; return; }
      if (isAddMode && bookmarkTitleLookup && bookmarkTitleLookup.ensureTitle) {
        if (lookupSubmissionPending) return;
        lookupSubmissionPending = true;
        try { await bookmarkTitleLookup.ensureTitle(); }
        finally { lookupSubmissionPending = false; }
      }
      const startingSnapshot = formSnapshot();
      if (!isAddMode && startingSnapshot === lastSavedSnapshot) return;
      setSaveStatus('自動保存中…');
      const url = elements.url.value.trim();
      const classified = Data.classifyVideoUrl(url);
      if (classified.kind === 'invalid') { error.textContent = '有効な動画URLを入力してください。'; setSaveStatus('未保存・URLを確認してください'); return; }
      let rotationKeyframes;
      try { rotationKeyframes = readRotationRows(); }
      catch (error) { error.textContent = error.message; setSaveStatus('未保存・回転時刻を確認してください'); return; }
      if (!canReadProtectedData()) return;
      let before, savedVideos, storedMeta;
      try {
        before = window.MangaReaderStorage.snapshot([VIDEO_KEY, META_KEY]);
        savedVideos = JSON.parse(before.get(VIDEO_KEY) ?? '[]');
        storedMeta = JSON.parse(before.get(META_KEY) ?? '{}');
        if (!Array.isArray(savedVideos) || !storedMeta || typeof storedMeta !== 'object' || Array.isArray(storedMeta)) throw new Error();
      } catch (_) {
        error.textContent = '動画の保存データを読み込めません。入力内容は保持されています。';
        return;
      }
      const latestBase = isAddMode ? null : savedVideos.find(item => String(item.id) === videoId);
      if (!isAddMode) {
        if (!latestBase) {
          error.textContent = '動画が削除されたか、見つかりません。入力内容は保持されています。';
          return;
        }
        if (editableFields(latestBase, storedMeta?.[videoId]) !== lastSavedFields) {
          error.textContent = '別の画面で動画が更新されました。入力内容は保持されています。';
          return;
        }
      }
      const identity = Data.videoUrlIdentity(url);
      const matching = latestBase?.virtualEdition === true || storedMeta?.[videoId]?.virtualPublishedEdit ? null : savedVideos.find(item => item.virtualEdition !== true && (isAddMode || String(item.id) !== videoId) &&
        [item.url, ...(item.alternateUrls || [])].some(candidate => Data.videoUrlIdentity(candidate) === identity));
      const variants = [...new Set([...elements.alternateUrls.value.split(/\r?\n/).map(v => v.trim()), ...(!isAddMode && current.url !== url ? [current.url] : [])])].filter(v => v && v !== url);
      if (variants.some(v => Data.classifyVideoUrl(v).kind === 'invalid')) { error.textContent = 'サブURLを確認してください。'; setSaveStatus('未保存・サブURLを確認してください'); return; }
      if (variants.some(v => savedVideos.some(item => String(item.id) !== videoId && String(item.id) !== String(matching?.id || '') && [item.url, ...(item.alternateUrls || [])].some(other => other === v)))) { error.textContent = '別の動画に登録されているURLをサブにできません。'; return; }
      if (matching && !isAddMode) { error.textContent = '別の登録済み動画と同じURLです。'; setSaveStatus('未保存・重複URLを確認してください'); return; }
      const fields = Data.storageFieldsForVideoUrl(url);
      const timestamp = elements.thumbnailTime.value.trim();
      const parsedTime = timestamp ? Data.parseMediaTime(timestamp) : null;
      if (Data.isDirectVideoUrl(url) && timestamp && parsedTime == null) {
        error.textContent = 'サムネイル時刻は mm:ss 形式で入力してください。'; return;
      }
      const a = isAddMode ? fields.a : (elements.service.value.trim() || classified.a || fields.a);
      const b = isAddMode ? fields.b : (elements.legacyId.value.trim() || classified.b || fields.b);
      const now = Date.now();
      const savedId = matching ? String(matching.id) : isAddMode ? 'v-' + (window.crypto && typeof window.crypto.randomUUID === 'function'
        ? window.crypto.randomUUID() : Math.random().toString(36).slice(2) + now) : videoId;
      const nextBase = matching
        ? Data.promoteVideoUrl(matching, url)
        : isAddMode
          ? Data.normalizeVideo({ id: savedId, title: elements.title.value.trim(), url, alternateUrls: variants, a, b, addedAt: now, updatedAt: now })
          : { ...latestBase, title: elements.title.value.trim(), url, alternateUrls: variants, a, b, updatedAt: now };
      if (matching) nextBase.alternateUrls = [...new Set([...(nextBase.alternateUrls || []), ...variants])].filter(v => v !== url);
      const nextMeta = storedMeta;
      if (!matching) nextMeta[savedId] = { ...(nextMeta[savedId] || {}), title: elements.title.value.trim(), folderId: elements.folder.value || null, watchStatus: elements.status.value, tags: Data.parseTags(elements.tags.value), memo: elements.memo.value.trim(), favorite: elements.favorite.checked, hidden: elements.hidden.checked, embedPage: elements.embedPage.checked && classified.kind !== 'direct', rotate90: elements.rotate.value !== 'none', rotate90Direction: elements.rotate.value, rotationKeyframes, thumbnailUrl: elements.thumbnail.value.trim(), thumbnailTimeSeconds: Data.isDirectVideoUrl(url) ? parsedTime : current.thumbnailTimeSeconds, updatedAt: Date.now() };
      const nextVideos = matching ? savedVideos.map(item => String(item.id) === savedId ? nextBase : item) : isAddMode ? [nextBase, ...savedVideos] : savedVideos.map((item) => String(item.id) === videoId ? nextBase : item);
      const propertyUpdates = [];
      let propertyWritesNeeded = false;
      if (customValueInputs.size && !matching) {
        const latestPropertyState = PropertyStore.read();
        const savedPropertyValues = latestPropertyState.values[String(savedId)] || {};
        const oldControls = JSON.parse(lastSavedSnapshot).custom;
        const submittedControls = JSON.parse(startingSnapshot).custom;
        let controlIndex = 0;
        for (const [propertyId, entry] of customValueInputs) {
          const index = controlIndex++;
          if (!isAddMode && JSON.stringify(oldControls[index]) === JSON.stringify(submittedControls[index])) continue;
          const { property, control, previous } = entry;
          let value;
          if (property.type === 'checkbox') value = control.checked;
          else if (property.type === 'single_select') value = control.matches('select') ? (control.value || null) : (control.querySelector('button[aria-pressed="true"]')?.dataset.optionId || null);
          else if (property.type === 'multi_select') {
            const activeOptionIds = new Set(Object.values(property.options || {}).filter((option) => option && option.deleted !== true).map((option) => option.id));
            const retained = Array.isArray(previous) ? previous.filter((optionId) => !activeOptionIds.has(optionId)) : [];
            value = [...new Set([...retained, ...[...control.querySelectorAll('input[type="checkbox"]:checked:not(:disabled)')].map((input) => input.value)])];
          }
          else if (property.type === 'number') value = control.value.trim() === '' ? null : Number(control.value);
          else value = control.value;
          const options = property.options || {};
          let valid = CustomProperties.validateValue(property, value, latestPropertyState.definitions);
          if (property.type === 'single_select' && value === previous && value != null && options[value]?.deleted === true) valid = true;
          if (property.type === 'multi_select' && Array.isArray(value)) valid = value.length === new Set(value).size && value.every((optionId) => typeof optionId === 'string' && (!!options[optionId] && options[optionId].deleted !== true || Array.isArray(previous) && previous.includes(optionId)));
          if (!valid) { error.textContent = `「${property.name}」の値を確認してください。`; return; }
          if (!isAddMode && JSON.stringify(savedPropertyValues[propertyId]) !== JSON.stringify(previous)) {
            error.textContent = '別の画面で動画プロパティが更新されました。入力内容は保持されています。';
            return;
          }
          propertyUpdates.push({ propertyId, definition: property, previous, value });
          if (JSON.stringify(savedPropertyValues[propertyId]) !== JSON.stringify(value)) propertyWritesNeeded = true;
        }
      }
      saving = true;
      const submitButton = form.querySelector('[type="submit"]');
      if (submitButton) submitButton.disabled = true;
      try {
        const guest = window.TestCodeGuest?.isActive() === true;
        const saveProperties = propertyWritesNeeded && PropertyStore && !matching;
        const markBeforeLocalWrite = () => {
          if (guest || window.MangaVault?.markLocalChangesPending?.() === true) return true;
          error.textContent = '未同期状態を記録できませんでした。動画は変更していません。';
          return false;
        };
        try {
          if (saveProperties) {
            await PropertyStore.mutate({
              storage: localStorage,
              guest,
              vault: window.MangaVault,
              sync: false,
              recipe: (latest) => {
                if (!canReadProtectedData() || !window.MangaReaderStorage.matchesSnapshot(before)) {
                  const conflict = new Error('動画の保存状態が変更されました。入力内容は保持されています。');
                  conflict.code = 'STORAGE_CHANGED';
                  throw conflict;
                }
                const values = { ...latest.values };
                const videoValues = { ...(values[String(savedId)] || {}) };
                for (const update of propertyUpdates) {
                  const latestProperty = latest.definitions.properties[update.propertyId];
                  if (!latestProperty || latestProperty.deleted === true
                    || JSON.stringify(latestProperty) !== JSON.stringify(update.definition)
                    || (!isAddMode && JSON.stringify(videoValues[update.propertyId]) !== JSON.stringify(update.previous))) {
                    const conflict = new Error('別の画面で動画プロパティが更新されました。入力内容は保持されています。');
                    conflict.code = 'STORAGE_CHANGED';
                    throw conflict;
                  }
                  if (JSON.stringify(videoValues[update.propertyId]) === JSON.stringify(update.value)) continue;
                  videoValues[update.propertyId] = update.value;
                }
                values[String(savedId)] = videoValues;
                return { ...latest, values };
              },
              commit: () => writeVideoRecordsAtomically(nextVideos, nextMeta, before),
            });
          } else {
            const saved = await window.MangaReaderStorage.withWriteLock(() => {
              if (!canReadProtectedData() || !markBeforeLocalWrite()) return false;
              writeVideoRecordsAtomically(nextVideos, nextMeta, before);
              return true;
            });
            if (!saved) return;
          }
        } catch (failure) {
          error.textContent = failure.code === 'STORAGE_CHANGED' ? failure.message : '端末に保存できませんでした。ブラウザの保存容量を確認してください。';
          return;
        }
        if (!isAddMode) {
          lastSavedSnapshot = startingSnapshot;
          lastSavedFields = editableFields(nextBase, nextMeta[savedId]);
          for (const update of propertyUpdates) customValueInputs.get(update.propertyId).previous = update.value;
          setSaveStatus(window.TestCodeGuest?.isActive() ? '端末に自動保存しました' : '端末保存済み・クラウド同期中');
          scheduleCloudSync();
        } else {
          location.href = returnTarget(returnKind, savedId);
        }
      } finally {
        saving = false;
        if (submitButton) submitButton.disabled = false;
        if (!isAddMode && needsFollowUpSave) {
          needsFollowUpSave = false;
          queueAutoSave(true);
        }
      }
    });
    if (!isAddMode) form.querySelector('[data-delete]').addEventListener('click', async () => {
      clearTimeout(autoSaveTimer);
      clearTimeout(syncTimer);
      if (!canReadProtectedData()) return;
      if (!confirm('「' + (current.title || 'この動画') + '」を削除しますか？')) return;
      const error = form.querySelector('.videoEditError'); error.textContent = '';
      const storage = window.MangaReaderStorage;
      const payload = window.MangaVaultPayload;
      const propertyKey = payload?.DATA_KEYS?.videoPropertyValues;
      const guest = window.TestCodeGuest?.isActive() === true;
      if (!propertyKey || !storage) { error.textContent = '動画の保存領域を確認できません。'; return; }
      let before, updates;
      const prepare = () => {
        if (!canReadProtectedData()) throw new Error('VPN接続を確認できるまで動画を削除できません。');
        before = storage.snapshot([VIDEO_KEY, META_KEY, propertyKey]);
        const videos = JSON.parse(before.get(VIDEO_KEY) ?? '[]');
        const meta = JSON.parse(before.get(META_KEY) ?? '{}');
        const properties = JSON.parse(before.get(propertyKey) ?? '{}');
        if (!Array.isArray(videos) || [meta, properties].some(value => !value || typeof value !== 'object' || Array.isArray(value))) {
          throw new Error('動画一覧を読み込めませんでした。');
        }
        const remaining = videos.filter(item => String(item.id) !== videoId);
        if (remaining.length === videos.length) throw new Error('動画が見つかりません。');
        delete meta[videoId];
        const hadProperties = Object.hasOwn(properties, videoId);
        delete properties[videoId];
        updates = [[VIDEO_KEY, remaining], [META_KEY, meta]];
        if (hadProperties) updates.push([propertyKey, properties]);
        return true;
      };
      const commit = () => storage.writeBatch(before, updates);
      try {
        if (guest) await storage.withWriteLock(() => { prepare(); commit(); });
        else {
          const vault = window.MangaVault;
          const pointerPath = payload.pointerPath;
          if (typeof vault?.recordGuardedSyncDeletion !== 'function' || typeof pointerPath !== 'function') throw new Error('保管庫を開いてから削除してください。');
          const paths = [pointerPath('videos', videoId), pointerPath('videoMeta', videoId), pointerPath('videoPropertyValues', videoId)];
          if (!await vault.recordGuardedSyncDeletion(paths, prepare, commit, storage.withWriteLock)) {
            throw new Error('別の画面で削除状態が変更されました。再試行してください。');
          }
        }
      } catch (failure) {
        error.textContent = failure.message || '削除を保全できませんでした。';
        return;
      }
      location.href = 'video.html';
    });
    page.replaceChildren(heading, lead, form);
    if (isAddMode) elements.url.focus();
  }
  function handleAccess() {
    if (canReadProtectedData()) initialize();
    else { initialized = false; showGate(); }
  }
  document.addEventListener('manga-reader-vpn-status', handleAccess);
  handleAccess();
})();
