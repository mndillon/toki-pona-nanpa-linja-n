/* FSRS-6 memory equations, independently implemented from the published model.
 * Sources: https://open-spaced-repetition.github.io/ts-fsrs/guide/model/fsrs-6
 * https://github.com/open-spaced-repetition/awesome-fsrs/wiki/The-Algorithm#fsrs-6
 * Application scheduling policy is intentionally separate from Anki's scheduler.
 */
export const MODEL = 'FSRS-6/nln-1';
export const WEIGHTS = Object.freeze([0.212,1.2931,2.3065,8.2956,6.4133,0.8334,3.0194,0.001,1.8722,0.1666,0.796,1.4835,0.0614,0.2629,1.6483,0.6014,1.8729,0.5425,0.0912,0.0658,0.1542]);
export const DAY=86400000, MINUTE=60000;
export const RETENTION=0.9;
const w=WEIGHTS, clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const factor=Math.pow(0.9,-1/w[20])-1;
const initialDifficulty=g=>w[4]-Math.exp(w[5]*(g-1))+1;
export function retrievability(days,stability){return Math.pow(1+factor*Math.max(0,days)/stability,-w[20]);}
export function interval(stability,retention=RETENTION){if(!(retention>0&&retention<1))throw Error('Invalid retention');return clamp(Math.round(stability*Math.expm1(-Math.log(retention)/w[20])/factor),1,36500);}
export function newProgress(now=Date.now()){return {model:MODEL,phase:'new',due:now,lastReview:null,stability:0,difficulty:0,reps:0,lapses:0,step:0};}
export function reviewCard(previous,grade,now=Date.now()){
  if(![1,2,3,4].includes(grade)||!Number.isFinite(now)||!previous||previous.model!==MODEL||!['new','learning','review','relearning'].includes(previous.phase))throw Error('Invalid review or scheduler version.');
  if(!Number.isInteger(previous.reps)||previous.reps<0||!Number.isInteger(previous.lapses)||previous.lapses<0||!Number.isFinite(previous.due)||!Number.isInteger(previous.step)||previous.step<0||previous.step>1||((previous.reps===0)!==(previous.lastReview===null))||((previous.phase==='new')!==(previous.reps===0))||previous.lapses>previous.reps||(!Number.isFinite(previous.lastReview)&&previous.lastReview!==null))throw Error('Invalid stored review state.');
  if(previous.lastReview!==null&&now<previous.lastReview)throw Error('System clock precedes the last review. Correct your clock before studying.');
  const p={...previous}; const first=p.reps===0; const t=first?0:Math.floor((now-p.lastReview)/DAY); const S=p.stability,D=p.difficulty;
  if(!first&&(!Number.isFinite(S)||!(S>0)||!Number.isFinite(D)||!(D>=1&&D<=10)))throw Error('Invalid stored memory state.');
  let s,d;
  if(first){s=w[grade-1];d=initialDifficulty(grade);}
  else {
    d=w[7]*initialDifficulty(4)+(1-w[7])*(D-w[6]*(grade-3)*(10-D)/9);
    if(t===0){const multiplier=Math.pow(S,-w[19])*Math.exp(w[17]*(grade-3+w[18]));s=S*(grade===1?multiplier:Math.max(1,multiplier));}
    else {const R=retrievability(t,S);if(grade===1){s=Math.min(w[11]*Math.pow(D,-w[12])*Math.expm1(w[13]*Math.log1p(S))*Math.exp(w[14]*(1-R)),S*Math.exp(-w[17]*w[18]));}else{s=S*(1+Math.exp(w[8])*(11-D)*Math.pow(S,-w[9])*Math.expm1(w[10]*(1-R))*(grade===2?w[15]:1)*(grade===4?w[16]:1));}}
  }
  p.stability=clamp(s,0.001,36500);p.difficulty=clamp(d,1,10);p.reps++;p.lastReview=now;
  // Fixed learning steps: 1m, 10m; relearning: 10m. No early reviews/fuzz.
  let delay;
  if(previous.phase==='review'&&grade===1){p.lapses++;p.phase='relearning';p.step=0;delay=10*MINUTE;}
  else if(previous.phase==='relearning'&&grade<=2){p.phase='relearning';p.step=0;delay=(grade===1?10:15)*MINUTE;}
  else if(['new','learning'].includes(previous.phase)&&grade!==4){
    p.phase='learning';
    if(grade===1){p.step=0;delay=MINUTE;}
    else if(grade===2){p.step=previous.step;delay=(p.step===0?5.5:15)*MINUTE;}
    else if(previous.phase==='new'||previous.step===0){p.step=1;delay=10*MINUTE;}
  }
  if(delay===undefined){p.phase='review';p.step=0;delay=interval(p.stability)*DAY;}
  p.due=now+delay;
  return p;
}
export function localDay(now=Date.now()){const d=new Date(now);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
// Stable curriculum identifiers in the published module order. Unclassified
// cards form one final group; no attempt to infer a module from question text.
export const CURRICULUM_MODULES=Object.freeze(['foundations','nanpa-format','decimal','calendar','representation','bases','mixed','context','legacy','typography',...Array.from({length:19},(_,i)=>'tp-'+String(i+1).padStart(2,'0'))]);
const moduleRanks=new Map(CURRICULUM_MODULES.map((m,i)=>[m,i]));
export function moduleForCurriculumId(id){return typeof id==='string'?CURRICULUM_MODULES.find(m=>id.startsWith(m+'-'))||'':'';}
export function moduleForCard(card){
  if(moduleRanks.has(card.moduleId))return card.moduleId;
  // Old personal decks already retain the original curriculum note identity.
  if(card.moduleId===undefined&&typeof card.siblingId==='string'&&card.siblingId.startsWith('["curriculum",')){
    try{const id=JSON.parse(card.siblingId);if(Array.isArray(id)&&id.length===2&&id[0]==='curriculum')return moduleForCurriculumId(id[1]);}catch{}
  }
  return '';
}
export function moduleForTags(tags){const t=new Set(String(tags||'').split(/\s+/));if(!t.has('curriculum'))return '';const matches=CURRICULUM_MODULES.filter(m=>t.has(m));return matches.length===1?matches[0]:'';}
export function normalizeNewOrder(order){return ['curriculum','random','mixed'].includes(order)?order:'curriculum';}
// Pseudorandom but deterministic for the same deck/day/card. Recomputing a
// queue (including inside the review transaction) must not change eligibility.
function dailyRank(value){let h=2166136261;for(let i=0;i<value.length;i++){h=Math.imul(h^value.charCodeAt(i),16777619);}h^=h>>>16;h=Math.imul(h,0x85ebca6b);h^=h>>>13;h=Math.imul(h,0xc2b2ae35);return (h^(h>>>16))>>>0;}
export function selectQueue(cards,progress,logs,now=Date.now(),limits={new:20,review:200}){
  const today=localDay(now), todays=logs.filter(l=>l.day===today);
  const seenNew=new Set(todays.filter(l=>l.before.phase==='new').map(l=>l.cardId));
  const reviewed=new Set(todays.filter(l=>l.before.phase==='review').map(l=>l.cardId));
  const sibling=new Map();for(const log of todays){if(!sibling.has(log.siblingId))sibling.set(log.siblingId,new Set());sibling.get(log.siblingId).add(log.cardId);}
  const byType={learning:[],review:[],new:[]};let buried=0, future=null;
  for(const card of cards){const p=progress.get(card.id)||newProgress(now);if(p.phase!=='new'&&p.due>now){future=future===null?p.due:Math.min(future,p.due);continue;}
    // Learning repetitions of the same card are not buried; its siblings are.
    if(limits.burySiblings!==false&&sibling.has(card.siblingId)&&!sibling.get(card.siblingId).has(card.id)){buried++;continue;}
    const kind=p.phase==='new'?'new':p.phase==='review'?'review':'learning';byType[kind].push({card,p});
  }
  for(const arr of [byType.learning,byType.review])arr.sort((a,b)=>a.p.due-b.p.due);
  const order=normalizeNewOrder(limits.order);
  if(order!=='curriculum'){
    const seed=JSON.stringify([today,limits.seed||'']);
    const ranked=byType.new.map((entry,index)=>({entry,index,group:order==='mixed'?(moduleRanks.get(moduleForCard(entry.card))??CURRICULUM_MODULES.length):0,rank:dailyRank(seed+'|'+entry.card.id)}));
    ranked.sort((a,b)=>a.group-b.group||a.rank-b.rank||a.index-b.index);
    byType.new=ranked.map(x=>x.entry);
  }
  const availableNew=byType.new.slice(0,Math.max(0,limits.new-seenNew.size));const availableReview=byType.review.slice(0,Math.max(0,limits.review-reviewed.size));
  const additional=buried+(byType.new.length-availableNew.length)+(byType.review.length-availableReview.length);
  return {additional,eligible:[...byType.learning,...availableReview,...availableNew].map(x=>x.card.id),next:byType.learning[0]||availableReview[0]||availableNew[0]||null,counts:{new:availableNew.length,learning:byType.learning.length,review:availableReview.length,buried},future,studied: todays.length};
}
