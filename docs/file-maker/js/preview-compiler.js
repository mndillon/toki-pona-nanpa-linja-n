// Only the interactive preview is compiled in a worker. Export and installation
// continue to use the existing bridge in the page. A failed worker is not
// silently replaced by a synchronous UI-thread build.
let worker=null,pending=null,nextId=0;
function failWorker(instance,error){
  if(instance!==worker)return;
  worker=null;instance.terminate();
  const job=pending;pending=null;
  job?.reject(error instanceof Error?error:new Error(String(error)));
}
function getWorker(){
  if(worker)return worker;
  const instance=new Worker(new URL('./preview-compile-worker.js?v=0.3.66-live.14',import.meta.url),{type:'module'});
  worker=instance;
  instance.addEventListener('message',({data})=>{
    if(instance!==worker||!pending||data?.id!==pending.id)return;
    const job=pending;pending=null;
    if(data.error)job.reject(new Error(data.error));
    else if(data.normal instanceof Uint8Array&&data.literal instanceof Uint8Array)job.resolve({normal:data.normal,literal:data.literal});
    else job.reject(new Error('Invalid font preview worker response'));
  });
  instance.addEventListener('error',event=>{event.preventDefault();failWorker(instance,new Error(event.message||'Font preview worker could not start'));});
  instance.addEventListener('messageerror',()=>failWorker(instance,new Error('Font preview worker message could not be decoded')));
  return instance;
}
export function compilePreviewInWorker(project,catalogue,version){
  if(pending)return Promise.reject(new Error('A preview compile is already running'));
  return new Promise((resolve,reject)=>{
    let instance;
    try{
      instance=getWorker();
      const id=++nextId;
      pending={id,resolve,reject};
      // postMessage takes its own isolated structured-clone snapshot. Do not
      // transfer project buffers: the editable project must remain untouched.
      instance.postMessage({id,project,catalogue,version});
    }catch(error){
      if(instance&&worker===instance)failWorker(instance,error);else reject(error);
    }
  });
}
