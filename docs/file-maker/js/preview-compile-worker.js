import {initializeGeometry,compileBoth,wasmStatus} from './wasm-bridge.js?v=0.3.64-rc.1-ui.2';
// Use the very same WASM build identity as the export compiler loaded by the
// page. The worker has its own WASM instance; no UI-thread Rust calls here.
let initializedVersion=null;
self.addEventListener('message',async ({data:{id,project,catalogue,version}})=>{
  try{
    if(!/^[a-f0-9]{64}$/.test(version||''))throw new Error('Missing preview compiler build identity; reload the page');
    if(initializedVersion!==version){
      if(!await initializeGeometry({version}))throw new Error(wasmStatus().error);
      initializedVersion=version;
    }
    const result=await compileBoth(project,catalogue);
    // Transfer owned copies: never transfer or detach WASM linear memory.
    const normal=result.normal.slice(),literal=result.literal.slice();
    self.postMessage({id,normal,literal},[normal.buffer,literal.buffer]);
  }catch(error){self.postMessage({id,error:String(error?.message||error)});}
});
