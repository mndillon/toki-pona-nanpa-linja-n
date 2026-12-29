/* Full-screen tool: choose areas of a card image, put them in order, clean
 * each one up, and hand the finished PNGs to the caller. Changes nothing itself. */
import {PIECE_LIMITS,CLEAN,shapeFromBox,shapeFromLoop,moveShape,resizeShape,insideShape,tracePath,openPicture,renderPiece,toPiece,turned,mirrored} from './anki-image-pieces.js?v=121';
import {MAX_CUT_BYTES,simplifyLine} from './anki-cut-data.js?v=121';
import {encodeGeneratedPng} from './anki-interchange-media.js?v=121';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const ICONS={rect:'M4 6h16v12H4z',oval:'M12 6c5 0 8 2.7 8 6s-3 6-8 6-8-2.7-8-6 3-6 8-6z',loop:'M7 17c-4-2-4-9 1-11s11 0 12 4-3 6-6 5-5 1-4 4',move:'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3',
 whole:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',undo:'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6',redo:'M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6',left:'M4 5v5h5M4 10a8 8 0 1 1 1 7',right:'M20 5v5h-5M20 10a8 8 0 1 0-1 7',mirror:'M12 3v18M9 7l-5 5 5 5zM15 7l5 5-5 5z',flip:'M3 12h18M7 9l5-5 5 5zM7 15l5 5 5-5z',
 swap:'M12 4a8 8 0 1 0 0 16zM12 4a8 8 0 0 1 0 16',erase:'M8 19l-4-4L14 5l6 6-8 8zM9 10l6 6M8 19h12',clean:'M4 20l4-1 12-12-3-3L5 16z',up:'M12 20V4M6 10l6-6 6 6',down:'M12 4v16M6 14l6 6 6-6',copy:'M8 8h12v13H8zM16 8V3H3v13h5',remove:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15',grip:'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01'};
function icon(kind){const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:20,height:20,fill:'none',stroke:'currentColor','stroke-width':kind==='grip'?3:1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))s.setAttribute(k,v);p.setAttribute('d',ICONS[kind]);s.append(p);return s;}
function button(kind,label,fn,{text=label,title=label}={}){const b=el('button');b.type='button';b.title=title;if(kind)b.append(icon(kind));if(text)b.append(el('span',text));else b.setAttribute('aria-label',label);b.addEventListener('click',fn);return b;}
let open=false;export const imageCutterOpen=()=>open;
const GRIPS=['nw','n','ne','e','se','s','sw','w'],CURSORS={n:'ns-resize',s:'ns-resize',e:'ew-resize',w:'ew-resize',nw:'nwse-resize',se:'nwse-resize',ne:'nesw-resize',sw:'nesw-resize'};

/* images: [{label, blob}]. saved: pieces that are already cards; they can be
 * changed here but not removed. save({pieces,changes}) stores both and may throw; the dialog then stays open with everything intact. Resolves to the
 * result of save, to {open: card ID}, or to null if the person closed the tool. */
export async function openImageCutter({images,saved=[],start=0,canOpen=true,save}){
  if(open)return null;if(!images.length)throw Error('This card has no image that can be cut.');open=true;
  const trigger=document.activeElement,pictures=new Map();
  try{pictures.set(start,await openPicture(images[start].blob));}catch(e){open=false;throw e;}
  let src=start,mode='areas',tool='rect',erasing=false,eraser=6,gesture=null,saving=false,serial=0,result=null,drawQueued=false,ghost=null;
  const urls=saved.map(s=>URL.createObjectURL(s.picture)),S=saved.length;
  // Cards made earlier come first in the state and never change position.
  let state={pieces:saved.map((s,i)=>({id:++serial,src:s.src,shape:s.shape,clean:s.clean||CLEAN,answer:'',saved:{...s,url:urls[i]}})),selected:null};for(const p of state.pieces)p.saved.base=p;const past=[],future=[];let mergeKey=null;
  const views={areas:new Map(),clean:null},rendered=new WeakMap(),pointers=new Map();
  const fresh=()=>state.pieces.slice(S),same=(a,b)=>JSON.stringify([a.shape,a.clean])===JSON.stringify([b.shape,b.clean]),dirty=p=>!!p.saved&&p!==p.saved.base&&!same(p,p.saved.base),changed=()=>state.pieces.slice(0,S).filter(dirty),label=p=>p.saved?`card ${p.saved.number}`:`piece ${state.pieces.indexOf(p)-S+1}`;
  const piece=()=>state.pieces.find(p=>p.id===state.selected)||null,picture=()=>pictures.get(src);

  // ---- Layout
  const dialog=el('dialog',undefined,'imageCutter');dialog.id='imageCutter';dialog.setAttribute('aria-labelledby','imageCutterTitle');
  const title=el('h2','Make cards from image');title.id='imageCutterTitle';
  const tabs=el('div',undefined,'cutTabs'),areasTab=button('','Choose areas',()=>setMode('areas')),cleanTab=button('','Clean up',()=>setMode('clean'));tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Step');tabs.append(areasTab,cleanTab);
  const pick=el('select');pick.setAttribute('aria-label','Image on this card');images.forEach((im,i)=>pick.append(new Option(im.label,String(i))));pick.value=String(src);pick.hidden=images.length<2;pick.addEventListener('change',()=>void showSource(Number(pick.value)));
  const head=el('header',undefined,'cutHead');head.append(title,pick,tabs);
  const tools={},toolGroup=el('div',undefined,'cutGroup');
  for(const [k,label,hint] of [['rect','Rectangle','Drag to select a rectangle'],['oval','Oval','Drag to select an oval'],['loop','Loop','Draw a loop around the part you want'],['move','Move','Move areas, or drag the image']]){tools[k]=button(k,label,()=>{tool=k;refreshTools();draw();},{title:hint});toolGroup.append(tools[k]);}
  toolGroup.append(button('whole','Whole image',()=>{const c=picture();addPiece({kind:'rect',x:0,y:0,w:c.width,h:c.height});},{title:'Use the whole image as one piece'}));
  const undoB=button('undo','Undo',()=>step(past,future),{text:''}),redoB=button('redo','Redo',()=>step(future,past),{text:''}),zoomText=el('button','100%');zoomText.type='button';zoomText.title='Fit to screen';zoomText.addEventListener('click',()=>{fit();draw();});
  const viewGroup=el('div',undefined,'cutGroup cutView');const zoomB=(t,l,f)=>{const b=el('button',t);b.type='button';b.title=l;b.setAttribute('aria-label',l);b.addEventListener('click',()=>{zoom(f);draw();});return b;};viewGroup.append(undoB,redoB,zoomB('−','Zoom out',1/1.4),zoomText,zoomB('+','Zoom in',1.4));
  // Clean-up controls
  const cleanTools=el('div',undefined,'cutClean'),controls={};
  const change=(patch,key=null)=>{const p=piece();if(!p)return;const clean=typeof patch==='function'?patch(p.clean):{...p.clean,...patch};replacePiece({...p,clean},key);};
  const group=(name,...items)=>{const g=el('div',undefined,'cutGroup');g.setAttribute('role','group');g.setAttribute('aria-label',name);g.append(...items);cleanTools.append(g);return g;};
  const toggle=(key,kind,label,titleText)=>{const b=button(kind,label,()=>change(o=>['mirror','flip'].includes(key)?mirrored(o,key):{...o,[key]:!o[key]}),{title:titleText||label});controls[key]={paint:o=>b.setAttribute('aria-pressed',String(o[key]))};return b;};
  const slider=(key,label,min,max,stepBy=1,unit='')=>{const l=el('label',undefined,'cutSlider'),name=el('span',label),i=el('input'),v=el('output');i.type='range';i.min=min;i.max=max;i.step=stepBy;i.setAttribute('aria-label',label);i.addEventListener('input',()=>change({[key]:Number(i.value)},key));i.addEventListener('change',()=>{mergeKey=null;});l.append(name,i,v);controls[key]={input:i,paint:o=>{if(Number(i.value)!==o[key])i.value=o[key];v.textContent=o[key]+unit;}};return l;};
  group('Turn',button('left','Turn left',()=>change(o=>turned(o,-1)),{text:''}),button('right','Turn right',()=>change(o=>turned(o,1)),{text:''}),slider('straighten','Straighten',-45,45,.5,'°'),toggle('mirror','mirror','Mirror','Mirror left and right. Only for mirrored photos: it can change which way a sitelen pona sign points.'),toggle('flip','flip','Flip','Flip top and bottom'));
  const strength=slider('strength','Line strength',-100,100);
  group('Colour',toggle('swap','swap','Swap light and dark'),toggle('mono','','Black and white'),strength,slider('brightness','Brightness',-100,100),slider('contrast','Contrast',-100,100),toggle('even','','Even out shadows','Makes an unevenly lit photo background even'));
  const eraseB=button('erase','Eraser',()=>{erasing=!erasing;refreshTools();draw();},{title:'Paint over marks with the background colour'}),size=el('label',undefined,'cutSlider'),sizeI=el('input');sizeI.type='range';sizeI.min=1;sizeI.max=25;sizeI.value=eraser;sizeI.setAttribute('aria-label','Eraser size');sizeI.addEventListener('input',()=>{eraser=Number(sizeI.value);draw();});size.append(el('span','Eraser size'),sizeI);
  group('Clean',slider('specks','Remove specks',0,100),eraseB,size,slider('margin','Margin',0,40,1,'%'));
  const sameB=button('','Same colours for all',()=>{const from=piece()?.clean;if(!from)return;const {swap,mono,strength,brightness,contrast,even,specks,margin}=from;commit({...state,pieces:state.pieces.map(p=>p.saved?p:({...p,clean:{...p.clean,swap,mono,strength,brightness,contrast,even,specks,margin}}))});say('All new pieces now use these colour, speck and margin settings. Saved cards were not changed.');},{title:'Copy the colour, speck and margin settings to every new piece'});
  const compareB=button('','Hold to compare',()=>{},{title:'Shows the piece without clean-up while held'});let comparing=false;const compare=v=>{if(comparing!==v){comparing=v;draw();}};compareB.addEventListener('pointerdown',()=>compare(true));for(const t of ['pointerup','pointerleave','pointercancel','blur'])compareB.addEventListener(t,()=>compare(false));compareB.addEventListener('keydown',e=>{if([' ','Enter'].includes(e.key))compare(true);});compareB.addEventListener('keyup',()=>compare(false));
  group('Piece',compareB,sameB,button('','Reset piece',()=>change({...CLEAN}),{title:'Undo all clean-up on this piece'}));
  const bar=el('div',undefined,'cutBar'),areaTools=el('div',undefined,'cutAreas');areaTools.append(toolGroup);bar.append(areaTools,cleanTools,viewGroup);
  const stage=el('div',undefined,'cutStage'),view=el('canvas');view.tabIndex=0;stage.append(view);const ctx=view.getContext('2d');
  const side=el('section',undefined,'cutList'),sideTitle=el('h3','New cards'),list=el('ol'),savedTitle=el('h3','Already cards'),savedList=el('ol'),empty=el('p','Drag on the image to select a part of it. Each part becomes a new card, in this order.','hint');side.setAttribute('aria-label','Pieces of this image');side.append(sideTitle,empty,list,savedTitle,savedList);savedTitle.hidden=savedList.hidden=!S;
  const main=el('div',undefined,'cutMain');main.append(stage,side);
  const foot=el('footer',undefined,'cutFoot'),status=el('p','','hint'),cancelB=button('','Close',()=>requestClose()),saveB=button('','Save cards',()=>void finish());status.setAttribute('role','status');status.setAttribute('aria-live','polite');saveB.className='primary';foot.append(status,cancelB,saveB);
  dialog.append(head,bar,main,foot);
  const say=t=>{status.textContent=t;};

  // ---- State. Pieces are replaced, never changed in place, so undo is exact.
  function commit(next,key=null){if(saving)return;if(!key||key!==mergeKey){past.push(state);if(past.length>300)past.shift();}mergeKey=key;future.length=0;const listChanged=next.pieces.length!==state.pieces.length||next.pieces.some((p,i)=>p.id!==state.pieces[i].id)||next.selected!==state.selected;state=next;if(listChanged)paintList();else paintThumbs();refreshTools();draw();}
  function step(from,to){if(saving||!from.length||gesture)return;to.push(state);state=from.pop();mergeKey=null;const p=piece();if(!p&&mode==='clean')mode='areas';if(p&&p.src!==src){src=p.src;pick.value=String(src);}views.clean=null;paintList();refreshTools();draw();}
  const replacePiece=(p,key)=>commit({...state,pieces:state.pieces.map(q=>q.id===p.id?p:q)},key);
  function addPiece(shape){if(fresh().length>=PIECE_LIMITS.pieces){say(`At most ${PIECE_LIMITS.pieces} pieces at a time. Save these first.`);return;}const p={id:++serial,src,shape,clean:CLEAN,answer:''};commit({pieces:[...state.pieces,p],selected:p.id});say(`Piece ${fresh().length} added.`);list.lastElementChild?.scrollIntoView({block:'nearest',inline:'nearest'});}
  function select(id){if(id===state.selected)return;state={...state,selected:id};mergeKey=null;views.clean=null;erasing=false;paintSelection();refreshTools();draw();}
  function remove(id){if(state.pieces.find(p=>p.id===id)?.saved){say('This is a saved card. To remove it, delete the card in the card list.');return;}const at=state.pieces.findIndex(p=>p.id===id),pieces=state.pieces.filter(p=>p.id!==id);if(at<0)return;commit({pieces,selected:state.selected===id?null:state.selected});if(!piece()&&mode==='clean')void setMode('areas');say('Piece removed. Undo brings it back.');}
  function reorder(id,to){const from=state.pieces.findIndex(p=>p.id===id),pieces=[...state.pieces];to+=S;if(from<S||to<S||to>=pieces.length||to===from)return;const [p]=pieces.splice(from,1);pieces.splice(to,0,p);commit({pieces,selected:id});say(`Moved to position ${to-S+1}.`);}
  async function showSource(i){if(saving)return;if(!pictures.has(i))try{say('Opening image…');pictures.set(i,await openPicture(images[i].blob));say('');}catch(e){pick.value=String(src);say(e.message);return;}if(!dialog.open)return;src=i;pick.value=String(i);if(piece()&&piece().src!==i)select(null);if(mode==='clean')setMode('areas');draw();}
  async function choose(id,next){const p=state.pieces.find(q=>q.id===id);if(!p||saving)return;if(p.src!==src){await showSource(p.src);if(src!==p.src)return;}select(id);if(next)setMode(next);draw();}
  async function setMode(m){if(m==='clean'&&!piece()){if(!state.pieces.length){say('Select a part of the image first.');return;}select(state.pieces.findLast(p=>p.src===src)?.id??state.pieces.at(-1).id);}if(piece()&&piece().src!==src){const want=piece().src;await showSource(want);if(src!==want||!piece())return;}mode=m;say('');erasing=false;views.clean=null;gesture=null;refreshTools();draw();const p=piece();if(m==='clean'&&p?.saved&&!p.saved.exact&&!dirty(p))say(`The clean-up settings of card ${p.saved.number} were not stored, so changes start from the uncleaned area. The card stays as it is until you change something and save.`);}

  // ---- List of new cards
  const preview=(p,max)=>{let c=rendered.get(p);if(!c||c.max<max){const canvas=renderPiece(pictures.get(p.src),p,max);c={max,canvas};rendered.set(p,c);}return c.canvas;};
  const allRows=()=>[...list.children,...savedList.children];
  function paintThumb(host,p){if(p.saved&&!dirty(p)){const i=el('img');i.src=p.saved.url;i.alt='';host.replaceChildren(i);host.piece=p;return;}let c;try{c=preview(p,200);}catch(e){say(e.message);return;}const k=Math.min(1,120/Math.max(c.width,c.height)),t=el('canvas');t.width=Math.max(1,Math.round(c.width*k));t.height=Math.max(1,Math.round(c.height*k));const x=t.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(c,0,0,t.width,t.height);host.replaceChildren(t);host.piece=p;}
  let thumbTimer=0;function paintThumbs(){clearTimeout(thumbTimer);thumbTimer=setTimeout(()=>{for(const row of allRows()){const p=state.pieces.find(q=>q.id===Number(row.dataset.id)),host=row.querySelector('.cutThumb');if(p&&host.piece!==p){paintThumb(host,p);if(p.saved)row.paintState(p);}}},60);}
  function paintSelection(){for(const row of allRows()){const on=Number(row.dataset.id)===state.selected;row.toggleAttribute('data-selected',on);if(on)row.scrollIntoView({block:'nearest',inline:'nearest'});}}
  function paintList(){
    const focus=document.activeElement?.closest?.('.cutList li')?[document.activeElement.closest('li').dataset.id,document.activeElement.dataset.act]:null;
    const news=fresh(),rows=news.map((p,i)=>{
      const li=el('li');li.dataset.id=p.id;const n=i+1,act=(name,b)=>{b.dataset.act=name;return b;};
      const grip=act('grip',button('grip',`Drag piece ${n} to another position`,()=>{},{text:''}));grip.className='cutGrip';wireDrag(grip,li,p.id);
      const thumb=act('thumb',button('',`Select piece ${n}`,()=>void choose(p.id),{text:''}));thumb.classList.add('cutThumb');paintThumb(thumb,p);
      const answer=act('answer',el('input'));answer.type='text';answer.maxLength=4000;answer.placeholder='Toki Pona answer (optional)';answer.setAttribute('aria-label',`Toki Pona answer for piece ${n}`);answer.autocapitalize='off';answer.spellcheck=false;answer.value=p.answer;answer.addEventListener('focus',()=>{if(state.selected!==p.id)void choose(p.id);});answer.addEventListener('input',()=>{const q=state.pieces.find(x=>x.id===p.id),next={...q,answer:answer.value},c=rendered.get(q);if(c)rendered.set(next,c);const host=li.querySelector('.cutThumb');replacePiece(next,'answer'+p.id);host.piece=next;});
      const up=act('up',button('up',`Move piece ${n} up`,()=>reorder(p.id,i-1),{text:''})),down=act('down',button('down',`Move piece ${n} down`,()=>reorder(p.id,i+1),{text:''}));up.disabled=!i;down.disabled=n===news.length;
      const row=el('div',undefined,'cutRowTools');row.append(act('clean',button('clean',`Clean up piece ${n}`,()=>void choose(p.id,'clean'),{text:'Clean up'})),up,down,act('copy',button('copy',`Copy piece ${n}`,()=>{if(news.length>=PIECE_LIMITS.pieces)return;const q=state.pieces.find(x=>x.id===p.id),c={...q,id:++serial},pieces=[...state.pieces];pieces.splice(S+i+1,0,c);commit({pieces,selected:c.id});},{text:''})),act('remove',button('remove',`Remove piece ${n}`,()=>remove(p.id),{text:''})));
      li.append(grip,el('strong',String(n)),thumb,answer,row);return li;
    });
    list.replaceChildren(...rows);empty.hidden=rows.length>0;savedList.replaceChildren(...state.pieces.slice(0,S).map(savedRow));empty.textContent='Drag on the image to select a part of it. Each part becomes a new card, in this order.'+(S?' Dashed outlines show parts that are already cards; select one to change it.':'');paintSelection();
    if(focus){const row=allRows().find(r=>r.dataset.id===focus[0]);let t=row?.querySelector(`[data-act=${focus[1]}]`);if(t?.disabled)t=row.querySelector(focus[1]==='up'?'[data-act=down]':'[data-act=up]');(t||view).focus({preventScroll:true});}
  }
  function savedRow(p){
    const {number,answer,cardId,base}=p.saved,li=el('li');li.dataset.id=p.id;const act=(name,b)=>{b.dataset.act=name;return b;},now=()=>state.pieces.find(q=>q.id===p.id);
    const thumb=act('thumb',button('',`Select card ${number}`,()=>void choose(p.id),{text:''}));thumb.classList.add('cutThumb');paintThumb(thumb,p);const words=el('p',answer,'cutAnswer');words.hidden=!answer;
    const row=el('div',undefined,'cutRowTools'),back=act('back',button('undo',`Put card ${number} back as saved`,()=>{const q=now();if(q&&q!==base)commit({pieces:state.pieces.map(x=>x===q?base:x),selected:p.id});},{text:''})),mark=el('span','changed','cutChanged');
    row.append(act('clean',button('clean',`Clean up card ${number}`,()=>void choose(p.id,'clean'),{text:'Clean up'})),mark,back,act('copy',button('copy',`New piece from card ${number}`,()=>{if(fresh().length>=PIECE_LIMITS.pieces)return;const {saved:_,...q}=now(),c={...q,id:++serial,answer:''};commit({pieces:[...state.pieces,c],selected:c.id});say(`Piece ${fresh().length} added, a copy of card ${number}.`);},{text:''})));
    if(canOpen)row.append(act('open',button('',`Open card ${number}`,()=>requestClose({open:cardId}),{text:'Open card'})));
    li.paintState=q=>{mark.hidden=back.hidden=!dirty(q);};li.paintState(p);li.append(el('strong',`Card ${number}`),thumb,words,row);return li;
  }
  // Pointer events, so dragging also works on touch screens.
  function wireDrag(grip,li,id){
    let target=null;const clear=()=>{for(const r of list.children)r.classList.remove('dropBefore','dropAfter');};
    const locate=e=>{clear();const rows=[...list.children],flat=getComputedStyle(list).flexDirection==='row';let at=rows.length;for(let i=0;i<rows.length;i++){const r=rows[i].getBoundingClientRect();if(flat?e.clientX<r.left+r.width/2:e.clientY<r.top+r.height/2){at=i;break;}}const from=rows.indexOf(li);target=at>from?at-1:at;if(target!==from)(at<rows.length?rows[at]:rows.at(-1)).classList.add(at<rows.length?'dropBefore':'dropAfter');
      const b=side.getBoundingClientRect();if(flat)side.scrollLeft+=e.clientX>b.right-40?12:e.clientX<b.left+40?-12:0;else side.scrollTop+=e.clientY>b.bottom-40?12:e.clientY<b.top+40?-12:0;};
    grip.addEventListener('pointerdown',e=>{if(e.button||saving)return;e.preventDefault();grip.setPointerCapture(e.pointerId);li.classList.add('dragging');target=null;});
    grip.addEventListener('pointermove',e=>{if(grip.hasPointerCapture(e.pointerId))locate(e);});
    const end=ok=>()=>{if(!li.classList.contains('dragging'))return;li.classList.remove('dragging');clear();const to=target;target=null;if(ok&&to!==null)reorder(id,to);};
    grip.addEventListener('pointerup',end(true));grip.addEventListener('pointercancel',end(false));
  }
  function refreshTools(){
    const p=piece();dialog.dataset.mode=mode;areasTab.setAttribute('aria-pressed',String(mode==='areas'));cleanTab.setAttribute('aria-pressed',String(mode==='clean'));cleanTab.lastChild.textContent=p?`Clean up ${label(p)}`:'Clean up';cleanTab.disabled=!state.pieces.length;
    areaTools.hidden=mode!=='areas';cleanTools.hidden=mode!=='clean';for(const [k,b] of Object.entries(tools))b.setAttribute('aria-pressed',String(k===tool));eraseB.setAttribute('aria-pressed',String(erasing));size.hidden=!erasing;
    if(p){for(const c of Object.values(controls))c.paint(p.clean);strength.hidden=!p.clean.mono;}
    undoB.disabled=!past.length||saving;redoB.disabled=!future.length||saving;const n=fresh().length,k=changed().length;sameB.disabled=!p||n<(p.saved?1:2);sideTitle.textContent=n?`New cards (${n})`:'New cards';savedTitle.textContent=`Already cards (${S})`;saveB.lastChild.textContent=n&&k?`Save ${n} new, ${k} changed`:k?`Save ${k} change${k===1?'':'s'}`:n?`Save ${n} card${n===1?'':'s'}`:'Save cards';saveB.disabled=!n&&!k||saving;cancelB.disabled=saving;
    view.setAttribute('aria-label',mode==='areas'?'Image. Drag to select a part. Arrow keys move the selected part, with Alt they change its size, Delete removes it.':'Selected piece as it will appear on the new card');
  }

  // ---- Drawing the stage
  const content=()=>{if(mode==='areas')return picture();const p=piece();return comparing?preview({...p,clean:CLEAN},900):preview(p,900);};
  const currentView=()=>{const c=content(),v=mode==='areas'?views.areas.get(src):views.clean;if(v&&(mode==='areas'||v.w===c.width&&v.h===c.height))return v;return fit();};
  function fit(){const c=content(),W=stage.clientWidth,H=stage.clientHeight,pad=mode==='areas'?26:18,k=Math.min((W-2*pad)/c.width,(H-2*pad)/c.height,mode==='areas'?4:8),scale=Math.max(k,.01),v={scale,min:scale,x:(W-c.width*scale)/2,y:(H-c.height*scale)/2,w:c.width,h:c.height};if(mode==='areas')views.areas.set(src,v);else views.clean=v;return v;}
  function zoom(f,cx=stage.clientWidth/2,cy=stage.clientHeight/2){const v=currentView(),s=Math.min(24,Math.max(v.min*.5,v.scale*f)),k=s/v.scale;v.x=cx-(cx-v.x)*k;v.y=cy-(cy-v.y)*k;v.scale=s;keepVisible(v);}
  function keepVisible(v){const m=60,W=stage.clientWidth,H=stage.clientHeight;v.x=Math.min(W-m,Math.max(m-v.w*v.scale,v.x));v.y=Math.min(H-m,Math.max(m-v.h*v.scale,v.y));}
  function draw(){if(drawQueued)return;drawQueued=true;requestAnimationFrame(()=>{drawQueued=false;if(dialog.open)try{paint();}catch(e){say(e.message);}});}
  const gripPoints=(s,v)=>{const l=v.x+s.x*v.scale,t=v.y+s.y*v.scale,r=l+s.w*v.scale,b=t+s.h*v.scale,x=(l+r)/2,y=(t+b)/2;return {nw:[l,t],n:[x,t],ne:[r,t],e:[r,y],se:[r,b],s:[x,b],sw:[l,b],w:[l,y],move:[x,t>34?t-24:b+24]};};
  function paint(){
    const W=stage.clientWidth,H=stage.clientHeight,d=window.devicePixelRatio||1;if(!W||!H)return;if(view.width!==Math.round(W*d)||view.height!==Math.round(H*d)){view.width=Math.round(W*d);view.height=Math.round(H*d);}
    if(mode==='clean'&&!piece())mode='areas';const c=content(),v=currentView();zoomText.textContent=Math.round(v.scale*(mode==='areas'?1:c.frame.w/piece().shape.w)*100)+'%';
    ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,W,H);ctx.imageSmoothingEnabled=v.scale<3;ctx.imageSmoothingQuality='high';ctx.shadowColor='rgba(0,0,0,.35)';ctx.shadowBlur=8;ctx.fillStyle='#fff';ctx.fillRect(v.x,v.y,v.w*v.scale,v.h*v.scale);ctx.shadowBlur=0;ctx.drawImage(c,v.x,v.y,v.w*v.scale,v.h*v.scale);
    if(mode==='clean'){
      if(gesture?.kind==='erase'){ctx.strokeStyle=ctx.fillStyle=c.fill;ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=2*gesture.radius;ctx.beginPath();gesture.screen.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b));if(gesture.screen.length===1)ctx.lineTo(gesture.screen[0][0]+.01,gesture.screen[0][1]);ctx.stroke();}
      if(erasing&&ghost){ctx.lineWidth=1.5;ctx.strokeStyle='#1d4ed8';ctx.beginPath();ctx.arc(ghost[0],ghost[1],eraserRadius(),0,Math.PI*2);ctx.stroke();}return;
    }
    const outline=(s,colour,width,dash=[])=>{tracePath(ctx,s,v.x+s.x*v.scale,v.y+s.y*v.scale,s.w*v.scale,s.h*v.scale);ctx.setLineDash([]);ctx.lineWidth=width+2;ctx.strokeStyle='rgba(255,255,255,.85)';ctx.stroke();ctx.setLineDash(dash);ctx.lineWidth=width;ctx.strokeStyle=colour;ctx.stroke();ctx.setLineDash([]);};
    state.pieces.forEach((p,i)=>{if(p.src!==src)return;const on=p.id===state.selected,s=on&&gesture?.shape&&gesture.kind!=='draw'?gesture.shape:p.shape;const colour=on?'#1d4ed8':p.saved?(dirty(p)?'#a2340f':'#4d6b57'):'#8a5a12',name=p.saved?`Card ${p.saved.number}`:String(i-S+1);outline(s,colour,on?2.5:p.saved?1.4:1.8,p.saved&&!on&&!dirty(p)?[4,4]:[]);const l=v.x+s.x*v.scale,t=v.y+s.y*v.scale;ctx.font='bold 13px system-ui,sans-serif';const tw=ctx.measureText(name).width+10;ctx.fillStyle=colour;ctx.fillRect(l,t,tw,19);ctx.fillStyle='#fff';ctx.textBaseline='middle';ctx.fillText(name,l+5,t+10);});
    if(gesture?.kind==='draw'){if(gesture.loop){ctx.beginPath();gesture.loop.forEach(([a,b],i)=>i?ctx.lineTo(v.x+a*v.scale,v.y+b*v.scale):ctx.moveTo(v.x+a*v.scale,v.y+b*v.scale));ctx.lineWidth=4.5;ctx.strokeStyle='rgba(255,255,255,.85)';ctx.stroke();ctx.lineWidth=2.5;ctx.strokeStyle='#1d4ed8';ctx.stroke();}else if(gesture.shape)outline(gesture.shape,'#1d4ed8',2.5);return;}
    const p=piece();if(p&&p.src===src&&!gesture){const g=gripPoints(p.shape,v);ctx.lineWidth=1.5;for(const k of GRIPS){ctx.fillStyle='#fff';ctx.strokeStyle='#1d4ed8';ctx.beginPath();ctx.rect(g[k][0]-5,g[k][1]-5,10,10);ctx.fill();ctx.stroke();}const [x,y]=g.move;ctx.fillStyle='#1d4ed8';ctx.beginPath();ctx.arc(x,y,12,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#fff';ctx.beginPath();ctx.moveTo(x-7,y);ctx.lineTo(x+7,y);ctx.moveTo(x,y-7);ctx.lineTo(x,y+7);ctx.stroke();}
  }

  // ---- Pointer, wheel and keyboard
  const at=e=>{const r=view.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];},toImage=([x,y])=>{const v=currentView();return [(x-v.x)/v.scale,(y-v.y)/v.scale];};
  const eraserRadius=()=>{const c=content(),v=currentView();return eraser/200*Math.max(c.frame.w,c.frame.h)*v.scale;};
  function gripAt(pt,touch){const p=piece();if(!p||p.src!==src)return null;const g=gripPoints(p.shape,currentView()),r=touch?20:9,near=(k,d)=>Math.hypot(pt[0]-g[k][0],pt[1]-g[k][1])<=d;if(near('move',touch?22:13))return 'move';let best=null,bd=r;for(const k of ['nw','ne','se','sw','n','e','s','w']){const q=Math.hypot(pt[0]-g[k][0],pt[1]-g[k][1]);if(q<bd-.01){bd=q;best=k;}}return best;}
  const hit=([x,y])=>state.pieces.filter(p=>p.src===src&&insideShape(p.shape,x,y)).sort((a,b)=>a.shape.w*a.shape.h-b.shape.w*b.shape.h)[0]||null;
  view.addEventListener('pointerdown',e=>{
    if(saving)return;e.preventDefault();view.focus({preventScroll:true});const pt=at(e);try{view.setPointerCapture(e.pointerId);}catch{}pointers.set(e.pointerId,pt);
    if(pointers.size===2){const [a,b]=[...pointers.values()];gesture={kind:'pinch',d:Math.hypot(a[0]-b[0],a[1]-b[1]),c:[(a[0]+b[0])/2,(a[1]+b[1])/2]};draw();return;}if(pointers.size>2)return;
    const im=toImage(pt),pan=()=>{gesture={kind:'pan',last:pt};},touch=e.pointerType==='touch';
    if(e.button===1){pan();return;}if(e.button!==0)return;
    if(mode==='clean'){if(!erasing){pan();return;}gesture={kind:'erase',radius:eraserRadius(),screen:[pt],points:[toPiece(content().frame,...im)]};draw();return;}
    const g=gripAt(pt,touch);
    if(g==='move'){gesture={kind:'move',from:im,start:piece().shape,shape:piece().shape};}
    else if(g)gesture={kind:'resize',grip:g,shape:piece().shape,start:piece().shape,off:(()=>{const s=piece().shape;return [g.includes('w')?im[0]-s.x:g.includes('e')?im[0]-s.x-s.w:0,g.includes('n')?im[1]-s.y:g.includes('s')?im[1]-s.y-s.h:0];})()};
    else if(tool==='move'){const p=hit(im);if(p){select(p.id);gesture={kind:'move',from:im,start:p.shape,shape:p.shape};}else{if(state.selected)select(null);pan();}}
    else gesture={kind:'draw',from:im,screen:pt,moved:false,...(tool==='loop'?{loop:[im]}:{})};
    draw();
  });
  view.addEventListener('pointermove',e=>{
    const pt=at(e);ghost=pt;if(!pointers.has(e.pointerId)){if(mode==='areas'){const g=gripAt(pt,false);view.style.cursor=g?(CURSORS[g]||'move'):tool==='move'?(hit(toImage(pt))?'move':'grab'):'crosshair';}else{view.style.cursor=erasing?'none':'grab';if(erasing)draw();}return;}
    e.preventDefault();pointers.set(e.pointerId,pt);if(!gesture)return;const {width:W,height:H}=picture();
    if(gesture.kind==='pinch'){if(pointers.size<2)return;const [a,b]=[...pointers.values()],d2=Math.hypot(a[0]-b[0],a[1]-b[1]),c=[(a[0]+b[0])/2,(a[1]+b[1])/2],v=currentView();v.x+=c[0]-gesture.c[0];v.y+=c[1]-gesture.c[1];if(gesture.d>0)zoom(d2/gesture.d,...c);gesture.d=d2;gesture.c=c;draw();return;}
    if(gesture.kind==='pan'){const v=currentView();v.x+=pt[0]-gesture.last[0];v.y+=pt[1]-gesture.last[1];gesture.last=pt;keepVisible(v);draw();return;}
    const im=toImage(pt);
    if(gesture.kind==='move')gesture.shape=moveShape(gesture.start,im[0]-gesture.from[0],im[1]-gesture.from[1],W,H);
    else if(gesture.kind==='resize')gesture.shape=resizeShape(gesture.start,gesture.grip,im[0]-gesture.off[0],im[1]-gesture.off[1],W,H);
    else if(gesture.kind==='erase'){for(const q of e.getCoalescedEvents?.().length?e.getCoalescedEvents():[e]){const s=at(q),l=gesture.screen.at(-1);if(Math.hypot(s[0]-l[0],s[1]-l[1])<2)continue;gesture.screen.push(s);gesture.points.push(toPiece(content().frame,...toImage(s)));}}
    else if(gesture.kind==='draw'){if(!gesture.moved&&Math.hypot(pt[0]-gesture.screen[0],pt[1]-gesture.screen[1])<4)return;gesture.moved=true;if(gesture.loop){for(const q of e.getCoalescedEvents?.().length?e.getCoalescedEvents():[e]){const n=toImage(at(q)),l=gesture.loop.at(-1);if(Math.hypot(n[0]-l[0],n[1]-l[1])*currentView().scale>=2)gesture.loop.push(n);}}else gesture.shape=shapeFromBox(tool,...gesture.from,...im,W,H);}
    draw();
  });
  function endGesture(e,ok){
    pointers.delete(e.pointerId);const g=gesture;if(!g){draw();return;}if(g.kind==='pinch'){if(!pointers.size)gesture=null;draw();return;}gesture=null;if(!ok){draw();return;}const p=piece();
    if(g.kind==='move'||g.kind==='resize'){if(p&&JSON.stringify([g.shape.x,g.shape.y,g.shape.w,g.shape.h])!==JSON.stringify([g.start.x,g.start.y,g.start.w,g.start.h]))replacePiece({...p,shape:g.shape});}
    else if(g.kind==='erase'){if(p.clean.strokes.length>=PIECE_LIMITS.strokes)say('Too many eraser strokes on this piece.');else{const strokes=[...p.clean.strokes,{r:eraser/200,points:simplifyLine(g.points,.0006)}];if(JSON.stringify([p.shape,strokes]).length>MAX_CUT_BYTES-4096)say('Too many eraser strokes on this piece.');else change({strokes});}}
    else if(g.kind==='draw'){const {width:W,height:H}=picture();if(!g.moved){const q=hit(g.from);select(q?.id??null);}else{const s=g.loop?shapeFromLoop(simplifyLine(g.loop,Math.max(.3,Math.min(1.5,.4/currentView().scale))),W,H):g.shape;if(s)addPiece(s);else say('That area is too small.');}}
    draw();
  }
  view.addEventListener('pointerup',e=>endGesture(e,true));view.addEventListener('pointercancel',e=>endGesture(e,false));view.addEventListener('pointerleave',()=>{ghost=null;draw();});view.addEventListener('contextmenu',e=>e.preventDefault());
  view.addEventListener('dblclick',e=>{if(mode==='areas'&&tool==='move'){const p=hit(toImage(at(e)));if(p)void choose(p.id,'clean');}});
  stage.addEventListener('wheel',e=>{e.preventDefault();if(gesture)return;const unit=e.deltaMode===1?16:1;if(e.ctrlKey||e.metaKey)zoom(Math.exp(-e.deltaY*unit*(Math.abs(e.deltaY)<20?.01:.003)),...at(e));else{const v=currentView();v.x-=(e.shiftKey?e.deltaY:e.deltaX)*unit;v.y-=(e.shiftKey?0:e.deltaY)*unit;keepVisible(v);}draw();},{passive:false});
  dialog.addEventListener('keydown',e=>{
    e.stopPropagation(); // the study page has its own shortcuts
    const typing=e.target.closest?.('input[type=text],select');if((e.ctrlKey||e.metaKey)&&!typing){const k=e.key.toLowerCase();if(k==='z'){e.preventDefault();if(e.shiftKey)step(future,past);else step(past,future);}else if(k==='y'){e.preventDefault();step(future,past);}return;}
    if(e.target!==view||saving||gesture)return;const p=piece();
    if(p&&['Delete','Backspace'].includes(e.key)){e.preventDefault();remove(p.id);return;}
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!dir||!p||mode!=='areas')return;e.preventDefault();const k=e.shiftKey?10:1,{width:W,height:H}=picture(),s=p.shape;
    const next=e.altKey?resizeShape(s,'se',s.x+s.w+dir[0]*k,s.y+s.h+dir[1]*k,W,H):moveShape(s,dir[0]*k,dir[1]*k,W,H);if(next.x!==s.x||next.y!==s.y||next.w!==s.w||next.h!==s.h)replacePiece({...p,shape:next},'keys'+p.id);
  });

  // ---- Finish
  async function finish(){
    const news=fresh(),edits=changed();if(saving||!news.length&&!edits.length)return;gesture=null;saving=true;refreshTools();main.inert=bar.inert=head.inert=true;
    try{const out=[],all=[...news,...edits];for(const [i,p] of all.entries()){if(!pictures.has(p.src))pictures.set(p.src,await openPicture(images[p.src].blob));say(`Preparing picture ${i+1} of ${all.length}…`);await new Promise(r=>setTimeout(r));const c=renderPiece(pictures.get(p.src),p);out.push({blob:await encodeGeneratedPng(c),image:p.src,shape:p.shape,clean:p.clean,answer:p.answer.trim(),...(p.saved?{cardId:p.saved.cardId,number:p.saved.number,result:p.saved.result}:{})});c.width=c.height=0;}
      say('Saving cards…');result=await save({pieces:out.slice(0,news.length),changes:out.slice(news.length)});dialog.close();}
    catch(e){say('Not saved: '+(e.message||e));}
    finally{saving=false;main.inert=bar.inert=head.inert=false;if(dialog.open)refreshTools();}
  }
  const unsaved=()=>fresh().length+changed().length;
  function requestClose(then=null){if(saving)return;const n=unsaved();if(n&&!confirm(`Close without saving ${n===1?'this piece':`these ${n} pieces`}?`))return;result=then;dialog.close();}
  dialog.addEventListener('cancel',e=>{e.preventDefault();requestClose();});
  const leaving=e=>{if(unsaved()){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',leaving);
  const done=new Promise(resolve=>dialog.addEventListener('close',()=>{open=false;observer.disconnect();clearTimeout(thumbTimer);window.removeEventListener('beforeunload',leaving);for(const c of pictures.values())c.width=c.height=0;pictures.clear();setTimeout(()=>{for(const u of urls)URL.revokeObjectURL(u);},2000);dialog.remove();if(trigger?.isConnected)trigger.focus({preventScroll:true});resolve(result);},{once:true}));
  let W0=0,H0=0;const observer=new ResizeObserver(()=>{const W=stage.clientWidth,H=stage.clientHeight;if(W===W0&&H===H0)return;W0=W;H0=H;if(gesture)gesture=null;views.areas.clear();views.clean=null;draw();});
  document.body.append(dialog);try{dialog.showModal();}catch(e){open=false;dialog.remove();window.removeEventListener('beforeunload',leaving);throw e;}
  observer.observe(stage);paintList();refreshTools();view.focus({preventScroll:true});draw();return done;
}
