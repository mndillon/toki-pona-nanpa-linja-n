/* Review and convert compounds from the older editors. Nothing happens until
 * the person presses the button, and the old data stays in the project. */
import {contourPath} from './live-font-arrange.js?v=0.3.66-live.19';
const SVG='http://www.w3.org/2000/svg';
const make=(tag,props={},...children)=>{const e=document.createElement(tag);Object.assign(e,props);e.append(...children);return e;};
export const CONVERT_CSS=`.live-convert{border:2px solid #b7791f;border-radius:8px;padding:10px 14px;margin:0 0 12px;background:#fffaf0}.live-convert table{border-collapse:collapse;width:100%}.live-convert th,.live-convert td{text-align:left;padding:4px 10px 4px 0;border-bottom:1px solid #e4d9c0;vertical-align:middle}
.live-convert svg{width:84px;height:84px;border:1px solid #dfe2e8;border-radius:4px;background:#fff}.live-convert-list{max-height:440px;overflow:auto;margin:8px 0}`;
/* Both pictures of a row use one frame, so a change of size or place shows. */
function frame(...sets){
  const points=sets.filter(Boolean).flat(2);if(!points.length)return '0 -900 1200 1200';
  const xs=points.map(p=>p[0]),ys=points.map(p=>-p[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y,side=Math.max(w,h,1)*1.12;
  return `${x+w/2-side/2} ${y+h/2-side/2} ${side} ${side}`;
}
function picture(contours,label,box){
  const e=document.createElementNS(SVG,'svg');e.setAttribute('viewBox',box);e.setAttribute('role','img');e.setAttribute('aria-label',label);
  const p=document.createElementNS(SVG,'path');p.setAttribute('d',contourPath(contours));p.setAttribute('transform','scale(1 -1)');e.append(p);return e;
}
const plural=(n,a,b=a+'s')=>`${n} ${n===1?a:b}`;
/* found(): {items,problems}. convert(items): saves. */
export function setupConvert({mount,convert}){
  const title=make('strong',{id:'liveConvertTitle'}),open=make('button',{type:'button',className:'btn compact',id:'liveConvertReview',textContent:'Review'}),
    body=make('div',{hidden:true}),go=make('button',{type:'button',className:'btn primary',id:'liveConvertGo'}),later=make('button',{type:'button',className:'btn compact',textContent:'Not now'}),problems=make('div',{className:'small muted',id:'liveConvertProblems'}),list=make('div',{className:'live-convert-list'});
  const panel=make('div',{className:'live-convert',id:'liveConvert',hidden:true},title,' ',open,body);mount.append(panel);
  body.append(make('p',{className:'small',textContent:'The new font uses a fixed set of sizes, so some signs change size a little. Check the pictures. “Keep as drawn” keeps the old look exactly and uses one glyph ID. The old compounds stay in the project, and a copy of the whole project is saved first.'}),list,problems,make('div',{className:'live-row'},go,later));
  let current=[];
  open.onclick=()=>{body.hidden=!body.hidden;};later.onclick=()=>{body.hidden=true;};
  const count=()=>{const n=current.filter(i=>i.choice!=='skip').length;go.textContent=`Convert ${plural(n,'compound')}`;go.disabled=!current.length;};
  go.onclick=async()=>{go.disabled=true;try{await convert(current);body.hidden=true;}finally{go.disabled=false;}};
  function show({items,problems:issues}){
    const same=items.length===current.length&&items.every((v,i)=>v.key===current[i].key&&v.source===current[i].source);
    if(same)items.forEach((v,i)=>{v.choice=current[i].choice;});
    current=items;panel.hidden=!items.length&&!issues.length;go.hidden=!items.length;
    title.textContent=items.length?`This project has ${plural(items.length,'compound')} from the older editor. The new font does not use ${items.length===1?'it':'them'} yet.`:`${plural(issues.length,'compound')} from the older editor cannot be converted.`;
    problems.replaceChildren(...issues.map(t=>make('p',{textContent:`Cannot be converted — ${t}.`})));
    const all=(choice,text)=>make('button',{type:'button',className:'btn compact',textContent:text,onclick(){current.forEach(i=>{if(i.source!=='every')i.choice=choice;});list.querySelectorAll('select').forEach(s=>{if([...s.options].some(o=>o.value===choice))s.value=choice;});count();}});
    list.replaceChildren(make('div',{className:'live-row'},all('place','Use font sizes for all'),all('draw','Keep all as drawn')),make('table',{},make('thead',{},make('tr',{},...['Compound','Before','With font sizes','','Use'].map(t=>make('th',{textContent:t})))),make('tbody',{},...items.map(i=>{
      const e=make('select',{onchange(){i.choice=e.value;count();}});e.setAttribute('aria-label',`How to convert ${i.key}`);
      for(const [v,t] of [['place','Font sizes'],...(i.useForAll||i.source==='every'?[]:[['draw','Keep as drawn']]),['skip','Leave out']])e.append(make('option',{value:v,textContent:t}));e.value=i.choice;
      const change=i.change==='resized'?`${i.label} (up to ${Math.max(1,Math.round(i.off*100))}% different)`:i.label;
      const box=frame(i.before,i.after);
      return make('tr',{},make('td',{textContent:i.key}),make('td',{},...(i.before?[picture(i.before,`${i.key} before`,box)]:[])),make('td',{},...(i.after?[picture(i.after,`${i.key} with font sizes`,box)]:[])),make('td',{className:'small',textContent:change}),make('td',{},e));
    }))));count();
  }
  return {show,get waiting(){return current.length;},open(){body.hidden=false;panel.scrollIntoView({block:'start'});}};
}
