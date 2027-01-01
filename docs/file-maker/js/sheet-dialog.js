/* The screen for a filled-in drawing sheet: what was found in it, names for the
 * spare boxes, and what the font will be called. */
import {loadSheetTools,readSheet,sheetGlyphs,sheetFont} from './sheet-import.js?v=0.3.66-live.19';
import {boxes} from './sheet-layout.js?v=0.3.66-live.19';
import {RARE} from './live-font-project.js?v=0.3.66-live.19';
import {FAIRFAX_OFL_TEXT} from './fairfax-licence.js';
const BOXED=new Map(boxes().filter(b=>b.kind==='sign').map(b=>[b.name,b.code]));
/* Words with no box of their own on the sheet, but with a code. */
const CODES=new Map([...BOXED,...Object.entries(RARE),['ali',0xF1904],['ku',0xF1988],['ni02',0xF198B],['ni>',0xF198B],['ni03',0xF198A],['ni^',0xF198A],['ni04',0xF1989],['ni<',0xF1989],['sewi02',0xF198C],['sewi2',0xF198C],['sewi^',0xF198C]]);
const TAKEN=new Set(['zz','cartouche','tally']);
const make=(tag,props={},...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;};
export function shapeSvg(contours,size=46){
  const p=contours.flat(),x=p.map(v=>v[0]),y=p.map(v=>v[1]),pad=40,w=Math.max(...x)-Math.min(...x)+2*pad,h=Math.max(...y)-Math.min(...y)+2*pad,span=Math.max(w,h,700),ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  const d=contours.map(c=>{const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];let s=c.findIndex(q=>q[2]);const n=c.length,start=s<0?mid(c[n-1],c[0]):c[s];if(s<0)s=n-1;let o=`M${start[0]} ${start[1]}`;for(let i=1;i<=n;i++){const q=c[(s+i)%n];if(q[2]){o+=`L${q[0]} ${q[1]}`;continue;}const r=c[(s+i+1)%n],e=r[2]?r:mid(q,r);o+=`Q${q[0]} ${q[1]} ${e[0]} ${e[1]}`;if(r[2])i++;}return o+'Z';}).join('');
  path.setAttribute('d',d);path.setAttribute('transform','scale(1 -1)');svg.append(path);svg.setAttribute('viewBox',`${(Math.min(...x)+Math.max(...x)-span)/2} ${-(Math.min(...y)+Math.max(...y)+span)/2} ${span} ${span}`);svg.setAttribute('width',size);svg.setAttribute('height',size);svg.setAttribute('aria-hidden','true');return svg;
}
/* What is wrong with a name, or '' if it can be used. */
export function nameProblem(name,others=[]){
  if(!name)return '';if(!/^[A-Za-z][A-Za-z0-9<>^]{0,31}$/.test(name))return 'Use letters and digits, starting with a letter.';
  if(TAKEN.has(name))return 'This name is reserved.';if(others.includes(name))return 'This name is used twice.';return '';
}
const LICENCES={
  ofl:(who,font,year)=>({licence:'This Font Software is licensed under the SIL Open Font License, Version 1.1.',url:'https://openfontlicense.org',file:'OFL.txt',content:`Copyright (c) ${year} ${who} (${font})\n\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.\nThis license is copied below, and is also available with a FAQ at:\nhttps://openfontlicense.org\n\n\n${FAIRFAX_OFL_TEXT}`}),
  cc0:(who,font)=>({licence:'CC0 1.0 Universal: the drawings are dedicated to the public domain.',url:'https://creativecommons.org/publicdomain/zero/1.0/',file:'LICENSE.txt',content:`${font}, drawn by ${who}.\n\nThe drawings on the sheet are dedicated to the public domain under CC0 1.0 Universal:\nhttps://creativecommons.org/publicdomain/zero/1.0/legalcode\n\nSigns that were not drawn on the sheet come from Fairfax Pona and keep the SIL Open Font License.\n`}),
  reserved:(who,font,year)=>({licence:'All rights reserved.',url:'',file:'LICENSE.txt',content:`Copyright (c) ${year} ${who} (${font}). All rights reserved.\n\nThis covers the drawings on the sheet. Signs that were not drawn on the sheet come from Fairfax Pona and keep the SIL Open Font License.\n`}),
  other:(who,font,year,text)=>({licence:text||'Other: see the designer.',url:/^https?:\S+$/.test(text)?text:'',file:'LICENSE.txt',content:`Copyright (c) ${year} ${who} (${font}).\n\nLicence written on the sheet: ${text||'(none given)'}\n\nThis covers the drawings on the sheet. Signs that were not drawn on the sheet come from Fairfax Pona and keep the SIL Open Font License.\n`})
};
const SAYS={ofl:'SIL Open Font License',cc0:'CC0 (public domain)',reserved:'All rights reserved',other:'Other'};
export function fontFromSheet(sheet,kit,{family,author,names}){
  const spare=sheet.spare.map((s,i)=>({...s,name:names[i],code:CODES.get(names[i])})),{glyphs,notes}=sheetGlyphs({...sheet,spare},kit),who=author||'the designer',year=new Date().getFullYear(),l=LICENCES[sheet.licence](who,family,year,sheet.other);
  return {bytes:sheetFont({glyphs},{family,author,licence:l.licence,licenceUrl:l.url,copyright:sheet.licence==='cc0'?'':`Copyright (c) ${year} ${who} (${family})`}),glyphs,notes,documents:[{name:l.file,content:l.content}]};
}
export function setupSheetImport({button,input,dialog,closeModal,status,create,mayReplace}){
  const say=(m,bad)=>{const e=document.getElementById('sheetImportStatus');if(e){e.textContent=m;e.style.color=bad?'#b23b30':'';}status(m,bad);};
  button.onclick=()=>{
    const blank=new URL('../assets/sitelen-pona-sheet-5.pdf',import.meta.url).href;
    dialog('Import a drawing sheet',`<p>This makes a font from one particular form: the <strong>SP Font Maker drawing sheet, version 5.0</strong>, filled in and saved as a PDF.</p>
      <p><a id="sheetBlank" href="${blank}" target="_blank" rel="noopener">Open the blank template (PDF)</a> · <a href="${blank}" download="sitelen-pona-sheet-5.pdf">Download it</a></p>
      <ul class="sheet-rules"><li>Draw on that template in a program that keeps real lines and shapes, such as Inkscape or Illustrator, and save it as a PDF. <strong>Scans, photos and flattened pictures cannot be read yet.</strong></li>
      <li>Use black or another dark colour. White over ink rubs it out.</li><li>Keep the black frames: they show where the boxes are. Only page 1 is read.</li>
      <li>Draw the cartouche as one closed shape around the grey “a”, with lines straight across between the dotted lines. Ends that do not quite reach their lines are bent or linked to them. Draw the long pi down the left of the “a” and below it, to the edge of the box.</li>
      <li>Leave boxes empty if you like: the font maker fills them in.</li><li>Name your own signs in the boxes below the spare ones, or type the names here after reading.</li>
      <li>Tick a licence at the bottom. With none ticked it is the SIL Open Font License.</li></ul>
      <p class="small muted">A font sheet exported from this page can be imported too.</p><p id="sheetImportStatus" class="small" role="status"></p><div class="modal-actions"><button class="btn" type="button" id="sheetCancel">Cancel</button><button class="btn primary" type="button" id="sheetChoose">Choose the filled-in PDF…</button></div>`);
    document.getElementById('sheetCancel').onclick=closeModal;document.getElementById('sheetChoose').onclick=()=>input.click();
  };
  input.onchange=async()=>{
    const file=input.files?.[0];input.value='';if(!file)return;
    if(!mayReplace())return say('Wait until the font is ready.',true);
    try{
      if(file.size>60_000_000)throw Error('The PDF is larger than 60 MB.');
      say('Reading the sheet…');const {pdfjs,kit}=await loadSheetTools(),sheet=await readSheet(new Uint8Array(await file.arrayBuffer()),{pdfjs,kit});
      if(!sheet.cells.length&&!sheet.spare.length)throw Error('Nothing is drawn on this sheet.');
      review(sheet,kit,file.name);
    }catch(e){say(`The sheet was not imported: ${e.message||e}`,true);}
  };
  function review(sheet,kit,fileName){
    const n=sheet.cells.length;dialog('Check what was read','<div id="sheetReview"></div>');const root=document.getElementById('sheetReview'),family=make('input',{id:'sheetFamily',maxLength:60,value:sheet.family||fileName.replace(/\.pdf$/i,'').replace(/[-_]+/g,' ')}),author=make('input',{id:'sheetDesigner',maxLength:80,value:sheet.author,placeholder:'Name shown in the font'});
    const label=(text,field)=>make('label',{className:'sheet-field'},make('span',{textContent:text}),field),grid=make('div',{className:'sheet-grid',id:'sheetFound'},...sheet.cells.map(c=>make('div',{className:'sheet-cell'},shapeSvg(c.contours),make('span',{textContent:c.name}))));
    const spares=sheet.spare.map((s,i)=>{const f=make('input',{value:nameProblem(s.name)?'':s.name,placeholder:'name',maxLength:32,ariaLabel:`Name for spare drawing ${i+1}`}),warn=make('small',{className:'sheet-warn'});f.oninput=check;return {f,warn,row:make('div',{className:'sheet-cell sheet-spare'},shapeSvg(s.contours),f,warn)};});
    const trial=sheetGlyphs({...sheet,spare:[]},kit),notes=[...sheet.notes,...trial.notes],go=make('button',{className:'btn primary',type:'button',id:'sheetCreate',textContent:'Make the font'}),out=make('p',{className:'small',id:'sheetImportStatus'});out.setAttribute('role','status');
    root.append(make('p',{},make('strong',{textContent:`${n} of ${n+sheet.empty} boxes are drawn.`}),` ${sheet.empty?`The ${sheet.empty} empty ones are filled in by the font maker, with Fairfax’s signs where a sign is missing.`:''}`),make('div',{className:'sheet-fields'},label('Font name',family),label('Designer',author)),
      make('p',{className:'small'},`Licence: ${SAYS[sheet.licence]}${sheet.other?` (${sheet.other})`:''}${sheet.ticked?'':', as nothing is ticked on the sheet'}.`,sheet.licence==='ofl'?'':' Signs that are not drawn come from Fairfax, which keeps the SIL Open Font License. This does not cover them.'));
    if(notes.length)root.append(make('ul',{className:'sheet-notes small',id:'sheetNotes'},...notes.map(t=>make('li',{textContent:t}))));
    if(spares.length)root.append(make('h3',{textContent:'Spare boxes'}),make('p',{className:'small muted',textContent:'Type a name for each. A word that already has a box replaces that sign. Leave a name empty to leave the drawing out.'}),make('div',{className:'sheet-grid',id:'sheetSpare'},...spares.map(s=>s.row)));
    root.append(make('h3',{textContent:'Drawn signs'}),grid,out,make('div',{className:'modal-actions'},make('button',{className:'btn',type:'button',textContent:'Cancel',onclick:closeModal}),go));status(`Read ${n+sheet.spare.length} drawings from ${fileName}`);
    function check(){const names=spares.map(s=>s.f.value.trim());let bad=false;spares.forEach((s,i)=>{s.warn.textContent=nameProblem(names[i],names.filter((_,j)=>j!==i));bad||=!!s.warn.textContent;});go.disabled=bad;return bad?null:names;}
    check();
    go.onclick=async()=>{const names=check();if(!names)return;go.disabled=true;out.textContent='Making the font…';
      try{const name=family.value.trim()||'My Sitelen Pona Font',who=author.value.trim(),font=fontFromSheet(sheet,kit,{family:name,author:who,names});await create({...font,name,author:who,licence:sheet.licence,fileName});closeModal();status(`“${name}” was made from ${fileName}: ${font.glyphs.filter(g=>g.code!==0xF1992&&g.code!==0xF1994).length} drawings used.`);}
      catch(e){go.disabled=false;out.textContent=`The font was not made: ${e.message||e}`;}};
  }
}
