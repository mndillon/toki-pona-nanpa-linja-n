/* Decides whether a field's original HTML may be kept word for word.
 *
 * The page always displays the cleaned version. The original is stored only if
 * every part of it is on this list, and is used only when an unedited note is
 * exported to Anki again. Anything else is exported in its cleaned form:
 * scripts, event handlers, forms, frames, SVG, embedded or remote media, CSS
 * that can load or position anything, old LaTeX, and maths with commands that
 * are not on the list in anki-math.js. */
import {flattenMathTags,mathParts} from './anki-math.js?v=119';
import {entities} from './anki-interchange-html.js?v=119';
import {safeExternalUrl,externalHostAllowed} from './anki-external-media.js?v=119';
const TAGS=new Set('div span p br hr b strong i em u s strike del ins mark small big font center blockquote ul ol li dl dt dd table thead tbody tfoot tr td th caption h1 h2 h3 h4 h5 h6 sub sup code pre kbd ruby rt rp img a'.split(' '));
const SIMPLE=new Set('class id dir lang align valign width height colspan rowspan start size color face border cellpadding cellspacing'.split(' '));
const STYLES=new Set('color background-color font-size font-weight font-style font-family font-variant text-align text-decoration text-decoration-line text-indent text-transform vertical-align line-height letter-spacing word-spacing white-space list-style-type direction width height max-width max-height margin margin-left margin-right margin-top margin-bottom padding padding-left padding-right padding-top padding-bottom border border-width border-style border-color border-collapse'.split(' '));
const DIRECTIVE=/\[\s*(?:sound|anki)\s*:|\[\s*\/?\s*(?:latex|\${1,2})\s*\]|\\[[(]/i;
const MEDIA=/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,199}\.(?:png|jpe?g|webp|gif|wav|mp3|mp4|m4a|ogg|oga|opus)$/i;
const local=(name,media)=>MEDIA.test(name)&&!name.includes('..')&&(!media||media.has(name));
function safeStyle(value){
  return styleParts(value)!==null;
}
// [[property,value]…], or null if any part is not allowed.
function styleParts(value){
  const out=[];
  return value.split(';').every(part=>{
    if(!part.trim())return true;const m=/^\s*([a-z-]+)\s*:\s*([A-Za-z0-9#%.,()"' +-]{1,200})$/.exec(part);if(!m||!STYLES.has(m[1]))return false;
    out.push([m[1],m[2].trim()]);
    return [...m[2].matchAll(/([A-Za-z-]*)\(/g)].every(f=>/^(?:rgb|rgba|hsl|hsla)$/i.test(f[1]));
  })?out:null;
}
export const safeStyleParts=value=>styleParts(value)||[];
function safeAttribute(tag,name,value,media){
  if(value.length>2048||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value))return false;
  if(SIMPLE.has(name))return /^[\w#%.,: -]{0,200}$/.test(value);
  if(name==='style')return safeStyle(value);
  if(name==='alt'||name==='title')return value.length<=512&&!DIRECTIVE.test(value);
  if(name==='src')return tag==='img'&&local(value,media);
  if(name==='href')try{return tag==='a'&&externalHostAllowed(safeExternalUrl(value));}catch{return false;}
  return false;
}
const tagPattern=()=>/<(\/?)([A-Za-z][A-Za-z0-9]*)((?:\s+[A-Za-z-]+(?:\s*=\s*(?:"[^"<>]*"|'[^'<>]*'|[^\s"'<>=`]+))?)*)\s*\/?>/g;
const readAttributes=s=>[...s.matchAll(/([A-Za-z-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=`]+)))?/g)].map(a=>[a[1].toLowerCase(),entities(a[2]??a[3]??a[4]??'')]);
// Tags of HTML that already passed inertFieldHtml, for building the card.
export const inertTags=html=>[...html.matchAll(tagPattern())].map(m=>({start:m.index,end:m.index+m[0].length,close:!!m[1],name:m[2].toLowerCase(),attributes:readAttributes(m[3])}));
// One tag of a card template: layout only, no pictures or links.
export function inertLayoutTag(source){
  const m=tagPattern().exec(source);if(!m||m[0]!==source)return false;const name=m[2].toLowerCase();
  return TAGS.has(name)&&name!=='img'&&name!=='a'&&!(m[1]&&m[3].trim())&&readAttributes(m[3]).every(([k,v])=>safeAttribute(name,k,v,null));
}
// media: names the cleaned field refers to; omitted when re-checking storage.
export function inertFieldHtml(html,media=null){
  if(typeof html!=='string'||html.length>262144||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(html))return false;
  let ok=true;
  for(const m of html.matchAll(tagPattern())){
    const name=m[2].toLowerCase();if(!TAGS.has(name)||m[1]&&m[3].trim()||DIRECTIVE.test(m[0]))return false;
    if(!readAttributes(m[3]).every(([k,v])=>safeAttribute(name,k,v,media)))return false;
  }
  const text=flattenMathTags(html).replace(tagPattern(),'');if(/[<>]/.test(text.replace(/>/g,'')) )return false;
  // Allowed formulas are read as the browser would show them, entities decoded once.
  let plain=text.replace(/\[sound:([^\]\r\n]{1,200})\]/g,(all,n)=>{if(!local(n,media))ok=false;return '';});
  if(/\\[[(]/.test(plain))plain=mathParts(entities(plain)).map(p=>p.tex===undefined?p.text:' ').join('');
  // Look for hidden directives in every decoded form, with and without tags.
  for(let s=plain,i=0;;i++){if(DIRECTIVE.test(s)||i>8)return false;const next=entities(s);if(next===s)break;s=next;}
  return ok;
}
