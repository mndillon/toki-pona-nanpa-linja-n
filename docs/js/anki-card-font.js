/* Card-only font alias. Code points from the site's WORD_TO_UCSUR_CP map.
 * Do not give Latin text or unrelated private-use characters this face. */
export const SITELEN_CODEPOINTS=Object.freeze([989440, 989441, 989442, 989443, 989444, 989445, 989446, 989447, 989448, 989449, 989450, 989451, 989452, 989453, 989454, 989455, 989456, 989457, 989458, 989459, 989460, 989461, 989462, 989463, 989464, 989465, 989466, 989467, 989468, 989469, 989470, 989471, 989472, 989473, 989474, 989475, 989476, 989477, 989478, 989479, 989480, 989481, 989482, 989483, 989484, 989485, 989486, 989487, 989488, 989489, 989490, 989491, 989492, 989493, 989494, 989495, 989496, 989497, 989498, 989499, 989500, 989501, 989502, 989503, 989504, 989505, 989506, 989507, 989508, 989509, 989510, 989511, 989512, 989513, 989514, 989515, 989516, 989517, 989518, 989519, 989520, 989521, 989522, 989523, 989524, 989525, 989526, 989527, 989528, 989529, 989530, 989531, 989532, 989533, 989534, 989535, 989536, 989537, 989538, 989539, 989540, 989541, 989542, 989543, 989544, 989545, 989546, 989547, 989548, 989549, 989550, 989551, 989552, 989553, 989554, 989555, 989556, 989557, 989558, 989559, 989560, 989561, 989562, 989563, 989564, 989565, 989566, 989567, 989568, 989569, 989570, 989571, 989572, 989573, 989574, 989575, 989576, 989577, 989578, 989579, 989580, 989584, 989585, 989586, 989587, 989588, 989589, 989590, 989591, 989592, 989593, 989594, 989595, 989596, 989597, 989598, 989600, 989601, 989602, 989603, 989604, 989605, 989606]);
const recognized=new Set(SITELEN_CODEPOINTS);
export const SITELEN_RANGE=SITELEN_CODEPOINTS.map(cp=>'U+'+cp.toString(16).toUpperCase()).join(', ');
export const hasSitelen=s=>Array.from(s).some(c=>recognized.has(c.codePointAt(0)));
export const isSitelen=c=>recognized.has(c.codePointAt(0));
const family='NLN Card Sitelen';let promise;
export async function ensureCardFont(){
 if(typeof document==='undefined'||typeof FontFace==='undefined')return;
 if(!promise)promise=(async()=>{
  const root=new URL('../',import.meta.url),res=await fetch(new URL('fonts/preloaded-font-pairs.manifest.json',root),{cache:'no-cache'});
  if(!res.ok)throw Error('Could not load card font manifest');
  const pair=(await res.json()).pairs?.find(p=>p.fontKey==='nasinNanpa');if(!pair?.baseUrl)throw Error('nasinNanpa font not configured');
  const url=new URL(pair.baseUrl,root);if(url.origin!==root.origin||!url.pathname.startsWith(new URL('fonts/',root).pathname))throw Error('Invalid local card font path');
  const face=new FontFace(family,`url(${JSON.stringify(url.href)})`,{unicodeRange:SITELEN_RANGE});await face.load();document.fonts.add(face);
 })().catch(e=>{promise=null;console.warn('Sitelen pona card font unavailable:',e.message);});
 return promise;
}
export function appendCardText(parent,text){if(!hasSitelen(text)){parent.append(document.createTextNode(text));return;}
 void ensureCardFont();let run='',sp=false;function flush(){if(!run)return;if(sp){const span=document.createElement('span');span.className='nln-sitelen';span.textContent=run;parent.append(span);}else parent.append(document.createTextNode(run));run='';}
 for(const c of text){const next=isSitelen(c);if(next!==sp){flush();sp=next;}run+=c;}flush();
}
// Local font fallback in external clients. The application never imports fonts
// from arbitrary Anki packages, and never requires a remote font for export.
export const ANKI_SITELEN_CSS=`@font-face{font-family:"NLN Card Sitelen";src:local("nasin nanpa"),local("nasin-nanpa"),local("nasin nanpa UCSUR");unicode-range:${SITELEN_RANGE};}`;
