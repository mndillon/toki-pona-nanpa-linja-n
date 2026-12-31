/* The two character sets, and "&name;" codes.
 *   small: sitelen pona, ASCII, fractions and the groups the user picks
 *   large: the small set and every other character in Fairfax or the imported
 *          font, with all the named codes
 * A named code works when its character is in the font. */
import {FRACTIONS} from './live-font-project.js?v=0.3.66-live.14';
const span=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
export const GROUPS={
  punctuation:{label:'Punctuation: “ ” ‘ ’ … – — • « »',codes:[0xA0,0xAB,0xBB,0xB7,0x2013,0x2014,0x2018,0x2019,0x201C,0x201D,0x2022,0x2026,0x200B,0x200C,0x2060]},
  currencies:{label:'Currencies: € £ ¥ ¢ ₹',codes:[0xA2,0xA3,0xA5,0x20AC,0x20B9]},
  maths:{label:'Maths: ± × ÷ − ≠ ≤ ≥ π',codes:[0xB1,0xD7,0xF7,0x2212,0x2260,0x2264,0x2265,0x221E,0x221A,0x2248,0xB0,0x3C0]},
  symbols:{label:'Symbols: ♥ ♦ ♣ ♠ ★ ☆ ♪ ✓ ✗ ← ↑ → ↓ © ® ™',codes:[0x2665,0x2666,0x2663,0x2660,0x2605,0x2606,0x266A,0x2713,0x2717,0x2190,0x2191,0x2192,0x2193,0xA9,0xAE,0x2122]},
  accents:{label:'Accented Latin letters: é ü ñ ç ł ő',codes:[0xA1,0xBF,...span(0xC0,0xD6),...span(0xD8,0xF6),...span(0xF8,0x17F),...span(0x300,0x308),0x30A,0x30B,0x30C,0x327,0x328]},
  greek:{label:'Greek letters',codes:[...span(0x386,0x38A),0x38C,...span(0x38E,0x3A1),...span(0x3A3,0x3CE)]},
  cyrillic:{label:'Cyrillic letters',codes:span(0x400,0x45F)}
};
export const DEFAULT_GROUPS=['punctuation','currencies','maths','symbols'];
/* Characters the font already has, or that belong to the sitelen pona block. */
const FIXED=new Set([0x200D,0x3000,0x300C,0x300D,0x2002,0x2004,0x2005,...FRACTIONS.map(f=>f[1])]);
const own=c=>c<0xA0||(c>=0xF1900&&c<=0xF19FF)||(c>=0xD800&&c<=0xDFFF)||c>0x10FFFF||FIXED.has(c);
export function characterSettings(project){
  const s=project?.settings?.liveFont?.characters||{};
  return {groups:Array.isArray(s.groups)?Object.keys(GROUPS).filter(g=>s.groups.includes(g)):DEFAULT_GROUPS,more:typeof s.more==='string'?[...new Set(s.more)].filter(c=>c.codePointAt(0)>=0xA0).slice(0,2000).join(''):''};
}
export function smallSet({groups,more}){
  return [...new Set([...groups.flatMap(g=>GROUPS[g].codes),...Array.from(more,c=>c.codePointAt(0))])].filter(c=>!own(c)).sort((a,b)=>a-b);
}
/* What a text needs beyond the font's fixed part, by character or by name. */
export function neededCodes(text,named){
  const codes=new Set(Array.from(text,c=>c.codePointAt(0))),only=new Set();
  for(const [,name] of text.matchAll(/&([A-Za-z][A-Za-z0-9]*);/g)){const v=named.names[name];if(v==null)continue;if([...v].length>1)only.add(v);else codes.add(v.codePointAt(0));}
  return {codes:[...codes].filter(c=>!own(c)),only:[...only]};
}
/* Does the font have a GPOS table? */
const placesMarks=b=>{const v=new DataView(b.buffer,b.byteOffset,b.byteLength);for(let i=0;i<v.getUint16(4);i++)if(v.getUint32(12+i*16)===0x47504F53)return true;return false;};
const art=a=>a.contours.length?{contours:a.contours.map(c=>c.map(([x,y,on])=>[x,y,on?1:0]))}:{path:''};
/* Model input for a list of codepoints: the imported font's drawing first,
 * then Fairfax. `missing` holds those neither has. */
export function characterInput({codes,only='small',named,cache,sourceBytes,fairfaxBytes}){
  const entries=[...new Set(codes)].filter(c=>!own(c)).sort((a,b)=>a-b).map(c=>({id:`u-${c.toString(16)}`,codepoints:[c],policy:'fixed'}));
  // A code like &Afr; is one character that only the named list has drawn.
  const single=new Map(Object.entries(named.artwork).filter(([v])=>[...v].length===1).map(([v,a])=>[v.codePointAt(0),a]));
  const mine=cache.extract(sourceBytes,entries),poor=e=>{const a=mine.get(e.id);return !a||!a.contours.length;},fairfax=cache.extract(fairfaxBytes,entries.filter(poor)),extras=[],have=new Set(),missing=[];
  for(const e of entries){
    // Only a blank gives way to Fairfax. An accent has ink and no width.
    if(mine.get(e.id)&&fairfax.get(e.id)?.contours.length)mine.delete(e.id);
    const cp=e.codepoints[0],a=mine.get(e.id)||fairfax.get(e.id)||single.get(cp);
    if(!a){missing.push(cp);continue;}
    // Without its own placing rules a font leaves an accent to be drawn back
    // over the letter before it. The new font has rules, so it says so itself.
    if(a.advance>0&&/\p{M}/u.test(String.fromCodePoint(cp))&&mine.get(e.id)&&!placesMarks(sourceBytes)){extras.push({codepoint:cp,advance:0,artwork:art({contours:a.contours.map(c=>c.map(([x,y,on])=>[x-a.advance,y,on]))})});have.add(cp);continue;}
    extras.push({codepoint:cp,advance:a.advance,artwork:art(a)});have.add(cp);
  }
  const codesOut=[],groups=new Map();
  for(const [name,value] of Object.entries(named.names)){
    const chars=[...value],cp=chars[0].codePointAt(0);
    if(chars.length===1){if(have.has(cp)||(cp>32&&cp<127)||(cp>=0xA0&&FIXED.has(cp)&&cp!==0x200D))codesOut.push({name,codepoint:cp});continue;}
    if(only==='all'||(Array.isArray(only)&&only.includes(value)))groups.set(value,[...(groups.get(value)||[]),name]);
  }
  const namedOnly=[...groups].map(([value,names])=>({names,advance:named.artwork[value].advance,artwork:art(named.artwork[value])}));
  return {extras,namedOnly,codes:codesOut,missing};
}
/* Every character of the large set. */
export function largeSet({named,cmaps}){
  const all=new Set();for(const map of cmaps)for(const c of map)all.add(c);
  for(const v of Object.keys(named.artwork))if([...v].length===1)all.add(v.codePointAt(0));
  return [...all].filter(c=>!own(c)).sort((a,b)=>a-b);
}
