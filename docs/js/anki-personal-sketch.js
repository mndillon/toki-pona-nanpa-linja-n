/* Private freehand sketches. A fixed-size PNG uses the existing note-file
   format; display resizing never resamples or clears the drawing. */
const W=960,H=720,UNDO_LIMIT=12;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const btn=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b;};
export const isPersonalSketch=b=>b?.kind==='file'&&/^sketch-[a-f0-9-]{36}\.png$/i.test(b.filename)&&b.blob?.type==='image/png';
export const newSketchFilename=()=>`sketch-${crypto.randomUUID()}.png`;

// onValidate receives the real PNG Blob before the dialog closes. A failed
// validator leaves the artwork and undo history intact for another attempt.
export function openSketch({blob=null,onValidate=async b=>b}={}){
 const trigger=document.activeElement,dialog=el('dialog',undefined,'personalSketchDialog');
 dialog.id='personalSketchDialog';dialog.setAttribute('aria-labelledby','personalSketchTitle');
 const title=el('h2','Sketch');title.id='personalSketchTitle';
 const head=el('header',undefined,'personalSketchHead');head.append(title,el('p','Draw with your finger, pen or mouse.','hint'));
 const tools=el('div',undefined,'personalSketchTools');tools.setAttribute('aria-label','Drawing tools');
 const stage=el('div',undefined,'personalSketchStage'),canvas=el('canvas');canvas.width=W;canvas.height=H;
 canvas.setAttribute('aria-label','Freehand drawing area');canvas.textContent='Canvas drawing is unavailable in this browser.';
 const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});if(!ctx)throw Error('Drawing is not available in this browser.');
 stage.append(canvas);const foot=el('footer',undefined,'personalSketchFoot'),status=el('p','','hint');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.hidden=true;
 const actions=el('div',undefined,'personalSketchActions');foot.append(status,actions);
 let history=[],pointer=null,stroke=null,last=null,tool='pen',dirty=false,hasInk=false,loading=!!blob,saving=false,closed=false,value=null,observer=null,resolveResult;
 const result=new Promise(resolve=>{resolveResult=resolve;});
 const snapshot=()=>({pixels:ctx.getImageData(0,0,W,H),dirty,hasInk});
 const restore=s=>{ctx.putImageData(s.pixels,0,0);dirty=s.dirty;hasInk=s.hasInk;};
 const remember=s=>{history.push(s);if(history.length>UNDO_LIMIT)history.shift();};
 const white=()=>{ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);};white();
 const note=text=>{status.textContent=text;status.hidden=!text;};
 const choose=t=>{tool=t;pen.setAttribute('aria-pressed',String(t==='pen'));eraser.setAttribute('aria-pressed',String(t==='eraser'));canvas.dataset.tool=t;};
 const locked=()=>loading||saving||closed;
 const update=()=>{const busy=locked()||pointer!==null;pen.disabled=eraser.disabled=busy;undo.disabled=busy||!history.length;clear.disabled=busy||!hasInk;save.disabled=busy||!hasInk;cancel.disabled=saving;};
 const pen=btn('Pen',()=>choose('pen')),eraser=btn('Eraser',()=>choose('eraser'));
 const undo=btn('Undo',()=>{if(locked()||pointer!==null||!history.length)return;restore(history.pop());note('');update();});
 const clear=btn('Clear',()=>{if(locked()||pointer!==null||!hasInk||!confirm('Clear this drawing? You can undo this.'))return;remember(snapshot());white();dirty=true;hasInk=false;note('');update();});
 const cancel=btn('Cancel',()=>requestClose());
 const save=btn('Save sketch',async()=>{if(locked()||pointer!==null||!hasInk)return;saving=true;note('Preparing sketch…');update();try{
  const png=await new Promise((resolve,reject)=>canvas.toBlob(b=>b&&b.type==='image/png'?resolve(b):reject(Error('Could not create the PNG image.')),'image/png'));
  if(closed)return;const validated=await onValidate(png);if(closed)return;value=validated;dialog.close();
 }catch(e){if(!closed)note(e.message||'Could not save the sketch.');}finally{saving=false;if(!closed)update();}},'primary');
 tools.append(pen,eraser,undo,clear);actions.append(cancel,save);dialog.append(head,tools,stage,foot);choose('pen');update();
 function resize(){if(closed)return;const w=Math.min(W,stage.clientWidth,stage.clientHeight*W/H);if(w>0){if(pointer!==null&&Math.abs((parseFloat(canvas.style.width)||w)-w)>.5)finish(false);canvas.style.width=w+'px';canvas.style.height=w*H/W+'px';}}
 function point(e){const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height};}
 function line(a,b){ctx.strokeStyle=ctx.fillStyle=tool==='pen'?'#222':'#fff';ctx.lineWidth=tool==='pen'?5:30;ctx.lineCap=ctx.lineJoin='round';ctx.beginPath();if(a.x===b.x&&a.y===b.y){ctx.arc(a.x,a.y,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();}else{ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}if(tool==='pen')hasInk=true;}
 function finish(commit){if(pointer===null)return;const id=pointer;pointer=null;if(commit){remember(stroke);dirty=true;}else restore(stroke);stroke=null;last=null;try{if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);}catch{}update();}
 canvas.addEventListener('pointerdown',e=>{if(locked()||pointer!==null||!e.isPrimary||e.button!==0||tool==='eraser'&&!hasInk)return;e.preventDefault();try{canvas.setPointerCapture(e.pointerId);}catch{return;}pointer=e.pointerId;stroke=snapshot();last=point(e);line(last,last);note('');update();});
 canvas.addEventListener('pointermove',e=>{if(e.pointerId!==pointer)return;e.preventDefault();const events=e.getCoalescedEvents?.()||[];for(const p of events.length?events:[e]){const next=point(p);line(last,next);last=next;}});
 canvas.addEventListener('pointerup',e=>{if(e.pointerId!==pointer)return;e.preventDefault();line(last,point(e));finish(true);});
 for(const type of ['pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{if(e.pointerId===pointer)finish(false);});
 canvas.addEventListener('contextmenu',e=>e.preventDefault());
 const interrupt=()=>finish(false),visibility=()=>{if(document.hidden)interrupt();};
 function requestClose(){if(saving)return;interrupt();if(dirty&&!confirm('Discard unsaved sketch changes?'))return;dialog.close();}
 dialog.addEventListener('cancel',e=>{e.preventDefault();requestClose();});
 function dispose(){if(closed)return;closed=true;interrupt();observer?.disconnect();window.removeEventListener('resize',resize);window.removeEventListener('blur',interrupt);document.removeEventListener('visibilitychange',visibility);history=[];dialog.remove();if(trigger?.isConnected)trigger.focus({preventScroll:true});resolveResult(value);}
 dialog.addEventListener('close',dispose,{once:true});
 document.body.append(dialog);try{dialog.showModal();}catch(e){dialog.remove();throw e;}
 if(window.ResizeObserver){observer=new ResizeObserver(resize);observer.observe(stage);}window.addEventListener('resize',resize);window.addEventListener('blur',interrupt);document.addEventListener('visibilitychange',visibility);resize();
 if(blob){note('Opening sketch…');void(async()=>{const url=URL.createObjectURL(blob);try{const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Could not open this sketch.'));image.src=url;});if(closed)return;const scale=Math.min(W/image.naturalWidth,H/image.naturalHeight);white();ctx.drawImage(image,(W-image.naturalWidth*scale)/2,(H-image.naturalHeight*scale)/2,image.naturalWidth*scale,image.naturalHeight*scale);hasInk=true;loading=false;note('');update();}catch(e){if(!closed){note(e.message);/* Leave editing disabled rather than overwrite an unreadable sketch. */update();}}finally{URL.revokeObjectURL(url);}})();}
 return {result,close(){if(dialog.open)dialog.close();dispose();}};
}
