const DATA_KEYS={folders:'mangaReaderSavedFolders',items:'mangaReaderSavedItems',videos:'mangaReaderVideos',videoDomainVisibility:'mangaReaderVideoDomainVisibility',videoFolders:'mangaReaderVideoFolders',videoMeta:'mangaReaderVideoMeta',videoMarkers:'mangaReaderVideoMarkers',videoShortsState:'mangaReaderVideoShortsState',authorCards:'mangaReaderAuthorCards',mangaInfo:'mangaReaderInfoCache',toc:'mangaReaderToc',lastPages:'mangaReaderLastPage',theme:'mangaReaderTheme',dashboardVisibility:'mangaReaderDashboardVisibility',homeCards:'mangaReaderHomeCards',study:'mangaReaderStudy',indexSearchSettings:'mangaReaderIndexSearchSettings',roppoState:'mangaReaderRoppoState',statuteNotes:'mangaReaderStatuteNotes',statuteDefinitions:'testCode.statutes.definitions.v1',profileAvatar:'mangaReaderProfileAvatar',driveGalleryEncrypted:'mangaReaderDriveGalleryEncrypted',gameSave:'mangaReaderCityDaysSave'};
const LOCAL_ONLY_KEYS=['mangaReaderVaultDeletionJournal','mangaReaderVaultSyncTombstones'];
function pointerPath(...parts){const escape=(value)=>String(value).replace(/~/g,'~0').replace(/\//g,'~1');return'/'+parts.map(escape).join('/')}
const defaultDashboardVisibility={continue:false,'recent-added':false,'recent-read':false,unread:false,random:false,favorites:false};
const defaultHomeCards=['bookshelf','roppo','index-search','study','quiz','links','egov','courts','moj-exam'];
const defaultIndexSearchSettings={matchModes:{exact:true,partial:true,and:true,fuzzy:true},activeKind:'all',selectedSubjects:[],selectedBookIds:[]};
const defaultMemoVisibility={requirements:true,effects:true,definitions:true,purpose:true};
const defaultRoppoState={schemaVersion:3,notes:{},favorites:[],recent:[],preferences:{selectedGroup:'constitutional-law',selectedLawId:'321CONSTITUTION',memoMode:'view',memoVisibility:{...defaultMemoVisibility}}};
const roppoGroups={'constitutional-law':['321CONSTITUTION'],'civil-law':['129AC0000000089'],'criminal-law':['140AC0000000045'],'civil-procedure':['408AC0000000109'],'criminal-procedure':['323AC0000000131'],'administrative-law':['405AC0000000088','337AC0000000139','426AC0000000068','322AC0000000125'],'company-law':['417AC0000000086']};const roppoLawIds=new Set(Object.values(roppoGroups).flat());
const defaultStudySubjects=[{id:'constitutional-law',name:'憲法'},{id:'administrative-law',name:'行政法'},{id:'civil-law',name:'民法'},{id:'commercial-law',name:'商法'},{id:'civil-procedure',name:'民事訴訟法'},{id:'criminal-law',name:'刑法'},{id:'criminal-procedure',name:'刑事訴訟法'},{id:'labor-law',name:'労働法'}];
const createEmptyStudy=()=>({schemaVersion:1,subjects:defaultStudySubjects.map((item)=>({...item})),genres:[],definitions:[],arguments:[],argumentDrafts:{},argumentProgress:{},recentAttempts:[],progress:{},pendingGradings:[],pendingSyncOps:[],appliedOperationIds:[],gamification:{xp:0,streak:0,lastStudyDate:null},preferences:{autoSpeak:false}});
const cloneIndexSearchSettings=()=>({matchModes:{...defaultIndexSearchSettings.matchModes},activeKind:'all',selectedSubjects:[],selectedBookIds:[]});const cloneRoppoState=()=>({schemaVersion:3,notes:{},favorites:[],recent:[],preferences:{selectedGroup:defaultRoppoState.preferences.selectedGroup,selectedLawId:defaultRoppoState.preferences.selectedLawId,memoMode:'view',memoVisibility:{...defaultMemoVisibility}}});
const defaults={folders:[],items:[],videos:[],videoDomainVisibility:{},videoFolders:[],videoMeta:{},videoMarkers:{},videoShortsState:{schemaVersion:1,queue:[],currentIndex:0,currentTime:0,knownVideoIds:[],generation:0,updatedAt:0,revision:0},authorCards:[],mangaInfo:{},toc:{},lastPages:{},theme:'dark',dashboardVisibility:{mobile:{...defaultDashboardVisibility},desktop:{...defaultDashboardVisibility}},homeCards:defaultHomeCards.slice(),study:createEmptyStudy(),indexSearchSettings:cloneIndexSearchSettings(),roppoState:cloneRoppoState(),statuteNotes:{},statuteDefinitions:[],profileAvatar:'',driveGalleryEncrypted:null,gameSave:null,vaultSyncTombstones:[]};
const isObject=(value)=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
const SENSITIVE_UNKNOWN_KEY=/(?:password|passphrase|secret|credential|access[_-]?token|refresh[_-]?token|api[_-]?key|private[_-]?key|vault[_-]?key)/i;
function preserveUnknownShape(value){if(Array.isArray(value))return value.map(preserveUnknownShape);if(!value||typeof value!=='object')return value;const result={};Object.entries(value).forEach(([key,child])=>{if(!SENSITIVE_UNKNOWN_KEY.test(key))result[key]=preserveUnknownShape(child)});return result}
const normalizeDashboardProfile=(value)=>{const source=isObject(value),result={...preserveUnknownShape(source),...defaultDashboardVisibility};Object.keys(defaultDashboardVisibility).forEach((key)=>{if(typeof source[key]==='boolean')result[key]=source[key]});return result};const normalizeDashboardVisibility=(value)=>{const source=isObject(value);return source.mobile&&source.desktop?{...preserveUnknownShape(source),mobile:normalizeDashboardProfile(source.mobile),desktop:normalizeDashboardProfile(source.desktop)}:{...preserveUnknownShape(source),mobile:normalizeDashboardProfile(),desktop:normalizeDashboardProfile()}};const normalizeHomeCards=(value)=>Array.isArray(value)?value.map((id)=>String(id||'')).filter(Boolean):defaultHomeCards.slice();const normalizeStringArray=(value)=>Array.isArray(value)?value.map((item)=>String(item??'').trim()).filter(Boolean):[];
function normalizeVideoDomainVisibility(value) {
  return Object.fromEntries(Object.entries(isObject(value)).filter(([domain, visible]) =>
    typeof visible === 'boolean' && domain.length <= 253 &&
    (domain === '' || /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/.test(domain) || /^\[[a-f0-9:.]+\]$/.test(domain))));
}
const VIDEO_MARKER_ICONS=new Set(['water','triangle','toilet','hand']);
const LEGACY_MARKER_ICONS={water:'water','water-splash':'water','水しぶき':'water',triangle:'triangle','upward-triangle':'triangle','上向き三角':'triangle',toilet:'toilet','toilet-mark':'toilet','トイレマーク':'toilet','便器':'toilet',hand:'hand'};
function normalizeVideoMarkers(value){const result={};Object.entries(isObject(value)).forEach(([rawId,rawMarkers])=>{const id=String(rawId||'').trim();if(!id||!Array.isArray(rawMarkers))return;const markers=[],legacyCounts=new Map();rawMarkers.forEach((raw)=>{const marker=isObject(raw),seconds=Number(marker.seconds);if(!Number.isFinite(seconds)||seconds<0)return;const endSeconds=marker.endSeconds==null?null:Number(marker.endSeconds);if(endSeconds!==null&&(!Number.isFinite(endSeconds)||endSeconds<=seconds))return;const requested=String(marker.icon||'').trim(),label=String(marker.label||'').trim().toLocaleLowerCase('ja'),icon=VIDEO_MARKER_ICONS.has(requested)?requested:(LEGACY_MARKER_ICONS[requested]||LEGACY_MARKER_ICONS[label]||'triangle'),fingerprint=String(seconds)+':'+icon,ordinal=legacyCounts.get(fingerprint)||0;legacyCounts.set(fingerprint,ordinal+1);const markerId=typeof marker.id==='string'&&marker.id.trim()?marker.id.trim():'legacy-'+encodeURIComponent(fingerprint)+'-'+ordinal;const normalizedMarker={...preserveUnknownShape(marker),id:markerId,seconds,icon};if(endSeconds!==null)normalizedMarker.endSeconds=endSeconds;else delete normalizedMarker.endSeconds;delete normalizedMarker.label;markers.push(normalizedMarker)});if(markers.length)result[id]=markers});return result}
const defaultVideoShortsState={schemaVersion:1,queue:[],currentIndex:0,currentTime:0,knownVideoIds:[],generation:0,updatedAt:0,revision:0};
const safeInteger=(value)=>Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):0;
function normalizeVideoShortsState(value){const source=isObject(value),entryTypes=new Set(['marker','random-short','overflow-landscape','overflow-long']);const queue=(Array.isArray(source.queue)?source.queue:[]).map((raw)=>{const entry=isObject(raw),videoId=String(entry.videoId||'').trim(),startSeconds=Number(entry.startSeconds),endSeconds=Number(entry.endSeconds),tier=Number(entry.tier);if(!videoId||!Number.isFinite(startSeconds)||startSeconds<0||!Number.isFinite(endSeconds)||endSeconds<startSeconds||!entryTypes.has(entry.entryType)||!Number.isSafeInteger(tier)||tier<1||tier>5)return null;return{...preserveUnknownShape(entry),videoId,startSeconds,endSeconds,entryType:entry.entryType,tier,generation:safeInteger(entry.generation)}}).filter(Boolean);const currentIndex=queue.length?Math.min(safeInteger(source.currentIndex),queue.length-1):0,active=queue[currentIndex],rawTime=Number(source.currentTime),currentTime=queue.length&&Number.isFinite(rawTime)&&rawTime>=0?Math.max(active.startSeconds,Math.min(rawTime,active.endSeconds)):0;return{...preserveUnknownShape(source),schemaVersion:1,queue,currentIndex,currentTime,knownVideoIds:normalizeStringArray(source.knownVideoIds).filter((id,index,list)=>list.indexOf(id)===index),generation:safeInteger(source.generation),updatedAt:Number.isFinite(Number(source.updatedAt))&&Number(source.updatedAt)>=0?Number(source.updatedAt):0,revision:safeInteger(source.revision)}}
function normalizeIndexSearchSettings(value){const source=isObject(value),modes=isObject(source.matchModes),allowedKinds=new Set(['all','matter','case','statute']);return{...preserveUnknownShape(source),matchModes:{...preserveUnknownShape(modes),exact:modes.exact===undefined?true:Boolean(modes.exact),partial:modes.partial===undefined?true:Boolean(modes.partial),and:modes.and===undefined?true:Boolean(modes.and),fuzzy:modes.fuzzy===undefined?true:Boolean(modes.fuzzy)},activeKind:allowedKinds.has(source.activeKind)?source.activeKind:'all',selectedSubjects:normalizeStringArray(source.selectedSubjects),selectedBookIds:normalizeStringArray(source.selectedBookIds)}}
function normalizeMemoVisibility(value){const source=isObject(value),result={...preserveUnknownShape(source)};Object.keys(defaultMemoVisibility).forEach((key)=>{result[key]=typeof source[key]==='boolean'?source[key]:true});return result}
function normalizeRoppoState(value){const source=isObject(value),notes={};Object.entries(isObject(source.notes)).forEach(([key,note])=>{const n=isObject(note);if(!/^.+\|.+\|P_[^|]+$/.test(key))return;const structured={requirements:typeof n.requirements==='string'?n.requirements:'',effects:typeof n.effects==='string'?n.effects:'',definitions:typeof n.definitions==='string'?n.definitions:'',purpose:typeof n.purpose==='string'?n.purpose:''};if(!Object.values(structured).some((v)=>v.trim()))return;notes[key]={...preserveUnknownShape(n),...structured,updatedAt:typeof n.updatedAt==='string'?n.updatedAt:''}});const seenFavorites=new Set(),favorites=[];(Array.isArray(source.favorites)?source.favorites:[]).forEach((key)=>{if(typeof key!=='string'||!key.includes('|')||seenFavorites.has(key))return;seenFavorites.add(key);favorites.push(key)});const recent=[],seenRecent=new Set();(Array.isArray(source.recent)?source.recent:[]).forEach((entry)=>{const item=isObject(entry),lawId=String(item.lawId||'').trim(),articleKey=String(item.articleKey||'').trim(),key=`${lawId}|${articleKey}`;if(!roppoLawIds.has(lawId)||!articleKey||seenRecent.has(key))return;seenRecent.add(key);recent.push({lawId,articleKey,viewedAt:typeof item.viewedAt==='string'?item.viewedAt:''})});const prefs=isObject(source.preferences),selectedGroup=roppoGroups[prefs.selectedGroup]?prefs.selectedGroup:defaultRoppoState.preferences.selectedGroup,selectedLawId=roppoGroups[selectedGroup].includes(prefs.selectedLawId)?prefs.selectedLawId:roppoGroups[selectedGroup][0],memoMode=prefs.memoMode==='edit'?'edit':'view';return{...preserveUnknownShape(source),schemaVersion:3,notes,favorites,recent:recent.slice(0,50),preferences:{...preserveUnknownShape(prefs),selectedGroup,selectedLawId,memoMode,memoVisibility:normalizeMemoVisibility(prefs.memoVisibility)}}}
function normalizeDriveGalleryEncrypted(value){if(!value||typeof value!=='object'||Array.isArray(value))return null;if(value.type!=='testcode-drive-gallery-settings'||value.version!==1||typeof value.iv!=='string'||typeof value.ciphertext!=='string'||!/^[A-Za-z0-9_-]{16}$/.test(value.iv)||!/^[A-Za-z0-9_-]{22,2100000}$/.test(value.ciphertext))return null;return{type:value.type,version:1,iv:value.iv,ciphertext:value.ciphertext}}
function normalizeProfileAvatar(value){return typeof value==='string'&&value.length<=100000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:''}
function normalizeStatuteNotes(value){const result={};Object.entries(isObject(value)).forEach(([key,note])=>{if(!note||typeof note!=='object'||Array.isArray(note))return;const text=String(note.text??'').trim();if(!text)return;result[String(key).trim()]={...preserveUnknownShape(note),text,updatedAt:Number(note.updatedAt)>0?Number(note.updatedAt):Date.now(),tags:normalizeStringArray(note.tags)}});return result}
function normalizeStudyForVault(value){const x=isObject(value),base=createEmptyStudy();return{...preserveUnknownShape(x),schemaVersion:1,subjects:Array.isArray(x.subjects)&&x.subjects.length?x.subjects:base.subjects,genres:Array.isArray(x.genres)?x.genres:[],definitions:Array.isArray(x.definitions)?x.definitions:[],arguments:Array.isArray(x.arguments)?x.arguments:[],argumentDrafts:isObject(x.argumentDrafts),argumentProgress:isObject(x.argumentProgress),recentAttempts:Array.isArray(x.recentAttempts)?x.recentAttempts:[],progress:isObject(x.progress),pendingGradings:Array.isArray(x.pendingGradings)?x.pendingGradings:[],pendingSyncOps:Array.isArray(x.pendingSyncOps)?x.pendingSyncOps:[],appliedOperationIds:Array.isArray(x.appliedOperationIds)?x.appliedOperationIds:[],gamification:{...base.gamification,...preserveUnknownShape(isObject(x.gamification))},preferences:{...base.preferences,...preserveUnknownShape(isObject(x.preferences))}}}
function normalize(value){const x=value&&typeof value==='object'?value:{};return{...preserveUnknownShape(x),folders:Array.isArray(x.folders)?preserveUnknownShape(x.folders):[],items:Array.isArray(x.items)?preserveUnknownShape(x.items):[],videos:Array.isArray(x.videos)?preserveUnknownShape(x.videos):[],videoDomainVisibility:normalizeVideoDomainVisibility(x.videoDomainVisibility),videoFolders:Array.isArray(x.videoFolders)?preserveUnknownShape(x.videoFolders):[],videoMeta:preserveUnknownShape(isObject(x.videoMeta)),videoMarkers:normalizeVideoMarkers(x.videoMarkers),videoShortsState:normalizeVideoShortsState(x.videoShortsState),authorCards:Array.isArray(x.authorCards)?preserveUnknownShape(x.authorCards):[],mangaInfo:preserveUnknownShape(isObject(x.mangaInfo)),toc:preserveUnknownShape(isObject(x.toc)),lastPages:preserveUnknownShape(isObject(x.lastPages)),theme:x.theme==='light'?'light':'dark',dashboardVisibility:normalizeDashboardVisibility(x.dashboardVisibility),homeCards:normalizeHomeCards(x.homeCards),study:normalizeStudyForVault(x.study),indexSearchSettings:normalizeIndexSearchSettings(x.indexSearchSettings),roppoState:normalizeRoppoState(x.roppoState),profileAvatar:normalizeProfileAvatar(x.profileAvatar),statuteNotes:normalizeStatuteNotes(x.statuteNotes),statuteDefinitions:Array.isArray(x.statuteDefinitions)?preserveUnknownShape(x.statuteDefinitions):[],driveGalleryEncrypted:normalizeDriveGalleryEncrypted(x.driveGalleryEncrypted),gameSave:x.gameSave&&typeof x.gameSave==='object'&&!Array.isArray(x.gameSave)?preserveUnknownShape(x.gameSave):null,vaultSyncTombstones:normalizeStringArray(x.vaultSyncTombstones).filter((path)=>path.startsWith('/'))}}
function read(storage,key,fallback){try{const raw=rawValue(storage,key);return raw==null?fallback:JSON.parse(raw)}catch(_){return fallback}}function rawValue(storage,key){if(storage&&typeof storage.getItem==='function')return storage.getItem(key);if(storage&&typeof storage.get==='function')return storage.get(key)??null;if(storage&&typeof storage==='object')return Object.prototype.hasOwnProperty.call(storage,key)?storage[key]:null;return null}function setRaw(storage,key,value){if(storage&&typeof storage.setItem==='function')storage.setItem(key,value);else if(storage&&typeof storage.set==='function')storage.set(key,value);else if(storage&&typeof storage==='object')storage[key]=value;else throw new TypeError('保存領域を利用できません。')}function removeRaw(storage,key){if(storage&&typeof storage.removeItem==='function')storage.removeItem(key);else if(storage&&typeof storage.delete==='function')storage.delete(key);else if(storage&&typeof storage==='object')delete storage[key]}function write(storage,key,value){setRaw(storage,key,JSON.stringify(value))}function readTheme(storage){const raw=rawValue(storage,DATA_KEYS.theme);return String(raw??'').replace(/^"|"$/g,'').trim()==='light'?'light':'dark'}
function buildFromStorage(storage=globalThis.localStorage){return normalize({folders:read(storage,DATA_KEYS.folders,[]),items:read(storage,DATA_KEYS.items,[]),videos:read(storage,DATA_KEYS.videos,[]),videoDomainVisibility:read(storage,DATA_KEYS.videoDomainVisibility,{}),videoFolders:read(storage,DATA_KEYS.videoFolders,[]),videoMeta:read(storage,DATA_KEYS.videoMeta,{}),videoMarkers:read(storage,DATA_KEYS.videoMarkers,{}),videoShortsState:read(storage,DATA_KEYS.videoShortsState,defaultVideoShortsState),authorCards:read(storage,DATA_KEYS.authorCards,[]),mangaInfo:read(storage,DATA_KEYS.mangaInfo,{}),toc:read(storage,DATA_KEYS.toc,{}),lastPages:read(storage,DATA_KEYS.lastPages,{}),theme:readTheme(storage),dashboardVisibility:read(storage,DATA_KEYS.dashboardVisibility,{}),homeCards:read(storage,DATA_KEYS.homeCards,defaultHomeCards),study:read(storage,DATA_KEYS.study,{}),indexSearchSettings:read(storage,DATA_KEYS.indexSearchSettings,defaultIndexSearchSettings),roppoState:read(storage,DATA_KEYS.roppoState,defaultRoppoState),statuteNotes:read(storage,DATA_KEYS.statuteNotes,{}),statuteDefinitions:read(storage,DATA_KEYS.statuteDefinitions,[]),profileAvatar:rawValue(storage,DATA_KEYS.profileAvatar)||'',driveGalleryEncrypted:read(storage,DATA_KEYS.driveGalleryEncrypted,null),gameSave:read(storage,DATA_KEYS.gameSave,null),vaultSyncTombstones:[]})}
function applyToStorage(payload,storage=globalThis.localStorage){const data=normalize(payload),snapshot=new Map(Object.values(DATA_KEYS).map((key)=>[key,rawValue(storage,key)]));try{Object.entries(DATA_KEYS).forEach(([name,key])=>{const value=name==='syncTombstones'?data.vaultSyncTombstones:data[name];name==='profileAvatar'?setRaw(storage,key,value):write(storage,key,value)});return data}catch(error){snapshot.forEach((value,key)=>{try{if(value==null)removeRaw(storage,key);else setRaw(storage,key,value)}catch(_){}});throw error}}function clearDeviceData(storage=globalThis.localStorage){[...Object.values(DATA_KEYS),...LOCAL_ONLY_KEYS].forEach((key)=>{removeRaw(storage,key)})}

const MANUAL_VPN_IPS_KEY='testCode.manualVpnIps';
const MANUAL_NON_VPN_IPS_KEY='testCode.manualNonVpnIps';
const originalNormalize=normalize,originalBuildFromStorage=buildFromStorage,originalApplyToStorage=applyToStorage;
const normalizeWithManualIps=(value)=>{const result=originalNormalize(value),source=isObject(value);return{...result,manualVpnIps:normalizeStringArray(source.manualVpnIps),manualNonVpnIps:normalizeStringArray(source.manualNonVpnIps)}};
const buildWithManualIps=(storage=globalThis.localStorage)=>({...originalBuildFromStorage(storage),manualVpnIps:normalizeStringArray(read(storage,MANUAL_VPN_IPS_KEY,[])),manualNonVpnIps:normalizeStringArray(read(storage,MANUAL_NON_VPN_IPS_KEY,[]))});
const applyWithManualIps=(payload,storage=globalThis.localStorage)=>{const keys=[...Object.values(DATA_KEYS),MANUAL_VPN_IPS_KEY,MANUAL_NON_VPN_IPS_KEY],snapshot=new Map(keys.map((key)=>[key,rawValue(storage,key)]));try{const result=originalApplyToStorage(payload,storage),vpn=normalizeStringArray(payload&&payload.manualVpnIps),nonVpn=normalizeStringArray(payload&&payload.manualNonVpnIps);write(storage,MANUAL_VPN_IPS_KEY,vpn);write(storage,MANUAL_NON_VPN_IPS_KEY,nonVpn);return{...result,manualVpnIps:vpn,manualNonVpnIps:nonVpn}}catch(error){snapshot.forEach((value,key)=>{try{if(value==null)removeRaw(storage,key);else setRaw(storage,key,value)}catch(_){}});throw error}};
const clearWithManualIps=(storage=globalThis.localStorage)=>{clearDeviceData(storage);removeRaw(storage,MANUAL_VPN_IPS_KEY);removeRaw(storage,MANUAL_NON_VPN_IPS_KEY)};
const api={DATA_KEYS,LOCAL_ONLY_KEYS,pointerPath,defaults,normalize:normalizeWithManualIps,normalizeVideoDomainVisibility,normalizeVideoMarkers,normalizeVideoShortsState,buildFromLocalStorage:buildWithManualIps,applyToLocalStorage:applyWithManualIps,clearDeviceData:clearWithManualIps,normalizeIndexSearchSettings,normalizeRoppoState,normalizeStatuteNotes};if(typeof window!=='undefined')window.MangaVaultPayload=api;if(typeof module!=='undefined')module.exports=api;

;(function (root) {
  'use strict';
  const payload = typeof module !== 'undefined' && module.exports ? module.exports : root.MangaVaultPayload;
  if (!payload || !payload.DATA_KEYS) return;
  const normalize = payload.normalize;
  const build = payload.buildFromLocalStorage;
  const apply = payload.applyToLocalStorage;
  const own = (value, key) => !!value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, key);
  const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
  payload.DATA_KEYS.videoPropertyDefinitions = 'mangaReaderVideoPropertyDefinitions';
  payload.DATA_KEYS.videoPropertyValues = 'mangaReaderVideoPropertyValues';
  payload.defaults.videoPropertyDefinitions = { schemaVersion: 1, properties: {} };
  payload.defaults.videoPropertyValues = {};
  function normalizeCustomProperties(value) {
    const normalized = normalize(value);
    const source = isRecord(value) ? value : {};
    if (!own(source, 'videoPropertyDefinitions')) normalized.videoPropertyDefinitions = { schemaVersion: 1, properties: {} };
    if (!own(source, 'videoPropertyValues')) normalized.videoPropertyValues = {};
    return normalized;
  }
  function rawValue(storage, key) {
    if (storage && typeof storage.getItem === 'function') return storage.getItem(key);
    if (storage && typeof storage.get === 'function') return storage.get(key) ?? null;
    return storage && typeof storage === 'object' && own(storage, key) ? storage[key] : null;
  }
  function parseValue(storage, key, fallback) {
    const raw = rawValue(storage, key);
    if (raw == null) return fallback;
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }
  payload.normalize = normalizeCustomProperties;
  payload.buildFromLocalStorage = function (storage = globalThis.localStorage) {
    const base = build(storage);
    return normalizeCustomProperties({
      ...base,
      videoPropertyDefinitions: parseValue(storage, payload.DATA_KEYS.videoPropertyDefinitions, { schemaVersion: 1, properties: {} }),
      videoPropertyValues: parseValue(storage, payload.DATA_KEYS.videoPropertyValues, {}),
    });
  };
  payload.applyToLocalStorage = function (value, storage = globalThis.localStorage) {
    return apply(normalizeCustomProperties(value), storage);
  };
}(typeof window !== 'undefined' ? window : globalThis));

;(function(root) {
  const payload = typeof module !== 'undefined' && module.exports ? module.exports : root.MangaVaultPayload;
  if (!payload) return;
  const key = 'testCode.statutes.articleNotes.v1';
  const historyKey = 'testCode.statutes.articleNoteHistory.v1';
  const normalizeObject = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const normalizeNotes = value => Object.fromEntries(Object.entries(normalizeObject(value)).filter(([k,v]) => typeof k === 'string' && typeof v === 'string' && v.trim()));
  const normalizeHistory = value => Object.fromEntries(Object.entries(normalizeObject(value)).filter(([k,v]) => v && typeof v === 'object' && typeof v.key === 'string' && typeof v.before === 'string' && typeof v.after === 'string' && Number.isFinite(v.at)).sort((a,b) => b[1].at-a[1].at).slice(0,50));
  const read = (storage,k) => { try { return JSON.parse(rawValue(storage,k) || '{}'); } catch (_) { return {}; } };
  const write = (storage,k,value) => setRaw(storage,k,JSON.stringify(value));
  const originalNormalize = payload.normalize;
  const originalBuild = payload.buildFromLocalStorage;
  const originalApply = payload.applyToLocalStorage;
  const originalClear = payload.clearDeviceData;
  payload.DATA_KEYS.articleNotes = key;
  payload.DATA_KEYS.articleNoteHistory = historyKey;
  payload.normalize = function(value) {
    const result = originalNormalize(value);
    result.articleNotes = normalizeNotes(value && value.articleNotes);
    result.articleNoteHistory = normalizeHistory(value && value.articleNoteHistory);
    return result;
  };
  payload.buildFromLocalStorage = function(storage = globalThis.localStorage) {
    return payload.normalize({...originalBuild(storage),articleNotes:read(storage,key),articleNoteHistory:read(storage,historyKey)});
  };
  payload.applyToLocalStorage = function(value,storage = globalThis.localStorage) {
    const previousNotes=rawValue(storage,key),previousHistory=rawValue(storage,historyKey);
    try {
      const result=originalApply(value,storage);
      write(storage,key,normalizeNotes(value && value.articleNotes));
      write(storage,historyKey,normalizeHistory(value && value.articleNoteHistory));
      return {...result,articleNotes:normalizeNotes(value && value.articleNotes),articleNoteHistory:normalizeHistory(value && value.articleNoteHistory)};
    } catch(error) {
      if(previousNotes==null)removeRaw(storage,key);else setRaw(storage,key,previousNotes);
      if(previousHistory==null)removeRaw(storage,historyKey);else setRaw(storage,historyKey,previousHistory);
      throw error;
    }
  };
  payload.clearDeviceData = function(storage = globalThis.localStorage) {
    originalClear(storage);
    removeRaw(storage,key);
    removeRaw(storage,historyKey);
  };
})(typeof window !== 'undefined' ? window : globalThis);

;(function(root) {
  'use strict';
  const payload = typeof module !== 'undefined' && module.exports ? module.exports : root.MangaVaultPayload;
  if (!payload) return;
  const key = 'testCode.statutes.definitionReviews.v1';
  const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const normalize = value => Object.fromEntries(Object.entries(object(value)).filter(([id,entry]) =>
    typeof id === 'string' && entry && typeof entry === 'object' && Number.isFinite(entry.lastReviewed) && Number.isFinite(entry.due)));
  const read = storage => { try { return JSON.parse(rawValue(storage,key) || '{}'); } catch (_) { return {}; } };
  const originalNormalize = payload.normalize;
  const originalBuild = payload.buildFromLocalStorage;
  const originalApply = payload.applyToLocalStorage;
  const originalClear = payload.clearDeviceData;
  payload.DATA_KEYS.definitionReviews = key;
  payload.normalize = value => ({ ...originalNormalize(value), definitionReviews: normalize(value && value.definitionReviews) });
  payload.buildFromLocalStorage = function(storage = globalThis.localStorage) {
    return payload.normalize({ ...originalBuild(storage), definitionReviews: read(storage) });
  };
  payload.applyToLocalStorage = function(value, storage = globalThis.localStorage) {
    const old = rawValue(storage,key);
    try {
      const result = originalApply(value, storage);
      setRaw(storage,key, JSON.stringify(normalize(value && value.definitionReviews)));
      return { ...result, definitionReviews: normalize(value && value.definitionReviews) };
    } catch(error) {
      if (old == null) removeRaw(storage,key); else setRaw(storage,key, old);
      throw error;
    }
  };
  payload.clearDeviceData = function(storage = globalThis.localStorage) {
    originalClear(storage);
    removeRaw(storage,key);
  };
})(typeof window !== 'undefined' ? window : globalThis);

;(function(root){
 'use strict';
 const payload=typeof module!=='undefined'&&module.exports?module.exports:root.MangaVaultPayload;
 if(!payload)return;
 const weightsKey='testCode.statutes.definitionFSRSWeights.v1';
 const retentionKey='testCode.statutes.definitionRetention.v1';
 const read=(storage,key)=>rawValue(storage,key);
 const parse=(raw)=>{try{return JSON.parse(raw)}catch(_){return null}};
 const validWeights=value=>Array.isArray(value)&&value.length===21&&value.every(v=>Number.isFinite(v)&&v>=0&&v<100)&&value[0]>0&&value[20]>=0.1&&value[20]<=0.8;
 const retention=value=>Number.isFinite(Number(value))&&Number(value)>=0.7&&Number(value)<=0.97?Number(value):0.9;
 const oldNormalize=payload.normalize,oldBuild=payload.buildFromLocalStorage,oldApply=payload.applyToLocalStorage,oldClear=payload.clearDeviceData;
 payload.DATA_KEYS.definitionFSRSWeights=weightsKey;
 payload.DATA_KEYS.definitionRetention=retentionKey;
 payload.normalize=function(value){
   const result=oldNormalize(value);
   const weights=value&&value.definitionFSRSWeights;
   return {...result,definitionFSRSWeights:validWeights(weights)?weights:null,definitionRetention:retention(value&&value.definitionRetention)};
 };
 payload.buildFromLocalStorage=function(storage=globalThis.localStorage){
   const base=oldBuild(storage);
   return payload.normalize({...base,definitionFSRSWeights:parse(read(storage,weightsKey)),definitionRetention:read(storage,retentionKey)});
 };
 payload.applyToLocalStorage=function(value,storage=globalThis.localStorage){
   const priorW=read(storage,weightsKey),priorR=read(storage,retentionKey);
   try {
     const result=oldApply(value,storage);
     const config=payload.normalize(value);
     if(config.definitionFSRSWeights) setRaw(storage,weightsKey,JSON.stringify(config.definitionFSRSWeights));
     else removeRaw(storage,weightsKey);
     setRaw(storage,retentionKey,String(config.definitionRetention));
     return {...result,definitionFSRSWeights:config.definitionFSRSWeights,definitionRetention:config.definitionRetention};
   }catch(error){
     if(priorW==null)removeRaw(storage,weightsKey);else setRaw(storage,weightsKey,priorW);
     if(priorR==null)removeRaw(storage,retentionKey);else setRaw(storage,retentionKey,priorR);
     throw error;
   }
 };
 payload.clearDeviceData=function(storage=globalThis.localStorage){oldClear(storage);removeRaw(storage,weightsKey);removeRaw(storage,retentionKey);};
})(typeof window!=='undefined'?window:globalThis);

/* Keep enrolled statutes and spaced-repetition progress independent from the media Vault.
 * Old media snapshots must not roll back the encrypted statutes corpus on restore. */
;(function(root) {
  'use strict';
  const payload = typeof module !== 'undefined' && module.exports ? module.exports : root.MangaVaultPayload;
  if (!payload) return;
  const apply = payload.applyToLocalStorage;
  const fields=['testCode.statutes.definitions.v1','testCode.statutes.articleNotes.v1','testCode.statutes.articleNoteHistory.v1','testCode.statutes.definitionReviews.v1','testCode.statutes.definitionFSRSWeights.v1','testCode.statutes.definitionRetention.v1','testCode.statutes.manualCards.v1'];
  payload.applyToLocalStorage=function(value,storage=root.localStorage){
    let user=null, key=null;
    try {user=root.MangaVault?.loadSession?.()?.user?.id; key=JSON.parse(rawValue(storage,'testCode.statutes.deviceKey.v1')||'null');}catch(_){}
    if(!user||key?.user!==user||typeof key.raw!=='string')return apply(value,storage);
    const saved=fields.map(field=>rawValue(storage,field));
    try {
      const result=apply(value,storage);
      fields.forEach((field,i)=>saved[i]===null?removeRaw(storage,field):setRaw(storage,field,saved[i]));
      return result;
    } catch(error) {
      fields.forEach((field,i)=>saved[i]===null?removeRaw(storage,field):setRaw(storage,field,saved[i]));
      throw error;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
