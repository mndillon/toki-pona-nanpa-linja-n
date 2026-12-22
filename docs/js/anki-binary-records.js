/* Restricted SQLite rowid-table storage reader. No SQL runtime. See sqlite.org/fileformat.html.
 * Only UTF-8, rollback-format, non-reserved pages, ordinary table B-trees.
 * All sizes bounded; index B-trees, views, triggers and free pages are never traversed. */
import {protoFields,protoInt,protoText} from './anki-modern-package.js?v=1';
const fail=m=>{throw Error('Binary collection: '+m);};
const ck=(c,m)=>{if(!c)fail(m);};
const utf8=new TextDecoder('utf-8',{fatal:true});
const MAX=32*1024*1024, ROW=512*1024, ROWS=22000;
function vi(b,p,end){let n=0n;for(let i=0;i<9;i++){ck(p<end,'truncated varint');const x=b[p++];n=(n<<BigInt(i===8?8:7))|BigInt(i===8?x:x&127);if(i===8||x<128)return [n,p];}fail('varint');}
const num=(n,max=Number.MAX_SAFE_INTEGER)=>{ck(n>=0n&&n<=BigInt(max),'integer out of bounds');return Number(n);};
function record(b){let [h,p]=vi(b,0,b.length);const end=num(h,b.length);ck(end>=p,'record header');let at=end,out=[];while(p<end){let s;[s,p]=vi(b,p,end);s=num(s,ROW*2+13);ck(out.length<128,'too many columns');let len=s<12?[0,1,2,3,4,6,8,8,0,0,0,0][s]:Math.floor((s-12)/2);ck(s!==10&&s!==11&&at+len<=b.length,'invalid record serial type');let x=null;if(s>=12){const q=b.subarray(at,at+len);x=s%2?utf8.decode(q):q.slice();}else if(s===7)x=new DataView(b.buffer,b.byteOffset+at,8).getFloat64(0);else if(s===8||s===9)x=s-8;else if(s){let v=0n;for(let i=0;i<len;i++)v=(v<<8n)|BigInt(b[at+i]);v=BigInt.asIntN(len*8,v);x=v>=BigInt(Number.MIN_SAFE_INTEGER)&&v<=BigInt(Number.MAX_SAFE_INTEGER)?Number(v):v;}out.push(x);at+=len;}ck(p===end&&at===b.length,'record length mismatch');return out;}
function readCollection(b,modernAllowed){
 ck(b instanceof Uint8Array&&b.length>=512&&b.length<=MAX,'size');const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=p=>v.getUint16(p),u32=p=>v.getUint32(p);
 ck(utf8.decode(b.subarray(0,16))==='SQLite format 3\0','signature');const size=u16(16)===1?65536:u16(16),pages=b.length/size;ck(size>=512&&size<=65536&&(size&(size-1))===0&&Number.isInteger(pages)&&pages===u32(28),'page size/count');ck(b[18]===1&&b[19]===1&&b[20]===0&&b[21]===64&&b[22]===32&&b[23]===32&&u32(44)===4&&u32(56)===1,'unsupported header (requires UTF-8 schema format 4, rollback journal)');
 let payloadBudget=0;const visited=new Set();function claim(n){ck(Number.isInteger(n)&&n>=1&&n<=pages&&!visited.has(n),'invalid or repeated page');visited.add(n);return (n-1)*size;}
 function table(root,maxRows=ROWS,indexTree=false){const output=[];function page(n,depth){ck(depth<=24,'B-tree depth');const base=claim(n),end=base+size,p=base+(n===1?100:0),kind=b[p],leaf=kind===(indexTree?10:13);ck(leaf||kind===(indexTree?2:5),'unsupported B-tree type');const head=leaf?8:12,count=u16(p+3),ptr=p+head,content=u16(p+5)||65536;ck(ptr+count*2<=end&&content>=ptr+count*2-base&&content<=size,'cell directory');const spans=[],cellOffsets=new Set();for(let i=0;i<count;i++){const c=base+u16(ptr+i*2);ck(c>=base+content&&c<end&&!cellOffsets.has(c),'cell pointer');cellOffsets.add(c);let q=c;if(!leaf){ck(q+4<=end,'child pointer');const child=u32(q);q+=4;if(!indexTree){let unused;[unused,q]=vi(b,q,end);spans.push([c,q]);page(child,depth+1);continue;}page(child,depth+1);}let pl,id;[pl,q]=vi(b,q,end);if(!indexTree)[id,q]=vi(b,q,end);const len=num(pl,ROW);payloadBudget+=len;ck(payloadBudget<=MAX,'total payload limit');const rowid=indexTree?null:Number(BigInt.asIntN(64,id));ck(indexTree||Number.isSafeInteger(rowid),'rowid');const X=indexTree?Math.floor((size-12)*64/255)-23:size-35,M=Math.floor((size-12)*32/255)-23,K=M+(len-M)%(size-4),local=len<=X?len:K<=X?K:M;ck(local>=0&&q+local+(local<len?4:0)<=end,'cell payload');const payload=new Uint8Array(len);payload.set(b.subarray(q,q+local));q+=local;let at=local;if(at<len){let next=u32(q);q+=4;while(at<len){const off=claim(next),take=Math.min(size-4,len-at);next=u32(off);payload.set(b.subarray(off+4,off+4+take),at);at+=take;}ck(next===0,'extra overflow page');}spans.push([c,q]);ck(output.length<maxRows,'row limit');output.push(indexTree?record(payload):[rowid,...record(payload)]);}
 spans.sort((a,b)=>a[0]-b[0]);for(let i=1;i<spans.length;i++)ck(spans[i-1][1]<=spans[i][0],'overlapping cells');if(!leaf)page(u32(p+8),depth+1);}
 page(root,0);if(!indexTree)for(let i=1;i<output.length;i++)ck(output[i-1][0]<output[i][0],'unordered or duplicate rowid');return output;}
 const schema=table(1,1024).map(r=>r.slice(1));
 const defs={col:'id crt mod scm ver dty usn ls conf models decks dconf tags',notes:'id guid mid mod usn tags flds sfld csum flags data',cards:'id nid did ord mod usn type queue due ivl factor reps lapses left odue odid flags data'};
 function read(name,fields,indexTree=false,maxRows=ROWS){
  const rows=schema.filter(r=>r[0]==='table'&&r[1]===name&&r[2]===name);ck(rows.length===1,'missing or ambiguous '+name);const [,,,root,sql]=rows[0];ck(typeof sql==='string'&&sql.length<8192,'schema definition');
  const clean=sql.replace(/--[^\r\n]*/g,'').replace(/\/\*[\s\S]*?\*\//g,'');
  const m=/^\s*create\s+table\s+["`\[]?([a-z_]+)["`\]]?\s*\(([\s\S]*)\)\s*(without\s+rowid)?\s*;?\s*$/i.exec(clean);ck(m&&m[1].toLowerCase()===name&&!!m[3]===indexTree,'unsupported table definition: '+name);
  let body=m[2];if(indexTree){const tail=/,\s*primary\s+key\s*\(\s*ntid\s*,\s*ord\s*\)\s*$/i;ck(tail.test(body),'unsupported primary key');body=body.replace(tail,'');}
  const parts=body.split(',').map(x=>x.trim().split(/\s+/)[0].replace(/^["`\[]|["`\]]$/g,'').toLowerCase());ck(parts.join(' ')===fields,'unsupported column layout: '+name);
  return table(root,maxRows,indexTree).map(row=>{if(indexTree){ck(row.length===parts.length,'unexpected index row layout');return row;}const [id,...r]=row;ck(r.length===parts.length&&r[0]===null,'unexpected row layout');r[0]=id;return r;});
 }
 const result={};for(const [name,fields] of Object.entries(defs))result[name]=read(name,fields,false,name==='col'?1:ROWS);
 const ver=result.col[0]?.[4];ck(result.col.length===1&&(ver===11||modernAllowed&&ver===18),'unsupported Anki collection schema (requires schema 11 or 18)');
 if(ver===18){
  const models=Object.create(null),decks=Object.create(null);
  const named=(id,name)=>Number.isSafeInteger(id)&&id>0&&typeof name==='string'&&name.length>0&&name.length<=240;
  for(const [id,name,mtime,usn,config] of read('notetypes','id name mtime_secs usn config',false,1024)){ck(named(id,name)&&!Object.hasOwn(models,id),'invalid notetype');models[id]={id,name,type:protoInt(protoFields(config),1,1),flds:[],tmpls:[]};}
  for(const [id,ord,name,config] of read('fields','ntid ord name config',true)){ck(Object.hasOwn(models,id)&&Number.isInteger(ord)&&ord>=0&&ord<60&&typeof name==='string'&&name.length<=100&&name.trim()&&config instanceof Uint8Array,'invalid field');const f=models[id].flds;ck(f.length===ord,'unordered or duplicate field');f.push({ord,name});}
  for(const [id,ord,name,mtime,usn,config] of read('templates','ntid ord name mtime_secs usn config',true)){ck(Object.hasOwn(models,id)&&Number.isInteger(ord)&&ord>=0&&ord<100&&typeof name==='string'&&name.length<=100&&name.trim(),'invalid template');const t=models[id].tmpls;ck(t.length===ord,'unordered or duplicate template');const f=protoFields(config);t.push({ord,name,qfmt:protoText(f,1),afmt:protoText(f,2)});}
  for(const [id,name,mtime,usn,common,kind] of read('decks','id name mtime_secs usn common kind',false,22000)){ck(named(id,name)&&!Object.hasOwn(decks,id),'invalid deck');const fields=protoFields(kind),normal=fields.filter(f=>f.tag===1&&f.wire===2);ck(normal.length<=1,'invalid normal deck metadata');const desc=normal.length?protoText(protoFields(normal[0].value),4):'';decks[id]={id,name:name.replace(/\x1f/g,'::'),desc};}
  result.col[0][9]=JSON.stringify(models);result.col[0][10]=JSON.stringify(decks);
 }
 return {...result,schema};
}
export function readLegacyCollection(b){return readCollection(b,false);}
export function readAnkiCollection(b){return readCollection(b,true);}
