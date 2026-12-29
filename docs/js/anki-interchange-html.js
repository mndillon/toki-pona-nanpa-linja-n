import {readMarkdownHtml} from './anki-card-markdown.js?v=97';
import {normalizeUrlToken,youtubeId,fallbackUrl,safeExternalUrl} from './anki-external-media.js?v=122';
import {flattenMathTags} from './anki-math.js?v=122';
import {ENTITIES} from './anki-html-entities.js';
/* Never constructs a DOM. Restricted extraction, not an HTML renderer. */
export function entities(s){return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,8}|[A-Za-z][A-Za-z0-9]{0,31});/gi,(all,k)=>{if(k[0]==='#'){const n=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):Number(k.slice(1));return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'\ufffd';}return Object.hasOwn(ENTITIES,k)?ENTITIES[k]:all;});}
const bad=new Set(['script','style','svg','iframe','object','embed','template','math','head','noscript','textarea','title','xmp','plaintext']);
const INLINE=Object.freeze({b:'strong',strong:'strong',i:'em',em:'em',u:'u',sub:'sub',sup:'sup'});
export function extractTextMedia(s,html,resolve,report,{preserveLinks=false,externalReferences=false}={}){const out=[];let pos=0,skip=[],anchor=null,mediaParent=null,rubyDepth=0;const inline=[],repeated=[];function add(t){if(out.length>=512)throw Error('Too many card tokens');out.push(t);}function raw(t){const text=html===false?t:entities(t);let p=0;for(const m of text.matchAll(/\[sound:([^\]\r\n]{1,512})\]/gi)){if(m.index>p)add({kind:'text',text:text.slice(p,m.index)});let external=false;if(externalReferences&&/^https:\/\//i.test(m[1]))try{const token=normalizeUrlToken({kind:'url',url:m[1]});add(token.displayAs==='auto'&& !/\.(?:mp4|webm|mov|m4v|ogv|mp3|wav|m4a|aac|flac|ogg|oga|opus)(?:[?#]|$)/i.test(m[1])&&!youtubeId(m[1])?normalizeUrlToken({...token,displayAs:'audio'}):token);external=true;}catch{}if(!external){const f=resolve(m[1],'sound');if(f)add({kind:'sound',filename:f});}p=m.index+m[0].length;}if(p<text.length)add({kind:'text',text:text.slice(p)});}
 if(html===false){if(s){if(externalReferences&&/^https:\/\//i.test(s.trim()))try{add(normalizeUrlToken({kind:'url',url:s.trim()}));return out;}catch{}add({kind:'text',text:s});}return out;}
 s=flattenMathTags(s);
 while(pos<s.length){if(!skip.length&&!anchor&&s.startsWith('<div class="nln-markdown"',pos)){const md=readMarkdownHtml(s.slice(pos),entities);if(md){add(md.token);pos+=md.length;continue;}}if(s.startsWith('<!--',pos)){const end=s.indexOf('-->',pos+4);pos=end<0?s.length:end+3;continue;}if(s[pos]!=='<'){const end=s.indexOf('<',pos);if(!skip.length){const value=s.slice(pos,end<0?s.length:end);if(anchor){if(!anchor.structured)anchor.label=(anchor.label+entities(value)).slice(0,512);}else raw(value);}pos=end<0?s.length:end;continue;}const m=/^<\s*(\/?)([A-Za-z][A-Za-z0-9:-]*)/.exec(s.slice(pos,pos+128));if(!m){if(!skip.length)add({kind:'text',text:'<'});pos++;continue;}let end=pos+m[0].length,q='';for(;end<s.length;end++){const c=s[end];if(q){if(c===q)q='';}else if(c==='"'||c==="'")q=c;else if(c==='>')break;}if(end===s.length)throw Error('Unterminated HTML tag in legacy field');const tag=m[2].toLowerCase(),close=!!m[1],attrs=s.slice(pos+m[0].length,end);pos=end+1;
 if(skip.length){if(close&&tag===skip.at(-1))skip.pop();else if(!close&&tag===skip.at(-1)&&!['embed'].includes(tag)&&!['script','style','textarea','title','xmp','plaintext'].includes(tag))skip.push(tag);continue;}
 if(anchor&&(!(!anchor.structured&&!close&&tag==='img'))){if(close&&tag==='a'){if(!anchor.structured&&!anchor.token.label){try{anchor.token.label=normalizeUrlToken({...anchor.token,label:anchor.label.trim().replace(/[\x00-\x1f\x7f]/g,' ')}).label;}catch{}}anchor=null;}else if(!close&&bad.has(tag)&&tag!=='embed')skip.push(tag);continue;}
 if(externalReferences&&['audio','video'].includes(tag))mediaParent=close?null:tag;
 if(externalReferences&&!close&&['a','img','audio','video','source','iframe'].includes(tag)){
 const parsed=Object.create(null);for(const a of attrs.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)){const k=a[1].toLowerCase();if(!Object.hasOwn(parsed,k))parsed[k]=entities(a[2]??a[3]??a[4]??'');}
 const value=tag==='a'?parsed.href:parsed.src;
 if(value&&/^https:\/\//i.test(value)&& (tag!=='iframe'||youtubeId(value))){try{let token;let structured=false;if(tag==='a'&&parsed['data-nln-url']){try{const candidate=normalizeUrlToken(JSON.parse(parsed['data-nln-url']));if(fallbackUrl(candidate)===safeExternalUrl(value)){token=candidate;structured=true;}}catch{}}if(!token)token=normalizeUrlToken({kind:'url',url:value,displayAs:tag==='img'?'image':tag==='audio'?'audio':tag==='video'?'video':tag==='iframe'?'youtube':tag==='source'&&mediaParent?mediaParent:'auto',label:(parsed.alt||parsed.title||'').slice(0,512)});add(token);if(tag==='a')anchor={token,structured,label:''};if(tag==='iframe')skip.push(tag);continue;}catch{/* unsafe or malformed reference falls through */}}
 if(value&&['audio','video','source'].includes(tag)){const f=resolve(value,'sound');if(f)add({kind:'sound',filename:f});continue;}
 }
 if(externalReferences&&Object.hasOwn(INLINE,tag)){const kept=INLINE[tag];
  if(!close){if(!inline.includes(kept)){inline.push(kept);add({kind:'open',tag:kept});}else repeated.push(kept);}
  else if(repeated.includes(kept))repeated.splice(repeated.lastIndexOf(kept),1);
  // Badly nested source tags are closed and reopened, so output stays balanced.
  else if(inline.includes(kept)){const reopen=[];for(;;){const top=inline.pop();add({kind:'close',tag:top});if(top===kept)break;reopen.unshift(top);}for(const t of reopen){inline.push(t);add({kind:'open',tag:t});}}
  continue;}
 if(externalReferences&&tag==='rt'){if(!close){if(rubyDepth++===0)add({kind:'text',text:' ('});}else if(rubyDepth>0&&--rubyDepth===0)add({kind:'text',text:')'});continue;}
 if(externalReferences&&tag==='rp'){if(!close)skip.push(tag);continue;}if(externalReferences&&tag==='ruby'){continue;}
 if(externalReferences&&!close&&tag==='li'){add({kind:'text',text:'• '});continue;}
 if(externalReferences&&close&&['td','th'].includes(tag)){add({kind:'text',text:' | '});continue;}
 if(bad.has(tag)){report.discardedMarkup++;if(!close&&tag!=='embed')skip.push(tag);continue;}if(!close&&(tag==='img'||preserveLinks&&tag==='a')){const parsed=Object.create(null);for(const a of attrs.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)){const k=a[1].toLowerCase();if(!Object.hasOwn(parsed,k))parsed[k]=entities(a[2]??a[3]??a[4]??'');}if(tag==='a'){if(/^https?:\/\/[^\s<>\x00-\x1f]+$/i.test(parsed.href||'')&&parsed.href.length<=2048)add({kind:'text',text:' ['+parsed.href+'] '});continue;}if(parsed.src){const f=resolve(parsed.src,'image');if(f)add({kind:'image',filename:f,alt:(parsed.alt||'').slice(0,512)});}continue;}
 if(tag==='br'||(close&&['div','p','li','tr','h1','h2','h3','h4','blockquote'].includes(tag)))add({kind:'br'});else report.discardedMarkup++;
 }
 while(inline.length)add({kind:'close',tag:inline.pop()});if(rubyDepth)add({kind:'text',text:')'});
 // Formatting around nothing is noise, not content.
 for(let i=0;i<out.length-1;){if(out[i].kind==='open'&&out[i+1].kind==='close'&&out[i].tag===out[i+1].tag){out.splice(i,2);i=Math.max(0,i-1);}else i++;}
 return out;}
