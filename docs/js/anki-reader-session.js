import {TP_SOURCE_LIMIT} from './anki-tp-limits.js?v=114';
export {TP_SOURCE_LIMIT};
/* Reader-local drafts only; Anki remains authoritative for deck structure. */
import {firstTpTarget,firstTpKey,transcriptionTargetKey,transcriptionText,transcriptionClock,isTranscriptionPlaceholder,effectiveReaderMarker} from './anki-reader-transcription.js?v=121';
export {firstTpTarget,firstTpKey,transcriptionText,transcriptionClock};
export const targetKey=transcriptionTargetKey;
// The only target is the first typed block. Raw text is never ambiguous.
export const hasAmbiguousTarget=()=>false;
export const imageNames=c=>c.images.map(t=>t.filename);
export const freshImage=()=>({state:'open',read:false,flags:null,text:null,doneText:null,signature:null,editedAt:0});
// Card-level text is separated by blank lines on export. A single image is exact.
// For multiple images only an unambiguous paragraph count is distributed; otherwise
// retain the whole new source on the first image, clear other drafts only after archiving.
function adopt(r,c){
 const typed=transcriptionText(c),text=typed??effectiveReaderMarker(c),clock=transcriptionClock(c),previous=r.committed;
 r.target=targetKey(c);r.ankiEditedAt=clock;r.editedAt=clock;r.committed=typed;delete r.resolution;delete r.resolutionBack;
 if(text===null){if(previous!==null&&previous!==undefined)for(const s of r.states){if(s.state==='ignored')continue;s.state='open';s.saved=false;s.inCard=null;s.incoming='';s.text='';s.doneText=null;s.signature=null;s.editedAt=clock;}return r;}
 const chunks=text.split('\n\n');let active=r.states.flatMap((s,i)=>s.state==='ignored'?[]:[i]);if(!active.length)active.push(0);
 // A card can hold the text of only some of its images. Return it to those.
 const used=active.filter(i=>r.states[i].inCard);if(used.length&&(used.length===1||used.length===chunks.length))active=used;
 const values=active.length===1?[text]:chunks.length===active.length?chunks:[text,...active.slice(1).map(()=> '')];
 active.forEach((i,j)=>{const s=r.states[i],value=values[j];s.incoming=value;s.text=value;s.saved=false;s.inCard=value.trim()?value:null;s.doneText=s.state==='done'&&value.trim()?value:null;s.editedAt=clock;s.signature=null;if(s.state==='done'&&!value.trim())s.state='open';});
 return r;
}
export const newRecord=c=>adopt({cardId:c.id,names:imageNames(c),source:null,target:targetKey(c),states:c.images.map(freshImage),committed:null},c);
export const sourceKey=async(api,deck,card,digest)=>{
 const hashes=[];for(const name of imageNames(card)){const blob=await api.readReaderImage(deck.id,deck.revision,card.id,name);hashes.push([name,await digest(new Uint8Array(await blob.arrayBuffer()))]);}return JSON.stringify(hashes);
};
export function reconcileTarget(record,card){
 const r=structuredClone(record),key=targetKey(card),clock=transcriptionClock(card);
 // v112 raw-target records are not a deletion of a typed source. Keep all
 // existing draft state and make completed raw readings exportable as TP.
 let oldTyped=false;try{oldTyped=JSON.parse(r.target)?.[0]==='tp';}catch{}
 if(!oldTyped&&!firstTpTarget(card)){
  const legacy=effectiveReaderMarker(card);
  if(r.target!==key||legacy!==null){r.target=key;r.ankiEditedAt=clock;r.committed=null;delete r.resolution;delete r.resolutionBack;return {record:r,archived:null,winner:'unchanged'};}
 }
 if(r.target===key&&clock<=(r.ankiEditedAt||0)){r.ankiEditedAt=clock;delete r.resolution;delete r.resolutionBack;return {record:r,archived:null,winner:'unchanged'};}
 // A legacy draft has no reliable edit timestamp. If the Anki target changed,
 // prefer its current value and archive the old draft, never invent a timestamp.
 if((r.editedAt||0)>clock&&clock>0){r.target=key;r.ankiEditedAt=clock;r.committed=transcriptionText(card);delete r.resolution;delete r.resolutionBack;return {record:r,archived:null,winner:'reader'};}
 const archived=structuredClone(record);return {record:adopt(r,card),archived,winner:'anki'};
}
export function reconcileRecords(deck,previous=[],verified=new Map()){
 const records=[],archived=[],previousById=new Map(previous.map(r=>[r.cardId,r])),currentIds=new Set(deck.cards.map(c=>c.id));
 for(const c of deck.cards){const old=previousById.get(c.id),names=imageNames(c),source=verified.get(c.id);
  if(!old){records.push(newRecord(c));continue;}
  if(JSON.stringify(old.names)!==JSON.stringify(names)||(old.source&&source!==undefined&&source!==old.source)){
   archived.push(old);const r=newRecord(c);r.source=source??null;
   // Replacing an image invalidates the reading even if the old card answer
   // still exists. Do not copy that old answer onto a different image.
   if(old.target===targetKey(c))r.states=c.images.map(freshImage);records.push(r);continue;
  }
  const result=reconcileTarget(old,c),r=result.record;r.source=source??old.source;
  if(result.archived)archived.push(result.archived);records.push(r);
 }
 for(const old of previous)if(!currentIds.has(old.cardId))archived.push(old);
 return {records,archived};
}
export function noteTextEdit(record,state,when=Date.now()){
 const clock=Math.max(when,(record.editedAt||0)+1,(record.ankiEditedAt||0)+1);
 state.editedAt=clock;state.saved=true;record.editedAt=clock;return clock;
}
// What one image contributes to its card: every correction as soon as it is made,
// and a reading marked done. An unchecked reading that nobody touched is not
// written; the card then keeps what it already holds for that image.
export function cardText(record,s){
 if(s.state==='ignored')return null;
 const usable=t=>typeof t==='string'&&t.trim()?t:null;
 if(s.state==='done')return usable(s.doneText)??usable(s.text);
 if(s.saved)return usable(s.text);
 if(s.inCard!==undefined)return usable(s.inCard);
 // Drafts kept by earlier versions have neither mark.
 const inCard=typeof record.committed==='string'&&(record.committed===s.text||record.committed.split('\n\n').includes(s.text));
 return s.editedAt>0||inCard?usable(s.text):null;
}
export function pendingText(record){
 if(!record.source)return null;
 const parts=record.states.map(s=>cardText(record,s)).filter(t=>t!==null);if(!parts.length)return null;
 const text=parts.join('\n\n');if(text.length>TP_SOURCE_LIMIT)throw Error(`Transcription exceeds ${TP_SOURCE_LIMIT} characters per Toki Pona block. Draft retained.`);return text===record.committed?null:text;
}
// parts: what each image contributed when the card was written.
export const cardParts=record=>record.states.map(s=>cardText(record,s));
export function markCommitted(record,value,parts){record.committed=value;record.states.forEach((s,i)=>{if(s.state!=='ignored')s.inCard=parts[i];});}
export function assertTarget(record,card){if(record.target!==targetKey(card))throw Error('Card back changed in Anki. Review the current back before saving this draft.');}
export const draftId=id=>'linked-deck:'+id;
export const scopeKey=(deckId,record,pos)=>JSON.stringify([deckId,record.cardId,record.source,pos]);
// Order-preserving token alignment, bounded to avoid a quadratic allocation for
// very large transcripts. Match prefix/suffix even above the LCS work budget.
const sig=t=>JSON.stringify([t.w,t.sz||'',t.tal||0,t.as??null]);
export function alignTokens(oldRows,newRows){
 const a=oldRows.flatMap((row,line)=>row.map(t=>({t,line}))),b=newRows.flatMap((row,line)=>row.map(t=>({t,line}))),map=new Map();
 const A=a.map(x=>sig(x.t)),B=b.map(x=>sig(x.t));let i=0,j=0;
 while(i<A.length&&i<B.length&&A[i]===B[i]){map.set(i,i);i++;}
 while(j<A.length-i&&j<B.length-i&&A[A.length-1-j]===B[B.length-1-j]){map.set(B.length-1-j,A.length-1-j);j++;}
 const n=A.length-i-j,m=B.length-i-j;
 if(n*m<=1e6&&n&&m){const d=Array.from({length:n+1},()=>new Uint32Array(m+1));for(let x=n-1;x>=0;x--)for(let y=m-1;y>=0;y--)d[x][y]=A[i+x]===B[i+y]?1+d[x+1][y+1]:Math.max(d[x+1][y],d[x][y+1]);let x=0,y=0;while(x<n&&y<m){if(A[i+x]===B[i+y]){map.set(i+y,i+x);x++;y++;}else if(d[x+1][y]>=d[x][y+1])x++;else y++;}}
 // Equal-length gaps between matched anchors are unambiguous replacements.
 const anchors=[[-1,-1],...[...map].sort((x,y)=>x[0]-y[0]),[B.length,A.length]];
 for(let k=1;k<anchors.length;k++){const [bn,an]=anchors[k],[bp,ap]=anchors[k-1];if(bn-bp===an-ap)for(let q=1;q<bn-bp;q++)if(a[ap+q].line===b[bp+q].line)map.set(bp+q,ap+q);}
 let z=0;return newRows.map(row=>row.map(t=>{const at=z++,k=map.get(at),old=k===undefined?null:a[k];return {token:t,old,exact:!!old&&A[k]===B[at]};}));
}
