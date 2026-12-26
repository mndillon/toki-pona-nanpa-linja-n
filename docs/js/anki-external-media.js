import {rasterPlaybackInfo} from './anki-interchange-media.js?v=115';
/* External references are inert data until rendered by trusted code. No fetch, metadata probes or poster caching. */
const directives=/\[(?:sound\s*:|anki\s*:|\/?latex\s*\]|\/?\${1,2}\s*\])|\\[\[(]/i;
const fail=()=>{throw Error('Invalid external media reference');};
export function safeExternalUrl(value){if(typeof value!=='string'||value.length>2048||!/^https:\/\//i.test(value)||/[\s\x00-\x1f\x7f<>"'\\]/.test(value)||directives.test(value))fail();let u;try{u=new URL(value);}catch{fail();}if(u.protocol!=='https:'||u.username||u.password||!u.hostname)fail();return u.href;}
export function youtubeId(value){try{const u=new URL(safeExternalUrl(value)),h=u.hostname.toLowerCase(),p=u.pathname.split('/').filter(Boolean);let id='';if(h==='youtu.be'&&p.length===1)id=p[0];else if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(h)){if(u.pathname==='/watch')id=u.searchParams.get('v')||'';else if(p.length===2&&['shorts','embed','live'].includes(p[0]))id=p[1];}return /^[\w-]{11}$/.test(id)?id:'';}catch{return '';}}
export function inferUrlKind(value){const u=new URL(safeExternalUrl(value));if(youtubeId(u.href))return 'youtube';if(/\.(png|jpe?g|gif|webp|avif)$/i.test(u.pathname))return 'image';if(/\.(mp3|wav|m4a|aac|flac|ogg|oga|opus)$/i.test(u.pathname))return 'audio';if(/\.(mp4|webm|mov|m4v|ogv)$/i.test(u.pathname))return 'video';return 'link';}
function urlTime(value){if(value==null)return 0;if(/^\d+$/.test(value))return Number(value);const m=/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);return m?Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0):0;}
export function normalizeUrlToken(t){if(!t||t.kind!=='url'||Object.keys(t).some(k=>!['kind','url','displayAs','label','startSeconds','endSeconds'].includes(k)))fail();const url=safeExternalUrl(t.url),displayAs=t.displayAs||'auto',label=t.label??'';if(!['auto','link','image','audio','video','youtube'].includes(displayAs)||typeof label!=='string'||label.length>512||/[\x00-\x1f\x7f]/.test(label)||directives.test(label))fail();const kind=displayAs==='auto'?inferUrlKind(url):displayAs;if(kind==='youtube'&&!youtubeId(url))fail();const u=new URL(url),startSeconds=t.startSeconds??(kind==='youtube'?urlTime(u.searchParams.get('start')||u.searchParams.get('t')||u.hash.replace(/^#t=/,'')):0),endSeconds=t.endSeconds===undefined?(kind==='youtube'&&u.searchParams.has('end')?urlTime(u.searchParams.get('end')):null):t.endSeconds;if(!Number.isInteger(startSeconds)||startSeconds<0||startSeconds>86400||endSeconds!==null&&(!Number.isInteger(endSeconds)||endSeconds<=startSeconds||endSeconds>86400)||!['audio','video','youtube'].includes(kind)&&(startSeconds||endSeconds!==null))fail();return {kind:'url',url,displayAs,label,startSeconds,endSeconds};}
export function urlKind(t){return t.displayAs==='auto'?inferUrlKind(t.url):t.displayAs;}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export function fallbackUrl(t){if(urlKind(t)==='youtube'){const u=new URL('https://www.youtube.com/watch');u.searchParams.set('v',youtubeId(t.url));if(t.startSeconds)u.searchParams.set('t',t.startSeconds+'s');return u.href;}return t.url;}
function referenceHtml(value,legacyImage){const t=normalizeUrlToken(value),kind=legacyImage&&t.displayAs==='auto'&&/\.ogg$/i.test(new URL(t.url).pathname)?'link':urlKind(t),label=t.label||({link:'Open website',image:'Open image',audio:'Play audio',video:'Play video',youtube:'Play YouTube video'})[kind],range=t.startSeconds||t.endSeconds!==null?` (${t.startSeconds}s${t.endSeconds!==null?'–'+t.endSeconds+'s':''})`:'';return `<a href="${esc(fallbackUrl(t))}" data-nln-url="${esc(JSON.stringify(t))}">${legacyImage&&kind==='image'?`<img src="${esc(t.url)}" alt="${esc(t.label||'External image')}">`:''}${esc(label+range)}</a>`;}
export const urlHtml=value=>referenceHtml(value,false);
// Read old saved generated HTML without emitting live remote images again.
export const legacyUrlHtml=value=>referenceHtml(value,true);
export function externalImagesEnabled(){return false;}
// Do not change stored URLs or invalidate old cards. Check at activation.
// Host-name screening cannot control DNS resolution or redirects.
export function externalHostAllowed(value){try{const u=new URL(safeExternalUrl(value)),h=u.hostname.toLowerCase().replace(/\.$/,'');if(h.startsWith('[')||!h.includes('.')||/^(?:localhost|local|internal|home|lan|test|invalid)$/.test(h)||/\.(?:localhost|local|internal|home|lan|test|invalid|onion)$/.test(h))return false;if(/^\d+\.\d+\.\d+\.\d+$/.test(h)){const [a,b]=h.split('.').map(Number);return a>0&&a<224&&a!==10&&a!==127&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&!(a===192&&(b===168||b===0))&&!(a===100&&b>=64&&b<=127)&&!(a===198&&(b===18||b===19));}return true;}catch{return false;}}

let playing=null;
export function stopMediaPlayback(){if(playing){const fn=playing;playing=null;fn();}}
export function bindNativeAudio(node){const pause=()=>node.pause();node.addEventListener('play',()=>{if(playing===pause)return;stopMediaPlayback();playing=pause;});}
// A URL editor can stop its own player without interrupting another block.
const referencePlayers=new WeakMap();
function stopReferencePlayback(host){const close=referencePlayers.get(host);if(close&&playing===close)stopMediaPlayback();}
function link(t){const a=document.createElement('a');a.href=fallbackUrl(t);a.target='_blank';a.rel='noopener noreferrer';a.textContent=t.label||new URL(t.url).hostname;a.title=t.url;return a;}
function button(text,fn){const b=document.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',fn);return b;}
export function renderExternalReference(value,{autoImages=true,editorPreview=false}={}){const t=normalizeUrlToken(value),kind=urlKind(t),host=document.createElement('div');host.className='externalCardMedia';if(!externalHostAllowed(t.url)){host.textContent='External reference blocked: '+t.url;return host;}const a=link(t);host.append(a);if(kind==='link')return host;const slot=document.createElement('div');host.append(slot);if(kind==='image'){const load=()=>{slot.replaceChildren();const img=document.createElement('img');img.alt=t.label||'External image';img.referrerPolicy='no-referrer';img.addEventListener('error',()=>{slot.replaceChildren(button('Retry external image',load));},{once:true});slot.append(img);img.src=t.url;};slot.append(button('Load external image',load));return host;}
 const show=()=>{stopMediaPlayback();slot.replaceChildren();const close=()=>{if(media.tagName!=='IFRAME'){media.pause();media.removeAttribute('src');media.load();}referencePlayers.delete(host);slot.replaceChildren(button(kind==='audio'?'Play audio':kind==='youtube'?'Play YouTube video':'Play video',show));};let media;if(kind==='youtube'){media=document.createElement('iframe');const u=new URL('https://www.youtube-nocookie.com/embed/'+youtubeId(t.url));u.searchParams.set('autoplay','1');u.searchParams.set('playsinline','1');if(t.startSeconds)u.searchParams.set('start',t.startSeconds);if(t.endSeconds!==null)u.searchParams.set('end',t.endSeconds);media.title=t.label||'YouTube video';media.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';media.allowFullscreen=true;media.referrerPolicy='strict-origin-when-cross-origin';media.src=u.href;}else{media=document.createElement(kind);media.controls=true;media.preload='none';media.playsInline=true;media.addEventListener('loadedmetadata',()=>{if(t.startSeconds<media.duration)media.currentTime=t.startSeconds;});if(t.endSeconds!==null)media.addEventListener('timeupdate',()=>{if(media.currentTime>=t.endSeconds){media.pause();media.currentTime=t.startSeconds;}});if(editorPreview)media.addEventListener('error',()=>{if(playing===close){const message=document.createElement('p');message.className='hint';message.textContent='Cannot play this media. Check the URL, format or host permissions, or open the link directly.';slot.append(message);}},{once:true});media.src=t.url;}slot.append(media,button('Close player',()=>{if(playing===close)playing=null;close();}));playing=close;referencePlayers.set(host,close);if(kind!=='youtube')media.play().catch(()=>{});};slot.append(button(kind==='audio'?'Play audio':kind==='youtube'?'Play YouTube video':'Play video',show));return host;}
// The new animated raster formats never start automatically. Static files
// display normally. One explicit playback at a time; stop at one cycle or
// when the existing card lifecycle releases media. No data or DB changes.
export function renderLocalRaster(blob,alt='',urlSet=new Set()){
 const host=document.createElement('div');host.className='externalCardMedia';host.textContent='Checking image…';
 const showError=e=>{host.textContent='Image unavailable: '+String(e?.message||e);};
 void rasterPlaybackInfo(blob).then(info=>{if(!host.isConnected)return;if(!info)throw Error('Unsupported raster format');
 const makeImage=url=>{const img=document.createElement('img');img.alt=alt;img.src=url;return img;};
 if(info.frames===1){const url=URL.createObjectURL(blob);urlSet.add(url);host.replaceChildren(makeImage(url));return;}
 const label=`Play animation (${info.frames} frames)`;
 const reset=()=>host.replaceChildren(button(label,open));
 const open=()=>{if(!host.isConnected)return;stopMediaPlayback();let url=null,timer=null,observer=null,closed=false;
  const close=()=>{if(closed)return;closed=true;clearTimeout(timer);observer?.disconnect();if(url){URL.revokeObjectURL(url);urlSet.delete(url);}if(playing===close)playing=null;reset();};
  playing=close;url=URL.createObjectURL(blob);urlSet.add(url);const img=makeImage(url);img.addEventListener('error',close,{once:true});host.replaceChildren(img,button('Stop animation',close));
  // Never rely on the image's embedded (possibly infinite) loop count.
  timer=setTimeout(close,info.cycleMs);if(typeof MutationObserver==='function'){observer=new MutationObserver(()=>{if(!host.isConnected)close();});observer.observe(document.body,{childList:true,subtree:true});}
 };reset();
 }).catch(showError);return host;
}
export function renderLocalVideo(blobOrUrl){const host=document.createElement('div');host.className='externalCardMedia';const reset=()=>host.replaceChildren(button('Play video',open));const open=async()=>{stopMediaPlayback();let cancelled=false,video=null,url=null,own=false;const close=()=>{cancelled=true;if(video){video.pause();video.removeAttribute('src');video.load();}if(own&&url)URL.revokeObjectURL(url);reset();};playing=close;host.replaceChildren(document.createTextNode('Loading video…'),button('Cancel',()=>{if(playing===close)playing=null;close();}));try{const source=typeof blobOrUrl==='function'?await blobOrUrl():blobOrUrl;if(cancelled||!host.isConnected)return;if(typeof source==='string')url=source;else{if(!(source instanceof Blob)||source.type!=='video/mp4')throw Error('Video unavailable');url=URL.createObjectURL(source);own=true;}video=document.createElement('video');video.controls=true;video.preload='none';video.playsInline=true;host.replaceChildren(video,button('Close video',()=>{if(playing===close)playing=null;close();}));video.src=url;video.play().catch(()=>{});}catch(e){if(!cancelled){if(playing===close)playing=null;reset();host.append(document.createTextNode(' '+e.message));}}};reset();return host;}
export function urlEditor(initial,onSave){
  const root=document.createElement('div');root.className='urlBlockEditor';
  const field=(caption,control)=>{
    const row=document.createElement('label'),name=document.createElement('span');
    row.className='urlEditorField';name.textContent=caption;row.append(name,control);root.append(row);return control;
  };
  const input=(caption,type,value)=>{const e=document.createElement('input');e.type=type;e.value=value;return field(caption,e);};
  const url=input('External HTTPS URL','url',initial?.url||''),label=input('Label (optional)','text',initial?.label||'');
  const select=document.createElement('select');
  for(const [k,name] of [['auto','Automatic'],['link','Link'],['image','Image'],['audio','Audio'],['video','Video'],['youtube','YouTube']]){
    const o=document.createElement('option');o.value=k;o.textContent=name;select.append(o);
  }
  select.value=initial?.displayAs||'auto';field('Display as',select);
  const start=input('Start seconds','number',initial?.startSeconds??''),end=input('End seconds (optional)','number',initial?.endSeconds??'');
  start.min=end.min='0';start.max=end.max='86400';start.step=end.step='1';
  const msg=document.createElement('p');msg.className='hint urlEditorMessage';msg.setAttribute('role','status');
  const preview=document.createElement('div');preview.className='urlEditorPreview';preview.hidden=true;
  const status=document.createElement('p');status.className='hint urlEditorType';status.setAttribute('role','status');
  const initialFields=()=>JSON.stringify([url.value,label.value,select.value,start.value,end.value]);
  const original=initialFields();root.hasChanges=()=>initialFields()!==original;
  const read=()=>{
    if(start.validity.badInput||end.validity.badInput)throw Error('Enter whole seconds or leave the timing fields blank.');
    return normalizeUrlToken({kind:'url',url:url.value.trim(),displayAs:select.value,label:label.value,startSeconds:start.value===''?undefined:Number(start.value),endSeconds:end.value===''?undefined:Number(end.value)});
  };
  let current=null,currentKey='';
  root.stopPreview=()=>{if(current)stopReferencePlayback(current);};
  const clearPreview=()=>{root.stopPreview();preview.replaceChildren();preview.hidden=true;current=null;currentKey='';};
  const refreshPreview=()=>{
    msg.textContent='';
    if(!url.value.trim()){clearPreview();status.textContent='';return;}
    let t;
    try{t=read();}catch(e){clearPreview();status.textContent='Preview unavailable: '+e.message;return;}
    const kind=urlKind(t),key=JSON.stringify(t);
    if(key===currentKey)return;
    clearPreview();currentKey=key;
    const name=({link:'Link',image:'Image',audio:'Audio',video:'Video',youtube:'YouTube video'})[kind];
    const range=t.startSeconds||t.endSeconds!==null?` · ${t.startSeconds}s${t.endSeconds!==null?'–'+t.endSeconds+'s':''}`:'';
    status.textContent=(select.value==='auto'?'Detected: ':'Display as: ')+name+range;
    // Do not request third-party content while editing or merely opening a card.
    // The existing player provides explicit load/play, pause, and close controls.
    current=renderExternalReference(t,{autoImages:false,editorPreview:true});
    preview.append(current);preview.hidden=false;
  };
  for(const control of [url,label,select,start,end]){
    control.addEventListener('input',refreshPreview);control.addEventListener('change',refreshPreview);
  }
  root.append(status,preview,button('Apply URL',()=>{try{const t=read();root.stopPreview();onSave(t);msg.textContent='';}catch(e){msg.textContent=e.message;}}),msg);
  refreshPreview();return root;
}
