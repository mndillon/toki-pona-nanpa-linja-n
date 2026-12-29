import {approvedAnkiAssets,ANKI_FONT_FILENAME} from './anki-approved-font.js?v=122';
import {entities} from './anki-interchange-html.js?v=122';
import {validateMedia} from './anki-interchange-media.js?v=122';
import {readMarkdownHtml,MARKDOWN_CSS} from './anki-card-markdown.js?v=97';
import {hasSitelen,SITELEN_RANGE} from './anki-card-font.js?v=97';
import {normalizeUrlToken,urlHtml,legacyUrlHtml,externalHostAllowed} from './anki-external-media.js?v=122';
import {validateAnkiIdentity,modelFromRecipe,renderIdentitySides,recipeTemplate,noteOrdinals} from './anki-identity.js?v=122';
import {INLINE_TAGS,identityMedia} from './anki-study-data.js?v=122';
import {withoutMath,mathRefusal} from './anki-math.js?v=122';
import {validNoteStyles,withFontFallback} from './anki-card-css.js?v=122';
import {inertFieldHtml} from './anki-field-html.js?v=122';
import {validAnkiState,cardSchedule,firstDay,zoneAt,lastAnkiEvent} from './anki-history.js?v=122';
import {extractTextMedia} from './anki-interchange-html.js?v=122';
import {validTokens,tokensHtml} from './anki-study-data.js?v=122';
import {readOcclusionHtml} from './anki-note-types.js?v=122';
import {PROVENANCE_COLUMNS,exportProvenance,exportTags,apkgMetadataValues} from './anki-provenance.js?v=122';
/* Standalone browser-local Anki legacy-compatible deck package writer.
 * SQLite is supplied by the locally hosted, MIT-licensed sql.js distribution.
 * The export contains data and media only, not the SQL runtime.
 */
import { createZipBlob } from './simple-zip.js';

const SQL_URL = new URL('./sql-wasm-inline.js', import.meta.url);
let sqlPromise;
export async function loadSqlJs() {
  if (!sqlPromise) sqlPromise = (async () => {
    if (typeof globalThis.initSqlJs !== 'function') {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = SQL_URL.href;
        script.onload = resolve;
        script.onerror = () => { script.remove(); reject(new Error('Local sql.js is missing. Install js/sql-wasm-inline.js as described in the deployment README. ZIP export remains available.')); };
        document.head.appendChild(script);
      });
    }
    if (typeof globalThis.initSqlJs !== 'function') throw new Error('Invalid local sql.js distribution.');
    return await globalThis.initSqlJs();
  })().catch(error => { sqlPromise = null; throw error; });
  return sqlPromise;
}

// Schema 11: the established collection.anki2 interchange representation.
export const COLLECTION_SCHEMA = `
CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null);
CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null, flags integer not null, data text not null);
CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null);
CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null);
CREATE INDEX ix_notes_usn on notes (usn);
CREATE INDEX ix_cards_usn on cards (usn);
CREATE INDEX ix_revlog_usn on revlog (usn);
CREATE INDEX ix_cards_nid on cards (nid);
CREATE INDEX ix_cards_sched on cards (did, queue, due);
CREATE INDEX ix_revlog_cid on revlog (cid);
CREATE INDEX ix_notes_csum on notes (csum);`;

async function digest(text, algorithm = 'SHA-256') {
  if (!globalThis.crypto?.subtle) throw new Error('Native Anki export requires a secure browser context (HTTPS or localhost).');
  const bytes = new Uint8Array(await crypto.subtle.digest(algorithm, new TextEncoder().encode(text)));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
// Permanent external identity contract. Never change this namespace or encoding.
// A stored card ID is authoritative, including pre-v90 scheduling IDs.
export async function studyCardIdForLogicalId(logicalId) {
  return digest(JSON.stringify(['study-card-v2',logicalId]));
}
export async function resolveExportCardId(project, card, notes = new Map((project.notes||[]).map(n=>[n.id,n]))) {
  if (card.cardId !== undefined) {
    if (typeof card.cardId !== 'string' || !/^[a-f0-9]{64}$/.test(card.cardId)) throw Error('Invalid persistent card identity.');
    return card.cardId;
  }
  // Unsaved builder cards use precisely the same identity as prepareBuiltDeck.
  const note=notes.get(card.noteId);
  if (!note || typeof card.type!=='string' || !card.type.trim()) throw Error('Missing persistent card identity or source note.');
  const logicalId=JSON.stringify([JSON.stringify([note.curriculumId?'curriculum':'note',note.curriculumId||note.id]),card.type]);
  return studyCardIdForLogicalId(logicalId);
}
export async function ankiGuidForCardId(cardId) {
  if(typeof cardId!=='string'||!/^[a-f0-9]{64}$/.test(cardId))throw Error('Invalid persistent card identity.');
  return (await digest('nanpa-linja-n:anki-card-guid:v1:'+cardId)).slice(0,20);
}
// Fixed Anki IDs for cards and notes that Anki has not numbered yet. They must
// not change between exports: Anki finds earlier reviews by card ID.
async function fixedRowId(kind,key,used){let id=1400000000000+parseInt((await digest(`nanpa-linja-n:anki-row:v1:${kind}:${key}`)).slice(0,12),16)%300000000000;while(used.has(id))id++;used.add(id);return id;}
// The original formatting of a field, if the field still has the same content.
function originalField(raw,cleaned){
  if(raw===undefined||!inertFieldHtml(raw))return cleaned;
  try{const names=(value,kind)=>mediaName(value,kind==='image'?/\.(?:png|jpe?g|webp|gif)$/i:/\.(?:wav|mp3|mp4|m4a|ogg|oga|opus)$/i);
    let tokens;try{tokens=parseGeneratedCardHtml(raw);}catch{tokens=extractTextMedia(raw,true,names,{discardedMarkup:0},{externalReferences:true});}
    return tokensHtml(validTokens(tokens))===cleaned?raw:cleaned;}catch{return cleaned;}
}
async function stableId(text) { return 1000000000000 + parseInt((await digest(text)).slice(0, 12), 16); }
function cleanHtml(html) { return String(html ?? '').replace(/\x1f/g, ' ').replace(/\x00/g, ''); }
function escapeHtml(text) { return String(text??'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function textForSort(html) {
  return parseGeneratedCardHtml(html).map(token=>token.kind==='text'?token.text:token.kind==='image'?` ${token.filename} `:token.kind==='sound'?`[sound:${token.filename}]`:token.kind==='url'?(token.label||token.url):'').join('');
}
function deckRecord(id, name, desc, now) { return {id,name,desc,mod:now,usn:-1,dyn:0,collapsed:false,browserCollapsed:false,conf:1,extendNew:0,extendRev:0,newToday:[0,0],revToday:[0,0],lrnToday:[0,0],timeToday:[0,0]}; }
const DECK_CONFIG={id:1,name:'Default',mod:0,usn:0,maxTaken:60,autoplay:true,timer:0,replayq:true,dyn:false,new:{bury:true,delays:[1,10],initialFactor:2500,ints:[1,4,0],order:1,perDay:20},lapse:{delays:[10],leechAction:0,leechFails:8,minInt:1,mult:0},rev:{bury:true,ease4:1.3,ivlFct:1,maxIvl:36500,perDay:200,hardFactor:1.2}};
const FONT_FACE=`@font-face{font-family:"NLN Card Sitelen";src:url('${ANKI_FONT_FILENAME}') format('truetype');unicode-range:${SITELEN_RANGE};}
`;
export const CANONICAL_ANKI_CSS=`${FONT_FACE}.card{font-family:"NLN Card Sitelen",Arial,sans-serif;font-size:22px;text-align:center;color:#1f1a14;background:#fffaf2;}
img{max-width:94%;max-height:45vh;object-fit:contain;}
.prompt{color:#6d6256;font-size:.72em;margin-bottom:1em;}
.sourceNumber,.answerNumber{font-size:1.8em;font-weight:700;}
.properName{font-size:1.25em;margin:.6em 0;}
.extra,.context,.nnp{font-size:.72em;color:#6d6256;margin-top:.8em;}
.customAnswer{font-size:1.35em;font-weight:650;margin:.35em 0;}
${MARKDOWN_CSS}`;
const ACTIVE_DIRECTIVE=/\[(?:sound\s*:|anki\s*:|\/?latex\s*\]|\/?\${1,2}\s*\])|\\[\[(]/i;
// Check both raw and entity-decoded metadata, including nested JSON strings.
// This is an export restriction only; it does not rewrite saved card data.
export function assertInertAnkiText(value,label){let text=String(value??'');for(let i=0;i<8;i++){if(ACTIVE_DIRECTIVE.test(text))throw Error(`${label}: raw Anki audio, command, LaTeX or MathJax directive is not permitted in exported text.`);const next=entities(text);if(next===text)return;text=next;}throw Error(`${label}: excessive nested entity encoding.`);}
// Generated HTML parser recognises the exact legacy external image encoding,
// but all newly exported fields must contain inert links only.
function exportField(html,label){try{const tokens=parseGeneratedCardHtml(html),bare=t=>t.format==='markdown'?t.text:withoutMath(t.text);assertInertAnkiText(tokens.map(t=>t.kind==='text'?bare(t):t.kind==='br'?'\n':t.kind==='image'||t.kind==='sound'||t.kind==='url'?' ': '').join(''),label);for(const t of tokens){if(t.kind==='text')assertInertAnkiText(bare(t),label);if(t.kind==='image')assertInertAnkiText(t.alt,label+' image alt');if(t.kind==='occlusion')for(const s of t.shapes)assertInertAnkiText(s.text,label+' image label');if(t.kind==='url'){assertInertAnkiText(t.url,label+' URL');assertInertAnkiText(t.label,label+' URL label');if(!externalHostAllowed(t.url))throw Error('Local or non-public external URL is not permitted in APKG export');}}return html.replace(/<a href="([^"<>]+)" data-nln-url="([^"<>]+)">(?:<img src="[^"<>]+" alt="[^"<>]*">)?([^<>]*)<\/a>/g,(all,href,data)=>urlHtml(JSON.parse(decodeCardText(data))));}catch(e){throw Error(label+': '+e.message);}}
function makeModel(id,did,now,css) {
  return {id,name:'Anki Study & Deck Builder Basic v2',type:0,mod:now,usn:-1,sortf:0,did,css,latexPre:'\\documentclass[12pt]{article}\n\\begin{document}',latexPost:'\\end{document}',latexsvg:false,req:[[0,'all',[0]]],tags:[],vers:[],flds:['Front','Back',...PROVENANCE_COLUMNS].map((name,ord)=>({name,ord,sticky:false,rtl:false,font:'Arial',size:20,media:[],description:'',plainText:false,collapsed:false,excludeFromSearch:false})),tmpls:[{name:'Card 1',ord:0,qfmt:'{{Front}}',afmt:'{{FrontSide}}<hr id=answer>{{Back}}',bqfmt:'',bafmt:'',did:null,bfont:'',bsize:0}]};
}

// Restricted, builder-owned HTML grammar. No HTML parser or arbitrary attributes,
// no URL resolution, no custom CSS/script, no user-authored HTML. The exact
// same parser guards preview, APKG export and legacy TSV export.
const CARD_CLASSES=new Set(['prompt','customAnswer','answerNumber','properName','properName answer','cartouche','nnp','extra','context','sourceNumber','pronunciation']);
const ENTITIES=Object.freeze({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"});
function decodeCardText(value) {
  if(/&(?!(?:amp|lt|gt|quot|#39);)/.test(value)||/[<>\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value))throw new Error('Unsupported or unescaped card text.');
  return value.replace(/&(amp|lt|gt|quot|#39);/g,(_,name)=>ENTITIES[name]);
}
function mediaName(value, extension) {
  if(!/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,199}$/.test(value)||!extension.test(value)||value.includes('..'))throw new Error(`Non-portable media reference: ${value.slice(0,200)}`);
  return value;
}
const occlusionAt=rest=>readOcclusionHtml(rest,decodeCardText);
export function parseGeneratedCardHtml(value) {
  const html=String(value??'');
  if(html.length>256*1024)throw new Error('Generated card exceeds the size limit.');
  const tokens=[], stack=[];let pos=0;
  const addText=raw=>{
    if(!raw)return;
    const text=decodeCardText(raw);
    if(/\[(?:sound\s*:|anki\s*:|\/?latex\s*\]|\/?\${1,2}\s*\])|\\[\[(]/i.test(withoutMath(text)))throw new Error('Unsupported raw Anki directive in card text: '+(mathRefusal(text)||'an Anki command')+'.');
    tokens.push({kind:'text',text});
  };
  while(pos<html.length){
    const rest=html.slice(pos);
    let m;
    if(rest.startsWith('<')){
      const md=readMarkdownHtml(rest,decodeCardText);if(md){tokens.push(md.token);pos+=md.length;continue;}
      if((m=/^<div(?: class="([A-Za-z ]+)")?>/.exec(rest))){
        if(m[1]&&!CARD_CLASSES.has(m[1]))throw new Error('Unsupported card class.');
        stack.push('div');tokens.push({kind:'open',tag:'div',className:m[1]||''});
      }else if((m=/^<([a-z]+)>/.exec(rest))&&INLINE_TAGS.includes(m[1])){stack.push(m[1]);tokens.push({kind:'open',tag:m[1]});}
      else if((m=/^<\/([a-z]+)>/.exec(rest))){if(stack.pop()!==m[1])throw new Error('Unbalanced card markup.');tokens.push({kind:'close',tag:m[1]});}
      else if((m=/^<br>/.exec(rest)))tokens.push({kind:'br'});
      else if((m=/^<a href="([^"<>]+)" data-nln-url="([^"<>]+)">(?:<img src="[^"<>]+" alt="[^"<>]*">)?([^<>]*)<\/a>/.exec(rest))){const t=normalizeUrlToken(JSON.parse(decodeCardText(m[2])));if(urlHtml(t)!==m[0]&&legacyUrlHtml(t)!==m[0])throw Error('Invalid generated external reference');tokens.push(t);}
      else if(rest.startsWith('<img ')&&(m=occlusionAt(rest))){tokens.push(m.token);m=[rest.slice(0,m.length)];}
      else if((m=/^<img src="([^"<>]+)"(?: alt="([^"<>]*)")?>/.exec(rest)))tokens.push({kind:'image',filename:mediaName(m[1],/\.(?:png|jpe?g|webp|gif)$/i),alt:m[2]?decodeCardText(m[2]):''});
      else throw new Error('Unsupported generated card markup. Only builder-owned formatting and media are permitted.');
      if(stack.length>12)throw new Error('Card markup is nested too deeply.');
      pos+=m[0].length;
    }else if((m=/^\[sound:([^\]]+)\]/.exec(rest))){
      tokens.push({kind:'sound',filename:mediaName(m[1],/\.(?:wav|mp3|mp4|m4a|ogg|oga|opus)$/i)});pos+=m[0].length;
    }else{
      const nextTag=rest.indexOf('<'), nextSound=rest.indexOf('[sound:');
      const ends=[nextTag,nextSound].filter(n=>n>=0);const length=ends.length?Math.min(...ends):rest.length;
      if(length<=0)throw new Error('Malformed audio reference.');
      addText(rest.slice(0,length));pos+=length;
    }
  }
  if(stack.length)throw new Error('Unbalanced card markup.');
  return tokens;
}
export function referencedMedia(cards) {
  const names=new Set();
  for(const card of cards)for(const html of [card.front,card.back])for(const token of parseGeneratedCardHtml(html))if(token.kind==='image'||token.kind==='occlusion'||token.kind==='sound')names.add(token.filename);
  for(const card of cards)for(const name of identityMedia(card.ankiIdentity))names.add(name);
  return names;
}

// history: write each card's schedule and complete review log (card.study).
export async function buildAnkiPackage({ project, cards, media, css = '', attribution = '', SQL = null, history = false, noteStyles = null }) {
  if (!project?.projectId || !project?.deck?.name?.trim()) throw new Error('A project identity and deck name are required.');
  if (!Array.isArray(cards)||!cards.length) throw new Error('No cards to export.');
  const required = referencedMedia(cards);
  // One stable model ID must always have the same trusted CSS, irrespective
  // of the deck's contents or the caller's previous style selection.
  css=CANONICAL_ANKI_CSS;
  let needsFont=false;
  let encodedMedia=0,decodedMedia=0;
  for(const name of required){const blob=media.get(name);if(!(blob instanceof Blob)||!blob.size||blob.size>10*1024*1024)throw Error(`Missing or oversized media: ${name}`);encodedMedia+=blob.size;if(encodedMedia>128*1024*1024)throw Error('APKG media exceeds archive budget');const v=await validateMedia(name,new Uint8Array(await blob.arrayBuffer()));decodedMedia+=v.decoded;if(decodedMedia>2*1024*1024*1024)throw Error('APKG media exceeds decoded media budget');}
  const sql = SQL || await loadSqlJs();
  const nowMs = Date.now(), now = Math.floor(nowMs/1000);
  // Deck/model IDs retain their existing contract; note GUIDs use card identity only.
  const namespace = 'nanpa-linja-n:anki-builder:v1';
  const deckId = project.deck.name.trim()==='Default' ? 1 : await stableId(`${namespace}:deck:${project.projectId}`);
  const modelId = await stableId(`${namespace}:basic-model-v2`);
  const deckName = project.deck.name.trim();
  for(const [name,value] of Object.entries({name:project.deck.name,description:project.deck.description,author:project.deck.author,attribution}))assertInertAnkiText(value,'Deck '+name);
  const desc = [project.deck.description, project.deck.author ? `Author: ${project.deck.author}` : '', attribution].filter(Boolean).map(escapeHtml).join('\n\n').replace(/\n/g,'<br>');
  // A combined deck keeps the original names of the decks it came from.
  const sources=[...new Set(cards.map(c=>c.packageDeck||deckName))],split=sources.length>1&&cards.some(c=>c.packageDeck),deckNames=split?sources:[deckName];
  for(const name of deckNames)if(!name.trim()||name.length>240||/[\x00-\x1f\x7f]/.test(name))throw Error('Invalid original deck name.');else assertInertAnkiText(name,'Deck name');
  const deckIds=new Map(),decks={1:deckRecord(1,'Default','',now)};
  for(const [i,name] of deckNames.entries()){const id=name==='Default'?1:name===deckName?deckId:await stableId(`${namespace}:source-deck:${project.projectId}:${name}`);deckIds.set(name,id);decks[id]=deckRecord(id,name,name===deckName||!deckNames.includes(deckName)&&i===0?desc:'',now);}
  const mainDeck=deckIds.get(deckNames.includes(deckName)?deckName:deckNames[0]);
  // Include ancestor decks for valid nested deck names.
  for(const full of deckNames){const components=full.split('::');
  for (let i=1;i<components.length;i++){ const name=components.slice(0,i).join('::'); if(name==='Default'||deckIds.has(name)) continue; const id=await stableId(`${namespace}:parent:${name}`); decks[id]=deckRecord(id,name,'',now); }}
  const styles=validNoteStyles(noteStyles);
  const model = makeModel(modelId,deckId,now,css);
  const states=cards.map(c=>c.ankiState?validAnkiState(c.ankiState):null);
  // One first day for the whole package; due days are counted from it.
  const source=states.find(Boolean),crt=history?source?.crt??firstDay([nowMs,...cards.flatMap(c=>(c.study?.reviews||[]).map(r=>r.at))]):now,offset=source?.offset??zoneAt(crt);
  const conf = {activeDecks:[mainDeck],curDeck:mainDeck,curModel:modelId,newSpread:0,collapseTime:1200,timeLim:0,estTimes:true,dueCounts:true,sortType:'noteFld',sortBackwards:false,addToCur:true,nextPos:cards.length+1,schedVer:history?2:1,...(history?{sched2021:true,creationOffset:offset,dayLearnFirst:false}:{})};
  const seen = new Set(), notes = new Map((project.notes||[]).map(n=>[n.id,n]));
  const models={[modelId]:model}, groups=new Map(), rows=[];
  for(const card of cards){
    const cardId=await resolveExportCardId(project,card,notes);
    if(seen.has(cardId))throw Error(`Duplicate card identity: ${cardId}`);seen.add(cardId);
    if(card.legacyAnkiIdentity)throw Error('Original Anki note structure was not saved by the earlier importer. Reimport the original APKG or explicitly export an independent converted copy.');
    const a=card.ankiIdentity?validateAnkiIdentity(card.ankiIdentity):null;
    if(a?.reason)throw Error(a.reason);
    const label=`Card ${rows.length+1} (${card.label||cardId.slice(0,12)})`;
    if(!a?.recipe?.occlusion&&/ data-nln-occlusion=/.test(card.front+card.back))throw Error(`${label}: an image occlusion card needs its original note type. Import the original APKG again, or leave this card out.`);
  const front=exportField(cleanHtml(card.front),label+' front'),back=exportField(cleanHtml(card.back),label+' back');
    if(!front.trim()||!back.trim())throw Error('Empty front/back');
    const guid=a?.guid||await ankiGuidForCardId(cardId),ord=a?.ord??0;
    let g=groups.get(guid);
    const mid=a&&!a.native?a.modelId:modelId;
    if(a&&!a.native){
      if(mid===modelId)throw Error('Imported note type conflicts with native note type.');
      const original=modelFromRecipe(mid,a.recipe,deckId,styles[mid]??css,FONT_FACE);
      if(models[mid]&&JSON.stringify(models[mid])!==JSON.stringify(original))throw Error('Conflicting original Anki note type definitions.');models[mid]=original;
    }
    if(!g){g={guid,mid,ords:new Set(),recipe:a&&!a.native?a.recipe:null,fields:a&&!a.native?[...a.fields]:null,raw:a?.raw||{},edits:new Map(),tags:new Set(),mod:card.modifiedAt??a?.mod??now,items:[]};groups.set(guid,g);}
    if(g.mid!==mid||g.ords.has(ord)||JSON.stringify(g.recipe)!==JSON.stringify(a&&!a.native?a.recipe:null))throw Error('Duplicate or conflicting Anki GUID and ordinal.');
    if(card.modifiedAt!==undefined&&(!Number.isSafeInteger(card.modifiedAt)||card.modifiedAt<0))throw Error('Invalid card modification timestamp');// A change to a field no card shows still makes the note newer.
  g.mod=Math.max(g.mod,card.modifiedAt??0,a?.mod??0);g.ords.add(ord);g.items.push({card,front,back,ord,cardId});
    const provenance=exportProvenance(card,project,attribution);const tags=g.recipe?String(card.tags||''):exportTags(card.tags,provenance);/* original notes keep exactly their own tags */assertInertAnkiText(tags,label+' tags');for(const t of tags.split(/\s+/).filter(Boolean))g.tags.add(t);
    if(g.recipe){
      if(JSON.stringify(g.fields)!==JSON.stringify(a.fields))throw Error('Conflicting original field snapshots for the same Anki note.');
      const t=recipeTemplate(g.recipe,ord),composite=t.front===null||t.back===null;for(const [field,value] of [[t.front,front],[t.back,back]]){if(composite||field===null)continue;
        if(g.edits.has(field)&&g.edits.get(field)!==value)throw Error('Conflicting edits to a shared Anki note field. Edit sibling cards consistently or export an independent converted copy.');g.edits.set(field,value);
      }
    }else{
      if(g.items.length!==1)throw Error('Anki GUID collision. Export aborted.');
      const metadata=apkgMetadataValues(provenance);const n=notes.get(card.noteId),siblingId=card.siblingId||(n?JSON.stringify([n.curriculumId?'curriculum':'note',n.curriculumId||n.id]):null),logicalId=card.logicalId||(siblingId?JSON.stringify([siblingId,card.type]):null);metadata[metadata.length-1]=JSON.stringify({...provenance,internalCardId:cardId,...(logicalId&&siblingId?{internalLogicalId:logicalId,internalSiblingId:siblingId,internalType:card.type}:{})});
      for(let i=0;i<metadata.length;i++)assertInertAnkiText(metadata[i],label+' metadata / '+PROVENANCE_COLUMNS[i]);
      g.fields=[front,back,...metadata.map(escapeHtml)];
    }
    rows.push({g,ord,card,cardId,state:states[rows.length],did:deckIds.get(split?card.packageDeck||deckName:deckName)});
  }
  for(const g of groups.values())if(g.recipe){
    for(const [field,value] of g.edits){if(g.fields[field]!==value&&!g.items.every(x=>x.card.modifiedAt!==undefined))g.mod=Math.max(now,g.mod+1);g.fields[field]=value;}
    // Every exported card must exist for these fields. A missing sibling is
    // allowed: it was deleted here or belongs to another deck, and Anki keeps
    // its own copy of that card when it updates the note.
    const possible=noteOrdinals(g.recipe,g.fields);
    if([...g.ords].some(o=>!possible.includes(o)))throw Error(`Note “${textForSort(g.fields[g.recipe.sortf]).slice(0,60)}”: a card no longer matches its fields. Open “Edit note fields”, save, and export again.`);
    for(const item of g.items){const t=recipeTemplate(g.recipe,item.ord);if(t.front===null||t.back===null){const [f,b]=renderIdentitySides(g.recipe,item.ord,g.fields);if(exportField(f,'Original template front')!==item.front||exportField(b,'Original template back')!==item.back)throw Error('Composite Anki template cannot represent the current flattened card edits. Restore the shared fields or export an independent converted copy.');}}
    g.fields=g.fields.map((f,i)=>exportField(f,`Note ${g.guid} field ${g.recipe.names[i]}`));
    for(const f of g.fields)for(const token of parseGeneratedCardHtml(f))if(token.kind==='image'||token.kind==='sound'){if(!required.has(token.filename))throw Error('Original non-displayed field requires media not retained in this deck.');}
  }
  // Unedited fields go back exactly as Anki had them.
  for(const g of groups.values())g.stored=g.recipe?g.fields.map((f,i)=>originalField(g.raw[i],f)):g.fields;
  // Include the approved font and notices only if actual exported fields contain sitelen pona.
  for(const g of groups.values())for(const f of g.fields)if(hasSitelen(entities(f)))needsFont=true;
  // The deck's own styling, plus the sitelen pona font if the deck needs it.
  if(needsFont)for(const [id,css] of Object.entries(styles))if(models[id])models[id]={...models[id],css:FONT_FACE+withFontFallback(css,'NLN Card Sitelen')};
  const staticAssets=needsFont?await approvedAnkiAssets():[];
  const exportMedia=new Map(media);for(const [name,blob] of staticAssets)exportMedia.set(name,blob);
  const db = new sql.Database();
  try {
    db.run(COLLECTION_SCHEMA);db.run('BEGIN');
    db.run('INSERT INTO col VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',[1,crt,nowMs,nowMs,11,0,0,0,JSON.stringify(conf),JSON.stringify(models),JSON.stringify(decks),JSON.stringify({1:DECK_CONFIG}),JSON.stringify({})]);
    // Original note and card IDs where Anki assigned them. IDs from two
    // collections can clash; the first one keeps the number.
    const noteIds=new Set(),cardIds=new Set();
    for(const {g,card,state} of rows)if(state&&card.ankiIdentity&&!g.nid&&!noteIds.has(state.nid)){g.nid=state.nid;noteIds.add(g.nid);}
    for(const g of groups.values()){
      if(!g.nid)g.nid=await fixedRowId('note',g.guid,noteIds);
      const sort=g.recipe?textForSort(g.fields[g.recipe.sortf]):textForSort(g.fields[0]);
      const csum=parseInt((await digest(textForSort(g.fields[0]),'SHA-1')).slice(0,8),16);
      db.run('INSERT INTO notes VALUES (?,?,?,?,?,?,?,?,?,?,?)',[g.nid,g.guid,g.mid,g.mod,-1,' '+[...g.tags].join(' ')+' ',g.stored.join('\x1f'),sort,csum,0,'']);
    }
    for(const r of rows)if(r.state&&!cardIds.has(r.state.id)){r.cid=r.state.id;cardIds.add(r.cid);}
    for(const r of rows)if(!r.cid)r.cid=await fixedRowId('card',r.cardId,cardIds);
    // New cards keep Anki's positions unless cards were moved here. Added cards
    // go next to the card before them, or follow the last one.
    const known=rows.filter(r=>r.state).map(r=>r.state),ordered=key=>known.every((t,i)=>!i||key(known[i-1])<=key(t)),position=t=>t.type===0?t.due:JSON.parse(t.data).pos??-1;
    const keep=history&&known.length>0&&(ordered(position)||ordered(t=>t.id)),reviewIds=new Set(),lastKnown=rows.findLastIndex(r=>r.state);let place=0;
    let reviewCount=0;
    for(const [index,r] of rows.entries()){
      const {row,log}=history?cardSchedule({...r.card.study,state:r.state,crt,offset,position:place=!keep?index+1:r.state?Math.max(0,position(r.state)):index>lastKnown?place+1:place}):{row:{type:0,queue:0,due:index+1,ivl:0,factor:0,reps:0,lapses:0,left:0,flags:0,data:'{}'},log:[]};
      if(history&&!keep){if(row.type===0)row.due=index+1;else row.data=JSON.stringify({...JSON.parse(row.data),pos:index+1});}
      const newest=log.at(-1)?.[0]||0,mod=history&&r.state?Math.max(r.state.mod,newest>lastAnkiEvent(r.state)?Math.floor(newest/1000):0):r.g.mod;
      db.run('INSERT INTO cards VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',[r.cid,r.g.nid,r.did,r.ord,mod,-1,row.type,row.queue,row.due,row.ivl,row.factor,row.reps,row.lapses,row.left,0,0,row.flags,row.data==='{}'?'':row.data]);
      // Review IDs are times in milliseconds and must be unique in Anki.
      for(const [at,ease,ivl,lastIvl,factor,time,type] of log){let id=at;while(reviewIds.has(id))id++;reviewIds.add(id);reviewCount++;db.run('INSERT INTO revlog VALUES (?,?,?,?,?,?,?,?,?)',[id,r.cid,-1,ease,ivl,lastIvl,factor,time,type]);}
    }
    db.run('COMMIT');
    const bytes=db.export();
    const names=[...required,...staticAssets.map(([name])=>name)].sort();
    const mapping=Object.fromEntries(names.map((name,i)=>[String(i),name]));
    // An .apkg is a ZIP inside, but must not be labelled as one: some browsers
    // then rename the download to .zip.
    const blob=await createZipBlob([{name:'collection.anki2',data:bytes},{name:'media',data:JSON.stringify(mapping)},...names.map((name,i)=>({name:String(i),data:exportMedia.get(name)}))],{mimeType:'application/octet-stream'});
    if(blob.size>128*1024*1024)throw Error('APKG exceeds 128 MiB archive limit');
    return {blob,cardCount:cards.length,mediaCount:names.length,reviewCount,noteIds:[...groups.values()].filter(g=>!g.items.some(x=>x.card.convertedCopy)).map(g=>g.nid)};
  } finally { db.close(); }
}

// Checked before export so one unusual card does not block a whole deck.
// convertible: only the original note type is unavailable, so an independent
//   front/back copy is possible. blocked: the content itself may not be exported.
export function exportIssues(cards){
 const issues=[];
 cards.forEach((card,index)=>{
  const a=card.ankiIdentity,label=card.label||'Card '+(index+1);
  try{
   if(!a?.recipe?.occlusion&&/ data-nln-occlusion=/.test(card.front+card.back))throw Error('Image occlusion without its original note type.');
   exportField(cleanHtml(card.front),'Front');exportField(cleanHtml(card.back),'Back');
   for(const f of a?.fields||[])exportField(f,'Original field');
  }catch(e){issues.push({index,label,kind:'blocked',guid:a?.guid||null,reason:/directive/i.test(e.message)?'It contains '+(mathRefusal([card.front,card.back,...(a?.fields||[])].map(f=>entities(f)).join('\n'))||'an Anki command')+', which is not allowed here.':/external URL/i.test(e.message)?'It links to a local or non-public address.':e.message});return;}
  let reason=card.legacyAnkiIdentity?'Its original note type was not saved by an earlier version.':a?.reason||'';
  if(!reason&&a?.recipe){
   if(!noteOrdinals(a.recipe,a.fields).includes(a.ord))reason='It no longer matches its note fields.';
   else{const t=recipeTemplate(a.recipe,a.ord);if(t.front===null||t.back===null){const [f,b]=renderIdentitySides(a.recipe,a.ord,a.fields);if(exportField(f,'')!==exportField(cleanHtml(card.front),'')||exportField(b,'')!==exportField(cleanHtml(card.back),''))reason='Its layout was edited separately from its note fields.';}}
  }
  if(reason)issues.push({index,label,kind:'convertible',guid:a?.guid||null,reason});
 });
 // Notes stay whole: if one of its cards is left out, so are the others.
 const blocked=new Set(issues.filter(i=>i.kind==='blocked'&&i.guid).map(i=>i.guid));
 cards.forEach((card,index)=>{const g=card.ankiIdentity?.guid;if(g&&blocked.has(g)&&!issues.some(i=>i.index===index))issues.push({index,label:card.label||'Card '+(index+1),kind:'blocked',guid:g,reason:'Belongs to the same note as a card that cannot be exported.'});});
 return issues.sort((x,y)=>x.index-y.index);
}
