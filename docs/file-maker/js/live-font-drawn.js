/* Compounds the user draws. Each is an extra entry after the app's own signs,
 * so it opens in the glyph designer like any other. The list of them is in
 * project.settings.liveFont.drawn, and the drawing in project.glyphs. */
import {liveSettings} from './live-font-arrange.js?v=0.3.66-live.23';
import {computeEditorShift} from './font-coordinates.js';
import {editableContours} from './imported-outline.js?v=0.3.66-live.23';
export const DRAWN_KIND='drawn-compound';
export const ownSlots=slots=>slots.filter(s=>s.kind!==DRAWN_KIND);
/* Make the entries after the app's own match this project. */
export function syncDrawnSlots(slots,project){
  const base=ownSlots(slots).length,drawn=liveSettings(project).drawn,at=new Map(drawn.map(d=>[d.slot,d])),end=drawn.reduce((n,d)=>Math.max(n,d.slot+1),base);
  slots.length=base;
  for(let i=base;i<end;i++){
    const d=at.get(i),word=d?`${d.first}${d.op}${d.second}`:`unused ${i+1}`;
    slots.push({index:i,word,name:`drawn${i}`,codepoint:null,ligature:'',blank:true,rotate:false,direction:'right',kind:DRAWN_KIND,unused:!d});
  }
}
export function freeSlot(slots,project){
  const taken=new Set(liveSettings(project).drawn.map(d=>d.slot));let i=ownSlots(slots).length;while(taken.has(i))i++;return i;
}
/* A first drawing from outlines in font units, so that work starts from what
 * the font shows now. */
export function startingGlyph(contours,width,height){
  const all=contours.flat(),k=2048/1200;if(!all.length)return {bezierContours:[],editorShift:{x:0,y:0}};
  const xs=all.map(p=>p[0]*k),ys=all.map(p=>p[1]*k),shift=computeEditorShift([Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],width,height);
  return {bezierContours:editableContours(contours.map(c=>c.map(([x,y,on])=>({x:x*k,y:y*k,on:!!on}))),shift),editorShift:shift};
}
