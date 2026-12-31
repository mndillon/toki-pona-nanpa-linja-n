/* Experimental next-generation compiler adapter. The live editor and the
 * legacy export pipeline are intentionally not switched to this module yet.
 * The WASM engine resolves the geometry; JS only selects donors and draws. */
import {validTokiPonaCustomName} from './toki-pona-name.js';
const APPROVED_DONORS=new Set(["nasin-mixed","fairfax","liberation"]);
export function compilerCatalogue(manifest){
  if(manifest?.schemaVersion!==1||manifest.unitsPerEm!==1200||manifest.stackingOrder!=='first-bottom-second-top'||!Array.isArray(manifest.entries))throw Error('Unsupported shared compiler catalogue');
  if(!manifest.donorPrecedence||!Object.values(manifest.donorPrecedence).every(list=>Array.isArray(list)&&list.every(id=>APPROVED_DONORS.has(id))))throw Error("Only later Mixed V6, Fairfax and Liberation Sans are artwork donors; older nasin nanpa is reference-only");
  const ids=new Set(),cps=new Set();
  for(const entry of manifest.entries){
    if(!entry.id||ids.has(entry.id)||!['proportional','horizontal','fixed'].includes(entry.policy)||!Array.isArray(entry.codepoints)||!entry.codepoints.length)throw Error('Invalid shared compiler catalogue entry');
    ids.add(entry.id);
    for(const cp of entry.codepoints){if(!Number.isInteger(cp)||cp<=0||cp>0x10ffff||cp>=0xd800&&cp<=0xdfff||cps.has(cp))throw Error('Duplicate or invalid Unicode assignment');cps.add(cp);}
  }
  return manifest;
}
// Prefer edited artwork. The caller supplies normalized quadratic contours
// in 1200 UPM (no mutation of editor coordinates or saved project schema).
// Donors are normalized TrueType byte arrays with an explicit cmap. Native
// CFF input must first pass normalizeImportedFont() in the existing importer.
export function resolveArtworkSources(manifest,{userArtwork={},donors={},literalCodepoints=[],customWords=[]}={}){
  compilerCatalogue(manifest);
  const requests=new Map(),resolved=new Map(),provenance=Object.create(null);
  const entries=[...manifest.entries];const known=new Set(entries.flatMap(e=>e.codepoints));
  const customRange=manifest.customWordRange;
  for(const word of customWords){
    if(!word||!validTokiPonaCustomName(word.id)||!Number.isInteger(word.codepoint)||word.codepoint<customRange[0]||word.codepoint>customRange[1]||known.has(word.codepoint)||entries.some(e=>e.id===word.id)||!Object.hasOwn(userArtwork,word.id))throw Error("Custom word must have unique user artwork and a reserved custom codepoint");
    entries.push({id:word.id,codepoints:[word.codepoint],policy:"proportional",donorRole:"user"});known.add(word.codepoint);
  }
  for(const cp of new Set(literalCodepoints)){
    if(!Number.isInteger(cp)||cp<=0||cp>0x10ffff||(cp>=0xd800&&cp<=0xdfff))throw Error('Invalid requested literal codepoint');
    if(!known.has(cp)&&cp>=0xf1900&&cp<=0xf19ff)throw Error("Additional sitelen pona characters need explicit catalogue mappings, not literal fallback");
    if(!known.has(cp)){entries.push({id:`literal-${cp.toString(16)}`,codepoints:[cp],policy:'fixed',donorRole:'literal'});known.add(cp);}
  }
  for(const entry of entries){
    const {id,codepoints,policy,donorRole}=entry;
    if(Object.hasOwn(userArtwork,id)){
      const a=userArtwork[id];if(!a||!Array.isArray(a.contours)||!Number.isInteger(a.advance))throw Error(`Invalid user artwork: ${id}`);
      resolved.set(id,{id,codepoints,policy,advance:a.advance,contours:a.contours});provenance[id]='user';continue;
    }
    if(donorRole==='space'){
      resolved.set(id,{id,codepoints,policy,advance:manifest.spaceAdvance,contours:[]});provenance[id]='generated-space';continue;
    }
    const candidates=manifest.donorPrecedence[donorRole]||[];
    let chosen=null;
    for(const donorId of candidates){
      const d=donors[donorId];if(!d)continue;
      // Explicit alias map for non-identical donor encodings; never copy an
      // unrelated PUA entry because it happens to use the target codepoint.
      const sourceCodepoint=d.aliases?.[id]??codepoints[0];
      if(!d.cmap.has(sourceCodepoint))continue;
      chosen={donorId,sourceCodepoint};break;
    }
    if(!chosen)throw Error(`No artwork for ${id} (U+${codepoints[0].toString(16).toUpperCase()})`);
    if(!requests.has(chosen.donorId))requests.set(chosen.donorId,[]);
    requests.get(chosen.donorId).push({id,sourceCodepoint:chosen.sourceCodepoint,codepoints,policy});provenance[id]=chosen.donorId;
  }
  return {entries,requests,resolved,provenance};
}
export function compileArtworkPool(manifest,options,core){
  const donors=Object.fromEntries(Object.entries(options.donors||{}).filter(([id])=>APPROVED_DONORS.has(id)).map(([id,d])=>[id,{...d,cmap:new Set(core.font_cmap_codepoints(d.bytes))}]));
  const {entries,requests,resolved,provenance}=resolveArtworkSources(manifest,{...options,donors});
  for(const [id,request] of requests){
    const results=JSON.parse(core.shared_extract_donor(donors[id].bytes,JSON.stringify(request)));
    if(!Array.isArray(results)||results.length!==request.length)throw Error(`Donor extraction incomplete: ${id}`);
    for(let i=0;i<results.length;i++){
      if(results[i].id!==request[i].id)throw Error('Donor extraction identity mismatch');resolved.set(results[i].id,results[i]);
    }
  }
  const artwork=entries.map(e=>resolved.get(e.id));
  const plan=JSON.parse(core.shared_plan_pool(JSON.stringify(artwork)));
  return {artwork,plan,provenance};
}
// Draw TrueType quadratic contours from the *resolved* variant transform.
// This helper does not resolve layout, scale choice, or collision geometry.
export function variantPath(ctx,artwork,variant){
  const sx=variant.xScaleQ14/16384,sy=variant.yScaleQ14/16384;
  const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2,true];
  const transform=p=>[p[0]*sx,p[1]*sy,p[2]];
  for(const raw of artwork.contours){
    if(raw.length<2)continue;
    const points=raw.map(transform),n=points.length;
    const start=points[0][2]?points[0]:points[n-1][2]?points[n-1]:mid(points[n-1],points[0]);
    ctx.moveTo(start[0],start[1]);
    let i=points[0][2]?1:0;const end=points[0][2]?n:points[n-1][2]?n-1:n;
    while(i<end){const a=points[i];if(a[2]){ctx.lineTo(a[0],a[1]);i++;}else{const b=i+1<end?points[i+1]:start;if(b[2]){ctx.quadraticCurveTo(a[0],a[1],b[0],b[1]);i+=2;}else{const m=mid(a,b);ctx.quadraticCurveTo(a[0],a[1],m[0],m[1]);i++;}}}
    ctx.closePath();
  }
}

// Dev.3 direct geometry consumer. It deliberately does not choose scales,
// derive widths, position tallies, or stretch rails; all those decisions
// are supplied by shared_plan_structure in WASM. The legacy UI does not
// call this yet. Coordinates are y-up; caller owns the viewport transform.
export function structuralDrawList(pool,structure){
  const art=new Map(pool.artwork.map(a=>[a.id,a]));
  const variants=new Map(pool.variants.map(v=>[v.gid,v]));
  const rails=new Map(structure.railArtwork.map(a=>[a.id,a]));
  const fixed={xScaleQ14:16384,yScaleQ14:16384};
  const items=[];
  const add=(artwork,variant,x,y,role)=>items.push({artwork,variant,x,y,role});
  let x=0;
  add(structure.start.artwork,fixed,x,0,'start');x+=structure.start.artwork.advance;
  for(const cell of structure.cells){
    const origin=x;
    for(const part of cell.content){
      const v=variants.get(part.gid),a=v&&art.get(v.id);
      if(!a)throw Error(`Missing shared content GID ${part.gid}`);
      add(a,v,origin+part.x,part.y,'content');
    }
    let advance=0;
    for(const rail of cell.rails){
      const a=rails.get(rail.id);
      if(!a||rail.x!==advance||rail.advance!==a.advance)throw Error('Invalid resolved rail sequence');
      add(a,fixed,origin+rail.x,0,'rail');advance+=rail.advance;
    }
    if(advance!==cell.width)throw Error('Resolved rail advance differs from cell width');
    for(const mark of cell.tallies){
      const v=variants.get(mark.gid),a=v&&art.get(v.id);
      if(!a||mark.advance!==0)throw Error('Invalid resolved tally');
      add(a,v,origin+mark.x,mark.y,'tally');
    }
    x+=cell.width;
  }
  if(structure.end){add(structure.end.artwork,fixed,x,0,'end');x+=structure.end.artwork.advance;}
  return {advance:x,items};
}
export function drawStructuralPlan(ctx,pool,structure){
  const list=structuralDrawList(pool,structure);
  for(const {artwork,variant,x,y} of list.items){
    ctx.save();ctx.translate(x,y);ctx.beginPath();variantPath(ctx,artwork,variant);ctx.fill('nonzero');ctx.restore();
  }
  return list.advance;
}

// Dev.4: direct ordinary-text draw consumer. The geometry is already
// resolved by shared_plan_ligature; the renderer never changes scale,
// positioning, advance or the selected component sequence.
export function ligatureDrawList(pool,plan){
  const art=new Map(pool.artwork.map(a=>[a.id,a])),variants=new Map(pool.variants.map(v=>[v.gid,v]));
  const items=[];let pen=0;
  for(const p of plan.parts){const v=variants.get(p.gid),a=v&&art.get(v.id);if(!a)throw Error(`Missing shared ligature GID ${p.gid}`);items.push({artwork:a,variant:v,x:pen+p.x,y:p.y,role:'content'});pen+=p.advance;}
  if(pen!==plan.width)throw Error('Resolved ligature advance mismatch');return {advance:pen,items};
}
export function drawLigaturePlan(ctx,pool,plan){const list=ligatureDrawList(pool,plan);for(const {artwork,variant,x,y} of list.items){ctx.save();ctx.translate(x,y);ctx.beginPath();variantPath(ctx,artwork,variant);ctx.fill('nonzero');ctx.restore();}return list.advance;}
// Composition policy only. The actual geometry is resolved in WASM.
// Keys are canonical artwork IDs (not editable catalogue positions).
// Imported layouts are eligible only after they have been expressed in
// the shared scale pool; the legacy path retains other imported artwork.
export function sharedLigatureSettings({first,second,operator,global={},templates={},overrides={},imported={}}){
  if(!['-','+','&'].includes(operator))throw Error('Unknown ligature operator');
  const key=JSON.stringify([first,operator,second]),group=JSON.stringify([first,operator]);
  const source=Object.hasOwn(overrides,key)?'override':Object.hasOwn(imported,key)?'imported':Object.hasOwn(templates,group)?'template':'global';
  const base=global[operator]||{},template=templates[group]||{};
  const settings={...base,...template,...(source==='imported'?imported[key]:source==='override'?overrides[key]:{})};
  return {source,settings};
}
export function resolveSharedLigature(core,request,{operator,stackFallback=null}={}){
  const plan=JSON.parse(core.shared_plan_ligature(JSON.stringify(request)));
  if(operator==='&'&&request.mode==='nest'&&request.automatic&&!plan.fits&&stackFallback){
    const stack=JSON.parse(core.shared_plan_ligature(JSON.stringify({...request,...stackFallback,mode:'stack',automatic:false})));
    if(stack.fits)return {...stack,fallback:'stack'};
    return {...plan,fallback:'separate'};
  }
  return plan;
}
