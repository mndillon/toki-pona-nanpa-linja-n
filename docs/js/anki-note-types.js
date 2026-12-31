/* Anki note-type rules shared by import, study, editing and export.
 *
 * Everything here is data handling: no DOM, no network, no dynamic code. A
 * deck's own scripts, styles and image-occlusion templates are never stored or
 * emitted; image occlusion is exported with the fixed template defined below. */
import {entities} from './anki-interchange-html.js?v=123';

const fail=message=>{throw Error('Anki note: '+message);};
const plainName=s=>typeof s==='string'&&/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,199}\.(?:png|jpe?g|webp|gif)$/i.test(s)&&!s.includes('..');

// ---------------------------------------------------------------- Cloze text
// Follows Anki's parser: nesting, several numbers ({{c1,2::…}}) and hints.
const MAX_CLOZE_DEPTH=8;
export function parseCloze(raw){
  const root={children:[]},stack=[root];let at=0;
  const text=s=>{
    if(!s)return;const node=stack.at(-1);
    if(node!==root){const cut=s.indexOf('::');if(cut>=0){node.hint=s.slice(cut+2);s=s.slice(0,cut);if(!s)return;}}
    node.children.push(s);
  };
  for(const m of String(raw).matchAll(/\{\{c(\d{1,3}(?:,\d{1,3})*)::|\}\}/g)){
    if(m[1]===undefined&&stack.length===1)continue; // an ordinary "}}" outside a deletion
    text(raw.slice(at,m.index));at=m.index+m[0].length;
    if(m[1]!==undefined){
      if(stack.length>MAX_CLOZE_DEPTH)fail('cloze deletions are nested too deeply');
      const node={ords:m[1].split(',').map(Number),children:[],hint:''};stack.at(-1).children.push(node);stack.push(node);
    }else stack.pop();
  }
  if(stack.length>1)fail('a cloze deletion is not closed');
  text(raw.slice(at));return root.children;
}
const walkCloze=(nodes,visit)=>{for(const n of nodes)if(typeof n!=='string'){visit(n);walkCloze(n.children,visit);}};
// Zero-based card ordinals. c0 is valid in image occlusion but makes no card.
export function clozeOrds(raw){
  const found=new Set();walkCloze(parseCloze(raw),n=>{for(const o of n.ords)if(o>0)found.add(o-1);});
  return [...found].sort((a,b)=>a-b);
}
// rich: mark the gap as Anki does, so the deck's own .cloze style applies.
export function renderCloze(raw,ord,back,rich=false){
  const mark=s=>rich?`<span class="cloze">${s}</span>`:s;
  let matched=false;
  const render=nodes=>nodes.map(n=>{
    if(typeof n==='string')return n;
    if(!n.ords.includes(ord+1))return render(n.children);
    matched=true;return mark(back?render(n.children):'['+(n.hint||'…')+']');
  }).join('');
  const out=render(parseCloze(raw));
  if(!matched)fail('this card has no matching cloze deletion');
  return out;
}

// Anki treats a field holding only line breaks or spaces as empty.
export const fieldFilled=v=>String(v??'').replace(/<\/?(?:br|div)\b[^>]*>|&nbsp;|\s/gi,'')!=='';

// ----------------------------------------------------------- Image occlusion
const SHAPE_KEYS={rect:['left','top','width','height','angle'],ellipse:['left','top','rx','ry','angle'],polygon:['points','angle'],text:['left','top','scale','fs','angle','text']};
const MAX_SHAPES=200,MAX_POINTS=500;
const finite=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
function validShape(s){
  if(!s||typeof s!=='object'||Array.isArray(s)||!Object.hasOwn(SHAPE_KEYS,s.type)||typeof s.active!=='boolean')fail('invalid occlusion shape');
  const allowed=SHAPE_KEYS[s.type],out={type:s.type,active:s.active};
  if(Object.keys(s).some(k=>k!=='type'&&k!=='active'&&!allowed.includes(k)))fail('invalid occlusion shape property');
  for(const k of allowed){
    if(k==='points'){
      if(!Array.isArray(s.points)||s.points.length<3||s.points.length>MAX_POINTS||!s.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>finite(n,-1,2))))fail('invalid occlusion polygon');
      out.points=s.points.map(p=>[p[0],p[1]]);
    }else if(k==='text'){
      if(typeof s.text!=='string'||!s.text||s.text.length>500||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s.text))fail('invalid occlusion label');out.text=s.text;
    }else if(s[k]!==undefined){
      const [lo,hi]=k==='angle'?[-3600,3600]:k==='scale'?[0,100]:[-1,2];
      if(!finite(s[k],lo,hi))fail('invalid occlusion number');out[k]=s[k];
    }else if(!['angle','scale','fs'].includes(k))fail('incomplete occlusion shape');
  }
  return out;
}
export function validOcclusion(t){
  if(Object.keys(t).some(k=>!['kind','filename','reveal','shapes'].includes(k))||!plainName(t.filename)||typeof t.reveal!=='boolean'||!Array.isArray(t.shapes)||!t.shapes.length||t.shapes.length>MAX_SHAPES)fail('invalid image occlusion');
  return {kind:'occlusion',filename:t.filename,reveal:t.reveal,shapes:t.shapes.map(validShape)};
}
const escapeAttribute=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
// Internal markup only. It is never written to a package: Anki receives the
// original fields and its own occlusion template instead.
export function occlusionHtml(token){const t=validOcclusion(token);return `<img src="${t.filename}" data-nln-occlusion="${escapeAttribute(JSON.stringify({reveal:t.reveal,shapes:t.shapes}))}">`;}
export function readOcclusionHtml(rest,decode){
  const m=/^<img src="([^"<>]+)" data-nln-occlusion="([^"<>]+)">/.exec(rest);if(!m)return null;
  const token=validOcclusion({kind:'occlusion',filename:m[1],...JSON.parse(decode(m[2]))});
  if(occlusionHtml(token)!==m[0])fail('image occlusion markup is not canonical');
  return {token,length:m[0].length};
}
// {{c1::image-occlusion:rect:left=.1:top=.2:width=.3:height=.4:oi=1}}
export function parseOcclusions(field){
  const shapes=[];
  for(const node of parseCloze(field)){
    if(typeof node==='string')continue;
    const parts=entities(node.children.map(c=>typeof c==='string'?c:'').join('')+(node.hint?'::'+node.hint:'')).split(/(?<!\\):/).map(p=>p.replaceAll('\\:',':'));
    if(parts[0]!=='image-occlusion'||!Object.hasOwn(SHAPE_KEYS,parts[1]))fail('unsupported image occlusion shape');
    const shape={type:parts[1]};let hideInactive=false;
    for(const part of parts.slice(2)){
      const cut=part.indexOf('='),key=part.slice(0,cut),value=part.slice(cut+1);if(cut<1)continue;
      if(key==='oi')hideInactive=value==='1';
      else if(key==='points')shape.points=value.trim().split(/\s+/).map(p=>p.split(',').map(Number));
      else if(key==='text')shape.text=value;
      else if(SHAPE_KEYS[shape.type].includes(key))shape[key]=Number(value);
      // Colours and other presentation details are not needed to draw a mask.
    }
    validShape({...shape,active:false});shapes.push({ords:node.ords,hideInactive,shape});
    if(shapes.length>MAX_SHAPES)fail('too many occlusion shapes');
  }
  if(!shapes.length)fail('image occlusion note without shapes');
  return shapes;
}
// What one card shows: its own mask, plus the others when the note hides all.
export function occlusionToken(field,filename,ord,reveal){
  const drawn=parseOcclusions(field).map(({ords,hideInactive,shape})=>({...shape,active:ords.includes(ord+1),keep:hideInactive||shape.type==='text'})).filter(s=>s.active||s.keep).map(({keep,...s})=>s);
  if(!drawn.some(s=>s.active))fail('this card has no matching occlusion shape');
  return validOcclusion({kind:'occlusion',filename,reveal,shapes:drawn});
}

// Recognise Anki's image-occlusion note type from its structure. Field names
// may be translated or renamed. The script itself is discarded.
export function occlusionDefinition(model){
  if(model?.type!==1||model.tmpls?.length!==1)return null;
  const {qfmt:q,afmt:a}=model.tmpls[0],names=[...model.flds].sort((x,y)=>x.ord-y.ord).map(f=>f.name);
  if(typeof q!=='string'||typeof a!=='string'||!q.includes('image-occlusion-container')||!/anki\.imageOcclusion\.setup\(/.test(q))return null;
  const occlusion=names.indexOf(/\{\{cloze:([^{}]+)\}\}/.exec(q)?.[1]);
  const image=names.indexOf(/image-occlusion-container"?\s*>\s*\{\{([^{}:#^/]+)\}\}/.exec(q)?.[1]);
  const shown=s=>[...s.matchAll(/\{\{([^{}:#^/]+)\}\}/g)].map(m=>names.indexOf(m[1])).filter(i=>i>=0&&i!==image);
  if(occlusion<0||image<0||occlusion===image)return null;
  const front=shown(q),back=shown(a).filter(i=>!front.includes(i));
  if(front.length>1||back.length>1)return null; // customised layout: map manually
  return {occlusion,image,header:front[0]??-1,extra:back[0]??-1};
}
export const validOcclusionFields=(o,count)=>!!o&&Object.keys(o).length===4&&['occlusion','image'].every(k=>Number.isInteger(o[k])&&o[k]>=0&&o[k]<count)&&o.occlusion!==o.image&&['header','extra'].every(k=>Number.isInteger(o[k])&&o[k]>=-1&&o[k]<count);
// The template text below and OCCLUSION_CSS are copied from Anki
// (https://github.com/ankitects/anki), copyright Ankitects Pty Ltd and
// contributors, GNU AGPL version 3 or later. Anki needs them to show these notes.
// Anki's stock template. It is the only script this application ever exports,
// it is constant, and nothing from a deck is inserted except field names that
// were already checked for template and HTML characters.
export function occlusionTemplates(names,o){
  const header=o.header<0?'':`{{#${names[o.header]}}}<div>{{${names[o.header]}}}</div>{{/${names[o.header]}}}\n`;
  const extra=o.extra<0?'':`{{#${names[o.extra]}}}<div>{{${names[o.extra]}}}</div>{{/${names[o.extra]}}}\n`;
  const body=`${header}<div style="display: none">{{cloze:${names[o.occlusion]}}}</div>
<div id="err"></div>
<div id="image-occlusion-container">
    {{${names[o.image]}}}
    <canvas id="image-occlusion-canvas"></canvas>
</div>
<script>
try {
    anki.imageOcclusion.setup();
} catch (exc) {
    document.getElementById("err").innerHTML = \`Error loading image occlusion. Is your Anki version up to date?<br><br>\${exc}\`;
}
</script>
`;
  return {qfmt:body,afmt:`${body}
<div><button id="toggle">Toggle Masks</button></div>
${extra}`};
}
export const OCCLUSION_CSS=`#image-occlusion-canvas {
    --inactive-shape-color: #ffeba2;
    --active-shape-color: #ff8e8e;
    --inactive-shape-border: 1px #212121;
    --active-shape-border: 1px #212121;
    --highlight-shape-color: #ff8e8e00;
    --highlight-shape-border: 1px #ff8e8e;
}

.card {
    font-family: arial;
    font-size: 20px;
    text-align: center;
    color: black;
    background-color: white;
}
`;

// ------------------------------------------------- Note types created here
const ANSWER='{{FrontSide}}\n\n<hr id=answer>\n\n';
export const CREATABLE_NOTE_TYPES=Object.freeze({
  basic:{label:'Basic',names:['Front','Back'],templates:[['Card 1','{{Front}}',ANSWER+'{{Back}}']]},
  reversed:{label:'Basic (and reversed card)',names:['Front','Back'],templates:[['Card 1','{{Front}}',ANSWER+'{{Back}}'],['Card 2','{{Back}}',ANSWER+'{{Front}}']]},
  optional:{label:'Basic (optional reversed card)',names:['Front','Back','Add Reverse'],templates:[['Card 1','{{Front}}',ANSWER+'{{Back}}'],['Card 2','{{#Add Reverse}}{{Back}}{{/Add Reverse}}',ANSWER+'{{Front}}']]},
  typed:{label:'Basic (type in the answer)',names:['Front','Back'],templates:[['Card 1','{{Front}}\n\n{{type:Back}}','{{Front}}\n\n<hr id=answer>\n\n{{type:Back}}']]},
  cloze:{label:'Cloze (fill in the gap)',names:['Text','Back Extra'],type:1,templates:[['Cloze','{{cloze:Text}}','{{cloze:Text}}<br>\n{{Back Extra}}']]}
});
export function creatableModel(kind){
  if(!Object.hasOwn(CREATABLE_NOTE_TYPES,kind))fail('unknown note type');const d=CREATABLE_NOTE_TYPES[kind];
  return {name:'nanpa-linja-n '+d.label,type:d.type||0,sortf:0,flds:d.names.map((name,ord)=>({name,ord})),tmpls:d.templates.map(([name,qfmt,afmt],ord)=>({name,ord,qfmt,afmt}))};
}

// ------------------------------------------------------------- Typed answers
// Common sitelen pona in UCSUR order from U+F1900; the later block continues
// at U+F1978. Lets a learner type "pona" for the sitelen pona glyph.
const UCSUR_WORDS='a akesi ala alasa ale anpa ante anu awen e en esun ijo ike ilo insa jaki jan jelo jo kala kalama kama kasi ken kepeken kili kiwen ko kon kule kulupu kute la lape laso lawa len lete li lili linja lipu loje lon luka lukin lupa ma mama mani meli mi mije moku moli monsi mu mun musi mute nanpa nasa nasin nena ni nimi noka o olin ona open pakala pali palisa pan pana pi pilin pimeja pini pipi poka poki pona pu sama seli selo seme sewi sijelo sike sin sina sinpin sitelen sona soweli suli suno supa suwi tan taso tawa telo tenpo toki tomo tu unpa uta utala walo wan waso wawa weka wile namako kin oko kipisi leko monsuta tonsi jasima kijetesantakalu soko meso epiku kokosila lanpan n misikeke ku'.split(' ');
const wordFor=new Map(UCSUR_WORDS.map((w,i)=>[String.fromCodePoint(0xF1900+i),w]));
const glyphFor=new Map(UCSUR_WORDS.map((w,i)=>[w,String.fromCodePoint(0xF1900+i)]));glyphFor.set('ali',glyphFor.get('ale'));
export const sitelenToLatin=s=>Array.from(String(s)).map(c=>wordFor.has(c)?` ${wordFor.get(c)} `:c).join('').replace(/\s+/g,' ').trim();
// Whole lower-case words only, so names and English capitals are left alone.
export const latinToSitelen=s=>String(s).replace(/(?<![\p{L}\p{N}'-])[a-z]+(?![\p{L}\p{N}'-])/gu,w=>glyphFor.get(w)||w).replace(/(?<=[\u{F1900}-\u{F1988}]) (?=[\u{F1900}-\u{F1988}])/gu,'');
const canonical=(s,ignoreAccents)=>{let v=sitelenToLatin(String(s).normalize('NFC')).replace(/\bali\b/g,'ale');if(ignoreAccents)v=v.normalize('NFD').replace(/\p{M}/gu,'').normalize('NFC');return v;};
export function compareTyped(expected,given,ignoreAccents=false){
  const a=canonical(expected,ignoreAccents),b=canonical(given,ignoreAccents);
  return !b?'empty':a===b?'correct':a.toLowerCase()===b.toLowerCase()?'case':'different';
}
// {expected, ignoreAccents} for a card whose question asks for a typed answer.
export function typedAnswer(identity){
  const r=identity?.recipe,t=r&&!r.cloze&&!r.occlusion?r.templates[identity.ord]:null,m=t&&/\{\{type:(nc:)?([^{}:]+)\}\}/.exec(t.qfmt);
  const i=m?r.names.indexOf(m[2]):-1;if(i<0)return null;
  const expected=entities(identity.fields[i].replace(/<br>/g,' ').replace(/<[^>]*>|\[sound:[^\]]*\]/g,'')).replace(/\s+/g,' ').trim();
  return expected?{expected,ignoreAccents:!!m[1]}:null;
}
