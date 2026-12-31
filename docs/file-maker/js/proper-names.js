/* Names. A capitalised word made only of toki pona letters is a proper name,
 * and is written as a cartouche of signs that start with its letters, picked
 * at random. This follows the shared site renderer and is done to the TEXT:
 * the font knows nothing about it. Quoted text and cartouches are left alone. */
const PROTECTED=/"(?:\\.|[^"\\])*(?:"|$)|\u201c[^\u201d]*(?:\u201d|$)|\[[^\]]*(?:\]|$)|\u{F1990}[^\u{F1991}]*(?:\u{F1991}|$)|[A-Za-z0-9]+/gu;
const NOT_SIGNS=new Set(['te','to','zz']);
export function isProperName(word){return /^[A-Z]/.test(word)&&/^[aeijklmnopstuw]+$/i.test(word);}
export function createNameWriter(words,random=Math.random){
  const byLetter=new Map(),written=new Map();
  for(const w of words)if(/^[a-z]+$/.test(w)&&!NOT_SIGNS.has(w))byLetter.set(w[0],[...(byLetter.get(w[0])||[]),w]);
  // One spelling per name until asked again, so it does not flicker as you type.
  const spell=name=>{
    if(!written.has(name)){const signs=[...name.toLowerCase()].map(c=>{const l=byLetter.get(c);return l&&l[Math.floor(random()*l.length)];});written.set(name,signs.every(Boolean)?`[${signs.join(' ')}]`:null);}
    return written.get(name)||name;
  };
  return {write:text=>String(text).split('\n').map(line=>line.replace(PROTECTED,m=>isProperName(m)?spell(m):m)).join('\n'),again(){written.clear();}};
}
