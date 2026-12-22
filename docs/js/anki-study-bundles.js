/* Only publisher-maintained manifest-listed APKGs or extracted portable TSVs. */
import {listDecks,installBundledDeck} from './anki-study-storage.js?v=92';
import {prepareBuilderApkg} from './anki-study-apkg.js?v=92';
import {prepareHostedStudyTsv} from './anki-interchange.js?v=92';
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
    if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['id','version','file','sha256','name','format','mediaBase'].includes(k))||typeof d.id!=='string'||!/^[-a-z0-9]{1,64}$/.test(d.id)||ids.has(d.id)||!Number.isSafeInteger(d.version)||d.version<1||!validBundleFile(d.file)||(!['apkg','tsv'].includes(d.format??'apkg'))||!d.file.endsWith('.'+(d.format??'apkg'))||((d.format==='tsv')?d.mediaBase!==bundleDirectory(d.file)+'media/':Object.hasOwn(d,'mediaBase'))||d.file.includes('..')||files.has(d.file)||('sha256' in d&&(typeof d.sha256!=='string'||!hex.test(d.sha256)))||('name' in d&&(typeof d.name!=='string'||!d.name.trim()||d.name.length>240)))throw Error('Invalid or duplicate manifest deck entry.');ids.add(d.id);files.add(d.file);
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
  const result={installed:0,updated:0,current:0,errors:[]};for(const entry of manifest.decks){try{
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
