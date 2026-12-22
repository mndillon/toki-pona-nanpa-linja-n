// Ordinary Toki Pona teaching data. No numeric-parser input is generated here.
export const TOKI_PONA_VERSION='2026-12-21-toki-pona-v1';
export const DEFAULT_TOKI_PONA_OPTIONS=Object.freeze({tier1:true,tier2:true,tier3:true,vocabulary:true,grammar:true,examples:true,audio:true,wordToMeaning:true,meaningToWord:true,glyphRecognition:true,listening:true});
export const LESSON_TYPES=Object.freeze(['tp-word-meaning','tp-meaning-word','tp-glyph-word','tp-listening-word','tp-grammar','tp-pronunciation','tp-english-sentence','tp-sentence-english','tp-glyph-sentence','tp-listening-sentence']);
const check=(condition,message)=>{if(!condition)throw Error('Toki Pona curriculum: '+message);};
export function ordinarySource(s){return typeof s==='string'&&s.length>0&&s.length<=512&&/^[a-zA-Z\s.,!?;:<>^]+$/.test(s)&&s.split(/\s+/).every(t=>!/[<>^]/.test(t)||/^(ni[<>^]|sewi\^)[.,!?;:]?$/.test(t));}
export function validateTokiPonaCurriculum(v,c,f){
 for(const x of [v,c,f])check(x?.schemaVersion===1&&x.version===TOKI_PONA_VERSION,'incorrect dataset version');
 check(v.words.length===140&&new Set(v.words.map(w=>w.word)).size===140&&new Set(v.words.map(w=>w.glyph)).size===139,'word inventory');
 for(const [tier,count] of [[1,124],[2,8],[3,8]])check(v.words.filter(w=>w.tier===tier).length===count,'tier '+tier);
 for(const w of v.words)check(ordinarySource(w.word)&&ordinarySource(w.glyph)&&ordinarySource(w.example)&&w.meaning&&w.translation&&Number.isInteger(w.lesson)&&w.lesson>=1&&w.lesson<=19,'invalid word '+w.word);
 check(c.modules.length===19,'module count');
 for(const [i,m] of c.modules.entries()){
  check(m.id===`tp-${String(i+1).padStart(2,'0')}`&&m.lesson===i+1,'module sequence');
  const records=[...m.grammar,...m.exercises];check(new Set(records.map(r=>r.id)).size===records.length,'duplicate lesson record');
  for(const g of m.grammar)check(g.question&&g.answer&&ordinarySource(g.example)&&(!g.visual||ordinarySource(g.visual)),'grammar '+g.id);
  for(const e of m.exercises)check(e.kind==='translation'?e.english&&ordinarySource(e.tokiPona)&&e.focus:e.kind==='pronunciation'&&e.question&&e.answer&&ordinarySource(e.example),'exercise '+e.id);
  if(i<15){const n=i===0?8:i===14?6:7;check(m.exercises.filter(e=>e.puExercise).length===n&&Array.from({length:n},(_,j)=>String(j+1)).every(k=>m.exercises.some(e=>String(e.puExercise)===k)),'answer-key exercise coverage '+m.id);}
  const feature=f.features.find(x=>x.id===m.id);check(feature&&JSON.stringify(feature.grammarIds)===JSON.stringify(m.grammar.map(x=>x.id))&&JSON.stringify(feature.exerciseIds)===JSON.stringify(m.exercises.map(x=>x.id)),'feature manifest '+m.id);
 }
 return true;
}
export async function loadTokiPonaCurriculum(){const data=await Promise.all(['vocabulary','curriculum','feature-manifest'].map(async name=>{const r=await fetch(new URL(`../anki-deck-builder-data/anki-toki-pona-${name}.json`,import.meta.url),{cache:'no-cache'});if(!r.ok)throw Error(`Cannot load Toki Pona ${name}: ${r.status}`);return r.json();}));validateTokiPonaCurriculum(...data);return data;}
export function buildTokiPonaNotes(v,c,f,options={}){
 validateTokiPonaCurriculum(v,c,f);const o={...DEFAULT_TOKI_PONA_OPTIONS,...options},notes=[];
 const asset=(side,kind,source,size=0,slot='main')=>({side,kind,source,size,slot});
 const image=(s,side='back',size=80,slot='main')=>asset(side,'png',s,size,slot);
 const audio=(s,side='back',slot='main')=>o.audio?[asset(side,'wav',s,0,slot)]:[];
 const example=(s,visual=s)=>[image(visual,'back',32,'example'),...audio(s,'back','example')];
 const note=(m,key,type,prompt,answer,extra,lessonMedia,tag)=>notes.push({id:`curr_${m.id}-${key}_${type}`,curriculumId:`${m.id}-${key}`,curriculumVersion:TOKI_PONA_VERSION,kind:'general',source:'',nanpaFormat:false,enabled:true,prompt,answer,extra,category:m.title,tags:`curriculum ${m.id} toki_pona ${tag}`,featureIds:[m.id],lessonType:type,lessonMedia});
 for(const m of c.modules){
  if(o.vocabulary)for(const w of v.words.filter(w=>w.lesson===m.lesson&&o['tier'+w.tier])){
   const answer=w.word+'\n'+w.meaning,extra=o.examples?`Example: ${w.example}\n${w.translation}`:'',back=[image(w.glyph),...audio(w.word),...(o.examples?example(w.example):[])],key='word-'+w.word;
   if(o.wordToMeaning)note(m,key,'tp-word-meaning',`What does ${w.word} mean?`,answer,extra,back,'vocabulary');
   if(o.meaningToWord)note(m,key,'tp-meaning-word',w.word==='ali'?'What is the alternate pronunciation of ale?':`Which Toki Pona word means: ${w.meaning}?`,answer,extra,back,'vocabulary');
   if(o.glyphRecognition&&w.word!=='ali')note(m,key,'tp-glyph-word','Read this sitelen pona glyph.',w.word==='ale'?'ale / ali\n'+w.meaning:answer,extra,[image(w.glyph,'front'),...back],'vocabulary');
   if(o.audio&&o.listening)note(m,key,'tp-listening-word','Listen. Identify the word and its meaning.',answer,extra,[...audio(w.word,'front'),...back],'vocabulary');
  }
  if(o.grammar){
   for(const g of m.grammar){if(g.tier&&!o['tier'+g.tier])continue;note(m,g.id,'tp-grammar',g.question,g.answer,g.recognition?'':`${g.example}\n${g.translation}`,[...(g.recognition?[image(g.visual,'front'),image(g.visual),...audio(g.example)]:example(g.example))],'grammar');}
   for(const [i,e] of m.exercises.entries()){
    if(e.kind==='pronunciation'){note(m,e.id,'tp-pronunciation',e.question,e.answer,`${e.example}\n${e.translation}`,example(e.example),'pronunciation');continue;}
    const s=e.tokiPona,en=e.english,back=example(s),extra=e.focus;
    note(m,e.id,'tp-english-sentence',`Translate into Toki Pona: ${en}`,`One possible translation: ${s}`,extra,back,'sentence');
    note(m,e.id,'tp-sentence-english',`Translate: ${s}`,`${en}\n${s}`,extra,back,'sentence');
    if(i%3===0){if(o.glyphRecognition)note(m,e.id,'tp-glyph-sentence','Read and translate this sitelen pona sentence.',`${en}\n${s}`,extra,[image(s,'front',32),...back],'sentence');if(o.audio&&o.listening)note(m,e.id,'tp-listening-sentence','Listen and translate the sentence.',`${en}\n${s}`,extra,[...audio(s,'front'),...back],'sentence');}
   }
  }
 }
 check(notes.length>0,'select at least one learning activity');check(new Set(notes.map(n=>n.id)).size===notes.length,'duplicate generated ID');return notes;
}
