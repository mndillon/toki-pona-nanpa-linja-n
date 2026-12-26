import {isBundleInactive,assertBundleActive,rememberBundleAvailability} from './anki-bundle-availability.js?v=96';
/* Only publisher-maintained manifest-listed APKGs or extracted portable TSVs. */
import {listDecks,installBundledDeck} from './anki-study-storage.js?v=115';
import {prepareBuilderApkg} from './anki-study-apkg.js?v=115';
import {prepareHostedStudyTsv,prepareHostedStudyDefinitions} from './anki-interchange.js?v=115';
import {validateMedia} from './anki-interchange-media.js?v=115';
import {portableName} from './anki-study-data.js?v=115';
const MAX_PACK=132*1024*1024,MAX_MANIFEST=64*1024;
const hex=/^[a-f0-9]{64}$/;
export async function sha256(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}
function decodeJson(bytes){return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
// Publisher paths are relative to study/, with only safe ASCII segments.
// Reject URL syntax, dot segments, encoded separators and absolute paths.
function validBundleFile(file){
  return typeof file==='string'&&file.length<=512&&file.split('/').every(part=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,180}$/.test(part)&&!part.includes('..'))&&/\.(?:apkg|tsv)$/.test(file);
}
function bundleDirectory(file){return file.slice(0,file.lastIndexOf('/')+1);}
export function validateManifest(m){
  if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).length!==2||m.schemaVersion!==1||!Array.isArray(m.decks)||m.decks.length>32)throw Error('Unsupported study manifest.');
  const ids=new Set(),files=new Set();for(const d of m.decks){
    if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['id','version','file','sha256','name','format','mediaBase','cardCount','description','definitionSha256','mediaIndex','mediaIndexSha256','active','hidden'].includes(k))||('active' in d&&typeof d.active!=='boolean')||('hidden' in d&&typeof d.hidden!=='boolean')||typeof d.id!=='string'||!/^[-a-z0-9]{1,64}$/.test(d.id)||ids.has(d.id)||!Number.isSafeInteger(d.version)||d.version<1||!validBundleFile(d.file)||(!['apkg','tsv'].includes(d.format??'apkg'))||!d.file.endsWith('.'+(d.format??'apkg'))||((d.format==='tsv')?d.mediaBase!==bundleDirectory(d.file)+'media/':Object.hasOwn(d,'mediaBase'))||('cardCount' in d&&(!Number.isSafeInteger(d.cardCount)||d.cardCount<1||d.cardCount>22000))||('description' in d&&(typeof d.description!=='string'||d.description.length>8192))||('definitionSha256' in d&&(d.format!=='tsv'||typeof d.definitionSha256!=='string'||!hex.test(d.definitionSha256)))||('mediaIndex' in d&&(d.format!=='tsv'||typeof d.mediaIndex!=='string'||d.mediaIndex!==bundleDirectory(d.file)+'media-index.json'||typeof d.mediaIndexSha256!=='string'||!hex.test(d.mediaIndexSha256)||d.sha256))||('mediaIndexSha256' in d&&!('mediaIndex' in d))||d.file.includes('..')||files.has(d.file)||('sha256' in d&&(typeof d.sha256!=='string'||!hex.test(d.sha256)))||('name' in d&&(typeof d.name!=='string'||!d.name.trim()||d.name.length>240)))throw Error('Invalid or duplicate manifest deck entry.');ids.add(d.id);files.add(d.file);
  }return m;
}
async function boundedFetch(url,max,fetcher,timeout){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);try{
    const r=await fetcher(url.href,{cache:'no-cache',credentials:'same-origin',redirect:'error',signal:controller.signal});if(!r.ok||r.redirected||(r.url&&r.url!==url.href))throw Error(`Cannot load ${url.pathname.split('/').pop()} (HTTP ${r.status}).`);
    const declared=r.headers.get('content-length');if(declared&&Number(declared)>max)throw Error('Study download exceeds the size limit.');if(!r.body?.getReader)throw Error('Streaming study downloads are not supported by this browser.');
    const reader=r.body.getReader(),chunks=[];let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw Error('Study download exceeds the size limit.');chunks.push(value);}}catch(e){controller.abort();try{await reader.cancel();}catch{}throw e;}finally{reader.releaseLock();}
    const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}return bytes;
  }finally{clearTimeout(timer);}
}
// Only fixed same-origin manifest path and validated relative publisher paths.
export async function syncBundledDecks({base=new URL('./anki-deck-builder-data/study/',document.baseURI),fetcher=globalThis.fetch,notify=()=>{}}={}){
  const manifestUrl=new URL('anki-study-manifest.json',base);if(!['https:','http:'].includes(base.protocol)||base.username||base.password||(typeof location!=='undefined'&&base.origin!==location.origin))throw Error('Bundled decks require the website origin.');
  const manifest=validateManifest(decodeJson(await boundedFetch(manifestUrl,MAX_MANIFEST,fetcher,12000))),installed=new Map((await listDecks()).map(d=>[d.id,d]));
  rememberBundleAvailability(manifest.decks);const result={installed:0,updated:0,current:0,errors:[]};for(const entry of manifest.decks){if(entry.active===false)continue;try{
    const old=installed.get(`bundled:${entry.id}`);if(old?.bundle?.version>entry.version){result.current++;continue;}
    if(old?.bundle?.version===entry.version){if(entry.sha256&&old.bundle.sha256!==entry.sha256)throw Error('Version must increase when content changes.');if(old.orderSchema===1){result.current++;continue;}}
    notify(`Installing bundled study deck ${entry.id} (v${entry.version})…`);
    const isTsv=entry.format==='tsv';
    const bytes=await boundedFetch(new URL(entry.file,base),isTsv?32*1024*1024:MAX_PACK,fetcher,90000);
    let hash=await sha256(bytes),prepared;
    if(isTsv){
      const hashes=[];
      const registry=decodeJson(await boundedFetch(new URL('../anki-manifest.json',base),128*1024,fetcher,12000));
      prepared=await prepareHostedStudyTsv(bytes,entry.file.split('/').pop(),registry,async name=>{
        const asset=await boundedFetch(new URL(entry.mediaBase+name,base),10*1024*1024,fetcher,90000);
        hashes.push([name,await sha256(asset)]);return asset;
      });
      hash=await sha256(new TextEncoder().encode(JSON.stringify([hash,hashes.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0)])));
    }
    if(entry.sha256&&hash!==entry.sha256)throw Error('Bundled deck checksum mismatch.');if(old?.bundle?.version===entry.version&&old.bundle.sha256!==hash)throw Error('Version must increase when content changes.');
    if(!isTsv)prepared=await prepareBuilderApkg(bytes);const saved=await installBundledDeck(prepared,{...entry,sha256:hash});if(saved.skipped)result.current++;else if(old)result.updated++;else result.installed++;
  }catch(e){result.errors.push(`${entry.id}: ${e.message}`);}}
  return result;
}

// Discovery is metadata-only. Existing installations are left untouched until
// the user opens a particular deck. Old manifests need no schema migration.
let catalogue=new Map(),discovery=null,discovered=false;const openings=new Map();
const baseUrl=()=>new URL('./anki-deck-builder-data/study/',document.baseURI);
function checkedBase(base){if(!['https:','http:'].includes(base.protocol)||base.username||base.password||(typeof location!=='undefined'&&base.origin!==location.origin))throw Error('Bundled decks require the website origin.');return base;}
export async function discoverBundledDecks({base=baseUrl(),fetcher=globalThis.fetch}={}){if(discovery)return discovery;discovery=(async()=>{checkedBase(base);const m=validateManifest(decodeJson(await boundedFetch(new URL('anki-study-manifest.json',base),MAX_MANIFEST,fetcher,12000)));rememberBundleAvailability(m.decks);catalogue=new Map(m.decks.filter(e=>e.active!==false).map(e=>['bundled:'+e.id,{entry:e,base,fetcher}]));return m;})();try{return await discovery;}finally{discovery=null;discovered=true;}}
const defaultNames={'nanpa-practice':'Nanpa-linja-n Practice','toki-pona-vocabulary':'Toki Pona Vocabulary'};
export async function listAvailableDecks(){const saved=await listDecks(),byId=new Map(saved.filter(d=>!isBundleInactive(d.id)&&(!d.bundle||discovered||!discovery)).map(d=>[d.id,d]));for(const [id,{entry:e}] of catalogue){if(isBundleInactive(id))continue;const d=byId.get(id);if(d)byId.set(id,{...d,availableVersion:e.version});else byId.set(id,{id,name:e.name||defaultNames[e.id]||e.id,cardCount:e.cardCount??null,description:e.description||'',bundle:{id:e.id,version:e.version,hidden:e.hidden===true},availableVersion:e.version,availableOnly:true});}return [...byId.values()].sort((a,b)=>a.name.localeCompare(b.name));}
export async function ensureBundledDeck(id,{notify=()=>{},definitionsOnly=false}={}){if(!id?.startsWith('bundled:'))return;if(discovery)try{await discovery;}catch{}assertBundleActive(id);if(openings.has(id))return openings.get(id);const work=(async()=>{
 let old=(await listDecks()).find(d=>d.id===id);if(!catalogue.has(id)&&!old){await discoverBundledDecks();}assertBundleActive(id);const source=catalogue.get(id);if(!source){if(old)return;throw Error('Bundled deck is not available. Refresh when online.');}const {entry,base,fetcher}=source;
 if(definitionsOnly&&(entry.format!=='tsv'||entry.sha256)){if(old)return;throw Error('Open this deck first to view its credits; its package requires media verification.');}
 if(old?.bundle?.version>entry.version||old?.bundle?.version===entry.version&&old.orderSchema===1){if((entry.sha256||entry.definitionSha256)&&old.bundle.version===entry.version&&old.bundle.sha256!==(entry.sha256||entry.definitionSha256))throw Error('Version must increase when content changes.');return;}
 try{notify('Loading '+(entry.name||defaultNames[entry.id]||entry.id)+' — card definitions…');const isTsv=entry.format==='tsv',bytes=await boundedFetch(new URL(entry.file,base),isTsv?32*1024*1024:MAX_PACK,fetcher,90000);let hash=await sha256(bytes),prepared,lazyMedia;
 if(isTsv){const registry=decodeJson(await boundedFetch(new URL('../anki-manifest.json',base),128*1024,fetcher,12000));if(!entry.sha256){if(entry.definitionSha256&&hash!==entry.definitionSha256)throw Error('Bundled definitions checksum mismatch.');prepared=await prepareHostedStudyDefinitions(bytes,entry.file.split('/').pop(),registry);lazyMedia={mediaBase:entry.mediaBase,names:prepared.mediaNames};if(entry.mediaIndex){const indexBytes=await boundedFetch(new URL(entry.mediaIndex,base),2*1024*1024,fetcher,12000);if(await sha256(indexBytes)!==entry.mediaIndexSha256)throw Error('Bundled media index checksum mismatch.');const hashes=decodeJson(indexBytes);if(!hashes||typeof hashes!=='object'||Array.isArray(hashes)||Object.keys(hashes).length!==prepared.mediaNames.length||prepared.mediaNames.some(n=>!Object.hasOwn(hashes,n)||typeof hashes[n]!=='string'||!hex.test(hashes[n])))throw Error('Bundled media index does not match definitions.');lazyMedia.hashes=hashes;}}else{ // Legacy combined checksum requires all media; retain its original verification semantics.
 const hashes=[];notify('Verifying legacy bundled checksum — downloading media…');prepared=await prepareHostedStudyTsv(bytes,entry.file.split('/').pop(),registry,async name=>{const b=await boundedFetch(new URL(entry.mediaBase+name,base),10*1024*1024,fetcher,90000);hashes.push([name,await sha256(b)]);return b;});hash=await sha256(new TextEncoder().encode(JSON.stringify([hash,hashes.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0)])));}}
 else prepared=await prepareBuilderApkg(bytes);
 if(entry.sha256&&hash!==entry.sha256)throw Error('Bundled deck checksum mismatch.');assertBundleActive(id);await installBundledDeck(prepared,{...entry,sha256:hash,...(lazyMedia?{lazyMedia}:{})});notify('Deck ready. Media loads as needed.');
 }catch(e){assertBundleActive(id);if(old){notify('Update unavailable: '+e.message+'. Using saved deck.');return;}throw e;}
 })();openings.set(id,work);try{return await work;}finally{openings.delete(id);}}
export async function downloadHostedMedia(bundle,name){assertBundleActive('bundled:'+bundle?.id);const path=bundle?.lazyMedia?.mediaBase;if(!portableName(name)||typeof path!=='string'||path.includes('..')||! /^(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*media\/$/.test(path)||!bundle.lazyMedia.names.includes(name))throw Error('Invalid bundled media reference.');const source=catalogue.get('bundled:'+bundle.id);const base=checkedBase(source?.base||baseUrl()),fetcher=source?.fetcher||globalThis.fetch;
 // A newer manifest may serve changed files at the same path. Do not mix
 // uncached assets from a newer release into an older cached definition set.
 if(source&&source.entry.version!==bundle.version&&!bundle.lazyMedia.hashes)throw Error('A different deck version is available. Reopen the deck before downloading media.');
 const url=new URL(path+name,base),bytes=await boundedFetch(url,10*1024*1024,fetcher,30000);const expected=bundle.lazyMedia.hashes?.[name];if(expected&&await sha256(bytes)!==expected)throw Error('Media checksum mismatch: '+name);const validated=await validateMedia(name,bytes);assertBundleActive('bundled:'+bundle.id);return {...validated,...(expected?{sha256:expected}:{})};}
