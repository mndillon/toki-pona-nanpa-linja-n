import {TP_SOURCE_LIMIT} from './anki-tp-limits.js?v=114';
/* Data-only adapter for the ordered saved-card editor. Existing study tokens
 * remain the interchange/rendering format. Source metadata is preserved by native CardEditor ZIP and backups. */
import {validTokens} from './anki-study-data.js?v=115';
export const MAX_BLOCKS=512;
const media=t=>t?.kind==='image'||t?.kind==='sound';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=m=>{throw Error('Card blocks: '+m);};
const check=(v,m)=>{if(!v)fail(m);};
export const rawBlock=token=>({kind:'raw',tokens:[token]});
export const tpBlock=(source='',settings=null,showLatin=false)=>({kind:'tp',tokens:[],source,settings,showLatin,latin:null,generated:new Map(),panel:null});
// Presentation delimiters are not user content blocks. Keep them byte-for-byte
// for an unmodified card, but carry the trusted presentation context with
// each logical block when the user explicitly moves or groups content.
export const layoutBoundary=b=>b?.kind==='raw'&&['open','close'].includes(b.tokens[0]?.kind);
function layoutEntries(blocks){
  const stack=[],out=[];
  for(const b of blocks){
    if(layoutBoundary(b)){
      const t=b.tokens[0];if(t.kind==='open')stack.push(t);
      else check(stack.length&&stack.pop().tag===t.tag,'unbalanced presentation');
    }else out.push({block:b,context:[...stack]});
  }
  check(!stack.length,'unbalanced presentation');return out;
}
function sharedContext(a,b){let i=0;while(i<a.length&&i<b.length&&a[i]===b[i])i++;return a.slice(0,i);}
function packEntries(entries,base=[]){
  const out=[];let current=base;
  function transition(target){
    const n=sharedContext(current,target).length;
    check(n>=base.length,'invalid presentation context');
    for(let i=current.length-1;i>=n;i--)out.push(rawBlock({kind:'close',tag:current[i].tag}));
    for(let i=n;i<target.length;i++)out.push(rawBlock(target[i]));
    current=target;
  }
  for(const entry of entries){transition(entry.context);out.push(entry.block);}
  transition(base);return out;
}
function replaceLayout(blocks,next){
  check(next.length<=MAX_BLOCKS,'block limit reached');validTokens(flattenBlocks(next));
  blocks.splice(0,blocks.length,...next);
}
export function visibleBlocks(blocks){return blocks.filter(b=>!layoutBoundary(b));}
export function moveCardBlock(blocks,b,delta){
  check(delta===-1||delta===1,'invalid move');const entries=layoutEntries(blocks),i=entries.findIndex(e=>e.block===b),j=i+delta;
  if(i<0||j<0||j>=entries.length)return false;
  [entries[i],entries[j]]=[entries[j],entries[i]];replaceLayout(blocks,packEntries(entries));return true;
}
export function removeCardBlock(blocks,b){
  const entries=layoutEntries(blocks);if(!entries.some(e=>e.block===b))return false;
  replaceLayout(blocks,packEntries(entries.filter(e=>e.block!==b)));return true;
}
export const groupableBlock=b=>b?.kind==='tp'||b?.kind==='raw'&&['text','image','sound'].includes(b.tokens[0]?.kind)&&b.tokens[0]?.format!=='markdown'&&! /\.mp4$/i.test(b.tokens[0]?.filename||'');
// An explicit user operation: a chosen existing text becomes the source, not
// an inferred transcription of pixels or audio. A media-only group can be
// given a source later. Existing media need not claim generation provenance.
// A single existing TP block can also absorb neighbouring standalone media.
export function groupCardBlocks(blocks,selected,{validateSource=()=>{}}={}){
  const entries=layoutEntries(blocks),chosen=new Set(selected),indices=entries.map((e,i)=>chosen.has(e.block)?i:-1).filter(i=>i>=0);
  check(indices.length===chosen.size&&indices.length>0,'select existing text and/or media first');
  const first=indices[0],last=indices.at(-1),range=entries.slice(first,last+1);
  check(range.every(e=>chosen.has(e.block)&&groupableBlock(e.block)||e.block.kind==='raw'&&e.block.tokens[0]?.kind==='br'),'select adjacent blocks, including all intervening text or media');
  const existing=range.filter(e=>e.block.kind==='tp').map(e=>e.block),text=range.filter(e=>e.block.kind==='raw'&&e.block.tokens[0]?.kind==='text').map(e=>e.block.tokens[0]);
  check(existing.length<=1&&text.length<=1&&!(existing.length&&text.length),'choose only one Latin text or existing Toki Pona block per group');
  check(range.some(e=>groupableBlock(e.block)),'no Toki Pona components selected');
  if(text.length){check(text[0].text.length<=TP_SOURCE_LIMIT,`Latin source exceeds ${TP_SOURCE_LIMIT} characters`);validateSource(text[0].text);}
  const original=existing[0],b=original||tpBlock(text[0]?.text||'',null,!!text.length);
  const context=range.map(e=>e.context).reduce(sharedContext),tokens=flattenBlocks(packEntries(range,context));
  const staged={...b,tokens,latin:original?original.latin:text[0]||null};
  if(!original){check(tokens.filter(t=>t.kind==='image').length<=1&&tokens.filter(t=>t.kind==='sound').length<=1,'select at most one image and one audio per group');}
  else for(const kind of ['image','sound'])check(tokens.filter(t=>t.kind===kind).length<=Math.max(1,original.tokens.filter(t=>t.kind===kind).length),'the group already has this media type; remove it before joining another');
  validTokens(tokens);
  const next=packEntries([...entries.slice(0,first),{block:staged,context},...entries.slice(last+1)]);
  check(next.length<=MAX_BLOCKS,'block limit reached');validTokens(flattenBlocks(next));
  // Preserve the object identity and panel callbacks of an existing block.
  Object.assign(b,staged);replaceLayout(blocks,next.map(x=>x===staged?b:x));return b;
}

// Metadata references token positions, not media names: two blocks can share
// the same deduplicated asset without sharing edit/replacement state.
// Conservative identification of a Latin source in legacy layouts. The known
// word inventory is the existing Builder picker, not an OCR/audio guess.
const LEGACY_TP_WORDS=new Set(["a","akesi","ala","alasa","ale","ali","anpa","ante","anu","apeja","awen","e","en","epiku","esun","ijo","ike","ilo","insa","jaki","jan","jasima","jelo","jo","kala","kalama","kama","kasi","ken","kepeken","kijetesantakalu","kili","kin","kipisi","kiwen","ko","kokosila","kon","ku","kule","kulupu","kute","la","lanpan","lape","laso","lawa","leko","len","lete","li","lili","linja","linluwi","lipu","loje","lon","luka","lukin","lupa","ma","majuna","mama","mani","meli","meso","mi","mije","misikeke","moku","moli","monsi","monsuta","mu","mun","musi","mute","n","namako","nanpa","nasa","nasin","nena","ni","ni<","ni>","ni^","nimi","noka","o","oko","olin","ona","open","pakala","pake","pali","palisa","pan","pana","pi","pilin","pimeja","pini","pipi","poka","poki","pona","powe","pu","sama","seli","selo","seme","sewi","sewi^","sijelo","sike","sin","sina","sinpin","sitelen","soko","sona","soweli","su","suli","suno","supa","suwi","tan","taso","tawa","te","telo","tenpo","to","toki","tomo","tonsi","tu","unpa","uta","utala","walo","wan","waso","wawa","weka","wile"]);
function isLegacyLatin(text){
  if(typeof text!=='string'||!text.trim()||text.length>TP_SOURCE_LIMIT)return false;
  const words=text.trim().replace(/[.,!?;:]+/g,' ').split(/\s+/).filter(Boolean);
  return words.length>0&&words.every(w=>LEGACY_TP_WORDS.has(w));
}
const rawKind=e=>e?.block.kind==='raw'?e.block.tokens[0]?.kind:null;
const rawText=e=>rawKind(e)==='text'&&e.block.tokens[0].format!=='markdown';
const rawMedia=e=>['image','sound'].includes(rawKind(e))&&!/\.mp4$/i.test(e.block.tokens[0].filename);
const rawBreak=e=>rawKind(e)==='br';
// Older cards have no logical ranges for their explanatory text. Walk each
// side in order: text run, optional Latin source, then image/audio. Retain all
// original tokens and formatting; only the editor's ownership changes.
// A known generated group takes precedence over a heuristic. Do not invent
// generation metadata or a source for an ambiguous text/media group.
export function autoGroupLegacyBlocks(blocks){
  const before=flattenBlocks(blocks),entries=layoutEntries(blocks),out=[];
  for(let i=0;i<entries.length;){
    let j=i;
    if(rawText(entries[j])){
      while(rawText(entries[j])||rawBreak(entries[j]))j++;
    }
    const prefix=entries.slice(i,j),target=entries[j];
    if(target?.block.kind==='tp'&&target.block.tokens.some(media)){
      if(prefix.length){
        const range=[...prefix,target],context=range.map(e=>e.context).reduce(sharedContext),b=target.block;
        const tokens=flattenBlocks(packEntries(range,context));
        const lastText=prefix.filter(rawText).at(-1)?.block.tokens[0];
        const latin=b.latin||((b.source&&lastText?.text===b.source)?lastText:null);
        out.push({block:{...b,tokens,latin,showLatin:!!latin||b.showLatin},context});i=j+1;continue;
      }
      out.push(target);i=j+1;continue;
    }
    if(rawMedia(target)){
      const first=j,seen=new Set([rawKind(target)]);let last=j;
      for(let k=j+1;k<entries.length;k++){
        const e=entries[k];if(rawBreak(e))continue;
        if(!rawMedia(e)||seen.has(rawKind(e)))break;
        seen.add(rawKind(e));last=k;
      }
      const candidate=prefix.filter(rawText).at(-1)?.block.tokens[0];
      const latin=candidate&&isLegacyLatin(candidate.text)?candidate:null;
      const tagged=entries.slice(first,last+1).some(e=>rawKind(e)==='image'&&/sitelen[ _-]+pona/i.test(e.block.tokens[0].alt||''));
      // A paired image/audio with preceding text is a logical media group,
      // even if the Latin source is missing. Keep its text editable as text.
      if(latin||tagged||prefix.length&&seen.size===2){
        const range=entries.slice(i,last+1),context=range.map(e=>e.context).reduce(sharedContext),b=tpBlock(latin?.text||'',null,!!latin);
        b.tokens=flattenBlocks(packEntries(range,context));b.latin=latin;
        out.push({block:b,context});i=last+1;continue;
      }
    }
    out.push(entries[i++]);
  }
  const grouped=packEntries(out);
  // Empty presentation wrappers or unusual legacy formatting must not be
  // silently normalized by simply opening the editor.
  return grouped.length<=MAX_BLOCKS&&equal(flattenBlocks(grouped),before)?grouped:blocks;
}
export function inflateCardBlocks(input,saved){
  const tokens=validTokens(input),blocks=[];
  if(Array.isArray(saved?.blocks)){
    let at=0;
    for(const g of saved.blocks){
      check(Number.isInteger(g.start)&&Number.isInteger(g.length)&&g.start>=at&&g.length>=0&&g.start+g.length<=tokens.length,'invalid saved block range');
      while(at<g.start)blocks.push(rawBlock(tokens[at++]));
      const b=tpBlock(g.source,g.settings,g.showLatin);b.tokens=tokens.slice(g.start,g.start+g.length);b.latin=b.tokens[g.latinIndex]||null;
      for(const m of g.generated||[]){const t=b.tokens[m.index];check(media(t)&&t.filename===m.filename,'invalid saved media position');b.generated.set(t,{source:m.source,settings:m.settings});}
      blocks.push(b);at=g.start+g.length;
    }
    while(at<tokens.length)blocks.push(rawBlock(tokens[at++]));return saved.layoutVersion===2?blocks:autoGroupLegacyBlocks(blocks);
  }
  // Recover known legacy generation groups even if harmless formatting
  // wrappers separate an image from its audio. Do not guess missing sources.
  const owned=new Map();
  for(const g of saved?.generated||[]){const t=tokens[g.index];if(media(t)&&t.filename===g.filename)owned.set(t,{source:g.source,settings:g.settings,generation:{source:g.source,settings:g.settings}});}
  const li=saved?.latinIndex;
  if(Number.isInteger(li)&&tokens[li]?.kind==='text')owned.set(tokens[li],{source:saved.source||tokens[li].text,settings:saved.settings,latin:true});
  if(!owned.size){
    const raw=autoGroupLegacyBlocks(tokens.map(rawBlock));if(saved?.source?.trim()){const match=raw.find(b=>b.kind==='tp'&&b.source===saved.source)||raw.find(b=>b.kind==='tp'&&!b.source);if(match){match.source=saved.source;match.settings=saved.settings||null;}else raw.push(tpBlock(saved.source,saved.settings||null,!!saved.showLatin));}return raw;
  }
  const entries=layoutEntries(tokens.map(rawBlock)),groups=[];let main=null;
  for(let i=0;i<entries.length;){
    const o=owned.get(entries[i].block.tokens[0]);
    if(!o){groups.push(entries[i++]);continue;}
    let last=i,seen=new Set();const firstKind=entries[i].block.tokens[0].kind;seen.add(firstKind);
    // Same exact source, different per-medium generation settings allowed.
    // Repeated same-type media start another block, not one ambiguous group.
    for(let j=i+1;j<entries.length;j++){
      const t=entries[j].block.tokens[0],next=owned.get(t);
      if(t.kind==='br')continue;
      if(!next||next.source!==o.source||seen.has(t.kind))break;
      seen.add(t.kind);last=j;
    }
    const range=entries.slice(i,last+1),context=range.map(e=>e.context).reduce(sharedContext);
    const image=range.map(e=>e.block.tokens[0]).find(t=>t.kind==='image');
    const b=tpBlock(o.source||'',owned.get(image)?.settings||o.settings||saved?.settings||null,false);
    b.tokens=flattenBlocks(packEntries(range,context));
    for(const entry of range){const t=entry.block.tokens[0],g=owned.get(t);if(!g)continue;if(g.latin){b.latin=t;b.showLatin=true;}else b.generated.set(t,g.generation);}
    groups.push({block:b,context});if(!main&&b.source===saved?.source)main=b;i=last+1;
  }
  // Retain original source settings if they actually describe the same input.
  if(main&&saved.settings)main.settings=saved.settings;
  const result=packEntries(groups);
  if(saved?.source?.trim()&&!main)result.push(tpBlock(saved.source,saved.settings||null,!!saved.showLatin));
  return autoGroupLegacyBlocks(result);
}

export function flattenBlocks(blocks){return blocks.flatMap(b=>b.tokens);}
export function attachmentCount(blocks){return flattenBlocks(blocks).filter(media).length;}
export function appendBlock(blocks,b){
  const last=flattenBlocks(blocks).at(-1);
  const prev=blocks.at(-1);
  const separator=prev?.kind==='tp'&&!prev.tokens.length||last&&last.kind!=='br'&&!(last.kind==='close'&&last.tag==='div');
  check(blocks.length+(separator?2:1)<=MAX_BLOCKS,'block limit reached');
  if(separator)blocks.push(rawBlock({kind:'br'}));blocks.push(b);
}
export function addBlockText(b){
  check(b.kind==='tp'&&b.tokens.length<510,'block token limit reached');
  const t={kind:'text',text:''},first=b.tokens.findIndex(t=>t===b.latin||media(t)||t.kind==='open');
  const at=first<0?b.tokens.length:first;
  const lead=at>0&&b.tokens[at-1].kind!=='br'?[{kind:'br'}]:[];
  const tail=at<b.tokens.length&&b.tokens[at].kind!=='br'?[{kind:'br'}]:[];
  b.tokens.splice(at,0,...lead,t,...tail);return t;
}
export function replaceBlockMedia(b,result){
  const kind=result.kind==='png'?'image':'sound';
  const existing=b.tokens.find(t=>t.kind===kind&&b.generated.has(t))||b.tokens.find(t=>t.kind===kind);
  const t=kind==='image'?{kind,filename:result.filename,alt:'sitelen pona'}:{kind,filename:result.filename};
  if(existing){b.tokens[b.tokens.indexOf(existing)]=t;b.generated.delete(existing);}
  else{if(b.tokens.length&&b.tokens.at(-1).kind!=='br')b.tokens.push({kind:'br'});b.tokens.push(t);}
  b.generated.set(t,result.generation);return t;
}
function tidyRemovedComponent(b){
  // A removed component must not leave an empty legacy div or an orphaned
  // separator. Do not normalize other formatting on an unchanged card.
  for(let i=0;i<b.tokens.length-1;){const a=b.tokens[i],c=b.tokens[i+1];if(a.kind==='open'&&c.kind==='close'&&a.tag===c.tag){b.tokens.splice(i,2);i=Math.max(0,i-1);}else i++;}
  while(b.tokens[0]?.kind==='br')b.tokens.shift();while(b.tokens.at(-1)?.kind==='br')b.tokens.pop();
}
export function removeBlockToken(b,t){const i=b.tokens.indexOf(t);if(i<0)return;b.tokens.splice(i,1);b.generated.delete(t);if(b.latin===t)b.latin=null;tidyRemovedComponent(b);}
export function synchronizeLatin(b,g){
  b.source=g.source;b.settings=g.settings;b.showLatin=g.showLatin;
  if(g.showLatin&&g.source.trim()){
    if(b.latin&&b.tokens.includes(b.latin))b.latin.text=g.source;
    else{b.latin={kind:'text',text:g.source};const at=b.tokens.findIndex(t=>media(t)||t.kind==='open');const pos=at<0?b.tokens.length:at;const lead=pos>0&&b.tokens[pos-1].kind!=='br'?[{kind:'br'}]:[];const tail=pos<b.tokens.length&&b.tokens[pos].kind!=='br'?[{kind:'br'}]:[];b.tokens.splice(pos,0,...lead,b.latin,...tail);}
  }else if(b.latin&&b.tokens.includes(b.latin)){
    const at=b.tokens.indexOf(b.latin);b.tokens.splice(at,1);b.latin=null;
    // Remove only the immediately following redundant leading separator.
    if(at===0&&b.tokens[0]?.kind==='br')b.tokens.shift();tidyRemovedComponent(b);
  }
}
export function serializeCardBlocks(blocks,read=b=>b.panel?b.panel.read():b){
  check(blocks.length<=MAX_BLOCKS,'block limit reached');
  const tokens=[],meta=[];
  for(const b of blocks){
    if(b.kind==='tp'){
      synchronizeLatin(b,read(b));
      meta.push({start:tokens.length,length:b.tokens.length,source:b.source,settings:b.settings,showLatin:b.showLatin,latinIndex:b.tokens.indexOf(b.latin),generated:[...b.generated].filter(([t])=>b.tokens.includes(t)).map(([t,g])=>({index:b.tokens.indexOf(t),filename:t.filename,source:g.source,settings:g.settings})).sort((a,b)=>a.index-b.index)});
    }
    tokens.push(...b.tokens);
  }
  return {tokens:validTokens(tokens),metadata:{layoutVersion:2,blocks:meta}};
}
// Strict validation for restored untrusted backups. Settings and source use
// the unchanged builder validators passed by the caller.
export function validateBlockMetadata(value,tokens,{record,source,settings,generation,bool}){
  record(value,new Set(['blocks','layoutVersion']),'Card editor side');check(value.layoutVersion===undefined||value.layoutVersion===2,'invalid layout version');check(Array.isArray(value.blocks)&&value.blocks.length<=MAX_BLOCKS,'invalid block count');
  let end=0;const blocks=[];
  for(const b of value.blocks){
    record(b,new Set(['start','length','source','settings','showLatin','latinIndex','generated']),'Toki Pona block');
    check(Number.isInteger(b.start)&&Number.isInteger(b.length)&&b.start>=end&&b.length>=0&&b.start+b.length<=tokens.length,'invalid block range');end=b.start+b.length;
    source(b.source);bool(b.showLatin,'Show Latin');const opts=settings(b.settings),items=tokens.slice(b.start,end);
    check(Number.isInteger(b.latinIndex)&&b.latinIndex>=-1&&b.latinIndex<items.length,'invalid Latin position');
    check(b.latinIndex===-1||b.showLatin&&items[b.latinIndex]?.kind==='text'&&items[b.latinIndex].text===b.source,'invalid Latin source/display');
    check(!b.showLatin||!b.source.trim()||b.latinIndex>=0,'missing visible Latin text');
    check(Array.isArray(b.generated)&&b.generated.length<=512,'invalid media metadata');const used=new Set(),generated=[];
    for(const g of b.generated){record(g,new Set(['index','filename','source','settings']),'Generated attachment metadata');generation({source:g.source,settings:g.settings});const t=items[g.index];check(Number.isInteger(g.index)&&g.index>=0&&!used.has(g.index)&&media(t)&&t.filename===g.filename,'invalid generated attachment position');used.add(g.index);generated.push({index:g.index,filename:g.filename,source:g.source,settings:settings(g.settings)});}
    // Existing media can be adopted explicitly without claiming that it was
    // generated from the supplied source. The token/media security boundary
    // is unchanged: only balanced allowlisted presentation and valid media.
    validTokens(items);
    check(items.every((t,i)=>['br','open','close'].includes(t.kind)||(value.layoutVersion===2||i===b.latinIndex)&&t.kind==='text'||media(t)),'unexpected token in Toki Pona block');
    blocks.push({start:b.start,length:b.length,source:b.source,settings:opts,showLatin:b.showLatin,latinIndex:b.latinIndex,generated});
  }
  check(tokens.length+blocks.reduce((n,b)=>n+1-b.length,0)<=MAX_BLOCKS,'combined block count exceeds limit');
  return value.layoutVersion===2?{layoutVersion:2,blocks}:{blocks};
}
