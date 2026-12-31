// Export-only HarfBuzz WASM adapter. No CDN, server, or editor dependency.
// HarfBuzz C subset API: keep layout closure and every layout feature/script.
const requiredFunctions=['malloc','free','hb_blob_create','hb_blob_destroy','hb_blob_get_data','hb_blob_get_length','hb_face_create','hb_face_destroy','hb_face_reference_blob','hb_subset_input_create_or_fail','hb_subset_input_destroy','hb_subset_input_set','hb_subset_input_unicode_set','hb_set_add','hb_set_clear','hb_set_invert','hb_subset_or_fail'];
const asset=new URL('../wasm/subset/harfbuzz-subset.wasm?v=1.6.4',import.meta.url);
export async function initializeSubsetWasm(bytes){
 const {instance}=await WebAssembly.instantiate(bytes,{});
 const h=instance.exports;
 if(!(h.memory instanceof WebAssembly.Memory)||requiredFunctions.some(n=>typeof h[n]!=='function'))throw Error('Local HarfBuzz subset module has an incompatible API. Rebuild the font maker.');
 if(typeof h._initialize==='function')h._initialize();
 return h;
}
let engine;
async function localEngine(){
 if(!engine)engine=(async()=>{
  const r=await fetch(asset);if(!r.ok)throw Error('Local HarfBuzz subset WASM is missing. Run the build script.');
  return initializeSubsetWasm(await r.arrayBuffer());
 })().catch(e=>{engine=undefined;throw e;});
 return engine;
}
// All operations are synchronous on this instance after initialization. The
// returned bytes are copied before releasing the face and its input memory.
export function subsetWithEngine(h,source,codepoints){
 if(!(source instanceof Uint8Array)||source.length<12||!codepoints.length)throw Error('Invalid font or Compact repertoire.');
 let ptr=0,blob=0,face=0,input=0,out=0,result=0;
 try{
  ptr=h.malloc(source.byteLength);if(!ptr)throw Error('Cannot allocate subset input.');
  new Uint8Array(h.memory.buffer).set(source,ptr);
  blob=h.hb_blob_create(ptr,source.byteLength,2,0,0); // writable; owned by this adapter
  face=h.hb_face_create(blob,0);input=h.hb_subset_input_create_or_fail();
  if(!blob||!face||!input)throw Error('HarfBuzz subset initialization failed.');
  // hb_subset_sets_t: 4=name IDs, 5=name languages, 6=layout features,
  // 7=layout scripts. Invert empty sets to keep all entries. No NO_LAYOUT_CLOSURE.
  for(const kind of [4,5,6,7]){
   const set=h.hb_subset_input_set(input,kind);if(!set)throw Error('HarfBuzz subset set unavailable.');
   h.hb_set_clear(set);h.hb_set_invert(set);
  }
  const unicodes=h.hb_subset_input_unicode_set(input);
  if(!unicodes)throw Error('HarfBuzz Unicode set unavailable.');
  for(const cp of codepoints)h.hb_set_add(unicodes,cp);
  out=h.hb_subset_or_fail(face,input);
  if(!out)throw Error('HarfBuzz could not subset the compiled OpenType font.');
  result=h.hb_face_reference_blob(out);
  if(!result)throw Error('HarfBuzz returned no font data.');
  const size=h.hb_blob_get_length(result),offset=h.hb_blob_get_data(result,0);
  if(size<12||!offset||offset+size>h.memory.buffer.byteLength)throw Error('HarfBuzz returned invalid font data.');
  return new Uint8Array(h.memory.buffer,offset,size).slice();
 }finally{
  if(result)h.hb_blob_destroy(result);
  if(out)h.hb_face_destroy(out);
  if(input)h.hb_subset_input_destroy(input);
  if(face)h.hb_face_destroy(face);
  if(blob)h.hb_blob_destroy(blob);
  if(ptr)h.free(ptr);
 }
}
export async function subsetCompactFont(source,codepoints){return subsetWithEngine(await localEngine(),source,codepoints);}
