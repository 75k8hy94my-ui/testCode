(() => {
'use strict';
if (typeof window === 'undefined' || typeof document === 'undefined') return;
const Home=window.MangaReaderHome;
const config=window.MANGA_READER_SUPABASE||{};
const marks={manga:'漫',video:'動',statutes:'法',definitions:'定'};
const PROFILE_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.2"/><path d="M5.5 20c.7-4 3-6 6.5-6s5.8 2 6.5 6"/></svg>';
function profileHeaderButtonMarkup(){return '<button class="headerProfileButton" type="button" data-profile-menu-trigger aria-label="アカウント" aria-haspopup="menu" aria-expanded="false">'+PROFILE_ICON+'</button>';}
function ensureProfileOnlyHeader(app){
  let header=app.querySelector('.homeHeader');
  if(!header){
    header=document.createElement('header');
    header.className='homeHeader';
    app.insertBefore(header,app.firstChild);
  }
  if(header.dataset.profileOnlyHeader!=='1'){
    const currentTitle=(header.querySelector('#shellTitle')&&header.querySelector('#shellTitle').textContent)||document.title||'ホーム';
    header.innerHTML='<div><span class="eyebrow">HOME</span><h1 id="shellTitle"></h1></div>'+profileHeaderButtonMarkup();
    header.querySelector('#shellTitle').textContent=currentTitle;
    header.dataset.profileOnlyHeader='1';
  }
  return header;
}
const $=(id)=>document.getElementById(id);
const showLogin=()=>window.location.replace('index.html');
const showVault=()=>window.location.replace('sync.html');
const guestMode=window.TestCodeGuest?.isActive()===true;
const session=guestMode?null:window.MangaVault&&MangaVault.loadSession();
const SPA_PAGES=(window.AppShell&&Array.isArray(AppShell.SPA_PAGES)?AppShell.SPA_PAGES:['home.html','profile.html','manga.html','video.html']);
let layout=Home?Home.loadLayout():[];
let editing=false,syncRunning=false,syncDirty=false,syncDirtyMessage='',profileSecurityBusy=false,profilePasskeysLoadId=0;
let profileHistoryCleanup=null;
let mount=null,renderGeneration=0,mangaRouteRuntime=null,mangaRouteBootPromise=null,videoRouteRuntime=null,lastVpnRouteAccess='',lastSpaUrl=location.href;

window.addEventListener('testcode-video-playback-privacy-change',(event)=>{
  const next=event?.detail||{};
  [['profileVideoMaskMetadata','maskMetadata'],['profileVideoMaskVideo','maskVideo']].forEach(([id,field])=>{
    const input=document.getElementById(id);
    if(input)input.checked=next[field]===true;
  });
});

function ensureAppShell(){
  const app=document.getElementById('homeApp')||document.querySelector('.homeShell');
  if(!app)return null;
  ensureProfileOnlyHeader(app);
  if(!document.getElementById('routeContent')){
    const content=document.createElement('div');
    content.id='routeContent';
    app.appendChild(content);
  }
  if(window.MobileBottomNav&&typeof MobileBottomNav.ensureSpaNav==='function'){
    MobileBottomNav.ensureSpaNav(app);
  }else if(!document.getElementById('mobileBottomNav')){
    const nav=document.createElement('nav');nav.id='mobileBottomNav';nav.className='mobileBottomNav';nav.setAttribute('aria-label','モバイルメニュー');nav.innerHTML='<a href="home.html">ホーム</a><a href="manga.html">漫画</a><a href="images.html">画像</a><a href="video.html">動画</a><a href="profile.html">プロフィール</a>';app.append(nav);
  }
  mount=document.getElementById('routeContent');
  return mount;
}

function getMount(){
  if(!mount || !mount.isConnected) mount=document.getElementById('routeContent')||ensureAppShell();
  return mount;
}

function routeName(path=location.pathname){const name=path.split('/').pop();if(name==='profile.html')return'profile';if(name==='manga.html')return'manga';if(name==='video.html')return'video';return'home';}
function setTitle(route){const titles={home:'ホーム',profile:'プロフィール設定',manga:'漫画',video:'動画'};const title=titles[route]||titles.home;document.title=title;const h1=document.getElementById('shellTitle');if(h1)h1.textContent=title;}
function setSyncStatus(text){const node=$('homeSyncStatus');if(!node)return;node.textContent=text||'';}
function handleVaultSyncState(event){
  const detail=event&&event.detail||{},state=String(detail.state||'');
  const messages={
    syncing:'クラウド同期中…',
    success:detail.applied||detail.merged?'クラウドの更新を取り込みました':'クラウドと同期済みです',
    deferred:detail.reason==='vpn'?'VPN確認後に保護データを受信します。暗号化Vaultの未同期送信は継続します。':'接続またはVaultの準備ができたら同期します',
    pending:'端末に変更を保持しています。クラウド同期を再試行します。',
    conflict:'別端末の変更と競合しています。選択するまで双方の変更を保持します。',
    error:'同期に失敗しました。端末のデータは保持されています。'+(detail.message?' '+detail.message:''),
  };
  const node=$('homeSyncStatus')||$('videoLibraryStatus');
  if(!node)return;
  node.textContent=messages[state]||'';
  node.dataset.syncState=state;
  if(state==='success'&&!MangaVault.hasPendingLocalChanges()){syncDirty=false;syncDirtyMessage='';}
}
function handleVaultPayloadApplied(){
  if(guestMode)return;
  if(Home)layout=Home.loadLayout();
  renderRoute();
}
document.addEventListener('manga-vault-sync-state',handleVaultSyncState);
document.addEventListener('manga-vault-payload-applied',handleVaultPayloadApplied);
function canSyncProtectedData(){if(guestMode)return false;const gate=window.MangaReaderMediaAccess;return !!gate&&typeof gate.canReadProtectedData==='function'&&gate.canReadProtectedData()===true;}
async function runHomeSync(okMessage){if(guestMode){setSyncStatus('端末内に保存しました（ゲスト・同期なし）');return;}if(!canSyncProtectedData()){if(window.MangaVault&&typeof MangaVault.markLocalChangesPending==='function')MangaVault.markLocalChangesPending();syncDirty=true;syncDirtyMessage=okMessage||syncDirtyMessage;setSyncStatus('端末には保存済みです。VPN接続を確認できるまでクラウド同期を保留しています。');return;}if(syncRunning){syncDirty=true;syncDirtyMessage=okMessage||syncDirtyMessage;return;}syncRunning=true;setSyncStatus('同期中…');try{if(!canSyncProtectedData()){syncDirty=true;syncDirtyMessage=okMessage||syncDirtyMessage;return;}await MangaVault.saveLocalChanges();setSyncStatus(okMessage||'保存しました');}catch(error){setSyncStatus('端末には保存済みです。クラウド同期: '+(error&&error.message?error.message:'失敗'));}finally{syncRunning=false;if(syncDirty&&canSyncProtectedData()){syncDirty=false;const queued=syncDirtyMessage;syncDirtyMessage='';runHomeSync(queued);}}}
function cardTop(card){const top=document.createElement('div');top.className='cardTop';const mark=document.createElement('span');mark.className='cardMark';mark.textContent=marks[card.id]||'・';const badge=document.createElement('span');badge.className='cardBadge';badge.textContent=card.badge||'';top.append(mark,badge);return top;}
function addCardText(root,card){root.append(cardTop(card));const title=document.createElement('h2');title.textContent=card.title;root.append(title);}
function buildCard(id){const card=Home.CARD_CATALOG[id];if(!card)return null;const article=document.createElement('article');article.className='homeCard';article.dataset.kind=card.kind;const link=document.createElement('a');link.className='homeCardLink';link.href=card.href;addCardText(link,card);const hint=document.createElement('span');hint.className='openHint';hint.textContent='開く →';link.append(hint);article.append(link);return article;}
function renderHome(){const target=getMount();if(!target)return;setTitle('home');layout=Home.DEFAULT_CARD_IDS.slice();target.innerHTML='<section id="homeGrid" class="homeGrid" aria-label="ホームカード"></section>';const grid=$('homeGrid');layout.forEach(id=>{const node=buildCard(id);if(node)grid.append(node);});const edit=$('editHomeBtn');if(edit)edit.hidden=true;syncHeaderRoute();}
function currentTheme(){try{const raw=String(localStorage.getItem('mangaReaderTheme')||'').replace(/^"|"$/g,'').trim();return raw==='light'?'light':'dark'}catch(_){return'dark'}}
function applyTheme(theme){const selected=theme==='light'?'light':'dark';document.documentElement.dataset.theme=selected;const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.setAttribute('content',selected==='light'?'#f4f6f8':'#0a0c11');try{localStorage.setItem('mangaReaderTheme',selected)}catch(_){}}
function loadFixedNonVpnIps(){try{const value=JSON.parse(localStorage.getItem('testCode.manualNonVpnIps')||'[]');return Array.isArray(value)?value.map((ip)=>String(ip||'').trim()).filter(Boolean):[];}catch(_){return[];}}
function renderFixedNonVpnIps(){const list=$('profileNonVpnIps');if(!list)return;const ips=loadFixedNonVpnIps();list.replaceChildren();if(!ips.length){const empty=document.createElement('p');empty.textContent='固定されたIPアドレスはありません。';list.append(empty);return;}ips.forEach((ip)=>{const row=document.createElement('div');row.className='profileFixedIp';const label=document.createElement('span');label.textContent=ip;const button=document.createElement('button');button.type='button';button.className='glassBtn';button.dataset.profileClearNonVpn=ip;button.textContent='固定を解除';button.addEventListener('click',()=>{const current=loadFixedNonVpnIps().filter((value)=>value!==ip);try{localStorage.setItem('testCode.manualNonVpnIps',JSON.stringify(current));window.MangaVault?.markLocalChangesPending?.();void runHomeSync('VPN指定の解除を同期しました');}catch(_){ }renderFixedNonVpnIps();});row.append(label,button);list.append(row);});}
function refreshProfileVpnDiagnostics(){const output=$('profileVpnDiagnostics');if(!output)return;const access=window.MangaReaderMediaAccess;output.textContent=access?.getDiagnosticText?.()||'VPN診断を読み込んでいます…';const retry=$('profileVpnRecheck');if(retry){const state=access?.getStatus?.()||'pending';const isGuest=access?.getDiagnostics?.().final==='guest';retry.hidden=isGuest;retry.disabled=!access||state==='pending'||state==='checking';}}
function refreshProfileShortsResetAccess(){const button=$('profileShortsResetBtn'),status=$('profileShortsResetStatus'),reset=window.MangaReaderProfileShortsReset;if(reset&&typeof reset.refreshAccess==='function'){reset.refreshAccess({button,status,access:window.MangaReaderMediaAccess,resetAvailable:typeof reset.createHandler==='function'});return;}if(button)button.disabled=true;if(status){status.textContent='リセット機能を読み込めませんでした。ページを再読み込みしてください。';status.dataset.state='error';}}
function setProfileSecurityStatus(text,isError=false){const node=$('profileSecurityStatus');if(!node)return;node.textContent=text||'';node.dataset.state=isError?'error':'ok';}
function resetProfileSecurityFields(){['profileCurrentPassphrase','profileNewPassphrase','profileNewPassphraseConfirm'].forEach((id)=>{const node=$(id);if(node)node.value='';});}
function setProfileSecurityBusy(value){profileSecurityBusy=value;document.querySelectorAll('[data-profile-security-action]').forEach((button)=>{button.disabled=value;});}
async function runProfileSecurity(operation,successMessage,errorPrefix=''){if(profileSecurityBusy)return;setProfileSecurityBusy(true);setProfileSecurityStatus('処理中…');try{await operation();resetProfileSecurityFields();setProfileSecurityStatus(successMessage);await refreshProfilePasskeys();}catch(error){setProfileSecurityStatus(errorPrefix+(error&&error.message?error.message:'処理に失敗しました。'),true);}finally{setProfileSecurityBusy(false);}}
function profilePasskeyDate(value){if(!value)return'登録日時不明';const date=new Date(value);return Number.isFinite(date.getTime())?'登録日: '+new Intl.DateTimeFormat('ja-JP',{year:'numeric',month:'long',day:'numeric'}).format(date):'登録日時不明';}
async function refreshProfilePasskeys(){
  const list=$('profilePasskeyList'),status=$('profilePasskeyListStatus'),count=$('profilePasskeyCount');
  if(!list)return;
  const loadId=++profilePasskeysLoadId;
  if(status){status.textContent='登録情報を確認中…';status.dataset.state='';}
  list.replaceChildren();
  try{
    const entries=await MangaVault.listPasskeys();
    if(loadId!==profilePasskeysLoadId||!list.isConnected)return;
    if(count)count.textContent=String(entries.length);
    if(status){status.textContent='クラウドに保存されているパスキーを表示しています。';status.dataset.state='ok';}
    if(!entries.length){const empty=document.createElement('p');empty.className='profilePasskeyEmpty';empty.textContent='登録済みのパスキーはありません。';list.append(empty);return;}
    entries.forEach((entry)=>{
      const row=document.createElement('div');row.className='profilePasskeyRow';
      const meta=document.createElement('div');meta.className='profilePasskeyMeta';
      const name=document.createElement('strong');name.textContent=entry.name;
      const date=document.createElement('span');date.textContent=profilePasskeyDate(entry.createdAt);
      meta.append(name,date);
      const actions=document.createElement('div');actions.className='profilePasskeyActions';
      const rename=document.createElement('button');rename.type='button';rename.className='glassBtn';rename.dataset.profileSecurityAction='1';rename.disabled=profileSecurityBusy;rename.textContent='名前を変更';
      rename.addEventListener('click',()=>{
        const value=$('profileCurrentPassphrase')?.value;
        if(!value){setProfileSecurityStatus('名前の変更には現在のパスフレーズを入力してください。',true);return;}
        const next=window.prompt('新しいパスキー名（64文字以内）',entry.name);
        if(next===null||next.trim()===entry.name)return;
        runProfileSecurity(()=>MangaVault.renamePasskey(value,entry.id,next),'パスキー名を変更しました。');
      });
      const remove=document.createElement('button');remove.type='button';remove.className='glassBtn profileDanger';remove.dataset.profileSecurityAction='1';remove.disabled=profileSecurityBusy;remove.textContent='解除';
      remove.addEventListener('click',()=>{
        const value=$('profileCurrentPassphrase')?.value;
        if(!value){setProfileSecurityStatus('解除には現在のパスフレーズを入力してください。',true);return;}
        if(!window.confirm('「'+entry.name+'」をtestCodeから解除しますか？\n端末のパスキー管理画面に保存されたパスキーは削除されません。'))return;
        runProfileSecurity(()=>MangaVault.removePasskey(value,entry.id),'選択したパスキーを解除しました。');
      });
      actions.append(rename,remove);row.append(meta,actions);list.append(row);
    });
  }catch(error){
    if(loadId!==profilePasskeysLoadId||!list.isConnected)return;
    if(count)count.textContent='—';
    if(status){status.textContent='パスキー一覧を確認できませんでした。'+(error?.message||'');status.dataset.state='error';}
  }
}
function renderProfile(){
  if(profileHistoryCleanup){profileHistoryCleanup();profileHistoryCleanup=null;}
  const target=getMount();if(!target)return;setTitle('profile');editing=false;
  const email=(session&&session.user&&session.user.email)||'';
  const light=currentTheme()==='light';
  target.innerHTML=`<section class="profileContent"><p id="homeSyncStatus" class="syncStatus profileToastStatus" aria-live="polite"></p><h2>プロフィール設定</h2><section class="profileCard profileAvatarCard"><h3>プロフィール画像</h3><div class="profileAvatarRow"><div class="profileAvatarPreview" aria-hidden="true"><img id="profileAvatarPreview" alt="" hidden><span id="profileAvatarPlaceholder">アカウント</span></div><div class="profileAvatarSettings"><input id="profileAvatarInput" type="file" accept="image/jpeg,image/png,image/webp" hidden><div class="profileSecurityActions"><button class="glassBtn profileAction" id="profileAvatarChooseBtn" type="button">画像を選択</button><button class="glassBtn" id="profileAvatarRemoveBtn" type="button">画像を削除</button></div><p id="profileAvatarStatus" class="profileAvatarStatus" role="status" aria-live="polite"></p></div></div></section><dl class="profileMeta"><div><dt>ログイン中</dt><dd id="profileEmail"></dd></div></dl><section class="profileCard profileShortsCard"><h3>縦スワイプ動画</h3><p class="profileLead">次回の縦スワイプ再生順とランダム区間を作り直します。</p><button class="glassBtn profileAction" id="profileShortsResetBtn" type="button" disabled>再生順をリセット</button><p class="profileSecurityStatus" id="profileShortsResetStatus" role="status" aria-live="polite"></p></section><section class="profileCard"><h3>画像アップロード</h3><p class="profileLead">画像を暗号化して保存・管理します。</p><a class="glassBtn profileAction" href="images.html">画像アップロードを開く</a></section><section class="profileCard"><h3>保管庫</h3><a class="glassBtn profileAction" href="sync.html">保管庫を開く</a></section><section class="profileCard profileSecurityCard"><h3>認証方法</h3><div class="profileSecurityFields"><label class="profileField">現在のパスフレーズ<input id="profileCurrentPassphrase" type="password" autocomplete="current-password"></label><div class="profilePasskeyManagement"><div class="profilePasskeyTitle"><h4>登録済みパスキー <span id="profilePasskeyCount" aria-label="登録数">—</span></h4><button class="glassBtn" id="profilePasskeysRefreshBtn" type="button" data-profile-security-action>更新</button></div><p class="profilePasskeyHint">ここに表示されるパスキーだけがtestCodeに登録されています。端末に保存されたパスキー自体の削除は端末の設定から行ってください。</p><p id="profilePasskeyListStatus" class="profileSecurityStatus" role="status" aria-live="polite"></p><div id="profilePasskeyList" class="profilePasskeyList" aria-label="登録済みパスキー"></div></div><label class="profileField">追加するパスキーの名前（任意）<input id="profileNewPasskeyName" type="text" maxlength="64" autocomplete="off" placeholder="例：自宅PC・iPhone"></label><div class="profileSecurityActions"><button class="glassBtn profileAction" id="profilePasskeyRegisterBtn" type="button" data-profile-security-action>パスキーを追加</button><button class="glassBtn profileDanger" id="profilePasskeyRemoveBtn" type="button" data-profile-security-action>すべてのパスキーを解除</button></div><p class="profilePasskeyHint">追加・名前変更・解除には現在のパスフレーズとVPN接続の確認が必要です。登録完了はクラウドへの保存成功後に判定します。</p><label class="profileField">新しいパスフレーズ<input id="profileNewPassphrase" type="password" autocomplete="new-password"></label><label class="profileField">新しいパスフレーズ（確認）<input id="profileNewPassphraseConfirm" type="password" autocomplete="new-password"></label><button class="glassBtn profileAction" id="profilePassphraseResetBtn" type="button" data-profile-security-action>パスキーで本人確認して再設定</button></div><p id="profileSecurityStatus" class="profileSecurityStatus" role="status" aria-live="polite"></p></section><section class="profileCard profileVpnMobileOnly"><h3>VPN診断</h3><pre id="profileVpnDiagnostics" aria-live="polite"></pre><button class="glassBtn profileAction" id="profileVpnRecheck" type="button" disabled>再確認</button></section><section class="profileCard"><h3>VPN判定の手動固定</h3><div id="profileNonVpnIps"></div></section><section class="profileCard"><h3>動画一覧・再生ページの黒塗り</h3><p class="profileLead">この端末で動画一覧・再生ページを表示するときに適用します。設定は端末内に保存され、動画のデータやクラウド同期には影響しません。外部サイトの埋め込み動画では、埋め込み内の操作UIも映像とともに見えなくなります。</p><label class="profileThemeRow"><span>タイトル・タグ・メモ・プロパティなどを黒塗り</span><span class="iosSwitch"><input id="profileVideoMaskMetadata" type="checkbox" role="switch" aria-label="動画の編集情報を黒塗り"><span class="iosSwitchTrack" aria-hidden="true"></span></span></label><label class="profileThemeRow"><span>再生映像・一覧のサムネイルを黒くする（音声と操作は維持）</span><span class="iosSwitch"><input id="profileVideoMaskVideo" type="checkbox" role="switch" aria-label="動画映像と一覧サムネイルを黒くする"><span class="iosSwitchTrack" aria-hidden="true"></span></span></label><p id="profileVideoPrivacyStatus" class="profileSecurityStatus" role="status" aria-live="polite"></p></section><section class="profileCard"><h3>表示</h3><label class="profileThemeRow"><span>ライトテーマ</span><span class="iosSwitch"><input id="profileThemeLight" type="checkbox" role="switch" aria-label="ライトテーマ"><span class="iosSwitchTrack" aria-hidden="true"></span></span></label></section><section class="profileCard"><h3>セッション</h3><div class="profileSecurityActions"><button class="glassBtn profileAction" id="profileLockBtn" type="button">ロック</button><button class="glassBtn profileDanger" id="profileLogoutBtn" type="button">アカウントからログアウト</button></div></section></section>`;
  profileHistoryCleanup=window.MangaVaultHistoryUI?.mount?.()||null;
  const vpnRecheck=$('profileVpnRecheck');vpnRecheck?.addEventListener('click',()=>window.MangaReaderMediaAccess?.checkVpn?.({external:true}));
  const shortsResetButton=$('profileShortsResetBtn'),shortsResetStatus=$('profileShortsResetStatus');
  const shortsReset=window.MangaReaderProfileShortsReset;
  refreshProfileShortsResetAccess();
  if(shortsResetButton&&shortsReset?.createHandler)shortsResetButton.addEventListener('click',shortsReset.createHandler({button:shortsResetButton,status:shortsResetStatus,eventTarget:window,getAccess:()=>window.MangaReaderMediaAccess,getState:()=>window.MangaReaderVideoShortsState,isGuestMode:()=>guestMode}));
  ensureVpnGate().then(()=>{refreshProfileVpnDiagnostics();refreshProfileShortsResetAccess();}).catch(()=>{refreshProfileVpnDiagnostics();refreshProfileShortsResetAccess();});
  const mail=$('profileEmail');if(mail)mail.textContent=guestMode?'ゲスト（端末内のみ）':(email||'（メール未取得）');
  if(guestMode){
    target.querySelectorAll('.profileSecurityCard, .profileCard:has(a[href="sync.html"]), .profileCard:has(#profileNonVpnIps)').forEach((element)=>{element.hidden=true;element.style.display='none';});
    const lock=$('profileLockBtn');if(lock){lock.hidden=true;lock.style.display='none';}
    const exit=$('profileLogoutBtn');if(exit)exit.textContent='ゲストモードを終了してログインへ';
  }
  const avatarApi=window.ProfileAvatar;
  const avatarInput=$('profileAvatarInput'),avatarChoose=$('profileAvatarChooseBtn'),avatarRemove=$('profileAvatarRemoveBtn');
  const avatarStatus=$('profileAvatarStatus'),avatarPreview=$('profileAvatarPreview'),avatarPlaceholder=$('profileAvatarPlaceholder');
  const refreshProfileAvatar=()=>{
    const source=avatarApi?.read()||'';
    if(avatarPreview){avatarPreview.hidden=!source;avatarPreview.removeAttribute('src');if(source)avatarPreview.src=source;}
    if(avatarPlaceholder)avatarPlaceholder.hidden=!!source;
    if(avatarRemove)avatarRemove.disabled=!source;
    window.ProfileMenu?.refreshAvatar?.();
  };
  const setAvatarStatus=(message,error=false)=>{if(avatarStatus){avatarStatus.textContent=message;avatarStatus.dataset.state=error?'error':'ok';}};
  const setAvatarBusy=(busy)=>{if(avatarChoose)avatarChoose.disabled=busy;if(avatarRemove)avatarRemove.disabled=busy||!avatarApi?.read();};
  refreshProfileAvatar();
  avatarChoose?.addEventListener('click',()=>avatarInput?.click());
  avatarInput?.addEventListener('change',async()=>{
    const file=avatarInput.files?.[0];
    if(!file)return;
    setAvatarBusy(true);
    setAvatarStatus('画像を処理しています…');
    try{
      const encoded=await avatarApi.fromFile(file);
      avatarApi.write(encoded);
      refreshProfileAvatar();
      document.dispatchEvent(new Event('testcode-profile-avatar-change'));
      setAvatarStatus('端末に保存しました。クラウド同期を実行します。');
      await runHomeSync('プロフィール画像を同期しました');
    }catch(error){setAvatarStatus(error?.message||'画像の設定に失敗しました。',true);}
    finally{avatarInput.value='';setAvatarBusy(false);}
  });
  avatarRemove?.addEventListener('click',async()=>{
    setAvatarBusy(true);
    try{
      avatarApi.write('');
      refreshProfileAvatar();
      document.dispatchEvent(new Event('testcode-profile-avatar-change'));
      setAvatarStatus('画像を削除しました。クラウド同期を実行します。');
      await runHomeSync('プロフィール画像の削除を同期しました');
    }catch(error){setAvatarStatus(error?.message||'画像を削除できませんでした。',true);}
    finally{setAvatarBusy(false);}
  });
  const theme=$('profileThemeLight');if(theme){theme.checked=light;theme.addEventListener('change',()=>{applyTheme(theme.checked?'light':'dark');runHomeSync('保存しました')});}
  const videoPrivacySwitches=[
    { id:'profileVideoMaskMetadata', field:'maskMetadata' },
    { id:'profileVideoMaskVideo', field:'maskVideo' },
  ];
  videoPrivacySwitches.forEach(({id})=>{const input=$(id);if(input)input.disabled=true;});
  const setupVideoPrivacy=()=>{
    const privacy=window.TestCodeVideoPlaybackPrivacy;
    const status=$('profileVideoPrivacyStatus');
    if(!privacy){if(status)status.textContent='表示設定を読み込めませんでした。';return;}
    const settings=privacy.getSettings();
    videoPrivacySwitches.forEach(({id,field})=>{
      const input=$(id);
      if(!input||!input.isConnected)return;
      input.checked=settings[field]===true;
      input.disabled=false;
      input.addEventListener('change',()=>{
        try {
          privacy.setSetting(field,input.checked);
          if(status){status.textContent='この端末に保存しました。';status.dataset.state='ok';}
        } catch(error) {
          input.checked=privacy.getSettings()[field]===true;
          if(status){status.textContent='保存に失敗しました: '+(error?.message||'端末設定を確認してください。');status.dataset.state='error';}
        }
      });
    });
  };
  if(window.TestCodeVideoPlaybackPrivacy)setupVideoPrivacy();
  else loadScript('video-playback-privacy.js?v=20261026','spaVideoPlaybackPrivacy')
    .then(setupVideoPrivacy).catch(()=>{const status=$('profileVideoPrivacyStatus');if(status)status.textContent='表示設定を読み込めませんでした。';});
  const currentPassphrase=$('profileCurrentPassphrase');
  $('profilePasskeysRefreshBtn')?.addEventListener('click',()=>{if(!profileSecurityBusy)refreshProfilePasskeys();});
  void refreshProfilePasskeys();
  const registerPasskey=$('profilePasskeyRegisterBtn');if(registerPasskey)registerPasskey.addEventListener('click',()=>{const value=currentPassphrase&&currentPassphrase.value;if(!value){setProfileSecurityStatus('現在のパスフレーズを入力してください。',true);return;}const name=$('profileNewPasskeyName')?.value||'';runProfileSecurity(()=>MangaVault.registerPasskey(value,name),'パスキーを登録しました。クラウドへの保存も完了しています。','登録未完了: ');});
  const removePasskey=$('profilePasskeyRemoveBtn');if(removePasskey)removePasskey.addEventListener('click',()=>{const value=currentPassphrase&&currentPassphrase.value;if(!value){setProfileSecurityStatus('現在のパスフレーズを入力してください。',true);return;}if(!window.confirm('登録済みのすべてのパスキーをtestCodeから解除しますか？端末のパスキー自体は削除されません。'))return;runProfileSecurity(()=>MangaVault.removePasskeys(value),'すべてのパスキーを解除しました。');});
  const resetPassphrase=$('profilePassphraseResetBtn');if(resetPassphrase)resetPassphrase.addEventListener('click',()=>{const next=$('profileNewPassphrase');const confirmation=$('profileNewPassphraseConfirm');if(!next||!next.value){setProfileSecurityStatus('新しいパスフレーズを入力してください。',true);return;}if(!confirmation||next.value!==confirmation.value){setProfileSecurityStatus('新しいパスフレーズが一致しません。',true);return;}runProfileSecurity(()=>MangaVault.changePassphrase(next.value),'パスフレーズを再設定しました。');});
  const lockBtn=$('profileLockBtn');if(lockBtn)lockBtn.addEventListener('click',()=>{if(window.ProfileMenu&&typeof ProfileMenu.lock==='function')ProfileMenu.lock(lockBtn);});
  const logoutBtn=$('profileLogoutBtn');if(logoutBtn)logoutBtn.addEventListener('click',()=>{if(window.ProfileMenu&&typeof ProfileMenu.logout==='function')ProfileMenu.logout(logoutBtn);});
  renderFixedNonVpnIps();
  const edit=$('editHomeBtn');if(edit)edit.hidden=true;syncHeaderRoute();
}
function loadScript(src,id){return new Promise((resolve,reject)=>{let existing=id&&document.getElementById(id);if(existing?.dataset.failed==='1'){existing.remove();existing=null;}if(existing){if(existing.dataset.loaded==='1'){resolve();return;}existing.addEventListener('load',resolve,{once:true});existing.addEventListener('error',(event)=>{existing.dataset.failed='1';existing.remove();reject(event);},{once:true});return;}const script=document.createElement('script');if(id)script.id=id;script.src=src;script.addEventListener('load',()=>{script.dataset.loaded='1';resolve();},{once:true});script.addEventListener('error',(event)=>{script.dataset.failed='1';script.remove();reject(event);},{once:true});document.body.appendChild(script);});}
function syncHeaderRoute(){
  const route=routeName();
  document.querySelectorAll('.topActions a[href], .globalShellNav a[href]').forEach((link)=>{
    const name=new URL(link.href,location.href).pathname.split('/').pop();
    const active=(route==='home'&&name==='home.html')||(route==='manga'&&name==='manga.html')||(route==='video'&&name==='video.html');
    link.classList.toggle('topActionCurrent',active);if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  });
  if(window.AppDesktopRail)AppDesktopRail.syncActive();
  if(window.MobileBottomNav&&typeof MobileBottomNav.syncActive==='function')MobileBottomNav.syncActive();
}
function cleanupMangaRoute(runtime=mangaRouteRuntime){if(!runtime)return;if(typeof runtime.cleanup==='function')runtime.cleanup();if(mangaRouteRuntime===runtime)mangaRouteRuntime=null;mangaRouteBootPromise=null;}
function cleanupVideoRoute(){if(videoRouteRuntime)videoRouteRuntime.detach();}
function renderVpnGate(target,route){
  target.replaceChildren();
  const gateStatus=window.MangaReaderMediaAccess&&window.MangaReaderMediaAccess.getStatus();
  const checking=gateStatus==='pending'||gateStatus==='checking';
  const section=document.createElement('section');section.className='vpnRouteGate profileContent';section.setAttribute('aria-live','polite');
  const heading=document.createElement('h2');heading.textContent=route==='video'?'動画一覧を開くにはVPN接続が必要です':'漫画一覧を開くにはVPN接続が必要です';
  const message=document.createElement('p');message.className='profileLead';message.textContent='VPN接続を確認できるまで、保存データと一覧を表示しません。接続後に再確認してください。';
  if(checking){heading.textContent=route==='video'?'動画を読み込んでいます':'本棚を読み込んでいます';message.textContent='VPN接続を確認しています。';section.classList.add('vpnRouteChecking');}
  const actions=document.createElement('div');actions.className='vpnRouteActions';
  const button=document.createElement('button');button.type='button';button.className='glassBtn vpnStatusButton';button.dataset.vpnStatusButton='1';button.dataset.vpnRecheckButton='1';button.textContent=checking?'VPN確認中':'VPN接続を再確認';button.title='VPN接続を完全に再確認します。';button.disabled=checking;
  const diagnostics=document.createElement('button');diagnostics.type='button';diagnostics.className='glassBtn vpnDiagnosticsButton';diagnostics.dataset.vpnDiagnosticsButton='1';diagnostics.textContent='VPN診断';diagnostics.title='VPN判定の詳細を表示します。';
  actions.append(button,diagnostics);section.append(heading,message,actions);target.append(section);
}
async function ensureVpnGate(){
  if(window.MangaReaderMediaAccess)return window.MangaReaderMediaAccess;
  await loadScript('media-access-gate.js?v=20261010-vpn-diagnostics','spaMediaGate');
  return window.MangaReaderMediaAccess;
}
function cleanupMangaShell(){cleanupMangaRoute();document.querySelectorAll('#metadataSuggestions,#saveDialogOverlay,#customAddOverlay,#editItemOverlay,#bulkEditOverlay,#bulkDetectOverlay,#savedListOverlay,#tocOverlay').forEach((node)=>node.remove());}
async function renderVideo(generation){
  const target=getMount();
  if(!target)return;
  cleanupMangaShell();
  videoRouteRuntime?.detach({ preserveListState: true });
  target.replaceChildren();
  try{
    const gate=await ensureVpnGate();
    if(generation!==renderGeneration)return;
    if(!gate){renderVpnGate(target,'video');setTitle('video');syncHeaderRoute();return;}
    if(!window.VideoListRouteFactory)await loadScript('video-list-route.js?v=20261208-direct-availability','spaVideoListRoute');
    if(!window.MangaReaderVideoTemplate)await loadScript('video-list-template.js?v=20261010-vpn-navigation','spaVideoListTemplate');
    if(generation!==renderGeneration)return;
    if(!videoRouteRuntime)videoRouteRuntime=window.VideoListRouteFactory.create({
      documentRef:document,
      loadScript,
      loadMediaGate:()=>window.MangaReaderMediaAccess?Promise.resolve():loadScript('media-access-gate.js?v=20261010-vpn-diagnostics','spaMediaGate'),
      mediaAccess:gate,
    });
    const mounted=await videoRouteRuntime.start({mountElement:target});
    if(generation!==renderGeneration)return;
    if(!mounted)throw new Error('video route start cancelled');
    if(gate&&typeof gate.syncUi==='function')gate.syncUi();
    setTitle('video');syncHeaderRoute();
  }catch(_){
    if(generation!==renderGeneration)return;
    videoRouteRuntime?.detach();
    target.innerHTML='<section class="profileContent"><h2>動画一覧を読み込めませんでした</h2><p>ホームへ戻って再試行してください。</p><a class="glassBtn" href="home.html">ホームへ戻る</a></section>';
  }
}
async function renderManga(generation){
  const target=getMount();
  if(!target)return;
  cleanupMangaShell();
  target.replaceChildren();
  let routeRuntime=null;
  try{
    const gate=await ensureVpnGate();
    if(generation!==renderGeneration)return;
    if(!gate){renderVpnGate(target,'manga');setTitle('manga');syncHeaderRoute();return;}
    if(!window.MangaListRouteFactory) await loadScript('manga-list-route.js?v=20261207-bookshelf-return-page','spaMangaListRoute');
    if(generation!==renderGeneration)return;
    routeRuntime=window.MangaListRouteFactory.create({documentRef:document,windowRef:window,mediaAccess:gate});
    mangaRouteRuntime=routeRuntime;
    const mounted=await routeRuntime.start({mountElement:target});
    if(generation!==renderGeneration||mangaRouteRuntime!==routeRuntime){cleanupMangaRoute(routeRuntime);return;}
    if(!mounted)throw new Error('manga route start cancelled');
    if(gate&&typeof gate.syncUi==='function')gate.syncUi();
    setTitle('manga');syncHeaderRoute();
  }catch(_){
    if(routeRuntime)cleanupMangaRoute(routeRuntime);
    if(generation===renderGeneration)target.innerHTML='<section class="profileContent"><h2>漫画一覧を読み込めませんでした</h2><p>ホームへ戻って再試行してください。</p><a class="glassBtn" href="home.html">ホームへ戻る</a></section>';
  }
}
function renderRoute(){ensureAppShell();const route=routeName(),generation=++renderGeneration,app=document.getElementById('homeApp');if(route==='manga'||route==='video'){const gate=window.MangaReaderMediaAccess;lastVpnRouteAccess=route+':'+(gate&&gate.canReadProtectedData&&gate.canReadProtectedData()?'allowed':'blocked');}else lastVpnRouteAccess='';document.documentElement.classList.toggle('reader-entry-manga',route==='manga');document.documentElement.classList.toggle('reader-entry-video',route==='video');if(app){app.classList.toggle('reader-route',['manga','video'].includes(route));app.dataset.readerRoute=route;}if(route!=='video')cleanupVideoRoute();if(route!=='manga')cleanupMangaShell();if(route!=='profile'&&profileHistoryCleanup){profileHistoryCleanup();profileHistoryCleanup=null;}if(route==='profile')renderProfile();else if(route==='manga')renderManga(generation);else if(route==='video')renderVideo(generation);else renderHome();document.dispatchEvent(new CustomEvent('home-profile-routechange',{detail:{route}}));}
function handleVpnStatusChange(event){
  refreshProfileVpnDiagnostics();
  const route=routeName();
  refreshProfileShortsResetAccess();
  const next=String(event&&event.detail&&event.detail.status||'');
  if(next==='allowed'&&syncDirty&&!syncRunning){
    if(typeof MangaVault.syncLatest==='function')MangaVault.syncLatest().catch(()=>{});
    else runHomeSync(syncDirtyMessage||'保留中の変更を同期しました');
  }
  if(route!=='manga'&&route!=='video')return;
  if(next==='pending'||next==='checking'){
    if(lastVpnRouteAccess!==route+':allowed')return;
    lastVpnRouteAccess=route+':blocked';
    renderRoute();
    return;
  }
  if(next!=='allowed'&&next!=='blocked')return;
  const marker=route+':'+(next==='allowed'?'allowed':'blocked');
  if(marker===lastVpnRouteAccess)return;
  lastVpnRouteAccess=marker;
  renderRoute();
}
document.addEventListener('manga-reader-vpn-diagnostics',refreshProfileVpnDiagnostics);
function navigate(path,{replace=false}={}){const target=new URL(path,location.href),name=target.pathname.split('/').pop();if(!SPA_PAGES.includes(name)){location.href=target.href;return true;}if(replace)history.replaceState({appShellSPA:true},'',target.href);else history.pushState({appShellSPA:true},'',target.href);lastSpaUrl=location.href;renderRoute();return true;}
function intercept(event){if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;const link=event.target.closest('a[href]');if(!link||link.target||link.hasAttribute('download'))return;const target=new URL(link.href,location.href),name=target.pathname.split('/').pop();if(target.origin===location.origin&&SPA_PAGES.includes(name)){event.preventDefault();navigate(target.href);}}
function isWorksheetHistoryChange(beforeHref,afterHref){
  try{
    const before=new URL(beforeHref),after=new URL(afterHref);
    if(before.pathname!==after.pathname||before.pathname.split('/').pop()!=='manga.html'||before.hash!==after.hash)return false;
    // The worksheet owns just this URL parameter. Do not unmount the shelf
    // when Back/Forward changes the Excel overlay's history entry.
    if(before.searchParams.get('view')==='spreadsheet')before.searchParams.delete('view');
    if(after.searchParams.get('view')==='spreadsheet')after.searchParams.delete('view');
    return before.href===after.href;
  }catch(_){return false;}
}
function handleRoutePopstate(){
  if(location.href===lastSpaUrl)return;
  const previous=lastSpaUrl;
  lastSpaUrl=location.href;
  if(isWorksheetHistoryChange(previous,lastSpaUrl))return;
  renderRoute();
}
async function start(){
  ensureAppShell();
  if(guestMode){
    document.documentElement.classList.remove('auth-pending');
    applyTheme(currentTheme());
    document.addEventListener('click',intercept);
    document.addEventListener('manga-reader-vpn-status',handleVpnStatusChange);
    window.addEventListener('popstate',handleRoutePopstate);
    await ensureVpnGate().catch(()=>null);
    renderRoute();
    return;
  }
  if(!session||!session.refresh_token||!config.url||!config.publishableKey){showLogin();return;}
  if(!MangaVault.loadActive()){showVault();return;}
  try{
    await MangaVault.ensureSession();
    document.documentElement.classList.remove('auth-pending');
  }catch(error){
    if(typeof MangaVault.isSessionAuthError==='function'&&MangaVault.isSessionAuthError(error))MangaVault.saveSession(null);
    showLogin();
    return;
  }
  applyTheme(currentTheme());
  document.addEventListener('click',intercept);
  document.addEventListener('manga-reader-vpn-status',handleVpnStatusChange);
  window.addEventListener('popstate',handleRoutePopstate);
  // The home route must also initialize the VPN gate so its status badge updates
  // without visiting the video/profile sections or pressing manual recheck.
  await ensureVpnGate().catch(()=>null);
  renderRoute();
  if(typeof MangaVault.syncLatest==='function')MangaVault.syncLatest().catch(()=>{});
}
window.HomeProfileSPA={navigate,renderRoute,ensureAppShell};
start();
})();

