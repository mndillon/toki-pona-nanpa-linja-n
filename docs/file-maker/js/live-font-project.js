/* Turns a Font Maker project into the font model's input. Artwork comes from
 * the same cache as the direct geometry preview: designer artwork first, then
 * the imported font, then the Fairfax reference. Nothing here changes a project. */
import {importedRules} from './imported-rules.js?v=0.3.66-live.23';
import {resolveKerningPairs,typographyOf} from './font-typography.js?v=0.3.50';
import {liveSettings,samePair,pairKey,changedJoiner} from './live-font-arrange.js?v=0.3.66-live.23';
import {validTokiPonaCustomName} from './toki-pona-name.js';
export const FRACTIONS=[['1/8',0x215B],['1/4',0xBC],['1/3',0x2153],['3/8',0x215C],['1/2',0xBD],['5/8',0x215D],['2/3',0x2154],['3/4',0xBE],['7/8',0x215E]];
/* Rare signs of the UCSUR chart that the catalogue does not list yet, with the
 * spellings today's fonts accept. */
export const RARE={kokosila:0xF1984,pake:0xF19A0,apeja:0xF19A1,majuna:0xF19A2,powe:0xF19A3,linluwi:0xF19A4,kiki:0xF19A5,su:0xF19A6,isipin:0xF19A7,kamalawala:0xF19A8,kapesi:0xF19A9,melome:0xF19AA,mijomi:0xF19AB,misa:0xF19AC,nimisin:0xF19AD,nja:0xF19AE,oke:0xF19AF,omekapo:0xF19B0,puwa:0xF19B1,san:0xF19B2,taki:0xF19B3,unu:0xF19B6,usawi:0xF19B7,wa:0xF19B8,wuwojiti:0xF19B9,yupekosi:0xF19BA};
const RARE_ALIASES={linluwi:['linuwi'],oke:['oki'],san:['tuli'],wuwojiti:['wowujiti']};
const SPELLINGS={'middle-dot':['.'],colon:[':'],ale:['ale','ali'],ni03:['ni03','ni^'],ni04:['ni04','ni<'],ni02:['ni02','ni>']};
const SIGN_ROLES=new Set(['word','quotation']);
const isSign=e=>SIGN_ROLES.has(e.donorRole)||e.id==='middle-dot'||e.id==='colon';
/* Saved controls with a direct equivalent in the model. */
const DEFAULTS={cartoucheTop:1000,cartoucheBottom:-210,cartoucheStroke:80,glyphPadding:0,longPiStroke:80,tallyLength:250,tallyY:0,tallySpacing:160,stackHorizontalOffset:0,stackVerticalSeparation:0,stackBaselineOffset:0};
/* Saved controls the model does not follow yet, with their defaults. */
const LOCKED='cartouche end height (ends now always follow the lines)';
const LATER={cartoucheEndHeight:[100,LOCKED],cartoucheEndY:[0,LOCKED],longPiStartY:[0,'long pi start height (it now follows the long pi line)'],ordinaryPiStroke:[80,'ordinary pi thickness'],longPiRounded:[false,'rounding of ordinary pi'],compoundSize:[100,'compound scaling'],compoundOffsetX:[0,'compound scaling'],compoundOffsetY:[0,'compound scaling'],compoundClearance:[20,'compound scaling']};
const number=(v,d)=>v!=null&&Number.isFinite(Number(v))?Number(v):d;

export function liveLayout(project,nameOfSlot=()=>null,live=liveSettings(project),known=null){
  const saved=project?.settings?.previewAdjustments||{},v=Object.fromEntries(Object.entries(DEFAULTS).map(([k,d])=>[k,number(saved[k],d)]));
  const s=v.stackVerticalSeparation,b=v.stackBaselineOffset;
  const layout={
    cartoucheTop:v.cartoucheTop,cartoucheBottom:v.cartoucheBottom,cartoucheStroke:v.cartoucheStroke,glyphPadding:v.glyphPadding,
    longPiStroke:v.longPiStroke,tallyY:v.tallyY,tallySpacing:v.tallySpacing,
    // The app's length includes the 40 units hidden behind the cartouche line.
    tallyLength:Math.max(1,v.tallyLength-40),stackOffsetX:v.stackHorizontalOffset,
    // The outer edges stay; a wider gap moves the parts apart.
    stack2:[[-190+b,350+b-s/2],[420+b+s/2,960+b]],
    stack3:[[-190+b,170+b-2*s/3],[210+b,570+b],[610+b+2*s/3,970+b]],
    fractionAlign:Math.max(0,Math.min(100,number(saved.fractionalVerticalAlignment,100))),linePadding:[number(saved.verticalPaddingTop,0),number(saved.verticalPaddingBottom,0)].map(v=>Math.max(0,Math.min(4000,Math.round(v)))),
    kerning:[]
  };
  const {stackApart=0,stackUp=0,stackAcross=0,stackBottom='1/2',stackTop='1/2',nestAcross=0,nestUp=0,...plain}=live.layout,d=Math.round(stackApart/2);
  Object.assign(layout,plain,{stackSizes:[stackBottom,stackTop],nestOffset:[nestAcross,nestUp],stackOffsetX:layout.stackOffsetX+stackAcross});
  layout.stack2=[layout.stack2[0].map(y=>y+stackUp-d),layout.stack2[1].map(y=>y+stackUp+d)];
  const later=new Set();
  // A placement for a sign the project no longer has is kept, but not used.
  const usable=p=>!known||(known.has(p.first)&&known.has(p.second));
  layout.pairs=live.placements.filter(p=>usable(p)&&(p.useForAll||!live.drawn.some(d=>samePair(d,p)&&project.glyphs?.[d.slot]?.modified)));
  for(const p of live.placements)if(!usable(p))later.add(`a placement for ${p.first}${p.op}${p.second}, which needs a sign this project does not have`);
  for(const [k,[d,label]] of Object.entries(LATER))if(saved[k]!=null&&saved[k]!==d)later.add(label);
  for(const {left:l,right:r,adjust:value} of resolveKerningPairs(typographyOf(project))){
    const left=nameOfSlot(l),right=nameOfSlot(r);
    if(!value)continue;
    if(left&&right)layout.kerning.push({left,right,value});else later.add('kerning of a sign this font does not have');
  }
  // A space being dragged, not saved yet.
  if(live.kern)layout.kerning=[...layout.kerning.filter(k=>k.left!==live.kern.left||k.right!==live.kern.right),...(live.kern.value?[live.kern]:[])];
  return {layout,later};
}

/* Cartouche ends, long pi start, lines and tally. The user's drawing comes
 * first, then the imported font's own glyph, then the standard shape. */
export const ENDS=[['cartoucheStart','cartouche-start','cartouche start'],['cartoucheEnd','cartouche-end','cartouche end'],['longPiStart','long-pi-start','long pi start'],['tally','tally','tally mark']];
const LINES=[['cartouche','cartouche-extension','cartouche-start'],['long-pi','long-pi-extension','long-pi-start']];
const theirs=p=>p==='edited'||p==='imported';
/* The ink a vertical line crosses, bottom to top. */
function inkAt(contours,x){
  const hits=[];
  for(const c of contours){
    const pts=[],n=c.length;for(let i=0;i<n;i++){const p=c[i],q=c[(i+1)%n];pts.push(p);if(!p[2]&&!q[2])pts.push([(p[0]+q[0])/2,(p[1]+q[1])/2,1]);}
    const from=pts.findIndex(p=>p[2]);if(from<0)continue;const ring=[...pts.slice(from),...pts.slice(0,from),pts[from]],line=[];
    for(let i=0;i<ring.length;i++){if(ring[i][2]){line.push(ring[i]);continue;}const a=ring[i-1],q=ring[i],b=ring[i+1];for(let j=1;j<8;j++){const t=j/8,u=1-t;line.push([u*u*a[0]+2*u*t*q[0]+t*t*b[0],u*u*a[1]+2*u*t*q[1]+t*t*b[1]]);}}
    for(let i=1;i<line.length;i++){const [a,b]=[line[i-1],line[i]];if((a[0]<=x)!==(b[0]<=x))hits.push([a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]),b[0]>a[0]?1:-1]);}
  }
  hits.sort((a,b)=>a[0]-b[0]);const out=[];let wind=0,low=0;
  for(const [y,d] of hits){if(!wind)low=y;wind+=d;if(!wind&&y-low>.5){if(out.length&&low-out.at(-1)[1]<.5)out.at(-1)[1]=y;else out.push([low,y]);}}
  return out;
}
/* A cartouche line drawn as two thin ones: where each pair lies, and how thick
 * its outer and inner lines are. Null unless it is that. */
export function doubleLines(contours){
  const xs=contours.flat().map(p=>p[0]);if(!xs.length)return null;const x0=Math.min(...xs),x1=Math.max(...xs);
  for(const t of [.5,.3,.7,.15,.85]){
    const v=inkAt(contours,x0+(x1-x0)*t+.37);if(v.length!==4)continue;const [a,b,c,d]=v,low=b[1]-a[0],high=d[1]-c[0];
    if(Math.max(low,high)*3<c[0]-b[1]&&b[0]>a[1]&&d[0]>c[1])return {bands:[[a[0],b[1]],[c[0],d[1]]].map(b=>b.map(Math.round)),thick:(low+high)/2,groove:[(a[1]-a[0]+d[1]-d[0])/2,(b[1]-b[0]+c[1]-c[0])/2]};
  }
  return null;
}
/* Has the user set this line slider? An older project did not note it, and
 * then any value but the standard one counts. */
export const lineIsSet=(saved,key)=>Array.isArray(saved?.own)&&saved.own.includes(key)||number(saved?.[key],DEFAULTS[key])!==DEFAULTS[key];
export function liveEnds({project,live,byId,provenance,core,layout,later}){
  const saved=project?.settings?.previewAdjustments||{},v=(k,d)=>number(saved[k],d),structures=project?.settings?.sharedStructures||{};
  const lineSource={};
  for(const [kind,extension,start] of LINES){
    const cart=kind==='cartouche',own=structures[kind]?.bands,double=cart&&provenance[extension]==='imported'?doubleLines(byId.get(extension)?.contours||[]):null;let bands=null,from='settings';
    // A line the user set, by slider or by number, stays where they put it.
    const mine=k=>lineIsSet(saved,k),piY=live.layout.longPiY;
    if(Array.isArray(own)&&own.length===(cart?2:1)){bands=own;from='numbers';}
    else for(const [id,role] of [[extension,'extension'],[start,'start']]){
      if(provenance[id]!=='imported')continue;
      if(cart&&role==='extension'&&double){bands=double.bands;from='imported';break;}
      try{bands=JSON.parse(core.shared_inspect_structure(JSON.stringify({kind,role,artwork:byId.get(id),joinX:null,extensionSpan:role==='extension'?structures[kind]?.extensionSpan??null:null}))).bands;from='imported';break;}catch{/* try the start, then keep the settings */}
    }
    if(bands){
      const thick=bands.map(b=>b[1]-b[0]),k=Math.round(thick.reduce((a,b)=>a+b)/thick.length);
      if(Math.max(...thick)-Math.min(...thick)>Math.max(2,k*.1))later.add('two different cartouche line thicknesses (the average is used)');
      const theirs=cart?{cartoucheBottom:bands[0][1],cartoucheTop:bands[1][0],cartoucheStroke:k}:{longPiY:bands[0][0],longPiStroke:k};
      // Numbers typed in the older panel give way only to a slider moved since.
      for(const [key,value] of Object.entries(theirs))if(!(key==='longPiY'?piY!=null:from==='numbers'?saved.own?.includes(key):mine(key)))layout[key]=value;
      if(cart&&layout.cartoucheTop-layout.cartoucheBottom<100)layout.cartoucheTop=layout.cartoucheBottom+100;
    }
    if(double){const k=layout.cartoucheStroke,g=double.groove.map(v=>Math.max(1,Math.round(v*k/double.thick)));if(g[0]+g[1]<k)layout.cartoucheGroove=g;}
    lineSource[kind]=from;
  }
  const ends={joins:{}},drawings={};
  for(const [key,id] of ENDS){
    const a=byId.get(id),choice=live.ends[key]||{};
    drawings[key]={source:theirs(provenance[id])&&a?.contours.length?provenance[id]:'none',artwork:a,standard:choice.standard===true};
    if(drawings[key].source==='none'||choice.standard)continue;
    ends[key]=art(a);if(key==='tally')continue;
    const s=structures[key==='longPiStart'?'long-pi':'cartouche']||{},end=key==='cartoucheEnd';
    const right=Math.ceil(Math.max(...a.contours.flat().map(p=>p[0])));
    // An end that reaches past its own width would lie over the next sign.
    ends.joins[key]={width:end&&right>a.advance+100?right:a.advance,x:choice.x??(end?s.endJoinX:s.startJoinX)??null,advance:(end?s.endAdvance:s.startAdvance)||null};
  }
  const pad=v('cartoucheEdgePadding',0),shift=v('cartoucheContentOffset',0),startSide=v('cartoucheLeftStroke',80),endSide=v('cartoucheRightStroke',80),k=layout.longPiStroke;
  ends.standard={startSide,endSide,startX:Math.min(v('cartoucheLeftX',0)-pad-shift,660-startSide),endX:Math.max(v('cartoucheRightX',0)+pad-shift,endSide-660),
    longPiX:Math.min(v('longPiStartX',0),680-2*k),longPiRounded:saved.longPiRounded===true,longPiTop:Math.max(Math.round(-210+1200*v('longPiStartHeight',100)/100),(layout.longPiY??-290)+2*k+10)};
  return {ends,drawings,lineSource};
}

/* The artwork needed, as entries for PreviewArtworkCache. `fixed` lets a glyph
 * the user has deliberately emptied through; the model does the scaling. */
export function liveEntries(manifest,slots,project){
  const signs=manifest.entries.filter(isSign).map(e=>({...e,policy:'fixed'}));
  const taken=new Set(signs.map(e=>e.id));
  for(const slot of slots.filter(s=>s.customSlot)){
    const g=project.glyphs?.[slot.index],id=g?.word;
    if(!g?.modified||!g.path||!validTokiPonaCustomName(id)||taken.has(id))continue;
    signs.push({id,legacySlot:slot.index,policy:'fixed',codepoints:[slot.codepoint],donorRole:'user'});taken.add(id);
  }
  // The user's own sign keeps a name they gave it; the rare one keeps its code.
  const coded=new Set(signs.flatMap(e=>e.codepoints));
  for(const [id,cp] of Object.entries(RARE))if(!coded.has(cp))signs.push({id:taken.has(id)?`rare-${id}`:id,legacySlot:null,policy:'fixed',codepoints:[cp],donorRole:'word',nameless:taken.has(id)});
  const text=slots.filter(s=>s.kind==='ascii'&&s.codepoint>32&&s.codepoint<127).map(s=>({id:`text-${s.codepoint.toString(16)}`,legacySlot:s.index,policy:'fixed',codepoints:[s.codepoint],donorRole:'text'}));
  const other=(rows,prefix)=>rows.map(([name,cp])=>({id:`${prefix}-${name}`,legacySlot:null,policy:'fixed',codepoints:[cp],donorRole:'text'}));
  const structure=manifest.entries.filter(e=>['cartouche-start','cartouche-end','cartouche-extension','long-pi-start','long-pi-extension','tally'].includes(e.id));
  const drawn=liveSettings(project).drawn.filter(d=>project.glyphs?.[d.slot]?.modified&&String(project.glyphs[d.slot].path||'').trim()).map(d=>({id:`drawn-${d.slot}`,legacySlot:d.slot,policy:'fixed',codepoints:[0xE000+d.slot],donorRole:'user',pair:d}));
  return {signs,text,structure,drawn,fractions:other(FRACTIONS,'fraction')};
}

/* A sign without a width would lie on top of the next one. It gets the width
 * of its own drawing. */
export const signWidth=a=>{if(a.advance>0)return a.advance;const x=(a.contours||[]).flat().map(p=>p[0]);return x.length?Math.max(1,Math.round(Math.max(...x)+Math.max(0,Math.min(...x)))):1200;};
const art=a=>a.contours.length?{contours:a.contours.map(c=>c.map(([x,y,on])=>[x,y,on?1:0]))}:{path:''};
/* The imported font's own compounds, extra signs, optional drawings and
 * kerning. The user's drawings, placements and names always come first. */
const found=new WeakMap(),NONE={signs:[],compounds:[],sequences:[],optional:[],kerning:[],names:[],codes:new Set(),pieces:[],halves:[],omitted:0,summary:null};
export function importedPart({engine,sourceBytes,core,project,live,signs,used,only=null}){
  if(!engine?.hb||!sourceBytes?.length)return NONE;
  const have=new Set(signs.flatMap(s=>s.codepoints)),key=[...have].filter(c=>c>=0xF19D0).join();let r=found.get(sourceBytes);
  if(!r||r.key!==key){
    const known=new Map(signs.flatMap(s=>s.id==='zz'?[]:s.names.map(n=>[n,s.id==='te'||s.id==='to'?s.codepoints.at(-1):s.codepoints[0]])));
    r=importedRules({hb:engine.hb,bytes:sourceBytes,known,have,codes:core.font_cmap_codepoints(sourceBytes)});r.key=key;found.set(sourceBytes,r);
  }
  const byCode=new Map(signs.flatMap(s=>s.codepoints.map(c=>[c,s]))),names=[],taken=new Set(used);
  const drawn=c=>({contours:c}),edited=s=>s?.slot!=null&&project.glyphs?.[s.slot]?.modified;
  const all=live.importedSigns!==false,extra=new Map();
  for(const s of r.signs)extra.set(s,{id:s.id,names:all?s.names.filter(n=>!taken.has(n)):[],codepoints:s.codepoints,advance:signWidth(s),artwork:s.contours?.length?drawn(s.contours):{path:''},imported:true});
  for(const s of signs){const c=s.codepoints.find(c=>r.shown.has(c)),a=r.shown.get(c);if(a&&!edited(s)){s.artwork=drawn(a.contours);s.advance=signWidth(a);}}
  for(const s of extra.values())s.names.forEach(n=>{taken.add(n);names.push(n);});
  // Where the font draws a standard name its own way (Fairfax's te and to),
  // the name goes with that drawing, unless the user has redrawn the sign.
  if(all)for(const {name,sign} of r.renamed){const from=signs.find(s=>s.names.includes(name)),to=sign.code!=null?byCode.get(sign.code):extra.get(sign.sign);if(!from||!to||from===to||edited(from))continue;from.names=from.names.filter(n=>n!==name);to.names=[...to.names,name];if(!from.names.length&&from.codepoints.length)from.names=[`${name}0`];}
  if(all)for(const [n,c] of r.aliases){const s=byCode.get(c);if(s&&!taken.has(n)&&s.names.length){s.names=[...s.names,n];taken.add(n);names.push(n);}}
  const needed=new Set();
  /* A sign's name in this font; a sign without one is given a name nobody types. */
  const nameOf=x=>{if(x.code!=null){const s=byCode.get(x.code);return s?.names[0]||null;}const s=extra.get(x.sign);if(!s)return null;needed.add(s);if(!s.names.length)s.names=[`i${x.sign.gid}`];return s.names[0];};
  const idOf=x=>{if(x.code!=null)return byCode.get(x.code)?.id||null;const s=extra.get(x.sign);if(s)needed.add(s);return s?.id||null;};
  const mineNow=new Set([...live.placements,...live.drawn.filter(q=>project.glyphs?.[q.slot]?.modified)].map(pairKey)),own=p=>mineNow.has(pairKey(p));
  /* A pair that the font only lays out, from two parts, is its designer's
   * setting. It stays until the user changes that setting: for the joiner, or
   * for every pair with this first sign. A pair drawn as one piece stays. */
  const legacy=['stackHorizontalOffset','stackVerticalSeparation','stackBaselineOffset'].some(k=>number(project.settings?.previewAdjustments?.[k],0)),changed=new Set(['-','+'].filter(op=>changedJoiner(live,op)||op==='-'&&legacy)),patterns=new Set(live.placements.filter(q=>q.useForAll).map(q=>JSON.stringify([q.op,q.first]))),follows=p=>changed.has(p.op)||patterns.has(JSON.stringify([p.op,p.first]));
  const pieces=[],pieceAt=new Map(),pieceOf=g=>{if(!pieceAt.has(g)){pieceAt.set(g,pieces.length);pieces.push(drawn(r.pieces.get(g)));}return pieceAt.get(g);};
  const compounds=[],seen=new Set(),replaced=new Set();let redrawn=0;
  // The preview takes only the extra signs that its text uses: `only` is that text.
  const written=only==null?null:new Set([...only.matchAll(/[A-Za-z]+\d*/g)].map(m=>m[0]).concat([...only])),wanted=s=>!written||s.names.some(n=>written.has(n)||(/[^A-Za-z0-9]/.test(n)&&only.includes(n)))||s.codepoints.some(c=>written.has(String.fromCodePoint(c)));
  const inText=x=>{if(!written||x.code==null)return true;const s=byCode.get(x.code);return !s||wanted(s);};
  const shown=x=>x.code!=null||wanted(extra.get(x.sign));let omitted=0,overlaps=0;
  // Each such pair takes one of 65,535 glyphs, and Extended needs about half
  // of them for characters. When a font has too many, one joiner's pairs go.
  const dropped=new Set(r.tooMany),many=op=>r.compounds.filter(c=>c.overlap&&!dropped.has(c.op)&&(!op||c.op===op)).length;
  for(const op of ['+','&','-'])if(many()>Math.max(0,Math.min(28000,33000-r.shapes-live.drawn.length))&&many(op))dropped.add(op);
  for(const c of live.importedCompounds===false?[]:r.compounds){
    if(c.overlap&&dropped.has(c.op))continue;
    if(!shown(c.first)||!shown(c.second))continue;
    const p={op:c.op,first:nameOf(c.first),second:nameOf(c.second)},key=JSON.stringify(p);if(!p.first||!p.second||seen.has(key))continue;seen.add(key);
    if(c.overlap){overlaps++;if(live.importedOverlaps===false||!inText(c.first)||!inText(c.second))continue;}
    if(own(p)||c.overlap&&follows(p)){replaced.add(c);continue;}
    // It stays as the font drew it, even if the user has redrawn one sign.
    if([c.first,c.second].some(x=>x.code!=null&&edited(byCode.get(x.code)))&&!c.overlap)redrawn++;
    const whole=c.overlap&&c.parts.every(q=>q.gid||byCode.get(q.code)?.artwork.contours);
    if(whole){compounds.push({...p,imported:true,advance:signWidth(c),parts:c.parts.map(q=>q.gid?{piece:pieceOf(q.gid),x:q.x,y:q.y}:{sign:byCode.get(q.code).names[0],x:q.x,y:q.y})});continue;}
    compounds.push({...p,imported:true,advance:signWidth(c),artwork:drawn(c.contours)});
  }
  // Forms for the first and second place. A redrawn sign leaves them.
  const halves=[],seconds=new Map();
  for(const h of live.importedCompounds===false?[]:r.halves){
    overlaps+=h.first.length*h.second.length;if(live.importedOverlaps===false)continue;
    const side=list=>list.filter(({ref})=>shown(ref)&&inText(ref)&&!(ref.code!=null&&edited(byCode.get(ref.code)))&&(ref.code!=null||all)).map(({ref,contours})=>({sign:nameOf(ref),artwork:drawn(contours)})).filter(x=>x.sign);
    if(changed.has(h.op))continue;
    const first=side(h.first).filter(x=>!patterns.has(JSON.stringify([h.op,x.sign]))),earlier=seconds.get(h.second),second=earlier==null?side(h.second):[];if(!first.length||earlier==null&&!second.length)continue;
    halves.push({op:h.op,advance:h.advance,first,...(earlier==null?{second}:{second_of:earlier}),...(h.shift?.some(Boolean)?{shift:h.shift}:{})});if(earlier==null)seconds.set(h.second,halves.length-1);
  }
  // Thousands of optional drawings, at ten glyphs each, do not fit in a font.
  const optional=(only!=null||r.manySigns?[]:r.optional).map(o=>({tag:o.tag,label:o.label,options:o.options,signs:o.signs.map(([a,b])=>[idOf(a),b.map(idOf)]).filter(([a,b])=>a&&b.every(Boolean)),characters:o.characters.map(([c,w,a])=>[c,w,drawn(a)])}));
  const list=[...extra.values()].filter(s=>needed.has(s)||(all&&wanted(s)&&(!r.manySigns||s.names.length||s.codepoints.length)));if(written)omitted=all?extra.size-list.length:0;
  const text=c=>c<127?`text:${String.fromCharCode(c)}`:byCode.get(c)?.names[0],kerning=r.kerning.map(([a,b,value])=>({left:text(a),right:text(b),value})).filter(q=>q.left&&q.right);
  return {rules:r,replaced,omitted,dropped,pieces,halves,nameOf,ownPair:(op,x,y)=>{const p={op,first:nameOf(x),second:nameOf(y)};return own(p)||follows(p);},signs:list,compounds,sequences:r.sequences.filter(q=>q.kind!=='sign'||live.importedCompounds!==false).map(q=>({codes:q.codes,kind:q.kind,advance:signWidth(q),artwork:drawn(q.contours)})),optional,kerning,names,codes:new Set(list.flatMap(s=>s.codepoints)),
    summary:{overlaps,compounds:compounds.length,signs:list.length,names:names.length,sequences:r.sequences.length,optional:r.optional.map(o=>({tag:o.tag,label:o.label,options:o.options})),kerning:kerning.length,replaced:replaced.size,redrawn,allSigns:extra.size,allNames:r.aliases.length+r.signs.reduce((n,s)=>n+s.names.length,0),allCompounds:r.halves.reduce((n,h)=>n+h.first.length*h.second.length,0)+r.compounds.length+r.sequences.filter(q=>q.kind==='sign').length}};
}
/* Joined characters and optional drawings need their characters in the font. */
export function limitToCharacters(input){
  const have=new Set([0x20,0x200D,0xF1995,0xF1996,...input.signs.flatMap(s=>s.codepoints),...input.text.map(t=>t.character.codePointAt(0)),...input.fractions.map(f=>f.codepoint),...(input.extras||[]).map(e=>e.codepoint)]);
  return {...input,sequences:input.sequences.filter(q=>q.codes.every(c=>have.has(c))),optional:input.optional.map(o=>({...o,characters:o.characters.filter(([c])=>have.has(c))})).filter(o=>o.signs.length||o.characters.length)};
}
/* ni pointing four more ways, as in the ASCII input standard. They have no
 * code. They are turned from the project's own ni, or Fairfax's drawings. */
const DIAGONAL=[['ni05',0xFFD72,45,['ni05','ni5','niv>','ni>v']],['ni06',0xFFD71,135,['ni06','ni6','ni^>','ni>^']],['ni07',0xFFD70,225,['ni07','ni7','ni^<','ni<^']],['ni08',0xFFD73,315,['ni08','ni8','niv<','ni<v']]];
/* ni points down; a drawing turned to the left by an angle, centred again. */
function turned(c,angle){
  const x=c.flat().map(p=>p[0]),y=c.flat().map(p=>p[1]),cx=(Math.min(...x)+Math.max(...x))/2,cy=(Math.min(...y)+Math.max(...y))/2,t=angle*Math.PI/180,cos=Math.cos(t),sin=Math.sin(t);
  const r=c.map(c=>c.map(([x,y,on])=>[(x-cx)*cos-(y-cy)*sin,(x-cx)*sin+(y-cy)*cos,on])),X=r.flat().map(p=>p[0]),Y=r.flat().map(p=>p[1]),dx=600-(Math.min(...X)+Math.max(...X))/2,dy=300-(Math.min(...Y)+Math.max(...Y))/2;
  return {contours:r.map(c=>c.map(([x,y,on])=>[Math.round(x+dx),Math.round(y+dy),on]))};
}
function diagonalNi({signs,extras,used,provenance,cache,fairfaxBytes,project}){
  const ni=signs.find(s=>s.id==='ni');if(!ni?.names.includes('ni'))return [];
  // The font's own drawing, under whichever name it has, serves all of them.
  used=new Set(used);for(const [,,,all] of DIAGONAL){const mine=extras.find(s=>s.names.some(n=>all.includes(n)));if(mine)for(const n of all)if(!used.has(n)){mine.names=[...mine.names,n];used.add(n);}}
  const own=provenance.ni!=='Fairfax reference',path=own&&!ni.artwork.contours,out=[];if(path)return [];
  const donor=own?null:cache.extract(fairfaxBytes,DIAGONAL.map(([id,cp])=>({id,codepoints:[cp],policy:'fixed'})));
  for(const [id,,angle,names] of DIAGONAL){
    const free=names.filter(n=>!used.has(n));if(!free.length)continue;let artwork=donor?.get(id);artwork=artwork&&art(artwork);
    if(!artwork){
      artwork=turned(ni.artwork.contours,angle);
    }
    out.push({id,names:free,codepoints:[],advance:1200,artwork,imported:true});
  }
  return out;
}
/* A name belongs to one sign, the first that has it. The model refuses a name
 * given twice, and no clash of names should stop a font from being made. */
function oneOwner(signs){
  const seen=new Set();
  return signs.map(s=>{const names=s.names.filter(n=>!seen.has(n)&&seen.add(n));return names.length===s.names.length?s:{...s,names:names.length||s.codepoints.length?names:[`i${s.id.replace(/\D/g,'')||signs.indexOf(s)}`]};});
}
export function buildLiveProject({manifest,slots,project,cache,sourceBytes,fairfaxBytes,reuse=null,live=liveSettings(project),characters=null,identity=null,engine=null,only=null}){
  const artwork=reuse||(()=>{
    const entries=liveEntries(manifest,slots,project);
    const {pool,provenance}=cache.pool(Object.values(entries).flat(),{project,sourceBytes,fairfaxBytes});
    return {entries,provenance,byId:new Map(pool.artwork.map(a=>[a.id,a]))};
  })();
  const {entries,provenance,byId}=artwork;
  const used=new Set(),names=new Map(),widened=[];
  const signs=entries.signs.map(e=>{
    const a=byId.get(e.id),id=e.id.replaceAll('-','');
    if(!(a.advance>0)&&a.contours.length)widened.push(e.id);
    const own=e.nameless?[]:[...(SPELLINGS[e.id]||[e.id])];own.forEach(n=>used.add(n));
    if(e.legacySlot!=null)names.set(e.legacySlot,own[0]);
    return {id,names:own,codepoints:e.codepoints,advance:signWidth(a),artwork:art(a),slot:e.legacySlot};
  });
  // A font can draw te and to one way and the corner brackets another way.
  for(const [id,cp] of [['te',0x300C],['to',0x300D]]){
    const s=signs.find(s=>s.id===id);if(!s||provenance[id]!=='imported')continue;
    const b=cache.extract(sourceBytes,[{id:`corner-${id}`,codepoints:[cp],policy:'fixed',exact:true}]).get(`corner-${id}`);
    if(!b?.contours.length||JSON.stringify([b.advance,b.contours])===JSON.stringify([byId.get(id).advance,byId.get(id).contours]))continue;
    s.codepoints=s.codepoints.filter(c=>c!==cp);signs.push({id:`corner${id}`,names:[],codepoints:[cp],advance:signWidth(b),artwork:art(b)});
  }
  for(const s of entries.text)if(s.legacySlot!=null)names.set(s.legacySlot,`text:${String.fromCodePoint(s.codepoints[0])}`);
  // A font with its own ni but no ni02 to ni04 gets its own ni, turned.
  const ni=signs.find(s=>s.id==='ni'),turns=[];
  if(theirs(provenance.ni)&&ni?.artwork.contours)for(const [id,angle] of [['ni02',90],['ni03',180],['ni04',270]]){const s=signs.find(s=>s.id===id);if(s&&!theirs(provenance[id])){s.artwork=turned(ni.artwork.contours,angle);s.advance=1200;turns.push(id);}}
  const later=new Set();
  // Aliases never replace a sign's own name.
  for(const s of signs)for(const alias of project.glyphs?.[s.slot]?.aliases||[]){
    if(!used.has(alias)&&/^[\x21-\x7e]+$/.test(alias)){s.names=[...s.names,alias];used.add(alias);}else if(!s.names.includes(alias))later.add(`the alias “${alias}”`);
  }
  for(const [id,more] of Object.entries(RARE_ALIASES)){const s=signs.find(s=>s.id===id);if(s)for(const n of more)if(!used.has(n)){s.names=[...s.names,n];used.add(n);}}
  used.add('zz');
  const kept=importedPart({engine,sourceBytes,core:cache.core,project,live,signs,used,provenance,only});
  // A sign that the imported font draws for its typed name is not missing.
  const typedToo=new Set(kept.rules?signs.filter(s=>s.codepoints.some(c=>kept.rules.typedOnly.has(c))).map(s=>s.id):[]);for(const id of typedToo)if(turns.includes(id))turns.splice(turns.indexOf(id),1);
  if(kept.rules?.longGlyphs.length)later.add(`the imported font’s long glyphs other than pi, such as ${kept.rules.longGlyphs.slice(0,3).map(n=>`${n}(…)`).join(', ')} (${kept.rules.longGlyphs.length} in all)`);
  // Names the imported font brought are taken too.
  kept.names.forEach(n=>used.add(n));
  signs.push({id:'zz',names:['zz','|'],codepoints:[0x3000],advance:1200});
  // The other spellings of the ASCII input standard, unless they are taken.
  const spell=(id,more)=>{const s=signs.find(s=>s.id===id);if(s?.names.length)for(const n of more)if(!used.has(n)){s.names=[...s.names,n];used.add(n);standard.push(n);}};
  const standard=[];spell('ni',['niv','ni01','ni1']);spell('ni02',['ni2']);spell('ni03',['ni3']);spell('ni04',['ni4']);spell('sewi02',['sewi2','sewi^']);spell('sewi',['sewi01']);
  const {layout,later:settings}=liveLayout(project,i=>names.get(i)||null,live,used);
  // Some fonts have no code for their long pi start, only the typed "pi(".
  if(live.importedOverlaps!==false&&live.importedCompounds!==false)for(const op of kept.dropped||[])later.add(`the imported font’s own pairs with “${op}”, which are too many for one font (they follow your settings for “${op}” instead)`);
  if(kept.rules?.manySigns)later.add(`the imported font’s optional drawings (${kept.rules.optional.map(o=>o.tag).slice(0,4).join(', ')} …), which are too many for one font`);
  const piArt=new Map(byId),piFrom={...provenance};
  if(kept.rules?.longPi)for(const [id,a] of [['long-pi-start',kept.rules.longPi.start],['long-pi-extension',kept.rules.longPi.extension]])
    if(a&&!['imported','edited'].includes(provenance[id])&&!['imported','edited'].includes(provenance['long-pi-start'])){piArt.set(id,{...byId.get(id),advance:a.advance,contours:a.contours.map(c=>c.map(([x,y,on])=>[x,y,!!on]))});piFrom[id]='imported';}
  const container=liveEnds({project,live,byId:piArt,provenance:piFrom,core:cache.core,layout,later:settings});
  const plain=(e,extra)=>{const a=byId.get(e.id);return {...extra,advance:a.advance,artwork:art(a)};};
  const diagonals=diagonalNi({signs,extras:kept.signs,used:new Set([...used,...kept.names]),provenance,cache,fairfaxBytes,project});
  return {
    input:limitToCharacters({
      identity:identity||{family:project.settings?.fontIdentity?.family||project.name||'Untitled',projectId:String(project.id||'untitled')},
      signs:oneOwner([...signs.map(({slot,...s})=>s),...diagonals,...kept.signs]),
      text:entries.text.map(e=>plain(e,{id:`x${e.codepoints[0].toString(16)}`,character:String.fromCodePoint(e.codepoints[0])})),
      fractions:entries.fractions.map((e,i)=>plain(e,{size:FRACTIONS[i][0],codepoint:e.codepoints[0]})),
      layout:{...layout,kerning:[...layout.kerning,...kept.kerning.filter(k=>!layout.kerning.some(q=>q.left===k.left&&q.right===k.right))]},ends:container.ends,
      sequences:kept.sequences,pieces:kept.pieces,halves:kept.halves,optional:kept.optional,importedNames:[...kept.names,...standard,...diagonals.flatMap(s=>s.names)],
      compounds:[...entries.drawn.filter(({pair:d})=>used.has(d.first)&&used.has(d.second)).map(e=>({op:e.pair.op,first:e.pair.first,second:e.pair.second,advance:1200,artwork:art(byId.get(e.id))})).filter(c=>c.artwork.contours),...kept.compounds],
      ...(characters?{extras:characters.extras.filter(e=>!kept.codes.has(e.codepoint)).map(e=>{const a=kept.rules?.shown.get(e.codepoint);return a&&!/\p{M}/u.test(String.fromCodePoint(e.codepoint))?{...e,advance:a.advance,artwork:{contours:a.contours}}:e;}),namedOnly:characters.namedOnly,codes:characters.codes}:{})
    }),
    drawings:container.drawings,lineSource:container.lineSource,
    names,provenance,artwork,kept,widened,turns,filled:sourceBytes?.length?{signs:entries.signs.filter(e=>!theirs(provenance[e.id])&&!turns.includes(e.id)&&!typedToo.has(e.id.replaceAll('-',''))).map(e=>e.nameless?null:(SPELLINGS[e.id]||[e.id])[0]).filter(Boolean),characters:entries.text.filter(e=>!theirs(provenance[e.id])).map(e=>String.fromCodePoint(e.codepoints[0]))}:null,later:[...later,...settings]
  };
}
