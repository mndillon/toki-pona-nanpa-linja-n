/* Brings compounds from the two older editors into the new font. Nothing old
 * is changed or removed: this only works out what to add to settings.liveFont.
 *   project.compounds                 the Ligatures tab: free size and rotation
 *   project.settings.sharedComposition  the "Ligature settings" panel: shared sizes */
import {SIZES,liveSettings,nearestSize,samePair,withPlacement} from './live-font-arrange.js?v=0.3.66-live.19';
import {compositionSettings,effectiveSettings,planPair,previewEntries} from './shared-preview.js?v=0.3.66-live.19';
const STAGE=1200/320*(256/460),PIXEL=3.75;// font units to one editor pixel, on the old stage and in a glyph
const box=c=>{const p=c.flat(),x=p.map(p=>p[0]),y=p.map(p=>p[1]);return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];};
const apply=(contours,m)=>contours.map(c=>c.map(([x,y,on])=>[m.a*x+m.b*y+m.x,m.c*x+m.d*y+m.y,on]));
export const convertKey=p=>`${p.first}${p.op}${p.second}`;
/* The old compiler's transform for one part, from the sign's font outline. A
 * sign with a drawing sits where the designer shows it; any other was first
 * fitted to a 256 pixel square. */
function oldTransform(part,contours,shift,drawn){
  const t=(part.rotation||0)*Math.PI/180,cos=Math.cos(t),sin=Math.sin(t),s=Number(part.scale);
  let fit,lx,ly;// sign outline -> editor pixels: px = fit*gx + lx, py = ly - fit*gy
  if(drawn){fit=1/PIXEL;lx=-32-(shift?.x||0)*1200/2048/PIXEL;ly=288+(shift?.y||0)*1200/2048/PIXEL;}
  else{const [x0,y0,x1,y1]=box(contours),w=x1-x0,h=y1-y0;fit=256/Math.max(w,h);lx=128-w*fit/2-fit*x0;ly=128-h*fit/2+fit*y1;}
  const k=STAGE*s*fit,qx=s*lx-128,qy=s*ly-128;
  return {a:k*cos,b:k*sin,c:-k*sin,d:k*cos,x:600+STAGE*(128+Number(part.x||0)-300+cos*qx-sin*qy),y:600-STAGE*(128+Number(part.y||0)-230+sin*qx+cos*qy),scale:k,rotation:part.rotation||0};
}
/* A size from the font's own list, with the middle of the ink kept in place. */
function snapped(contours,m){
  const size=nearestSize(m.scale),before=box(apply(contours,m)),after=box(contours.map(c=>c.map(([x,y,on])=>[x*size.scale,y*size.scale,on])));
  return {size:size.size,x:Math.round((before[0]+before[2]-after[0]-after[2])/2),y:Math.round((before[1]+before[3]-after[1]-after[3])/2)};
}
export const placedOutlines=(contours,p)=>{const s=SIZES.find(s=>s.size===p.size).scale;return contours.map(c=>c.map(([x,y,on])=>[x*s+p.x,y*s+p.y,on]));};
/* Everything old that is not in the new font yet. `built` is the live
 * preview's own result, so sizes and names are exactly the font's. */
export function oldCompounds({project,slots,built,cache,manifest,sourceBytes,fairfaxBytes}){
  const live=liveSettings(project),done=new Set(live.converted),items=[],problems=[],signs=new Map(built.input.signs.map(s=>[s.names[0],s]));
  const known=p=>done.has(convertKey(p))||live.placements.some(q=>samePair(p,q))||live.drawn.some(q=>samePair(p,q));
  const meta=i=>project.glyphs?.[i]||{},slotFor=word=>slots.find(s=>(meta(s.index).word||s.word)===word),label={same:'Looks the same',resized:'Nearest font size',rotated:'Has a rotated sign'};
  for(const [key,c] of Object.entries(project.compounds||{})){
    const parts=Array.isArray(c?.parts)?c.parts:[],op=/[-+&]/.exec(key.slice(1))?.[0],pair=parts.map(p=>{const s=slotFor(p?.word);return s&&built.names.get(s.index);});
    if(parts.length!==2||!op){problems.push(`${key}: it does not have two signs`);continue;}
    const item={source:'compound',op,first:pair[0],second:pair[1],key};
    if(pair.some(n=>!n||!signs.has(n))){if(!done.has(key))problems.push(`${key}: the font has no sign called ${parts[pair.findIndex(n=>!n||!signs.has(n))]?.word}`);continue;}
    if(known(item)||done.has(key))continue;
    if(parts.some(p=>!(Number(p.scale)>0&&Number(p.scale)<=2)||![p.x||0,p.y||0,p.rotation||0].every(Number.isFinite))){problems.push(`${key}: its saved position is not usable`);continue;}
    const outlines=pair.map(n=>signs.get(n).artwork.contours||[]);
    if(outlines.some(o=>!o.length)){problems.push(`${key}: one of its signs has no drawing`);continue;}
    const g=parts.map(p=>meta(slotFor(p.word).index)),drawn=g.every(g=>String(g.path||'').trim()),m=parts.map((p,i)=>oldTransform(p,outlines[i],g[i].editorShift,drawn));
    item.before=m.flatMap((m,i)=>apply(outlines[i],m));[item.a,item.b]=m.map((m,i)=>snapped(outlines[i],m));
    item.after=[item.a,item.b].flatMap((p,i)=>placedOutlines(outlines[i],p));
    const turned=m.some(m=>Math.abs(((m.rotation%360)+540)%360-180)>.25),off=Math.max(...m.map((m,i)=>Math.abs(SIZES.find(s=>s.size===item[i?'b':'a'].size).scale/m.scale-1)));
    item.change=turned?'rotated':off>.02?'resized':'same';item.off=off;item.label=label[item.change];
    // A rotation cannot be made from the shared sizes, so keep the drawing.
    item.choice=turned?'draw':'place';items.push(item);
  }
  const old=project.settings?.sharedComposition;
  if(old){
    let state=null;try{state=compositionSettings(old);}catch(e){problems.push(`The ligature settings panel: ${e.message}`);}
    if(state){
      const entries=previewEntries(manifest,slots,project),ids=new Map(entries.map(e=>[e.id,e])),{pool}=cache.pool(entries,{project,sourceBytes,fairfaxBytes});
      const add=(first,op,second,forAll)=>{
        const item={source:'panel',op,first,second,key:forAll?`${first}${op}…`:`${first}${op}${second}`,useForAll:forAll};
        if(!signs.has(first)||!signs.has(second)||!ids.has(first)||!ids.has(second)){problems.push(`${item.key}: the font has no such sign`);return;}
        if(done.has(item.key)||live.placements.some(q=>samePair(item,q)&&(!forAll||q.useForAll))||(!forAll&&known(item)))return;
        const stack=effectiveSettings(state,first,'-',second).settings,{plan}=planPair(cache.core,pool,first,op,second,effectiveSettings(state,first,op,second).settings,stack);
        if(plan.fallback==='separate'||plan.parts.length!==2){problems.push(`${item.key}: the old panel could not fit these signs`);return;}
        [item.a,item.b]=plan.parts.map((p,i)=>({size:SIZES[i?plan.secondScaleIndex:plan.firstScaleIndex].size,x:p.x,y:p.y}));
        const o=[first,second].map(n=>signs.get(n).artwork.contours||[]);item.before=item.after=[item.a,item.b].flatMap((p,i)=>placedOutlines(o[i],p));
        if(plan.width!==1200)problems.push(`${item.key}: its own width of ${plan.width} becomes 1200`);
        Object.assign(item,{change:'same',off:0,label:label.same,choice:'place'});items.push(item);
      };
      for(const key of Object.keys(state.overrides)){const [a,o,b]=JSON.parse(key);add(a,o,b,false);}
      for(const key of Object.keys(state.templates)){
        const [a,o]=JSON.parse(key),own=Object.keys(state.overrides).map(k=>JSON.parse(k)).filter(k=>k[0]===a&&k[1]===o).map(k=>k[2]);
        // Shown on any second sign that has no placement of its own.
        const second=['pona','ala','jan','suli',...signs.keys()].find(n=>n!==a&&!own.includes(n)&&signs.has(n)&&ids.has(n));add(a,o,second,true);
      }
      const plain=compositionSettings(null).global;
      for(const op of ['-','+','&'])if(!done.has(`every ${op}`)&&JSON.stringify(state.global[op])!==JSON.stringify(plain[op])){
        if(op==='-')items.push({source:'every',op,key:`every ${op}`,first:'',second:'',change:'same',label:'Setting for every stack',choice:'place',layout:{stackBottom:SIZES[state.global[op].firstScale].size,stackTop:SIZES[state.global[op].secondScale].size}});
        else problems.push(`The old settings for every ${op}: the new font fits these by itself. See “All stacks (-) and all nests (+)”`);
      }
    }
  }
  return {items,problems};
}
/* Settings and drawings after converting. choice: place, draw or skip. */
export function converted({project,items,slots,startingGlyph,nextSlot}){
  const live=liveSettings(project),next={...live,placements:live.placements,drawn:[...live.drawn],layout:{...live.layout},converted:[...live.converted]},glyphs={};let slot=nextSlot;
  const taken=new Set(live.drawn.map(d=>d.slot));
  for(const i of items){
    next.converted.push(i.key);
    if(i.choice==='skip')continue;
    if(i.source==='every'){for(const [k,v] of Object.entries(i.layout))if(v!=='1/2'&&next.layout[k]==null)next.layout[k]=v;continue;}
    const pair={op:i.op,first:i.first,second:i.second};
    if(i.choice==='draw'){while(taken.has(slot))slot++;taken.add(slot);next.drawn.push({...pair,slot});glyphs[slot]=startingGlyph(i.before);continue;}
    next.placements=withPlacement(next.placements,{...pair,useForAll:!!i.useForAll,a:i.a,b:i.b});
  }
  return {liveFont:next,glyphs};
}
