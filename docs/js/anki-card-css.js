/* Card styling from Anki note types, reduced to a list of harmless rules.
 *
 * Kept: plain selectors, screen-size and dark-mode conditions, and properties
 * for text, colour, spacing, borders and simple layout. Removed: anything that
 * can load a file or contact a server (url(), @import, @font-face), leave the
 * card (position, z-index, transform), run over time (animation), or that
 * needs escapes or attribute selectors. The result is written out again from
 * the parsed rules, never copied. No DOM here. */
const MAX=65536,MAX_RULES=1000;
const PROPERTIES=new Set(('color background background-color background-image background-size background-repeat background-position background-clip opacity visibility display '
 +'font font-family font-size font-style font-weight font-variant font-stretch font-feature-settings font-kerning line-height letter-spacing word-spacing text-align text-align-last text-decoration text-decoration-color text-decoration-line text-decoration-style text-decoration-thickness text-underline-offset text-indent text-transform text-shadow text-overflow text-emphasis text-emphasis-color text-emphasis-style text-orientation writing-mode white-space word-break overflow-wrap word-wrap hyphens tab-size vertical-align direction unicode-bidi ruby-position ruby-align '
 +'width height min-width min-height max-width max-height box-sizing object-fit aspect-ratio overflow overflow-x overflow-y margin margin-left margin-right margin-top margin-bottom padding padding-left padding-right padding-top padding-bottom '
 +'border border-left border-right border-top border-bottom border-width border-style border-color border-left-width border-right-width border-top-width border-bottom-width border-left-style border-right-style border-top-style border-bottom-style border-left-color border-right-color border-top-color border-bottom-color border-radius border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius border-collapse border-spacing outline outline-color outline-style outline-width box-shadow '
 +'float clear list-style list-style-type list-style-position table-layout caption-side empty-cells columns column-count column-gap column-width row-gap gap flex flex-basis flex-direction flex-flow flex-grow flex-shrink flex-wrap order align-items align-content align-self justify-content justify-items justify-self place-items place-content grid-template-columns grid-template-rows grid-column grid-row grid-gap '
 +'content quotes counter-reset counter-increment color-scheme').split(' '));
const FUNCTIONS=new Set('rgb rgba hsl hsla calc min max clamp var linear-gradient radial-gradient repeat minmax counter'.split(' '));
const PSEUDO=/:(?::?(?:before|after|first-letter|first-line|marker)|first-child|last-child|only-child|first-of-type|last-of-type|empty|hover|link|visited|root|(?:nth-child|nth-last-child|nth-of-type)\([\dn+ evnod-]{1,20}\)|not\([\w .#-]{1,100}\))/g;
const NAME='[\\w\\u00a1-\\ud7ff\\uf900-\\ufffd-]';
const SELECTOR=new RegExp(`^(?:${NAME}|[\\s.#>+~*])+$`);

// Text without comments, or null if a string or comment is not closed.
function withoutComments(css){
  let out='',q='';
  for(let i=0;i<css.length;i++){
    const c=css[i];
    if(q){if(c==='\n'||c==='\r'||c==='\f')return null;out+=c;if(c==='\\'){out+=css[++i]??'';}else if(c===q)q='';continue;}
    if(c==='"'||c==="'"){q=c;out+=c;continue;}
    if(c==='/'&&css[i+1]==='*'){const end=css.indexOf('*/',i+2);if(end<0)return null;i=end+1;out+=' ';continue;}
    out+=c;
  }
  return q?null:out;
}
// Splits at a character outside strings and brackets.
function split(s,mark){
  const out=[];let from=0,q='',depth=0;
  for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='\\')i++;else if(c===q)q='';}else if(c==='"'||c==="'")q=c;else if(c==='(')depth++;else if(c===')')depth--;else if(c===mark&&depth<=0){out.push(s.slice(from,i));from=i+1;}}
  out.push(s.slice(from));return out;
}
// [{head,body}] of one level. A statement without a block has body null.
function blocks(css){
  const out=[];let from=0,q='',depth=0,head='';
  for(let i=0;i<css.length;i++){
    const c=css[i];if(q){if(c==='\\')i++;else if(c===q)q='';continue;}
    if(c==='"'||c==="'"){q=c;continue;}
    if(c==='{'){if(depth++===0){head=css.slice(from,i);from=i+1;}}
    else if(c==='}'){if(depth===0){from=i+1;continue;}if(--depth===0){out.push({head:head.trim(),body:css.slice(from,i)});from=i+1;}}
    else if(c===';'&&depth===0){out.push({head:css.slice(from,i).trim(),body:null});from=i+1;}
  }
  if(depth||css.slice(from).trim())out.push({head:'',body:null});return out;
}
function safeValue(name,value){
  if(!value||value.length>1000||/[\\<>{};@\x00-\x1f\x7f]/.test(value))return false;
  const strings=value.match(/"[^"]*"|'[^']*'/g)||[],rest=value.replace(/"[^"]*"|'[^']*'/g,' ');
  if(strings.some(s=>s.length>120||/\[\s*(?:sound|anki|latex)/i.test(s))||/["']/.test(rest)||!/^[\p{L}\p{N}\p{M}\s#%.,()+\-*/!_]*$/u.test(rest))return false;
  if([...rest.matchAll(/([\w-]*)\s*\(/g)].some(f=>!FUNCTIONS.has(f[1].toLowerCase())))return false;
  if(name==='background-image'&&!/^\s*(?:none|(?:linear|radial)-gradient\()/i.test(value))return false;
  return true;
}
function declarations(body,count){
  const out=[];
  for(const part of split(body,';')){
    if(!part.trim())continue;const cut=part.indexOf(':'),name=part.slice(0,cut).trim().toLowerCase(),value=part.slice(cut+1).trim().replace(/\s+/g,' ');
    if(cut>0&&(PROPERTIES.has(name)||/^--[a-z][\w-]{0,60}$/.test(name))&&safeValue(name,value))out.push([name,value]);else count.removed++;
  }
  return out;
}
function rules(css,count,nested=false){
  const out=[];
  for(const {head,body} of blocks(css)){
    if(!head&&body===null){count.removed++;continue;}
    const media=/^@media\s+([\w\s():.,-]{1,200})$/i.exec(head);
    if(media&&body!==null&&!nested){const inner=rules(body,count,true);if(inner.length)out.push({media:media[1].trim().replace(/\s+/g,' '),rules:inner});continue;}
    if(head[0]==='@'||body===null){if(!/^@charset\b/i.test(head))count.removed++;continue;}
    const selectors=split(head,',').map(s=>s.trim().replace(/\s+/g,' ')).filter(s=>s&&s.length<=300&&SELECTOR.test(s.replace(PSEUDO,'')||'*'));
    if(!selectors.length||selectors.length!==split(head,',').filter(s=>s.trim()).length)count.removed++;
    const declared=declarations(body,count);if(selectors.length&&declared.length)out.push({selectors,declared});
    if(++count.rules>MAX_RULES)throw Error('Too many style rules.');
  }
  return out;
}
const write=list=>list.map(r=>r.media?`@media ${r.media} {\n${write(r.rules)}\n}`:`${r.selectors.join(', ')} {\n${r.declared.map(([n,v])=>`    ${n}: ${v};`).join('\n')}\n}`).join('\n');
function parse(css){
  const count={removed:0,rules:0};if(typeof css!=='string'||!css.trim())return {list:[],removed:0};
  if(css.length>MAX)return {list:[],removed:1};
  const clean=withoutComments(css);if(clean===null)return {list:[],removed:1};
  try{return {list:rules(clean,count),removed:count.removed};}catch{return {list:[],removed:1};}
}
// {css, removed}: the harmless part, and how many parts were left out.
export function filterCardCss(css){const {list,removed}=parse(css);return {css:write(list),removed};}
// Styles stored with a deck: {note type ID: filtered CSS}.
export function validNoteStyles(v){
  if(v===undefined||v===null)return {};
  if(typeof v!=='object'||Array.isArray(v)||Object.keys(v).length>100)throw Error('Card styling: invalid record');const out={};let size=0;
  for(const [id,css] of Object.entries(v)){if(!/^[1-9]\d{0,15}$/.test(id)||typeof css!=='string'||filterCardCss(css).css!==css||(size+=css.length)>524288)throw Error('Card styling: not allowed');out[id]=css;}
  return out;
}
// For display inside the card's own shadow tree, which has no html or body.
export function cssForView(css,fallback){
  const map=list=>list.map(r=>r.media?{...r,rules:map(r.rules)}:{...r,selectors:r.selectors.map(s=>s.replace(/(^|[\s>+~(])(?:html|:root)(?![\w-])/gi,'$1.nlnHtml').replace(/(^|[\s>+~(])body(?![\w-])/gi,'$1.nlnBody'))});
  return withFontFallback(write(map(parse(css).list)),fallback);
}
// Adds the sitelen pona font after the deck's own fonts. That font covers only
// sitelen pona characters, so other text looks the same.
export function withFontFallback(css,family){
  const base=`.card {\n    font-family: arial, "${family}";\n}`,out=css.replace(/^(\s*(?:font|font-family): )([^;\n]+);$/gm,(all,head,value)=>value.includes(family)||/^(?:inherit|initial|unset)\b/i.test(value)?all:`${head}${/!\s*important$/i.test(value)?value.replace(/\s*!\s*important$/i,`, "${family}" !important`):`${value}, "${family}"`};`);
  return out.startsWith(base)?out:base+'\n'+out;
}
