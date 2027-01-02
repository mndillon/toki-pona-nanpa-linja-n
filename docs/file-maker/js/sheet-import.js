/* A font from a filled-in drawing sheet (SP Font Maker 5.0) saved as a PDF with
 * real outlines. Page 1 only. What is drawn in dark ink in each box is read as
 * vector shapes: fills keep their own points, pen strokes become outlines, and
 * white drawn over ink rubs it out. The result is a small TrueType font, which
 * then goes the same way as any imported font. */
import {W,H,UNIT,TOP,STEP,BAND,ROWS,TICKS,TICK,boxes} from './sheet-layout.js?v=0.3.66-live.23';
const VENDOR=new URL('../vendor/',import.meta.url),CELL=600,BOX=500,END=1200,STANDARD_RAILS=[[-290,-210],[1000,1080]];
let tools=null,shapeTools=null;
/* The shape tools alone, for an SVG. */
export function loadShapeTools(){
  return shapeTools||=(async()=>{
    if(!globalThis.PathKitInit)await new Promise((ok,fail)=>{const s=document.createElement('script');s.src=new URL('pathkit/pathkit.js',VENDOR).href;s.onload=ok;s.onerror=()=>fail(Error('The shape tools could not be loaded.'));document.head.append(s);});
    return {kit:await globalThis.PathKitInit({locateFile:f=>new URL(`pathkit/${f}`,VENDOR).href})};
  })().catch(e=>{shapeTools=null;throw e;});
}
/* The PDF reader and the shape tools are fetched when a sheet is first opened. */
export function loadSheetTools(){
  return tools||=(async()=>{
    const pdfjs=await import(new URL('pdfjs/pdf.js',VENDOR).href);pdfjs.GlobalWorkerOptions.workerSrc=new URL('pdfjs/pdf.worker.js',VENDOR).href;
    return {pdfjs,...await loadShapeTools()};
  })().catch(e=>{tools=null;throw e;});
}
const times=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
const brightness=a=>{if(typeof a==='string'){const n=parseInt(a.slice(1),16);a=[n>>16&255,n>>8&255,n&255];}return a?.length>=3?(.299*a[0]+.587*a[1]+.114*a[2])/255:0;};
const bounds=cmds=>{let x0=1/0,y0=1/0,x1=-1/0,y1=-1/0;for(const c of cmds)for(let i=1;i<c.length;i+=2){x0=Math.min(x0,c[i]);x1=Math.max(x1,c[i]);y0=Math.min(y0,c[i+1]);y1=Math.max(y1,c[i+1]);}return [x0,y0,x1,y1];};
/* Everything the page paints, as separate shapes in points from the top left. */
function painted(pdfjs,ops,view){
  const O=pdfjs.OPS,out=[];let images=0,stack=[],order=0,path=null;
  let s={m:view.transform,width:1,cap:0,join:0,miter:10,dash:null,fill:0,stroke:0,fa:1,sa:1};
  const paint=(fill,stroke,even)=>{
    if(!path)return;const parts=path;path=null;order++;const k=Math.sqrt(Math.abs(s.m[0]*s.m[3]-s.m[1]*s.m[2]));
    const add=how=>parts.forEach(cmds=>out.push({cmds,box:bounds(cmds),order:how.order,...how}));
    if(fill)add({order:order*2,how:even?'evenodd':'nonzero',light:1-(1-s.fill)*s.fa});
    if(stroke)add({order:order*2+1,how:'stroke',light:1-(1-s.stroke)*s.sa,pen:{width:Math.max(s.width*k,.25),cap:s.cap,join:s.join,miter:s.miter,dash:s.dash&&s.dash.map(v=>v*k)}});
  };
  const build=([list,args])=>{
    const at=(x,y)=>[s.m[0]*x+s.m[2]*y+s.m[4],s.m[1]*x+s.m[3]*y+s.m[5]];let i=0,part=null,cur=[0,0],begin=[0,0];path||=[];
    const start=(x,y)=>{part=[['M',...at(x,y)]];path.push(part);cur=begin=[x,y];},need=()=>{if(!part)start(...cur);};
    for(const op of list){
      if(op===O.moveTo)start(args[i++],args[i++]);
      else if(op===O.lineTo){need();cur=[args[i++],args[i++]];part.push(['L',...at(...cur)]);}
      else if(op===O.curveTo||op===O.curveTo2||op===O.curveTo3){need();const a=op===O.curveTo2?cur:[args[i++],args[i++]],b=[args[i++],args[i++]],c=op===O.curveTo3?b:[args[i++],args[i++]];part.push(['C',...at(...a),...at(...b),...at(...c)]);cur=c;}
      else if(op===O.closePath){if(part){part.push(['Z']);cur=begin;part=null;}}
      else if(op===O.rectangle){const [x,y,w,h]=[args[i++],args[i++],args[i++],args[i++]];start(x,y);part.push(['L',...at(x+w,y)],['L',...at(x+w,y+h)],['L',...at(x,y+h)],['Z']);part=null;cur=begin=[x,y];}
    }
    path=path.filter(p=>p.length>1);if(!path.length)path=null;
  };
  const close=()=>path?.forEach(p=>{if(p.at(-1)[0]!=='Z')p.push(['Z']);});
  ops.fnArray.forEach((fn,n)=>{
    const a=ops.argsArray[n];
    switch(fn){
      case O.save:stack.push({...s});break;case O.restore:s=stack.pop()||s;break;
      case O.transform:s={...s,m:times(s.m,a)};break;
      case O.paintFormXObjectBegin:stack.push({...s});if(a?.[0])s={...s,m:times(s.m,a[0])};break;case O.paintFormXObjectEnd:s=stack.pop()||s;break;
      case O.setLineWidth:s={...s,width:a[0]};break;case O.setLineCap:s={...s,cap:a[0]};break;case O.setLineJoin:s={...s,join:a[0]};break;case O.setMiterLimit:s={...s,miter:a[0]};break;
      case O.setDash:s={...s,dash:a[0]?.length?[a[0][0],a[0][1]??a[0][0],a[1]||0]:null};break;
      case O.setGState:for(const [k,v] of a[0])if(k==='LW')s={...s,width:v};else if(k==='LC')s={...s,cap:v};else if(k==='LJ')s={...s,join:v};else if(k==='CA')s={...s,sa:v};else if(k==='ca')s={...s,fa:v};break;
      case O.setFillRGBColor:s={...s,fill:brightness(a.length===1?a[0]:a)};break;case O.setStrokeRGBColor:s={...s,stroke:brightness(a.length===1?a[0]:a)};break;
      case O.setFillColorN:s={...s,fill:0};break;case O.setStrokeColorN:s={...s,stroke:0};break;
      case O.constructPath:build(a);break;case O.endPath:path=null;break;
      case O.closeStroke:close();paint(0,1);break;case O.stroke:paint(0,1);break;case O.fill:paint(1,0);break;case O.eoFill:paint(1,0,1);break;
      case O.fillStroke:paint(1,1);break;case O.eoFillStroke:paint(1,1,1);break;case O.closeFillStroke:close();paint(1,1);break;case O.closeEOFillStroke:close();paint(1,1,1);break;
      case O.paintImageXObject:case O.paintInlineImageXObject:case O.paintImageXObjectRepeat:case O.paintImageMaskXObject:images+=Math.abs(s.m[0]*s.m[3]-s.m[1]*s.m[2]);break;
    }
  });
  return {shapes:out,images};
}
/* The nine black frames say where the sheet is, and how large, on the page. */
function findSheet(shapes){
  const frames=[];
  for(const {box:[x0,y0,x1,y1]} of shapes){const w=x1-x0,h=y1-y0;if(h>0&&Math.abs(w/h-1698/BAND)<.35&&!frames.some(f=>Math.abs(f.x-x0)<w/300&&Math.abs(f.y-y0)<w/300))frames.push({x:x0,y:y0,w});}
  for(const f of frames){
    const k=f.w/1698,rows=Array.from({length:ROWS},(_,r)=>frames.find(q=>Math.abs(q.w-f.w)<f.w/200&&Math.abs(q.x-f.x)<f.w/200&&Math.abs(q.y-f.y-STEP*k*r)<f.w/200));
    if(rows.every(Boolean)&&upright(shapes,rows))return {k:(rows.at(-1).y-rows[0].y)/(STEP*(ROWS-1)),x:f.x-42*k,y:f.y-TOP*k};
  }
  return null;
}
/* The licence boxes are below the last frame, and nothing like them above. */
const upright=(shapes,rows)=>{const k=rows[0].w/1698,count=(from,to)=>shapes.filter(({box:b})=>Math.abs(b[2]-b[0]-TICK*k)<k&&Math.abs(b[3]-b[1]-TICK*k)<k&&b[1]>from&&b[3]<to).length,last=rows.at(-1).y+BAND*k;return count(last,last+200*k)>0||!count(rows[0].y-200*k,rows[0].y);};
/* ---- Curves. Work is in font units, y up, 1200 to the em. */
const flat=c=>{// a TrueType contour as straight pieces, for measuring only
  const out=[],n=c.length,mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];let s=c.findIndex(p=>p[2]),p0=s<0?mid(c[n-1],c[0]):c[s];if(s<0)s=n-1;out.push(p0);
  for(let i=1;i<=n;i++){const p=c[(s+i)%n];if(p[2]){out.push(p);p0=p;continue;}const q=c[(s+i+1)%n],e=q[2]?q:mid(p,q);for(let t=1;t<=8;t++){const u=t/8,v=1-u;out.push([v*v*p0[0]+2*u*v*p[0]+u*u*e[0],v*v*p0[1]+2*u*v*p[1]+u*u*e[1]]);}p0=e;if(q[2])i++;}
  return out;
};
const area=p=>{let a=0;for(let i=0;i<p.length;i++){const q=p[(i+1)%p.length];a+=p[i][0]*q[1]-q[0]*p[i][1];}return a/2;};
function quads(out,p,a,b,c,depth=0){
  // A quadratic curve written as a cubic, as our own sheets hold: exactly that.
  const q=[(3*a[0]-p[0])/2,(3*a[1]-p[1])/2],r=[(3*b[0]-c[0])/2,(3*b[1]-c[1])/2];
  if(Math.hypot(q[0]-r[0],q[1]-r[1])<(depth?1.6:.2)||depth>6){out.push([(q[0]+r[0])/2,(q[1]+r[1])/2,0],[...c,1]);return;}
  const m=(u,v)=>[(u[0]+v[0])/2,(u[1]+v[1])/2],ab=m(p,a),bc=m(a,b),cd=m(b,c),x=m(ab,bc),y=m(bc,cd),z=m(x,y);quads(out,p,ab,x,z,depth+1);quads(out,z,y,cd,c,depth+1);
}
function contoursOf(cmds){// [verb, numbers...] to TrueType points
  const out=[];let c=null,p=[0,0];
  for(const [k,...v] of cmds){
    if(k==='M'){c=[[v[0],v[1],1]];out.push(c);p=v;}else if(!c)continue;
    else if(k==='L'){c.push([v[0],v[1],1]);p=v;}else if(k==='Q'){c.push([v[0],v[1],0],[v[2],v[3],1]);p=v.slice(2);}
    else if(k==='C'){quads(c,p,v.slice(0,2),v.slice(2,4),v.slice(4,6));p=v.slice(4);}
  }
  return tidy(out);
}
function tidy(list){
  return list.map(c=>{const r=c.map(([x,y,on])=>[Math.round(x),Math.round(y),on]).filter((p,i,a)=>{const q=a[(i+a.length-1)%a.length];return a.length<2||!(p[0]===q[0]&&p[1]===q[1]&&p[2]&&q[2]);});return r;}).filter(c=>c.length>2&&Math.abs(area(flat(c)))>=40);
}
/* Outer shapes one way round and holes the other, whatever drew them. */
function wind(list){
  const polys=list.map(flat),inside=(p,poly)=>{let r=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++)if((poly[i][1]>p[1])!==(poly[j][1]>p[1])&&p[0]<(poly[j][0]-poly[i][0])*(p[1]-poly[i][1])/(poly[j][1]-poly[i][1])+poly[i][0])r=!r;return r;};
  return list.map((c,i)=>{const p=polys[i],probe=[(p[0][0]+p[1][0])/2+(p[1][1]-p[0][1])*1e-4,(p[0][1]+p[1][1])/2-(p[1][0]-p[0][0])*1e-4],depth=polys.filter((q,j)=>j!==i&&inside(probe,q)).length,clockwise=area(p)<0;return clockwise===(depth%2===0)?c:turn(c);});
}
const turn=c=>[c[0],...c.slice(1).reverse()];
const outward=list=>{const a=list.map(c=>area(flat(c))),big=a.reduce((m,v)=>Math.abs(v)>Math.abs(m)?v:m,0);return big>0?list.map(turn):list;};
function kitPath(kit,cmds){const p=kit.NewPath();for(const [k,...v] of cmds)if(k==='M')p.moveTo(...v);else if(k==='L')p.lineTo(...v);else if(k==='Q')p.quadraticCurveTo(...v);else if(k==='C')p.bezierCurveTo(...v);else p.closePath();return p;}
const kitContours=(kit,list)=>{const p=kit.NewPath();for(const c of list){const n=c.length;let s=c.findIndex(q=>q[2]),mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2],start=s<0?mid(c[n-1],c[0]):c[s];if(s<0)s=n-1;p.moveTo(start[0],start[1]);for(let i=1;i<=n;i++){const q=c[(s+i)%n];if(q[2]){p.lineTo(q[0],q[1]);continue;}const r=c[(s+i+1)%n],e=r[2]?r:mid(q,r);p.quadraticCurveTo(q[0],q[1],e[0],e[1]);if(r[2])i++;}p.closePath();}return p;};
export function fromKit(path){
  const out=[];let last=[0,0];
  const conic=(p,a,b,w,n)=>{if(!n){out.push(['Q',...a,...b]);return;}const k=1/(1+w),u=Math.sqrt(.5+w/2),m1=[(p[0]+w*a[0])*k,(p[1]+w*a[1])*k],m2=[(w*a[0]+b[0])*k,(w*a[1]+b[1])*k],m=[(m1[0]+m2[0])/2,(m1[1]+m2[1])/2];conic(p,m1,m,u,n-1);conic(m,m2,b,u,n-1);};
  for(const [verb,...v] of path.toCmds()){
    if(verb===0){out.push(['M',...v]);last=v;}else if(verb===1){out.push(['L',...v]);last=v;}else if(verb===2){out.push(['Q',...v]);last=v.slice(2);}
    else if(verb===3){conic(last,v.slice(0,2),v.slice(2,4),v[4],2);last=v.slice(2,4);}else if(verb===4){out.push(['C',...v]);last=v.slice(4);}else out.push(['Z']);
  }
  return wind(contoursOf(out));
}
/* One box's ink as contours. A single plain fill keeps its exact points. */
function inkOf(kit,shapes,place){
  const groups=new Map();for(const s of shapes){if(!groups.has(s.order))groups.set(s.order,[]);groups.get(s.order).push(s);}
  const list=[...groups.values()].sort((a,b)=>a[0].order-b[0].order).map(g=>({how:g[0].how,pen:g[0].pen,white:g[0].light>.9,cmds:g.flatMap(s=>s.cmds.map(([k,...v])=>[k,...v.map((n,i)=>i%2?place[3]+place[1]*n:place[2]+place[0]*n)]))}));
  while(list[0]?.white)list.shift();if(!list.length)return [];
  if(list.length===1&&list[0].how==='nonzero')return outward(contoursOf(list[0].cmds));
  const sum=kit.NewPath();
  for(const l of list){
    let p=kitPath(kit,l.cmds);
    if(l.how==='stroke'){const k=place[0],{width,cap,join,miter,dash}=l.pen;if(dash&&dash[0]+dash[1]>0)p.dash(dash[0]*k,dash[1]*k,dash[2]*k);
      // A dot is a line with no length. The shape tools drop it, so draw it.
      const b=bounds(l.cmds);if(b[2]-b[0]<1e-6&&b[3]-b[1]<1e-6){if(!cap)continue;p.delete();p=kit.NewPath();const r=width*k/2;if(cap===1)p.arc(b[0],b[1],r,0,Math.PI*2);else p.rect(b[0]-r,b[1]-r,2*r,2*r);}
      else p.stroke({width:width*k,cap:[kit.StrokeCap.BUTT,kit.StrokeCap.ROUND,kit.StrokeCap.SQUARE][cap]||kit.StrokeCap.BUTT,join:[kit.StrokeJoin.MITER,kit.StrokeJoin.ROUND,kit.StrokeJoin.BEVEL][join]||kit.StrokeJoin.MITER,miter_limit:miter});}
    else if(l.how==='evenodd')p.setFillType(kit.FillType.EVENODD);
    if(!sum.op(p,l.white?kit.PathOp.DIFFERENCE:kit.PathOp.UNION))throw Error('its shapes could not be joined');p.delete();
  }
  const r=fromKit(sum);sum.delete();return r;
}
const move=(list,dx,dy=0)=>list.map(c=>c.map(([x,y,on])=>[Math.round(x+dx),Math.round(y+dy),on]));
const extent=list=>{const p=list.flatMap(flat);return p.length?[Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))].map(Math.round):null;};
/* Where a vertical line at x runs through ink, from the bottom up. */
function bands(list,x){
  const hits=[];for(const p of list.map(flat))for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];if((a[0]>x)!==(b[0]>x))hits.push([a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]),a[0]<b[0]?1:-1]);}
  hits.sort((a,b)=>a[0]-b[0]);const out=[];let n=0;for(const [y,d] of hits){if(!n)out.push([y,y]);n+=d;if(!n)out.at(-1)[1]=y;}return out.filter(b=>b[1]-b[0]>2);
}
const median=v=>[...v].sort((a,b)=>a-b)[v.length>>1];
function clip(kit,list,x0,x1){const a=kitContours(kit,list),b=kit.NewPath();b.rect(x0,-4000,x1-x0,8000);if(!a.op(b,kit.PathOp.INTERSECT))throw Error('it could not be cut');const r=fromKit(a);a.delete();b.delete();return r;}
const rail=([lo,hi])=>[[-1260,Math.round(lo),1],[-1260,Math.round(hi),1],[60,Math.round(hi),1],[60,Math.round(lo),1]];
/* One end, joined to the lines it belongs to. `side` is 1 for a left end, whose
 * lines run on to the right, and -1 for a right end.
 * Tips that are nearly right are bent onto the lines. Tips that stop short, or
 * are further off than a bend can hide, get a short link to the lines instead;
 * where there is no room for the link the end becomes that much wider. */
const STUB=30,NEAR=60,CUTS=[CELL,CELL-50,BOX,BOX-50,BOX-100,BOX-150,BOX-200];
const apart=(b,lines)=>Math.max(...lines.flatMap((l,i)=>[0,1].map(e=>Math.abs(b[i][e]-l[e]))));
/* The bands that stand for `lines`, or null: outer ones if there are more. */
const facing=(b,lines)=>!b.length||b.length<Math.min(lines.length,2)?null:b.length===lines.length?b:lines.length===2?[b[0],b.at(-1)]:lines.length===1?[b[0]]:null;
function endPiece(kit,ink,lines,side,tipOf){
  const at=x=>facing(bands(ink,x+.37),lines),fits=x=>{const b=at(x);return !!b&&apart(b,lines)<NEAR;};
  // Best: level for a while. Else: near enough at one place. Else: a link.
  let cut=CUTS.map(c=>-side*c).find(c=>[-STUB,0,STUB].every(q=>fits(c+side*q)))??CUTS.map(c=>-side*c).find(c=>fits(c-side*STUB)),link=0,near;
  if(cut!=null)near=cut-side*STUB;
  else{
    near=tipOf();const b=at(near);if(!b)throw Error(MISSING);
    const off=apart(b,lines),need=off<=NEAR?0:Math.min(200,Math.max(40,off-NEAR)),home=-side*CELL;
    cut=side*(home-near)>=need+STUB?home:near+side*(need+STUB);link=Math.max(0,side*(cut-home));
  }
  const b=at(near),part=side>0?clip(kit,ink,-4000,near):clip(kit,ink,near,4000),linked=apart(b,lines)>=NEAR||Math.abs(cut-near)>STUB+1;if(!part.length)throw Error(MISSING);
  // As far as a bend goes, and the link does the rest.
  const met=b.map((q,i)=>{const [lo,hi]=lines[i],d=(lo+hi-q[0]-q[1])/2,m=(q[0]+q[1])/2+Math.sign(d)*Math.min(Math.abs(d),NEAR);return Math.abs(d)<=NEAR?[lo,hi]:[m-(hi-lo)/2,m+(hi-lo)/2];}),from=b.flat(),to=met.flat(),bend=y=>{if(y<=from[0])return y+to[0]-from[0];for(let i=1;i<from.length;i++)if(y<=from[i])return to[i-1]+(y-from[i-1])*(to[i]-to[i-1])/Math.max(1e-6,from[i]-from[i-1]);return y+to.at(-1)-from.at(-1);};
  const p=kitContours(kit,part.map(c=>c.map(([x,y,on])=>[x,bend(y),on])));
  lines.forEach(([lo,hi],i)=>{
    const r=kit.NewPath(),level=cut-side*STUB,[u,v]=met[i],back=near-side*2;
    r.moveTo(back,u);r.lineTo(near,u);r.lineTo(level,lo);r.lineTo(cut,lo);r.lineTo(cut,hi);r.lineTo(level,hi);r.lineTo(near,v);r.lineTo(back,v);r.closePath();
    if(!p.op(r,kit.PathOp.UNION))throw Error('it could not be joined to its line');r.delete();});
  const out=fromKit(p);p.delete();return {contours:out,cut,linked,wider:Math.round(link)};
}
/* An end takes the standard space, and more only if its ink needs it: what a
 * link adds goes into the empty part in front. */
const room=(reach,cut)=>Math.max(END-(CELL-cut),Math.ceil(reach-CELL)+20);
const MISSING='its lines could not be found';
/* The place nearest the middle where a side still has what `test` asks, past
 * the rounding of the pen's tip, which would make the line too thin. */
function tip(ink,side,test,from=0){const [x0,,x1]=extent(ink),end=side>0?x0:x1;for(let x=from;side*(x-end)>0;x-=side*10)if([0,1].every(q=>test(bands(ink,x-side*q*8+.37)))){
    let at=x-side*8;const thick=x=>{const b=bands(ink,x+.37);return test(b)?Math.min(b[0][1]-b[0][0],b.at(-1)[1]-b.at(-1)[0]):0;};
    for(let i=0;i<8&&thick(at-side*10)>thick(at)*1.02;i++)at-=side*10;return at;}
  return null;}
/* The cartouche is one shape round a sign. It becomes a left end, a right end
 * and one line above and below, all at the same heights, so that hand-drawn
 * ones meet too. Two separate brackets will do: they give the heights. */
function cartouche(kit,ink,widths){
  const two=b=>b.length>=2&&b.at(-1)[0]>b[0][1]+300,found=Array.from({length:9},(_,i)=>bands(ink,-400+100*i+.37)),pairs=found.filter(two),tips=[1,-1].map(side=>tip(ink,side,two)),whole=pairs.length===found.length;
  if(tips.some(x=>x==null))throw Error('it needs a line above and a line below the a, or a bracket on each side of it');
  // Lines drawn double are kept double.
  const use=whole?pairs:[...pairs,...tips.map(x=>bands(ink,x+.37))],count=whole&&pairs.every(b=>b.length===4)?4:2,lines=Array.from({length:count},(_,i)=>[0,1].map(e=>{const v=use.map(b=>(count===4?b[i]:i?b.at(-1):b[0])[e]);return whole?median(v):v.reduce((a,n)=>a+n)/v.length;}));
  if(count===2){const k=(lines[0][1]-lines[0][0]+lines[1][1]-lines[1][0])/2;for(const l of lines){const m=(l[0]+l[1])/2;l[0]=m-k/2;l[1]=m+k/2;}}
  const [a,b]=[1,-1].map((side,i)=>endPiece(kit,ink,lines,side,()=>tips[i]!=null&&side*(tips[i]+side*CELL)<0?tips[i]:tip(ink,side,two,-side*CELL)??tips[i])),[x0,,x1]=extent(ink),[adv0,adv1]=widths?.length===2?widths:[room(-x0,-a.cut),room(x1,b.cut)];
  const uneven=whole?Math.max(...[pairs[0],pairs.at(-1)].map(b=>Math.max(Math.abs(b[0][0]-lines[0][0]),Math.abs(b.at(-1)[1]-lines.at(-1)[1])))):0;
  return {start:{contours:move(a.contours,CELL+adv0),advance:a.cut+CELL+adv0},end:{contours:move(b.contours,-b.cut),advance:CELL+adv1-b.cut},line:{contours:lines.map(rail),advance:0},lines,uneven:Math.round(uneven),links:[a,b].filter(e=>e.linked).length,wider:Math.max(a.wider,b.wider)};
}
function longPi(kit,ink,widths){
  const low=b=>b.length>0&&b[0][1]-b[0][0]<250&&b[0][1]<250,found=[-450,-350,-250,-150].map(x=>bands(ink,x+.37)),[x0,y0,x1]=extent(ink);let line,end=()=>tip(ink,1,b=>low(b)&&b.length===1,-CELL)??tip(ink,1,low);
  if(found.every(low))line=[0,1].map(e=>median(found.map(b=>b[0][e])));
  else{const x=tip(ink,1,low);if(x!=null)line=bands(ink,x+.37)[0];
    // Only the upright: the line starts at its foot, as thick as it is wide.
    else{line=[y0,y0+Math.min(200,Math.max(30,(x1-x0)*.8))];return pack();}}
  const p=endPiece(kit,ink,[line],1,end);if(extent(p.contours)[3]<line[1]+100)throw Error('it needs an upright line at the left of the a');return done(p);
  function pack(){const cut=Math.max(-CELL,x1+STUB),r=kitContours(kit,ink),q=kit.NewPath();q.rect((x0+x1)/2,line[0],cut-(x0+x1)/2,line[1]-line[0]);if(x1-x0>400||extent(ink)[3]<line[1]+100||!r.op(q,kit.PathOp.UNION))throw Error('it needs an upright line at the left of the a and a line below it');const contours=fromKit(r);r.delete();q.delete();return done({contours,cut,linked:true,wider:Math.max(0,Math.round(cut+CELL))});}
  function done(p){const adv=widths?.length===1?widths[0]:room(-x0,-p.cut);return {start:{contours:move(p.contours,CELL+adv),advance:p.cut+CELL+adv},line:{contours:[rail(line)],advance:0},links:p.linked?1:0,wider:p.wider};}
}
/* ---- Reading. `cells` are the boxes with ink; `spare` the unnamed ones. */
export async function readSheet(bytes,{kit,pdfjs}){
  let doc;try{doc=await pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false,useSystemFonts:false,disableFontFace:true}).promise;}catch(e){throw Error(/password/i.test(String(e?.name||e))?'This PDF is locked with a password.':'This file could not be read as a PDF.');}
  try{
    const page=await doc.getPage(1),ops=await page.getOperatorList();let view,shapes,images,at=null;
    // Some programs save the page on its side.
    for(const turn of [0,90,270,180]){view=page.getViewport({scale:1,rotation:(page.rotate+turn)%360});({shapes,images}=painted(pdfjs,ops,view));at=findSheet(shapes);if(at)break;}
    const pageArea=view.width*view.height;
    if(!at)throw Error(images>pageArea*.3?'This sheet is a picture (a scan, a photo or a flattened page). Only a PDF with real outlines can be read for now.':'Page 1 is not the drawing sheet. Use the blank sheet that can be downloaded here, version 5.0.');
    const words=(await page.getTextContent()).items.filter(i=>i.str?.trim()).map(i=>{const m=times(view.transform,i.transform);return {text:i.str,x:(m[4]-at.x)/at.k,y:(m[5]-at.y)/at.k,w:i.width/at.k,size:Math.hypot(m[2],m[3])/at.k};});
    const typed=(x,y,w,h,join=' ')=>{const rows=[];for(const t of words.filter(t=>t.x+t.w/2>=x&&t.x+t.w/2<=x+w&&t.y>=y&&t.y<=y+h).sort((a,b)=>a.y-b.y||a.x-b.x)){const r=rows.find(r=>Math.abs(r.y-t.y)<6);if(r)r.items.push(t);else rows.push({y:t.y,items:[t]});}return rows.map(r=>r.items.sort((a,b)=>a.x-b.x).map(t=>t.text).join('')).reduce((s,t)=>s?(join===''&&/-$/.test(s)?s.slice(0,-1)+t:s+join+t):t,'').trim();};
    // Dark ink, and white over it. The sheet's own greys are neither.
    const local=shapes.map(s=>({...s,cmds:s.cmds.map(([k,...v])=>[k,...v.map((n,i)=>(n-(i%2?at.y:at.x))/at.k)]),box:s.box.map((n,i)=>(n-(i%2?at.y:at.x))/at.k),pen:s.pen&&{...s.pen,width:s.pen.width/at.k,dash:s.pen.dash?.map(v=>v/at.k)}}));
    const ink=local.filter(s=>(s.light<.6||s.light>.97)&&s.box[2]-s.box[0]<420&&s.box[3]-s.box[1]<200),info=await doc.getMetadata().catch(()=>null),ours=/nanpa-linja-n/.test(info?.info?.Creator||'');
    // What was painted in one go belongs together, so that a mark beside the
    // cartouche goes with it. One path across many boxes is taken apart.
    const together=new Map();for(const s of ink){const g=together.get(s.order);if(g)g.push(s);else together.set(s.order,[s]);}
    for(const g of together.values()){const all=[0,1,2,3].map(i=>Math[i<2?'min':'max'](...g.map(s=>s.box[i]))),size=b=>(b[2]-b[0]+1)*(b[3]-b[1]+1),main=g.reduce((a,s)=>size(s.box)>size(a.box)?s:a);if(g.length>1&&all[2]-all[0]<170&&all[3]-all[1]<BAND)for(const s of g)s.home=main.box;}
    const cells=[],spare=[],notes=[];let empty=0,widths={};
    // A sheet exported from here says how wide its signs are.
    if(ours)try{const v=JSON.parse(/^font-maker-widths (.*)$/s.exec(info.info.Keywords)[1]);for(const [k,a] of Object.entries(v))if(Array.isArray(a)&&a.length<5&&a.every(n=>Number.isFinite(n)&&Math.abs(n)<20000))widths[k]=a;}catch{/* standard widths */}
    for(const b of boxes()){
      const top=TOP+STEP*b.row+3,mine=ink.filter(s=>{const h=s.home||s.box,x=(h[0]+h[2])/2,y=(h[1]+h[3])/2;return Math.abs(x-b.left)<=b.reach&&y>top&&y<top+BAND-6;});
      const name=b.kind==='spare'?typed(...b.label,''):b.name;
      if(!mine.some(s=>s.light<.6)){if(b.kind!=='spare')empty++;else if(name)notes.push(`“${name}” has a name but no drawing.`);continue;}
      try{
        const place=[1/UNIT,-1/UNIT,-b.x/UNIT,(b.kind==='letter'?0:300)+b.y/UNIT],contours=inkOf(kit,mine,place);if(!contours.length)continue;
        if(b.kind==='spare')spare.push({name,contours});else cells.push({kind:b.kind,name:b.name,code:b.code,contours});
      }catch(e){notes.push(`${b.kind==='spare'?'A spare box':b.name}: ${e.message||e}. The standard shape is used.`);}
    }
    const licence=TICKS.find(([,x,y])=>local.some(s=>{const cx=(s.box[0]+s.box[2])/2,cy=(s.box[1]+s.box[3])/2,w=s.box[2]-s.box[0],h=s.box[3]-s.box[1];return s.light<.6&&cx>x-4&&cx<x+TICK+8&&cy>y-8&&cy<y+TICK+4&&w<TICK*2&&h<TICK*2&&!(s.how!=='stroke'&&s.how==='nonzero'&&s.light>.97)&&!(Math.abs(w-TICK)<1&&Math.abs(h-TICK)<1);}))?.[0]||null;
    const head=(x,not)=>typed(x,30,486,56).replace(not,'').trim(),clean=s=>s.replace(/\s+/g,' ').slice(0,80);
    return {cells,spare,notes,empty,widths,licence:licence||'ofl',ticked:!!licence,other:licence==='other'?clean(typed(1255,2355,440,40)):'',family:clean(head(81,/^nimi sitelen$/))||(ours?clean((info?.info?.Title||'').replace(/ - sitelen pona font sheet$/,'')):''),author:clean(head(729,/^nimi mama$/))||(ours?clean(info?.info?.Author||''):''),pages:doc.numPages,ours};
  }finally{void doc.destroy();}
}
/* ---- The font. Codes for the signs, ligatures for names that have no code. */
export function sheetGlyphs({cells,spare,ours,widths={}},kit){
  const glyphs=[],notes=[],put=(code,contours,advance=1200,name='')=>{const g=glyphs.find(g=>g.code===code);if(g)Object.assign(g,{contours,advance});else glyphs.push({code,contours,advance,name});};let bottom=STANDARD_RAILS[0][0],tally=null;
  // The middle of the box is the middle of the sign's room, wider only if needed.
  const sign=(c,name)=>{
    const w=widths[name]||(ours&&Object.keys(widths).length?[1200]:null);if(w?.length===4&&w[1]>0)c=c.map(q=>q.map(([x,y,on])=>[Math.round(x/w[1]+w[2]-w[0]/2),Math.round((y-300)/w[1]+w[3]),on]));
    if(w?.[0]>0)return [move(c,w[0]/2),w[0]];
    const [x0,,x1]=extent(c),half=Math.max(CELL,Math.ceil(Math.max(-x0,x1))+20);return [move(c,half),half*2];};
  const linked=(what,r)=>{if(r.links)notes.push(`A short link was added where the ${what} did not reach its ${what==='long pi'?'line':'lines'}${r.wider>=30?`, which makes it ${Math.round(r.wider/12)}% of a sign wider`:''}.`);};
  for(const c of cells){
    if(c.kind==='sign')put(c.code,...sign(c.contours,c.name));
    else if(c.kind==='letter'){const x=c.contours.flat().map(p=>p[0]),x0=Math.min(...x),x1=Math.max(...x),w=widths[`"${c.name}"`];put(c.code,move(c.contours,(w?.[1]??60)-x0),w?.[0]>0?w[0]:x1-x0+120);}
    else if(c.kind==='tally')tally=c.contours;
    else try{
      if(c.kind==='cartouche'){const r=cartouche(kit,c.contours,widths.cartouche);bottom=Math.round(r.lines[0][0]);put(0xF1990,r.start.contours,r.start.advance);put(0xF1991,r.end.contours,r.end.advance);put(0xF1992,r.line.contours,0);if(r.uneven>25)notes.push(`The cartouche lines were up to ${r.uneven} units out of level (${Math.round(r.uneven/12)}% of a sign). Both ends were set to the same height.`);linked('cartouche',r);}
      else{const r=longPi(kit,c.contours,widths['long pi']);put(0xF1993,r.start.contours,r.start.advance);put(0xF1994,r.line.contours,0);linked('long pi',r);}
    }catch(e){notes.push(`${c.name[0].toUpperCase()+c.name.slice(1)}: ${e.message||e}. The standard shape is used.`);}
  }
  if(tally){// It hangs from the lower line. A small gap left by hand is closed.
    const top=extent(tally)[3],gap=bottom-top;put(0xF199E,!ours&&gap>0&&gap<250?move(tally,0,gap+10):tally,0);
  }
  let next=0xF19D0;for(const s of spare)if(s.name)put(s.code??next++,...sign(s.contours,s.name),s.code==null?s.name:'');
  return {glyphs,notes};
}
export function sheetFont({glyphs},{family,author,licence='',licenceUrl='',copyright=''}){
  const bytes=[],w8=v=>v&255,B=()=>{const b=[];return {b,u8:v=>b.push(w8(v)),u16:v=>b.push(v>>8&255,v&255),u32:v=>b.push(v>>>24&255,v>>>16&255,v>>>8&255,v&255),raw:a=>{for(const v of a)b.push(v);},tag:s=>{for(const c of s)b.push(c.charCodeAt(0));}};};
  const named=glyphs.filter(g=>g.name),letters=[...new Set(named.flatMap(g=>[...g.name]))].map(c=>c.charCodeAt(0)).filter(c=>!glyphs.some(g=>g.code===c));
  // Letters that only spell names are blank here; the font maker fills them in.
  const all=[{contours:[[[80,0,1],[80,900,1],[620,900,1],[620,0,1]],[[150,70,1],[550,70,1],[550,830,1],[150,830,1]]],advance:700},{code:32,contours:[],advance:400},...letters.map(code=>({code,contours:[],advance:0})),...glyphs],gid=new Map();all.forEach((g,i)=>{if(g.code!=null)gid.set(g.code,i);});
  const glyf=B(),loca=[0],hmtx=B();let points=0,contours=0,box=[1/0,1/0,-1/0,-1/0],adv=0,left=1/0,right=1/0,reach=0;
  for(const g of all){
    const p=g.contours.flat(),b=p.length?[Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))]:null;
    hmtx.u16(g.advance);hmtx.u16(b?b[0]:0);adv=Math.max(adv,g.advance);
    if(b){
      box=[Math.min(box[0],b[0]),Math.min(box[1],b[1]),Math.max(box[2],b[2]),Math.max(box[3],b[3])];left=Math.min(left,b[0]);right=Math.min(right,g.advance-b[2]);reach=Math.max(reach,b[2]);points=Math.max(points,p.length);contours=Math.max(contours,g.contours.length);
      glyf.u16(g.contours.length);b.forEach(v=>glyf.u16(v));let n=-1;for(const c of g.contours)glyf.u16(n+=c.length);glyf.u16(0);p.forEach(v=>glyf.u8(v[2]?1:0));
      for(const a of [0,1]){let last=0;for(const v of p){glyf.u16(v[a]-last);last=v[a];}}while(glyf.b.length%4)glyf.u8(0);
    }
    loca.push(glyf.b.length);
  }
  const T={},done=(t,b)=>{T[t]=b.b;},n=all.length;let t;
  T.glyf=glyf.b;T.hmtx=hmtx.b;t=B();loca.forEach(v=>t.u32(v));done('loca',t);
  t=B();t.u32(0x10000);t.u32(0x10000);t.u32(0);t.u32(0x5F0F3CF5);t.u16(3);t.u16(1200);for(let i=0;i<2;i++){t.u32(0);t.u32(3786912000);}box.forEach(v=>t.u16(v));t.u16(0);t.u16(8);t.u16(2);t.u16(1);t.u16(0);done('head',t);
  t=B();t.u32(0x10000);[1080,-420,0,adv,left,right,reach,1,0,0,0,0,0,0,0,n].forEach(v=>t.u16(v));done('hhea',t);
  t=B();t.u32(0x10000);[n,points,contours,0,0,2,0,0,0,0,0,0,0,0].forEach(v=>t.u16(v));done('maxp',t);
  const codes=[...gid].sort((a,b)=>a[0]-b[0]);t=B();t.u16(0);t.u16(1);t.u16(3);t.u16(10);t.u32(12);t.u16(12);t.u16(0);t.u32(16+12*codes.length);t.u32(0);t.u32(codes.length);for(const [c,g] of codes){t.u32(c);t.u32(c);t.u32(g);}done('cmap',t);
  t=B();[4,1200,400,5,0,780,720,0,90,780,720,0,420,60,310,0].forEach(v=>t.u16(v));for(let i=0;i<10;i++)t.u8(0);for(let i=0;i<4;i++)t.u32(0);t.tag('NONE');[0x40,32,0xFFFF,1080,-420,0,1080,420].forEach(v=>t.u16(v));t.u32(1);t.u32(0);[600,900,0,32,8].forEach(v=>t.u16(v));done('OS/2',t);
  t=B();t.u32(0x30000);t.u32(0);t.u16(-150);t.u16(60);for(let i=0;i<5;i++)t.u32(0);done('post',t);
  const ps=family.replace(/[^A-Za-z0-9]/g,'').slice(0,40)||'SitelenPona',names=[[0,copyright],[1,family],[2,'Regular'],[3,`${ps}-sheet`],[4,family],[5,'Version 1.000'],[6,ps],[9,author],[13,licence],[14,licenceUrl]].filter(x=>x[1]);
  const text=B();t=B();t.u16(0);t.u16(names.length);t.u16(6+12*names.length);for(const [id,s] of names){const at=text.b.length;for(let i=0;i<s.length;i++)text.u16(s.charCodeAt(i));[3,1,0x409,id,text.b.length-at,at].forEach(v=>t.u16(v));}t.raw(text.b);done('name',t);
  if(named.length){
    // One "liga" lookup: the letters of each name become its sign.
    const sets=new Map();for(const g of named){const s=[...g.name].map(c=>gid.get(c.charCodeAt(0)));if(!sets.has(s[0]))sets.set(s[0],[]);sets.get(s[0]).push([s.slice(1),gid.get(g.code)]);}
    const keys=[...sets.keys()].sort((a,b)=>a-b),bodies=keys.map(k=>{const l=sets.get(k).sort((a,b)=>b[0].length-a[0].length),h=B(),r=B();h.u16(l.length);let at=2+2*l.length;for(const [rest,to] of l){h.u16(at);r.u16(to);r.u16(rest.length+1);rest.forEach(v=>r.u16(v));at+=4+2*rest.length;}return [...h.b,...r.b];});
    const sub=B();sub.u16(1);const head=6+2*keys.length,cov=4+2*keys.length;sub.u16(head);sub.u16(keys.length);let at=head+cov;for(const b of bodies){sub.u16(at);at+=b.length;}sub.u16(1);sub.u16(keys.length);keys.forEach(k=>sub.u16(k));bodies.forEach(b=>sub.raw(b));
    t=B();[1,0,10,30,44].forEach(v=>t.u16(v));t.u16(1);t.tag('DFLT');t.u16(8);t.u16(4);t.u16(0);t.u16(0);t.u16(0xFFFF);t.u16(1);t.u16(0);/* features */t.u16(1);t.tag('liga');t.u16(8);t.u16(0);t.u16(1);t.u16(0);/* lookups */t.u16(1);t.u16(4);t.u16(4);t.u16(0);t.u16(1);t.u16(8);t.raw(sub.b);done('GSUB',t);
  }
  const tags=Object.keys(T).sort(),sum=b=>{let s=0;for(let i=0;i<b.length;i+=4)s=(s+((b[i]||0)*0x1000000+((b[i+1]||0)<<16)+((b[i+2]||0)<<8)+(b[i+3]||0)))>>>0;return s;},dir=B(),e=Math.floor(Math.log2(tags.length));
  dir.u32(0x10000);[tags.length,16<<e,e,tags.length*16-(16<<e)].forEach(v=>dir.u16(v));let at=12+16*tags.length;for(const k of tags){dir.tag(k);dir.u32(sum(T[k]));dir.u32(at);dir.u32(T[k].length);at+=T[k].length+3&~3;}
  for(const v of dir.b)bytes.push(v);const starts={};for(const k of tags){starts[k]=bytes.length;for(const v of T[k])bytes.push(v);while(bytes.length%4)bytes.push(0);}
  const out=Uint8Array.from(bytes);new DataView(out.buffer).setUint32(starts.head+8,(0xB1B0AFBA-sum(out))>>>0);return out;
}
