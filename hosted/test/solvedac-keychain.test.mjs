import test from 'node:test';import assert from 'node:assert/strict';
import {solvedAcFetchFromStores} from '../solvedac-boj.mjs';
const fetcher=async(url,init)=>({ok:true,status:200,headers:new Headers(),json:async()=>({url,id:init.headers['x-client-id'],secret:init.headers['x-client-secret']})});
test('solved.ac client: .env keys first, then the OS keychain entry, else none',async()=>{
 const fromEnv=await solvedAcFetchFromStores({env:{SOLVED_AC_CLIENT_ID:'env-id',SOLVED_AC_CLIENT_SECRET:'env-secret'},readKeychain:async()=>{throw Error('keychain must not be read when .env has keys');},fetcher});
 assert.equal((await fromEnv('/problems/1000')).id,'env-id');
 const fromKeychain=await solvedAcFetchFromStores({env:{},readKeychain:async()=>JSON.stringify({id:'kc-id',secret:'kc-secret'}),fetcher});
 const r=await fromKeychain('/problems/1000');assert.equal(r.id,'kc-id');assert.equal(r.secret,'kc-secret');
 assert.equal(await solvedAcFetchFromStores({env:{},readKeychain:async()=>null,fetcher}),null,'no stored key');
 assert.equal(await solvedAcFetchFromStores({env:{},readKeychain:async()=>'not json',fetcher}),null,'unreadable entry');
 assert.equal(await solvedAcFetchFromStores({env:{},fetcher}),null,'no helper outside the packaged app');
});
