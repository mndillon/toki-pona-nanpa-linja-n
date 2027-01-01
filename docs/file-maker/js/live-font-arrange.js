/* Placing two signs by hand, spacing between signs, and shared heights.
 * Positions are whole font units. Sizes are only the font's shared ones, so a
 * placement never costs a glyph. */
const SVG='http://www.w3.org/2000/svg';
export const SIZES=[['1/8','8','⅛'],['1/4','4','¼'],['1/3','3','⅓'],['3/8','38','⅜'],['1/2','2','½'],['5/8','58','⅝'],['2/3','23','⅔'],['3/4','34','¾'],['7/8','78','⅞'],['1','','1']].map(([size,suffix,label])=>({size,suffix,label,scale:size.split('/').map(Number).reduce((a,b)=>a/b)}));
const LIMIT=1200,STEP=10;
export const JOINERS={'&':'& (the font decides)','-':'- (stacking)','+':'+ (nesting)'};
/* Settings for every "-" and every "+" between two signs. */
export const EVERY={
  stackApart:{label:'Distance between the two signs of a stack',min:-300,max:300,step:10,normal:0},
  stackUp:{label:'Stacks up or down',min:-300,max:300,step:10,normal:0},
  stackAcross:{label:'Stacks left or right',min:-300,max:300,step:10,normal:0},
  nestStep:{label:'Inner sign of a nest: sizes smaller or larger than automatic',min:-4,max:4,step:1,normal:0},
  nestAcross:{label:'Inner sign of a nest left or right',min:-300,max:300,step:10,normal:0},
  nestUp:{label:'Inner sign of a nest up or down',min:-300,max:300,step:10,normal:0}
};
export const END_KEYS=['cartoucheStart','cartoucheEnd','longPiStart','tally'];
export const HEIGHTS={
  longPiY:{label:'Long pi line height',min:-600,max:0,step:10,normal:-290},
  cartoucheContentY:{label:'Signs up or down in cartouches',min:-200,max:200,step:5,normal:0},
  fractionCentreY:{label:'Height of a small sign on its own',min:0,max:600,step:10,normal:300},
  smallSignBoost:{label:'Enlarge small signs in compounds, up to',min:1,max:2,step:.1,normal:1.5}
};
const unit=v=>Math.max(-LIMIT,Math.min(LIMIT,Math.round(Number(v)||0)));
const text=v=>typeof v==='string'&&v.length>0&&v.length<=96;
const part=p=>p&&SIZES.some(s=>s.size===p.size)?{size:p.size,x:unit(p.x),y:unit(p.y)}:null;
/* Read saved settings, dropping anything malformed. One placement a pair, and
 * one pattern a first sign; the later one wins. */
export function liveSettings(project){
  const saved=project?.settings?.liveFont||{},placed=new Map(),pattern=new Map();
  for(const p of Array.isArray(saved.placements)?saved.placements:[]){
    const a=part(p?.a),b=part(p?.b);if(a&&b&&text(p.first)&&text(p.second)){
      const q={op:joiner(p.op),first:p.first,second:p.second,useForAll:p.useForAll===true,a,b},key=pairKey(q),all=JSON.stringify([q.op,q.first]);placed.delete(key);
      if(q.useForAll){const old=placed.get(pattern.get(all));if(old)old.useForAll=false;pattern.set(all,key);}placed.set(key,q);}
  }
  const placements=[...placed.values()],layout={};
  for(const [k,h] of Object.entries({...HEIGHTS,...EVERY})){const v=saved.layout?.[k];if(typeof v==='number'&&Number.isFinite(v)&&(v!==h.normal||k==='longPiY'))layout[k]=Math.max(h.min,Math.min(h.max,v));}
  for(const k of ['stackBottom','stackTop']){const v=saved.layout?.[k];if(SIZES.some(s=>s.size===v)&&v!=='1/2')layout[k]=v;}
  const drawn=[],slotsSeen=new Set(),pairsSeen=new Set();
  for(const d of Array.isArray(saved.drawn)?saved.drawn:[])if(text(d?.first)&&text(d?.second)&&Number.isInteger(d.slot)&&d.slot>0&&d.slot<100000&&!slotsSeen.has(d.slot)&&!pairsSeen.has(pairKey(d))&&slotsSeen.add(d.slot)&&pairsSeen.add(pairKey(d)))drawn.push({op:joiner(d.op),first:d.first,second:d.second,slot:d.slot});
  const ends={};
  for(const key of END_KEYS){
    const e=saved.ends?.[key],x=typeof e?.x==='number'&&Number.isFinite(e.x)?Math.max(-4800,Math.min(4800,Math.round(e.x))):null;
    if(e?.standard===true||x!=null)ends[key]={...(e.standard===true?{standard:true}:{}),...(x!=null?{x}:{})};
  }
  return {version:1,placements,layout,ends,drawn,converted:Array.isArray(saved.converted)?[...new Set(saved.converted.filter(text))]:[],...(saved.characters&&typeof saved.characters==='object'?{characters:saved.characters}:{}),...(saved.importedSigns===false?{importedSigns:false}:{}),...(saved.importedOverlaps===false?{importedOverlaps:false}:{}),...(saved.importedCompounds===false?{importedCompounds:false}:{})};
}
const joiner=op=>Object.hasOwn(JOINERS,op)?op:'&';
/* Has the user changed how this joiner places every pair? */
export const changedJoiner=(live,op)=>Object.keys(live.layout).some(k=>op==='-'?k.startsWith('stack'):op==='+'&&k.startsWith('nest'));
export const pairKey=p=>JSON.stringify([joiner(p.op),p.first,p.second]);
export const samePair=(p,q)=>p.first===q.first&&p.second===q.second&&joiner(p.op)===joiner(q.op);
export function withPlacement(list,p){
  return [...list.filter(q=>!samePair(p,q)).map(q=>p.useForAll&&q.first===p.first&&joiner(q.op)===joiner(p.op)&&q.useForAll?{...q,useForAll:false}:q),p];
}
export const withoutPlacement=(list,p)=>list.filter(q=>!samePair(p,q));
export function nearestSize(scale){return SIZES.reduce((a,b)=>Math.abs(b.scale-scale)<Math.abs(a.scale-scale)?b:a);}

/* What a click on one printed glyph refers to. */
export function pickedSign(line,glyphs,names,index){
  const own=/^u_([^_]+)_([^_.]+)(\.stack|\.nest)?$/.exec(names[glyphs[index]?.gid]||'');
  if(own)return {kind:'pair',first:own[1],second:own[2],op:{'.stack':'-','.nest':'+'}[own[3]]||'&'};
  // A pair made of two forms: the second one's text follows the joiner.
  const form=(i,n)=>new RegExp(`^h${n}_(.+?)(?:\\.stack|\\.nest)?$`).exec(names[glyphs[i]?.gid]||'')?.[1];
  for(const [a,b] of [[index,index+1],[index,index+2],[index-1,index],[index-2,index]])if(form(a,1)&&form(b,2)){const typed=[...line.slice(0,glyphs[b].cluster)].at(-1);return {kind:'pair',first:form(a,1),second:form(b,2),op:{'-':'-','\u{F1995}':'-','+':'+','\u{F1996}':'+'}[typed]||'&'};}
  const sign=i=>/^w_(.+?)(?:\.s(\d+))?$/.exec(names[glyphs[i]?.gid]||''),op=i=>/^op(S|N|U|SU|NU)$/.test(names[glyphs[i]?.gid]||'');
  if(!sign(index))return null;
  let from=index,to=index;
  while(from>1&&op(from-1)&&sign(from-2))from-=2;
  while(op(to+1)&&sign(to+2))to+=2;
  const count=(to-from)/2+1;
  if(count===2){
    const typed=String.fromCodePoint(line.codePointAt(glyphs[from+1].cluster));
    return {kind:'pair',first:sign(from)[1],second:sign(to)[1],op:{'-':'-','\u{F1995}':'-','+':'+','\u{F1996}':'+'}[typed]||'&'};
  }
  if(count>2)return {kind:'long'};
  if(sign(index)[2])return {kind:'small'};
  if(names[glyphs[index-1]?.gid]==='space'&&sign(index-2)&&!sign(index-2)[2]&&!op(index-3))return {kind:'space',left:sign(index-2)[1],right:sign(index)[1]};
  return {kind:'first'};
}

/* TrueType points as an SVG path, y up. */
export function contourPath(contours){
  let d='';
  for(const c of contours){
    const n=c.length,at=i=>c[(i+n)%n],mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2],first=c.findIndex(p=>p[2]);
    const begin=first<0?mid(at(n-1),at(0)):at(first),from=first<0?0:first+1;d+=`M${begin[0]} ${begin[1]}`;
    for(let k=0;k<n;k++){const p=at(from+k);if(p[2]){d+=`L${p[0]} ${p[1]}`;continue;}const q=at(from+k+1);if(q[2]&&k+1<n){d+=`Q${p[0]} ${p[1]} ${q[0]} ${q[1]}`;k++;}else{const e=k+1<n?mid(p,q):begin;d+=`Q${p[0]} ${p[1]} ${e[0]} ${e[1]}`;}}
    d+='Z';
  }
  return d;
}
const make=(tag,props={},...children)=>{const e=document.createElement(tag);Object.assign(e,props);e.append(...children);return e;};
const draw=(tag,attrs,...children)=>{const e=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));e.append(...children);return e;};
export const ARRANGE_CSS=`.live-arrange{border:1px solid #c9ced6;border-radius:8px;padding:8px 14px;margin:10px 0;background:#fff}.live-arrange summary{cursor:pointer;font-weight:600}
.live-place{display:grid;grid-template-columns:minmax(220px,340px) 1fr;gap:8px 22px;align-items:start;margin-top:8px}@media(max-width:760px){.live-place{grid-template-columns:1fr}}
.live-stage{width:100%;border:1px solid #c9ced6;border-radius:6px;background:#fff;touch-action:none;user-select:none}.live-stage g[data-part]{cursor:move;color:#000;outline:none}.live-stage g[data-part].chosen{color:#5b3fa8}
.live-row{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin:6px 0}.live-row input[type=number]{width:74px}.live-row strong{min-width:84px}.live-chip{display:inline-flex;gap:4px;align-items:center;margin:2px 6px 2px 0}
.live-ends{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}.live-end-card{border:1px solid #dfe2e8;border-radius:6px;padding:8px 10px}.live-end{display:block;width:100%;height:190px;margin:6px 0;touch-action:none;color:#000}.live-end[hidden]{display:none}
.live-font-out:not(.live-font-real) svg{cursor:pointer}.live-font-out path.picked{fill:#5b3fa8}`;

export function setupArrange({mount,getModel,getBuilt,getSigns,onDraft,onSave,onKern,getKern,onDraw=()=>{},onSvg=()=>{},onUndraw=()=>{},onPair=()=>{}}){
  let shownFor;// the project whose pair is on show
  let state={version:1,placements:[],layout:{},ends:{},drawn:[]},draft=null,chosen='b',drag=null,space=null,changed=false;
  // Up to date at once, so a second change in the same frame keeps the first.
  const save=next=>{state=next;onSave(next);};
  const nameOf=id=>getSigns().find(s=>s.id===id)?.names[0]||id,idOf=name=>getSigns().find(s=>s.names[0]===name)?.id;
  const button=(textContent,onclick,title='')=>{const b=make('button',{type:'button',className:'btn compact',textContent,onclick,title});if(title)b.setAttribute('aria-label',title);return b;};
  const first=make('select',{id:'liveFirst'}),second=make('select',{id:'liveSecond'}),joinerBox=make('select',{id:'liveJoiner'});
  joinerBox.append(...Object.entries(JOINERS).map(([value,textContent])=>make('option',{value,textContent})));
  const pairNow=()=>({op:joinerBox.value,first:first.value,second:second.value}),name2=p=>`${p.first}${p.op}${p.second}`;
  const stage=draw('svg',{class:'live-stage',id:'liveStage',viewBox:'-150 -1200 1500 1650'}),rows=make('div'),all=make('input',{type:'checkbox',id:'liveForAll'}),allLabel=make('span');
  const removeButton=button('Remove this placement',()=>{commit(withoutPlacement(state.placements,draft));}),info=make('p',{className:'small muted',id:'livePlaceInfo'}),saved=make('div',{id:'livePlacements'});
  const allRow=make('label',{className:'live-row'},all,allLabel);
  /* What the pair looks like now, in font units. */
  const outlines=()=>['a','b'].flatMap(k=>{const id=draft&&idOf(k==='a'?draft.first:draft.second),sign=getBuilt()?.input.signs.find(s=>s.id===id),p=draft?.[k];return (sign?.artwork.contours||[]).map(c=>c.map(([x,y,on])=>[x*sizeOf(p).scale+p.x,y*sizeOf(p).scale+p.y,on]));});
  const drawButton=button('Draw this one myself',()=>{finish();onDraw(pairNow(),outlines());}),undrawButton=button('Stop using my drawing',()=>onUndraw(pairNow()));const svgButton=button('Use an SVG…',()=>{finish();onSvg(pairNow(),outlines());});svgButton.id='liveSvg';svgButton.title='Use a drawing made in another program for this compound. It takes one glyph ID.';const byHand=button('Place the signs myself',startByHand);byHand.id='liveByHand';byHand.hidden=true;drawButton.id='liveDraw';undrawButton.id='liveUndraw';
  const placeBox=make('details',{className:'live-arrange',id:'livePlace'},make('summary',{textContent:'Place two signs by hand'}),
    make('div',{className:'live-place'},stage,make('div',{},
      make('div',{className:'live-row'},make('label',{},'First ',first),make('label',{},'Joined by ',joinerBox),make('label',{},'Second ',second)),
      make('p',{className:'small muted',textContent:'Drag a sign to move it, or its round handle to resize it. Sizes snap to the ones in the font. With a sign selected, arrow keys move it by 10 (50 with Shift) and + or − resizes it.'}),
      rows,allRow,make('div',{className:'live-row'},removeButton,byHand,drawButton,svgButton,undrawButton),info,saved)));
  const spaceLabel=make('strong'),spaceValue=make('input',{type:'number',step:10,min:-1200,max:1200,id:'liveSpace'}),spaceBox=make('div',{className:'live-arrange live-row',id:'liveSpaceBox',hidden:true},spaceLabel,make('label',{},'Extra space ',spaceValue),make('span',{className:'small muted',textContent:'Or drag the sign left or right. Applies wherever these two follow each other outside cartouches and long pi.'}),button('Close',()=>{pick(null);}));
  const sliders={},heightBox=make('details',{className:'live-arrange',id:'liveHeights'},make('summary',{textContent:'Heights and small signs'}));
  const everyBox=make('details',{className:'live-arrange',id:'liveEvery'},make('summary',{textContent:'All stacks (-) and all nests (+)'}),make('p',{className:'small muted',textContent:'For two signs on their own. A pair or first sign with its own placement does not follow these.'}));
  const stackSizes=['stackBottom','stackTop'].map((key,i)=>{
    const e=make('select',{id:`live-${key}`});e.append(...SIZES.map(s=>make('option',{value:s.size,textContent:s.label})));
    e.onchange=()=>{const layout={...state.layout};if(e.value==='1/2')delete layout[key];else layout[key]=e.value;save({...state,layout});};
    everyBox.append(make('label',{className:'live-row'},i?'Top sign of a stack ':'Bottom sign of a stack ',e));return [key,e];
  });
  for(const [key,h] of [...Object.entries(EVERY),...Object.entries(HEIGHTS)]){
    const input=make('input',{type:'range',min:h.min,max:h.max,step:h.step,id:`live-${key}`}),value=make('output');sliders[key]={input,value};
    const read=()=>{const layout={...state.layout};if(Number(input.value)===h.normal&&key!=='longPiY')delete layout[key];else layout[key]=Number(input.value);return {...state,layout};};
    // The line has no fixed normal place: an imported font brings its own.
    const line=key==='longPiY',pi=line&&document.querySelector('#adjusterPanelPi .adjustment-control-grid');
    input.oninput=()=>{value.textContent=input.value;onDraft(read());};input.onchange=()=>{const next=read();if(JSON.stringify(next)!==JSON.stringify(state))save(next);};
    if(pi){input.step=1;pi.prepend(make('div',{className:'preview-adjuster',title:'Height of the line under the signs, and of the long pi start with it. Further left is lower, away from the signs.'},make('label',{htmlFor:input.id},'Line height ',value),input));continue;}
    (key in EVERY?everyBox:heightBox).append(make('div',{className:'live-row'},make('label',{},`${h.label} `,input,' ',value),button('Reset',()=>{input.value=h.normal;input.onchange();},`Reset ${h.label}`)));
  }
  /* Cartouche ends, long pi start and tally. */
  const endRows={},lineInfo=make('p',{className:'small muted',id:'liveLines'}),endBox=make('details',{className:'live-arrange',id:'liveEnds'},make('summary',{textContent:'Cartouche ends, long pi start and tally'}),
    make('p',{className:'small muted',textContent:'Your drawing is used if you made one in Draw glyph, then the imported font’s own, then the standard shape. The dashed line is where the font’s line takes over: drag it if the wrong spot was found. Line heights and thickness always match by themselves.'}),lineInfo);
  const endGrid=make('div',{className:'live-ends'});endBox.append(endGrid);
  for(const [key,label] of [['cartoucheStart','Cartouche start'],['cartoucheEnd','Cartouche end'],['longPiStart','Long pi start'],['tally','Tally mark']]){
    const svg=draw('svg',{class:'live-end',viewBox:'0 0 1200 1600',role:'img','aria-label':`${label} drawing`}),said=make('p',{className:'small',id:`live-${key}-status`}),standard=make('input',{type:'checkbox',id:`live-${key}-standard`}),
      joinX=make('input',{type:'number',step:1,id:`live-${key}-join`}),auto=button('Find it again',()=>setEnd(key,{x:null}),`Find the ${label.toLowerCase()} join again`),joinRow=make('div',{className:'live-row'},make('label',{},'Join at ',joinX),auto);
    standard.onchange=()=>setEnd(key,{standard:standard.checked});joinX.onchange=()=>{if(joinX.value!=='')setEnd(key,{x:Number(joinX.value)});};
    const standardRow=make('label',{className:'live-row'},standard,'Use the standard shape');
    endRows[key]={svg,said,standard,joinX,auto,joinRow,standardRow,label};
    endGrid.append(make('div',{className:'live-end-card'},make('strong',{textContent:label}),svg,said,joinRow,standardRow));
    let from=null;
    const pointAt=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse()).x;
    svg.addEventListener('pointerdown',e=>{if(!e.target.closest?.('[data-join]')||e.button)return;e.preventDefault();from={x:Math.round(pointAt(e)),moved:false};svg.setPointerCapture(e.pointerId);});
    svg.addEventListener('pointermove',e=>{if(!from)return;const x=Math.round(pointAt(e));if(x===from.x)return;from.x=x;from.moved=true;joinX.value=x;svg.querySelectorAll('[data-join]').forEach(l=>{l.setAttribute('x1',x);l.setAttribute('x2',x);});onDraft(endState(key,{x}));});
    const drop=()=>{if(!from)return;const f=from;from=null;if(f.moved)setEnd(key,{x:f.x});};
    svg.addEventListener('pointerup',drop);svg.addEventListener('pointercancel',drop);
  }
  function endState(key,change){const e={...state.ends?.[key],...change};if(e.x==null)delete e.x;if(!e.standard)delete e.standard;const ends={...state.ends};if(Object.keys(e).length)ends[key]=e;else delete ends[key];return {...state,ends};}
  function setEnd(key,change){save(endState(key,change));}
  function clearLine(){if(state.layout.longPiY==null)return;const {longPiY:_,...layout}=state.layout;save({...state,layout});}
  function showEnds(){
    const built=getBuilt(),m=getModel();if(!built?.drawings||!m)return;
    const names={imported:'the imported font',numbers:'the numbers you entered',settings:'the line settings'};
    lineInfo.textContent=`Cartouche lines follow ${names[built.lineSource.cartouche]}, except where you moved a slider under Lines & spacing. The long pi line follows ${names[built.lineSource['long-pi']]} in the same way.`;
    for(const [key,r] of Object.entries(endRows)){
      const d=built.drawings[key],report=m.ends.find(e=>e.end===key),has=d.source!=='none',whose=d.source==='edited'?'your drawing':'the imported font’s',fitted=report?.shape==='fitted';
      r.standard.checked=d.standard;r.standardRow.hidden=!has;r.joinRow.hidden=!has||d.standard||key==='tally';r.joinX.value=report?.joinX??state.ends?.[key]?.x??'';r.auto.disabled=state.ends?.[key]?.x==null;
      r.said.textContent=!has?'Standard shape. Draw your own in Draw glyph.':d.standard?`Standard shape, although there is ${whose==='your drawing'?'a drawing of yours':'one in the imported font'}.`:key==='tally'?`Using ${whose} mark.`.replace('your drawing mark','your drawing'):fitted?`Using ${whose}${d.source==='imported'?' own shape':''}, joined to the lines.`:`Not used: ${report?.problem||'it could not be read'}. The standard shape is shown instead.`;
      r.svg.replaceChildren();r.svg.toggleAttribute('hidden',!has);if(!has)continue;
      const path=draw('path',{d:contourPath(d.artwork.contours),transform:'scale(1 -1)',fill:'currentColor'});r.svg.append(path);
      const xs=d.artwork.contours.flat().map(p=>p[0]),ys=d.artwork.contours.flat().map(p=>p[1]),x0=Math.min(0,...xs)-80,x1=Math.max(d.artwork.advance,...xs)+80,y0=Math.min(...ys)-80,y1=Math.max(...ys)+80;
      r.svg.setAttribute('viewBox',`${x0} ${-y1} ${x1-x0} ${y1-y0}`);
      const x=report?.joinX??state.ends?.[key]?.x??(key==='cartoucheEnd'?0:d.artwork.advance);
      if(!d.standard&&key!=='tally')r.svg.append(...(report?.bands||[]).map(([a,b])=>draw('rect',{x:key==='cartoucheEnd'?x0:x,y:-b,width:Math.max(0,key==='cartoucheEnd'?x-x0:x1-x),height:b-a,fill:'#5b3fa8',opacity:.35})),
        draw('line',{'data-join':key,x1:x,x2:x,y1:-y1,y2:-y0,stroke:'transparent','stroke-width':90,style:'cursor:ew-resize'}),draw('line',{'data-join':key,x1:x,x2:x,y1:-y1,y2:-y0,stroke:'#5b3fa8','stroke-width':10,'stroke-dasharray':'30 20',style:'cursor:ew-resize'}));
    }
  }
  mount.append(spaceBox,placeBox,everyBox,endBox,heightBox);

  const sizeOf=p=>SIZES.find(s=>s.size===p.size),glyphOf=(id,p)=>{const m=getModel(),s=sizeOf(p).suffix;return m.gid(`w_${id}${s?`.s${s}`:''}`);};
  const boxes=new Map();
  function box(d){// ink bounds of one outline, y up
    if(!d)return {x:0,y:0,width:0,height:0};
    let b=boxes.get(d);if(!b){const p=draw('path',{d});stage.append(p);b=p.getBBox();p.remove();if(boxes.size>400)boxes.clear();if(b.width||b.height)boxes.set(d,b);/* a hidden page measures nothing */}return b;
  }
  const ink=(id,p)=>{const b=box(getModel().path(glyphOf(id,p)));return {x0:p.x+b.x,y0:p.y+b.y,x1:p.x+b.x+b.width,y1:p.y+b.y+b.height};};
  /* The pair as the font draws it now. */
  function current(a,b){
    const op=joinerBox.value,own=state.placements.find(p=>samePair(p,{op,first:a,second:b}));if(own)return structuredClone(own);
    const m=getModel(),r=m.shape(`${a}${op}${b}`),found=r.glyphs.map(g=>({g,n:/^w_(.+?)(?:\.s(\d+))?$/.exec(m.names[g.gid])})).filter(x=>x.n);
    if(found.length!==2)return null;
    const read=({g,n})=>({size:SIZES.find(s=>s.suffix===(n[2]||'')).size,x:Math.round(g.x),y:Math.round(g.y)});
    return {op,first:a,second:b,useForAll:false,a:read(found[0]),b:read(found[1])};
  }
  /* The one glyph an imported font draws this pair as. */
  function readyMade(){
    const m=getModel(),r=m.shape(name2(pairNow())),seen=r.glyphs.filter(g=>m.path(g.gid));
    // Also "&", where it follows the drawing for "-" or "+".
    if(seen.length===2&&/^h1_/.test(m.names[seen[0].gid])&&/^h2_/.test(m.names[seen[1].gid]))return {paths:seen.map(g=>m.path(g.gid)),width:r.advance,nest:false};
    return seen.length===1&&/^u_/.test(m.names[seen[0].gid]||'')?{paths:[m.path(seen[0].gid)],width:r.advance,nest:m.names[seen[0].gid].endsWith('.nest')}:null;
  }
  /* Start from a plain layout: a nest where it nests now, else a stack. */
  function startByHand(){
    const p=pairNow(),half=.5,b=k=>box(getModel().path(getModel().gid(`w_${idOf(k==='a'?p.first:p.second)}`))),mid=q=>[q.x+q.width/2,q.y+q.height/2],[A,Q]=[mid(b('a')),mid(b('b'))];
    draft=p.op==='+'||readyMade()?.nest?{...p,useForAll:false,a:{size:'1',x:0,y:0},b:{size:'1/2',x:unit(A[0]-Q[0]*half),y:unit(A[1]-Q[1]*half)}}:{...p,useForAll:false,a:{size:'1/2',x:unit(600-A[0]*half),y:unit(80-A[1]*half)},b:{size:'1/2',x:unit(600-Q[0]*half),y:unit(690-Q[1]*half)}};
    commit(withPlacement(state.placements,structuredClone(draft)));render();
  }
  function describe(){
    const op=draft.op,own=state.placements.some(p=>samePair(p,draft)),pattern=state.placements.find(p=>p.op===op&&p.first===draft.first&&p.useForAll&&p.second!==draft.second);
    const inside=op==='&'&&!own&&!pattern?getModel().shape(name2(draft)).glyphs.map(g=>getModel().names[g.gid]):[],follows=inside.includes('opNU')?'+':inside.includes('opSU')?'-':'';
    const out=['a','b'].some(k=>{const i=ink(idOf(k==='a'?draft.first:draft.second),draft[k]);return i.x0<-20||i.x1>1220;});
    info.textContent=[own?draft.useForAll?`Your placement. Every ${draft.first}${op}… without its own placement copies it.`:'Your placement, for this pair only.':pattern?`Following your ${name2(pattern)} placement. Moving a sign here gives this pair its own.`:follows?`Following what you set for ${draft.first}${follows}…. Moving a sign here gives ${name2(draft)} its own placement.`:'The font’s own placement. Move or resize a sign to make your own.',out?'A sign reaches outside its space and may touch its neighbours.':''].filter(Boolean).join(' ');
    removeButton.disabled=!own;allLabel.textContent=`Use this placement for every ${draft.first}${op}…`;all.checked=draft.useForAll;
  }
  /* A redraw keeps the keyboard where it was, or quick key presses are lost. */
  function render(){
    const at=document.activeElement,part=stage.contains(at)&&at.dataset?.part,label=rows.contains(at)&&at.getAttribute('aria-label');
    redraw();
    if(part)stage.querySelector(`g[data-part=${part}]`)?.focus({preventScroll:true});
    else if(label)[...rows.querySelectorAll('[aria-label]')].find(e=>e.getAttribute('aria-label')===label)?.focus({preventScroll:true});
  }
  function redraw(){
    stage.replaceChildren();rows.replaceChildren();if(!getModel())return;
    const mine=state.drawn.find(d=>samePair(d,pairNow())),art=mine&&getModel().gid(`u_${mine.first}_${mine.second}${{'-':'.stack','+':'.nest'}[mine.op]||''}`);
    drawButton.textContent=mine?'Edit my drawing':'Draw this one myself';svgButton.textContent=mine?'Replace with SVG…':'Use an SVG…';undrawButton.hidden=!mine;removeButton.hidden=allRow.hidden=!!mine;
    const theirs=!draft&&!mine?readyMade():null;byHand.hidden=!theirs;if(theirs)removeButton.hidden=allRow.hidden=true;
    if(!draft&&!mine&&!theirs){info.textContent='';return;}
    const L=getModel().layout||{},line=(y,h)=>draw('rect',{x:-150,y:-(y+h),width:1500,height:h,fill:'#ececf2'});
    stage.append(line(L.cartoucheTop??1000,L.cartoucheStroke??80),line((L.cartoucheBottom??-210)-(L.cartoucheStroke??80),L.cartoucheStroke??80),draw('rect',{x:0,y:-1190,width:1200,height:1630,fill:'none',stroke:'#b9bfca','stroke-dasharray':'14 12','stroke-width':4}));
    if(mine){
      if(art!=null)stage.append(draw('path',{d:getModel().path(art),transform:'scale(1 -1)',fill:'#000','data-drawn':name2(mine)}));
      info.textContent=art!=null?`Your own drawing. It is used wherever ${name2(mine)} is typed on its own.${state.placements.some(p=>samePair(p,mine)&&p.useForAll)?` Your earlier placement still serves every other ${mine.first}${mine.op}….`:''}`:'Your drawing is empty, so the font makes this one itself.';return;
    }
    if(theirs){
      stage.append(draw('path',{d:theirs.paths.join(' '),transform:`translate(${Math.round((1200-theirs.width)/2)} 0) scale(1 -1)`,fill:'#000','data-ready':name2(pairNow())}));
      info.textContent=`The imported font has its own drawing of ${name2(pairNow())}. Place the two signs yourself, or draw the pair, to replace it.`;return;
    }
    let handle=null;const parts=[];
    for(const k of ['a','b']){
      const name=k==='a'?draft.first:draft.second,p=draft[k],id=idOf(name),i=ink(id,p);
      const g=draw('g',{'data-part':k,tabindex:0,role:'img','aria-label':`${name}, size ${sizeOf(p).label}`,class:k===chosen?'chosen':''},
        draw('rect',{x:i.x0-30,y:-i.y1-30,width:i.x1-i.x0+60,height:i.y1-i.y0+60,fill:'transparent',stroke:k===chosen?'#5b3fa8':'none','stroke-width':5}),
        draw('path',{d:getModel().path(glyphOf(id,p)),transform:`matrix(1 0 0 -1 ${p.x} ${-p.y})`,fill:'currentColor'}));
      if(k===chosen)handle=draw('circle',{'data-handle':k,cx:i.x1+30,cy:-i.y1-30,r:32,fill:'#5b3fa8',style:'cursor:nesw-resize'});
      parts.push([(i.x1-i.x0)*(i.y1-i.y0),g]);
      const number=(axis,label)=>{const e=make('input',{type:'number',step:STEP,min:-LIMIT,max:LIMIT,value:p[axis]});e.setAttribute('aria-label',`${name} ${label}`);e.onchange=()=>{p[axis]=unit(e.value);chosen=k;change();finish();};return make('label',{},`${label} `,e);};
      rows.append(make('div',{className:'live-row'},make('strong',{textContent:name}),button('−',()=>{resize(k,-1);finish();},`Smaller ${name}`),make('output',{textContent:sizeOf(p).label,className:'live-size'}),button('+',()=>{resize(k,1);finish();},`Larger ${name}`),number('x','Across'),number('y','Up')));
    }
    // The smaller sign and the handle stay on top, so both can always be picked.
    stage.append(...parts.sort((x,y)=>y[0]-x[0]).map(x=>x[1]),handle);describe();
  }
  function change(){changed=true;onDraft({...state,placements:withPlacement(state.placements,draft)});render();}
  function commit(placements){changed=false;save({...state,placements});}
  function finish(){if(changed)commit(withPlacement(state.placements,structuredClone(draft)));}
  /* A new size keeps the middle of the drawing where it was. */
  function setSize(k,size,centre){
    const p=draft[k],id=idOf(k==='a'?draft.first:draft.second);if(p.size===size)return false;
    const i=ink(id,p),c=centre||{x:(i.x0+i.x1)/2,y:(i.y0+i.y1)/2};p.size=size;
    const j=ink(id,{size,x:0,y:0});p.x=unit(c.x-(j.x0+j.x1)/2);p.y=unit(c.y-(j.y0+j.y1)/2);return true;
  }
  function resize(k,by){chosen=k;const i=SIZES.findIndex(s=>s.size===draft[k].size),next=SIZES[i+by];if(next&&setSize(k,next.size))change();}
  const at=e=>{const m=stage.getScreenCTM().inverse(),p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m);return {x:p.x,y:-p.y};};
  stage.addEventListener('pointerdown',e=>{
    const handle=e.target.closest?.('[data-handle]'),g=e.target.closest?.('g[data-part]');if(!draft||e.button)return;
    // The space inside a sign counts as the sign, or a finger would miss it.
    const inside=()=>{const q=at(e),area=i=>(i.x1-i.x0)*(i.y1-i.y0);return ['a','b'].map(k=>[k,ink(idOf(k==='a'?draft.first:draft.second),draft[k])]).filter(([,i])=>i&&q.x>i.x0-30&&q.x<i.x1+30&&q.y>i.y0-30&&q.y<i.y1+30).sort((m,n)=>area(m[1])-area(n[1]))[0]?.[0];};
    const k=handle?handle.dataset.handle:g?.dataset.part&&g.dataset.part!=='a'?g.dataset.part:inside()||g?.dataset.part;if(!k)return;
    e.preventDefault();chosen=k;const p=draft[k],i=ink(idOf(k==='a'?draft.first:draft.second),p),start=at(e),c={x:(i.x0+i.x1)/2,y:(i.y0+i.y1)/2};
    drag={k,start,x:p.x,y:p.y,resize:!!handle,c,far:Math.hypot(start.x-c.x,start.y-c.y)||1,scale:sizeOf(p).scale};
    stage.setPointerCapture(e.pointerId);render();stage.querySelector(`g[data-part=${k}]`).focus({preventScroll:true});
  });
  stage.addEventListener('pointermove',e=>{
    if(!drag)return;const q=at(e),p=draft[drag.k];
    if(drag.resize){if(setSize(drag.k,nearestSize(drag.scale*Math.hypot(q.x-drag.c.x,q.y-drag.c.y)/drag.far).size,drag.c))change();return;}
    const x=unit(drag.x+Math.round((q.x-drag.start.x)/STEP)*STEP),y=unit(drag.y+Math.round((q.y-drag.start.y)/STEP)*STEP);
    if(x!==p.x||y!==p.y){p.x=x;p.y=y;change();}
  });
  const drop=()=>{if(drag){drag=null;finish();}};
  stage.addEventListener('pointerup',drop);stage.addEventListener('pointercancel',drop);
  stage.addEventListener('keydown',e=>{
    const k=e.target.closest?.('g[data-part]')?.dataset.part;if(!k||e.ctrlKey||e.metaKey||e.altKey)return;
    const by=e.shiftKey?50:STEP,move={ArrowLeft:[-by,0],ArrowRight:[by,0],ArrowUp:[0,by],ArrowDown:[0,-by]}[e.key];
    if(move){draft[k].x=unit(draft[k].x+move[0]);draft[k].y=unit(draft[k].y+move[1]);chosen=k;change();}
    else if(e.key==='+'||e.key==='=')resize(k,1);else if(e.key==='-')resize(k,-1);else return;
    e.preventDefault();e.stopPropagation();stage.querySelector(`g[data-part=${k}]`).focus({preventScroll:true});
  });
  stage.addEventListener('keyup',e=>{if(/^(Arrow|[+=-]$)/.test(e.key))finish();});
  stage.addEventListener('focusout',()=>{if(!drag)queueMicrotask(()=>{if(!stage.contains(document.activeElement))finish();});});
  all.onchange=()=>{draft.useForAll=all.checked;change();finish();};
  function choose(a,b,op=joinerBox.value,remember=true){
    if(remember)onPair([a,op,b]);finish();first.value=a;second.value=b;joinerBox.value=op;draft=current(a,b);chosen='b';render();}
  first.onchange=second.onchange=joinerBox.onchange=()=>{const p=pairNow();choose(p.first,p.second,p.op);};
  placeBox.addEventListener('toggle',()=>{if(placeBox.open){boxes.clear();if(!draft&&first.value)choose(first.value,second.value,joinerBox.value,false);else render();}});

  /* Space between two signs. */
  function pick(next){space=next;spaceBox.hidden=!space;if(space){spaceLabel.textContent=`${nameOf(space.left)} → ${nameOf(space.right)}`;spaceValue.value=getKern(space.left,space.right);}}
  spaceValue.onchange=()=>{if(space)onKern(space.left,space.right,unit(spaceValue.value));};

  /* Each font opens with the pair last chosen for it, or toki&pona. */
  function sync(next,project){
    state=next;const names=getSigns().map(s=>s.names[0]).filter(n=>/^[A-Za-z][A-Za-z0-9]*$/.test(n)&&n!=='zz').sort();
    const key=names.join();
    const other=shownFor!==project?.id,last=project?.view?.pair;
    if(first.dataset.key!==key||other){
      const kept=other&&Array.isArray(last)&&last.length===3?last:null,keep=other?[kept?.[0]||'toki',kept?.[2]||'pona']:[first.value||'toki',second.value||'pona'];first.dataset.key=key;shownFor=project?.id;
      [first,second].forEach((e,i)=>{e.replaceChildren(...names.map(n=>make('option',{value:n,textContent:n})));e.value=names.includes(keep[i])?keep[i]:names[0];});draft=null;if(other)joinerBox.value=['&','-','+'].includes(kept?.[1])?kept[1]:'&';
    }
    for(const [k,e] of stackSizes)e.value=state.layout[k]||'1/2';
    for(const [k,h] of Object.entries({...HEIGHTS,...EVERY})){const v=state.layout[k]??(k==='longPiY'?getBuilt()?.input.layout.longPiY:null)??h.normal;sliders[k].input.value=v;sliders[k].value.textContent=String(v);}
    const list=[...state.placements.map(p=>[p,p.useForAll?`${p.first}${p.op}… (from ${p.second})`:name2(p)]),...state.drawn.map(d=>[d,`${name2(d)} (drawn)`])];
    saved.replaceChildren(...(list.length?[make('p',{className:'small muted',textContent:'Your placements and drawings:'})]:[]),...list.map(([p,label])=>make('span',{className:'live-chip'},button(label,()=>choose(p.first,p.second,p.op),`Edit ${name2(p)}`))));
    if(space)spaceValue.value=getKern(space.left,space.right);
    showEnds();
    if(!drag&&!changed&&placeBox.open){const a=draft?.first||first.value,b=draft?.second||second.value;draft=current(names.includes(a)?a:names[0],names.includes(b)?b:names[0]);render();}
  }
  return {sync,clearLine,setStandard(keys,on){const ends={...state.ends};for(const k of keys){const e={...ends[k]};if(on)e.standard=true;else delete e.standard;if(Object.keys(e).length)ends[k]=e;else delete ends[k];}save({...state,ends});},get pair(){return `${first.value} ${second.value}`;},editing:()=>!!drag||changed,openPair(a,b,op){placeBox.open=true;choose(nameOf(a),nameOf(b),op);},pickSpace:pick,get space(){return space;},say(message){info.textContent=message;}};
}
