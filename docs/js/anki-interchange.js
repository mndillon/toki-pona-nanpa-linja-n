import {APPROVED_ANKI_ASSETS,checkApprovedAnkiAsset} from './anki-approved-font.js?v=123';
import {TP_SOURCE_LIMIT,CARD_EDITOR_COLUMN,CARD_EDITOR_MAX_CHARS,parsePortableCardEditor,validatePortableCardEditor} from './anki-card-editor-data.js?v=123';
import {normalizeUrlToken,inferUrlKind} from './anki-external-media.js?v=123';
import {validateAnkiIdentity,simpleModelRecipe,importedAnkiCardId,validCardId,assertIdentityPairs,renderIdentitySides} from './anki-identity.js?v=123';
import {convertLatex,mathRefusal} from './anki-math.js?v=123';
import {filterCardCss} from './anki-card-css.js?v=123';
import {inertFieldHtml} from './anki-field-html.js?v=123';
import {readAnkiStates,hasHistory,reviewCount} from './anki-history.js?v=123';
import {renderCloze,occlusionDefinition} from './anki-note-types.js?v=123';
import {entities} from './anki-interchange-html.js?v=123';
import {provenanceFromImport,exportProvenance,PROVENANCE_LIMIT,recognisedMetadata,validateProvenance,storedProvenance} from './anki-provenance.js?v=123';
/* One content pipeline for TSV, ZIP and legacy APKG. No SQLite engine invocation. */
import {inspectZip,ZIP_LIMIT,safePath} from './anki-interchange-zip.js';
import {validateMedia,mediaType,normalizeAnkiPng} from './anki-interchange-media.js?v=123';
import {readAnkiCollection} from './anki-binary-records.js?v=123';
import {decodeZstd,modernMediaIndex,packageVersion,checkMediaSha1} from './anki-modern-package.js?v=1';
import {validateRegistry,autoMap,parseTsv,quoteField} from './anki-interchange-fields.js?v=92';
import {extractTextMedia} from './anki-interchange-html.js?v=123';
import {compileAnkiTemplate} from './anki-template-import.js?v=123';
import {validTokens,tokenText,tokenMedia,contentful,portableName,tokensHtml,tidyTokens,cardMedia,INLINE_TAGS} from './anki-study-data.js?v=123';
import {parseGeneratedCardHtml,referencedMedia,resolveExportCardId,ankiGuidForCardId,studyCardIdForLogicalId} from './anki-package-exporter.js?v=123';
import {createZipBlob} from './simple-zip.js';
import {moduleForTags,moduleForCurriculumId} from './anki-study-fsrs.js?v=5';
const utf8=new TextDecoder('utf-8',{fatal:true}),enc=new TextEncoder(),MiB=1024*1024;
// Aggregate validation work, not simultaneous decoded memory. Individual media
// retain their existing strict limits and are decoded sequentially.
export const INTERCHANGE_DECODED_MEDIA_LIMIT=2*1024*MiB;
const ck=(c,m)=>{if(!c)throw Error(m);};
const json=(s,label)=>{try{return JSON.parse(s);}catch{throw Error('Invalid '+label);}};
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const str=(v,max,label)=>{ck(typeof v==='string'&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v),'Invalid '+label);return v;};
const hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof b==='string'?enc.encode(b):b)),x=>x.toString(16).padStart(2,'0')).join('');
const baseName=s=>s.split('/').at(-1);
const newReport=()=>({ignoredFiles:0,missingMedia:0,externalMedia:0,unsupportedMedia:0,discardedMarkup:0,excludedCards:0,affectedCards:[],externalHosts:[],mediaCounts:{'image/png':0,'image/jpeg':0,'image/webp':0,'image/gif':0,'audio/ogg':0,'audio/wav':0,'audio/mpeg':0,'video/mp4':0,'audio/mp4':0},warnings:[],rejectedMedia:[],normalizedMedia:[],renamedMedia:[]});
export async function loadInterchangeManifest(){const url=new URL('../anki-deck-builder-data/anki-manifest.json',import.meta.url),r=await fetch(url,{cache:'no-cache',credentials:'same-origin',redirect:'error'});ck(r.ok,'Cannot load anki-manifest.json (HTTP '+r.status+')');const reader=r.body?.getReader();ck(reader,'Streaming manifest loading unavailable');const chunks=[];let total=0;try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;ck(total<=128*1024,'Manifest too large');chunks.push(value);}}catch(e){try{await reader.cancel();}catch{}throw e;}finally{reader.releaseLock();}const b=new Uint8Array(total);let at=0;for(const c of chunks){b.set(c,at);at+=c.length;}return validateRegistry(json(utf8.decode(b),'field manifest'));}
// Keep archive/aggregate integrity failures fatal. Only independently
// extracted, checksum-verified APKG media may be omitted on format failure.
const detail=(list,record)=>{if(list.length<100)list.push(record);};
async function addAsset(ctx,path,bytes,{anki=false}={}){let validated,normalized=[];try{if(anki&&/\.png$/i.test(path)){const original=normalizeAnkiPng(bytes);bytes=original.bytes;normalized=original.removed;}validated=await validateMedia(path,bytes);}catch(e){if(!anki)throw e;ctx.report.rejectedMediaCount=(ctx.report.rejectedMediaCount||0)+1;detail(ctx.report.rejectedMedia,{name:path,reason:String(e.message||e).slice(0,300)});return;}
 const {type,decoded,blob}=validated;ctx.decoded+=decoded;ck(ctx.decoded<=INTERCHANGE_DECODED_MEDIA_LIMIT,`Total decoded media budget exceeded (${Math.ceil(ctx.decoded/MiB)} MiB, limit ${INTERCHANGE_DECODED_MEDIA_LIMIT/MiB} MiB) at ${path}`);
 const leaf=baseName(path),suffix=type==='image/jpeg'?'jpg':type==='audio/mpeg'?'mp3':type==='image/png'?'png':type==='image/webp'?'webp':type==='image/gif'?'gif':type==='audio/ogg'?'ogg':type==='video/mp4'?'mp4':type==='audio/mp4'?'m4a':'wav';let id=portableName(leaf)&&!ctx.assets.has(leaf)?leaf:`asset_${(await hex(bytes)).slice(0,40)}.${suffix}`;
 // A supplied portable filename can deliberately collide with a computed one.
 // Never silently substitute unrelated media, even under a generated name.
 if(ctx.assets.has(id)&&await hex(await ctx.assets.get(id).arrayBuffer())!==await hex(bytes)){id=`asset_${await hex(bytes)}.${suffix}`;ck(!ctx.assets.has(id)||await hex(await ctx.assets.get(id).arrayBuffer())===await hex(bytes),'Conflicting media content');}
 ck(!ctx.paths.has(path),'Duplicate asset path');ctx.paths.set(path,id);const old=ctx.leaves.get(leaf);ctx.leaves.set(leaf,old===undefined?id:null);if(!ctx.assets.has(id))ctx.assets.set(id,blob);ctx.report.mediaCounts[type]++;
 if(normalized.length){ctx.report.normalizedMediaCount=(ctx.report.normalizedMediaCount||0)+1;detail(ctx.report.normalizedMedia,{name:path,chunks:[...new Set(normalized)]});}
 if(id!==leaf){ctx.report.renamedMediaCount=(ctx.report.renamedMediaCount||0)+1;detail(ctx.report.renamedMedia,{name:path,filename:id});}
}
function resolveMedia(ctx,value,kind,report){const raw=String(value??'');let name=raw.trim();if(!name)return null;if(/^(?:[a-z][a-z0-9+.-]*:|\/|\\)/i.test(name)){report.externalMedia++;return null;}
 const safe=n=>safePath(n)&&!/%(?:2e|2f|5c|00)/i.test(n);
 if(!safe(name)){report.unsupportedMedia++;return null;}
 const lookup=n=>ctx.paths.get(n)||(!n.includes('/')?ctx.leaves.get(n):null);let id=safe(raw)?lookup(raw):null;id=id||lookup(name);
 // Anki HTML may URL-encode spaces or Unicode filenames. Exact names win.
 if(!id&&name.includes('%'))try{const decoded=decodeURIComponent(name);if(safe(decoded)&&!decoded.includes('/')&&!name.includes('/')){id=lookup(decoded);if(id)name=decoded;}}catch{}
 const type=mediaType(name);if(!type||(kind==='image')!==type.startsWith('image/')){report.unsupportedMedia++;return null;}if(!id){report.missingMedia++;return null;}return id;
}
function apkgTables(db,report){const col=db.col[0],models=json(str(col[9],512*1024,'model metadata'),'models'),decks=json(str(col[10],512*1024,'deck metadata'),'decks');ck(obj(models)&&obj(decks),'Invalid Anki metadata');const notes=new Map(),groups=new Map(),noteGuids=new Set(),ankiPairs=new Set();for(const n of db.notes){ck(Number.isSafeInteger(n[0])&&typeof n[1]==='string'&&n[1].length<=240&&!notes.has(n[0])&&Number.isSafeInteger(n[2])&&typeof n[6]==='string','Invalid Anki note');ck(n[1].length>0&&!noteGuids.has(n[1]),'Duplicate or empty Anki note GUID');noteGuids.add(n[1]);notes.set(n[0],n);}
 const states=readAnkiStates(db),history={cards:0,reviews:0,suspended:0,unreadable:0,...(db.revlogError?{error:db.revlogError}:{})},positions=[];
 const latexNotes=new Set(),styles=new Map(),styleOf=(id,model)=>{if(!styles.has(id)){const {css,removed}=filterCardCss(typeof model.css==='string'?model.css:'');if(removed)report.simplifiedStyles=(report.simplifiedStyles||0)+1;styles.set(id,css);}return styles.get(id);};
 let order=0;for(const source of db.cards){
 // A filtered deck only borrows cards. They belong to their home deck.
 const c=source[15]&&Object.hasOwn(decks,String(source[15]))?source.map((v,i)=>i===2?source[15]:v):source;const n=notes.get(c[1]);ck(n&&Number.isSafeInteger(c[2])&&Number.isInteger(c[3])&&c[3]>=0&&c[3]<100,'Invalid Anki card relationship');const pair=JSON.stringify([n[1],c[3]]);ck(!ankiPairs.has(pair),'Duplicate Anki GUID and ordinal');ankiPairs.add(pair);const model=Object.hasOwn(models,String(n[2]))?models[n[2]]:null,deck=Object.hasOwn(decks,String(c[2]))?decks[c[2]]:null;ck(obj(model)&&Array.isArray(model.flds)&&model.flds.length>0&&model.flds.length<=60&&obj(deck),'Missing model or deck');const fields=[...model.flds].sort((a,b)=>a.ord-b.ord);ck(fields.every((f,i)=>f.ord===i&&typeof f.name==='string'&&f.name.length<=100&&f.name.trim()),'Unsupported Anki field definitions');const source6=n[6].split('\x1f'),values=source6.map(convertLatex);ck(values.length===fields.length,'Anki field count mismatch');if(values.some((v,i)=>v!==source6[i])&&!latexNotes.has(n[0])){latexNotes.add(n[0]);report.convertedLatexNotes=latexNotes.size;}const key=JSON.stringify([n[2],c[3],c[2]]);let table=groups.get(key);if(!table){ck(groups.size<100,'Too many Anki field groups');const tmpl=Array.isArray(model.tmpls)?model.tmpls.find(t=>t.ord===c[3]):null;
 // Only simple single-field front/back substitutions, including reversed cards.
 const qSource=typeof tmpl?.qfmt==='string'?tmpl.qfmt.replace(/^\s*\{\{#([^{}]+)\}\}([\s\S]*?)\{\{\/\1\}\}\s*$/,'$2').replace(/\{\{type:[^{}]+\}\}/g,'').replace(/<br\s*\/?\s*>/gi,'').trim():'';
 const q=/^\s*\{\{([^{}:]+)\}\}\s*$/.exec(qSource);
 const a=typeof tmpl?.afmt==='string'?/^\s*(?:\{\{FrontSide\}\}\s*(?:<hr\b[^>]*>\s*)?)?\{\{(?:type:)?([^{}:]+)\}\}\s*$/i.exec(tmpl.afmt):null;
 const qi=q?fields.findIndex(f=>f.name===q[1]):-1,ai=a?fields.findIndex(f=>f.name===a[1]):-1;
 const simple=model.type===0&&qi>=0&&ai>=0;
 const clozeTemplate=model.type===1&&model.tmpls?.length===1?model.tmpls[0]:null;
 const clozeMatch=typeof clozeTemplate?.qfmt==='string'?/^\s*\{\{cloze:([^{}:]+)\}\}\s*$/.exec(clozeTemplate.qfmt):null;
 const clozeIndex=clozeMatch?fields.findIndex(f=>f.name===clozeMatch[1]):-1;
 const extraMatch=clozeIndex>=0&&typeof clozeTemplate?.afmt==='string'?/^\s*\{\{cloze:([^{}:]+)\}\}\s*(?:<br\s*\/?\s*>\s*)*(?:\{\{([^{}:]+)\}\})?\s*$/i.exec(clozeTemplate.afmt):null;
 const occlusion=occlusionDefinition(model);
 const cloze=!occlusion&&clozeIndex>=0&&extraMatch&&extraMatch[1]===clozeMatch[1]&&(!extraMatch[2]||fields.some(f=>f.name===extraMatch[2]));
 table={name:`${str(String(deck.name||'Anki deck'),240,'deck name')} / ${str(String(model.name||'Note type'),240,'model name')} / ${str(String(tmpl?.name||clozeTemplate?.name||c[3]),100,'card type')}`,headers:cloze||occlusion?['Front','Back']:fields.map(f=>f.name),originalHeaders:fields.map(f=>f.name),sourceDescription:typeof deck.desc==='string'?deck.desc:'',sourceNoteType:String(model.name||''),rows:[],html:true,deck:String(deck.name||'Anki deck'),metadata:[],templateMap:simple?{frontText:qi,backText:ai}:cloze||occlusion?{frontText:0,backText:1}:null,forceMapping:!simple&&!cloze&&!occlusion,packageTemplate:`${n[2]}:${model.type===1?0:c[3]}`,packageTemplateName:str(String(tmpl?.name||clozeTemplate?.name||c[3]),100,'card type'),...(occlusion?{occlusion}:{}),...(!simple&&!cloze&&!occlusion&&(model.type===0||clozeTemplate)?{rawTemplate:model.type===0?tmpl:clozeTemplate,clozeOrdinal:model.type===1?c[3]:null}:{}),...(cloze?{cloze:{index:clozeIndex,extra:extraMatch[2]?fields.findIndex(f=>f.name===extraMatch[2]):-1,ord:c[3]}}:{})};groups.set(key,table);}
 if(table.occlusion)table.rows.push(['','']); // drawn from the note's own fields below
 else if(table.cloze){const {index,extra,ord}=table.cloze;try{table.rows.push([renderCloze(values[index],ord,false),renderCloze(values[index],ord,true)+(extra>=0&&values[extra]?'<br>'+values[extra]:'')]);}
  // Usually a card left behind after its deletion was removed ("empty card").
  // Skip that card only; the rest of the deck is unaffected.
  catch(e){table.rows.push(['','']);const w='Some cloze cards in '+table.name+' no longer match their note text and were left out.';if(!report.warnings.includes(w))report.warnings.push(w);}}
 else table.rows.push(values);const state=states.get(c[0])||null;if(!state)history.unreadable++;else{if(hasHistory(state))history.cards++;history.reviews+=reviewCount(state);if(state.queue===-1)history.suspended++;}
 const pos=state&&(state.type===0?state.due:JSON.parse(state.data).pos);
 table.metadata.push({...(state?{state}:{}),noteStyle:styleOf(n[2],model),noteId:n[1]||String(n[0]),cardId:String(c[0]),type:(typeof n[5]==='string'?n[5].split(/\s+/).find(t=>/^card_[a-z0-9-]{1,80}$/.test(t))?.slice(5):null)||`anki-${n[2]}-${c[3]}`,tags:typeof n[5]==='string'?n[5]:'',...(table.cloze||table.occlusion?{originalValues:values}:{}),order:order++,anki:{guid:n[1],ord:c[3],modelId:n[2],mod:Number.isSafeInteger(n[3])&&n[3]>=0?n[3]:0,recipe:simpleModelRecipe(model),values,native:model.name==='Anki Study & Deck Builder Basic v2'&&fields[0]?.name==='Front'&&fields[1]?.name==='Back'&&model.tmpls?.length===1&&model.tmpls[0].qfmt==='{{Front}}'&&model.tmpls[0].afmt==='{{FrontSide}}<hr id=answer>{{Back}}'&&c[3]===0}});positions.push({pos,at:order-1,meta:table.metadata.at(-1)});}
 report.history=history;
 // Anki's own new-card order, when every card still records its position.
 if(positions.every(p=>Number.isSafeInteger(p.pos)&&p.pos>=0))positions.sort((a,b)=>a.pos-b.pos||a.at-b.at).forEach((p,i)=>{p.meta.order=i;});
 ck(groups.size&&order<=22000,'No supported cards or card limit exceeded');
 // Keep original fields available for manual mapping. Add two resolved columns
 // only when the entire template group can be interpreted within the bounds.
 let expanded=0;for(const t of groups.values()){if(!t.forceMapping)continue;try{const render=compileAnkiTemplate(t.rawTemplate,t.headers,{clozeOrdinal:t.clozeOrdinal}),i=t.headers.length;const rows=t.rows.map((row,j)=>{const sides=render(row,{Tags:t.metadata[j]?.tags||'',Deck:t.deck,Subdeck:t.deck.split('::').at(-1),Type:t.sourceNoteType,Card:t.packageTemplateName});expanded+=sides.reduce((n,x)=>n+enc.encode(x).length,0);ck(expanded<=32*MiB,'Template expansion limit');return [...row,...sides];});t.rows=rows;t.headers=[...t.headers,'Resolved template front','Resolved template back'];t.templateMap={frontText:i,backText:i+1};t.resolvedTemplate=true;t.usedTemplateFields=render.usedFields;t.forceMapping=false;if(render.usesSpeech)report.warnings.push('Text-to-speech in '+t.name+' is kept for Anki but is not spoken here.');if(render.flattenedHints)report.warnings.push('Hints in '+t.name+' are displayed as labelled text, not interactive controls.');}catch{report.warnings.push('Original template not reproduced: '+t.name+'. Map its fields to a basic card.');}delete t.rawTemplate;delete t.clozeOrdinal;}
 return [...groups.values()];}
async function readAnkiPackage(zip,ctx){
 const modern=zip.entries.has('collection.anki21b'),intermediate=zip.entries.has('collection.anki21');
 const name=modern?'collection.anki21b':intermediate?'collection.anki21':'collection.anki2';
 ck(zip.entries.has(name),'Missing APKG collection');
 const used=new Set([name]);if(zip.entries.has('meta')){const version=packageVersion(await zip.extract('meta',1024));ck(version===(modern?3:intermediate?2:1),'Anki package metadata/collection mismatch');used.add('meta');}
 // Never fall back to a compatibility-placeholder database after a failure.
 let unpacked=0;
 const inner=async(key,max,exact=null)=>{const raw=await zip.extract(key,max);const available=Math.min(max,128*MiB-unpacked);ck(available>=0,'APKG decoded archive size limit');const data=modern?await decodeZstd(raw,available,exact):raw;unpacked+=data.length;ck(unpacked<=128*MiB,'APKG decoded archive size limit');return data;};
 const db=readAnkiCollection(await inner(name,32*MiB));ctx.tables=apkgTables(db,ctx.report);
 let entries=[];
 if(zip.entries.has('media')){used.add('media');const bytes=await inner('media',2*MiB);if(modern)entries=modernMediaIndex(bytes);else{const mapping=json(utf8.decode(bytes),'APKG media index');ck(obj(mapping)&&Object.keys(mapping).length<=10000,'Invalid media index');entries=Object.entries(mapping).map(([index,path])=>({index,path}));}}
 else {ck(!modern,'Modern APKG is missing its media index');ctx.report.warnings.push('This legacy Anki package has no media index.');}
 const paths=new Set(),indices=new Set();for(const {index,path,size,sha1} of entries){ck(/^(0|[1-9][0-9]{0,5})$/.test(index)&&typeof path==='string'&&safePath(path)&&!paths.has(path)&&!indices.has(index),'Invalid or duplicate APKG media index entry');paths.add(path);indices.add(index);if(!mediaType(path)){if(Object.hasOwn(APPROVED_ANKI_ASSETS,path)&&zip.entries.has(index)){const data=await inner(index,APPROVED_ANKI_ASSETS[path].max,modern?size:null);if(modern)await checkMediaSha1(data,sha1);if(await checkApprovedAnkiAsset(path,data)){used.add(index);continue;}}continue;}if(!zip.entries.has(index)){ctx.report.missingMedia++;continue;}if(modern)ck(size>0&&size<=10*MiB,'APKG media size limit');const data=await inner(index,10*MiB,modern?size:null);if(modern)await checkMediaSha1(data,sha1);await addAsset(ctx,path,data,{anki:true});used.add(index);}
 ctx.report.ignoredFiles=[...zip.entries.keys()].filter(k=>!used.has(k)).length;
}
function parseNativeTable(text){
 // Inspect the native directives ourselves: the deployed TSV parser need
 // not expose a flag indicating that it encountered an explicit header.
 const t=parseTsv(text);
 const directives=text.replace(/^\uFEFF/,'').split(/\r?\n/,3);
 return {...t,nativeEditorHeader:directives[0]==='#separator:Tab'&&directives[1]==='#html:false'&&directives[2]?.startsWith('#columns:')};
}
function takeEditorColumn(t){
 if(t.metadata)return t;
 const positions=t.headers.map((h,i)=>h===CARD_EDITOR_COLUMN?i:-1).filter(i=>i>=0);
 if(!positions.length)return t;
 ck(t.html===false&&t.nativeEditorHeader,'CardEditor requires native TSV directives and an explicit #columns header');
 ck(positions.length===1,'Duplicate CardEditor column');
 const j=positions[0];
 const editorRows=t.rows.map(row=>str(row[j],CARD_EDITOR_MAX_CHARS,CARD_EDITOR_COLUMN));
 if(editorRows.some(Boolean))ck(t.headers.includes('FrontLayout')&&t.headers.includes('BackLayout'),'CardEditor requires native FrontLayout and BackLayout columns');
 return {...t,headers:t.headers.filter((_,i)=>i!==j),rows:t.rows.map(row=>row.filter((_,i)=>i!==j)),editorRows};
}
export async function inspectImport(bytes,filename,manifest){validateRegistry(manifest);ck(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=ZIP_LIMIT,'Import file size limit');const ctx={tables:[],paths:new Map(),leaves:new Map(),assets:new Map(),decoded:0,report:newReport(),name:filename.replace(/\.(?:apkg|colpkg|zip|tsv|txt)$/i,'').slice(0,240)||'Imported deck'};
 if(/\.(tsv|txt)$/i.test(filename)){ck(bytes.length<=32*MiB,'TSV size limit');ctx.tables.push({name:filename,...parseNativeTable(utf8.decode(bytes))});}
 else if(/\.(zip|apkg|colpkg)$/i.test(filename)){const zip=inspectZip(bytes);if(/\.(apkg|colpkg)$/i.test(filename)||['collection.anki2','collection.anki21','collection.anki21b'].some(n=>zip.entries.has(n))){await readAnkiPackage(zip,ctx); }
 else{const entries=[...zip.entries.keys()];const tableNames=entries.filter(n=>/\.tsv$/i.test(n)||/\.txt$/i.test(n)&&!/(?:^|\/)(?:readme[^/]*|attribution|license|licence)\.txt$/i.test(n));ck(tableNames.length>0&&tableNames.length<=100,'No TSV tables or too many tables');for(const name of entries){if(tableNames.includes(name))ctx.tables.push({name,...parseNativeTable(utf8.decode(await zip.extract(name,32*MiB)))});else if(mediaType(name))await addAsset(ctx,name,await zip.extract(name,10*MiB));else ctx.report.ignoredFiles++;}}}
 else throw Error('Choose a TSV, TXT, ZIP, APKG or COLPKG file.');
 ck(ctx.tables.reduce((n,t)=>n+t.rows.length,0)<=22000,'Card count exceeds 22,000');ctx.tables=ctx.tables.map(input=>{const t=takeEditorColumn(input);const auto=autoMap(t.headers,manifest);const mapping=t.metadata&&t.templateMap?{}:{...auto.map};if(t.templateMap){for(const [r,i] of Object.entries(mapping))if(Object.values(t.templateMap).includes(i)&&!Object.hasOwn(t.templateMap,r))delete mapping[r];Object.assign(mapping,t.templateMap);}return {...t,mapping,needsMapping:t.forceMapping||!t.templateMap&&auto.needsMapping};});const first=ctx.tables[0];ctx.deckName=first.deck||(Object.hasOwn(first.mapping,'deck')?first.rows[0][first.mapping.deck]:'')||ctx.name;return ctx;}
// Hosted portable exports use only validated layout media names, not arbitrary URLs.
export async function prepareHostedStudyTsv(bytes,filename,manifest,fetchMedia){return hostedTsv(bytes,filename,manifest,fetchMedia,false);}
// Only the publisher loader calls this path; ordinary imports still require actual validated assets.
export async function prepareHostedStudyDefinitions(bytes,filename,manifest){return hostedTsv(bytes,filename,manifest,null,true);}
async function hostedTsv(bytes,filename,manifest,fetchMedia,deferred){
 const ctx=await inspectImport(bytes,filename,manifest),t=ctx.tables[0],names=new Set();
 ck(!t.needsMapping&&t.html===false&&Object.hasOwn(t.mapping,'frontLayout')&&Object.hasOwn(t.mapping,'backLayout'),'Bundled TSV must be a portable study export');
 for(const row of t.rows)for(const role of ['frontLayout','backLayout']){
  const tokens=validTokens(json(row[t.mapping[role]],'card layout'));
  for(const name of tokenMedia(tokens)){ck(portableName(name),'Invalid bundled media name');names.add(name);}
 }
 ck(names.size<=10000,'Too many bundled media files');let total=bytes.length;
 const ordered=[...names].sort();
 if(deferred){for(const name of ordered){ck(mediaType(name),'Invalid bundled media type');ctx.paths.set('media/'+name,name);ctx.leaves.set(name,name);}}else{
 // Limit concurrent requests and transient memory on mobile devices.
 for(let i=0;i<ordered.length;i+=6){
  const batch=ordered.slice(i,i+6),assets=await Promise.all(batch.map(fetchMedia));
  for(let j=0;j<batch.length;j++){
   const asset=assets[j];ck(asset instanceof Uint8Array&&asset.length>0&&asset.length<=10*MiB,'Invalid bundled media size');total+=asset.length;ck(total<=ZIP_LIMIT,'Bundled download exceeds size limit');await addAsset(ctx,'media/'+batch[j],asset);
  }
 }
 }
 const {prepared,report}=await prepareImportInternal(ctx,manifest,null,null,true,deferred);
 ck(report.cards===t.rows.length&&report.assets===names.size&&!report.excludedCards&&!report.missingMedia&&!report.externalMedia&&!report.unsupportedMedia&&!report.discardedMarkup&&!report.warnings.length,'Bundled TSV did not validate completely: '+JSON.stringify(report));
 return deferred?{...prepared,mediaNames:ordered}:prepared;
}
function list(s){if(!s.trim())return [];if(s.trim().startsWith('[')&&!/^\[sound:/i.test(s.trim())){const v=json(s,'media list');ck(Array.isArray(v)&&v.length<=128&&v.every(x=>typeof x==='string'),'Invalid media list');return v;}return [s];}
// Returns the stored identity and, when the note type is supported, the card
// sides derived from its cleaned fields. Otherwise a reason is recorded.
function restoreIdentity(a,t,map,ctx,report){
 const base={guid:a.guid,ord:a.ord,modelId:a.modelId,mod:a.mod};
 try{
  ck(a.recipe&&t.templateMap&&map.frontText===t.templateMap.frontText&&map.backText===t.templateMap.backText,'unsupported original template');
  const rr=newReport(),fields=a.values.map(v=>tokensHtml(side({frontText:v},'front',{html:true},ctx,rr)));
  ck(!rr.missingMedia&&!rr.externalMedia&&!rr.unsupportedMedia,MEDIA_REASON);
  // Keep the original text of a field when all of it is inert.
  const raw={};a.values.forEach((v,i)=>{if(v===fields[i])return;const names=new Set(tokenMedia(validTokens(parseGeneratedCardHtml(fields[i]))));if(inertFieldHtml(v,names))raw[i]=v;});
  let identity;try{identity=validateAnkiIdentity({...base,recipe:a.recipe,fields,...(Object.keys(raw).length?{raw}:{})});}catch(e){if(!Object.keys(raw).length)throw e;identity=validateAnkiIdentity({...base,recipe:a.recipe,fields});}
  const simplified=a.values.some((v,i)=>v!==fields[i]&&identity.raw?.[i]===undefined&&discards(v)),sides=renderIdentitySides(identity.recipe,identity.ord,identity.fields).map(x=>validTokens(parseGeneratedCardHtml(x)));
  if(simplified)report.simplifiedCards=(report.simplifiedCards||0)+1;
  return {identity,sides};
 }catch(e){return {identity:validateAnkiIdentity({...base,reason:e.message===MEDIA_REASON?MEDIA_REASON:'Its note type contains scripts, styles or links, or a layout that is not supported here.'}),sides:null};}
}
const MEDIA_REASON='A picture or sound in the note is missing from the file or has an unsupported format.';
const discards=v=>{const r=newReport();try{extractTextMedia(v,true,()=>null,r,{externalReferences:true});}catch{return true;}return r.discardedMarkup>0;};
function semantic(tokens){return tokens.filter(t=>!((t.kind==='open'||t.kind==='close')&&INLINE_TAGS.includes(t.tag)&&t.tag!=='strong')).map(t=>(t.kind==='image'||t.kind==='sound')&&/^tp_nln_user_[a-f0-9]{64}\./.test(t.filename)?t:t.kind==='image'?{kind:'image',alt:t.alt}:t.kind==='sound'?{kind:'sound'}:t);}
function side(row,s,t,ctx,report,automaticSide=false){const resolve=(n,k)=>resolveMedia(ctx,n,k,report),layout=row[s+'Layout'];let tokens=[];if(layout){const parsed=validTokens(json(layout,'card layout'));tokens=parsed.flatMap(v=>{if(v.kind==='image'||v.kind==='sound'){const f=resolve(v.filename,v.kind);return f?[{...v,filename:f}]:[];}return [v];});}
 else{const raw=row[s+'Text']||'';if(raw){let strict=null;if(t.html!==false&&!automaticSide){try{strict=parseGeneratedCardHtml(raw);}catch{}}if(strict)tokens=strict.flatMap(v=>{if(v.kind==='image'||v.kind==='sound'){const f=resolve(v.filename,v.kind);return f?[{...v,filename:f}]:[];}return [v];});else tokens=extractTextMedia(raw,t.html,resolve,report,{externalReferences:true});if(automaticSide)tokens=tidyTokens(tokens);}for(const [role,kind] of [[s+'Images','image'],[s+'Audio','sound']])for(const v of list(row[role]||'')){if(/^https:\/\//i.test(v.trim())){try{const url=v.trim(),inferred=inferUrlKind(url);tokens.push(normalizeUrlToken({kind:'url',url,displayAs:kind==='image'?'image':inferred==='link'?'audio':'auto'}));continue;}catch{}}if(!ctx.paths.has(v.trim())&&!ctx.leaves.has(v.trim())&&(/<\s*\/?[a-z!]/i.test(v)||/\[sound:/i.test(v))){const found=extractTextMedia(v,true,(n,k)=>{if(k!==kind){report.unsupportedMedia++;return null;}return resolve(n,k);},report,{externalReferences:true});tokens.push(...found.filter(x=>x.kind===kind||x.kind==='url'));}else{const filename=resolve(v,kind);if(filename)tokens.push(kind==='image'?{kind,filename,alt:''}:{kind,filename});}}}
 if(s==='back')for(const [key,cls] of [['extra','extra'],['context','context']])if(row[key])tokens.push({kind:'open',tag:'div',className:cls},...extractTextMedia(row[key],t.html,resolve,report,{externalReferences:true}),{kind:'close',tag:'div'});return validTokens(tokens);}
export async function prepareImport(ctx,manifest,mappings=null,name=null){return prepareImportInternal(ctx,manifest,mappings,name,false);}
async function prepareImportInternal(ctx,manifest,mappings,name,hosted,deferred=false){validateRegistry(manifest);const report=structuredClone(ctx.report),cards=[],ids=new Set(),cardIds=new Set(),noteStyles={};let serial=0,description='',attribution='',projectId='',firstDeck='',metadataBytes=0;
 const omission=()=>{const warning='Some original metadata could not be retained within the safe metadata limits.';if(!report.warnings.includes(warning))report.warnings.push(warning);};
 for(let ti=0;ti<ctx.tables.length;ti++){const t=ctx.tables[ti],map=mappings?.[ti]??t.mapping;ck(map&&obj(map),'Missing field mapping');if(t.needsMapping&&!mappings)throw Error('Field mapping required: '+t.name);const used=new Set();for(const [role,index] of Object.entries(map)){ck(manifest.fields.some(f=>f.role===role)&&Number.isInteger(index)&&index>=0&&index<t.headers.length&&!used.has(index),'Invalid or duplicate field mapping');used.add(index);}ck(['front','back'].every(s=>[s+'Text',s+'Images',s+'Audio',s+'Layout'].some(r=>Object.hasOwn(map,r))),'Map at least one field to each card side');
 for(let i=0;i<t.rows.length;i++){const raw=t.rows[i],r=Object.create(null);for(const f of manifest.fields){const v=Object.hasOwn(map,f.role)?raw[map[f.role]]:f.default;ck(typeof v==='string','Invalid field value');// The native editable format carries both validated layouts and redundant plain-text summaries.
 // Allow a full-size TP block plus other blocks in those summaries without relaxing ordinary imports.
 const nativeSummary=t.html===false&&!!t.editorRows?.[i]&&['frontText','backText'].includes(f.role)&&map[f.role==='frontText'?'frontLayout':'backLayout']===t.headers.indexOf(f.role==='frontText'?'FrontLayout':'BackLayout')&&Object.hasOwn(map,f.role==='frontText'?'frontLayout':'backLayout');
 str(v,f.role==='source'?TP_SOURCE_LIMIT:nativeSummary?Math.max(f.maxLength,256*1024):f.maxLength,f.name);ck(!f.required||v.trim(),'Required field missing: '+f.name);r[f.role]=v;}const meta=t.metadata?.[i],beforeMissing=report.missingMedia+report.unsupportedMedia+report.externalMedia;let front,back;
  try{front=side(r,'front',t,ctx,report,!!t.resolvedTemplate&&map.frontText===t.templateMap.frontText);back=side(r,'back',t,ctx,report,!!t.resolvedTemplate&&map.backText===t.templateMap.backText);}
  catch(e){if(!meta?.anki)throw e;report.excludedCards++;detail(report.affectedCards,{group:t.name,row:i+1,reason:String(e.message).slice(0,200)});continue;}
  // Use the original note structure whenever it can be kept. Its cleaned
  // fields then define both sides, exactly as they will at export.
  let original=null;if(meta?.anki&&!meta.anki.native){const a=meta.anki;original=restoreIdentity(a,t,map,ctx,report);if(original.sides){front=original.sides[0];back=original.sides[1];}}const editorRaw=t.editorRows?.[i];let tpEditor;if(report.missingMedia+report.unsupportedMedia+report.externalMedia>beforeMissing)detail(report.affectedCards,{group:t.name,row:i+1});
 if(editorRaw){
  ck(t.html===false&&r.frontLayout&&r.backLayout&&r.noteId&&r.cardType&&r.projectId&&validCardId(r.cardId),'CardEditor requires native portable card identity and both layouts (row '+(i+1)+')');
  ck(map.frontLayout===t.headers.indexOf('FrontLayout')&&map.backLayout===t.headers.indexOf('BackLayout'),'CardEditor requires the original native layout mapping (row '+(i+1)+')');
  // The token ranges refer to the layout as supplied. Never allow missing or
  // renamed assets, appended Extra/Context, or changed mappings to shift them.
  ck(JSON.stringify(validTokens(json(r.frontLayout,'front layout')))===JSON.stringify(front)&&JSON.stringify(validTokens(json(r.backLayout,'back layout')))===JSON.stringify(back),'CardEditor layout changed during import (row '+(i+1)+')');
  ck(contentful(front)&&contentful(back),'CardEditor card has an empty side (row '+(i+1)+')');
 for(const [role,tokens] of [['frontText',front],['backText',back]]){const f=manifest.fields.find(f=>f.role===role);if(f&&r[role].length>f.maxLength)ck(r[role]===tokenText(tokens),'Expanded native text summary must match canonical layout (row '+(i+1)+')');}
  try{tpEditor=parsePortableCardEditor(editorRaw,{front,back});}catch(e){throw Error('CardEditor row '+(i+1)+': '+e.message);}
 }else if(!contentful(front)||!contentful(back)){report.excludedCards++;detail(report.affectedCards,{group:t.name,row:i+1,reason:'One or both sides became empty'});continue;}
 let ankiIdentity,originalInternalId,originalLogicalId,originalSiblingId,originalType;
 if(meta?.anki){const a=meta.anki,base={guid:a.guid,ord:a.ord,modelId:a.modelId,mod:a.mod};
  if(a.native){ankiIdentity=validateAnkiIdentity({...base,native:true});try{const j=t.originalHeaders.indexOf('Original metadata'),p=JSON.parse(entities(a.values[j]||''));if(validCardId(p.internalCardId)&&(await ankiGuidForCardId(p.internalCardId)===a.guid||p.internalCardId===await importedAnkiCardId(a.guid,a.ord))){originalInternalId=p.internalCardId;if(typeof p.internalLogicalId==='string'&&p.internalLogicalId.length<=4096&&typeof p.internalSiblingId==='string'&&p.internalSiblingId.length<=4096&&typeof p.internalType==='string'&&p.internalType.length>0&&p.internalType.length<=256&&p.internalLogicalId===JSON.stringify([p.internalSiblingId,p.internalType])){const parts=JSON.parse(p.internalSiblingId);if(Array.isArray(parts)&&parts.length===2&&['note','curriculum'].includes(parts[0])&&typeof parts[1]==='string'&&parts[1].length>0&&parts[1].length<=240){originalLogicalId=p.internalLogicalId;originalSiblingId=p.internalSiblingId;originalType=p.internalType;}}}}catch{}}
  else{ankiIdentity=original.identity;if(meta.noteStyle&&ankiIdentity.recipe&&!ankiIdentity.recipe.occlusion)noteStyles[ankiIdentity.modelId]=meta.noteStyle;}
 }else if(r.ankiIdentity){ankiIdentity=validateAnkiIdentity(json(r.ankiIdentity,'Anki identity'));}
 const noteId=str(r.noteId||meta?.noteId||r.cardId||`row-${ti}-${i}`,240,'note identity'),type=str(originalType||r.cardType||(meta?.anki&&!meta.anki.native?`anki-ordinal-${meta.anki.ord}`:meta?.type)||(r.noteId&&r.cardId?`card:${r.cardId}`:'general'),256,'card direction'),curriculum=str(r.curriculumId||'',240,'curriculum identity'),siblingId=originalSiblingId||JSON.stringify([curriculum?'curriculum':'note',curriculum||noteId]),logicalId=originalLogicalId||JSON.stringify([siblingId,type]);ck(!ids.has(logicalId),'Duplicate card identity');ids.add(logicalId);
 ck(!r.nanpaFormat||['true','false'].includes(r.nanpaFormat),'Invalid NanpaFormat boolean');const source=str(r.source||'',TP_SOURCE_LIMIT,'source expression'),nanpa=r.nanpaFormat==='true';const stableId=await studyCardIdForLogicalId(logicalId);let id=stableId;
 // Publisher TSVs have explicit persistent identities, not content checksums.
 // This path is private to the hosted portable TSV validator.
 if(meta?.anki){id=originalInternalId||await importedAnkiCardId(ankiIdentity.guid,ankiIdentity.ord);}
 else if(hosted){ck(r.noteId&&r.cardType&&/^[a-f0-9]{64}$/.test(r.cardId),'Invalid bundled persistent card identity');id=r.cardId;}
 else { // Arbitrary imports may have synthesized row numbers, not persistent note IDs.
 const portable=!!(r.cardId&&r.projectId&&r.frontLayout&&r.backLayout&&r.noteId&&r.cardType);
 if(portable&&validCardId(r.cardId)){id=r.cardId;}else{id=await hex(JSON.stringify([logicalId,source,nanpa,semantic(front),semantic(back)]));if(portable&&r.cardId!==id&&!report.warnings.includes('A supplied card identity differs from its content; recalculated.'))report.warnings.push('A supplied card identity differs from its content; recalculated.');}
 }
 ck(!cardIds.has(id),'Duplicate persistent card identity');cardIds.add(id);
 ck(!r.legacyAnkiIdentity||r.legacyAnkiIdentity==='true'||r.legacyAnkiIdentity==='false','Invalid legacy identity marker');
 if(r.modifiedAt)ck(/^\d+$/.test(r.modifiedAt)&&Number.isSafeInteger(Number(r.modifiedAt)),'Invalid modification timestamp');
 const tags=str(meta?.tags&&r.tags?[...new Set((meta.tags+' '+r.tags).trim().split(/\s+/))].join(' '):r.tags||meta?.tags||'',8192,'tags');
 const headers=t.originalHeaders||t.headers,values=meta?.originalValues||raw;
 const metadataHeaders=(!meta&&t.html===false&&Object.hasOwn(map,'frontLayout'))?headers.map((h,j)=>j===map.source?'Numeric source expression':h):headers;
 // A compiled template's resolved columns are synthetic, so use the indices
 // collected by the compiler to identify original non-displayed fields.
 let used=new Set(Object.entries(map).filter(([role])=>role!=='provenance').map(([,i])=>i));
 if(t.occlusion)used=new Set(Object.values(t.occlusion));
 else if(t.cloze)used=new Set([t.cloze.index,t.cloze.extra]);
 else if(t.resolvedTemplate&&map.frontText===t.templateMap.frontText&&map.backText===t.templateMap.backText)used=new Set([...used,...(t.usedTemplateFields||[])]);
 const provenance=provenanceFromImport({headers:metadataHeaders,values,used,html:t.html,base:meta?{sourceDeck:t.deck,description:t.sourceDescription,noteGuid:meta.noteId,noteType:t.sourceNoteType,cardTemplate:t.packageTemplateName,sourceCardId:meta.cardId}:{},tags,onOmission:omission});
 if(tpEditor&&r.provenance){const original=validateProvenance(json(r.provenance,'Original metadata'));for(const field of original.fields||[])ck((provenance.fields||[]).some(x=>x.name===field.name&&x.value===field.value),'CardEditor original metadata was not preserved (row '+(i+1)+')');}
 metadataBytes+=enc.encode(JSON.stringify(provenance)).length;ck(metadataBytes<=128*MiB,'Imported provenance exceeds storage budget');
 cards.push({id,...(meta?.state?{ankiState:meta.state}:{}),...(tpEditor?{tpEditor}:{}),...(r.legacyAnkiIdentity==='true'?{legacyAnkiIdentity:true}:{}),...(ankiIdentity?{ankiIdentity}:{}),...(r.modifiedAt?{modifiedAt:Number(r.modifiedAt)}:ankiIdentity?{modifiedAt:ankiIdentity.mod}:{}),logicalId,siblingId,moduleId:moduleForCurriculumId(curriculum)||str(r.module||'',240,'module')||moduleForTags(r.tags||meta?.tags),type,label:str(r.label||(meta?.anki&&!meta.anki.native?t.packageTemplateName:'')||type,256,'card label'),tags,provenance,sourceDeck:str(r.deck||t.deck||'',240,'source deck'),...(t.metadata&&t.deck?{packageDeck:str(t.deck,240,'package deck'),packageTemplate:t.packageTemplate,packageTemplateName:t.packageTemplateName}:{}),sourceNoteId:noteId,sourceCardId:str(r.cardId||meta?.cardId||'',240,'card identity'),front:tokenText(front),back:tokenText(back),frontTokens:front,backTokens:back,order:meta?.order??serial++});if(!projectId)projectId=r.projectId;if(!firstDeck)firstDeck=r.deck||t.deck;if(!description)description=r.description||provenance.description||'';if(!attribution)attribution=r.attribution||provenance.attribution||'';}}
 ck(cards.length>0,'No complete cards remain after validation');const hosts=new Set();for(const c of cards)for(const t of [...c.frontTokens,...c.backTokens])if(t.kind==='url'&&hosts.size<100)hosts.add(new URL(t.url).hostname);report.externalHosts=[...hosts].sort();assertIdentityPairs(cards);cards.sort((a,b)=>a.order-b.order);for(const c of cards)delete c.order;
 const referenced=new Set(cards.flatMap(cardMedia)),assets=deferred?[]:[...referenced].map(filename=>({filename,blob:ctx.assets.get(filename)}));let byteSize=cards.reduce((n,c)=>n+enc.encode(JSON.stringify(c)).length,0);for(const a of assets){ck(a.blob instanceof Blob,'Missing validated asset');byteSize+=a.blob.size;}ck(byteSize<=128*MiB,'Study deck exceeds storage budget');
 const deckName=str(name||firstDeck||ctx.deckName||ctx.name,240,'deck name');ck(deckName.trim(),'Deck name required');return {prepared:{name:deckName,projectId:projectId||'import-'+(await hex(deckName)).slice(0,20),description,attribution,cards,assets,byteSize,...(Object.keys(noteStyles).length?{noteStyles}:{})},report:{...report,cards:cards.length,assets:deferred?referenced.size:assets.length}};}
// Export a validated stored or prepared deck without reconstructing the
// editable blocks through HTML. This is also the Reader's native ZIP API.
export async function buildStoredStudyZip({deck,assets,manifest}){
 const media=new Map(assets.map(a=>[a.filename,a.blob])),notes=new Map(),cards=[];
 for(const c of deck.cards){
  let noteId=c.siblingId,curriculumId='';
  try{const [kind,key]=JSON.parse(c.siblingId);noteId=key;if(kind==='curriculum')curriculumId=key;}catch{}
  if(!notes.has(noteId))notes.set(noteId,{id:noteId,curriculumId,source:'',nanpaFormat:false});
  const front=validTokens(c.frontTokens??parseGeneratedCardHtml(c.front)),back=validTokens(c.backTokens??parseGeneratedCardHtml(c.back));
  cards.push({cardId:c.id,logicalId:c.logicalId,siblingId:c.siblingId,
   modifiedAt:c.modifiedAt??c.ankiIdentity?.mod??Math.floor((deck.createdAt||deck.updatedAt||Date.now())/1000),
   ...(c.ankiIdentity?{ankiIdentity:c.ankiIdentity}:{}),...((c.legacyAnkiIdentity||c.packageTemplate&&!c.ankiIdentity)?{legacyAnkiIdentity:true}:{}),
   noteId,type:c.type,label:c.label,frontTokens:front,backTokens:back,tags:c.tags||'',moduleId:c.moduleId||'',
   provenance:storedProvenance(c,deck),...(c.tpEditor!==undefined?{tpEditor:c.tpEditor}:{})});
 }
 const project={projectId:deck.projectId||deck.id,deck:{name:deck.name,description:deck.description||''},notes:[...notes.values()]};
 return buildStudyZip({project,cards,media,attribution:deck.attribution||'',manifest});
}
// Site exports use the same schema and import pipeline, with no exemptions.
export async function buildStudyZip({project,cards,media,attribution='',manifest}){
 validateRegistry(manifest);
 const notes=new Map(project.notes.map(n=>[n.id,n])),names=new Set(),fields=manifest.fields,rows=[],expectedCards=[];
 const withEditor=cards.some(c=>c.tpEditor!==undefined);
 ck(!fields.some(f=>f.name===CARD_EDITOR_COLUMN),'CardEditor is a reserved native extension, not a mapped registry field');
 for(const c of cards){
  const n=notes.get(c.noteId);ck(n,'Missing source note');
  const front=validTokens(c.frontTokens??parseGeneratedCardHtml(c.front)),back=validTokens(c.backTokens??parseGeneratedCardHtml(c.back));
  for(const name of cardMedia({frontTokens:front,backTokens:back,ankiIdentity:c.ankiIdentity}))names.add(name);
  const editor=c.tpEditor===undefined?undefined:validatePortableCardEditor(c.tpEditor,{front,back});
  const provenance=exportProvenance(c,project,attribution);
  const r={frontText:tokenText(front),backText:tokenText(back),frontLayout:JSON.stringify(front),backLayout:JSON.stringify(back),frontImages:JSON.stringify(front.filter(x=>x.kind==='image').map(x=>x.filename)),backImages:JSON.stringify(back.filter(x=>x.kind==='image').map(x=>x.filename)),frontAudio:JSON.stringify(front.filter(x=>x.kind==='sound').map(x=>x.filename)),backAudio:JSON.stringify(back.filter(x=>x.kind==='sound').map(x=>x.filename)),noteId:n.id,curriculumId:n.curriculumId||'',source:n.source||'',nanpaFormat:String(!!n.nanpaFormat),cardType:c.type,label:c.label,tags:c.tags||'',module:moduleForCurriculumId(n.curriculumId)||c.moduleId||moduleForTags(c.tags),deck:project.deck.name,projectId:project.projectId,description:rows.length?'':project.deck.description||'',attribution:rows.length?'':attribution,provenance:JSON.stringify(provenance)};
  const siblingId=JSON.stringify([n.curriculumId?'curriculum':'note',n.curriculumId||n.id]),logicalId=JSON.stringify([siblingId,c.type]);
  r.cardId=await resolveExportCardId(project,c,notes);
  if(c.modifiedAt!==undefined)r.modifiedAt=String(c.modifiedAt);
  if(c.legacyAnkiIdentity)r.legacyAnkiIdentity='true';
  if(c.ankiIdentity){ck(fields.some(f=>f.role==='ankiIdentity'),'Manifest lacks Anki identity field');r.ankiIdentity=JSON.stringify(validateAnkiIdentity(c.ankiIdentity));}
  expectedCards.push({metadata:{id:r.cardId,logicalId,siblingId,moduleId:r.module,type:c.type,label:c.label,tags:r.tags},front,back,editor,provenance});
  const row=fields.map(f=>quoteField(r[f.role]??f.default));
  if(withEditor)row.push(quoteField(editor===undefined?'':JSON.stringify(editor)));
  rows.push(row.join('\t'));
 }
 const columns=fields.map(f=>f.name);if(withEditor)columns.push(CARD_EDITOR_COLUMN);
 const tsv='#separator:Tab\n#html:false\n#columns:'+columns.join('\t')+'\n'+rows.join('\n')+'\n',entries=[{name:'cards.tsv',data:tsv}];
 for(const name of names){const b=media.get(name);ck(b instanceof Blob,'Missing generated media '+name);entries.push({name:'media/'+name,data:b});}
 const blob=await createZipBlob(entries);
 const imported=await prepareImport(await inspectImport(new Uint8Array(await blob.arrayBuffer()),'export.zip',manifest),manifest);
 ck(imported.prepared.cards.length===cards.length&&imported.prepared.assets.length===names.size&&imported.report.excludedCards===0&&imported.report.missingMedia===0&&imported.report.warnings.length===0,'Generated ZIP did not round-trip');
 ck(imported.prepared.projectId===project.projectId&&imported.prepared.name===project.deck.name&&imported.prepared.description===(project.deck.description||'')&&imported.prepared.attribution===attribution,'Generated ZIP deck metadata differs after validation');
 for(let i=0;i<cards.length;i++){
  const c=cards[i],actual=imported.prepared.cards[i],e=expectedCards[i];
  if(c.legacyAnkiIdentity)ck(actual.legacyAnkiIdentity===true,'Generated ZIP lost legacy identity marker');
  if(c.modifiedAt!==undefined)ck(actual.modifiedAt===c.modifiedAt,'Generated ZIP lost modification timestamp');
  if(c.ankiIdentity)ck(JSON.stringify(actual.ankiIdentity)===JSON.stringify(validateAnkiIdentity(c.ankiIdentity)),'Generated ZIP lost Anki identity');
  for(const [k,v] of Object.entries(e.metadata))ck(actual[k]===v,'Generated ZIP card metadata differs after validation: '+k);
  ck(JSON.stringify(e.front)===JSON.stringify(actual.frontTokens)&&JSON.stringify(e.back)===JSON.stringify(actual.backTokens),'Generated ZIP card differs after validation');
  ck(JSON.stringify(e.editor)===JSON.stringify(actual.tpEditor),'Generated ZIP lost or changed CardEditor metadata');
  for(const field of e.provenance.fields||[])ck((actual.provenance.fields||[]).some(x=>x.name===field.name&&x.value===field.value),'Generated ZIP lost original metadata: '+field.name);
 }
 for(const a of imported.prepared.assets){const original=media.get(a.filename);ck(original instanceof Blob&&original.size===a.blob.size&&await hex(await original.arrayBuffer())===await hex(await a.blob.arrayBuffer()),'Generated ZIP media differs after validation');}
 return {blob,cardCount:cards.length,mediaCount:names.size};
}

export async function validateExportedApkg({blob,cards,media,manifest,project}){const result=await prepareImport(await inspectImport(new Uint8Array(await blob.arrayBuffer()),'export.apkg',manifest),manifest);const expected=referencedMedia(cards);ck(result.prepared.cards.length===cards.length&&result.prepared.assets.length===expected.size&&!result.report.excludedCards&&!result.report.missingMedia&&!result.report.externalMedia&&!result.report.unsupportedMedia&&!result.report.rejectedMediaCount&&!result.report.normalizedMediaCount,'Generated APKG failed restricted import round-trip validation.');const found=new Map(result.prepared.cards.map(c=>[JSON.stringify([c.ankiIdentity?.guid,c.ankiIdentity?.ord]),c]));result.prepared.cards=await Promise.all(cards.map(async c=>{const a=c.ankiIdentity,guid=a?.guid||await ankiGuidForCardId(await resolveExportCardId(project||{},c)),match=found.get(JSON.stringify([guid,a?.ord??0]));ck(match,'Generated APKG lost a card');return match;}));ck(new Set(result.prepared.cards).size===cards.length,'Generated APKG repeats a card');for(let i=0;i<cards.length;i++){if(project||cards[i].cardId!==undefined){const expectedGuid=cards[i].ankiIdentity?.guid||await ankiGuidForCardId(await resolveExportCardId(project||{},cards[i]));ck(result.prepared.cards[i].ankiIdentity?.guid===expectedGuid&&result.prepared.cards[i].ankiIdentity?.ord===(cards[i].ankiIdentity?.ord??0),'Generated APKG persistent GUID/ordinal differs after validation');if(!cards[i].ankiIdentity||cards[i].ankiIdentity.native)ck(result.prepared.cards[i].id===await resolveExportCardId(project||{},cards[i]),'Generated APKG lost internal persistent identity');}ck(JSON.stringify(validTokens(parseGeneratedCardHtml(cards[i].front)))===JSON.stringify(result.prepared.cards[i].frontTokens)&&JSON.stringify(validTokens(parseGeneratedCardHtml(cards[i].back)))===JSON.stringify(result.prepared.cards[i].backTokens),'Generated APKG card differs after validation');}for(const a of result.prepared.assets){const original=media.get(a.filename);ck(original instanceof Blob&&original.size===a.blob.size&&await hex(await original.arrayBuffer())===await hex(await a.blob.arrayBuffer()),'Generated APKG media differs after validation');}return result;}
