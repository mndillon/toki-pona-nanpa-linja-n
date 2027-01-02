/* What an imported font can already do, so that the export does not lose it:
 * compounds and other characters it draws as one glyph, typed names of signs,
 * optional drawings (cv81 and the like), and kerning.
 * The font's tables only suggest what to try. HarfBuzz then shapes each
 * suggestion with the font itself, and what it draws is what is kept. */
const STANDARD=c=>(c>=0xF1900&&c<=0xF198C)||(c>=0xF19A0&&c<=0xF19BA);
const anySign=c=>STANDARD(c)||(c>=0xF19D0&&c<=0xF19FF);
const JOIN={0x200D:'&',0xF1995:'-',0xF1996:'+'};
const PRIVATE=c=>(c>=0xE000&&c<=0xF8FF)||c>=0xF0000;
const LATIN=new Set(['ff','fi','fl','ffi','ffl','fj','ffj','ft','fft','fb','fh','fk','tt','st','ct','sp','Th','ij','IJ','ck','ch','qu']);
const u16=(v,p)=>v.getUint16(p),u32=(v,p)=>v.getUint32(p);
function table(v,tag){for(let i=0;i<u16(v,4);i++){const p=12+i*16;if(String.fromCharCode(...[0,1,2,3].map(k=>v.getUint8(p+k)))===tag)return [u32(v,p+8),u32(v,p+12)];}return null;}
function coverage(v,p){const out=[],n=u16(v,p+2);if(u16(v,p)===1)for(let i=0;i<n;i++)out.push(u16(v,p+4+2*i));else for(let i=0;i<n;i++)for(let g=u16(v,p+4+6*i);g<=u16(v,p+6+6*i);g++)out.push(g);return out;}
/* Every ligature, wherever it is used. */
function substitutions(v){
  const t=table(v,'GSUB'),ligatures=[];if(!t)return ligatures;
  const list=t[0]+u16(v,t[0]+8);
  for(let i=0;i<u16(v,list);i++){
    const L=list+u16(v,list+2+2*i),kind=u16(v,L);
    for(let j=0;j<u16(v,L+4);j++){
      let p=L+u16(v,L+6+2*j),k=kind;if(k===7){k=u16(v,p+2);p+=u32(v,p+4);}
      if(k===4&&u16(v,p)===1)coverage(v,p+u16(v,p+2)).forEach((g,n)=>{const s=p+u16(v,p+6+2*n);for(let m=0;m<u16(v,s);m++){const l=s+u16(v,s+2+2*m),from=[g];for(let c=1;c<u16(v,l+2);c++)from.push(u16(v,l+2+2*c));ligatures.push([from,u16(v,l)]);}});
    }
  }
  return ligatures;
}
/* HarfBuzz's outline, scaled to 1200 per em, as TrueType points. A point that
 * is only implied by the two beside it is left out again. */
function contours(font,gid,k){
  const out=[];let c=null;
  for(const {type,values:q} of font.glyphToJson(gid)){
    if(type==='M'){c=[[q[0],q[1],1]];out.push(c);}else if(type==='L')c.push([q[0],q[1],1]);else if(type==='Q')c.push([q[0],q[1],0],[q[2],q[3],1]);else if(type==='C')return null;
  }
  return out.map(c=>{
    if(c.length>1&&c[0][0]===c.at(-1)[0]&&c[0][1]===c.at(-1)[1]&&c.at(-1)[2])c.pop();
    return c.filter((p,i)=>{const a=c[(i+c.length-1)%c.length],b=c[(i+1)%c.length];return !(p[2]&&!a[2]&&!b[2]&&(p[0]*2===a[0]+b[0]&&p[1]*2===a[1]+b[1])&&(p[0]%1||p[1]%1||k!==1));}).map(([x,y,on])=>[Math.round(x*k),Math.round(y*k),on]);
  }).filter(c=>c.length>1);
}
const text=codes=>String.fromCodePoint(...codes);
/* known: Map of typed name -> code, and the codes of signs this page has. */
export function importedRules({hb,bytes,known,codes,have=null}){
  // A sign code this project has no sign for is an extra sign of the font.
  const SIGN=c=>anySign(c)&&(!have||have.has(c));
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),face=new hb.Face(new hb.Blob(bytes.slice().buffer)),font=new hb.Font(face),upm=face.upem,k=1200/upm;
  // Never by chance: a "rand" feature is read separately below.
  const steady=new hb.Feature('rand',0),run=(s,features=[])=>{const b=new hb.Buffer();b.addText(s);b.guessSegmentProperties();hb.shape(font,b,[steady,...features]);const g=b.getGlyphInfos(),p=b.getGlyphPositions();return g.map((x,i)=>({gid:x.codepoint,dx:p[i].xOffset,dy:p[i].yOffset,w:p[i].xAdvance}));};
  const inks=new Map(),ink=g=>{let a=inks.get(g);if(a===undefined)inks.set(g,a=contours(font,g,k));return a;};
  /* The one visible glyph a text makes, or null. */
  const one=(s,features)=>{const r=run(s,features),seen=r.filter(x=>x.gid&&ink(x.gid)?.length);return seen.length===1&&!r.some(x=>!x.gid)&&!seen[0].dx&&!seen[0].dy?{gid:seen[0].gid,advance:Math.round(r.reduce((n,x)=>n+x.w,0)*k),contours:ink(seen[0].gid)}:null;};
  const cmap=new Map();for(const c of codes){const g=font.nominalGlyph(c);if(g)cmap.set(c,g);}
  // What a character looks like on its own. Some fonts always swap the glyph
  // of its code for another.
  const shown=new Map(),look=c=>shown.get(c)?.gid??cmap.get(c);
  for(const [c,g] of cmap)if(c>=0xA0&&!(c>=0xF1990&&c<=0xF199F)&&!JOIN[c]){const r=run(text([c]));if(r.length===1&&r[0].gid&&r[0].gid!==g&&!r[0].dx&&!r[0].dy&&ink(r[0].gid)?.length)shown.set(c,{gid:r[0].gid,advance:Math.round(r[0].w*k),contours:ink(r[0].gid)});}
  /* A standard sign that this font only draws for its typed name, such as ni<.
   * The name then stands in for the code. */
  const coded=new Set(cmap.values()),typedOnly=new Map(),alone=n=>run(n).length===1?one(n):null;// not a name with blank letters
  if(have)for(const [n,c] of known){if(n.length<2||c==null||cmap.has(c)||typedOnly.has(c))continue;const a=alone(n);if(a&&!coded.has(a.gid)){typedOnly.set(c,n);shown.set(c,a);}}
  const spelled=new Map();
  // The shortest and most ordinary code for each glyph.
  for(const [c,g] of cmap){const old=spelled.get(g);if(!old||(PRIVATE(old[0])&&!SIGN(old[0])&&(!PRIVATE(c)||SIGN(c))))spelled.set(g,[c]);}
  const ligatures=substitutions(v),tried=new Map();
  // A part of one ligature can be the result of another, such as a typed word.
  for(let round=0;round<3;round++){
    let more=false;
    for(const [from,to] of ligatures){const parts=from.map(g=>spelled.get(g));if(parts.every(Boolean)){const seq=parts.flat();if(seq.length<=40){tried.set(text(seq),seq);if(!spelled.has(to)){spelled.set(to,seq);more=true;}}}}
    if(!more)break;
  }
  // Fractions always scale a sign in this font, in every spelling. A font's own
  // drawing for "nanpa½" or "nanpa1/2" would leave "nanpa ½" a different size.
  let scaled=0;for(const s of [...tried.keys()])if(/[\u00bc-\u00be\u2150-\u215f\u2189\u2044]|\d\/\d/.test(s)&&/[^\d\/\u00bc-\u00be\u2150-\u215f\u2189\u2044]/.test(s)){tried.delete(s);scaled++;}
  // Features the text can ask for, with their names.
  const optional=[];
  const label=id=>{if(id==null||id===0xffff)return '';try{return face.getName(id,'en')||'';}catch{return '';}};
  const signs=[...cmap.keys()].filter(SIGN),out={signs:[],compounds:[],sequences:[],optional,aliases:[],kerning:[],renamed:[],pieces:new Map(),halves:[],typedOnly,longGlyphs:[],tooMany:[]};
  const extra=new Map();
  const codeOfGid=new Map();for(const [c,g] of cmap)if(PRIVATE(c)&&!SIGN(c)&&!(c>=(have?0xF1990:0xF1900)&&c<=(have?0xF199F:0xF19FF))&&!codeOfGid.has(g))codeOfGid.set(g,c);
  const signOf=new Map();for(const c of signs)if(!signOf.has(look(c)))signOf.set(look(c),c);for(const c of signs)if(!signOf.has(cmap.get(c)))signOf.set(cmap.get(c),c);for(const c of typedOnly.keys())if(!signOf.has(shown.get(c).gid))signOf.set(shown.get(c).gid,c);
  // Typed names, such as jan, akesi01, ni>^ or a whole phrase drawn as one.
  // Not "jan-" or "pi(": those are the start of something longer.
  const isName=s=>/^[A-Za-z][\x21-\x7e]*$/.test(s),fragment=s=>/[-+&(]$|[()[\]_=]/.test(s);
  /* An extra sign for a drawing, made once. */
  function signFor(a,name){
    const g=a.gid;let s=extra.get(g);
    if(!s){const code=codeOfGid.get(g);s={id:`i${name||''}g${g}`,gid:g,names:[],codepoints:code!=null?[code]:[],advance:a.advance||1200,contours:a.contours};extra.set(g,s);out.signs.push(s);}
    if(name&&!s.names.includes(name))s.names.push(name);return s;
  }
  const names=new Map();
  // ni pointing four more ways, which some fonts draw for the typed name only.
  for(const s of ['niv>','ni>v','ni^>','ni>^','ni^<','ni<^','niv<','ni<v','ni05','ni06','ni07','ni08']){const a=known.has(s)?null:alone(s);if(a&&!coded.has(a.gid)&&!signOf.has(a.gid))names.set(s,signFor(a,s));}
  // Typed names first, then everything drawn with them.
  const typed=[],longer=[];
  for(const [s] of [...tried].sort((a,b)=>a[0].length-b[0].length))if(isName(s)&&s.length>1&&!LATIN.has(s)&&!fragment(s)){
    const a=one(s);if(!a)continue;
    // Two names and a joiner make a compound, even where the font lists letters.
    const two=/^([^&+-]+)([&+-])([^&+-]+)$/.exec(s);if(two&&[two[1],two[3]].every(n=>known.has(n)||names.has(n))){typed.push([two,a,s]);continue;}
    const many=s.split(/([&+-])/);if(many.length>4&&many.every((n,i)=>i%2||known.has(n))){longer.push({codes:many.map((n,i)=>i%2?{'&':0x200D,'-':0xF1995,'+':0xF1996}[n]:known.get(n)),kind:'sign',advance:a.advance,contours:a.contours,text:s});continue;}
   const base=signOf.get(a.gid);
    if(known.has(s)){const want=look(known.get(s));if(want!==a.gid&&!(want==null&&base!=null&&base===known.get(s))&&JSON.stringify(ink(want)||null)!==JSON.stringify(a.contours))out.renamed.push({name:s,sign:base!=null?{code:base}:{sign:signFor(a)}});continue;}
    if(base!=null)out.aliases.push([s,base]);else names.set(s,signFor(a,s));
  }
  // Other drawings behind features. "rand" picks one by chance, which would
  // differ from place to place, so its drawings become an ordinary choice.
  const glyphCode=new Map();for(const [c,g] of cmap)if(!PRIVATE(c)&&!glyphCode.has(g))glyphCode.set(g,c);
  face.getTableFeatureTags('GSUB').forEach((tag,i,all)=>{
    if(ALWAYS.has(tag)||all.indexOf(tag)!==i||!/^[A-Za-z0-9]{4}$/.test(tag))return;
    const swaps=featureChanges(v,i);if(!swaps)return;
    const given=tag!=='rand'?tag:['cv79','cv78','cv77'].find(t=>!all.includes(t));if(!given)return;
    const signsOut=[],characters=[];
    for(const [g,to] of swaps){
      let list=tag==='rand'?to.filter(x=>x!==g):to;if(!list.length)continue;
      const drawing=g=>({gid:g,advance:Math.round(font.glyphHAdvance(g)*k),contours:ink(g)}),refer=g=>signOf.has(g)?{code:signOf.get(g)}:{sign:signFor(drawing(g))};
      // What the font really does with the feature on: a later rule of its own
      // can undo the change.
      const code=signOf.get(g)??glyphCode.get(g);if(tag!=='rand'&&code!=null){list=list.map((x,n)=>{const r=run(text([code]),[new hb.Feature(tag,n+1)]);return r.length===1&&r[0].gid?r[0].gid:x;});if(list.every(x=>x===(run(text([code]))[0]?.gid??g)))continue;}
      if(signOf.has(g)||extra.has(g))signsOut.push([refer(g),list.map(refer)]);
      else if(glyphCode.has(g)&&glyphCode.get(g)>32&&!(glyphCode.get(g)>=0xF1990&&glyphCode.get(g)<=0xF199F))list.forEach(x=>{if(ink(x))characters.push([glyphCode.get(g),Math.round(font.glyphHAdvance(x)*k),ink(x)]);});
    }
    const n=tag==='rand'?null:face.getFeatureNameIds('GSUB',i),options=(n?.paramUiLabelNameIds||[]).map(label);
    if(signsOut.length||characters.length)optional.push({tag:given,from:tag,label:tag==='rand'?'other drawings of jaki':label(n?.uiLabelNameId),options:options.every(Boolean)?options:[],signs:signsOut,characters});
  });
  for(const [[,x,op,y],a,text] of typed){const of=n=>known.has(n)?{code:known.get(n)}:{sign:names.get(n)};out.compounds.push({op,first:of(x),second:of(y),advance:a.advance,contours:a.contours,text});}
  out.sequences.push(...longer);const halves=[];
  // The standard name first: ni05 before niv>.
  for(const s of out.signs)s.names.sort((a,b)=>/^(ni|sewi)0\d$/.test(b)-/^(ni|sewi)0\d$/.test(a));
  // Two signs and a joiner where a sign has only a name, such as "akesi>".
  const joinOf=g=>Object.keys(JOIN).map(Number).find(c=>cmap.get(c)===g),signAs=g=>signOf.has(g)?{ref:{code:signOf.get(g)},...(typedOnly.has(signOf.get(g))?{named:true,codes:Array.from(typedOnly.get(signOf.get(g)),c=>c.codePointAt(0))}:{codes:[signOf.get(g)]})}:extra.get(g)?.names.length?{ref:{sign:extra.get(g)},codes:Array.from(extra.get(g).names[0],c=>c.codePointAt(0))}:null,mixed=new Set();
  for(const [from] of ligatures){
    const j=from.length===3?joinOf(from[1]):null;if(j==null)continue;const [x,y]=[signAs(from[0]),signAs(from[2])];if(!x||!y||!(x.ref.sign||y.ref.sign||x.named||y.named))continue;
    const seq=[...x.codes,j,...y.codes],s=text(seq),a=one(s);from.map(g=>spelled.get(g)).every(Boolean)&&mixed.add(text(from.flatMap(g=>spelled.get(g))));
    if(a&&!mixed.has(`done ${s}`)){mixed.add(`done ${s}`);out.compounds.push({op:JOIN[j],first:x.ref,second:y.ref,advance:a.advance,contours:a.contours,text:s});}
  }
  // Codes the standard leaves open, for signs that no typed name reaches.
  if(have)for(const [c,g] of cmap)if(c>=0xF198D&&c<=0xF19FF&&!(c>=0xF1990&&c<=0xF199F)&&!have.has(c)&&!extra.has(g)&&!signOf.has(g)&&ink(g)?.length)signFor({gid:g,advance:Math.round(font.glyphHAdvance(g)*k),contours:ink(g)});
  // Everything else drawn as one glyph.
  const signLike=c=>SIGN(c)||(codeOfGid.has(cmap.get(c))&&extra.has(cmap.get(c)));
  const refer=c=>SIGN(c)?{code:c}:{sign:extra.get(cmap.get(c))};
  for(const [s,seq] of tried){
    if(seq.length<2||isName(s)&&!LATIN.has(s)||seq.some(c=>c===0x2d||c===0x2b||c===0x26)&&seq.some(c=>c>0x7f))continue;
    if(seq.every(c=>c<0x7f)&&!LATIN.has(s))continue;// typed symbols such as ni^ are this page's own
    const inks=seq.filter(c=>!JOIN[c]);
    if(seq.some(c=>c>=0xF1990&&c<=0xF199F&&!JOIN[c]))continue;// containers and controls
    if(mixed.has(s))continue;
    const a=one(s);if(!a)continue;
    if(seq.length===3&&JOIN[seq[1]]&&signLike(seq[0])&&signLike(seq[2])){out.compounds.push({op:JOIN[seq[1]],first:refer(seq[0]),second:refer(seq[2]),advance:a.advance,contours:a.contours,text:s});continue;}
    if(seq.length===2&&seq.some(c=>c===0xF1995||c===0xF1996||c===0x200D)&&seq.some(c=>!JOIN[c]&&signLike(c))){halves.push(seq);continue;}
    const kind=LATIN.has(s)?'letters':inks.some(signLike)?'sign':'text';
    out.sequences.push({codes:seq,kind,advance:a.advance,contours:a.contours});
  }
  /* Some fonts draw a pair in two parts: a sign made for "jan and a joiner",
   * then the other sign over it. Each such pair is kept as one drawing. */
  const listed=new Set(out.compounds.map(c=>c.text)),holder=c=>run(text([c]))[0]?.gid;
  /* Others, such as fonts from SP Font Maker, have a form of every sign for the
   * first place and one for the second. Those are kept as forms, since any two
   * go together: 130 signs would be 17,000 pairs. */
  const formed=new Set(),places=[...signs.map(c=>({s:text([c]),ref:{code:c},gid:cmap.get(c)})),...[...typedOnly].map(([c,n])=>({s:n,ref:{code:c},gid:shown.get(c).gid})),...out.signs.filter(s=>s.names.length).map(s=>({s:s.names[0],ref:{sign:s},gid:s.gid}))];
  for(const j of new Set(halves.map(h=>JOIN[h[0]]?h[0]:h[1]))){
    const J=text([j]),pair=(x,y)=>{const r=run(x.s+J+y.s);return r.length===2&&r.every(g=>g.gid&&!g.dx&&!g.dy&&ink(g.gid)?.length)&&(r[0].w>0)!==(r[1].w>0)?r:null;};
    const probe=places.filter((_,i)=>i%Math.ceil(places.length/9)===0),most=(list,of)=>{const n=new Map();for(const x of list)if(x){const v=of(x);n.set(v,(n.get(v)||0)+1);}return [...n].sort((a,b)=>b[1]-a[1])[0]?.[0];};
    const first=places.map(x=>[x,most(probe.map(y=>pair(x,y)),r=>r[0].gid)]).filter(x=>x[1]!=null),second=places.map(y=>[y,most(probe.map(x=>pair(x,y)),r=>r[1].gid)]).filter(x=>x[1]!=null);
    if(first.length<3||second.length<3||!first.some(([x,g])=>g!==x.gid)||!second.some(([x,g])=>g!==x.gid))continue;
    // One of the two forms has all the width of the pair. The widths come from
    // shaped text: a shaper takes the width of some glyphs away.
    const pairs=first.flatMap(([x])=>probe.map(y=>pair(x,y))).concat(second.flatMap(([y])=>probe.map(x=>pair(x,y)))).filter(Boolean),wide=new Set(pairs.map(r=>`${r[0].w} ${r[1].w}`));if(wide.size!==1)continue;
    const [w1,w2]=[...wide][0].split(' ').map(Number),pen=Math.round(w1*k),advance=Math.round((w1+w2)*k),form=(a,dx)=>a.map(c=>c.map(([x,y,on])=>[x+dx,y,on]));
    formed.add(j);out.halves.push({op:JOIN[j],advance,first:first.map(([x,g])=>({ref:x.ref,contours:ink(g)})),second:second.map(([x,g])=>({ref:x.ref,contours:form(ink(g),pen)}))});
  }
  for(const half of halves){
    if(half.some(c=>formed.has(c)))continue;
    const first=!JOIN[half[0]],j=first?half[1]:half[0],joiner=holder(j);
    for(const c of signs){
      const seq=first?[...half,c]:[c,...half],s=text(seq);if(listed.has(s))continue;listed.add(s);
      const r=run(s);if(r.length!==2||r.some(x=>!x.gid||x.gid===joiner))continue;
      const where=[];let pen=0;const parts=[];for(const [i,x] of r.entries()){const a=ink(x.gid),at={x:Math.round((pen+x.dx)*k),y:Math.round(x.dy*k)};if(a?.length){const c=seq[i*2];where.push(x.gid===cmap.get(c)&&look(c)===x.gid?{...at,code:c}:{...at,gid:x.gid});}if(a)parts.push(a.map(c=>c.map(([px,py,on])=>[px+Math.round((pen+x.dx)*k),py+Math.round(x.dy*k),on])));pen+=x.w;}
      if(parts.length===2&&parts.every(p=>p.length))out.compounds.push({op:JOIN[j],first:refer(seq[0]),second:refer(seq[2]),advance:Math.round(pen*k),contours:parts.flat(),text:s,overlap:true,parts:where});where.forEach(p=>{if(p.gid)out.pieces.set(p.gid,ink(p.gid));});
    }
  }
  /* Other fonts choose both forms by looking at the neighbours, and may lower
   * or raise them. First signs that treat every second sign alike share one set
   * of forms. What does not fit a set is kept pair by pair. */
  const sides=places,old=new Set(halves.flat()),bases=[];let forms=0;
  for(const j of Object.keys(JOIN).map(Number)){
    if(!cmap.has(j)||formed.has(j)||old.has(j)||!sides.length)continue;const J=text([j]);
    const pair=(x,y)=>{let pen=0;const q=[];for(const g of run(x.s+J+y.s)){if(!g.gid)return null;if(ink(g.gid)?.length)q.push([g.gid,pen+g.dx,g.dy]);pen+=g.w;}
      // Side by side: the font does not join these two.
      const w=font.glyphHAdvance(x.gid);return q.length===2&&pen>0&&!(w>0&&q[1][1]>=w)?{first:q[0].join(),second:q[1].join(),q,pen}:null;};
    const probe=sides.filter((_,i)=>i%Math.ceil(sides.length/9)===0),sets=new Map();
    for(const x of sides){const r=probe.map(y=>pair(x,y)),some=r.filter(Boolean);if(some.length<probe.length/2||new Set(some.map(p=>`${p.first} ${p.pen}`)).size!==1)continue;const key=JSON.stringify([some[0].pen,r.map(p=>p?.second)]);sets.set(key,[...(sets.get(key)||[]),x]);}
    if([...sets.values()].flat().length<3)continue;
    const before=bases.length,single=[],done=[],put=(g,dx,dy)=>ink(g).map(c=>c.map(([x,y,on])=>[x+Math.round(dx*k),y+Math.round(dy*k),on]));
    for(const list of sets.values()){
      const grid=list.map(x=>sides.map(y=>pair(x,y))),second=[],at=[],first=new Map();let pen=null;
      grid.forEach((row,i)=>{const r=row.find(Boolean);first.set(list[i],r.q[0]);pen=r.pen;});
      sides.forEach((y,n)=>{const r=grid[0][n];if(r&&grid.every((row,i)=>row[n]&&row[n].second===r.second&&row[n].pen===pen&&row[n].first===first.get(list[i]).join())){second.push(y.ref);at.push([r.q[1][0],Math.round(r.q[1][1]*k),Math.round(r.q[1][2]*k)]);}else grid.forEach((row,i)=>{if(row[n])single.push([list[i],y,row[n]]);});});
      if(!second.length)continue;
      // The same second forms, all moved by the same amount, are kept once.
      const advance=Math.round(pen*k),from=b=>[at[0][1]-b.at[0][1],at[0][2]-b.at[0][2]];
      let base=bases.find(b=>b.advance===advance&&b.refs.length===second.length&&b.refs.every((x,i)=>x===second[i])&&(([dx,dy])=>at.every((p,i)=>p[0]===b.at[i][0]&&p[1]-b.at[i][1]===dx&&p[2]-b.at[i][2]===dy))(from(b)));
      if(!base){base={advance,refs:second,at,list:second.map((ref,i)=>({ref,contours:ink(at[i][0]).map(c=>c.map(([x,y,on])=>[x+at[i][1],y+at[i][2],on]))}))};bases.push(base);}
      done.push({op:JOIN[j],advance,first:list.map(x=>({ref:x.ref,contours:put(...first.get(x))})),second:base.list,shift:from(base)});
    }
    const size=done.reduce((n,h)=>n+h.first.length,0)+bases.slice(before).reduce((n,b)=>n+b.list.length,0);if(forms+size>3200||single.length>500){bases.length=before;out.tooMany.push(JOIN[j]);continue;}forms+=size;out.halves.push(...done);
    for(const [x,y,r] of single){const s=x.s+J+y.s;if(listed.has(s))continue;listed.add(s);const at=r.q.map(([gid,dx,dy])=>({gid,x:Math.round(dx*k),y:Math.round(dy*k)}));at.forEach(p=>out.pieces.set(p.gid,ink(p.gid)));out.compounds.push({op:JOIN[j],first:x.ref,second:y.ref,advance:Math.round(r.pen*k),contours:r.q.flatMap(q=>put(...q)),text:s,overlap:true,parts:at});}
  }
  // Long glyphs other than pi, such as awen(tomo): known, but not made yet.
  if(ink(font.nominalGlyph(40)))for(const [n,c] of known)if(/^[a-z]+$/.test(n)&&n!=='pi'&&cmap.has(c)){const a=run(n),b=run(`${n}(`);if(a.length===1&&b.length&&b[0].gid&&b[0].gid!==a[0].gid&&!b.some(g=>g.gid===font.nominalGlyph(40)))out.longGlyphs.push(n);}
  // A long pi drawn only for "pi(", with a line that has a code of its own.
  const opened=one('pi('),rail=cmap.get(0xF1994)??cmap.get(0xF1999);
  if(opened)out.longPi={start:opened,extension:rail&&ink(rail)?.length?{advance:0,contours:ink(rail)}:null};
  // Kerning between signs and between letters.
  if(table(v,'GPOS')||table(v,'kern')){
    const row=[...signs.map(c=>[c,'sign']),...[...cmap.keys()].filter(c=>c>32&&c<127).map(c=>[c,'text'])],alone=new Map(row.map(([c])=>[c,run(text([c]))]));
    for(const [a,p] of row)for(const [b,q] of row){if(p!==q)continue;const r=run(text([a,b]));if(r.length!==2||alone.get(a).length!==1||r[0].gid!==alone.get(a)[0].gid)continue;const d=Math.round((r[0].w-alone.get(a)[0].w)*k);if(d)out.kerning.push([a,b,d]);}
  }
  const once=new Set();out.sequences=out.sequences.filter(q=>{const key=q.codes.join();return !once.has(key)&&once.add(key);});out.unitsPerEm=upm;out.scaled=scaled;out.manySigns=out.signs.length>1500;out.shapes=cmap.size+10*out.signs.filter(s=>!out.manySigns||s.names.length||s.codepoints.length).length;out.shown=shown;return out;
}
/* Features that are always on, or that this font replaces with its own. */
const ALWAYS=new Set(['ccmp','locl','rlig','liga','clig','calt','rclt','rvrn','mark','mkmk','kern','dist','abvs','blws','init','medi','fina','isol','vert','vrt2','aalt','frac','numr','dnom','dlig','hlig']);
/* What one feature changes, glyph by glyph; null if it does anything else. */
function featureChanges(v,index){
  const t=table(v,'GSUB')[0],fl=t+u16(v,t+6),list=t+u16(v,t+8),f=fl+u16(v,fl+2+6*index+4),out=new Map();
  for(let j=0;j<u16(v,f+2);j++){
    const L=list+u16(v,list+2+2*u16(v,f+4+2*j));
    for(let s=0;s<u16(v,L+4);s++){
      let p=L+u16(v,L+6+2*s),k=u16(v,L);if(k===7){k=u16(v,p+2);p+=u32(v,p+4);}
      if(k!==1&&k!==3)continue;
      coverage(v,p+u16(v,p+2)).forEach((g,n)=>{
        if(out.has(g))return;
        if(k===1){out.set(g,[u16(v,p)===1?(g+v.getInt16(p+4))&0xffff:u16(v,p+6+2*n)]);return;}
        const a=p+u16(v,p+6+2*n),to=[];for(let m=0;m<u16(v,a);m++)to.push(u16(v,a+2+2*m));out.set(g,to);
      });
    }
  }
  return out.size?out:null;
}

/* The "no harm" check: whatever the imported font draws, the finished font
 * must draw too. `skip` tells which differences the user asked for. */
export function compareWithImported({hb,bytes,ttf,rules,codes,edited=new Set(),replaced=new Set(),literal=false,dropped=new Set(),parts={compounds:true,signs:true},own=()=>false,nameOf=()=>null}){
  const open=b=>{const face=new hb.Face(new hb.Blob(b.slice().buffer)),font=new hb.Font(face),k=1200/face.upem,inks=new Map();return {font,k,ink:g=>{let a=inks.get(g);if(a===undefined)inks.set(g,a=contours(font,g,k));return a;}};},A=open(bytes),B=open(ttf);
  const plain=new hb.Feature('rand',0),draw=(F,s,f)=>{const b=new hb.Buffer();b.addText(s);b.guessSegmentProperties();hb.shape(F.font,b,[plain,...(f||[])]);let pen=0;const ink=[],p=b.getGlyphPositions();b.getGlyphInfos().forEach((g,i)=>{const c=F.ink(g.codepoint);if(c?.length)ink.push([Math.round((pen+p[i].xOffset)*F.k),Math.round(p[i].yOffset*F.k),c]);pen+=p[i].xAdvance;});return {ink,width:Math.round(pen*F.k)};};
  // The same curve may start at another point, or spell out points that the
  // curves beside them already imply. Neither changes what is drawn.
  const tidy=new WeakMap(),shape=a=>{const key=a[0]||a;let r=tidy.get(key);if(!r)tidy.set(key,r=a.map(c=>{
    const d=c.filter((p,i)=>{const m=c[(i+c.length-1)%c.length],n=c[(i+1)%c.length];return !(p[2]&&!m[2]&&!n[2]&&Math.abs(p[0]*2-m[0]-n[0])<=4&&Math.abs(p[1]*2-m[1]-n[1])<=4);});return d.length?d:c;}));return r;};
  const near=(p,q)=>Math.abs(p[0]-q[0])<=2&&Math.abs(p[1]-q[1])<=2&&p[2]===q[2];
  const loop=(c,d)=>c.length===d.length&&d.some((_,o)=>c.every((p,j)=>near(p,d[(j+o)%d.length])));
  // Two points make a line with nothing inside it: no ink.
  const inked=a=>a.filter(c=>c.length>2||c.every(p=>!p[2]));
  const sameInk=(a,b)=>{if(a===b)return true;a=inked(a);b=inked(b);if(a.length!==b.length)return false;const x=shape(a),y=shape(b);return x.every((c,i)=>loop(c,y[i]));};
  const same=(a,b,free)=>a.ink.length===b.ink.length&&(free||Math.abs(a.width-b.width)<=1)&&a.ink.every((x,i)=>Math.abs(x[0]-b.ink[i][0])<=1&&Math.abs(x[1]-b.ink[i][1])<=1&&sameInk(x[2],b.ink[i][2]));
  // Two parts of the old font are one drawing in the new one.
  const flat=a=>({width:a.width,ink:a.ink.length?[[0,0,a.ink.flatMap(([x,y,c])=>c.map(q=>q.map(([px,py,on])=>[px+x,py+y,on])))]]:[]});
  const out={missing:[],checked:{characters:0,names:0,compounds:0,sequences:0,optional:0,kerning:0},yours:0,different:[]};
  const test=(kind,label,s,f,f2=f,was=s,whole=false,width=false)=>{out.checked[kind]++;const a=draw(A,was,f);if(!a.ink.length&&kind==='characters')return;const b=draw(B,s,f2);if(!same(whole?flat(a):a,whole?flat(b):b,width||(!a.width&&kind!=='characters')))out.different.push({kind,text:label||s});};
  const mine=x=>x.code!=null&&edited.has(x.code),char=x=>x.code!=null?rules.typedOnly.get(x.code)||String.fromCodePoint(x.code):x.sign.codepoints.length?String.fromCodePoint(x.sign.codepoints[0]):x.sign.names[0];
  const nameOnly=x=>x.sign?!x.sign.codepoints.length:rules.typedOnly.has(x.code);
  const ascii=new Set();for(let c=33;c<127;c++)ascii.add(A.font.nominalGlyph(c));
  for(const c of codes){if(c<32||(c>=0x7F&&c<0xA0)||c>=0xF1990&&c<=0xF199F||c===0x200D)continue;/* not control codes */if(edited.has(c)){out.yours++;continue;}const s=String.fromCodePoint(c);if(!B.font.nominalGlyph(c)&&A.ink(A.font.nominalGlyph(c))?.length)out.missing.push(c);/* ASCII is typed text here: names above, plain letters in Literal. */if(c>0x7f&&!ascii.has(A.font.nominalGlyph(c))&&A.font.nominalGlyph(c)&&B.font.nominalGlyph(c)){const none=anySign(c)&&!A.font.glyphHAdvance(A.font.nominalGlyph(c));if(none&&A.ink(A.font.nominalGlyph(c))?.length)out.widened=[...(out.widened||[]),c];/* An accent is drawn on something: here, a space or a sign. */const base=/\p{M}/u.test(s)&&[0xA0,0xF196C].find(b=>A.font.nominalGlyph(b)&&B.font.nominalGlyph(b)&&!edited.has(b)),on=base?String.fromCodePoint(base)+s:s;test('characters',s,on,undefined,undefined,on,/\p{M}/u.test(s),none);}}
  if(!literal){
    if(parts.signs){for(const s of rules.signs)for(const n of s.names)test('names',n,n);for(const [n,c] of rules.aliases)if(edited.has(c))out.yours++;else test('names',n,n);for(const {name} of rules.renamed)test('names',name,name);}
    for(const [c,n] of rules.typedOnly)if(edited.has(c))out.yours++;else test('names',n,n);
    for(const [a,b] of rules.kerning)if(edited.has(a)||edited.has(b))out.yours++;else if(a>127)test('kerning','',String.fromCodePoint(a,b));
  }
  const spelt=new Map(),typed=x=>{if(x.sign)return x.sign.names[0];if(rules.typedOnly.has(x.code))return rules.typedOnly.get(x.code);if(!spelt.has(x.code)){const n=nameOf(x),r=n?draw(A,n,[]):null,c=draw(A,String.fromCodePoint(x.code),[]);spelt.set(x.code,r&&same(r,c)?n:null);}return spelt.get(x.code);};
  if(parts.compounds)for(const c of rules.compounds){if(c.overlap&&(parts.overlaps===false||dropped.has(c.op)))continue;if(c.overlap&&(mine(c.first)||mine(c.second))){out.yours++;continue;}const s=char(c.first)+{'&':'\u200d','-':'\u{f1995}','+':'\u{f1996}'}[c.op]+char(c.second);if(replaced.has(c)){out.yours++;continue;}if([c.first,c.second].some(nameOnly)){const [p,q]=literal||!parts.signs?[]:[typed(c.first),typed(c.second)];if(p&&q)test('compounds','',p+c.op+q,[],[],undefined,c.overlap);continue;}test('compounds','',s,[],[],c.text,c.overlap);}
  // Every first sign with every second, except pairs with a drawing of their own.
  const ready=new Set(rules.compounds.filter(c=>!c.overlap).map(c=>char(c.first)+c.op+char(c.second)));
  if(parts.compounds&&parts.overlaps!==false)for(const h of rules.halves)for(const {ref:x} of h.first)for(const {ref:y} of h.second){
    if([x,y].some(r=>nameOnly(r)&&(literal||!parts.signs)))continue;
    const [a,b]=[char(x),char(y)];if(!a||!b)continue;if(ready.has(a+h.op+b))continue;if(mine(x)||mine(y)||own(h.op,x,y)){out.yours++;continue;}
    // A sign that has only a name is typed, so the other one is typed too.
    if(![x,y].some(nameOnly)){test('compounds','',a+{'&':'\u200d','-':'\u{f1995}','+':'\u{f1996}'}[h.op]+b,[],[],undefined,true);continue;}
    const [p,q]=[typed(x),typed(y)];if(p&&q)test('compounds','',p+h.op+q,[],[],undefined,true);
  }
  const has=c=>c===0x200D||B.font.nominalGlyph(c);
  for(const q of rules.sequences)if(q.codes.every(has)&&(q.kind!=='sign'||parts.compounds))test('sequences','',String.fromCodePoint(...q.codes),[],[],q.text||String.fromCodePoint(...q.codes));
  for(const o of rules.manySigns?[]:rules.optional){
    const of=n=>[new hb.Feature(o.from,n)],to=n=>[new hb.Feature(o.tag,n)];if(o.from!==o.tag)continue;// "rand" has nothing fixed to compare with
    for(const [a,list] of o.signs)list.forEach((x,i)=>{if(mine(a)||mine(x)){out.yours++;return;}/* It has neither a code nor a name to type. */if(!char(a))return;test('optional',`${char(a)} ${o.tag} ${i+1}`,char(a),of(i+1),to(i+1));});
    for(const c of new Set(o.characters.map(x=>x[0])))if(has(c)&&c>127)test('optional',`${String.fromCodePoint(c)} ${o.tag}`,String.fromCodePoint(c),of(1),to(1));
  }
  return out;
}
