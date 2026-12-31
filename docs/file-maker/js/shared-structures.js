/* Dev.6. Persisted structure recipe, shared by direct preview and future
 * compiler. Geometry (including measured joins) is resolved by Rust/WASM.
 * Nothing in this module compiles fonts or modifies the designer's outlines. */
import {structuralDrawList} from './shared-compiler.js';
export const STRUCTURE_KINDS=['cartouche','long-pi'];
const range=(v,lo,hi,label)=>{if(!Number.isInteger(v)||v<lo||v>hi)throw Error(`${label}: expected an integer from ${lo} to ${hi}`);return v;};
const optional=(v,lo,hi,label)=>v==null?null:range(v,lo,hi,label);
const pair=(v,label)=>{if(!Array.isArray(v)||v.length!==2)throw Error(`${label}: expected two coordinates`);const out=v.map(x=>range(x,-32766,32766,label));if(out[1]-out[0]<2)throw Error(`${label}: upper coordinate must exceed lower by at least 2 units`);return out;};
export function cleanStructure(v={},kind){
  if(!STRUCTURE_KINDS.includes(kind))throw Error('Unknown structure kind');v=v??{};const cart=kind==='cartouche';
  let bands=null;if(v.bands!=null){if(!Array.isArray(v.bands)||v.bands.length!==(cart?2:1))throw Error('Wrong number of rail bands');bands=v.bands.map(b=>pair(b,'Rail band'));if(cart&&bands[0][1]>=bands[1][0])throw Error('Upper and lower rail bands must not overlap');}
  return {startJoinX:optional(v.startJoinX,-32766,32766,'Start join X'),endJoinX:cart?optional(v.endJoinX,-32766,32766,'End join X'):null,startAdvance:optional(v.startAdvance,0,32766,'Start advance'),endAdvance:cart?optional(v.endAdvance,0,32766,'End advance'):null,extensionSpan:v.extensionSpan==null?null:pair(v.extensionSpan,'Extension span'),bands,overlap:range(v.overlap??20,1,64,'Join overlap'),repeat:range(v.repeat??1,1,4,'Example cells'),tallyCount:cart?range(v.tallyCount??0,0,8,'Example tally count'):0,tallyPitch:range(v.tallyPitch??160,1,1200,'Tally pitch'),tallyY:range(v.tallyY??0,-32766,32766,'Tally Y')};
}
export function structureSettings(input){
  if(input!=null&&input.version!==1)throw Error('Unsupported structure settings version');
  return {version:1,cartouche:cleanStructure(input?.cartouche,'cartouche'),'long-pi':cleanStructure(input?.['long-pi'],'long-pi')};
}
const json=(core,name,arg)=>{if(typeof core?.[name]!=='function')throw Error('Rebuild WASM for structural attachment inspection');return JSON.parse(core[name](JSON.stringify(arg)));};
// The artwork objects in the resolved pool are immutable snapshots. Reuse
// successful inspection results during rapid positioning/scale edits. Bound
// each cache so long manual editing sessions cannot accumulate stale slices.
const inspections=new WeakMap();
export function inspectAttachment(core,kind,role,artwork,settings){
  if(!artwork)throw Error(`Missing ${kind} ${role} artwork`);
  let cache=inspections.get(artwork);if(!cache||cache.core!==core){cache={core,values:new Map()};inspections.set(artwork,cache);}
  const joinX=role==='start'?settings.startJoinX:role==='end'?settings.endJoinX:null,extensionSpan=role==='extension'?settings.extensionSpan:null,key=JSON.stringify([kind,role,joinX??null,extensionSpan??null]);
  if(!cache.values.has(key)){const measured=json(core,'shared_inspect_structure',{kind,role,artwork,joinX,extensionSpan});if(cache.values.size>=32)cache.values.clear();cache.values.set(key,measured);}
  return structuredClone(cache.values.get(key));
}
// Manual rail bands are an explicit designer choice. They are not a fallback
// when imported or edited cap ink fails validation. Rectangles are simply the
// straight extension artwork; the Rust planner still verifies their bands.
export function manualExtension(kind,bands){return {id:`${kind}-extension`,policy:'fixed',codepoints:[],advance:0,contours:bands.map(([b,t])=>[[0,b,true],[0,t,true],[1200,t,true],[1200,b,true]])};}
export function structureRequest(core,pool,kind,settings,cells,{example=false}={}){
  const s=cleanStructure(settings,kind),cart=kind==='cartouche';const a=id=>{const out=pool.artwork.find(x=>x.id===id);if(!out)throw Error(`Missing ${id} artwork`);return out;};
  const extension=s.bands?manualExtension(kind,s.bands):a(`${kind}-extension`);
  const ext=inspectAttachment(core,kind,'extension',extension,s.bands?{...s,extensionSpan:[100,1100]}:s);
  const cap=role=>{const artwork=a(`${kind}-${role}`);const measured=inspectAttachment(core,kind,role,artwork,s);return {artwork,sourceJoinX:measured.joinX,sourceBands:measured.bands,targetAdvance:(role==='start'?s.startAdvance:s.endAdvance)??artwork.advance};};
  const start=cap('start'),end=cart?cap('end'):null;
  const prepared=example?Array.from({length:s.repeat},()=>cells.map(c=>({...c,tallyCount:cart?s.tallyCount:0}))).flat():cells;
  let tally=null;if(cart&&prepared.some(c=>c.tallyCount>0)){
    const art=a('tally'),v=pool.variants.find(v=>v.id===art.id&&v.scaleIndex===9);if(!art.contours.length||!v)throw Error('Missing tally artwork');tally={gid:v.gid,inkBounds:v.bounds,pitch:s.tallyPitch,yOffset:s.tallyY};
  }
  return {kind,extension,extensionSpan:ext.extensionSpan,overlap:s.overlap,start,end,tally,cells:prepared};
}
export function resolveStructure(core,pool,kind,settings,cells,options){
  const request=structureRequest(core,pool,kind,settings,cells,options);const plan=json(core,'shared_plan_structure',request);return {kind,request,plan,list:structuralDrawList(pool,plan)};
}
