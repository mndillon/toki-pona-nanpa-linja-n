/* Live font preview. The Rust font model makes the layout tables, HarfBuzz
 * shapes the text with them, and the page draws the model's outlines. The
 * exported font packs the same tables, so the two cannot differ in layout. */
import {PreviewArtworkCache} from './shared-preview.js?v=0.3.66-live.23';
import {buildLiveProject} from './live-font-project.js?v=0.3.66-live.23';
import {setupArrange,liveSettings,pickedSign,ARRANGE_CSS} from './live-font-arrange.js?v=0.3.66-live.23';
import {GROUPS,characterSettings,smallSet,neededCodes,characterInput} from './live-font-characters.js?v=0.3.66-live.23';
import {setupConvert,CONVERT_CSS} from './live-font-convert-ui.js?v=0.3.66-live.23';
import {oldCompounds} from './live-font-convert.js?v=0.3.66-live.23';
import {createNameWriter} from './proper-names.js?v=0.3.66-live.23';
import {textRuns} from './text-runs.js?v=0.3.66-live.23';
import {shortLongPis} from './long-pi-words.js?v=0.3.66-live.23';
const SVG='http://www.w3.org/2000/svg',TOP=1200,BOTTOM=-600;
/* The text typed here comes back next time, whichever font is open. An emptied
 * box is not kept, and the built-in text is not either, so that it can change. */
const TEXT_KEY='spfm-preview-text';
const savedText=()=>{try{const t=localStorage.getItem(TEXT_KEY);return t?.trim()?t:null;}catch{return null;}};
const rememberText=t=>{try{if(t.trim()&&t!==SAMPLE&&t.length<=50000)localStorage.setItem(TEXT_KEY,t);else localStorage.removeItem(TEXT_KEY);}catch{/* not kept */}};
const SAMPLE='toki&pona\n["&euro;" nanpa⅓ :⅓ wan tu luka nanpa½]\ntoki! mi jan Mawijo.\ntomo pi(telo nasa) li pona\njan [jan ala kili, ante,,] li lukin e tomo+lili\njan&nanpa jan-pona ala&jan jan-tomo+lili\nlipu pi(sona mute pi(toki "Inli"))';
const CSS=`.live-font{margin-bottom:16px}.live-font h2{margin:0}.live-font-head{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:baseline;justify-content:space-between}
.live-font textarea{width:100%;box-sizing:border-box;font:15px/1.5 ui-monospace,monospace;margin:8px 0}
.live-font-out{overflow-x:auto;background:#fff;color:#000;border:1px solid #c9ced6;border-radius:8px;padding:8px 12px}.live-font-out svg{display:block;overflow:visible}
.live-font-real{white-space:pre;font-weight:400;font-style:normal;font-synthesis:none;letter-spacing:0}
.live-font-note{border-left:4px solid #b7791f;padding:4px 10px;margin:8px 0}.live-font-error{border-left-color:#b23b30}
.live-font-tools{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;margin:8px 0}.live-font [hidden]{display:none}`;
const make=(tag,props={},...children)=>{const e=document.createElement(tag);Object.assign(e,props);e.append(...children);return e;};
const n=x=>Number(x).toLocaleString('en');

async function identity(folder){
  const r=await fetch(new URL(`../wasm/${folder}/build-info.json`,import.meta.url),{cache:'no-store'});
  if(!r.ok)throw Error('The live preview is not built yet. Run bin/build-model.sh.');
  const {sha256}=await r.json();if(!/^[a-f0-9]{64}$/.test(sha256||''))throw Error(`Invalid ${folder} build identity`);
  return sha256;
}
let engineOnce=null,referenceOnce=null;
const once=(get,make,set)=>get()||set(make().catch(e=>{set(null);throw e;}));
/* One engine and one set of reference data serve the preview and the export. */
export const loadLiveEngine=()=>once(()=>engineOnce,startEngine,v=>engineOnce=v);
export const loadReference=()=>once(()=>referenceOnce,readReference,v=>referenceOnce=v);
async function startEngine(){
  const [model,shape]=await Promise.all([identity('model-pkg'),identity('shape')]);
  const [wasm,hb]=await Promise.all([import(`../wasm/model-pkg/sp_font_model.js?v=${model}`),import(`../wasm/shape/harfbuzzjs.js?v=${shape}`)]);
  await wasm.default({module_or_path:new URL(`../wasm/model-pkg/sp_font_model_bg.wasm?v=${model}`,import.meta.url)});
  return {FontModel:wasm.FontModel,hb};
}
/* The full Fairfax font, 6.8 MB, for the few times that need it: the Extended
 * set, or a character that the small reference font does not have. */
let fullOnce;
export const loadFullReference=async()=>{const r=await loadReference();return {...r,full:true,fairfaxBytes:await once(()=>fullOnce,()=>readAsset('fairfax-templates/FairfaxPonaHD.ttf'),v=>fullOnce=v)};};
const LISTED=new Set(Object.values(GROUPS).flatMap(g=>g.codes));
export async function referenceFor({reference,codes,sourceBytes,core}){
  if(reference.full)return reference;
  const have=new Set([reference.fairfaxBytes,sourceBytes].flatMap(b=>b?.length?[...core.font_cmap_codepoints(b)]:[]));
  return codes.every(c=>have.has(c)||LISTED.has(c))?reference:loadFullReference();
}
async function readAsset(path,kind){const r=await fetch(new URL(`../assets/${path}`,import.meta.url));if(!r.ok)throw Error(`Missing ${path}`);return kind==='json'?r.json():new Uint8Array(await r.arrayBuffer());}
async function readReference(){
  const [manifest,named,fairfaxBytes]=await Promise.all([readAsset('shared-compiler-catalogue.json','json'),readAsset('named-codes.json','json'),readAsset('fairfax-templates/FairfaxPonaHD-small.ttf')]);
  return {manifest,named,fairfaxBytes};
}

/* One built model: shaping, outlines and budget, with nothing drawn yet. */
export function openModel({FontModel,hb},input){
  const model=new FontModel(JSON.stringify(input));
  try{
    const layout=model.layout_font(),paths=new Map(),names=JSON.parse(model.glyph_names()),budget=JSON.parse(model.glyph_budget());
    const font=new hb.Font(new hb.Face(new hb.Blob(layout.slice().buffer)));
    // Only the glyphs on show are fetched, once each.
    const gids=new Map(names.map((x,i)=>[x,i]));
    const path=gid=>{let d=paths.get(gid);if(d===undefined)paths.set(gid,d=model.glyph_path(gid));return d;};
    return {path,names,budget,layout:input.layout,ends:JSON.parse(model.ends_report()),gid:name=>gids.get(name),
      exportTtf:()=>model.export_ttf(),
      shape(text){
        // Piece by piece, as a browser does, so nothing looks joined here
        // that would be apart in a web page.
        const glyphs=[],runs=textRuns(text);let pen=0;
        for(const run of runs){
          const b=new hb.Buffer();b.addText(run.text);b.guessSegmentProperties();hb.shape(font,b);
          const p=b.getGlyphPositions();
          b.getGlyphInfos().forEach((g,i)=>{glyphs.push({gid:g.codepoint,cluster:run.start+g.cluster,x:pen+p[i].xOffset,y:p[i].yOffset});pen+=p[i].xAdvance;});
        }
        const scripts=new Set(runs.map(r=>r.script));
        return {glyphs,advance:pen,mixed:scripts.has('Latin')&&scripts.has('Other')};
      },
      free(){model.free();}};
  }catch(e){model.free();throw e;}
}
export function drawLine(model,line,size){
  const {glyphs,advance,mixed}=model.shape(line),svg=document.createElementNS(SVG,'svg'),k=size/1200,width=Math.max(1,advance);
  svg.setAttribute('viewBox',`0 ${-TOP} ${width} ${TOP-BOTTOM}`);svg.setAttribute('width',String(width*k));svg.setAttribute('height',String((TOP-BOTTOM)*k));
  svg.setAttribute('data-advance',String(advance));svg.setAttribute('role','img');svg.setAttribute('aria-label',line||'Empty line');
  for(const [i,g] of glyphs.entries()){
    const d=model.path(g.gid);if(!d)continue;
    const p=document.createElementNS(SVG,'path');p.setAttribute('d',d);p.setAttribute('transform',`matrix(1 0 0 -1 ${g.x} ${-g.y})`);
    p.setAttribute('data-glyph',model.names[g.gid]);p.setAttribute('data-cluster',String(g.cluster));p.dataset.index=i;svg.append(p);
  }
  return {svg,glyphs,line,mixed,missing:glyphs.filter(g=>g.gid===0).map(g=>String.fromCodePoint(line.codePointAt(g.cluster)))};
}

export function setupLiveFont({mount,getProject,getSlots,getSourceBytes,getCore,getRevision=()=>[],onSave=()=>{},onKern=()=>{},onDraw=()=>{},onSvg=()=>{},onPair,onUndraw=()=>{},onConvert=()=>{},onModel=()=>{},engine=loadLiveEngine,reference=loadReference}){
  if(!document.getElementById('liveFontStyle'))document.head.append(make('style',{id:'liveFontStyle',textContent:CSS+ARRANGE_CSS+CONVERT_CSS}));
  const status=make('p',{id:'liveFontStatus',className:'small muted'});status.setAttribute('role','status');
  const text=make('textarea',{id:'liveFontText',rows:5,spellcheck:false,value:savedText()??SAMPLE});text.setAttribute('aria-label','Text for the live font preview');
  const size=make('input',{id:'liveFontSize',type:'range',min:16,max:160,step:1,value:innerWidth<1600?44:64}),sizeValue=make('output');
  const resetText=make('button',{id:'liveFontReset',type:'button',className:'btn compact',textContent:'Reset text',title:'Go back to the built-in preview text. Ctrl+Z in the text box brings yours back.',disabled:true});
  const names=make('input',{id:'liveFontNames',type:'checkbox',checked:true}),again=make('button',{id:'liveFontNamesAgain',type:'button',className:'btn compact',textContent:'New name signs'});
  names.title=again.title='A capitalised toki pona word is a name. The page writes it as a cartouche of random signs, as the site does. The font itself shows letters.';
  const compare=make('input',{id:'liveFontCompare',type:'checkbox',autocomplete:'off',title:'Builds the finished font first, and again after every change, and shows it below the preview as your browser draws it. This can slow the preview down considerably, most of all with a large imported font. The normal preview already uses the same layout, so tick this only to check. It is always off when you open the page or another project.'});
  const error=make('p',{id:'liveFontError',className:'live-font-note live-font-error',hidden:true}),notes=make('div',{id:'liveFontNotes'});
  const out=make('div',{id:'liveFontOutput',className:'live-font-out'}),real=make('div',{id:'liveFontReal',className:'live-font-out live-font-real'});
  const realBox=make('div',{hidden:true},make('p',{className:'small muted',textContent:'The exported font, drawn by this browser:'}),real);
  const arrange=make('div'),sets=make('details',{className:'live-arrange',id:'liveCharacters'}),hint=make('p',{id:'liveFontHint',className:'small muted',textContent:'Click a sign to adjust it.'});
  const budget=make('p',{id:'liveFontBudget',className:'small muted'});
  const converter=setupConvert({mount,convert:items=>onConvert(items)});
  /* Preview on one side, controls beside it as tabs: on a laptop both are in
   * view together. One panel is open at a time. */
  const tabs=make('div',{className:'live-tabs',id:'liveTabs'}),sideBody=make('div',{className:'live-side-body'},arrange,sets),side=make('div',{className:'live-side'},tabs,sideBody);
  tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Font controls');
  mount.append(make('section',{id:'liveFontWorkspace',className:'panel live-font',ariaLabel:'Live font preview'},
    make('div',{className:'live-main'},
      make('div',{className:'live-font-head'},make('h2',{textContent:'Live font preview'}),status),
      text,make('div',{className:'live-font-tools'},make('label',{},'Size ',size,' ',sizeValue),make('label',{title:names.title},names,' Names as cartouches'),again,resetText,make('label',{title:compare.title},compare,' Show the exported font (slower)')),
      error,make('div',{className:'live-scroll'},out,realBox,notes),hint,budget),side));
  function setupTabs(){
    const lines=document.getElementById('fontSettingsPanel');if(lines)sideBody.append(lines);
    const panels=[['livePlace','Two signs'],['liveEvery','All - and +'],['liveEnds','Ends'],['fontSettingsPanel','Lines & spacing'],['liveHeights','Heights'],['liveCharacters','Characters']].map(([id,label])=>({panel:sideBody.querySelector('#'+id),label})).filter(p=>p.panel);
    for(const p of panels){
      p.tab=make('button',{type:'button',className:'live-tab',textContent:p.label,title:p.panel.querySelector('summary').textContent,onclick(){p.panel.open=true;}});
      p.tab.setAttribute('role','tab');p.tab.setAttribute('aria-controls',p.panel.id);tabs.append(p.tab);
      p.tab.onkeydown=e=>{const step={ArrowRight:1,ArrowLeft:-1}[e.key];if(!step)return;const n=panels[(panels.indexOf(p)+step+panels.length)%panels.length];n.panel.open=true;n.tab.focus();};
      p.panel.addEventListener('toggle',()=>{if(p.panel.open)for(const o of panels)if(o!==p)o.panel.open=false;for(const o of panels){o.tab.setAttribute('aria-selected',String(o.panel.open));o.tab.classList.toggle('active',o.panel.open);}});
    }
    panels.forEach((p,i)=>{p.panel.open=i===0;});
  }
  let writer=null,shown='',draftSettings=null,drawn=[],redraw=0;
  let active=false,loaded=null,loading=null,cache=null,cacheCore=null,artwork=null,built=null,model=null,frame=0,face=null,serial=0;
  const message=e=>String(e?.message||e);
  function fail(e){error.textContent=message(e);error.hidden=false;status.textContent='Showing nothing until this is fixed.';out.replaceChildren();real.textContent='';notes.replaceChildren();budget.textContent='';}
  function note(s){notes.append(make('p',{className:'live-font-note small',textContent:s}));}
  function draw(){
    if(!model)return;
    const px=Number(size.value);sizeValue.textContent=`${px} px`;
    const missing=new Set(),mixed=[],lines=(shown=names.checked?writer.write(text.value):text.value).split('\n').map((l,i)=>{const r=drawLine(model,l,px);if(r.mixed)mixed.push(i+1);r.missing.forEach(c=>missing.add(c));return r;});drawn=lines;
    out.replaceChildren(...lines.map(r=>r.svg));markPicked();notes.replaceChildren();
    for(const p of shortLongPis(text.value))note(`Line ${p.line}: ${p.text} holds ${p.words===0?'no words':'one word'}. pi normally needs at least two words after it. It is still drawn and exported as typed.`);
    if(mixed.length)note(`Line ${mixed.join(', ')} mixes typed names with sitelen pona codes. Browsers treat these as separate pieces, so a cartouche line, long pi or compound can break where they meet. Use one or the other within a line.`);
    if(missing.size&&more&&!loaded.full)note('Loading more characters…');
    else if(missing.size)note(`Not in either font: ${[...missing].join(' ')}. Other fonts would be used for these.`);
    const need=neededCodes(text.value,loaded.named),large=[...need.codes.filter(c=>!characters.small.has(c)&&!characters.missing.includes(c)).map(c=>String.fromCodePoint(c)),...need.only];
    if(large.length)note(`Only in the large font: ${large.join(' ')}. Tick a group under “Characters in the small font” to have them in both.`);
    setCount.textContent=`${n(characters.small.size)} characters besides sitelen pona, ASCII and fractions, using one glyph ID each.`;
    if(built.later.length)note(`Your project also has ${built.later.join(', ')}. This preview does not use them yet.`);
    const b=model.budget;
    budget.textContent=`${b.customSigns} of ${b.customSignLimit} custom signs · ${n(b.drawnCompounds)} compounds kept as drawn · ${n(b.used+10*built.kept.omitted)} of ${n(b.limit)} glyph IDs used, ${n(b.free-10*built.kept.omitted)} free`;
    if(compare.checked)void drawReal(px);
  }
  async function drawReal(px){
    const ticket=++serial,current=model;
    try{
      if(face?.model!==current){
        const f=new FontFace(`LiveFont${ticket}`,current.exportTtf().slice().buffer);await f.load();
        if(ticket!==serial||current!==model)return;
        if(face)document.fonts.delete(face.font);document.fonts.add(f);face={font:f,model:current};
      }
      real.style.fontFamily=`"${face.font.family}"`;real.style.fontSize=`${px}px`;real.style.lineHeight=String((TOP-BOTTOM)/1200);real.textContent=shown;
    }catch(e){if(ticket===serial)real.textContent=`The exported font did not load: ${message(e)}`;}
  }
  let oldKey=null,comparedFor=null;
  function showOld(p){
    const s=p.settings||{},key=JSON.stringify([p.id,p.compounds,s.sharedComposition,s.liveFont]);if(key===oldKey)return;oldKey=key;
    if(!Object.keys(p.compounds||{}).length&&!s.sharedComposition){converter.show({items:[],problems:[]});return;}
    try{converter.show(oldCompounds({project:p,slots:getSlots(),built,cache,manifest:loaded.manifest,sourceBytes:getSourceBytes(),fairfaxBytes:loaded.fairfaxBytes}));}catch(e){note(`Compounds from the older editor could not be read: ${message(e)}`);}
  }
  /* The preview's font: the small set, plus whatever else the text uses. That
   * is how the large font looks, without building all of it. */
  let charKey='',characters=null,more=null;
  const covered=need=>need.codes.every(c=>characters?.tried.has(c))&&need.only.every(v=>characters?.only.has(v));
  function charactersFor(p){
    const small=smallSet(characterSettings(p)),need=neededCodes(text.value,loaded.named),only=need.only,codes=[...new Set([...small,...need.codes])].sort((a,b)=>a-b),bytes=getSourceBytes(),key=JSON.stringify([codes,only]);
    if(key!==charKey||characters?.bytes!==bytes||characters?.cache!==cache){characters={...characterInput({codes,only,named:loaded.named,cache,sourceBytes:bytes,fairfaxBytes:loaded.fairfaxBytes}),bytes,cache,small:new Set(small),tried:new Set(codes),only:new Set(only)};charKey=key;}
    // A character outside the small reference font: fetch the full one, once.
    if(!loaded.full&&!more&&characters.missing.some(c=>!LISTED.has(c)))more=loadFullReference().then(r=>{loaded={...loaded,...r};charKey='';artwork=null;rebuild();}).catch(e=>{more=null;note(`The other characters could not be loaded: ${message(e)}`);});
    return characters;
  }
  function rebuild(live=null){
    const p=getProject(),reuse=artwork&&artwork.project===p?artwork:null;if(!active||!p||!loaded)return;
    if(p.id!==comparedFor){comparedFor=p.id;compareOff();}
    try{
      const core=getCore();if(!core)throw Error('The font tools have not loaded. Run bin/build-wasm.sh.');
      if(core!==cacheCore){cache=new PreviewArtworkCache(core);cacheCore=core;artwork=null;}
      const start=performance.now();
      const next=buildLiveProject({...loaded,slots:getSlots(),project:p,cache,sourceBytes:getSourceBytes(),reuse,live:live||undefined,characters:charactersFor(p),engine:loaded.engine,only:text.value+' '+arranger.pair});
      const opened=openModel(loaded.engine,next.input);
      writer||=createNameWriter(loaded.manifest.entries.filter(e=>e.donorRole==='word').map(e=>e.id));
      model?.free();model=opened;built=next;artwork={project:p,...next.artwork};error.hidden=true;
      status.textContent=`Drawn directly from your project in ${Math.round(performance.now()-start)} ms. No font was compiled or installed.`;
      draw();onModel();if(!live){arranger.sync(liveSettings(p),p);showSet(p);showOld(p);showImported(p);}
    }catch(e){model?.free();model=null;fail(e);}
  }
  // While open, look once a frame for a change to the project. The editor does
  // not have to tell the preview anything. Settings keep the artwork already
  // read; any other change reads it again.
  let seen=[[],[]];
  const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
  function watch(){
    frame=0;if(!active)return;
    const p=getProject(),s=p?.settings||{};
    const now=[[p,p?.compounds,s.typography,...getRevision()],[s.liveFont,s.previewAdjustments,s.sharedComposition,s.sharedStructures,s.fontIdentity]];
    if(!same(now[0],seen[0])||!same(now[1],seen[1])){if(!same(now[0],seen[0]))artwork=null;seen=now;rebuild();}
    frame=requestAnimationFrame(watch);
  }
  async function open(){
    active=true;
    if(!loaded){
      status.textContent='Loading the live preview…';
      loading||=Promise.all([engine(),reference()]).then(([e,r])=>({engine:e,...r}));
      try{loaded=await loading;}catch(e){loading=null;if(active)fail(e);return;}
    }
    if(!active)return;
    seen=[[],[]];if(!frame)frame=requestAnimationFrame(watch);
  }
  /* Adjusting signs. A drag redraws from a draft; only the end of it is saved. */
  const signs=()=>built?.input.signs||[],slotOf=id=>{const name=signs().find(s=>s.id===id)?.names[0];return [...(built?.names||[])].find(([,v])=>v===name)?.[0];};
  const kernOf=(l,r)=>{const name=id=>signs().find(s=>s.id===id)?.names[0];return built?.input.layout.kerning.find(k=>k.left===name(l)&&k.right===name(r))?.value||0;};
  function draftOf(settings){draftSettings=settings;if(!redraw)redraw=requestAnimationFrame(()=>{redraw=0;if(draftSettings&&active)rebuild(draftSettings);});}
  const settle=()=>{draftSettings=null;seen[1]=[];};
  const arranger=setupArrange({mount:arrange,getModel:()=>model,getBuilt:()=>built,getSigns:signs,getKern:kernOf,onDraft:draftOf,onDraw,onSvg,onUndraw,onPair,
    onSave:next=>{settle();onSave(getProject(),next);},
    onKern:(l,r,value)=>{const a=slotOf(l),b=slotOf(r);settle();if(a==null||b==null){hint.textContent='The space around this sign cannot be changed.';return;}onKern(a,b,value);}});
  function markPicked(){const s=arranger.space;if(s)drawn.forEach((r,line)=>r.svg.querySelectorAll('path').forEach(p=>{const t=pickedSign(r.line,r.glyphs,model.names,Number(p.dataset.index));p.classList.toggle('picked',t?.kind==='space'&&t.left===s.left&&t.right===s.right);}));}
  let pull=null;
  /* The sign whose area holds the point, the smallest if they overlap. Signs
   * are mostly line drawings, so clicking only on ink would miss them. */
  function signAt(svg,e){
    const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());let best=null,area=Infinity;
    for(const p of svg.querySelectorAll('path[data-glyph^=w_],path[data-glyph^=u_],path[data-glyph^=h1_],path[data-glyph^=h2_]')){
      const b=p.getBBox(),m=p.transform.baseVal.consolidate().matrix,x=q.x-m.e,y=m.f-q.y,edge=30,size=b.width*b.height;
      if(size<area&&x>=b.x-edge&&x<=b.x+b.width+edge&&y>=b.y-edge&&y<=b.y+b.height+edge){best=p;area=size;}
    }
    return best;
  }
  out.addEventListener('pointerdown',e=>{
    const svg=e.target.closest?.('svg'),r=svg&&drawn.find(d=>d.svg===svg),p=r&&signAt(svg,e);if(!p||e.button)return;
    const t=pickedSign(r.line,r.glyphs,model.names,Number(p.dataset.index));if(!t)return;
    arranger.pickSpace(null);
    if(t.kind==='pair'){arranger.openPair(t.first,t.second,t.op);hint.textContent='The pair you clicked is open below.';}
    else if(t.kind==='space'&&slotOf(t.left)!=null&&slotOf(t.right)!=null){
      e.preventDefault();arranger.pickSpace(t);hint.textContent='Drag left or right to change the space before this sign.';
      const box=r.svg.getBoundingClientRect(),units=Number(r.svg.dataset.advance)/box.width;pull={x:e.clientX,units,start:kernOf(t.left,t.right),value:null,t,pointer:e.pointerId};out.setPointerCapture(e.pointerId);
    }else hint.textContent={long:'Compounds of three signs are placed by the font.',small:'This sign has a chosen size. Change the fraction in the text.'}[t.kind]||'To change the space before a sign, click one that follows another sign and a space, outside cartouches and long pi.';
    markPicked();
  });
  out.addEventListener('pointermove',e=>{
    if(!pull)return;const value=Math.max(-1200,Math.min(1200,pull.start+Math.round((e.clientX-pull.x)*pull.units/10)*10));if(value===(pull.value??pull.start))return;
    pull.value=value;hint.textContent=`Space ${value>0?'+':''}${value}`;
    const name=id=>signs().find(s=>s.id===id).names[0],l=name(pull.t.left),q=name(pull.t.right);
    draftOf({...liveSettings(getProject()),kern:{left:l,right:q,value}});
  });
  const release=()=>{if(!pull)return;const p=pull;pull=null;if(p.value!=null)onKernEnd(p);};
  const onKernEnd=p=>{settle();if(p.value!==p.start)onKern(slotOf(p.t.left),slotOf(p.t.right),p.value);};
  out.addEventListener('pointerup',release);out.addEventListener('pointercancel',release);
  /* The small font's characters. The large font always has them all. */
  const boxes={},moreChars=make('input',{type:'text',id:'liveMoreCharacters',size:40,spellcheck:false}),setCount=make('p',{className:'small muted',id:'liveCharacterCount'});
  sets.append(make('summary',{textContent:'Characters in the small font'}),make('p',{className:'small muted',textContent:'There are two sizes of font. Both have sitelen pona, ASCII and fractions. The small one also has the characters you choose here. The large one has every character in Fairfax and in your imported font. Inside double quotes, codes such as "&hearts;" work for any character the font has.'}));
  for(const [key,g] of Object.entries(GROUPS)){boxes[key]=make('input',{type:'checkbox',id:`liveGroup-${key}`,onchange:saveSet});sets.append(make('label',{className:'live-row'},boxes[key],`${g.label} (${g.codes.length})`));}
  /* What came with an imported font. Nothing is left out unless asked. */
  const mine=make('div',{id:'liveImported',hidden:true}),keep={importedCompounds:'Its ready-made compounds',importedOverlaps:'Its pairs made from two parts',importedSigns:'Its extra signs and their typed names'},keepBox={},keepText={},choices=make('details'),mineNote=make('p',{className:'small muted'});
  mine.append(make('strong',{textContent:'From the imported font'}));
  for(const [key,label] of Object.entries(keep)){
    keepBox[key]=make('input',{type:'checkbox',id:`live-${key}`,onchange(){const {[key]:_,...rest}=liveSettings(getProject());settle();onSave(getProject(),keepBox[key].checked?rest:{...rest,[key]:false});}});
    mine.append(make('label',{className:'live-row'},keepBox[key],keepText[key]=make('span',{textContent:label})));
  }
  const filledNote=make('p',{className:'small',id:'liveFilled',hidden:true});mine.append(filledNote,mineNote,choices);sets.prepend(mine);
  function showImported(p){
    const s=built.kept.summary,live=liveSettings(p);mine.hidden=!s;if(!s)return;
    keepBox.importedCompounds.checked=live.importedCompounds!==false;keepBox.importedOverlaps.checked=live.importedOverlaps!==false;keepBox.importedOverlaps.disabled=live.importedCompounds===false;keepBox.importedOverlaps.parentElement.hidden=!s.overlaps;keepBox.importedSigns.checked=live.importedSigns!==false;
    keepText.importedCompounds.textContent=` ${keep.importedCompounds} (${n(s.allCompounds)} spellings)`;keepText.importedSigns.textContent=` ${keep.importedSigns} (${n(s.allSigns)} signs, ${n(s.allNames)} names, 10 glyph IDs a sign)`;
    keepText.importedOverlaps.textContent=` ${keep.importedOverlaps} (${n(s.overlaps)}). Untick to use the “-” and “+” settings for them`;
    filledNote.hidden=!built.filled||!(built.filled.signs.length+built.filled.characters.length+built.turns.length);if(!filledNote.hidden)filledNote.textContent=[built.filled.signs.length?`Signs that the imported font does not have, shown with Fairfax’s drawings: ${built.filled.signs.join(', ')}.`:'',built.filled.characters.length?`Letters, digits and punctuation from Fairfax: ${built.filled.characters.join(' ')}`:'',built.turns.length?`Made by turning its own ni: ${built.turns.join(', ')}.`:'','Draw any of them under Draw glyph to replace it.'].filter(Boolean).join(' ');
    mineNote.textContent=[built.widened.length?`${built.widened.join(', ')} had no width in the imported font, so ${built.widened.length===1?'it takes':'they take'} the width of the drawing.`:'','Its compounds stay as they are until you change something. Changing a setting for every “-” or “+”, or for every “jan&…”, replaces its pairs made from two parts there. A compound drawn as one piece changes only if you place or draw that pair yourself.',s.replaced?`${s.replaced} replaced by your own.`:'',s.redrawn?`${n(s.redrawn)} use a sign that you have redrawn, and still show the font’s own drawing.`:'',s.kerning?`${n(s.kerning)} kerning pairs kept.`:''].filter(Boolean).join(' ');
    choices.hidden=!s.optional.length;choices.replaceChildren(make('summary',{textContent:`Optional drawings (${s.optional.length})`}),make('p',{className:'small muted',textContent:'Off until a web page or program asks for them, for example font-feature-settings: "cv81" 2 for the second choice.'}),make('ul',{className:'small'},...s.optional.map(o=>make('li',{textContent:`${o.tag}: ${[o.label,...o.options.map((t,i)=>`${i+1} ${t}`)].filter(Boolean).join(', ')||'no name in the font'}`}))));
  }
  moreChars.onchange=saveSet;sets.append(make('label',{className:'live-row'},'Also include ',moreChars),setCount);
  function saveSet(){const next={...liveSettings(getProject()),characters:{groups:Object.keys(GROUPS).filter(k=>boxes[k].checked),more:moreChars.value}};settle();onSave(getProject(),next);}
  function showSet(p){const s=characterSettings(p);for(const k in boxes)boxes[k].checked=s.groups.includes(k);if(document.activeElement!==moreChars)moreChars.value=s.more;}
  resetText.disabled=text.value===SAMPLE;
  resetText.addEventListener('click',()=>{text.focus();text.select();if(!document.execCommand?.('insertText',false,SAMPLE)||text.value!==SAMPLE){text.value=SAMPLE;text.dispatchEvent(new Event('input',{bubbles:true}));}text.setSelectionRange(0,0);text.scrollTop=0;});
  text.addEventListener('input',()=>{resetText.disabled=text.value===SAMPLE;rememberText(text.value);});
  text.addEventListener('input',()=>{if(active&&loaded&&built&&(built.kept.rules||!covered(neededCodes(text.value,loaded.named))))rebuild();else draw();});size.addEventListener('input',draw);
  names.addEventListener('change',()=>{again.disabled=!names.checked;draw();});
  again.addEventListener('click',()=>{writer?.again();draw();});
  compare.addEventListener('change',()=>{realBox.hidden=!compare.checked;draw();});
  // Never saved. A browser can bring a page back as it was left, so untick it then too.
  function compareOff(){compare.checked=false;realBox.hidden=true;real.replaceChildren();}
  addEventListener('pageshow',e=>{if(e.persisted)compareOff();});
  setupTabs();
  return {converter,open,close(){active=false;if(frame)cancelAnimationFrame(frame);frame=0;},get model(){return model;},
    /* The line heights and thickness in use, and which ends are not standard. */
    linesOf:p=>built&&artwork?.project===p?built.input.layout:null,
    ownEnds:p=>!built?.drawings||!model||artwork?.project!==p?null:Object.fromEntries(['cartoucheStart','cartoucheEnd','longPiStart'].map(k=>{const d=built.drawings[k];return [k,{has:d.source!=='none',mine:d.source==='edited',used:model.ends.find(e=>e.end===k)?.shape==='fitted'}];})),
    setStandard:(keys,on)=>arranger.setStandard(keys,on),clearLine:()=>arranger.clearLine(),get budget(){return model?.budget||null;},get later(){return built?.later||[];}};
}
