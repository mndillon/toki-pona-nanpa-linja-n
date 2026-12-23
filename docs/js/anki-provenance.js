/* Provenance is inert, bounded text. It is not a licence determination or a
 * claim of authorship. Imported metadata is never interpreted as card markup. */
import {extractTextMedia,entities} from './anki-interchange-html.js?v=106';
export const APPLICATION_URL='https://www.nanpa-linja-n.com/anki-deck-builder.html';
export const PROVENANCE_LIMIT=65536;
export const PROVENANCE_FIELD='Original metadata';
export const PROVENANCE_COLUMNS=['Origin','Exported via','Author','Source','Licence','Copyright','Attribution',PROVENANCE_FIELD];
const MAX_VALUE=8192, enc=new TextEncoder();
const keys=['origin','exportedVia','author','source','licence','copyright','attribution','description','sourceDeck','noteGuid','noteType','cardTemplate','sourceCardId'];
const limits={origin:2048,exportedVia:2048,attribution:32768,description:8192,sourceDeck:240,noteGuid:240,noteType:240,cardTemplate:100,sourceCardId:240};
const ck=(c,m)=>{if(!c)throw Error('Provenance: '+m);};
const plainRecord=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const controls=/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
function text(v,max=MAX_VALUE){ck(typeof v==='string'&&v.length<=max&&!controls.test(v),'invalid or oversized text');return v;}
export function validateProvenance(v){
 ck(plainRecord(v)&&Object.keys(v).every(k=>keys.includes(k)||k==='fields'||k==='exportHistory'),'invalid metadata record');
 const out={};for(const k of keys)if(Object.hasOwn(v,k)&&v[k]!=='')out[k]=text(v[k],limits[k]||MAX_VALUE);
 if(Object.hasOwn(v,'fields')){ck(Array.isArray(v.fields)&&v.fields.length<=64,'invalid original fields');const seen=new Set(),a=[];for(const f of v.fields){ck(plainRecord(f)&&Object.keys(f).length===2&&Object.hasOwn(f,'name')&&Object.hasOwn(f,'value'),'invalid original field');const name=text(f.name,100),value=text(f.value);ck(name.trim(),'empty field name');const key=JSON.stringify([name,value]);if(value&&!seen.has(key)){seen.add(key);a.push({name,value});}}if(a.length)out.fields=a;}
 if(Object.hasOwn(v,'exportHistory')){ck(Array.isArray(v.exportHistory)&&v.exportHistory.length<=32,'invalid exporter history');const values=[...new Set(v.exportHistory.map(x=>text(x,2048)).filter(Boolean))];if(values.length)out.exportHistory=values;}
 ck(enc.encode(JSON.stringify(out)).length<=PROVENANCE_LIMIT,'metadata exceeds 64 KiB');return out;
}
const aliases={origin:'origin','original origin':'origin','exported via':'exportedVia','exportedvia':'exportedVia','exported-via':'exportedVia',author:'author','original author':'author',creator:'author',source:'source','source url':'source','original source':'source',licence:'licence',license:'licence',copyright:'copyright',attribution:'attribution',credits:'attribution',description:'description','deck description':'description'};
const key=s=>s.trim().toLowerCase();
export function recognisedMetadata(name){return Object.hasOwn(aliases,key(name))||key(name)===key(PROVENANCE_FIELD)||key(name)==='provenance';}
// All imported markup is stripped through the existing inert tokenizer. URLs
// in text remain text. Never resolve a reference or load a resource here.
export function metadataText(value,html=true){
 text(value,262144);if(html===false)return value;
 return extractTextMedia(value,true,()=>null,{discardedMarkup:0},{preserveLinks:true}).map(t=>t.kind==='text'?t.text:t.kind==='br'?'\n':'').join('').trim();
}
const unique=a=>[...new Set(a.filter(Boolean))];
function tagValues(tags,prefix){return unique(String(tags||'').split(/\s+/).filter(t=>t.toLowerCase().startsWith(prefix)).map(t=>t.slice(prefix.length)).filter(v=>v.length<=2048&&!controls.test(v)));}
export function provenanceFromImport({headers,values,used=new Set(),html=true,base={},tags='',onOmission=()=>{}}){
 let out={};const imported=[];
 const add=(k,value)=>{if(!value)return;try{const next=validateProvenance({...out,[k]:value});out=next;}catch{onOmission();}};
 // A portable export stores the structured record as plain TSV JSON; an
 // APKG stores the same JSON as HTML-escaped text in a hidden note field.
 for(let i=0;i<headers.length;i++)if([key(PROVENANCE_FIELD),'provenance'].includes(key(headers[i]))&&values[i]){
  try{const raw=html===false?values[i]:entities(values[i]);ck(raw.length<=PROVENANCE_LIMIT,'metadata size');const record=JSON.parse(raw);for(const k of ['internalCardId','internalLogicalId','internalSiblingId','internalType'])delete record[k];const p=validateProvenance(record);out=validateProvenance({...p,...out,fields:[...(out.fields||[]),...(p.fields||[])],exportHistory:unique([...(out.exportHistory||[]),...(p.exportHistory||[])])});}catch{onOmission();imported.push(i);}
 }
 for(let i=0;i<headers.length;i++){
  const name=headers[i],role=Object.hasOwn(aliases,key(name))?aliases[key(name)]:null,v=values[i];if(!v)continue;
  if([key(PROVENANCE_FIELD),'provenance'].includes(key(name))&&!imported.includes(i))continue;
  if(!role&&used.has(i))continue;
  try{const value=metadataText(v,html);if(!value)continue;const max=role?limits[role]||MAX_VALUE:MAX_VALUE;text(value,max);
   if(role&&!out[role])add(role,value);
   else if(!role||out[role]!==value){const field={name:text(name,100),value};add('fields',[...(out.fields||[]),field]);}
  }catch{onOmission();}
 }
 for(const [k,v] of Object.entries(base))if(!out[k]&&v){try{add(k,metadataText(String(v),k==='description'));}catch{onOmission();}}
 const origins=tagValues(tags,'origin::');if(!out.origin&&origins.length===1)add('origin',origins[0]);
 const exports=tagValues(tags,'exported-via::');if(!out.exportedVia&&exports.length===1)add('exportedVia',exports[0]);
 const history=unique([...(out.exportHistory||[]),...exports.filter(x=>x!==out.exportedVia)]);if(history.length)add('exportHistory',history);
 return validateProvenance(out);
}
export function localProvenance(project,attribution=''){
 const d=project?.deck||{};return validateProvenance({origin:d.origin||'',author:d.author||'',description:d.description||'',attribution:String(attribution||'').slice(0,32768)});
}
// In older stored native cards there was no origin flag. Do not infer it for
// cards known to have come through the importer; only known local content.
export const SITE_BUNDLES=Object.freeze(['nanpa-practice','toki-pona-vocabulary']);
export function isSiteBundle(deck){return SITE_BUNDLES.includes(deck.bundle?.id)||SITE_BUNDLES.some(id=>deck.id==='bundled:'+id);}
export function storedProvenance(card,deck){
 const knownBundle=isSiteBundle(deck);
 const context={description:String(deck.description||'').slice(0,MAX_VALUE),attribution:String(deck.attribution||'').slice(0,32768)};
 if(card.provenance!==undefined){const p=validateProvenance(card.provenance);if(!knownBundle)return p;
  // The protected site deck is a site publication, not a claim of authorship.
  // Retain a conflicting supplied origin separately rather than erasing it.
  if(p.origin&&p.origin!==APPLICATION_URL)p.fields=[...(p.fields||[]),{name:'Previous origin',value:p.origin}];
  return validateProvenance({...context,...p,origin:APPLICATION_URL});
 }
 let native={};try{if(deck.projectSnapshot)native=JSON.parse(deck.projectSnapshot).deck||{};}catch{}
 const knownLocal=!!deck.projectSnapshot&&!card.sourceNoteId&&!card.sourceCardId&&!card.packageDeck&&!card.sourceDeck&&!card.packageTemplate;
 return validateProvenance({...context,origin:knownBundle?APPLICATION_URL:knownLocal?(native.origin??APPLICATION_URL):'',author:knownLocal?native.author||'':'',sourceDeck:card.packageDeck||card.sourceDeck||'',noteGuid:card.packageTemplate?card.sourceNoteId||'':'',cardTemplate:card.packageTemplateName||'',sourceCardId:card.sourceCardId||''});
}
export function exportProvenance(card,project,attribution=''){
 const p=card.provenance===undefined?localProvenance(project,attribution):validateProvenance(card.provenance);
 const history=unique([...(p.exportHistory||[]),...(p.exportedVia&&p.exportedVia!==APPLICATION_URL?[p.exportedVia]:[])]);
 return validateProvenance({...p,exportedVia:APPLICATION_URL,exportHistory:history});
}
export function exportTags(tags,provenance){
 const list=String(tags||'').trim().split(/\s+/).filter(Boolean);list.push('exported-via::'+APPLICATION_URL);
 if(provenance.origin&&!/\s/.test(provenance.origin))list.push('origin::'+provenance.origin);
 const out=unique(list).join(' ');text(out,8192);return out;
}
export function apkgMetadataValues(p){return [p.origin||'',p.exportedVia||'',p.author||'',p.source||'',p.licence||'',p.copyright||'',p.attribution||'',JSON.stringify(p)];}
