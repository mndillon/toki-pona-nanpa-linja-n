import {compileAnkiTemplate} from './anki-template-import.js?v=115';
import {extractTextMedia} from './anki-interchange-html.js?v=115';
import {validTokens,tokensHtml,portableName} from './anki-study-data.js?v=115';
/* Anki note identity is independent of internal scheduling identity. Imported
 * model recipes are data only. Only narrowly supported field substitutions
 * can be written back; no original executable template or CSS is emitted. */
const fail=m=>{throw Error('Anki identity: '+m);};
const check=(v,m)=>{if(!v)fail(m);};
const safeText=(s,max)=>typeof s==='string'&&s.length<=max&&!/[\x00-\x1f\x7f]/.test(s);
export const validCardId=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export function validateAnkiIdentity(v){
 check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>['guid','ord','modelId','mod','recipe','fields','reason','native'].includes(k)),'invalid record');
 check(safeText(v.guid,240)&&v.guid.length>0&&Number.isInteger(v.ord)&&v.ord>=0&&v.ord<100&&Number.isSafeInteger(v.modelId)&&v.modelId>0&&Number.isSafeInteger(v.mod)&&v.mod>=0,'invalid original identity');
 const out={guid:v.guid,ord:v.ord,modelId:v.modelId,mod:v.mod};
 if(v.native===true){check(v.ord===0&&!v.recipe&&!v.fields&&!v.reason,'invalid native identity');return {...out,native:true};}
 if(v.reason!==undefined){check(safeText(v.reason,300)&&!v.recipe&&!v.fields,'invalid unsupported structure');return {...out,reason:v.reason};}
 const r=v.recipe;check(r&&Object.keys(r).every(k=>['name','names','templates','sortf','cloze'].includes(k))&&safeText(r.name,240)&&Array.isArray(r.names)&&r.names.length>0&&r.names.length<=60&&r.names.every(n=>safeText(n,100)&&n.length&&!/[{}:<>&]/.test(n)&&!['FrontSide','Tags','Type','Deck','Subdeck','Card','CardFlag'].includes(n)&&!/^[-#^/]/.test(n))&&new Set(r.names).size===r.names.length&&Number.isInteger(r.sortf)&&r.sortf>=0&&r.sortf<r.names.length,'invalid note type');
 const cloze=r.cloze;check(Array.isArray(r.templates)&&r.templates.length>0&&r.templates.length<=100&&(cloze?r.templates.length===1:v.ord<r.templates.length),'invalid template count');if(cloze)check(Object.keys(cloze).every(k=>['index','extra'].includes(k))&&Number.isInteger(cloze.index)&&cloze.index>=0&&cloze.index<r.names.length&&Number.isInteger(cloze.extra)&&cloze.extra>=-1&&cloze.extra<r.names.length,'invalid cloze field recipe');
 const templates=r.templates.map(t=>{check(t&&Object.keys(t).every(k=>['name','front','back','conditional','frontSide','qfmt','afmt'].includes(k))&&safeText(t.name,100)&&(t.front===null||Number.isInteger(t.front)&&t.front>=0&&t.front<r.names.length)&&(t.back===null||Number.isInteger(t.back)&&t.back>=0&&t.back<r.names.length)&&typeof t.frontSide==='boolean'&&(t.conditional===null||Number.isInteger(t.conditional)&&t.conditional>=0&&t.conditional<r.names.length)&&(cloze?validClozeTemplate(t,r.names,cloze):safeTemplate(t.qfmt,r.names,false)&&safeTemplate(t.afmt,r.names,true)),'invalid template recipe');return {name:t.name,front:t.front,back:t.back,conditional:t.conditional,frontSide:t.frontSide,qfmt:t.qfmt,afmt:t.afmt};});
 check(Array.isArray(v.fields)&&v.fields.length===r.names.length&&v.fields.every(s=>typeof s==='string'&&s.length<=262144&&!/[\x00\x1f]/.test(s)),'invalid field snapshot');
 check(new TextEncoder().encode(JSON.stringify(v)).length<=262144,'note identity metadata exceeds limit');
 return {...out,recipe:{name:r.name,names:[...r.names],sortf:r.sortf,templates,...(cloze?{cloze:{index:cloze.index,extra:cloze.extra}}:{})},fields:[...v.fields]};
}
// A strict output whitelist, separate from the broader inert import interpreter.
// Only field placeholders, positive conditions, FrontSide, and line separators.
// No attribute substitution, CSS, filters, scripts, links, or external resources.
function safeTemplate(source,names,back){
 if(typeof source!=='string'||source.length>8192)return false;
 let ok=true;const rest=source.replace(/\{\{([^{}]+)\}\}/g,(_,key)=>{if(!names.includes(key)&&!(key.startsWith('type:')&&names.includes(key.slice(5)))&&!(back&&key==='FrontSide')&&!(key.startsWith('#')||key.startsWith('/'))||((key.startsWith('#')||key.startsWith('/'))&&!names.includes(key.slice(1))))ok=false;return '';}).replace(/<br\s*\/?>|<hr(?:\s+id=(?:answer|"answer"|'answer'))?\s*\/?>/gi,'');
 if(!ok||/[<>{}&\[\]\\\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(rest))return false;
 try{compileAnkiTemplate({qfmt:back?'{{'+names[0]+'}}':source,afmt:back?source:'{{'+names[0]+'}}'},names);return true;}catch{return false;}
}
function clozeDefinition(t,names){
 const q=typeof t?.qfmt==='string'&&/^\s*\{\{cloze:([^{}:]+)\}\}\s*$/.exec(t.qfmt);if(!q)return null;
 const index=names.indexOf(q[1]);if(index<0)return null;
 const a=typeof t.afmt==='string'&&/^\s*\{\{cloze:([^{}:]+)\}\}\s*(?:<br\s*\/?\s*>\s*)*(?:\{\{([^{}:]+)\}\})?\s*$/i.exec(t.afmt);if(!a||a[1]!==q[1]||a[2]&&!names.includes(a[2]))return null;
 return {index,extra:a[2]?names.indexOf(a[2]):-1};
}
function validClozeTemplate(t,names,c){const d=clozeDefinition(t,names);return !!d&&d.index===c.index&&d.extra===c.extra&&t.front===null&&t.back===null&&t.conditional===null&&t.qfmt.length<=8192&&t.afmt.length<=8192;}
export function simpleModelRecipe(model){
 if(![0,1].includes(model?.type)||!Array.isArray(model.flds)||!Array.isArray(model.tmpls))return null;
 const names=[...model.flds].sort((a,b)=>a.ord-b.ord).map(f=>f.name),templates=[];
 if(model.type===1){const t=model.tmpls[0],cloze=model.tmpls.length===1&&t?.ord===0?clozeDefinition(t,names):null;if(!cloze)return null;return {name:model.name,names,sortf:Number.isInteger(model.sortf)?model.sortf:0,templates:[{name:t.name,front:null,back:null,conditional:null,frontSide:false,qfmt:t.qfmt,afmt:t.afmt}],cloze};}
 for(const t of [...model.tmpls].sort((a,b)=>a.ord-b.ord)){
  if(t.ord!==templates.length||!safeTemplate(t.qfmt,names,false)||!safeTemplate(t.afmt,names,true))return null;
  let q=t.qfmt.trim(),conditional=null;const c=/^\{\{#([^{}]+)\}\}([\s\S]*?)\{\{\/\1\}\}$/.exec(q);
  if(c){conditional=names.indexOf(c[1]);if(conditional<0)return null;q=c[2].trim();}
  const a=/^\s*(\{\{FrontSide\}\}\s*(?:<hr\b[^>]*>\s*)?)?\{\{(?:type:)?([^{}:]+)\}\}\s*$/i.exec(t.afmt),f=/^\{\{([^{}:]+)\}\}$/.exec(q.replace(/\{\{type:[^{}]+\}\}/g,'').replace(/<br\s*\/?\s*>/gi,'').trim());
  const front=f?names.indexOf(f[1]):-1,back=a?names.indexOf(a[2]):-1;
  templates.push({name:t.name,front:front<0?null:front,back:back<0?null:back,conditional,frontSide:!!a?.[1],qfmt:t.qfmt,afmt:t.afmt});
 }
 return {name:model.name,names,sortf:Number.isInteger(model.sortf)?model.sortf:0,templates};
}
export function modelFromRecipe(id,r,did,now,css){
 return {id,name:r.name,type:r.cloze?1:0,mod:now,usn:-1,sortf:r.sortf,did,css,latexPre:'',latexPost:'',latexsvg:false,req:r.templates.map((t,i)=>[i,'all',[r.cloze?.index??t.conditional??t.front??0]]),tags:[],vers:[],flds:r.names.map((name,ord)=>({name,ord,sticky:false,rtl:false,font:'Arial',size:20,media:[]})),tmpls:r.templates.map((t,ord)=>({name:t.name,ord,qfmt:t.qfmt,afmt:t.afmt,bqfmt:'',bafmt:'',did:null,bfont:'',bsize:0}))};
}
// Match the existing automatic-import token normalization for composite
// templates. Direct front/back fields are handled without this function.
export function renderIdentitySides(recipe,ordinal,fields){
 if(recipe.cloze){const {index,extra}=recipe.cloze,raw=fields[index],markers=/\{\{c(\d+)::([^{}]*?)\}\}/gi;let matched=false;const make=front=>raw.replace(markers,(_,num,body)=>{const at=body.indexOf('::'),answer=at<0?body:body.slice(0,at),hint=at<0?'':body.slice(at+2);if(Number(num)!==ordinal+1)return answer;matched=true;return front?'['+(hint||'…')+']':answer;});const front=make(true),back=make(false)+(extra>=0&&fields[extra]?'<br>'+fields[extra]:'');check(matched&&!/\{\{c\d+::/i.test(front)&&!/\{\{c\d+::/i.test(back),'unsupported cloze markers');return [front,back];}
 const t=recipe.templates[ordinal];const render=compileAnkiTemplate(t,recipe.names);const raw=render(fields);
 return raw.map(value=>{const merged=[];for(const token of extractTextMedia(value,true,(name,kind)=>{check(portableName(name)&&(kind==='image'?/\.(png|jpe?g|webp|gif)$/i:/\.(wav|mp3|mp4|m4a|ogg|oga|opus)$/i).test(name),'invalid template media');return name;},{discardedMarkup:0},{externalReferences:true})){const last=merged.at(-1);if(token.kind==='text'&&last?.kind==='text')last.text+=token.text;else merged.push({...token});}return tokensHtml(validTokens(merged.filter(t=>t.kind!=='text'||t.text.trim()).map(t=>t.kind==='text'?{...t,text:t.text.trim()}:t)));});
}
export async function importedAnkiCardId(guid,ord){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['anki-imported-card-v1',guid,ord])));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');}

export async function convertedCardId(id){check(validCardId(id),'invalid card ID');const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['anki-independent-conversion-v1',id])));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');}

export function assertIdentityPairs(cards){const seen=new Set();for(const c of cards)if(c.ankiIdentity){const a=validateAnkiIdentity(c.ankiIdentity),key=JSON.stringify([a.guid,a.ord]);check(!seen.has(key),'duplicate original GUID and ordinal');seen.add(key);}}
export async function independentId(namespace,value){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['anki-independent-copy-v1',namespace,value])));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');}

export function recipeTemplate(recipe,ord){return recipe.templates[recipe.cloze?0:ord];}
export function clozeOrdinals(recipe,fields){const raw=fields[recipe.cloze.index],matches=[...raw.matchAll(/\{\{c(\d+)::([^{}]*?)\}\}/gi)];return [...new Set(matches.map(m=>Number(m[1])-1))];}
