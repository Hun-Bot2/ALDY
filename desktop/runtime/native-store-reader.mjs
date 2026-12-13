// Credentials come from the native shell over the stdio pipe it owns. The shell reads the OS
// keychain once per app session and answers from memory, so an engine fetch never opens a
// keychain prompt of its own. Secrets never touch disk or the environment.
export const CREDENTIAL_CHANNEL=Symbol.for('aldy.nativeCredentials');
export function nativeCredentialChannel({write,timeoutMs=120000}={}){
 if(typeof write!=='function')throw Error('native credential channel required');
 let next=0;const pending=new Map();
 return {
  // A first read can wait on the macOS approval dialog, hence the long timeout.
  get:key=>{
   if(key!=='github'&&key!=='solvedac')return Promise.reject(Error('unsupported credential key'));
   return new Promise((resolve,reject)=>{
    const id=++next,timer=setTimeout(()=>{pending.delete(id);reject(Error('OS credential read unavailable'));},timeoutMs);timer.unref?.();
    pending.set(id,{resolve,reject,timer});write(JSON.stringify({type:'credential-request',id,key})+'\n');
   });
  },
  receive(message){
   const waiting=pending.get(message?.id);if(!waiting)return;pending.delete(message.id);clearTimeout(waiting.timer);
   const value=message.value;
   if(message.error)waiting.reject(Error('OS credential read unavailable'));
   else if(value===null||value===undefined)waiting.resolve(null);
   else if(typeof value==='string'&&value&&value.length<16384&&!/[\r\n]/.test(value))waiting.resolve(value);
   else waiting.reject(Error('invalid OS credential response'));
  },
  close(){for(const waiting of pending.values()){clearTimeout(waiting.timer);waiting.reject(Error('OS credential read unavailable'));}pending.clear();},
 };
}
