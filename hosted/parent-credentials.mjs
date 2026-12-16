// The packaged app runs this engine as a child of the desktop bootstrap process, which holds the native shell's
// credential channel. A global in that process is not visible here, so the engine asks its parent over Node IPC.
// Only the solved.ac key is requested; it stays in memory and never enters the environment, arguments or disk.
export const CREDENTIAL_CHANNEL=Symbol.for('aldy.nativeCredentials');
export function parentCredentialChannel(proc=process,{timeoutMs=125000}={}){
  if(typeof proc.send!=='function')return null;
  let next=0;const pending=new Map();
  const settle=(id,finish)=>{const waiting=pending.get(id);if(!waiting)return;pending.delete(id);clearTimeout(waiting.timer);finish(waiting);};
  const unavailable=()=>Error('OS credential read unavailable');
  proc.on('message',message=>{
    if(message?.type!=='credential')return;
    settle(message.id,w=>message.error?w.reject(unavailable()):w.resolve(typeof message.value==='string'?message.value:null));
  });
  proc.once('disconnect',()=>{for(const id of [...pending.keys()])settle(id,w=>w.reject(unavailable()));});
  // The listener must not keep the engine alive on its own.
  proc.channel?.unref?.();
  return {get:key=>new Promise((resolve,reject)=>{
    const id=++next,timer=setTimeout(()=>settle(id,w=>w.reject(unavailable())),timeoutMs);timer.unref?.();
    pending.set(id,{resolve,reject,timer});
    proc.send({type:'credential-request',id,key},error=>{if(error)settle(id,w=>w.reject(unavailable()));});
  })};
}
