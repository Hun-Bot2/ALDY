import {createSolvedAcFetch} from '../solvedac-boj.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSolvedAcClient,pkcePair,solvedAcConfig,redirectUri,waitForCallback} from '../solvedac.mjs';

const memoryStore=()=>{const m=new Map();return {m,get:async k=>m.get(k)??null,set:async(k,v)=>{m.set(k,v);},delete:async k=>{m.delete(k);}};};
const reply=(status,body,headers={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
const seq=bytes=>n=>Buffer.alloc(n,bytes);

test('config: relay mode needs no secret; direct mode needs one', ()=>{
  assert.deepEqual(solvedAcConfig({SOLVED_AC_CLIENT_ID:'cid',SOLVED_AC_RELAY_URL:'https://relay.example/'}),{mode:'relay',clientId:'cid',relay:'https://relay.example'});
  assert.equal(solvedAcConfig({SOLVED_AC_CLIENT_ID:'cid',SOLVED_AC_CLIENT_SECRET:'s'}).mode,'direct');
  assert.throws(()=>solvedAcConfig({SOLVED_AC_CLIENT_ID:'cid'}),/SECRET/);
  assert.throws(()=>solvedAcConfig({SOLVED_AC_CLIENT_ID:'cid',SOLVED_AC_RELAY_URL:'http://relay.example'}),/https/);
});

test('PKCE challenge is S256 of the verifier', ()=>{
  const {verifier,challenge}=pkcePair(seq(7));
  assert.match(verifier,/^[A-Za-z0-9_-]{43,128}$/);
  assert.equal(challenge,createHash('sha256').update(verifier).digest('base64url'));
});

test('sign-in builds the authorize URL and exchanges the code through the relay without a secret', async()=>{
  const calls=[],store=memoryStore();
  const fetcher=async(url,init)=>{calls.push({url,init});
    if (url.endsWith('/oauth/token')) return reply(200,{access_token:'A1',token_type:'Bearer',expires_in:3600,refresh_token:'R1',scope:'profile solves offline.access'});
    return reply(200,{handle:'hun_bot'});};
  const c=createSolvedAcClient({config:{mode:'relay',clientId:'cid',relay:'https://relay.example'},store,fetcher,now:()=>0,random:seq(1)});
  const s=c.beginSignIn({port:47823});
  const u=new URL(s.authorizeUrl);
  assert.equal(u.searchParams.get('code_challenge_method'),'S256');
  assert.equal(u.searchParams.get('redirect_uri'),redirectUri(47823));
  assert.equal(u.searchParams.get('scope'),'profile solves offline.access');
  const done=await c.completeSignIn({code:'C',state:s.state,expectedState:s.state,verifier:s.verifier,redirect_uri:s.redirect_uri});
  assert.deepEqual(done,{signedIn:true,handle:'hun_bot',scope:'profile solves offline.access'});
  assert.equal(calls[0].url,'https://relay.example/oauth/token');
  assert.equal(calls[0].init.headers['x-client-secret'],undefined);
  assert.equal(calls[1].url,'https://relay.example/usage');
  assert.equal(calls[1].init.headers.authorization,'Bearer A1');
  await assert.rejects(c.completeSignIn({code:'C',state:'x',expectedState:s.state,verifier:s.verifier,redirect_uri:s.redirect_uri}),/state mismatch/);
});

test('direct mode sends app credentials; expired token refreshes once and stores the rotated refresh token', async()=>{
  const store=memoryStore(); let t=0,refreshes=0;
  await store.set('solvedac',JSON.stringify({access_token:'old',expires_at:30_000,refresh_token:'R1',handle:'h'}));
  const fetcher=async(url,init)=>{
    if (url.endsWith('/oauth/token')) { refreshes++; assert.equal(new URLSearchParams(init.body).get('refresh_token'),'R1');
      await new Promise(r=>setTimeout(r,5)); return reply(200,{access_token:'new',expires_in:3600,refresh_token:'R2'}); }
    assert.equal(init.headers['x-client-secret'],'sec');
    return reply(200,{auth:init.headers.authorization});
  };
  const c=createSolvedAcClient({config:{mode:'direct',clientId:'cid',clientSecret:'sec'},store,fetcher,now:()=>t});
  const [a,b]=await Promise.all([c.get('/api/v4/problems/1000'),c.get('/api/v4/me')]);
  assert.equal(a.auth,'Bearer new'); assert.equal(b.auth,'Bearer new');
  assert.equal(refreshes,1);
  assert.equal(JSON.parse(store.m.get('solvedac')).refresh_token,'R2');
  assert.equal(JSON.parse(store.m.get('solvedac')).handle,'h');
});

test('failed refresh clears the session; 429 surfaces retryAfter; bad paths are refused', async()=>{
  const store=memoryStore();
  await store.set('solvedac-relay',JSON.stringify({access_token:'old',expires_at:0,refresh_token:'R1'}));
  const c=createSolvedAcClient({config:{mode:'relay',clientId:'cid',relay:'https://relay.example'},store,fetcher:async()=>reply(400,{error:'invalid_grant'}),now:()=>1});
  await assert.rejects(c.get('/api/v4/me'),e=>e.code==='SIGN_IN_REQUIRED');
  assert.equal(store.m.has('solvedac-relay'),false);
  await store.set('solvedac-relay',JSON.stringify({access_token:'ok',expires_at:10_000_000,refresh_token:'R'}));
  const limited=createSolvedAcClient({config:{mode:'relay',clientId:'cid',relay:'https://relay.example'},store,fetcher:async()=>reply(429,{},{'retry-after':'9'}),now:()=>1});
  await assert.rejects(limited.get('/api/v4/me'),e=>e.code==='RATE_LIMITED'&&e.retryAfter===9);
  await assert.rejects(limited.get('https://evil.example/x'),/invalid solved.ac path/);
});

test('loopback callback falls through to the next free port and returns code/state', async()=>{
  const {createServer}=await import('node:http');
  const blocker=createServer(); await new Promise(r=>blocker.listen(0,'localhost',r));
  const busy=blocker.address().port;
  const free=await new Promise(r=>{const s=createServer();s.listen(0,'localhost',()=>{const p=s.address().port;s.close(()=>r(p));});});
  const pending=waitForCallback({ports:[busy,free],timeoutMs:5000,onListening:async port=>{
    const res=await fetch(`http://localhost:${port}/oauth/solvedac/callback?code=C1&state=S1`); await res.text();}});
  assert.deepEqual(await pending,{code:'C1',state:'S1',port:free});
  blocker.close();
});

test('a refresh that does not get through keeps the sign-in; the two kinds of sign-in are kept apart', async()=>{
  const store=memoryStore(),old=JSON.stringify({access_token:'old',expires_at:0,refresh_token:'R1',handle:'me'});
  await store.set('solvedac-relay',old);
  const config={mode:'relay',clientId:'cid',relay:'https://relay.example'};
  for (const fetcher of [async()=>{throw new TypeError('fetch failed');},async()=>reply(503,{}),async()=>reply(429,{})]) {
    await assert.rejects(createSolvedAcClient({config,store,fetcher,now:()=>1}).get('/api/v4/problems'),e=>e.code!=='SIGN_IN_REQUIRED');
    assert.equal(store.m.get('solvedac-relay'),old);
  }
  assert.equal((await createSolvedAcClient({config:{mode:'direct',clientId:'c',clientSecret:'s'},store}).status()).signedIn,false);
});

test('a callback with another state neither ends nor takes over the sign-in', async()=>{
  const {createServer}=await import('node:http');
  const free=await new Promise(r=>{const s=createServer();s.listen(0,'localhost',()=>{const p=s.address().port;s.close(()=>r(p));});});
  const pending=waitForCallback({ports:[free],timeoutMs:5000,expectedState:()=>'REAL',onListening:async port=>{
    const call=async q=>(await fetch(`http://localhost:${port}/oauth/solvedac/callback?${q}`)).status;
    assert.equal(await call('code=EVIL&state=OTHER'),400); assert.equal(await call('error=access_denied&state=OTHER'),400); assert.equal(await call('code=EVIL'),400);
    assert.equal(await call('code=C1&state=REAL'),200);}});
  assert.deepEqual(await pending,{code:'C1',state:'REAL',port:free});
});

test('an own key reports what solved.ac says is left of its budget',async()=>{
  const seen=[];
  const get=createSolvedAcFetch({env:{SOLVED_AC_CLIENT_ID:'i',SOLVED_AC_CLIENT_SECRET:'s'},onRate:r=>seen.push(r),
    fetcher:async()=>new Response('{}',{headers:{'x-ratelimit-limit':'600','x-ratelimit-remaining':'597'}})});
  await get('/problems',{q:'a'});
  assert.deepEqual(seen.map(r=>[r.limit,r.remaining]),[[600,597]]);assert.equal(typeof seen[0].at,'number');
  const quiet=[];await createSolvedAcFetch({env:{SOLVED_AC_CLIENT_ID:'i',SOLVED_AC_CLIENT_SECRET:'s'},onRate:r=>quiet.push(r),fetcher:async()=>Response.json({})})('/x');
  assert.equal(quiet.length,0,'no headers, no guess');
  await createSolvedAcFetch({env:{SOLVED_AC_CLIENT_ID:'i',SOLVED_AC_CLIENT_SECRET:'s'},onRate:r=>quiet.push(r),fetcher:async()=>new Response('{}',{headers:{'x-ratelimit-limit':'600'}})})('/x');
  assert.equal(quiet.length,0,'a limit without the remaining count is not read as nothing left');
});
