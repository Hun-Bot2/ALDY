import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountRestorer,accountErrorMessage} from '../ui/account-session.mjs';
const profile={login:'fixture',repositories:[]};
test('credential failure stays unknown and retry success clears previous error',async()=>{
 let denied=true;const states=[];
 const auth=createAccountRestorer({nativeAuth:{status:async()=>{if(denied)throw Error('OS credential read unavailable');return {signedIn:true};},githubRepositories:async()=>profile},onChange:s=>states.push(s)});
 const failed=await auth.restore();assert.equal(failed.status,'unavailable');assert.equal(failed.signedIn,null);assert.match(failed.error,/다시 확인/);assert.doesNotMatch(failed.error,/OS credential/);
 denied=false;const success=await auth.restore({interactive:true});assert.equal(success.status,'authenticated');assert.equal(success.error,'');assert.equal(success.profile,profile);assert.equal(states.filter(s=>s.status==='unavailable').length,1);
});
test('concurrent restores share one status read and metadata request',async()=>{
 let reads=0,metadata=0,release;const wait=new Promise(r=>release=r);
 const auth=createAccountRestorer({nativeAuth:{status:async()=>{reads++;await wait;return {signedIn:true};},githubRepositories:async()=>{metadata++;return profile;}}});
 const a=auth.restore(),b=auth.restore();assert.equal(a,b);release();await a;assert.equal(reads,1);assert.equal(metadata,1);
});
test('old failure cannot replace a newer successful login',async()=>{
 let rejectOld,calls=0;const states=[];
 const auth=createAccountRestorer({nativeAuth:{status:()=>++calls===1?new Promise((_,reject)=>rejectOld=reject):Promise.resolve({signedIn:true}),githubRepositories:async()=>profile},onChange:s=>states.push(s)});
 const old=auth.restore();await Promise.resolve();auth.invalidate();await auth.restore();rejectOld(Error('OS credential read unavailable'));await old;
 assert.equal(states.at(-1).status,'authenticated');assert.equal(states.filter(s=>s.status==='unavailable').length,0);
});
test('missing credential is signed out; metadata failure does not mean signed out',async()=>{
 const empty=createAccountRestorer({nativeAuth:{status:async()=>({signedIn:false}),githubRepositories:()=>assert.fail('must not query profile')}});
 assert.equal((await empty.restore()).status,'signed_out');
 const offline=createAccountRestorer({nativeAuth:{status:async()=>({signedIn:true}),githubRepositories:async()=>{throw Error('offline');}}});
 const result=await offline.restore();assert.equal(result.status,'unavailable');assert.equal(result.signedIn,true);assert.match(result.error,/GitHub 계정 정보 불러오기가 실패/);
 assert.match(accountErrorMessage(Error('access_denied')),/GitHub 로그인을 다시 시도/);
});
