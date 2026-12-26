/* Bounded binary preflight. No imported DOM, code, metadata decompression or
 * new decoder dependency. Browser codecs remain an independent attack surface. */
const ck=(c,m)=>{if(!c)throw Error('Invalid media: '+m);};
const four=(b,p)=>String.fromCharCode(...b.subarray(p,p+4));
const u24=(b,p)=>b[p]+256*b[p+1]+65536*b[p+2];
const dims=(w,h,limits)=>{ck(Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0&&w<=limits.edge&&h<=limits.edge&&w*h<=limits.pixels,'image dimensions');return w*h*4;};
function vp8(b,p,n,lossless,limits){
 if(lossless){ck(n>=5&&b[p]===47,'WebP VP8L header');const x=(b[p+1]|b[p+2]<<8|b[p+3]<<16|b[p+4]<<24)>>>0;ck((x>>>29)===0,'WebP VP8L version');const w=(x&16383)+1,h=((x>>>14)&16383)+1;dims(w,h,limits);return {w,h,alpha:!!(x&0x10000000)};}
 ck(n>=10&&!(b[p]&1)&&b[p+3]===157&&b[p+4]===1&&b[p+5]===42,'WebP VP8 keyframe');const w=(b[p+6]|b[p+7]<<8)&16383,h=(b[p+8]|b[p+9]<<8)&16383;dims(w,h,limits);return {w,h,alpha:false};
}
export const ANIMATION_LIMITS=Object.freeze({frames:300,canvasPixels:100000000,cycleMs:60000,minDelayMs:20,pixelsPerSecond:32000000});
function animationBudget(w,h,delays){if(delays.length<2)return w*h*4;const a=ANIMATION_LIMITS;ck(delays.length<=a.frames&&w*h*delays.length<=a.canvasPixels,'animation frame/pixel budget');let ms=0;for(const delay of delays){ck(delay>=a.minDelayMs&&w*h*1000<=a.pixelsPerSecond*delay,'animation frame delay/processing rate');ms+=delay;}ck(ms<=a.cycleMs,'animation cycle duration');return w*h*delays.length*4;}
function webpImageChunks(b,v,start,limit,limits,expected=null,alphaFlag=null){let p=start,image=null,alpha=false;
 while(p+8<=limit){const tag=four(b,p),n=v.getUint32(p+4,true),a=p+8,end=a+n+(n&1);ck(n>0&&end<=limit&&(!(n&1)||b[end-1]===0),'WebP image chunk bounds/padding');
  if(tag==='ALPH'){ck(!alpha&&!image&&n>=2&&!(b[a]&0xc0)&&(b[a]&3)<=1&&((b[a]>>4)&3)<=1,'WebP alpha chunk');alpha=true;}
  else if(tag==='VP8 '||tag==='VP8L'){ck(!image&&(!alpha||tag==='VP8 '),'WebP duplicate or conflicting image');image=vp8(b,a,n,tag==='VP8L',limits);}
  else throw Error('Invalid media: WebP unsupported image chunk '+tag);p=end;
 }
 ck(p===limit&&image&&(!expected||expected.w===image.w&&expected.h===image.h),'WebP image/canvas dimensions');if(alphaFlag!==null)ck(alphaFlag===(alpha||image.alpha),'WebP alpha mismatch');return {...image,alpha:alpha||image.alpha,alphaChunk:alpha};
}
export function inspectWebpInfo(b,limits){
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength);ck(b.length>=20&&four(b,0)==='RIFF'&&four(b,8)==='WEBP'&&v.getUint32(4,true)===b.length-8,'WebP RIFF');let p=12,canvas=null,flags=0;
 if(four(b,p)==='VP8X'){const n=v.getUint32(p+4,true),a=p+8;ck(n===10&&a+n<=b.length&&!(b[a]&~18)&&b[a+1]===0&&b[a+2]===0&&b[a+3]===0,'WebP unsupported metadata/flags');flags=b[a];canvas={w:u24(b,a+4)+1,h:u24(b,a+7)+1};dims(canvas.w,canvas.h,limits);p=a+n;}
 if(!(flags&2)){const image=webpImageChunks(b,v,p,b.length,limits,canvas,canvas?!!(flags&16):null);ck(canvas||!image.alphaChunk,'WebP alpha chunk requires extended header');return {width:image.w,height:image.h,frames:1,cycleMs:0,decoded:dims(image.w,image.h,limits),frameRanges:[]};}
 ck(canvas&&p+14<=b.length&&four(b,p)==='ANIM'&&v.getUint32(p+4,true)===6,'WebP animation header');p+=14;const delays=[],frameRanges=[];
 while(p+8<=b.length){const n=v.getUint32(p+4,true),a=p+8,end=a+n+(n&1);ck(four(b,p)==='ANMF'&&n>=24&&end<=b.length&&(!(n&1)||b[end-1]===0)&&!(b[a+15]&~3),'WebP animation frame header');const x=u24(b,a)*2,y=u24(b,a+3)*2,w=u24(b,a+6)+1,h=u24(b,a+9)+1,delay=u24(b,a+12);dims(w,h,limits);ck(x+w<=canvas.w&&y+h<=canvas.h&&delays.length<ANIMATION_LIMITS.frames&&canvas.w*canvas.h*(delays.length+1)<=ANIMATION_LIMITS.canvasPixels,'WebP animation frame bounds/count/pixels');const image=webpImageChunks(b,v,a+16,a+n,limits,{w,h},null);ck(!image.alpha||!!(flags&16),'WebP unexpected frame alpha');delays.push(delay);frameRanges.push({start:a+16,end:a+n,w,h,alphaChunk:image.alphaChunk});p=end;
 }
 ck(p===b.length&&delays.length>=2,'WebP animation termination');const decoded=animationBudget(canvas.w,canvas.h,delays);return {width:canvas.w,height:canvas.h,frames:delays.length,cycleMs:delays.reduce((n,x)=>n+x,0),decoded,frameRanges};
}
export const inspectWebp=(b,limits)=>inspectWebpInfo(b,limits).decoded;
// Decode every validated animated WebP frame independently with the existing
// browser codec; createImageBitmap(wholeAnimation) only verifies frame one.
export function webpFrameBytes(b,frame){const payload=b.subarray(frame.start,frame.end),extra=frame.alphaChunk?18:0,out=new Uint8Array(12+extra+payload.length),v=new DataView(out.buffer);out.set([82,73,70,70],0);v.setUint32(4,out.length-8,true);out.set([87,69,66,80],8);if(extra){out.set([86,80,56,88],12);v.setUint32(16,10,true);out[20]=16;for(let i=0;i<3;i++){out[24+i]=(frame.w-1)>>(8*i);out[27+i]=(frame.h-1)>>(8*i);}}out.set(payload,12+extra);return out;}
// GIF LZW: verify the code stream and exact output pixel count, without
// allocating a decoded image. Dictionary lengths bound all expansion work.
function gifLzw(data,min,pixels,palette){
 ck(min>=2&&min<=8,'GIF LZW code size');const clear=1<<min,end=clear+1,lengths=new Uint16Array(4096),first=new Uint16Array(4096);for(let i=0;i<clear;i++){lengths[i]=1;first[i]=i;}
 let bits=0,used=0,at=0,width=min+1,next=end+1,prev=-1,count=0,started=false;
 while(at<data.length||used>=width){while(used<width&&at<data.length){bits|=data[at++]<<used;used+=8;}if(used<width)break;const code=bits&((1<<width)-1);bits>>>=width;used-=width;
  if(code===clear){width=min+1;next=end+1;prev=-1;started=true;continue;}ck(started,'GIF missing initial clear');if(code===end){ck(count===pixels&&at===data.length,'GIF LZW output/termination');return;}
  ck(code<next||(code===next&&prev>=0&&next<4096),'GIF LZW invalid code');ck(code>=clear||code<palette,'GIF palette index');const special=code===next,head=special?first[prev]:first[code],len=special?lengths[prev]+1:lengths[code];ck(len>0&&head<palette,'GIF invalid dictionary');count+=len;ck(count<=pixels,'GIF decoded pixels exceed frame');
  if(prev>=0&&next<4096){lengths[next]=lengths[prev]+1;first[next]=first[prev];next++;if(next===(1<<width)&&width<12)width++;}prev=code;
 }
 throw Error('Invalid media: GIF missing LZW end');
}
export function inspectGifInfo(b,limits){
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=p=>v.getUint16(p,true);ck(b.length>=14&&['GIF87a','GIF89a'].includes(four(b,0)+String.fromCharCode(...b.subarray(4,6))),'GIF signature');const w=u16(6),h=u16(8);dims(w,h,limits);let p=13,globalPalette=0,gce=false,transparency=null,delay=0,loopSeen=false,comments=0;const delays=[];
 if(b[10]&128){globalPalette=2<<(b[10]&7);p+=3*globalPalette;}ck(p<b.length,'GIF global palette');
 const subblocks=collect=>{let total=0,parts=[];for(;;){ck(p<b.length,'GIF sub-block bounds');const n=b[p++];if(!n)break;ck(p+n<=b.length,'GIF sub-block length');total+=n;if(collect)parts.push(b.subarray(p,p+n));p+=n;}if(!collect)return total;const data=new Uint8Array(total);let at=0;for(const x of parts){data.set(x,at);at+=x.length;}return data;};
 while(p<b.length){const tag=b[p++];if(tag===59){ck(p===b.length&&delays.length>0&&!gce,'GIF termination');const decoded=animationBudget(w,h,delays);return {width:w,height:h,frames:delays.length,cycleMs:delays.length>1?delays.reduce((n,x)=>n+x,0):0,decoded};}
  if(tag===33){ck(p<b.length,'GIF extension');const ext=b[p++];if(ext===249){ck(!gce&&p+6<=b.length&&b[p]===4&&!(b[p+1]&0xe2)&&((b[p+1]>>2)&7)<=3&&b[p+5]===0,'GIF graphic control');gce=true;delay=u16(p+2)*10;transparency=b[p+1]&1?b[p+4]:null;p+=6;}
   else if(ext===254){comments+=subblocks(false);ck(comments<=64*1024,'GIF comment limit');}
   else if(ext===255){ck(!loopSeen&&!delays.length&&p+17<=b.length&&b[p]===11,'GIF loop extension');const app=String.fromCharCode(...b.subarray(p+1,p+12));ck(['NETSCAPE2.0','ANIMEXTS1.0'].includes(app)&&b[p+12]===3&&b[p+13]===1&&b[p+16]===0,'GIF unsupported application extension');loopSeen=true;p+=17;}
   else throw Error('Invalid media: GIF unsupported extension');continue;}
  ck(tag===44&&delays.length<ANIMATION_LIMITS.frames&&p+9<=b.length,'GIF frame count/header');const x=u16(p),y=u16(p+2),fw=u16(p+4),fh=u16(p+6),flags=b[p+8];p+=9;ck(fw>0&&fh>0&&x+fw<=w&&y+fh<=h&&!(flags&0x18),'GIF frame bounds');let palette=globalPalette;if(flags&128){palette=2<<(flags&7);p+=3*palette;}ck(p<b.length&&palette&&(transparency===null||transparency<palette),'GIF frame palette');ck(w*h*(delays.length+1)<=ANIMATION_LIMITS.canvasPixels,'GIF animation pixel budget');const min=b[p++];gifLzw(subblocks(true),min,fw*fh,palette);delays.push(gce?delay:0);gce=false;transparency=null;delay=0;
 }
 throw Error('Invalid media: GIF missing trailer');
}
export const inspectGif=(b,limits)=>inspectGifInfo(b,limits).decoded;
const oggTable=Uint32Array.from({length:256},(_,i)=>{let r=i<<24;for(let j=0;j<8;j++)r=(r<<1)^((r>>>31)?0x04c11db7:0);return r>>>0;});
function oggCRC(b,start,end){let r=0;for(let i=start;i<end;i++)r=((r<<8)^oggTable[((r>>>24)^(i>=start+22&&i<start+26?0:b[i]))&255])>>>0;return r;}
function signature(b,off,s){return [...s].every((c,i)=>b[off+i]===c.charCodeAt(0));}
function comments(b,off,framed){const v=new DataView(b.buffer,b.byteOffset,b.byteLength);ck(b.length<=256*1024&&off+4<=b.length,'OGG comment limit');const vendor=v.getUint32(off,true);off+=4;ck(vendor<=b.length-off-4,'OGG vendor length');off+=vendor;const n=v.getUint32(off,true);off+=4;ck(n<=1024,'OGG comment count');for(let i=0;i<n;i++){ck(off+4<=b.length,'OGG comment bounds');const len=v.getUint32(off,true);off+=4;ck(len<=b.length-off,'OGG comment length');ck(!signature(b,off,'METADATA_BLOCK_PICTURE=')&&!signature(b,off,'COVERART='),'OGG embedded artwork');off+=len;}ck(framed?off+1===b.length&&b[off]===1:off===b.length,'OGG comment termination');}
export function inspectOgg(b){
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength);let p=0,serial=null,sequence=0,parts=[],pending=0,packets=0,codec='',rate=0,ch=0,block=0,samples=0,last=0,finished=false,audio=0;
 const packet=()=>{const data=new Uint8Array(pending);let at=0;for(const part of parts){data.set(part,at);at+=part.length;}parts=[];pending=0;const d=new DataView(data.buffer);ck(data.length>0,'OGG empty packet');
  if(packets===0){if(signature(data,0,'OpusHead')){ck(data.length===19&&data[8]===1&&[1,2].includes(data[9])&&data[18]===0,'Opus header/channel mapping');codec='opus';rate=48000;ch=data[9];}
   else{ck(data.length===30&&data[0]===1&&signature(data,1,'vorbis')&&d.getUint32(7,true)===0&&[1,2].includes(data[11])&&data[29]===1,'Vorbis identification');codec='vorbis';ch=data[11];rate=d.getUint32(12,true);const small=data[28]&15,big=data[28]>>4;ck(rate>=8000&&rate<=96000&&small>=6&&big>=small&&big<=13,'Vorbis rate/block size');block=1<<big;}}
  else if(packets===1){if(codec==='opus'){ck(signature(data,0,'OpusTags'),'Opus tags');comments(data,8,false);}else{ck(data[0]===3&&signature(data,1,'vorbis'),'Vorbis comments');comments(data,7,true);}}
  else if(codec==='vorbis'&&packets===2){ck(data.length>=8&&data.length<=256*1024&&data[0]===5&&signature(data,1,'vorbis'),'Vorbis setup header');}
  else{audio++;if(codec==='opus'){const config=data[0]>>3,mode=data[0]&3,frames=mode===0?1:mode===3?(data[1]&63):2;const duration=config>=16?[120,240,480,960][config&3]:config>=12?[480,960][config&1]:[480,960,1920,2880][config&3];ck((mode!==3||data.length>=2)&&frames>0&&frames*duration<=5760&&data.length<=65536,'Opus packet duration');samples+=frames*duration;}else{ck(!(data[0]&1),'Vorbis audio packet');samples+=block/2;}ck(samples<=rate*120,'OGG conservative decoded sample limit');}packets++;
 };
 while(p<b.length){ck(!finished&&p+27<=b.length&&four(b,p)==='OggS'&&b[p+4]===0,'OGG page header');const flags=b[p+5],n=b[p+26],s=v.getUint32(p+14,true),seq=v.getUint32(p+18,true);ck(!(flags&~7)&&seq===sequence&&!!(flags&1)===!!pending&&!!(flags&2)===(sequence===0)&&p+27+n<=b.length&&n>0,'OGG page sequence/flags');if(serial===null)serial=s;ck(serial===s,'OGG multiple streams');let at=p+27+n,end=at;for(let j=0;j<n;j++)end+=b[p+27+j];ck(end<=b.length&&oggCRC(b,p,end)===v.getUint32(p+22,true),'OGG page bounds/checksum');const before=packets;for(let j=0;j<n;j++){const len=b[p+27+j];parts.push(b.subarray(at,at+len));at+=len;pending+=len;ck(pending<=256*1024,'OGG packet limit');if(len<255)packet();}
  const granule=v.getBigUint64(p+6,true);if(granule!==0xffffffffffffffffn){ck(granule<=BigInt(rate*120)&&Number(granule)>=last&&packets>before,'OGG granule position');last=Number(granule);}else ck(packets===before,'OGG missing granule position');if(sequence===0)ck(packets===1&&!pending,'OGG first header page');finished=!!(flags&4);p=end;sequence++;
 }
 ck(finished&&!pending&&audio>0&&last>0&&last<=samples,'OGG stream termination/sample count');return Math.ceil(samples*ch*4);
}
