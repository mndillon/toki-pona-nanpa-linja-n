/* pi regroups words, so a long pi normally holds at least two. This finds the
 * ones that hold fewer. It counts words, not glyphs: toki-pona is two. */
const CODE_PI=0xF194D,START=0xF1997,END=0xF1998;
const isSignCode=c=>(c>=0xF1900&&c<=0xF198C)||(c>=0xF19A0&&c<=0xF19FF)||c===0x300C||c===0x300D;
export function shortLongPis(text){
  const out=[];
  for(const [lineNumber,line] of String(text).split('\n').entries()){
    const c=[...line],open=[];let word='',i=0;
    const count=(n=1)=>{if(open.length)open.at(-1).words+=n;};
    const end=()=>{if(word&&word!=='zz')count();word='';};// zz is a space
    let last='';// the word just before a "("
    for(;i<c.length;i++){
      const ch=c[i],code=ch.codePointAt(0);
      if(ch==='"'){end();last='';let j=i+1;for(;j<c.length&&c[j]!=='"';j++)if(c[j]==='\\'&&c[j+1]==='"')j++;count(c.slice(i+1,j).join('').split(' ').filter(Boolean).length);i=j;continue;}
      if(ch==='['||code===0xF1990){end();last='';const close=ch==='['?']':String.fromCodePoint(0xF1991);let j=c.indexOf(close,i);count();i=j<0?c.length:j;continue;}
      if(ch==='('||code===START){
        const before=word||last;end();
        // The pi itself was counted as a word of the phrase around it; it stays so.
        open.push({pi:before==='pi',words:0,line:lineNumber+1,start:i});last='';continue;
      }
      if(ch===')'||code===END){
        end();last='';const p=open.pop();
        if(p?.pi){if(p.words<2)out.push({line:p.line,words:p.words,text:`pi${c.slice(p.start,i+1).join('')}`});}
        else if(p&&open.length)open.at(-1).words+=p.words;
        continue;
      }
      if(code===CODE_PI){end();word='pi';last='';continue;}
      if(isSignCode(code)){end();count();last='';continue;}
      if(/[A-Za-z0-9^<>]/.test(ch)){word+=ch;last='';continue;}
      if(ch===' '){if(word)last=word;end();continue;}
      end();last='';
    }
  }
  return out;
}
