/* Restricted, opt-in Markdown. No raw HTML, link/image interpretation, code execution
 * or remote resources. The same AST renders into DOM and canonical Anki HTML. */
const fail=()=>{throw Error('Invalid or oversized Markdown card text.');};
export const escapeMarkup=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
// Anki scans its fields for media/LaTeX directives before HTML rendering.
// Refuse these in Markdown, including in its source metadata.
export function markdownSource(text){if(typeof text!=='string'||text.length>8192||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)||/\[(?:sound\s*:|anki\s*:|\/?latex\s*\]|\/?\${1,2}\s*\])|\\[\[(]/i.test(text))fail();return text;}
const node=(tag,children=[],align='')=>({tag,children,align});
function inline(s){const out=[];let p=0;for(const m of s.matchAll(/\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g)){if(m.index>p)out.push(s.slice(p,m.index));out.push(node(m[1]!==undefined?'strong':'em',[m[1]??m[2]]));p=m.index+m[0].length;}if(p<s.length)out.push(s.slice(p));return out;}
function cells(line){let s=line.trim();if(!s.includes('|'))return null;if(s.startsWith('|'))s=s.slice(1);if(s.endsWith('|')&&!s.endsWith('\\|'))s=s.slice(0,-1);const parts=[''];for(let i=0;i<s.length;i++){if(s[i]==='\\'&&s[i+1]==='|'){parts[parts.length-1]+='|';i++;}else if(s[i]==='|')parts.push('');else parts[parts.length-1]+=s[i];}return parts.map(x=>x.trim());}
const alignments=line=>{const c=cells(line);return c&&c.length>=2&&c.length<=12&&c.every(x=>/^:?-{3,}:?$/.test(x))?c.map(x=>x.startsWith(':')&&x.endsWith(':')?'center':x.endsWith(':')?'right':'left'):null;};
const heading=/^(#{1,4})[ \t]+(.+)$/;
const rule=/^\s*(?:-{3,}|\*{3,})\s*$/;
const list=/^\s*(-|\d+\.)[ \t]+(.+)$/;
export function markdownNodes(text){const lines=markdownSource(text).replace(/\r\n?/g,'\n').split('\n'),out=[];let count=0;if(lines.length>512)fail();
  for(let i=0;i<lines.length;){const s=lines[i];if(!s.trim()){i++;continue;}const a=alignments(lines[i+1]||''),head=cells(s);
    if(a&&head&&head.length===a.length){const row=(values,tag)=>node('tr',values.map((v,j)=>node(tag,inline(v),a[j])));const body=[];i+=2;while(i<lines.length){const c=cells(lines[i]);if(!c||c.length!==a.length)break;body.push(row(c,'td'));i++;if(body.length>128)fail();}out.push(node('table',[node('thead',[row(head,'th')]),node('tbody',body)]));}
    else if(heading.test(s)){const m=heading.exec(s);out.push(node('h'+m[1].length,inline(m[2])));i++;}
    else if(rule.test(s)){out.push(node('hr'));i++;}
    else if(list.test(s)){const ordered=list.exec(s)[1]!=='-',items=[];while(i<lines.length){const m=list.exec(lines[i]);if(!m||(m[1]!=='-')!==ordered||rule.test(lines[i]))break;items.push(node('li',inline(m[2])));i++;}out.push(node(ordered?'ol':'ul',items));}
    else{out.push(node('p',inline(s)));i++;}
    if(++count>512)fail();
  }return out;
}
export function validateMarkdown(text){markdownNodes(text);return text;}
function htmlNode(n){if(typeof n==='string')return escapeMarkup(n);if(n.tag==='hr')return '<hr>';return `<${n.tag}${n.align?` class="nln-align-${n.align}"`:''}>${n.children.map(htmlNode).join('')}</${n.tag}>`;}
export function markdownHtml(text){const body=markdownNodes(text).map(htmlNode).join('');return `<div class="nln-markdown" data-nln-markdown="${escapeMarkup(JSON.stringify(text))}">${body}</div>`;}
// Do not trust metadata or markup separately. Require the exact canonical
// representation regenerated from a bounded source, without parsing HTML.
export function readMarkdownHtml(rest,decode){const m=/^<div class="nln-markdown" data-nln-markdown="([^"<>]*)">/.exec(rest);if(!m)return null;try{const text=JSON.parse(decode(m[1]));const html=markdownHtml(text);return rest.startsWith(html)?{token:{kind:'text',text,format:'markdown'},length:html.length}:null;}catch{return null;}}
export const MARKDOWN_CSS=`.nln-markdown{text-align:left;white-space:normal;overflow-wrap:anywhere;max-width:100%;min-width:0}.nln-markdown p,.nln-markdown h1,.nln-markdown h2,.nln-markdown h3,.nln-markdown h4{margin:.4em 0;white-space:pre-wrap}.nln-markdown h1{font-size:1.35em}.nln-markdown h2{font-size:1.2em}.nln-markdown h3,.nln-markdown h4{font-size:1.05em}.nln-markdown ul,.nln-markdown ol{padding-inline-start:1.5em;margin:.4em 0}.nln-markdown table{border-collapse:collapse;width:100%;min-width:0;max-width:100%;table-layout:auto;font-size:.85em;margin:.35em 0}.nln-markdown th,.nln-markdown td{border:1px solid currentColor;padding:.25em .4em;vertical-align:middle;white-space:normal;overflow-wrap:anywhere}.nln-markdown .nln-align-left{text-align:left}.nln-markdown .nln-align-center{text-align:center}.nln-markdown .nln-align-right{text-align:right}.nln-markdown th{font-weight:bold;position:static;font-size:inherit;color:inherit;background:transparent}.nln-markdown hr{margin:.6em 0;border:0;border-top:1px solid currentColor}`;
