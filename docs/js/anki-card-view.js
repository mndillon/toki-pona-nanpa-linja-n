/* Shows an imported Anki card with its own harmless formatting and styling.
 *
 * The card's HTML is never given to the browser's HTML parser. It is checked
 * against the allow-list in anki-field-html.js, then built element by element.
 * It lives in a shadow tree: deck styling cannot reach the page, and the box
 * clips anything that would extend past the card. */
import {compileAnkiTemplate} from './anki-template-import.js?v=119';
import {recipeTemplate,renderIdentitySides} from './anki-identity.js?v=119';
import {inertFieldHtml,inertTags,safeStyleParts} from './anki-field-html.js?v=119';
import {tokensHtml,validTokens} from './anki-study-data.js?v=119';
import {cssForView} from './anki-card-css.js?v=119';
import {flattenMathTags} from './anki-math.js?v=119';
import {mathStyleLink} from './anki-math-view.js?v=119';
import {entities} from './anki-interchange-html.js?v=119';
import {safeExternalUrl} from './anki-external-media.js?v=119';
const FONT='NLN Card Sitelen',VOID=new Set(['br','hr','img']);

// The card's side as inert HTML, or null if only the simple view is possible.
export function richSide(card,back){
  const a=card?.ankiIdentity,r=a?.recipe;if(!r||r.occlusion)return null;
  try{
    // Use the note's fields only while they still describe exactly this card.
    const sides=renderIdentitySides(r,a.ord,a.fields);if(['front','back'].some((s,i)=>(card[s+'Tokens']?tokensHtml(validTokens(card[s+'Tokens'])):card[s])!==sides[i]))return null;
    const t=recipeTemplate(r,a.ord),afmt=t.afmt.replace(/^\s*\{\{FrontSide\}\}\s*(?:<hr\b[^<>]*>\s*)?/i,''),fields=a.fields.map((f,i)=>a.raw?.[i]??f);
    const html=flattenMathTags(compileAnkiTemplate({qfmt:t.qfmt,afmt},r.names,{clozeOrdinal:r.cloze?a.ord:null,rich:true})(fields)[back?1:0]);
    return inertFieldHtml(html)?html:null;
  }catch{return null;}
}
function applyAttributes(node,attributes){
  for(const [name,value] of attributes){
    if(name==='style'){for(const [p,v] of safeStyleParts(value))node.style.setProperty(p,v);}
    else if(name==='href'){node.href=safeExternalUrl(value);node.target='_blank';node.rel='noopener noreferrer';node.referrerPolicy='no-referrer';}
    else if(name!=='src')node.setAttribute(name,value);
  }
}
// render: {text(parent,text), media(parent,kind,filename,alt)} from the page.
export function renderRichSide(host,html,css,ord,render){
  const box=document.createElement('div');box.className='nlnRichCard';
  // Set on the element itself, so no deck rule can change it.
  box.style.cssText='display:block;contain:content;overflow:auto;max-width:100%;white-space:normal;position:relative;';
  const shadow=box.attachShadow({mode:'open'}),outer=document.createElement('div'),body=document.createElement('div'),content=document.createElement('div');
  outer.className='nlnHtml';body.className=`nlnBody card card${ord+1}`;content.id='qa';outer.append(body);body.append(content);
  const base=document.createElement('style');base.textContent=`img{max-width:100%;max-height:60vh}audio,video{max-width:100%}.nln-sitelen{font-family:"${FONT}"}.cloze{font-weight:bold;color:#1f4fb5}hr{border:0;border-top:1px solid currentColor;opacity:.4}${css?'.nlnBody{padding:10px}':''}`;
  const style=document.createElement('style');style.textContent=css?cssForView(css,FONT):'';
  if(/\\[[(]/.test(html))shadow.append(mathStyleLink());shadow.append(base,style,outer);
  const stack=[content],names=['#'];let at=0,nodes=0;
  const text=raw=>{if(!raw)return;let from=0;for(const m of raw.matchAll(/\[sound:([^\]\r\n]{1,200})\]/g)){if(m.index>from)render.text(stack.at(-1),entities(raw.slice(from,m.index)));render.media(stack.at(-1),'sound',m[1],'');from=m.index+m[0].length;}if(from<raw.length)render.text(stack.at(-1),entities(raw.slice(from)));};
  for(const tag of inertTags(html)){
    text(html.slice(at,tag.start));at=tag.end;
    if(++nodes>5000||stack.length>60)throw Error('Card layout is too complex.');
    if(tag.close){const k=names.lastIndexOf(tag.name);if(k>0){stack.length=k;names.length=k;}continue;}
    if(tag.name==='img'){const src=tag.attributes.find(([n])=>n==='src')?.[1],holder=document.createElement('span');render.media(holder,'image',src,tag.attributes.find(([n])=>n==='alt')?.[1]||'');const img=holder.querySelector('img');if(img)applyAttributes(img,tag.attributes.filter(([n])=>n!=='alt'));stack.at(-1).append(...holder.childNodes);continue;}
    const node=document.createElement(tag.name);applyAttributes(node,tag.attributes);stack.at(-1).append(node);if(!VOID.has(tag.name)){stack.push(node);names.push(tag.name);}
  }
  text(html.slice(at));host.replaceChildren(box);return box;
}
