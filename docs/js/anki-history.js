/* Study history shared between Anki and this application.
 *
 * Each imported card keeps Anki's own scheduling row and review log, unchanged,
 * in `ankiState`. Reviews done here stay in this application's history store.
 * An export with history combines both. Nothing here touches the DOM, the
 * database or the network, and all values are plain, bounded numbers. */
import {WEIGHTS,MODEL,DAY,newProgress} from './anki-study-fsrs.js?v=5';

const fail=m=>{throw Error('Study history: '+m);};
const check=(ok,m)=>{if(!ok)fail(m);};
const whole=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const BIG=Number.MAX_SAFE_INTEGER,DAYS=86400,MAX_LOG=20000;
const ROW=['type','queue','due','ivl','factor','reps','lapses','left','flags'];
const LIMITS={type:[0,3],queue:[-3,4],due:[-1e10,1e11],ivl:[-1e7,1e7],factor:[0,1e6],reps:[0,1e7],lapses:[0,1e7],left:[0,1e8],flags:[0,255]};
const DATA_NUMBERS=['pos','s','d','dr','decay','lrt'];

// Anki's per-card JSON: FSRS memory and position. Unknown keys are dropped.
export function cleanCardData(text){
  let v;try{v=JSON.parse(text||'{}');}catch{return '{}';}
  if(!v||typeof v!=='object'||Array.isArray(v))return '{}';const out={};
  for(const k of DATA_NUMBERS)if(typeof v[k]==='number'&&Number.isFinite(v[k]))out[k]=v[k];
  if(typeof v.cd==='string'&&v.cd.length<=100)out.cd=v.cd; // custom scheduling data; text only
  return JSON.stringify(out);
}
// The review log is one short text per card, so large decks stay quick to open:
// time answer interval previous-interval ease duration kind; ...
export const reviewRows=s=>s.log?s.log.split(';').map(r=>r.split(' ').map(Number)):[];
const packReviews=rows=>rows.map(r=>r.join(' ')).join(';');
export const reviewCount=s=>s?.log?s.log.split(';').length:0;
export function validAnkiState(v){
  check(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>['id','nid','crt','offset','mod','data','log',...ROW].includes(k)),'invalid record');
  check(whole(v.id,1,BIG)&&whole(v.nid,1,BIG)&&whole(v.crt,0,1e11)&&whole(v.mod,0,1e11)&&whole(v.offset,-1080,1080),'invalid identity');
  for(const k of ROW)check(whole(v[k],...LIMITS[k]),'invalid '+k);
  check(typeof v.data==='string'&&v.data.length<=2000&&cleanCardData(v.data)===v.data,'invalid card data');
  check(typeof v.log==='string'&&v.log.length<=2000000,'invalid review log');const rows=reviewRows(v);
  check(rows.length<=MAX_LOG&&rows.every((r,i)=>r.length===7&&whole(r[0],1,BIG)&&(!i||rows[i-1][0]<r[0])&&whole(r[1],0,9)&&whole(r[2],-1e10,1e10)&&whole(r[3],-1e10,1e10)&&whole(r[4],0,1e6)&&whole(r[5],0,1e10)&&whole(r[6],0,9))&&packReviews(rows)===v.log,'invalid review log');
  return {id:v.id,nid:v.nid,crt:v.crt,offset:v.offset,mod:v.mod,...Object.fromEntries(ROW.map(k=>[k,v[k]])),data:v.data,log:v.log};
}
// Anki numbers days from the local date on which a collection was made; each
// day begins at 04:00. offset: minutes west of UTC on that date.
const createdDay=(crt,offset)=>Math.floor((crt-offset*60)/DAYS);
function dayNumber(ms,crt,offset){const d=new Date(ms-4*3600000);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/DAY-createdDay(crt,offset);}
function dayStart(number,crt,offset){const d=new Date((createdDay(crt,offset)+number)*DAY);return new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),4).getTime();}
export const zoneAt=crt=>new Date(crt*1000).getTimezoneOffset();
const restoreQueue=(type,due)=>type===0?0:type===2?2:due>1e9?1:3;
// One state per card row of a validated collection.
export function readAnkiStates(db){
  const logs=new Map();
  for(const [id,cid,,ease,ivl,lastIvl,factor,time,type] of db.revlog||[]){if(!logs.has(cid))logs.set(cid,[]);logs.get(cid).push([id,ease,ivl,lastIvl,factor,time,type]);}
  const crt=db.col[0][1],offset=db.creationOffset??(Number.isSafeInteger(crt)?zoneAt(crt):0),out=new Map();
  for(const c of db.cards){
    const [id,nid,,,mod,,type,rawQueue,rawDue,ivl,factor,reps,lapses,left,odue,odid,flags,data]=c;
    // A card borrowed by a filtered deck goes back to its home schedule.
    const due=odid&&odue?odue:rawDue,queue=odid&&rawQueue>=0?restoreQueue(type,due):rawQueue;
    try{out.set(id,validAnkiState({id,nid,crt,offset,mod,type,queue,due,ivl,factor,reps,lapses,left,flags,data:cleanCardData(data),log:packReviews((logs.get(id)||[]).sort((a,b)=>a[0]-b[0]))}));}
    catch(e){out.set(id,null);}
  }
  return out;
}
export const hasHistory=s=>!!s&&(s.type!==0||s.queue<0||s.reps>0||s.log!=='');
// Same card and note in Anki, but not studied yet.
export function withoutHistory(s){
  const pos=JSON.parse(s.data).pos,due=s.type===0?s.due:Number.isSafeInteger(pos)&&pos>=0?pos:0;
  return validAnkiState({...s,type:0,queue:0,due,ivl:0,factor:0,reps:0,lapses:0,left:0,flags:0,data:'{}',log:''});
}
// Anki records manual changes (new due date, reset) in the log as well.
export const lastAnkiEvent=s=>s?Math.max(Number(s.log.slice(s.log.lastIndexOf(';')+1).split(' ')[0])||0,Math.floor((JSON.parse(s.data).lrt||0)*1000)):0;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// FSRS memory estimated from an SM-2 interval and ease (FSRS reference formula
// at 90% retention, where stability equals the interval).
function memoryFromSm2(ivl,factor){
  const w=WEIGHTS,s=clamp(ivl||1,.1,36500),ease=(factor||2500)/1000;
  return {stability:s,difficulty:clamp(11-(ease-1)/(Math.exp(w[8])*Math.pow(s,-w[9])*Math.expm1(.1*w[10])),1,10)};
}
// Where study continues here. Returns null for a card not yet studied.
export function progressFromAnki(state,now=Date.now()){
  if(!state||state.type===0)return null;
  const data=JSON.parse(state.data),due=state.due>1e9?state.due*1000:dayStart(state.due,state.crt,state.offset);
  const answered=reviewRows(state).filter(r=>r[1]>0).at(-1)?.[0],last=answered||(data.lrt?data.lrt*1000:0)||(state.type===2?due-Math.max(1,state.ivl)*DAY:now);
  const memory=data.s>0&&data.d>=1?{stability:clamp(data.s,.001,36500),difficulty:clamp(data.d,1,10)}:state.type===1&&!state.ivl?{stability:WEIGHTS[0],difficulty:clamp(WEIGHTS[4],1,10)}:memoryFromSm2(state.ivl,state.factor);
  const reps=Math.max(1,state.reps),phase=state.type===2?'review':state.type===3?'relearning':'learning';
  return {...newProgress(now),model:MODEL,phase,due:Math.max(0,Math.round(due)),lastReview:clamp(Math.round(last),0,now),...memory,reps,lapses:Math.min(state.lapses,reps),step:phase==='learning'&&state.left%1000<=1?1:0};
}

// ------------------------------------------------------------- Merging
const sameReview=(entry,row)=>Math.abs(entry[0]-row.at)<=20&&entry[1]===row.grade;
// Reviews done here that Anki's copy of the log does not contain yet.
export function unsyncedReviews(state,rows){if(!rows.length)return [];const known=state?reviewRows(state):[];return rows.filter(r=>!known.some(e=>sameReview(e,r)));}
// Two copies of the same card: every review is kept; the copy with the latest
// event decides the schedule.
export function mergeAnkiStates(a,b){
  if(!a||!b)return a||b||null;
  if(!hasHistory(b)&&hasHistory(a))return a; // exported from Anki without study progress
  const newer=lastAnkiEvent(b)>=lastAnkiEvent(a)?b:a,log=new Map([...reviewRows(a),...reviewRows(b)].map(r=>[r[0],r]));
  return validAnkiState({...newer,log:packReviews([...log.values()].sort((x,y)=>x[0]-y[0]))});
}
const spanBefore=p=>p.phase==='new'||p.lastReview===null?0:p.phase==='review'?Math.max(1,Math.round((p.due-p.lastReview)/DAY)):-Math.max(1,Math.round((p.due-p.lastReview)/1000));
function logEntry(r){
  const type=r.before.phase==='review'?1:r.before.phase==='relearning'?2:0;
  // Answer times are not measured here, so Anki receives 0 for them.
  return [r.at,r.grade,spanBefore(r.after),spanBefore(r.before),Math.round((r.after.difficulty-1)/9*1000+100),0,type];
}
// The collection's first day, 04:00 local time, for decks Anki has never seen.
export function firstDay(times){const d=new Date(Math.min(...times));if(d.getHours()<4)d.setDate(d.getDate()-1);d.setHours(4,0,0,0);return Math.floor(d.getTime()/1000);}
// Anki's scheduling row and complete log for one card.
export function cardSchedule({state=null,progress=null,reviews=[],suspended=false,crt,offset,position=1}){
  const fresh={type:0,queue:0,due:position,ivl:0,factor:0,reps:0,lapses:0,left:0,flags:0,data:'{}'},row={...fresh};
  if(state){for(const k of [...ROW,'data'])row[k]=state[k];if(row.type!==0&&Math.abs(row.due)<1e9)row.due+=createdDay(state.crt,state.offset)-createdDay(crt,offset);}
  const added=unsyncedReviews(state,reviews),latest=Math.max(0,...added.map(r=>r.at));
  if(progress&&latest>lastAnkiEvent(state)&&progress.phase!=='new'){
    const p=progress,data=JSON.parse(row.data);
    row.type=p.phase==='review'?2:p.phase==='relearning'?3:1;row.queue=row.type===2?2:1;
    row.due=row.type===2?dayNumber(p.due,crt,offset):Math.floor(p.due/1000);
    row.ivl=p.phase==='review'?spanBefore(p):p.phase==='relearning'?Math.max(1,Math.round(p.stability)):0;
    row.factor=row.type===1?row.factor:row.factor||2500;row.left=p.phase==='learning'?(p.step?1:2):p.phase==='relearning'?1:0;row.reps=p.reps;row.lapses=p.lapses;
    row.data=cleanCardData(JSON.stringify({...data,s:Number(p.stability.toFixed(4)),d:Number(p.difficulty.toFixed(3)),dr:data.dr??.9,decay:data.decay??WEIGHTS[20],lrt:Math.floor(p.lastReview/1000)}));
  }
  // Suspension follows the choice made here; Anki's other states are kept.
  if(suspended)row.queue=-1;else if(row.queue===-1)row.queue=restoreQueue(row.type,row.due);
  return {row,log:[...(state?reviewRows(state):[]),...added.map(logEntry)].sort((a,b)=>a[0]-b[0])};
}
