/* Dev.5: shared geometry-only preview. No compile_project, font installation,
 * arbitrary input parsing, or legacy layout simulation takes place here. */
import {compilerCatalogue,ligatureDrawList,structuralDrawList,variantPath,sharedLigatureSettings,resolveSharedLigature} from './shared-compiler.js';
import {fontGlyphsForCompilation} from './glyph-layers.js?v=0.3.43.0';
import {validTokiPonaCustomName} from './toki-pona-name.js';
export const SCALE_LABELS=['⅛','¼','⅓','⅜','½','⅝','⅔','¾','⅞','1'];
const defaults={ '-':{mode:'stack',firstScale:4,secondScale:4,automatic:false,x:0,y:0,gap:20,minimumClearance:0,customAdvance:null}, '+':{mode:'nest',firstScale:9,secondScale:9,automatic:true,x:0,y:0,gap:0,minimumClearance:20,customAdvance:null}, '&':{mode:'nest',firstScale:9,secondScale:9,automatic:true,x:0,y:0,gap:0,minimumClearance:20,customAdvance:null}};
const own=(o,k)=>Object.hasOwn(o,k);
const int=(x,l,h,d)=>Number.isInteger(x)&&x>=l&&x<=h?x:d;
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
export const pairKey=(a,o,b)=>JSON.stringify([a,o,b]);
export const templateKey=(a,o)=>JSON.stringify([a,o]);
export function cleanSettings(value,op){
  const d=defaults[op];if(!d)throw Error('Unknown ligature operator');const v=obj(value);
  const mode=op==='-'?'stack':op==='+'?'nest':['stack','nest','custom'].includes(v.mode)?v.mode:d.mode;
  return {mode,firstScale:int(v.firstScale,0,9,d.firstScale),secondScale:int(v.secondScale,0,9,d.secondScale),automatic:mode==='nest'&&(typeof v.automatic==='boolean'?v.automatic:d.automatic),x:int(v.x,-1200,1200,d.x),y:int(v.y,-1200,1200,d.y),gap:int(v.gap,-1200,1200,d.gap),minimumClearance:int(v.minimumClearance,0,1200,d.minimumClearance),customAdvance:mode==='custom'?int(v.customAdvance,1,32766,null):null};
}
export function compositionSettings(input){
  if(input!=null&&input.version!==1)throw Error('Unsupported shared composition settings version');
  const v=obj(input),global=Object.fromEntries(Object.keys(defaults).map(op=>[op,cleanSettings(v.global?.[op],op)]));
  const read=(records,n)=>{const out=Object.create(null);const rows=Object.entries(obj(records));if(rows.length>20500)throw Error('Too many saved ligature settings');for(const [key,value] of rows){let k;try{k=JSON.parse(key);}catch{throw Error('Invalid ligature settings key');}if(!Array.isArray(k)||k.length!==n||!own(defaults,k[1])||!k.filter((_,i)=>i!==1).every(s=>typeof s==='string'&&s.length>0&&s.length<=96))throw Error('Invalid ligature settings key');out[JSON.stringify(k)]=cleanSettings(value,k[1]);}return out;};
  return {version:1,global,templates:read(v.templates,2),overrides:read(v.overrides,3)};
}
export function effectiveSettings(state,first,operator,second){const r=sharedLigatureSettings({first,second,operator,...state});return {...r,settings:cleanSettings(r.settings,operator)};}
export function updateCompositionSettings(input,{scope,first,operator,second,settings,remove=false}){
  const next=compositionSettings(input);const v=cleanSettings(settings,operator);
  if(scope==='global')next.global[operator]=remove?cleanSettings(null,operator):v;
  else if(scope==='template'){const key=templateKey(first,operator);if(remove)delete next.templates[key];else next.templates[key]=v;}
  else if(scope==='override'){const key=pairKey(first,operator,second);if(remove)delete next.overrides[key];else next.overrides[key]=v;}
  else throw Error('Unknown settings scope');return next;
}
const json=(core,name,arg)=>{if(typeof core?.[name]!=='function')throw Error('Rebuild WASM for the shared preview');return JSON.parse(core[name](JSON.stringify(arg)));};
export function previewEntries(manifest,slots,project){
  compilerCatalogue(manifest);const entries=manifest.entries.filter(e=>e.donorRole==='word').map(e=>({...e}));
  const names=new Set(entries.map(e=>e.id));
  for(const slot of slots.filter(s=>s.customSlot)){
    const g=project.glyphs?.[slot.index],id=g?.word;if(!g?.modified||!g.path||!validTokiPonaCustomName(id)||names.has(id))continue;
    entries.push({id,legacySlot:slot.index,policy:'proportional',codepoints:[slot.codepoint],donorRole:'user'});names.add(id);
  }
  return entries;
}
/* Some fonts have a blank or zero-width stand-in where a character is not
 * drawn, as SP Font Maker does for digits. That is not a drawing to keep. */
const FRACTION=cp=>(cp>=0xBC&&cp<=0xBE)||(cp>=0x2150&&cp<=0x215E);
/* A drawing whose points all lie in one place or on one line shows nothing. */
const inked=a=>a.contours.some(c=>{const x=c.map(p=>p[0]),y=c.map(p=>p[1]);return Math.max(...x)>Math.min(...x)&&Math.max(...y)>Math.min(...y);});
export const standIn=(cp,a)=>cp===32?!(a.advance>0):(cp>32&&cp<127)||FRACTION(cp)?!inked(a)||!(a.advance>0):cp>=0xA0&&!inked(a)&&!(cp===0xA0||cp===0x3000||(cp>=0x2000&&cp<=0x200F));
/* te and to have two codes: their own, and the corner bracket. Their own is
 * the better drawing. Before 2026 fonts had them where the tally mark is now
 * (U+F199E) and one after it; a tally mark hangs below the line, te does not. */
const OWN={0x300C:[0xF19B4,0x300C,0xF199E],0x300D:[0xF19B5,0x300D,0xF199F]};
/* Wide tally marks need more room between them than Fairfax's narrow ones, or
 * two of them look like one. Twice their width, as in Fairfax. */
export function tallyRoom(core,bytes){
  try{const cmap=new Set(core.font_cmap_codepoints(bytes)),c=0xF199E;if(!cmap.has(c))return null;
    const [a]=JSON.parse(core.shared_extract_donor(bytes,JSON.stringify([{id:'t',sourceCodepoint:c,codepoints:[],policy:'fixed'}]))),p=a.contours.flat();if(!p.length)return null;
    const [x,y]=[0,1].map(i=>p.map(q=>q[i]));if(a.contours.length!==1||Math.max(...y)>150)return null;const room=Math.round((Math.max(...x)-Math.min(...x))*2/5)*5;return room>160&&room<=400?room:null;}catch{return null;}
}
// Memoize actual donor outlines for the lifetime of the loaded font bytes.
// A slider never reads, parses or rebuilds any font binary.
export class PreviewArtworkCache{
  constructor(core){this.core=core;this.sources=new WeakMap();}
  extract(bytes,entries){
    if(!bytes?.length||!entries.length)return new Map();let cache=this.sources.get(bytes);
    if(!cache){cache={cmap:new Set(this.core.font_cmap_codepoints(bytes)),art:new Map(),oldQuotes:false};this.sources.set(bytes,cache);
      if(cache.cmap.has(0xF199E)&&cache.cmap.has(0xF199F)&&!cache.cmap.has(0xF19B4)){const [a]=JSON.parse(this.core.shared_extract_donor(bytes,JSON.stringify([{id:'q',sourceCodepoint:0xF199E,codepoints:[],policy:'fixed'}])));cache.oldQuotes=Math.max(-9999,...a.contours.flat().map(p=>p[1]))>300;}}
    const code=e=>{const c=e.codepoints[0];if(c===0xF199E)return cache.oldQuotes?null:cache.cmap.has(c)?c:null;return (e.id.startsWith('u-')||e.exact||!OWN[c]?[c]:cache.oldQuotes?OWN[c]:OWN[c].slice(0,2)).find(x=>cache.cmap.has(x))??null;};
    const present=entries.filter(e=>code(e)!=null);
    const key=e=>JSON.stringify([e.id,e.codepoints,e.policy]);
    const missing=present.filter(e=>!cache.art.has(key(e)));
    if(missing.length){const request=missing.map(e=>({id:e.id,sourceCodepoint:code(e),codepoints:e.codepoints,policy:e.policy}));const read=list=>JSON.parse(this.core.shared_extract_donor(bytes,JSON.stringify(list)));let result;
      // One drawing that is broken or far too large must not cost the others.
      try{result=read(request);}catch{const one=r=>{try{return read([r])[0];}catch{return null;}};result=request.map(r=>one(r)||{id:r.id,codepoints:r.codepoints,policy:r.policy,advance:0,contours:[]});}
      if(result.length!==request.length)throw Error('Incomplete artwork extraction');result.forEach((a,i)=>{if(a.id!==missing[i].id)throw Error('Artwork identity mismatch');cache.art.set(key(missing[i]),a);});}
    return new Map(present.map(e=>[e.id,cache.art.get(key(e))]));
  }
  pool(entries,{project,sourceBytes,fairfaxBytes}){
    const glyphs=fontGlyphsForCompilation(project.glyphs||{}),metrics=project.settings?.typography?.glyphs||{};
    const selected=[...new Map(entries.map(e=>[e.id,e])).values()];
    const imported=this.extract(sourceBytes,selected.filter(e=>e.donorRole!=='user'));
    for(const e of selected)if(imported.has(e.id)&&e.donorRole!=='structure'&&standIn(e.codepoints[0],imported.get(e.id)))imported.delete(e.id);
    // An encoded structural control can be empty in fonts whose visible
    // artwork is selected by GSUB. It is not a usable outline. Missing direct
    // artwork may use the named reference; incompatible *visible* artwork
    // is never silently replaced after attachment validation fails.
    const emptyControls=new Set();for(const e of selected)if(e.donorRole==='structure'&&imported.has(e.id)&&!imported.get(e.id).contours.length){imported.delete(e.id);emptyControls.add(e.id);}
    const fallback=this.extract(fairfaxBytes,selected.filter(e=>!imported.has(e.id)&&e.donorRole!=='user'));
    const provenance={};const artwork=selected.map(e=>{
      const g=e.legacySlot==null?null:glyphs[e.legacySlot],m=e.legacySlot==null?{}:metrics[e.legacySlot]||{};const donor=imported.get(e.id)||fallback.get(e.id);
      if(!g?.modified&&!donor)throw Error(`Missing artwork for ${e.id}`);
      const base=donor||{id:e.id,codepoints:e.codepoints,policy:e.policy,advance:1200,contours:[]};
      provenance[e.id]=g?.modified?'edited':imported.has(e.id)?'imported':emptyControls.has(e.id)?'Fairfax reference (encoded source control has no ink)':'Fairfax reference';
      if(g?.modified||m.advance!=null||m.leftBearing!=null)return json(this.core,'shared_prepare_artwork',{artwork:base,path:g?.modified?String(g.path||''):null,shiftX:g?.editorShift?.x||0,shiftY:g?.editorShift?.y||0,advance:m.advance??null,leftBearing:m.leftBearing??null});
      return base;
    });
    return {pool:json(this.core,'shared_plan_pool',artwork),provenance};
  }
}
export function planPair(core,pool,first,operator,second,settings,stackSettings){
  const v=(id,i)=>pool.variants.find(v=>v.id===id&&v.scaleIndex===i);
  const a=id=>pool.artwork.find(a=>a.id===id);const s=cleanSettings(settings,operator);
  const request={first:a(first),second:a(second),firstVariant:v(first,s.firstScale),secondVariants:pool.variants.filter(v=>v.id===second),mode:s.mode,secondScaleIndex:s.secondScale,automatic:s.automatic,x:s.x,y:s.y,gap:s.gap,minimumClearance:s.minimumClearance,customAdvance:s.customAdvance};
  const stack=cleanSettings(stackSettings,'-');const fallback={firstVariant:v(first,stack.firstScale),secondScaleIndex:stack.secondScale,x:stack.x,y:stack.y,gap:stack.gap,minimumClearance:stack.minimumClearance};
  const plan=resolveSharedLigature(core,request,{operator,stackFallback:fallback});
  if(plan.fallback==='separate'){
    // Resolve the uncomposed output as ordinary base glyphs; do not draw the
    // rejected candidate as if it were the successful fallback.
    const parts=[v(first,9),v(second,9)].map(g=>({gid:g.gid,x:0,y:0,advance:g.advance,inkBounds:g.bounds}));
    return {plan:{...plan,parts,width:parts.reduce((n,p)=>n+p.advance,0)},cells:parts.map(p=>({parts:[p],tallyCount:0}))};
  }
  return {plan,cells:[{parts:plan.parts,tallyCount:0}]};
}
// Frozen reference proof used by earlier acceptance tests only. The live
// workspace uses the designer-aware shared-structures module instead.
export function referenceStructures(core,pool,cells){
  const a=id=>pool.artwork.find(x=>x.id===id);const bands=[[-290,-210],[810,890]];
  const cap=(artwork,x,sourceBands)=>({artwork,sourceJoinX:x,sourceBands,targetAdvance:artwork.advance});
  return ['cartouche','long-pi'].map(kind=>{
    const cart=kind==='cartouche',start=a(`${kind}-start`),end=cart?a('cartouche-end'):null,b=cart?bands:bands.slice(0,1);
    const plan=json(core,'shared_plan_structure',{kind,extension:a(`${kind}-extension`),extensionSpan:[-1000,-100],overlap:20,start:cap(start,start.advance,b),end:end?cap(end,0,b):null,tally:null,cells});
    return {kind,plan,list:structuralDrawList(pool,plan)};
  });
}
export function ordinaryList(pool,plan){return ligatureDrawList(pool,plan);}
// Reuse the canonical quadratic path consumer. SVG is only a drawing target;
// it does not decide scale, fit, rail width, offsets or advance.
export function svgDrawData(list){
  let l=0,r=list.advance,b=0,t=0;const items=list.items.map(({artwork,variant,x,y,role})=>{
    const commands=[];const ctx={moveTo:(a,b)=>commands.push(`M${a} ${b}`),lineTo:(a,b)=>commands.push(`L${a} ${b}`),quadraticCurveTo:(a,b,c,d)=>commands.push(`Q${a} ${b} ${c} ${d}`),closePath:()=>commands.push('Z')};
    variantPath(ctx,artwork,variant);
    for(const [a,c] of artwork.contours.flat()){const xx=x+a*variant.xScaleQ14/16384,yy=y+c*variant.yScaleQ14/16384;l=Math.min(l,xx);r=Math.max(r,xx);b=Math.min(b,yy);t=Math.max(t,yy);}
    return {id:artwork.id,gid:variant.gid,x,y,role,path:commands.join(' ')};
  });
  const margin=80;return {advance:list.advance,items,viewBox:[l-margin,-t-margin,Math.max(1,r-l)+margin*2,Math.max(1,t-b)+margin*2]};
}
export function renderResolvedSvg(svg,list){
  const data=svgDrawData(list);const ns='http://www.w3.org/2000/svg';const group=svg.ownerDocument.createElementNS(ns,'g');group.setAttribute('transform','scale(1 -1)');group.setAttribute('fill','currentColor');group.setAttribute('fill-rule','nonzero');
  for(const item of data.items){const p=svg.ownerDocument.createElementNS(ns,'path');p.setAttribute('d',item.path);p.setAttribute('transform',`translate(${item.x} ${item.y})`);p.setAttribute('data-artwork',item.id);p.setAttribute('data-role',item.role);group.appendChild(p);}
  svg.setAttribute('viewBox',data.viewBox.join(' '));svg.setAttribute('data-advance',String(data.advance));svg.replaceChildren(group);return data;
}
