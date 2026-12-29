import {loadShowHidden,saveShowHidden,hiddenIds,changeHidden} from './anki-deck-visibility.js?v=114';
import {openPersonalNotes,personalNotesOpen} from './anki-personal-notes.js?v=121';
import {appendLinkedText,deckInfoDetails,showDeckInfoDialog} from './anki-deck-info.js?v=98';
import {ensureCardFont,hasSitelen} from './anki-card-font.js?v=97';
import {isBundleInactive,assertBundleActive} from './anki-bundle-availability.js?v=96';
import {urlEditor,stopMediaPlayback} from './anki-external-media.js?v=121';
import {needsFieldEditor} from './anki-identity.js?v=121';
import {planApkgExport,resolveApkgIssues,buildDeckApkg} from './anki-apkg-export.js?v=121';
import {openNoteEditor,noteEditorOpen,wireNoteEditor} from './anki-note-editor.js?v=121';
import {APPLICATION_URL,storedProvenance} from './anki-provenance.js?v=121';
import {MAX_BLOCKS,rawBlock,tpBlock,inflateCardBlocks,appendBlock,attachmentCount,replaceBlockMedia,removeBlockToken,serializeCardBlocks,visibleBlocks,moveCardBlock,removeCardBlock,groupableBlock,groupCardBlocks,addBlockText} from './anki-card-blocks.js?v=121';
/* Deck library: persistent identity and restricted-card editing. */
import {listDecks,saveBuiltDeck,readLibraryDeck,renameLibraryDeck,deleteLibraryDeck,duplicateLibraryDeck,saveLibraryCards,saveNoteFields,addNote,reorderLibraryCards,deckSnapshot,exportHistory,readLibraryBackup,saveRestoredBackup,mediaForCard,completeBundledMedia,subscribeDeckChanges} from './anki-study-storage.js?v=121';
import {validTokens,tokenText,tokensHtml,tokenMedia,contentful} from './anki-study-data.js?v=121';
import {parseGeneratedCardHtml,studyCardIdForLogicalId} from './anki-package-exporter.js?v=121';
import {validateMedia,DECODED_MEDIA_LIMIT} from './anki-interchange-media.js?v=121';
import {buildStoredStudyZip,loadInterchangeManifest} from './anki-interchange.js?v=121';
import {cuttableImages,cutCardImages,savedMessage} from './anki-image-cards.js?v=121';
import {buildEditableBackup,prepareEditableBackup} from './anki-deck-backup.js?v=121';
import {downloadBlob} from './simple-zip.js';
import {setView,showStudyDeck,refreshStudiedDeck,openLibraryImport,renderSide,rememberWorkspace} from './anki-study.js?v=121';
import {listAvailableDecks,ensureBundledDeck,discoverBundledDecks} from './anki-study-bundles.js?v=121';
const $=id=>document.getElementById(id), builder=()=>import('./anki-deck-builder.js?v=121');
let decks=[],wired=false,working=false,browsed=null,index=0,draft=null,draftAssets=null,adding=false,urls=new Set(),exportTarget=null,importFromLibrary=false;
let stagedPersonalNotes=[];
let sharedRefreshPending=false;
let previewEpoch=0;let listPage=0; const LIST_PAGE=80;
let tpDraft=null, tpPanels=null,tpEditing=null, tpBusy=false;
function showEditSide(side,{scroll=true}={}){const host=$('libraryCardFields');if(host.dataset.editSide!==side)stopMediaPlayback();host.dataset.editSide=side;for(const k of ['front','back'])$('libraryEditSide'+(k==='front'?'Front':'Back')).setAttribute('aria-pressed',String(k===side));if(scroll)host.scrollTop=0;}
const make=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
const report=m=>{$('libraryStatus').textContent=m;};
function button(label,fn,primary=false){const b=make('button',label);b.type='button';if(primary)b.className='primary';b.addEventListener('click',()=>void run(fn));return b;}
function openingButton(label,fn,primary=false){const b=button(label,async()=>{b.disabled=true;b.textContent='Opening…';b.setAttribute('aria-busy','true');try{await fn();}finally{b.disabled=false;b.textContent=label;b.removeAttribute('aria-busy');}},primary);return b;}
async function run(fn){if(working)return;working=true;try{await fn();}catch(e){const m=e.message||String(e);report(m);$('libraryCardStatus').textContent=m;$('libraryNewStatus').textContent=m;$('libraryExportStatus').textContent=m;if(document.body.dataset.view==='builder')$('libraryEditorStatus').textContent=m;if(document.body.dataset.view==='study')$('studyStatus').textContent=m;}finally{working=false;drainSharedRefresh();}}
function release(){stopMediaPlayback();previewEpoch++;for(const url of urls)URL.revokeObjectURL(url);urls.clear();}
export async function leaveWorkspace(){if(draft)throw Error('Save or cancel the open card first.');release();browsed=null;}
export async function showLibrary(){await leaveWorkspace();setView('library');await refresh();}
export async function refreshAvailableDecks(){decks=await listAvailableDecks();if(browsed&&isBundleInactive(browsed.deck.id)){await showLibrary();report('The previously open deck is no longer available.');}if(exportTarget&&isBundleInactive(exportTarget)){if($('libraryExportDialog').open)$('libraryExportDialog').close();exportTarget=null;}if(document.body.dataset.view==='library')await renderList();$('libraryBundleStatus').textContent=$('studyBundleStatus').textContent;}
async function refresh(){decks=await listAvailableDecks();await renderList();$('libraryBundleStatus').textContent=$('studyBundleStatus').textContent;report(`${decks.length} available deck${decks.length===1?'':'s'} · ${decks.filter(d=>!d.availableOnly).length} saved locally.`);}
async function openDeck(id,cardId=null){assertBundleActive(id);const d=decks.find(d=>d.id===id)||(await listDecks()).find(d=>d.id===id);if(!d)throw Error('Deck not found.');await leaveWorkspace();await ensureBundledDeck(id,{notify:report});if(d.editableProject&&!d.bundle)throw Error('This development-version deck uses the retired editor. Export its cards or backup, then delete it and import the cards as a new deck.');await openCards(id,cardId);}
async function study(id){await leaveWorkspace();await showStudyDeck(id);}
async function renderList(){const host=$('libraryList'),query=$('librarySearch').value.toLowerCase(),hidden=hiddenIds(decks),showHidden=$('libraryShowHidden').checked;host.replaceChildren();let visible=0;for(const d of decks){if(isBundleInactive(d.id)||(hidden.has(d.id)&&!showHidden)||!d.name.toLowerCase().includes(query))continue;visible++;const entry=make('article');entry.className='libraryEntry';entry.dataset.deckId=d.id;entry.append(make('h3',d.name),make('p',`${d.bundle?'Bundled · protected':d.editableProject?'Legacy development deck':'Editable deck'} · ${d.cardCount==null?'Cards available on demand':`${d.cardCount} card${d.cardCount===1?'':'s'}`}${hidden.has(d.id)?' · Hidden':''}`));const counts=make('p',d.availableOnly?'Available on demand — no deck files downloaded':d.availableVersion>d.bundle?.version?'Update available — loads when opened':d.bundle?.lazyMedia?`Media cached ${d.cachedMediaCount||0} / ${d.bundle.lazyMedia.names.length}`:'');counts.className='hint';entry.append(counts);if(!d.availableOnly)void deckSnapshot(d.id).then(({queue})=>{counts.textContent+=(counts.textContent?' · ':'')+`New available ${queue.counts.new} · Learning ${queue.counts.learning} · Due ${queue.counts.review}`;}).catch(e=>{counts.textContent=e.message;});const actions=make('div');actions.className='libraryActions';const studyBtn=openingButton('Study',()=>study(d.id),true);studyBtn.disabled=!d.availableOnly&&!d.cardCount;const pdfBtn=openingButton('Export PDF',()=>openExport(d.id,true));pdfBtn.disabled=!d.availableOnly&&!d.cardCount;actions.append(studyBtn,openingButton(d.bundle?'Browse cards':'Edit deck',()=>openDeck(d.id)),openingButton('Export',()=>openExport(d.id)),pdfBtn);entry.append(actions);entry.append(deckInfoDetails(async()=>{assertBundleActive(d.id);await ensureBundledDeck(d.id,{definitionsOnly:true});assertBundleActive(d.id);const {deck,queue}=await deckSnapshot(d.id);counts.textContent=`${deck.bundle?.lazyMedia?'Definitions available · ':''}New available ${queue.counts.new} · Learning ${queue.counts.learning} · Due ${queue.counts.review}`;return deck;}));const details=make('details');details.append(make('summary','More actions'));const more=make('div');more.className='libraryActions';more.append(button(d.bundle?'Make editable copy':'Duplicate',async()=>{const name=prompt('Name for the independent copy',d.name+' (copy)');if(!name?.trim())return;await ensureBundledDeck(d.id,{notify:report});const target=(await listDecks()).find(x=>x.id===d.id);await downloadAll(d.id);const r=await duplicateLibraryDeck(target,name.trim());await refresh();report(`Created ${name}. Study progress starts fresh.`);await openDeck(r.id);}));if(d.bundle){more.append(button('Download for offline use',async()=>{await ensureBundledDeck(d.id,{notify:report});void downloadAll(d.id).then(async()=>{await refreshAvailableDecks();report('Deck cards and media cached for offline use.');}).catch(e=>report(e.message));}));}if(!d.bundle){if(!d.editableProject)more.append(button('Open OCR Reader',()=>openOcrReader(d.id))); more.append(button('Rename',async()=>{const name=prompt('New deck name',d.name);if(name?.trim()){await renameLibraryDeck(d,name);await refresh();}}),button('Delete deck',async()=>{if(confirm(`Permanently delete “${d.name}”, its cards, media, personal notes, recordings and review history?`)){await deleteLibraryDeck(d);await refresh();}}));}more.append(button(hidden.has(d.id)?'Unhide':'Hide',async()=>{changeHidden(d.id,!hidden.has(d.id));await renderList();}),button('Reset study progress',async()=>{if(d.availableOnly)return;if(confirm(`Reset all review progress and history for “${d.name}”? Cards and media are retained.`)){await deleteLibraryDeck(d,{reset:true});await refresh();}}));details.append(more);entry.append(details);host.append(entry);}if(!visible)host.append(make('p',decks.length?'No matching visible decks.':'No decks yet. Create a deck or import one.'));}
const continuedText=saved=>{const sum=k=>saved.reduce((n,s)=>n+(s[k]||0),0);return sum('reviews')||sum('continued')?` Study progress continues for ${sum('continued')} cards; ${sum('reviews')} reviews added.`:'';};
export async function importCompleted(saved){importFromLibrary=false;setView('library');await refresh();if(Array.isArray(saved)){const host=$('libraryResult');host.hidden=false;host.replaceChildren(make('strong',`${saved.length} decks imported — ${saved.reduce((n,d)=>n+d.count,0)} cards.`+continuedText(saved)));for(const item of saved){const d=decks.find(d=>d.id===item.id),row=make('div');row.className='libraryActions';row.append(make('span',`${d?.name||'Deck'} (${item.count})`),button('Study',()=>study(item.id),true),button('Edit deck',()=>openDeck(item.id)));host.append(row);}host.append(button('Dismiss',()=>{host.hidden=true;}));return;}const d=decks.find(d=>d.id===saved.id);const host=$('libraryResult');host.hidden=false;host.replaceChildren(make('strong',(saved.historyOnly?`${d?.name||'Deck'}: study progress found for ${saved.matched} of its ${saved.count} cards.${saved.unmatched?` ${saved.unmatched} cards in the file are not in this deck and were ignored.`:''}`:`${d?.name||'Deck'} saved — ${saved.count} cards.`)+continuedText([saved])));const a=make('div');a.className='libraryActions';a.append(button('Study deck',()=>study(saved.id),true),button('Edit deck',()=>openDeck(saved.id)),button('Dismiss',()=>{host.hidden=true;}));host.append(a);}
function cardTokens(c,side){return validTokens(c[side+'Tokens']||parseGeneratedCardHtml(c[side]));}
async function openOcrReader(id,cardId=null){const {readerDeckUrl,readReaderDeck}=await import('./anki-reader-bridge.js?v=121');const requested=await readReaderDeck(id);if(!requested.cards.length)throw Error('No eligible PNG cards.');location.assign(readerDeckUrl(id,cardId));}
async function openCards(id,cardId=null){browsed=await readLibraryDeck(id,{complete:false});index=Math.max(0,browsed.deck.cards.findIndex(c=>c.id===cardId));draft=null;listPage=0;$('libraryCardSearch').value='';$('libraryGoNumber').value='';$('libraryCardWorkspace').dataset.cardView=cardId&&browsed.deck.cards[index]?.id===cardId?'preview':'list';setView('cards');rememberWorkspace('cards',id);showCard();}
function cardLabel(c,side){const tokens=cardTokens(c,side);return tokenText(tokens).trim()||tokens.find(t=>t.kind==='image'&&t.alt)?.alt|| (tokenMedia(tokens).length?'Media only':'(empty)');}
const CARD_ICON_PATHS={edit:'M4 20l4-1 12-12-4-4L4 15z M13 6l4 4',delete:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',copy:'M8 8h12v13H8z M16 8V3H3v13h5',up:'M12 20V4 M6 10l6-6 6 6',down:'M12 4v16 M6 14l6 6 6-6',position:'M9 5h.01 M15 5h.01 M9 12h.01 M15 12h.01 M9 19h.01 M15 19h.01'};
function cardActionIcon(kind,label,fn){const b=button('',fn);b.className='libraryCardAction';b.dataset.action=kind;b.title=label;b.setAttribute('aria-label',label);const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'16',height:'16',fill:'none',stroke:'currentColor','stroke-width':kind==='position'?'3':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(k,v);const path=document.createElementNS(ns,'path');path.setAttribute('d',CARD_ICON_PATHS[kind]);svg.append(path);b.append(svg);return b;}
let draggingCard=null;
function canReorder(){return !!browsed&&!draft&&!browsed.deck.bundle&&!browsed.deck.projectSnapshot&&!$('libraryCardSearch').value.trim();}
async function moveSavedCard(id,to){
  if(!canReorder())return;
  const {deck}=browsed,ids=deck.cards.map(c=>c.id),from=ids.indexOf(id);
  if(from<0||!Number.isInteger(to)||to<0||to>=ids.length||from===to)return;
  ids.splice(from,1);ids.splice(to,0,id);
  await reorderLibraryCards(deck,ids);browsed=await readLibraryDeck(deck.id);index=browsed.deck.cards.findIndex(c=>c.id===id);
  $('libraryCardWorkspace').dataset.cardView='list';showCard();$('libraryCardStatus').textContent=`Card moved to position ${index+1}. Study progress unchanged.`;
  $('libraryCardList').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});
}
async function duplicateSavedCard(id){
  if(!browsed||draft||browsed.deck.bundle||browsed.deck.projectSnapshot)return;
  const {deck,assets}=browsed,from=deck.cards.findIndex(c=>c.id===id);if(from<0)return;
  const cards=deck.cards.map(c=>({...c,frontTokens:cardTokens(c,'front'),backTokens:cardTokens(c,'back')}));
  const copy=structuredClone(cards[from]);copy.provenance=storedProvenance(cards[from],deck);const sid=JSON.stringify(['note',crypto.randomUUID()]);
  copy.siblingId=sid;copy.logicalId=JSON.stringify([sid,copy.type]);delete copy.id;delete copy.sourceCardId;delete copy.sourceNoteId;delete copy.ankiIdentity;delete copy.ankiState;delete copy.modifiedAt;delete copy.legacyAnkiIdentity;delete copy.packageTemplate;delete copy.packageTemplateName;delete copy.packageDeck;
  cards.splice(from+1,0,copy);
  await saveLibraryCards(deck,cards,assets);browsed=await readLibraryDeck(deck.id);index=browsed.deck.cards.findIndex(c=>c.logicalId===copy.logicalId);
  $('libraryCardSearch').value='';$('libraryCardWorkspace').dataset.cardView='list';showCard();await editCard(false);
  $('libraryCardStatus').textContent='Independent copy created after the original. Editing the duplicate; study progress starts fresh.';
}
function clearDropMarks(){for(const r of $('libraryCardList').querySelectorAll('.dropBefore,.dropAfter'))r.classList.remove('dropBefore','dropAfter');}
function wireCardDrag(row,handle,cardId){
  handle.draggable=!matchMedia('(pointer:coarse)').matches;
  handle.addEventListener('dragstart',e=>{if(working||!canReorder()){e.preventDefault();return;}draggingCard={id:cardId,revision:browsed.deck.revision};e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',cardId);e.dataTransfer.setDragImage(row,12,12);});
  handle.addEventListener('dragend',()=>{draggingCard=null;clearDropMarks();});
  const acceptable=()=>draggingCard&&canReorder()&&draggingCard.revision===browsed.deck.revision&&draggingCard.id!==cardId;
  const before=e=>e.clientY<row.getBoundingClientRect().top+row.getBoundingClientRect().height/2;
  row.addEventListener('dragover',e=>{if(!acceptable())return;e.preventDefault();e.dataTransfer.dropEffect='move';clearDropMarks();row.classList.add(before(e)?'dropBefore':'dropAfter');});
  row.addEventListener('dragleave',e=>{if(!row.contains(e.relatedTarget))row.classList.remove('dropBefore','dropAfter');});
  row.addEventListener('drop',e=>{if(!acceptable())return;e.preventDefault();const {id}=draggingCard;draggingCard=null;clearDropMarks();const ids=browsed.deck.cards.map(c=>c.id),from=ids.indexOf(id),target=ids.indexOf(cardId);const to=target+(before(e)?0:1)-(from<target?1:0);void run(()=>moveSavedCard(id,to));});
}
function renderCardList({follow=false}={}){
  const cards=browsed.deck.cards,query=$('libraryCardSearch').value.trim().toLowerCase(),host=$('libraryCardList'),matches=[];
  for(let i=0;i<cards.length;i++){const c=cards[i],f=cardLabel(c,'front'),b=cardLabel(c,'back');if(!query||`${f} ${b}`.toLowerCase().includes(query))matches.push({i,f,b});}
  if(follow){const selected=matches.findIndex(m=>m.i===index);if(selected>=0)listPage=Math.floor(selected/LIST_PAGE);}
  listPage=Math.max(0,Math.min(listPage,Math.max(0,Math.ceil(matches.length/LIST_PAGE)-1)));const first=listPage*LIST_PAGE,end=Math.min(first+LIST_PAGE,matches.length);
  $('libraryCardMatches').textContent=matches.length?`${first+1}–${end} of ${matches.length} cards`:'No matching cards';$('libraryListPrev').disabled=$('libraryListFirst').disabled=listPage===0;$('libraryListNext').disabled=$('libraryListLast').disabled=end>=matches.length;
  $('libraryListPage').textContent=`Page ${matches.length?listPage+1:0} of ${Math.ceil(matches.length/LIST_PAGE)}`;
  $('libraryGoNumber').max=cards.length;$('libraryGoNumber').placeholder=cards.length?`1–${cards.length}`:'—';$('libraryGoNumber').disabled=$('libraryGoButton').disabled=!cards.length;
  $('libraryReorderHint').hidden=!(query&&!browsed.deck.bundle);host.replaceChildren();draggingCard=null;
  for(const m of matches.slice(first,end)){
    const c=cards[m.i],b=button('',()=>{index=m.i;$('libraryCardWorkspace').dataset.cardView='preview';showCard();if(matchMedia('(max-width:900px)').matches)$('libraryPreviewPane').scrollIntoView({block:'start'});});
    b.dataset.cardIndex=String(m.i);b.setAttribute('aria-current',String(m.i===index));b.append(make('strong',`${m.i+1}. ${m.f.slice(0,240)}`),make('span',m.b.slice(0,240)));b.classList.add('libraryCardSelect');
    const row=make('div');row.className='libraryCardRow';row.append(b);
    if(!browsed.deck.bundle){
      const actions=make('div');actions.className='libraryCardRowActions';const enabled=canReorder();
      const position=cardActionIcon('position',`Move card ${m.i+1} to position`,async()=>{if(!canReorder())return;const value=prompt(`Move card ${m.i+1} to position (1–${cards.length})`,String(m.i+1));if(value===null)return;const n=Number(value.trim());if(!/^\d+$/.test(value.trim())||!Number.isInteger(n)||n<1||n>cards.length)throw Error('Enter a valid card position.');await moveSavedCard(c.id,n-1);});
      const up=cardActionIcon('up',`Move card ${m.i+1} up`,()=>moveSavedCard(c.id,m.i-1)),down=cardActionIcon('down',`Move card ${m.i+1} down`,()=>moveSavedCard(c.id,m.i+1));
      position.disabled=!enabled||cards.length<2;up.disabled=!enabled||m.i===0;down.disabled=!enabled||m.i===cards.length-1;
      if(enabled&&cards.length>1){position.title+=' (or drag)';wireCardDrag(row,position,c.id);}
      actions.append(position,up,down,cardActionIcon('edit',`Edit card ${m.i+1}`,async()=>{index=m.i;await editCard(false);}),cardActionIcon('copy',`Duplicate card ${m.i+1}`,()=>duplicateSavedCard(c.id)),cardActionIcon('delete',`Delete card ${m.i+1}`,async()=>{const previous=index;index=m.i;try{if(!await commitCard(true,{keepList:true}))index=previous;}catch(e){index=previous;throw e;}}));row.append(actions);
    }host.append(row);
  }if(!matches.length)host.append(make('p',cards.length?'No matching cards.':'No cards yet. Choose Add card.'));
}
function swapDraftSides(){
  if(!draft||tpBusy)return;
  if(tpPanels.pendingUrl?.front||tpPanels.pendingUrl?.back)throw Error('Apply or cancel the pending URL before swapping sides.');
  [draft.front,draft.back]=[draft.back,draft.front];[tpDraft.front,tpDraft.back]=[tpDraft.back,tpDraft.front];
  // Generator panels travel with their block objects, including pending source,
  // options and event handlers. The underlying block arrays are moved as units.
  [tpPanels.grouping.front,tpPanels.grouping.back]=[tpPanels.grouping.back,tpPanels.grouping.front];renderDraft();
}
function renderCardProvenance(c,deck){const host=$('libraryCardProvenance');if(!host)return;host.replaceChildren(make('summary','Card sources and attribution'));host.open=false;host.hidden=!c;if(!c)return;const p=storedProvenance(c,deck);const dl=make('dl');for(const [label,value] of [['Origin',p.origin||'Not specified'],['Exported via',p.exportedVia],['Author',p.author],['Source',p.source],['Licence',p.licence],['Copyright',p.copyright],['Attribution',p.attribution],['Original deck',p.sourceDeck],['Deck description',p.description],['Original note GUID',p.noteGuid],['Original note type',p.noteType],['Original card template',p.cardTemplate],['Previous exporters',p.exportHistory?.join('\n')],['Tags',c.tags]])if(value){const dd=make('dd');appendLinkedText(dd,value);dl.append(make('dt',label),dd);}if(p.fields?.length){const extra=make('details');extra.append(make('summary','Additional original fields'));const original=make('dl');for(const f of p.fields){const dd=make('dd');appendLinkedText(dd,f.value);original.append(make('dt',f.name),dd);}extra.append(original);host.append(dl,extra);}else host.append(dl);}
function showCard(){stagedPersonalNotes=[];release();$('libraryCardWorkspace').hidden=false;$('libraryCardStudy').disabled=!browsed.deck.cards.length;$('libraryCardExport').disabled=!browsed.deck.cards.length;$('libraryCardPdf').disabled=!browsed.deck.cards.length;$('libraryCardOcr').hidden=!!browsed.deck.bundle;$('libraryCardOcr').disabled=!browsed.deck.cards.length;$('libraryCardIndex').disabled=false;renderCardList({follow:true});$('libraryCardFields').replaceChildren();const {deck,assets}=browsed,c=deck.cards[index];renderCardProvenance(c,deck);$('libraryCardTitle').textContent=deck.name;$('libraryCardStatus').textContent=deck.bundle?'Protected bundled deck — make an editable copy to change cards.':'Saved card layout and media.';$('libraryCardTotal').textContent=`of ${deck.cards.length}`;$('libraryCardIndex').max=Math.max(1,deck.cards.length);$('libraryCardIndex').value=index+1;$('libraryCardPrev').disabled=index===0;$('libraryCardNext').disabled=index>=deck.cards.length-1;$('libraryPreviewNotes').disabled=!c;$('libraryCardEdit').disabled=!c;$('libraryCardDelete').disabled=!c;const original=!deck.bundle&&!deck.projectSnapshot&&!!c?.ankiIdentity?.recipe;$('libraryNoteFields').hidden=!original||needsFieldEditor(c?.ankiIdentity);$('libraryNoteAdd').hidden=!!deck.bundle||!!deck.projectSnapshot;$('libraryCardEdit').textContent=needsFieldEditor(c?.ankiIdentity)?'Edit note':'Edit card';for(const id of ['libraryCardAdd','libraryCardAddBottom'])$(id).disabled=!!deck.bundle;for(const id of ['libraryCardAdd','libraryCardAddBottom','libraryCardEdit','libraryCardDelete'])$(id).hidden=!!deck.bundle;$('libraryCardPreview').hidden=false;$('libraryCardEditArea').hidden=true;$('libraryCardFront').replaceChildren();$('libraryCardAnswer').replaceChildren();for(const id of ['libraryCutFront','libraryCutBack']){$(id).replaceChildren();$(id).hidden=true;}if(c){if(matchMedia('(max-width:900px)').matches&&$('libraryCardWorkspace').dataset.cardView!=='preview')return;const map=new Map(assets.map(a=>[a.filename,a.blob]));if(deck.bundle){if(!matchMedia('(max-width:900px)').matches||$('libraryCardWorkspace').dataset.cardView==='preview')void loadCardPreview(deck,c);}else{const look={card:c,noteStyles:deck.noteStyles};renderSide($('libraryCardFront'),c.front,map,c.frontTokens,urls,false,look);renderSide($('libraryCardAnswer'),c.back,map,c.backTokens,urls,false,{...look,back:true});if(!deck.projectSnapshot)showCutButtons(c,map);}}else $('libraryCardFront').textContent='No cards yet.';}
// Below each side: one button for every picture on it. Clicking the picture works too.
function showCutButtons(c,map){
 for(const [side,host,bar] of [['front','libraryCardFront','libraryCutFront'],['back','libraryCardAnswer','libraryCutBack']]){
  const pictures=cuttableImages(c,[side]).filter(i=>map.has(i.filename));
  for(const i of pictures){const b=button('',()=>cutImage(c,i.filename)),thumb=make('img'),url=URL.createObjectURL(map.get(i.filename));urls.add(url);thumb.src=url;thumb.alt='';b.append(thumb,make('span',pictures.length>1?`✂ Make cards from image ${pictures.indexOf(i)+1}`:'✂ Make cards from this image'));$(bar).append(b);}
  $(bar).hidden=!pictures.length;
  for(const root of [$(host),...[...$(host).querySelectorAll('.nlnRichCard')].map(n=>n.shadowRoot)])for(const n of root.querySelectorAll('[data-local-image]'))if(!n.closest('a')){n.style.cursor='zoom-in';n.title='Make cards from this image';}
 }
}
async function cutImage(c,filename){
 if(!browsed||draft||browsed.deck.bundle||browsed.deck.projectSnapshot)return;const {deck}=browsed;
 const r=await cutCardImages({deckId:deck.id,cardId:c.id,filename});if(!r)return;
 browsed=await readLibraryDeck(deck.id);index=Math.max(0,browsed.deck.cards.findIndex(x=>r.open?x.id===r.open:x.logicalId===r.logicalId));$('libraryCardSearch').value='';showCard();
 $('libraryCardList').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});if(!r.open)$('libraryCardStatus').textContent=savedMessage(r)+(r.count?' The original is unchanged. Cards without an answer say “Transcription pending”; Open OCR Reader can fill them in.':'');
}
async function loadCardPreview(deck,c){const ticket=previewEpoch,still=()=>ticket===previewEpoch&&browsed?.deck.revision===deck.revision&&browsed.deck.cards[index]?.id===c.id&&document.body.dataset.view==='cards';try{const look={card:c,noteStyles:deck.noteStyles};renderSide($('libraryCardFront'),c.front,new Map(),c.frontTokens,urls,true,look);renderSide($('libraryCardAnswer'),c.back,new Map(),c.backTokens,urls,true,{...look,back:true});const map=await mediaForCard(deck.id,c,deck.revision,{deferVideo:true});if(!still())return;stopMediaPlayback();const opts={...look,loadVideo:async name=>(await mediaForCard(deck.id,c,deck.revision,{onlyName:name})).get(name)};renderSide($('libraryCardFront'),c.front,map,c.frontTokens,urls,false,opts);renderSide($('libraryCardAnswer'),c.back,map,c.backTokens,urls,false,{...opts,back:true});}catch(e){if(!still())return;$('libraryCardStatus').textContent='Media unavailable: '+e.message;$('libraryCardAnswer').append(button('Retry loading media',()=>loadCardPreview(deck,c)));}}
async function editCard(isNew){
  if(browsed.deck.bundle)return;
  if(!isNew&&needsFieldEditor(browsed.deck.cards[index]?.ankiIdentity))return editNoteFields();
  const mod=await builder(),c=browsed.deck.cards[index];adding=isNew;stagedPersonalNotes=[];$('libraryEditNotes').textContent='Personal notes';
  $('libraryCardStatus').textContent=isNew?'Adding a new card.':'Editing card '+(index+1)+'.';
  // Seed only a newly created draft, never an existing card or a re-render.
  draft={front:isNew?[{kind:'text',text:''}]:cardTokens(c,'front'),back:isNew?[{kind:'text',text:''}]:cardTokens(c,'back')};$('libraryCreateReverse').checked=false;$('libraryReverseOption').hidden=!isNew;$('librarySiblingNotice').hidden=true;if(!isNew&&c.ankiIdentity?.recipe){const others=browsed.deck.cards.filter(x=>x.id!==c.id&&x.ankiIdentity?.guid===c.ankiIdentity.guid);if(others.length){$('librarySiblingNotice').hidden=false;$('librarySiblingNotice').textContent='This card shares content with '+others.length+' other card(s). Changes to shared fields also update those cards. Some complex template edits cannot be exported with original Anki identities.';}}
  draftAssets=new Map(browsed.assets.map(a=>[a.filename,a.blob]));
  tpDraft=Object.fromEntries(['front','back'].map(side=>[side,inflateCardBlocks(draft[side],isNew?null:c?.tpEditor?.[side])]));
  tpPanels={mod,serial:0,grouping:{front:null,back:null}};tpEditing=null;showEditSide('front');renderDraft(mod);$('libraryCardEditArea').scrollIntoView({block:'start'});
}
// Fields are the source of every card of an Anki note, so they are edited as a
// whole. Used for cloze, typed-answer and occlusion notes, and on request.
async function reopenAfterNote(guid,ord,message){browsed=await readLibraryDeck(browsed.deck.id);const cards=browsed.deck.cards,at=cards.findIndex(c=>c.ankiIdentity?.guid===guid&&(ord===null||c.ankiIdentity.ord===ord)),any=cards.findIndex(c=>c.ankiIdentity?.guid===guid);index=Math.max(0,at>=0?at:any);$('libraryCardSearch').value='';$('libraryCardWorkspace').dataset.cardView='preview';showCard();$('libraryCardStatus').textContent=message;}
function editNoteFields(){const {deck,assets}=browsed,a=deck.cards[index].ankiIdentity,count=deck.cards.filter(c=>c.ankiIdentity?.guid===a.guid).length;
  openNoteEditor({identity:a,cardCount:count,assets,save:async(fields,files)=>{const r=await saveNoteFields(deck,a.guid,fields,files);await reopenAfterNote(a.guid,a.ord,'Note saved. '+(r.added||r.removed?`${r.added} card(s) added, ${r.removed} removed; removed cards keep their archived history.`:'All of its cards were updated.'));}});}
function addAnkiNote(){if(!browsed||browsed.deck.bundle||browsed.deck.projectSnapshot)return;const {deck,assets}=browsed;
  openNoteEditor({assets,save:async(fields,files,kind,tags)=>{const r=await addNote(deck,kind,fields,files,tags);await reopenAfterNote(r.guid,0,`Note added with ${r.added} card(s).`);}});}
let tpDisabledControls=[];
function setTpBusy(value){
  tpBusy=value;
  if(value){tpDisabledControls=[...$('libraryCardEditArea').querySelectorAll('button,input,textarea,select')].map(e=>[e,e.disabled]);for(const [e] of tpDisabledControls)e.disabled=true;}
  else{for(const [e,disabled] of tpDisabledControls)e.disabled=disabled;tpDisabledControls=[];}
}
// Confirm destructive draft changes before mutating any block or attachment.
function requestBlockRemoval(title,message,label){
  const dialog=$('libraryRemoveDialog'),cancel=$('libraryRemoveCancel');
  $('libraryRemoveTitle').textContent=title;
  $('libraryRemoveMessage').textContent=message;
  $('libraryRemoveConfirm').textContent=label;
  dialog.returnValue='cancel';
  return new Promise((resolve,reject)=>{
    const onCancel=e=>{e.preventDefault();dialog.close('cancel');};
    const cleanup=()=>{dialog.removeEventListener('cancel',onCancel);dialog.removeEventListener('close',onClose);};
    const onClose=()=>{cleanup();resolve(dialog.returnValue==='remove');};
    dialog.addEventListener('cancel',onCancel);dialog.addEventListener('close',onClose);
    try{dialog.showModal();cancel.focus();}catch(e){cleanup();reject(e);}
  });
}
function removalButton(label,action,{whole=false,component=''}={}){
  const b=button(label,async()=>{
    const current=draft;
    if(!current||tpBusy)return;
    const message=whole?'This removes the entire selected block, including its associated text, images and audio.':`This removes only the selected ${component}, leaving the other contents of the block unchanged.`;
    if(await requestBlockRemoval(whole?'Remove block?':`Remove ${component}?`,message,whole?'Remove block':`Remove ${component}`)){
      if(draft===current&&!tpBusy)action();
    }
  });
  b.classList.add('libraryRemoveAction');return b;
}
function blockActions(item,blocks,b,i){
  const actions=make('div');actions.className='libraryBlockActions';
  const visible=visibleBlocks(blocks);
  for(const [delta,label] of [[-1,'Move up'],[1,'Move down']]){
    const move=button(label,()=>{if(moveCardBlock(blocks,b,delta))renderDraft();});
    move.disabled=i+delta<0||i+delta>=visible.length;actions.append(move);
  }
  actions.append(removalButton('Remove block',()=>{removeCardBlock(blocks,b);renderDraft();},{whole:true}));item.append(actions);
}
function mountBlockMedia(item,b,t,remove){
  const preview=make('div');preview.className='libraryToken';const generated=b.kind==='tp'&&b.generated.has(t),name=t.kind==='image'?'image':/\.mp4$/i.test(t.filename||'')?'video':'audio';
  const label=make('span',`${generated?'Generated ':b.kind==='tp'?'Existing ':''}${name}`);label.className='attachmentName';
  const body=make('div');renderSide(body,'',draftAssets,[t],urls);preview.append(label,body,removalButton(b.kind==='tp'?'Remove '+name:'Remove',remove,{component:name,whole:b.kind!=='tp'}));item.append(preview);
}
function renderDraft(mod=tpPanels?.mod){
  release();$('libraryCardStudy').disabled=true;$('libraryCardExport').disabled=true;$('libraryCardPdf').disabled=true;$('libraryCardOcr').disabled=true;$('libraryCardWorkspace').hidden=true;$('libraryCardPreview').hidden=true;$('libraryCardEditArea').hidden=false;
  const host=$('libraryCardFields');host.replaceChildren();if(mod)tpPanels.mod=mod;
  for(const id of ['libraryCardPrev','libraryCardNext','libraryCardIndex','libraryCardAdd','libraryCardAddBottom','libraryCardEdit','libraryCardDelete'])$(id).disabled=true;
  for(const side of ['front','back']){
    const sec=make('section');sec.className='cardSideEditor';sec.dataset.side=side;sec.append(make('h3',side==='front'?'Front — Question':'Back — Answer'));host.append(sec);
    const blocks=tpDraft[side];const count=make('p',`${attachmentCount(blocks)} attachments · additions limited to 8 per side · up to ${MAX_BLOCKS} layout blocks/tokens`);count.className='fieldHelp';sec.append(count);
    const visible=visibleBlocks(blocks),grouping=tpPanels.grouping[side];
    if(!visible.length)sec.append(make('p','No content yet. Choose a block type above.'));
    let advanced;
    if(visible.some(groupableBlock)){
      advanced=make('details');advanced.className='libraryAdvancedEditing';advanced.open=!!grouping;advanced.append(make('summary','Advanced editing'));
      const groupingBar=make('div');groupingBar.className='libraryActions libraryGroupControls';
      if(!grouping){groupingBar.append(button('Group existing blocks',()=>{tpPanels.grouping[side]=new Set();renderDraft();}));}
      else{
        for(const b of grouping)if(!visible.includes(b))grouping.delete(b);
        const help=make('p','Select adjacent text and media (or an existing Toki Pona block and media) to keep them together. A selected text becomes the Latin source. No media is regenerated.');help.className='fieldHelp';advanced.append(help);
        groupingBar.append(button('Create Toki Pona block from selection',()=>{
          groupCardBlocks(blocks,grouping,{validateSource:mod.validateLibraryTpSource});tpPanels.grouping[side]=null;renderDraft();
        },true),button('Cancel grouping',()=>{tpPanels.grouping[side]=null;renderDraft();}));
      }
      advanced.append(groupingBar);
    }
    visible.forEach((b,i)=>{
      const item=make('section');item.className='libraryContentBlock';item.dataset.blockKind=b.kind==='tp'?'tp':b.tokens[0].kind;sec.append(item);
      const t=b.tokens[0],label=b.kind==='tp'?'Toki Pona':t.kind==='text'?'Text':t.kind==='br'?'Line break':t.kind==='image'?'Image':t.kind==='url'?'URL':/\.mp4$/i.test(t.filename||'')?'Video':'Audio';
      item.append(make('strong',`${i+1}. ${label}`));blockActions(item,blocks,b,i);
      if(grouping&&groupableBlock(b)){
        const label=make('label'),check=make('input');check.type='checkbox';check.checked=grouping.has(b);check.setAttribute('aria-label',`Select ${side} block ${i+1} for grouping`);check.addEventListener('change',()=>{if(check.checked)grouping.add(b);else grouping.delete(b);});label.append(check,document.createTextNode(' Select for Toki Pona block'));item.append(label);
      }
      if(b.kind==='tp'){
        for(const [n,t] of b.tokens.filter(t=>t.kind==='text'&&t!==b.latin).entries()){
          const label=make('label','Text '+(n+1)+' in this block'),field=make('textarea');field.value=t.text;field.setAttribute('aria-label',`${side} group ${i+1} text ${n+1}`);field.addEventListener('input',()=>{t.text=field.value;});label.append(field);item.append(label,removalButton('Remove text '+(n+1),()=>{removeBlockToken(b,t);renderDraft();},{component:'text'}));
        }
        item.append(button('Add text to block',()=>{addBlockText(b);renderDraft();}));
        if(!b.panel){
          const key=side+'_'+(++tpPanels.serial);
          b.panel=mod.mountLibraryTpGenerator(item,key,{source:b.source,settings:b.settings,showLatin:b.showLatin,
            copyText:()=>tokenText(b.tokens.some(t=>t.kind==='text'&&t!==b.latin)?b.tokens.filter(t=>t.kind==='text'&&t!==b.latin).flatMap(t=>[t,{kind:'br'}]):blocks.filter(x=>x.kind==='raw'&&x.tokens[0].kind==='text').flatMap(x=>[...x.tokens,{kind:'br'}])),
            onGenerate:async(kind,g,status)=>{
              if(working||tpBusy)return;working=true;setTpBusy(true);
              const current=draft;
              try{
                await mod.generateLibraryTpMedia(kind,{source:g.source,settings:g.settings},async result=>{
                  if(draft!==current||!blocks.includes(b))throw Error('Card editor closed.');
                  const tokenKind=result.kind==='png'?'image':'sound';
                  const exists=b.tokens.some(t=>t.kind===tokenKind);
                  if(!exists&&attachmentCount(blocks)>=8)throw Error('Eight attachments per side. Remove an existing attachment first.');
                  // Stage the replacement: neither the old media nor its
                  // metadata is removed if the combined layout exceeds limits.
                  const staged={...b,tokens:[...b.tokens],generated:new Map(b.generated)};
                  replaceBlockMedia(staged,result);
                  validTokens(blocks.flatMap(x=>x===b?staged.tokens:x.tokens));
                  draftAssets.set(result.filename,result.blob);b.tokens=staged.tokens;b.generated=staged.generated;
                },m=>{status.textContent=m;});
              }finally{setTpBusy(false);working=false;if(draft===current)renderDraft();}
            }});
        }else item.append(b.panel.panel);
        b.panel.panel.setAttribute('aria-label',(side==='front'?'Front':'Back')+' Latin Toki Pona');
        const mediaSection=make('div');mediaSection.className='sideMedia';
        if(b.tokens.some(t=>['image','sound'].includes(t.kind))){const help=make('p','These media belong to this block. Move the block to move them together, or remove an individual image or audio.');help.className='fieldHelp';mediaSection.append(help);}
        for(const m of b.tokens.filter(t=>['image','sound'].includes(t.kind)))mountBlockMedia(mediaSection,b,m,()=>{removeBlockToken(b,m);renderDraft();});
        item.append(mediaSection);
      }else if(t.kind==='text'){
        const field=make('textarea');field.value=t.text;field.setAttribute('aria-label',`${side} text ${i+1}`);if(hasSitelen(t.text))void ensureCardFont();field.addEventListener('input',()=>{t.text=field.value;if(hasSitelen(t.text))void ensureCardFont();});const mode=make('select');mode.setAttribute('aria-label',`${side} text ${i+1} format`);for(const [v,label] of [['plain','Plain text'],['markdown','Markdown']]){const opt=make('option',label);opt.value=v;mode.append(opt);}mode.value=t.format||'plain';mode.addEventListener('change',()=>{if(mode.value==='markdown')t.format='markdown';else delete t.format;});item.append(mode,field);
      }else if(t.kind==='br'){item.classList.add('libraryBreak');}
      else if(t.kind==='url'){if(!b.urlPanel)b.urlPanel=urlEditor(t,v=>{b.tokens[0]=v;b.urlPanel=null;renderDraft();});item.append(b.urlPanel);}
      else{const mediaSection=make('div');mediaSection.className='sideMedia';mountBlockMedia(mediaSection,b,t,()=>{removeCardBlock(blocks,b);renderDraft();});item.append(mediaSection);}
    });
    const makeAddMenu=()=>{const menu=make('details');menu.className='libraryAddMenu';const summary=make('summary','+ Add block');summary.setAttribute('aria-label','Add block to '+side);menu.append(summary);menu.addEventListener('toggle',()=>{if(!menu.open)for(const editor of menu.querySelectorAll('.urlBlockEditor'))editor.stopPreview?.();});summary.addEventListener('click',()=>{if(!menu.open)for(const other of sec.querySelectorAll('.libraryAddMenu'))if(other!==menu)other.open=false;});const controls=make('div');controls.className='libraryActions libraryBlockAdd';menu.append(controls);
    controls.append(button('Add text',()=>{appendBlock(blocks,rawBlock({kind:'text',text:''}));renderDraft();}),button('Add Toki Pona',()=>{appendBlock(blocks,tpBlock());renderDraft();}),button('Add line break',()=>{if(blocks.length>=MAX_BLOCKS)throw Error('Block limit reached.');blocks.push(rawBlock({kind:'br'}));renderDraft();}));
    controls.append(button('Add URL',()=>{if(tpPanels.pendingUrl?.[side])return;const editor=urlEditor(null,v=>{appendBlock(blocks,rawBlock(v));delete tpPanels.pendingUrl[side];renderDraft();});const cancel=button('Cancel URL',()=>{delete tpPanels.pendingUrl[side];renderDraft();});tpPanels.pendingUrl??={};tpPanels.pendingUrl[side]={editor,cancel};controls.after(editor,cancel);}));
    for(const kind of ['image','audio','video']){
      const input=make('input');input.type='file';input.hidden=true;input.accept=kind==='image'?'.png,.jpg,.jpeg,.webp,.gif':kind==='video'?'.mp4':'.wav,.mp3,.m4a,.ogg,.oga,.opus';
      input.addEventListener('change',()=>void run(async()=>{
        const file=input.files[0];if(!file)return;
        if(attachmentCount(blocks)>=8)throw Error('Eight attachments per side. Remove an existing attachment first.');
        if(file.size>(kind==='image'?5:10)*1024*1024)throw Error('File exceeds media size limit.');
        const bytes=new Uint8Array(await file.arrayBuffer());const ext=file.name.split('.').at(-1).toLowerCase();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');const filename=`tp_nln_user_${hash}.${ext==='jpeg'?'jpg':ext}`;
        const v=await validateMedia(filename,bytes);if(!v.blob.type.startsWith(kind+'/'))throw Error('Unexpected media type.');
        appendBlock(blocks,rawBlock(kind==='image'?{kind:'image',filename,alt:file.name.slice(0,240)}:{kind:'sound',filename}));draftAssets.set(filename,v.blob);renderDraft();
      }));controls.append(input,button('Add '+kind+' (file)',()=>input.click()));
    }
    return menu;};const topMenu=makeAddMenu();topMenu.open=!visible.length||!!tpPanels.pendingUrl?.[side];if(tpPanels.pendingUrl?.[side])topMenu.append(tpPanels.pendingUrl[side].editor,tpPanels.pendingUrl[side].cancel);sec.insertBefore(topMenu,count);if(visible.length)sec.append(makeAddMenu());
    if(advanced)sec.append(advanced);
  }
}
function saveTpDraft(){
  for(const side of ['front','back'])if(tpPanels.pendingUrl?.[side]||tpDraft[side].some(b=>b.urlPanel?.hasChanges?.())){showEditSide(side);throw Error('Apply or cancel the pending URL change on the '+side+' before saving.');}
  const metadata={};
  for(const side of ['front','back']){const result=serializeCardBlocks(tpDraft[side]);draft[side]=result.tokens;metadata[side]=result.metadata;}
  // Use the identical strict validator employed on backup restoration.
  return tpPanels.mod.validateLibraryBackupEditor(metadata,draft);
}
// Another window, usually the OCR Reader, may have saved other cards meanwhile.
// Continue on the newest deck unless this very card was changed there too.
async function rebaseOpenCard(){
 const old=browsed.deck,latest=(await listDecks()).find(d=>d.id===old.id);if(!latest||latest.revision===old.revision||old.bundle)return;
 const next=await readLibraryDeck(old.id),was=old.cards[index];
 if(!adding){const pos=next.deck.cards.findIndex(c=>c.id===was?.id);if(pos<0||JSON.stringify(next.deck.cards[pos])!==JSON.stringify(was))throw Error('This card was also changed in another window, for example the OCR Reader. Nothing was overwritten. Copy your changes, cancel, and open the card again.');index=pos;}
 browsed=next;
}
async function commitCard(remove=false,{keepList=false}={}){await rebaseOpenCard();const {deck}=browsed;if(deck.bundle)return false;const cards=deck.cards.map(c=>({...c,frontTokens:cardTokens(c,'front'),backTokens:cardTokens(c,'back')}));let removedPersonalId=null,newPersonalLogicalId=null;if(remove){if(!confirm(`Delete card ${index+1} and its personal notes and recordings? Its previous review history is archived.`))return false;removedPersonalId=cards[index].id;cards.splice(index,1);}else{const tpEditor=saveTpDraft(),f=validTokens(draft.front),b=validTokens(draft.back);if(!contentful(f)||!contentful(b)){const side=!contentful(f)?'front':'back';showEditSide(side);throw Error('Add text or media to the '+side+' before saving.');}if(adding){const sid=JSON.stringify(['note',crypto.randomUUID()]);cards.push({logicalId:JSON.stringify([sid,'general']),siblingId:sid,type:'general',label:'General card',moduleId:'',provenance:{origin:APPLICATION_URL},frontTokens:f,backTokens:b,tpEditor});index=cards.length-1;newPersonalLogicalId=cards[index].logicalId;if($('libraryCreateReverse').checked)cards.push({logicalId:JSON.stringify([sid,'general-reverse']),siblingId:sid,type:'general-reverse',label:'Reverse card',moduleId:'',provenance:{origin:APPLICATION_URL},frontTokens:b,backTokens:f,tpEditor:{front:tpEditor.back,back:tpEditor.front}});}else cards[index]={...cards[index],frontTokens:f,backTokens:b,tpEditor};}$('libraryCardStatus').textContent='Saving card and media…';await saveLibraryCards(deck,cards,remove?browsed.assets:[...draftAssets].map(([filename,blob])=>({filename,blob})),{newPersonalBlocks:newPersonalLogicalId?stagedPersonalNotes:null,newPersonalLogicalId,deletePersonalCardId:removedPersonalId});stagedPersonalNotes=[];draft=null;draftAssets=null;tpDraft=null;tpPanels=null;tpEditing=null;browsed=await readLibraryDeck(deck.id);index=Math.max(0,Math.min(index,browsed.deck.cards.length-1));if(!keepList)$('libraryCardWorkspace').dataset.cardView='preview';showCard();$('libraryCardStatus').textContent='Saved locally.';return true;}
function cleanName(s){return s.replace(/[^A-Za-z0-9_-]+/g,'-')||'deck';}
let downloadController=null;
async function downloadAll(id){if(downloadController)throw Error('A media download is already running. Cancel it or finish it first.');downloadController=new AbortController();const cancel=$('libraryCancelMedia');cancel.hidden=false;$('libraryCancelExportMedia').hidden=false;try{await completeBundledMedia(id,{signal:downloadController.signal,notify:(a,b)=>{const m=`Downloading media ${a} / ${b}…`;$('libraryExportStatus').textContent=m;report(m);}});}finally{downloadController=null;cancel.hidden=true;$('libraryCancelExportMedia').hidden=true;}}
async function exportDeck(id,format){assertBundleActive(id);if(!['history','project'].includes(format))await downloadAll(id);const {deck,assets}=await readLibraryDeck(id,{complete:!['history','project'].includes(format)});if(format==='pdf'){const {buildDeckPdf}=await import('./anki-pdf-export.js?v=121');const result=await buildDeckPdf({deck,assets,cardTokens,options:{paper:$('libraryPdfPaper').value,orientation:$('libraryPdfOrientation').value,ratio:Number($('libraryPdfRatio').value)},notify:(n,total)=>{$('libraryExportStatus').textContent=`Creating PDF: card ${n} of ${total}…`;}});downloadBlob(result.blob,cleanName(deck.name)+'.pdf');return result;}if(format==='backup'){const mod=await builder(),snapshot=await readLibraryBackup(id);const blob=await buildEditableBackup(snapshot,{validateProject:mod.validateLibraryBackupProject,validateEditor:mod.validateLibraryBackupEditor});downloadBlob(blob,cleanName(deck.name)+'-complete-backup.zip');return;}if(format==='history'){downloadBlob(new Blob([JSON.stringify(await exportHistory(id),null,2)],{type:'application/json'}),cleanName(deck.name)+'-review-history.json');return;}if(format==='project'){await (await builder()).exportLibraryProject(id);return;}if(format==='zip'){const manifest=await loadInterchangeManifest(),result=await buildStoredStudyZip({deck,assets,manifest});downloadBlob(result.blob,cleanName(deck.name)+'.zip');return;}if(format==='apkg-history'){const old=deck.cards.filter(c=>c.ankiIdentity&&!c.ankiState&&c.packageTemplate).length;if(old&&!confirm(`${old} cards were imported by an earlier version of this page, which did not store their Anki card numbers. If they are still in your Anki, the exported history will not reach them.\n\nTo fix this, first export the deck from Anki with “Include scheduling information”, import that file here, select this deck as the destination, and choose “Add study progress only”. Your reviews here are kept.\n\nExport anyway?`))throw Error('Export cancelled. Nothing was changed.');}
 const manifest=await loadInterchangeManifest();let plan=await planApkgExport(deck,{converted:format==='apkg-converted',study:format==='apkg-history'?await readLibraryBackup(id):null});
 if(plan.issues.length){const count=kind=>plan.issues.filter(i=>i.kind===kind),convert=count('convertible'),blocked=count('blocked'),lines=[];
  if(convert.length)lines.push(`${convert.length} card(s) will be exported as simple front/back cards. In Anki they appear as new notes, not as updates.${plan.history?' They keep their schedule and reviews.':''}`);
  if(blocked.length)lines.push(`${blocked.length} card(s) will be left out because they contain content that may not be exported.`);
  const examples=plan.issues.slice(0,4).map(i=>`• Card ${i.index+1} (${i.label}): ${i.reason}`).join('\n');
  if(!confirm(lines.join('\n')+'\n\n'+examples+(plan.issues.length>4?`\n• and ${plan.issues.length-4} more`:'')+'\n\nExport the deck this way?'))throw Error('Export cancelled. Nothing was changed.');
  plan=await resolveApkgIssues(plan);}
 const result=await buildDeckApkg(plan,{deck,assets,manifest});downloadBlob(result.blob,cleanName(deck.name)+(plan.history?'-with-history':'')+'.apkg');if(plan.history)showAnkiSearch(result.noteIds);return plan.history?`Exported ${result.cardCount} cards with ${result.reviewCount} reviews. Follow the steps below before you import the file in Anki.`:`Exported ${result.cardCount} cards without study history.`;}
// Anki search text that finds exactly the notes in the exported file, in parts
// that fit Anki's search box.
function showAnkiSearch(ids){
  const host=$('libraryAnkiSearch'),size=2000,parts=Math.ceil(ids.length/size);host.replaceChildren();host.hidden=!ids.length;
  for(let i=0;i<parts;i++){const text='nid:'+ids.slice(i*size,(i+1)*size).join(','),row=make('div'),box=make('input');row.className='libraryActions';box.type='text';box.readOnly=true;box.value=text;box.setAttribute('aria-label',`Anki search text ${i+1} of ${parts}`);box.addEventListener('focus',()=>box.select());
    const copy=make('button',parts>1?`Copy search text ${i+1} of ${parts}`:'Copy search text');copy.type='button';copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(text);copy.textContent='Copied';}catch{box.focus();box.select();}});row.append(copy,box);host.append(row);}
}
async function openExport(id,pdfOnly=false){exportTarget=id;await ensureBundledDeck(id,{notify:report});const {deck}=await readLibraryDeck(id,{complete:false});$('libraryExportName').textContent=deck.name;$('libraryExportStatus').textContent='';$('libraryPdfOptions').hidden=true;$('libraryAnkiSteps').hidden=pdfOnly;showAnkiSearch([]);$('libraryExportChoices').hidden=false;const host=$('libraryExportChoices');host.replaceChildren();for(const [format,label] of [['apkg-history','Anki deck with my study history (.apkg)'],['apkg','Anki deck for sharing, without study history (.apkg)'],...(deck.cards.some(c=>c.ankiIdentity||c.packageTemplate||c.legacyAnkiIdentity)?[['apkg-converted','Anki deck as an independent copy: new simple cards, no history (.apkg)']]:[]),['zip','Portable study ZIP (no study history)'],['pdf','PDF (front and back)'],['backup','Complete deck backup for this site (ZIP: study history, personal notes, card preferences)'],['history','Review history JSON']]){const b=button(label,async()=>{if(format==='pdf'){host.hidden=true;$('libraryPdfOptions').hidden=false;$('libraryExportStatus').textContent='';return;}$('libraryExportStatus').textContent='Preparing export…';if(format==='apkg-converted'&&!confirm('Create an independent Anki deck? This intentionally assigns new external identities and uses basic templates. It will not update the original Anki notes.'))return;const message=await exportDeck(id,format);$('libraryExportStatus').textContent=typeof message==='string'?message:'Export ready.';});b.disabled=!deck.cards.length&&['apkg','apkg-history','apkg-converted','zip','pdf'].includes(format);host.append(b);}if(pdfOnly){if(!deck.cards.length)throw Error('This deck has no cards to export.');host.hidden=true;$('libraryPdfOptions').hidden=false;}$('libraryExportDialog').showModal();}
const TP_CURRICULUM_PREF='tp_anki_language_curriculum_options_v1';
let creatingDeck=false;
function tpCurriculumOptions(){return Object.fromEntries([...$('libraryTpOptions').querySelectorAll('[data-tp-curriculum]')].map(e=>[e.dataset.tpCurriculum,e.checked]));}
function syncTpCurriculumOptions(){const o=tpCurriculumOptions();$('libraryTpOptions').hidden=$('libraryNewKind').value!=='toki-pona';$('libraryImageFolderOptions').hidden=$('libraryNewKind').value!=='png-folder';for(const e of $('libraryTpOptions').querySelectorAll('[data-tp-curriculum]'))e.disabled=(e.dataset.tpCurriculum==='listening'&&!o.audio)||(['wordToMeaning','meaningToWord','examples'].includes(e.dataset.tpCurriculum)&&!o.vocabulary);}
function restoreTpCurriculumOptions(){let o={};try{o=JSON.parse(localStorage.getItem(TP_CURRICULUM_PREF)||'{}')||{};}catch{}for(const e of $('libraryTpOptions').querySelectorAll('[data-tp-curriculum]'))e.checked=o[e.dataset.tpCurriculum]!==false;syncTpCurriculumOptions();}
function wireTpCurriculumDialog(){const dialog=$('libraryNewDialog');$('libraryNewKind').addEventListener('change',syncTpCurriculumOptions);$('libraryImageFolder').addEventListener('change',()=>{const files=Array.from($('libraryImageFolder').files),n=files.filter(f=>/\.png$/i.test(f.name)).length;$('libraryImageFolderCount').textContent=`${n} PNG image${n===1?'':'s'} selected; ${files.length-n} other file(s) ignored.`;});$('libraryTpOptions').addEventListener('change',()=>{syncTpCurriculumOptions();try{localStorage.setItem(TP_CURRICULUM_PREF,JSON.stringify(tpCurriculumOptions()));}catch{}});dialog.addEventListener('cancel',e=>{if(creatingDeck)e.preventDefault();});$('libraryNewCancelGeneration').addEventListener('click',()=>{void builder().then(b=>b.cancelTokiPonaCreation());});}
// A cancelled dialog must never reach either restore/commit pathway.
function requestRestoreOptions(file,isZip){
  const dialog=$('libraryRestoreDialog'),review=$('libraryRestoreReview');
  $('libraryRestoreName').textContent=file.name;
  $('libraryRestoreReviewOptions').hidden=!isZip;
  $('libraryRestoreLegacyHint').hidden=isZip;
  review.checked=true;
  dialog.returnValue='cancel';
  return new Promise((resolve,reject)=>{
    const onCancel=e=>{e.preventDefault();dialog.close('cancel');};
    const cleanup=()=>{dialog.removeEventListener('cancel',onCancel);dialog.removeEventListener('close',onClose);};
    const onClose=()=>{cleanup();resolve(dialog.returnValue==='restore'?{restoreReview:isZip&&review.checked}:null);};
    dialog.addEventListener('cancel',onCancel);
    dialog.addEventListener('close',onClose);
    try{dialog.showModal();$('libraryRestoreCancel').focus();}catch(e){cleanup();reject(e);}
  });
}
async function restoreLibraryFile(file){
  const isZip=/\.zip$/i.test(file.name);
  const options=await requestRestoreOptions(file,isZip);
  if(!options){report('Restoration cancelled. No deck was imported.');return;}
  if(isZip){
    if(!file.size||file.size>128*1024*1024)throw Error('Backup ZIP must be 1 byte to 128 MiB.');
    report('Validating editable backup and media…');
    const mod=await builder();
    const {prepared,review}=await prepareEditableBackup(new Uint8Array(await file.arrayBuffer()),{validateProject:mod.validateLibraryBackupProject,validateEditor:mod.validateLibraryBackupEditor,restoreReview:options.restoreReview});
    if(prepared.projectSnapshot){if(!confirm('This older backup also contains a separate generator project. Restore the saved cards, media and selected study history into the unified editor? The old generator project will not be restored; keep the original backup if you need it.'))return;delete prepared.projectSnapshot;}const saved=await saveRestoredBackup(prepared,review);
    await refresh();await openDeck(saved.id);report('Restored as a new independent editable deck.');
  }else{
    const id=await (await builder()).createLibraryProject(null,'general',file);
    await refresh();await openDeck(id);
  }
}
export async function initLibrary(previousWorkspace=null){if(wired)return;wired=true;wireTpCurriculumDialog();const on=(id,fn)=>$(id).addEventListener('click',()=>void run(fn));on('tabLibrary',showLibrary);wireNoteEditor();on('libraryNoteFields',editNoteFields);on('libraryNoteAdd',addAnkiNote);on('libraryCardInfo',()=>{if(browsed){assertBundleActive(browsed.deck.id);showDeckInfoDialog(browsed.deck);}});on('libraryCardBack',async()=>{if(draft){if(!confirm('Discard unsaved card changes (including notes on a new card) and return to My decks?'))return;draft=null;draftAssets=null;tpDraft=null;tpPanels=null;tpEditing=null;}await showLibrary();});on('libraryRefresh',async()=>{await refresh();try{await discoverBundledDecks();}catch(e){report(e.message);}await refreshAvailableDecks();});$('libraryCancelMedia').addEventListener('click',()=>downloadController?.abort());$('libraryCancelExportMedia').addEventListener('click',()=>downloadController?.abort());on('libraryNew',()=>{$('libraryNewName').value='';$('libraryNewKind').value='blocks';$('libraryImageFolder').value='';$('libraryImageFolderCount').textContent='';restoreTpCurriculumOptions();$('libraryNewStatus').textContent='';$('libraryNewDialog').showModal();});on('libraryNewCancel',()=>$('libraryNewDialog').close());$('libraryNewForm').addEventListener('submit',e=>{e.preventDefault();void run(async()=>{const name=$('libraryNewName').value.trim(),kind=$('libraryNewKind').value,options=tpCurriculumOptions(),form=$('libraryNewForm'),cancel=$('libraryNewCancelGeneration');creatingDeck=true;const controls=[...form.querySelectorAll('input,select,button')].filter(e=>e!==cancel&&!e.disabled);controls.forEach(e=>e.disabled=true);cancel.hidden=kind==='blocks'||kind==='png-folder';$('libraryNewStatus').textContent='Creating deck…';try{if(!name||name.length>240||/[\x00-\x1f\x7f]/.test(name))throw Error('Enter a valid deck name.');let id,folderResult=null;if(kind==='png-folder'){const {prepareImageFolder}=await import('./anki-image-folder.js?v=114');folderResult=await prepareImageFolder(name,$('libraryImageFolder').files,{validateMedia,decodedLimit:DECODED_MEDIA_LIMIT,cardIdFor:studyCardIdForLogicalId,origin:APPLICATION_URL,notify:(n,total)=>{$('libraryNewStatus').textContent=`Validating PNG ${n} of ${total}…`;}});id=(await saveBuiltDeck(folderResult.prepared)).id;}else id=kind==='blocks'?(await saveBuiltDeck({name,projectId:crypto.randomUUID(),description:'',attribution:'',cards:[],assets:[],byteSize:0})).id:await (await builder()).createLibraryProject(name,kind,null,options);$('libraryNewDialog').close();await refresh();await openDeck(id);if(folderResult){const {prepared,ignored,skipped}=folderResult;const summary=`Created ${prepared.cards.length} cards; ignored ${ignored} other file(s); rejected ${skipped.length} PNG(s).`;const rejected=skipped.slice(0,10).map(r=>r.name+': '+r.reason).join(' · ');$('libraryCardStatus').textContent=summary+(rejected?' '+rejected+(skipped.length>10?' …':''):'');report(summary);}}finally{creatingDeck=false;cancel.hidden=true;controls.forEach(e=>e.disabled=false);syncTpCurriculumOptions();}});});on('libraryImport',async()=>{importFromLibrary=true;try{await openLibraryImport();}catch(e){importFromLibrary=false;throw e;}});$('studyImportSection').addEventListener('close',()=>{if(importFromLibrary){importFromLibrary=false;void showLibrary().catch(e=>report(e.message));}});on('libraryImportProject',()=>$('libraryProjectFile').click());$('libraryProjectFile').addEventListener('change',()=>{const f=$('libraryProjectFile').files[0];$('libraryProjectFile').value='';if(f)void run(()=>restoreLibraryFile(f));});$('librarySearch').addEventListener('input',()=>void renderList());$('libraryShowHidden').checked=loadShowHidden();$('libraryShowHidden').addEventListener('change',()=>{saveShowHidden($('libraryShowHidden').checked);void renderList();});on('libraryCardStudy',async()=>{if(browsed&&!draft)await study(browsed.deck.id);});on('libraryCardExport',async()=>{if(browsed&&!draft)await openExport(browsed.deck.id);});on('libraryCardPdf',async()=>{if(browsed&&!draft)await openExport(browsed.deck.id,true);});on('libraryCardOcr',async()=>{if(browsed&&!draft)await openOcrReader(browsed.deck.id,browsed.deck.cards[index]?.id);});on('libraryExportClose',()=>$('libraryExportDialog').close());on('libraryPdfCancel',()=>{$('libraryPdfOptions').hidden=true;$('libraryExportChoices').hidden=false;$('libraryExportStatus').textContent='';});on('libraryPdfDownload',async()=>{if(!exportTarget)return;const b=$('libraryPdfDownload');b.disabled=true;$('libraryExportStatus').textContent='Preparing PDF…';try{const result=await exportDeck(exportTarget,'pdf');$('libraryExportStatus').textContent=`PDF ready — ${result.pages} page(s).`+(result.rasterCount?` ${result.rasterCount} Unicode text run(s) rendered as images.`:'');}finally{b.disabled=false;}});on('libraryPreviewBack',()=>{release();$('libraryCardFront').replaceChildren();$('libraryCardAnswer').replaceChildren();$('libraryCardWorkspace').dataset.cardView='list';$('libraryNotesPane').scrollIntoView({block:'start'});});$('libraryCardSearch').addEventListener('input',()=>{listPage=0;renderCardList();});on('libraryListFirst',()=>{if(draft)return;listPage=0;renderCardList();$('libraryCardList').scrollTop=0;});on('libraryListPrev',()=>{if(draft)return;listPage--;renderCardList();$('libraryCardList').scrollTop=0;});on('libraryListNext',()=>{if(draft)return;listPage++;renderCardList();$('libraryCardList').scrollTop=0;});on('libraryListLast',()=>{if(draft)return;listPage=Number.MAX_SAFE_INTEGER;renderCardList();$('libraryCardList').scrollTop=0;});$('libraryGoForm').addEventListener('submit',e=>{e.preventDefault();void run(()=>{if(draft||!browsed)return;const n=Number($('libraryGoNumber').value);if(!Number.isInteger(n)||n<1||n>browsed.deck.cards.length)throw Error('Enter a valid card number.');$('libraryCardSearch').value='';index=n-1;$('libraryCardWorkspace').dataset.cardView='list';showCard();$('libraryCardList').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});});});on('libraryEditMyDecks',async()=>{if(!confirm('Discard unsaved card changes (including notes on a new card) and return to My decks?'))return;draft=null;draftAssets=null;tpDraft=null;tpPanels=null;tpEditing=null;await showLibrary();});on('libraryCardPrev',()=>{index--;showCard();});on('libraryCardNext',()=>{index++;showCard();});$('libraryCardIndex').addEventListener('change',()=>{index=Math.max(0,Math.min(browsed.deck.cards.length-1,Number($('libraryCardIndex').value)-1||0));showCard();});on('libraryCardAdd',()=>editCard(true));on('libraryCardAddBottom',()=>editCard(true));on('libraryCardEdit',()=>editCard(false));const openNotes=(editing,trigger)=>{if(!browsed||editing&&!draft)return;const isNew=editing&&adding,c=browsed.deck.cards[index];if(!isNew&&!c)return;return openPersonalNotes({deckId:browsed.deck.id,cardId:isNew?null:c.id,blocks:isNew?stagedPersonalNotes:[],onStage:b=>{stagedPersonalNotes=b;$('libraryEditNotes').textContent=b.length?'Personal notes ('+b.length+')':'Personal notes';},renderSide,trigger});};for(const id of ['libraryCardFront','libraryCardAnswer'])$(id).addEventListener('click',e=>{const path=e.composedPath(),n=path.find(x=>x.dataset?.localImage),c=browsed?.deck.cards[index];if(n&&c&&!browsed.deck.bundle&&!browsed.deck.projectSnapshot&&!path.some(x=>['A','BUTTON'].includes(x.tagName)))void run(()=>cutImage(c,n.dataset.localImage));});$('libraryPreviewNotes').addEventListener('click',()=>void run(()=>openNotes(false,$('libraryPreviewNotes'))));$('libraryEditNotes').addEventListener('click',()=>void run(()=>openNotes(true,$('libraryEditNotes'))));on('libraryCardSwap',swapDraftSides);on('libraryEditSideFront',()=>showEditSide('front'));on('libraryEditSideBack',()=>showEditSide('back'));on('libraryCardCancel',()=>{if(adding&&stagedPersonalNotes.length&&!confirm('Discard this unsaved new card and its personal notes?'))return;stagedPersonalNotes=[];draft=null;draftAssets=null;tpDraft=null;tpPanels=null;tpEditing=null;$('libraryCardIndex').disabled=false;showCard();});on('libraryCardSave',async()=>{await commitCard();$('libraryCardIndex').disabled=false;});on('libraryCardDelete',()=>commitCard(true));await refresh();
subscribeDeckChanges(requestSharedRefresh);window.addEventListener('focus',requestSharedRefresh);window.addEventListener('pageshow',requestSharedRefresh);document.addEventListener('visibilitychange',requestSharedRefresh);$('personalNotesDialog').addEventListener('close',drainSharedRefresh);
window.addEventListener('beforeunload',e=>{if(draft){e.preventDefault();e.returnValue='';}});if(previousWorkspace)await resumeLibraryWorkspace(previousWorkspace);}
export async function resumeLibraryWorkspace(previousWorkspace){if(previousWorkspace){const d=decks.find(d=>d.id===previousWorkspace.id);if(!d){rememberWorkspace(null,null);report('The previously open deck is no longer available.');return;}try{if(previousWorkspace.view==='study')await showStudyDeck(d.id,null,previousWorkspace.active);else await openDeck(d.id);}catch(e){try{await showLibrary();}catch{}report('Could not reopen the previous deck: '+e.message);}}}


function requestSharedRefresh(){sharedRefreshPending=true;drainSharedRefresh();}
function drainSharedRefresh(){if(!sharedRefreshPending||working||draft||noteEditorOpen()||document.hidden||personalNotesOpen())return;sharedRefreshPending=false;void run(refreshSharedDeck);}
async function refreshSharedDeck(){
 const view=document.body.dataset.view;
 if(view==='library'){const latest=await listAvailableDecks();if(JSON.stringify(latest.map(d=>[d.id,d.revision]))!==JSON.stringify(decks.map(d=>[d.id,d.revision]))){decks=latest;await renderList();}return;}
 if(view==='study'){await refreshStudiedDeck();return;}
 if(view!=='cards'||!browsed||draft)return;
 const old=browsed.deck,selected=old.cards[index]?.id,latest=(await listDecks()).find(d=>d.id===old.id);
 if(!latest){await showLibrary();report('The deck was deleted in another application.');return;}
 if(latest.revision===old.revision)return;
 const next=await readLibraryDeck(old.id,{complete:false});if(draft||browsed?.deck!==old)return;
 browsed=next;const pos=next.deck.cards.findIndex(c=>c.id===selected);index=pos>=0?pos:Math.max(0,Math.min(index,next.deck.cards.length-1));showCard();
}
export async function openRequestedReaderDeck(id,cardId){await openDeck(id,cardId);}
