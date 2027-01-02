/* An exported TTF or OTF carries its editable project in a private table, "tpFM", so
 * opening the font again gives the same project and the same font. Programs
 * that do not know the table ignore it. The WOFF2 files, for web pages, do
 * without it. A project built on an imported font is too big for this: only
 * its ZIP holds everything, and the table says so. */
const TAG='tpFM',LIMIT=1024*1024,OTTO=0x4f54544f;
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const name=n=>String.fromCharCode(n>>>24,n>>>16&255,n>>>8&255,n&255);
function tables(ttf){const v=view(ttf),out=[];for(let i=0;i<v.getUint16(4);i++){const p=12+i*16,at=v.getUint32(p+8);out.push([name(v.getUint32(p)),ttf.subarray(at,at+v.getUint32(p+12))]);}return out;}
function sum(b){const v=view(b),n=b.length&~3;let s=0;for(let i=0;i<n;i+=4)s=(s+v.getUint32(i))>>>0;let last=0;for(let i=n;i<n+4;i++)last=(last<<8|(i<b.length?b[i]:0))>>>0;return b.length%4?(s+last)>>>0:s;}
function assemble(list,type){
  list=[...list].sort((a,b)=>a[0]<b[0]?-1:1);const n=list.length,log=Math.floor(Math.log2(n)),out=new Uint8Array(list.reduce((s,[,b])=>s+(b.length+3&~3),12+16*n)),v=view(out);
  v.setUint32(0,type);v.setUint16(4,n);v.setUint16(6,16<<log);v.setUint16(8,log);v.setUint16(10,16*n-(16<<log));
  let at=12+16*n,head=0;
  list.forEach(([tag,b],i)=>{const p=12+16*i;[...tag].forEach((c,k)=>{out[p+k]=c.charCodeAt(0);});out.set(b,at);if(tag==='head'){head=at;v.setUint32(at+8,0);}v.setUint32(p+4,sum(out.subarray(at,at+b.length)));v.setUint32(p+8,at);v.setUint32(p+12,b.length);at+=b.length+3&~3;});
  if(head)v.setUint32(head+8,(0xB1B0AFBA-sum(out))>>>0);return out;
}
const pipe=async(bytes,stream)=>new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
/* What the font depends on and what the editor needs; not where or when it was saved. */
function portable(project){const {id,createdAt,updatedAt,sourceFont,view,...rest}=project;return rest;}
export async function projectTable(project){
  let data={format:1,name:project.name,needsZip:!!project.sourceFont};
  if(!project.sourceFont){
    const full=await pipe(new TextEncoder().encode(JSON.stringify({...data,project:portable(project)})),new CompressionStream('deflate'));
    if(full.length<=LIMIT)return full;data.needsZip=true;
  }
  return pipe(new TextEncoder().encode(JSON.stringify(data)),new CompressionStream('deflate'));
}
export const withProject=(ttf,table)=>assemble([...tables(ttf).filter(([t])=>t!==TAG),[TAG,table]],view(ttf).getUint32(0));
export const withoutProject=ttf=>{if(ttf.length<12||ttf.length<12+16*view(ttf).getUint16(4))return ttf;const list=tables(ttf);return list.some(([t])=>t===TAG)?assemble(list.filter(([t])=>t!==TAG),view(ttf).getUint32(0)):ttf;};
/* null for any font not made here. */
export async function projectIn(bytes){
  try{
    if(![0x10000,OTTO].includes(view(bytes).getUint32(0)))return null;
    const t=tables(bytes).find(([t])=>t===TAG);if(!t||t[1].length>LIMIT*2)return null;
    const d=JSON.parse(new TextDecoder().decode(await pipe(t[1],new DecompressionStream('deflate'))));
    return d?.format===1?d:null;
  }catch{return null;}
}
