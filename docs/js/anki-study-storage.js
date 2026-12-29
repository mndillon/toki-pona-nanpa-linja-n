import {patchReaderTranscription,stampTranscription,transcriptionClock} from './anki-reader-transcription.js?v=122';
import {validateCardEditor} from './anki-card-editor-data.js?v=122';
import {cardPreference,preferenceMap,isPaused,changeCardPreference,validateCardPreferences,noteMatches} from './anki-card-preferences.js?v=114';
import {validatePersonalBlocks,validatePersonalRecords,noteBytes,MAX_DECK_NOTE_BYTES,validNoteCardId} from './anki-personal-notes-data.js?v=122';
import {assertBundleActive} from './anki-bundle-availability.js?v=96';
import {validateCut} from './anki-cut-data.js?v=122';
import {validNoteStyles} from './anki-card-css.js?v=122';
import {validAnkiState,mergeAnkiStates,progressFromAnki,lastAnkiEvent,hasHistory,withoutHistory,reviewCount} from './anki-history.js?v=122';
import {validateAnkiIdentity,identityWithFields,renderIdentitySides,validCardId,assertIdentityPairs,independentId,importedAnkiCardId,noteOrdinals,recipeTemplate,createdNoteRecipe} from './anki-identity.js?v=122';
import {APPLICATION_URL,localProvenance,validateProvenance,storedProvenance,SITE_BUNDLES,isSiteBundle} from './anki-provenance.js?v=122';
/* Builder-only study repository. No third-party package or HTML import. */
import {parseGeneratedCardHtml, referencedMedia, studyCardIdForLogicalId, ankiGuidForCardId} from './anki-package-exporter.js?v=122';
import {validateMedia,DECODED_MEDIA_LIMIT} from './anki-interchange-media.js?v=122';
import {validTokens,tokenMedia,cardMedia,tokensHtml,contentful,portableName} from './anki-study-data.js?v=122';
import {newProgress,reviewCard,selectQueue,localDay,MODEL,moduleForCurriculumId,moduleForTags,normalizeNewOrder} from './anki-study-fsrs.js?v=5';
export const DB_NAME='tp-nln-anki-study-v1';
const CACHE_META=''; // Reserved key; portable filenames cannot be empty.
const MAX_DECK_BYTES=128*1024*1024, MAX_CARDS=22000, MAX_MEDIA=16*1024*1024;
let dbPromise;
const changeChannel=(()=>{try{return typeof window!=='undefined'&&typeof BroadcastChannel==='function'?new BroadcastChannel('tp-nln-anki-deck-changes-v1'):null;}catch{return null;}})();
export function subscribeDeckChanges(callback){if(!changeChannel)return ()=>{};const handler=()=>callback();changeChannel.addEventListener('message',handler);return ()=>changeChannel.removeEventListener('message',handler);}

const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
function done(tx){return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('Study database transaction aborted.'));tx.onerror=()=>reject(tx.error||Error('Study database transaction failed.'));});}
export function openStudyDb(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
    const r=indexedDB.open(DB_NAME,2);
    r.onupgradeneeded=e=>{const db=r.result;
      if(e.oldVersion<1){
      db.createObjectStore('decks',{keyPath:'id'});
      db.createObjectStore('media',{keyPath:['deckId','filename']}).createIndex('byDeck','deckId');
      db.createObjectStore('progress',{keyPath:['deckId','cardId']}).createIndex('byDeck','deckId');
      const log=db.createObjectStore('history',{keyPath:'id',autoIncrement:true});log.createIndex('byDeck','deckId');log.createIndex('byDay',['deckId','day']);
      }
      if(e.oldVersion<2)db.createObjectStore('personalNotes',{keyPath:['deckId','cardId']}).createIndex('byDeck','deckId');
    };
    r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>{db.close();dbPromise=null;};resolve(db);};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Close other study tabs before opening the database.'));
  }).catch(e=>{dbPromise=null;throw e;});return dbPromise;
}
async function transaction(stores,mode,fn){const db=await openStudyDb(),tx=db.transaction(stores,mode),completion=done(tx);completion.catch(()=>{});try{const result=await fn(tx);await completion;if(mode==='readwrite'&&stores.includes('decks')){try{changeChannel?.postMessage({kind:'deck-changed'});}catch{}}return result;}catch(e){try{tx.abort();}catch{}await completion.catch(()=>{});throw e;}}
const store=(tx,k)=>tx.objectStore(k);
export async function listDecks(){return transaction(['decks','media'],'readonly',async tx=>{const out=[];for(const {cards,projectSnapshot,cardPreferences,...meta} of await req(store(tx,'decks').getAll())){const cache=meta.bundle?.lazyMedia?await req(store(tx,'media').get([meta.id,CACHE_META])):null;out.push({...meta,...(cache?{cachedMediaBytes:cache.bytes,cachedMediaCount:cache.count}:{}),editableProject:typeof projectSnapshot==='string',cardCount:cards.length});}return out.sort((a,b)=>a.name.localeCompare(b.name));});}
const text=(v,label,max)=>{if(typeof v!=='string'||!v.trim()||v.length>max)throw Error(`Invalid ${label}.`);return v;};
async function digest(v){if(!crypto?.subtle)throw Error('Study deck generation requires HTTPS or localhost.');const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
// Scheduling identity is independent of editable card content.
export async function prepareBuiltDeck(project,cards,media,attribution=''){
  if(!Array.isArray(cards)||!cards.length||cards.length>MAX_CARDS)throw Error(`A study deck must contain 1–${MAX_CARDS} cards.`);
  const name=text(project.deck.name,'deck name',240), notes=new Map(project.notes.map(n=>[n.id,n]));
  const out=[],seen=new Set();let byteSize=0;
  for(const card of cards){
    const n=notes.get(card.noteId);if(!n)throw Error('Card has no source note.');
    const siblingId=JSON.stringify([n.curriculumId?'curriculum':'note',n.curriculumId||n.id]);
    const logicalId=JSON.stringify([siblingId,text(card.type,'card direction',100)]);if(seen.has(logicalId))throw Error('Duplicate study card identity.');seen.add(logicalId);
    const front=text(card.front,'front',256*1024),back=text(card.back,'back',256*1024);
    parseGeneratedCardHtml(front);parseGeneratedCardHtml(back); // retain strict content validation
    if(card.cardId!==undefined&&!validCardId(card.cardId))throw Error('Invalid persistent card identity.');const id=card.cardId||await studyCardIdForLogicalId(logicalId);
    const provenance=card.provenance===undefined?localProvenance(project,attribution):validateProvenance(card.provenance);const row={id,...(card.ankiIdentity?{ankiIdentity:validateAnkiIdentity(card.ankiIdentity)}:{}),logicalId,siblingId,moduleId:moduleForCurriculumId(n.curriculumId)||moduleForTags(card.tags||n.tags),type:card.type,label:text(card.label,'card label',240),tags:String(card.tags||n.tags||''),provenance,front,back};out.push(row);byteSize+=new TextEncoder().encode(JSON.stringify(row)).length;
    if(byteSize>MAX_DECK_BYTES)throw Error('Study deck exceeds 128 MiB.');
  }
  let decoded=0;const assets=[];for(const filename of referencedMedia(out)){
    const blob=media.get(filename);if(!(blob instanceof Blob)||!blob.size||blob.size>MAX_MEDIA)throw Error(`Missing or oversized study media: ${filename}`);
    const v=await validateMedia(filename,new Uint8Array(await blob.arrayBuffer()));decoded+=v.decoded;if(decoded>DECODED_MEDIA_LIMIT)throw Error('Study deck exceeds decoded media budget.');
    byteSize+=blob.size;if(byteSize>MAX_DECK_BYTES)throw Error('Study deck exceeds 128 MiB.');assets.push({filename,blob:v.blob});
  }
  return {name,projectId:project.projectId,description:String(project.deck.description||'').slice(0,8192),attribution:assets.some(a=>a.filename.endsWith('.wav'))?String(attribution).slice(0,32768):'',cards:out,assets,byteSize};
}
// The worker's output is trusted code output, but check its declarative boundary again
// before any transaction. Stored data is independently revalidated on rendering.
function assertImportedDeck(prepared,deferred=false){
  validNoteStyles(prepared?.noteStyles);
  assertIdentityPairs(prepared?.cards||[]);for(const c of prepared?.cards||[]){if(c.tpEditor!==undefined)validateCardEditor(c.tpEditor,{front:validTokens(c.frontTokens),back:validTokens(c.backTokens)});if(c.provenance!==undefined)validateProvenance(c.provenance);if(c.ankiIdentity!==undefined)validateAnkiIdentity(c.ankiIdentity);if(c.ankiState!==undefined)validAnkiState(c.ankiState);if(c.cut!==undefined)validateCut(c.cut);if(c.modifiedAt!==undefined&&(!Number.isSafeInteger(c.modifiedAt)||c.modifiedAt<0))throw Error('Invalid card modification timestamp.');if(c.transcriptionEditedAt!==undefined&&(!Number.isSafeInteger(c.transcriptionEditedAt)||c.transcriptionEditedAt<0))throw Error('Invalid transcription edit timestamp.');}
  if(!prepared?.cards?.some(c=>c.frontTokens||c.backTokens))return;
  if(!Array.isArray(prepared.cards)||prepared.cards.length>MAX_CARDS||!Array.isArray(prepared.assets)||typeof prepared.name!=='string'||!prepared.name.trim()||prepared.name.length>240||/[\x00-\x1f\x7f]/.test(prepared.name)||!Number.isSafeInteger(prepared.byteSize)||prepared.byteSize>MAX_DECK_BYTES)throw Error('Invalid imported deck record.');
  const ids=new Set(),refs=new Set();for(const c of prepared.cards){if(!/^[a-f0-9]{64}$/.test(c.id)||ids.has(c.id)||typeof c.logicalId!=='string'||typeof c.siblingId!=='string')throw Error('Invalid imported card identity.');ids.add(c.id);for(const t of [validTokens(c.frontTokens),validTokens(c.backTokens)])if(!contentful(t))throw Error('Empty imported card side.');for(const name of cardMedia(c))refs.add(name);}
  const seen=new Set();let size=0;for(const a of prepared.assets){if(!refs.has(a.filename)||seen.has(a.filename)||!(a.blob instanceof Blob)||!a.blob.size||a.blob.size>MAX_MEDIA||!['image/png','image/jpeg','image/webp','image/gif','audio/wav','audio/mpeg','audio/ogg','audio/mp4','video/mp4'].includes(a.blob.type))throw Error('Invalid imported asset.');seen.add(a.filename);size+=a.blob.size;}if((deferred?seen.size!==0||prepared.mediaNames?.length!==refs.size||prepared.mediaNames.some(n=>!portableName(n)||!refs.has(n))||new Set(prepared.mediaNames).size!==refs.size:seen.size!==refs.size)||size>MAX_DECK_BYTES)throw Error('Invalid imported media references.');
}
export async function saveBuiltDeck(prepared,target=null,{retainLogicalIdentity=true}={}){
  if(target?.id?.startsWith('bundled:')||target?.bundle)throw Error('Bundled decks are maintained by the website and cannot be overwritten. Save as a new study deck.');
  if(!Array.isArray(prepared.cards)||!Array.isArray(prepared.assets)||prepared.cards.length>MAX_CARDS||(!prepared.cards.length&&prepared.assets.length))throw Error('Invalid deck content.');assertImportedDeck(prepared);return commitPreparedDeck(prepared,target,null,null,retainLogicalIdentity);
}
// The whole collection is inserted atomically. All groups are fresh decks;
// add() also fails closed on a UUID collision. No external work inside the transaction.
export async function saveImportedDecks(items){
  if(!Array.isArray(items)||!items.length||items.length>100)throw Error('Invalid imported deck group count.');
  let count=0,bytes=0;
  for(const p of items){if(!Array.isArray(p.cards)||!p.cards.length||!Array.isArray(p.assets)||p.cards.some(c=>!c.frontTokens||!c.backTokens))throw Error('Invalid imported deck group.');assertImportedDeck(p);count+=p.cards.length;bytes+=p.byteSize;}
  if(count>MAX_CARDS||bytes>MAX_DECK_BYTES)throw Error('Imported groups exceed the existing storage budget.');
  const now=Date.now();const records=items.map(p=>({p,id:crypto.randomUUID(),revision:crypto.randomUUID()}));
  return transaction(['decks','media','progress','history'],'readwrite',async tx=>{
    const decks=store(tx,'decks'),media=store(tx,'media'),results=[];
    for(const {p,id,revision} of records){
      const study=await applyAnkiHistory(tx,id,p.cards,new Map(),[],now);
      decks.add({id,...(p.noteStyles?{noteStyles:p.noteStyles}:{}),...(study.preferences?.length?{cardPreferences:study.preferences}:{}),revision,name:p.name,projectId:p.projectId,description:p.description,attribution:p.attribution,model:MODEL,createdAt:now,updatedAt:now,byteSize:p.byteSize,orderSchema:1,cards:p.cards.map(c=>({...c,modifiedAt:c.modifiedAt??c.ankiIdentity?.mod??Math.floor(now/1000)}))});
      for(const asset of p.assets)media.add({deckId:id,...asset});
      results.push({id,revision,retained:0,restored:0,newCards:p.cards.length,archived:0,count:p.cards.length,continued:study.continued,reviews:study.reviews});
    }
    return results;
  });
}
// Take over study progress only. Cards, media, order and edits stay as they are.
export async function addStudyHistory(prepared,target){
  assertImportedDeck(prepared);const now=Date.now();
  return transaction(['decks','progress','history'],'readwrite',async tx=>{
    const ds=store(tx,'decks'),deck=await req(ds.get(target.id));if(!deck||deck.bundle||deck.revision!==target.revision)throw Error('The saved deck changed in another tab. Select it again before updating.');
    const byId=new Map(prepared.cards.map(c=>[c.id,c])),byLogical=new Map(prepared.cards.map(c=>[c.logicalId,c]));let matched=0,delta=0;const enc=new TextEncoder(),size=s=>s?enc.encode(JSON.stringify(s)).length+14:0;
    const cards=deck.cards.map(c=>{const from=byId.get(c.id)||byLogical.get(c.logicalId);if(!from?.ankiState)return c;matched++;const ankiState=mergeAnkiStates(c.ankiState,from.ankiState);delta+=size(ankiState)-size(c.ankiState);return {...c,ankiState};});
    if(!matched)throw Error('No card in this file belongs to the selected deck.');
    if(deck.byteSize+delta>MAX_DECK_BYTES)throw Error('Deck exceeds storage budget.');
    const study=await applyAnkiHistory(tx,deck.id,cards,new Map(deck.cards.map(c=>[c.id,c])),deck.cardPreferences,now),revision=crypto.randomUUID();
    // Styling is added only for note types that have none here yet.
    const noteStyles={...(prepared.noteStyles||{}),...(deck.noteStyles||{})};
    ds.put({...deck,...(Object.keys(noteStyles).length?{noteStyles}:{}),revision,updatedAt:now,byteSize:deck.byteSize+delta,cards,...(study.preferences?{cardPreferences:study.preferences}:{})});
    return {id:deck.id,revision,historyOnly:true,matched,unmatched:prepared.cards.length-matched,count:cards.length,continued:study.continued,reviews:study.reviews};
  });
}
// Bundled deck versions and all content/media are committed together. Existing
// progress and archived history survive. No database version migration required.
export async function installBundledDeck(prepared,bundle){
  if(!bundle||!/^[-a-z0-9]{1,64}$/.test(bundle.id)||!Number.isSafeInteger(bundle.version)||bundle.version<1||!/^[a-f0-9]{64}$/.test(bundle.sha256))throw Error('Invalid bundled deck identity.');
  assertBundleActive('bundled:'+bundle.id);const lazy=bundle.lazyMedia;if(lazy){if(typeof lazy.mediaBase!=='string'||lazy.mediaBase.includes('..')||! /^(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*media\/$/.test(lazy.mediaBase)||!Array.isArray(lazy.names)||JSON.stringify(lazy.names)!==JSON.stringify(prepared.mediaNames)||lazy.hashes&&(!lazy.hashes||typeof lazy.hashes!=='object'||Array.isArray(lazy.hashes)||Object.keys(lazy.hashes).length!==lazy.names.length||lazy.names.some(n=>!Object.hasOwn(lazy.hashes,n)||!/^[a-f0-9]{64}$/.test(lazy.hashes[n]))))throw Error('Invalid lazy media descriptor.');assertImportedDeck(prepared,true);}
  return commitPreparedDeck(prepared,null,{id:bundle.id,version:bundle.version,sha256:bundle.sha256,hidden:bundle.hidden===true,...(lazy?{lazyMedia:lazy}:{})});
}
// Continue studying where Anki stopped. prior: the same cards before an update.
// Every review is kept. Whichever side has the latest review decides the
// schedule; suspension follows Anki only if it changed there.
async function applyAnkiHistory(tx,deckId,cards,prior,preferences,now){
  const changed=cards.filter(c=>c.ankiState&&JSON.stringify(c.ankiState)!==JSON.stringify(prior.get(c.id)?.ankiState));
  const prefs=new Map((preferences||[]).map(p=>[p.cardId,p]));if(!changed.length)return {preferences,continued:0,reviews:0};
  const progress=store(tx,'progress'),existing=new Map(),latest=new Map();let continued=0,reviews=0;
  if(prior.size){
    for(const p of await req(progress.index('byDeck').getAll(deckId)))existing.set(p.cardId,p.state);
    for(const h of await req(store(tx,'history').index('byDeck').getAll(deckId)))latest.set(h.cardId,Math.max(h.at,latest.get(h.cardId)||0));
  }
  for(const c of changed){
    const before=prior.get(c.id)?.ankiState,here=latest.get(c.id)||(!before&&existing.get(c.id)?.lastReview)||0;
    reviews+=reviewCount(c.ankiState)-reviewCount(before);
    const suspended=c.ankiState.queue===-1;
    if(suspended!==(before?.queue===-1)){const p={bookmarked:false,suspended:false,skippedDay:null,...prefs.get(c.id),cardId:c.id,suspended};if(suspended)p.skippedDay=null;if(p.bookmarked||p.suspended||p.skippedDay)prefs.set(c.id,p);else prefs.delete(c.id);}
    if(here&&here+20>=lastAnkiEvent(c.ankiState)||!hasHistory(c.ankiState))continue;
    const state=progressFromAnki(c.ankiState,now);if(state){progress.put({deckId,cardId:c.id,state});continued++;}else progress.delete([deckId,c.id]);
  }
  return {preferences:validateCardPreferences([...prefs.values()]),continued,reviews};
}
async function commitPreparedDeck(prepared,target,bundle,review=null,retainLogicalIdentity=true){
  const id=bundle?`bundled:${bundle.id}`:target?.id||crypto.randomUUID(), revision=crypto.randomUUID(), now=Date.now();
  const personal=prepared.personalNotes?await validatePersonalRecords(prepared.personalNotes):[];
  const stores=['decks','media','progress','personalNotes','history'];
  return transaction(stores,'readwrite',async tx=>{
    const decks=store(tx,'decks'),media=store(tx,'media'),progress=store(tx,'progress');
    const old=await req(decks.get(id));
    if(bundle){
      if(old&&!old.bundle)throw Error('Bundled deck ID collision.');
      // A publisher default is an initial-install setting, not a visibility reset.
      if(old)bundle={...bundle,hidden:old.bundle.hidden===true};
      if(old?.bundle?.version>bundle.version)return {id,skipped:true,reason:'older',count:old.cards.length};
      if(old?.bundle?.version===bundle.version){
        if(old.bundle.sha256!==bundle.sha256)throw Error('Bundled deck changed without a version increment.');
        if(old.orderSchema!==1){
          // Recover module tags from the exact already-installed APKG. No
          // content/media/history replacement; fail closed on identity mismatch.
          const incoming=new Map(prepared.cards.map(c=>[c.logicalId,c.moduleId||'']));
          if(incoming.size!==old.cards.length||old.cards.some(c=>!incoming.has(c.logicalId)))throw Error('Existing card identities do not match the unchanged package. Publish a new version.');
          decks.put({...old,revision,orderSchema:1,cards:old.cards.map(c=>({...c,moduleId:incoming.get(c.logicalId)}))});
          return {id,metadataOnly:true,count:old.cards.length};
        }
        return {id,skipped:true,reason:'current',count:old.cards.length};
      }
    }else{
      if(old?.bundle||id.startsWith('bundled:'))throw Error('Bundled decks cannot be overwritten.');
      if(target&&(!old||old.revision!==target.revision))throw Error('The saved deck changed in another tab. Select it again before updating.');
      if(!target&&old)throw Error('Deck ID collision.');
    }
    // Retain the actual stored scheduling IDs, including legacy content hashes.
    // Never use a supplied ID to transfer progress between different logical cards.
    const priorByLogical=new Map((old?.cards||[]).map(c=>[c.logicalId,c.id]));
    const priorById=new Map((old?.cards||[]).map(c=>[c.id,c.logicalId]));
    if(old&&priorByLogical.size!==old.cards.length)throw Error('Existing deck has duplicate logical identities.');
    const oldRows=new Map((old?.cards||[]).map(c=>[c.id,c]));
    const cards=prepared.cards.map(c=>{const id=(retainLogicalIdentity?priorByLogical.get(c.logicalId):null)||c.id,prior=oldRows.get(id);const content=x=>JSON.stringify([x.frontTokens?tokensHtml(x.frontTokens):x.front,x.backTokens?tokensHtml(x.backTokens):x.back,x.tags||'']);const previousMod=prior?.modifiedAt??prior?.ankiIdentity?.mod??Math.floor((old?.updatedAt||now)/1000);let modifiedAt=c.modifiedAt??c.ankiIdentity?.mod??Math.floor(now/1000);if(prior)modifiedAt=content(prior)===content(c)?previousMod:Math.max(Math.floor(now/1000),previousMod+1,modifiedAt);const ankiState=prepared.ignoreStudyHistory&&prior?.ankiState||mergeAnkiStates(prior?.ankiState,c.ankiState);const cut=c.cut??(prior?.cut&&(c.frontTokens?tokensHtml(c.frontTokens):c.front).includes(`"${prior.cut.result}"`)?prior.cut:null);return stampTranscription(prior,{...c,...(cut?{cut}:{}),...(ankiState?{ankiState}:{}),id,modifiedAt},prepared.transcriptionEditTime??now);});
    const syncBytes=c=>new TextEncoder().encode(JSON.stringify({readerTranscription:c.readerTranscription,transcriptionEditedAt:c.transcriptionEditedAt,cut:c.cut})).length;
    const byteSize=prepared.byteSize+cards.reduce((n,c,i)=>n+(syncBytes(c)>syncBytes(prepared.cards[i])?syncBytes(c)-syncBytes(prepared.cards[i])+2:0),0);
    if(byteSize>MAX_DECK_BYTES)throw Error('Deck exceeds storage budget.');
    const newIds=new Set(cards.map(c=>c.id));
    if(newIds.size!==cards.length||cards.some(c=>priorById.has(c.id)&&priorById.get(c.id)!==c.logicalId))throw Error('Card identity collision during deck update.');
    const previous=await req(progress.index('byDeck').getAll(id));const oldIds=new Set(old?.cards.map(c=>c.id)||[]);
    const retained=cards.filter(c=>oldIds.has(c.id)).length;const restored=previous.filter(p=>newIds.has(p.cardId)&&!oldIds.has(p.cardId)).length;
    const lazy=bundle?.lazyMedia,hashes=lazy?.hashes,priorHashes=old?.bundle?.lazyMedia?.hashes;
    // Reuse only independently verified bytes. A filename alone is not proof
    // that an asset has remained unchanged across publisher releases.
    let cachedBytes=0,cachedDecoded=0,cachedCount=0;
    for(const key of await req(media.index('byDeck').getAllKeys(id))){const n=key[1];if(n!==CACHE_META&&hashes&&priorHashes&&Object.hasOwn(hashes,n)&&hashes[n]===priorHashes[n]){const a=await req(media.get(key));if(a?.sha256===hashes[n]&&a.blob instanceof Blob&&Number.isSafeInteger(a.decoded)&&prepared.byteSize+cachedBytes+a.blob.size<=MAX_DECK_BYTES&&cachedDecoded+a.decoded<=2*1024*1024*1024){cachedBytes+=a.blob.size;cachedDecoded+=a.decoded;cachedCount++;continue;}}media.delete(key);}
    for(const asset of prepared.assets)media.put({deckId:id,...asset});
    if(lazy)media.put({deckId:id,filename:CACHE_META,revision,definitionBytes:prepared.byteSize,bytes:cachedBytes,decoded:cachedDecoded,count:cachedCount});
    const preferences=((old?.cardPreferences||prepared.cardPreferences)?(old?.cardPreferences||validateCardPreferences(prepared.cardPreferences)).filter(p=>p.cardId!==prepared.deletePersonalCardId):null);
    // A restored backup brings its own progress records.
    const study=review?{preferences,continued:0,reviews:0}:await applyAnkiHistory(tx,id,cards,oldRows,preferences,now);
    const noteStyles={...(old?.noteStyles||{}),...(prepared.noteStyles||{})};
    decks.put({id,...(Object.keys(noteStyles).length?{noteStyles}:{}),revision,name:prepared.name,projectId:prepared.projectId,description:prepared.description,attribution:prepared.attribution,model:MODEL,createdAt:old?.createdAt||now,updatedAt:now,byteSize,orderSchema:1,cards,...(typeof prepared.projectSnapshot==='string'?{projectSnapshot:prepared.projectSnapshot}:{}),...(bundle?{bundle}:{}),...(study.preferences?{cardPreferences:study.preferences}:{})});
    if(review){for(const p of review.progress)progress.put({deckId:id,cardId:p.cardId,state:p.state});const history=store(tx,'history');for(const h of review.history)history.add({...h,deckId:id});}
    if(prepared.deletePersonalCardId)store(tx,'personalNotes').delete([id,prepared.deletePersonalCardId]);
    if(personal.length){const notes=store(tx,'personalNotes');const prior=await req(notes.index('byDeck').getAll(id));const incoming=new Set(personal.map(r=>r.cardId));const size=prior.filter(r=>!incoming.has(r.cardId)).reduce((n,r)=>n+noteBytes(r.blocks),0)+personal.reduce((n,r)=>n+noteBytes(r.blocks),0);if(size>MAX_DECK_NOTE_BYTES)throw Error('Personal notes exceed 64 MiB for this deck.');for(const r of personal)notes.put({deckId:id,...r,revision:crypto.randomUUID()});}
    // Historical progress is deliberately retained for archived cards.
    return {id,revision,retained,restored,newCards:prepared.cards.length-retained-restored,archived:oldIds.size-retained,count:prepared.cards.length,continued:study.continued,reviews:study.reviews};
  });
}
const queueLimits=(more,id,order)=>({new:more===true?Infinity:20,review:more===true?Infinity:200,burySiblings:more!==true,order:normalizeNewOrder(order),seed:id});
export async function deckSnapshot(id,now=Date.now(),more=false,order='curriculum'){assertBundleActive(id);
  return transaction(['decks','progress','history'],'readonly',async tx=>{
    const deck=await req(store(tx,'decks').get(id));if(!deck)throw Error('Study deck no longer exists.');
    if(deck.model!==MODEL)throw Error('Unsupported study scheduler version.');
    const progress=new Map((await req(store(tx,'progress').index('byDeck').getAll(id))).map(p=>[p.cardId,p.state]));
    const logs=await req(store(tx,'history').index('byDay').getAll([id,localDay(now)]));
    const prefs=preferenceMap(deck.cardPreferences),day=localDay(now),eligible=deck.cards.filter(c=>!isPaused(prefs.get(c.id),day));
    const queue=selectQueue(eligible,progress,logs,now,queueLimits(more,id,order));
    return {deck,progress,queue,pausedCount:deck.cards.length-eligible.length,todayReviewed:new Set(logs.map(l=>l.cardId))};
  });
}
// Network I/O is outside IndexedDB transactions. The revision is rechecked before
// committing each asset, so an older in-flight download cannot pollute a new deck.
const inFlightMedia=new Map();let runningMedia=0;const mediaWait=[];
async function mediaSlot(fn){if(runningMedia>=4)await new Promise(r=>mediaWait.push(r));else runningMedia++;try{return await fn();}finally{const next=mediaWait.shift();if(next)next();else runningMedia--;}}
async function fetchCachedMedia(deck,name){assertBundleActive(deck.id);
  if(!deck.bundle?.lazyMedia?.names.includes(name)||!portableName(name))throw Error('Saved media missing: '+name);
  const key=JSON.stringify([deck.id,deck.revision,name]);if(inFlightMedia.has(key))return inFlightMedia.get(key);
  const task=mediaSlot(async()=>{
    const cached=await transaction(['media'],'readonly',async tx=>{const ms=store(tx,'media'),meta=await req(ms.get([deck.id,CACHE_META]));if(meta?.revision!==deck.revision)throw Error('Deck changed. Refresh the session.');return req(ms.get([deck.id,name]));});if(cached?.blob)return cached.blob;
    const {downloadHostedMedia}=await import('./anki-study-bundles.js?v=122');const v=await downloadHostedMedia(deck.bundle,name);assertBundleActive(deck.id);
    // The small cache accounting record lives in the existing media store.
    // Do not rewrite the entire multi-megabyte deck for each downloaded asset.
    return transaction(['media'],'readwrite',async tx=>{const ms=store(tx,'media'),meta=await req(ms.get([deck.id,CACHE_META]));if(meta?.revision!==deck.revision)throw Error('Deck changed. Refresh the session.');const existing=await req(ms.get([deck.id,name]));if(existing?.blob)return existing.blob;const total=meta.bytes+v.blob.size,decoded=meta.decoded+v.decoded;if(meta.definitionBytes+total>MAX_DECK_BYTES||decoded>2*1024*1024*1024)throw Error('Bundled media exceeds storage budget.');ms.put({deckId:deck.id,filename:name,blob:v.blob,decoded:v.decoded,...(v.sha256?{sha256:v.sha256}:{})});ms.put({...meta,bytes:total,decoded,count:meta.count+1});return v.blob;});
  });inFlightMedia.set(key,task);try{return await task;}finally{inFlightMedia.delete(key);}
}
export async function mediaForCard(deckId,card,revision,{prefetch=false,stillCurrent=()=>true,deferVideo=false,onlyName=null}={}){assertBundleActive(deckId);const names=card.frontTokens&&card.backTokens?new Set([...tokenMedia(validTokens(card.frontTokens)),...tokenMedia(validTokens(card.backTokens))]):referencedMedia([card]);if(onlyName!==null&&!names.has(onlyName))throw Error('Media is not referenced by this card');for(const n of names)if(onlyName!==null?n!==onlyName:(prefetch||deferVideo)&&/\.mp4$/i.test(n))names.delete(n);const {deck,out,missing}=await transaction(['decks','media'],'readonly',async tx=>{const deck=await req(store(tx,'decks').get(deckId));if(!deck||deck.revision!==revision)throw Error('Deck changed. Refresh the session.');const out=new Map(),missing=[];for(const name of names){const row=await req(store(tx,'media').get([deckId,name]));if(row?.blob)out.set(name,row.blob);else missing.push(name);}return {deck,out,missing};});if(prefetch){for(const name of missing){if(!stillCurrent())break;out.set(name,await fetchCachedMedia(deck,name));}}else await Promise.all(missing.map(async name=>out.set(name,await fetchCachedMedia(deck,name))));return out;}
export async function prefetchCardMedia(deckId,cards,revision,stillCurrent=()=>true){for(const card of cards){if(!stillCurrent())return;try{await mediaForCard(deckId,card,revision,{prefetch:true,stillCurrent});}catch{return;}}}
export async function completeBundledMedia(id,{notify=()=>{},signal}={}){assertBundleActive(id);const deck=await transaction(['decks'],'readonly',tx=>req(store(tx,'decks').get(id)));if(!deck)throw Error('Deck not found.');const names=deck.bundle?.lazyMedia?.names;if(!names)return;const cached=new Set((await transaction(['media'],'readonly',tx=>req(store(tx,'media').index('byDeck').getAllKeys(id)))).map(k=>k[1]));let count=names.filter(n=>cached.has(n)).length;notify(count,names.length);const remaining=names.filter(n=>!cached.has(n));let at=0,failed=null;await Promise.all(Array.from({length:Math.min(4,remaining.length)},async()=>{while(!failed&&at<remaining.length){if(signal?.aborted){failed=Error('Media download cancelled. Cached files retained.');return;}const n=remaining[at++];try{await fetchCachedMedia(deck,n);notify(++count,names.length);}catch(e){failed=e;}}}));if(failed)throw failed;if(signal?.aborted)throw Error('Media download cancelled. Cached files retained.');const latest=await transaction(['decks'],'readonly',tx=>req(store(tx,'decks').get(id)));if(latest?.revision!==deck.revision)throw Error('Deck changed during download. Retry.');}
export async function recordReview(deckId,revision,cardId,expectedReps,grade,now=Date.now(),more=false,order='curriculum'){
  return commitReview(deckId,revision,cardId,expectedReps,grade,now,more,order,false);
}
// Explicitly opted-in voluntary review only. Normal scheduled reviews retain all queue checks.
export async function recordPracticeReview(deckId,revision,cardId,expectedReps,grade,now=Date.now()){
  return commitReview(deckId,revision,cardId,expectedReps,grade,now,false,'curriculum',true);
}
async function commitReview(deckId,revision,cardId,expectedReps,grade,now,more,order,practice){assertBundleActive(deckId);
  return transaction(['decks','progress','history'],'readwrite',async tx=>{
    const deck=await req(store(tx,'decks').get(deckId));if(!deck||deck.revision!==revision)throw Error('Deck was updated. Start a fresh review.');
    const card=deck.cards.find(c=>c.id===cardId);if(!card)throw Error('Card has been archived.');
    const prefs=preferenceMap(deck.cardPreferences),day=localDay(now);if(isPaused(prefs.get(cardId),day))throw Error('Card is paused. Resume it before rating.');
    const progressStore=store(tx,'progress'),history=store(tx,'history');
    const rows=await req(progressStore.index('byDeck').getAll(deckId));const progress=new Map(rows.map(p=>[p.cardId,p.state]));
    const before=progress.get(cardId)||newProgress(now);if(before.reps!==expectedReps)throw Error('Card was already reviewed in another tab. Refresh the session.');
    if(!practice){const logs=await req(history.index('byDay').getAll([deckId,localDay(now)]));
    const queue=selectQueue(deck.cards.filter(c=>!isPaused(prefs.get(c.id),day)),progress,logs,now,queueLimits(more,deckId,order));if(!queue.eligible.includes(cardId))throw Error('Review queue changed. Refresh the session.');}
    const after=reviewCard(before,grade,now);
    progressStore.put({deckId,cardId,state:after});history.add({deckId,cardId,siblingId:card.siblingId,label:card.label,day:localDay(now),at:now,grade,before,after,model:MODEL});return after;
  });
}
export async function historyForDeck(id,limit=100){assertBundleActive(id);return transaction(['history'],'readonly',tx=>new Promise((resolve,reject)=>{const rows=[],r=store(tx,'history').index('byDeck').openCursor(IDBKeyRange.only(id),'prev');r.onerror=()=>reject(r.error);r.onsuccess=()=>{const c=r.result;if(!c||rows.length>=limit)return resolve(rows);rows.push(c.value);c.continue();};}));}
export async function exportHistory(id){assertBundleActive(id);return transaction(['decks','progress','history'],'readonly',async tx=>{const {cardPreferences,...deck}=await req(store(tx,'decks').get(id));return {schema:1,model:MODEL,deck,progress:await req(store(tx,'progress').index('byDeck').getAll(id)),history:await req(store(tx,'history').index('byDeck').getAll(id))};});}

// Library management shares the study repository; no schema upgrade or history rewrite.
// Consistent read of deck, assets, and optional FSRS state in one transaction.
// Before v89 an editable copy retained the reserved deck's exact card IDs but
// discarded its bundle flag. Recover provenance only for exact ID/logical-ID
// matches with installed protected site cards. No writes or review changes.
async function recoverLegacyCopyProvenance(tx,deck){
 if(deck.bundle||!deck.cards.some(c=>c.provenance===undefined))return deck;
 const matches=new Map();for(const id of SITE_BUNDLES){const source=await req(store(tx,'decks').get('bundled:'+id));if(!source?.bundle||!isSiteBundle(source))continue;for(const c of source.cards)matches.set(JSON.stringify([c.id,c.logicalId]),{card:c,deck:source});}
 if(!matches.size)return deck;
 const cards=deck.cards.map(c=>{if(c.provenance!==undefined)return c;const source=matches.get(JSON.stringify([c.id,c.logicalId]));if(!source)return c;
 // Check all stored side content as well, not merely a potentially supplied ID.
 const sides=['front','back'];for(const side of sides){try{const a=validTokens(c[side+'Tokens']||parseGeneratedCardHtml(c[side])),b=validTokens(source.card[side+'Tokens']||parseGeneratedCardHtml(source.card[side]));if(JSON.stringify(a)!==JSON.stringify(b))return c;}catch{return c;}}
 return {...c,provenance:storedProvenance(source.card,source.deck)};});return {...deck,cards};
}
export async function readLibraryBackup(id,options={}){await completeBundledMedia(id,options);return transaction(['decks','media','progress','history','personalNotes'],'readonly',async tx=>{const raw=await req(store(tx,'decks').get(id));if(!raw)throw Error('Deck not found.');const deck=await recoverLegacyCopyProvenance(tx,raw);const assets=(await req(store(tx,'media').index('byDeck').getAll(id))).filter(a=>a.filename!==CACHE_META).map(({filename,blob})=>({filename,blob}));if(deck.bundle?.lazyMedia&&assets.length!==deck.bundle.lazyMedia.names.length)throw Error('Deck media changed during backup. Retry.');return {deck,assets,progress:await req(store(tx,'progress').index('byDeck').getAll(id)),history:await req(store(tx,'history').index('byDeck').getAll(id)),personalNotes:(await req(store(tx,'personalNotes').index('byDeck').getAll(id))).map(({cardId,blocks})=>({cardId,blocks}))};});}
// Caller must use prepareEditableBackup: it validates data, all media, the
// original project and history. The single transaction gives restore atomicity.
export async function saveRestoredBackup(prepared,review=null){if(!Array.isArray(prepared.cards)||!Array.isArray(prepared.assets)||prepared.cards.length>MAX_CARDS||(!prepared.cards.length&&prepared.assets.length))throw Error('Invalid backup content.');assertImportedDeck(prepared);return commitPreparedDeck(prepared,null,null,review);}
export async function readLibraryDeck(id,{complete=true,...options}={}){assertBundleActive(id);if(complete)await completeBundledMedia(id,options);return transaction(['decks','media'],'readonly',async tx=>{const raw=await req(store(tx,'decks').get(id));if(!raw)throw Error('Deck no longer exists.');const deck=await recoverLegacyCopyProvenance(tx,raw);const assets=(!complete&&deck.bundle?[]:await req(store(tx,'media').index('byDeck').getAll(id))).filter(a=>a.filename!==CACHE_META).map(({filename,blob})=>({filename,blob}));if(complete&&deck.bundle?.lazyMedia&&assets.length!==deck.bundle.lazyMedia.names.length)throw Error('Deck media changed during export. Retry.');return {deck,assets};});}
export async function renameLibraryDeck(target,name){name=text(name.trim(),'deck name',240);if(/[\x00-\x1f\x7f]/.test(name))throw Error('Invalid deck name.');return transaction(['decks'],'readwrite',async tx=>{const ds=store(tx,'decks'),d=await req(ds.get(target.id));if(!d||d.revision!==target.revision||d.bundle)throw Error('Deck changed or is protected.');let projectSnapshot=d.projectSnapshot;if(projectSnapshot){const p=JSON.parse(projectSnapshot);p.deck.name=name;projectSnapshot=JSON.stringify(p);}ds.put({...d,name,projectSnapshot,revision:crypto.randomUUID(),updatedAt:Date.now()});});}
export async function deleteLibraryDeck(target,{reset=false}={}){assertBundleActive(target.id);return transaction(['decks','media','progress','history','personalNotes'],'readwrite',async tx=>{const d=await req(store(tx,'decks').get(target.id));if(!d||d.revision!==target.revision||(!reset&&d.bundle))throw Error('Deck changed or is protected.');for(const name of (reset?['progress','history']:['media','progress','history','personalNotes'])){const st=store(tx,name);for(const key of await req(st.index('byDeck').getAllKeys(d.id)))st.delete(key);}if(!reset)store(tx,'decks').delete(d.id);else if(d.cards.some(c=>c.ankiState&&hasHistory(c.ankiState)))store(tx,'decks').put({...d,cards:d.cards.map(c=>c.ankiState?{...c,ankiState:withoutHistory(c.ankiState)}:c)});});}
export async function duplicateLibraryDeck(target,name){const {deck,assets}=await readLibraryDeck(target.id);if(deck.revision!==target.revision)throw Error('Deck changed. Refresh the library.');const projectId=crypto.randomUUID();let projectSnapshot;if(deck.projectSnapshot){const p=JSON.parse(deck.projectSnapshot);p.projectId=projectId;p.deck.name=name;projectSnapshot=JSON.stringify(p);}const cards=await Promise.all(deck.cards.map(async ({ankiState,...c})=>{const out={...c,provenance:storedProvenance(c,deck)};if(!deck.bundle){out.id=await independentId(projectId,c.id);out.modifiedAt=Math.floor(Date.now()/1000);if(c.ankiIdentity){out.ankiIdentity=validateAnkiIdentity({...c.ankiIdentity,guid:c.ankiIdentity.native?await ankiGuidForCardId(out.id):(await independentId(projectId,c.ankiIdentity.guid)).slice(0,20),mod:out.modifiedAt});if(!c.ankiIdentity.native)out.id=await importedAnkiCardId(out.ankiIdentity.guid,out.ankiIdentity.ord);}}return out;})),byteSize=cards.reduce((n,c)=>n+new TextEncoder().encode(JSON.stringify(c)).length,0)+assets.reduce((n,a)=>n+a.blob.size,0);if(byteSize>MAX_DECK_BYTES)throw Error('Deck exceeds 128 MiB.');return saveBuiltDeck({name:text(name.trim(),'deck name',240),projectId,description:deck.description,attribution:deck.attribution,cards,assets,byteSize,projectSnapshot,...(deck.noteStyles?{noteStyles:deck.noteStyles}:{})});}
// A direct field edit applies to the whole Anki note, including siblings.
// Composite edits are retained as local layouts, not silently guessed.
function synchronizeImportedNotes(previous,cards){
 const old=new Map(previous.map(c=>[c.logicalId,c])),groups=new Map(),positions=new Map(cards.map((c,i)=>[c.logicalId,i]));
 const current=c=>['front','back'].map(side=>tokensHtml(c[side+'Tokens']||parseGeneratedCardHtml(c[side])));
 for(const c of cards){const a=c.ankiIdentity;if(a?.recipe&&!a.recipe.cloze&&!a.recipe.occlusion){const list=groups.get(a.guid)||[];list.push(c);groups.set(a.guid,list);}}
 for(const list of groups.values()){
  const a=validateAnkiIdentity(list[0].ankiIdentity),fields=[...a.fields],edits=new Map();let changed=false,ambiguous=false;
  for(const c of list){const prev=old.get(c.logicalId);if(!prev)continue;const before=current(prev),after=current(c),t=a.recipe.templates[c.ankiIdentity.ord];const baseline=t.front!==null&&t.back!==null?[fields[t.front],fields[t.back]]:renderIdentitySides(a.recipe,c.ankiIdentity.ord,fields);if(JSON.stringify(before)!==JSON.stringify(baseline)){ambiguous=true;break;}
   if(JSON.stringify(c.ankiIdentity.fields)!==JSON.stringify(a.fields)){ambiguous=true;break;}
   for(let i=0;i<2;i++)if(before[i]!==after[i]){changed=true;const field=i?t.back:t.front;if(field===null||edits.has(field)&&edits.get(field)!==after[i]){ambiguous=true;break;}edits.set(field,after[i]);}
  }
  if(!changed||ambiguous)continue;
  for(const [field,value] of edits)fields[field]=value;
  const mod=Math.max(Math.floor(Date.now()/1000),...list.map(c=>c.ankiIdentity.mod+1));
  const updated=list.map(c=>{const t=a.recipe.templates[c.ankiIdentity.ord],sides=t.front!==null&&t.back!==null?[fields[t.front],fields[t.back]]:renderIdentitySides(a.recipe,c.ankiIdentity.ord,fields);return {...c,ankiIdentity:identityWithFields(c.ankiIdentity,fields,{mod}),frontTokens:validTokens(parseGeneratedCardHtml(sides[0])),backTokens:validTokens(parseGeneratedCardHtml(sides[1]))};});
  // Retain editor blocks on the directly edited card if still consistent;
  // a regenerated sibling layout invalidates its cached editor blocks.
  for(const c of updated){const i=positions.get(c.logicalId);if(JSON.stringify(current(cards[i]))!==JSON.stringify(current(c)))delete c.tpEditor;cards[i]=c;}
 }
 return cards;
}
export async function saveLibraryCards(target,cards,assets,{newPersonalBlocks=null,newPersonalLogicalId=null,deletePersonalCardId=null}={}){const transcriptionEditTime=Date.now();const {deck}=await readLibraryDeck(target.id);if(deck.bundle||deck.projectSnapshot||deck.revision!==target.revision)throw Error('Deck changed, is protected or belongs to the retired development editor.');cards=synchronizeImportedNotes(deck.cards,cards);const old=new Map(deck.cards.map(c=>[c.logicalId,c])),seen=new Set(),refs=new Set(),out=[];let byteSize=0,decoded=0;for(const c of cards){if(seen.has(c.logicalId))throw Error('Duplicate card.');seen.add(c.logicalId);const f=validTokens(c.frontTokens),b=validTokens(c.backTokens);if(!contentful(f)||!contentful(b))throw Error('Both sides need text or media.');const previous=old.get(c.logicalId);const id=previous?.id||(c.ankiIdentity?.recipe?await importedAnkiCardId(c.ankiIdentity.guid,c.ankiIdentity.ord):await studyCardIdForLogicalId(c.logicalId));const row={...c,provenance:storedProvenance(c,deck),id,front:tokensHtml(f),back:tokensHtml(b),frontTokens:f,backTokens:b,...(c.tpEditor!==undefined?{tpEditor:validateCardEditor(c.tpEditor,{front:f,back:b})}:{})};out.push(row);byteSize+=new TextEncoder().encode(JSON.stringify(row)).length;for(const n of cardMedia(row))refs.add(n);}const map=new Map(assets.map(a=>[a.filename,a.blob])),retained=[];for(const filename of refs){const blob=map.get(filename);if(!(blob instanceof Blob))throw Error('Missing media '+filename);const v=await validateMedia(filename,new Uint8Array(await blob.arrayBuffer()));decoded+=v.decoded;byteSize+=v.blob.size;retained.push({filename,blob:v.blob});}if(byteSize>MAX_DECK_BYTES||decoded>DECODED_MEDIA_LIMIT)throw Error('Deck media budget exceeded.');return saveBuiltDeck({name:deck.name,projectId:deck.projectId,description:deck.description,attribution:deck.attribution,cards:out,assets:retained,byteSize,transcriptionEditTime,...(newPersonalBlocks?.length?{personalNotes:[{cardId:out.find(c=>c.logicalId===newPersonalLogicalId).id,blocks:newPersonalBlocks}]}:{}),deletePersonalCardId},target);}

// ---- Whole-note editing. A note's fields are the only source of its cards.
// Returns the deck's cards with every card of the note rebuilt. Cards whose
// cloze number or field disappeared are removed; new ones are added after them.
export function rebuildNoteCards(cards,guid,fields,now=Date.now()){
 const mine=cards.filter(c=>c.ankiIdentity?.guid===guid&&c.ankiIdentity.recipe);if(!mine.length)throw Error('This card has no original Anki fields to edit.');
 const {recipe}=validateAnkiIdentity(mine[0].ankiIdentity),ords=noteOrdinals(recipe,fields);if(!ords.length)throw Error(recipe.cloze?'Mark at least one gap, for example {{c1::moku}}.':'The question side needs content.');
 const mod=Math.max(Math.floor(now/1000),...mine.map(c=>Math.max(c.ankiIdentity.mod,c.modifiedAt||0)+1)),byOrd=new Map(mine.map(c=>[c.ankiIdentity.ord,c]));
 const wanted=ords.map(ord=>{
  const prior=byOrd.get(ord),like=prior||mine[0],[front,back]=renderIdentitySides(recipe,ord,fields).map(html=>validTokens(parseGeneratedCardHtml(html)));
  if(!contentful(front)||!contentful(back))throw Error('Both the question and the answer need content.');
  const {tpEditor,readerTranscription,transcriptionEditedAt,cut,...rest}=like,type=prior?like.type:`anki-ordinal-${ord}`;
  const same=prior&&tokensHtml(front)===tokensHtml(validTokens(prior.frontTokens||parseGeneratedCardHtml(prior.front)))&&tokensHtml(back)===tokensHtml(validTokens(prior.backTokens||parseGeneratedCardHtml(prior.back)));
  const row={...rest,...(same&&tpEditor!==undefined?{tpEditor}:{}),...(prior&&cut?{cut}:{}),...(prior&&readerTranscription!==undefined?{readerTranscription,transcriptionEditedAt}:{}),type,logicalId:prior?like.logicalId:JSON.stringify([like.siblingId,type]),label:prior?like.label:recipeTemplate(recipe,ord).name,frontTokens:front,backTokens:back,modifiedAt:mod,ankiIdentity:identityWithFields(like.ankiIdentity,fields,{ord,mod})};
  if(!prior){delete row.id;delete row.ankiState;delete row.sourceCardId;if(row.packageTemplateName)row.packageTemplateName=recipeTemplate(recipe,ord).name;}
  return row;
 });
 const out=[],kept=new Map(wanted.map(c=>[c.ankiIdentity.ord,c])),added=wanted.filter(c=>!byOrd.has(c.ankiIdentity.ord)),last=mine.at(-1);
 for(const c of cards){if(!mine.includes(c)){out.push(c);continue;}const next=kept.get(c.ankiIdentity.ord);if(next)out.push(next);if(c===last)out.push(...added);}
 return {cards:out,added:added.length,removed:mine.length-(wanted.length-added.length)};
}
const withTokens=deck=>deck.cards.map(c=>({...c,frontTokens:validTokens(c.frontTokens||parseGeneratedCardHtml(c.front)),backTokens:validTokens(c.backTokens||parseGeneratedCardHtml(c.back))}));
export async function saveNoteFields(target,guid,fields,assets){
 const {deck}=await readLibraryDeck(target.id);if(deck.revision!==target.revision)throw Error('The deck changed in another tab. Reopen the note.');
 const {cards,added,removed}=rebuildNoteCards(withTokens(deck),guid,fields);return {...await saveLibraryCards(target,cards,assets),added,removed};
}
// Notes created here use this application's own note types, with fixed IDs, so
// they never touch a note type that already exists in someone's collection.
export async function createNoteCards(kind,fields,tags=''){
 const recipe=createdNoteRecipe(kind),guid=(await digest(crypto.randomUUID())).slice(0,20),modelId=1000000000000+parseInt((await digest('nanpa-linja-n:anki-builder:v1:note-type:'+kind)).slice(0,12),16),siblingId=JSON.stringify(['note',guid]);
 const seed={ankiIdentity:validateAnkiIdentity({guid,ord:0,modelId,mod:0,recipe,fields}),siblingId,type:'anki-ordinal-0',logicalId:JSON.stringify([siblingId,'anki-ordinal-0']),label:recipe.templates[0].name,moduleId:'',tags,provenance:localProvenance({deck:{origin:APPLICATION_URL}}),frontTokens:[],backTokens:[]};
 // The seed only supplies the shared values; it is replaced by real cards.
 const {cards}=rebuildNoteCards([seed],guid,fields);return cards.map(({id,...c})=>c);
}
export async function addNote(target,kind,fields,assets,tags=''){
 const {deck}=await readLibraryDeck(target.id);if(deck.revision!==target.revision)throw Error('The deck changed in another tab. Reopen it.');
 const cards=await createNoteCards(kind,fields,tags);return {...await saveLibraryCards(target,[...withTokens(deck),...cards],assets),added:cards.length,guid:cards[0].ankiIdentity.guid};
}

// Reordering changes only the deck record. Media and review stores are untouched.
// A revision check prevents overwriting an edit made in another tab.
export async function reorderLibraryCards(target,orderedIds){
  if(!Array.isArray(orderedIds)||orderedIds.length>MAX_CARDS)throw Error('Invalid card order.');
  return transaction(['decks'],'readwrite',async tx=>{
    const ds=store(tx,'decks'),deck=await req(ds.get(target.id));
    if(!deck||deck.bundle||deck.projectSnapshot||deck.revision!==target.revision)throw Error('Deck changed or is protected. Reopen the deck.');
    const byId=new Map(deck.cards.map(c=>[c.id,c]));
    if(orderedIds.length!==deck.cards.length||new Set(orderedIds).size!==orderedIds.length||orderedIds.some(id=>!byId.has(id)))throw Error('Invalid card order.');
    if(orderedIds.every((id,i)=>deck.cards[i].id===id))return {id:deck.id,revision:deck.revision,count:deck.cards.length};
    const revision=crypto.randomUUID();ds.put({...deck,revision,updatedAt:Date.now(),cards:orderedIds.map(id=>byId.get(id))});
    return {id:deck.id,revision,count:deck.cards.length};
  });
}

/* Private annotation transactions never alter deck revisions or scheduler records. */
export async function readPersonalNotes(deckId,cardId){
 return transaction(['personalNotes'],'readonly',async tx=>{const r=await req(store(tx,'personalNotes').get([deckId,cardId]));return {blocks:r?.blocks||[],revision:r?.revision||null};});
}
export async function savePersonalNotes(deckId,cardId,input,expectedRevision){
 if(!validNoteCardId(cardId))throw Error('Invalid card identity.');const blocks=await validatePersonalBlocks(input);
 return transaction(['decks','personalNotes'],'readwrite',async tx=>{
  const d=await req(store(tx,'decks').get(deckId));if(!d?.cards.some(c=>c.id===cardId))throw Error('Card no longer exists. Copy your notes before closing.');
  const notes=store(tx,'personalNotes'),old=await req(notes.get([deckId,cardId]));if((old?.revision||null)!==expectedRevision)throw Error('Personal notes changed in another tab. Copy your changes before reopening.');
  const all=await req(notes.index('byDeck').getAll(deckId));if(all.filter(r=>r.cardId!==cardId).reduce((n,r)=>n+noteBytes(r.blocks),0)+noteBytes(blocks)>MAX_DECK_NOTE_BYTES)throw Error('Personal notes exceed 64 MiB for this deck.');
  const revision=crypto.randomUUID();if(blocks.length)notes.put({deckId,cardId,blocks,revision});else notes.delete([deckId,cardId]);return {blocks,revision:blocks.length?revision:null};
 });
}
export async function personalCardList(deckId){assertBundleActive(deckId);return transaction(['decks'],'readonly',async tx=>{const d=await req(store(tx,'decks').get(deckId));if(!d)throw Error('Deck is not installed.');return {name:d.name,cards:d.cards.map((c,i)=>({id:c.id,label:`${i+1}. ${String(c.frontTokens?c.frontTokens.filter(t=>t.kind==='text').map(t=>t.text).join(' '):c.front).replace(/\s+/g,' ').slice(0,200)||c.label}`}))};});}
export async function personalCardPreview(deckId,cardId){assertBundleActive(deckId);const item=await transaction(['decks'],'readonly',async tx=>{const d=await req(store(tx,'decks').get(deckId)),card=d?.cards.find(c=>c.id===cardId);if(!card)throw Error('Referenced card is unavailable.');return {card,revision:d.revision,name:d.name};});const media=await mediaForCard(deckId,item.card,item.revision,{deferVideo:true});return {...item,media,loadVideo:async name=>(await mediaForCard(deckId,item.card,item.revision,{onlyName:name})).get(name)};}

// These writes share the deck transaction with reviews and edits. The deck revision
// is deliberately unchanged: preferences do not change authored content.
export async function readCardPreference(deckId,cardId){assertBundleActive(deckId);return transaction(['decks'],'readonly',async tx=>{const d=await req(store(tx,'decks').get(deckId));if(!d?.cards.some(c=>c.id===cardId))throw Error('Card no longer exists.');return cardPreference(d.cardPreferences,cardId);});}
export async function updateCardPreference(deckId,cardId,action){assertBundleActive(deckId);return transaction(['decks'],'readwrite',async tx=>{const ds=store(tx,'decks'),d=await req(ds.get(deckId));if(!d?.cards.some(c=>c.id===cardId))throw Error('Card no longer exists.');const {rows,preference}=changeCardPreference(d.cardPreferences,cardId,action,localDay());ds.put({...d,cardPreferences:rows});return preference;});}
export async function personalNoteFilterIds(deckId,scope){assertBundleActive(deckId);return transaction(['personalNotes'],'readonly',async tx=>new Set((await req(store(tx,'personalNotes').index('byDeck').getAll(deckId))).filter(r=>noteMatches(r.blocks,scope)).map(r=>r.cardId)));}

// Reader snapshot is deliberately metadata-only; load individual PNGs on demand.
function assertReaderDeck(deck){if(!deck||deck.bundle||deck.projectSnapshot)throw Error('Editable deck no longer available.');}
function readerPngs(card){return validTokens(card.frontTokens||parseGeneratedCardHtml(card.front)).filter(t=>t.kind==='image'&&/\.png$/i.test(t.filename));}
export async function readReaderDeck(id){return transaction(['decks'],'readonly',async tx=>{const deck=await req(store(tx,'decks').get(id));assertReaderDeck(deck);const cards=deck.cards.flatMap((c,index)=>{const images=readerPngs(c);return images.length?[{id:c.id,index,images,backTokens:validTokens(c.backTokens||parseGeneratedCardHtml(c.back)),readerTranscription:c.readerTranscription||null,transcriptionEditedAt:transcriptionClock(c),tpEditor:c.tpEditor?{back:c.tpEditor.back}:null}]:[];});return {id:deck.id,name:deck.name,revision:deck.revision,totalCards:deck.cards.length,cards};});}
export async function readReaderImage(id,revision,cardId,filename){return transaction(['decks','media'],'readonly',async tx=>{const deck=await req(store(tx,'decks').get(id));assertReaderDeck(deck);if(deck.revision!==revision)throw Error('Deck changed. Refresh Reader.');const card=deck.cards.find(c=>c.id===cardId);if(!card||!readerPngs(card).some(t=>t.filename===filename))throw Error('Image no longer available.');const row=await req(store(tx,'media').get([id,filename]));if(!(row?.blob instanceof Blob)||row.blob.type!=='image/png')throw Error('PNG media unavailable.');return row.blob;});}
// Strict compare-and-swap: no stale draft can overwrite a changed image or
// card. Reader may refresh and retry only after checking its source and target.
export async function saveReaderTranscription({deckId,revision,cardId,text,resolution=null,editedAt=null}){
 return transaction(['decks','media'],'readwrite',async tx=>{
  const ds=store(tx,'decks'),deck=await req(ds.get(deckId));assertReaderDeck(deck);
  if(deck.revision!==revision)throw Error('Deck changed. Refresh and verify the source image and transcription before retrying.');
  const i=deck.cards.findIndex(c=>c.id===cardId);if(i<0||!readerPngs(deck.cards[i]).length)throw Error('Card or PNG no longer available.');
  const previous=deck.cards[i],cards=deck.cards.slice();
  if(editedAt!==null&&(!Number.isSafeInteger(editedAt)||editedAt<0||editedAt<transcriptionClock(previous)))throw Error('A newer Anki transcription is available. Refresh and retry.');
  if(previous.ankiIdentity?.recipe?.cloze||previous.ankiIdentity?.recipe?.occlusion)throw Error('Cloze and image occlusion note transcriptions require a field-aware edit in the Builder.');
  const patched=patchReaderTranscription({...previous,frontTokens:validTokens(previous.frontTokens||parseGeneratedCardHtml(previous.front)),backTokens:validTokens(previous.backTokens||parseGeneratedCardHtml(previous.back))},text,resolution);
  cards[i]=patched;
  synchronizeImportedNotes(deck.cards,cards);
  const refs=c=>new Set(['front','back'].flatMap(side=>tokenMedia(validTokens(c[side+'Tokens']||parseGeneratedCardHtml(c[side])))));
  const sameRefs=(a,b)=>a.size===b.size&&[...a].every(n=>b.has(n));
  const patchedRefs=refs(patched),removed=[...refs(previous)].filter(n=>!patchedRefs.has(n));
  const enc=new TextEncoder();let delta=0;
  for(let j=0;j<cards.length;j++){
   const old=deck.cards[j],c=cards[j];if(c===old)continue;
   if(old.tpEditor!==undefined&&c.tpEditor===undefined)throw Error('This shared-note update would discard editor metadata. Edit it in the Builder instead.');
   // The direct patch may remove first-block attachments. A shared-note
   // rewrite must not introduce any additional reference changes.
   if(!sameRefs(refs(c),j===i?patchedRefs:refs(old)))throw Error('This imported note edit would change media references outside the edited block. Edit it in the Builder instead.');
   const f=validTokens(c.frontTokens||parseGeneratedCardHtml(c.front)),b=validTokens(c.backTokens||parseGeneratedCardHtml(c.back));
   if(!contentful(f)||!contentful(b))throw Error('Both sides need content.');
   if(j===i&&(JSON.stringify(f)!==JSON.stringify(patched.frontTokens)||JSON.stringify(b)!==JSON.stringify(patched.backTokens)))throw Error('Imported note cannot represent this transcription without changing its layout.');
   // Refuse ambiguous composite note edits rather than diverging from Anki fields.
   if(j===i&&old.ankiIdentity?.recipe&&!old.ankiIdentity.recipe.cloze&&JSON.stringify(old.ankiIdentity.fields)===JSON.stringify(c.ankiIdentity?.fields)&&tokensHtml(b)!==tokensHtml(validTokens(old.backTokens||parseGeneratedCardHtml(old.back))))throw Error('Imported note layout is ambiguous. Edit it in the Builder instead.');
   const row={...c,frontTokens:f,backTokens:b,front:tokensHtml(f),back:tokensHtml(b),modifiedAt:Math.max(Math.floor(Date.now()/1000),(old.modifiedAt||old.ankiIdentity?.mod||0)+1)};
   if(row.front.length>256*1024||row.back.length>256*1024)throw Error('Card exceeds the export text limit.');
   if(row.tpEditor!==undefined)row.tpEditor=validateCardEditor(row.tpEditor,{front:f,back:b});
   const stamped=stampTranscription(old,row,j===i?(editedAt??Date.now()):Date.now());
   cards[j]=stamped;delta+=enc.encode(JSON.stringify(stamped)).length-enc.encode(JSON.stringify(old)).length;
  }
  assertIdentityPairs(cards);
  // Delete only assets actually detached by this patch and no longer used
  // anywhere in the deck. Preserve any references in original note fields too.
  // The card, asset deletion and byte accounting commit atomically.
  if(removed.length){
   const retained=new Set(cards.flatMap(c=>[...refs(c)]));
   const fields=cards.flatMap(c=>c.ankiIdentity?.fields||[]);
   const media=store(tx,'media');
   for(const filename of removed){
    if(retained.has(filename)||fields.some(f=>f.includes(filename)))continue;
    const key=[deckId,filename],asset=await req(media.get(key));
    if(asset?.blob instanceof Blob){delta-=asset.blob.size;media.delete(key);}
   }
  }
  const byteSize=deck.byteSize+delta;if(!Number.isFinite(byteSize)||byteSize>MAX_DECK_BYTES)throw Error('Deck exceeds storage budget.');
  const next=crypto.randomUUID();ds.put({...deck,cards,byteSize,revision:next,updatedAt:Date.now()});return {id:deckId,cardId,revision:next};
 });
}
