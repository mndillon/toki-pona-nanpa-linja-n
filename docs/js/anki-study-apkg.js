import {APPROVED_ANKI_ASSETS,checkApprovedAnkiAsset} from './anki-approved-font.js?v=119';
import {PROVENANCE_COLUMNS,provenanceFromImport} from './anki-provenance.js?v=119';
/* Reader for the exact STORE ZIP / schema-11 Basic export emitted by this
 * site's builder. Never expose as a general APKG import API. No templates,
 * CSS, SQL commands, review history or external URLs from the package run. */
import {crc32} from './simple-zip.js';
import {COLLECTION_SCHEMA,referencedMedia} from './anki-package-exporter.js?v=119';
import {readLegacyCollection} from './anki-binary-records.js?v=119';
import {validateMedia} from './anki-interchange-media.js?v=119';
import {prepareBuiltDeck} from './anki-study-storage.js?v=119';
const MAX=128*1024*1024, ITEM=16*1024*1024, DBMAX=32*1024*1024, COUNT=22000;
const check=(condition,message)=>{if(!condition)throw Error(message);};
const decoder=new TextDecoder('utf-8',{fatal:true});
const text=(v,max,label,empty=false)=>{check(typeof v==='string'&&v.length<=max&&(empty||v.trim())&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v),`Invalid ${label}.`);return v;};
const types=new Map(Object.entries({'general':'General text card','general-reverse':'General reverse card','visual-recognition':'Sitelen → meaning','visual-production':'Meaning → sitelen','number-to-hash':'Number → compact code','hash-to-number':'Compact code → number','strict-to-number':'Strict proper name → number','number-to-audio':'Number → pronunciation','number-to-full':'Number → full cartouche','number-to-abbreviated':'Number → abbreviated cartouche','abbreviated-to-number':'Abbreviated cartouche → number','number-to-proper-name':'Number → proper name','audio-to-number':'Audio → number','proper-name-to-number':'Proper name → number','full-cartouche-to-number':'Full cartouche → number'}));
// No inflate, ZIP64, extra fields, descriptors, path traversal, or overlapping
// entries. Validate both directory and local headers, lengths and CRCs.
export function readBuilderZip(bytes){
  check(bytes instanceof Uint8Array&&bytes.length>=22&&bytes.length<=MAX+4*1024*1024,'Invalid builder archive size.');
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true),end=bytes.length-22;
  check(u32(end)===0x06054b50&&u16(end+4)===0&&u16(end+6)===0&&u16(end+20)===0,'Unsupported ZIP ending.');
  const count=u16(end+10),cd=u32(end+16);check(count>=2&&count<=44002&&u16(end+8)===count&&cd+u32(end+12)===end,'Invalid ZIP directory.');
  const files=new Map();let p=cd,local=0,total=0;
  for(let i=0;i<count;i++){
    check(p+46<=end&&u32(p)===0x02014b50,'Invalid ZIP directory entry.');
    const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),size=u32(p+24),n=u16(p+28),offset=u32(p+42);
    check(flags===0x800&&method===0&&u32(p+20)===size&&n>0&&n<=32&&u16(p+30)===0&&u16(p+32)===0&&u16(p+34)===0&&p+46+n<=end&&offset===local,'Unsupported builder ZIP entry.');
    const name=decoder.decode(bytes.subarray(p+46,p+46+n));
    check(/^(?:collection\.anki2|media|0|[1-9][0-9]{0,5})$/.test(name)&&!files.has(name),'Unexpected or duplicate archive filename.');
    total+=size;check(total<=MAX&&size<=(name==='collection.anki2'?DBMAX:ITEM),'Oversized archive content.');
    check(local+30+n+size<=cd&&u32(local)===0x04034b50&&u16(local+6)===flags&&u16(local+8)===method&&u32(local+14)===crc&&u32(local+18)===size&&u32(local+22)===size&&u16(local+26)===n&&u16(local+28)===0,'Invalid ZIP local header.');
    check(decoder.decode(bytes.subarray(local+30,local+30+n))===name,'ZIP filename mismatch.');
    const data=bytes.subarray(local+30+n,local+30+n+size);check(crc32(data)===crc,'ZIP checksum mismatch.');files.set(name,data);local+=30+n+size;p+=46+n;
  }
  check(p===end&&local===cd&&files.has('collection.anki2')&&files.has('media'),'Incomplete builder archive.');return files;
}
function object(v,label){check(v&&typeof v==='object'&&!Array.isArray(v),`Invalid ${label}.`);return v;}
function decodeDescription(s){return text(s||'',32768,'deck description',true).replace(/<br>/g,'\n').replace(/&(amp|lt|gt|quot|#39);/g,(_,k)=>({'amp':'&','lt':'<','gt':'>','quot':'"','#39':"'"})[k]);}
export async function prepareBuilderApkg(bytes){
  const files=readBuilderZip(bytes),collection=files.get('collection.anki2');
  check(collection.length>=100&&decoder.decode(collection.subarray(0,16))==='SQLite format 3\0','Invalid SQLite header.');
  const mapping=object(JSON.parse(decoder.decode(files.get('media'))),'media manifest'),media=new Map();
  check(Object.keys(mapping).length===files.size-2,'Media mapping mismatch.');
  const mappedNames=new Set();for(const [k,name] of Object.entries(mapping)){
    check(/^(?:0|[1-9][0-9]{0,5})$/.test(k)&&files.has(k)&&typeof name==='string'&&!mappedNames.has(name),'Invalid or duplicate media mapping.');mappedNames.add(name);
    if(Object.hasOwn(APPROVED_ANKI_ASSETS,name)){check(await checkApprovedAnkiAsset(name,files.get(k)),'Unrecognised application font resource.');continue;}
    check(/^(?:0|[1-9][0-9]{0,5})$/.test(k)&&files.has(k)&&typeof name==='string'&&/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,199}\.(?:png|jpe?g|webp|gif|wav|mp3|mp4|m4a|ogg|oga|opus)$/.test(name)&&!name.includes('..')&&!media.has(name),'Unsupported media mapping.');media.set(name,(await validateMedia(name,files.get(k))).blob);
  }
  const db=readLegacyCollection(collection);
  // Match the exact builder schema without executing any schema text.
  const expected=COLLECTION_SCHEMA.split(';').map(x=>x.trim()).filter(Boolean).map(x=>x.replace(/\s+/g,' ')).sort();
  const actual=db.schema.map(r=>r[4]).filter(x=>typeof x==='string').map(x=>x.replace(/\s+/g,' ').trim()).sort();
  check(JSON.stringify(expected)===JSON.stringify(actual),'Not the builder SQLite schema.');
  let project,cards,attribution;
  {
    const col=db.col[0];
    const models=object(JSON.parse(text(col[9],128*1024,'model metadata')),'models'),decks=object(JSON.parse(text(col[10],128*1024,'deck metadata')),'decks');
    const m=Object.values(models)[0],v2=m?.name==='Anki Study & Deck Builder Basic v2',columns=v2?['Front','Back',...PROVENANCE_COLUMNS]:['Front','Back'];check(Object.keys(models).length===1&&(v2||m?.name==='nanpa-linja-n Builder Basic v1')&&m.type===0&&Number.isSafeInteger(m.id)&&Array.isArray(m.flds)&&m.flds.length===columns.length&&m.flds.every((f,i)=>f.name===columns[i]&&f.ord===i)&&m.tmpls?.length===1&&m.tmpls[0].ord===0&&m.tmpls[0].qfmt==='{{Front}}'&&m.tmpls[0].afmt==='{{FrontSide}}<hr id=answer>{{Back}}','Unsupported builder note type or template.');
    const n=db.notes.length,c=db.cards.length;check(n>0&&n<=COUNT&&c===n,'Unsupported card count.');
    const notesById=new Map(db.notes.map(row=>[row[0],row]));
    const data=db.cards.map(c=>{const n=notesById.get(c[1]);check(n,'Missing card note.');return [n[1],n[5],n[6],n[2],c[2],c[3],n[0]];});
    check(data.length===n&&new Set(data.map(r=>r[4])).size===1&&new Set(data.map(r=>r[6])).size===n,'Unsupported deck hierarchy or card mapping.');
    const did=data[0][4];check(Number.isSafeInteger(did)&&Object.hasOwn(decks,String(did)),'Missing deck metadata.');const deck=decks[String(did)];check(deck?.id===did,'Invalid deck metadata.');
    const description=decodeDescription(deck.desc),notes=[],guids=new Set();cards=[];
    for(const [guid,tags,flds,mid,_,ord] of data){
      check(typeof guid==='string'&&/^[a-f0-9]{20}$/.test(guid)&&!guids.has(guid)&&mid===m.id&&ord===0,'Unexpected builder card identity.');guids.add(guid);
      const directions=text(tags,32768,'card tags',true).split(/\s+/).filter(t=>t.startsWith('card_')&&types.has(t.slice(5)));check(directions.length===1,'Missing or ambiguous card direction.');const type=directions[0].slice(5);
      check(typeof flds==='string'&&flds.length<=512*1024+1+(v2?512*1024:0),'Oversized card fields.');const f=flds.split('\x1f');check(f.length===columns.length,'Unexpected card field count.');
      const provenance=v2?provenanceFromImport({headers:columns,values:f,used:new Set([0,1]),tags,onOmission:()=>{throw Error('Invalid builder provenance.');}}):undefined;
      notes.push({id:guid,curriculumId:'',source:'',nanpaFormat:false});cards.push({noteId:guid,type,tags,label:types.get(type),front:text(f[0],256*1024,'front'),back:text(f[1],256*1024,'back'),...(provenance!==undefined?{provenance}:{})});
    }
    project={projectId:`builder-apkg-${did}`,deck:{name:text(deck.name,240,'deck name'),description:description.slice(0,8192)},notes};attribution=description;
  }
  const required=referencedMedia(cards);check(required.size===media.size&&[...required].every(n=>media.has(n)),'Media references do not match archive.');
  return prepareBuiltDeck(project,cards,media,attribution);
}
