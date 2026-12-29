/* Turns pieces cut from a card image into new cards of the same deck. The
 * card they come from is never changed. Pieces can be opened and changed again. */
import {readLibraryDeck,saveLibraryCards} from './anki-study-storage.js?v=122';
import {validateCut} from './anki-cut-data.js?v=122';
import {validTokens} from './anki-study-data.js?v=122';
import {parseGeneratedCardHtml} from './anki-package-exporter.js?v=122';
import {APPLICATION_URL,storedProvenance} from './anki-provenance.js?v=122';
import {TRANSCRIPTION_PENDING,patchReaderTranscription} from './anki-reader-transcription.js?v=122';
const FIELD='Cut from image',tokens=(c,side)=>validTokens(c[side+'Tokens']||parseGeneratedCardHtml(c[side]));
// Local pictures on the given sides, once each, in card order.
export function cuttableImages(card,sides=['front','back'],{covered=true}={}){
  const out=[];for(const side of sides)for(const t of tokens(card,side))if((t.kind==='image'||covered&&t.kind==='occlusion')&&!out.some(x=>x.filename===t.filename))out.push({side,filename:t.filename,alt:t.alt||''});return out;
}
const origin=(name,s)=>`${name} ${s.kind} ${s.x},${s.y} ${s.w}x${s.h}`;
function madeFrom(card){const v=card.provenance?.fields?.find(f=>f.name===FIELD)?.value,m=v&&/^(.+) (rect|oval|loop) (\d{1,5}),(\d{1,5}) (\d{1,5})x(\d{1,5})$/.exec(v);return m?{filename:m[1],shape:{kind:m[2]==='oval'?'oval':'rect',x:+m[3],y:+m[4],w:+m[5],h:+m[6]}}:null;}
// The picture on a card that was cut from another image, and how it was made.
// Without stored settings (cards from v120, or returned from Anki) only the
// area is known: exact is false.
function cutPicture(card){
  const made=madeFrom(card);if(!made||!made.shape.w||!made.shape.h)return null;const front=[...new Set(tokens(card,'front').filter(t=>t.kind==='image').map(t=>t.filename))],cut=card.cut;
  if(cut&&cut.image===made.filename&&front.includes(cut.result))return {image:cut.image,result:cut.result,shape:cut.shape,clean:cut.clean,exact:true};
  return front.length===1?{image:made.filename,result:front[0],shape:made.shape,clean:null,exact:false}:null;
}
export function cutCards(deck,filename){return deck.cards.flatMap((card,i)=>{const cut=cutPicture(card);return cut?.image===filename?[{...cut,cardId:card.id,number:i+1,answer:tokens(card,'back').filter(t=>t.kind==='text').map(t=>t.text).join(' ').slice(0,200)}]:[];});}
const hash=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
const cutData=(image,result,p)=>validateCut({image,result,shape:p.shape,clean:p.clean});
/* pieces become new cards. changes replace the picture of cards made earlier;
 * their answer, identity and study history stay. */
export async function saveImagePieces({deckId,cardId,images,pieces,changes=[]}){
  const made=[],edits=[];for(const p of changes)edits.push({p,filename:`tp_nln_user_${await hash(p.blob)}.png`});
  for(const [i,p] of pieces.entries()){
    const filename=`tp_nln_user_${await hash(p.blob)}.png`,sid=JSON.stringify(['note',crypto.randomUUID()]);let back={backTokens:[{kind:'text',text:TRANSCRIPTION_PENDING}]};
    // The answer is a Toki Pona block, exactly as the OCR Reader stores one.
    if(p.answer)try{const c=patchReaderTranscription({frontTokens:[],backTokens:back.backTokens},p.answer);back={backTokens:c.backTokens,tpEditor:c.tpEditor};}catch(e){throw Error(`Answer of piece ${i+1}: ${e.message}`);}
    made.push({p,filename,card:{logicalId:JSON.stringify([sid,'general']),siblingId:sid,type:'general',label:'General card',moduleId:'',...back}});
  }
  for(let attempt=0;;attempt++){
    const {deck,assets}=await readLibraryDeck(deckId),cards=deck.cards.map(c=>({...c,frontTokens:tokens(c,'front'),backTokens:tokens(c,'back')})),from=cards.findIndex(c=>c.id===cardId);
    if(from<0&&made.length)throw Error('The original card was deleted in another window.');
    let changed=0;const skipped=[];
    for(const {p,filename} of edits){
      const i=cards.findIndex(c=>c.id===p.cardId),k=i<0?-1:cards[i].frontTokens.findIndex(t=>t.kind==='image'&&t.filename===p.result);
      // Deleted, or given another picture, in another window: leave it alone.
      if(k<0){skipped.push(p.number);continue;}
      const c=cards[i],image=images[p.image].filename,fields=(c.provenance?.fields||[]).map(f=>f.name===FIELD?{name:FIELD,value:origin(image,p.shape)}:f);
      cards[i]={...c,frontTokens:c.frontTokens.map((t,n)=>n===k?{...t,filename}:t),provenance:{...c.provenance,fields},cut:cutData(image,filename,p)};changed++;
    }
    if(!made.length&&!changed)throw Error('These cards were changed or deleted in another window.');
    const names=new Set(images.map(i=>i.filename));let at=from+1,earlier=0;while(at<cards.length&&names.has(madeFrom(cards[at])?.filename)){at++;earlier++;}
    const added=[];if(made.length){const source=storedProvenance(cards[from],deck),kept=Object.fromEntries(['author','source','licence','copyright','attribution','description','sourceDeck'].filter(k=>source[k]).map(k=>[k,source[k]]));
    const tags=String(cards[from].tags||'').split(/\s+/).filter(t=>t&&!/^sp_source_image(?:::|$)/i.test(t)).join(' ');
    added.push(...made.map(({p,filename,card},i)=>{const image=images[p.image],name=(image.alt||'Image').slice(0,200);return {...card,cut:cutData(image.filename,filename,p),tags,provenance:{origin:source.origin||APPLICATION_URL,...kept,fields:[{name:FIELD,value:origin(image.filename,p.shape)}]},frontTokens:[{kind:'image',filename,alt:`${name} – piece ${earlier+i+1}`}]};}));
    cards.splice(at,0,...added);}const media=new Map(assets.map(a=>[a.filename,a.blob]));for(const {p,filename} of [...made,...edits])media.set(filename,p.blob);
    try{await saveLibraryCards(deck,cards,[...media].map(([filename,blob])=>({filename,blob})));return {count:added.length,changed,skipped,position:at+1,logicalId:added[0]?.logicalId??cards.find(c=>edits.some(e=>e.p.cardId===c.id))?.logicalId};}
    // Another window saved in between, for example the Reader: use its version.
    catch(e){if(attempt||!/^Deck changed/.test(e.message)&&!/changed in another tab/.test(e.message))throw e;}
  }
}
export function savedMessage(r){
  const n=(v,one,many)=>`${v} ${v===1?one:many}`,out=[];if(r.count)out.push(`${n(r.count,'new card','new cards')} added from position ${r.position}.`);if(r.changed)out.push(`${n(r.changed,'card has','cards have')} a new picture; answers and study history stay.`);
  if(r.skipped.length)out.push(`Not changed, because it was changed or deleted in another window: card ${r.skipped.join(', ')}.`);return out.join(' ');
}
// Opens the tool for one card. Resolves to the result of the save, to
// {open: card ID} if the person wants to see a card, or to null.
export async function cutCardImages({deckId,cardId,sides,covered,filename=null,studying=false}){
  const {openImageCutter}=await import('./anki-image-cutter.js?v=122'),{deck,assets}=await readLibraryDeck(deckId),card=deck.cards.find(c=>c.id===cardId);if(!card)throw Error('This card was deleted in another window.');
  const media=new Map(assets.map(a=>[a.filename,a.blob])),images=cuttableImages(card,sides,{covered}).filter(i=>media.get(i.filename)instanceof Blob);
  if(!images.length)throw Error('This card has no image that can be cut.');
  // While studying, the answers of other cards are not shown.
  const saved=images.flatMap((im,src)=>cutCards(deck,im.filename).filter(c=>media.has(c.result)).map(c=>({...c,src,picture:media.get(c.result),answer:studying?'':c.answer})));
  return openImageCutter({start:Math.max(0,images.findIndex(i=>i.filename===filename)),images:images.map((i,n)=>({label:`${n+1}. ${i.side==='front'?'Front':'Back'}${i.alt?': '+i.alt.slice(0,60):''}`,blob:media.get(i.filename)})),saved,canOpen:!studying,save:({pieces,changes})=>saveImagePieces({deckId,cardId,images,pieces,changes})});
}
