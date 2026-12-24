/* Data-only Reader transcription patch. Never interprets text as HTML or OCR commands. */
import {assertTpBlockSource,ordinaryTpSettings} from './anki-card-editor-data.js?v=114';
import {inflateCardBlocks,serializeCardBlocks,removeBlockToken} from './anki-card-blocks.js?v=114';
import {validTokens} from './anki-study-data.js?v=114';
export const TRANSCRIPTION_PENDING='Transcription pending';
export const isTranscriptionPlaceholder=t=>typeof t==='string'&&[TRANSCRIPTION_PENDING,TRANSCRIPTION_PENDING+'.'].includes(t.trim());
const plain=t=>t?.kind==='text'&&t.format!=='markdown';
const emptySide=()=>({layoutVersion:2,blocks:[]});
// Explicit editor metadata, not visible token type, defines a TP block.
export function firstTpTarget(card){
 const m=card.tpEditor?.back;
 if(Array.isArray(m?.blocks))return m.blocks.length?{kind:'ordered',block:m.blocks[0]}:null;
 return m&&typeof m.source==='string'?{kind:'legacy',block:m}:null;
}
export function firstTpKey(card){const t=firstTpTarget(card);return t?JSON.stringify(['tp',t.block.source]):null;}
export function transcriptionTargetKey(card){return firstTpKey(card)??JSON.stringify([null,[]]);}
export function transcriptionText(card){return firstTpTarget(card)?.block.source??null;}
export const transcriptionClock=c=>Number.isSafeInteger(c?.transcriptionEditedAt)&&c.transcriptionEditedAt>=0?c.transcriptionEditedAt:0;
// Compatibility only: identify a v109–v112 mistakenly stored raw transcript.
// Never infer ownership from a lone text block, and never synchronise raw text.
export function effectiveReaderMarker(card){
 if(firstTpTarget(card))return null;
 const marker=card.readerTranscription?.text;
 return typeof marker==='string'&&marker.trim()&&!isTranscriptionPlaceholder(marker)&&(card.backTokens||[]).filter(t=>plain(t)&&t.text===marker).length===1?marker:null;
}
export function stampTranscription(previous,card,when){
 const out={...card};
 if(previous&&firstTpTarget(out)&&out.readerTranscription){const text=firstTpTarget(out).block.source;if(text.trim())out.readerTranscription={text};else delete out.readerTranscription;}
 // Do not renew a stale raw marker on a normal Text-block edit.
 if(previous&&transcriptionTargetKey(previous)!==transcriptionTargetKey(out))out.transcriptionEditedAt=Math.max(transcriptionClock(previous),when);
 else if(previous&&Object.hasOwn(previous,'transcriptionEditedAt'))out.transcriptionEditedAt=previous.transcriptionEditedAt;
 else if(previous)delete out.transcriptionEditedAt;
 return out;
}
function orderedSide(tokens,meta,{infer=false}={}){
 if(Array.isArray(meta?.blocks))return {...structuredClone(meta),layoutVersion:2};
 if(!meta&&!infer)return emptySide();
 // Preserve legacy grouping on the front and explicit old TP metadata. Do
 // not infer a new back transcription from other raw text or attachments.
 const blocks=inflateCardBlocks(tokens,meta);
 for(const b of blocks)if(b.kind==='tp'&&!b.settings)b.settings=ordinaryTpSettings();
 const z=serializeCardBlocks(blocks);
 if(JSON.stringify(z.tokens)!==JSON.stringify(tokens))throw Error('Legacy card editor layout needs to be saved in the Builder before OCR export.');
 return z.metadata;
}
function rawIndices(tokens,side){return tokens.flatMap((t,i)=>plain(t)&&!side.blocks.some(b=>i>=b.start&&i<b.start+b.length)?[i]:[]);}
function removeRaw(tokens,side,at){tokens.splice(at,1);for(const b of side.blocks)if(b.start>at)b.start--;}
function addFirst(tokens,side,at,text){
 tokens.splice(at,0,{kind:'text',text});
 for(const b of side.blocks)if(b.start>=at)b.start++;
 side.blocks.unshift({start:at,length:1,source:text,settings:ordinaryTpSettings(),showLatin:true,latinIndex:0,generated:[]});
}
export function patchReaderTranscription(card,text,resolution=null){
 if(typeof text!=='string'||!text.trim())throw Error('Enter a nonempty transcription within the card text limit.');
 if(/\[(?:sound\s*:|anki\s*:|\/?latex\s*\]|\/?\${1,2}\s*\])|\\[\[(]/i.test(text))throw Error('Unsupported raw Anki directive in transcription.');
 assertTpBlockSource(text);validTokens([{kind:'text',text}]);
 const back=validTokens(card.backTokens),front=validTokens(card.frontTokens||[]),first=firstTpTarget(card),marker=effectiveReaderMarker(card);
 if(resolution!==null&&first&&(resolution.mode!=='first-tp'||resolution.expectedTarget!==firstTpKey(card)))throw Error('The first Toki Pona block changed. Refresh and retry.');
 if(resolution!==null&&!first&&resolution.mode!=='append')throw Error('Ordinary text is not an OCR synchronisation target. Refresh and retry.');
 const tpEditor={front:orderedSide(front,card.tpEditor?.front,{infer:true}),back:orderedSide(back,card.tpEditor?.back)};
 const side=tpEditor.back;
 if(first&&side.blocks[0]?.source!==first.block.source)throw Error('Legacy first Toki Pona block is ambiguous. Save its layout in the Builder before OCR export.');
 // Remove only the first exact standalone placeholder, wherever it occurs.
 // A placeholder embedded inside a TP block or Markdown is not a raw block.
 let at=rawIndices(back,side).find(i=>isTranscriptionPlaceholder(back[i].text));
 if(at!==undefined)removeRaw(back,side,at);
 if(!first){
  // Repair a provably owned old raw transcript on the next export. A stale,
  // absent or duplicate marker never authorises deletion of ordinary text.
  const old=marker===null?undefined:rawIndices(back,side).find(i=>back[i].text===marker);
  if(old!==undefined){removeRaw(back,side,old);if(at===undefined)at=old;else if(old<at)at--;}
  if(at===undefined){if(back.length&&back.at(-1).kind!=='br'&&!(back.at(-1).kind==='close'&&back.at(-1).tag==='div'))back.push({kind:'br'});at=back.length;}
  addFirst(back,side,at,text);
 }else{
  const b=side.blocks[0];
  if(b.latinIndex>=0){const pos=b.start+b.latinIndex;if(!plain(back[pos]))throw Error('First Toki Pona block has an invalid Latin text position.');back[pos]={kind:'text',text};}
  else{back.splice(b.start,0,{kind:'text',text});b.latinIndex=0;b.length++;for(const g of b.generated)g.index++;for(const later of side.blocks.slice(1))later.start++;}
  b.source=text;b.showLatin=true;
  // Ownership is the explicit first block range, not the filename or just
  // the generation-provenance list (manually grouped media also belong to it).
  // Leave identical-source exports and all other blocks untouched.
  if(first.block.source!==text&&back.slice(b.start,b.start+b.length).some(t=>t.kind==='image'||t.kind==='sound')){
   const start=b.start,length=b.length;
   const local=inflateCardBlocks(back.slice(start,start+length),{layoutVersion:2,blocks:[{...b,start:0}]})[0];
   for(const token of [...local.tokens])if(token.kind==='image'||token.kind==='sound')removeBlockToken(local,token);
   const cleaned=serializeCardBlocks([local]);
   back.splice(start,length,...cleaned.tokens);
   side.blocks[0]={...cleaned.metadata.blocks[0],start};
   for(const later of side.blocks.slice(1))later.start+=cleaned.tokens.length-length;
  }
 }
 return {...card,tpEditor,backTokens:validTokens(back),readerTranscription:{text}};
}

// Both export routes use exactly the same ownership and invalidation rules.
export function patchPortableReaderTranscription(card,text){return patchReaderTranscription(card,text);}
