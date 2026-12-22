import {crc32} from './simple-zip.js';
export const ZIP_LIMIT=128*1024*1024, TOTAL_LIMIT=128*1024*1024;
const ck=(c,m)=>{if(!c)throw Error('ZIP: '+m);};
const utf8=new TextDecoder('utf-8',{fatal:true});
// No paths are ever materialised on a filesystem. Reject ambiguous paths.
export function safePath(n){return typeof n==='string'&&n.length<=512&&!/[\\:\x00-\x1f\x7f]/.test(n)&&!n.startsWith('/')&&n.split('/').every(p=>p&&p!=='.'&&p!=='..');}
export async function inflateBounded(bytes,format,max,exact=null){
 if(typeof DecompressionStream!=='function')throw Error('This browser does not support bounded decompression.');
 const r=new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)).getReader();let total=0;const chunks=[];
 try{for(;;){const {done,value}=await r.read();if(done)break;total+=value.length;ck(total<=max,'decompressed size limit');chunks.push(value);}ck(exact===null||total===exact,'decompressed size mismatch');}catch(e){try{await r.cancel();}catch{}throw e;}finally{r.releaseLock();}
 const out=new Uint8Array(total);let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}return out;
}
export function inspectZip(b){
 ck(b instanceof Uint8Array&&b.length>=22&&b.length<=ZIP_LIMIT,'archive size');const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true);let e=b.length-22;
 for(;e>=Math.max(0,b.length-65557);e--)if(u32(e)===0x06054b50&&e+22+u16(e+20)===b.length)break;
 ck(e>=Math.max(0,b.length-65557),'missing end record');ck(u16(e+4)===0&&u16(e+6)===0,'multi-disk archive');const count=u16(e+10),cd=u32(e+16);ck(count>0&&count<=12000&&u16(e+8)===count&&cd+u32(e+12)===e,'central directory');
 const entries=new Map(),names=new Set(),spans=[];let p=cd;
 for(let i=0;i<count;i++){
  ck(p+46<=e&&u32(p)===0x02014b50,'directory entry');const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),compressed=u32(p+20),size=u32(p+24),n=u16(p+28),x=u16(p+30),comment=u16(p+32),off=u32(p+42);ck(n>0&&n<=512&&p+46+n+x+comment<=e&&u16(p+34)===0&&off+30<=cd,'directory bounds');const name=utf8.decode(b.subarray(p+46,p+46+n));const dir=name.endsWith('/'),clean=dir?name.slice(0,-1):name;ck(safePath(clean)&&!names.has(clean.toLowerCase()),'unsafe or duplicate filename');names.add(clean.toLowerCase());
  ck(u32(off)===0x04034b50&&u16(off+6)===flags&&u16(off+8)===method&&u16(off+26)===n,'local header mismatch');const start=off+30+n+u16(off+28);ck(start<=cd&&start+compressed<=cd&&utf8.decode(b.subarray(off+30,off+30+n))===name,'local bounds/name');let end=start+compressed;
  if(flags&8){if(end+4<=cd&&u32(end)===0x08074b50)end+=4;ck(end+12<=cd&&u32(end)===crc&&u32(end+4)===compressed&&u32(end+8)===size,'data descriptor mismatch');end+=12;}else ck(u32(off+14)===crc&&u32(off+18)===compressed&&u32(off+22)===size,'local lengths mismatch');
  ck(!(flags&1)&&compressed!==0xffffffff&&size!==0xffffffff,'encrypted/ZIP64 entry');spans.push([off,end]);if(!dir)entries.set(name,{name,method,flags,crc,size,compressed,start});else ck(size===0,'directory content');p+=46+n+x+comment;
 }
 ck(p===e,'directory length');spans.sort((a,b)=>a[0]-b[0]);for(let i=1;i<spans.length;i++)ck(spans[i-1][1]<=spans[i][0],'overlapping entries');
 let extracted=0;const used=new Set();return {entries,async extract(name,max){const a=entries.get(name);ck(a&&!used.has(name),'missing or repeated extraction');ck(!(a.flags&~0x80e)&&[0,8].includes(a.method)&&a.size<=max&&extracted+a.size<=TOTAL_LIMIT,'unsupported compression or size limit');used.add(name);const raw=b.subarray(a.start,a.start+a.compressed),data=a.method===0?raw:await inflateBounded(raw,'deflate-raw',a.size,a.size);ck(data.length===a.size&&crc32(data)===a.crc,'entry length/checksum mismatch');extracted+=data.length;return data;}};
}
