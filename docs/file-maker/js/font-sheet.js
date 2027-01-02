/* A PDF of the whole font. Page 1 is the SP Font Maker drawing sheet 5.0 (MIT,
 * Builtree and contributors) itself, filled in, so it can be imported; further
 * pages in the same grid show what it has no box for. Every sign is shaped and
 * drawn by the live preview's own model, as vector shapes. */
import {parseOfl} from './licensing.js';
import {openModel,loadLiveEngine,loadReference,referenceFor} from './live-font-preview.js?v=0.3.66-live.23';
import {buildLiveProject} from './live-font-project.js?v=0.3.66-live.23';
import {characterSettings,smallSet,characterInput} from './live-font-characters.js?v=0.3.66-live.23';
import {PreviewArtworkCache} from './shared-preview.js?v=0.3.66-live.23';
import {oldCompounds} from './live-font-convert.js?v=0.3.66-live.23';
import {nameRecords} from './live-font-build.js?v=0.3.66-live.23';
import {W,H,PITCH,LEFT,STEP,TOP,BAND,UNIT,ROWS,COLS,SHEET,LAST,TICKS,boxes} from './sheet-layout.js?v=0.3.66-live.23';
/* ---- A small PDF writer: Helvetica for labels, one shared shape per glyph. */
const WIDTHS=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
export const textWidth=(s,size)=>[...s].reduce((n,c)=>n+(WIDTHS[c.charCodeAt(0)-32]??556),0)*size/1000;
const num=v=>String(Math.round(v*1000)/1000),latin=s=>[...s].every(c=>{const n=c.charCodeAt(0);return n>31&&n<127||n>160&&n<256;});
const literal=s=>`(${[...s].map(c=>{const n=c.charCodeAt(0);return '()\\'.includes(c)?'\\'+c:n<127?c:`\\${n.toString(8)}`;}).join('')})`;
const utf16=s=>`<FEFF${Array.from({length:s.length},(_,i)=>s.charCodeAt(i).toString(16).padStart(4,'0')).join('')}>`;
function outline(d){
  let x=0,y=0;const out=[];
  for(const [,k,rest] of d.matchAll(/([MLQZ])([^MLQZ]*)/g)){
    const v=(rest.match(/-?\d+(?:\.\d+)?/g)||[]).map(Number);
    if(k==='Z')out.push('h');
    else if(k==='Q')for(let i=0;i+3<v.length;i+=4){const [a,b,c,e]=v.slice(i,i+4);out.push([x+(a-x)*2/3,y+(b-y)*2/3,c+(a-c)*2/3,e+(b-e)*2/3,c,e].map(num).join(' ')+' c');x=c;y=e;}
    else for(let i=0;i+1<v.length;i+=2){[x,y]=v.slice(i,i+2);out.push(`${num(x)} ${num(y)} ${k==='M'&&i===0?'m':'l'}`);}
  }
  return out.join('\n')+'\nf';
}
const deflate=async s=>new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
async function writePdf({pages,shapes,title,author,sheet,widths}){
  const encoder=new TextEncoder(),parts=[],at=[];let size=0;
  const put=b=>{const v=typeof b==='string'?encoder.encode(b):b;parts.push(v);size+=v.length;},object=(id,b,stream)=>{at[id]=size;put(`${id} 0 obj\n${b}`);if(stream){put('\nstream\n');put(stream);put('\nendstream');}put('\nendobj\n');};
  const ids=[...shapes.keys()],first=6,back=first+ids.length,page=back+sheet.objects.length;put('%PDF-1.5\n');put(new Uint8Array([37,226,227,207,211,10]));
  object(1,'<</Type/Catalog/Pages 2 0 R>>');object(2,`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_,i)=>`${page+2*i} 0 R`).join(' ')}]>>`);
  object(3,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');object(4,`<</Font<</F 3 0 R>>/XObject<<${ids.map((g,i)=>`/G${g} ${first+i} 0 R`).join('')}/Sheet ${back} 0 R>>>>`);
  object(5,`<</Title${utf16(title)}${author?`/Author${utf16(author)}`:''}/Creator(nanpa-linja-n Font Maker)/Keywords${utf16(`font-maker-widths ${JSON.stringify(widths)}`)}>>`);
  for(const [i,g] of ids.entries()){const {d,box}=shapes.get(g),s=await deflate(outline(d));object(first+i,`<</Type/XObject/Subtype/Form/BBox[${box.join(' ')}]/Filter/FlateDecode/Length ${s.length}>>`,s);}
  // The blank sheet: its own objects, renumbered.
  sheet.objects.forEach((o,i)=>{const d=o.d.replace(/@(\d+)@/g,(_,n)=>`${back+Number(n)} 0 R`),b=o.s&&Uint8Array.from(atob(o.s),c=>c.charCodeAt(0));object(back+i,b?d.replace(/>>\s*$/,`/Length ${b.length}>>`):d,b);});
  for(const [i,c] of pages.entries()){const s=await deflate(c);object(page+2*i,`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources 4 0 R/Contents ${page+2*i+1} 0 R>>`);object(page+2*i+1,`<</Filter/FlateDecode/Length ${s.length}>>`,s);}
  const start=size,n=at.length;put(`xref\n0 ${n}\n0000000000 65535 f \n${Array.from({length:n-1},(_,i)=>`${String(at[i+1]).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<</Size ${n}/Root 1 0 R/Info 5 0 R>>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts,{type:'application/pdf'});
}
/* Labels break between syllables, as on the sheet: kijete-santa-kalu. */
export function labelLines(text){
  const fits=(s,size)=>textWidth(s,size)<=PITCH-4;
  if(fits(text,25))return {size:25,lines:[text]};
  if(text==='kijetesantakalu')return {size:20,lines:['kijete-','santa-','kalu']};
  if(/^[a-z]+$/.test(text)){
    const parts=text.match(/[^aeiou]?[aeiou](?:n(?![aeiou]))?/g);
    if(parts?.join('')===text)for(const size of [25,20,17]){const lines=[''];for(const p of parts){const last=lines.at(-1);if(last&&!fits(last+p+'-',size))lines.push(p);else lines[lines.length-1]=last+p;}if(lines.length<=(size===25?2:3))return {size,lines:lines.map((l,i)=>i<lines.length-1?l+'-':l)};}
  }
  // A compound breaks after its joiner.
  const two=/^(.+[&+-])([^&+-]+)$/.exec(text);if(two)for(const size of [22,18,15])if(fits(two[1],size)&&fits(two[2],size))return {size,lines:[two[1],two[2]]};
  let size=25;while(size>9&&!fits(text,size))size--;
  if(size>=13)return {size,lines:[text]};
  const lines=[''];for(const c of text){if(!fits(lines.at(-1)+c,13))lines.push('');lines[lines.length-1]+=c;}
  return {size:13,lines:lines.length>3?[...lines.slice(0,2),lines[2].slice(0,-2)+'...']:lines};
}
class Page{
  constructor(sheet){this.s=sheet;this.out=[];}
  flip(y){return H-y;}
  box(x,y,w,h,grey,line){this.out.push(`${grey} G ${line} w [] 0 d ${num(x)} ${num(this.flip(y+h))} ${num(w)} ${num(h)} re S`);}
  line(x1,y1,x2,y2,grey,width=3,dash=''){this.out.push(`${grey} G ${width} w [${dash}] 0 d ${num(x1)} ${num(this.flip(y1))} m ${num(x2)} ${num(this.flip(y2))} l S`);}
  /* x is the left, middle or right of the text, by `align`. y is its baseline. */
  text(s,x,y,size,{grey=0,align=0,max=Infinity}={}){
    if(!s)return;
    if(!latin(s)){// Outside PDF's own letters: the font's.
      const m=this.s.model.shape(`"${s.replaceAll('"','')}"`),k=Math.min(size/1000,max/m.advance);this.draw(m.glyphs,x-m.advance*k*align,y,k);return;}
    while(size>8&&textWidth(s,size)>max)size-=.5;
    this.out.push(`BT ${grey} g /F ${num(size)} Tf ${num(x-textWidth(s,size)*align)} ${num(this.flip(y))} Td ${literal(s)} Tj ET`);
  }
  draw(glyphs,x,y,k){
    for(const g of glyphs)if(this.s.shape(g.gid))this.out.push(`q 0 g ${k.toFixed(7)} 0 0 ${k.toFixed(7)} ${num(x+g.x*k)} ${num(this.flip(y)+g.y*k)} cm /G${g.gid} Do Q`);
  }
  /* Text drawn by the font, with the middle of its room at x, y. */
  sign(typed,x,y,{k=UNIT,keep,middle=300}={}){const m=this.s.model.shape(typed),glyphs=keep?m.glyphs.filter(g=>keep.test(this.s.model.names[g.gid])):m.glyphs;this.draw(glyphs,x-m.advance*k/2,y+middle*k,k);}
  /* A letter, with the middle of its ink rather than of its width at x. */
  letter(typed,x,base,k=UNIT){const g=this.s.model.shape(typed).glyphs.filter(g=>this.s.shape(g.gid)),b=g.map(g=>[g.x+this.s.shape(g.gid).box[0],g.x+this.s.shape(g.gid).box[2]]);if(b.length)this.draw(g,x-(Math.min(...b.map(v=>v[0]))+Math.max(...b.map(v=>v[1])))/2*k,base,k);}
  /* A sign too wide or tall for its place is drawn smaller, not over others. */
  fitted(typed,x,y){
    const g=this.s.model.shape(typed).glyphs.filter(g=>this.s.shape(g.gid));if(!g.length)return false;
    const b=g.map(g=>{const v=this.s.shape(g.gid).box;return [g.x+v[0],g.y+v[1],g.x+v[2],g.y+v[3]];}),[x0,y0]=[0,1].map(i=>Math.min(...b.map(v=>v[i]))),[x1,y1]=[2,3].map(i=>Math.max(...b.map(v=>v[i]))),k=Math.min((PITCH-12)/(x1-x0),(BAND-50)/(y1-y0));this.shrunk=null;
    if(k>=UNIT&&Math.max(y1-300,300-y0)*UNIT<BAND/2-14)return false;{const fit=Math.min(k,UNIT);this.shrunk=[fit/UNIT,(x0+x1)/2,(y0+y1)/2];this.draw(g,x-(x0+x1)/2*fit,y+(y0+y1)/2*fit,fit);}return true;
  }
  band(row){this.box(42,TOP+STEP*row,1698,BAND,0,3);}
  guide(x,y,w=57,h=57){this.box(x-w/2,y-h/2,w,h,.86,3);this.line(x-w/2+3,y,x+w/2-3,y,.93,2,'3 3');this.line(x,y-h/2+3,x,y+h/2-3,.93,2,'3 3');}
  label(text,x,row){const {size,lines}=labelLines(text);lines.forEach((l,i)=>this.text(l,x,TOP+STEP*row+BAND+36+i*(size+1)-(lines.length>2?6:0),size,{align:.5}));}
  cell(row,col,item){const x=LEFT+PITCH*col,y=TOP+STEP*row+BAND/2;this.guide(x,y);if(item){if(item.letter)this.letter(item.typed,x,y+300*UNIT);else if(!this.fitted(item.typed,x,y))this.sign(item.typed,x,y);this.label(item.label,x,row);}}
}
function header(p,{family,author},page,pages){
  p.line(81,81,567,81,.84);p.text('nimi sitelen',324,109,20,{grey:.7,align:.5});p.text(family,324,72,42,{align:.5,max:478});
  p.text('tan',648,81,54,{align:.5});p.line(729,81,1215,81,.84);p.text('nimi mama',972,109,20,{grey:.7,align:.5});p.text(author,972,72,42,{align:.5,max:478});
  p.text('nanpa-linja-n.com Font Maker',1701,56,25,{align:1});p.text('Sheet design: wasokeli.github.io/sp-font-maker',1701,86,19,{align:1});if(pages>1)p.text(`${page} / ${pages}`,1701,109,18,{align:1,grey:.45});
}
/* Page 1: the sheet as its authors made it, with this font drawn in the boxes. */
function firstPage(p,info,others){
  p.out.push('q /Sheet Do Q');
  // Drawn round an empty space as wide as a sign: the sheet has its own "a".
  const place=(typed,keep,x,y,clip)=>{
    const m=p.s.model.shape(typed),at=m.glyphs.find(g=>p.s.model.names[g.gid]==='w_zz').x+600;
    if(clip)p.out.push(`q ${num(clip[0])} ${num(p.flip(clip[1]+clip[3]))} ${num(clip[2])} ${num(clip[3])} re W n`);p.draw(m.glyphs.filter(g=>keep.test(p.s.model.names[g.gid])),x-at*UNIT,y+300*UNIT,UNIT);if(clip)p.out.push('Q');};
  // What a drawing cannot show, for a sheet that comes back: widths, and how much a large sign was reduced.
  const W1=info.widths,spare=[...others],wide=t=>p.s.model.shape(t).advance,one=(typed,x,y,name=typed)=>{if(p.fitted(typed,x,y))W1[name]=[wide(typed),...p.shrunk.map(v=>Math.round(v*1e5)/1e5)];else{p.sign(typed,x,y);if(wide(typed)!==1200)W1[name]=[wide(typed)];}};
  for(const b of boxes()){
    if(b.kind==='sign')one(b.name,b.x,b.y);
    else if(b.kind==='letter'){const t=`"${b.name}"`,g=p.s.model.shape(t).glyphs.filter(g=>p.s.shape(g.gid));p.letter(t,b.x,b.y);if(g.length)W1[t]=[wide(t),Math.min(...g.map(g=>g.x+p.s.shape(g.gid).box[0]+1))];}
    else if(b.kind==='cartouche'){place('[zz]',/./,b.x,b.y);const m=p.s.model.shape('[zz]'),at=m.glyphs.find(g=>p.s.model.names[g.gid]==='w_zz').x;W1.cartouche=[at,m.advance-at-1200];}
    else if(b.kind==='long pi'){W1['long pi']=[p.s.model.shape('pi(zz)').glyphs.find(g=>p.s.model.names[g.gid]==='w_zz').x];place('pi(zz)',/./,b.x,b.y,[1440,TOP+STEP*6+3,88.5,BAND-6]);}
    else if(b.kind==='tally')place('[zz,]',/^tally/,b.x,b.y);
    else{const item=spare.shift();if(!item)continue;one(item.typed,b.x,b.y,item.label);const {size,lines}=labelLines(item.label);lines.forEach((l,i)=>p.text(l,b.x,b.label[1]+36+(i-(lines.length-1)/2)*(size+1)-(25-size)/3,size,{align:.5,max:74}));}
  }
  p.text(info.family,324,72,42,{align:.5,max:478});p.text(info.author,972,72,42,{align:.5,max:478});
  const [,x,y]=TICKS.find(t=>t[0]===info.license)||TICKS[0];p.line(x+5,y+14,x+11,y+21,0,3);p.line(x+11,y+21,x+23,y+5,0,3);
  return spare;
}
/* Everything the sheet has no box for, as titled sections of the same grid. */
function sections({input,kept},spare,placed,made){
  const out=[],unnamed=n=>/^i\d+$/.test(n);
  const lines=['toki! mi jan [sona, pona, kon,,]. mi sitelen e sitelen pona.','tomo pi(telo nasa) li lon ma pi(kasi mute) la, jan pi(pona lukin) li moku.','jan-pona toki-pona tomo-telo kala-lili ma-kasi | jan+pona tomo+lili lipu+sona | jan&nanpa sike&suno toki&ala','jan1/4 jan1/3 jan1/2 jan2/3 jan3/4 jan | [nanpa1/2 :1/2 wan tu luka nanpa1/2] zz1/2 [jan2/3, "ABC" pona]','te "The quick brown fox jumps over the lazy dog." to'];
  out.push({title:'The font in use',lines});
  if(placed.length)out.push({title:'Compounds placed or drawn for this font',items:placed});
  if(spare.length)out.push({title:'Other signs',items:spare});
  out.push({title:'Letters, digits and punctuation',items:Array.from({length:94},(_,i)=>String.fromCharCode(33+i)).map(c=>({typed:c==='"'?'"&quot;"':c==='\\'?'"&bsol;"':`"${c}"`,label:c,letter:true}))});
  const codes=new Map(input.signs.map(s=>[s.names[0],s])),part=n=>unnamed(n)&&codes.get(n)?.codepoints.length?String.fromCodePoint(codes.get(n).codepoints[0]):n;
  const mine=made?[]:input.signs.filter(s=>s.imported&&/g\d+$/.test(s.id)&&(s.names.some(n=>!unnamed(n))||s.codepoints.length)).map(s=>{const n=s.names.find(n=>!unnamed(n));return n?{typed:n,label:n}:{typed:String.fromCodePoint(s.codepoints[0]),label:`U+${s.codepoints[0].toString(16).toUpperCase()}`};});
  if(mine.length)out.push({title:'More signs from the imported font',items:mine});
  const seen=new Set(),pairs=[],laid=[];
  for(const c of input.compounds.filter(c=>c.imported)){const key=JSON.stringify(c.artwork);if(c.parts){const p=`${c.op}${c.parts.find(q=>q.piece!=null).piece}`;if(!seen.has(p)){seen.add(p);laid.push({typed:`${c.first}${c.op}${c.second}`,label:`${c.first}${c.op}${c.second}`});}continue;}if(seen.has(key)||[c.first,c.second].some(n=>unnamed(n)&&part(n)===n))continue;seen.add(key);const coded=[c.first,c.second].some(unnamed);if(coded)continue;pairs.push({typed:`${c.first}${c.op}${c.second}`,label:`${c.first}${c.op}${c.second}`});}
  const forms=(input.halves||[]).map(h=>({...h,second:h.second||input.halves[h.second_of].second})).sort((a,b)=>b.first.length-a.first.length);
  for(const [i,h] of forms.entries()){
    if(forms.findIndex(q=>q.op===h.op)!==i)continue;// one picture of each joiner
    if(h.op!=='-'&&input.halves.some(q=>q.op==='-'))continue;// the same forms
    const [a,b]=[h.first,h.second].map(l=>l.map(x=>x.sign).filter(n=>/^[a-z]+$/.test(n)&&n.length<8));
    out.push({title:`Pairs the imported font makes from two parts: some of ${(h.first.length*h.second.length).toLocaleString('en')}`,items:Array.from({length:Math.min(40,a.length)},(_,i)=>`${a[Math.floor(i*a.length/Math.min(40,a.length))]}${h.op}${b[(i*11+5)%b.length]}`).map(t=>({typed:t,label:t}))});
  }
  if(pairs.length)out.push({title:'Ready-made compounds from the imported font',items:pairs});
  if(laid.length)out.push({title:'Pairs the imported font lays over each other: one example of each kind',items:laid});
  return out;
}
/* The box to tick: the user's choice, or what the project's licence says. */
export const SHEET_LICENCES={ofl:'SIL Open Font License',cc0:'CC0 (public domain)',reserved:'All rights reserved',other:'Other'};
export function sheetLicence(project,sourceBytes,credits=nameRecords(sourceBytes)){
  const own=project.settings?.sheet?.licence;if(Object.hasOwn(SHEET_LICENCES,own))return own;
  const said=`${credits.get(13)||''} ${credits.get(0)||''}`,open=/open font licen[sc]e/i;
  return !sourceBytes?.length||project.licensing?.basis==='ofl-1.1'||open.test(said)||(!credits.get(13)&&!!parseOfl(project.licensing?.documents||[]))?'ofl':'other';
}
const blank=()=>fetch(new URL('../assets/sheet-5.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('The blank sheet could not be loaded.');return r.json();});
export async function buildFontSheet({project,slots,core,sourceBytes=new Uint8Array(),author='',engine=loadLiveEngine,reference=loadReference,onProgress=()=>{}}){
  if(!core)throw Error('The font tools have not loaded. Reload the page.');
  const [e,first]=await Promise.all([engine(),reference()]),cache=new PreviewArtworkCache(core);onProgress('Drawing the font sheet…');await new Promise(r=>setTimeout(r,0));
  const codes=[...new Set([...smallSet(characterSettings(project)),...Array.from(`${project.settings?.fontIdentity?.family||project.name||''}${author}`,c=>c.codePointAt(0)).filter(c=>c>0xa0)])],r=await referenceFor({reference:first,codes,sourceBytes,core}),characters=characterInput({codes,only:'small',named:r.named,cache,sourceBytes,fairfaxBytes:r.fairfaxBytes});
  const built=buildLiveProject({...r,project,slots,cache,sourceBytes,characters,engine:e}),model=openModel(e,built.input),shapes=new Map();
  try{
    const sheet={model,shape(gid){if(shapes.has(gid))return shapes.get(gid);const d=model.path(gid);let v=null;if(d&&/[MLQ]/.test(d)){const n=(d.match(/-?\d+(?:\.\d+)?/g)||[]).map(Number),x=n.filter((_,i)=>i%2===0),y=n.filter((_,i)=>i%2);v={d,box:[Math.floor(Math.min(...x))-1,Math.floor(Math.min(...y))-1,Math.ceil(Math.max(...x))+1,Math.ceil(Math.max(...y))+1]};shapes.set(gid,v);}return v;}};
    const credits=nameRecords(sourceBytes),family=project.settings?.fontIdentity?.family||project.name||'Untitled',info={widths:{},family,author:author.trim()||credits.get(9)||'',license:sheetLicence(project,sourceBytes,credits)};
    const made=project.sourceFont?.origin==='sheet';// its own signs were named on such a sheet
    // The designer's own signs first, then the standard signs with no box.
    const boxed=new Set([...SHEET.flat(),...LAST.flatMap(x=>x[0]),'te','to','zz','.',':']),custom=new Set(slots.filter(s=>s.customSlot).map(s=>s.codepoint)),label=s=>/^t[eo]0$/.test(s.names[0])?`U+${s.codepoints[0].toString(16).toUpperCase()}`:s.names[0];
    const rest=built.input.signs.filter(s=>s.names.length&&!s.names.some(n=>boxed.has(n))&&(made?!/^i\d+$/.test(s.names[0]):!(s.imported&&/g\d+$/.test(s.id)))).map(s=>({typed:s.names[0],label:label(s),own:s.codepoints.some(c=>custom.has(c)||(made&&c>=0xF19D0&&c<=0xF19FF))}));
    const others=[...rest.filter(s=>s.own),...rest.filter(s=>!s.own)];
    const placed=[...built.input.compounds.filter(c=>!c.imported),...built.input.layout.pairs].map(c=>{const t=`${c.first}${c.op}${c.second}`;return {typed:t,label:t};});
    const pages=[new Page(sheet)],spare=firstPage(pages[0],info,others);let row=ROWS;
    for(const s of sections({...built},spare,placed,made)){
      const list=s.lines||Array.from({length:Math.ceil(s.items.length/COLS)},(_,i)=>s.items.slice(i*COLS,(i+1)*COLS));
      list.forEach((items,i)=>{
        if(row===ROWS){pages.push(new Page(sheet));row=0;}
        const p=pages.at(-1),top=TOP+STEP*row;p.band(row);if(!i||!row)p.text(s.title+(i?' (continued)':''),58,top+27,19,{grey:.45});
        if(s.lines){const m=model.shape(items),k=Math.min(.07,1640/m.advance);p.draw(m.glyphs,71,top+BAND/2+300*k+8,k);p.text(items,71,top+BAND+34,22,{max:1640});}
        else items.forEach((item,c)=>p.cell(row,c,item));
        row++;
      });
    }
    pages.forEach((p,i)=>i?header(p,info,i+1,pages.length):0);
    let old=0;try{old=oldCompounds({project,slots,built,cache,manifest:r.manifest,sourceBytes,fairfaxBytes:r.fairfaxBytes}).items.length;}catch{/* reported in the preview */}
    return {blob:await writePdf({pages:pages.map(p=>p.out.join('\n')),shapes,sheet:await blank(),widths:info.widths,title:`${family} - sitelen pona font sheet`,author:info.author}),pages:pages.length,license:info.license,old};
  }finally{model.free();}
}
