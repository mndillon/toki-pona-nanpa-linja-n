/* Browsers do not shape a line in one piece. They split it wherever the script
 * changes, and font rules cannot cross a split: Latin letters and sitelen pona
 * codes are different scripts. Spaces, digits and punctuation join the piece
 * before them, and a closing bracket goes with its opening one. This follows
 * Chrome's script itemizer; tests/browser-live-font.py compares the results. */
const NAMED=['Latin','Greek','Cyrillic','Hebrew','Arabic','Armenian','Georgian','Devanagari','Thai','Hangul','Hiragana','Katakana','Han','Cherokee','Coptic','Runic','Braille'];
const TESTS=NAMED.map(s=>[s,new RegExp(`\\p{Script=${s}}`,'u')]);
const COMMON=/[\p{Script=Common}\p{Script=Inherited}]/u;
const HAN_MARK=/\p{Script_Extensions=Han}/u;
const OPEN='([{\u00ab\u2018\u201c\u2039\u300c\u300e\u3008\u300a\u3010',CLOSE=')]}\u00bb\u2019\u201d\u203a\u300d\u300f\u3009\u300b\u3011';
function scriptOf(ch){
  // Corner brackets are punctuation, but only of East Asian scripts.
  if(COMMON.test(ch))return HAN_MARK.test(ch)?'Han':null;
  for(const [name,re] of TESTS)if(re.test(ch))return name;
  return 'Other';// private use, which includes every sitelen pona code
}
export function textRuns(line){
  const runs=[],brackets=[];let run=null,at=0;
  for(const ch of line){
    let script=scriptOf(ch);const open=OPEN.indexOf(ch),close=CLOSE.indexOf(ch);
    if(close>=0){const i=brackets.findLastIndex(b=>b.kind===close);if(i>=0){script=brackets[i].run.script;brackets.length=i;}}
    if(!run||(script&&run.script&&script!==run.script)){run={start:at,text:'',script:null};runs.push(run);}
    run.script||=script;run.text+=ch;at+=ch.length;
    if(open>=0)brackets.push({kind:open,run});
  }
  return runs;
}
