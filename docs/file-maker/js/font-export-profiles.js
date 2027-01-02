/* Export-only orchestration. The legacy editor/compiler is not modified.
 * All font operations are supplied by the locally built WASM module. */
import {subsetCompactFont} from './harfbuzz-subset.js?v=0.3.65-dev.1.1';
import {resolveRepertoires,missingCodepoints} from './font-repertoires.js?v=0.3.65-dev.1';
import {withoutProject} from './font-project-table.js?v=0.3.66-live.23';
import {inspectCompiledPair} from './font-quality.js';
import {verifyPortableFontPairFaces} from './portable-font-validity.js';

export async function loadFontRepertoires(){
 const r=await fetch(new URL('../assets/font-repertoires.json',import.meta.url),{cache:'no-cache'});
 if(!r.ok)throw Error('Local font-repertoires.json is missing.');
 return r.json();
}
const scalars=bytes=>Array.from(bytes);
export function selectCompactRepertoire(manifest,normalCmap,literalCmap){
 // The complete mapped UCSUR word/structure inventory and custom slots are
 // mandatory. Include both inputs so an inconsistent pair fails explicitly.
 const required=[...new Set([...normalCmap,...literalCmap])].filter(cp=>cp>=0xf1900&&cp<=0xf19ff);
 required.push(0x300c,0x300d);
 const policy=resolveRepertoires(manifest,{requiredCodepoints:required,donorCodepoints:[...normalCmap,...literalCmap]});
 for(const [role,cmap] of [['Ligatures',normalCmap],['Literal',literalCmap]]){
  const missing=missingCodepoints(policy.compact,cmap);
  if(missing.length)throw Error(`Compact ${role} missing ${missing.map(cp=>'U+'+cp.toString(16).toUpperCase()).join(', ')}. Adjust the repertoire or supply donor artwork.`);
 }
 return policy.compact.codepoints;
}
// The site publication path validates the same required repertoire without
// running a subsetter, a WOFF2 encoder or the archive writer.
export function validateExtendedRepertoire({normal,literal,manifest,codec}){
 if(typeof codec?.font_cmap_codepoints!=='function')throw Error('Rebuild the local WASM compiler to verify the Extended repertoire.');
 return selectCompactRepertoire(manifest,scalars(codec.font_cmap_codepoints(normal)),scalars(codec.font_cmap_codepoints(literal)));
}
const yieldUi=()=>new Promise(resolve=>setTimeout(resolve,0));
function woff2(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<48||String.fromCharCode(...bytes.slice(0,4))!=='wOF2')throw Error('Invalid WOFF2 encoder output.');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(v.getUint32(8)!==bytes.length||v.getUint32(4)!==0x00010000)throw Error('Invalid WOFF2 header or length.');
 return bytes;
}
// Production callers always request one repertoire. The historical `both`
// option is retained for old integration fixtures and archive compatibility.
export async function buildExportProfiles({normal,literal,identity,manifest,codec,profile='both',onProgress=()=>{},inspect=inspectCompiledPair,verifyFaces=verifyPortableFontPairFaces,subset=subsetCompactFont}){
 if(!['compact','extended','both'].includes(profile))throw Error('Unknown font export profile.');
 const compactRequested=profile!=='extended';
 const methods=['font_cmap_codepoints','encode_woff2',...(compactRequested?['prepare_compact_profile','finalize_compact_profile']:[])];
 if(!codec||methods.some(key=>typeof codec[key]!=='function'))throw Error('Rebuild the local WASM compiler to enable font exports.');
 // The Extended repertoire must contain every required Compact character,
 // even when we do not run the subsetter or encode Compact WOFF2 files.
 const required=validateExtendedRepertoire({normal,literal,manifest,codec});
 const codes=Uint32Array.from(required);
 const profiles={};const extended={normal,literal};
 if(compactRequested){
  const compact={};
  for(const kind of ['normal','literal']){
   onProgress(`Building Compact ${kind==='normal'?'Ligatures':'Literal'}…`);await yieldUi();
   try{
    const prepared=codec.prepare_compact_profile(extended[kind],codes,kind);
    const reduced=await subset(prepared,codes,kind);
    compact[kind]=codec.finalize_compact_profile(extended[kind],reduced,codes,kind,JSON.stringify(identity));
   }catch(e){throw Error(`Compact ${kind==='normal'?'Ligatures':'Literal'} subsetting failed: ${e?.message||e}`);}
   const actual=scalars(codec.font_cmap_codepoints(compact[kind]));
   if(actual.length!==required.length||actual.some((cp,i)=>cp!==required[i]))throw Error(`Compact ${kind} cmap differs from the repertoire.`);
  }
  profiles.compact=compact;
 }
 if(profile!=='compact')profiles.extended=extended;
 return packProfiles({profiles,required,manifest,profile,codec,onProgress,inspect,verifyFaces});
}
/* The new font model makes each size directly, so nothing is cut down here:
 * the fonts are checked, loaded by the browser and compressed. */
export async function finishExportProfile({normal,literal,normalOtf,literalOtf,manifest,codec,profile,onProgress=()=>{},inspect=inspectCompiledPair,verifyFaces=verifyPortableFontPairFaces}){
 if(!['compact','extended','minimal'].includes(profile))throw Error('Unknown font export profile.');
 if(!codec||['font_cmap_codepoints','encode_woff2'].some(key=>typeof codec[key]!=='function'))throw Error('Rebuild the local WASM compiler to enable font exports.');
 if(profile!=='minimal')validateExtendedRepertoire({normal,literal,manifest,codec});
 return packProfiles({profiles:{[profile]:profile==='minimal'?{normal}:{normal,literal,...(normalOtf?{normalOtf,literalOtf}:{})}},required:profile!=='extended'?scalars(codec.font_cmap_codepoints(normal)):validateExtendedRepertoire({normal,literal,manifest,codec}),manifest,profile,codec,onProgress,inspect,verifyFaces});
}
async function packProfiles({profiles,required,manifest,profile,codec,onProgress,inspect,verifyFaces}){
 const report={schema:'spfm-font-repertoires-v1',policy:manifest,compactCodepoints:required,selectedProfile:profile,profiles:{}};
 for(const [name,fonts] of Object.entries(profiles)){
  // A package with one font has no Literal; the pair checks then see it twice.
  const quality=inspect(fonts.normal,fonts.literal||fonts.normal),kinds=['normal','literal'].filter(k=>fonts[k]);
  if(!quality.valid)throw Error(`${name} TTF structural validation failed: ${quality.issues.map(i=>i.message).slice(0,4).join('; ')}`);
  onProgress(`Checking ${name} TTF fonts in browser…`);await verifyFaces(fonts.normal,fonts.literal||fonts.normal);
  if(fonts.normalOtf){onProgress(`Checking ${name} OTF fonts in browser…`);await verifyFaces(fonts.normalOtf,fonts.literalOtf||fonts.normalOtf);}
  for(const kind of kinds){
   onProgress(`Encoding ${name} ${kind==='normal'?'Ligatures':'Literal'} WOFF2…`);await yieldUi();
   fonts[`${kind}Woff2`]=woff2(codec.encode_woff2(withoutProject(fonts[kind])));
  }
  onProgress(`Checking ${name} WOFF2 fonts in browser…`);await verifyFaces(fonts.normalWoff2,fonts.literalWoff2||fonts.normalWoff2);
  report.profiles[name]=Object.fromEntries(kinds.map((k,i)=>[k,{...(fonts[`${k}Otf`]?{otfBytes:fonts[`${k}Otf`].length}:{}),ttfBytes:fonts[k].length,woff2Bytes:fonts[`${k}Woff2`].length,glyphCount:quality.fonts?.[i]?.numGlyphs??null}]));
 }
 return {profiles,report};
}
