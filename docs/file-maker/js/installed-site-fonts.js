/* Browser-local installed font management; no project or compiler changes. */
import {listInstalledSiteFonts,deleteInstalledSiteFont,SITE_FONT_CHANGED_EVENT} from './site-font-publisher.js?v=0.3.65.6-profile-selection';

export function initInstalledSiteFonts({root=document,onStatus=()=>{}}={}) {
  const list=root.getElementById('installedSiteFontsList');
  const count=root.getElementById('installedSiteFontsCount');
  const refreshButton=root.getElementById('btnRefreshInstalledSiteFonts');
  const message=root.getElementById('installedSiteFontsMessage');
  if(!list||!count||!refreshButton||!message)return null;
  let externalBusy=false,deleting=false,loading=false,serial=0;
  function updateButtons(){
    const disabled=externalBusy||deleting||loading;
    refreshButton.disabled=disabled;
    for(const button of list.querySelectorAll('button'))button.disabled=disabled;
  }
  async function refresh(){
    const token=++serial;
    loading=true;updateButtons();message.textContent='Loading installed fonts…';
    try{
      const records=await listInstalledSiteFonts();
      if(token!==serial)return;
      list.replaceChildren();count.textContent=`${records.length} ${records.length===1?'font':'fonts'}`;
      message.textContent=records.length?'':'No site fonts installed.';
      for(const record of records){
        const row=root.createElement('li');row.className='installed-site-font-row';
        const info=root.createElement('div');info.className='installed-site-font-info';
        const name=root.createElement('strong');name.textContent=record.label;name.title=record.label;
        const version=root.createElement('span');version.className='small muted';version.textContent=record.version?`Version ${record.version}`:'Version unavailable';
        info.append(name,version);
        const button=root.createElement('button');button.type='button';button.className='mini danger';button.textContent='Delete';
        button.setAttribute('aria-label',`Delete installed font ${record.label}`);
        button.addEventListener('click',()=>void remove(record));row.append(info,button);list.append(row);
      }
    }catch(error){
      if(token!==serial)return;
      list.replaceChildren();count.textContent='';message.textContent='Could not read installed fonts: '+String(error?.message||error);
    }finally{if(token===serial){loading=false;updateButtons();}}
  }
  async function remove(record){
    if(externalBusy||deleting||loading)return;
    if(!window.confirm(`Remove “${record.label}” from this browser’s site font library?\n\nBoth font files will be removed from the website font selectors. Editable projects and downloaded ZIP files will not be changed.`))return;
    deleting=true;updateButtons();
    try{
      const removed=await deleteInstalledSiteFont(record.fontKey,record.updatedAt);
      onStatus(removed?`Removed “${record.label}” from this browser’s site font library. Reload other site pages to refresh their font lists.`:'The font has already been removed.');
    }catch(error){onStatus('Font deletion failed: '+String(error?.message||error),true);}
    finally{deleting=false;await refresh();}
  }
  refreshButton.addEventListener('click',()=>void refresh());
  window.addEventListener(SITE_FONT_CHANGED_EVENT,()=>{if(!deleting)void refresh();});
  window.addEventListener('focus',()=>{if(!externalBusy&&!deleting)void refresh();});
  root.addEventListener('visibilitychange',()=>{if(!root.hidden&&!externalBusy&&!deleting)void refresh();});
  void refresh();
  return {refresh,setBusy(value){externalBusy=!!value;updateButtons();}};
}
