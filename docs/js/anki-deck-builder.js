import {markdownHtml,validateMarkdown} from './anki-card-markdown.js?v=97';
import {ensureCardFont,hasSitelen} from './anki-card-font.js?v=97';
import {renderTextWithMath as renderCardText} from './anki-math-view.js?v=123';
import {withoutMath} from './anki-math.js?v=123';
import {renderOcclusion} from './anki-occlusion-view.js?v=123';
import {normalizeUrlToken,urlHtml,urlEditor,renderExternalReference,renderLocalVideo,renderLocalRaster,bindNativeAudio,stopMediaPlayback} from './anki-external-media.js?v=123';
import {APPLICATION_URL} from './anki-provenance.js?v=123';
import {validateCardEditor as validateLibraryBackupEditor,TP_DEFAULTS,validateTpSettings,assertTpGeneration,assertRenderSource,assertTpBlockSource,TP_BLOCK_SOURCE_LIMIT} from './anki-card-editor-data.js?v=123';
import {validTokens,tokensHtml} from './anki-study-data.js?v=123';
import SitelenRenderer, { NanpaParser } from "./renderer-fontuploads-renderer-preview-bottom-detect-final-fixed-yearless-datetime.js?v=317";
import { buildSitelenAudioPlan, playSitelenAudioPlan, buildSitelenSentenceAudioBuffersFromRawText } from "./sitelen-audio-plan.js?v=85";
import { createTokiPonaVoice, wavBytesFromSamples } from "./toki-pona-voice-api.js?v=92";
import { REFERENCE_AUDIO_MANIFEST } from "./audio-manifest.js?v=41";
import {
  createSitelenFontPairController,
  TEXT_FONT_OPTION_SITELEN,
  TEXT_FONT_OPTION_NANPA_LINJA_N,
} from "./sitelen-font-pair-controller-merged-updated-font-label.js?v=anki123";
import { CartoucheApi } from "./cartouche-api-v3-previewdesc.js";
import {
  createZipBlob,
  downloadBlob,
  encodeUtf8,
} from "./simple-zip.js";

import {encodeGeneratedPng,fitGeneratedDeckMedia,validateMedia,mediaType} from './anki-interchange-media.js?v=123';
import { buildAnkiPackage, referencedMedia, parseGeneratedCardHtml } from './anki-package-exporter.js?v=123';
import {listDecks,readLibraryDeck,saveBuiltDeck} from './anki-study-storage.js?v=123';
import {TOKI_PONA_VERSION,LESSON_TYPES,ordinarySource,loadTokiPonaCurriculum,buildTokiPonaNotes} from './anki-toki-pona-curriculum.js?v=1';
const APP_SCHEMA_VERSION = 3;
let libraryStaging=false;
let libraryTarget=null,libraryDirty=false,librarySaving=null,libraryTimer=null,libraryError=null,libraryLoading=false;
let builderReadyResolve,builderReadyReject;
const builderReady=new Promise((resolve,reject)=>{builderReadyResolve=resolve;builderReadyReject=reject;});
builderReady.catch(()=>{});
function libraryStatus(message){$('libraryEditorStatus').textContent=message;}
function queueLibrarySave(){if(libraryLoading||librarySaving||state.exportRunning)return;libraryDirty=true;libraryError=null;libraryStatus('Unsaved changes — saving…');clearTimeout(libraryTimer);libraryTimer=setTimeout(()=>{void flushLibraryProject().catch(()=>{});},0);}
export async function flushLibraryProject(){await builderReady;clearTimeout(libraryTimer);if(librarySaving)return librarySaving;if(!libraryTarget||!libraryDirty)return;librarySaving=(async()=>{try{libraryStatus('Saving cards and media…');await generateExportZip('library');libraryDirty=false;libraryError=null;libraryStatus('Saved locally.');}catch(e){libraryError=e;libraryStatus('Not saved: '+e.message+' — correct the problem or retry Save deck.');throw e;}finally{librarySaving=null;}})();return librarySaving;}
export function libraryProjectActive(){return !!libraryTarget;}
export function currentLibraryId(){return libraryTarget?.id||null;}
export async function leaveLibraryProject(){await builderReady;if(el.editorOverlay.classList.contains('open'))throw Error('Save or cancel the open note first.');if(state.exportRunning&&!librarySaving)throw Error('Wait for the current export to finish.');await flushLibraryProject();libraryTarget=null;libraryDirty=false;document.body.removeAttribute('data-library-bound');}
export async function openLibraryProject(){throw Error('Use My decks to edit cards. The old note editor is retired.');}
// A generator is a transient input, not a second editable deck. Commit only
// its validated final card records and media, and return to the common editor.
export async function createLibraryProject(name,kind='general',file=null,options={}){
  await builderReady;
  if(libraryStaging||state.exportRunning)throw Error('A generation is already running.');
  let p;
  if(file){if(file.size>ATTACHMENT_LIMITS.jsonBytes)throw Error('Project JSON exceeds 48 MiB.');p=preflightProject(projectFromJsonText(await file.text()));await validateProjectAttachments(p);}
  else if(kind==='nanpa'){await loadCurriculum();p=createRecommendedProject(curriculum);}
  else if(kind==='toki-pona'){
    const data=await loadTokiPonaCurriculum();p=createGeneralProject();
    p.deck={name:name||'Toki Pona — Vocabulary and Grammar',description:data[1].source+' Vocabulary inventory: Common Sitelen Pona, 17 January 2026. Definitions independently phrased; original exercises.',author:'',tags:'toki_pona',origin:APPLICATION_URL};
    p.notes=buildTokiPonaNotes(...data,options).map(normalizeNote);p.settings.fontKey=tpPrefs().fontKey;
  }else if(kind==='general'||kind==='blocks')p=createGeneralProject();else throw Error('Unknown starting content.');
  if(name)p.deck.name=name;p.projectId=createGeneralProject().projectId;
  preflightProject(p);assertProjectSize(p);
  const previous={project:state.project,mediaCache:state.mediaCache,rendererBySignature:state.rendererBySignature,selectedNoteId:state.selectedNoteId,target:libraryTarget,dirty:libraryDirty,error:libraryError};
  libraryStaging=true;libraryLoading=true;state.cancelRequested=false;
  try{
    state.project=p;state.mediaCache=new Map();state.rendererBySignature=new Map();state.selectedNoteId=null;resetPreview();writeSettingsToUi();
    if(p.notes.some(n=>n.enabled&&(n.source||n.lessonType)))await ensureNanpaMediaReady();
    if(state.cancelRequested)throw Error('Generation cancelled.');writeSettingsToUi();
    const saved=p.notes.some(n=>n.enabled)?await generateExportZip('library-new'):await saveBuiltDeck({name:p.deck.name,projectId:p.projectId,description:p.deck.description,attribution:'',cards:[],assets:[],byteSize:0});
    return saved.id;
  }finally{
    Object.assign(state,{project:previous.project,mediaCache:previous.mediaCache,rendererBySignature:previous.rendererBySignature,selectedNoteId:previous.selectedNoteId});
    libraryTarget=previous.target;libraryDirty=previous.dirty;libraryError=previous.error;libraryStaging=false;libraryLoading=false;resetPreview();writeSettingsToUi();renderAll();
  }
}
export function cancelTokiPonaCreation(){if(libraryStaging)state.cancelRequested=true;}
export async function migrateLegacyProject(){return false;} // development-only migration retired
// Backup restoration validates the exact same source-project and attachment
// constraints as legacy JSON restore, without generating or committing cards.
export async function validateLibraryBackupProject(raw,newProjectId=null,deckName=null){await builderReady;const p=preflightProject(projectFromJsonText(raw));await validateProjectAttachments(p);if(deckName!==null&&p.deck.name!==deckName)throw Error('Backup source project and deck name differ.');if(newProjectId!==null)p.projectId=newProjectId;return assertProjectSize(p);}
export {validateCardEditor as validateLibraryBackupEditor} from './anki-card-editor-data.js?v=123';

export async function exportLibraryProject(id,format){await builderReady;await flushLibraryProject();const {deck}=await readLibraryDeck(id);if(!deck.projectSnapshot)throw Error('This deck has no editable source project.');downloadBlob(new Blob([deck.projectSnapshot],{type:'application/json'}),`${deck.name.replace(/[^A-Za-z0-9_-]+/g,'-')}-project.json`);}

// Bounds apply to untrusted project data, not the shared renderer's general API.
const PROJECT_LIMITS = Object.freeze({fileBytes: 8 * 1024 * 1024, notes: 2000, text: 8192, source: TP_BLOCK_SOURCE_LIMIT, identifier: 160, csvColumns: 64, featureIds: 128});
const ATTACHMENT_LIMITS = Object.freeze({rawBytes:32*1024*1024, jsonBytes:48*1024*1024, perSide:8});
const ATTACHMENT_NAME=/^tp_nln_user_[a-f0-9]{64}\.(?:png|jpg|webp|gif|wav|mp3|mp4|m4a|ogg|oga|opus)$/;
const ATTACHMENT_MARKER='anki-builder-media-project-v1';
let projectSaveRevision=0, projectSaveQueue=Promise.resolve(), attachmentDb;
function attachmentDatabase(){
  if(!attachmentDb)attachmentDb=new Promise((resolve,reject)=>{
    const request=indexedDB.open('tp-nln-anki-builder-media-project',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('projects',{keyPath:'id'});
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();attachmentDb=null;};resolve(db);};
    request.onerror=()=>reject(request.error||Error('Cannot open Builder storage.'));
    request.onblocked=()=>reject(Error('Builder storage is blocked by another tab.'));
  }).catch(e=>{attachmentDb=null;throw e;});return attachmentDb;
}
async function attachmentSnapshot(mode,snapshot){
  const db=await attachmentDatabase(),tx=db.transaction(['projects'],mode),store=tx.objectStore('projects');
  return new Promise((resolve,reject)=>{let result;const request=mode==='readwrite'?(snapshot===null?store.delete('active'):store.put({id:'active',snapshot})):store.get('active');request.onsuccess=()=>{result=request.result;};tx.oncomplete=()=>resolve(result);tx.onabort=tx.onerror=()=>reject(tx.error||request.error||Error('Builder project storage failed.'));});
}
function attachmentSize(a){return a.base64.length/4*3-(a.base64.endsWith('==')?2:a.base64.endsWith('=')?1:0);}
function attachmentList(note){return note.attachments||[];}
function assertAttachments(list){
  if(!Array.isArray(list)||list.length>ATTACHMENT_LIMITS.perSide*2)throw Error('Invalid attachment list.');
  const counts={front:0,back:0};
  for(const a of list){assertRecord(a,new Set(['side','filename','name','base64','generation']),'Attachment');if(!['front','back'].includes(a.side)||++counts[a.side]>ATTACHMENT_LIMITS.perSide)throw Error('Too many attachments on one card side (maximum 8).');
    if(typeof a.filename!=='string'||!ATTACHMENT_NAME.test(a.filename))throw Error('Invalid attachment filename.');
    assertString(a.name,'Attachment display name',240);
    if(Object.hasOwn(a,'generation'))assertTpGeneration(a.generation);
    if(typeof a.base64!=='string'||!a.base64.length||a.base64.length%4||a.base64.length>Math.ceil(10*1024*1024/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(a.base64)||attachmentSize(a)>(/\.(png|jpg|webp|gif)$/.test(a.filename)?5:10)*1024*1024)throw Error('Invalid attachment encoding or size.');
  }
}
function attachmentBytes(a){const raw=atob(a.base64),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes;}
function bytesBase64(bytes){let chunks=[];for(let i=0;i<bytes.length;i+=32768)chunks.push(String.fromCharCode(...bytes.subarray(i,i+32768)));return btoa(chunks.join(''));}
async function attachmentDigest(bytes){if(!globalThis.crypto?.subtle)throw Error('Media attachments require HTTPS or localhost.');return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}
async function validateAttachment(a){try{const bytes=attachmentBytes(a),media=await validateMedia(a.filename,bytes);if(await attachmentDigest(bytes)!==a.filename.split('_').at(-1).split('.')[0])throw Error('Attachment content checksum mismatch');return media;}catch(e){throw Error(`${a.side==='front'?'Question':'Answer'} media (${a.name}): ${e.message}`);}}
async function validateProjectAttachments(project,{retainNames=new Set()}={}){
  const known=new Map(),retained=new Map();let decoded=0;
  for(const note of project.notes)for(const a of attachmentList(note)){
    if(known.has(a.filename)){if(known.get(a.filename)!==a.base64)throw Error('Conflicting attachment content.');continue;}
    const v=await validateAttachment(a);decoded+=v.decoded;if(decoded>256*1024*1024)throw Error('Project attachments exceed decoded media budget.');known.set(a.filename,a.base64);if(retainNames.has(a.filename))retained.set(a.filename,v.blob);
  }
  return retained;
}
function hasAttachments(project){return project.notes.some(n=>attachmentList(n).length);}
function latinOnCard(note,side){return side==='front'?(note.showLatinFront?(note.latinFront||'').trim():''):(note.showLatinBack?(note.latinBack||'').trim():'');}
function latinCardHtml(note,side){const text=latinOnCard(note,side);return text?`<div>${escapeCardText(text)}</div>`:'';}
function sideHasContent(note,side){return !!(side==='front'?note.prompt:note.answer)||!!latinOnCard(note,side)||attachmentList(note).some(a=>a.side===side)||(note.externalRefs||[]).some(a=>a.side===side);}
function attachmentHtml(note,side){return attachmentList(note).filter(a=>a.side===side).map(a=>/\.(png|jpg|webp|gif)$/.test(a.filename)?`<div><img src="${a.filename}" alt="${escapeHtml(a.name)}"></div>`:`<div>[sound:${a.filename}]</div>`).join('')+(note.externalRefs||[]).filter(r=>r.side===side).map(r=>'<div>'+urlHtml(r.token)+'</div>').join('');}
async function cacheAttachments(note){for(const a of attachmentList(note)){if(!state.mediaCache.has(a.filename)){const m=await validateAttachment(a);state.mediaCache.set(a.filename,m.blob);}}}
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const NOTE_TEXT_KEYS = ['source','Decimal','decimal','prompt','Prompt','answer','Answer','answerValue','visualProductionPrompt','visualProductionCue','extra','Extra','category','Category','properNameRelaxed','ProperNameRelaxed','strictRecognition','StrictRecognition','fullCartoucheWords','FullCartoucheWords','abbreviatedCartoucheWords','AbbreviatedCartoucheWords','hashAbbreviation','HashAbbreviation','context','Context','tags','Tags'];
const NOTE_ID_KEYS = ['id','curriculumId','curriculumVersion','createdAt','updatedAt'];
const LEGACY_NOTE_DERIVED = ['validation','nasinNanpaPonaEquivalent'];
const NOTE_KEYS = new Set([...NOTE_TEXT_KEYS,...NOTE_ID_KEYS,...LEGACY_NOTE_DERIVED,'enabled','kind','nanpaFormat','featureIds','allowedCardTypes','cardTextOverrides','attachments','externalRefs','reverseCard','forwardCard','latinFront','latinBack','showLatinFront','showLatinBack','lessonType','lessonMedia','promptFormat','answerFormat']);
const ANKI_DIRECTIVE = /\[(?:sound\s*:|anki\s*:|\/?latex\s*\]|\/?\${1,2}\s*\])|\\[\[(]/i;
const IMAGE_DIRECTIVE = /img\s*(?:\(|'long-start')/i;
function assertRecord(value, allowed, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new Error(`${label} must be an object.`);
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key) || !allowed.has(key)) throw new Error(`${label}: unsupported property ${String(key).slice(0,100)}.`);
  }
}
function assertString(value, label, max=PROJECT_LIMITS.text, numeric=false) {
  if (numeric && typeof value === 'number' && Number.isFinite(value)) value=String(value);
  if (typeof value !== 'string') throw new Error(`${label} must be text.`);
  if (value.length > max) throw new Error(`${label} exceeds ${max} characters.`);
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) throw new Error(`${label} contains unsupported control characters.`);
  return value;
}
function assertCardText(value, label) {
  const text=assertString(value,label);
  if (ANKI_DIRECTIVE.test(withoutMath(text))) throw new Error(`${label}: Anki commands and this LaTeX markup are not supported. Write maths as \\( … \\) or \\[ … \\], and use the media attachment controls.`);
  return text;
}

function assertBoolean(value,label) { if(typeof value !== 'boolean')throw new Error(`${label} must be true or false.`); }
function assertNoteShape(note) {
  assertRecord(note,NOTE_KEYS,'Note');
  for (const key of NOTE_TEXT_KEYS) if(Object.hasOwn(note,key)&&note[key]!==undefined) {
    const numeric=['source','Decimal','decimal','answer','Answer','answerValue'].includes(key);
    assertCardText(assertString(note[key],`Note ${key}`,['source','Decimal','decimal'].includes(key)?PROJECT_LIMITS.source:PROJECT_LIMITS.text,numeric),`Note ${key}`);
  }
  for(const [key,text] of [['promptFormat','prompt'],['answerFormat','answer']])if(Object.hasOwn(note,key)){if(!['plain','markdown'].includes(note[key]))throw Error('Invalid note text format');if(note[key]==='markdown')validateMarkdown(note[text]||'');}
  for(const key of NOTE_ID_KEYS) if(Object.hasOwn(note,key)&&note[key]!==undefined) assertString(note[key],`Note ${key}`,PROJECT_LIMITS.identifier);
  for(const key of ['enabled','nanpaFormat']) if(Object.hasOwn(note,key)&&note[key]!==undefined)assertBoolean(note[key],`Note ${key}`);
  if(note.kind!==undefined&&!['','numeric','visual','general'].includes(note.kind))throw new Error('Unsupported note kind.');
  for(const key of ['featureIds','allowedCardTypes']) if(Object.hasOwn(note,key)) {
    const values=note[key];if(!Array.isArray(values)||values.length>PROJECT_LIMITS.featureIds)throw new Error(`Invalid note ${key}.`);
    for(const value of values){assertString(value,`Note ${key} entry`,PROJECT_LIMITS.identifier);if(key==='allowedCardTypes'&&!Object.hasOwn(CARD_TYPE_DEFINITIONS,value))throw new Error('Unknown card direction.');}
  }
  if(Object.hasOwn(note,'cardTextOverrides')) {
    assertRecord(note.cardTextOverrides,new Set(Object.keys(CARD_TYPE_DEFINITIONS)),'Card overrides');
    for(const entry of Object.values(note.cardTextOverrides)) {
      assertRecord(entry,new Set(['frontPrompt','backAnswer']),'Card override');
      for(const [key,value] of Object.entries(entry))assertCardText(value,`Card override ${key}`);
    }
  }
  for(const key of ['latinFront','latinBack'])if(Object.hasOwn(note,key)){assertRenderSource(note[key]);assertCardText(note[key],key);}
  for(const key of ['showLatinFront','showLatinBack'])if(Object.hasOwn(note,key))assertBoolean(note[key],key);
  if(Object.hasOwn(note,'attachments'))assertAttachments(note.attachments);
  if(Object.hasOwn(note,'externalRefs')){if(!Array.isArray(note.externalRefs)||note.externalRefs.length>32)throw Error('Invalid external reference list');for(const r of note.externalRefs){assertRecord(r,new Set(['side','token']),'External reference');if(!['front','back'].includes(r.side))throw Error('Invalid URL side');normalizeUrlToken(r.token);}}
  for(const key of ['reverseCard','forwardCard'])if(Object.hasOwn(note,key))assertBoolean(note[key],key);
  assertRenderSource(String(note.source??note.Decimal??note.decimal??''));
  if(Object.hasOwn(note,'lessonType')||Object.hasOwn(note,'lessonMedia')){
    if(!LESSON_TYPES.includes(note.lessonType)||note.source||note.nanpaFormat!==false||note.kind!=='general'||!Array.isArray(note.lessonMedia)||note.lessonMedia.length>12)throw Error('Invalid ordinary Toki Pona lesson note.');
    for(const a of note.lessonMedia){assertRecord(a,new Set(['side','kind','slot','source','size']),'Lesson media');if(!['front','back'].includes(a.side)||!['png','wav'].includes(a.kind)||!['main','example'].includes(a.slot)||!ordinarySource(a.source)||(a.kind==='png'?![32,80].includes(a.size):a.size!==0))throw Error('Invalid ordinary Toki Pona media source or layout.');}
  }
  // Old exports included cached validation and derived equivalent data. Never trust or retain them.
}
function assertNoteCollection(notes) {
  if(!Array.isArray(notes)||notes.length>PROJECT_LIMITS.notes)throw new Error(`A project may contain at most ${PROJECT_LIMITS.notes} notes.`);
  const ids=new Set();
  for(const note of notes){assertNoteShape(note);if(note.id){if(ids.has(note.id))throw new Error(`Duplicate note ID: ${note.id}`);ids.add(note.id);}}
}
function assertProjectShape(value,base) {
  assertRecord(value,new Set(Object.keys(base)),'Project');
  if(value.schemaVersion!==undefined&&(!Number.isInteger(value.schemaVersion)||value.schemaVersion<1||value.schemaVersion>APP_SCHEMA_VERSION))throw new Error('Unsupported project schema version.');
  if(value.projectMode!==undefined&&!['general','nanpa'].includes(value.projectMode))throw new Error("Unsupported builder project mode.");
  for(const key of ['projectId','createdAt','updatedAt'])if(Object.hasOwn(value,key))assertString(value[key],`Project ${key}`,PROJECT_LIMITS.identifier);
  if(value.deck!==undefined){
    assertRecord(value.deck,new Set(Object.keys(base.deck)),'Deck');
    for(const [key,v] of Object.entries(value.deck))assertCardText(v,`Deck ${key}`);
    if(value.deck.name!==undefined&&(!value.deck.name.trim()||value.deck.name.length>240||/[<>\r\n\t]/.test(value.deck.name)))throw new Error('Deck name must be plain, nonempty text (up to 240 characters).');
  }
  if(value.settings!==undefined){
    assertRecord(value.settings,new Set(Object.keys(base.settings)),'Settings');
    for(const [key,v] of Object.entries(value.settings)){
      if(key==='cardTypes'){
        assertRecord(v,new Set(Object.keys(base.settings.cardTypes)),'Card settings');
        for(const [k,b] of Object.entries(v))assertBoolean(b,`Card setting ${k}`);
      }else if(typeof base.settings[key]==='boolean')assertBoolean(v,`Setting ${key}`);
      else if(typeof base.settings[key]==='number'){
        if(typeof v!=='number'||!Number.isFinite(v))throw new Error(`Setting ${key} must be a finite number.`);
      }else assertString(v,`Setting ${key}`,PROJECT_LIMITS.identifier);
    }
  }
  assertNoteCollection(value.notes);
  if(value.notes.flatMap(attachmentList).reduce((sum,a)=>sum+attachmentSize(a),0)>ATTACHMENT_LIMITS.rawBytes)throw Error("Project attachments exceed 32 MiB.");
}
function projectFromJsonText(raw) {
  if(typeof raw!=='string'||raw.length>ATTACHMENT_LIMITS.jsonBytes||new TextEncoder().encode(raw).length>ATTACHMENT_LIMITS.jsonBytes)throw new Error('Project JSON exceeds 48 MiB.');
  const data=JSON.parse(raw);
  if(data&&Object.hasOwn(data,'project')){assertRecord(data,new Set(['project']),'Project wrapper');return normalizeProject(data.project);}
  return normalizeProject(data);
}
function assertProjectSize(project) {
  const snap=projectSnapshot(project), attachments=snap.notes.flatMap(attachmentList);
  if(attachments.reduce((n,a)=>n+attachmentSize(a),0)>ATTACHMENT_LIMITS.rawBytes)throw Error('Project attachments exceed 32 MiB.');
  const textOnly={...snap,notes:snap.notes.map(({attachments,...n})=>n)};
  if(new TextEncoder().encode(JSON.stringify(textOnly)).length>PROJECT_LIMITS.fileBytes)throw Error('Normalised project text exceeds 8 MiB.');
  const snapshot=JSON.stringify(snap);
  if(new TextEncoder().encode(snapshot).length>(attachments.length?ATTACHMENT_LIMITS.jsonBytes:PROJECT_LIMITS.fileBytes))throw new Error('Normalised project exceeds size limit.');
  return snapshot;
}
function projectExportText(project) {
  const compact=assertProjectSize(project);
  const pretty=JSON.stringify({project:projectSnapshot(project)},null,2);
  const limit=hasAttachments(project)?ATTACHMENT_LIMITS.jsonBytes:PROJECT_LIMITS.fileBytes;
  if(new TextEncoder().encode(pretty).length<=limit)return pretty;
  if(new TextEncoder().encode(`{"project":${compact}}`).length<=limit)return `{"project":${compact}}`;
  return compact; // The importer also accepts an unwrapped project.
}
function projectSnapshot(project) {
  // Derived results are recomputed, not persisted or exported as user data.
  const {notes,...rest}=project;
  return {...rest,notes:notes.map(({validation,nasinNanpaPonaEquivalent,...note})=>note)};
}
async function readBoundedFile(file) {
  if(!file||!Number.isFinite(file.size)||file.size>PROJECT_LIMITS.fileBytes)throw new Error('Import file exceeds 8 MiB.');
  const text=await file.text();
  if(text.length>PROJECT_LIMITS.fileBytes||new TextEncoder().encode(text).length>PROJECT_LIMITS.fileBytes)throw new Error('Import text exceeds 8 MiB.');
  return text;
}
const STORAGE_KEY = "tp_nln_anki_builder_project_v1";
const MEDIA_PREFIX = "tp_nln_";
const DEFAULT_TEXT_FAMILY = "TP-Nasin-Nanpa-Font";
const DEFAULT_NUMBER_FAMILY = "TP-Cartouche-Font";
const DEFAULT_LITERAL_FAMILY = "system-ui";
const TP_LITERAL_FACES = Object.freeze({
  'Patrick-Head-Font': ['Patrick-Head-Font','PatrickHand-Regular.ttf','Patrick Hand'],
  'Arial': ['TP-Vector-Liberation-Sans-Font','LiberationSans-Regular.ttf','Arial'],
  'Times New Roman': ['TP-Vector-Liberation-Serif-Font','LiberationSerif-Regular.ttf','Times New Roman'],
  'Courier New': ['TP-Vector-Liberation-Mono-Font','LiberationMono-Regular.ttf','Courier New'],
  'system-ui': ['TP-Vector-Liberation-Sans-Font','LiberationSans-Regular.ttf','system-ui']
});

const CARD_TYPE_DEFINITIONS = Object.freeze({
  "number-to-hash": { settingKey: "numberToHash", label: "Number → compact code", defaultFront: "Write the compact code", defaultBack: note => note.source },
  "hash-to-number": { settingKey: "hashToNumber", label: "Compact code → number", defaultFront: "Decode this compact code", defaultBack: note => note.source },
  "strict-to-number": { settingKey: "strictToNumber", label: "Strict proper name → number", defaultFront: "Decode the strict proper name", defaultBack: note => note.source },
  "number-to-audio": { settingKey: "numberToAudio", label: "Number → pronunciation", defaultFront: "Say the proper name, then listen to check", defaultBack: note => note.source },
  "number-to-full": { settingKey: "numberToFull", label: "Number → full cartouche", defaultFront: "Write the full cartouche", defaultBack: note => note.source },
  "number-to-abbreviated": { settingKey: "numberToAbbreviated", label: "Number → abbreviated cartouche", defaultFront: "Write the abbreviated cartouche", defaultBack: note => note.source },
  "abbreviated-to-number": { settingKey: "abbreviatedToNumber", label: "Abbreviated cartouche → number", defaultFront: "Read this cartouche", defaultBack: note => note.source },
  "number-to-proper-name": { settingKey: "numberToProperName", label: "Number → proper name", defaultFront: "Give the relaxed nanpa-linja-n proper name", defaultBack: note => note.properNameRelaxed || note.validation?.parsed?.properName || "" },
  "audio-to-number": { settingKey: "audioToNumber", label: "Audio → number", defaultFront: "Listen and identify the value", defaultBack: note => note.source },
  "proper-name-to-number": { settingKey: "properNameToNumber", label: "Proper name → number", defaultFront: "Decode this proper name", defaultBack: note => note.source },
  "full-cartouche-to-number": { settingKey: "fullToNumber", label: "Full cartouche → number", defaultFront: "Read this full cartouche", defaultBack: note => note.source },
});

const EXPECTED_CURRICULUM_VERSION = "2026-12-21-nanpa-v4";
const DATA_ROOT = new URL('../anki-deck-builder-data/', import.meta.url);
const FONT_MANIFEST = new URL('../fonts/preloaded-font-pairs.manifest.json', import.meta.url);
const EXTENDED_PARSER = {enableHexParsing:true, enableBinaryParsing:true, enableBinaryRendering:true, nanpaColonParsing:true, nanpaColonRendering:true};
let fontPresets = {};
let builtInFontPresets = {};
let ankiFontRefresh = null;
let ankiFontAliasSerial = 0;
const ANKI_FONT_KEY = /^[a-zA-Z0-9_:-]{1,160}$/;
const ankiLiteralOptions = () => [[TEXT_FONT_OPTION_SITELEN,'sitelen font'],[TEXT_FONT_OPTION_NANPA_LINJA_N,'nanpa-linja-n'],...Object.entries(TP_LITERAL_FACES).map(([key,[,,label]])=>[key,label])];

// A custom pair can share a family name with another installed pair. Give its
// actual faces private runtime names so the canvas cannot select the wrong font
// or keep drawing an earlier revision. The saved font key is unchanged.
function isolateAnkiFontPair({record,preset}){
  if(preset.__ankiIsolated)return preset;
  const serial=++ankiFontAliasSerial, aliases=new Map();
  for(const family of [preset.textFamily,preset.cartoucheFamily,preset.literalCartoucheFamily]){
    if(family&&!aliases.has(family))aliases.set(family,`AnkiLocalFont-${serial}-${aliases.size}`);
  }
  const role=family=>aliases.get(family)||family;
  return {...preset,__ankiIsolated:true,rev:JSON.stringify([record?.updatedAt,record?.fontRev,record?.settingsRev]),
    textFamily:role(preset.textFamily),cartoucheFamily:role(preset.cartoucheFamily),literalCartoucheFamily:role(preset.literalCartoucheFamily),
    faces:preset.faces.map(face=>({...face,family:role(face.family)}))};
}
function fillAnkiFontSelect(select,desired){
  if(!select)return;
  desired=desired||'nasinNanpa';
  select.replaceChildren();
  for(const [key,preset] of Object.entries(fontPresets))select.add(new Option(preset.label||key,key));
  if(!Object.hasOwn(fontPresets,desired))select.add(new Option(desired+(state.fontController?' (unavailable)':''),desired));
  select.value=desired;
}
function requireAnkiFont(key){
  const controller=state.fontController;
  if(!controller?.hasPresetKey(key)||!Object.hasOwn(fontPresets,key))throw Error(`Selected sitelen pona font is unavailable: ${key}. Reinstall it or choose another font.`);
  return controller.getPresetByKey(key);
}
async function refreshAnkiFontLibrary(){
  if(ankiFontRefresh)return ankiFontRefresh;
  const controller=state.fontController;
  if(!controller)return;
  ankiFontRefresh=(async()=>{
    try{await controller.hydrateDynamicPresetsFromDb({force:true,throwOnError:true});}
    catch(error){console.warn('Cannot read shared sitelen pona fonts:',error);}
    const next=controller.getCombinedRegistrySnapshot();
    const changed=JSON.stringify(Object.entries(fontPresets).map(([k,p])=>[k,p.rev,p.label]))!==JSON.stringify(Object.entries(next).map(([k,p])=>[k,p.rev,p.label]));
    fontPresets=next;
    if(changed){state.mediaCache.clear();state.rendererBySignature.clear();}
    fillAnkiFontSelect($('fontKey'),state.project.settings.fontKey);
    if(controller.hasPresetKey(state.project.settings.fontKey))controller.setActivePreset(state.project.settings.fontKey,{persist:false});
    for(const select of document.querySelectorAll('select[id$="tpOpt_fontKey"]')){
      const side=select.id==='tpOpt_fontKey'?'front':select.id.slice(0,-'_tpOpt_fontKey'.length);
      const desired=select.value||'nasinNanpa',literal=tpEl(side,'tpOpt_literalFont')?.value;
      fillAnkiFontSelect(select,desired);
      if(literal)tpRefreshLiteralChoices(desired,literal,side);
    }
  })();
  try{await ankiFontRefresh;}finally{ankiFontRefresh=null;}
}
async function readJson(url, cache = "no-cache") {
  const res = await fetch(url, {cache});
  if (!res.ok) throw new Error(`Could not load ${url}: HTTP ${res.status}`);
  return res.json();
}
async function loadFontPresets() {
  const manifest = await readJson(FONT_MANIFEST);
  const root = new URL('../', import.meta.url);
  const presets = Object.fromEntries((manifest.pairs || []).map(pair => {
    const faces = [[pair.baseFamily,pair.baseUrl,pair.baseFormat,pair.baseSample], [pair.companionFamily,pair.companionUrl,pair.companionFormat,pair.companionSample], [pair.literalCartoucheFamily,pair.literalCartoucheUrl,pair.literalCartoucheFormat,pair.literalCartoucheSample]].filter(([family,url])=>family&&url).map(([family,url,format,sample])=>({family,url:new URL(url,root).href,format,sample}));
    for(const [family,file] of Object.values(TP_LITERAL_FACES))if(!faces.some(face=>face.family===family))faces.push({family,url:new URL('fonts/'+file,root).href,format:'truetype',sample:'Hello'});
    return [pair.fontKey,{key:pair.fontKey,label:pair.label,rev:pair.rev,parserMode:pair.parserMode,textFamily:pair.baseFamily,cartoucheFamily:pair.companionFamily,literalCartoucheFamily:pair.literalCartoucheFamily||pair.baseFamily,literalFamily:DEFAULT_LITERAL_FAMILY,settings:pair.settings||{},renderAdapterId:pair.renderAdapterId,renderAdapterSettings:pair.renderAdapterSettings||{},support:pair.support,faces,literalOptions:[[TEXT_FONT_OPTION_SITELEN,'sitelen font'],[TEXT_FONT_OPTION_NANPA_LINJA_N,'nanpa-linja-n'],...Object.entries(TP_LITERAL_FACES).map(([key,[,,label]])=>[key,label])]}];
  }));
  if(!presets.nasinNanpa) throw new Error('Font manifest is missing nasinNanpa. No obsolete font fallback will be used.');
  return presets;
}

const RECOMMENDED_CARD_TYPES = Object.freeze({abbreviatedToNumber:true, numberToProperName:true, audioToNumber:true, properNameToNumber:true, fullToNumber:false, numberToAbbreviated:true, numberToFull:false, numberToAudio:true, strictToNumber:false, hashToNumber:false, numberToHash:false});

const SAMPLE_CSV = `Prompt,Answer,Extra,Category,Decimal,ProperNameRelaxed,StrictRecognition,Tags
Read this abbreviated cartouche,125,Relaxed proper name: Nanpa Watulun,Conversion practice,125,,,conversion integer
Read this abbreviated cartouche,2.5,The decimal point creates a natural word boundary.,Conversion practice,2.5,,,conversion decimal
Read this abbreviated cartouche,-42,The negative marker is no.,Conversion practice,-42,,,conversion negative
Read this abbreviated cartouche,03:05,Leading zeros are preserved.,Dates and times,03:05,,,time leading_zero
Read this abbreviated cartouche,2026-07-28,Suno identifies a date.,Dates and times,2026-07-28,, ,date
Read this abbreviated cartouche,12:30,Tenpo identifies clock time.,Dates and times,12:30,,,time
Read this abbreviated cartouche,--12-30,Suno distinguishes a yearless date from clock time.,Dates and times,--12-30,,,date
Read this abbreviated cartouche,#AF,Nasa identifies hexadecimal.,Number bases,#AF,,,hex
Read this abbreviated cartouche,0b101,Noka identifies binary.,Number bases,0b101,,,binary
`;

const state = {
  project: null,
  selectedNoteId: null,
  editingNoteId: null,
  rendererBySignature: new Map(),
  mediaCache: new Map(),
  previewUrls: new Set(),
  pageMap: new Map(),
  voice: null,
  fontController: null,
  cancelRequested: false,
  exportRunning: false,
  previewRequestId: 0,
  previewCards: [],
  previewMedia: null,
  previewCardType: "",
  editorCardTextOverrides: {},
  editorCardType: "",
  rejectedStoredProject: null,
};

const $ = id => document.getElementById(id);
const EXTRA_CARD_KEYS = ['numberToAbbreviated', 'numberToFull', 'numberToAudio', 'strictToNumber', 'hashToNumber', 'numberToHash'];

const el = {
  loadingVeil: $("loadingVeil"),
  statusText: $("statusText"),
  summary: $("summary"),
  notesBody: $("notesBody"),
  selectAll: $("selectAll"),
  progressWrap: $("progressWrap"),
  progress: $("progress"),
  progressText: $("progressText"),
  fileCsv: $("fileCsv"),
  fileProject: $("fileProject"),
  btnNew: $("btnNew"),
  btnImportCsv: $("btnImportCsv"),
  btnSample: $("btnSample"),
  btnImportProject: $("btnImportProject"),
  btnExportProject: $("btnExportProject"),
  btnAdd: $("btnAdd"),
  btnValidate: $("btnValidate"),
  btnGenerate: $("btnGenerate"),
  btnCancel: $("btnCancel"),
  previewEmpty: $("previewEmpty"),
  previewCardArea: $("previewCardArea"),
  previewNoteTitle: $("previewNoteTitle"),
  previewTabs: $("previewTabs"),
  previewProblem: $("previewProblem"),
  previewFront: $("previewFront"),
  previewBack: $("previewBack"),
  editorOverlay: $("editorOverlay"),
  btnEditorClose: $("btnEditorClose"),
  btnEditorCancel: $("btnEditorCancel"),
  btnEditorSave: $("btnEditorSave"),
};

function nowIso() {
  return new Date().toISOString();
}

function timestampFile() {
  const d = new Date();
  const p = value => String(value).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createDefaultProject() {
  return {
    schemaVersion: APP_SCHEMA_VERSION,
    projectMode: "nanpa",
    projectId: `anki_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    deck: {
      name: "nanpa-linja-n practice",
      description: "Practice reading and writing abbreviated numeric cartouches in Nanpa format and recognising their relaxed proper names.",
      author: "",
      origin: APPLICATION_URL,
      tags: "toki_pona nanpa_linja_n",
    },
    settings: {
      fontKey: "nasinNanpa",
      visualRecognition: true,
      visualProduction: true,
      relaxedMode: true,
      nasinNanpaPonaMediaFormatting: false,
      generateAbbreviated: true,
      showSpacers: true,
      generateFull: false,
      generateAudio: true,
      includeNasinNanpaPonaEquivalent: false,
      fontPx: 120,
      nnpFontScale: 0.25,
      renderScale: 2,
      foreground: "#111111",
      audioSpeed: 1,
      cardTypes: {...RECOMMENDED_CARD_TYPES},
    },
    notes: [],
  };
}

// Keep the legacy numeric preset for recommended decks and schema defaults.
// A new ordinary authoring project has no Nanpa-specific metadata or content.
function createGeneralProject() {
  const project=createDefaultProject();
  project.projectMode="general";
  project.deck={name:"Untitled deck",description:"",author:"",tags:"",origin:APPLICATION_URL};
  return project;
}
function usesNanpaNotes(notes) {
  return notes.some(n=>!!(n.source||(n.curriculumId&&!n.lessonType)||n.kind==="visual"));
}
function isNanpaProject(project=state.project) {
  return project?.projectMode==="nanpa"||usesNanpaNotes(project?.notes||[]);
}

function normalizeProject(project) {
  const base = createDefaultProject();
  const value = project;
  assertProjectShape(value,base);
  const output = {
    ...base,
    ...value,
    schemaVersion: APP_SCHEMA_VERSION,
    deck: { ...base.deck, origin:"", ...(value.deck || {}) },
    settings: {
      ...base.settings,
      ...(value.settings || {}),
      relaxedMode: true,
      nasinNanpaPonaMediaFormatting: false,
      cardTypes: {
        ...base.settings.cardTypes,
        ...(value.schemaVersion && value.schemaVersion <= 3 ? {properNameToNumber:false, numberToAbbreviated:false, numberToAudio:false} : {}),
        ...(value.settings?.cardTypes || {}),
      },
    },
    notes: Array.isArray(value.notes) ? value.notes.map(normalizeNote) : [],
  };
  output.projectMode = value.projectMode==="nanpa"||usesNanpaNotes(output.notes)?"nanpa":"general";
  output.settings.fontPx = clampNumber(output.settings.fontPx, 32, 512, 120);
  output.settings.nnpFontScale = clampNumber(output.settings.nnpFontScale, 0.10, 1, 0.25);
  output.settings.renderScale = clampNumber(output.settings.renderScale, 1, 4, 2);
  output.settings.foreground = normalizeHex(output.settings.foreground, "#111111");
  output.settings.audioSpeed = clampNumber(output.settings.audioSpeed, 0.5, 2, 1);
  const types = output.settings.cardTypes;
  output.settings.generateAbbreviated = Object.values(types).some(Boolean);
  output.settings.generateFull = !!(types.fullToNumber || types.numberToFull);
  output.settings.generateAudio = !!(types.audioToNumber || types.numberToAudio);
  output.updatedAt = nowIso();
  assertNoteCollection(output.notes);assertProjectSize(output);
  return output;
}

function normalizeCardTextOverrides(value = {}) {
  const source = value && typeof value === "object" ? value : {};
  const output = {};
  for (const type of Object.keys(CARD_TYPE_DEFINITIONS)) {
    const entry = source[type] && typeof source[type] === "object" ? source[type] : {};
    output[type] = {
      frontPrompt: String(entry.frontPrompt ?? "").trim(),
      backAnswer: String(entry.backAnswer ?? "").trim(),
    };
  }
  return output;
}

function normalizeNote(note = {}) {
  const source = String(note.source ?? note.Decimal ?? note.decimal ?? "").trim();
  const prompt = String(note.prompt ?? note.Prompt ?? "").trim();
  const answer = String(note.answer ?? note.Answer ?? "").trim();
  const cardTextOverrides = normalizeCardTextOverrides(note.cardTextOverrides);
  if (note.kind !== "visual" && source && !cardTextOverrides["abbreviated-to-number"].frontPrompt && prompt) cardTextOverrides["abbreviated-to-number"].frontPrompt = prompt;
  if (note.kind !== "visual" && source && !cardTextOverrides["abbreviated-to-number"].backAnswer && answer) cardTextOverrides["abbreviated-to-number"].backAnswer = answer;
  return {
    id: String(note.id || `note_${fnv1a(`${source}|${note.prompt || ""}|${Math.random()}`)}`),
    enabled: note.enabled !== false,
    kind: note.lessonType ? 'general' : note.kind === 'visual' ? 'visual' : 'numeric',
    ...(note.lessonType?{lessonType:note.lessonType,lessonMedia:note.lessonMedia.map(a=>({...a}))}:{}),
    nanpaFormat: note.nanpaFormat !== false,
    featureIds: Array.isArray(note.featureIds) ? note.featureIds.map(String) : [],
    allowedCardTypes: Array.isArray(note.allowedCardTypes) ? note.allowedCardTypes.filter(t=>Object.hasOwn(CARD_TYPE_DEFINITIONS,t)) : [],
    curriculumId: String(note.curriculumId || ''),
    curriculumVersion: String(note.curriculumVersion || ''),
    answerValue: String(note.answerValue || '').trim(),
    source,
    prompt,
    answer,
    ...(note.promptFormat==='markdown'?{promptFormat:'markdown'}:{}),
    ...(note.answerFormat==='markdown'?{answerFormat:'markdown'}:{}),
    visualProductionPrompt: String(note.visualProductionPrompt ?? "").trim(),
    visualProductionCue: String(note.visualProductionCue ?? "").trim(),
    cardTextOverrides,
    extra: String(note.extra ?? note.Extra ?? "").trim(),
    category: String(note.category ?? note.Category ?? "Uncategorised").trim() || "Uncategorised",
    properNameRelaxed: String(note.properNameRelaxed ?? note.ProperNameRelaxed ?? "").trim(),
    strictRecognition: String(note.strictRecognition ?? note.StrictRecognition ?? "").trim(),
    fullCartoucheWords: String(note.fullCartoucheWords ?? note.FullCartoucheWords ?? "").trim(),
    abbreviatedCartoucheWords: String(note.abbreviatedCartoucheWords ?? note.AbbreviatedCartoucheWords ?? "").trim(),
    hashAbbreviation: String(note.hashAbbreviation ?? note.HashAbbreviation ?? "").trim(),
    context: String(note.context ?? note.Context ?? "").trim(),
    tags: String(note.tags ?? note.Tags ?? "").trim(),
    createdAt: String(note.createdAt || nowIso()),
    updatedAt: nowIso(),
    ...(Object.hasOwn(note,'latinFront')?{latinFront:String(note.latinFront)}:{}),
    ...(Object.hasOwn(note,'latinBack')?{latinBack:String(note.latinBack)}:{}),
    ...(note.showLatinFront===true?{showLatinFront:true}:{}),
    ...(note.showLatinBack===true?{showLatinBack:true}:{}),
    ...(note.externalRefs?.length?{externalRefs:note.externalRefs.map(r=>({side:r.side,token:normalizeUrlToken(r.token)}))}:{}),
    ...(note.attachments?.length?{attachments:note.attachments.map(a=>({...a}))}:{}),
    ...(note.reverseCard===true?{reverseCard:true}:{}),
    ...(note.forwardCard===false?{forwardCard:false}:{}),
    validation: null,
  };
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeHex(value, fallback = "#111111") {
  const text = String(value || "");
  return /^#[0-9a-f]{6}$/i.test(text) ? text.toUpperCase() : fallback;
}

function setStatus(message) {
  el.statusText.textContent = String(message || "");
  $("builderLiveStatus").textContent = String(message || "");
}

function fnv1a(value) {
  const text = String(value ?? "");
  let hash = 0x811C9DC5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

function mainTextHtml(note,side){const text=side==='front'?note.prompt:note.answer;const mode=side==='front'?note.promptFormat:note.answerFormat;return mode==='markdown'&&text?markdownHtml(text):escapeCardText(text);}
function escapeCardText(value) {
  return escapeHtml(assertCardText(String(value??""),"Card text")).replace(/\r\n?|\n/g,"<br>");
}

function cleanTsvField(value) {
  return String(value ?? "").replace(/\r?\n/g, "<br>").replace(/\t/g, " ");
}

function tagString(...parts) {
  const values = parts
    .flatMap(part => String(part || "").split(/[\s,;]+/))
    .map(tag => tag.trim().replace(/[^A-Za-z0-9_:-]+/g, "_"))
    .filter(Boolean);
  return Array.from(new Set(values)).join(" ");
}

function parseRelaxedNumber(source, nanpaFormat = true) {
  if (!source) return null;
  return NanpaParser.parseNumber(source, {
    mode: "uniform",
    numericMode: "uniform",
    mixedStyle: "short",
    ...EXTENDED_PARSER,
    nanpaColonRendering: nanpaFormat,
    relaxedNanpaLinjanParsing: true,
    relaxedNanpaLinjanRendering: true,
  });
}

function validationForNote(note, duplicateCount = 1) {
  const errors = [];
  try { assertNoteShape(note); } catch(error) { return {ok:false,level:"bad",errors:[error.message],warnings:[],parsed:null}; }
  const warnings = [];
  let parsed = null;
  if (note.kind === "visual") {
    if (!note.source || !note.answer) errors.push("Visual notes require sitelen source and a meaning/answer.");
  } else if (note.source) {
    try { parsed = parseRelaxedNumber(note.source,note.nanpaFormat); } catch { parsed = null; }
    if (!parsed) errors.push("The source is not a valid nanpa-linja-n numeric expression.");
  } else if (!sideHasContent(note,"front") || !sideHasContent(note,"back") || (note.forwardCard===false&&!note.reverseCard)) {
    errors.push("Provide both a question and an answer (text or media), and at least one card direction.");
  }
  if (duplicateCount > 1 && note.source) warnings.push("Another enabled note uses the same source expression.");
  if (parsed && note.properNameRelaxed && note.properNameRelaxed !== parsed.properName) {
    warnings.push(`Proper-name override differs from parser output: ${parsed.properName}`);
  }
  // Keep the override separate from parser-derived names.
  return {
    ok: errors.length === 0,
    level: errors.length ? "bad" : warnings.length ? "warn" : "ok",
    errors,
    warnings,
    parsed,
  };
}

function calculateNoteValidations(project) {
  const counts = new Map();
  for (const note of project.notes.filter(item => item.enabled && item.source)) {
    counts.set(note.source, (counts.get(note.source) || 0) + 1);
  }
  for (const note of project.notes) {
    note.validation = validationForNote(note, counts.get(note.source) || 1);
  }
}
function preflightProject(project) {
  // Check generated card definitions without persisting or replacing the current project.
  const previous=state.project;state.project=project;
  try {calculateNoteValidations(project);prospectiveDeckSummary(project.notes);}
  finally {state.project=previous;}
  return project;
}
function validateAllNotes({ render = true } = {}) {
  calculateNoteValidations(state.project);
  state.project.updatedAt = nowIso();
  saveProject();
  if (render) renderAll();
  return state.project.notes.every(note => !note.enabled || note.validation?.ok);
}

function showStoredProjectWarning(message="") {
  const banner=$("storedProjectWarning");if(!banner)return;
  banner.hidden=!message;$("storedProjectWarningText").textContent=message;$("btnRecoverStoredProject").hidden=state.rejectedStoredProject===null;
}
function allowReplacingStoredProject() {
  state.rejectedStoredProject=null;showStoredProjectWarning();
}
function saveProject() {
  if(libraryStaging)return;
  if(libraryTarget){queueLibrarySave();return;}
  if(state.rejectedStoredProject!==null)return;
  try {
    const snapshot=assertProjectSize(state.project);
    const revision=++projectSaveRevision;
    if(!hasAttachments(state.project)){
      const wasMedia=localStorage.getItem(STORAGE_KEY)===ATTACHMENT_MARKER||!!attachmentDb;
      localStorage.setItem(STORAGE_KEY,snapshot);showStoredProjectWarning();
      if(wasMedia)projectSaveQueue=projectSaveQueue.catch(()=>{}).then(async()=>{if(revision===projectSaveRevision)await attachmentSnapshot('readwrite',null);}).catch(error=>console.warn('Could not remove unused multimedia project snapshot',error));
      return;
    }
    showStoredProjectWarning('Saving multimedia project locally…');
    projectSaveQueue=projectSaveQueue.catch(()=>{}).then(async()=>{
      if(revision!==projectSaveRevision)return;
      await attachmentSnapshot('readwrite',snapshot);
      if(revision===projectSaveRevision){localStorage.setItem(STORAGE_KEY,ATTACHMENT_MARKER);showStoredProjectWarning();}
    }).catch(error=>{if(revision===projectSaveRevision)showStoredProjectWarning('Could not save multimedia project locally. Export project JSON to keep a backup. '+error.message);});
  } catch (error) {
    console.warn("Could not save builder project", error);
    showStoredProjectWarning("Could not save this project locally. Export project JSON to keep a backup. " + error.message);
  }
}

async function restoreBuilderProject(){
  let raw=null;
  try{if(localStorage.getItem(STORAGE_KEY)!==ATTACHMENT_MARKER){raw=localStorage.getItem(STORAGE_KEY);const project=loadStoredProject();await validateProjectAttachments(project);return project;}
    raw=(await attachmentSnapshot('readonly'))?.snapshot;
    if(typeof raw!=='string')throw Error('Saved multimedia project is missing.');
    const project=preflightProject(projectFromJsonText(raw));await validateProjectAttachments(project);return project;
  }catch(e){state.rejectedStoredProject=raw??ATTACHMENT_MARKER;showStoredProjectWarning('Saved multimedia project could not be opened safely. Original data retained. '+e.message);return createGeneralProject();}
}
function loadStoredProject() {
  let raw=null;
  try {
    raw=localStorage.getItem(STORAGE_KEY);
    return raw ? preflightProject(projectFromJsonText(raw)) : createGeneralProject();
  } catch(error) {
    state.rejectedStoredProject=raw;
    showStoredProjectWarning(`Saved project could not be opened safely: ${error.message}. The original saved data has not been overwritten. Download it for recovery, or explicitly create/import a new project.`);
    return createGeneralProject();
  }
}

function deriveRequiredMediaSettings() {
  const settings = state.project.settings;
  const types = settings.cardTypes;
  const anyNumericCard = Object.values(types).some(Boolean);
  settings.generateAbbreviated = anyNumericCard;
  settings.generateFull = !!(types.fullToNumber || types.numberToFull);
  settings.generateAudio = !!(types.audioToNumber || types.numberToAudio);
}

function readSettingsFromUi() {
  const p = state.project;
  const deck={origin:p.deck.origin||"",name:$("deckName").value.trim(),description:$("deckDescription").value.trim(),author:$("deckAuthor").value.trim(),tags:$("deckTags").value.trim()};
  // Check metadata before mutating the working project.
  assertProjectShape({deck,notes:[]},createDefaultProject());
  assertProjectSize({...p,deck});p.deck=deck;
  p.settings.showSpacers = $("showSpacers").checked;
  p.settings.includeNasinNanpaPonaEquivalent = $("includeNnp").checked;
  p.settings.fontPx = clampNumber($("fontPx").value, 32, 512, 120);
  p.settings.nnpFontScale = clampNumber(Number($("nnpFontPercent").value) / 100, 0.10, 1, 0.25);
  p.settings.renderScale = clampNumber($("renderScale").value, 1, 4, 2);
  p.settings.foreground = normalizeHex($("foreground").value, "#111111");
  p.settings.cardTypes.abbreviatedToNumber = $("cardAbbrNumber").checked;
  p.settings.cardTypes.numberToProperName = $("cardNumberProper").checked;
  p.settings.cardTypes.audioToNumber = $("cardAudioNumber").checked;
  p.settings.cardTypes.properNameToNumber = $("cardProperNumber").checked;
  p.settings.cardTypes.fullToNumber = $("cardFullNumber").checked;
  p.settings.visualRecognition=$("visualRecognition").checked;
  p.settings.visualProduction=$("visualProduction").checked;
  for (const key of EXTRA_CARD_KEYS) p.settings.cardTypes[key] = $(key).checked;
  if ($('fontKey').value && Object.hasOwn(fontPresets,$('fontKey').value)) p.settings.fontKey=$('fontKey').value;
  deriveRequiredMediaSettings();
  p.settings.relaxedMode = true;
  p.settings.nasinNanpaPonaMediaFormatting = false;
  p.updatedAt = nowIso();
  state.rendererBySignature.clear();
  saveProject();
}

function writeSettingsToUi() {
  const p = state.project;
  deriveRequiredMediaSettings();
  $("deckName").value = p.deck.name;
  $("deckDescription").value = p.deck.description;
  $("deckAuthor").value = p.deck.author;
  $("deckTags").value = p.deck.tags;
  $("showSpacers").checked = !!p.settings.showSpacers;
  $("includeNnp").checked = !!p.settings.includeNasinNanpaPonaEquivalent;
  $("fontPx").value = String(p.settings.fontPx);
  $("nnpFontPercent").value = String(Math.round(p.settings.nnpFontScale * 100));
  $("renderScale").value = String(p.settings.renderScale);
  $("foreground").value = p.settings.foreground;
  $("cardAbbrNumber").checked = !!p.settings.cardTypes.abbreviatedToNumber;
  $("cardNumberProper").checked = !!p.settings.cardTypes.numberToProperName;
  $("cardAudioNumber").checked = !!p.settings.cardTypes.audioToNumber;
  $("cardProperNumber").checked = !!p.settings.cardTypes.properNameToNumber;
  $("cardFullNumber").checked = !!p.settings.cardTypes.fullToNumber;
  $("visualRecognition").checked=p.settings.visualRecognition!==false;
  $("visualProduction").checked=p.settings.visualProduction!==false;
  for (const key of EXTRA_CARD_KEYS) $(key).checked = !!p.settings.cardTypes[key];
  fillAnkiFontSelect($('fontKey'),p.settings.fontKey);
  if(state.fontController && state.fontController.getActivePreset().key !== $('fontKey').value && Object.hasOwn(fontPresets,$('fontKey').value)) state.fontController.setActivePreset($('fontKey').value,{persist:false});
}

function prospectiveDeckSummary(notes) {
  const enabled=notes.filter(n=>n.enabled);
  const valid=enabled.filter(n=>n.validation?.ok);
  let cards=0, noCards=0;
  for(const note of valid){
    const definitions=buildCardDefinitionsForNote(note,{filenames:mediaFilenamesForNote(note)});
    cards+=definitions.length;
    if(!definitions.length)noCards++;
  }
  return {enabled:enabled.length,invalid:enabled.length-valid.length,cards,noCards,
    current:enabled.filter(n=>n.curriculumId&&n.curriculumVersion===(n.lessonType?TOKI_PONA_VERSION:EXPECTED_CURRICULUM_VERSION)).length,
    older:enabled.filter(n=>n.curriculumId&&n.curriculumVersion!==(n.lessonType?TOKI_PONA_VERSION:EXPECTED_CURRICULUM_VERSION)).length,
    manual:enabled.filter(n=>!n.curriculumId).length};
}
function renderSummary() {
  const enabled = state.project.notes.filter(note => note.enabled);
  const valid = enabled.filter(note => note.validation?.ok);
  const warning = enabled.filter(note => note.validation?.level === "warn");
  const invalid = enabled.filter(note => note.validation?.level === "bad");
  const mediaCount = Array.from(state.mediaCache.values()).filter(item => item instanceof Blob).length;
  const cardTypeCount = Object.values(state.project.settings.cardTypes).filter(Boolean).length;
  const planned=prospectiveDeckSummary(state.project.notes);
  const ready=planned.cards>0&&!planned.invalid&&!planned.noCards;
  $("deckPlan").textContent=`${planned.enabled} selected notes • ${planned.cards} prospective cards • ${planned.invalid} invalid notes${planned.noCards?` • ${planned.noCards} notes without applicable cards`:''}.`;
  $("deckOrigins").textContent=`Selected sources: ${planned.current} current curriculum, ${planned.older} older curriculum, ${planned.manual} manual/imported (not curriculum-tagged).`;
  $("deckOriginWarning").hidden=!isNanpaProject()||!(planned.older||planned.manual);
  $("btnApkg").disabled=state.exportRunning||!ready;
  $("btnStudySave").disabled=state.exportRunning||!ready;
  $("btnStudySave").textContent=planned.cards?`Generate & save to Study — ${planned.cards} cards`:`Generate & save to Study`;
  el.btnGenerate.disabled=state.exportRunning||!ready;
  $("btnApkg").textContent=planned.cards?`Generate & download Anki deck (.apkg) — ${planned.cards} cards`:'Generate & download Anki deck (.apkg)';
  el.summary.innerHTML = [
    isNanpaProject()?`<span class="pill">${cardTypeCount} numeric card type${cardTypeCount === 1 ? "" : "s"}</span>`:`<span class="pill">${planned.cards} cards</span>`,
    `<span class="pill">${state.project.notes.length} notes</span>`,
    `<span class="pill ok">${valid.length} valid</span>`,
    warning.length ? `<span class="pill warn">${warning.length} warning</span>` : "",
    invalid.length ? `<span class="pill bad">${invalid.length} invalid</span>` : "",
    `<span class="pill">${mediaCount} cached media files</span>`,
    isNanpaProject()?`<span class="pill">prefix: <span class="mono">${MEDIA_PREFIX}</span></span>`:"",
  ].join("");
}

function mediaLabel(note) {
  const files = mediaFilenamesForNote(note);
  const names=new Set([...Object.values(files).filter(Boolean),...attachmentList(note).map(a=>a.filename)]);
  const ready = [...names].filter(name => state.mediaCache.has(name)||attachmentList(note).some(a=>a.filename===name)).length;
  const total = names.size;
  return total ? `${ready}/${total}` : "—";
}

// Navigation is presentation-only; the current project and all its controls stay mounted.
let noteListPageY = 0;
function showBuilderWorkspace(mode) {
  const cards = mode === "cards";
  $("builderCardsWorkspace").hidden = !cards;
  $("builderSetupWorkspace").hidden = cards;
  $("builderNavCards").setAttribute("aria-pressed", String(cards));
  $("builderNavSetup").setAttribute("aria-pressed", String(!cards));
  if (cards) $("builderCardsWorkspace").dataset.cardView = "notes";
  if (document.body.dataset.view === "builder") window.scrollTo(0,0);
}
function showBuilderPreview(noteId) {
  const workspace = $("builderCardsWorkspace");
  if (workspace.dataset.cardView !== "preview") noteListPageY = window.scrollY;
  workspace.dataset.cardView = "preview";
  if (document.body.dataset.view === "builder" && matchMedia("(max-width:850px)").matches) window.scrollTo(0,0);
  void selectNote(noteId, {generate:true});
}
function showBuilderNoteList() {
  $("builderCardsWorkspace").dataset.cardView = "notes";
  if (document.body.dataset.view === "builder" && matchMedia("(max-width:850px)").matches) window.scrollTo(0,noteListPageY);
}
function filterNoteRows() {
  const query = $("noteFilter").value.trim().toLocaleLowerCase();
  let visible = 0;
  for (const row of el.notesBody.rows) {
    row.hidden = !!query && !row.textContent.toLocaleLowerCase().includes(query);
    if (!row.hidden) visible++;
  }
  $("noteFilterCount").textContent = `${visible} of ${state.project.notes.length} notes`;
  $("builderNoNotes").hidden = state.project.notes.length !== 0;
}
function renderNotesTable() {
  const list = el.notesBody.closest(".tableWrap"), previousTop = list.scrollTop;
  el.notesBody.textContent = "";
  for (const note of state.project.notes) {
    const validation = note.validation || validationForNote(note);
    note.validation = validation;
    const row = document.createElement("tr");
    row.dataset.noteId = note.id;
    if (note.id === state.selectedNoteId) row.classList.add("selected");
    const proper = !isNanpaProject()&&!note.source&&note.kind!=="visual" ? (note.answer||note.latinBack||attachmentList(note).find(a=>a.side==='back')?.name) : (note.properNameRelaxed || validation.parsed?.properName || "");
    const messages = [...validation.errors, ...validation.warnings, ...(note.allowedCardTypes?.length ? [`Restricted directions: ${note.allowedCardTypes.join(", ")}`] : [])].join(" ");
    row.innerHTML = `
      <td><input type="checkbox" class="noteEnabled" ${note.enabled ? "checked" : ""} aria-label="Include note"></td>
      <td><strong>${escapeHtml(note.source || note.prompt || note.latinFront || attachmentList(note).find(a=>a.side==="front")?.name || "(card)")}</strong></td>
      <td>${escapeHtml(proper || "—")}</td>
      <td>${escapeHtml(note.category)}<div class="noteOrigin" title="${escapeHtml(note.curriculumVersion||'No curriculum identifier')}">${note.curriculumId ? (note.curriculumVersion===(note.lessonType?TOKI_PONA_VERSION:EXPECTED_CURRICULUM_VERSION)?'Current curriculum':'Older curriculum') : 'Manual / imported'}</div></td>
      <td title="${escapeHtml(messages)}"><span class="statusDot ${validation.level}"></span>${validation.level === "ok" ? "Valid" : validation.level === "warn" ? "Warning" : "Invalid"}</td>
      <td class="mono">${mediaLabel(note)}</td>
      <td><div class="rowBtns"><button type="button" data-action="preview">View cards</button><button type="button" data-action="edit">Edit</button><button type="button" data-action="delete" class="danger">Delete</button></div></td>`;
    row.addEventListener("click", event => {
      if (event.target.closest("button,input")) return;
      showBuilderPreview(note.id);
    });
    row.querySelector(".noteEnabled").addEventListener("change", event => {
      note.enabled = event.target.checked;
      validateAllNotes();
    });
    row.querySelector('[data-action="preview"]').addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      showBuilderPreview(note.id);
    });
    row.querySelector('[data-action="edit"]').addEventListener("click", () => openEditor(note.id));
    row.querySelector('[data-action="delete"]').addEventListener("click", () => deleteNote(note.id));
    el.notesBody.appendChild(row);
  }
  const enabled = state.project.notes.filter(note => note.enabled).length;
  el.selectAll.checked = state.project.notes.length > 0 && enabled === state.project.notes.length;
  el.selectAll.indeterminate = enabled > 0 && enabled < state.project.notes.length;
  filterNoteRows();
  list.scrollTop = previousTop;
}

function renderProjectMode() {
  const nanpa=isNanpaProject();
  $("builderPanel").dataset.projectMode=nanpa?"nanpa":"general";
  $("builderModeLabel").textContent=nanpa?"Nanpa / sitelen tools enabled":state.project.notes.some(n=>n.lessonType)?"Toki Pona vocabulary and grammar":"General deck";
  $("btnNanpaTools").hidden=nanpa;
  $("btnCreateFromCards").hidden=nanpa;
  for(const element of document.querySelectorAll("[data-nanpa-project]")) element.hidden=!nanpa;
  $("builderSetupLead").textContent=nanpa?"Build a Nanpa or mixed deck, or add your own general question-and-answer notes.":"Name your deck, save it to Study, or export it. Add and edit ordinary question-and-answer cards in Notes & cards.";
  $("builderEmptyHint").textContent=nanpa?"No notes yet. Add a note or create the recommended Nanpa deck in Deck setup & export.":"No cards yet. Choose Add note to enter a question and answer. No Nanpa curriculum is required.";
  $("btnSample").textContent=nanpa?"Load Nanpa sample":"Load text-card sample";
  $("deckTags").placeholder=nanpa?"toki_pona nanpa_linja_n":"e.g. vocabulary geography";
  $("notesSourceHeading").textContent=nanpa?"Source / question":"Question";
  $("notesProperHeading").textContent=nanpa?"Relaxed proper name":"Answer";
}
function renderAll() {
  renderProjectMode();
  writeSettingsToUi();
  renderSummary();
  renderNotesTable();
  renderCoverage();
}

function clearPreviewUrls() {
  stopMediaPlayback();
  for (const url of state.previewUrls) URL.revokeObjectURL(url);
  state.previewUrls.clear();
}

function previewImage(container, blob, alt) {
  container.textContent = "";
  if (!blob) {
    container.innerHTML = '<span class="hint">Not generated.</span>';
    return;
  }
  const url = URL.createObjectURL(blob);
  state.previewUrls.add(url);
  const image = document.createElement("img");
  image.src = url;
  image.alt = alt;
  container.appendChild(image);
}

function showPreviewProblem(message = "") {
  el.previewProblem.textContent = String(message || "");
}

async function renderNasinNanpaPonaBlob(text) {
  assertRenderSource(text);
  if (!text) throw new Error("No nasin nanpa pona equivalent was supplied.");
  const nnpFontPx = Math.max(8, Math.round(state.project.settings.fontPx * state.project.settings.nnpFontScale));
  const { renderer } = await getRenderer({ abbreviated: false, nasinNanpaPona: false, fontPx: nnpFontPx });
  const rendered = await renderer.renderTextToNewCanvas({
    input: text,
    supersampleScale: state.project.settings.renderScale,
    downsample: false,
  });
  return await encodeGeneratedPng(rendered.canvas || rendered);
}

function previewMediaUrl(filename) {
  if (!filename) return "";
  const blob = state.mediaCache.get(filename);
  if (!(blob instanceof Blob)) return "";
  const url = URL.createObjectURL(blob);
  state.previewUrls.add(url);
  return url;
}

function renderCardHtml(container, html) {
  const tokens=parseGeneratedCardHtml(html); // Validate the entire sequence before constructing DOM.
  const fragment=document.createDocumentFragment(), stack=[fragment];
  for(const token of tokens){
    const parent=stack[stack.length-1];
    if(token.kind==='text')renderCardText(parent,token);
    else if(token.kind==='open'){
      const node=document.createElement(token.tag);if(token.className)node.className=token.className;parent.append(node);stack.push(node);
    }else if(token.kind==='close')stack.pop();
    else if(token.kind==='br')parent.append(document.createElement('br'));
    else if(token.kind==='url')parent.append(renderExternalReference(token));
    else if(token.kind==='occlusion'){const url=previewMediaUrl(token.filename);if(url)renderOcclusion(parent,url,token);}
    else if(token.kind==='image'||token.kind==='sound'){
      const blob=state.mediaCache.get(token.filename);if(blob instanceof Blob&&['image/gif','image/webp'].includes(blob.type)){parent.append(renderLocalRaster(blob,token.alt||'',state.previewUrls));continue;}
      const url=previewMediaUrl(token.filename);
      if(!url){const missing=document.createElement('span');missing.className='hint';missing.textContent=`${token.kind==='image'?'Image':'Audio'} unavailable: ${token.filename}`;parent.append(missing);continue;}
      if(/\.mp4$/i.test(token.filename)){parent.append(renderLocalVideo(url));continue;}
      const node=document.createElement(token.kind==='image'?'img':'audio');
      if(token.kind==='image')node.alt=token.alt||'';else {node.controls=true;node.preload='none';bindNativeAudio(node);}
      node.src=url;parent.append(node);
    }
  }
  container.replaceChildren(fragment);
}

function renderSelectedPreviewCard() {
  const cards = state.previewCards || [];
  if (!cards.length) return;
  let card = cards.find(item => item.type === state.previewCardType) || cards[0];
  state.previewCardType = card.type;
  $("previewDirection").value = card.type;
  for (const button of el.previewTabs.querySelectorAll("button[data-card-type]")) {
    button.classList.toggle("active", button.dataset.cardType === card.type);
  }
  clearPreviewUrls();
  renderCardHtml(el.previewFront, card.front);
  el.previewBack.textContent = "";
  const repeatedFront = document.createElement("div");
  renderCardHtml(repeatedFront, card.front);
  el.previewBack.appendChild(repeatedFront);
  const divider = document.createElement("hr");
  divider.id = "answer";
  el.previewBack.appendChild(divider);
  const answer = document.createElement("div");
  renderCardHtml(answer, card.back);
  el.previewBack.appendChild(answer);
}

function renderPreviewTabs(cards) {
  el.previewTabs.textContent = "";
  $("previewDirection").replaceChildren(...cards.map(card=>new Option(card.label,card.type)));
  for (const card of cards) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.cardType = card.type;
    button.textContent = card.label;
    button.addEventListener("click", () => {
      state.previewCardType = card.type;
      renderSelectedPreviewCard();
    });
    el.previewTabs.appendChild(button);
  }
}

async function selectNote(noteId, { generate = true } = {}) {
  const requestId = ++state.previewRequestId;
  state.selectedNoteId = noteId;
  renderNotesTable();
  const note = state.project.notes.find(item => item.id === noteId);
  if (!note) return;
  const isCurrentRequest = () => requestId === state.previewRequestId && state.selectedNoteId === noteId;
  const validation = note.validation || validationForNote(note);
  note.validation = validation;
  el.previewEmpty.hidden = true;
  el.previewCardArea.hidden = false;
  $("btnPreviewEdit").disabled = false;
  el.previewNoteTitle.textContent = note.source || note.prompt || note.latinFront || attachmentList(note).find(a=>a.side==="front")?.name || "Selected note";
  el.previewTabs.textContent = "";
  $("previewDirection").replaceChildren();
  el.previewFront.innerHTML = '<span class="hint">Preparing preview…</span>';
  el.previewBack.innerHTML = '<span class="hint">Preparing preview…</span>';
  showPreviewProblem("");
  clearPreviewUrls();

  if (!generate) {
    el.previewFront.innerHTML = '<span class="hint">Choose View cards to generate this preview.</span>';
    el.previewBack.innerHTML = '<span class="hint">The complete answer side will appear here.</span>';
    return;
  }
  if (!validation.ok) {
    const message = validation.errors.join(" ") || "This note is invalid.";
    showPreviewProblem(message);
    el.previewFront.innerHTML = `<span class="hint">${escapeHtml(message)}</span>`;
    el.previewBack.innerHTML = `<span class="hint">${escapeHtml(message)}</span>`;
    setStatus(`Card preview unavailable: ${message}`);
    return;
  }
  if (note.source && note.kind !== "visual" && !Object.values(effectiveCardTypes(note)).some(Boolean)) {
    const message = "Choose at least one applicable card direction.";
    showPreviewProblem(message);
    el.previewFront.innerHTML = `<span class="hint">${escapeHtml(message)}</span>`;
    el.previewBack.innerHTML = `<span class="hint">${escapeHtml(message)}</span>`;
    return;
  }

  setStatus(`Generating Anki card preview for ${note.source || note.prompt}…`);
  try {
    await cacheAttachments(note);
    const media = (note.source||note.lessonType) ? await generateNoteMedia(note, { previewOnly: true }) : { filenames: {} };
    if (!isCurrentRequest()) return;
    const cards = buildCardDefinitionsForNote(note, media);
    state.previewMedia = media;
    state.previewCards = cards;
    if (!cards.length) throw new Error("The selected card types do not produce a card for this note.");
    if (!cards.some(card => card.type === state.previewCardType)) state.previewCardType = cards[0].type;
    renderPreviewTabs(cards);
    renderSelectedPreviewCard();
    const problems = Array.isArray(media.errors) ? media.errors : [];
    showPreviewProblem(problems.length ? `Some media could not be generated: ${problems.join("; ")}` : "This preview uses the same card HTML and cached media that will be exported.");
    renderSummary();
    renderNotesTable();
    setStatus(problems.length ? `Preview completed with ${problems.length} media problem${problems.length === 1 ? "" : "s"}.` : `Previewed ${note.source || note.prompt}.`);
  } catch (error) {
    if (!isCurrentRequest()) return;
    console.error("Card preview failed", error);
    showPreviewProblem(error.message);
    el.previewFront.innerHTML = `<span class="hint">Preview failed: ${escapeHtml(error.message)}</span>`;
    el.previewBack.innerHTML = `<span class="hint">Preview failed: ${escapeHtml(error.message)}</span>`;
    setStatus(`Preview failed: ${error.message}`);
  }
}

function deleteNote(noteId) {
  if(state.exportRunning)return;
  const note = state.project.notes.find(item => item.id === noteId);
  if (!note) return;
  if (!confirm(`Delete note ${note.source || note.prompt || ""}?`)) return;
  state.project.notes = state.project.notes.filter(item => item.id !== noteId);
  if (state.selectedNoteId === noteId) state.selectedNoteId = null;
  validateAllNotes();
  resetPreview();
}

function resetPreview() {
  state.previewRequestId++;
  clearPreviewUrls();
  state.previewCards = [];
  state.previewMedia = null;
  state.previewCardType = "";
  el.previewEmpty.hidden = false;
  el.previewCardArea.hidden = true;
  $("btnPreviewEdit").disabled = true;
  el.previewTabs.textContent = "";
  $("previewDirection").replaceChildren();
  el.previewFront.textContent = "";
  el.previewBack.textContent = "";
  showPreviewProblem("");
}

function enabledCardTypesForEditor() {
  const enabled = Object.entries(CARD_TYPE_DEFINITIONS)
    .filter(([, definition]) => !!state.project.settings.cardTypes[definition.settingKey])
    .map(([type]) => type);
  return enabled.length ? enabled : Object.keys(CARD_TYPE_DEFINITIONS);
}

function saveCurrentEditorCardText() {
  const type = state.editorCardType;
  if (!type) return;
  state.editorCardTextOverrides[type] = {
    frontPrompt: $("editFrontPrompt").value.trim(),
    backAnswer: $("editBackAnswer").value.trim(),
  };
}

function loadEditorCardText(type) {
  state.editorCardType = type;
  const note = state.editingNoteId ? state.project.notes.find(item => item.id === state.editingNoteId) : normalizeNote({});
  const entry = state.editorCardTextOverrides[type] || { frontPrompt: "", backAnswer: "" };
  const definition = CARD_TYPE_DEFINITIONS[type];
  $("editFrontPrompt").value = entry.frontPrompt || "";
  $("editBackAnswer").value = entry.backAnswer || "";
  $("editFrontDefault").textContent = `Default: ${definition?.defaultFront || "(none)"}`;
  const defaultBack = definition?.defaultBack(note) || "(none)";
  $("editBackDefault").textContent = `Default: ${defaultBack}`;
}

function populateEditorCardTypes() {
  const select = $("editCardType");
  select.textContent = "";
  for (const type of enabledCardTypesForEditor()) {
    const option = document.createElement("option");
    option.value = type;
    option.textContent = CARD_TYPE_DEFINITIONS[type].label;
    select.appendChild(option);
  }
  const first = select.options[0]?.value || "abbreviated-to-number";
  select.value = first;
  loadEditorCardText(first);
}

function renderEditorKind() {
  const general=$("editKind").value==="general",visual=$("editKind").value==="visual";
  for(const element of document.querySelectorAll("[data-editor-specialised]")) element.hidden=general;
  for(const element of document.querySelectorAll("[data-editor-numeric]")) element.hidden=general||visual;
  $("editPromptLabel").textContent="Main text (question)";
  $("editAnswerLabel").textContent="Main text (answer)";
  $('generalCardDirections').hidden=!general;
  for(const id of ['editPromptFormat','editAnswerFormat'])$(id).closest('label').hidden=!general;
  $('attachmentScope').textContent=general?'Both sides have the same three sections. Blank content is omitted from cards. Latin source is only shown if selected. Up to 8 image/audio/video files per side; 32 MiB total attachments per project.':'Attachments are added to the corresponding side of every generated card for this note. Up to 8 per side; 32 MiB total attachments per project.';
  $("editorTitle").textContent=state.editingNoteId?"Edit note":"Add note";
}
let editorExternalRefs=[],editorAttachments=[],editorAttachmentUrls=[],editorAttachmentEpoch=0,editorAttachmentBusy=false;
const editorRasterUrls=new Set();
function clearEditorAttachmentUrls(){stopMediaPlayback();for(const url of editorRasterUrls)URL.revokeObjectURL(url);editorRasterUrls.clear();for(const url of editorAttachmentUrls)URL.revokeObjectURL(url);editorAttachmentUrls=[];}
function renderEditorAttachments(){
  clearEditorAttachmentUrls();
  for(const side of ['front','back']){
    const list=$(side+'AttachmentList');list.replaceChildren();const entries=editorAttachments.filter(a=>a.side===side);$(side+'AttachmentCount').textContent=entries.length+' of 8 attachments'+(entries.length?'':' · No media yet');
    for(const [index,a] of entries.entries()){
      const row=document.createElement('div');row.className='attachmentRow';const label=document.createElement('span');label.textContent=a.name;label.className='attachmentName';row.append(label);
      const blob=new Blob([attachmentBytes(a)],{type:mediaType(a.filename)});if(['image/gif','image/webp'].includes(blob.type))row.append(renderLocalRaster(blob,a.name,editorRasterUrls));else{const url=URL.createObjectURL(blob);editorAttachmentUrls.push(url);if(/\.mp4$/i.test(a.filename))row.append(renderLocalVideo(url));else{const el=document.createElement(/\.(png|jpg)$/.test(a.filename)?'img':'audio');if(el.tagName==='IMG')el.alt=a.name;else {el.controls=true;el.preload='none';bindNativeAudio(el);}el.src=url;row.append(el);}}
      if(a.generation){const detail=document.createElement('span');detail.className='fieldHelp';detail.textContent=(/\.png$/.test(a.filename)?'Generated image':'Generated audio')+' · '+a.generation.source;row.append(detail);const speech=tpSessions[side]?.speech?.get(a);if(speech){const p=document.createElement('p');p.className='fieldHelp';p.textContent='Spoken text: '+speech;row.append(p);}}
      const actions=document.createElement('div');actions.className='attachmentActions';
      for(const [text,delta] of [['Move up',-1],['Move down',1],['Remove',0]]){const b=document.createElement('button');b.type='button';b.textContent=text;b.disabled=editorAttachmentBusy||(delta!==0&&!entries[index+delta]);b.addEventListener('click',()=>{if(editorAttachmentBusy)return;const i=editorAttachments.indexOf(a);if(delta===0){editorAttachments.splice(i,1);const session=tpSessions[side];if(session?.replacing===a){session.replacing=null;tpUpdateButtons(session);}session?.speech.delete(a);}else{const j=editorAttachments.indexOf(entries[index+delta]);[editorAttachments[i],editorAttachments[j]]=[editorAttachments[j],editorAttachments[i]];}renderEditorAttachments();});actions.append(b);}
      const replacement=document.createElement('input');replacement.type='file';replacement.hidden=true;replacement.accept='.png,.jpg,.jpeg,.webp,.gif,.wav,.mp3,.m4a,.ogg,.oga,.opus,.mp4';replacement.addEventListener('change',()=>{if(replacement.files?.length)void addEditorAttachments(side,replacement.files,null,a);});
      const replaceButton=document.createElement('button');replaceButton.type='button';replaceButton.textContent='Replace';replaceButton.disabled=editorAttachmentBusy;replaceButton.addEventListener('click',()=>replacement.click());actions.append(replaceButton,replacement);
      if(a.generation){const regenerate=document.createElement('button');regenerate.type='button';regenerate.textContent='Edit generated media';regenerate.disabled=editorAttachmentBusy;regenerate.addEventListener('click',()=>void openTpGenerator(side,a));actions.append(regenerate);}
      row.append(actions);list.append(row);
    }
    if(tpSessions[side])tpUpdateButtons(tpSessions[side],editorAttachmentBusy);
    $(side+'imageButton').disabled=editorAttachmentBusy;$(side+'audioButton').disabled=editorAttachmentBusy;$(side+'videoButton').disabled=editorAttachmentBusy;
    const refHost=$(side+'UrlList');refHost.replaceChildren();for(const r of editorExternalRefs.filter(r=>r.side===side)){const editor=urlEditor(r.token,v=>{r.token=v;renderEditorAttachments();});const remove=document.createElement('button');remove.type='button';remove.textContent='Remove URL';remove.onclick=()=>{if(confirm('Remove this URL?')){editorExternalRefs=editorExternalRefs.filter(x=>x!==r);renderEditorAttachments();}};editor.append(remove);refHost.append(editor);}
  }
}
async function prepareEditorAttachments(side,files,expectedKind=null,replacing=null,generation=null){
  if(replacing&&(!editorAttachments.includes(replacing)||replacing.side!==side))throw Error('The original attachment no longer exists.');
  const input=Array.from(files);if(replacing&&input.length!==1)throw Error('Select one replacement file.');
  if(input.length+editorAttachments.filter(a=>a.side===side).length-(replacing?1:0)>ATTACHMENT_LIMITS.perSide)throw Error('At most eight attachments per side. Remove an existing attachment first.');
  const other=state.project.notes.filter(n=>n.id!==state.editingNoteId);
  const existing=[...other.flatMap(attachmentList),...editorAttachments.filter(a=>a!==replacing)];
  if(existing.reduce((sum,a)=>sum+attachmentSize(a),0)+input.reduce((sum,f)=>sum+f.size,0)>ATTACHMENT_LIMITS.rawBytes)throw Error('Project attachments exceed 32 MiB.');
  const next=[...editorAttachments],added=[];
  for(const file of input){
    const ext=file.name.split('.').pop().toLowerCase().replace(/^jpeg$/,'jpg'),type=mediaType('file.'+ext);
    if(!type||(expectedKind&&!type.startsWith(expectedKind+'/')))throw Error('Only PNG, JPEG, WebP/GIF, WAV, MP3, M4A, OGG/Opus audio and MP4 attachments are supported.');
    if(file.size<1||file.size>(type.startsWith('image/')?5:10)*1024*1024)throw Error('Attachment exceeds file size limit: '+file.name);
    const bytes=new Uint8Array(await file.arrayBuffer());await validateMedia('file.'+ext,bytes);
    const filename='tp_nln_user_'+await attachmentDigest(bytes)+'.'+ext;
    const attachment={side,filename,name:file.name.replace(/[\x00-\x1f\x7f]/g,'').slice(0,240)||'Attachment',base64:bytesBase64(bytes),...(generation?{generation:structuredClone(generation)}:{})};
    if(replacing)next[next.indexOf(replacing)]=attachment;else next.push(attachment);
    added.push(attachment);
  }
  assertAttachments(next);assertProjectSize({...state.project,notes:[...other,{attachments:next}]});await validateProjectAttachments({notes:[...other,{attachments:next}]});
  return {next,added};
}
async function addEditorAttachments(side,files,expectedKind=null,replacing=null,generation=null){
  if(state.exportRunning||editorAttachmentBusy||!el.editorOverlay.classList.contains('open'))return false;
  const epoch=editorAttachmentEpoch;editorAttachmentBusy=true;el.btnEditorSave.disabled=true;$('editorSecurityError').textContent='Validating media…';
  try{
    const {next}=await prepareEditorAttachments(side,files,expectedKind,replacing,generation);
    if(epoch!==editorAttachmentEpoch)return false;
    editorAttachments=next;$('editorSecurityError').textContent='';return true;
  }catch(e){if(epoch===editorAttachmentEpoch)$('editorSecurityError').textContent='Attachment not added: '+e.message;return false;}
  finally{if(epoch===editorAttachmentEpoch){editorAttachmentBusy=false;el.btnEditorSave.disabled=false;renderEditorAttachments();}}
}

// Generated from the canonical renderer WORD_TO_UCSUR_CP map (not a tier list).
const TP_PICKER_WORDS=Object.freeze(["a", "akesi", "ala", "alasa", "ale", "ali", "anpa", "ante", "anu", "apeja", "awen", "e", "en", "epiku", "esun", "ijo", "ike", "ilo", "insa", "jaki", "jan", "jasima", "jelo", "jo", "kala", "kalama", "kama", "kasi", "ken", "kepeken", "kijetesantakalu", "kili", "kin", "kipisi", "kiwen", "ko", "kokosila", "kon", "ku", "kule", "kulupu", "kute", "la", "lanpan", "lape", "laso", "lawa", "leko", "len", "lete", "li", "lili", "linja", "linluwi", "lipu", "loje", "lon", "luka", "lukin", "lupa", "ma", "majuna", "mama", "mani", "meli", "meso", "mi", "mije", "misikeke", "moku", "moli", "monsi", "monsuta", "mu", "mun", "musi", "mute", "n", "namako", "nanpa", "nasa", "nasin", "nena", "ni", "ni<", "ni>", "ni^", "nimi", "noka", "o", "oko", "olin", "ona", "open", "pakala", "pake", "pali", "palisa", "pan", "pana", "pi", "pilin", "pimeja", "pini", "pipi", "poka", "poki", "pona", "powe", "pu", "sama", "seli", "selo", "seme", "sewi", "sewi^", "sijelo", "sike", "sin", "sina", "sinpin", "sitelen", "soko", "sona", "soweli", "su", "suli", "suno", "supa", "suwi", "tan", "taso", "tawa", "te", "telo", "tenpo", "to", "toki", "tomo", "tonsi", "tu", "unpa", "uta", "utala", "walo", "wan", "waso", "wawa", "weka", "wile"]);
const TP_PREF_KEY='tp_nln_anki_media_preferences_v1';

function tpPrefs(){try{const raw=localStorage.getItem(TP_PREF_KEY);if(!raw)return {...TP_DEFAULTS};return validateTpSettings({...TP_DEFAULTS,audioPace:'legacy',...JSON.parse(raw)});}catch{return {...TP_DEFAULTS};}}
// Two permanently visible, independent side editors. Only advanced options collapse.
const tpEl=(side,id)=>$(side.startsWith('library_')?side+'_'+id:side==='back'?'back_'+id:id);
let tpSession=null;
const tpSessions={front:null,back:null};
function tpRefreshLiteralChoices(fontKey,desired,side=tpSession?.side||'front'){
  const select=tpEl(side,'tpOpt_literalFont');select.replaceChildren();
  const preset=state.fontController?.hasPresetKey(fontKey)?state.fontController.getPresetByKey(fontKey):null;
  const choices=preset?state.fontController.getTextFontOptionsForPreset(preset):[[TEXT_FONT_OPTION_SITELEN,'Sitelen font'],[TEXT_FONT_OPTION_NANPA_LINJA_N,'Nanpa-linja-n'],...Object.entries(TP_LITERAL_FACES).map(([k,[,,label]])=>[k,label])];
  for(const [key,label] of choices)if([TEXT_FONT_OPTION_SITELEN,TEXT_FONT_OPTION_NANPA_LINJA_N,...Object.keys(TP_LITERAL_FACES)].includes(key))select.add(new Option(label,key));
  select.value=Array.from(select.options).some(o=>o.value===desired)?desired:DEFAULT_LITERAL_FAMILY;
}
function tpRefreshAudioPace(side=tpSession?.side||'front'){tpEl(side,'tpLegacySpeed').hidden=tpEl(side,'tpOpt_audioPace').value!=='legacy';}
function tpInvalidatePreview(side=tpSession?.side||'front'){
  const session=tpSessions[side];if(!session)return;session.revision++;
  tpEl(side,'tpStatus').textContent='Source or options changed. Generate to update media. Existing attachments are kept.';
}
function closeTpGenerator(){for(const side of ['front','back']){if(tpSessions[side])tpSessions[side].revision++;tpSessions[side]=null;}tpSession=null;}
function tpUpdateButtons(session,busy=editorAttachmentBusy){
  const side=session.side,pngOnly=!!session.replacing&&session.replacing.filename.endsWith('.png'),wavOnly=!!session.replacing&&session.replacing.filename.endsWith('.wav');
  tpEl(side,'tpPreviewPng').disabled=busy||wavOnly;tpEl(side,'tpPreviewWav').disabled=busy||pngOnly;$(side+'TpGenerate').disabled=busy||!!session.replacing;
  tpEl(side,'tpCancelReplace').hidden=!session.replacing;tpEl(side,'tpCancelReplace').disabled=busy;
}
function tpSideText(side){return $(side==='front'?'editPrompt':'editAnswer').value;}
function tpReadOptions(side=tpSession?.side||'front'){const opts={};for(const [k,d] of Object.entries(TP_DEFAULTS)){const e=tpEl(side,'tpOpt_'+k);opts[k]=typeof d==='boolean'?e.checked:typeof d==='number'?Number(e.value):e.value;}return validateTpSettings(opts);}
function tpWriteOptions(opts,side=tpSession?.side||'front'){
  opts=validateTpSettings(opts);fillAnkiFontSelect(tpEl(side,'tpOpt_fontKey'),opts.fontKey);
  tpRefreshLiteralChoices(opts.fontKey,opts.literalFont,side);
  for(const [k,d] of Object.entries(TP_DEFAULTS)){const e=tpEl(side,'tpOpt_'+k);if(typeof d==='boolean')e.checked=opts[k];else if(k!=='literalFont')e.value=String(opts[k]);}tpRefreshAudioPace(side);
}
function tpInsert(text,side){const e=tpEl(side,'tpSource');const a=e.selectionStart,b=e.selectionEnd;const prefix=a>0&&!/\s$/.test(e.value.slice(0,a))?' ':'';const suffix=b<e.value.length&&!/^\s/.test(e.value.slice(b))?' ':'';if(e.value.length-(b-a)+prefix.length+text.length+suffix.length>(e.maxLength>0?e.maxLength:TP_BLOCK_SOURCE_LIMIT))return;e.setRangeText(prefix+text+suffix,a,b,'end');e.dispatchEvent(new Event('input'));e.focus();}
function tpFilterWords(side){const q=tpEl(side,'tpWordSearch').value.trim().toLowerCase(),list=tpEl(side,'tpWordList');list.replaceChildren();for(const w of TP_PICKER_WORDS.filter(w=>w.includes(q)))list.add(new Option(w,w));}
function tpInitEditor(note){
  closeTpGenerator();
  for(const side of ['front','back']){
    const cap=side==='front'?'Front':'Back';const last=attachmentList(note).filter(a=>a.side===side&&a.generation).at(-1);
    const session={side,replacing:null,targets:{},speech:new Map(),epoch:editorAttachmentEpoch,revision:0,ready:!!state.fontController};tpSessions[side]=session;
    tpEl(side,'tpSource').value=note['latin'+cap]??last?.generation.source??'';tpEl(side,'tpShowLatin').checked=note['showLatin'+cap]===true;
    tpEl(side,'tpStatus').textContent='';tpEl(side,'tpWordSearch').value='';tpFilterWords(side);
    for(const details of tpEl(side,'tpGenerator').querySelectorAll('details'))details.open=false;
    tpWriteOptions(last?.generation.settings||tpPrefs(),side);tpUpdateButtons(session,false);
  }
}
async function tpLoadFonts(session){
  const side=session.side;if(editorAttachmentBusy||tpSessions[side]!==session)return false;
  const epoch=editorAttachmentEpoch;editorAttachmentBusy=true;el.btnEditorSave.disabled=true;renderEditorAttachments();
  tpEl(side,'tpStatus').textContent='Loading site font choices…';
  try{
    await ensureNanpaMediaReady();if(tpSessions[side]!==session||epoch!==editorAttachmentEpoch)return false;
    // Read the currently selected values, not the global defaults or the other side.
    const opts=tpReadOptions(side);
    tpWriteOptions(opts,side);session.ready=true;tpEl(side,'tpStatus').textContent='';return true;
  }catch(e){if(tpSessions[side]===session)tpEl(side,'tpStatus').textContent='Cannot load site font options: '+e.message;return false;}
  finally{if(epoch===editorAttachmentEpoch){editorAttachmentBusy=false;el.btnEditorSave.disabled=false;renderEditorAttachments();}}
}
async function openTpGenerator(side,replacing=null,kind='both'){
  if(editorAttachmentBusy||state.exportRunning||!el.editorOverlay.classList.contains('open'))return;
  const session=tpSessions[side];if(!session)return;tpSession=session;
  if(replacing){
    session.replacing=replacing;session.targets={};session.targets[replacing.filename.endsWith('.png')?'png':'wav']=replacing;
    tpEl(side,'tpSource').value=replacing.generation.source;tpWriteOptions(replacing.generation.settings,side);
    tpEl(side,'tpStatus').textContent='Editing one attachment. Generate its replacement or cancel replacement. The original is kept until validation succeeds.';
    tpUpdateButtons(session);tpEl(side,'tpSource').scrollIntoView({block:'nearest'});return;
  }
  if(!tpEl(side,'tpSource').value.trim()){tpEl(side,'tpStatus').textContent='Enter Latin Toki Pona above, or use Copy main text.';tpEl(side,'tpSource').focus();return;}
  if(!session.ready&&!(await tpLoadFonts(session)))return;
  if(tpSessions[side]!==session)return;
  // Ordinary generation replaces media with the same source; another source adds
  // another attachment. Explicit Edit generated media replaces just that item.
  if(!session.replacing){session.targets={};for(const a of editorAttachments.filter(a=>a.side===side&&a.generation?.source===tpEl(side,'tpSource').value))session.targets[a.filename.endsWith('.png')?'png':'wav']=a;}
  await tpGenerate(kind,side);
}
function tpHaloWidth(o,px){if(!o.halo)return 0;const auto=Math.max(2,Math.min(24,Math.round(px*0.10)));return o.haloWidth<=0?auto:Math.min(o.haloWidth,Math.max(auto,Math.round(px*0.18)));}
function tpRendererConfig(controller,preset,o){
  const baseConfig={layout:{fontPx:o.fontPx,align:o.align,spacingPreset:o.spacing,paddingPx:18},paint:{fillStyle:o.foreground,halo:{enabled:o.halo,color:o.haloColor,widthPx:tpHaloWidth(o,o.fontPx)},unknownText:{style:'outline-box',colorMode:'auto',color:null,lineWidthPx:1.5,paddingPx:2,dash:false}},parser:{...EXTENDED_PARSER,mode:preset.parserMode,nanpaColonRendering:o.nanpa,nanpaColonParsing:o.nanpa,numericMode:'compat',literalStyle:'double-quote',extensionStyle:'ssk',cartoucheStyle:'ssk',mixedStyle:'short',showUnknownText:o.unknownHighlight,abbreviateNumericCartouches:o.abbreviated,preserveNumericCartoucheBreaksInAbbreviation:o.spacers,relaxedNanpaLinjanParsing:o.relaxed,relaxedNanpaLinjanRendering:o.relaxed,enableGenericNumericStartGlyphSyntax:o.parseHeads,interpretDoubleQuotesAsTeTo:o.teTo,breakLinesAtFullStops:o.breakStops,nasinNanpaPona:o.nnp,enableHexParsing:o.hex,enableBinaryParsing:o.binary,enableBinaryRendering:o.binary}};
  const config=controller.buildRendererConfig({preset,textFontOptionKey:o.literalFont,baseConfig});
  const literal=Object.hasOwn(TP_LITERAL_FACES,o.literalFont)?TP_LITERAL_FACES[o.literalFont][0]:controller.resolveLiteralFontFamily(o.literalFont,preset);
  config.fonts.roles={...config.fonts.roles,literal,unknown:literal};
  return config;
}
// The shared audio planner omits the rendering flag in some parser calls.
// Its default is relaxed, so make the selected mode explicit at the injected
// parser boundary, without changing either shared module or numeric deck code.
function tpAudioParser(o){const defaults={relaxedNanpaLinjanParsing:o.relaxed,relaxedNanpaLinjanRendering:o.relaxed};return {...NanpaParser,parseNumber:(source,opts={})=>NanpaParser.parseNumber(source,{...defaults,...opts}),splitCapsToProperName:(caps,opts={})=>NanpaParser.splitCapsToProperName(caps,{...defaults,...opts})};}
async function tpBuildLegacyAudio(source,o,renderer,config){
  const plan=await buildSitelenAudioPlan({rawText:source,pageMap:state.pageMap,renderer,rendererConfig:{...config,parser:{...config.parser,abbreviateNumericCartouches:false}},CartoucheApi,NanpaParser:tpAudioParser(o),nanpaLinjanMode:'uniform',mixedStyle:'short',relaxedNanpaLinjanParsing:o.relaxed,relaxedNanpaLinjanRendering:o.relaxed,nanpaColonParsing:o.nanpa,nanpaColonRendering:o.nanpa,enableHexParsing:o.hex,enableBinaryParsing:o.binary,enableBinaryRendering:o.binary,silenceTeToAudio:o.silenceTeTo,soundOutPhonotacticUnknownWords:o.soundUnknown,interpretDoubleQuotesAsTeTo:o.teTo,normalizeNonDrawableSourceTokens:true});
  const speech=(plan.speechLines||[]).join('. ').trim();if(!speech)throw Error('No speech text was produced.');
  const missing=(plan.skipped||[]).filter(x=>!['quoted','silent-te-to','raw-codepoints-silent'].includes(x.kind));
  if(missing.length)throw Error('Some input could not be pronounced: '+missing.map(x=>x.text||x.kind).join(', '));
  const voice=await getVoice(),options={alreadyPreprocessed:true,synthesis_mode:'reference_audio',speed:o.audioSpeed,sample_rate:48000,nanpaColonParsing:o.nanpa,nanpaColonRendering:o.nanpa,enableHexParsing:o.hex,enableBinaryParsing:o.binary,relaxedNanpaLinjanParsing:o.relaxed,relaxedNanpaLinjanRendering:o.relaxed};
  const result=Array.isArray(plan.literalSpeechSegments)?await playSitelenAudioPlan({audioPlan:plan,voice,renderOptions:options,playSamples:false}):await voice.render(speech,options);
  if(!result.samples?.length)throw Error('No pronunciation audio was produced.');
  if(result.warnings?.some(w=>/skipped|missing|fallback/i.test(w.message||String(w))))throw Error('Incomplete pronunciation: '+result.warnings.map(w=>w.message||String(w)).join('; '));
  return {blob:new Blob([result.wavBytes||wavBytesFromSamples(result.samples,result.sampleRate)],{type:'audio/wav'}),speech};
}
// Text to Sitelen's four timing profiles; old projects retain their legacy multiplier.
const TP_AUDIO_PACES=Object.freeze({fast:[0.75,0.010,0.35],normal:[1,0.200,0.350],slow:[2.25,0.700,0.800],verySlow:[4,1.402,1.250]});
function tpConcatAudioEntries(entries){
  const usable=entries.filter(e=>e?.samples?.length);if(!usable.length)throw Error('No pronunciation audio was produced.');
  const rate=usable[0].sampleRate;if(!Number.isInteger(rate)||rate<8000||rate>192000)throw Error('Invalid sample rate.');
  let length=0;const chunks=[];
  for(let i=0;i<usable.length;i++){const e=usable[i];if(e.sampleRate!==rate)throw Error('Inconsistent audio sample rates.');const pause=i+1<usable.length?Math.max(0,Math.round((Number(e.pauseAfterSeconds)||0)*rate)):0;length+=e.samples.length+pause;if(length>Math.min(120*rate,Math.floor((10*1024*1024-44)/2)))throw Error('Generated WAV exceeds the audio size or duration limit. Shorten the input or choose a faster pace.');chunks.push({samples:e.samples,pause});}
  const samples=new Float32Array(length);let offset=0;for(const c of chunks){samples.set(c.samples,offset);offset+=c.samples.length+c.pause;}return {samples,sampleRate:rate};
}
// Match the page's rounding in PCM16 conversion (voice encoder truncates).
function tpTranscriptWav(samples,rate){const bytes=wavBytesFromSamples(samples,rate),v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);for(let i=0;i<samples.length;i++){const x=Math.max(-1,Math.min(1,Number(samples[i])||0));v.setInt16(44+2*i,Math.round(x*(x<0?32768:32767)),true);}return bytes;}
async function tpBuildAudio(source,o,renderer,config,shouldCancel=()=>false){
  if(o.audioPace==='legacy')return tpBuildLegacyAudio(source,o,renderer,config);
  const voice=await getVoice(),pace=TP_AUDIO_PACES[o.audioPace];let renderedSamples=0;
  // Check each voice result, including numeric groups whose warnings may not be propagated.
  const checkedVoice={manifest:voice.manifest,render:async (...args)=>{if(shouldCancel())throw Error('Generation cancelled.');const r=await voice.render(...args);if(r.warnings?.some(w=>/skipped|missing|fallback/i.test(w.message||String(w))))throw Error('Incomplete pronunciation: '+r.warnings.map(w=>w.message||String(w)).join('; '));renderedSamples+=r.samples?.length||0;if(renderedSamples>Math.min(120*(r.sampleRate||48000),Math.floor((10*1024*1024-44)/2)))throw Error('Generated WAV exceeds the audio size or duration limit.');return r;}};
  const result=await buildSitelenSentenceAudioBuffersFromRawText({rawText:source,pageMap:state.pageMap,renderer,rendererConfig:{...config,paint:{...config.paint,halo:{...config.paint.halo,enabled:false,widthPx:0}}},CartoucheApi,NanpaParser:tpAudioParser(o),nanpaLinjanMode:'uniform',mixedStyle:'short',relaxedNanpaLinjanParsing:o.relaxed,relaxedNanpaLinjanRendering:o.relaxed,nanpaColonParsing:o.nanpa,nanpaColonRendering:o.nanpa,enableHexParsing:o.hex,enableBinaryParsing:o.binary,enableBinaryRendering:o.binary,silenceTeToAudio:o.silenceTeTo,soundOutPhonotacticUnknownWords:o.soundUnknown,interpretDoubleQuotesAsTeTo:o.teTo,normalizeNonDrawableSourceTokens:true,voice:checkedVoice,renderOptions:{synthesis_mode:'reference_audio',pauseScale:pace[0],syllableGapSeconds:pace[1]},linePauseSeconds:pace[2],shouldCancel});
  if(result.cancelled)throw Error('Generation cancelled.');
  const missing=(result.skipped||[]).filter(x=>!['quoted','silent-te-to','raw-codepoints-silent'].includes(x.kind));
  if(missing.length)throw Error('Some input could not be pronounced: '+missing.map(x=>x.text||x.kind).join(', '));
  const speech=(result.audioPlan?.speechLines||[]).join('. ').trim();if(!speech)throw Error('No speech text was produced.');
  const {samples,sampleRate}=tpConcatAudioEntries(result.entries||[]);
  return {blob:new Blob([tpTranscriptWav(samples,sampleRate)],{type:'audio/wav'}),speech};
}
async function tpCreateMedia(source,o,renderer,config,mediaKind,shouldCancel=()=>false){
  let file,speech='';
        if(mediaKind==='png'){
        const input=CartoucheApi.prepareInput(source,state.pageMap);
      let layout={...config.layout,fontPx:o.fontPx*o.scale,paddingPx:18*o.scale};
      const visualConfig=()=>({...config,paint:{...config.paint,halo:{...config.paint.halo,widthPx:tpHaloWidth(o,layout.fontPx)}},layout});
      let plan=await renderer.buildRenderPlan({input,...visualConfig()});
      const fit=Math.min(1,4096/Math.max(1,plan.widthPx),4096/Math.max(1,plan.heightPx),Math.sqrt(16000000/Math.max(1,plan.widthPx*plan.heightPx)));
      if(fit<1){layout={...layout,fontPx:Math.max(8,Math.floor(layout.fontPx*fit)),paddingPx:Math.max(2,Math.floor(layout.paddingPx*fit))};plan=await renderer.buildRenderPlan({input,...visualConfig()});}
      if(plan.widthPx>16384||plan.heightPx>16384||plan.widthPx*plan.heightPx>32000000)throw Error('Rendered expression is too large; shorten the source or reduce the font size.');
      if(!plan.lines?.some(line=>line.runs?.some(run=>run.kind!=='space')))throw Error('No visible content.');
      if(plan.diagnostics?.length)throw Error('Selected font cannot represent all input: '+plan.diagnostics.map(d=>d.code).join(', '));
      const rendered=await renderer.renderTextToNewCanvas({input,...visualConfig()});const canvas=rendered.canvas||rendered;
      if(o.background){const ctx=canvas.getContext('2d');ctx.save();ctx.globalCompositeOperation='destination-over';ctx.fillStyle=o.backgroundColor;ctx.fillRect(0,0,canvas.width,canvas.height);ctx.restore();}
          file=new File([await encodeGeneratedPng(canvas)],'sitelen-pona.png',{type:'image/png'});
        }else{
          const result=await tpBuildAudio(source,o,renderer,config,shouldCancel);file=new File([result.blob],'toki-pona.wav',{type:'audio/wav'});speech=result.speech;
        }
  return {file,speech};
}
async function tpGenerate(kind,side=tpSession?.side||'front'){
  const session=tpSessions[side];tpSession=session;if(!session||!session.ready||editorAttachmentBusy)return;
  const epoch=editorAttachmentEpoch;editorAttachmentBusy=true;el.btnEditorSave.disabled=true;const revision=++session.revision;tpUpdateButtons(session,true);renderEditorAttachments();$('editorSecurityError').textContent='';
  const current=()=>tpSessions[side]===session&&epoch===editorAttachmentEpoch&&revision===session.revision;
  const wanted=kind==='both'?['png','wav']:[kind],outcomes=[];
  const showStatus=(pending='')=>{if(!current())return;const summary=outcomes.map(r=>r.label+(r.error?' failed: '+r.error:' attached')).join(' · ');tpEl(side,'tpStatus').textContent=[summary,pending].filter(Boolean).join(' · ');};
  tpEl(side,'tpStatus').textContent='Generating '+(kind==='both'?'image and audio':kind==='png'?'image':'audio')+'…';
  try{
    const source=assertRenderSource(tpEl(side,'tpSource').value);if(!source.trim())throw Error('Enter Toki Pona or renderer input.');const o=tpReadOptions(side);const generation={source,settings:o};assertTpGeneration(generation);
    await ensureNanpaMediaReady();if(!current())return;
    const controller=state.fontController,preset=requireAnkiFont(o.fontKey);
    const config=tpRendererConfig(controller,preset,o);
    await controller.ensureFamiliesLoaded(o.fontPx*o.scale,Object.values(config.fonts.roles));if(!current())return;
    const renderer=guardedRenderer(await SitelenRenderer.create(config));if(!current())return;
    for(const mediaKind of wanted){
      if(!current())return;
      const label=mediaKind==='png'?'PNG image':'WAV audio';showStatus('Generating '+label+'…');
      try{
        const {file,speech}=await tpCreateMedia(source,o,renderer,config,mediaKind,()=>!current());
        if(!current())return;
        const target=session.targets[mediaKind];const replacing=editorAttachments.includes(target)?target:null;
        const {next,added}=await prepareEditorAttachments(session.side,[file],mediaKind==='png'?'image':'audio',replacing,generation);
        if(!current())return;
        if(source!==tpEl(side,'tpSource').value||JSON.stringify(o)!==JSON.stringify(tpReadOptions(side))){tpInvalidatePreview(side);return;}
        editorAttachments=next;session.targets[mediaKind]=added[0];
        if(session.replacing===replacing&&replacing)session.replacing=null;
        if(replacing)session.speech.delete(replacing);if(speech)session.speech.set(added[0],speech);
        renderEditorAttachments();outcomes.push({label});showStatus();
        if(matchMedia('(max-width:900px)').matches&&outcomes.filter(r=>!r.error).length===1)$(side+'AttachmentList').children[editorAttachments.filter(a=>a.side===side).indexOf(added[0])]?.scrollIntoView({block:'nearest'});
      }catch(e){if(!current())return;outcomes.push({label,error:e.message||String(e)});showStatus();}
    }
    if(!current())return;
    const summary=outcomes.map(r=>r.label+(r.error?' failed: '+r.error:' attached')).join(' · ');
    const success=outcomes.filter(r=>!r.error).length;
    tpEl(side,'tpStatus').textContent=success?'Media attached'+(success<wanted.length?' (partial)':'')+'. '+summary+'. Remove anything you do not want before saving.':'Generation failed: '+summary+'. Existing attachments are unchanged.';
    if(success)try{localStorage.setItem(TP_PREF_KEY,JSON.stringify(o));}catch{}
  }catch(e){if(current())tpEl(side,'tpStatus').textContent='Generation failed: '+e.message;}
  finally{if(epoch===editorAttachmentEpoch){editorAttachmentBusy=false;el.btnEditorSave.disabled=false;if(tpSessions[side]===session)tpUpdateButtons(session);renderEditorAttachments();}}
}
// Layout-preserving library editor uses the same controls and media renderer.
// This adapter owns no note state; the caller attaches validated files to its draft.
export function validateLibraryTpSource(source){return assertRenderSource(source);}
export function mountLibraryTpGenerator(host,side,{source='',settings=null,showLatin=false,copyText,onGenerate,onCancelReplace}={}){
  const key='library_'+side, panel=$('tpGenerator').cloneNode(true);
  for(const node of [panel,...panel.querySelectorAll('[id]')])node.id=key+'_'+node.id;
  for(const label of panel.querySelectorAll('label[for]'))label.htmlFor=key+'_'+label.htmlFor;
  panel.setAttribute('aria-label',(side.startsWith('front')?'Front':'Back')+' Latin Toki Pona');
  host.append(panel);const e=id=>tpEl(key,id),input=e('tpSource'),status=e('tpStatus');
  status.textContent='';input.maxLength=TP_BLOCK_SOURCE_LIMIT;input.value=typeof source==='string'?source:'';e('tpShowLatin').checked=showLatin===true;e('tpCancelReplace').hidden=true;
  let opts;try{opts=settings?validateTpSettings(settings):tpPrefs();}catch{opts=tpPrefs();}
  tpWriteOptions(opts,key);tpFilterWords(key);for(const d of panel.querySelectorAll('details'))d.open=false;
  const read=()=>({source:assertTpBlockSource(input.value),settings:tpReadOptions(key),showLatin:e('tpShowLatin').checked});
  const changed=()=>{status.textContent='Source or options changed. Existing media is kept until you generate again.';};
  let busy=false;const generate=async kind=>{if(busy)return;busy=true;try{await onGenerate(kind,read(),status);}catch(err){status.textContent='Generation failed: '+err.message;}finally{busy=false;}};
  e('frontTpGenerate').onclick=()=>void generate('both');e('tpPreviewPng').onclick=()=>void generate('png');e('tpPreviewWav').onclick=()=>void generate('wav');
  e('tpUseSideText').onclick=()=>{const text=copyText();if(text.length>TP_BLOCK_SOURCE_LIMIT){status.textContent='Main text exceeds the editable Toki Pona block limit.';return;}input.value=text;changed();};
  e('tpReset').onclick=()=>{tpWriteOptions({...TP_DEFAULTS},key);changed();};
  e('tpWordSearch').oninput=()=>tpFilterWords(key);e('tpInsertWord').onclick=()=>{if(e('tpWordList').value)tpInsert(e('tpWordList').value,key);};
  for(const b of panel.querySelectorAll('[data-tp-fraction]'))b.onclick=()=>{if(input.value.length-(input.selectionEnd-input.selectionStart)+b.dataset.tpFraction.length>input.maxLength)return;input.setRangeText(b.dataset.tpFraction,input.selectionStart,input.selectionEnd,'end');changed();input.focus();};
  for(const b of panel.querySelectorAll('[data-tp-syntax]'))b.onclick=()=>tpInsert(b.dataset.tpSyntax,key);
  e('tpOpt_fontKey').onchange=()=>{tpRefreshLiteralChoices(e('tpOpt_fontKey').value,e('tpOpt_literalFont').value,key);changed();};
  e('tpOpt_audioPace').onchange=()=>tpRefreshAudioPace(key);
  panel.addEventListener('input',event=>{if(event.target===input||event.target.id.includes('tpOpt_'))changed();});
  e('tpRenderOptions').addEventListener('toggle',async()=>{if(!e('tpRenderOptions')?.open||busy)return;try{await ensureNanpaMediaReady();await refreshAnkiFontLibrary();if(panel.isConnected&&!busy)tpWriteOptions(tpReadOptions(key),key);}catch(err){status.textContent='Cannot load site font choices: '+err.message;}});
  const replacement=(kind=null)=>{e('frontTpGenerate').disabled=!!kind;e('tpPreviewPng').disabled=kind==='wav';e('tpPreviewWav').disabled=kind==='png';e('tpCancelReplace').hidden=!kind;};e('tpCancelReplace').onclick=()=>{onCancelReplace?.();replacement();status.textContent='Replacement cancelled. Existing media unchanged.';};
  return {panel,read,replacement,restore(g,kind){input.value=g.source;tpWriteOptions(g.settings,key);replacement(kind);status.textContent='Generate the replacement or cancel replacement. Existing media is kept until validation succeeds.';input.scrollIntoView({block:'nearest'});input.focus();}};
}
export async function generateLibraryTpMedia(kind,generation,onMedia,onStatus=()=>{}){
  await builderReady;assertTpGeneration(generation);const {source,settings:o}=generation;
  if(!['both','png','wav'].includes(kind))throw Error('Invalid media type.');
  await ensureNanpaMediaReady();const controller=state.fontController,preset=requireAnkiFont(o.fontKey);
  const config=tpRendererConfig(controller,preset,o);await controller.ensureFamiliesLoaded(o.fontPx*o.scale,Object.values(config.fonts.roles));
  const renderer=guardedRenderer(await SitelenRenderer.create(config));const results=[];
  for(const k of kind==='both'?['png','wav']:[kind]){const label=k==='png'?'PNG image':'WAV audio';onStatus('Generating '+label+'…');try{const {file,speech}=await tpCreateMedia(source,o,renderer,config,k);const bytes=new Uint8Array(await file.arrayBuffer());const filename='tp_nln_user_'+await attachmentDigest(bytes)+'.'+k;const v=await validateMedia(filename,bytes);await onMedia({filename,blob:v.blob,kind:k,speech,generation:structuredClone(generation)});results.push(label+' attached');}catch(err){results.push(label+' failed: '+err.message);}onStatus(results.join(' · '));}
  if(results.some(s=>s.endsWith(' attached')))try{localStorage.setItem(TP_PREF_KEY,JSON.stringify(o));}catch{}
  return results;
}
function wireTpGenerator(){
  for(const side of ['front','back']){
    const e=id=>tpEl(side,id);
    $(side+'TpGenerate').addEventListener('click',()=>void openTpGenerator(side));
    e('tpReset').addEventListener('click',()=>{tpWriteOptions({...TP_DEFAULTS},side);tpInvalidatePreview(side);});
    e('tpCancelReplace').addEventListener('click',()=>{const session=tpSessions[side];if(!session||editorAttachmentBusy)return;session.replacing=null;session.targets={};tpUpdateButtons(session);e('tpStatus').textContent='Replacement cancelled. Existing media unchanged.';});
    e('tpUseSideText').addEventListener('click',()=>{const text=tpSideText(side);if(text.length>TP_BLOCK_SOURCE_LIMIT){e('tpStatus').textContent=`Main text exceeds ${TP_BLOCK_SOURCE_LIMIT} characters; copy a shorter selection.`;return;}e('tpSource').value=text;tpInvalidatePreview(side);});
    e('tpWordSearch').addEventListener('input',()=>tpFilterWords(side));e('tpInsertWord').addEventListener('click',()=>{if(e('tpWordList').value)tpInsert(e('tpWordList').value,side);});
    e('tpOpt_fontKey').addEventListener('change',()=>{tpRefreshLiteralChoices(e('tpOpt_fontKey').value,e('tpOpt_literalFont').value,side);tpInvalidatePreview(side);});
    e('tpOpt_audioPace').addEventListener('change',()=>tpRefreshAudioPace(side));
    e('tpRenderOptions').addEventListener('toggle',()=>{const session=tpSessions[side];if(e('tpRenderOptions').open&&session&&!editorAttachmentBusy){if(!session.ready)void tpLoadFonts(session);else void refreshAnkiFontLibrary().catch(error=>console.warn(error));}});
    for(const b of e('tpGenerator').querySelectorAll('[data-tp-fraction]'))b.addEventListener('click',()=>{const input=e('tpSource');if(input.value.length-(input.selectionEnd-input.selectionStart)>=TP_BLOCK_SOURCE_LIMIT)return;input.setRangeText(b.dataset.tpFraction,input.selectionStart,input.selectionEnd,'end');input.dispatchEvent(new Event('input'));input.focus();});
    for(const b of e('tpGenerator').querySelectorAll('[data-tp-syntax]'))b.addEventListener('click',()=>tpInsert(b.dataset.tpSyntax,side));
    for(const id of ['tpSource',...Object.keys(TP_DEFAULTS).map(k=>'tpOpt_'+k)])e(id).addEventListener('input',()=>tpInvalidatePreview(side));
    for(const [id,kind] of [['tpPreviewPng','png'],['tpPreviewWav','wav']])e(id).addEventListener('click',()=>void openTpGenerator(side,null,kind));
  }
}

function openEditor(noteId = null) {
  $("editorSecurityError").textContent="";
  state.editingNoteId = noteId;
  const note = noteId ? state.project.notes.find(item => item.id === noteId) : normalizeNote({});
  editorAttachmentEpoch++;editorAttachmentBusy=false;el.btnEditorSave.disabled=false;editorExternalRefs=structuredClone(note?.externalRefs||[]);editorAttachments=attachmentList(note||{}).map(a=>({...a}));tpInitEditor(note||{});renderEditorAttachments();
  $('editForwardCard').checked=note?.forwardCard!==false;$('editReverseCard').checked=note?.reverseCard===true;
  const lessonPanel=$('editLessonMedia'),lessonList=$('editLessonMediaList');lessonPanel.hidden=!note?.lessonType;lessonList.replaceChildren();
  for(const a of note?.lessonMedia||[]){const row=document.createElement('label'),input=document.createElement('input');row.textContent=`${a.side} · ${a.kind==='png'?'sitelen pona':'audio'} · ${a.slot} `;input.value=a.source;input.dataset.lessonMedia=JSON.stringify(a);row.append(input);lessonList.append(row);}
  $("editSource").value = note?.source || "";
  $('editKind').value = noteId?(note?.kind==='visual'?'visual':note?.source?'numeric':'general'):(isNanpaProject()?'numeric':'general');
  $("editKind").closest(".field").hidden=!isNanpaProject();
  $('editNanpaFormat').checked=note?.nanpaFormat!==false;
  $('editPrompt').value = note?.prompt || '';
  $('editAnswer').value = note?.answer || '';
  $('editPromptFormat').value=note?.promptFormat||'plain';$('editAnswerFormat').value=note?.answerFormat||'plain';
  for(const id of ['editPrompt','editAnswer']){const field=$(id);if(hasSitelen(field.value))void ensureCardFont();field.oninput=()=>{if(hasSitelen(field.value))void ensureCardFont();};}
  $('editAnswerValue').value = note?.answerValue || '';
  for(const opt of $('editAllowedTypes').options) opt.selected=!!note?.allowedCardTypes?.includes(opt.value);
  $("editCategory").value = note?.category || "Uncategorised";
  $("editExtra").value = note?.extra || "";
  $("editProper").value = note?.properNameRelaxed || "";
  $("editContext").value = note?.context || "";
  $("editTags").value = note?.tags || "";
  state.editorCardTextOverrides = normalizeCardTextOverrides(note?.cardTextOverrides);
  populateEditorCardTypes();
  renderEditorKind();
  el.editorOverlay.classList.add("open");
  // Do not open the on-screen keyboard before the learner chooses a field.
  el.editorOverlay.querySelector(".modalBody").scrollTop = 0;
  if (!matchMedia("(pointer:coarse)").matches) $($("editKind").value==="general"?"editPrompt":"editSource").focus({preventScroll:true});
}

function closeEditor() {
  closeTpGenerator();
  editorAttachmentEpoch++;editorAttachmentBusy=false;el.btnEditorSave.disabled=false;clearEditorAttachmentUrls();editorAttachments=[];editorExternalRefs=[];
  el.editorOverlay.classList.remove("open");
  state.editingNoteId = null;
  state.editorCardTextOverrides = {};
  state.editorCardType = "";
}

async function saveEditor() {
  const epoch=editorAttachmentEpoch;
  try {
  if(state.exportRunning||editorAttachmentBusy)return;
  if(epoch!==editorAttachmentEpoch||!el.editorOverlay.classList.contains('open'))return;
  saveCurrentEditorCardText();
  const existing = state.editingNoteId
    ? state.project.notes.find(item => item.id === state.editingNoteId)
    : normalizeNote({});
  const general=$("editKind").value==="general";
  const patch = normalizeNote({
    ...existing,
    source: general?"":$("editSource").value,
    category: $("editCategory").value,
    cardTextOverrides: state.editorCardTextOverrides,
    kind: $('editKind').value,
    nanpaFormat: existing.lessonType?false:$('editNanpaFormat').checked,
    ...(existing.lessonType?{lessonMedia:[...$('editLessonMediaList').querySelectorAll('input')].filter(e=>e.value.trim()).map(e=>({...JSON.parse(e.dataset.lessonMedia),source:e.value.trim()}))}:{}),
    prompt: $('editPrompt').value,
    answer: $('editAnswer').value,
    promptFormat:general?$('editPromptFormat').value:'plain',answerFormat:general?$('editAnswerFormat').value:'plain',
    answerValue: $('editAnswerValue').value,
    allowedCardTypes: [...$('editAllowedTypes').selectedOptions].map(o=>o.value),
    extra: $("editExtra").value,
    properNameRelaxed: $("editProper").value,
    context: $("editContext").value,
    tags: $("editTags").value,
    attachments:editorAttachments,externalRefs:editorExternalRefs,
    latinFront:tpEl('front','tpSource').value,
    latinBack:tpEl('back','tpSource').value,
    showLatinFront:tpEl('front','tpShowLatin').checked,
    showLatinBack:tpEl('back','tpShowLatin').checked,
    reverseCard:general&&$('editReverseCard').checked,
    forwardCard:!general||$('editForwardCard').checked,
  });
  assertNoteShape(patch);
  if(general&&(!sideHasContent(patch,"front")||!sideHasContent(patch,"back")))throw new Error("Enter both a question and an answer (text or media).");
  if(general&&patch.forwardCard===false&&!patch.reverseCard)throw Error("Select at least one card direction.");
  if(!state.editingNoteId&&state.project.notes.length>=PROJECT_LIMITS.notes)throw new Error(`A project may contain at most ${PROJECT_LIMITS.notes} notes.`);
  const candidate={...state.project,notes:state.editingNoteId?state.project.notes.map(n=>n.id===state.editingNoteId?patch:n):[...state.project.notes,patch]};
  assertProjectSize(candidate);
  // Validate the final card markup and exact attachment bytes before the editor
  // closes or the saved note changes. Keep validation errors actionable.
  if(general||attachmentList(patch).length){
    patch.validation=validationForNote(patch);
    if(!patch.validation.ok)throw Error(patch.validation.errors.join(' '));
    const cards=buildCardDefinitionsForNote(patch,{filenames:mediaFilenamesForNote(patch)});
    if(!cards.length)throw Error('No applicable card direction.');
    for(const card of cards){parseGeneratedCardHtml(card.front);parseGeneratedCardHtml(card.back);}
  }
  let validatedMedia=new Map();
  if(attachmentList(patch).length){
    editorAttachmentBusy=true;el.btnEditorSave.disabled=true;$('editorSecurityError').textContent='Checking saved card media…';
    validatedMedia=await validateProjectAttachments(candidate,{retainNames:new Set(attachmentList(patch).map(a=>a.filename))});
    if(epoch!==editorAttachmentEpoch)return;
  }

  if (state.editingNoteId) {
    const index = state.project.notes.findIndex(item => item.id === state.editingNoteId);
    if (index >= 0) {
      state.project.notes[index] = { ...patch, id: state.editingNoteId, updatedAt: nowIso() };
      state.selectedNoteId = state.editingNoteId;
    }
  } else {
    state.project.notes.push(patch);
    state.selectedNoteId = patch.id;
  }
  state.mediaCache.clear();
  for(const [name,blob] of validatedMedia)state.mediaCache.set(name,blob);
  closeEditor();
  validateAllNotes();
  if (state.selectedNoteId) showBuilderPreview(state.selectedNoteId);
  }catch(error){if(epoch===editorAttachmentEpoch){$("editorSecurityError").textContent=error.message;setStatus(`Note not saved: ${error.message}`);}}
  finally{if(epoch===editorAttachmentEpoch){editorAttachmentBusy=false;el.btnEditorSave.disabled=false;renderEditorAttachments();}}
}

function parseCsv(text) {
  const input = String(text ?? "").replace(/^\uFEFF/, "");
  if(input.length>PROJECT_LIMITS.fileBytes||new TextEncoder().encode(input).length>PROJECT_LIMITS.fileBytes)throw new Error("CSV exceeds 8 MiB.");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if(field.length>PROJECT_LIMITS.text||row.length>=PROJECT_LIMITS.csvColumns||rows.length>PROJECT_LIMITS.notes)throw new Error("CSV exceeds field, column or note limits.");
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if(quoted)throw new Error("CSV contains an unterminated quoted field.");
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows.filter(values => values.some(value => String(value).trim() !== ""));
}

function canonicalHeader(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function notesFromCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const known = new Set([
    "prompt", "answer", "front", "back", "question", "extra", "category", "decimal", "source", "number", "input",
    "propernamerelaxed", "strictrecognition", "fullcartouchewords", "abbreviatedcartouchewords",
    "hashabbreviation", "tags", "context", "kind", "answervalue", "nanpaformat",
  ]);
  const firstCanonical = rows[0].map(canonicalHeader);
  const hasHeader = firstCanonical.some(value => known.has(value));
  const headers = hasHeader ? firstCanonical : ["prompt", "answer"];
  if(hasHeader&&headers.some(h=>FORBIDDEN_KEYS.has(h)||h==="proto"))throw new Error("CSV contains a prohibited column name.");
  if(hasHeader&&new Set(headers.filter(h=>known.has(h))).size!==headers.filter(h=>known.has(h)).length)throw new Error("CSV contains duplicate recognised column names.");
  const dataRows = hasHeader ? rows.slice(1) : rows;

  return dataRows.map(values => {
    const record = Object.create(null);
    headers.forEach((header, index) => { if(known.has(header))record[header] = values[index] ?? ""; });
    const note = normalizeNote({
      source: record.decimal || record.source || record.number || record.input || "",
      kind: record.kind, answerValue: record.answervalue, nanpaFormat: !/^(false|0|no)$/i.test(record.nanpaformat || ""),
      prompt: record.prompt || record.front || record.question || "",
      answer: record.answer || record.back || "",
      extra: record.extra || "",
      category: record.category || "Uncategorised",
      properNameRelaxed: record.propernamerelaxed || "",
      strictRecognition: record.strictrecognition || "",
      fullCartoucheWords: record.fullcartouchewords || "",
      abbreviatedCartoucheWords: record.abbreviatedcartouchewords || "",
      hashAbbreviation: record.hashabbreviation || "",
      tags: record.tags || "",
      context: record.context || "",
    });
    assertNoteShape(note);return note;
  });
}

function importCsvText(text, { replace = false } = {}) {
  if(state.exportRunning)throw new Error("Wait until export completes.");
  const notes = notesFromCsv(text);
  const combined=replace?notes:[...state.project.notes,...notes];
  assertNoteCollection(combined);assertProjectSize({...state.project,notes:combined});
  if (!notes.length) throw new Error("The CSV did not contain any notes.");
  if (replace) state.project.notes = notes;
  else state.project.notes.push(...notes);
  if(usesNanpaNotes(notes))state.project.projectMode="nanpa";
  state.mediaCache.clear();
  state.selectedNoteId = notes[0]?.id || null;
  validateAllNotes();
  setStatus(`Imported ${notes.length} note${notes.length === 1 ? "" : "s"}.`);
  if (state.selectedNoteId) void selectNote(state.selectedNoteId);
}

function buildBaseRendererConfig({ abbreviated = false, nasinNanpaPona = false, fontPx = null, nanpaFormat = true } = {}) {
  const settings = state.project.settings;
  const preset = requireAnkiFont(settings.fontKey);
  const effectiveFontPx = fontPx == null ? settings.fontPx : clampNumber(fontPx, 8, 512, settings.fontPx);
  const baseConfig = {
    layout: {
      fontPx: effectiveFontPx,
      align: "center",
      spacingPreset: "default",
      paddingPx: 18,
    },
    paint: {
      fillStyle: settings.foreground,
      halo: { enabled: false, color: "#FFFFFF", widthPx: 0 },
      unknownText: { style: "outline-box", colorMode: "auto", lineWidthPx: 1.5, paddingPx: 2, dash: false },
    },
    parser: {
      ...EXTENDED_PARSER,
      nanpaColonRendering: nanpaFormat,
      mode: preset.parserMode,
      literalStyle: "double-quote",
      extensionStyle: "ssk",
      cartoucheStyle: "ssk",
      numericMode: "compat",
      mixedStyle: "short",
      showUnknownText: true,
      abbreviateNumericCartouches: abbreviated,
      preserveNumericCartoucheBreaksInAbbreviation: abbreviated && settings.showSpacers,
      relaxedNanpaLinjanParsing: true,
      relaxedNanpaLinjanRendering: true,
      nasinNanpaPona: !!nasinNanpaPona,
    },
    fonts: {
      roles: state.fontController.buildFontRoles({ preset }),
      settings: preset.settings || {},
    },
  };
  return state.fontController.buildRendererConfig({ preset, baseConfig });
}

// A second independent barrier: inspect the renderer's actual parsed AST,
// including syntax aliases and the audio planner's prepared input, before any
// renderer path is allowed to load image data. This leaves the common renderer
// unchanged and confines this restriction to the Anki builder.
const SAFE_AST_SEGMENTS=new Set(['text','quote','bracket','mixedCartouche','literalNumber','nativeAsciiQuotedCartouche']);
function assertSafeRendererAst(ast) {
  if(ast?.type!=='document'||!Array.isArray(ast.lines))throw new Error('Unsupported renderer input structure.');
  for(const line of ast.lines){
    if(!Array.isArray(line.children))throw new Error('Unsupported renderer line.');
    for(const segment of line.children)if(!SAFE_AST_SEGMENTS.has(segment?.kind))throw new Error('Unsupported renderer instruction in Anki card source. Image loading is prohibited.');
  }
  return ast;
}
function guardedRenderer(renderer) {
  const checkedParse=async opts=>{
    const source=assertString(opts.input??'','Prepared renderer input',TP_BLOCK_SOURCE_LIMIT);
    if(IMAGE_DIRECTIVE.test(source))throw new Error('Image-loading instructions are not supported in Anki note sources.');
    const parsed=await renderer.parseInput(opts);assertSafeRendererAst(parsed.ast);return parsed;
  };
  return Object.freeze({
    parseInput:checkedParse,
    async buildRenderPlan(opts={}){
      const ast=opts.ast?assertSafeRendererAst(opts.ast):(await checkedParse({input:opts.input,parser:opts.parser})).ast;
      return renderer.buildRenderPlan({...opts,ast});
    },
    async renderTextToNewCanvas(opts={}){
      await checkedParse({input:opts.input,parser:opts.parser});
      return renderer.renderTextToNewCanvas(opts);
    },
    renderRunToNewCanvas:opts=>renderer.renderRunToNewCanvas(opts),
  });
}

async function getRenderer(options = {}) {
  const config = buildBaseRendererConfig(options);
  const signature = JSON.stringify(config);
  if (!state.rendererBySignature.has(signature)) {
    await state.fontController.ensureFamiliesLoaded(config.layout.fontPx,Object.values(config.fonts.roles));
    state.rendererBySignature.set(signature, guardedRenderer(await SitelenRenderer.create(config)));
  }
  return { renderer: state.rendererBySignature.get(signature), config };
}

function findNumericCartoucheRun(plan) {
  const runs = (plan?.lines || []).flatMap(line => line.runs || []);
  return runs.find(run => run.isMixedCartouche === true && run.isNumericCartouche === true)
    || runs.find(run => run.kind === "cartouche" && ["number", "date", "time"].includes(run.fontRole))
    || runs.find(run => run.kind === "cartouche" && run.fontFamily === DEFAULT_NUMBER_FAMILY)
    || runs.find(run => run.kind === "cartouche" && run.isNumericCartouche)
    || null;
}

async function renderNumericCartoucheBlob(source, { abbreviated, nanpaFormat = true }) {
  assertRenderSource(source);
  const { renderer, config } = await getRenderer({ abbreviated, nasinNanpaPona: false, nanpaFormat });
  // The media path always forces nasin nanpa pona conversion off.
  config.parser.nasinNanpaPona = false;
  const plan = await renderer.buildRenderPlan({ input: source, ...config });
  const run = findNumericCartoucheRun(plan);
  if (!run) throw new Error(`No numeric cartouche was produced for “${source}”.`);
  const visibleRuns = (plan.lines || []).flatMap(line=>line.runs||[]).filter(r=>r.kind !== 'space');
  if (visibleRuns.length > 1 || run.sourceText !== source && (parseRelaxedNumber(source,nanpaFormat)?.isLiteralHead || parseRelaxedNumber(source,nanpaFormat)?.isLiteralTail)) {
    const rendered = await renderWholeExpression(renderer,config,source);
    return encodeGeneratedPng(rendered.canvas || rendered);
  }
  const canvas = await renderer.renderRunToNewCanvas({
    run,
    supersampleScale: state.project.settings.renderScale,
    downsample: false,
  });
  return await encodeGeneratedPng(canvas);
}

async function renderWholeExpression(renderer,config,source) {
  assertRenderSource(source);
  const scale=state.project.settings.renderScale;
  const layout={...config.layout,fontPx:config.layout.fontPx*scale,paddingPx:config.layout.paddingPx*scale};
  return renderer.renderTextToNewCanvas({input:source,...config,layout});
}
async function renderVisualBlob(source,nanpaFormat=true) {
  assertRenderSource(source);
  const {renderer,config} = await getRenderer({abbreviated:false,nanpaFormat});
  const rendered=await renderWholeExpression(renderer,config,source);
  return encodeGeneratedPng(rendered.canvas||rendered);
}
async function nasinNanpaPonaEquivalent(source) {
  assertRenderSource(source);
  if (!state.project.settings.includeNasinNanpaPonaEquivalent) return "";
  const { renderer, config } = await getRenderer({ abbreviated: false, nasinNanpaPona: true });
  const plan = await renderer.buildRenderPlan({ input: source, ...config });
  const words = (plan?.lines || [])
    .flatMap(line => line.runs || [])
    .filter(run => run.sourceTransform === "nasinNanpaPona" && run.audioText)
    .map(run => String(run.audioText).trim())
    .filter(Boolean);
  return words.join(" ");
}

async function getVoice() {
  if (!state.voice) {
    state.voice = await createTokiPonaVoice({
      manifest: REFERENCE_AUDIO_MANIFEST,
      audioBaseUrl: new URL("../audio/", import.meta.url).href,
    });
  }
  return state.voice;
}

async function renderAudioBlob(source,nanpaFormat=true) {
  assertRenderSource(source);
  const { renderer, config } = await getRenderer({ abbreviated: false, nasinNanpaPona: false, nanpaFormat });
  config.parser.nasinNanpaPona = false;
  const audioPlan = await buildSitelenAudioPlan({
    rawText: source,
    pageMap: state.pageMap,
    renderer,
    rendererConfig: config,
    CartoucheApi,
    NanpaParser,
    ...EXTENDED_PARSER,
    nanpaColonRendering: nanpaFormat,
    nanpaLinjanMode: "uniform",
    mixedStyle: "short",
    relaxedNanpaLinjanParsing: true,
    relaxedNanpaLinjanRendering: true,
    normalizeNonDrawableSourceTokens: true,
  });
  const speech = (audioPlan.speechLines || []).join(". ").trim();
  if (!speech) throw new Error(`No speech text was produced for “${source}”.`);
  const voice = await getVoice();
  const options = {alreadyPreprocessed:true,synthesis_mode:'reference_audio',speed:state.project.settings.audioSpeed,sample_rate:48000,...EXTENDED_PARSER,nanpaColonRendering:nanpaFormat};
  if(Array.isArray(audioPlan.literalSpeechSegments)) {
    const result=await playSitelenAudioPlan({audioPlan,voice,renderOptions:options,playSamples:false});
    if(!result.samples?.length) throw new Error(`No audio samples for ${source}`);
    return new Blob([wavBytesFromSamples(result.samples,result.sampleRate)],{type:'audio/wav'});
  }
  const result=await voice.render(speech,options);
  if(!result.samples?.length) throw new Error(`No audio samples for ${source}`);
  if(result.warnings?.some(w=>/skipped|missing nanpa unit|missing syllable unit.*fallback/i.test(w.message))) throw new Error(`Incomplete pronunciation for ${source}: ${result.warnings.map(w=>w.message).join('; ')}`);
  return new Blob([result.wavBytes],{type:'audio/wav'});
}

function noteStableBase(note) {
  return fnv1a(JSON.stringify({
    source: note.source,
    ...(note.kind === "visual" ? {kind:note.kind} : {}),
    prompt: note.prompt,
    category: note.category,
    properName: note.properNameRelaxed,
  }));
}

function nasinNanpaPonaFilenameForNote(note, equivalent) {
  const settings = state.project.settings;
  const base = noteStableBase(note);
  const signature = fnv1a(JSON.stringify({
    equivalent,
    font: settings.fontKey, revision: Object.hasOwn(fontPresets,settings.fontKey)?fontPresets[settings.fontKey].rev:undefined,
    fontPx: Math.max(8, Math.round(settings.fontPx * settings.nnpFontScale)),
    nnpFontScale: settings.nnpFontScale,
    scale: settings.renderScale,
    foreground: settings.foreground,
    mediaType: "nasinNanpaPonaSitelenPona",
  })).slice(0, 6);
  return `${MEDIA_PREFIX}${base}_${signature}_nnp.png`;
}

async function generateNasinNanpaPonaMedia(note) {
  if (!state.project.settings.includeNasinNanpaPonaEquivalent || !note?.source) {
    return { equivalent: "", filename: "", blob: null };
  }
  const equivalent = await nasinNanpaPonaEquivalent(note.source);
  if (!equivalent) return { equivalent: "", filename: "", blob: null };
  const filename = nasinNanpaPonaFilenameForNote(note, equivalent);
  if (!state.mediaCache.has(filename)) {
    state.mediaCache.set(filename, await renderNasinNanpaPonaBlob(equivalent));
  }
  return { equivalent, filename, blob: state.mediaCache.get(filename) };
}

function effectiveCardTypes(note) {
  const types = {...state.project.settings.cardTypes};
  if(note.allowedCardTypes?.length) for(const [type,def] of Object.entries(CARD_TYPE_DEFINITIONS)) if(!note.allowedCardTypes.includes(type)) types[def.settingKey]=false;
  return types;
}
// Only ordinary words and initial-letter proper-name cartouches enter this renderer.
const LESSON_INITIALS={a:'awen',e:'esun',i:'ijo',j:'jan',k:'kasi',l:'lipu',m:'meli',n:'nimi',o:'ona',p:'pali',s:'soweli',t:'toki',u:'uta',w:'waso'};
function ordinaryLessonInput(source,size){
  if(!ordinarySource(source))throw Error('Only ordinary Toki Pona text is supported in lesson media.');
  const lines=[];let line=[],count=0;
  for(let token of source.trim().split(/\s+/)){const match=token.match(/^([A-Z][a-z]+)([.,!?;:]?)$/);let units=1;if(match){const initials=[...match[1].toLowerCase()].map(c=>LESSON_INITIALS[c]);if(initials.some(x=>!x))throw Error('Invalid proper-name letter.');units=initials.length;token='['+initials.join(' ')+']'+match[2];}
    if(size===32&&line.length&&count+units>8){lines.push(line.join(' '));line=[];count=0;}line.push(token);count+=units;}
  if(line.length)lines.push(line.join(' '));return lines.join('\n');
}
async function renderOrdinaryLessonImage(source,size){
  await ensureNanpaMediaReady();const controller=state.fontController,preset=requireAnkiFont(state.project.settings.fontKey);
  const config=tpRendererConfig(controller,preset,{...TP_DEFAULTS,fontPx:size,scale:1,align:'center',nanpa:false,abbreviated:false,spacers:false,nnp:false,parseHeads:false,hex:false,binary:false,teTo:false});
  Object.assign(config.parser,{enableTemporalNumericHeads:false,enableLiteralNumericHeads:false,nanpaColonParsing:false,nanpaColonRendering:false,nasinNanpaPona:false});
  const signature='ordinary:'+JSON.stringify(config);if(!state.rendererBySignature.has(signature)){await controller.ensureFamiliesLoaded(size,Object.values(config.fonts.roles));state.rendererBySignature.set(signature,guardedRenderer(await SitelenRenderer.create(config)));}
  const renderer=state.rendererBySignature.get(signature),input=ordinaryLessonInput(source,size),plan=await renderer.buildRenderPlan({input,...config});
  const runs=plan.lines.flatMap(l=>l.runs||[]);
  if(runs.some(r=>r.isNumericCartouche||r._element?.isNumericCartouche||['number','date','time'].includes(r.fontRole)||r.sourceTransform==='nasinNanpaPona'))throw Error('Unexpected numeric conversion in ordinary Toki Pona lesson.');
  if(runs.some(r=>r.isUnrecognized))throw Error('Unrecognised lesson glyph: '+runs.filter(r=>r.isUnrecognized).map(r=>r.sourceText||r.encodedText).join(', '));
  if(plan.diagnostics?.length)throw Error('Selected font cannot represent lesson text: '+plan.diagnostics.map(d=>d.code).join(', '));
  if(!plan.lines?.some(l=>l.runs?.some(r=>r.kind!=='space')))throw Error('No visible lesson glyphs.');
  const rendered=await renderer.renderTextToNewCanvas({input,...config}),canvas=rendered.canvas||rendered,ctx=canvas.getContext('2d');ctx.save();ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.restore();return encodeGeneratedPng(canvas);
}
async function renderOrdinaryLessonAudio(source){
  if(!ordinarySource(source)||/[<>^]/.test(source))throw Error('Invalid spoken lesson text.');
  const r=await (await getVoice()).render(source.toLowerCase(),{alreadyPreprocessed:true,synthesis_mode:'reference_audio',numericTypedHeadSyllableAudio:false,speed:1});
  if(!r.samples?.length||r.conversions?.length||r.warnings?.some(w=>/skipped|missing|fallback/i.test(w.message||'')&&!/using .*\+n composite/.test(w.message||'')))throw Error('Incomplete pronunciation: '+(r.warnings||[]).map(w=>w.message).join('; '));
  // Speech-only curriculum audio uses 24 kHz mono PCM to keep portable decks compact.
  const ratio=r.sampleRate/24000,n=Math.floor(r.samples.length/ratio),samples=new Float32Array(n);
  for(let i=0;i<n;i++){const start=Math.floor(i*ratio),end=Math.max(start+1,Math.floor((i+1)*ratio));let sum=0;for(let j=start;j<end;j++)sum+=r.samples[j]||0;samples[i]=sum/(end-start);}
  return new Blob([wavBytesFromSamples(samples,24000)],{type:'audio/wav'});
}
function lessonMediaNames(note){return Object.fromEntries(note.lessonMedia.map((a,i)=>{const signature=JSON.stringify([a.kind,a.source,a.size,a.kind==='png'?state.project.settings.fontKey:'voice-reference-24k','v1',...(a.kind==='png'&&fontPresets[state.project.settings.fontKey]?.__ankiIsolated?[fontPresets[state.project.settings.fontKey].rev]:[])]);return ['lesson'+i,`tp_lang_${fnv1a(signature)}_${fnv1a([...signature].reverse().join(''))}.${a.kind}`];}));}
async function generateLessonMedia(note,previewOnly){
  if(note.lessonMedia.some(a=>a.kind==='png'))await ensureNanpaMediaReady();
  const filenames=lessonMediaNames(note),errors=[];
  for(const [i,a] of note.lessonMedia.entries()){if(state.cancelRequested&&!previewOnly)throw Error('Generation cancelled.');const key='lesson'+i,name=filenames[key];try{if(!state.mediaCache.has(name))state.mediaCache.set(name,await (a.kind==='png'?renderOrdinaryLessonImage(a.source,a.size):renderOrdinaryLessonAudio(a.source)));}catch(e){const message=`${a.kind} for “${a.source}”: ${e.message}`;if(!previewOnly)throw Error(message);errors.push(message);delete filenames[key];}}
  return {filenames,errors};
}
function lessonMediaHtml(note,names,side,slot){return note.lessonMedia.map((a,i)=>{const name=names['lesson'+i];if(!name||a.side!==side||a.slot!==slot)return '';return a.kind==='png'?`<div><img src="${escapeHtml(name)}" alt="Sitelen pona"></div>`:`<div>[sound:${escapeHtml(name)}]</div>`;}).join('');}
function mediaFilenamesForNote(note) {
  if(note.lessonType&&note.validation?.ok)return lessonMediaNames(note);
  if (!note.source || !note.validation?.ok) return {};
  const settings = state.project.settings;
  const base = noteStableBase(note);
  const imageSignature = fnv1a(JSON.stringify({
    font: settings.fontKey, revision: Object.hasOwn(fontPresets,settings.fontKey)?fontPresets[settings.fontKey].rev:undefined,
    fontPx: settings.fontPx,
    scale: settings.renderScale,
    foreground: settings.foreground,
    relaxed: true, nanpaFormat: note.nanpaFormat===true, rendererRevision:"317",
  })).slice(0, 6);
  const audioSignature = fnv1a(JSON.stringify({ speed: settings.audioSpeed, voice: "reference_audio", relaxed: true, nanpaFormat:note.nanpaFormat===true, rendererRevision:"317" })).slice(0, 6);
  const types=effectiveCardTypes(note);
  if(note.kind === "visual") return {abbreviated:`${MEDIA_PREFIX}${base}_${imageSignature}_visual.png`};
  return {
    abbreviated: Object.values(types).some(Boolean)
      ? `${MEDIA_PREFIX}${base}_${imageSignature}_abbr${settings.showSpacers ? "_spacer" : ""}.png`
      : "",
    full: (types.fullToNumber || types.numberToFull)
      ? `${MEDIA_PREFIX}${base}_${imageSignature}_full.png`
      : "",
    audio: (types.audioToNumber || types.numberToAudio)
      ? `${MEDIA_PREFIX}${base}_${audioSignature}_audio_normal.wav`
      : "",
  };
}

async function generateNoteMedia(note, { previewOnly = false } = {}) {
  if(note.lessonType&&note.validation?.ok)return generateLessonMedia(note,previewOnly);
  if (!note.validation?.ok || !note.source) return {};
  await ensureNanpaMediaReady();
  const filenames = mediaFilenamesForNote(note);
  const result = { filenames, errors: [] };
  const attempt = async (label, filename, generator, blobKey) => {
    if (!filename) return;
    try {
      if (!state.mediaCache.has(filename)) state.mediaCache.set(filename, await generator());
      result[blobKey] = state.mediaCache.get(filename);
    } catch (error) {
      if (!previewOnly) throw error;
      result.errors.push(`${label}: ${error.message}`);
      const key = blobKey === "abbreviatedBlob" ? "abbreviated" : blobKey === "fullBlob" ? "full" : blobKey === "audioBlob" ? "audio" : "";
      if (key) result.filenames[key] = "";
    }
  };
  if(note.kind === 'visual') {
    await attempt('visual source',filenames.abbreviated,()=>renderVisualBlob(note.source,note.nanpaFormat),'abbreviatedBlob');
    return result;
  }
  await attempt("abbreviated cartouche", filenames.abbreviated, () => renderNumericCartoucheBlob(note.source, { abbreviated: true, nanpaFormat: note.nanpaFormat }), "abbreviatedBlob");
  await attempt("full cartouche", filenames.full, () => renderNumericCartoucheBlob(note.source, { abbreviated: false, nanpaFormat: note.nanpaFormat }), "fullBlob");
  await attempt("audio", filenames.audio, () => renderAudioBlob(note.source,note.nanpaFormat), "audioBlob");
  if (state.project.settings.includeNasinNanpaPonaEquivalent) {
    try {
      const nnpMedia = await generateNasinNanpaPonaMedia(note);
      result.nasinNanpaPona = nnpMedia.equivalent;
      if (nnpMedia.filename) {
        result.filenames.nasinNanpaPona = nnpMedia.filename;
        result.nasinNanpaPonaBlob = nnpMedia.blob;
      }
    } catch (error) {
      if (!previewOnly) throw error;
      result.errors.push(`nasin nanpa pona: ${error.message}`);
    }
  }
  if (!previewOnly) note.nasinNanpaPonaEquivalent = result.nasinNanpaPona || "";
  return result;
}

function nasinNanpaPonaAnswerHtml(media) {
  const filename = media?.filenames?.nasinNanpaPona || "";
  return filename
    ? `<div class="nnp"><strong>nasin nanpa pona:</strong><div><img src="${escapeHtml(filename)}" alt="nasin nanpa pona sitelen pona equivalent"></div></div>`
    : "";
}

function cardTextOverride(note, type) {
  return normalizeCardTextOverrides(note?.cardTextOverrides)[type] || { frontPrompt: "", backAnswer: "" };
}

function cardFrontPromptHtml(note, type) {
  const definition = CARD_TYPE_DEFINITIONS[type];
  const override = cardTextOverride(note, type).frontPrompt;
  const text = override || definition?.defaultFront || "";
  return text ? `<div class="prompt">${escapeCardText(text)}</div>` : "";
}

function cardMainAnswerHtml(note, type, defaultHtml) {
  const override = cardTextOverride(note, type).backAnswer;
  return override ? `<div class="customAnswer">${escapeCardText(override)}</div>` : defaultHtml;
}

function cardBack(note, media, { includeProper = true, type = "abbreviated-to-number" } = {}) {
  const parsed = note.validation?.parsed;
  const proper = note.properNameRelaxed || parsed?.properName || "";
  const image = media.filenames?.abbreviated || media.filenames?.full || "";
  const pieces = [
    cardMainAnswerHtml(note, type, `<div class="answerNumber">${escapeCardText(note.answerValue || note.source)}</div>`),
    includeProper && proper ? `<div class="properName">${escapeCardText(proper)}</div>` : "",
    image ? `<div class="cartouche"><img src="${escapeHtml(image)}"></div>` : "",
    nasinNanpaPonaAnswerHtml(media),
    note.extra ? `<div class="extra">${escapeCardText(note.extra)}</div>` : "",
    note.context ? `<div class="context">${escapeCardText(note.context)}</div>` : "",
  ];
  return pieces.filter(Boolean).join("");
}

function buildTsvFile(rows) {
  const lines = [
    "#separator:tab",
    "#html:true",
    "#columns:Front\tBack\tTags",
    ...rows.map(row => [row.front, row.back, row.tags].map(cleanTsvField).join("\t")),
  ];
  return lines.join("\n") + "\n";
}

function buildCardDefinitionsForNote(note, media) {
  assertNoteShape(note);
  const types = effectiveCardTypes(note);
  const names = media?.filenames || {};
  const proper = note.properNameRelaxed || note.validation?.parsed?.properName || "";
  const cards = [];
  const add = (type, label, front, back) => {
    // Do not reveal pronunciation on a recall prompt. Listening cards already
    // have audio on the front; every other numeric answer can reuse the WAV.
    if (note.kind !== 'visual' && note.source && types.numberToAudio && names.audio && type !== 'audio-to-number') {
      const sound = `[sound:${escapeHtml(names.audio)}]`;
      if (!back.includes(sound)) back += `<div class="pronunciation">${sound}</div>`;
    }
    if(note.source||note.kind==='visual'){front+=latinCardHtml(note,'front')+attachmentHtml(note,'front');back+=latinCardHtml(note,'back')+attachmentHtml(note,'back');}
    // The builder owns the complete markup vocabulary; never export arbitrary HTML.
    parseGeneratedCardHtml(front);parseGeneratedCardHtml(back);
    cards.push({ type, label, front, back });
  };
  if(note.kind === 'visual') {
    if(names.abbreviated) {
      const img = `<img src="${escapeHtml(names.abbreviated)}">`;
      if(state.project.settings.visualRecognition!==false) add('visual-recognition','Sitelen → meaning',`<div class="prompt">${escapeCardText(note.prompt || 'Read this')}</div>${img}`,`${escapeCardText(note.answer)}<div class="extra">${escapeCardText(note.source)} ${escapeCardText(note.extra)}</div>`);
      if(state.project.settings.visualProduction!==false) add('visual-production','Meaning → sitelen',`<div class="prompt">${escapeCardText(note.visualProductionPrompt || 'Write this in sitelen pona')}</div>${escapeCardText(note.visualProductionCue || note.answer)}`,`${img}${note.visualProductionCue ? `<div class="extra">${escapeCardText(note.answer)}</div>` : ''}<div class="extra">${escapeCardText(note.source)} ${escapeCardText(note.extra)}</div>`);
    }
    return cards;
  }
  if(note.lessonType){
    const side=s=>mainTextHtml(note,s)+latinCardHtml(note,s)+lessonMediaHtml(note,names,s,'main')+attachmentHtml(note,s);
    const front=side('front')+lessonMediaHtml(note,names,'front','example'),back=side('back')+(note.extra?`<div class="extra">${escapeCardText(note.extra)}</div>`:'')+lessonMediaHtml(note,names,'back','example');
    if(note.forwardCard!==false)add(note.lessonType,'Toki Pona lesson',front,back);if(note.reverseCard)add(note.lessonType+'-reverse','Reverse lesson',back,front);return cards;
  }
  if(!note.source) {
    if(sideHasContent(note,'front')&&sideHasContent(note,'back')){
      const front=mainTextHtml(note,'front')+latinCardHtml(note,'front')+attachmentHtml(note,'front'),back=mainTextHtml(note,'back')+latinCardHtml(note,'back')+attachmentHtml(note,'back'),extra=note.extra?`<div class="extra">${escapeCardText(note.extra)}</div>`:'';
      if(note.forwardCard!==false)add('general',note.attachments?.length?'General card':'General text card',front,back+extra);
      if(note.reverseCard)add('general-reverse','General reverse card',back,front+extra);
    }
    return cards;
  }
  if (types.abbreviatedToNumber && names.abbreviated) {
    const type = "abbreviated-to-number";
    add(type, CARD_TYPE_DEFINITIONS[type].label,
      `${cardFrontPromptHtml(note, type)}<img src="${escapeHtml(names.abbreviated)}">`,
      cardBack(note, media, { type }));
  }
  if (types.numberToProperName && proper) {
    const type = "number-to-proper-name";
    add(type, CARD_TYPE_DEFINITIONS[type].label,
      `${cardFrontPromptHtml(note, type)}<div class="sourceNumber">${escapeCardText(note.answerValue || note.source)}</div>`,
      `${cardMainAnswerHtml(note, type, `<div class="properName answer">${escapeCardText(proper)}</div>`)}${names.abbreviated ? `<img src="${escapeHtml(names.abbreviated)}">` : ""}${nasinNanpaPonaAnswerHtml(media)}${note.extra ? `<div class="extra">${escapeCardText(note.extra)}</div>` : ""}`);
  }
  if (types.audioToNumber && names.audio) {
    const type = "audio-to-number";
    add(type, CARD_TYPE_DEFINITIONS[type].label,
      `${cardFrontPromptHtml(note, type)}[sound:${escapeHtml(names.audio)}]`,
      cardBack(note, media, { type }));
  }
  if (types.properNameToNumber && proper) {
    const type = "proper-name-to-number";
    add(type, CARD_TYPE_DEFINITIONS[type].label,
      `${cardFrontPromptHtml(note, type)}<div class="properName">${escapeCardText(proper)}</div>`,
      cardBack(note, media, { includeProper: false, type }));
  }
  if (types.fullToNumber && names.full) {
    const type = "full-cartouche-to-number";
    add(type, CARD_TYPE_DEFINITIONS[type].label,
      `${cardFrontPromptHtml(note, type)}<img src="${escapeHtml(names.full)}">`,
      cardBack(note, media, { type }));
  }
  const numericFront = `<div class="sourceNumber">${escapeCardText(note.answerValue || note.source)}</div>`;
  const strictOpts={mode:'uniform',mixedStyle:'short',...EXTENDED_PARSER,nanpaColonRendering:note.nanpaFormat===true,relaxedNanpaLinjanParsing:true,relaxedNanpaLinjanRendering:false};
  const strict = note.strictRecognition || NanpaParser.parseNumber(note.source,strictOpts)?.properName || NanpaParser.parseNumber(note.validation?.parsed?.uniqueCode || note.source,strictOpts)?.properName;
  const code = note.hashAbbreviation || note.validation?.parsed?.uniqueCode;
  const img = name=>`<img src="${escapeHtml(name)}">`;
  for(const [type,enabled,front,back] of [
    ['number-to-abbreviated',types.numberToAbbreviated && names.abbreviated,numericFront,img(names.abbreviated)],
    ['number-to-full',types.numberToFull && names.full,numericFront,img(names.full)],
    ['number-to-audio',types.numberToAudio && names.audio,numericFront,`[sound:${escapeHtml(names.audio)}]<div>${escapeCardText(proper)}</div>`],
    ['strict-to-number',types.strictToNumber && strict,`<div class="properName">${escapeCardText(strict)}</div>`,cardBack(note,media,{type:'strict-to-number'})],
    ['hash-to-number',types.hashToNumber && code,`<div class="sourceNumber">${escapeCardText(code)}</div>`,cardBack(note,media,{type:'hash-to-number'})],
    ['number-to-hash',types.numberToHash && code,numericFront,`<div class="answerNumber">${escapeCardText(code)}</div>`],
  ]) if(enabled) add(type,CARD_TYPE_DEFINITIONS[type].label,cardFrontPromptHtml(note,type)+front, ['strict-to-number','hash-to-number'].includes(type)?back:cardMainAnswerHtml(note,type,back));
  return cards;
}

function buildCardFiles(notes, mediaByNoteId) {
  const files = [];
  const deckTags = state.project.deck.tags;
  const rowsByType = new Map();
  for (const note of notes) {
    const media = mediaByNoteId.get(note.id) || { filenames: mediaFilenamesForNote(note) };
    for (const card of buildCardDefinitionsForNote(note, media)) {
      if (!rowsByType.has(card.type)) rowsByType.set(card.type, []);
      rowsByType.get(card.type).push({
        front: card.front,
        back: card.back,
        tags: tagString(deckTags, note.tags, note.category, `card_${card.type}`),
      });
    }
  }
  for (const [type, rows] of rowsByType.entries()) {
    if (rows.length) files.push({ name: `cards/${type}.tsv`, data: encodeUtf8(buildTsvFile(rows)), count: rows.length });
  }
  return files;
}

function importReadme(cardFiles) {
  const list = cardFiles.map(file => `- ${file.name} (${file.count} rows)`).join("\n");
  return `nanpa-linja-n Anki export\n============================\n\nDeck: ${state.project.deck.name}\nGenerated: ${nowIso()}\n\nThis export uses Anki's flat collection media namespace. The media files are\norganised in the ZIP's media/ folder for convenience, but card fields refer to\nfilenames only, such as tp_nln_...png and tp_nln_...wav.\n\nImport procedure\n----------------\n1. Extract this ZIP.\n2. Copy every file inside media/ into Anki's collection.media directory.\n3. Import each desired TSV file into Anki using a Basic note type.\n4. Use tab as the separator and allow HTML in fields.\n5. Map the three columns to Front, Back and Tags.\n\nTSV files\n---------\n${list || "No card TSV files were generated."}\n\nMedia naming\n------------\nAll generated media use the fixed tp_nln_ prefix for namespace isolation.\nDo not add media/ to references in Anki fields; Anki media names are flat.\n\nRendering rules\n---------------\n- nanpa-linja-n mode: relaxed\n- automatic nasin nanpa pona conversion remains disabled for nanpa-linja-n cartouche and audio media\n- eligible optional nasin nanpa pona equivalents are exported as separate sitelen pona PNG media\n- nasin nanpa pona glyph size: ${Math.round(state.project.settings.nnpFontScale * 100)}% of the nanpa-linja-n cartouche font size\n- abbreviated cartouche spacers: ${state.project.settings.showSpacers ? "shown" : "hidden"}\n\nVerify the generated deck before relying on it.\n`;
}

const CARD_CSS = `.card {
  font-family: Arial, sans-serif;
  font-size: 22px;
  text-align: center;
  color: #1f1a14;
  background: #fffaf2;
}
img { max-width: 94%; max-height: 45vh; object-fit: contain; }
.prompt { color: #6d6256; font-size: .72em; margin-bottom: 1em; }
.sourceNumber, .answerNumber { font-size: 1.8em; font-weight: 700; }
.properName { font-size: 1.25em; margin: .6em 0; }
.extra, .context, .nnp { font-size: .72em; color: #6d6256; margin-top: .8em; }
.customAnswer { font-size: 1.35em; font-weight: 650; margin: .35em 0; }
`;

function audioAttribution() {
  if(!isNanpaProject()&&!state.project.notes.some(n=>n.lessonMedia?.some(a=>a.kind==='wav')))return "";
  return `Audio attribution\n=================\n\n${REFERENCE_AUDIO_MANIFEST.license_note || "No licence note was supplied."}\n\nThe generated WAV files are assembled from the project's reference audio assets.\nManifest version: ${REFERENCE_AUDIO_MANIFEST.version || "unknown"}\nManifest sample rate: ${REFERENCE_AUDIO_MANIFEST.sample_rate || "unknown"}\n`;
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      if (state.cancelRequested) throw new Error("Export cancelled.");
      results[index] = await worker(items[index], index);
    }
  }
  const settled=await Promise.allSettled(Array.from({length:Math.min(concurrency,items.length)},run));
  const failure=settled.find(r=>r.status==='rejected');if(failure) throw failure.reason;
  return results;
}

function setProgress(done, total, message) {
  el.progressWrap.classList.add("active");
  el.progress.max = Math.max(1, total);
  el.progress.value = done;
  el.progressText.textContent = message;
  $("deckGenerationStatus").textContent=message;
  if(libraryStaging)$("libraryNewStatus").textContent=message;
}

// Preserve the known editable source of each generated asset, rather than a
// second project capable of regenerating and overwriting the whole deck.
// Curriculum renderers use some specialised crop/voice settings; the stored
// source is editable with the standard TP block tools, not a byte-exact replay.
function generatedCardSourceMetadata(prepared,cards,notes,mediaByNoteId){
  const byId=new Map(notes.map(n=>[n.id,n])),p=state.project.settings;
  const options=overrides=>validateTpSettings({...TP_DEFAULTS,...overrides});
  const bounded=(n,lo,hi)=>Math.max(lo,Math.min(hi,Math.round(n)));
  for(const [index,row] of prepared.cards.entries()){
    const note=byId.get(cards[index].noteId),media=mediaByNoteId.get(note.id)||{},names=media.filenames||{},sources=new Map();
    const remember=(filename,source,settings,exact=false)=>{
      if(!filename||!source?.trim())return;
      try{assertRenderSource(source);sources.set(filename,{source,settings:validateTpSettings(settings),exact});}catch{/* Unrepresentable legacy input remains an ordinary media block. */}
    };
    for(const a of attachmentList(note))if(a.generation)remember(a.filename,a.generation.source,a.generation.settings,true);
    if(note.lessonType){
      for(const [i,a] of note.lessonMedia.entries())remember(names['lesson'+i],a.source,options({fontKey:p.fontKey,fontPx:bounded(a.size||64,24,120),scale:1,align:'center',nanpa:false,abbreviated:false,spacers:false,nnp:false,parseHeads:false,hex:false,binary:false,teTo:false,audioPace:'legacy'}));
    }else if(note.source){
      const base=options({fontKey:p.fontKey,fontPx:bounded(p.fontPx,24,120),scale:bounded(p.renderScale,1,2),foreground:p.foreground,align:'center',nanpa:note.nanpaFormat===true,spacers:p.showSpacers===true,relaxed:true,audioSpeed:p.audioSpeed,audioPace:'legacy'});
      remember(names.abbreviated,note.source,{...base,abbreviated:note.kind!=='visual'});
      remember(names.full,note.source,{...base,abbreviated:false});
      remember(names.audio,note.source,{...base,abbreviated:false});
      remember(names.nasinNanpaPona,media.nasinNanpaPona,{...base,fontPx:bounded(p.fontPx*p.nnpFontScale,24,120),nanpa:false,abbreviated:false,nnp:false});
    }
    const meta={};
    for(const side of ['front','back']){
      const tokens=validTokens(parseGeneratedCardHtml(row[side]));row[side+'Tokens']=tokens;row[side]=tokensHtml(tokens);
      // Record the actual existing media/Latin ranges. Do not infer sources
      // from imported images or sound, and do not rewrite any displayed token.
      const blocks=[];
      for(let at=0;at<tokens.length;at++){
        const t=tokens[at],g=sources.get(t.filename);if(!g||!['image','sound'].includes(t.kind))continue;
        let start=at,end=at+1,latinIndex=-1;
        // A directly preceding matching Latin text (and optional break) can
        // belong to the same block without altering the presentation layout.
        let li=at-1;if(tokens[li]?.kind==='br')li--;
        if(li>=0&&tokens[li].kind==='text'&&tokens[li].text===g.source&&tokens[li].format!=='markdown'&&(!blocks.length||li>=blocks.at(-1).start+blocks.at(-1).length)){start=li;latinIndex=0;}
        // Group immediately adjacent media of the same source, where possible.
        let j=end;
        while(j<tokens.length){let k=j;while(tokens[k]?.kind==='br')k++;const next=sources.get(tokens[k]?.filename);if(!next||next.source!==g.source||!['image','sound'].includes(tokens[k].kind)||tokens.slice(at,k).some(x=>x.kind===tokens[k].kind))break;end=k+1;j=end;}
        const generated=[];for(let i=start;i<end;i++){const m=sources.get(tokens[i].filename);if(m?.exact)generated.push({index:i-start,filename:tokens[i].filename,source:m.source,settings:m.settings});}
        blocks.push({start,length:end-start,source:g.source,settings:g.settings,showLatin:latinIndex!==-1,latinIndex,generated});at=end-1;
      }
      meta[side]={layoutVersion:2,blocks};
    }
    row.tpEditor=validateLibraryBackupEditor(meta,{front:row.frontTokens,back:row.backTokens});
  }
  prepared.byteSize=prepared.cards.reduce((n,c)=>n+new TextEncoder().encode(JSON.stringify(c)).length,0)+prepared.assets.reduce((n,a)=>n+a.blob.size,0);
  if(prepared.byteSize>128*1024*1024)throw Error('Generated deck exceeds storage budget.');
  return prepared;
}
async function generateExportZip(format = "zip") {
  if (state.exportRunning) throw Error('A generation is already running.');
  if(format==='library')throw Error('The previous note editor is retired. Edit cards in My decks.');
  let studyModule=null,studyTarget=null,studyResult=null;
  const localLibrary=format==='library'||format==='library-new';
  if(format==='library'){studyTarget=libraryTarget;if(!studyTarget)throw Error('No open deck.');}
  if(format==='study'){
    studyModule=await import('./anki-study.js?v=123');
    const id=$('studySaveTarget').value;
    if(id){studyTarget=(await studyModule.getStudyDecks()).find(d=>d.id===id);if(!studyTarget)throw Error('The selected study deck is no longer available. Refresh Study.');if(studyTarget.bundle||id.startsWith('bundled:'))throw Error('Bundled decks cannot be overwritten. Save as a new study deck.');if(!confirm(`Update study deck “${studyTarget.name}”? Existing cards keep their study history when edited. Removed cards are archived; new logical cards start fresh. Continue?`))return;}
    if(state.exportRunning)return;
  }
  readSettingsFromUi();
  assertProjectShape(projectSnapshot(state.project),createDefaultProject());
  validateAllNotes({ render: false });
  const invalid=state.project.notes.filter(note=>note.enabled&&!note.validation?.ok);
  if(invalid.length) throw new Error(`${invalid.length} enabled note(s) are invalid. Correct or disable them before export.`);
  const notes = state.project.notes.filter(note => note.enabled && note.validation?.ok);
  if (!notes.length){if(format==='library'){const saved=await saveBuiltDeck({name:state.project.deck.name,projectId:state.project.projectId,description:state.project.deck.description,attribution:'',cards:[],assets:[],byteSize:0,projectSnapshot:assertProjectSize(state.project)},studyTarget);libraryTarget={id:saved.id,revision:saved.revision};$('libraryEditorName').textContent=state.project.deck.name;return;}throw new Error("There are no enabled valid notes to export.");}
  const selectedCardType = Object.values(state.project.settings.cardTypes).some(Boolean);
  if (!selectedCardType && notes.some(n=>n.source && n.kind!=="visual")) throw new Error("Select at least one numeric card type.");

  state.exportRunning = true;
  state.cancelRequested = false;
  el.btnGenerate.disabled = true;
  $("btnApkg").disabled = true;
  const locked = [...document.querySelectorAll("button,input,select,textarea")].filter(e=>e!==el.btnCancel&&e!==$('libraryNewCancelGeneration')&&!e.disabled);
  locked.forEach(e=>e.disabled=true);
  el.btnCancel.disabled = false;
  setProgress(0, notes.length + 1, "Preparing media…");

  try {
    const mediaByNoteId = new Map();
    let completed = 0;
    await mapWithConcurrency(notes, 1, async note => {
      await cacheAttachments(note);
      const media = (note.source||note.lessonType) ? await generateNoteMedia(note) : { filenames: {} };
      mediaByNoteId.set(note.id, media);
      completed += 1;
      setProgress(completed, notes.length + 1, `Generated media for ${completed} of ${notes.length} notes.`);
      return media;
    });

    if (state.cancelRequested) throw new Error("Export cancelled.");
    setProgress(notes.length, notes.length + 1, "Building selected cards…");
    const cards = notes.flatMap(note => {
      const definitions=buildCardDefinitionsForNote(note,mediaByNoteId.get(note.id));
      if(!definitions.length) throw new Error(`No cards produced for ${note.source||note.prompt}`);
      if(note.source && note.kind!=='visual') {
        const missing=Object.entries(CARD_TYPE_DEFINITIONS).filter(([type,d])=>effectiveCardTypes(note)[d.settingKey]&&!definitions.some(c=>c.type===type));
        if(missing.length) throw new Error(`Selected card types unavailable for ${note.source}: ${missing.map(([type])=>type).join(', ')}`);
      }
      return definitions.map(card=>({...card,noteId:note.id,tags:tagString(state.project.deck.tags,note.tags,note.category,`card_${card.type}`)}));
    });
    // The exported and locally saved media must satisfy the same decoded budget
    // as imported ZIP/APKG files, without granting generated files an exemption.
    const fitted=await fitGeneratedDeckMedia(referencedMedia(cards),state.mediaCache,{
      preservedNames:new Set(notes.flatMap(n=>attachmentList(n).map(a=>a.filename))),
      cancelled:()=>state.cancelRequested,
      onProgress:(done,total)=>setProgress(notes.length,notes.length+1,`Fitting generated images to deck media budget (${done} of ${total})…`),
    });
    const exportMedia=fitted.media;
    const fitNotice=fitted.fittedCount?` ${fitted.fittedCount} generated images fitted to the deck media budget.`:'';
    if(state.cancelRequested)throw Error('Export cancelled.');
    if(format==='study'||localLibrary){
      setProgress(notes.length,notes.length+1,'Validating cards and media for local study…');
      const prepared=await (localLibrary? (await import('./anki-study-storage.js?v=123')).prepareBuiltDeck:studyModule.prepareStudyDeck)(state.project,cards,exportMedia,audioAttribution());
      if(state.cancelRequested)throw Error('Generation cancelled.');
      el.btnCancel.disabled=true; if(libraryStaging)$('libraryNewCancelGeneration').disabled=true; // Commit is atomic; do not suggest cancellation once it starts.
      if(localLibrary){if(format==='library-new'){generatedCardSourceMetadata(prepared,cards,notes,mediaByNoteId);const saved=await saveBuiltDeck(prepared);setProgress(notes.length+1,notes.length+1,`Saved ${saved.count} cards locally.`);return saved;}throw Error('The previous note editor is retired. Edit cards in My decks.');}
      studyResult=await studyModule.commitStudyDeck(prepared,studyTarget);
      setProgress(notes.length+1,notes.length+1,`Saved ${studyResult.count} cards to Study. ${studyResult.retained} retained, ${studyResult.restored} restored, ${studyResult.newCards} new, ${studyResult.archived} archived.${fitNotice}`);
      setStatus('Study deck saved to IndexedDB.'+fitNotice);saveProject();return;
    }
    if(format==='zip') {
      setProgress(notes.length,notes.length+1,'Validating structured study ZIP round trip…');
      const interchange=await import('./anki-interchange.js?v=123');
      const manifest=await interchange.loadInterchangeManifest();
      const stored=libraryTarget ? (await readLibraryDeck(libraryTarget.id)).deck : null;
      const ids=new Map((stored?.cards||[]).map(c=>[c.logicalId,c]));
      const notesById=new Map(notes.map(n=>[n.id,n]));
      const exportCards=cards.map(c=>{const n=notesById.get(c.noteId);const logical=JSON.stringify([JSON.stringify([n.curriculumId?'curriculum':'note',n.curriculumId||n.id]),c.type]);const saved=ids.get(logical);return saved?{...c,cardId:saved.id,modifiedAt:saved.modifiedAt??Math.floor(stored.updatedAt/1000)}:{...c,modifiedAt:Math.floor(Date.parse(n.updatedAt||state.project.createdAt)/1000)||0};});
      const prepared=await (await import('./anki-study-storage.js?v=123')).prepareBuiltDeck(state.project,exportCards,exportMedia,audioAttribution());
      generatedCardSourceMetadata(prepared,cards,notes,mediaByNoteId);
      const typedExportCards=exportCards.map((c,i)=>({...c,frontTokens:prepared.cards[i].frontTokens,backTokens:prepared.cards[i].backTokens,tpEditor:prepared.cards[i].tpEditor}));
      const result=await interchange.buildStudyZip({project:state.project,cards:typedExportCards,media:exportMedia,attribution:audioAttribution(),manifest});
      if(state.cancelRequested)throw Error('Export cancelled.');
      const name=(state.project.deck.name||'nanpa-linja-n').replace(/[^A-Za-z0-9_-]+/g,'-');
      downloadBlob(result.blob,`${name}-study-${timestampFile()}.zip`);
      setProgress(notes.length+1,notes.length+1,`Validated and exported ${result.cardCount} cards and ${result.mediaCount} media files.${fitNotice}`);setStatus('Study ZIP exported. Import using Study → Import study deck.'+fitNotice);saveProject();return;
    }
    if(format==='apkg') {
      const required=referencedMedia(cards);
      for(const name of required) if(!exportMedia.get(name)?.size) throw new Error(`Missing media: ${name}`);
      setProgress(notes.length,notes.length+1,'Building native Anki database…');
      // Use retained scheduling identities for an existing editable library deck.
      const stored=libraryTarget ? (await readLibraryDeck(libraryTarget.id)).deck : null;
      const ids=new Map((stored?.cards||[]).map(c=>[c.logicalId,c]));
      const notesById=new Map(notes.map(n=>[n.id,n]));
      const exportCards=cards.map(c=>{const n=notesById.get(c.noteId);const logical=JSON.stringify([JSON.stringify([n.curriculumId?'curriculum':'note',n.curriculumId||n.id]),c.type]);const saved=ids.get(logical);return saved?{...c,cardId:saved.id,modifiedAt:saved.modifiedAt??Math.floor(stored.updatedAt/1000)}:{...c,modifiedAt:Math.floor(Date.parse(n.updatedAt||state.project.createdAt)/1000)||0};});
      const result=await buildAnkiPackage({project:state.project,cards:exportCards,media:exportMedia,css:CARD_CSS,attribution:audioAttribution()});
      const interchange=await import('./anki-interchange.js?v=123');
      const manifest=await interchange.loadInterchangeManifest();
      await interchange.validateExportedApkg({blob:result.blob,cards:exportCards,project:state.project,media:exportMedia,manifest});
      if(state.cancelRequested) throw new Error('Export cancelled.');
      const name=(state.project.deck.name||'nanpa-linja-n').replace(/[^A-Za-z0-9_-]+/g,'-');
      downloadBlob(result.blob,`${name}-anki-${timestampFile()}.apkg`);
      setProgress(notes.length+1,notes.length+1,`Exported ${result.cardCount} cards and ${result.mediaCount} media files.${fitNotice}`);
      setStatus('Native Anki package exported.'+fitNotice); saveProject(); return;
    }
    const cardFiles = buildCardFiles(notes, mediaByNoteId);
    if (!cardFiles.length) throw new Error("The selected card types did not produce any rows.");

    const zipEntries = [...cardFiles];
    const includedMedia = new Set();
    for (const media of mediaByNoteId.values()) {
      for (const filename of Object.values(media.filenames || {}).filter(Boolean)) {
        if (includedMedia.has(filename)) continue;
        const blob = exportMedia.get(filename)||state.mediaCache.get(filename);
        if (!blob) throw new Error(`Generated media is missing: ${filename}`);
        includedMedia.add(filename);
        zipEntries.push({ name: `media/${filename}`, data: blob });
      }
    }

    const mediaManifest = {
      schemaVersion: 1,
      prefix: MEDIA_PREFIX,
      generatedAt: nowIso(),
      flatAnkiMediaNames: true,
      files: Array.from(includedMedia).sort(),
    };
    zipEntries.push(
      { name: "project.json", data: encodeUtf8(projectExportText(state.project)) },
      { name: "media-manifest.json", data: encodeUtf8(JSON.stringify(mediaManifest, null, 2)) },
      { name: "README-import.txt", data: encodeUtf8(importReadme(cardFiles)) },
      { name: "ATTRIBUTION.txt", data: encodeUtf8(audioAttribution()) },
      { name: "card-templates/front.html", data: encodeUtf8("{{Front}}") },
      { name: "card-templates/back.html", data: encodeUtf8("{{FrontSide}}<hr id=answer>{{Back}}") },
      { name: "card-templates/styling.css", data: encodeUtf8(CARD_CSS) },
    );

    const zip = await createZipBlob(zipEntries);
    if(state.cancelRequested) throw new Error("Export cancelled.");
    const safeDeck = (state.project.deck.name || "nanpa-linja-n").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "nanpa-linja-n";
    downloadBlob(zip, `${safeDeck}-anki-${timestampFile()}.zip`);
    setProgress(notes.length + 1, notes.length + 1, `Exported ${cardFiles.reduce((n, file) => n + file.count, 0)} cards and ${includedMedia.size} media files.`);
    setStatus("Anki ZIP exported.");
    saveProject();
  } finally {
    state.exportRunning = false;
    if(libraryStaging)$('libraryNewCancelGeneration').disabled=false;
    locked.forEach(e=>e.disabled=false);
    $("btnApkg").disabled=false;
    el.btnGenerate.disabled = false;
    el.btnCancel.disabled = true;
    renderAll();
    if(studyResult) void studyModule.showStudyDeck(studyResult.id,studyResult).catch(error=>setStatus(`Deck saved, but Study could not open: ${error.message}`));
  }
}

function exportProjectJson() {
  readSettingsFromUi();
  const blob = new Blob([projectExportText(state.project)], { type: "application/json;charset=utf-8" });
  downloadBlob(blob, `${isNanpaProject()?"nanpa-linja-n-anki":"anki"}-project-${timestampFile()}.json`);
  setStatus("Project JSON exported.");
}

async function importProjectFile(file) {
  if(state.exportRunning)throw new Error("Wait until export completes.");
  if(!file||!Number.isFinite(file.size)||file.size>ATTACHMENT_LIMITS.jsonBytes)throw Error('Project JSON exceeds 48 MiB.');
  const project=projectFromJsonText(await file.text());
  await validateProjectAttachments(project);
  if(state.exportRunning)throw new Error("Wait until export completes.");
  if(libraryTarget)throw Error("Import an editable project from My decks to keep this deck intact.");
  if(!confirm(`Import ${project.notes.length} note(s) and replace the current project? Export a backup first if needed.`))return false;
  preflightProject(project);
  allowReplacingStoredProject();
  $("quickStartStatus").textContent="Imported project. Review note origins and selected card count below.";
  state.project = project;
  state.mediaCache.clear();
  state.rendererBySignature.clear();
  state.selectedNoteId = state.project.notes[0]?.id || null;
  resetPreview();validateAllNotes();
  if (state.selectedNoteId) void selectNote(state.selectedNoteId);
  setStatus("Project JSON imported.");
  return true;
}

let curriculum = null, featureManifest = null, curriculumLoading = null;
function assertCurriculumVersion(data, manifest) {
  if(data?.version!==EXPECTED_CURRICULUM_VERSION||manifest?.version!==EXPECTED_CURRICULUM_VERSION||!Array.isArray(data.modules)||!Array.isArray(manifest.features)) {
    throw new Error(`Curriculum version mismatch. Expected ${EXPECTED_CURRICULUM_VERSION}; received curriculum ${data?.version||'missing'} and manifest ${manifest?.version||'missing'}. Deploy both matching JSON files and reload.`);
  }
}
async function loadCurriculum() {
  if(curriculumLoading)return curriculumLoading;
  const work=async()=>{
    const url=name=>{const u=new URL(name,DATA_ROOT);u.searchParams.set('v',EXPECTED_CURRICULUM_VERSION);return u;};
    $("curriculumVersion").textContent='Loading curriculum…';
    try {
      const [data,manifest]=await Promise.all([readJson(url('anki-curriculum.json'),'no-store'),readJson(url('anki-feature-manifest.json'),'no-store')]);
      assertCurriculumVersion(data,manifest);
      curriculum=data;featureManifest=manifest;
      const host=$('curriculumModules'); host.replaceChildren();
      for(const module of curriculum.modules) {
        const label=document.createElement('label'), check=document.createElement('input');
        check.type='checkbox';check.value=module.id;check.checked=module.defaultSelected!==false;label.append(check,document.createTextNode(` ${module.title} (${module.notes.length} notes)`));
        const row=document.createElement('div');row.append(label);host.append(row);
      }
      $('btnAddModules').disabled=false; $('btnReplaceCurriculum').disabled=false;
      $('curriculumVersion').textContent=`Loaded curriculum: ${curriculum.version}`;
      renderCoverage();setStatus(`Curriculum ${curriculum.version} loaded.`);
    } catch(error) {
      curriculum=null;featureManifest=null;
      $('curriculumModules').replaceChildren();$('curriculumCoverage').textContent='';
      $('btnAddModules').disabled=true;$('btnReplaceCurriculum').disabled=true;
      $('curriculumVersion').textContent=error.message;
      throw error;
    }
  };
  curriculumLoading=work();
  try {await curriculumLoading;} finally {curriculumLoading=null;}
}
function createRecommendedProject(data) {
  const project=createDefaultProject();
  const modules=new Set(data.modules.filter(m=>m.defaultSelected!==false).map(m=>m.id));
  project.notes=mergeCurriculumNotes([],data,modules,false).notes;
  return project;
}
async function startRecommendedDeck() {
  if(state.exportRunning)return;
  const button=$("btnRecommendedDeck");button.disabled=true;
  try {
    if(!curriculum)await loadCurriculum();
    if(state.exportRunning)return;
    if((state.project.notes.length||state.rejectedStoredProject!==null)&&!confirm('Start a NEW recommended deck? This replaces ALL notes and settings in the current browser project, including manual/imported notes. Cancel and export project JSON first if you need to keep them.'))return;
    const project=createRecommendedProject(curriculum);
    if(libraryTarget){project.projectId=state.project.projectId;project.deck.name=state.project.deck.name;}
    allowReplacingStoredProject();state.project=project;
    $("deckGenerationStatus").textContent="No package generated for this new project yet.";
    state.mediaCache.clear();state.rendererBySignature.clear();state.selectedNoteId=null;
    resetPreview();validateAllNotes();
    $("quickStartStatus").textContent="Recommended curriculum loaded. Review the card counts. Your deck is saved locally when generation completes.";
    setStatus('New recommended deck prepared.');
    if(!state.fontController)void ensureNanpaMediaReady().catch(error=>setStatus(error.message));
  } catch(error) {$("quickStartStatus").textContent=error.message;setStatus(error.message);}
  finally {button.disabled=state.exportRunning;}
}
// A deliberate replacement affects curriculum-derived notes only; manual and imported notes are untouched.
function mergeCurriculumNotes(existing, data, selected, replaceExisting=false) {
  const previous = new Map(existing.filter(n=>n.curriculumId).map(n=>[n.curriculumId,n]));
  const notes = replaceExisting ? existing.filter(n=>!n.curriculumId) : [...existing];
  const ids = new Set(notes.map(n=>n.curriculumId).filter(Boolean));
  let count=0;
  for(const module of data.modules.filter(m=>selected.has(m.id))) for(const note of module.notes) {
    if(ids.has(note.id)) continue;
    const old=previous.get(note.id);
    notes.push(normalizeNote({...note,id:old?.id||`curr_${note.id}`,enabled:old?.enabled??true,curriculumId:note.id,curriculumVersion:data.version,category:module.title,tags:`curriculum ${module.id} ${(note.featureIds||[]).join(' ')}`}));
    ids.add(note.id);count++;
  }
  assertNoteCollection(notes);return {notes,count};
}
function addCurriculumModules(replaceExisting=false) {
  if(!curriculum||state.exportRunning)return;
  const selected=new Set([...$('curriculumModules').querySelectorAll('input:checked')].map(e=>e.value));
  if(!selected.size){setStatus('Select at least one curriculum module.');return;}
  if(replaceExisting&&!confirm('Replace ALL previously added curriculum notes with the selected modules? Edits to those curriculum notes will be reset; manually created and imported non-curriculum notes will be retained. Export your project JSON first if you need a backup.'))return;
  let merged;try{merged=mergeCurriculumNotes(state.project.notes,curriculum,selected,replaceExisting);assertProjectSize({...state.project,notes:merged.notes});}catch(error){setStatus(error.message);return;}
  const {notes,count}=merged;
  state.project.notes=notes;
  if(replaceExisting){state.mediaCache.clear();state.selectedNoteId=null;resetPreview();}
  validateAllNotes();$("quickStartStatus").textContent=replaceExisting?`Curriculum replaced. ${state.project.notes.filter(n=>!n.curriculumId).length} manual/imported notes retained; see note origins below.`:"Modules appended. Existing notes were retained.";setStatus(`${replaceExisting?'Replaced curriculum with':'Added'} ${count} curriculum notes; ${replaceExisting?'manual and non-curriculum notes':'existing notes'} were retained.`);
}
function renderCoverage() {
  if(!isNanpaProject()||!featureManifest)return;
  const covered=new Set(state.project.notes.filter(n=>n.enabled&&n.validation?.ok).flatMap(n=>n.featureIds||[]));
  const features=featureManifest.features;const count=features.filter(f=>covered.has(f.id)).length;
  $('curriculumCoverage').textContent=`Selected valid notes: ${count}/${features.length} documented feature groups. This measures note coverage, not verified media or mastery. Missing: ${features.filter(f=>!covered.has(f.id)).map(f=>f.label).join(', ')||'none'}.`;
}
const GENERAL_SAMPLE_CSV=`Front,Back,Extra,Category
What is the capital of Ireland?,Dublin,,Geography
What is 7 × 8?,56,,Mathematics
What is the Portuguese word for water?,água,,Vocabulary
`;
function wireUi() {
  wireTpGenerator();
  $('libraryEditorSave').addEventListener('click',()=>{libraryDirty=true;void flushLibraryProject().catch(()=>{});});
  $("builderNavCards").addEventListener("click", () => showBuilderWorkspace("cards"));
  $("builderNavSetup").addEventListener("click", () => {showBuilderWorkspace("setup");if(isNanpaProject()&&!state.fontController)void ensureNanpaMediaReady().catch(error=>setStatus(error.message));});
  $("builderPreviewBack").addEventListener("click", showBuilderNoteList);
  $("btnPreviewEdit").addEventListener("click", () => {if(state.selectedNoteId)openEditor(state.selectedNoteId);});
  $("noteFilter").addEventListener("input", filterNoteRows);
  $("previewDirection").addEventListener("change", () => {state.previewCardType=$("previewDirection").value;renderSelectedPreviewCard();});
  $("btnCreateFromCards").addEventListener("click", () => {showBuilderWorkspace("setup");$("btnRecommendedDeck").click();});
  $("btnNanpaTools").addEventListener("click", () => {
    if(state.exportRunning)return;
    state.project.projectMode="nanpa";
    saveProject();renderAll();showBuilderWorkspace("setup");
    $("quickStartStatus").textContent="Nanpa tools enabled. Your existing cards are unchanged. Add curriculum modules only if you want them.";
    void loadCurriculum().catch(error=>setStatus(error.message));
    void ensureNanpaMediaReady().catch(error=>setStatus(error.message));
  });
  $("editKind").addEventListener("change",renderEditorKind);
  for(const side of ['front','back']){
    $(side+'UrlButton').addEventListener('click',()=>{$(side+'UrlList').append(urlEditor(null,v=>{if(editorExternalRefs.length>=32)throw Error('URL limit reached');editorExternalRefs.push({side,token:v});renderEditorAttachments();}));});
    for(const kind of ['image','audio','video']){const input=$(side+kind+'Input');$(side+kind+'Button').addEventListener('click',()=>input.click());input.addEventListener('change',()=>{const files=Array.from(input.files||[]);input.value='';if(files.length)void addEditorAttachments(side,files,kind);});}
    const zone=$(side+'AttachmentZone');zone.addEventListener('dragover',e=>{e.preventDefault();});zone.addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer?.files.length)void addEditorAttachments(side,e.dataTransfer.files);});
  }
  for(const [type,def] of Object.entries(CARD_TYPE_DEFINITIONS)) $("editAllowedTypes").add(new Option(def.label,type));
  el.btnNew.addEventListener("click", () => {
    if(state.exportRunning)return;
    if (!confirm("Create a blank general deck and replace the current Builder project? Saved Study decks and review histories are unaffected. Export project JSON first if needed.")) return;
    $("quickStartStatus").textContent="New general deck. Add question-and-answer notes; Nanpa tools are optional.";
    $("deckGenerationStatus").textContent="No package generated for this project yet.";
    allowReplacingStoredProject();state.project = createGeneralProject();
    state.mediaCache.clear();
    state.rendererBySignature.clear();
    state.selectedNoteId = null;
    saveProject();
    validateAllNotes();
    resetPreview();
    $("noteFilter").value="";filterNoteRows();showBuilderWorkspace("cards");
    setStatus("New general deck created. Choose Add note.");
  });
  el.btnImportCsv.addEventListener("click", () => el.fileCsv.click());
  el.fileCsv.addEventListener("change", async () => {
    const file = el.fileCsv.files?.[0];
    el.fileCsv.value = "";
    if (!file) return;
    try { importCsvText(await readBoundedFile(file)); }
    catch (error) { setStatus(`CSV import failed: ${error.message}`); }
  });
  el.btnSample.addEventListener("click", () => {
    try{importCsvText(isNanpaProject()?SAMPLE_CSV:GENERAL_SAMPLE_CSV, { replace: state.project.notes.length === 0 });}catch(error){setStatus(error.message);}
  });
  el.btnImportProject.addEventListener("click", () => el.fileProject.click());
  el.fileProject.addEventListener("change", async () => {
    const file = el.fileProject.files?.[0];
    el.fileProject.value = "";
    if (!file) return;
    try { await importProjectFile(file); }
    catch (error) { setStatus(`Project import failed: ${error.message}`); }
  });
  el.btnExportProject.addEventListener("click",()=>{try{exportProjectJson();}catch(error){setStatus(error.message);}});
  $("btnRecoverStoredProject").addEventListener("click",()=>{
    if(state.rejectedStoredProject!==null)downloadBlob(new Blob([state.rejectedStoredProject],{type:"application/json"}),`unverified-project-recovery-${timestampFile()}.json`);
  });
  el.btnAdd.addEventListener("click", () => openEditor());
  el.btnValidate.addEventListener("click", () => {
    const allValid = validateAllNotes();
    setStatus(allValid ? "All enabled notes are valid." : "Validation found errors.");
  });
  el.btnGenerate.addEventListener("click", () => generateExportZip().catch(error => {
    console.error(error);
    setStatus(error.message);
    el.progressText.textContent = error.message;
    $("deckGenerationStatus").textContent=`Generation stopped: ${error.message}`;
  }));
  $('btnApkg').addEventListener('click',()=>generateExportZip('apkg').catch(error=>{console.error(error);setStatus(error.message);el.progressText.textContent=error.message;$("deckGenerationStatus").textContent=`Generation stopped: ${error.message}`;}));
  $('btnStudySave').addEventListener('click',()=>generateExportZip('study').catch(error=>{console.error(error);setStatus(error.message);el.progressText.textContent=error.message;$('deckGenerationStatus').textContent=`Study generation stopped: ${error.message}`;}));
  $('btnRecommendedDeck').addEventListener('click',()=>void startRecommendedDeck());
  $('btnCurriculum').addEventListener('click',()=>loadCurriculum().catch(e=>setStatus(e.message)));
  $('btnAddModules').addEventListener('click',()=>addCurriculumModules(false));
  $('btnReplaceCurriculum').addEventListener('click',()=>addCurriculumModules(true));
  $('btnRecommendedCards').addEventListener('click',()=>{
    if(state.exportRunning)return;
    state.project.settings.cardTypes={...RECOMMENDED_CARD_TYPES};
    writeSettingsToUi();saveProject();renderAll();
    if(state.selectedNoteId)void selectNote(state.selectedNoteId);
    setStatus('Recommended numeric directions selected: abbreviated reading/writing, proper-name recognition/production and spoken pronunciation/listening.');
  });
  el.btnCancel.addEventListener("click", () => {
    state.cancelRequested = true;
    el.btnCancel.disabled = true;
    setStatus("Cancelling after the current media item finishes.");
  });
  el.selectAll.addEventListener("change", () => {
    for (const note of state.project.notes) note.enabled = el.selectAll.checked;
    validateAllNotes();
  });
  el.btnEditorClose.addEventListener("click", closeEditor);
  el.btnEditorCancel.addEventListener("click", closeEditor);
  $('btnEditorLibrary')?.addEventListener('click',async()=>{if(!libraryTarget)return;if(!confirm('Discard unsaved changes to this note and return to My decks?'))return;closeEditor();try{await (await import('./anki-deck-library.js?v=123')).showLibrary();}catch(e){libraryStatus(e.message);}});
  window.addEventListener('beforeunload',e=>{if(libraryTarget&&(libraryDirty||librarySaving||el.editorOverlay.classList.contains('open'))){e.preventDefault();e.returnValue='';}});
  el.btnEditorSave.addEventListener("click", saveEditor);
  $("editCardType").addEventListener("change", () => {
    saveCurrentEditorCardText();
    loadEditorCardText($("editCardType").value);
  });
  el.editorOverlay.addEventListener("click", event => { if (event.target === el.editorOverlay) closeEditor(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && el.editorOverlay.classList.contains("open")) closeEditor(); });

  const settingIds = [
    "deckName", "deckDescription", "deckAuthor", "deckTags", "showSpacers", "includeNnp",
    "fontPx", "nnpFontPercent", "renderScale", "foreground", "cardAbbrNumber", "cardNumberProper",
    "cardAudioNumber", "cardProperNumber", "cardFullNumber", "fontKey", "visualRecognition", "visualProduction", ...EXTRA_CARD_KEYS,
  ];
  for (const id of settingIds) {
    $(id).addEventListener("change", () => {
      try{readSettingsFromUi();}catch(error){setStatus(error.message);writeSettingsToUi();return;}
      renderAll();
      if (state.selectedNoteId) void selectNote(state.selectedNoteId);
    });
  }
}

let nanpaMediaLoading=null;
async function ensureNanpaMediaReady() {
  if(nanpaMediaLoading)return nanpaMediaLoading;
  if(state.fontController){if(ankiFontRefresh)await ankiFontRefresh;return;}
  nanpaMediaLoading=(async()=>{
  setStatus("Loading font controller.");

  builtInFontPresets = await loadFontPresets();
  fontPresets = builtInFontPresets;
  const controller = createSitelenFontPairController({
    registry: builtInFontPresets,
    // Read the same library used by the rest of the website. Do not run
    // manifest migrations or overwrite any font records from the Builder.
    indexedDbName: 'nanpaLinjaNFontPairs',
    defaultPresetKey: 'nasinNanpa',
    storedPairFilter: rec=>ANKI_FONT_KEY.test(rec.fontKey)&&!['__proto__','constructor','prototype'].includes(rec.fontKey)&&!Object.hasOwn(builtInFontPresets,rec.fontKey)&&!!rec.baseBlob&&!!rec.companionBlob,
    reuseHydratedPairs: true,
    autoHydrateOnChange: false,
    dynamicLiteralOptions: ankiLiteralOptions(),
    dynamicTextFontOption: DEFAULT_LITERAL_FAMILY,
    mapDynamicPreset: isolateAnkiFontPair,
    storageKeyPrefix: "tpNlnAnkiBuilderFont",
    defaultTextFontOption: DEFAULT_LITERAL_FAMILY,
    onInvalidate: () => state.rendererBySignature.clear(),
  });
  await controller.ready;
  state.fontController=controller;
  fillAnkiFontSelect($('fontKey'),state.project.settings.fontKey);
  await refreshAnkiFontLibrary();
  const refresh=()=>void refreshAnkiFontLibrary().catch(error=>console.warn('Font library refresh failed',error));
  window.addEventListener('nanpa-fonts-changed',refresh);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  // Defer font loading until a visual/audio preview or export actually needs it.
  // Text-only decks work even if a font asset is missing.

  try {
    const cartoucheDb = await CartoucheApi.open({ lookup: true, nanpaParser: NanpaParser });
    state.pageMap = await cartoucheDb.resolvePageMap();
  } catch (error) {
    console.warn("Cartouche database unavailable; number-only cards still work.", error);
    state.pageMap = new Map();
  }

  })();
  try { await nanpaMediaLoading; } finally {nanpaMediaLoading=null;}
}

async function init() {
  wireUi();
  state.project = createGeneralProject(); // no automatic recovery of retired development projects
  writeSettingsToUi();
  if(isNanpaProject()) {
    try { await ensureNanpaMediaReady(); }
    catch(error) { console.warn("Nanpa media unavailable",error); }
  }

  validateAllNotes({ render: false });
  renderAll();
  if (state.project.notes.length) {
    state.selectedNoteId = state.project.notes[0].id;
    void selectNote(state.selectedNoteId, { generate: false });
  }
  el.loadingVeil.style.display = "none";
  if(isNanpaProject())void loadCurriculum().catch(error=>setStatus(error.message));
  setStatus(isNanpaProject()?"Ready. Nanpa tools available.":"Ready. Add ordinary question-and-answer notes.");
  builderReadyResolve();
}

init().catch(error => {
  builderReadyReject(error);
  console.error(error);
  el.loadingVeil.innerHTML = `<strong>Initialisation failed</strong><span>${escapeHtml(error.message)}</span>`;
  setStatus(`Initialisation failed: ${error.message}`);
});
