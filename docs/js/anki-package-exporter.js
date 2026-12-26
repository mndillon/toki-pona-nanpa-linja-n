import {approvedAnkiAssets,ANKI_FONT_FILENAME} from './anki-approved-font.js?v=115';
import {entities} from './anki-interchange-html.js?v=115';
import {validateMedia} from './anki-interchange-media.js?v=115';
import {readMarkdownHtml,MARKDOWN_CSS} from './anki-card-markdown.js?v=97';
import {hasSitelen,SITELEN_RANGE} from './anki-card-font.js?v=97';
import {normalizeUrlToken,urlHtml,legacyUrlHtml,externalHostAllowed} from './anki-external-media.js?v=115';
import {validateAnkiIdentity,modelFromRecipe,renderIdentitySides,recipeTemplate,clozeOrdinals} from './anki-identity.js?v=115';
import {PROVENANCE_COLUMNS,exportProvenance,exportTags,apkgMetadataValues} from './anki-provenance.js?v=115';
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
async function stableId(text) { return 1000000000000 + parseInt((await digest(text)).slice(0, 12), 16); }
function cleanHtml(html) { return String(html ?? '').replace(/\x1f/g, ' ').replace(/\x00/g, ''); }
function escapeHtml(text) { return String(text??'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function textForSort(html) {
  return parseGeneratedCardHtml(html).map(token=>token.kind==='text'?token.text:token.kind==='image'?` ${token.filename} `:token.kind==='sound'?`[sound:${token.filename}]`:token.kind==='url'?(token.label||token.url):'').join('');
}
function deckRecord(id, name, desc, now) { return {id,name,desc,mod:now,usn:-1,dyn:0,collapsed:false,browserCollapsed:false,conf:1,extendNew:0,extendRev:0,newToday:[0,0],revToday:[0,0],lrnToday:[0,0],timeToday:[0,0]}; }
const DECK_CONFIG={id:1,name:'Default',mod:0,usn:0,maxTaken:60,autoplay:true,timer:0,replayq:true,dyn:false,new:{bury:true,delays:[1,10],initialFactor:2500,ints:[1,4,0],order:1,perDay:20},lapse:{delays:[10],leechAction:0,leechFails:8,minInt:1,mult:0},rev:{bury:true,ease4:1.3,ivlFct:1,maxIvl:36500,perDay:200,hardFactor:1.2}};
export const CANONICAL_ANKI_CSS=`@font-face{font-family:"NLN Card Sitelen";src:url('${ANKI_FONT_FILENAME}') format('truetype');unicode-range:${SITELEN_RANGE};}
.card{font-family:"NLN Card Sitelen",Arial,sans-serif;font-size:22px;text-align:center;color:#1f1a14;background:#fffaf2;}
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
function exportField(html,label){try{const tokens=parseGeneratedCardHtml(html);assertInertAnkiText(tokens.map(t=>t.kind==='text'?t.text:t.kind==='br'?'\n':t.kind==='image'||t.kind==='sound'||t.kind==='url'?' ': '').join(''),label);for(const t of tokens){if(t.kind==='text')assertInertAnkiText(t.text,label);if(t.kind==='image')assertInertAnkiText(t.alt,label+' image alt');if(t.kind==='url'){assertInertAnkiText(t.url,label+' URL');assertInertAnkiText(t.label,label+' URL label');if(!externalHostAllowed(t.url))throw Error('Local or non-public external URL is not permitted in APKG export');}}return html.replace(/<a href="([^"<>]+)" data-nln-url="([^"<>]+)">(?:<img src="[^"<>]+" alt="[^"<>]*">)?([^<>]*)<\/a>/g,(all,href,data)=>urlHtml(JSON.parse(decodeCardText(data))));}catch(e){throw Error(label+': '+e.message);}}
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
export function parseGeneratedCardHtml(value) {
  const html=String(value??'');
  if(html.length>256*1024)throw new Error('Generated card exceeds the size limit.');
  const tokens=[], stack=[];let pos=0;
  const addText=raw=>{
    if(!raw)return;
    const text=decodeCardText(raw);
    if(/\[(?:sound\s*:|anki\s*:|\/?latex\s*\]|\/?\${1,2}\s*\])|\\[\[(]/i.test(text))throw new Error('Unsupported raw Anki directive in card text.');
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
      }else if((m=/^<strong>/.exec(rest))){stack.push('strong');tokens.push({kind:'open',tag:'strong'});}
      else if((m=/^<\/(div|strong)>/.exec(rest))){if(stack.pop()!==m[1])throw new Error('Unbalanced card markup.');tokens.push({kind:'close',tag:m[1]});}
      else if((m=/^<br>/.exec(rest)))tokens.push({kind:'br'});
      else if((m=/^<a href="([^"<>]+)" data-nln-url="([^"<>]+)">(?:<img src="[^"<>]+" alt="[^"<>]*">)?([^<>]*)<\/a>/.exec(rest))){const t=normalizeUrlToken(JSON.parse(decodeCardText(m[2])));if(urlHtml(t)!==m[0]&&legacyUrlHtml(t)!==m[0])throw Error('Invalid generated external reference');tokens.push(t);}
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
  for(const card of cards)for(const html of [card.front,card.back])for(const token of parseGeneratedCardHtml(html))if(token.kind==='image'||token.kind==='sound')names.add(token.filename);
  return names;
}

export async function buildAnkiPackage({ project, cards, media, css = '', attribution = '', SQL = null }) {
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
  const decks = {1:deckRecord(1,'Default','',now),[deckId]:deckRecord(deckId,deckName,desc,now)};
  // Include ancestor decks for valid nested deck names.
  const components=deckName.split('::');
  for (let i=1;i<components.length;i++){ const name=components.slice(0,i).join('::'); if(name==='Default') continue; const id=await stableId(`${namespace}:parent:${name}`); decks[id]=deckRecord(id,name,'',now); }
  const model = makeModel(modelId,deckId,now,css);
  const conf = {activeDecks:[deckId],curDeck:deckId,curModel:modelId,newSpread:0,collapseTime:1200,timeLim:0,estTimes:true,dueCounts:true,sortType:'noteFld',sortBackwards:false,addToCur:true,nextPos:cards.length+1,schedVer:1};
  const seen = new Set(), notes = new Map((project.notes||[]).map(n=>[n.id,n]));
  const models={[modelId]:model}, groups=new Map(), rows=[];
  for(const card of cards){
    const cardId=await resolveExportCardId(project,card,notes);
    if(seen.has(cardId))throw Error(`Duplicate card identity: ${cardId}`);seen.add(cardId);
    if(card.legacyAnkiIdentity)throw Error('Original Anki note structure was not saved by the earlier importer. Reimport the original APKG or explicitly export an independent converted copy.');
    const a=card.ankiIdentity?validateAnkiIdentity(card.ankiIdentity):null;
    if(a?.reason)throw Error(a.reason);
    const label=`Card ${rows.length+1} (${card.label||cardId.slice(0,12)})`;
    const front=exportField(cleanHtml(card.front),label+' front'),back=exportField(cleanHtml(card.back),label+' back');
    if(!front.trim()||!back.trim())throw Error('Empty front/back');
    const guid=a?.guid||await ankiGuidForCardId(cardId),ord=a?.ord??0;
    let g=groups.get(guid);
    const mid=a&&!a.native?a.modelId:modelId;
    if(a&&!a.native){
      if(mid===modelId)throw Error('Imported note type conflicts with native note type.');
      const original=modelFromRecipe(mid,a.recipe,deckId,now,css);
      if(models[mid]&&JSON.stringify(models[mid])!==JSON.stringify(original))throw Error('Conflicting original Anki note type definitions.');models[mid]=original;
    }
    if(!g){g={guid,mid,ords:new Set(),recipe:a&&!a.native?a.recipe:null,fields:a&&!a.native?[...a.fields]:null,edits:new Map(),tags:new Set(),mod:card.modifiedAt??a?.mod??now,items:[]};groups.set(guid,g);}
    if(g.mid!==mid||g.ords.has(ord)||JSON.stringify(g.recipe)!==JSON.stringify(a&&!a.native?a.recipe:null))throw Error('Duplicate or conflicting Anki GUID and ordinal.');
    if(card.modifiedAt!==undefined&&(!Number.isSafeInteger(card.modifiedAt)||card.modifiedAt<0))throw Error('Invalid card modification timestamp');g.mod=Math.max(g.mod,card.modifiedAt??a?.mod??0);g.ords.add(ord);g.items.push({card,front,back,ord,cardId});
    const provenance=exportProvenance(card,project,attribution);const tags=exportTags(card.tags,provenance);assertInertAnkiText(tags,label+' tags');for(const t of tags.split(/\s+/).filter(Boolean))g.tags.add(t);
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
    rows.push({g,ord});
  }
  for(const g of groups.values())if(g.recipe){
    for(const [field,value] of g.edits){if(g.fields[field]!==value&&!g.items.every(x=>x.card.modifiedAt!==undefined))g.mod=Math.max(now,g.mod+1);g.fields[field]=value;}
    // Never reconstruct missing siblings by accident. A subset may not be a
    // native Anki note if its remaining fields generate additional cards.
    if(g.recipe.cloze){const ords=clozeOrdinals(g.recipe,g.fields);if(ords.length!==g.ords.size||ords.some(o=>!g.ords.has(o)))throw Error('Incomplete cloze note: export every original cloze card together or create an independent converted copy.');}
    else for(const [ord,t] of g.recipe.templates.entries())if((t.front===null||g.fields[t.front].trim())&&(t.conditional===null||g.fields[t.conditional].trim())&&!g.ords.has(ord))throw Error('Incomplete Anki note: a sibling card is missing. Export the complete note or an independent converted copy.');
    for(const item of g.items){const t=recipeTemplate(g.recipe,item.ord);if(t.front===null||t.back===null){const [f,b]=renderIdentitySides(g.recipe,item.ord,g.fields);if(exportField(f,'Original template front')!==item.front||exportField(b,'Original template back')!==item.back)throw Error('Composite Anki template cannot represent the current flattened card edits. Restore the shared fields or export an independent converted copy.');}}
    g.fields=g.fields.map((f,i)=>exportField(f,`Note ${g.guid} field ${g.recipe.names[i]}`));
    for(const f of g.fields)for(const token of parseGeneratedCardHtml(f))if(token.kind==='image'||token.kind==='sound'){if(!required.has(token.filename))throw Error('Original non-displayed field requires media not retained in this deck.');}
  }
  // Include the approved font and notices only if actual exported fields contain sitelen pona.
  for(const g of groups.values())for(const f of g.fields)if(hasSitelen(entities(f)))needsFont=true;
  const staticAssets=needsFont?await approvedAnkiAssets():[];
  const exportMedia=new Map(media);for(const [name,blob] of staticAssets)exportMedia.set(name,blob);
  const db = new sql.Database();
  try {
    db.run(COLLECTION_SCHEMA);db.run('BEGIN');
    db.run('INSERT INTO col VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',[1,now,nowMs,nowMs,11,0,0,0,JSON.stringify(conf),JSON.stringify(models),JSON.stringify(decks),JSON.stringify({1:DECK_CONFIG}),JSON.stringify({})]);
    let index=0;
    for(const g of groups.values()){
      g.nid=nowMs+index++;
      const sort=g.recipe?textForSort(g.fields[g.recipe.sortf]):textForSort(g.fields[0]);
      const csum=parseInt((await digest(textForSort(g.fields[0]),'SHA-1')).slice(0,8),16);
      db.run('INSERT INTO notes VALUES (?,?,?,?,?,?,?,?,?,?,?)',[g.nid,g.guid,g.mid,g.mod,-1,' '+[...g.tags].join(' ')+' ',g.fields.join('\x1f'),sort,csum,0,'']);
    }
    index=0;for(const {g,ord} of rows){const cid=nowMs+groups.size+index;db.run('INSERT INTO cards VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',[cid,g.nid,deckId,ord,g.mod,-1,0,0,index+1,0,0,0,0,0,0,0,0,'']);index++;}
    db.run('COMMIT');
    const bytes=db.export();
    const names=[...required,...staticAssets.map(([name])=>name)].sort();
    const mapping=Object.fromEntries(names.map((name,i)=>[String(i),name]));
    const blob=await createZipBlob([{name:'collection.anki2',data:bytes},{name:'media',data:JSON.stringify(mapping)},...names.map((name,i)=>({name:String(i),data:exportMedia.get(name)}))]);
    if(blob.size>128*1024*1024)throw Error('APKG exceeds 128 MiB archive limit');
    return {blob,cardCount:cards.length,mediaCount:names.length};
  } finally { db.close(); }
}
