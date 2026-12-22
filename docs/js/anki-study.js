/* Study tab: only builder-generated, restricted card markup and local media. */
import {validTokens} from './anki-study-data.js';
import {parseGeneratedCardHtml} from './anki-package-exporter.js?v=92';
import {listDecks,prepareBuiltDeck,saveBuiltDeck,saveImportedDecks,deckSnapshot,mediaForCard,recordReview,recordPracticeReview,historyForDeck,exportHistory} from './anki-study-storage.js?v=92';
import {syncBundledDecks} from './anki-study-bundles.js?v=92';
import {reviewCard,MODEL,DAY,MINUTE,localDay,normalizeNewOrder,moduleForCard,newProgress} from './anki-study-fsrs.js?v=5';
import {practiceCards,practicePreferences} from './anki-study-practice.js?v=1';
export {listDecks as getStudyDecks, prepareBuiltDeck as prepareStudyDeck, saveBuiltDeck as commitStudyDeck};
const $=id=>document.getElementById(id);
const grades=['Again','Hard','Good','Easy'];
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
  $('studyPracticeWaiting').hidden=true;$('studyPracticeWaiting').disabled=true;$('studyPracticeRestart').hidden=true;$('studyPracticeNav').hidden=true;delete $('studyPracticeNav').parentElement.dataset.practice;
  $('studyMoreWaiting').hidden=true;$('studyMoreWaiting').disabled=true;
  current=null;$('studyCard').hidden=true;$('studyAnswerArea').hidden=true;$('studyReveal').hidden=false;$('studyRatings').hidden=true;
  $('studyRatingHelp').textContent='Recall the answer, then reveal it (Space).';
  $('studyQuestionArea').scrollTop=0;$('studyAnswerArea').scrollTop=0;
  $('studyWaiting').hidden=!active;if(active)$('studyWaitingMessage').textContent='Loading next card…';
  $('studyFront').replaceChildren();$('studyBack').replaceChildren();$('studyRatings').replaceChildren();
  for(const url of urls)URL.revokeObjectURL(url);urls.clear();
}
function stopSession(){epoch++;active=false;practice=null;releaseCard();sessionLayout(false);}
export function setView(name,{remember=true}={}){
  if(busy)throw Error('Finish the current review first.');const isStudy=name==='study',isBuilder=name==='builder';document.body.dataset.view=name;
  $('studyPanel').hidden=!isStudy;$('builderPanel').hidden=!isBuilder;$('libraryPanel').hidden=name!=='library';$('libraryCardPanel').hidden=name!=='cards';$('tabBuilder').hidden=!isBuilder;
  for(const [id,selected] of [['tabStudy',isStudy],['tabBuilder',isBuilder],['tabLibrary',name==='library'||name==='cards']]){$(id).setAttribute('aria-selected',String(selected));$(id).tabIndex=selected?0:-1;}
  if(!isStudy)stopSession();if(name==='library'&&remember)rememberWorkspace(null,null);window.scrollTo(0,0);
}
export {renderSide};
export async function showLibrary(){const lib=await import('./anki-deck-library.js?v=92');await lib.showLibrary();}
export async function openLibraryImport(){if(busy||bundleSync)throw Error('Please finish the current operation first.');setView('study');const ui=await import('./anki-study-import-ui.js?v=92');ui.wireImportControls(renderSide);ui.openStudyImport();}
function dateText(value){return new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});}
function delayText(ms){if(ms>=DAY){const d=ms/DAY;return `${Math.round(d*10)/10} ${d===1?'day':'days'}`;}const minutes=Math.max(1,Math.round(ms/MINUTE*10)/10);return `${minutes} min`;}
function replaceOptions(select,decks,first,desired){
  const opts=[];if(first)opts.push(new Option(first,''));for(const d of decks)opts.push(new Option(`${d.bundle?"[Bundled] ":""}${d.name} (${d.cardCount} cards)`,d.id));
  select.replaceChildren(...opts);
  if(opts.some(o=>o.value===desired))select.value=desired;
}
async function refreshDecks(preferred){
  const decks=await listDecks();const select=$('studyDeckSelect'),target=$('studySaveTarget');
  replaceOptions(select,decks,'',preferred??(select.value||storedSelection()));rememberSelection(select.value);replaceOptions(target,decks.filter(d=>!d.bundle&&!d.id.startsWith('bundled:')),'Save as new study deck',preferred??target.value);
  $('studyEmpty').hidden=decks.length>0;$('studyDeckControls').hidden=!decks.length;$('studyHistoryPanel').hidden=!decks.length;
  if(!decks.length)status('No saved decks. Use Deck Builder to create one.');
  return decks;
}
function renderSide(host,html,media,data=null,urlSet=urls){
  // Revalidate stored card markup before touching the DOM. Only DOM text,
  // allowlisted formatting and generated PNG/WAV Blob URLs are constructed.
  const tokens=data?validTokens(data):parseGeneratedCardHtml(html),fragment=document.createDocumentFragment(),stack=[fragment];
  for(const token of tokens){const parent=stack.at(-1);
    if(token.kind==='text')parent.append(document.createTextNode(token.text));
    else if(token.kind==='open'){const node=document.createElement(token.tag);if(token.className)node.className=token.className;parent.append(node);stack.push(node);}
    else if(token.kind==='close')stack.pop();else if(token.kind==='br')parent.append(document.createElement('br'));
    else if(token.kind==='image'||token.kind==='sound'){
      const blob=media.get(token.filename),types=token.kind==='image'?['image/png','image/jpeg']:['audio/wav','audio/mpeg'];if(!(blob instanceof Blob)||!types.includes(blob.type))throw Error(`Missing or invalid local media: ${token.filename}`);
      const node=document.createElement(token.kind==='image'?'img':'audio');if(token.kind==='image')node.alt=token.alt||'Sitelen pona';else{node.controls=true;node.preload='metadata';}
      const url=URL.createObjectURL(blob);urlSet.add(url);node.src=url;parent.append(node);
    }
  }host.replaceChildren(fragment);
}
function renderHistory(snap,logs){
  const activeIds=new Set(snap.deck.cards.map(c=>c.id)),reviewed=snap.deck.cards.filter(c=>snap.progress.has(c.id)).length;
  const learned=snap.deck.cards.filter(c=>snap.progress.get(c.id)?.phase==='review').length;
  $('studyProgressSummary').textContent=`${reviewed} of ${snap.deck.cards.length} cards reviewed • ${learned} in review phase • ${[...snap.progress.keys()].filter(k=>!activeIds.has(k)).length} archived card histories.`;
  const rows=[];for(const log of logs){const tr=document.createElement('tr');for(const value of [dateText(log.at),`${log.label}${activeIds.has(log.cardId)?'':' (archived)'}`,grades[log.grade-1]||'Unknown',dateText(log.after.due),log.after.stability.toFixed(2),log.after.difficulty.toFixed(2)]){const td=document.createElement('td');td.textContent=value;tr.append(td);}rows.push(tr);}
  if(!rows.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=6;td.textContent='No reviews recorded yet.';tr.append(td);rows.push(tr);}$('studyHistoryRows').replaceChildren(...rows);
}
async function refreshStudy({present=active}={}){
  const id=$('studyDeckSelect').value,ticket=++epoch;releaseCard();
  if(!id){$('studyPracticeOpen').hidden=true;$('studyPracticeOpen').disabled=true;$('studyStart').disabled=true;$('studyMore').hidden=true;$('studyMore').disabled=true;$('studyMoreHint').hidden=true;return;}
  const now=Date.now(),more=moreFor(id,now),order=selectedOrder();
  const [snap,logs]=await Promise.all([deckSnapshot(id,now,more,order),historyForDeck(id)]);if(ticket!==epoch)return;
  const {deck,queue}=snap;$('studyDeckMeta').textContent=`${deck.bundle?`Bundled · v${deck.bundle.version} · protected • `:''}${deck.cards.length} cards • ${(deck.byteSize/1024/1024).toFixed(1)} MiB • Updated ${dateText(deck.updatedAt)}`;
  $('studyOrderHint').textContent=order==='mixed'?(deck.cards.some(c=>moduleForCard(c))?'New cards are shuffled within each curriculum module. Unclassified cards come last.':'This deck has no module information; new cards are shuffled as one group.') :order==='random'?'All new cards are shuffled together.':'New cards follow the saved deck order.';
  $('studyDeckDescription').textContent=deck.description||'';$('studyDeckDescription').hidden=!deck.description;
  $('studyAudioCredit').textContent=deck.attribution||'';$('studyAudioAttribution').hidden=!deck.attribution;
  for(const [node,key] of [['studyNew','new'],['studyLearning','learning'],['studyReview','review'],['studyBuried','buried']])$(node).textContent=String(queue.counts[key]);
  $('studyToday').textContent=String(queue.studied);$('studyStart').disabled=!!bundleSync||!queue.next;
  const canPractice=deck.cards.length>0;
  $('studyPracticeOpen').hidden=!canPractice;$('studyPracticeOpen').disabled=!!bundleSync||!canPractice;
  $('studyPracticeWaiting').hidden=!canPractice||!!queue.next;$('studyPracticeWaiting').disabled=!!bundleSync||!canPractice;
  const canMore=!more&&queue.additional>0;
  for(const node of ['studyMore','studyMoreWaiting']){
    $(node).hidden=!canMore||(node==='studyMoreWaiting'&&!!queue.next);
    $(node).disabled=!!bundleSync||!canMore;
    $(node).textContent=canMore?`Study more cards (+${queue.additional})`:'Study more cards';
  }
  $('studyMoreHint').hidden=!more&&!canMore;
  $('studyMoreHint').textContent=more?'Extra cards enabled for this deck today in this page. Future reviews remain scheduled.':'Continue beyond daily limits and include related cards. All ratings count toward FSRS.';
  $('studySessionDeck').textContent=deck.name;$('studySessionDeck').title=deck.name;
  $('studySessionCounts').textContent=`New ${queue.counts.new} · Learning ${queue.counts.learning} · Due ${queue.counts.review} · Today ${queue.studied}`;
  renderHistory(snap,logs);
  if(!queue.next){status(`Scheduled reviews complete for now.${canMore?` ${queue.additional} more new or due cards can be studied using Study more cards.`:''}${queue.future!==null?` Next scheduled card: ${dateText(queue.future)}.`:''}${canPractice?' You can continue practising at any time.':''}`);return;}
  if(!present||!active){status('Ready. Start a study session when you are ready.');return;}
  const {card,p}=queue.next;const media=await mediaForCard(deck.id,card,deck.revision);if(ticket!==epoch||!active)return;
  current={deckId:deck.id,revision:deck.revision,card,p,media,order};
  try{renderSide($('studyFront'),card.front,media,card.frontTokens); }catch(e){releaseCard();throw e;}
  $('studyCardLabel').textContent=card.label;$('studyWaiting').hidden=true;$('studyCard').hidden=false;$('studyReveal').hidden=false;
  $('studyQuestionArea').scrollTop=0;focusWithoutScroll($('studyReveal'));
  status(`${p.phase==='new'?'New card':p.phase==='review'?'Scheduled review':'Learning / relearning'} — answer before revealing.`);
}
function openPracticeOptions(){
  if(busy||bundleSync||!$('studyDeckSelect').value)return;
  const dialog=$('studyPracticeDialog');if(dialog.open)return;
  let prefs=practicePreferences(null);try{prefs=practicePreferences(JSON.parse(localStorage.getItem(PRACTICE_KEY)||'null'));}catch{}
  $('studyPracticeScope').value=prefs.scope;$('studyPracticeOrder').value=prefs.order;$('studyPracticeSchedule').checked=false;
  dialog.returnValue='';dialog.showModal();
}
async function startPractice(){
  if(busy||bundleSync)return;
  const id=$('studyDeckSelect').value;if(!id)return;
  const options=practicePreferences({scope:$('studyPracticeScope').value,order:$('studyPracticeOrder').value}),schedule=$('studyPracticeSchedule').checked;
  try{localStorage.setItem(PRACTICE_KEY,JSON.stringify(options));}catch{}
  const ticket=++epoch,now=Date.now();
  const [snap,logs]=await Promise.all([deckSnapshot(id,now),historyForDeck(id)]);
  if(ticket!==epoch||$('studyDeckSelect').value!==id||document.body.dataset.view!=='study')return;
  const cards=practiceCards(snap,logs,options,now);
  if(!cards.length){status('No cards match that practice selection. Choose another selection.');return;}
  practice={deckId:id,revision:snap.deck.revision,name:snap.deck.name,cards,progress:snap.progress,index:0,schedule};
  active=true;sessionLayout(true);rememberStudy();await presentPractice();
}
async function presentPractice(){
  const session=practice;if(!session||!active)return;
  const ticket=++epoch;releaseCard();
  $('studySessionDeck').textContent=session.name;$('studySessionDeck').title=session.name;
  $('studySessionCounts').textContent=session.schedule?'Practice · FSRS updates enabled':'Practice · schedule unchanged';
  if(session.index>=session.cards.length){status(`Practice complete — ${session.cards.length} cards. Restart recap or end the session.`);$('studyPracticeRestart').hidden=false;return;}
  const card=session.cards[session.index],media=await mediaForCard(session.deckId,card,session.revision);
  if(ticket!==epoch||practice!==session||!active)return;
  current={deckId:session.deckId,revision:session.revision,card,p:session.progress.get(card.id)||newProgress(),media};
  try{renderSide($('studyFront'),card.front,media,card.frontTokens);}catch(e){releaseCard();throw e;}
  $('studyCardLabel').textContent=card.label;$('studyCard').hidden=false;$('studyWaiting').hidden=true;
  $('studyPracticeNav').parentElement.dataset.practice='true';$('studyPracticeNav').hidden=false;
  $('studyPracticePrevious').disabled=session.index===0;$('studyPracticeNext').disabled=false;
  $('studyPracticePosition').textContent=`${session.index+1} of ${session.cards.length}`;
  $('studyPracticeNext').textContent=session.index===session.cards.length-1?'Finish':'Next';
  $('studyRatingHelp').textContent=session.schedule?'Reveal and rate to update FSRS, or skip with Next.':'Recall the answer, then reveal it (Space). Practice does not update FSRS.';
  focusWithoutScroll($('studyReveal'));
}
async function movePractice(delta){if(!practice||!current||busy)return;practice.index=Math.max(0,Math.min(practice.cards.length,practice.index+delta));await presentPractice();}
function reveal(){if(!current||busy||!$('studyAnswerArea').hidden)return;
  try{
    renderSide($('studyBack'),current.card.back,current.media,current.card.backTokens);$('studyAnswerArea').hidden=false;$('studyReveal').hidden=true;$('studyRatings').hidden=false;
    if(practice&&!practice.schedule){$('studyRatings').hidden=true;$('studyRatingHelp').textContent='Answer revealed. Use Previous or Next to continue; no review is recorded.';focusWithoutScroll($('studyPracticeNext'));return;}
    $('studyRatingHelp').textContent='1 Again · 2 Hard · 3 Good · 4 Easy';$('studyAnswerArea').scrollTop=0;$('studyQuestionArea').scrollTop=0;
    const now=Date.now(),buttons=[];for(const [i,label] of grades.entries()){
      const next=reviewCard(current.p,i+1,now),btn=document.createElement('button');btn.type='button';btn.dataset.grade=String(i+1);btn.textContent=label;
      const small=document.createElement('small');small.textContent=delayText(next.due-now);btn.append(small);btn.addEventListener('click',()=>void rate(i+1));buttons.push(btn);
    }$('studyRatings').replaceChildren(...buttons);focusWithoutScroll(buttons[2]);
  }catch(e){status(e.message);stopSession();}
}
async function rate(grade){
  if(!current||busy||$('studyAnswerArea').hidden)return;const card=current;busy=true;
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
  stopSession();const decks=await refreshDecks(id);if(!decks.some(d=>d.id===id))throw Error('This deck is no longer available.');setView('study');active=!!resume;sessionLayout(active);rememberStudy();await refreshStudy({present:active});
  if(summary)status(`Saved ${summary.count} cards: ${summary.retained} retained, ${summary.restored} restored, ${summary.newCards} new, ${summary.archived} archived. Ready to study.`);
  try{if(navigator.storage?.persisted&&!(await navigator.storage.persisted()))await navigator.storage.persist?.();}catch{} // best effort only
}
async function refreshBundles(){
  if(bundleSync)return bundleSync;
  $('studyBundleStatus').textContent='Checking bundled study decks…';$('studyStart').disabled=true;$('studyMore').disabled=true;$('studyMoreWaiting').disabled=true;$('studyPracticeOpen').disabled=true;$('studyPracticeWaiting').disabled=true;$('studyRefresh').disabled=true;$('studyRetryBundles').disabled=true;if($('studyImportFile'))$('studyImportFile').disabled=true;if($('studyImportOpen'))$('studyImportOpen').disabled=true;
  bundleSync=(async()=>{try{
    const r=await syncBundledDecks({notify:m=>$('studyBundleStatus').textContent=m});
    $('studyBundleStatus').textContent=r.errors.length?`Bundled deck check incomplete: ${r.errors.join('; ')}. Saved decks remain available.`:`Bundled decks: ${r.installed} installed, ${r.updated} updated, ${r.current} already current.`;
  }catch(e){$('studyBundleStatus').textContent=`Bundled decks could not be checked: ${e.message}. Saved decks remain available. Try Refresh when online.`;}
  finally{bundleSync=null;$('studyRefresh').disabled=false;$('studyRetryBundles').disabled=false;if($('studyImportFile'))$('studyImportFile').disabled=false;if($('studyImportOpen'))$('studyImportOpen').disabled=false;}})();
  return bundleSync;
}
async function refreshBundleDashboard(){
  if(busy||active||bundleSync)return;
  await refreshBundles();await refreshDecks();await refreshStudy({present:false});
}
async function downloadHistory(){
  const id=$('studyDeckSelect').value;if(!id)return;const data=await exportHistory(id),blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download='nanpa-study-review-history.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export async function initStudy(){
  if(initialized||!$('studyPanel'))return;initialized=true;
  $('studyNewOrder').value=storedOrder();
  $('studyImportOpen')?.addEventListener('click',safe(async()=>{if(busy||active||bundleSync)return;const ui=await import('./anki-study-import-ui.js?v=92');ui.wireImportControls(renderSide);ui.openStudyImport();}));
  $('studyImportFile')?.addEventListener('change',safe(async e=>{const file=e.target.files?.[0];e.target.value='';if(!file||busy||active||bundleSync)return;const ui=await import('./anki-study-import-ui.js?v=92');ui.wireImportControls(renderSide);await ui.beginStudyImport(file,async (prepared,target)=>{const saved=Array.isArray(prepared)?await saveImportedDecks(prepared):await saveBuiltDeck(prepared,target,{retainLogicalIdentity:false});const lib=await import('./anki-deck-library.js?v=92');await lib.importCompleted(saved);},(await listDecks()).filter(d=>!d.editableProject));}));
  $('studyNewOrder').addEventListener('change',safe(async()=>{if(busy)return;try{localStorage.setItem(ORDER_KEY,selectedOrder());}catch{}stopSession();rememberStudy();await refreshStudy({present:false});}));
  $('tabStudy').addEventListener('click',safe(async()=>{if(busy)return;const lib=await import('./anki-deck-library.js?v=92');await lib.leaveWorkspace();setView('study');await refreshDecks();rememberStudy();if(!practice)await refreshStudy({present:active});}));
  $('tabBuilder').addEventListener('click',()=>{if(!busy&&document.body.dataset.libraryBound==='true')setView('builder');});
  for(const id of ['tabStudy','tabBuilder'])$(id).addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const other=e.key==='Home'?'tabStudy':e.key==='End'?'tabBuilder':id==='tabStudy'?'tabBuilder':'tabStudy';$(other).click();$(other).focus();}});
  $('studyGoBuilder').addEventListener('click',safe(showLibrary));$('studySessionLibrary').addEventListener('click',safe(showLibrary));
  $('studyDeckSelect').addEventListener('change',safe(async()=>{rememberSelection($('studyDeckSelect').value);stopSession();rememberStudy();await refreshStudy({present:false});}));
  $('studyRefresh').addEventListener('click',safe(refreshBundleDashboard));
  $('studyRetryBundles').addEventListener('click',safe(refreshBundleDashboard));
  $('studyStart').addEventListener('click',safe(async()=>{if(busy||bundleSync)return;active=true;sessionLayout(true);rememberStudy();await refreshStudy({present:true});}));
  const studyMore=safe(async()=>{if(busy||bundleSync)return;const id=$('studyDeckSelect').value;if(!id)return;extraDays.set(id,localDay());active=true;sessionLayout(true);rememberStudy();await refreshStudy({present:true});});
  $('studyMore').addEventListener('click',studyMore);$('studyMoreWaiting').addEventListener('click',studyMore);
  $('studyPracticeOpen').addEventListener('click',openPracticeOptions);$('studyPracticeWaiting').addEventListener('click',openPracticeOptions);
  $('studyPracticeDialog').addEventListener('close',safe(async()=>{if($('studyPracticeDialog').returnValue==='start')await startPractice();}));
  $('studyPracticePrevious').addEventListener('click',safe(()=>movePractice(-1)));$('studyPracticeNext').addEventListener('click',safe(()=>movePractice(1)));
  $('studyPracticeRestart').addEventListener('click',safe(async()=>{if(!practice||busy)return;practice.index=0;await presentPractice();}));
  $('studyStop').addEventListener('click',safe(async()=>{if(busy)return;stopSession();rememberStudy();await refreshStudy({present:false});focusWithoutScroll($('studyStart').disabled?$('studyDeckSelect'):$('studyStart'));}));
  $('studyReveal').addEventListener('click',reveal);$('studyExportHistory').addEventListener('click',safe(downloadHistory));
  // Keyboard shortcuts are scoped to active review, never the builder or audio controls.
  document.addEventListener('keydown',e=>{
    if(!active||!current||busy||$('studyPracticeDialog').open||document.body.dataset.view!=='study'||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return;
    if(e.target?.closest?.('input,textarea,select,audio,video,[contenteditable=true],a'))return;
    if(e.code==='Space'&&$('studyAnswerArea').hidden){
      if(e.target?.closest?.('button')&&e.target!==$('studyReveal'))return;
      e.preventDefault();reveal();
    }else if((!practice||practice.schedule)&&!($('studyAnswerArea').hidden)&&/^[1-4]$/.test(e.key)){
      e.preventDefault();void rate(Number(e.key));
    }
  });
  // The due queue advances only with time, never by prematurely displaying a future card.
  setInterval(()=>{if(document.body.dataset.view==='study'&&!document.hidden&&!current&&!practice&&!$('studyPracticeDialog').open&&!busy&&!bundleSync&&$('studyDeckSelect').value)void safe(()=>refreshStudy({present:active}))();},30000);
  const previousWorkspace=readWorkspace();setView('library',{remember:false});await refreshDecks();await refreshBundles();await refreshDecks();await refreshStudy({present:false});const lib=await import('./anki-deck-library.js?v=92');await lib.initLibrary(previousWorkspace);
}
if(typeof document!=='undefined'&&$('studyPanel'))void initStudy().catch(e=>status(`Cannot open local study storage: ${e.message}. The Deck Builder remains available.`));
