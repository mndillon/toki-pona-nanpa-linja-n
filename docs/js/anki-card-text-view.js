import {markdownNodes} from './anki-card-markdown.js?v=97';
import {appendCardText} from './anki-card-font.js?v=97';
export function renderCardText(parent,token){
 if(token.format!=='markdown'){appendCardText(parent,token.text);return;}
 const wrap=document.createElement('div');wrap.className='nln-markdown';
 function add(host,n){if(typeof n==='string'){appendCardText(host,n);return;}const e=document.createElement(n.tag);if(n.align)e.className='nln-align-'+n.align;for(const c of n.children)add(e,c);host.append(e);}
 for(const n of markdownNodes(token.text))add(wrap,n);parent.append(wrap);
}
