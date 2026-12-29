import {inertFieldHtml,inertLayoutTag} from './anki-field-html.js?v=121';
import {compileAnkiTemplate} from './anki-template-import.js?v=121';
import {extractTextMedia} from './anki-interchange-html.js?v=121';
import {validTokens,tokensHtml,portableName,tidyTokens} from './anki-study-data.js?v=121';
import {renderCloze,clozeOrds,occlusionToken,occlusionDefinition,validOcclusionFields,occlusionTemplates,OCCLUSION_CSS,creatableModel} from './anki-note-types.js?v=121';
/* Anki note identity is independent of internal scheduling identity. Imported
 * model recipes are data only. Only narrowly supported field substitutions
 * can be written back; no original executable template or CSS is emitted. */
const fail=m=>{throw Error('Anki identity: '+m);};
const check=(v,m)=>{if(!v)fail(m);};
const safeText=(s,max)=>typeof s==='string'&&s.length<=max&&!/[\x00-\x1f\x7f]/.test(s);
export const validCardId=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export function validateAnkiIdentity(v){
 check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>['guid','ord','modelId','mod','recipe','fields','raw','reason','native'].includes(k)),'invalid record');
 check(safeText(v.guid,240)&&v.guid.length>0&&Number.isInteger(v.ord)&&v.ord>=0&&v.ord<100&&Number.isSafeInteger(v.modelId)&&v.modelId>0&&Number.isSafeInteger(v.mod)&&v.mod>=0,'invalid original identity');
 const out={guid:v.guid,ord:v.ord,modelId:v.modelId,mod:v.mod};
 if(v.native===true){check(v.ord===0&&!v.recipe&&!v.fields&&!v.raw&&!v.reason,'invalid native identity');return {...out,native:true};}
 if(v.reason!==undefined){check(safeText(v.reason,300)&&!v.recipe&&!v.fields&&!v.raw,'invalid unsupported structure');return {...out,reason:v.reason};}
 const r=v.recipe;check(r&&Object.keys(r).every(k=>['name','names','templates','sortf','cloze','occlusion'].includes(k))&&safeText(r.name,240)&&Array.isArray(r.names)&&r.names.length>0&&r.names.length<=60&&r.names.every(n=>safeText(n,100)&&n.length&&!/[{}:<>&]/.test(n)&&!['FrontSide','Tags','Type','Deck','Subdeck','Card','CardFlag'].includes(n)&&!/^[-#^/]/.test(n))&&new Set(r.names).size===r.names.length&&Number.isInteger(r.sortf)&&r.sortf>=0&&r.sortf<r.names.length,'invalid note type');
 const cloze=r.cloze,occlusion=r.occlusion;check(!(cloze&&occlusion)&&(occlusion===undefined||validOcclusionFields(occlusion,r.names.length)),'invalid image occlusion recipe');check(Array.isArray(r.templates)&&r.templates.length>0&&r.templates.length<=100&&(cloze||occlusion?r.templates.length===1:v.ord<r.templates.length),'invalid template count');if(cloze)check(Object.keys(cloze).every(k=>['index','extra','composite'].includes(k))&&(cloze.composite===undefined||cloze.composite===true)&&Number.isInteger(cloze.index)&&cloze.index>=0&&cloze.index<r.names.length&&Number.isInteger(cloze.extra)&&cloze.extra>=-1&&cloze.extra<r.names.length,'invalid cloze field recipe');
 const templates=r.templates.map(t=>{check(t&&Object.keys(t).every(k=>['name','front','back','conditional','frontSide','qfmt','afmt'].includes(k))&&safeText(t.name,100)&&(t.front===null||Number.isInteger(t.front)&&t.front>=0&&t.front<r.names.length)&&(t.back===null||Number.isInteger(t.back)&&t.back>=0&&t.back<r.names.length)&&typeof t.frontSide==='boolean'&&(t.conditional===null||Number.isInteger(t.conditional)&&t.conditional>=0&&t.conditional<r.names.length)&&(occlusion?t.qfmt===''&&t.afmt===''&&t.front===null&&t.back===null&&t.conditional===null:cloze?validClozeTemplate(t,r.names,cloze):safeTemplate(t.qfmt,r.names,false)&&safeTemplate(t.afmt,r.names,true)),'invalid template recipe');return {name:t.name,front:t.front,back:t.back,conditional:t.conditional,frontSide:t.frontSide,qfmt:t.qfmt,afmt:t.afmt};});
 check(Array.isArray(v.fields)&&v.fields.length===r.names.length&&v.fields.every(s=>typeof s==='string'&&s.length<=262144&&!/[\x00\x1f]/.test(s)),'invalid field snapshot');
 // Original formatting of unedited fields, by field number. Stored only when
 // every part of it is on the inert list, and used only for export to Anki.
 let raw;if(v.raw!==undefined){check(v.raw&&typeof v.raw==='object'&&!Array.isArray(v.raw)&&Object.keys(v.raw).length>0&&Object.keys(v.raw).every(k=>/^(?:0|[1-9]\d?)$/.test(k)&&Number(k)<r.names.length)&&Object.values(v.raw).every(s=>inertFieldHtml(s)),'invalid original field formatting');raw={...v.raw};}
 check(new TextEncoder().encode(JSON.stringify(v)).length<=262144,'note identity metadata exceeds limit');
 return {...out,recipe:{name:r.name,names:[...r.names],sortf:r.sortf,templates,...(cloze?{cloze:{index:cloze.index,extra:cloze.extra,...(cloze.composite?{composite:true}:{})}}:{}),...(occlusion?{occlusion:{occlusion:occlusion.occlusion,image:occlusion.image,header:occlusion.header,extra:occlusion.extra}}:{})},fields:[...v.fields],...(raw?{raw}:{})};
}
// New field values for a note. Original formatting stays only where the field
// itself did not change.
export function identityWithFields(identity,fields,changes={}){
 const {raw,...rest}=identity,kept=Object.entries(raw||{}).filter(([i])=>identity.fields[i]===fields[i]);
 return validateAnkiIdentity({...rest,...changes,fields,...(kept.length?{raw:Object.fromEntries(kept)}:{})});
}
// Templates that may be exported again. Allowed: field placeholders with
// Anki's own display filters, conditions, FrontSide, and plain layout tags
// whose attributes are on the list for fields (class, id, simple styles).
// Scripts, style blocks, event handlers, links and any other attribute make
// the template ineligible.
const FILTER=/^(?:type:nc:|type:|text:|hint:|furigana:|kana:|kanji:|tts(?: [A-Za-z0-9_ ,.=-]{1,200})?:)/;
const ANY_TAG=/<[^<>]*>/g;
function safeTemplate(source,names,back,clozeOrdinal=null){
 if(typeof source!=='string'||source.length>8192)return false;
 let ok=true;const rest=source.replace(/\{\{([^{}]+)\}\}/g,(_,raw)=>{const key=raw.trim(),plain=/^[#^/]/.test(key)?key.slice(1).trim():clozeOrdinal!==null&&key.startsWith('cloze:')?key.slice(6):key.replace(FILTER,'');if(!names.includes(plain)&&!(back&&key==='FrontSide'))ok=false;return '';}).replace(ANY_TAG,t=>inertLayoutTag(t)?'':t).replaceAll('&nbsp;','');
 if(!ok||/[<>{}&\[\]\\\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(rest))return false;
 try{compileAnkiTemplate({qfmt:back?'{{'+names[0]+'}}':source,afmt:back?source:'{{'+names[0]+'}}'},names,{clozeOrdinal});return true;}catch{return false;}
}
function clozeDefinition(t,names){
 const q=typeof t?.qfmt==='string'&&/^\s*\{\{cloze:([^{}:]+)\}\}\s*$/.exec(t.qfmt);if(!q)return null;
 const index=names.indexOf(q[1]);if(index<0)return null;
 const a=typeof t.afmt==='string'&&/^\s*\{\{cloze:([^{}:]+)\}\}\s*(?:<br\s*\/?\s*>\s*)*(?:\{\{([^{}:]+)\}\})?\s*$/i.exec(t.afmt);if(!a||a[1]!==q[1]||a[2]&&!names.includes(a[2]))return null;
 return {index,extra:a[2]?names.indexOf(a[2]):-1};
}
// Any other safe layout around one cloze field, e.g. inside a styled div.
function compositeCloze(t,names){
 if(!safeTemplate(t?.qfmt,names,false,0)||!safeTemplate(t?.afmt,names,true,0))return null;
 const used=new Set([...(t.qfmt+t.afmt).matchAll(/\{\{cloze:([^{}]+)\}\}/g)].map(m=>names.indexOf(m[1].trim())));
 return used.size===1&&t.qfmt.includes('{{cloze:')?{index:[...used][0],extra:-1,composite:true}:null;
}
function validClozeTemplate(t,names,c){const d=c.composite?compositeCloze(t,names):clozeDefinition(t,names);return !!d&&d.index===c.index&&d.extra===c.extra&&t.front===null&&t.back===null&&t.conditional===null&&t.qfmt.length<=8192&&t.afmt.length<=8192;}
export function simpleModelRecipe(model){
 if(![0,1].includes(model?.type)||!Array.isArray(model.flds)||!Array.isArray(model.tmpls))return null;
 const names=[...model.flds].sort((a,b)=>a.ord-b.ord).map(f=>f.name),templates=[];
 const occlusion=occlusionDefinition(model);
 if(occlusion)return {name:model.name,names,sortf:Number.isInteger(model.sortf)?model.sortf:0,templates:[{name:model.tmpls[0].name,front:null,back:null,conditional:null,frontSide:false,qfmt:'',afmt:''}],occlusion};
 if(model.type===1){const t=model.tmpls[0],cloze=model.tmpls.length===1&&t?.ord===0?clozeDefinition(t,names)||compositeCloze(t,names):null;if(!cloze)return null;return {name:model.name,names,sortf:Number.isInteger(model.sortf)?model.sortf:0,templates:[{name:t.name,front:null,back:null,conditional:null,frontSide:false,qfmt:t.qfmt,afmt:t.afmt}],cloze};}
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
// The original note type keeps its own ID, so Anki would treat a newer date as
// permission to replace the user's styling on every note of that type. The
// date is therefore always the oldest possible one: Anki uses this copy only
// when the collection does not have the note type yet.
export const IMPORTED_MODEL_MOD=0;
export function modelFromRecipe(id,r,did,css,fontFace=''){
 const templates=r.occlusion?r.templates.map(t=>({...t,...occlusionTemplates(r.names,r.occlusion)})):r.templates;
 return {id,name:r.name,type:r.cloze||r.occlusion?1:0,mod:IMPORTED_MODEL_MOD,usn:-1,sortf:r.sortf,did,css:r.occlusion?fontFace+OCCLUSION_CSS.replace('font-family: arial','font-family: "NLN Card Sitelen", arial'):css,latexPre:'',latexPost:'',latexsvg:false,req:templates.map((t,i)=>[i,'all',[r.occlusion?.occlusion??r.cloze?.index??t.conditional??t.front??0]]),tags:[],vers:[],...(r.occlusion?{originalStockKind:6}:{}),flds:r.names.map((name,ord)=>({name,ord,sticky:false,rtl:false,font:'Arial',size:20,media:[]})),tmpls:templates.map((t,ord)=>({name:t.name,ord,qfmt:t.qfmt,afmt:t.afmt,bqfmt:'',bafmt:'',did:null,bfont:'',bsize:0}))};
}
const resolved=(name,kind)=>{check(portableName(name)&&(kind==='image'?/\.(png|jpe?g|webp|gif)$/i:/\.(wav|mp3|mp4|m4a|ogg|oga|opus)$/i).test(name),'invalid template media');return name;};
const readMarkup=value=>extractTextMedia(value,true,resolved,{discardedMarkup:0},{externalReferences:true});
// The two sides of one card as canonical markup, derived only from the note's
// fields. Import, field editing and export all use this one function.
export function renderIdentitySides(recipe,ordinal,fields){
 if(recipe.occlusion){
  const o=recipe.occlusion,images=readMarkup(fields[o.image]).filter(t=>t.kind==='image');check(images.length===1,'image occlusion needs exactly one local image');
  const extra=(i,first)=>i<0||!fields[i].trim()?[]:first?[...readMarkup(fields[i]),{kind:'br'}]:[{kind:'br'},...readMarkup(fields[i])];
  return [false,true].map(back=>tokensHtml(validTokens(tidyTokens([...extra(o.header,true),occlusionToken(fields[o.occlusion],images[0].filename,ordinal,back),...(back?extra(o.extra,false):[])]))));
 }
 if(recipe.cloze&&!recipe.cloze.composite){const {index,extra}=recipe.cloze;return [renderCloze(fields[index],ordinal,false),renderCloze(fields[index],ordinal,true)+(extra>=0&&fields[extra]?'<br>'+fields[extra]:'')].map(side=>tokensHtml(validTokens(readMarkup(side))));}
 const t=recipeTemplate(recipe,ordinal);
 if(t.front!==null&&t.back!==null)return [fields[t.front],fields[t.back]];
 return compileAnkiTemplate(t,recipe.names,{clozeOrdinal:recipe.cloze?ordinal:null})(fields).map(value=>tokensHtml(validTokens(tidyTokens(readMarkup(value)))));
}
export async function importedAnkiCardId(guid,ord){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['anki-imported-card-v1',guid,ord])));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');}

export async function convertedCardId(id){check(validCardId(id),'invalid card ID');const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['anki-independent-conversion-v1',id])));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');}

export function assertIdentityPairs(cards){const seen=new Set();for(const c of cards)if(c.ankiIdentity){const a=validateAnkiIdentity(c.ankiIdentity),key=JSON.stringify([a.guid,a.ord]);check(!seen.has(key),'duplicate original GUID and ordinal');seen.add(key);}}
export async function independentId(namespace,value){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['anki-independent-copy-v1',namespace,value])));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');}

export function recipeTemplate(recipe,ord){return recipe.templates[recipe.cloze||recipe.occlusion?0:ord];}
// Cards Anki would create for these fields.
export function noteOrdinals(recipe,fields){
 if(recipe.occlusion)return clozeOrds(fields[recipe.occlusion.occlusion]);
 if(recipe.cloze)return clozeOrds(fields[recipe.cloze.index]);
 return recipe.templates.flatMap((t,i)=>compileAnkiTemplate(t,recipe.names).questionFilled(fields)?[i]:[]);
}
// Cards whose sides combine several fields cannot be edited side by side
// without guessing, so the editor shows their fields instead.
export const needsFieldEditor=identity=>{const r=identity?.recipe;return !!r&&(!!r.cloze||!!r.occlusion||r.templates.some(t=>t.front===null||t.back===null));};
export function createdNoteRecipe(kind){const recipe=simpleModelRecipe(creatableModel(kind));check(recipe,'note type unavailable');return recipe;}
