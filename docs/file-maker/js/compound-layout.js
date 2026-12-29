// Automatic editable compound suggestions. Numerical nasin nanpa placement
// references provide a starting point; current outlines determine actual fit.
import reference from './nasin-compound-placements.js?v=0.3.64-rc.1';
const wordIndex=new Map(reference.words.map((w,i)=>[w,i]));
const N=reference.words.length;
export function referencePlacement(left,op,right){
  const a=wordIndex.get(left),b=wordIndex.get(right),table=reference.tables[op];
  if(a===undefined||b===undefined||!table)return null;
  const i=table[a*N+b];return i<0?null:reference.geometry[i];
}
const W=600,H=460;
const STACK=[[70,240,530,430],[70,30,530,220]];
const SIDE=[[30,40,290,420],[310,40,570,420]];
const OUTER=[75,25,525,435];
const valid=b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[2]>b[0]&&b[3]>b[1];
const width=b=>b[2]-b[0],height=b=>b[3]-b[1];
const cx=b=>(b[0]+b[2])/2,cy=b=>(b[1]+b[3])/2;
const r=n=>Math.round(n*1e5)/1e5;
export function fitComponent(word,source,target){
  if(!valid(source)||!valid(target))throw new Error('Compound component has no visible bounds');
  const scale=Math.min(1.999, width(target)/width(source),height(target)/height(source));
  return {word,x:r(cx(target)-scale*cx(source)),y:r(cy(target)-scale*cy(source)),scale:r(scale),rotation:0};
}
export function placedBounds(part,box){return [part.x+part.scale*box[0],part.y+part.scale*box[1],part.x+part.scale*box[2],part.y+part.scale*box[3]];}
export function stageReference(record){
  if(!record)return null;
  const a=record.slice(1,5),b=record.slice(5,9);
  if(!valid(a)||!valid(b))return null;
  const x0=Math.min(a[0],b[0]),x1=Math.max(a[2],b[2]),y0=Math.min(a[1],b[1]),y1=Math.max(a[3],b[3]);
  const s=Math.min(520/(x1-x0),410/(y1-y0)),x=W/2-s*(x0+x1)/2,y=H/2+s*(y0+y1)/2;
  return {mode:record[0],boxes:[a,b].map(q=>[x+s*q[0],y-s*q[3],x+s*q[2],y-s*q[1]])};
}
// Find an empty rectangle for the inner glyph's entire ink bounding box.
// This is deliberately conservative: no sampled ink overlap is permitted.
// With no reference hint, only closed holes count (outside flood-filled).
// A known reference nesting may use an open cavity, constrained to its hint.
export function cavityRectangle(outer,sourceAspect,contains,{hint=null,grid=64}={}){
  if(!valid(outer)||!(sourceAspect>0)||typeof contains!=='function')return null;
  const n=grid,dx=width(outer)/n,dy=height(outer)/n,ink=new Uint8Array(n*n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const px=outer[0]+(x+.5)*dx,py=outer[1]+(y+.5)*dy;
    ink[y*n+x]=contains(px,py)?1:0;
  }
  // Dilate one grid cell to provide clearance against antialiased edges and
  // rounding. This is a conservative sampled test, not a curve-intersection proof.
  if(!ink.some(Boolean))return null;
  const blocked=ink.slice();
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(ink[y*n+x])for(let yy=Math.max(0,y-1);yy<=Math.min(n-1,y+1);yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(n-1,x+1);xx++)blocked[yy*n+xx]=1;
  if(!hint){
    const outside=new Uint8Array(n*n),q=[];
    const add=(x,y)=>{if(x<0||y<0||x>=n||y>=n)return;const i=y*n+x;if(ink[i]||outside[i])return;outside[i]=1;q.push(i);};
    for(let i=0;i<n;i++){add(i,0);add(i,n-1);add(0,i);add(n-1,i);}
    for(let i=0;i<q.length;i++){const p=q[i],x=p%n,y=Math.floor(p/n);add(x-1,y);add(x+1,y);add(x,y-1);add(x,y+1);}
    for(let i=0;i<blocked.length;i++)if(outside[i])blocked[i]=1;
  }
  const stride=n+1,prefix=new Int32Array(stride*stride);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)prefix[(y+1)*stride+x+1]=blocked[y*n+x]+prefix[y*stride+x+1]+prefix[(y+1)*stride+x]-prefix[y*stride+x];
  const empty=(x,y,w,h)=>prefix[(y+h)*stride+x+w]-prefix[y*stride+x+w]-prefix[(y+h)*stride+x]+prefix[y*stride+x]===0;
  const wanted=hint&&valid(hint)?hint:outer;
  const targetX=cx(wanted),targetY=cy(wanted),maxW=Math.min(width(outer)*.84,hint?width(wanted)*1.12:Infinity),maxH=Math.min(height(outer)*.84,hint?height(wanted)*1.12:Infinity);
  // Search descending size; pick the closest center to the reference anchor.
  // One-cell outer border keeps a candidate strictly inside the outer bounds.
  const maxCells=Math.min(n-2,Math.floor(maxW/dx),Math.floor(maxH*sourceAspect/dx));
  for(let w=maxCells;w>=3;w--){
    const h=Math.max(2,Math.ceil(w*dx/sourceAspect/dy));if(h>n-2||h*dy>maxH+dy)continue;
    let best=null,score=Infinity;
    for(let y=1;y+h<n;y++)for(let x=1;x+w<n;x++){
      if(!empty(x,y,w,h))continue;
      const box=[outer[0]+x*dx,outer[1]+y*dy,outer[0]+(x+w)*dx,outer[1]+(y+h)*dy];
      if(hint&&(Math.abs(cx(box)-targetX)>Math.max(width(wanted)*.55,dx*2)||Math.abs(cy(box)-targetY)>Math.max(height(wanted)*.55,dy*2)))continue;
      const dist=((cx(box)-targetX)/width(outer))**2+((cy(box)-targetY)/height(outer))**2;
      if(dist<score){score=dist;best=box;}
    }
    if(best)return best;
  }
  return null;
}
export function suggestCompound(left,op,right,first,second,defaults=null){
  const a=valid(first?.bounds)?first.bounds:[26,26,230,230],b=valid(second?.bounds)?second.bounds:[26,26,230,230];
  const ref=stageReference(referencePlacement(left,op,right));
  const result=(mode,parts,note)=>({name:`${left}${op}${right}`,left,operator:op,right,parts,type:'custom-override',suggestionMode:mode,suggestionNote:note});
  const pair=(boxes)=>[fitComponent(left,a,boxes[0]),fitComponent(right,b,boxes[1])];
  const stack=()=>{
    // Show the same two bands and offsets on the editable stage. Its
    // coordinate normalization differs from the native compiled preview.
    let boxes=STACK;
    if(defaults){
      const top=Number(defaults.cartoucheTop??1000),bottom=Number(defaults.cartoucheBottom??-210);
      const lo=Math.max(-100,bottom+20),hi=Math.min(900,top-20);
      const shift=Math.max(Math.min(0,bottom+20-lo),Math.min(Math.max(0,top-20-hi),Number(defaults.stackBaselineOffset??0)));
      const gap=Math.min((hi-lo)/4,Math.max(0,40+Number(defaults.stackVerticalSeparation??0)));
      const band=(hi-lo-gap)/2,horizontal=Number(defaults.stackHorizontalOffset??0),stageScale=1200/460;
      boxes=[0,1].map(role=>{
        const x=600+horizontal*(role-.5),half=Math.min(x-20,1180-x);
        const y=lo+role*(band+gap)+shift;
        return [300+(x-half-600)/stageScale,230+(400-y-band)/stageScale,300+(x+half-600)/stageScale,230+(400-y)/stageScale];
      });
    }else if(ref?.mode==='stack'&&ref.boxes[1][3]<ref.boxes[0][1])boxes=ref.boxes;
    return result('stack',pair(boxes),'Automatic stack: second glyph above first; aspect ratios retained.');
  };
  if(op==='-')return stack();
  // Closed counters in the user's own outline take precedence over a word's
  // reference classification. Reference scale boxes are a hint, not a mandate.
  const outerPart=fitComponent(left,a,ref?.mode==='scale'?ref.boxes[0]:OUTER),outer=placedBounds(outerPart,a);
  if(typeof first?.contains==='function'){
    const ink=(x,y)=>first.contains((x-outerPart.x)/outerPart.scale,(y-outerPart.y)/outerPart.scale);
    const aspect=width(b)/height(b);
    const hint=ref?.mode==='scale'?ref.boxes[1]:null;
    const cavity=cavityRectangle(outer,aspect,ink,{hint})||(hint?cavityRectangle(outer,aspect,ink):null);
    let target=cavity;
    if(target&&defaults){
      const unit=460/1200,m=(Number(defaults.compoundClearance??20)+2)*unit;
      const w=width(target)-2*m,h=height(target)-2*m;
      if(w>0&&h>0){const cx=(target[0]+target[2])/2+Math.max(-.45*w,Math.min(.45*w,Number(defaults.compoundOffsetX??0)*unit));const cy=(target[1]+target[3])/2+Math.max(-.45*h,Math.min(.45*h,-Number(defaults.compoundOffsetY??0)*unit));const size=Number(defaults.compoundSize??100)/100;const hw=Math.min(cx-target[0]-m,target[2]-m-cx)*size,hh=Math.min(cy-target[1]-m,target[3]-m-cy)*size;target=[cx-hw,cy-hh,cx+hw,cy+hh];}else target=null;
    }
    if(target&&width(target)>=width(outer)*.13&&height(target)>=height(outer)*.13){
      return result('scale',[outerPart,fitComponent(right,b,target)],'Automatic nesting: sampled clearance checked against the current outer glyph.');
    }
  }else if(ref?.mode==='scale'){
    return result('scale',pair(ref.boxes),'Reference nesting suggestion; draw or copy the outer glyph to check its actual clearance.');
  }
  if(op==='&')return stack();
  return result('separate',pair(SIDE),'No safe nesting found. Separate scaled components shown for manual adjustment; no stack substituted for explicit +.');
}
