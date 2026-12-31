/* How a picture was cut from another card's image: plain numbers, stored with
 * the card so that the piece can be opened and changed again. */
import {portableName} from './anki-study-data.js?v=123';
export const MAX_CUT_BYTES=200*1024;
const fail=()=>{throw Error('Invalid image piece data.');},ck=v=>{if(!v)fail();};
const record=(v,keys)=>{ck(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k)));return v;};
const num=(v,a,b)=>{ck(typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b);return v;},int=(v,a,b)=>{ck(Number.isInteger(v));return num(v,a,b);},flag=v=>{ck(typeof v==='boolean');return v;};
const points=(v,min,max,a,b)=>{ck(Array.isArray(v)&&v.length>=min&&v.length<=max);return v.map(p=>{ck(Array.isArray(p)&&p.length===2);return [num(p[0],a,b),num(p[1],a,b)];});};
export function validateCut(v){
  record(v,['image','result','shape','clean']);ck(portableName(v.image)&&portableName(v.result));
  const s=record(v.shape,['kind','x','y','w','h','points']),c=record(v.clean,['turn','straighten','mirror','flip','swap','mono','strength','brightness','contrast','even','specks','margin','strokes']);
  ck(['rect','oval','loop'].includes(s.kind)&&(s.kind==='loop')===(s.points!==undefined));ck(Array.isArray(c.strokes)&&c.strokes.length<=2000);
  const out={image:v.image,result:v.result,shape:{kind:s.kind,x:int(s.x,0,16384),y:int(s.y,0,16384),w:int(s.w,1,16384),h:int(s.h,1,16384),...(s.points?{points:points(s.points,3,3000,-.01,1.01)}:{})},
    clean:{turn:int(c.turn,0,3),straighten:num(c.straighten,-45,45),mirror:flag(c.mirror),flip:flag(c.flip),swap:flag(c.swap),mono:flag(c.mono),strength:num(c.strength,-100,100),brightness:num(c.brightness,-100,100),contrast:num(c.contrast,-100,100),even:flag(c.even),specks:num(c.specks,0,100),margin:num(c.margin,0,40),
      strokes:c.strokes.map(k=>{record(k,['r','points']);return {r:num(k.r,.001,.5),points:points(k.points,1,3000,-20,20)};})}};
  ck(JSON.stringify(out).length<=MAX_CUT_BYTES);return out;
}
// Fewer points for the same line, so hand-drawn lines stay small in the deck.
export function simplifyLine(p,tolerance){
  if(p.length<4)return p.map(roundPoint);const keep=new Uint8Array(p.length);keep[0]=keep[p.length-1]=1;const stack=[[0,p.length-1]];
  while(stack.length){const [a,b]=stack.pop(),[ax,ay]=p[a],dx=p[b][0]-ax,dy=p[b][1]-ay,l=Math.hypot(dx,dy);let far=0,at=-1;for(let i=a+1;i<b;i++){const x=p[i][0]-ax,y=p[i][1]-ay,d=l?Math.abs(x*dy-y*dx)/l:Math.hypot(x,y);if(d>far){far=d;at=i;}}if(far>tolerance){keep[at]=1;stack.push([a,at],[at,b]);}}
  return p.filter((_,i)=>keep[i]).map(roundPoint);
}
const roundPoint=([x,y])=>[Math.round(x*1e5)/1e5,Math.round(y*1e5)/1e5];
