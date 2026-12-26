import {inspectWebpInfo,inspectGifInfo,inspectOgg,webpFrameBytes} from './anki-media-formats.js?v=115';
import {inspectMp4} from './anki-mp4.js?v=95';
import {crc32,canvasToPngBlob} from './simple-zip.js';
import {inflateBounded} from './anki-interchange-zip.js';
const ck=(c,m)=>{if(!c)throw Error('Invalid media: '+m);};
const MiB=1024*1024;
export const DECODED_MEDIA_LIMIT=256*MiB;
export const IMAGE_LIMITS=Object.freeze({edge:16384,pixels:4096*4096,encodedBytes:5*MiB,pngInflatedBytes:64*MiB});
// Used only for fresh Builder canvases. Imported media is never rescaled.
export function fitGeneratedImageSize(width,height){
  ck(Number.isSafeInteger(width)&&Number.isSafeInteger(height)&&width>0&&height>0,'empty generated image');
  const {pixels,pngInflatedBytes}=IMAGE_LIMITS;
  const edge=4096; // Preserve the existing fresh-canvas generation policy.
  if(width<=edge&&height<=edge&&width*height<=pixels&&(4*width+1)*height<=pngInflatedBytes)return {width,height};
  const scale=Math.min(1,edge/width,edge/height,Math.sqrt(pixels/(width*height)),Math.sqrt((pngInflatedBytes-edge)/(4*width*height)));
  const w=Math.max(1,Math.floor(width*scale)),h=Math.max(1,Math.floor(height*scale));
  ck(w<=edge&&h<=edge&&w*h<=pixels&&(4*w+1)*h<=pngInflatedBytes,'generated image dimensions');
  return {width:w,height:h};
}
export async function encodeGeneratedPng(canvas){
  if(!canvas)throw Error('Missing generated canvas.');
  let {width,height}=fitGeneratedImageSize(canvas.width,canvas.height);
  let fitted=null;
  try{
    for(;;){
      let source=canvas;
      if(width!==canvas.width||height!==canvas.height){
        fitted??=document.createElement('canvas');fitted.width=width;fitted.height=height;
        const ctx=fitted.getContext('2d',{alpha:true});if(!ctx)throw Error('Unable to allocate fitted card image.');
        ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(canvas,0,0,width,height);source=fitted;
      }
      const blob=await canvasToPngBlob(source);
      if(blob.size<=IMAGE_LIMITS.encodedBytes)return blob;
      // A dense image can exceed the encoded byte limit even with valid dimensions.
      if(width===1&&height===1)throw Error('Generated PNG exceeds media byte limit.');
      width=Math.max(1,Math.floor(width*.75));height=Math.max(1,Math.floor(height*.75));
    }
  }finally{if(fitted){fitted.width=0;fitted.height=0;}}
}
// The common importer counts the decoded size of all distinct assets. Fit a
// freshly generated deck to that same budget before creating its archive.
// This never runs on imported media or changes the preview cache.
export async function fitGeneratedDeckMedia(names,media,{onProgress=()=>{},cancelled=()=>false,preservedNames=new Set()}={}){
  const result=new Map(),images=[];let imageBytes=0,audioBytes=0;
  for(const name of new Set(names)){
    const blob=media.get(name);ck(blob instanceof Blob&&blob.size>0,`missing generated media: ${name}`);
    result.set(name,blob);
    if(preservedNames.has(name)){const validated=await validateMedia(name,new Uint8Array(await blob.arrayBuffer()));audioBytes+=validated.decoded;}
    else if(/\.png$/i.test(name)){
      const head=new Uint8Array(await blob.slice(0,24).arrayBuffer());
      ck(head.length===24&&[137,80,78,71,13,10,26,10].every((x,i)=>head[i]===x)&&four(head,12)==='IHDR',`generated PNG header: ${name}`);
      const v=new DataView(head.buffer),w=v.getUint32(16),h=v.getUint32(20);dim(w,h);imageBytes+=w*h*4;images.push({name,blob,w,h});
    }else if(/\.wav$/i.test(name))audioBytes+=blob.size; // PCM payload is no larger than the whole WAV.
    else throw Error(`Unexpected generated media type: ${name}`);
  }
  if(imageBytes+audioBytes<=DECODED_MEDIA_LIMIT)return {media:result,fittedCount:0};
  const available=DECODED_MEDIA_LIMIT-audioBytes;
  ck(available>=4*images.length&&images.length>0,'deck media budget exceeded by preserved attachments or audio; use fewer notes or shorter recordings');
  // Reserve a small allowance for rounding up subpixel dimensions to 1 pixel.
  const pixels=Math.floor(available/4),scale0=Math.min(1,Math.sqrt(pixels/(imageBytes/4)));
  let scale=scale0,targets;
  for(let i=0;i<64;i++){
    targets=images.map(({w,h})=>[Math.max(1,Math.floor(w*scale)),Math.max(1,Math.floor(h*scale))]);
    if(targets.reduce((sum,[w,h])=>sum+w*h,0)<=pixels)break;
    scale*=.98;
  }
  ck(targets.reduce((sum,[w,h])=>sum+w*h,0)<=pixels,'cannot fit generated images within the deck media budget');
  let fittedCount=0;
  for(let i=0;i<images.length;i++){
    if(cancelled())throw Error('Export cancelled.');
    const {name,blob,w,h}=images[i],[width,height]=targets[i];
    if(w===width&&h===height)continue;
    let image,canvas;
    try{
      image=await createImageBitmap(blob);ck(image.width===w&&image.height===h,`generated image dimensions changed: ${name}`);
      canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d',{alpha:true});ck(ctx,`cannot allocate fitted image: ${name}`);
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,width,height);
      result.set(name,await encodeGeneratedPng(canvas));fittedCount++;onProgress(fittedCount,images.length);
    }finally{image?.close();if(canvas){canvas.width=0;canvas.height=0;}}
  }
  return {media:result,fittedCount};
}
export const mediaType=n=>/\.png$/i.test(n)?'image/png':/\.jpe?g$/i.test(n)?'image/jpeg':/\.webp$/i.test(n)?'image/webp':/\.gif$/i.test(n)?'image/gif':/\.(?:ogg|oga|opus)$/i.test(n)?'audio/ogg':/\.wav$/i.test(n)?'audio/wav':/\.mp3$/i.test(n)?'audio/mpeg':/\.mp4$/i.test(n)?'video/mp4':/\.m4a$/i.test(n)?'audio/mp4':null;
const four=(b,p)=>String.fromCharCode(...b.subarray(p,p+4));
function dim(w,h){ck(w>0&&h>0&&w<=IMAGE_LIMITS.edge&&h<=IMAGE_LIMITS.edge&&w*h<=IMAGE_LIMITS.pixels,`image dimensions ${w} × ${h} exceed allowed bounds (${IMAGE_LIMITS.edge} pixels per axis, ${IMAGE_LIMITS.pixels} pixels total)`);}
async function png(b,v){ck(b.length>=45&&[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x),'PNG signature');let p=8,w,h,depth,color,interlace,seen=false,ended=false,plte=false,idat=[],total=0;
 while(p+12<=b.length){const n=v.getUint32(p),type=four(b,p+4);ck(n<=b.length-p-12&&/^[A-Za-z]{4}$/.test(type)&&crc32(b.subarray(p+4,p+8+n))===v.getUint32(p+8+n),'PNG chunk bounds/CRC');const a=p+8;
  if(p===8){ck(type==='IHDR'&&n===13,'PNG header');w=v.getUint32(a);h=v.getUint32(a+4);dim(w,h);depth=b[a+8];color=b[a+9];interlace=b[a+12];ck(({0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]})[color]?.includes(depth)&&b[a+10]===0&&b[a+11]===0&&interlace<=1,'PNG encoding');}
  else if(type==='PLTE'){ck(!seen&&!plte&&n>0&&n<=768&&n%3===0,'PNG palette');plte=true;}
  else if(type==='IDAT'){ck(!ended&&(color!==3||plte),'PNG data order');seen=true;idat.push(b.subarray(a,a+n));total+=n;}
  else if(type==='IEND'){ck(n===0&&seen&&p+12===b.length,'PNG end');p+=12;break;}
  else{ck(type!=='IHDR'&&['sRGB','gAMA','cHRM','pHYs','tRNS','bKGD','sBIT','tIME','tEXt','eXIf'].includes(type),'PNG unsupported critical/animation chunk');if(seen)ended=true;}
  p+=n+12;
 }
 ck(p===b.length&&four(b,p-8)==='IEND'&&total>0,'PNG termination');const channels={0:1,2:3,3:1,4:2,6:4}[color];const passes=interlace?[[0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2]]:[[0,0,1,1]];let expected=0,rows=[];for(const [x,y,dx,dy] of passes){const pw=Math.max(0,Math.ceil((w-x)/dx)),ph=Math.max(0,Math.ceil((h-y)/dy));if(pw&&ph){const stride=1+Math.ceil(pw*channels*depth/8);expected+=stride*ph;rows.push([stride,ph]);}}ck(expected<=IMAGE_LIMITS.pngInflatedBytes,'decoded PNG budget');const compressed=new Uint8Array(total);let pos=0;for(const d of idat){compressed.set(d,pos);pos+=d.length;}const raw=await inflateBounded(compressed,'deflate',expected,expected);pos=0;for(const [stride,ph] of rows)for(let y=0;y<ph;y++,pos+=stride)ck(raw[pos]<=4,'PNG filter');return w*h*4;
}
function jpeg(b,v){ck(b.length>=4&&b[0]===255&&b[1]===216,'JPEG signature');let p=2,sof=false,scan=false,entropy=false,decoded=0;while(p<b.length){if(entropy){while(p<b.length&&b[p]!==255)p++;ck(p<b.length,'JPEG scan termination');let q=p+1;while(b[q]===255)q++;const k=b[q];if(k===0||(k>=208&&k<=215)){p=q+1;continue;}entropy=false;}
 ck(b[p++]===255,'JPEG marker');while(b[p]===255)p++;const k=b[p++];if(k===217){ck(sof&&scan&&p===b.length,'JPEG termination');return decoded;}ck(p+2<=b.length&&k!==216&&k!==0&&k!==1&&!(k>=208&&k<=215),'JPEG segment');const n=v.getUint16(p);ck(n>=2&&p+n<=b.length,'JPEG segment bounds');if(k===192||k===194){ck(!sof&&n>=11&&b[p+2]===8,'JPEG encoding');const h=v.getUint16(p+3),w=v.getUint16(p+5),c=b[p+7];dim(w,h);ck([1,3].includes(c)&&n===8+c*3,'JPEG components');sof=true;decoded=w*h*4;}else if(k===218){ck(sof&&n>=6,'JPEG scan');scan=true;entropy=true;}else ck([196,219,221,254].includes(k)||(k>=224&&k<=239),'JPEG unsupported marker');p+=n;}throw Error('Invalid media: missing JPEG EOI');}
function wav(b,v){ck(b.length>=44&&four(b,0)==='RIFF'&&four(b,8)==='WAVE'&&v.getUint32(4,true)===b.length-8,'WAV RIFF');let p=12,fmt=null,data=0;while(p+8<=b.length){const k=four(b,p),n=v.getUint32(p+4,true),a=p+8;ck(a+n+(n%2)<=b.length,'WAV chunk bounds');if(k==='fmt '){ck(!fmt&&[16,18].includes(n)&&v.getUint16(a,true)===1&&(n===16||v.getUint16(a+16,true)===0),'WAV PCM');const ch=v.getUint16(a+2,true),rate=v.getUint32(a+4,true),bytes=v.getUint32(a+8,true),align=v.getUint16(a+12,true),bits=v.getUint16(a+14,true);ck([1,2].includes(ch)&&rate>=8000&&rate<=96000&&[8,16,24,32].includes(bits)&&align===ch*bits/8&&bytes===rate*align,'WAV format');fmt={bytes,align};}else if(k==='data'){ck(fmt&&!data&&n>0,'WAV data');data=n;}else ck(['LIST','JUNK','fact','bext'].includes(k),'WAV unsupported chunk');p=a+n+(n%2);}ck(p===b.length&&fmt&&data&&data%fmt.align===0&&data/fmt.bytes<=120,'WAV duration/alignment');return data;}
function mp3(b){let p=0,seconds=0,frames=0,rate0=0;if(four(b,0).startsWith('ID3')){ck(b.length>=10&&[2,3,4].includes(b[3])&&!(b[5]&16)&&b.subarray(6,10).every(x=>x<128),'MP3 ID3');p=10+Array.from(b.subarray(6,10)).reduce((n,x)=>n*128+x,0);ck(p<=b.length&&p<=MiB,'MP3 metadata size');}const end=b.length>=128&&String.fromCharCode(...b.subarray(b.length-128,b.length-125))==='TAG'?b.length-128:b.length;
 while(p+4<=end){const [a,c,d,e]=b.subarray(p,p+4),ver=(c>>3)&3,layer=(c>>1)&3,br=d>>4,sr=(d>>2)&3;ck(a===255&&(c&224)===224&&ver!==1&&layer===1&&br>0&&br<15&&sr<3&&(e&3)!==2,'MP3 frame header');const rate=[44100,48000,32000][sr]/(ver===3?1:ver===2?2:4),kb=(ver===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[br],n=Math.floor((ver===3?144000:72000)*kb/rate)+((d>>1)&1);ck(n>=4&&p+n<=end&&(!rate0||rate===rate0),'MP3 frame bounds/rate');rate0=rate;seconds+=(ver===3?1152:576)/rate;ck(seconds<=120,'MP3 duration');frames++;p+=n;}ck(p===end&&frames>0,'MP3 termination');return Math.ceil(seconds*rate0*8);}
export async function validateMedia(name,b){const type=mediaType(name);ck(type&&b instanceof Uint8Array&&b.length>0&&b.length<=(type.startsWith('image/')?IMAGE_LIMITS.encodedBytes:10*MiB),'type/size: '+name);const v=new DataView(b.buffer,b.byteOffset,b.byteLength);let decoded,info;try{if(type==='image/webp'||type==='image/gif'){info=type==='image/webp'?inspectWebpInfo(b,IMAGE_LIMITS):inspectGifInfo(b,IMAGE_LIMITS);decoded=info.decoded;}else decoded=type==='image/png'?await png(b,v):type==='image/jpeg'?jpeg(b,v):type==='audio/ogg'?inspectOgg(b):type==='audio/wav'?wav(b,v):type==='audio/mpeg'?mp3(b):inspectMp4(b,type==='video/mp4');}catch(e){throw Error(`${name}: ${e.message}`);}const blob=new Blob([b],{type});if(type.startsWith('image/')&&typeof createImageBitmap==='function'){let image;try{image=await createImageBitmap(blob);dim(image.width,image.height);if(info)ck(image.width===info.width&&image.height===info.height,'image canvas mismatch');image.close();image=null;if(info?.frameRanges?.length)for(const frame of info.frameRanges){image=await createImageBitmap(new Blob([webpFrameBytes(b,frame)],{type}));ck(image.width===frame.w&&image.height===frame.h,'WebP frame dimensions mismatch');image.close();image=null;}}catch(e){throw Error(`${name}: browser image decoding failed (${e.message})`);}finally{image?.close();}}return {type,decoded,blob};}
export async function rasterPlaybackInfo(blob){ck(blob instanceof Blob&&blob.size>0&&blob.size<=IMAGE_LIMITS.encodedBytes,'local raster size');const bytes=new Uint8Array(await blob.arrayBuffer());return blob.type==='image/webp'?inspectWebpInfo(bytes,IMAGE_LIMITS):blob.type==='image/gif'?inspectGifInfo(bytes,IMAGE_LIMITS):null;}


// Third-party APKG only: remove known ancillary metadata without ever
// inflating its payload. Validate every original chunk checksum and enforce
// original IDAT ordering before removal. The normal PNG validator remains the
// final gate. Native ZIPs/backups and stored asset bytes are never rewritten.
export function normalizeAnkiPng(bytes){
 ck(bytes instanceof Uint8Array&&bytes.length>=45&&bytes.length<=IMAGE_LIMITS.encodedBytes&&[137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x),'PNG signature/size');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),parts=[bytes.subarray(0,8)],strip=new Set(['iCCP','iTXt','zTXt']),removed=[];let p=8,seen=false,ended=false,finished=false,total=8;
 while(p+12<=bytes.length){const n=v.getUint32(p),type=four(bytes,p+4),end=p+12+n;ck(end<=bytes.length&&/^[A-Za-z]{4}$/.test(type)&&crc32(bytes.subarray(p+4,p+8+n))===v.getUint32(p+8+n),'PNG chunk bounds/CRC');if(p===8)ck(type==='IHDR'&&n===13,'PNG header');else ck(type!=='IHDR','duplicate PNG header');
  if(type==='IDAT'){ck(!ended,'PNG data order');seen=true;}else if(seen)ended=true;
  if(type==='IEND'){ck(n===0&&seen&&end===bytes.length,'PNG end');finished=true;}
  if(strip.has(type))removed.push(type);else{parts.push(bytes.subarray(p,end));total+=end-p;}p=end;if(finished)break;
 }
 ck(finished&&p===bytes.length,'PNG termination');if(!removed.length)return {bytes,removed};const out=new Uint8Array(total);let at=0;for(const part of parts){out.set(part,at);at+=part.length;}return {bytes:out,removed};
}
