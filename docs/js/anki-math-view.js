/* Draws card text that may contain maths. KaTeX is loaded from this site, and
 * only when a card has a formula. Until then, or if a formula cannot be drawn,
 * its source text is shown. */
import {renderCardText} from './anki-card-text-view.js?v=97';
import {mathParts,hasMath} from './anki-math.js?v=123';
const BASE=new URL('../vendor/katex/dist/',import.meta.url);
let library;
export const mathStyleUrl=new URL('katex.min.css?v=0.19.4',BASE).href;
export function mathStyleLink(){const l=document.createElement('link');l.rel='stylesheet';l.href=mathStyleUrl;return l;}
function loadKatex(){
  if(!document.head.querySelector('link[data-nln-katex]')){const l=mathStyleLink();l.dataset.nlnKatex='';document.head.append(l);}
  library??=(async()=>{const katex=(await import(new URL('katex.js',BASE).href)).default;await import(new URL('contrib/mhchem.js',BASE).href);return katex;})().catch(e=>{library=null;throw e;});
  return library;
}
function formula({tex,display,source}){
  const node=document.createElement('span');node.className='nlnMath';node.textContent=source;
  if(display)node.style.display='block';
  // A formula may never cover anything outside its own box.
  node.style.maxWidth='100%';node.style.overflow='auto hidden';if(!display){node.style.display='inline-block';node.style.verticalAlign='middle';}
  loadKatex().then(katex=>{
    const box=document.createElement('span');
    katex.render(tex,box,{displayMode:display,trust:false,strict:'ignore',throwOnError:true,maxSize:20,maxExpand:500,output:'htmlAndMathml'});
    node.replaceChildren(...box.childNodes);
  }).catch(e=>{node.title='This formula could not be drawn: '+String(e?.message||e).slice(0,200);});
  return node;
}
export function renderTextWithMath(parent,token){
  if(token.format==='markdown'||!hasMath(token.text)){renderCardText(parent,token);return;}
  for(const p of mathParts(token.text))if(p.tex===undefined)renderCardText(parent,{kind:'text',text:p.text});else parent.append(formula(p));
}
