/* Private local preferences, independent of bundled content and scheduling. */
const SHOW_KEY='tp_nln_show_hidden_decks';
const VISIBILITY_KEY='tp_nln_deck_visibility_v1';
const LEGACY_KEY='tp_nln_hidden_decks';
let volatile=false, memoryShow=false, memoryChoices=new Map(), memoryLegacy=new Set();
function parse(raw,fallback){try{return JSON.parse(raw??'null')??fallback;}catch{return fallback;}}
function readChoices(){
  if(volatile)return new Map(memoryChoices);
  try{
    const saved=parse(localStorage.getItem(VISIBILITY_KEY),[]);
    memoryChoices=new Map(Array.isArray(saved)?saved.filter(e=>Array.isArray(e)&&e.length===2&&typeof e[0]==='string'&&typeof e[1]==='boolean'):[]);
    const legacy=parse(localStorage.getItem(LEGACY_KEY),[]);
    memoryLegacy=new Set(Array.isArray(legacy)?legacy.filter(id=>typeof id==='string'):[]);
  }catch{volatile=true;}
  return new Map(memoryChoices);
}
function writeChoices(choices){
  memoryChoices=new Map(choices);
  if(!volatile)try{localStorage.setItem(VISIBILITY_KEY,JSON.stringify([...choices]));}catch{volatile=true;}
}
export function loadShowHidden(){
  if(!volatile)try{memoryShow=localStorage.getItem(SHOW_KEY)==='true';}catch{volatile=true;}
  return memoryShow;
}
export function saveShowHidden(value){
  memoryShow=value===true;
  if(!volatile)try{localStorage.setItem(SHOW_KEY,String(memoryShow));}catch{volatile=true;}
}
export function hiddenIds(decks){
  const choices=readChoices();let changed=false;
  // Retain legacy hidden selections even if a deck is not currently listed.
  for(const id of memoryLegacy)if(!choices.has(id)){choices.set(id,true);changed=true;}
  // Capture a bundled deck's initial default when first seen, including
  // metadata-only catalogue entries. A false value is just as durable as true.
  for(const deck of decks)if(deck.bundle&&!choices.has(deck.id)){
    choices.set(deck.id,deck.bundle.hidden===true);changed=true;
  }
  if(changed)writeChoices(choices);
  return new Set([...choices].filter(([,hidden])=>hidden).map(([id])=>id));
}
export function changeHidden(id,hide){
  const choices=readChoices();choices.set(id,hide===true);writeChoices(choices);
}
