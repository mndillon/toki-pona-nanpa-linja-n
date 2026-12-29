/* Maths in card text: \( … \) inline and \[ … \] on its own line, as in Anki.
 *
 * Maths stays ordinary text everywhere. It is drawn by the self-hosted KaTeX
 * copy with its "trust" option off. Before a formula is accepted for display
 * or export, every command in it must be on the list below. The list leaves
 * out everything that can add links, load files or extensions, set HTML,
 * classes or styles, or define new commands: \href, \url, \html…, \class,
 * \style, \includegraphics, \require, \def, \newcommand, \input and others.
 * No DOM here. */
import {entities} from './anki-interchange-html.js?v=119';

const COMMANDS=new Set(("raisebox mbox fcolorbox hline hdashline rule AA Alpha And Bbb Bbbk Beta Big Bigg Biggl Biggm Biggr Bigl Bigm Bigr Box Bra Braket Bumpeq Cap Chi Colonapprox Coloneq Coloneqq Colonsim Complex Cup DOTSB DOTSI DOTSX Dagger Darr Delta Diamond Doteq Downarrow Epsilon Eqcolon Eqqcolon Eta Finv Game Gamma H Harr Huge Im Iota Join KaTeX Kappa Ket LARGE LaTeX Lambda Large Larr Leftarrow Leftrightarrow Lleftarrow Longleftarrow Longleftrightarrow Longrightarrow Lrarr Lsh Mu N Nu Omega Omicron Overrightarrow P Phi Pi Pr Psi R Rarr Re Reals Rho Rightarrow Rrightarrow Rsh S Set Sigma Subset Supset Tau TeX Theta Uarr Uparrow Updownarrow Upsilon Vdash Vert Vvdash Xi Z Zeta aa above acute alef alefsym aleph allowbreak alpha amalg angl angle angln approx approxcolon approxcoloncolon approxeq arccos arcctg arcsin arctan arctg arg argmax argmin ast asymp atop backepsilon backprime backsim backsimeq backslash bar barwedge bcancel because beta beth between bf big bigcap bigcirc bigcup bigg biggl biggm biggr bigl bigm bigodot bigoplus bigotimes bigr bigsqcup bigstar bigtriangledown bigtriangleup biguplus bigvee bigwedge binom blacklozenge blacksquare blacktriangle blacktriangledown blacktriangleleft blacktriangleright blue blueA blueB blueC blueD blueE bm bmod bold boldsymbol bot bowtie boxdot boxed boxminus boxplus boxtimes bra brace brack braket breve bull bullet bumpeq c cal cancel cap cdot cdotp cdots ce centerdot cfrac ch check checkmark chi choose circ circeq circlearrowleft circlearrowright circledR circledS circledast circledcirc circleddash clap clubs clubsuit cnums colon colonapprox coloncolon coloncolonapprox coloncolonequals coloncolonminus coloncolonsim coloneq coloneqq colonequals colonminus colonsim color colorbox complement cong coprod copyright cos cosec cosh cot cotg coth cr csc ctg cth cup curlyeqprec curlyeqsucc curlyvee curlywedge curvearrowleft curvearrowright dArr dag dagger daleth darr dashleftarrow dashrightarrow dashv dbinom dblcolon ddag ddagger ddddot dddot ddot ddots deg degree delta det dfrac diagdown diagup diamond diamonds diamondsuit digamma dim displaylimits displaystyle div divideontimes dot doteq doteqdot dotplus dots dotsb dotsc dotsi dotsm dotso dotsx doublebarwedge doublecap doublecup downarrow downdownarrows downharpoonleft downharpoonright ell emph empty emptyset enskip enspace epsilon eqcirc eqcolon eqqcolon eqsim eqslantgtr eqslantless equalscolon equalscoloncolon equiv eta eth exist exists exp fallingdotseq fbox flat footnotesize forall frac frak frown gamma gcd ge genfrac geq geqq geqslant gets gg ggg gggtr gimel gnapprox gneq gneqq gnsim goldA goldB goldC goldD goldE grave gray grayA grayB grayC grayD grayE grayF grayG grayH grayI green greenA greenB greenC greenD greenE gt gtrapprox gtrdot gtreqless gtreqqless gtrless gtrsim gvertneqq hArr harr hat hbar hbox hearts heartsuit hom hookleftarrow hookrightarrow hphantom hskip hslash hspace huge iff iiint iint image imageof imath impliedby implies in inf infin infty injlim int intercal intop iota isin it jmath kaBlue kaGreen kappa ker kern ket lArr lBrace lVert lambda land lang langle large larr lbrace lbrack lceil ldotp ldots le leadsto left leftarrow leftarrowtail leftharpoondown leftharpoonup leftleftarrows leftrightarrow leftrightarrows leftrightharpoons leftrightsquigarrow leftthreetimes leq leqq leqslant lessapprox lessdot lesseqgtr lesseqqgtr lessgtr lesssim lfloor lg lgroup lhd lim liminf limits limsup ll llap llbracket llcorner lll llless lmoustache ln lnapprox lneq lneqq lnot lnsim log longleftarrow longleftrightarrow longmapsto longrightarrow looparrowleft looparrowright lor lozenge lparen lq lrArr lrarr lrcorner lt ltimes lvert lvertneqq maltese mapsfrom mapsto maroonA maroonB maroonC maroonD maroonE mathbb mathbf mathbin mathcal mathclap mathclose mathellipsis mathfrak mathinner mathit mathllap mathnormal mathop mathopen mathord mathpunct mathreflectbox mathrel mathring mathrlap mathrm mathscr mathsf mathsfit mathsterling mathstrut mathtt max measuredangle medspace mho mid middle min mintA mintB mintC minuscolon minuscoloncolon minuso mkern mod models mp mskip mu multimap nLeftarrow nLeftrightarrow nRightarrow nVDash nVdash nabla natnums natural ncong ne nearrow neg negmedspace negthickspace negthinspace neq newline nexists ngeq ngeqq ngeqslant ngtr ni nleftarrow nleftrightarrow nleq nleqq nleqslant nless nmid nobreak nobreakspace nolimits nonumber normalsize not notag notin notni nparallel nprec npreceq nrightarrow nshortmid nshortparallel nsim nsubseteq nsubseteqq nsucc nsucceq nsupseteq nsupseteqq ntriangleleft ntrianglelefteq ntriangleright ntrianglerighteq nu nvDash nvdash nwarrow odot oiiint oiint oint omega omicron ominus operatorname operatornamewithlimits oplus orange ordinarycolon origof oslash otimes over overbrace overbracket overgroup overleftarrow overleftharpoon overleftrightarrow overline overlinesegment overrightarrow overrightharpoon overset owns parallel partial perp phantom phase phi pi pink pitchfork plim plusmn pm pmb pmod pod pounds prec precapprox preccurlyeq preceq precnapprox precneqq precnsim precsim prime prod projlim propto psi pu purple purpleA purpleB purpleC purpleD purpleE qquad quad r rArr rBrace rVert rang rangle rarr ratio rbrace rbrack rceil real reals red redA redB redC redD redE reflectbox restriction rfloor rgroup rhd rho right rightarrow rightarrowtail rightharpoondown rightharpoonup rightleftarrows rightleftharpoons rightrightarrows rightsquigarrow rightthreetimes risingdotseq rlap rm rmoustache rparen rq rrbracket rtimes rvert scriptscriptstyle scriptsize scriptstyle sdot searrow sec sect set setminus sf sh sharp shortmid shortparallel sigma sim simcolon simcoloncolon simeq sin sinh sixptsize small smallfrown smallint smallsetminus smallsmile smash smile sout space spades spadesuit sphericalangle sqcap sqcup sqrt sqsubset sqsubseteq sqsupset sqsupseteq square stackrel star sub sube subset subseteq subseteqq subsetneq subsetneqq substack succ succapprox succcurlyeq succeq succnapprox succneqq succnsim succsim sum sup supe supset supseteq supseteqq supsetneq supsetneqq surd swarrow tag tan tanh tau tbinom tealA tealB tealC tealD tealE text textbf textcircled textcolor textcopyright textit textmd textnormal textregistered textrm textsf textstyle texttt textup tfrac tg th therefore theta thetasym thickapprox thicksim thickspace thinspace tilde times tiny to top triangle triangledown triangleleft trianglelefteq triangleq triangleright trianglerighteq tt twoheadleftarrow twoheadrightarrow u uArr uarr ulcorner underbar underbrace underbracket undergroup underleftarrow underleftrightarrow underline underlinesegment underrightarrow underset unlhd unrhd uparrow updownarrow upharpoonleft upharpoonright uplus upsilon upuparrows urcorner utilde v vDash varDelta varGamma varLambda varOmega varPhi varPi varPsi varSigma varTheta varUpsilon varXi varepsilon varinjlim varkappa varliminf varlimsup varnothing varphi varpi varprojlim varpropto varrho varsigma varsubsetneq varsubsetneqq varsupsetneq varsupsetneqq vartheta vartriangle vartriangleleft vartriangleright varvdots vcentcolon vcenter vdash vdots vec vee veebar vert vphantom wedge weierp widecheck widehat widetilde wp wr xLeftarrow xLeftrightarrow xRightarrow xcancel xhookleftarrow xhookrightarrow xi xleftarrow xleftequilibrium xleftharpoondown xleftharpoonup xleftrightarrow xleftrightharpoons xlongequal xmapsto xrightarrow xrightequilibrium xrightharpoondown xrightharpoonup xrightleftarrows xrightleftharpoons xtofrom xtwoheadleftarrow xtwoheadrightarrow yen zeta").split(' '));
const ENVIRONMENTS=new Set("Bmatrix Bmatrix* CD Vmatrix Vmatrix* align align* alignat alignat* aligned alignedat array bmatrix bmatrix* cases darray dcases drcases equation equation* gather gather* gathered matrix matrix* pmatrix pmatrix* rcases smallmatrix split subarray vmatrix vmatrix*".split(' '));
const MAX_TEX=4000,MAX_FORMULAS=200;
const DIRECTIVE=/\[\s*(?:sound|anki)\s*:|\[\s*\/?\s*(?:latex|\${1,2})\s*\]/i;

// '' if the formula is allowed, otherwise the reason in plain words.
export function mathProblem(tex){
  if(!tex.trim())return 'an empty formula';
  if(tex.length>MAX_TEX)return 'a formula longer than '+MAX_TEX+' characters';
  if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(tex)||DIRECTIVE.test(tex)||entities(tex)!==tex||/url\s*\(/i.test(tex))return 'a formula with text that is not allowed';
  let depth=0;
  for(const m of tex.matchAll(/\\(?:(begin|end)\s*\{([^{}]*)\}|([A-Za-z]+)|([\s\S])|$)|[{}]/g)){
    if(m[0]==='{'){if(++depth>40)return 'a formula nested too deeply';continue;}
    if(m[0]==='}'){if(--depth<0)return 'a formula with unbalanced brackets';continue;}
    if(m[1]){if(!ENVIRONMENTS.has(m[2]))return 'the maths environment '+m[2].slice(0,40);continue;}
    if(m[3]){if(!COMMANDS.has(m[3]))return 'the maths command \\'+m[3].slice(0,40);continue;}
    if(m[4]===undefined||/[()[\]]/.test(m[4]))return 'a formula with nested delimiters';
  }
  return depth?'a formula with unbalanced brackets':'';
}
// Splits text into {text} and {tex,display,source} parts. A formula that is not
// allowed stays text, so the existing directive checks still refuse it.
export function mathParts(text){
  const out=[];let from=0,count=0,budget=1000000;
  for(let i=text.indexOf('\\');i>=0;i=text.indexOf('\\',i)){
    const open=text[i+1];if(open!=='('&&open!=='['){i+=2;continue;}
    const close=open==='('?')':']';let j=i+2,depth=0,end=-1;
    // Bounded, so text full of unfinished formulas cannot make the page slow.
    if(budget<0)break;const stop=Math.min(text.length,i+MAX_TEX+4);
    while(j<stop){
      const c=text[j];
      if(c==='\\'){if(text[j+1]===close&&depth===0){end=j;break;}j+=2;continue;}
      if(c==='{')depth++;else if(c==='}')depth--;j++;
    }
    budget-=j-i;const tex=end<0?'':text.slice(i+2,end);
    if(end<0||mathProblem(tex)||++count>MAX_FORMULAS){i+=2;continue;}
    if(i>from)out.push({text:text.slice(from,i)});
    out.push({tex,display:open==='[',source:text.slice(i,end+2)});i=from=end+2;
  }
  if(from<text.length)out.push({text:text.slice(from)});
  return out;
}
export const hasMath=text=>/\\[[(]/.test(text)&&mathParts(text).some(p=>p.tex!==undefined);
// The text without its allowed formulas, for the directive checks.
export const withoutMath=text=>/\\[[(]/.test(text)?mathParts(text).map(p=>p.tex===undefined?p.text:' ').join(''):text;
// Why text with maths delimiters is refused, for messages.
export function mathRefusal(text){
  const left=withoutMath(text);if(/\[\s*\/?\s*(?:latex|\${1,2})\s*\]/i.test(left))return 'older LaTeX that could not be converted to MathJax';
  const m=/\\(?:\(([\s\S]*?)\\\)|\[([\s\S]*?)\\\])/.exec(left);if(m)return mathProblem(m[1]??m[2]);
  return /\\[[(]/.test(left)?'a formula without an end':'';
}
// ---- HTML fields
// Anki's editor can leave line breaks and formatting inside a formula. MathJax
// ignores them, so they are removed there and nowhere else.
export function flattenMathTags(html){
  if(!/\\[[(]/.test(html))return html;
  return html.replace(/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g,(all,a,b)=>{
    const body=a??b;if(!body.includes('<'))return all;
    const flat=body.replace(/<\/?(br|div|p|span|b|strong|i|em|u|font)\b[^<>]*>/gi,(_,t)=>/^(?:br|div|p)$/i.test(t)?' ':'');
    return flat.includes('<')?all:all.slice(0,2)+flat+all.slice(-2);
  });
}
// Older LaTeX notation: [latex]…[/latex], [$]…[/$], [$$]…[/$$]. Anki can hand
// this text to a LaTeX program on the reader's computer, so it is never passed
// on. Simple formulas become MathJax; anything else is left and later refused.
export function convertLatex(html){
  if(!/\[(?:latex|\${1,2})\]/i.test(html))return html;
  const wrap=(body,display)=>{
    const flat=flattenMathTags((display?'\\[':'\\(')+body.trim()+(display?'\\]':'\\)')),parts=mathParts(entities(flat));
    return !flat.includes('<')&&parts.length===1&&parts[0].tex!==undefined?flat:null;
  };
  const document=body=>{
    let s=body.replace(/<br\s*\/?>|<\/?(?:div|p)>/gi,' ').trim(),m;
    if((m=/^\$\$([^$]+)\$\$$/.exec(s))||(m=/^\\\[([\s\S]+)\\\]$/.exec(s))||(m=/^\\begin\{displaymath\}([\s\S]+)\\end\{displaymath\}$/.exec(s)))return wrap(m[1],true);
    if((m=/^\\\(([\s\S]+)\\\)$/.exec(s))||(m=/^\\begin\{math\}([\s\S]+)\\end\{math\}$/.exec(s)))return wrap(m[1],false);
    if(/^\\begin\{(?:align|gather|equation|alignat)\*?\}[\s\S]+\\end\{(?:align|gather|equation|alignat)\*?\}$/.test(s))return wrap(s,true);
    // Plain words around $…$ formulas.
    const bits=s.split('$');if(bits.length<3||bits.length%2===0)return null;let out='';
    for(const [i,bit] of bits.entries()){if(i%2){const f=wrap(bit,false);if(f===null)return null;out+=f;}else{if(/[\\{}%#^_~<>]/.test(bit))return null;out+=bit;}}
    return out;
  };
  return html.replace(/\[latex\]([\s\S]*?)\[\/latex\]|\[\$\$\]([\s\S]*?)\[\/\$\$\]|\[\$\]([\s\S]*?)\[\/\$\]/gi,(all,l,d,i)=>(l!==undefined?document(l):wrap(d??i,d!==undefined))??all);
}
