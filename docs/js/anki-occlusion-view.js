/* Draws image-occlusion masks from validated shape data. Uses its own DOM and
 * canvas calls; the script inside Anki's template is never run here. */
import {validOcclusion} from './anki-note-types.js?v=123';
const SVG='http://www.w3.org/2000/svg';
const FILL={active:'#ff8e8e',inactive:'#ffeba2'};
// Shape coordinates are fractions of the image. Rotation is about the shape's
// own top-left corner, which is where Anki's editor stores it.
function geometry(s,w,h){
  const x=(s.left??0)*w,y=(s.top??0)*h;
  if(s.type==='polygon'){const p=s.points.map(([a,b])=>[a*w,b*h]);return {points:p,x:Math.min(...p.map(q=>q[0])),y:Math.min(...p.map(q=>q[1]))};}
  return {x,y,width:(s.width??0)*w,height:(s.height??0)*h,rx:(s.rx??0)*w,ry:(s.ry??0)*h};
}
export function occlusionSvg(token,width,height){
  const t=validOcclusion(token),svg=document.createElementNS(SVG,'svg');svg.setAttribute('viewBox',`0 0 ${width} ${height}`);svg.setAttribute('aria-hidden','true');svg.classList.add('occlusionMasks');
  const line=Math.max(1,width/400);
  // The card's own mask is drawn last so another mask can never cover it.
  for(const s of [...t.shapes].sort((a,b)=>a.active-b.active)){
    const g=geometry(s,width,height),node=document.createElementNS(SVG,s.type==='rect'?'rect':s.type==='text'?'text':s.type);
    const set=o=>{for(const [k,v] of Object.entries(o))node.setAttribute(k,String(v));};
    if(s.type==='rect')set({x:g.x,y:g.y,width:g.width,height:g.height});
    else if(s.type==='ellipse')set({cx:g.x+g.rx,cy:g.y+g.ry,rx:g.rx,ry:g.ry});
    else if(s.type==='polygon')set({points:g.points.map(p=>p.join(',')).join(' ')});
    else{const size=(s.fs??.05)*height*(s.scale??1);set({x:g.x,y:g.y+size,'font-size':size,fill:'#111'});node.textContent=s.text;}
    if(s.type!=='text'){const open=s.active&&t.reveal;set({fill:open?'none':s.active?FILL.active:FILL.inactive,stroke:open?FILL.active:'#212121','stroke-width':open?line*2:line});}
    if(s.angle)set({transform:`rotate(${s.angle} ${g.x} ${g.y})`});
    svg.append(node);
  }
  return svg;
}
export function renderOcclusion(parent,url,token){
  const box=document.createElement('div');box.className='occlusionCard';const img=document.createElement('img');
  img.alt=token.reveal?'Image with the answer area outlined':'Image with part covered: recall what is hidden';
  // Masks go on before the picture is shown, so the answer never flashes up.
  img.style.visibility='hidden';img.addEventListener('load',()=>{if(!img.naturalWidth)return;box.append(occlusionSvg(token,img.naturalWidth,img.naturalHeight));img.style.visibility='';},{once:true});
  img.src=url;box.append(img);parent.append(box);return box;
}
export function drawOcclusion(ctx,token,width,height){
  for(const s of [...validOcclusion(token).shapes].sort((a,b)=>a.active-b.active)){
    const g=geometry(s,width,height);ctx.save();if(s.angle){ctx.translate(g.x,g.y);ctx.rotate(s.angle*Math.PI/180);ctx.translate(-g.x,-g.y);}
    if(s.type==='text'){const size=(s.fs??.05)*height*(s.scale??1);ctx.fillStyle='#111';ctx.font=`${size}px sans-serif`;ctx.fillText(s.text,g.x,g.y+size);ctx.restore();continue;}
    ctx.beginPath();if(s.type==='rect')ctx.rect(g.x,g.y,g.width,g.height);else if(s.type==='ellipse')ctx.ellipse(g.x+g.rx,g.y+g.ry,g.rx,g.ry,0,0,Math.PI*2);else{g.points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();}
    const open=s.active&&token.reveal;ctx.lineWidth=Math.max(1,width/400)*(open?2:1);ctx.strokeStyle=open?FILL.active:'#212121';if(!open){ctx.fillStyle=s.active?FILL.active:FILL.inactive;ctx.fill();}ctx.stroke();ctx.restore();
  }
}
