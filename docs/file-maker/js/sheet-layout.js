/* Where everything is on the SP Font Maker drawing sheet 5.0 (MIT, Builtree and
 * contributors), in its own points from the top left. The export draws into
 * these boxes and the import reads them, so the two cannot disagree. */
export const W=1782,H=2430,PITCH=81,LEFT=121.5,STEP=243,TOP=123,BAND=159,UNIT=.054,ROWS=9,COLS=20;// a sign's 1000 units fill a 54 point box
export const SHEET=[
  'a akesi ala alasa ale anpa ante anu awen e en esun ijo ike ilo insa jaki jan jelo jo',
  'kala kalama kama kasi ken kepeken kili kiwen ko kon kule kulupu kute la lape laso lawa len lete li',
  'lili linja lipu loje lon luka lukin lupa ma mama mani meli mi mije moku moli monsi mu mun musi',
  'mute nanpa nasa nasin nena ni nimi noka o olin ona open pakala pali palisa pan pana pi pilin pimeja',
  'pini pipi poka poki pona pu sama seli selo seme sewi sijelo sike sin sina sinpin sitelen sona soweli suli',
  'suno supa suwi tan taso tawa telo tenpo toki tomo tu unpa uta utala walo wan waso wawa weka wile'].map(r=>r.split(' ')),
  LAST=[['kijetesantakalu kin kipisi lanpan leko misikeke monsuta n namako soko tonsi'.split(' '),12],['epiku jasima linluwi majuna meso oko'.split(' '),7]];
export const LETTERS='ijklmpstuw';
/* The seventh row: middles of the boxes, and the line letters stand on. */
export const ROW7={y:1660.5,cartouche:162,dot:283.5,colon:364.5,tally:445.5,tallyY:1647,letters:513,baseline:1680.75,te:1336.5,to:1417.5,longPi:1525.5};
const CODES={kijetesantakalu:0xF1980,kin:0xF1979,kipisi:0xF197B,lanpan:0xF1985,leko:0xF197C,misikeke:0xF1987,monsuta:0xF197D,n:0xF1986,namako:0xF1978,soko:0xF1981,tonsi:0xF197E,epiku:0xF1983,jasima:0xF197F,linluwi:0xF19A4,majuna:0xF19A2,meso:0xF1982,oko:0xF197A};
/* Every box: its kind, name, code and the middle of a sign drawn in it. */
export function boxes(){
  const out=[];let code=0xF1900;
  const add=(b,reach=40.5)=>out.push({...b,left:b.at??b.x,reach}),row=r=>TOP+STEP*r+BAND/2;
  SHEET.forEach((words,r)=>words.forEach((name,c)=>add({kind:'sign',name,code:code++,x:LEFT+PITCH*c,y:row(r),row:r})));
  const R=ROW7,y=R.y;
  add({kind:'cartouche',name:'cartouche',x:R.cartouche,y,row:6},80);add({kind:'sign',name:'.',code:0xF199C,x:R.dot,y,row:6});add({kind:'sign',name:':',code:0xF199D,x:R.colon,y,row:6});
  add({kind:'tally',name:'tally',x:R.tally,y:R.tallyY,row:6});[...LETTERS].forEach((name,i)=>add({kind:'letter',name,code:name.charCodeAt(0),x:R.letters+PITCH*i,y:R.baseline,row:6}));
  add({kind:'sign',name:'te',code:0xF19B4,x:R.te,y,row:6});add({kind:'sign',name:'to',code:0xF19B5,x:R.to,y,row:6});
  // Drawn beside and below a sign that is only half in the box.
  add({kind:'long pi',name:'long pi',x:R.longPi,y,at:1512,row:6},54);
  const spare=(r,c)=>{const x=LEFT+PITCH*c,sy=r===6?y:row(r);add({kind:'spare',name:'',x,y:sy,row:r,label:[x-40.5,TOP+STEP*r+BAND+15,81,54]});};
  spare(6,19);LAST.forEach(([words,from],i)=>{const r=7+i;words.forEach((name,c)=>add({kind:'sign',name,code:CODES[name],x:LEFT+PITCH*c,y:row(r),row:r}));for(let c=from;c<COLS;c++)spare(r,c);});
  return out;
}
export const TICKS=[['ofl',266.25,2318.25],['reserved',266.25,2358.75],['cc0',1130.25,2318.25],['other',1130.25,2358.75]],TICK=27;
