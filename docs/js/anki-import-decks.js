/* Partition only fully validated cards. No archive parsing, media decoding or DOM. */
import {tokenMedia,validTokens} from './anki-study-data.js?v=115';
const LIMIT=128*1024*1024, enc=new TextEncoder();
const source=c=>c.packageDeck||c.sourceDeck||'Unnamed deck';
export function importDeckGroups(prepared){
 const groups=new Map();for(const c of prepared.cards){const name=source(c);if(!groups.has(name))groups.set(name,{name,count:0});groups.get(name).count++;}return [...groups.values()];
}
export function selectedImportCards(prepared,mode,selected=[]){
 if(!['combine','all','select'].includes(mode))throw Error('Invalid import mode');
 const names=new Set(selected);return mode==='select'?prepared.cards.filter(c=>names.has(source(c))):prepared.cards;
}
export function planDeckImport(prepared,mode,selected=[],name=prepared.name){
 const groups=importDeckGroups(prepared),cards=selectedImportCards(prepared,mode,selected);
 if(!cards.length)throw Error('Select at least one source deck.');
 if(mode==='select'&&selected.some(s=>!groups.some(g=>g.name===s)))throw Error('Invalid source deck selection.');
 if(mode==='combine')return [{...prepared,name}];
 const byName=new Map(),assets=new Map(prepared.assets.map(a=>[a.filename,a]));
 for(const c of cards){const n=source(c);if(!byName.has(n))byName.set(n,[]);byName.get(n).push(c);}
 let total=0;return Array.from(byName,([n,cs])=>{
  const refs=new Set(cs.flatMap(c=>[...tokenMedia(validTokens(c.frontTokens)),...tokenMedia(validTokens(c.backTokens))]));
  const media=[...refs].map(ref=>{const a=assets.get(ref);if(!a)throw Error('Missing validated media');return a;});
  const byteSize=cs.reduce((sum,c)=>sum+enc.encode(JSON.stringify(c)).length,0)+media.reduce((sum,a)=>sum+a.blob.size,0);
  total+=byteSize;if(total>LIMIT)throw Error('Separate decks exceed the 128 MiB combined storage budget because shared media must be stored per deck. Select fewer decks or combine them.');
  if(!n.trim()||n.length>240||/[\x00-\x1f\x7f]/.test(n))throw Error('Invalid source deck name.');
  return {...prepared,name:n,cards:cs,assets:media,byteSize};
 });
}

// Filter only validated cards and their already-validated media. Do not retain
// unused blobs when combining a subset of card templates into one deck.
export function importTemplateGroups(prepared){
 const groups=new Map();for(const c of prepared.cards){if(!c.packageTemplate)continue;const key=c.packageTemplate;if(!groups.has(key))groups.set(key,{key,name:c.packageTemplateName||c.label||'Card type',count:0});groups.get(key).count++;}return [...groups.values()];
}
export function selectedTemplateImport(prepared,selected=null){
 if(selected===null)return prepared;
 const groups=importTemplateGroups(prepared),keys=new Set(selected);if([...keys].some(k=>!groups.some(g=>g.key===k)))throw Error('Invalid card type selection.');
 const cards=prepared.cards.filter(c=>!c.packageTemplate||keys.has(c.packageTemplate));if(cards.length===prepared.cards.length)return prepared;
 const refs=new Set(cards.flatMap(c=>[...tokenMedia(c.frontTokens),...tokenMedia(c.backTokens)])),assets=prepared.assets.filter(a=>refs.has(a.filename));if(assets.length!==refs.size)throw Error('Missing validated media.');
 const byteSize=cards.reduce((sum,c)=>sum+enc.encode(JSON.stringify(c)).length,0)+assets.reduce((sum,a)=>sum+a.blob.size,0);if(byteSize>LIMIT)throw Error('Selected cards exceed storage budget.');return {...prepared,cards,assets,byteSize};
}
