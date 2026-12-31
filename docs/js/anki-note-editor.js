/* Edits the fields of one Anki note, or creates a note. A field is shown as
 * plain text; pictures, sounds and links appear as numbered markers so they can
 * be moved or deleted but never altered. Nothing typed here is read as HTML. */
import {validTokens,tokensHtml} from './anki-study-data.js?v=123';
import {parseGeneratedCardHtml} from './anki-package-exporter.js?v=123';
import {renderIdentitySides,noteOrdinals,createdNoteRecipe,recipeTemplate} from './anki-identity.js?v=123';
import {CREATABLE_NOTE_TYPES,latinToSitelen,parseCloze} from './anki-note-types.js?v=123';
import {ensureCardFont,hasSitelen} from './anki-card-font.js?v=97';
import {validateMedia} from './anki-interchange-media.js?v=123';
import {stopMediaPlayback} from './anki-external-media.js?v=123';
import {renderSide} from './anki-study.js?v=123';

const SHORT={strong:'b',em:'i',u:'u',sub:'sub',sup:'sup'},LONG=Object.fromEntries(Object.entries(SHORT).map(([k,v])=>[v,k]));
const markerName=t=>t.kind==='image'?'image '+(t.alt||t.filename):t.kind==='sound'?'audio '+t.filename:t.kind==='url'?'link '+(t.label||t.url):'formatted text';
const marker=(n,t)=>`⟦${n}: ${markerName(t).replace(/[⟦⟧\r\n]/g,' ').slice(0,80)}⟧`;
// Returns null when a field's layout cannot be shown as text without loss.
export function fieldToText(html,kept){
  const start=kept.length;let text='';
  for(const t of parseGeneratedCardHtml(html)){
    if(t.kind==='text'&&t.format!=='markdown')text+=t.text;else if(t.kind==='br')text+='\n';
    else if((t.kind==='open'||t.kind==='close')&&SHORT[t.tag])text+=`<${t.kind==='close'?'/':''}${SHORT[t.tag]}>`;
    else if(['image','sound','url','text'].includes(t.kind)){kept.push(t);text+=marker(kept.length,t);}
    else{kept.length=start;return null;}
  }
  let same=false;try{same=textToField(text,kept)===tokensHtml(parseGeneratedCardHtml(html));}catch{}
  if(!same){kept.length=start;return null;}return text;
}
export function textToField(text,kept){
  const out=[],open=[];
  for(const part of String(text).replace(/\r\n?/g,'\n').split(/(\n|<\/?(?:b|i|u|sub|sup)>|⟦\d+:[^⟦⟧\n]*⟧)/)){
    if(!part)continue;const tag=/^<(\/?)(b|i|u|sub|sup)>$/.exec(part),mark=/^⟦(\d+):/.exec(part);
    if(part==='\n')out.push({kind:'br'});
    else if(mark&&kept[mark[1]-1])out.push(kept[mark[1]-1]);
    else if(tag&&!tag[1]){open.push(LONG[tag[2]]);out.push({kind:'open',tag:LONG[tag[2]]});}
    else if(tag&&open.at(-1)===LONG[tag[2]])out.push({kind:'close',tag:open.pop()});
    else if(tag)throw Error(`Formatting is not paired correctly near ${part}`);
    else out.push({kind:'text',text:part});
  }
  if(open.length)throw Error(`Formatting <${SHORT[open.at(-1)]}> is not closed.`);
  const html=tokensHtml(validTokens(out));parseGeneratedCardHtml(html);return html;
}
export function nextGap(text){let max=0;for(const m of String(text).matchAll(/\{\{c([\d,]+)::/g))for(const n of m[1].split(','))max=Math.max(max,Number(n));return max+1;}

const $=id=>document.getElementById(id),make=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
let session=null;const urls=new Set();
export const noteEditorOpen=()=>!!session;
const message=m=>{$('noteEditorStatus').textContent=m;};
function releasePreview(){stopMediaPlayback();for(const u of urls)URL.revokeObjectURL(u);urls.clear();$('noteEditorPreview').replaceChildren();}
function collect(){return session.recipe.names.map((_,i)=>{const area=session.areas.get(i);if(!area)return session.fields[i];try{const v=textToField(area.value,session.kept);if(session.recipe.cloze?.index===i)parseCloze(v);return v;}catch(e){throw Error(`${session.recipe.names[i]}: ${e.message}`);}});}
function preview(){
  if(!session)return;releasePreview();const host=$('noteEditorPreview');
  try{
    const fields=collect(),ords=noteOrdinals(session.recipe,fields);$('noteEditorCount').textContent=ords.length?`${ords.length} card${ords.length===1?'':'s'}`:'No cards yet';
    for(const ord of ords.slice(0,6)){
      const [front,back]=renderIdentitySides(session.recipe,ord,fields),row=make('div');row.className='noteEditorCard';
      for(const [label,html] of [['Question',front],['Answer',back]]){const s=make('section');s.className='ankiSide';const body=make('div');body.className='ankiCard';s.append(make('h4',label),body);renderSide(body,html,session.media,null,urls,true,{autoImages:false});row.append(s);}
      host.append(make('p',session.recipe.cloze?`Gap ${ord+1}`:recipeTemplate(session.recipe,ord).name),row);
    }
    if(ords.length>6)host.append(make('p',`…and ${ords.length-6} more.`));message('');
  }catch(e){$('noteEditorCount').textContent='';message(e.message);}
}
function replaceSelection(area,fn){const a=area.selectionStart,b=area.selectionEnd,text=fn(area.value.slice(a,b));area.setRangeText(text,a,b,'select');area.focus();changed();}
function changed(){if(!session)return;session.dirty=true;clearTimeout(session.timer);session.timer=setTimeout(preview,250);if([...session.areas.values()].some(a=>hasSitelen(a.value)))void ensureCardFont();}
function toolButton(label,title,fn){const b=make('button',label);b.type='button';b.title=title;b.addEventListener('click',()=>{try{fn();}catch(e){message(e.message);}});return b;}
async function attach(area,file){
  const owner=session,data=new Uint8Array(await file.arrayBuffer()),ext=(/\.([a-z0-9]+)$/i.exec(file.name)?.[1]||'').toLowerCase();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join(''),name=`tp_nln_user_${hash}.${ext}`,v=await validateMedia(name,data);
  if(session!==owner)return;const token=v.type.startsWith('image/')?{kind:'image',filename:name,alt:file.name.slice(0,80)}:{kind:'sound',filename:name};
  session.media.set(name,v.blob);session.kept.push(token);replaceSelection(area,s=>s+marker(session.kept.length,token));
}
function build(){
  const {recipe}=session,host=$('noteEditorFields');host.replaceChildren();session.areas=new Map();session.kept=[];
  recipe.names.forEach((name,i)=>{
    const occlusion=recipe.occlusion,fixed=occlusion&&(i===occlusion.occlusion||i===occlusion.image),text=fixed?null:fieldToText(session.fields[i],session.kept);
    const box=make('div');box.className='noteEditorField';
    if(text===null){box.append(make('strong',name),make('p',fixed?'The picture and its hidden areas are kept unchanged. Edit them in Anki.':'This field has a layout that can only be edited in Anki. It is kept unchanged.'));host.append(box);return;}
    const label=make('label',name),area=make('textarea');area.value=text;area.rows=recipe.cloze?.index===i?4:2;area.id='noteField'+i;label.htmlFor=area.id;area.addEventListener('input',changed);session.areas.set(i,area);
    const tools=make('div');tools.className='noteEditorTools';
    if(recipe.cloze?.index===i)tools.append(toolButton('Make gap','Hide the selected words on a new card',()=>{if(area.selectionStart===area.selectionEnd)throw Error('Select the words to hide first.');replaceSelection(area,s=>`{{c${nextGap(area.value)}::${s}}}`);}));
    tools.append(toolButton('Bold','Bold the selected text',()=>replaceSelection(area,s=>`<b>${s}</b>`)),toolButton('sitelen pona','Change the selected toki pona words to sitelen pona',()=>{if(area.selectionStart===area.selectionEnd)throw Error('Select the toki pona words to change first.');replaceSelection(area,latinToSitelen);}));
    const input=make('input');input.type='file';input.hidden=true;input.accept='.png,.jpg,.jpeg,.webp,.gif,.wav,.mp3,.m4a,.ogg,.oga,.opus';input.addEventListener('change',()=>{const f=input.files[0];input.value='';if(f)void attach(area,f).catch(e=>message(e.message));});
    tools.append(toolButton('Picture or audio','Insert a file at the cursor',()=>input.click()),input);box.append(label,area,tools);host.append(box);
  });
  preview();
}
function choose(kind){session.kind=kind;session.recipe=createdNoteRecipe(kind);session.fields=session.recipe.names.map(()=>'');build();}
// identity: edit an existing note. Without it, a new note is created.
export function openNoteEditor({identity=null,cardCount=0,assets,save}){
  if(session)return;session={save,media:new Map(assets.map(a=>[a.filename,a.blob])),dirty:false,saving:false,kind:null,recipe:identity?.recipe,fields:identity?[...identity.fields]:[],areas:new Map(),kept:[]};
  $('noteEditorTitle').textContent=identity?'Edit note':'Add Anki note';$('noteEditorNew').hidden=!!identity;$('noteEditorTags').value='';
  $('noteEditorHelp').textContent=identity?`Note type: ${identity.recipe.name}. Saving updates ${cardCount===1?'its card':`all ${cardCount} of its cards`}.`:'A note is a set of fields. Anki makes one or more cards from it.';
  if(identity)build();else{$('noteEditorKind').replaceChildren(...Object.entries(CREATABLE_NOTE_TYPES).map(([k,d])=>new Option(d.label,k)));$('noteEditorKind').value='cloze';choose('cloze');}
  $('noteEditorDialog').showModal();[...session.areas.values()][0]?.focus();
}
function close(){if(!session||session.saving)return;if(session.dirty&&!confirm('Discard the changes to this note?'))return;finish();}
function finish(){clearTimeout(session?.timer);session=null;releasePreview();$('noteEditorFields').replaceChildren();$('noteEditorDialog').close();}
export function wireNoteEditor(){
  $('noteEditorCancel').addEventListener('click',close);$('noteEditorDialog').addEventListener('cancel',e=>{e.preventDefault();close();});
  $('noteEditorKind').addEventListener('change',()=>{const texts=[...session.areas.values()].map(a=>a.value),kept=session.kept;choose($('noteEditorKind').value);session.kept.push(...kept);[...session.areas.values()].forEach((a,i)=>{if(texts[i])a.value=texts[i];});preview();});
  $('noteEditorSave').addEventListener('click',async()=>{
    if(!session||session.saving)return;const owner=session;let fields;try{fields=collect();if(!noteOrdinals(owner.recipe,fields).length)throw Error(owner.recipe.cloze?'Mark at least one gap: select a word and press “Make gap”.':'Fill in the question side.');}catch(e){message(e.message);return;}
    const tags=$('noteEditorTags').value.trim().split(/\s+/).filter(Boolean).join(' ');owner.saving=true;$('noteEditorSave').disabled=true;message('Saving…');
    try{await owner.save(fields,[...owner.media].map(([filename,blob])=>({filename,blob})),owner.kind,tags);owner.saving=false;finish();}catch(e){message(e.message);}finally{owner.saving=false;$('noteEditorSave').disabled=false;}
  });
}
