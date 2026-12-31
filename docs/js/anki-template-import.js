/* Declarative Anki template subset. No DOM, dynamic code, network or CSS.
 * Unknown constructs fail closed to the existing manual field mapping path. */
import {extractTextMedia} from './anki-interchange-html.js?v=123';
import {renderCloze,fieldFilled} from './anki-note-types.js?v=123';
const MAX=8192, MAX_NODES=512, MAX_DEPTH=12;
const fail=()=>{throw Error('Unsupported or oversized Anki template');};
const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function compile(source,headers,back,clozeOrdinal,rich=false){
 if(typeof source!=='string'||source.length>MAX||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(source))fail();
 const root=[],stack=[{nodes:root}],fields=new Map();let count=0;
 headers.forEach((h,i)=>{if(fields.has(h))fail();fields.set(h,i);});
 const add=n=>{if(++count>MAX_NODES)fail();stack.at(-1).nodes.push(n);};
 for(let p=0;p<source.length;){
  if(source.startsWith('<!--',p)){const end=source.indexOf('-->',p+4);if(end<0)fail();p=end+3;continue;}
  if(source.startsWith('{{',p)){
   const end=source.indexOf('}}',p+2);if(end<0)fail();const key=source.slice(p+2,end).trim();p=end+2;if(!key||/[{}]/.test(key))fail();
   if(key[0]==='#'||key[0]==='^'){const field=key.slice(1).trim();if(!fields.has(field)||stack.length>=MAX_DEPTH)fail();const node={kind:'condition',index:fields.get(field),invert:key[0]==='^',nodes:[]};add(node);stack.push({nodes:node.nodes,field});continue;}
   if(key[0]==='/'){if(stack.length===1||stack.at(-1).field!==key.slice(1).trim())fail();stack.pop();continue;}
   if(key==='FrontSide'){if(!back)fail();add({kind:'front'});continue;}
   if(fields.has(key)){add({kind:'field',index:fields.get(key)});continue;}
   if(['Tags','Deck','Subdeck','Type','Card'].includes(key)){add({kind:'special',key});continue;}
   // Speech is produced by Anki itself; it has no visible content here.
    const speech=/^tts(?: [^:{}]*)?:(.+)$/.exec(key);if(speech){if(!fields.has(speech[1]))fail();add({kind:'speech',index:fields.get(speech[1])});continue;}
    const typed=/^type:(nc|cloze):(.+)$/.exec(key);if(typed){if(!fields.has(typed[2])||typed[1]==='cloze'&&!Number.isInteger(clozeOrdinal))fail();add({kind:typed[1]==='nc'?'type':'typecloze',index:fields.get(typed[2])});continue;}
    const filter=/^(text|type|cloze|hint|furigana|kana|kanji):(.+)$/.exec(key);if(!filter||!fields.has(filter[2])||filter[1]==='cloze'&&!Number.isInteger(clozeOrdinal))fail();add({kind:filter[1],index:fields.get(filter[2])});continue;
  }
  if(source[p]==='<'){
   const match=/^<\s*\/?\s*([a-z][a-z0-9:-]*)\b/i.exec(source.slice(p));if(!match){add({kind:'literal',value:'&lt;'});p++;continue;}
   let end=p+match[0].length,q='';for(;end<source.length;end++){const c=source[end];if(q){if(c===q)q='';}else if(c==='"'||c==="'")q=c;else if(c==='>')break;}
   if(end===source.length)fail();const tag=match[1].toLowerCase(),raw=source.slice(p,end+1);p=end+1;
   // Never interpret active tags or substitute into attributes. Manual mapping
   // remains available, and still uses the original restricted field extractor.
   if(!/^(?:div|span|p|br|hr|b|strong|i|em|u|s|strike|small|big|font|center|blockquote|ul|ol|li|table|thead|tbody|tr|td|th|h[1-6]|img|a|sup|sub|code|pre|ruby|rt|rp|tfoot)$/.test(tag)||/\{\{|\}\}|\son[a-z]+\s*=|javascript\s*:/i.test(raw))fail();
   add({kind:'literal',value:tag==='hr'&&!rich?'<br>':raw});continue;
  }
  let end=p+1;while(end<source.length&&source[end]!=='<'&&!source.startsWith('{{',end))end++;// Source indentation is HTML whitespace, not an explicit line break.
  add({kind:'literal',value:source.slice(p,end).replace(/[ \t\r\n]+/g,' ')});p=end;
 }
 if(stack.length!==1)fail();return root;
}
function plain(value){const report={discardedMarkup:0};return extractTextMedia(value,true,()=>null,report).map(t=>t.kind==='text'?t.text:t.kind==='br'?'\n':'').join('');}
function render(nodes,values,front,back,clozeOrdinal,context,rich=false){let out='';const append=s=>{if(typeof s!=='string'||out.length+s.length>(rich?262144:MAX))fail();out+=s;};
 const walk=ns=>{for(const n of ns){switch(n.kind){case 'literal':append(n.value);break;case 'field':append(values[n.index]);break;case 'front':append(front);break;case 'text':append(esc(plain(values[n.index])));break;case 'special':append(esc(String(context[n.key]||'')));break;case 'hint':{const hint=plain(values[n.index]).trim();if(hint)append(esc('Hint: '+hint));break;}case 'furigana':case 'kana':case 'kanji':{const text=plain(values[n.index]);append(esc(text.replace(/([^\s[\]]+)\[([^\[\]\r\n]+)\]/g,(_,base,reading)=>n.kind==='kana'?reading:n.kind==='kanji'?base:base+' ('+reading+')')));break;}case 'type':if(back)append(values[n.index]);break;case 'cloze':append(renderCloze(values[n.index],clozeOrdinal,back,rich));break;case 'typecloze':case 'speech':break;case 'condition':if(fieldFilled(values[n.index])!==n.invert)walk(n.nodes);break;default:fail();}}};walk(nodes);return out;
}
export function compileAnkiTemplate(template,headers,{clozeOrdinal=null,rich=false}={}){const q=compile(template?.qfmt,headers,false,clozeOrdinal,rich),a=compile(template?.afmt,headers,true,clozeOrdinal,rich);const fn=(values,context={})=>{const front=render(q,values,'',false,clozeOrdinal,context,rich),back=render(a,values,front,true,clozeOrdinal,context,rich);return [front,back];};const indices=new Set();const walk=ns=>{for(const n of ns){if(Number.isInteger(n.index))indices.add(n.index);if(n.nodes)walk(n.nodes);}};walk(q);walk(a);fn.usedFields=[...indices];
// Anki creates a card only if its question shows at least one filled field.
const filled=(ns,values)=>ns.some(n=>n.kind==='condition'?fieldFilled(values[n.index])!==n.invert&&filled(n.nodes,values):Number.isInteger(n.index)&&fieldFilled(values[n.index]));fn.questionFilled=values=>filled(q,values);
fn.usesSpeech=[...q,...a].some(function speech(n){return n.kind==='speech'||n.nodes?.some(speech);});fn.flattenedHints=[...q,...a].some(function hint(n){return n.kind==='hint'||n.nodes?.some(hint);});return fn;}
