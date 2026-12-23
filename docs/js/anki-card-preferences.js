/* Private card controls: no change to identity, authored content or FSRS. */
const EMPTY=Object.freeze({bookmarked:false,suspended:false,skippedDay:null});
export const cardPreference=(rows,id)=>rows?.find(r=>r.cardId===id)||EMPTY;
export const preferenceMap=rows=>new Map((rows||[]).map(r=>[r.cardId,r]));
export const isPaused=(p,day)=>!!p&&(p.suspended===true||p.skippedDay===day);
export function validateCardPreferences(rows){
 if(!Array.isArray(rows)||rows.length>100000)throw Error('Invalid card preferences.');const seen=new Set();
 return rows.map(r=>{if(!r||Object.keys(r).some(k=>!['cardId','bookmarked','suspended','skippedDay'].includes(k))||!(typeof r.cardId==='string'&&/^[a-f0-9]{64}$/.test(r.cardId))||seen.has(r.cardId)||typeof r.bookmarked!=='boolean'||typeof r.suspended!=='boolean'||!(r.skippedDay===null||typeof r.skippedDay==='string'&&/^\d{4,6}-\d{2}-\d{2}$/.test(r.skippedDay)))throw Error('Invalid card preference.');seen.add(r.cardId);return {cardId:r.cardId,bookmarked:r.bookmarked,suspended:r.suspended,skippedDay:r.skippedDay};});
}
export function changeCardPreference(rows,id,action,day){
 const p={...cardPreference(rows,id),cardId:id};
 switch(action){case 'bookmark':p.bookmarked=!p.bookmarked;break;case 'skip':if(!p.suspended)p.skippedDay=day;break;case 'suspend':p.suspended=true;p.skippedDay=null;break;case 'resume':p.suspended=false;p.skippedDay=null;break;default:throw Error('Unknown card action.');}
 const next=(rows||[]).filter(r=>r.cardId!==id).map(r=>r.skippedDay!==day?{...r,skippedDay:null}:r).filter(r=>r.bookmarked||r.suspended||r.skippedDay);
 if(p.skippedDay!==day)p.skippedDay=null;if(p.bookmarked||p.suspended||p.skippedDay)next.push(p);return {rows:validateCardPreferences(next),preference:p};
}
export const EXTRA_SCOPES=['bookmarked','notes','recordings','sketches','lesson','search','paused'];
export const noteMatches=(blocks,scope)=>scope==='notes'?blocks.length>0:scope==='recordings'?blocks.some(b=>b.kind==='file'&&b.blob?.type?.startsWith('audio/')):scope==='sketches'?blocks.some(b=>b.kind==='file'&&/^sketch-[a-f0-9-]{36}\.png$/i.test(b.filename)&&b.blob?.type==='image/png'):false;
export function lessonKeys(c){return [...new Set([...(c.moduleId?['Lesson: '+c.moduleId]:[]),...(String(c.tags||'').split(/\s+/).filter(Boolean).map(t=>'Tag: '+t))])];}
export function practicePool(cards,rows,day,scope,{notes=new Set(),lesson='',query=''}={}){
 const m=preferenceMap(rows);return cards.filter(c=>{const p=m.get(c.id);if(scope==='paused')return isPaused(p,day);if(isPaused(p,day))return false;
 switch(scope){case 'bookmarked':return !!p?.bookmarked;case 'notes':case 'recordings':case 'sketches':return notes.has(c.id);case 'lesson':return lessonKeys(c).includes(lesson);case 'search':return !!query.trim()&&[c.label,c.tags,c.moduleId,...['front','back'].map(s=>c[s+'Tokens']?c[s+'Tokens'].filter(t=>t.kind==='text').map(t=>t.text).join(' '):c[s])].join(' ').toLowerCase().includes(query.trim().toLowerCase());default:return true;}});
}
export function paintBookmark(button,p){button.textContent=p?.bookmarked?'★':'☆';button.setAttribute('aria-pressed',String(!!p?.bookmarked));button.title=p?.bookmarked?'Remove bookmark':'Bookmark card';button.setAttribute('aria-label',button.title);}
// Shared compact dialog; actions save immediately, Close does not edit content.
export function openCardActions({preference,day,trigger,onAction,onAfterAction}){
 const d=document.getElementById('cardActionsDialog'),host=document.getElementById('cardActionsOptions'),status=document.getElementById('cardActionsStatus');if(d.open)return;
 let p=preference,working=false,completed=null;const close=document.getElementById('cardActionsClose');
 function paint(){host.replaceChildren();status.textContent=p?.suspended?'Suspended until resumed.':isPaused(p,day)?'Skipped until tomorrow.':'Available for study.';
 for(const [action,label] of [['bookmark',p?.bookmarked?'Remove bookmark':'Bookmark card'],...(isPaused(p,day)?[['resume','Resume card']]:[['skip','Skip until tomorrow'],['suspend','Suspend card']])]){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=async()=>{if(working)return;working=true;close.disabled=true;for(const x of host.querySelectorAll('button'))x.disabled=true;try{p=await onAction(action);if(action==='bookmark')paint();else{completed=action;d.close();}}catch(e){paint();status.textContent=e.message;}finally{working=false;close.disabled=false;}};host.append(b);}}
 const cancel=e=>{if(working)e.preventDefault();};d.addEventListener('cancel',cancel);d.addEventListener('close',()=>{d.removeEventListener('cancel',cancel);host.replaceChildren();trigger?.focus({preventScroll:true});if(completed)onAfterAction?.(completed);},{once:true});close.onclick=()=>{if(!working)d.close();};paint();d.showModal();
}
