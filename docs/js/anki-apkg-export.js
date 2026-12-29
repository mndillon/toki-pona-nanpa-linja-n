/* Turns a stored deck into an .apkg. Used by the library screen and the tests. */
import {storedProvenance} from './anki-provenance.js?v=122';
import {validTokens,tokensHtml} from './anki-study-data.js?v=122';
import {convertedCardId,renderIdentitySides,needsFieldEditor} from './anki-identity.js?v=122';
import {parseGeneratedCardHtml,buildAnkiPackage,exportIssues} from './anki-package-exporter.js?v=122';
import {validateExportedApkg} from './anki-interchange.js?v=122';

const side=(c,s)=>tokensHtml(validTokens(c[s+'Tokens']||parseGeneratedCardHtml(c[s])));
const compact=html=>html.replace(/\s+/g,'');
// keep: the copy continues the card's schedule and reviews (history export).
async function independent(card,keep=false){const {ankiIdentity,legacyAnkiIdentity,modifiedAt,ankiState,study,...rest}=card;return {...rest,convertedCopy:true,...(keep?{...(ankiState?{ankiState}:{}),study}:{}),cardId:await convertedCardId(card.cardId)};}

// Export records for every card, plus the problems a person should decide on.
// study: {progress,history} of the deck, for an export with study history.
export async function planApkgExport(deck,{converted=false,study=null}={}){
  const progress=new Map((study?.progress||[]).map(p=>[p.cardId,p.state])),suspended=new Set((deck.cardPreferences||[]).filter(p=>p.suspended).map(p=>p.cardId)),reviews=new Map();
  for(const h of study?.history||[]){if(!reviews.has(h.cardId))reviews.set(h.cardId,[]);reviews.get(h.cardId).push(h);}
  const notes=new Map(),cards=[];
  for(const c of deck.cards){
    let noteId=c.siblingId,curriculumId='';try{const [kind,key]=JSON.parse(c.siblingId);noteId=key;if(kind==='curriculum')curriculumId=key;}catch{}
    if(!notes.has(noteId))notes.set(noteId,{id:noteId,curriculumId,source:'',nanpaFormat:false});
    let card={cardId:c.id,logicalId:c.logicalId,siblingId:c.siblingId,modifiedAt:c.modifiedAt??c.ankiIdentity?.mod??Math.floor((deck.createdAt||deck.updatedAt||Date.now())/1000),...(c.ankiIdentity?{ankiIdentity:c.ankiIdentity}:{}),...((c.legacyAnkiIdentity||c.packageTemplate&&!c.ankiIdentity)?{legacyAnkiIdentity:true}:{}),...(c.ankiState?{ankiState:c.ankiState}:{}),...(c.packageDeck?{packageDeck:c.packageDeck}:{}),...(study?{study:{progress:progress.get(c.id)||null,reviews:reviews.get(c.id)||[],suspended:suspended.has(c.id)}}:{}),noteId,type:c.type,label:c.label,front:side(c,'front'),back:side(c,'back'),tags:c.tags||'',provenance:storedProvenance(c,deck)};
    // Earlier versions trimmed spaces beside bold text differently. If that is
    // the only difference, use the sides computed from the note's fields.
    if(needsFieldEditor(card.ankiIdentity))try{const [f,b]=renderIdentitySides(card.ankiIdentity.recipe,card.ankiIdentity.ord,card.ankiIdentity.fields);if(compact(f)===compact(card.front)&&compact(b)===compact(card.back))card={...card,front:f,back:b};}catch{/* reported below */}
    cards.push(converted?await independent(card):card);
  }
  const project={projectId:deck.projectId||deck.id,deck:{name:deck.name,description:deck.description||''},notes:[...notes.values()]};
  return {project,cards,history:!!study,issues:exportIssues(cards)};
}
// convertible cards become independent front/back cards; blocked ones are left out.
export async function resolveApkgIssues(plan){
  const byIndex=new Map(plan.issues.map(i=>[i.index,i.kind])),cards=[];
  for(const [i,c] of plan.cards.entries()){if(byIndex.get(i)==='blocked')continue;cards.push(byIndex.get(i)==='convertible'?await independent(c,plan.history):c);}
  if(!cards.length)throw Error('None of these cards can be exported to Anki.');
  return {...plan,cards,issues:[]};
}
export async function buildDeckApkg(plan,{deck,assets,manifest}){
  if(plan.issues.length)throw Error(plan.issues[0].label+': '+plan.issues[0].reason);
  const media=new Map(assets.map(a=>[a.filename,a.blob])),result=await buildAnkiPackage({project:plan.project,cards:plan.cards,media,attribution:deck.attribution||'',history:plan.history,noteStyles:deck.noteStyles});
  await validateExportedApkg({blob:result.blob,cards:plan.cards,media,manifest});return result;
}
