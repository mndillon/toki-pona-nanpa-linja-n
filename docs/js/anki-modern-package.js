/* Data-only modern Anki metadata. Protocol Buffers subset: no schema or code
 * supplied by the archive is loaded. Field numbers from Anki's public
 * import_export.proto and notetypes.proto. */
const ck=(b,m)=>{if(!b)throw Error('Modern APKG: '+m);};
const utf8=new TextDecoder('utf-8',{fatal:true});
const MiB=1024*1024;
export function protoFields(bytes,max=512*1024,maxFields=10000){
 ck(bytes instanceof Uint8Array&&bytes.length<=max,'protobuf size limit');let at=0;const out=[];
 const varint=()=>{let n=0n;for(let i=0;i<10;i++){ck(at<bytes.length,'truncated protobuf varint');const b=bytes[at++];ck(i!==9||b<=1,'protobuf varint overflow');n|=BigInt(b&127)<<BigInt(i*7);if(b<128)return n;}throw Error('Modern APKG: protobuf varint overflow');};
 const number=n=>{ck(n<=BigInt(Number.MAX_SAFE_INTEGER),'protobuf integer range');return Number(n);};
 while(at<bytes.length){ck(out.length<maxFields,'protobuf field count');const key=number(varint()),tag=Math.floor(key/8),wire=key%8;ck(tag>0&&tag<536870912,'invalid protobuf tag');let value;
  if(wire===0)value=varint();else if(wire===2){const n=number(varint());ck(n<=bytes.length-at,'protobuf length');value=bytes.subarray(at,at+n);at+=n;}else if(wire===1||wire===5){const n=wire===1?8:4;ck(n<=bytes.length-at,'protobuf fixed field length');value=bytes.subarray(at,at+n);at+=n;}else throw Error('Modern APKG: unsupported protobuf wire type');out.push({tag,wire,value});
 }return out;
}
function one(fields,tag,wire,required=false){const list=fields.filter(f=>f.tag===tag);ck(list.length<=1&&(!required||list.length===1)&&list.every(f=>f.wire===wire),'invalid protobuf field '+tag);return list[0]?.value;}
export function protoText(fields,tag,max=512*1024){const b=one(fields,tag,2);if(!b)return '';ck(b.length<=max,'protobuf text too long');return utf8.decode(b);}
export function protoInt(fields,tag,max=Number.MAX_SAFE_INTEGER){const n=one(fields,tag,0)??0n;ck(n<=BigInt(max),'protobuf integer out of range');return Number(n);}
export function modernMediaIndex(bytes){
 const entries=protoFields(bytes,2*MiB,10000),out=[];let total=0;
 for(const field of entries){ck(field.tag===1&&field.wire===2,'invalid media manifest');const f=protoFields(field.value,2048,16),path=protoText(f,1,512),size=protoInt(f,2,0xffffffff),sha1=one(f,3,2,true);ck(path&&sha1.length===20&&!f.some(x=>x.tag===255),'invalid media entry');out.push({index:String(out.length),path,size,sha1});}
 return out;
}
export function packageVersion(bytes){return protoInt(protoFields(bytes,1024,16),1,3);}
let decoderReady=null;
// Trusted, site-local Go decoder; no archive-provided code or URLs. A worker
// owns this instance and can be terminated by the existing import time limit.
async function loadDecoder(){
 if(!decoderReady)decoderReady=(async()=>{
  await import('./anki-zstd-runtime.js?v=1');
  const go=new globalThis.Go();
  const url=new URL('./anki-zstd.wasm?v=1',import.meta.url);
  const response=await fetch(url,{credentials:'same-origin',redirect:'error'});
  ck(response.ok,'cannot load local Zstandard decoder');
  const reader=response.body?.getReader();ck(reader,'decoder streaming unavailable');let total=0;const chunks=[];
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;ck(total<=4*MiB,'decoder size limit');chunks.push(value);}}catch(e){try{await reader.cancel();}catch{}throw e;}finally{reader.releaseLock();}
  const data=new Uint8Array(total);let at=0;for(const c of chunks){data.set(c,at);at+=c.length;}
  const {instance}=await WebAssembly.instantiate(data,go.importObject);void go.run(instance).catch(()=>{});
  ck(typeof globalThis.ankiDecodeZstdBounded==='function','decoder initialization failed');return globalThis.ankiDecodeZstdBounded;
 })().catch(e=>{decoderReady=null;throw e;});return decoderReady;
}
export async function decodeZstd(bytes,max,exact=null){
 ck(bytes instanceof Uint8Array&&bytes.length>=4&&bytes.length<=32*MiB&&Number.isSafeInteger(max)&&max>=0&&max<=32*MiB,'compressed size limit');
 ck(new DataView(bytes.buffer,bytes.byteOffset,4).getUint32(0,true)===0xfd2fb528,'invalid Zstandard frame');
 const decode=await loadDecoder(),out=decode(bytes,max);ck(out instanceof Uint8Array,typeof out==='string'?out:'decompression failed');ck(out.length<=max&&(exact===null||out.length===exact),'decompressed size mismatch');return out;
}
export async function checkMediaSha1(bytes,expected){const actual=new Uint8Array(await crypto.subtle.digest('SHA-1',bytes));ck(actual.length===expected.length&&actual.every((v,i)=>v===expected[i]),'media checksum mismatch');}
