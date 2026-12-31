/* Shared data-only validation for the native CardEditor extension and backups.
 * No UI, DOM, renderer, IndexedDB or execution of imported source. */
import {validateBlockMetadata} from './anki-card-blocks.js?v=123';
import {validTokens} from './anki-study-data.js?v=123';
export const CARD_EDITOR_COLUMN='CardEditor';
export const CARD_EDITOR_MAX_CHARS=256*1024;
import {TP_SOURCE_LIMIT} from './anki-tp-limits.js?v=114';
export {TP_SOURCE_LIMIT};
// Compatibility alias: both paths enforce exactly the same limit.
export const TP_BLOCK_SOURCE_LIMIT=TP_SOURCE_LIMIT;
const IMAGE_DIRECTIVE=/img\s*(?:\(|'long-start')/i;
const forbidden=new Set(['__proto__','constructor','prototype']);
function assertRecord(value, allowed, label){
 if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw Error(label+' must be an object.');
 for(const key of Object.keys(value))if(forbidden.has(key)||!allowed.has(key))throw Error(label+': unsupported property '+key.slice(0,100)+'.');
}
function assertSource(value,limit){
 if(typeof value!=='string')throw Error('Sitelen/numeric source must be text.');
 if(value.length>limit)throw Error('Sitelen/numeric source exceeds '+limit+' characters.');
 if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value))throw Error('Sitelen/numeric source contains unsupported control characters.');
 if(IMAGE_DIRECTIVE.test(value))throw Error('Image-loading instructions (img) are not supported in Anki note sources.');
 return value;
}
export function assertRenderSource(value){return assertSource(value,TP_SOURCE_LIMIT);}
export function assertTpBlockSource(value){return assertSource(value,TP_BLOCK_SOURCE_LIMIT);}
function assertBoolean(value,label){if(typeof value!=='boolean')throw Error(label+' must be true or false.');}
export const TP_DEFAULTS=Object.freeze({fontKey:'nasinNanpa',literalFont:'system-ui',fontPx:64,scale:2,foreground:'#000000',background:true,backgroundColor:'#ffffff',halo:false,haloColor:'#ffffff',haloWidth:0,align:'left',spacing:'default',abbreviated:true,spacers:true,nanpa:true,relaxed:true,parseHeads:false,unknownHighlight:true,nnp:false,teTo:false,silenceTeTo:false,soundUnknown:false,breakStops:false,hex:true,binary:true,audioSpeed:1,audioPace:'normal'});
export function validateTpSettings(v){
  assertRecord(v,new Set(Object.keys(TP_DEFAULTS)),'Toki Pona rendering options');
  v={...v,audioPace:Object.hasOwn(v,'audioPace')?v.audioPace:'legacy'};
  for(const [k,d] of Object.entries(TP_DEFAULTS)){
    const x=v[k];if(typeof x!==typeof d)throw Error('Invalid render option '+k);
    if(typeof d==='boolean')continue;
    if(typeof d==='number'){
      const limits={fontPx:[24,120],scale:[1,2],haloWidth:[0,999],audioSpeed:[0.5,2]}[k];
      if(!Number.isFinite(x)||x<limits[0]||x>limits[1]||(k!=='audioSpeed'&&!Number.isInteger(x)))throw Error('Invalid render option '+k);
    }else if(/Color$|^foreground$/.test(k)){if(!/^#[a-f0-9]{6}$/i.test(x))throw Error('Invalid color');}
    else if(k==='fontKey'){if(!/^[a-zA-Z0-9_:-]{1,160}$/.test(x))throw Error('Invalid font key');}
    else if(!({literalFont:['Patrick-Head-Font','Arial','Times New Roman','Courier New','system-ui','__active_text_family__','__active_cartouche_family__'],audioPace:['fast','normal','slow','verySlow','legacy'],align:['left','center','right'],spacing:['default','compact','comfortable']}[k]||[]).includes(x))throw Error('Invalid render option '+k);
  }
  return v;
}
export function assertTpGeneration(g){assertRecord(g,new Set(['source','settings']),'Generated attachment');assertRenderSource(g.source);if(!g.source.trim())throw Error('Empty generated media source');validateTpSettings(g.settings);}
export function validateCardEditor(value,layouts){
  assertRecord(value,new Set(['front','back']),'Card editor metadata');const out={};
  for(const side of ['front','back']){const e=value[side];if(e&&Object.hasOwn(e,'blocks')){out[side]=validateBlockMetadata(e,layouts[side],{record:assertRecord,source:assertTpBlockSource,settings:validateTpSettings,generation:assertTpGeneration,bool:assertBoolean});continue;}assertRecord(e,new Set(['source','settings','showLatin','latinIndex','generated']),'Card editor side');assertRenderSource(e.source);assertBoolean(e.showLatin,'Show Latin');const settings=validateTpSettings(e.settings),tokens=layouts[side];
    if(!Number.isInteger(e.latinIndex)||e.latinIndex< -1||e.latinIndex>=tokens.length||e.latinIndex>=0&&tokens[e.latinIndex]?.kind!=='text')throw Error('Invalid Latin text position.');
    if(!Array.isArray(e.generated)||e.generated.length>512)throw Error('Invalid generated attachment metadata.');const indices=new Set(),generated=[];
    for(const g of e.generated){assertRecord(g,new Set(['index','filename','source','settings']),'Generated attachment metadata');assertTpGeneration({source:g.source,settings:g.settings});const t=tokens[g.index];if(!Number.isInteger(g.index)||g.index<0||indices.has(g.index)||!t||!['image','sound'].includes(t.kind)||t.filename!==g.filename)throw Error('Invalid generated attachment position.');indices.add(g.index);generated.push({index:g.index,filename:g.filename,source:g.source,settings:validateTpSettings(g.settings)});}
    out[side]={source:e.source,settings,showLatin:e.showLatin,latinIndex:e.latinIndex,generated};
  }return out;
}
// A portable editor binds ranges to the exact canonical presentation arrays.
// A different range, missing asset, or malformed field must never degrade to
// heuristic reconstruction. Old backups continue to use validateCardEditor.
export function validatePortableCardEditor(value,layouts){
 const canonical={front:validTokens(layouts.front),back:validTokens(layouts.back)};
 if(!value||!['front','back'].every(side=>value[side]?.layoutVersion===2&&Array.isArray(value[side]?.blocks)))throw Error('CardEditor requires layoutVersion 2 on both sides.');
 const result=validateCardEditor(value,canonical);
 for(const side of ['front','back'])for(const b of result[side].blocks)if(b.latinIndex>=0&&canonical[side][b.start+b.latinIndex].format==='markdown')throw Error('CardEditor Latin token must be plain text.');
 if(JSON.stringify(result).length>CARD_EDITOR_MAX_CHARS)throw Error('CardEditor exceeds 256 Ki characters.');
 return result;
}
export function parsePortableCardEditor(raw,layouts){
 if(typeof raw!=='string'||raw.length>CARD_EDITOR_MAX_CHARS)throw Error('CardEditor exceeds 256 Ki characters.');
 let value;try{value=JSON.parse(raw);}catch{throw Error('Invalid CardEditor JSON.');}
 return validatePortableCardEditor(value,layouts);
}
export function ordinaryTpSettings(){return {...TP_DEFAULTS,nanpa:false,hex:false,binary:false,parseHeads:false,nnp:false,spacers:false,abbreviated:false};}
