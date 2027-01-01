/* Dev.6 structural controls. The main preview owns artwork and the animation
 * frame; this controller owns only a project-scoped editable recipe. */
import {cleanStructure,structureSettings,inspectAttachment,manualExtension} from './shared-structures.js';
import {renderResolvedSvg} from './shared-preview.js?v=0.3.66-live.19';
const $=id=>document.getElementById(id);
const fields={startJoinX:'sharedStartJoinX',startAdvance:'sharedStartAdvance',endJoinX:'sharedEndJoinX',endAdvance:'sharedEndAdvance',overlap:'sharedRailOverlap',repeat:'sharedCellRepeat',tallyCount:'sharedTallyCount',tallyPitch:'sharedTallyPitch',tallyY:'sharedTallyY'};
const bandFields=['sharedLowerBottom','sharedLowerTop','sharedUpperBottom','sharedUpperTop'];
const n=id=>$(id).value===''?null:Number($(id).value);
const message=e=>String(e?.message||e);
export function setupStructureControls({queue,onSave,onEditGlyph}){
  let owner=null,state=null,draft=null,pool=null,provenance=null,core=null,valid=false,invalidMessage='',results={};
  const kind=()=>$('sharedStructureKind').value;
  const role=()=>$('sharedStructureComponent').value;
  const artwork=id=>pool?.artwork.find(a=>a.id===id);
  function write(){
    const k=kind(),s=draft[k];for(const [key,id] of Object.entries(fields))$(id).value=s[key]??'';
    $('sharedEndFields').hidden=k!=='cartouche';$('sharedUpperFields').hidden=k!=='cartouche';$('sharedTallyFields').hidden=k!=='cartouche';
    $('sharedExtensionMode').value=s.bands?'manual':'artwork';$('sharedSpanFields').hidden=!!s.bands;$('sharedBandsFields').hidden=!s.bands;
    $('sharedSpanMin').value=s.extensionSpan?.[0]??'';$('sharedSpanMax').value=s.extensionSpan?.[1]??'';
    for(const [i,id] of bandFields.entries())$(id).value=s.bands?.flat()[i]??'';
    $('sharedStructureEndOption').disabled=k!=='cartouche';if(k!=='cartouche'&&role()==='end')$('sharedStructureComponent').value='start';
    $('sharedEditStructureGlyph').disabled=role()==='extension'||!pool;
    $('sharedStructureStatus').textContent='Changes are previewed immediately. Save to keep the current recipe.';
  }
  function defaultsForManual(){
    const k=kind(),a=artwork(`${k}-extension`);
    // Use measured actual extension dimensions where possible. If no valid
    // span is available, the explicit switch to manual mode starts with
    // clearly labelled reference coordinates, not a silent fallback.
    try{return inspectAttachment(core,k,'extension',a,{extensionSpan:null}).bands;}
    catch{return k==='cartouche'?[[-290,-210],[810,890]]:[[-290,-210]];}
  }
  function pending(){valid=false;$('sharedSaveStructure').disabled=true;}
  function read(){
    if(!owner||!draft)return;pending();
    try{
      const k=kind(),s={};for(const [key,id] of Object.entries(fields))s[key]=n(id);
      if(k!=='cartouche')s.tallyCount=0;
      const span=[n('sharedSpanMin'),n('sharedSpanMax')];s.extensionSpan=span.every(x=>x==null)?null:span;
      if($('sharedExtensionMode').value==='manual'){s.bands=k==='cartouche'?[[n(bandFields[0]),n(bandFields[1])],[n(bandFields[2]),n(bandFields[3])]]:[[n(bandFields[0]),n(bandFields[1])]];s.extensionSpan=null;}
      // Do not turn a partially entered coordinate into a different valid
      // recipe. Blank optional fields mean auto, blank required fields fail.
      for(const key of ['overlap','repeat','tallyCount','tallyPitch','tallyY'])if(s[key]==null)throw Error(`${key} is required`);
      draft[k]=cleanStructure(s,k);invalidMessage='';queue();
    }catch(e){invalidMessage=message(e);$('sharedStructureStatus').textContent=invalidMessage;valid=false;$('sharedSaveStructure').disabled=true;queue();}
  }
  function showSource(){
    const svg=$('sharedStructureInk');svg.replaceChildren();if(!pool||!draft||!owner)return;
    const k=kind(),r=role(),s=draft[k],id=`${k}-${r}`;
    const a=r==='extension'&&s.bands?manualExtension(k,s.bands):artwork(id);
    $('sharedEditStructureGlyph').disabled=r==='extension'||!a;
    $('sharedStructureSource').textContent=a?`${id}: ${r==='extension'&&s.bands?'designer-defined straight rail bands':provenance[id]||'source artwork'}`:`Missing ${id}`;
    if(!a)return;
    try{
      const data=renderResolvedSvg(svg,{advance:a.advance,items:[{artwork:a,variant:{xScaleQ14:16384,yScaleQ14:16384},x:0,y:0,role:'source'}]});
      // renderResolvedSvg returns the exact outline viewBox. Add attachment
      // guides in font coordinates; SVG only visualizes the measured bands.
      const measure=inspectAttachment(core,k,r,a,r==='extension'&&s.bands?{...s,extensionSpan:[100,1100]}:s);
      const [x,y,w,h]=data.viewBox;const ns='http://www.w3.org/2000/svg';
      function line(x1,y1,x2,y2,stroke){const e=document.createElementNS(ns,'line');for(const [key,v] of Object.entries({x1,y1,x2,y2,stroke,'stroke-width':2,'vector-effect':'non-scaling-stroke','stroke-dasharray':'5 3'}))e.setAttribute(key,v);svg.appendChild(e);}
      for(const [b,t] of measure.bands)for(const edge of [b,t])line(x,-edge,x+w,-edge,'#0e8a73');
      const joins=measure.joinX==null?measure.extensionSpan:[measure.joinX];for(const j of joins)line(j,y,j,y+h,'#b66a19');
      $('sharedStructureSource').textContent+=` · ${measure.joinX==null?'straight span '+measure.extensionSpan.join('…'):'join X '+measure.joinX} · ink bands ${measure.bands.map(b=>b.join('…')).join(' / ')} u`;
    }catch(e){$('sharedStructureSource').textContent+=' · '+message(e);}
  }
  function update(nextResults){
    results=nextResults;const k=kind(),r=results[k];if(!owner||!draft)return;
    valid=!invalidMessage&&!!r?.plan;
    $('sharedSaveStructure').disabled=!valid;
    $('sharedStructureStatus').textContent=invalidMessage||(!r?'Waiting for resolved geometry…':r.error?`Cannot align ${k}: ${r.error}`:`${k}: verified join bands ${r.plan.bands.map(b=>b.join('…')).join(' / ')} u; start scale ${(r.plan.start.scaleQ14/16384*100).toFixed(1)}%${r.plan.end?'; end scale '+(r.plan.end.scaleQ14/16384*100).toFixed(1)+'%':''}.`);
    if($('sharedStructurePanel').open)showSource();
  }
  $('sharedStructureKind').onchange=()=>{if(!draft)return;invalidMessage='';pending();write();queue();};
  $('sharedStructureComponent').onchange=showSource;
  $('sharedStructurePanel').addEventListener('toggle',()=>{if($('sharedStructurePanel').open)showSource();});
  for(const id of [...Object.values(fields),...bandFields,'sharedSpanMin','sharedSpanMax'])$(id).addEventListener('input',read);
  $('sharedExtensionMode').onchange=()=>{if(!draft)return;const s=draft[kind()];s.bands=$('sharedExtensionMode').value==='manual'?defaultsForManual():null;invalidMessage='';pending();write();queue();};
  $('sharedSaveStructure').onclick=()=>{if(!owner||!valid||!draft)return;try{const next=structureSettings(state);next[kind()]=cleanStructure(draft[kind()],kind());onSave(owner,next);state=next;$('sharedStructureStatus').textContent='Structural settings saved. The legacy exporter remains unchanged.';}catch(e){$('sharedStructureStatus').textContent=message(e);}};
  $('sharedResetStructure').onclick=()=>{if(!owner||!draft)return;draft[kind()]=cleanStructure(null,kind());invalidMessage='';pending();write();queue();};
  $('sharedEditStructureGlyph').onclick=()=>{
    if(!owner||role()==='extension')return;const k=kind(),r=role(),s=draft[k],a=artwork(`${k}-${r}`);let guide=null;
    if(a){
      const x=(r==='start'?s.startJoinX:s.endJoinX)??(r==='start'?a.advance:0);
      try{const source=inspectAttachment(core,k,r,a,s);guide={joinX:x,bands:source.bands,label:'Shared source attachment'};}
      catch{try{guide={joinX:x,bands:s.bands||inspectAttachment(core,k,'extension',artwork(`${k}-extension`),s).bands,label:'Shared target attachment'};}catch{guide={joinX:x,bands:[],label:'Shared join'};}}
    }
    onEditGlyph?.(owner,`${k}-${r}`,guide);
  };
  return {open(project){owner=project;state=structureSettings(project.settings?.sharedStructures);draft=structureSettings(state);invalidMessage='';results={};pool=null;write();$('sharedSaveStructure').disabled=true;},setArtwork(p,prov,c){pool=p;provenance=prov;core=c;pending();},settings(){return draft;},invalidKind(){return invalidMessage?kind():null;},invalidMessage(){return invalidMessage;},update,close(){owner=null;draft=null;pool=null;valid=false;results={};$('sharedStructureInk').replaceChildren();$('sharedStructureSource').textContent='Loading source artwork…';$('sharedEditStructureGlyph').disabled=true;$('sharedSaveStructure').disabled=true;}};
}
