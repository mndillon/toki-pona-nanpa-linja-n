/* One geometry workspace, mounted in Preview or Ligatures. The legacy proof
 * remains an explicit separate operation until the replacement exporter lands. */
import {SCALE_LABELS,compositionSettings,effectiveSettings,updateCompositionSettings,previewEntries,PreviewArtworkCache,planPair,ordinaryList,renderResolvedSvg,cleanSettings,pairKey,templateKey} from './shared-preview.js?v=0.3.66-live.14';
import {resolveStructure,STRUCTURE_KINDS} from './shared-structures.js';
import {setupStructureControls} from './shared-structure-ui.js';
const $=id=>document.getElementById(id);
let assetsPromise;
async function loadAssets(){
  if(!assetsPromise)assetsPromise=Promise.all([
    fetch(new URL('../assets/shared-compiler-catalogue.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Missing compiler catalogue');return r.json();}),
    fetch(new URL('../assets/fairfax-templates/FairfaxPonaHD.ttf',import.meta.url)).then(async r=>{if(!r.ok)throw Error('Missing local reference artwork');return new Uint8Array(await r.arrayBuffer());})
  ]).then(([manifest,fairfaxBytes])=>({manifest,fairfaxBytes})).catch(e=>{assetsPromise=null;throw e;});
  return assetsPromise;
}
const CONTROL_IDS={firstScale:'sharedFirstScale',secondScale:'sharedSecondScale',mode:'sharedMode',automatic:'sharedAutoFit',x:'sharedX',y:'sharedY',gap:'sharedGap',minimumClearance:'sharedClearance',customAdvance:'sharedAdvance'};
const message=e=>String(e?.message||e);
export function setupSharedPreview({getProject,getSlots,getSourceBytes,getCore,onSave,onSaveStructure=()=>{},onEditStructureGlyph,assets=loadAssets,requestFrame=requestAnimationFrame,cancelFrame=cancelAnimationFrame}){
  const root=$('sharedPreviewWorkspace');let frame=0,epoch=0,active=false,project=null,core=null,cache=null,ready=null,state=null,scope='global',draft=null,selected=null,defaultPairScope=false;
  const structureUI=setupStructureControls({queue,onSave:(owner,next)=>{if(owner===project&&valid())onSaveStructure(owner,next);},onEditGlyph:(owner,id,guide)=>{if(owner===project&&valid())onEditStructureGlyph?.(owner,id,guide);}});
  const choice=()=>({first:$('sharedFirst').value,operator:$('sharedOperator').value,second:$('sharedSecond').value});
  const valid=()=>active&&project===getProject();
  function clearImages(){for(const id of ['sharedOpenInk','sharedCartInk','sharedPiInk'])$(id).replaceChildren();$('sharedMeasurements').textContent='';}
  function loading(s){$('sharedPreviewStatus').textContent=s;}
  function setEnabled(on){for(const e of root.querySelectorAll('[data-shared-edit]'))e.disabled=!on;}
  function setScope(value){scope=value;$('sharedEditScope').value=value;$('sharedScope').textContent=({global:'Global defaults',template:`Default for ${selected.first}${selected.operator}…`,override:`Exact pair ${selected.first}${selected.operator}${selected.second}`})[scope];$('sharedSaveTemplate').textContent=`Use as default for all ${selected.first}${selected.operator} ligatures`; $('sharedSaveOverride').textContent=`Save ${selected.first}${selected.operator}${selected.second} override`;}
  function scopeSettings(target){
    const {first,operator,second}=selected;const global=state.global[operator];const template=state.templates[templateKey(first,operator)];const override=state.overrides[pairKey(first,operator,second)];
    return cleanSettings(target==='global'?global:target==='template'?template||global:override||template||global,operator);
  }
  function chooseScope(target){setScope(target);draft=scopeSettings(target);writeControls();queue();}
  function writeControls(){
    for(const [key,id] of Object.entries(CONTROL_IDS)){const e=$(id);if(key==='automatic')e.checked=draft.automatic;else e.value=draft[key]??'';}
    describeControls();
  }
  function describeControls(){
    const mode=draft.mode,stack=mode==='stack',nest=mode==='nest';
    $('sharedFirstLabel').textContent=stack?'Bottom glyph size':nest?'Outer glyph size':'First glyph size';$('sharedSecondLabel').textContent=stack?'Top glyph size':nest?'Inner glyph size':'Second glyph size';
    $('sharedModeField').hidden=selected.operator!=='&';$('sharedAutoField').hidden=!nest;$('sharedGapField').hidden=!stack;$('sharedAdvanceField').hidden=mode!=='custom';
    $('sharedYLabel').textContent=stack?'Baseline offset (up +)':'Vertical offset (up +)';
    for(const key of ['firstScale','secondScale'])$(`${CONTROL_IDS[key]}Value`).textContent=SCALE_LABELS[draft[key]];
    for(const key of ['x','y','gap','minimumClearance'])$(`${CONTROL_IDS[key]}Value`).textContent=String(draft[key]);
  }
  function readControls(){const s={};for(const [key,id] of Object.entries(CONTROL_IDS)){const e=$(id);s[key]=key==='automatic'?e.checked:key==='mode'?e.value:key==='customAdvance'&&e.value===''?null:Number(e.value);}return cleanSettings(s,selected.operator);}
  function render(){
    if(!valid()||!ready?.pool||!draft)return;
    clearImages();
    try{
      const {pool,provenance}=ready;const stack=effectiveSettings(state,selected.first,'-',selected.second).settings;
      const {plan,cells}=planPair(core,pool,selected.first,selected.operator,selected.second,draft,stack);
      renderResolvedSvg($('sharedOpenInk'),ordinaryList(pool,plan));
      const notes=[`${selected.first}: ${provenance[selected.first]} · ${selected.second}: ${provenance[selected.second]}`];
      const effective=effectiveSettings(state,selected.first,selected.operator,selected.second);
      if((scope==='global'&&effective.source!=='global')||(scope==='template'&&effective.source==='override'))notes.push('Showing the selected editing scope; a more specific saved setting takes precedence for this exact pair.');
      if(plan.fallback==='separate')notes.push('Automatic &: no safe composition; separate base glyphs shown.');
      else{
        const c=plan.clearance;notes.push(`Resolved sizes ${SCALE_LABELS[plan.firstScaleIndex]} / ${SCALE_LABELS[plan.secondScaleIndex]}; advance ${plan.width} u.`);
        notes.push(`Requested clearance ${draft.minimumClearance} u; measured ≈ ${c.measured.toFixed(1)} u (conservative lower bound ${c.lowerBound.toFixed(1)} u).`);
        if(plan.fallback==='stack')notes.push('Automatic &: nesting did not fit; using stacking defaults.');
        if(!plan.fits)notes.push(c.collision?'Warning: ink overlaps.':c.uncertain?'Warning: clearance cannot be established at this precision.':!plan.insideRegion?'Warning: inner glyph extends beyond its placement region.':'Warning: requested clearance is not satisfied.');
      }
      $('sharedMeasurements').textContent=notes.join(' ');
      const results={};
      for(const kind of STRUCTURE_KINDS){
        try{
          if(structureUI.invalidKind()===kind)throw Error(structureUI.invalidMessage());
          const {plan:structure,list}=resolveStructure(core,pool,kind,structureUI.settings()[kind],cells,{example:true});
          renderResolvedSvg($(kind==='cartouche'?'sharedCartInk':'sharedPiInk'),list);
          const recipe=structureUI.settings()[kind];
          const sources=['start',...(kind==='cartouche'?['end']:[]),...(recipe.bands?[]:['extension'])].map(r=>provenance[`${kind}-${r}`]||'missing');
          $(kind==='cartouche'?'sharedCartSourceStatus':'sharedPiSourceStatus').textContent=sources.some(v=>v.includes('reference'))?(sources.every(v=>v.includes('reference'))&&!recipe.bands?'Reference artwork':'Mixed / reference artwork'):sources.every(v=>v==='imported')&&!recipe.bands?'Imported artwork':'Designer artwork';
          results[kind]={plan:structure};
          const top=structure.bands.at(-1)[0],bottom=structure.bands[0][1];
          const bad=structure.cells.some(cell=>cell.content.some(p=>p.inkBounds&&(p.y+p.inkBounds[1]<bottom||(kind==='cartouche'&&p.y+p.inkBounds[3]>top))));
          if(bad)$('sharedMeasurements').textContent+=` ${kind}: ink reaches beyond the rail clearance.`;
        }catch(e){$(kind==='cartouche'?'sharedCartSourceStatus':'sharedPiSourceStatus').textContent='Join unavailable';results[kind]={error:message(e)};$('sharedMeasurements').textContent+=` ${kind}: ${message(e)}.`;}
      }
      structureUI.update(results);
      loading('Direct outline preview · no font compilation.');
    }catch(e){clearImages();structureUI.update({});loading('Geometry unavailable: '+message(e));}
  }
  function queue(){if(frame)cancelFrame(frame);frame=requestFrame(()=>{frame=0;render();});}
  function save(target=scope,remove=false){
    if(!valid()||!selected||!draft)return;
    try{const next=updateCompositionSettings(state,{scope:target,...selected,settings:draft,remove});onSave(project,next);state=next;if(remove){const effective=effectiveSettings(state,selected.first,selected.operator,selected.second);chooseScope(effective.source);}else chooseScope(target);}catch(e){loading('Could not save settings: '+message(e));}
  }
  function selectPair(){
    if(!valid()||!ready?.entries)return;selected=choice();const effective=effectiveSettings(state,selected.first,selected.operator,selected.second);const initial=defaultPairScope?'override':effective.source;setScope(initial);draft=scopeSettings(initial);writeControls();
    try{const refs=ready.manifest.entries.filter(e=>e.donorRole==='structure'||e.id==='tally');const entries=[ready.entries.find(e=>e.id===selected.first),ready.entries.find(e=>e.id===selected.second),...refs];if(entries.some(e=>!e))throw Error('Selected artwork is unavailable');
      const {pool,provenance}=cache.pool(entries,{project,sourceBytes:ready.sourceBytes,fairfaxBytes:ready.fairfaxBytes});ready={...ready,pool,provenance};structureUI.setArtwork(pool,provenance,core);setEnabled(true);queue();
    }catch(e){ready={...ready,pool:null};structureUI.setArtwork(null,null,core);structureUI.update({});setEnabled(false);for(const id of ['sharedFirst','sharedSecond','sharedOperator'])$(id).disabled=false;clearImages();loading('Artwork unavailable: '+message(e));}
  }
  function populate(entries){for(const [id,fallback] of [['sharedFirst','jan'],['sharedSecond','kule']]){const e=$(id),last=e.value;e.replaceChildren();for(const row of entries){const opt=document.createElement('option');opt.value=row.id;opt.textContent=row.id;e.appendChild(opt);}e.value=entries.some(row=>row.id===last)?last:entries.some(row=>row.id===fallback)?fallback:entries[0]?.id||'';}}
  async function open(mount){
    if(mount&&root.parentNode!==mount)mount.appendChild(root);defaultPairScope=root.parentNode?.id==='sharedLigatureMount';active=true;const ticket=++epoch;project=getProject();ready=null;draft=null;selected=null;structureUI.close();setEnabled(false);clearImages();loading('Loading local outlines…');
    try{
      const loaded=await assets();if(ticket!==epoch||!valid())return;
      const current=getCore();if(core!==current){core=current;cache=new PreviewArtworkCache(core);}
      state=compositionSettings(project.settings?.sharedComposition);structureUI.open(project);const entries=previewEntries(loaded.manifest,getSlots(),project);if(!entries.length)throw Error('No composable artwork');
      ready={...loaded,entries,sourceBytes:getSourceBytes()};populate(entries);selectPair();
    }catch(e){if(ticket===epoch&&valid())loading('Direct preview unavailable: '+message(e));}
  }
  for(const id of ['sharedFirst','sharedSecond','sharedOperator'])$(id).addEventListener('change',selectPair);
  $('sharedEditScope').addEventListener('change',()=>{if(valid()&&draft)chooseScope($('sharedEditScope').value);});
  for(const id of Object.values(CONTROL_IDS)){
    const e=$(id);e.addEventListener('input',()=>{if(!valid()||!draft)return;draft=readControls();describeControls();queue();});
    e.addEventListener('change',()=>{if(!valid()||!draft)return;draft=readControls();save();});
  }
  $('sharedSaveGlobal').onclick=()=>save('global');$('sharedSaveTemplate').onclick=()=>save('template');$('sharedSaveOverride').onclick=()=>save('override');$('sharedResetScope').onclick=()=>save(scope,true);
  $('sharedUndo')?.addEventListener('click',()=>root.dispatchEvent(new CustomEvent('shared-preview-undo',{bubbles:true})));
  $('sharedRedo')?.addEventListener('click',()=>root.dispatchEvent(new CustomEvent('shared-preview-redo',{bubbles:true})));
  return {open,close(){active=false;++epoch;if(frame)cancelFrame(frame);frame=0;ready=null;draft=null;structureUI.close();},refresh(){if(active)return open(root.parentNode);}};
}
