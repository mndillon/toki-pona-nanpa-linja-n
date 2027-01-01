/* Artwork from an SVG file, for one glyph or one compound. The browser works out
 * styles and transforms; PathKit turns pen strokes into outlines and joins it
 * all. Dark and coloured shapes are ink, white over ink rubs it out. */
import {loadShapeTools,fromKit} from './sheet-import.js?v=0.3.66-live.19';
import {shapeSvg} from './sheet-dialog.js?v=0.3.66-live.19';
const NS='http://www.w3.org/2000/svg',SHAPES=new Set(['path','rect','circle','ellipse','line','polyline','polygon']);
const SKIP=new Set(['defs','symbol','clipPath','mask','pattern','marker','linearGradient','radialGradient','filter','title','desc','metadata','style']);
const MAX_SHAPES=4000,ROOM=2000;
/* No scripts, no links out, nothing fetched: only drawing is kept. */
function clean(root){
  for(const e of root.querySelectorAll('script,foreignObject,iframe,object,embed,audio,video,animate,animateTransform,animateMotion,set'))e.remove();
  const local=v=>v.replace(/@import[^;]*;?/gi,'').replace(/url\(\s*(['"]?)(?!#)[^)]*\)/gi,'none');
  for(const e of [root,...root.querySelectorAll('*')]){
    for(const a of [...e.attributes]){const n=a.name.toLowerCase();if(n.startsWith('on')||((n==='href'||n==='xlink:href')&&!a.value.trim().startsWith('#')))e.removeAttribute(a.name);else if(/url\(|@import/i.test(a.value))a.value=local(a.value);}
    if(e.localName==='style')e.textContent=local(e.textContent);
  }
}
const byId=(root,id)=>[...root.querySelectorAll('[id]')].find(e=>e.id===id);
/* Copies in place of <use>, so that every shape is a real one. */
function expand(root){
  for(let round=0,total=0;round<12;round++){
    const uses=[...root.querySelectorAll('use')].filter(u=>!u.closest('defs,symbol,clipPath'));if(!uses.length)return;
    for(const u of uses){
      const id=(u.getAttribute('href')||u.getAttributeNS('http://www.w3.org/1999/xlink','href')||'').trim().slice(1),from=id&&byId(root,id),g=document.createElementNS(NS,'g');
      for(const a of [...u.attributes])if(!['x','y','width','height','href','xlink:href','id'].includes(a.name))g.setAttribute(a.name,a.value);
      if(from&&!from.contains(u)){
        if((total+=from.querySelectorAll('*').length+1)>MAX_SHAPES*3)throw Error('This SVG repeats its parts too many times.');
        const at=document.createElementNS(NS,'g');at.setAttribute('transform',`translate(${u.x.baseVal.value} ${u.y.baseVal.value})`);let copy=from.cloneNode(true);
        if(from.localName==='symbol'){const s=document.createElementNS(NS,'svg');for(const a of [...copy.attributes])if(a.name!=='id')s.setAttribute(a.name,a.value);s.append(...copy.childNodes);for(const k of ['width','height'])s.setAttribute(k,u.getAttribute(k)||copy.getAttribute(k)||'100%');copy=s;}
        copy.removeAttribute('id');at.append(copy);g.append(at);
      }
      u.replaceWith(g);
    }
  }
  throw Error('This SVG refers to itself.');
}
const num=(e,k)=>{const v=e[k]?.baseVal;return v&&typeof v.value==='number'?v.value:0;};
function outline(e){
  const k=e.localName;
  if(k==='path')return e.getAttribute('d')||'';
  if(k==='line')return `M${num(e,'x1')} ${num(e,'y1')}L${num(e,'x2')} ${num(e,'y2')}`;
  if(k==='polyline'||k==='polygon'){const p=Array.from(e.points,q=>`${q.x} ${q.y}`);return p.length?`M${p.join('L')}${k==='polygon'?'Z':''}`:'';}
  if(k==='rect'){
    const [x,y,w,h]=['x','y','width','height'].map(n=>num(e,n));if(!(w>0&&h>0))return '';
    let rx=e.hasAttribute('rx')?num(e,'rx'):null,ry=e.hasAttribute('ry')?num(e,'ry'):null;rx??=ry??0;ry??=rx;rx=Math.min(rx,w/2);ry=Math.min(ry,h/2);
    return rx>0&&ry>0?`M${x+rx} ${y}H${x+w-rx}A${rx} ${ry} 0 0 1 ${x+w} ${y+ry}V${y+h-ry}A${rx} ${ry} 0 0 1 ${x+w-rx} ${y+h}H${x+rx}A${rx} ${ry} 0 0 1 ${x} ${y+h-ry}V${y+ry}A${rx} ${ry} 0 0 1 ${x+rx} ${y}Z`:`M${x} ${y}H${x+w}V${y+h}H${x}Z`;
  }
  const rx=num(e,k==='circle'?'r':'rx'),ry=num(e,k==='circle'?'r':'ry'),x=num(e,'cx'),y=num(e,'cy');
  return rx>0&&ry>0?`M${x-rx} ${y}A${rx} ${ry} 0 0 1 ${x+rx} ${y}A${rx} ${ry} 0 0 1 ${x-rx} ${y}Z`:'';
}
/* How light a paint is on white paper, or null for none. */
function lightOf(paint,alpha,notes){
  if(!paint||paint==='none'||alpha<=0)return null;
  if(/^url/.test(paint)){notes.add('Gradients and patterns were read as solid ink.');return 0;}
  const c=/rgba?\(([^)]*)\)/.exec(paint);if(!c)return 0;const [r,g,b,a=1]=c[1].split(/[\s,/]+/).filter(Boolean).map(Number);if(!(a*alpha>0))return null;
  const l=(.299*r+.587*g+.114*b)/255;if(l>.9)return a*alpha<.5?null:1;return 1-(1-l)*a*alpha;
}
/* Everything that the file draws, as one PathKit path in its own page units
 * times `k`, y down. */
export function readSvg(text,kit){
  if(text.length>12e6)throw Error('The SVG is larger than 12 MB.');
  const doc=new DOMParser().parseFromString(text,'image/svg+xml'),given=doc.documentElement;
  if(given?.localName!=='svg'||given.namespaceURI!==NS||doc.querySelector('parsererror'))throw Error('This file could not be read as an SVG.');
  const root=document.importNode(given,true),notes=new Set();clean(root);
  const pictures=root.querySelectorAll('image').length,words=[...root.querySelectorAll('text')].filter(t=>t.textContent.trim()).length;
  const host=document.createElement('div'),paths=[];host.setAttribute('aria-hidden','true');host.style.cssText='position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none;z-index:-1';
  const shadow=host.attachShadow({mode:'closed'});shadow.append(root);document.body.append(host);
  try{
    const vb=root.viewBox?.baseVal,size=k=>{const v=root.getAttribute(k);return v&&!/%/.test(v)?root[k].baseVal.value:0;};
    const page=vb&&vb.width>0&&vb.height>0?[vb.x,vb.y,vb.width,vb.height]:[0,0,size('width')||300,size('height')||150];
    root.setAttribute('viewBox',page.join(' '));root.setAttribute('preserveAspectRatio','xMidYMid meet');const zoom=1000/Math.max(page[2],page[3]);root.setAttribute('width',page[2]*zoom);root.setAttribute('height',page[3]*zoom);root.style.cssText='display:block;transform:none;position:static;overflow:visible';
    expand(root);
    /* A clip is copied beside what it cuts, where its coordinates hold. */
    const cutters=new Map();
    for(const e of [...root.querySelectorAll('*')]){
      if(e.closest('defs,symbol,clipPath,mask,pattern,marker'))continue;const s=getComputedStyle(e);if(s.maskImage&&s.maskImage!=='none'||e.hasAttribute('mask'))notes.add('Masks were ignored.');if(s.filter&&s.filter!=='none')notes.add('Filters were ignored.');
      const id=/url\(["']?#([^"')]+)/.exec(s.clipPath||'')?.[1]||/url\(["']?#([^"')]+)/.exec(e.getAttribute('clip-path')||'')?.[1],from=id&&byId(root,id);if(!from||from.localName!=='clipPath')continue;
      if(from.getAttribute('clipPathUnits')==='objectBoundingBox'||from.querySelector('use,text')){notes.add('One kind of clipping was ignored.');continue;}
      const g=document.createElementNS(NS,'g');g.setAttribute('data-cutter','');const inner=document.createElementNS(NS,'g');if(from.getAttribute('transform'))inner.setAttribute('transform',from.getAttribute('transform'));inner.append(...[...from.children].map(c=>c.cloneNode(true)));g.append(inner);
      if(SHAPES.has(e.localName)){if(e.getAttribute('transform'))g.setAttribute('transform',e.getAttribute('transform'));if(e.style.transform)g.style.transform=e.style.transform;e.after(g);}else e.append(g);cutters.set(e,g);
    }
    const back=root.getScreenCTM().inverse(),K=ROOM/Math.max(page[2],page[3]);
    const keep=p=>{paths.push(p);return p;};
    /* One shape's outline, and the matrix from its own units, enlarged by q. */
    const pathOf=e=>{
      const d=outline(e);if(!d.trim())return null;const p=kit.FromSVGString(d);if(!p){notes.add('A path that could not be read was left out.');return null;}
      const m=back.multiply(e.getScreenCTM()),q=Math.max(1e-6,Math.sqrt(Math.abs(m.a*m.d-m.b*m.c)))*K;keep(p).transform([q,0,0,0,q,0,0,0,1]);
      return {p,q,place:p=>p.transform([m.a*K/q,m.c*K/q,(m.e-page[0])*K,m.b*K/q,m.d*K/q,(m.f-page[1])*K,0,0,1])};
    };
    const op=(a,b,how)=>{if(!a.op(b,how))throw Error('The shapes in this SVG could not be joined.');};
    const clips=new Map(),cut=e=>{const g=cutters.get(e);if(!g)return null;if(!clips.has(e)){const sum=keep(kit.NewPath());for(const c of g.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon')){const o=pathOf(c);if(!o)continue;if(getComputedStyle(c).clipRule==='evenodd')o.p.setFillType(kit.FillType.EVENODD);o.place(o.p);op(sum,o.p,kit.PathOp.UNION);}clips.set(e,sum);}return clips.get(e);};
    const jobs=[];let count=0;
    const walk=(e,alpha,cuts)=>{
      if(SKIP.has(e.localName)||e.hasAttribute('data-cutter'))return;const s=getComputedStyle(e);if(s.display==='none')return;
      alpha*=Number(s.opacity);const mine=cutters.has(e)?[...cuts,e]:cuts;
      if(!SHAPES.has(e.localName)){for(const c of e.children)walk(c,alpha,mine);return;}
      if(s.visibility==='hidden'||s.visibility==='collapse')return;if(++count>MAX_SHAPES)throw Error(`This SVG has more than ${MAX_SHAPES} shapes.`);
      if([s.markerStart,s.markerMid,s.markerEnd].some(v=>v&&v!=='none'))notes.add('Arrowheads and other markers were left out. Turn them into paths first.');
      const fill=e.localName==='line'?null:lightOf(s.fill,alpha*Number(s.fillOpacity),notes),width=parseFloat(s.strokeWidth),stroke=width>0?lightOf(s.stroke,alpha*Number(s.strokeOpacity),notes):null;
      if(fill!=null)jobs.push({e,light:fill,cuts:mine,even:s.fillRule==='evenodd'});
      if(stroke!=null)jobs.push({e,light:stroke,cuts:mine,pen:{width:s.vectorEffect==='non-scaling-stroke'?null:width,plain:width,cap:s.strokeLinecap,join:s.strokeLinejoin,miter:parseFloat(s.strokeMiterlimit)||4,dash:s.strokeDasharray&&s.strokeDasharray!=='none'?s.strokeDasharray.split(/[\s,]+/).map(parseFloat):null,at:parseFloat(s.strokeDashoffset)||0}});
    };
    walk(root,1,[]);
    // White on nothing is a drawing in white ink.
    const white=jobs.length>0&&jobs.every(j=>j.light>.9);if(white)notes.add('The drawing is white. It was read as ink.');
    const sum=keep(kit.NewPath());
    for(const j of jobs){
      if(!white&&j.light>.9&&!sum.toCmds().length)continue;
      const o=pathOf(j.e);if(!o)continue;let {p,q}=o;
      if(j.pen){
        const {cap,join,miter,dash,at}=j.pen,w=j.pen.width==null?j.pen.plain*K/zoom:j.pen.width*q,b=p.getBounds(),x0=b.fLeft??b[0],y0=b.fTop??b[1],x1=b.fRight??b[2],y1=b.fBottom??b[3];
        if(x1-x0<1e-6&&y1-y0<1e-6){// a dot: a line with no length and a round or square tip
          if(cap==='butt')continue;p=keep(kit.NewPath());if(cap==='round')p.arc(x0,y0,w/2,0,Math.PI*2);else p.rect(x0-w/2,y0-w/2,w,w);}
        else{
          if(dash?.length){if(dash.length>2)notes.add('A dash pattern was simplified.');const on=dash[0]*q,off=(dash[1]??dash[0])*q;if(on+off>0)p.dash(on,off,at*q);}
          p.stroke({width:w,cap:{round:kit.StrokeCap.ROUND,square:kit.StrokeCap.SQUARE}[cap]||kit.StrokeCap.BUTT,join:{round:kit.StrokeJoin.ROUND,bevel:kit.StrokeJoin.BEVEL}[join]||kit.StrokeJoin.MITER,miter_limit:miter});
        }
      }else if(j.even)p.setFillType(kit.FillType.EVENODD);
      o.place(p);for(const e of j.cuts)op(p,cut(e),kit.PathOp.INTERSECT);
      op(sum,p,j.light>.9&&!white?kit.PathOp.DIFFERENCE:kit.PathOp.UNION);
    }
    if(!sum.toCmds().length)throw Error(pictures?'This SVG holds only a picture, not outlines. Trace it first (in Inkscape: Path, Trace Bitmap).':words?'This SVG holds only text. Turn the text into outlines first (in Inkscape: Path, Object to Path).':'This SVG draws nothing.');
    if(pictures)notes.add('Pictures inside the SVG were left out. Only outlines can be used.');if(words)notes.add('Text was left out. Turn it into outlines first.');
    const b=sum.computeTightBounds?.()||sum.getBounds(),box=[b.fLeft??b[0],b.fTop??b[1],b.fRight??b[2],b.fBottom??b[3]];
    return {box:box.map(v=>v/K),page,cmds:sum.toCmds(),k:K,notes:[...notes]};
  }finally{host.remove();for(const p of paths)p.delete();}
}
/* The artwork in font units (1200 to the em, y up). `at` is where the middle
 * of the drawing goes, or of the page. */
export function placeSvg(svg,kit,{mode,size=1,advance=1200,now=null,board=null}){
  const [x0,y0,x1,y1]=svg.box,w=Math.max(x1-x0,1e-6),h=Math.max(y1-y0,1e-6),mid=[(x0+x1)/2,(y0+y1)/2];let s,from=mid,to=[advance/2,300];
  if(mode==='now'&&now){s=Math.min((now[2]-now[0])/w,(now[3]-now[1])/h);if(!(s>0)||!Number.isFinite(s))s=1000/Math.max(w,h);to=[(now[0]+now[2])/2,(now[1]+now[3])/2];}
  else if(mode==='board'&&board){s=board.scale;to=[board.x+mid[0]*s,board.y-mid[1]*s];}
  else if(mode==='page'){s=1200/Math.max(svg.page[2],svg.page[3]);to=[advance/2+(mid[0]-svg.page[2]/2)*s,300-(mid[1]-svg.page[3]/2)*s];}
  else s=1000/Math.max(w,h);
  s*=size;const p=kit.FromCmds(svg.cmds),q=s/svg.k;p.transform([q,0,to[0]-from[0]*s,0,-q,to[1]+from[1]*s,0,0,1]);const out=fromKit(p);p.delete();
  if(out.flat().some(v=>Math.abs(v[0])>9000||Math.abs(v[1])>9000))throw Error('The drawing would be too large. Make it smaller.');return out;
}
const esc=s=>String(s).replace(/[&<>"]/g,c=>`&#${c.charCodeAt(0)};`);
const svgPath=contours=>shapeSvg(contours).querySelector('path').getAttribute('d');
/* The screen: what was read, how large it will be, and then `use`. */
export function setupSvgImport({input,dialog,closeModal,status}){
  let target=null;
  input.onchange=async()=>{
    const file=input.files?.[0],t=target;input.value='';if(!file||!t)return;
    try{
      if(!t.still())throw Error('Another glyph was opened in the meantime. Try again.');
      status('Reading the SVG…');const {kit}=await loadShapeTools(),svg=readSvg(await file.text(),kit);if(!t.still())return;show(t,svg,kit,file.name);status(`Read ${file.name}. Choose its size.`);
    }catch(e){status(`The SVG was not used: ${e.message||e}`,true);dialog('This SVG cannot be used',`<p id="svgProblem">${esc(e.message||e)}</p><p class="small muted">An SVG works when it holds real shapes: paths, lines, circles and so on. Nothing was changed.</p>`);}
  };
  function show(t,svg,kit,name){
    const board=t.board&&svg.page[2]===400&&svg.page[3]===430&&svg.page[0]===0&&svg.page[1]===0?t.board:null,modes=[['square','Fit the usual glyph square'],...(t.now?[['now','Same place and size as the glyph now']]:[]),['page','Use the SVG’s own page as the square'],...(board?[['board','Exactly where it was on this canvas']]:[])];
    let made=null;const first=board?'board':t.keepPlace&&t.now?'now':'square';
    dialog(t.title,`<div class="svg-import"><svg id="svgShow" viewBox="0 0 10 10" role="img" aria-label="The drawing in the font’s space"></svg><div>
      <p class="small">From <strong>${esc(name)}</strong></p><fieldset><legend>Size and place</legend>${modes.map(([k,l])=>`<label class="check"><input type="radio" name="svgMode" value="${k}"${k===first?' checked':''}> ${l}</label>`).join('')}</fieldset>
      <label for="svgSize">Size <output id="svgSizeValue">100%</output></label><input id="svgSize" type="range" min="30" max="170" step="5" value="100">
      <p id="svgPoints" class="small muted"></p></div></div>${svg.notes.length?`<ul class="small" id="svgNotes">${svg.notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>`:''}
      <p class="small">${t.about}</p><p id="svgBad" class="small" role="alert" hidden></p><div class="modal-actions"><button class="btn" type="button" id="svgCancel">Cancel</button><button class="btn primary" type="button" id="svgUse">${t.button}</button></div>`);
    const $=id=>document.getElementById(id);
    const draw=()=>{
      const size=Number($('svgSize').value)/100;$('svgSizeValue').textContent=`${Math.round(size*100)}%`;
      try{made=placeSvg(svg,kit,{mode:document.querySelector('[name=svgMode]:checked').value,size,advance:t.advance,now:t.now,board});if(!made.length)throw Error('At this size nothing is left of the drawing.');$('svgBad').hidden=true;}catch(e){made=null;$('svgBad').hidden=false;$('svgBad').textContent=e.message||String(e);}
      $('svgUse').disabled=!made;const out=$('svgShow'),el=(tag,a)=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(a))e.setAttribute(k,v);return e;};out.replaceChildren();if(!made)return;
      const all=[...made.flat(),...(t.old||[]).flat(),[0,-300],[t.advance,900]],x=all.map(p=>p[0]),y=all.map(p=>p[1]),x0=Math.min(...x)-60,y0=Math.min(...y)-60,w=Math.max(...x)+60-x0,h=Math.max(...y)+60-y0;
      out.setAttribute('viewBox',`${x0} ${-y0-h} ${w} ${h}`);out.append(el('rect',{x:0,y:-900,width:t.advance,height:1200,class:'cell'}));if(t.old?.length)out.append(el('path',{d:svgPath(t.old),transform:'scale(1 -1)',class:'old'}));out.append(el('path',{d:svgPath(made),transform:'scale(1 -1)',class:'new'}));
      const n=made.flat().length;$('svgPoints').textContent=`${n.toLocaleString('en')} points.${n>800?' That is a lot for one glyph. Simplify the paths to keep the font small (in Inkscape: Path, Simplify).':''}`;
    };
    document.querySelectorAll('[name=svgMode]').forEach(r=>r.onchange=draw);$('svgSize').oninput=draw;$('svgCancel').onclick=()=>{closeModal();status('The SVG was not used.');};
    $('svgUse').onclick=()=>{const c=made;if(!c)return;closeModal();if(!t.still()){status('Another glyph was opened in the meantime. Nothing was changed.',true);return;}void t.use(c);};draw();
  }
  return {choose(t){target=t;input.click();}};
}
