import {cardPreference,isPaused,EXTRA_SCOPES,lessonKeys,practicePool,paintBookmark,openCardActions} from './anki-card-preferences.js?v=114';
import {openPersonalNotes,personalNotesOpen} from './anki-personal-notes.js?v=121';
import {appendLinkedText,deckInfoDetails,showDeckInfoDialog} from './anki-deck-info.js?v=98';
import {renderTextWithMath as renderCardText} from './anki-math-view.js?v=121';
import {richSide,renderRichSide} from './anki-card-view.js?v=121';
import {cuttableImages,cutCardImages,savedMessage} from './anki-image-cards.js?v=121';
import {isBundleInactive} from './anki-bundle-availability.js?v=96';
import {renderExternalReference,renderLocalVideo,renderLocalRaster,bindNativeAudio,stopMediaPlayback,externalImagesEnabled} from './anki-external-media.js?v=121';
/* Study tab: only builder-generated, restricted card markup and local media. */
import {validTokens} from './anki-study-data.js?v=121';
import {renderOcclusion} from './anki-occlusion-view.js?v=121';
import {typedAnswer,compareTyped} from './anki-note-types.js?v=121';
import {parseGeneratedCardHtml} from './anki-package-exporter.js?v=121';
import {listDecks,prepareBuiltDeck,saveBuiltDeck,saveImportedDecks,addStudyHistory,deckSnapshot,mediaForCard,prefetchCardMedia,recordReview,recordPracticeReview,historyForDeck,exportHistory,readCardPreference,updateCardPreference,personalNoteFilterIds} from './anki-study-storage.js?v=121';
import {discoverBundledDecks,listAvailableDecks,ensureBundledDeck} from './anki-study-bundles.js?v=121';
import {reviewCard,MODEL,DAY,MINUTE,localDay,normalizeNewOrder,moduleForCard,newProgress} from './anki-study-fsrs.js?v=5';
import {practiceCards,practicePreferences} from './anki-study-practice.js?v=1';
export {listDecks as getStudyDecks, prepareBuiltDeck as prepareStudyDeck, saveBuiltDeck as commitStudyDeck};
const $=id=>document.getElementById(id);
const grades=['Again','Hard','Good','Easy'];
let infoDeck=null;
let current=null,active=false,busy=false,epoch=0,initialized=false,bundleSync=null;
let practice=null;
const PRACTICE_KEY='tp_nln_study_practice_options';
const extraDays=new Map();
const moreFor=(id,now=Date.now())=>extraDays.get(id)===localDay(now);
const PREF_KEY='tp_nln_study_selected_deck';
const ORDER_KEY='tp_nln_study_new_order';
const WORKSPACE_KEY='tp_nln_anki_workspace_v1';
export function readWorkspace(){try{const w=JSON.parse(localStorage.getItem(WORKSPACE_KEY)||'null');return w&&['study','builder','cards'].includes(w.view)&&typeof w.id==='string'&&w.id.length<=240&&w.id?{view:w.view,id:w.id,active:w.active===true}:null;}catch{return null;}}
export function rememberWorkspace(view,id,active=false){try{localStorage.setItem(WORKSPACE_KEY,JSON.stringify(id?{view,id,active:!!active}:null));}catch{}}
function rememberStudy(){const id=$('studyDeckSelect').value;if(document.body.dataset.view==='study'&&id)rememberWorkspace('study',id,active&&!practice);}

function storedOrder(){try{return normalizeNewOrder(localStorage.getItem(ORDER_KEY));}catch{return normalizeNewOrder(null);}}
function selectedOrder(){return normalizeNewOrder($('studyNewOrder').value);}

function storedSelection(){try{return localStorage.getItem(PREF_KEY)||'';}catch{return '';}}
function rememberSelection(id){try{localStorage.setItem(PREF_KEY,id);}catch{}}
const urls=new Set();
function status(text){$('studyStatus').textContent=text;$('studyWaitingMessage').textContent=text;}
function sessionLayout(on){
  if(on)document.body.dataset.studySession='active';else delete document.body.dataset.studySession;
  $('studySessionBar').hidden=!on;$('studyWaiting').hidden=!on||!$('studyCard').hidden;
  window.scrollTo(0,0);
}
function focusWithoutScroll(node){node.focus({preventScroll:true});}

function releaseCard(){
  stopMediaPlayback();
  $('studyBookmarkedWaiting').hidden=true;$('studyBookmarkedWaiting').disabled=true;
  $('studyPracticeWaiting').hidden=true;$('studyPracticeWaiting').disabled=true;$('studyPracticeRestart').hidden=true;$('studyPracticeNav').hidden=true;delete $('studyPracticeNav').parentElement.dataset.practice;
  $('studyMoreWaiting').hidden=true;$('studyMoreWaiting').disabled=true;
  current=null;$('studyCutImage').hidden=true;$('studyTyped').hidden=true;paintBookmark($('studyBookmark'),null);$('studyCardActions').disabled=true;$('studyBookmark').disabled=true;$('studyCard').hidden=true;$('studyAnswerArea').hidden=true;$('studyReveal').hidden=false;$('studyReveal').disabled=false;$('studyRatings').hidden=true;
  $('studyRatingHelp').textContent='Recall the answer, then reveal it (Space).';
  $('studyQuestionArea').scrollTop=0;$('studyAnswerArea').scrollTop=0;
  $('studyWaiting').hidden=!active;if(active)$('studyWaitingMessage').textContent='Loading next card…';
  $('studyFront').replaceChildren();$('studyBack').replaceChildren();$('studyRatings').replaceChildren();
  for(const url of urls)URL.revokeObjectURL(url);urls.clear();
}
function stopSession(){epoch++;active=false;practice=null;releaseCard();sessionLayout(false);}
export function setView(name,{remember=true}={}){
  stopMediaPlayback();if(busy)throw Error('Finish the current review first.');if(name==='builder')throw Error('Use My decks to edit cards.');const isStudy=name==='study',isBuilder=name==='builder';document.body.dataset.view=name;
  $('studyPanel').hidden=!isStudy;$('builderPanel').hidden=!isBuilder;$('libraryPanel').hidden=name!=='library';$('libraryCardPanel').hidden=name!=='cards';$('tabBuilder').hidden=!isBuilder;
  for(const [id,selected] of [['tabStudy',isStudy],['tabBuilder',isBuilder],['tabLibrary',name==='library'||name==='cards']]){$(id).setAttribute('aria-selected',String(selected));$(id).tabIndex=selected?0:-1;}
  if(!isStudy)stopSession();if(name==='library'&&remember)rememberWorkspace(null,null);window.scrollTo(0,0);
}
export {renderSide};
export async function showLibrary(){const lib=await import('./anki-deck-library.js?v=121');await lib.showLibrary();}
export async function openLibraryImport(){if(busy)throw Error('Please finish the current operation first.');setView('study');const ui=await import('./anki-study-import-ui.js?v=121');ui.wireImportControls(renderSide);ui.openStudyImport();}
function dateText(value){return new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});}
function delayText(ms){if(ms>=DAY){const d=ms/DAY;return `${Math.round(d*10)/10} ${d===1?'day':'days'}`;}const minutes=Math.max(1,Math.round(ms/MINUTE*10)/10);return `${minutes} min`;}
function replaceOptions(select,decks,first,desired){
  const opts=[];if(first)opts.push(new Option(first,''));for(const d of decks)opts.push(new Option(`${d.bundle?"[Bundled] ":""}${d.name} (${d.cardCount??'on demand'}${d.cardCount==null?'':' cards'})`,d.id));
  select.replaceChildren(...opts);
  if(opts.some(o=>o.value===desired))select.value=desired;
}
async function refreshDecks(preferred){
  const decks=await listAvailableDecks();const select=$('studyDeckSelect'),target=$('studySaveTarget');
  replaceOptions(select,decks,'',preferred??(select.value||storedSelection()));rememberSelection(select.value);replaceOptions(target,decks.filter(d=>!d.bundle&&!d.id.startsWith('bundled:')),'Save as new study deck',preferred??target.value);
  $('studyEmpty').hidden=decks.length>0;$('studyDeckControls').hidden=!decks.length;$('studyHistoryPanel').hidden=!decks.length;
  if(!decks.length)status('No saved decks. Use Deck Builder to create one.');
  return decks;
}
function renderSide(host,html,media,data=null,urlSet=urls,allowPending=false,options={}){
  // Revalidate stored card markup before touching the DOM. Only DOM text,
  // allowlisted formatting and generated PNG/WAV Blob URLs are constructed.
  const tokens=data?validTokens(data):parseGeneratedCardHtml(html);
  // Imported Anki cards: their own formatting and styling, in a closed-off box.
  const rich=options.card?richSide(options.card,!!options.back):null;
  if(rich!==null)try{renderRichSide(host,rich,options.noteStyles?.[options.card.ankiIdentity.modelId]||'',options.card.ankiIdentity.ord,{text:(parent,text)=>renderCardText(parent,{kind:'text',text}),media:(parent,kind,filename,alt)=>appendMedia(parent,{kind,filename,alt},media,urlSet,allowPending,options)});return;}catch(e){if(/Missing or invalid local media/.test(e.message))throw e;console.warn('Simple card view used:',e.message);}
  const fragment=document.createDocumentFragment(),stack=[fragment];
  for(const token of tokens){const parent=stack.at(-1);
    if(token.kind==='text')renderCardText(parent,token);
    else if(token.kind==='open'){const node=document.createElement(token.tag);if(token.className)node.className=token.className;parent.append(node);stack.push(node);}
    else if(token.kind==='close')stack.pop();else if(token.kind==='br')parent.append(document.createElement('br'));
    else if(token.kind==='url')parent.append(renderExternalReference(token,{autoImages:!allowPending&&options.autoImages!==false}));
    else if(token.kind==='occlusion'){const blob=media.get(token.filename);if(!blob&&allowPending){const pending=document.createElement('span');pending.className='hint';pending.textContent=' [Image loading…] ';parent.append(pending);continue;}if(!(blob instanceof Blob)||!blob.type.startsWith('image/'))throw Error(`Missing or invalid local media: ${token.filename}`);const url=URL.createObjectURL(blob);urlSet.add(url);renderOcclusion(parent,url,token).dataset.localImage=token.filename;}
    else if(token.kind==='image'||token.kind==='sound')appendMedia(parent,token,media,urlSet,allowPending,options);
  }host.replaceChildren(fragment);
}
function appendMedia(parent,token,media,urlSet,allowPending,options){
      const blob=media.get(token.filename);if(!blob&&/\.mp4$/i.test(token.filename)&&options.loadVideo){parent.append(renderLocalVideo(()=>options.loadVideo(token.filename)));return;}const types=token.kind==='image'?['image/png','image/jpeg','image/webp','image/gif']:['audio/wav','audio/mpeg','audio/ogg','audio/mp4','video/mp4'];if(!blob&&allowPending){const pending=document.createElement('span');pending.className='hint';pending.textContent=token.kind==='image'?' [Image loading…] ':' [Audio loading…] ';parent.append(pending);return;}if(!(blob instanceof Blob)||!types.includes(blob.type))throw Error(`Missing or invalid local media: ${token.filename}`);
      if(blob.type==='video/mp4'){parent.append(renderLocalVideo(blob));return;}if(['image/gif','image/webp'].includes(blob.type)){const raster=renderLocalRaster(blob,token.alt||'Image',urlSet);raster.dataset.localImage=token.filename;parent.append(raster);return;}
      const node=document.createElement(token.kind==='image'?'img':'audio');if(token.kind==='image'){node.alt=token.alt||'Sitelen pona';node.dataset.localImage=token.filename;}else{node.controls=true;node.preload='none';bindNativeAudio(node);}
      const url=URL.createObjectURL(blob);urlSet.add(url);node.src=url;parent.append(node);
}
function renderHistory(snap,logs){
  const activeIds=new Set(snap.deck.cards.map(c=>c.id)),reviewed=snap.deck.cards.filter(c=>snap.progress.has(c.id)).length;
  const learned=snap.deck.cards.filter(c=>snap.progress.get(c.id)?.phase==='review').length;
  $('studyProgressSummary').textContent=`${reviewed} of ${snap.deck.cards.length} cards reviewed • ${learned} in review phase • ${[...snap.progress.keys()].filter(k=>!activeIds.has(k)).length} archived card histories.`;
  const rows=[];for(const log of logs){const tr=document.createElement('tr');for(const value of [dateText(log.at),`${log.label}${activeIds.has(log.cardId)?'':' (archived)'}`,grades[log.grade-1]||'Unknown',dateText(log.after.due),log.after.stability.toFixed(2),log.after.difficulty.toFixed(2)]){const td=document.createElement('td');td.textContent=value;tr.append(td);}rows.push(tr);}
  if(!rows.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=6;td.textContent='No reviews recorded yet.';tr.append(td);rows.push(tr);}$('studyHistoryRows').replaceChildren(...rows);
}
async function refreshStudy({present=active,update=true}={}){
  const id=$('studyDeckSelect').value,ticket=++epoch;releaseCard();
  if(infoDeck?.id!==id){infoDeck=null;$('studyDeckDescription').replaceChildren();$('studyDeckDescription').hidden=true;$('studyDeckInfo').replaceChildren();}
  if(!id){infoDeck=null;$('studyDeckDescription').replaceChildren();$('studyDeckDescription').hidden=true;$('studyDeckInfo').replaceChildren();$('studyPracticeOpen').hidden=true;$('studyPracticeOpen').disabled=true;$('studyStart').disabled=true;$('studyBookmarked').disabled=true;$('studyBookmarked').textContent='★ Practise bookmarked cards (0)';$('studyMore').hidden=true;$('studyMore').disabled=true;$('studyMoreHint').hidden=true;return;}
  if(!present&&update){status('Opening deck…');for(const key of ['studyStart','studyMore','studyMoreWaiting','studyPracticeOpen','studyPracticeWaiting','studyBookmarked','studyBookmarkedWaiting'])$(key).disabled=true;await ensureBundledDeck(id,{notify:status});if(ticket!==epoch)return;}
  const now=Date.now(),more=moreFor(id,now),order=selectedOrder();
  const [snap,logs]=await Promise.all([deckSnapshot(id,now,more,order),historyForDeck(id)]);if(ticket!==epoch)return;
  const {deck,queue}=snap;$('studyDeckMeta').textContent=`${deck.bundle?`Bundled · v${deck.bundle.version} · protected • `:''}${deck.cards.length} cards${snap.pausedCount?` · ${snap.pausedCount} paused`:''} • ${(deck.byteSize/1024/1024).toFixed(1)} MiB${deck.bundle?.lazyMedia?' definitions + cached media':''} • Updated ${dateText(deck.updatedAt)}`;
  $('studyOrderHint').textContent=order==='mixed'?(deck.cards.some(c=>moduleForCard(c))?'New cards are shuffled within each curriculum module. Unclassified cards come last.':'This deck has no module information; new cards are shuffled as one group.') :order==='random'?'All new cards are shuffled together.':'New cards follow the saved deck order.';
  const infoChanged=infoDeck?.id!==deck.id||infoDeck?.revision!==deck.revision;infoDeck=deck;
  if(infoChanged){$('studyDeckDescription').replaceChildren();appendLinkedText($('studyDeckDescription'),deck.description||'');$('studyDeckDescription').hidden=!deck.description;$('studyDeckInfo').replaceChildren(deckInfoDetails(()=>infoDeck,{includeDescription:false}));}
  for(const [node,key] of [['studyNew','new'],['studyLearning','learning'],['studyReview','review'],['studyBuried','buried']])$(node).textContent=String(queue.counts[key]);
  $('studyToday').textContent=String(queue.studied);$('studyStart').disabled=!queue.next;
  const bookmarked=practicePool(deck.cards,deck.cardPreferences,localDay(now),'bookmarked').length;
  for(const key of ['studyBookmarked','studyBookmarkedWaiting']){const b=$(key);b.textContent=`★ Practise bookmarked cards (${bookmarked})`;b.disabled=!bookmarked;}
  $('studyBookmarkedWaiting').hidden=!bookmarked||!!queue.next;
  const canPractice=deck.cards.length>0;
  $('studyPracticeOpen').hidden=!canPractice;$('studyPracticeOpen').disabled=!canPractice;
  $('studyPracticeWaiting').hidden=!canPractice||!!queue.next;$('studyPracticeWaiting').disabled=!canPractice;
  const canMore=!more&&queue.additional>0;
  for(const node of ['studyMore','studyMoreWaiting']){
    $(node).hidden=!canMore||(node==='studyMoreWaiting'&&!!queue.next);
    $(node).disabled=!canMore;
    $(node).textContent=canMore?`Study more cards (+${queue.additional})`:'Study more cards';
  }
  $('studyMoreHint').hidden=!more&&!canMore;
  $('studyMoreHint').textContent=more?'Extra cards enabled for this deck today in this page. Future reviews remain scheduled.':'Continue beyond daily limits and include related cards. All ratings count toward FSRS.';
  $('studySessionDeck').textContent=deck.name;$('studySessionDeck').title=deck.name;
  $('studySessionCounts').textContent=`New ${queue.counts.new} · Learning ${queue.counts.learning} · Due ${queue.counts.review} · Today ${queue.studied}`;
  renderHistory(snap,logs);
  if(!queue.next){status(`Scheduled reviews complete for now.${snap.pausedCount?` ${snap.pausedCount} paused cards. Use Study more / recap → Paused cards to resume them.`:''}${canMore?` ${queue.additional} more new or due cards can be studied using Study more cards.`:''}${queue.future!==null?` Next scheduled card: ${dateText(queue.future)}.`:''}${canPractice?' You can continue practising at any time.':''}`);return;}
  if(!present||!active){status('Ready. Start a study session when you are ready.');return;}
  const {card,p}=queue.next,lazy=!!deck.bundle?.lazyMedia;const media=lazy?new Map():await mediaForCard(deck.id,card,deck.revision,{deferVideo:true});if(ticket!==epoch||!active)return;
  current={editable:!deck.bundle&&!deck.projectSnapshot,deckId:deck.id,revision:deck.revision,noteStyles:deck.noteStyles,card,p,media,order,preference:cardPreference(deck.cardPreferences,card.id)};paintCurrentPreference();
  const next=queue.eligible.filter(id=>id!==card.id).slice(0,5).map(id=>deck.cards.find(c=>c.id===id)).filter(Boolean);
  if(lazy)void loadCurrentMedia(current,ticket,true,next);else renderSide($('studyFront'),card.front,media,card.frontTokens,urls,false,videoOptions(current));
  $('studyCardTitleText').textContent=card.label;$('studyWaiting').hidden=true;$('studyCard').hidden=false;$('studyReveal').hidden=false;
  $('studyQuestionArea').scrollTop=0;if(!$('studyReveal').disabled)focusWithoutScroll($('studyReveal'));prepareTyped();
  status(`${p.phase==='new'?'New card':p.phase==='review'?'Scheduled review':'Learning / relearning'} — answer before revealing.`);
}
// Show text immediately; require validated media before revealing/rating.
function videoOptions(entry,back=false){return {card:entry.card,noteStyles:entry.noteStyles,back,loadVideo:async name=>(await mediaForCard(entry.deckId,entry.card,entry.revision,{onlyName:name})).get(name)};}
async function loadCurrentMedia(entry,ticket,lazy,next=[]){
  const still=()=>ticket===epoch&&active&&current===entry;entry.loading=true;$('studyReveal').disabled=true;
  try{renderSide($('studyFront'),entry.card.front,new Map(),entry.card.frontTokens,urls,true,videoOptions(entry));const media=await mediaForCard(entry.deckId,entry.card,entry.revision,{deferVideo:true});if(!still())return;entry.media=media;stopMediaPlayback();renderSide($('studyFront'),entry.card.front,media,entry.card.frontTokens,urls,false,videoOptions(entry));entry.loading=false;$('studyReveal').disabled=false;if(document.activeElement===document.body)focusWithoutScroll($('studyReveal'));status('Card ready — answer before revealing.');if(lazy)void prefetchCardMedia(entry.deckId,next,entry.revision,still);
  }catch(e){if(!still())return;const retry=document.createElement('button');retry.type='button';retry.textContent='Retry loading media';retry.addEventListener('click',()=>void loadCurrentMedia(entry,ticket,lazy,next),{once:true});const note=document.createElement('p');note.textContent='Media unavailable: '+e.message;note.append(' ',retry);$('studyFront').append(note);status('Media unavailable. Retry or return to deck list.');}
}
// Only the sides that are visible: an unrevealed answer is never given away.
const visibleImages=()=>current?.editable&&current.media?cuttableImages(current.card,$('studyAnswerArea').hidden?['front']:['front','back'],{covered:false}).filter(i=>current.media.has(i.filename)):[];
function paintCut(){$('studyCutImage').hidden=!visibleImages().length;}
async function cutCurrent(){
  if(!current||busy||!visibleImages().length)return;const entry=current,sides=$('studyAnswerArea').hidden?['front']:['front','back'];
  const r=await cutCardImages({deckId:entry.deckId,cardId:entry.card.id,sides,covered:false,studying:true});if(!r)return;
  await refreshStudiedDeck();status(savedMessage(r));
}
function paintCurrentPreference(){paintCut();paintBookmark($('studyBookmark'),current?.preference);$('studyBookmark').disabled=!current;$('studyCardActions').disabled=!current;}
async function applyCurrentAction(action,entry){
 if(busy||current!==entry)throw Error('Card changed.');busy=true;try{const p=await updateCardPreference(entry.deckId,entry.card.id,action);entry.preference=p;paintCurrentPreference();return p;}finally{busy=false;}
}
async function advanceAfterAction(action,entry){if(action==='bookmark'||current!==entry||busy)return;busy=true;try{if(practice){const session=practice;const remove=session.scope==='paused'?!isPaused(entry.preference,localDay()):isPaused(entry.preference,localDay());if(remove)session.cards.splice(session.index,1);await presentPractice();}else await refreshStudy({present:active,update:false});}finally{busy=false;}}
async function showCurrentActions(){if(!current||busy)return;const entry=current;const p=await readCardPreference(entry.deckId,entry.card.id);if(current!==entry||busy)return;entry.preference=p;paintCurrentPreference();openCardActions({preference:p,day:localDay(),trigger:$('studyCardActions'),onAction:action=>applyCurrentAction(action,entry),onAfterAction:action=>void safe(()=>advanceAfterAction(action,entry))()});}
function syncPracticeScope(){const scope=$('studyPracticeScope').value,paused=scope==='paused';$('studyPracticeLessonRow').hidden=scope!=='lesson';$('studyPracticeSearchRow').hidden=scope!=='search';$('studyPracticeSchedule').disabled=paused;if(paused)$('studyPracticeSchedule').checked=false;}
function openPracticeOptions(){
  if(busy||!$('studyDeckSelect').value)return;
  const dialog=$('studyPracticeDialog');if(dialog.open)return;
  let raw=null;try{raw=JSON.parse(localStorage.getItem(PRACTICE_KEY)||'null');}catch{}const prefs=practicePreferences(raw&&EXTRA_SCOPES.includes(raw.scope)?{...raw,scope:'all'}:raw);
  $('studyPracticeScope').value=EXTRA_SCOPES.includes(raw?.scope)?raw.scope:prefs.scope;$('studyPracticeOrder').value=prefs.order;$('studyPracticeSchedule').checked=false;const lessons=[...new Set((infoDeck?.cards||[]).flatMap(lessonKeys))].sort((a,b)=>a.localeCompare(b));$('studyPracticeLesson').replaceChildren(new Option('Choose a lesson or tag',''),...lessons.map(l=>new Option(l,l)));if(lessons.includes(raw?.lesson))$('studyPracticeLesson').value=raw.lesson;$('studyPracticeSearch').value=typeof raw?.query==='string'?raw.query.slice(0,240):'';syncPracticeScope();
  $('studyPracticeStatus').textContent='';dialog.returnValue='';dialog.showModal();
}
async function startPractice({bookmarkedOnly=false}={}){
  if(busy)return;
  const id=$('studyDeckSelect').value;if(!id)return;
  const scope=bookmarkedOnly?'bookmarked':$('studyPracticeScope').value,base=practicePreferences({scope:EXTRA_SCOPES.includes(scope)?'all':scope,order:bookmarkedOnly?'original':$('studyPracticeOrder').value}),options={...base,scope:EXTRA_SCOPES.includes(scope)?scope:base.scope,lesson:bookmarkedOnly?'':$('studyPracticeLesson').value,query:bookmarkedOnly?'':$('studyPracticeSearch').value},schedule=!bookmarkedOnly&&scope!=='paused'&&$('studyPracticeSchedule').checked;
  if(!bookmarkedOnly)try{localStorage.setItem(PRACTICE_KEY,JSON.stringify(options));}catch{}
  const ticket=++epoch,now=Date.now();
  const [snap,logs]=await Promise.all([deckSnapshot(id,now),historyForDeck(id)]);
  if(ticket!==epoch||$('studyDeckSelect').value!==id||document.body.dataset.view!=='study')return;
  const notes=['notes','recordings','sketches'].includes(scope)?await personalNoteFilterIds(id,scope):new Set();if(ticket!==epoch)return;const pool=practicePool(snap.deck.cards,snap.deck.cardPreferences,localDay(now),scope,{notes,lesson:options.lesson,query:options.query});const cards=practiceCards({...snap,deck:{...snap.deck,cards:pool}},logs,{...options,scope:EXTRA_SCOPES.includes(scope)?'all':options.scope},now);
  if(!cards.length){if(bookmarkedOnly){if(practice)stopSession();await refreshStudy({present:active,update:false});status('No available bookmarked cards in this deck.');return;}status('No cards match that practice selection. Choose another selection.');openPracticeOptions();$('studyPracticeStatus').textContent='No cards match that selection. Choose another filter.';return;}
  practice={editable:!snap.deck.bundle&&!snap.deck.projectSnapshot,deckId:id,noteStyles:snap.deck.noteStyles,revision:snap.deck.revision,name:snap.deck.name,cards,progress:snap.progress,index:0,schedule,scope,bookmarkedOnly,lazy:!!snap.deck.bundle?.lazyMedia};
  active=true;sessionLayout(true);rememberStudy();await presentPractice();
}
async function presentPractice(){
  const session=practice;if(!session||!active)return;
  const ticket=++epoch;releaseCard();
  $('studySessionDeck').textContent=session.name;$('studySessionDeck').title=session.name;
  $('studySessionCounts').textContent=session.scope==='paused'?'Paused cards · use ⋯ to resume':session.schedule?'Practice · FSRS updates enabled':session.scope==='bookmarked'?'Bookmarked practice · schedule unchanged':'Practice · schedule unchanged';
  if(session.index>=session.cards.length){status(session.scope==='paused'?'No more paused cards in this selection. End session or restart recap.':`Practice complete — ${session.cards.length} cards. Restart recap or end the session.`);$('studyPracticeRestart').hidden=false;return;}
  const card=session.cards[session.index],preference=await readCardPreference(session.deckId,card.id);if(ticket!==epoch||practice!==session||!active)return;if(isPaused(preference,localDay())!==(session.scope==='paused')){session.cards.splice(session.index,1);return presentPractice();}const media=session.lazy?new Map():await mediaForCard(session.deckId,card,session.revision,{deferVideo:true});
  if(ticket!==epoch||practice!==session||!active)return;
  current={editable:session.editable,deckId:session.deckId,revision:session.revision,noteStyles:session.noteStyles,card,p:session.progress.get(card.id)||newProgress(),media,preference};paintCurrentPreference();
  if(session.lazy)void loadCurrentMedia(current,ticket,true,session.cards.slice(session.index+1,session.index+6));else renderSide($('studyFront'),card.front,media,card.frontTokens,urls,false,videoOptions(current));
  $('studyCardTitleText').textContent=card.label;$('studyCard').hidden=false;$('studyWaiting').hidden=true;
  $('studyPracticeNav').parentElement.dataset.practice='true';$('studyPracticeNav').hidden=false;
  $('studyPracticePrevious').disabled=session.index===0;$('studyPracticeNext').disabled=false;
  $('studyPracticePosition').textContent=`${session.index+1} of ${session.cards.length}`;
  $('studyPracticeNext').textContent=session.index===session.cards.length-1?'Finish':'Next';
  $('studyRatingHelp').textContent=session.schedule?'Reveal and rate to update FSRS, or skip with Next.':'Recall the answer, then reveal it (Space). Practice does not update FSRS.';
  focusWithoutScroll($('studyReveal'));prepareTyped();
}
// The deck was changed in another window: show the new text without losing the
// place in the session. An answer already revealed stays open if its card is the same.
export async function refreshStudiedDeck(){
  if(document.body.dataset.view!=='study'||busy)return;
  const id=current?.deckId||practice?.deckId||$('studyDeckSelect').value,latest=(await listDecks()).find(d=>d.id===id);if(!latest)return;
  const known=current?.revision||practice?.revision||infoDeck?.revision;if(latest.revision===known)return;
  const entry=current,snap=await deckSnapshot(id);if(busy||current!==entry)return;
  const cards=new Map(snap.deck.cards.map(c=>[c.id,c])),same=entry&&JSON.stringify(cards.get(entry.card.id))===JSON.stringify(entry.card);
  if(practice){const here=practice.cards[practice.index]?.id;practice.revision=snap.deck.revision;practice.cards=practice.cards.map(c=>cards.get(c.id)).filter(Boolean);const at=practice.cards.findIndex(c=>c.id===here);if(at>=0)practice.index=at;}
  if(same){entry.revision=snap.deck.revision;infoDeck=snap.deck;return;}
  if(practice)await presentPractice();else await refreshStudy({present:active,update:false});
}
async function movePractice(delta){if(!practice||!current||busy)return;practice.index=Math.max(0,Math.min(practice.cards.length,practice.index+delta));await presentPractice();}
// Typed answers: shown for note types whose question asks for one. Only the
// result is shown; the learner still chooses the rating.
function prepareTyped(){const box=$('studyTyped'),input=$('studyTypedInput'),result=$('studyTypedResult');input.value='';input.disabled=false;result.replaceChildren();result.hidden=true;box.hidden=!current||!typedAnswer(current.card.ankiIdentity);if(!box.hidden)focusWithoutScroll(input);}
function showTyped(){const typed=current&&typedAnswer(current.card.ankiIdentity);if(!typed||$('studyTyped').hidden)return;const input=$('studyTypedInput'),result=$('studyTypedResult'),given=input.value.trim(),outcome=compareTyped(typed.expected,given,typed.ignoreAccents);input.disabled=true;
  const line=(label,value)=>{const p=document.createElement('p'),b=document.createElement('strong');b.textContent=label+' ';p.append(b);renderCardText(p,{kind:'text',text:value});return p;};
  result.dataset.outcome=outcome;result.replaceChildren(...(outcome==='correct'?[line('✓ Correct:',given)]:outcome==='case'?[line('✓ Correct, apart from capitals:',given)]:outcome==='empty'?[line('No answer typed.','')]:[line('✗ You typed:',given)]),...(outcome==='correct'?[]:[line('Answer:',typed.expected)]));result.hidden=false;}
function reveal(){if(!current||current.loading||busy||$('cardActionsDialog').open||!$('studyAnswerArea').hidden)return;stopMediaPlayback();
  try{
    renderSide($('studyBack'),current.card.back,current.media,current.card.backTokens,urls,false,videoOptions(current,true));showTyped();$('studyAnswerArea').hidden=false;$('studyReveal').hidden=true;$('studyRatings').hidden=false;paintCut();
    if(practice&&!practice.schedule){$('studyRatings').hidden=true;$('studyRatingHelp').textContent='Answer revealed. Use Previous or Next to continue; no review is recorded.';focusWithoutScroll($('studyPracticeNext'));return;}
    $('studyRatingHelp').textContent='1 Again · 2 Hard · 3 Good · 4 Easy';$('studyAnswerArea').scrollTop=0;$('studyQuestionArea').scrollTop=0;
    const now=Date.now(),buttons=[];for(const [i,label] of grades.entries()){
      const next=reviewCard(current.p,i+1,now),btn=document.createElement('button');btn.type='button';btn.dataset.grade=String(i+1);btn.textContent=label;
      const small=document.createElement('small');small.textContent=delayText(next.due-now);btn.append(small);btn.addEventListener('click',()=>void rate(i+1));buttons.push(btn);
    }$('studyRatings').replaceChildren(...buttons);focusWithoutScroll(buttons[2]);
  }catch(e){status(e.message);stopSession();}
}
async function rate(grade){
  if(!current||busy||$('cardActionsDialog').open||$('studyAnswerArea').hidden)return;const card=current;busy=true;
  for(const b of $('studyRatings').querySelectorAll('button'))b.disabled=true;
  let recorded=false;
  try{
    const now=Date.now();
    if(practice){const session=practice;if(!session.schedule)return;const after=await recordPracticeReview(card.deckId,card.revision,card.card.id,card.p.reps,grade,now);recorded=true;session.progress.set(card.card.id,after);session.index++;await presentPractice();return;}
    await recordReview(card.deckId,card.revision,card.card.id,card.p.reps,grade,now,moreFor(card.deckId,now),card.order);recorded=true;
    if(document.body.dataset.view==='study'&&$('studyDeckSelect').value===card.deckId)await refreshStudy({present:active});
  }catch(e){stopSession();status(`${recorded?'Review saved, but refreshing failed':'Review not recorded'}: ${e.message}`);}
  finally{busy=false;}
}
function safe(fn){return async(...args)=>{try{await fn(...args);}catch(e){stopSession();status(`Study: ${e.message}`);if(document.body.dataset.view!=='study')$('libraryStatus').textContent=e.message;}};}
export async function showStudyDeck(id,summary=null,resume=false){
  stopSession();await ensureBundledDeck(id,{notify:m=>{$('libraryStatus').textContent=m;status(m);}});const decks=await refreshDecks(id);if(!decks.some(d=>d.id===id))throw Error('This deck is no longer available.');setView('study');active=!!resume;sessionLayout(active);rememberStudy();await refreshStudy({present:active});
  if(summary)status(`Saved ${summary.count} cards: ${summary.retained} retained, ${summary.restored} restored, ${summary.newCards} new, ${summary.archived} archived. Ready to study.`);
  try{if(navigator.storage?.persisted&&!(await navigator.storage.persisted()))await navigator.storage.persist?.();}catch{} // best effort only
}
async function refreshBundles(){
  if(bundleSync)return bundleSync;
  $('studyBundleStatus').textContent='Checking available bundled decks…';
  bundleSync=(async()=>{try{const m=await discoverBundledDecks();$('studyBundleStatus').textContent=`${m.decks.filter(d=>d.active!==false).length} bundled decks available on demand.`;}catch(e){$('studyBundleStatus').textContent=`Bundled decks could not be checked: ${e.message}. Saved decks remain available.`;}finally{bundleSync=null;}})();return bundleSync;
}
async function refreshBundleDashboard(){if(busy||active)return;const previous=$('studyDeckSelect').value;await refreshBundles();if(isBundleInactive(previous)){await showLibrary();$('libraryStatus').textContent='This bundled deck is currently unavailable.';return;}await refreshDecks();if(document.body.dataset.view==='study'&&$('studyDeckSelect').value)await refreshStudy({present:false});}
async function downloadHistory(){
  const id=$('studyDeckSelect').value;if(!id)return;const data=await exportHistory(id),blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download='nanpa-study-review-history.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export async function initStudy(){
  if(initialized||!$('studyPanel'))return;initialized=true;
  $('studyNewOrder').value=storedOrder();
  $('studyImportOpen')?.addEventListener('click',safe(async()=>{if(busy||active)return;const ui=await import('./anki-study-import-ui.js?v=121');ui.wireImportControls(renderSide);ui.openStudyImport();}));
  $('studyImportFile')?.addEventListener('change',safe(async e=>{const file=e.target.files?.[0];e.target.value='';if(!file||busy||active)return;const ui=await import('./anki-study-import-ui.js?v=121');ui.wireImportControls(renderSide);await ui.beginStudyImport(file,async (prepared,target)=>{const saved=Array.isArray(prepared)?await saveImportedDecks(prepared):prepared.historyOnly&&target?await addStudyHistory(prepared,target):await saveBuiltDeck(prepared,target,{retainLogicalIdentity:false});const lib=await import('./anki-deck-library.js?v=121');await lib.importCompleted(saved);},(await listDecks()).filter(d=>!d.editableProject));}));
  $('studyNewOrder').addEventListener('change',safe(async()=>{if(busy)return;try{localStorage.setItem(ORDER_KEY,selectedOrder());}catch{}stopSession();rememberStudy();await refreshStudy({present:false});}));
  $('tabStudy').addEventListener('click',safe(async()=>{if(busy)return;const lib=await import('./anki-deck-library.js?v=121');await lib.leaveWorkspace();setView('study');await refreshDecks();rememberStudy();if(!practice)await refreshStudy({present:active});}));
  for(const id of ['tabStudy','tabLibrary'])$(id).addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const other=e.key==='Home'?'tabLibrary':e.key==='End'?'tabStudy':id==='tabStudy'?'tabLibrary':'tabStudy';$(other).click();$(other).focus();}});
  $('studyGoBuilder').addEventListener('click',safe(showLibrary));$('studySessionLibrary').addEventListener('click',safe(showLibrary));
  $('studyDeckSelect').addEventListener('change',safe(async()=>{rememberSelection($('studyDeckSelect').value);stopSession();rememberStudy();await refreshStudy({present:false});}));
  $('studyRefresh').addEventListener('click',safe(refreshBundleDashboard));
  $('studyRetryBundles').addEventListener('click',safe(refreshBundleDashboard));
  $('studyStart').addEventListener('click',safe(async()=>{if(busy)return;active=true;sessionLayout(true);rememberStudy();await refreshStudy({present:true});}));
  const studyMore=safe(async()=>{if(busy)return;const id=$('studyDeckSelect').value;if(!id)return;extraDays.set(id,localDay());active=true;sessionLayout(true);rememberStudy();await refreshStudy({present:true});});
  $('studyMore').addEventListener('click',studyMore);$('studyMoreWaiting').addEventListener('click',studyMore);
  $('studyPracticeScope').addEventListener('change',syncPracticeScope);$('studyPracticeOpen').addEventListener('click',openPracticeOptions);$('studyPracticeWaiting').addEventListener('click',openPracticeOptions);
  const bookmarkedPractice=safe(()=>startPractice({bookmarkedOnly:true}));$('studyBookmarked').addEventListener('click',bookmarkedPractice);$('studyBookmarkedWaiting').addEventListener('click',bookmarkedPractice);
  $('studyPracticeDialog').addEventListener('close',safe(async()=>{if($('studyPracticeDialog').returnValue==='start')await startPractice();}));
  $('studyPracticePrevious').addEventListener('click',safe(()=>movePractice(-1)));$('studyPracticeNext').addEventListener('click',safe(()=>movePractice(1)));
  $('studyPracticeRestart').addEventListener('click',safe(async()=>{if(!practice||busy)return;if(practice.bookmarkedOnly)await startPractice({bookmarkedOnly:true});else openPracticeOptions();}));
  $('studyStop').addEventListener('click',safe(async()=>{if(busy)return;stopSession();rememberStudy();await refreshStudy({present:false});focusWithoutScroll($('studyStart').disabled?$('studyDeckSelect'):$('studyStart'));}));
  $('studySessionInfoButton').addEventListener('click',()=>{if(infoDeck?.id===$('studyDeckSelect').value&&!isBundleInactive(infoDeck.id))showDeckInfoDialog(infoDeck);});
  $('studyBookmark').addEventListener('click',safe(async()=>{if(current&&!busy)await applyCurrentAction('bookmark',current);}));$('studyCardActions').addEventListener('click',safe(showCurrentActions));
  $('studyCutImage').addEventListener('click',()=>void cutCurrent().catch(e=>status(e.message)));
  $('studyPersonalNotes').addEventListener('click',()=>{if(current&&!busy)void openPersonalNotes({deckId:current.deckId,cardId:current.card.id,renderSide,trigger:$('studyPersonalNotes')});});
  $('studyTypedInput').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&!e.repeat){e.preventDefault();reveal();}});
  $('studyReveal').addEventListener('click',reveal);$('studyExportHistory').addEventListener('click',safe(downloadHistory));
  // Keyboard shortcuts are scoped to active review, never the builder or audio controls.
  document.addEventListener('keydown',e=>{
    if(!active||!current||busy||personalNotesOpen()||$('cardActionsDialog').open||$('studyPracticeDialog').open||$('deckInfoDialog').open||document.body.dataset.view!=='study'||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return;
    if(e.target?.closest?.('input,textarea,select,audio,video,[contenteditable=true],a'))return;
    if(e.code==='Space'&&$('studyAnswerArea').hidden){
      if(e.target?.closest?.('button')&&e.target!==$('studyReveal'))return;
      e.preventDefault();reveal();
    }else if((!practice||practice.schedule)&&!($('studyAnswerArea').hidden)&&/^[1-4]$/.test(e.key)){
      e.preventDefault();void rate(Number(e.key));
    }
  });
  // The due queue advances only with time, never by prematurely displaying a future card.
  setInterval(()=>{if(document.body.dataset.view==='study'&&!document.hidden&&!current&&!practice&&!$('studyPracticeDialog').open&&!$('cardActionsDialog').open&&!$('deckInfoDialog').open&&!busy&&$('studyDeckSelect').value)void safe(()=>refreshStudy({present:active,update:false}))();},30000);
  const previousWorkspace=readWorkspace();setView('library',{remember:false});const lib=await import('./anki-deck-library.js?v=121');const discovery=refreshBundles();const libraryReady=lib.initLibrary(null);void discovery.then(async()=>{await lib.refreshAvailableDecks();if(document.body.dataset.view==='library'||document.body.dataset.view==='study'&&!active)await refreshDecks();}).catch(e=>status(e.message));await libraryReady;const requested=new URLSearchParams(location.search);if(requested.has('deckId')){try{await lib.openRequestedReaderDeck(requested.get('deckId'),requested.get('cardId'));const url=new URL(location.href);url.searchParams.delete('deckId');url.searchParams.delete('cardId');history.replaceState(history.state,'',url.href);}catch(e){status(e.message);$('libraryStatus').textContent=e.message;}return;}if(previousWorkspace){if(previousWorkspace.id.startsWith('bundled:')){await discovery;await lib.refreshAvailableDecks();}if(document.body.dataset.view==='library')await lib.resumeLibraryWorkspace(previousWorkspace);}
}
if(typeof document!=='undefined'&&$('studyPanel'))void initStudy().catch(e=>status(`Cannot open local study storage: ${e.message}. The Deck Builder remains available.`));
