import {validateCut} from './anki-cut-data.js?v=122';
import {validateCardPreferences} from './anki-card-preferences.js?v=114';
import {encodePersonalBackup,decodePersonalBackup} from './anki-personal-notes-data.js?v=122';
import {validateAnkiIdentity,assertIdentityPairs} from './anki-identity.js?v=122';
import {validAnkiState,withoutHistory} from './anki-history.js?v=122';
import {validNoteStyles} from './anki-card-css.js?v=122';
import {validateProvenance,storedProvenance} from './anki-provenance.js?v=122';
/* Versioned, data-only editable deck backup. No imported HTML/CSS/JS execution.
 * ZIP reader, token rules, and binary media checks are shared with interchange.
 * Source project and media-generation settings are validated by the builder
 * before storage. No partial deck is committed on a failed restore. */
import {inspectZip,ZIP_LIMIT,TOTAL_LIMIT} from './anki-interchange-zip.js';
import {createZipBlob} from './simple-zip.js';
import {validTokens,tokenMedia,tokensHtml,tokenText,contentful,portableName,identityMedia} from './anki-study-data.js?v=122';
import {parseGeneratedCardHtml} from './anki-package-exporter.js?v=122';
import {validateMedia} from './anki-interchange-media.js?v=122';
import {MODEL,reviewCard} from './anki-study-fsrs.js?v=5';
const MiB=1024*1024, MAX_CARDS=22000, MAX_ENTRIES=12000, MAX_HISTORY=250000;
const UTF8=new TextDecoder('utf-8',{fatal:true}),enc=new TextEncoder();
const ck=(c,m)=>{if(!c)throw Error('Deck backup: '+m);};
const obj=(v,keys,label)=>{ck(v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype,label+' must be a record');ck(Object.keys(v).every(k=>keys.includes(k)),label+' has an unsupported property');return v;};
const str=(v,max,label,empty=true)=>{ck(typeof v==='string'&&v.length<=max&&(empty||v.trim())&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v),'invalid '+label);return v;};
const id=v=>{ck(typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),'invalid card ID');return v;};
const integer=(v,min,max,label)=>{ck(Number.isSafeInteger(v)&&v>=min&&v<=max,'invalid '+label);return v;};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const cardKeys=['id','logicalId','siblingId','moduleId','type','label','front','back','frontTokens','backTokens','tags','sourceDeck','sourceNoteId','sourceCardId','packageDeck','packageTemplate','packageTemplateName','tpEditor','provenance','ankiIdentity','ankiState','modifiedAt','legacyAnkiIdentity','readerTranscription','transcriptionEditedAt','cut'];
function validatedCard(c,validateEditor){
 obj(c,cardKeys,'card');const result={id:id(c.id),logicalId:str(c.logicalId,4096,'logical ID',false),siblingId:str(c.siblingId,4096,'sibling ID',false),type:str(c.type,256,'card type',false),label:str(c.label,256,'card label',false)};
 for(const [key,max] of [['moduleId',240],['tags',8192],['sourceDeck',240],['sourceNoteId',240],['sourceCardId',240],['packageDeck',240],['packageTemplate',256],['packageTemplateName',100]])if(Object.hasOwn(c,key))result[key]=str(c[key],max,key);
 if(Object.hasOwn(c,'legacyAnkiIdentity')){ck(c.legacyAnkiIdentity===true,'invalid legacy identity marker');result.legacyAnkiIdentity=true;}
 if(Object.hasOwn(c,'modifiedAt'))result.modifiedAt=integer(c.modifiedAt,0,Number.MAX_SAFE_INTEGER,'card modification timestamp');
 if(Object.hasOwn(c,'cut'))result.cut=validateCut(c.cut);
 if(Object.hasOwn(c,'transcriptionEditedAt'))result.transcriptionEditedAt=integer(c.transcriptionEditedAt,0,Number.MAX_SAFE_INTEGER,'transcription edit timestamp');
 if(Object.hasOwn(c,'ankiIdentity'))result.ankiIdentity=validateAnkiIdentity(c.ankiIdentity);
 if(Object.hasOwn(c,'ankiState'))result.ankiState=validAnkiState(c.ankiState);
 if(Object.hasOwn(c,'provenance'))result.provenance=validateProvenance(c.provenance);
 const declarative=Object.hasOwn(c,'frontTokens')||Object.hasOwn(c,'backTokens');
 const layouts={};for(const side of ['front','back']){
  const raw=str(c[side],256*1024,side);const t=validTokens(declarative?c[side+'Tokens']:parseGeneratedCardHtml(raw));ck(contentful(t),'empty card side');
  // Legacy/native card markup is restricted to builder-owned tags. For
  // imported cards raw text is inert and must agree with the token layout.
  if(declarative){ck(raw===tokenText(t)||raw===tokensHtml(t)||raw===tokensHtml(t,{legacyExternal:true}),'inconsistent card text/layout');result[side+'Tokens']=t;}
  result[side]=raw;layouts[side]=t;
 }
 if(Object.hasOwn(c,'readerTranscription')){obj(c.readerTranscription,['text'],'Reader transcription');const value=str(c.readerTranscription.text,256*1024,'Reader transcription text',false);validTokens([{kind:'text',text:value}]);result.readerTranscription={text:value};}
 if(Object.hasOwn(c,'tpEditor')){ck(declarative&&typeof validateEditor==='function','missing editor metadata validator');result.tpEditor=validateEditor(c.tpEditor,layouts);}
 return {card:result,refs:[...tokenMedia(layouts.front),...tokenMedia(layouts.back),...identityMedia(result.ankiIdentity)]};
}
function deckRecord(deck){return {name:str(deck.name,240,'deck name',false),description:str(deck.description??'',8192,'description'),attribution:str(deck.attribution??'',32768,'attribution'),projectId:str(deck.projectId??'',512,'project ID'),...(Object.keys(deck.noteStyles||{}).length?{noteStyles:validNoteStyles(deck.noteStyles)}:{})};}
function stateRecord(s){obj(s,['model','phase','due','lastReview','stability','difficulty','reps','lapses','step'],'review state');ck(s.model===MODEL,'unsupported scheduler model');integer(s.due,0,8640000000000000,'due time');if(s.lastReview!==null)integer(s.lastReview,0,8640000000000000,'last review');integer(s.reps,0,Number.MAX_SAFE_INTEGER-1,'review count');integer(s.lapses,0,s.reps,'lapse count');ck(Number.isFinite(s.stability)&&Number.isFinite(s.difficulty)&&(s.reps?s.stability>=.001&&s.stability<=36500&&s.difficulty>=1&&s.difficulty<=10:s.stability===0&&s.difficulty===0),'invalid memory state');reviewCard(s,3,s.lastReview??0);return {model:s.model,phase:s.phase,due:s.due,lastReview:s.lastReview,stability:s.stability,difficulty:s.difficulty,reps:s.reps,lapses:s.lapses,step:s.step};}
function reviewRecord(raw){
 obj(raw,['model','progress','history'],'review data');ck(raw.model===MODEL&&Array.isArray(raw.progress)&&raw.progress.length<=MAX_HISTORY&&Array.isArray(raw.history)&&raw.history.length<=MAX_HISTORY,'unsupported or oversized review history');const ids=new Set(),progress=[],history=[];
 for(const p of raw.progress){obj(p,['cardId','state'],'progress entry');const cardId=id(p.cardId);ck(!ids.has(cardId),'duplicate progress entry');ids.add(cardId);progress.push({cardId,state:stateRecord(p.state)});}
 for(const h of raw.history){obj(h,['cardId','siblingId','label','day','at','grade','before','after','model'],'history entry');ck(h.model===MODEL,'unsupported review model');const at=integer(h.at,0,8640000000000000,'review time'),grade=integer(h.grade,1,4,'review grade'),before=stateRecord(h.before),after=stateRecord(h.after);ck(eq(reviewCard(before,grade,at),after),'inconsistent review transition');ck(typeof h.day==='string'&&/^\d{4,6}-\d{2}-\d{2}$/.test(h.day),'invalid review day');history.push({cardId:id(h.cardId),siblingId:str(h.siblingId,4096,'history sibling ID',false),label:str(h.label,256,'history label',false),day:h.day,at,grade,before,after,model:MODEL});}
 return {model:MODEL,progress,history};
}
function validateCards(input,validateEditor){ck(Array.isArray(input)&&input.length<=MAX_CARDS,'card count limit');const ids=new Set(),logical=new Set(),cards=[],refs=new Set();for(const raw of input){const {card,refs:files}=validatedCard(raw,validateEditor);ck(!ids.has(card.id)&&!logical.has(card.logicalId),'duplicate card identity');ids.add(card.id);logical.add(card.logicalId);cards.push(card);for(const n of files)refs.add(n);}assertIdentityPairs(cards);return {cards,refs};}
const json=(v)=>JSON.stringify(v);
const parse=(b)=>JSON.parse(UTF8.decode(b));
function archiveEntry(name,data){return {name,data};}
// Anki's schedule and log are study history too, and follow the same choice.
const unstudied=c=>c.ankiState?{...c,ankiState:withoutHistory(c.ankiState)}:c;
export async function buildEditableBackup({deck,assets,progress=[],history=[],personalNotes=[]},{validateProject,validateEditor,includeReview=true}={}){
 // Bundle provenance is intentionally excluded from deckRecord; restoration creates an independent deck.
 const d=deckRecord(deck),{cards,refs}=validateCards((includeReview?deck.cards:deck.cards.map(unstudied)).map(c=>({...c,provenance:storedProvenance(c,deck)})),validateEditor),files=new Map(assets.map(a=>[a.filename,a.blob]));ck(files.size===assets.length&&files.size===refs.size&&[...refs].every(n=>files.has(n)),'media references do not match stored assets');
 const preferences=validateCardPreferences(deck.cardPreferences||[]);
 const entries=[],manifest={format:'tp-anki-editable-backup',version:preferences.length?3:personalNotes.length?2:1,project:typeof deck.projectSnapshot==='string',review:!!includeReview,...(preferences.length?{personalNotes:!!personalNotes.length}:{})};
 entries.push(archiveEntry('manifest.json',json(manifest)),archiveEntry('deck.json',json(d)),archiveEntry('cards.json',json(cards)));
 if(preferences.length)entries.push(archiveEntry('card-preferences.json',json(preferences)));
 if(personalNotes.length){const notes=await encodePersonalBackup(personalNotes);entries.push(archiveEntry('personal-notes.json',json(notes.rows)),...notes.entries);}
 if(manifest.project){ck(typeof validateProject==='function','project validation unavailable');await validateProject(deck.projectSnapshot);entries.push(archiveEntry('project.json',deck.projectSnapshot));}
 if(includeReview){const review=reviewRecord({model:MODEL,progress:progress.map(({cardId,state})=>({cardId,state})),history:history.map(({id,deckId,...h})=>h)});entries.push(archiveEntry('review-history.json',json(review)));}
 let decoded=0;
 for(const [name,blob] of files){ck(portableName(name)&&blob instanceof Blob&&blob.size>0&&blob.size<=10*MiB,'invalid stored media');const v=await validateMedia(name,new Uint8Array(await blob.arrayBuffer()));decoded+=v.decoded;ck(decoded<=2*1024*MiB,'decoded media budget exceeded');entries.push(archiveEntry('media/'+name,v.blob));}
 const size=entries.reduce((n,e)=>n+(typeof e.data==='string'?enc.encode(e.data).length:e.data.size),0);ck(entries.length<=MAX_ENTRIES&&size<=TOTAL_LIMIT,'archive exceeds existing 128 MiB / entry limits');
 const blob=await createZipBlob(entries);ck(blob.size<=ZIP_LIMIT,'archive exceeds existing 128 MiB limit');return blob;
}
export async function prepareEditableBackup(bytes,{validateProject,validateEditor,restoreReview=true,newProjectId=crypto.randomUUID()}={}){
 const zip=inspectZip(bytes),read=async(name,max)=>parse(await zip.extract(name,max));
 const manifest=obj(await read('manifest.json',4096),['format','version','project','review','personalNotes'],'backup manifest');ck(manifest.format==='tp-anki-editable-backup'&&[1,2,3].includes(manifest.version)&&(manifest.version===3?typeof manifest.personalNotes==='boolean':!Object.hasOwn(manifest,'personalNotes'))&&typeof manifest.project==='boolean'&&typeof manifest.review==='boolean','unsupported backup format');
 const d=deckRecord(obj(await read('deck.json',1024*1024),['name','description','attribution','projectId','noteStyles'],'deck'));
 const {cards:stored,refs}=validateCards(await read('cards.json',128*MiB),validateEditor),cards=restoreReview?stored:stored.map(unstudied),expected=new Set(['manifest.json','deck.json','cards.json',...Array.from(refs,n=>'media/'+n)]);
 let projectSnapshot;if(manifest.project){expected.add('project.json');ck(typeof validateProject==='function','project validation unavailable');projectSnapshot=await validateProject(UTF8.decode(await zip.extract('project.json',48*MiB)),newProjectId,d.name);ck(typeof projectSnapshot==='string','invalid source project');}
 let review=null;if(manifest.review){expected.add('review-history.json');const checked=reviewRecord(await read('review-history.json',128*MiB));if(restoreReview)review=checked;}
 let personalNotes=[];if(manifest.version===2||manifest.version===3&&manifest.personalNotes){expected.add('personal-notes.json');personalNotes=await decodePersonalBackup(await read('personal-notes.json',64*MiB),(name,max)=>zip.extract(name,max),expected);}
 let cardPreferences=[];if(manifest.version===3){expected.add('card-preferences.json');cardPreferences=validateCardPreferences(await read('card-preferences.json',32*MiB));}
 ck(zip.entries.size===expected.size&&[...expected].every(n=>zip.entries.has(n)),'unexpected or missing archive entries');
 let decoded=0,byteSize=enc.encode(JSON.stringify(cards)).length;const assets=[];for(const filename of refs){const data=await zip.extract('media/'+filename,10*MiB),v=await validateMedia(filename,data);decoded+=v.decoded;byteSize+=v.blob.size;ck(decoded<=2*1024*MiB&&byteSize<=TOTAL_LIMIT,'deck media budget exceeded');assets.push({filename,blob:v.blob});}
 return {prepared:{...d,projectId:newProjectId,cards,assets,byteSize,...(personalNotes.length?{personalNotes}:{}),...(cardPreferences.length?{cardPreferences}:{}),...(projectSnapshot===undefined?{}:{projectSnapshot})},review};
}
