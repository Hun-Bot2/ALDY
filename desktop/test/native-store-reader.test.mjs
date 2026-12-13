import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeCredentialChannel} from '../runtime/native-store-reader.mjs';
function channel(answer,options={}){const sent=[];const c=nativeCredentialChannel({write:line=>{sent.push(JSON.parse(line));if(answer)queueMicrotask(()=>c.receive(answer(sent.at(-1))));},...options});return {c,sent};}
test('credential channel asks the native shell over the pipe and validates its answer',async()=>{
 const {c,sent}=channel(request=>({type:'credential',id:request.id,value:'authored-token'}));
 assert.equal(await c.get('github'),'authored-token');
 assert.deepEqual(sent,[{type:'credential-request',id:1,key:'github'}]);
 assert.equal(await channel(r=>({type:'credential',id:r.id,value:null})).c.get('solvedac'),null);
 await assert.rejects(channel(r=>({type:'credential',id:r.id,error:true})).c.get('github'),/unavailable/);
 await assert.rejects(channel(r=>({type:'credential',id:r.id,value:'line\nextra'})).c.get('github'),/invalid/);
 await assert.rejects(channel(r=>({type:'credential',id:r.id,value:'a'.repeat(20000)})).c.get('github'),/invalid/);
 await assert.rejects(channel(()=>null).c.get('other'),/unsupported/);
});
test('credential channel ignores unknown ids, times out, and fails pending reads on close',async()=>{
 const {c}=channel(null,{timeoutMs:20});c.receive({type:'credential',id:99,value:'x'});
 await assert.rejects(c.get('github'),/unavailable/);
 const open=channel(null).c,pending=open.get('github');open.close();await assert.rejects(pending,/unavailable/);
});
