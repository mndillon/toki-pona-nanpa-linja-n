/* PNG folder -> ordinary editable study deck. No filesystem paths are stored. */
const MAX_BYTES=128*1024*1024, MAX_FILE=5*1024*1024, MAX_CARDS=22000;
const encoder=new TextEncoder();
const collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const pathOf=f=>f.webkitRelativePath||f.name;
export function pngFiles(files){return Array.from(files).filter(f=>/\.png$/i.test(f.name)).sort((a,b)=>collator.compare(pathOf(a),pathOf(b))||(pathOf(a)<pathOf(b)?-1:pathOf(a)>pathOf(b)?1:0));}
export async function prepareImageFolder(name,files,{validateMedia,decodedLimit,cardIdFor,origin,notify=()=>{}}){
 if(typeof name!=='string'||!name.trim()||name.length>240||/[\x00-\x1f\x7f]/.test(name))throw Error('Enter a valid deck name.');
 const all=Array.from(files),images=pngFiles(all),cards=[],assets=[],skipped=[];let decoded=0,byteSize=0;
 if(!images.length)throw Error('No PNG images selected. No deck was created.');
 if(images.length>MAX_CARDS)throw Error('Too many PNG images for one deck.');
 for(let i=0;i<images.length;i++){
  const file=images[i],filename=`image-${String(i+1).padStart(6,'0')}.png`;notify(i+1,images.length);
  let validated;
  try{if(!file.size||file.size>MAX_FILE)throw Error('Empty or oversized image');const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length<8||![137,80,78,71,13,10,26,10].every((v,j)=>bytes[j]===v))throw Error('Invalid PNG signature');validated=await validateMedia(filename,bytes);if(!(validated.blob instanceof Blob)||validated.blob.type!=='image/png'||!validated.blob.size||validated.blob.size>MAX_FILE||!Number.isSafeInteger(validated.decoded)||validated.decoded<0)throw Error('Invalid PNG media');}
  catch(e){skipped.push({name:file.name,reason:e.message||String(e)});continue;}
  const siblingId=JSON.stringify(['note',crypto.randomUUID()]),logicalId=JSON.stringify([siblingId,'general']);
  const alt=file.name.replace(/[\x00-\x1f\x7f]/g,'').slice(0,512),esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const row={id:await cardIdFor(logicalId),siblingId,logicalId,type:'general',label:'General card',moduleId:'',tags:'',provenance:{origin},frontTokens:[{kind:'image',filename,alt}],backTokens:[{kind:'text',text:'Transcription pending'}],front:`<img src="${filename}" alt="${esc(alt)}">`,back:'Transcription pending'};
  decoded+=validated.decoded;byteSize+=validated.blob.size+encoder.encode(JSON.stringify(row)).length;
  if(byteSize>MAX_BYTES||decoded>decodedLimit)throw Error('Folder exceeds the existing deck media budget. No deck was created; select a smaller folder.');
  cards.push(row);assets.push({filename,blob:validated.blob});
 }
 if(!cards.length)throw Error(`No valid PNG images (${skipped.length} rejected). No deck was created.`);
 return {prepared:{name:name.trim(),projectId:crypto.randomUUID(),description:'',attribution:'',cards,assets,byteSize},ignored:all.length-images.length,skipped};
}
