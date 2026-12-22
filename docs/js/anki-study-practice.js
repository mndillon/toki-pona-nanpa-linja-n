/* Voluntary practice selection: never mutates cards, progress or scheduler queues. */
export const PRACTICE_SCOPES=['today','previous','difficult','upcoming','all'];
export const PRACTICE_ORDERS=['original','random','difficult'];
export function practicePreferences(value){return {scope:PRACTICE_SCOPES.includes(value?.scope)?value.scope:'all',order:PRACTICE_ORDERS.includes(value?.order)?value.order:'original'};}
export function practiceCards(snap,logs,options,now=Date.now(),random=Math.random){
  const {scope,order}=practicePreferences(options), {deck,progress,todayReviewed}=snap;
  const low=new Set(logs.filter(l=>l.grade===1||l.grade===2).map(l=>l.cardId));
  const cards=deck.cards.filter(c=>{const p=progress.get(c.id);switch(scope){
    case 'today':return todayReviewed.has(c.id);
    case 'previous':return (p?.reps||0)>0;
    case 'difficult':return !!p&&(p.lapses>0||p.difficulty>=7||low.has(c.id));
    case 'upcoming':return !!p&&p.phase!=='new'&&p.due>now;
    default:return true;
  }});
  if(order==='random')for(let i=cards.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[cards[i],cards[j]]=[cards[j],cards[i]];}
  if(order==='difficult')cards.sort((a,b)=>{const pa=progress.get(a.id),pb=progress.get(b.id);return (pb?.difficulty||0)-(pa?.difficulty||0)||(pb?.lapses||0)-(pa?.lapses||0);});
  return cards;
}
