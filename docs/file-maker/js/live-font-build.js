/* Builds the finished fonts with the same model, settings and outlines as the
 * live preview, then checks the finished files against the preview before
 * anything is saved. */
import {buildLiveProject} from './live-font-project.js?v=0.3.66-live.23';
import {loadLiveEngine,loadReference,loadFullReference,referenceFor,openModel} from './live-font-preview.js?v=0.3.66-live.23';
import {characterSettings,smallSet,largeSet,characterInput} from './live-font-characters.js?v=0.3.66-live.23';
import {oldCompounds} from './live-font-convert.js?v=0.3.66-live.23';
import {PreviewArtworkCache} from './shared-preview.js?v=0.3.66-live.23';
import {textRuns} from './text-runs.js?v=0.3.66-live.23';
import {projectTable,withProject} from './font-project-table.js?v=0.3.66-live.23';
import {compareWithImported} from './imported-rules.js?v=0.3.66-live.23';
import {minimalFont} from './live-font-minimal.js?v=0.3.66-live.23';
import {liveSettings} from './live-font-arrange.js?v=0.3.66-live.23';
import {FAIRFAX_NOTICE} from './fairfax-licence.js';
const OFL='This Font Software is licensed under the SIL Open Font License, Version 1.1.',OFL_URL='https://openfontlicense.org';
const pause=()=>new Promise(r=>setTimeout(r,0));

/* The credits an imported font carries, by name ID. */
export function nameRecords(bytes){
  const out=new Map();if(!bytes?.length)return out;
  try{
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let at=0;
    for(let i=0;i<v.getUint16(4);i++)if(v.getUint32(12+i*16)===0x6e616d65)at=v.getUint32(12+i*16+8);
    if(!at)return out;
    const text=at+v.getUint16(at+4),rank=new Map();
    for(let i=0;i<v.getUint16(at+2);i++){
      const p=at+6+i*12,platform=v.getUint16(p),language=v.getUint16(p+4),id=v.getUint16(p+6),n=v.getUint16(p+8),start=text+v.getUint16(p+10);
      if(id!==0&&!(id>=7&&id<=14))continue;
      const score=platform===3?(language===0x409?3:1):platform===0?2:0;if((rank.get(id)??-1)>=score)continue;
      let s='';if(platform===1)for(let k=0;k<n;k++)s+=String.fromCharCode(v.getUint8(start+k));else for(let k=0;k+1<n;k+=2)s+=String.fromCharCode(v.getUint16(start+k));
      if(s.trim()){out.set(id,s.trim());rank.set(id,score);}
    }
  }catch{/* a damaged name table holds no usable credits */}
  return out;
}
/* The same names that the older exports used, so an update replaces them. */
export function fontNames(project,{set,literal=false,credits=new Map()}){
  const f=project.settings?.fontIdentity||{},role=literal?'Literal':'Ligatures',tail=({small:'Compact-',minimal:'Minimal-'}[set]||'')+role;
  const family=String(f.family||project.name||'Untitled').trim(),base=String(f.postScriptName||family.replace(/[^A-Za-z0-9-]/g,'')||'Untitled').replace(new RegExp(`-${role}$`),'');
  const words=` ${tail.replace('-',' ')}`,notice=FAIRFAX_NOTICE.split('\n')[0],own=credits.get(0)||'';
  return {family:[...family].slice(0,90-words.length).join('')+words,style:String(f.style||'Regular').trim(),version:String(f.version||'1.0.0').trim(),
    postScriptName:`${base.slice(0,62-tail.length)}-${tail}`,projectId:String(f.projectId||project.id||'untitled'),
    copyright:own.includes(notice)?own:[own,notice].filter(Boolean).join('\n'),
    // An imported font keeps its own licence record. The rest is Fairfax's.
    license:credits.get(13)||(credits.size?'':OFL),licenseUrl:credits.get(14)||(credits.size?'':OFL_URL),
    credits:[...credits].filter(([id])=>id>=7&&id<=12)};
}
/* A font too big for an OTF file still has its TTF; the user is told. */
function otfOf(model,set){if(set==='minimal')return {otf:null};try{return {otf:model.export_otf()};}catch(e){return {otf:null,noOtf:String(e?.message||e)};}}
/* set: 'small' or 'large'. literal: typed words stay Latin; codes make signs. */
export function buildSetFont({engine,project,slots,cache,sourceBytes,fairfaxBytes,manifest,named,set,literal=false,credits}){
  if(!['small','large','minimal'].includes(set))throw Error('Unknown character set');
  const large=set==='large',small=smallSet(characterSettings(project)),cmap=b=>b?.length?cache.core.font_cmap_codepoints(b):[];
  const codes=large?[...new Set([...small,...largeSet({named,cmaps:[cmap(sourceBytes),cmap(fairfaxBytes)]})])]:small;
  const characters=characterInput({codes,only:large?'all':'small',named,cache,sourceBytes,fairfaxBytes});
  const built=buildLiveProject({manifest,slots,project,cache,sourceBytes,fairfaxBytes,characters,identity:fontNames(project,{set,literal,credits}),engine});
  const model=new engine.FontModel(JSON.stringify({...built.input,literal}));
  try{return {ttf:model.export_ttf(),...otfOf(model,set),layout:model.layout_font(),names:JSON.parse(model.glyph_names()),budget:JSON.parse(model.glyph_budget()),missing:characters.missing,later:built.later,built};}finally{model.free();}
}

/* Text for the self-check: every sign by name and by code, every fraction,
 * lines and ends, and everything that this project places or draws itself. */
export function checkLines(input){
  const signs=input.signs.filter(s=>s.names.length&&s.id!=='zz'),names=signs.map(s=>s.names[0]),out=[],groups=(list,n)=>{const r=[];for(let i=0;i<list.length;i+=n)r.push(list.slice(i,i+n));return r;};
  const ops=[...input.layout.pairs,...input.compounds].map(p=>`${p.first}${p.op}${p.second}`),code=s=>String.fromCodePoint(s.codepoints[0]);
  for(const g of groups(names,12))out.push(g.join(' '),`[${g.join(' ')}]`,`pi(${g.join(' ')})`,g.slice(1).map((n,i)=>`${g[i]}&${n}`).join(' '));
  for(const g of groups(signs.filter(s=>s.codepoints?.length).map(code),12))out.push(g.join(''),`\u{f1990}${g.join('')}\u{f1991}`);
  for(const g of groups(ops,6))out.push(g.join(' '),`[${g.join(', ')}]`,`pi(${g.join(' ')})`);
  for(const h of (input.halves||[]).map(h=>({...h,second:h.second||input.halves[h.second_of].second})))for(const g of groups(Array.from({length:Math.max(h.first.length,h.second.length)},(_,i)=>`${h.first[i%h.first.length].sign}${h.op}${h.second[(i*7+3)%h.second.length].sign}`),6))out.push(g.join(' '),`[${g.join(', ')}]`,`pi(${g.join(' ')})`);
  for(const p of input.layout.pairs.filter(p=>p.useForAll))for(const g of groups(names,8))out.push(g.map(n=>`${p.first}${p.op}${n}`).join(' '));
  for(const k of input.layout.kerning)if(![k.left,k.right].some(n=>n.startsWith('text:')))out.push(`${k.left} ${k.right} ${k.left}${' '}${k.right}`);
  const [a,b,c]=['toki','pona','jan'].map((n,i)=>names.includes(n)?n:names[i]);
  for(const f of ['1/4','1/3','1/2','2/3','3/4','¼','⅓','½','⅔','¾'])out.push(`${a}${f} ${b} [${a}${f} zz${f} |${f} ${b}] pi(${a}${f} ${b})`);
  out.push(`${a} pi(${b} pi(${c} ${a})) ${b}`,`[${a}, ${b},, ${c},,, ]`,`${a}-${b}-${c} ${a}+${b}+${c} ${a}-${b}+${c}`,`"${a} 123" ["ABC"] ${a}`,'!"#$%&\'()*+,-./0123456789:;<=>?@[\\]^_`{|}~','The quick brown fox jumps over the lazy dog.');
  return out;
}
const outline=d=>(d.match(/[MLQCZ]|-?\d+(?:\.\d+)?/g)||[]).filter(t=>t!=='Z');
/* Same ink: point for point where possible, otherwise the same extent. */
export function samePath(a,b,slack=1.01){
  const p=outline(a),q=outline(b);
  if(p.length===q.length&&p.every((t,i)=>t===q[i]||Math.abs(t-q[i])<=slack))return true;
  const box=t=>{const n=t.filter(x=>!/[A-Z]/.test(x)).map(Number),x=n.filter((_,i)=>i%2===0),y=n.filter((_,i)=>i%2);return n.length?[Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)]:[];},u=box(p),v=box(q);
  return u.length===v.length&&u.every((n,i)=>Math.abs(n-v[i])<=slack);
}
/* Quadratic curves as the cubic ones that an OTF font holds. */
function cubic(d){
  let x=0,y=0;const out=[],t=d.match(/[MLQCZ]|-?\d+(?:\.\d+)?/g)||[];
  for(let i=0;i<t.length;){const op=t[i++];if(op==='Z')continue;const n=[];while(i<t.length&&!/[A-Z]/.test(t[i]))n.push(+t[i++]);
    if(op==='Q')out.push('C',x+(n[0]-x)*2/3,y+(n[1]-y)*2/3,n[2]+(n[0]-n[2])*2/3,n[3]+(n[1]-n[3])*2/3,n[2],n[3]);else out.push(op,...n);[x,y]=n.slice(-2);}
  return out.join(' ');
}
/* How far the ink reaches, along the curves themselves. */
function reach(d){
  let x=0,y=0,b=null;const hit=(p,q)=>{b=b?[Math.min(b[0],p),Math.min(b[1],q),Math.max(b[2],p),Math.max(b[3],q)]:[p,q,p,q];},t=d.match(/[MLCZ]|-?\d+(?:\.\d+)?/g)||[];
  for(let i=0;i<t.length;){const op=t[i++];if(op==='Z')continue;const n=[];while(i<t.length&&!/[A-Z]/.test(t[i]))n.push(+t[i++]);
    if(op==='C'){const at=(s,j)=>{const u=1-s;return u*u*u*(j?y:x)+3*u*u*s*n[j]+3*u*s*s*n[2+j]+s*s*s*n[4+j];};
      // Where the curve turns back, across or up.
      for(const j of [0,1]){const p=j?y:x,a=n[4+j]-3*n[2+j]+3*n[j]-p,h=n[2+j]-2*n[j]+p,c=n[j]-p,w=h*h-a*c,turns=Math.abs(a)<1e-9?[-c/(2*h)]:w<0?[]:[(-h+Math.sqrt(w))/a,(-h-Math.sqrt(w))/a];for(const s of turns)if(s>0&&s<1)hit(at(s,0),at(s,1));}}
    [x,y]=n.slice(-2);hit(x,y);}
  return b||[];
}
/* The smaller sizes have fewer points in the OTF, within half a unit. */
const near=(a,b)=>{const p=reach(a),q=reach(b);return p.length===q.length&&p.every((v,i)=>Math.abs(v-q[i])<=2);};
/* The OTF file holds the same font: the same layout tables, widths and ink. */
export function checkTwin({hb,ttf,otf}){
  const open=b=>{const face=new hb.Face(new hb.Blob(b.slice().buffer));return {face,font:new hb.Font(face)};},a=open(ttf),b=open(otf),problems=[];
  for(const tag of ['GSUB','GPOS','cmap','hmtx','name','OS/2']){const [p,q]=[a,b].map(f=>f.face.referenceTable(tag)||[]);if(p.length!==q.length||p.some((v,i)=>v!==q[i]))problems.push(`table ${tag}`);}
  const size=a.face.referenceTable('maxp'),n=size[4]<<8|size[5];let count=0;
  for(let g=0;g<n&&problems.length<4;g++){count++;const want=cubic(a.font.glyphToPath(g)),got=b.font.glyphToPath(g);if(!samePath(want,got,1.5)&&!near(want,got))problems.push(`glyph ${g}`);}
  return {glyphs:count,problems};
}
/* Shapes the check lines with the finished file and with the preview's own
 * model. Glyphs, positions and outlines must all agree. */
export function checkFont({engine,ttf,names,input,lines=checkLines(input)}){
  const preview=openModel(engine,input),{hb}=engine,checked=new Map(),problems=[];let glyphs=0;
  try{
    const font=new hb.Font(new hb.Face(new hb.Blob(ttf.slice().buffer)));
    // The two fonts can number or name a glyph differently: the large one has
    // more of them. What counts is that the same thing is drawn.
    const twins=new Map(),alike=(a,b)=>{if(names[a]===preview.names[b])return true;const k=`${a} ${b}`;if(!twins.has(k))twins.set(k,samePath(font.glyphToPath(a),preview.path(b)));return twins.get(k);};
    for(const line of lines){
      const want=preview.shape(line),got=[];let pen=0;
      for(const run of textRuns(line)){
        const b=new hb.Buffer();b.addText(run.text);b.guessSegmentProperties();hb.shape(font,b);
        const p=b.getGlyphPositions();b.getGlyphInfos().forEach((g,i)=>{got.push({gid:g.codepoint,x:pen+p[i].xOffset,y:p[i].yOffset});pen+=p[i].xAdvance;});
      }
      glyphs+=got.length;
      const wrong=got.length!==want.glyphs.length||pen!==want.advance||got.some((g,i)=>{const w=want.glyphs[i];return g.x!==w.x||g.y!==w.y||!alike(g.gid,w.gid);});
      if(wrong){problems.push(`“${line.slice(0,60)}” is laid out differently`);if(problems.length>4)break;continue;}
      got.forEach((g,i)=>{if(checked.has(g.gid))return;const ok=samePath(font.glyphToPath(g.gid),preview.path(want.glyphs[i].gid));checked.set(g.gid,ok);if(!ok)problems.push(`the sign “${names[g.gid]}” has a different shape`);});
    }
  }finally{preview.free();}
  return {lines:lines.length,glyphs,outlines:checked.size,problems};
}

/* Both fonts of one size. Throws if a finished font differs from the preview. */
export async function buildFontPair({project,slots,set,core,sourceBytes=new Uint8Array(),literalBytes=null,onProgress=()=>{},engine=loadLiveEngine,reference=loadReference}){
  if(!core)throw Error('The font tools have not loaded. Reload the page.');
  const [e,first]=await Promise.all([engine(),reference()]),r=set==='large'?await loadFullReference():await referenceFor({reference:first,codes:smallSet(characterSettings(project)),sourceBytes,core}),credits=nameRecords(sourceBytes),out={set,later:[],missing:[],checks:{}},cache=new PreviewArtworkCache(core);
  // So few letters are left in the Minimal font that a Literal one is no use.
  for(const [kind,role,literal] of [['normal','Ligatures',false],['literal','Literal',true]].slice(0,set==='minimal'?1:2)){
    onProgress(`Building ${role}…`);await pause();
    const own=literal&&literalBytes?.length,bytes=own?literalBytes:sourceBytes,common={project,slots,cache:own?new PreviewArtworkCache(core):cache,sourceBytes:bytes,credits,...r};
    let font;try{font=buildSetFont({engine:e,...common,set,literal});}catch(err){if(set==='large'&&/65,?535/.test(String(err)))throw Error(`${err?.message||err}. The Extended font adds about 30,000 characters. Compact has room for more of your own signs and compounds.`);throw err;}
    onProgress(`Checking ${role} against the preview…`);await pause();
    // The preview's own font: the small set, built afresh.
    const small=smallSet(characterSettings(project)),seen=buildLiveProject({...common,characters:characterInput({codes:small,only:'small',named:r.named,cache:common.cache,sourceBytes:bytes,fairfaxBytes:r.fairfaxBytes}),engine:e});
    const kept=font.built.kept,check=checkFont({engine:e,ttf:font.ttf,names:font.names,input:{...seen.input,literal}});
    if(check.problems.length)throw Error(`The finished ${role} font differs from the preview, so it was not saved: ${check.problems.slice(0,3).join('; ')}. Please report this.`);
    if(kept.rules){
      onProgress(`Checking that ${role} keeps what the imported font could do…`);await pause();
      const live=liveSettings(project),edited=new Set(slots.filter(s=>Number.isInteger(s.codepoint)&&(project.glyphs?.[s.index]?.modified||project.settings?.typography?.glyphs?.[s.index])).map(s=>s.codepoint));
      const harm=compareWithImported({hb:e.hb,bytes,ttf:font.ttf,rules:kept.rules,codes:core.font_cmap_codepoints(bytes),edited,replaced:kept.replaced,dropped:kept.dropped,literal,parts:{overlaps:live.importedOverlaps!==false,compounds:live.importedCompounds!==false,signs:live.importedSigns!==false},own:kept.ownPair,nameOf:kept.nameOf});
      (out.imported||={summary:kept.summary,filledFromFairfax:font.built.filled,turned:font.built.turns,fonts:{}}).fonts[kind]=harm;
    }
    if(set==='minimal'){
      onProgress(`Cutting ${role} down to Toki Pona…`);await pause();
      const m=await minimalFont({hb:e.hb,ttf:font.ttf,input:font.built.input,project,cmap:core.font_cmap_codepoints(font.ttf)});
      font.ttf=m.ttf;(out.minimal||={})[kind]={characters:m.keep.length,...m.check};
    }
    if(font.otf){const twin=checkTwin({hb:e.hb,ttf:font.ttf,otf:font.otf});if(twin.problems.length||!twin.glyphs)font.noOtf=`it differs from the TTF: ${twin.problems.join('; ')}. Please report this`;else out[`${kind}Otf`]=font.otf;}
    out[kind]=font.ttf;out.checks[kind]={lines:check.lines,glyphs:check.glyphs,outlines:check.outlines};out.budget=font.budget;out.later=font.noOtf?[...font.later,`an OTF file, so the ZIP has TTF and WOFF2 only (${font.noOtf})`]:font.later;out.missing=font.missing;
    if(!literal)out.old=oldCompounds({project,slots,built:seen,cache,manifest:r.manifest,sourceBytes,fairfaxBytes:r.fairfaxBytes});
  }
  // The ZIP holds the project. This font is for carrying as little as possible.
  if(set==='minimal')return out;
  const table=await projectTable(project);out.normal=withProject(out.normal,table);out.literal=withProject(out.literal,table);
  if(!out.normalOtf||!out.literalOtf)delete out.normalOtf,delete out.literalOtf;// both or neither
  for(const k of ['normalOtf','literalOtf'])if(out[k])out[k]=withProject(out[k],table);
  return out;
}
