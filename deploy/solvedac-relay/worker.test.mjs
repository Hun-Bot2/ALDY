import test from 'node:test';
import assert from 'node:assert/strict';
import {handle,tokenForm} from './worker.mjs';

const env={SOLVED_AC_CLIENT_ID:'cid',SOLVED_AC_CLIENT_SECRET:'secret-value',REDIRECT_URIS:'http://localhost:47823/oauth/solvedac/callback'};
const verifier='a'.repeat(43);
function mock(status=200,body={ok:true},headers={}) {
  const calls=[];
  const fetcher=async(url,init)=>{calls.push({url,init});return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});};
  return {calls,fetcher};
}
const req=(path,init={})=>new Request(`https://relay.example${path}`,init);
const form=o=>({method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(o).toString()});

test('authorization code exchange adds app credentials and forwards PKCE fields only', async()=>{
  const m=mock(200,{access_token:'t',token_type:'Bearer',expires_in:3600,scope:'profile'});
  const r=await handle(req('/oauth/token',form({grant_type:'authorization_code',code:'c1',redirect_uri:env.REDIRECT_URIS,code_verifier:verifier})),env,m);
  assert.equal(r.status,200);
  assert.equal(m.calls[0].url,'https://solved.ac/api/v4/oauth/token');
  assert.equal(m.calls[0].init.headers['x-client-secret'],'secret-value');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(m.calls[0].init.body)),{grant_type:'authorization_code',code:'c1',redirect_uri:env.REDIRECT_URIS,code_verifier:verifier});
  assert.equal(r.headers.get('cache-control'),'no-store');
});

test('token exchange rejects unknown redirect, extra fields, weak verifier and other grants', ()=>{
  assert.equal(tokenForm({grant_type:'authorization_code',code:'c',redirect_uri:'https://evil.example/cb',code_verifier:verifier},env).error,'invalid_redirect_uri');
  assert.equal(tokenForm({grant_type:'authorization_code',code:'c',redirect_uri:env.REDIRECT_URIS,code_verifier:'short'},env).error,'invalid_request');
  assert.equal(tokenForm({grant_type:'authorization_code',code:'c',redirect_uri:env.REDIRECT_URIS,code_verifier:verifier,client_secret:'x'},env).error,'invalid_request');
  assert.equal(tokenForm({grant_type:'client_credentials'},env).error,'unsupported_grant_type');
  assert.ok(tokenForm({grant_type:'refresh_token',refresh_token:'r1'},env).form);
});

test('relay requires a user token and only allowlisted GET endpoints', async()=>{
  const m=mock(200,{problemId:1000},{'x-ratelimit-remaining':'597','set-cookie':'s=1'});
  const ok=await handle(req('/api/v4/problems/1000',{headers:{authorization:'Bearer abcdefghijkl'}}),env,m);
  assert.equal(ok.status,200);
  assert.equal(ok.headers.get('x-ratelimit-remaining'),'597');
  assert.equal(ok.headers.get('set-cookie'),null);
  assert.equal(m.calls[0].init.headers.authorization,'Bearer abcdefghijkl');
  assert.equal((await handle(req('/api/v4/problems/1000'),env,m)).status,401);
  assert.equal((await handle(req('/api/v4/account/wallet',{headers:{authorization:'Bearer abcdefghijkl'}}),env,m)).status,404);
  assert.equal((await handle(req('/api/v4/account/bookmarks',{method:'POST',headers:{authorization:'Bearer abcdefghijkl'}}),env,m)).status,405);
  assert.equal(m.calls.length,1);
});

test('user activity feed path is relayed with query; handle pattern is enforced', async()=>{
  const m=mock();
  assert.equal((await handle(req('/api/v4/users/hun_bot/activity/feed?limit=50',{headers:{authorization:'Bearer abcdefghijkl'}}),env,m)).status,200);
  assert.equal(m.calls[0].url,'https://solved.ac/api/v4/users/hun_bot/activity/feed?limit=50');
  assert.equal((await handle(req('/api/v4/users/bad.handle',{headers:{authorization:'Bearer abcdefghijkl'}}),env,m)).status,404);
});

test('upstream 429 passes through with Retry-After; errors never leak the secret', async()=>{
  const limited=await handle(req('/api/v4/me',{headers:{authorization:'Bearer abcdefghijkl'}}),env,mock(429,{error:'slow down'},{'retry-after':'7'}));
  assert.equal(limited.status,429);
  assert.equal(limited.headers.get('retry-after'),'7');
  const broken=await handle(req('/api/v4/me',{headers:{authorization:'Bearer abcdefghijkl'}}),env,{fetcher:async()=>{throw new Error('secret-value leaked?');}});
  assert.equal(broken.status,502);
  assert.ok(!(await broken.text()).includes('secret-value'));
  const unconfigured=await handle(req('/oauth/revoke',form({token:'t1'})),{},mock());
  assert.equal(unconfigured.status,502);
});

test('optional per-address rate limiter blocks before any upstream call', async()=>{
  const m=mock();
  const r=await handle(req('/health'),{...env,RATE_LIMITER:{limit:async()=>({success:false})}},m);
  assert.equal(r.status,429);
  assert.equal(m.calls.length,0);
});
