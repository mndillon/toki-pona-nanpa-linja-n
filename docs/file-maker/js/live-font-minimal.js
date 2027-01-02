/* The Minimal export: the finished Compact font cut down to what Toki Pona
 * needs. HarfBuzz removes the other characters, every rule that needs them and
 * every drawing that only those rules use. No drawing is changed. What is left
 * is then compared with the whole font. */
import {subsetCompactFont} from './harfbuzz-subset.js?v=0.3.65-dev.1.1';
import {checkLines,samePath} from './live-font-build.js?v=0.3.66-live.23';
import {textRuns} from './text-runs.js?v=0.3.66-live.23';
const codes=s=>Array.from(s,c=>c.codePointAt(0));
/* Letters of Toki Pona, zz and | for a space, brackets, punctuation, v < ^ >
 * for ni> and sewi^, and all that typed fractions need. The wide and narrow spaces are written by the site for zz. */
export const MINIMAL=" aeijklmnopstuvwz|<>^()[]:.,0123456789/¼⅓½⅔¾\u3000\u2002\u2004\u2005「」";
const JOINERS='-+&\u200D\u{f1995}\u{f1996}';
export function minimalSettings(project){
  const s=project?.settings?.minimalFont||{};
  return {compounds:s.without!=='compounds',more:typeof s.more==='string'?[...new Set(s.more)].filter(c=>c.codePointAt(0)>32).slice(0,500).join(''):''};
}
export function minimalCodes({settings,signs=[],cmap}){
  const want=new Set(codes(MINIMAL+settings.more)),joiners=new Set(codes(JOINERS));
  for(const c of cmap)if(c>=0xF1900&&c<=0xF19FF)want.add(c);
  // A sign of the user's own can be typed, whatever letters its name has.
  for(const s of signs)if(s.codepoints?.some(c=>c>=0xF19D0&&c<=0xF19FF))for(const n of s.names)for(const c of codes(n))want.add(c);
  for(const c of joiners)if(settings.compounds)want.add(c);else if(!settings.more.includes(String.fromCodePoint(c)))want.delete(c);
  const have=new Set(cmap);return [...want].filter(c=>have.has(c)).sort((a,b)=>a-b);
}
const shape=(hb,font,line)=>{let pen=0;const out=[];for(const run of textRuns(line)){const b=new hb.Buffer();b.addText(run.text);b.guessSegmentProperties();hb.shape(font,b);const p=b.getGlyphPositions();b.getGlyphInfos().forEach((g,i)=>{out.push([g.codepoint,pen+p[i].xOffset,p[i].yOffset]);pen+=p[i].xAdvance;});}return {out,pen};};
/* Every check line, without the characters that were left out. */
export function checkMinimal({hb,whole,part,keep,lines}){
  const open=b=>new hb.Font(new hb.Face(new hb.Blob(b.slice().buffer))),a=open(whole),b=open(part),have=new Set(keep),seen=new Map(),problems=[];let glyphs=0;
  const texts=[...new Set(lines.map(l=>Array.from(l).filter(c=>have.has(c.codePointAt(0))).join('').trim()).filter(Boolean))];
  for(const line of texts){
    const x=shape(hb,a,line),y=shape(hb,b,line);glyphs+=y.out.length;
    const same=(p,q)=>{const k=`${p} ${q}`;if(!seen.has(k))seen.set(k,samePath(a.glyphToPath(p),b.glyphToPath(q),.01));return seen.get(k);};
    if(x.pen!==y.pen||x.out.length!==y.out.length||x.out.some((g,i)=>{const h=y.out[i];return g[1]!==h[1]||g[2]!==h[2]||!same(g[0],h[0]);}))problems.push(line.slice(0,60));
  }
  return {lines:texts.length,glyphs,outlines:seen.size,problems};
}
export async function minimalFont({hb,ttf,input,project,cmap,subset=subsetCompactFont}){
  const settings=minimalSettings(project),keep=minimalCodes({settings,signs:input.signs,cmap}),part=await subset(ttf,keep),check=checkMinimal({hb,whole:ttf,part,keep,lines:checkLines(input)});
  if(check.problems.length)throw Error(`The Minimal font differs from the Compact font, so it was not saved: “${check.problems.slice(0,3).join('”; “')}”. Please report this.`);
  return {ttf:part,keep,check};
}
