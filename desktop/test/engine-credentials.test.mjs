// The packaged app: the credential channel lives in the bootstrap process and the engine is its supervised child.
// 0.1.1–0.1.3 read the channel inside the engine, where it never existed, so a saved solved.ac key was ignored.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startDesktop} from '../dev.mjs';
import {createSupervisor} from '../backend/supervisor.mjs';

const CHANNEL=Symbol.for('aldy.nativeCredentials');
async function withApp(channel,run){
 const temp=await mkdtemp(join(tmpdir(),'engine-credentials-')),saved={};let app;
 for(const key of ['SOLVED_AC_CLIENT_ID','SOLVED_AC_CLIENT_SECRET','PROGRESSION_VERSION']){saved[key]=process.env[key];delete process.env[key];}
 if(channel)globalThis[CHANNEL]=channel;
 try{
  app=await startDesktop({appData:join(temp,'data'),catalogRoot:join(temp,'none'),companyRoot:join(temp,'none')});
  const cookie=(await fetch(app.launchUrl,{redirect:'manual'})).headers.get('set-cookie').split(';')[0];
  await run(async path=>(await fetch(app.url+path,{headers:{cookie}})).json());
 }finally{
  delete globalThis[CHANNEL];for(const [key,value] of Object.entries(saved))if(value!==undefined)process.env[key]=value;
  await app?.close();await rm(temp,{recursive:true,force:true});
 }
}
test('a solved.ac key saved in the keychain reaches the engine process, and deleting it is seen at once',async()=>{
 const asked=[];let stored=JSON.stringify({id:'authored-id',secret:'authored-secret'});
 await withApp({get:async key=>{asked.push(key);return stored;}},async get=>{
  assert.equal((await get('/api/local/boj')).configured,true);
  assert.equal((await get('/api/start-point')).account.configured,true);
  stored=null;assert.equal((await get('/api/local/boj')).configured,false);
 });
 assert.ok(asked.length>=3);assert.deepEqual([...new Set(asked)],['solvedac']);
});
test('a refused keychain read leaves the app running without a key',async()=>{
 await withApp({get:async()=>{throw Error('denied');}},async get=>assert.equal((await get('/api/local/boj')).configured,false));
});
test('the engine entry point leaves the default policy to startLocal (R36: engine-4)',async()=>{
 const source=await readFile(new URL('../../hosted/local.mjs',import.meta.url),'utf8'),main=source.slice(source.indexOf('if (process.argv[1]'));
 assert.match(source.slice(0,source.indexOf('if (process.argv[1]')),/progressionVersion='engine-4'/);
 assert.doesNotMatch(main,/engine-\d/,'an engine id here overrides the default in the installed app');
});
test('the supervisor answers only the solved.ac key',async()=>{
 const script=`const http=require('node:http');let got={};process.on('message',m=>{got[m.id]=m;});process.send({type:'credential-request',id:1,key:'github'});
 process.send({type:'credential-request',id:2,key:'solvedac'});
 const s=http.createServer((q,r)=>r.end(JSON.stringify(got)));s.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+s.address().port));process.on('SIGTERM',()=>process.exit(0));`;
 const s=createSupervisor({args:['-e',script],origin:'http://127.0.0.1:12345',credentials:{get:async key=>'value-of-'+key}});
 try{const c=await s.start();let got;for(let i=0;i<40;i++){got=await(await fetch(c.url)).json();if(got[1]&&got[2])break;await new Promise(r=>setTimeout(r,25));}
  assert.equal(got[1].error,true);assert.equal(got[1].value,undefined);assert.equal(got[2].value,'value-of-solvedac');
 }finally{await s.stop();}
});
