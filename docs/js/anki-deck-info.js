/* Read-only deck credits. Never interpret metadata as markup or fetch its URLs. */
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
export const INFO_TITLE='Deck information & attribution';
export function appendLinkedText(host,value){
  const text=String(value??'');let offset=0;
  for(const match of text.matchAll(/https:\/\/[^\s<>"'`\x00-\x1f\x7f]+/gi)){
    const raw=match[0];let candidate=raw.replace(/[.,;:!?]+$/,'');
    // Trim unmatched closing punctuation, not balanced URL path parentheses.
    for(const [open,close] of [['(',')'],['[',']'],['{','}']])while(candidate.endsWith(close)&&candidate.split(close).length>candidate.split(open).length)candidate=candidate.slice(0,-1);
    let url;try{url=new URL(candidate);}catch{continue;}
    if(url.protocol!=='https:'||!url.hostname||url.username||url.password||/[\\\u202a-\u202e\u2066-\u2069]/u.test(candidate))continue;
    host.append(document.createTextNode(text.slice(offset,match.index)));
    const a=el('a',candidate);a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';host.append(a);offset=match.index+candidate.length;
  }
  host.append(document.createTextNode(text.slice(offset)));
}
const groups=[['description','Description'],['author','Author'],['source','Sources'],['attribution','Sources and attribution'],['mediaAttribution','Media attribution'],['licence','Licence'],['copyright','Copyright'],['sourceDeck','Original deck'],['origin','Origin'],['exportedVia','Exported via'],['exportHistory','Previous exporters']];
export function deckInfoValues(deck){
  const result=new Map(groups.map(([key])=>[key,new Set()]));
  const add=(p)=>{if(!p)return;for(const [key] of groups){const vals=key==='exportHistory'?p[key]:[p[key]];if(!Array.isArray(vals))continue;for(const v of vals)if(typeof v==='string'&&v.trim()){
    // Recognise the legacy generated audio-credit heading, without changing
    // the stored credit. Mixed/general attribution keeps its broader label.
    const audio=key==='attribution'&&/^Audio attribution\r?\n=+\r?\n/i.test(v);
    if(audio){const credit=v.replace(/^Audio attribution\r?\n=+\r?\n\s*/i,'').trim();if(credit)result.get('mediaAttribution').add(credit);}
    else result.get(key).add(v.trim());
  }}};
  add(deck);try{if(deck.projectSnapshot)add(JSON.parse(deck.projectSnapshot).deck);}catch{}
  for(const c of deck.cards||[])add(c.provenance);
  return result;
}
export function renderDeckInfo(host,deck,{includeDescription=true}={}){
  host.replaceChildren();host.classList.add('deckInfoBody');const values=deckInfoValues(deck),dl=el('dl');
  for(const [key,label] of groups){if(key==='description'&&!includeDescription)continue;const list=values.get(key);if(!list.size)continue;dl.append(el('dt',label));for(const value of list){const dd=el('dd');appendLinkedText(dd,value);dl.append(dd);}}
  if(dl.childNodes.length)host.append(dl);
  if(!['author','source','attribution','mediaAttribution','licence','copyright'].some(k=>values.get(k).size))host.append(el('p','No attribution or licensing information was supplied with this deck.'));
  else if(!values.get('licence').size)host.append(el('p','Licence: Not specified.'));
}
export function deckInfoDetails(load,options={}){
  const details=el('details');details.className='deckInfo';const body=el('div');body.className='deckInfoBody';details.append(el('summary',INFO_TITLE),body);let busy=false,loaded=false;
  details.addEventListener('toggle',async()=>{if(!details.open||busy||loaded)return;busy=true;body.textContent='Loading deck information…';body.setAttribute('aria-busy','true');try{const deck=await load();if(!details.isConnected)return;renderDeckInfo(body,deck,options);loaded=true;}catch(e){body.textContent=String(e.message||e)+' Close and reopen to retry.';}finally{busy=false;body.removeAttribute('aria-busy');}});return details;
}
export function showDeckInfoDialog(deck){
  const dialog=document.getElementById('deckInfoDialog');if(dialog.open)return;
  document.getElementById('deckInfoName').textContent=deck.name||'';renderDeckInfo(document.getElementById('deckInfoBody'),deck);dialog.showModal();
}
