/* Cutting pieces out of a card image and cleaning them up. Pixels only: no
 * network, no file names from the deck, no page elements. The same code makes
 * the preview and the saved PNG. */
export const PIECE_LIMITS=Object.freeze({pieces:200,points:3000,strokes:2000,minSide:4});
export const CLEAN=Object.freeze({turn:0,straighten:0,mirror:false,flip:false,swap:false,mono:false,strength:0,brightness:0,contrast:0,even:false,specks:0,margin:0,strokes:Object.freeze([])});
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),lum=(r,g,b)=>.299*r+.587*g+.114*b;

// ---- Shapes. x,y,w,h are image pixels; loop points are fractions of that box.
export function shapeFromBox(kind,ax,ay,bx,by,W,H){
  const x=Math.round(clamp(Math.min(ax,bx),0,W)),y=Math.round(clamp(Math.min(ay,by),0,H)),r=Math.round(clamp(Math.max(ax,bx),0,W)),b=Math.round(clamp(Math.max(ay,by),0,H));
  return r-x<PIECE_LIMITS.minSide||b-y<PIECE_LIMITS.minSide?null:{kind,x,y,w:r-x,h:b-y};
}
export function shapeFromLoop(points,W,H){
  let p=points.map(([x,y])=>[clamp(x,0,W),clamp(y,0,H)]);if(p.length<3)return null;
  if(p.length>PIECE_LIMITS.points){const step=p.length/PIECE_LIMITS.points;p=Array.from({length:PIECE_LIMITS.points},(_,i)=>p[Math.floor(i*step)]);}
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;for(const [a,c] of p){x=Math.min(x,a);r=Math.max(r,a);y=Math.min(y,c);b=Math.max(b,c);}
  x=Math.floor(x);y=Math.floor(y);r=Math.min(W,Math.ceil(r));b=Math.min(H,Math.ceil(b));const w=r-x,h=b-y;
  if(w<PIECE_LIMITS.minSide||h<PIECE_LIMITS.minSide)return null;
  return {kind:'loop',x,y,w,h,points:p.map(([a,c])=>[(a-x)/w,(c-y)/h])};
}
export function moveShape(s,dx,dy,W,H){return {...s,x:Math.round(clamp(s.x+dx,0,W-s.w)),y:Math.round(clamp(s.y+dy,0,H-s.h))};}
// grip: any of n,s with any of e,w, for example 'ne' or 'w'.
export function resizeShape(s,grip,px,py,W,H){
  const m=PIECE_LIMITS.minSide;let l=s.x,t=s.y,r=s.x+s.w,b=s.y+s.h;
  if(grip.includes('w'))l=clamp(Math.round(px),0,r-m);if(grip.includes('e'))r=clamp(Math.round(px),l+m,W);
  if(grip.includes('n'))t=clamp(Math.round(py),0,b-m);if(grip.includes('s'))b=clamp(Math.round(py),t+m,H);
  return {...s,x:l,y:t,w:r-l,h:b-t};
}
export function insideShape(s,px,py){
  const x=(px-s.x)/s.w,y=(py-s.y)/s.h;if(x<0||y<0||x>1||y>1)return false;if(s.kind==='rect')return true;
  if(s.kind==='oval')return (x-.5)**2+(y-.5)**2<=.25;
  let inside=false;for(let i=0,j=s.points.length-1;i<s.points.length;j=i++){const [ax,ay]=s.points[i],[bx,by]=s.points[j];if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;}return inside;
}
export function tracePath(ctx,s,x,y,w,h){
  ctx.beginPath();if(s.kind==='rect')ctx.rect(x,y,w,h);else if(s.kind==='oval')ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2);
  else{s.points.forEach(([a,b],i)=>i?ctx.lineTo(x+a*w,y+b*h):ctx.moveTo(x+a*w,y+b*h));ctx.closePath();}
}

// ---- Pixel work on plain arrays, testable without a browser.
export function otsu(hist,total){
  let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];let wB=0,sB=0,best=-1,low=127,high=127;
  for(let t=0;t<256;t++){wB+=hist[t];if(!wB)continue;const wF=total-wB;if(!wF)break;sB+=t*hist[t];const v=wB*wF*(sB/wB-(sum-sB)/wF)**2;if(v>best*1.0000001){best=v;low=high=t;}else if(v>=best*.9999999)high=t;}
  return (low+high)/2;
}
// Brightness of the empty background across the piece, as a small grid.
export function backgroundGrid(data,w,h,mask,light){
  const n=24,gw=Math.min(n,w),gh=Math.min(n,h),pick=(a,b)=>light?Math.max(a,b):Math.min(a,b),none=light?-1:256;let g=new Float32Array(gw*gh).fill(none);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(mask&&!mask[i])continue;const k=Math.floor(y*gh/h)*gw+Math.floor(x*gw/w),p=i*4;g[k]=pick(g[k],lum(data[p],data[p+1],data[p+2]));}
  // Cells without any selected pixel take the overall extreme.
  let all=none;for(const v of g)all=pick(all,v);g=g.map(v=>v===none?all:v);
  const spread=(src,fn,r)=>{const out=new Float32Array(src.length);for(let y=0;y<gh;y++)for(let x=0;x<gw;x++)out[y*gw+x]=fn(src,x,y,r);return out;};
  const reduce=(f,from)=>(s,x,y,r)=>{let v=from;for(let b=Math.max(0,y-r);b<=Math.min(gh-1,y+r);b++)for(let a=Math.max(0,x-r);a<=Math.min(gw-1,x+r);a++)v=f(v,s[b*gw+a]);return v;};
  const mean=(s,x,y,r)=>{let v=0,c=0;for(let b=Math.max(0,y-r);b<=Math.min(gh-1,y+r);b++)for(let a=Math.max(0,x-r);a<=Math.min(gw-1,x+r);a++){v+=s[b*gw+a];c++;}return v/c;};
  g=spread(g,reduce(light?Math.max:Math.min,none),3);g=spread(g,reduce(light?Math.min:Math.max,light?256:-1),3);g=spread(g,mean,2);
  return {g,gw,gh};
}
const sample=({g,gw,gh},u,v)=>{const x=clamp(u*gw-.5,0,gw-1),y=clamp(v*gh-.5,0,gh-1),x0=x|0,y0=y|0,x1=Math.min(gw-1,x0+1),y1=Math.min(gh-1,y0+1),fx=x-x0,fy=y-y0;return (g[y0*gw+x0]*(1-fx)+g[y0*gw+x1]*fx)*(1-fy)+(g[y1*gw+x0]*(1-fx)+g[y1*gw+x1]*fx)*fy;};
function toneTable(o){const t=new Uint8ClampedArray(256),k=o.contrast>=0?1+o.contrast/100*3:1+o.contrast/100*.9;for(let i=0;i<256;i++)t[i]=(i-127.5)*k+127.5+o.brightness*1.27;return t;}
function modeColour(data,mask,n){
  const count=new Uint32Array(4096),sum=new Float64Array(4096*3);let best=0;
  for(let i=0;i<n;i++){if(mask&&!mask[i])continue;const p=i*4,k=(data[p]>>4)<<8|(data[p+1]>>4)<<4|data[p+2]>>4;count[k]++;for(let c=0;c<3;c++)sum[k*3+c]+=data[p+c];if(count[k]>count[best])best=k;}
  return count[best]?[0,1,2].map(c=>Math.round(sum[best*3+c]/count[best])):[255,255,255];
}
// Everything that must be identical in preview and saved picture is measured
// once, from the same reduced copy.
export function measurePiece(data,w,h,mask){
  const n=w*h,bg=modeColour(data,mask,n),light=lum(...bg)>=128;return {bg,light,grid:backgroundGrid(data,w,h,mask,light),small:{data,w,h,mask}};
}
function evened(d,p,grid,u,v,light){
  const here=sample(grid,u,v),l=light?Math.max(8,here):Math.max(8,255-here);
  // Scale distance from the ink end, so the background becomes even.
  for(let c=0;c<3;c++)d[p+c]=light?d[p+c]*245/l:255-(255-d[p+c])*245/l;
}
function tone(data,w,h,m,o,thr){
  const table=toneTable(o),adjust=o.brightness||o.contrast;
  for(let y=0,p=0;y<h;y++)for(let x=0;x<w;x++,p+=4){
    if(o.even)evened(data,p,m.grid,(x+.5)/w,(y+.5)/h,m.light);
    if(adjust){data[p]=table[data[p]];data[p+1]=table[data[p+1]];data[p+2]=table[data[p+2]];}
    if(o.mono){const v=clamp((lum(data[p],data[p+1],data[p+2])-thr)/24+.5,0,1)*255;data[p]=data[p+1]=data[p+2]=v;}
    data[p+3]=255;
  }
}
// The settings-dependent numbers: cut-off between ink and background, and
// the colour used wherever there is no picture.
export function planTone(m,o){
  const {data,w,h,mask}=m.small,copy=new Uint8ClampedArray(data),n=w*h;tone(copy,w,h,m,{...o,mono:false},0);
  const hist=new Uint32Array(256);let total=0;for(let i=0;i<n;i++)if(!mask||mask[i]){hist[Math.round(lum(copy[i*4],copy[i*4+1],copy[i*4+2]))]++;total++;}
  const cut=otsu(hist,total);let bg=modeColour(copy,mask,n);const light=lum(...bg)>=cut;
  // Strength adds ink when positive, on light and on dark backgrounds alike.
  const thr=clamp(cut+(light?1:-1)*o.strength*1.1,6,249);if(o.mono)bg=lum(...bg)>=thr?[255,255,255]:[0,0,0];
  return {bg,light,thr,cut:o.mono?127.5:cut};
}
export function applyTone(data,w,h,m,o,plan){tone(data,w,h,m,o,plan.thr);}
// Fill connected marks no larger than maxArea with the background colour.
export function removeSpecks(data,w,h,plan,maxArea){
  const n=w*h,ink=new Uint8Array(n);for(let i=0;i<n;i++){const l=lum(data[i*4],data[i*4+1],data[i*4+2]);ink[i]=(plan.light?l<plan.cut:l>plan.cut)?1:0;}
  const stack=[],seen=new Uint8Array(n),drop=[];let removed=0;
  for(let s=0;s<n;s++){if(!ink[s]||seen[s])continue;stack.length=0;stack.push(s);seen[s]=1;const part=[];let area=0;
    while(stack.length){const i=stack.pop();area++;if(area<=maxArea)part.push(i);const x=i%w,y=(i/w)|0;for(let b=y?-1:0;b<=(y<h-1?1:0);b++)for(let a=x?-1:0;a<=(x<w-1?1:0);a++){const j=i+b*w+a;if(ink[j]&&!seen[j]){seen[j]=1;stack.push(j);}}}
    if(area<=maxArea){removed++;for(const i of part)drop.push(i);}}
  const fill=i=>{data[i*4]=plan.bg[0];data[i*4+1]=plan.bg[1];data[i*4+2]=plan.bg[2];};
  // Also the soft edge around a removed mark, but never a neighbour's ink.
  for(const i of drop)ink[i]=2;for(const i of drop){const x=i%w,y=(i/w)|0;for(let b=-2;b<=2;b++)for(let a=-2;a<=2;a++){const X=x+a,Y=y+b;if(X<0||Y<0||X>=w||Y>=h)continue;const j=Y*w+X;if(ink[j]!==1)fill(j);}}
  return removed;
}
// Swap light and dark but keep each colour's hue.
export function swapLight(data){for(let p=0;p<data.length;p+=4){const d=255-Math.max(data[p],data[p+1],data[p+2])-Math.min(data[p],data[p+1],data[p+2]);data[p]+=d;data[p+1]+=d;data[p+2]+=d;}}
export const swapColour=c=>{const a=[...c,255];swapLight(a);return a.slice(0,3);};
export const speckArea=(value,w,h)=>value?Math.max(1,(value/100)**2*.03*w*h):0;

// ---- Geometry of the finished picture.
export function outputFrame(shape,o,scale=1){
  const angle=o.turn*90+(o.mirror!==o.flip?-1:1)*o.straighten,a=angle*Math.PI/180,exact=o.straighten===0,c=exact?[1,0,-1,0][o.turn&3]:Math.cos(a),s=exact?[0,1,0,-1][o.turn&3]:Math.sin(a);
  const w=Math.max(1,Math.round(shape.w*scale)),h=Math.max(1,Math.round(shape.h*scale)),m=Math.round(o.margin/100*Math.max(w,h));
  const W=Math.max(1,Math.round(Math.abs(w*c)+Math.abs(h*s)))+2*m,H=Math.max(1,Math.round(Math.abs(w*s)+Math.abs(h*c)))+2*m,fx=o.mirror?-1:1,fy=o.flip?-1:1;
  // Turn first, then mirror what is seen: the buttons act on the visible picture.
  const M=[fx*c,fy*s,-fx*s,fy*c];M.push(W/2-(M[0]*w+M[2]*h)/2,H/2-(M[1]*w+M[3]*h)/2);
  return {w,h,W,H,matrix:M};
}
// A point on the finished picture, as fractions of the uncut piece.
export function toPiece(frame,X,Y){const [a,b,c,d,e,f]=frame.matrix,det=a*d-b*c,x=X-e,y=Y-f;return [(d*x-c*y)/det/frame.w,(a*y-b*x)/det/frame.h];}

// The turn and mirror buttons act on the visible picture, also when mirrored.
export const turned=(o,step)=>({...o,turn:(o.turn+(o.mirror!==o.flip?-step:step)+4)&3});
export const mirrored=(o,key)=>({...o,[key]:!o[key],straighten:-o.straighten||0});

// ---- Browser canvases.
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const context=c=>{const x=c.getContext('2d',{willReadFrequently:true});if(!x)throw Error('This device has no memory left for the picture.');return x;};
// Pictures with transparency are put on white, or on black if the drawing is light.
export async function openPicture(blob){
  let bmp;try{bmp=await createImageBitmap(blob);}catch{throw Error('This image cannot be opened for cutting.');}
  const c=canvas(bmp.width,bmp.height),x=context(c);x.drawImage(bmp,0,0);bmp.close?.();
  if(blob.type!=='image/jpeg'){const s=canvas(Math.min(256,c.width),Math.min(256,c.height)),sx=context(s);sx.drawImage(c,0,0,s.width,s.height);const d=sx.getImageData(0,0,s.width,s.height).data;let clear=0,sum=0,solid=0;for(let p=0;p<d.length;p+=4){if(d[p+3]<250)clear++;if(d[p+3]>127){sum+=lum(d[p],d[p+1],d[p+2]);solid++;}}
    if(clear){x.globalCompositeOperation='destination-over';x.fillStyle=solid&&sum/solid>170?'#000':'#fff';x.fillRect(0,0,c.width,c.height);x.globalCompositeOperation='source-over';}}
  return c;
}
const measures=new WeakMap();
function measured(picture,shape){
  // Shapes are never changed in place, so a shape object is a safe key.
  let m=measures.get(shape);if(m)return m;const k=Math.min(1,360/Math.max(shape.w,shape.h)),w=Math.max(1,Math.round(shape.w*k)),h=Math.max(1,Math.round(shape.h*k)),c=canvas(w,h),x=context(c);
  x.imageSmoothingQuality='high';x.drawImage(picture,shape.x,shape.y,shape.w,shape.h,0,0,w,h);const d=x.getImageData(0,0,w,h);let mask=null;
  if(shape.kind!=='rect'){const s=canvas(w,h),sx=context(s);tracePath(sx,shape,0,0,w,h);sx.fill();const a=sx.getImageData(0,0,w,h).data;mask=new Uint8Array(w*h);let any=false;for(let i=0;i<mask.length;i++){mask[i]=a[i*4+3]>127?1:0;any||=!!mask[i];}if(!any)mask=null;}
  m=measurePiece(d.data,w,h,mask);measures.set(shape,m);return m;
}
// maxSide limits previews; without it the piece has the image's own resolution.
export function renderPiece(picture,piece,maxSide=Infinity){
  const {shape,clean:o}=piece,scale=Math.min(1,maxSide/Math.max(shape.w,shape.h)),f=outputFrame(shape,o,scale),{w,h}=f,m=measured(picture,shape),plan=planTone(m,o),css=c=>`rgb(${c.join(',')})`;
  const raw=canvas(w,h),rx=context(raw);rx.imageSmoothingQuality='high';rx.drawImage(picture,shape.x,shape.y,shape.w,shape.h,0,0,w,h);
  if(o.even||o.brightness||o.contrast||o.mono){const d=rx.getImageData(0,0,w,h);applyTone(d.data,w,h,m,o,plan);rx.putImageData(d,0,0);}
  let cut=raw,cx=rx;
  if(shape.kind!=='rect'){cut=canvas(w,h);cx=context(cut);cx.fillStyle=css(plan.bg);cx.fillRect(0,0,w,h);cx.save();tracePath(cx,shape,0,0,w,h);cx.clip();cx.drawImage(raw,0,0);cx.restore();}
  if(o.strokes.length){cx.strokeStyle=cx.fillStyle=css(plan.bg);cx.lineCap=cx.lineJoin='round';for(const s of o.strokes){const r=s.r*Math.max(w,h);cx.lineWidth=2*r;cx.beginPath();if(s.points.length===1){cx.arc(s.points[0][0]*w,s.points[0][1]*h,r,0,Math.PI*2);cx.fill();}else{s.points.forEach(([a,b],i)=>i?cx.lineTo(a*w,b*h):cx.moveTo(a*w,b*h));cx.stroke();}}}
  if(o.specks||o.swap){const d=cx.getImageData(0,0,w,h);if(o.specks)removeSpecks(d.data,w,h,plan,speckArea(o.specks,w,h));if(o.swap)swapLight(d.data);cx.putImageData(d,0,0);}
  const out=canvas(f.W,f.H),ox=context(out);ox.fillStyle=css(o.swap?swapColour(plan.bg):plan.bg);ox.fillRect(0,0,f.W,f.H);ox.imageSmoothingEnabled=o.straighten!==0;ox.imageSmoothingQuality='high';ox.setTransform(...f.matrix);ox.drawImage(cut,0,0);
  out.frame=f;out.fill=ox.fillStyle;return out;
}
