// Turn resolved geometry into ordered OpenType lookup instructions. No
// geometry is fitted here; Rust/WASM serializes these instructions. This
// module is not yet connected to the public export or legacy preview.
const cellKey=sequence=>sequence.join(',');
const singleton=ids=>ids.map(id=>[id]);
const chain=(input,actions,backtrack=[],lookahead=[])=>({input:singleton(input),backtrack,lookahead,actions});
function planner(){
  const lookups=[],roots=[],leaves=new Map();
  const add=(kind,rules,root=false)=>{const index=lookups.length;lookups.push({kind,rules});if(root)roots.push(index);return index;};
  // Share a leaf wherever its source->result mapping is compatible. This
  // avoids a dedicated lookup for every pair or contextual action. A leaf
  // is never a feature root: only its explicit context can invoke it.
  const leaf=(kind,rule)=>{
    const source=rule.from??rule.gid,signature=JSON.stringify(rule);let bins=leaves.get(kind);if(!bins)leaves.set(kind,bins=[]);
    for(const bin of bins){const prior=bin.sources.get(source);if(prior===signature)return bin.index;}
    for(const bin of bins){if(!bin.sources.has(source)){bin.sources.set(source,signature);lookups[bin.index].rules.push(rule);return bin.index;}}
    const index=add(kind,[rule]);bins.push({index,sources:new Map([[source,signature]])});return index;
  };
  const root=(kind,rules)=>{if(rules.length)add(kind,rules,true);};
  return {leaf,root,result:()=>({lookups,roots})};
}
export function planSharedLayout({pool,cases,structures,controls,wordRules=[],aliases={},separators}){
  const gsub=planner(),gpos=planner(),variants=new Map(pool.variants.map(v=>[v.gid,v]));
  const byId=new Map(pool.variants.filter(v=>v.scaleIndex===9).map(v=>[v.id,v.gid]));
  const gid=id=>{const v=byId.get(id);if(!v)throw Error(`Missing layout glyph ${id}`);return v;};
  const checked=id=>{if(!variants.has(id))throw Error(`Unknown layout GID ${id}`);return id;};
  const fixed=(g)=>{const v=variants.get(checked(g));if(v.advance!==0)throw Error('Control glyph must have zero advance');return g;};
  if(!Array.isArray(cases)||!cases.length)throw Error('No resolved composition cells');
  const bySequence=new Map(),byInput=new Set();
  for(const c of cases){
    if(!c.input?.length||!c.parts?.length||c.sequence.length!==c.parts.length||c.parts.some((p,i)=>p.gid!==c.sequence[i]))throw Error('Invalid composition sequence');
    [...c.input,...c.sequence].forEach(checked);const key=cellKey(c.sequence),ink=JSON.stringify(c.parts);
    if(bySequence.has(key)&&bySequence.get(key)!==ink)throw Error('Ambiguous shared sequence geometry; distinct control context required');
    if(byInput.has(cellKey(c.input)))throw Error('Duplicate composition input');byInput.add(cellKey(c.input));bySequence.set(key,ink);
    const width=c.parts.reduce((n,p)=>n+p.advance,0);
    if(!Number.isInteger(width)||width<1||width>32766||c.parts.slice(0,-1).some(p=>p.advance!==0))throw Error('Invalid resolved cell advance');
    for(const kind of ['cartouche','long-pi']){const s=c[kind];if(!s||s.width!==width||s.finalAdvanceAdjustment!==-width||s.content.length!==c.parts.length||s.content.some((p,i)=>p.gid!==c.parts[i].gid||p.x!==c.parts[i].x||p.y!==c.parts[i].y||p.advance!==0))throw Error('Structure differs from resolved composition');}
  }
  gsub.root('ligature-sub',wordRules);
  const fractions=cases.filter(c=>c.input.length>1&&c.sequence.length===1).map(c=>({input:c.input,output:c.sequence[0]}));gsub.root('ligature-sub',fractions);
  const ordered=[...cases].sort((a,b)=>b.sequence.length-a.sequence.length);
  const composition=[];
  for(const c of [...cases].sort((a,b)=>b.input.length-a.input.length)){
    if(c.sequence.length===1)continue;
    if(c.input.length!==c.sequence.length)throw Error('Unsupported compound substitution arity');
    const actions=[];c.input.forEach((from,i)=>{const to=c.sequence[i];if(from!==to)actions.push({at:i,lookup:gsub.leaf('single-sub',{from,to})});});
    if(actions.length)composition.push(chain(c.input,actions));
  }
  gsub.root('chain',composition);
  const railIds=(c,kind)=>c[kind].rails.map(r=>gid(r.id));
  const railSets={};
  for(const kind of ['cartouche','long-pi']){
    const rails=structures[kind].railArtwork.map(a=>gid(a.id)),sep=fixed(separators[kind]);railSets[kind]=rails;
    const state=[...rails,checked(kind==='cartouche'?controls.cartStart:controls.piStart),sep];if(kind==='cartouche')state.push(fixed(controls.tally));
    const rules=[];
    for(const c of ordered){const seq=c.sequence,last=seq.at(-1),r=railIds(c,kind);if(r.reduce((n,g)=>n+variants.get(g).advance,0)!==c[kind].width)throw Error('Rail metrics do not match cell');rules.push(chain(seq,[{at:seq.length-1,lookup:gsub.leaf('multiple-sub',{from:last,to:[last,...r]})}],[state]));}
    if(kind==='cartouche')rules.push(chain([checked(controls.tallyInput)],[{at:0,lookup:gsub.leaf('single-sub',{from:controls.tallyInput,to:controls.tally})}],[[...rails,controls.tally]]));
    const inputs=separators.inputs;for(const from of inputs)checked(from);
    for(const from of inputs)rules.push(chain([from],[{at:0,lookup:gsub.leaf('single-sub',{from,to:sep})}],[state]));
    gsub.root('chain',rules);
  }
  const posAction=(p)=>({gid:p.gid,value:[p.x,p.y,p.advance-variants.get(p.gid).advance,0]});
  const validPos=r=>{if(r.value.some(v=>!Number.isInteger(v)||v< -32768||v>32767))throw Error('Positioning exceeds signed OpenType design range');return gpos.leaf('single-pos',r);};
  const placement=[];
  for(const c of ordered){const actions=[];c.parts.forEach((p,i)=>{const r=posAction(p);if(r.value.some(Boolean))actions.push({at:i,lookup:validPos(r)});});
    // An empty-action longer match must stop a shorter positioning rule.
    if(actions.length||c.sequence.length>1)placement.push(chain(c.sequence,actions));
  }
  gpos.root('chain',placement);
  const allRails=[...railSets.cartouche,...railSets['long-pi']];
  gpos.root('chain',ordered.map(c=>chain(c.sequence,[{at:c.sequence.length-1,lookup:validPos({gid:c.sequence.at(-1),value:[0,0,-c.cartouche.width,0]})}],[],[allRails])));
  const tallyRules=[];
  for(const c of ordered)for(const [n,t] of Object.entries(c.tallyPlans||{}).sort((a,b)=>Number(b[0])-Number(a[0]))){
    if(t.tallies.length!==Number(n))throw Error('Invalid resolved tally group');const markers=t.tallies.map(p=>fixed(p.gid));
    const backtrack=singleton([...c.sequence,...railIds(c,'cartouche')].reverse());const actions=t.tallies.map((p,i)=>({at:i,lookup:validPos({gid:p.gid,value:[p.xOffset,p.y,0,0]})}));tallyRules.push(chain(markers,actions,backtrack));
  }
  gpos.root('chain',tallyRules);
  return {glyphCount:pool.glyphCount,aliases,gsub:gsub.result(),gpos:gpos.result()};
}
