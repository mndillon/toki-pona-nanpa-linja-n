/* MIT — portable, verifiable compiled font-pair ZIP format (v1).
 * All files are SHA-256 checked before either font is installed on the site.
 * Digests detect alteration/corruption; they are NOT a publisher signature.
 * Import is strictly local and never imports an editable Font Maker project.
 */
import {makeZipCompressed,readZip} from './zip.js?v=0.3.65-dev.1';

export const FONT_PAIR_PACKAGE_TYPE='sitelen-pona-font-maker-font-pair';
export const FONT_PAIR_PACKAGE_VERSION=1;
const textEncoder=new TextEncoder();
const textDecoder=new TextDecoder('utf-8',{fatal:true});
const MAX_FONT_BYTES=48*1024*1024;
const MAX_MANIFEST_BYTES=256*1024;
const MAX_PACKAGE_FILES=128;

function requireText(v,what,max=256){
  if(typeof v!=='string'||!v.trim()||v.length>max||/[\x00-\x1f\x7f]/.test(v))throw new Error(`Invalid font package: ${what} is missing or invalid.`);
  return v.trim();
}
function safePath(path){
  return typeof path==='string'&&path.length>0&&path.length<=240&&
    !path.includes('\\')&&!path.startsWith('/')&&!/^[A-Za-z]:/.test(path)&&
    !path.split('/').some(part=>!part||part==='.'||part==='..')&&
    !/[\x00-\x1f\x7f]/.test(path);
}
function toBytes(data){return data instanceof Uint8Array?data:textEncoder.encode(String(data));}
function ttf(bytes,what){
  if(!(bytes instanceof Uint8Array)||bytes.byteLength<300||bytes.byteLength>MAX_FONT_BYTES||new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(0)!==0x00010000){
    throw new Error(`Invalid font package: ${what} is not a valid-sized TrueType font file.`);
  }
}
function assertWoff2(bytes,what){
 if(!(bytes instanceof Uint8Array)||bytes.length<48||bytes.length>MAX_FONT_BYTES)throw Error(`Invalid WOFF2: ${what}.`);
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(d.getUint32(0)!==0x774f4632||d.getUint32(4)!==0x00010000||d.getUint32(8)!==bytes.length)throw Error(`Invalid WOFF2: ${what}.`);
}
function assertOtf(bytes,what){
 if(!(bytes instanceof Uint8Array)||bytes.length<1000||bytes.length>MAX_FONT_BYTES||new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(0)!==0x4f54544f)throw Error(`Invalid OTF: ${what}.`);
}
async function digestHex(bytes){
  if(!globalThis.crypto?.subtle?.digest)throw new Error('SHA-256 verification requires a secure browser context (HTTPS or localhost).');
  const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
function fileEntry(path,data){
  if(!safePath(path)||path==='manifest.json')throw new Error(`Invalid font package file name: ${path}.`);
  const bytes=toBytes(data);
  if(bytes.length>MAX_FONT_BYTES)throw new Error(`Font package file too large: ${path}.`);
  return {path,bytes};
}

/** Add the manifest to all files already included by ordinary font export. */
const small=profile=>profile==='compact'||profile==='minimal';
export async function createPortableFontPairZip({project,normal,literal,filename,otherFiles=[],profiles=null,onProgress}){
  if(!project||typeof project!=='object')throw new Error('A saved project is required for portable font export.');
  const id=requireText(project.id,'source project ID');
  const name=requireText(project.name||'Font Maker font','source project name');
  const identity=project.settings?.fontIdentity||{};
  const family=requireText(identity.family||name,'font family');
  const postScriptName=requireText(filename||identity.postScriptName||'FontMaker','font name',200);
  // Only a Minimal package has no Literal font.
  const roles=profiles?.minimal?[['normal','Ligatures']]:[['normal','Ligatures'],['literal','Literal']];
  ttf(normal,'Ligatures');if(roles.length>1)ttf(literal,'Literal');
  let ligaturesPath=`${postScriptName}-Ligatures.ttf`,literalPath=`${postScriptName}-Literal.ttf`;
  let profilePaths,selectedProfile;
  const entries=[];
  if(profiles){
    profilePaths={};
    const keys=Object.keys(profiles);
    if(!keys.length||keys.some(k=>!['compact','extended','minimal'].includes(k)))throw Error('Invalid font export profile selection.');
    selectedProfile=keys.length===1?keys[0]:undefined;
    for(const [key,folder] of [['compact','Compact'],['extended','Extended'],['minimal','Minimal']]){
      const p=profiles[key];if(!Object.hasOwn(profiles,key))continue;if(!p)throw Error(`Missing ${folder} font profile.`);
      profilePaths[key]={};
      for(const [kind,role] of roles){
        const stem=`${folder}/${postScriptName}-${folder}-${role}`;
        ttf(p[kind],`${folder} ${role}`);
        assertWoff2(p[`${kind}Woff2`],`${folder} ${role}`);
        const paths={ttf:stem+'.ttf',woff2:stem+'.woff2'};
        profilePaths[key][role.toLowerCase()]=paths;
        const otf=p[`${kind}Otf`];if(otf){assertOtf(otf,`${folder} ${role}`);paths.otf=stem+'.otf';entries.push(fileEntry(paths.otf,otf));}
        entries.push(fileEntry(paths.ttf,p[kind]),fileEntry(paths.woff2,p[`${kind}Woff2`]));
      }
    }
    const canonical=selectedProfile||'extended';
    if(profiles[canonical].normal!==normal||(profiles[canonical].literal||null)!==(literal||null))throw Error('The canonical TTF pair must match the selected profile.');
    ligaturesPath=profilePaths[canonical].ligatures.ttf;literalPath=profilePaths[canonical].literal?.ttf;
  }else entries.push(fileEntry(ligaturesPath,normal),fileEntry(literalPath,literal));
  if(profiles&&otherFiles.some(([path])=>/\.(?:ttf|woff2|otf|woff)$/i.test(path)))throw Error('Unexpected extra font file in profile package.');
  entries.push(...otherFiles.map(([path,data])=>fileEntry(path,data)));
  if(entries.length>MAX_PACKAGE_FILES)throw new Error('Too many font package files.');
  const seen=new Set();
  for(const entry of entries){if(seen.has(entry.path))throw new Error(`Duplicate font package file: ${entry.path}.`);seen.add(entry.path);}
  const files=[];
  for(const entry of entries)files.push({path:entry.path,size:entry.bytes.length,sha256:await digestHex(entry.bytes)});
  const manifest={
    packageType:FONT_PAIR_PACKAGE_TYPE,
    schemaVersion:FONT_PAIR_PACKAGE_VERSION,
    createdAt:new Date().toISOString(),
    project:{id,name,family,style:String(identity.style||'Regular').slice(0,100),postScriptName},
    fonts:{ligatures:ligaturesPath,...(literalPath?{literal:literalPath}:{})},
    ...(profilePaths?{profiles:profilePaths}:{}),
    ...(selectedProfile?{selectedProfile}:{}),
    // The exported package already carries the original imported licence
    // documents (if any), Fairfax's OFL/notice, and its licence manifest.
    // Paths are cross-checked against the SHA-256-verified file inventory on
    // import; no separate licence picker is necessary for a verified ZIP.
    licensing:{
      schema:'spfm-portable-licensing-v1',
      bundled:true,
      manifestPath:'licence-manifest.json',
      originalLicenceFiles:entries.filter(e=>e.path.startsWith('LICENSES/Original-')).map(e=>e.path),
      fairfaxLicenceFiles:entries.filter(e=>e.path==='LICENSES/Fairfax-SIL-OFL-1.1.txt'||e.path==='LICENSES/Fairfax-Copyright-Notice.txt').map(e=>e.path),
      noticeFiles:entries.filter(e=>e.path==='FONT-INFORMATION.txt').map(e=>e.path),
      originalSourceName:project.sourceFont?.name||null,
    },
    renderer:{parserMode:'sitelen-pona-ascii-extended',renderAdapterId:'identity',
      cartoucheTallyMode:'ucsur',cartoucheVulgarFractions:true,literalCartoucheEncoding:'ascii-quoted',
      mixedCartouches:true,htmlCartoucheReferences:!small(selectedProfile),htmlQuotedLiterals:!small(selectedProfile),textRendering:'geometricPrecision'},
    files,
  };
  return {manifest,blob:await makeZipCompressed([...entries.map(({path,bytes})=>[path,bytes]),['manifest.json',JSON.stringify(manifest,null,2)+'\n']],{onProgress})};
}

/** Parse and fully validate a Font Maker package before returning its fonts. */
export async function readPortableFontPairZip(file){
  if(!file||typeof file.arrayBuffer!=='function')throw new Error('Choose a Font Maker font-pair ZIP file.');
  if(file.size>96*1024*1024)throw new Error('The font-pair ZIP is larger than 96 MiB.');
  const entries=await readZip(new Uint8Array(await file.arrayBuffer()));
  const manifestBytes=entries.get('manifest.json');
  if(!manifestBytes||manifestBytes.length>MAX_MANIFEST_BYTES)throw new Error('Invalid font package: manifest.json is missing or too large.');
  let manifest;
  try{manifest=JSON.parse(textDecoder.decode(manifestBytes));}catch{throw new Error('Invalid font package: manifest.json is not valid UTF-8 JSON.');}
  if(manifest?.packageType!==FONT_PAIR_PACKAGE_TYPE||manifest?.schemaVersion!==FONT_PAIR_PACKAGE_VERSION){
    throw new Error('Unsupported font-pair manifest type or version.');
  }
  if(!manifest.project||typeof manifest.project!=='object'||!manifest.fonts||typeof manifest.fonts!=='object'||!Array.isArray(manifest.files)){
    throw new Error('Invalid font package: required metadata is missing.');
  }
  const project={
    id:requireText(manifest.project.id,'project ID'),
    name:requireText(manifest.project.name,'project name'),
    settings:{fontIdentity:{
      family:requireText(manifest.project.family,'font family'),
      style:requireText(manifest.project.style,'font style',100),
      postScriptName:requireText(manifest.project.postScriptName,'PostScript name',200),
    }},
  };
  const ligaturesPath=requireText(manifest.fonts.ligatures,'Ligatures filename',240);
  const single=manifest.selectedProfile==='minimal'&&manifest.fonts.literal===undefined;
  const literalPath=single?null:requireText(manifest.fonts.literal,'Literal filename',240);
  if(!ligaturesPath.endsWith('-Ligatures.ttf')||!single&&!literalPath.endsWith('-Literal.ttf')||ligaturesPath===literalPath){
    throw new Error('Invalid font package: the Ligatures and Literal filenames are inconsistent.');
  }
  if(manifest.files.length===0||manifest.files.length>MAX_PACKAGE_FILES||entries.size!==manifest.files.length+1){
    throw new Error('Invalid font package: the manifest does not describe every file in the ZIP.');
  }
  const filesByPath=new Map();
  for(const item of manifest.files){
    if(!item||!safePath(item.path)||item.path==='manifest.json'||filesByPath.has(item.path)){
      throw new Error('Invalid font package: duplicate or unsafe manifest file path.');
    }
    if(!Number.isSafeInteger(item.size)||item.size<0||item.size>MAX_FONT_BYTES||!/^[a-f0-9]{64}$/.test(item.sha256)){
      throw new Error(`Invalid font package: bad digest or size for ${item.path}.`);
    }
    const payload=entries.get(item.path);
    if(!payload||payload.length!==item.size)throw new Error(`Invalid font package: missing or incorrectly sized ${item.path}.`);
    if(await digestHex(payload)!==item.sha256)throw new Error(`Font package integrity check failed (SHA-256): ${item.path}.`);
    filesByPath.set(item.path,payload);
  }
  const normal=filesByPath.get(ligaturesPath),literal=single?null:filesByPath.get(literalPath);
  if(!normal||!single&&!literal)throw new Error('Invalid font package: both compiled fonts must be included.');
  ttf(normal,'Ligatures');if(!single)ttf(literal,'Literal');
  if(manifest.selectedProfile!==undefined&&!['compact','extended','minimal'].includes(manifest.selectedProfile))throw Error('Invalid font package profile selection.');
  if(manifest.selectedProfile!==undefined&&manifest.profiles===undefined)throw Error('Missing selected font package profile.');
  if(manifest.profiles!==undefined){
    const selected=manifest.selectedProfile;
    const expected=selected?[selected]:['compact','extended'];
    const declared=Object.keys(manifest.profiles??{});
    if(declared.length!==expected.length||expected.some(key=>!Object.hasOwn(manifest.profiles??{},key)))throw Error('Invalid font package profile file inventory.');
    const used=new Set();
    for(const key of expected)for(const role of single?['ligatures']:['ligatures','literal']){
      const p=manifest.profiles?.[key]?.[role];
      for(const format of ['ttf','woff2',...(p?.otf!==undefined?['otf']:[])]){
        const path=p?.[format];
        if(!safePath(path)||!path.endsWith('.'+format)||used.has(path)||!filesByPath.has(path))throw Error('Invalid font package profile file inventory.');
        used.add(path);
        if(format==='otf')assertOtf(filesByPath.get(path),`${key} ${role}`);else if(format==='ttf')ttf(filesByPath.get(path),`${key} ${role}`);else assertWoff2(filesByPath.get(path),`${key} ${role}`);
      }
    }
    const canonical=selected||'extended';
    if(manifest.profiles[canonical].ligatures.ttf!==ligaturesPath||!single&&manifest.profiles[canonical].literal.ttf!==literalPath)throw Error('Invalid font package: canonical fonts must be the selected TTF pair.');
    if([...filesByPath.keys()].some(path=>/\.(?:ttf|woff2|otf|woff)$/i.test(path)&&!used.has(path)))throw Error('Invalid font package: unexpected additional font file.');
  }
  const parser=manifest.renderer;
  if(!parser||parser.parserMode!=='sitelen-pona-ascii-extended'||parser.renderAdapterId!=='identity'||
    parser.cartoucheTallyMode!=='ucsur'||parser.cartoucheVulgarFractions!==true||parser.literalCartoucheEncoding!=='ascii-quoted'){
    throw new Error('Unsupported font package: renderer settings do not match the Font Maker font-pair format.');
  }
  // Old v1 manifests have no mixed-quote capabilities. Never silently
  // advertise V6 support for an already-compiled legacy pair.
  const capabilities=['mixedCartouches','htmlCartoucheReferences','htmlQuotedLiterals'];
  if(capabilities.some(k=>parser[k]!=null&&typeof parser[k]!=='boolean'))throw new Error('Invalid font package: renderer capabilities must be boolean.');
  if(small(manifest.selectedProfile)&&(parser.htmlCartoucheReferences===true||parser.htmlQuotedLiterals===true))throw Error('Invalid Compact font package: Extended HTML capability declared.');
  const rendererCapabilities=Object.fromEntries(capabilities.map(k=>[k,parser[k]===true]));
  const packageInfo={
    rendererCapabilities,
    profile:manifest.selectedProfile||(manifest.profiles?'extended':'legacy'),
    manifestVersion:FONT_PAIR_PACKAGE_VERSION,
    licenceFiles:[...filesByPath.keys()].filter(p=>p.startsWith('LICENSES/')||p==='licence-manifest.json'||p==='FONT-INFORMATION.txt'),
    exportedAt:typeof manifest.createdAt==='string'?manifest.createdAt.slice(0,40):'',
  };
  // The map is already CRC32- and SHA-256-verified. Keep it available for
  // trusted local project import, without rereading and rehashing a large ZIP.
  return {project,normal,literal,manifest,packageInfo,verifiedFiles:filesByPath};
}

/** Site installation must not mistake a new Compact archive for Extended.
 * Legacy unprofiled pairs remain installable for backward compatibility. */
export function requireSiteFontProfile(packageInfo){
  if(small(packageInfo?.profile))throw Error(`This is a ${packageInfo.profile==='minimal'?'Minimal':'Compact'} font package. Export or import the Extended package to use these fonts across this site.`);
}
