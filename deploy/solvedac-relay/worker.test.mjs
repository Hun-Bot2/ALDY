import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {handle,tokenForm} from './worker.mjs';
import {createLedger,UsageLedger} from './ledger.mjs';
import {table} from './admin.mjs';
import {USER_LIMIT,APP_LIMIT,BLOCK,KEEP_DAYS,koreaDay,nextRefill} from '../../hosted/core/relay-limits.mjs';

// Durable Object SQLite has `exec(query,...values)` with a cursor; the same queries run here on node:sqlite.
function fakeSql() {
  const db=new DatabaseSync(':memory:'),writes={n:0};
  return {writes,exec(query,...values) {
    const statement=db.prepare(query),reads=/^\s*SELECT/.test(query);
    if (/^\s*(INSERT|UPDATE)/.test(query)) writes.n++;
    const rows=reads ? statement.all(...values).map(r=>({...r})) : (statement.run(...values),[]);
    return {toArray:()=>rows};
  }};
}
function ledgerBinding() {
  const object=new UsageLedger({storage:{sql:fakeSql()}});
  return {object,idFromName:n=>n,get:()=>({fetch:(url,init)=>object.fetch(new Request(url,init))})};
}
const always={limit:async()=>({success:true})};
const env={SOLVED_AC_CLIENT_ID:'cid',SOLVED_AC_CLIENT_SECRET:'secret-value',REDIRECT_URIS:'http://localhost:47823/oauth/solvedac/callback',
  RATE_LIMITER:always,OAUTH_LIMITER:always,LEDGER:ledgerBinding()};
const verifier='a'.repeat(43);
function mock(status=200,body={ok:true},headers={}) {
  const calls=[];
  const fetcher=async(url,init)=>{
    if(url.endsWith('/api/v4/me'))return Response.json({id:7,handle:'hun_bot'});
    calls.push({url,init});return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});};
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

test('only what the app asks for is relayed',async()=>{
  const m=mock(),auth={headers:{authorization:'Bearer abcdefghijkl'}};
  for (const path of ['/api/v4/users/hun_bot','/api/v4/me','/api/v4/tags','/api/v4/me/tag-progress']) assert.equal((await handle(req(path,auth),env,m)).status,404);
  assert.equal(m.calls.length,0);
});

test('upstream 429 passes through with Retry-After; errors never leak the secret', async()=>{
  const limited=await handle(req('/api/v4/problems/1000',{headers:{authorization:'Bearer abcdefghijkl'}}),env,mock(429,{error:'slow down'},{'retry-after':'7'}));
  assert.equal(limited.status,429);
  assert.equal(limited.headers.get('retry-after'),'7');
  const broken=await handle(req('/api/v4/problems/1000',{headers:{authorization:'Bearer abcdefghijkl'}}),env,{fetcher:async()=>{throw new Error('secret-value leaked?');}});
  assert.equal(broken.status,502);
  assert.ok(!(await broken.text()).includes('secret-value'));
  const unconfigured=await handle(req('/oauth/revoke',form({token:'t1'})),{RATE_LIMITER:always,OAUTH_LIMITER:always,LEDGER:env.LEDGER},mock());
  assert.equal(unconfigured.status,502);
});

test('per-address rate limiter blocks before any upstream call', async()=>{
  const m=mock();
  const r=await handle(req('/health'),{...env,RATE_LIMITER:{limit:async()=>({success:false})}},m);
  assert.equal(r.status,429);
  assert.equal(m.calls.length,0);
});

test('the relay does not run without a limiter, and limits one sign-in across addresses', async()=>{
  const m=mock(),get=(limiter,ip)=>handle(req('/api/v4/problems/1000',{headers:{authorization:'Bearer abcdefghijkl','cf-connecting-ip':ip}}),{...env,RATE_LIMITER:limiter},m);
  assert.equal((await get(undefined,'1.1.1.1')).status,503);
  assert.equal(m.calls.length,0);
  const seen=new Map(),limiter={limit:async({key})=>{seen.set(key,(seen.get(key) ?? 0)+1);return {success:seen.get(key)<=2};}};
  const statuses=[];for (const ip of ['1.1.1.1','2.2.2.2','3.3.3.3']) statuses.push((await get(limiter,ip)).status);
  assert.deepEqual(statuses,[200,200,429]);
  assert.equal(m.calls.length,2);
  assert.ok(![...seen.keys()].some(key=>key.includes('abcdefghijkl')),'the token itself is never a key');
});

// --- R43: what one account may use, and blocking ---
const NOW=Date.parse('2026-12-17T03:00:00Z'),DAY=864e5; // noon in Korea
function signedIn(id=7,handle='hun_bot') {
  const sql=fakeSql(),ledger=createLedger(sql);ledger.bind({hash:'h'+id,id,handle,now:NOW});
  // A sign-in lasts an hour, so a later request binds its new token first.
  const spend=(units=3,now=NOW)=>{ledger.bind({hash:'h'+id,id,handle,now});return ledger.spend({hash:'h'+id,units,now});};
  return {sql,ledger,spend};
}

test('an account starts full, pays per request and gets the daily amount at midnight in Korea',()=>{
  const {spend}=signedIn();
  assert.equal(spend(3).usage.remaining,USER_LIMIT.max-3);
  for (let i=0;i<40;i++) spend(3);
  assert.equal(spend(3,nextRefill(NOW)-1).usage.remaining,USER_LIMIT.max-42*3,'nothing before midnight');
  assert.equal(spend(3,nextRefill(NOW)).usage.remaining,USER_LIMIT.max-43*3+USER_LIMIT.daily);
  assert.equal(spend(3,NOW+60*DAY).usage.remaining,USER_LIMIT.max-3,'never above the most');
  assert.equal(koreaDay(Date.parse('2026-12-16T15:00:00Z')),koreaDay(NOW));
});

test('requests after the limit are refused, then block the account for longer each time',()=>{
  const {spend,ledger,sql}=signedIn();let now=NOW;
  const empty=()=>{while(spend(3,now).status==='ok');};
  empty();
  for (let i=2;i<BLOCK.refusals;i++) assert.equal(spend(3,now).status,'limit');
  const blocked=spend(3,now);assert.equal(blocked.status,'blocked');assert.equal(blocked.usage.blocked_until,NOW+DAY);
  const before=sql.writes.n;ledger.spend({hash:'h7',units:3,now});assert.equal(sql.writes.n,before,'a blocked request writes nothing');
  assert.equal(spend(3,NOW+DAY-1).status,'blocked');
  now=NOW+DAY;assert.equal(spend(3,now).status,'ok','the first block ends after a day');
  empty();let r;for (let i=1;i<BLOCK.refusals;i++) r=spend(3,now);
  assert.deepEqual([r.status,r.usage.blocked_until],['blocked',now+7*DAY]);
  now+=7*DAY;empty();for (let i=1;i<BLOCK.refusals;i++) r=spend(3,now);
  assert.deepEqual([r.status,r.usage.blocked_until],['blocked',null],'the third stays until the owner lifts it');
  assert.equal(spend(3,now+400*DAY).status,'blocked');
  assert.equal(ledger.unblock({who:'HUN_BOT'}).status,'ok');
  assert.equal(spend(3,now+400*DAY).status,'ok');
});

test('refusals of one day do not add up with the next day',()=>{
  const {spend}=signedIn();while(spend(3).status==='ok');
  for (let i=3;i<BLOCK.refusals;i++) spend(3);
  let now=nextRefill(NOW);while(spend(3,now).status==='ok');
  assert.equal(spend(3,now).usage.refused_today,2);
});

test('the whole app stops at its own limit, without counting against the user',()=>{
  const {ledger}=signedIn();let id=100,last;
  for (;;) {
    const hash='x'+id;ledger.bind({hash,id,handle:'u'+id,now:NOW});id++;
    for (let i=0;i<166;i++) {last=ledger.spend({hash,units:3,now:NOW});if (last.status!=='ok') break;}
    if (last.status!=='ok') break;
  }
  assert.equal(last.status,'app_limit');assert.equal(last.usage.refused_today,0);
  const {app}=ledger.list({now:NOW});assert.ok(app.units<=APP_LIMIT.units && app.units>APP_LIMIT.units-3);
});

test('the owner sees each account, can block, lift and pause; old records go, a block stays',()=>{
  const {ledger,spend}=signedIn();spend(3);spend(1);
  ledger.bind({hash:'h8',id:8,handle:'other',now:NOW});ledger.spend({hash:'h8',units:3,now:NOW});
  const r=ledger.list({now:NOW});
  assert.deepEqual(r.accounts.map(a=>[a.handle,a.requests_today,a.units_today,a.remaining]),[['hun_bot',2,4,496],['other',1,3,497]]);
  assert.match(table(r),/오늘 앱 전체: 7 \/ 30,000점 \(0%\) · 요청 3 \/ 10,000회 · 사용자 2명/);
  assert.equal(ledger.block({who:'other',now:NOW}).status,'ok');assert.equal(ledger.spend({hash:'h8',units:1,now:NOW}).status,'blocked');
  assert.match(table(ledger.list({now:NOW})),/other.*차단 \(직접 풀 때까지\)/);
  assert.equal(ledger.block({who:'nobody',now:NOW}).status,'not_found');
  assert.equal(ledger.forget({who:'other',now:NOW}).status,'still_blocked');
  ledger.bind({hash:'h5',id:5,handle:'leaving',now:NOW});ledger.spend({hash:'h5',units:3,now:NOW});assert.equal(ledger.forget({who:'leaving',now:NOW}).status,'ok');
  assert.ok(!ledger.list({now:NOW}).accounts.some(a=>a.handle==='leaving'));assert.equal(ledger.usage({hash:'h5',now:NOW}).status,'unknown');
  ledger.pause({paused:true});assert.equal(ledger.spend({hash:'h7',units:1,now:NOW}).status,'paused');ledger.pause({paused:false});
  const later=NOW+(KEEP_DAYS+1)*DAY;ledger.bind({hash:'h9',id:9,handle:'new',now:later});ledger.spend({hash:'h9',units:1,now:later});
  assert.deepEqual(ledger.list({now:later}).accounts.map(a=>a.handle).sort(),['new','other']);
});

test('through the worker: solved.ac names the account once, units are taken before the request, the app sees what is left',async()=>{
  const binding=ledgerBinding(),e={...env,LEDGER:binding},asked=[];
  const fetcher=async url=>{asked.push(new URL(url).pathname);return url.endsWith('/me') ? Response.json({id:7,handle:'hun_bot'}) : Response.json({problems:[]});};
  const get=path=>handle(req(path,{headers:{authorization:'Bearer abcdefghijkl'}}),e,{fetcher});
  const r=await get('/api/v4/problems?q=a');assert.equal(r.status,200);
  assert.equal(JSON.parse(r.headers.get('x-aldy-usage')).remaining,497);
  assert.equal((await (await get('/usage')).json()).handle,'hun_bot');
  assert.equal(JSON.parse((await get('/api/v4/problems/1000')).headers.get('x-aldy-usage')).remaining,496);
  assert.deepEqual(asked,['/api/v4/me','/api/v4/problems','/api/v4/problems/1000']);
  let last;for (let i=0;i<166+BLOCK.refusals;i++) {last=await get('/api/v4/problems?q=a');if (last.status===403) break;}
  assert.equal((await last.json()).error.code,'ALDY_ACCOUNT_BLOCKED');
  const sent=asked.length;await get('/api/v4/problems?q=a');assert.equal(asked.length,sent,'a blocked account never reaches solved.ac');
});

test('a token solved.ac does not know gets nothing; the owner pages need the admin token',async()=>{
  const bad=await handle(req('/api/v4/problems?q=a',{headers:{authorization:'Bearer madeuptoken1'}}),env,{fetcher:async()=>new Response('{}',{status:401})});
  assert.equal(bad.status,401);
  const token='a'.repeat(40),binding=ledgerBinding(),e={...env,LEDGER:binding,ADMIN_TOKEN:token},m=mock();
  const call=(path,init={},t=token)=>handle(req(path,{...init,headers:{authorization:`Bearer ${t}`}}),e,m);
  assert.equal((await handle(req('/admin/accounts'),{...env,LEDGER:binding},m)).status,404,'off without a token');
  assert.equal((await call('/admin/accounts',{},'b'.repeat(40))).status,401);
  binding.object.ledger.bind({hash:'x',id:7,handle:'hun_bot',now:Date.now()});
  assert.equal((await (await call('/admin/accounts')).json()).accounts[0].handle,'hun_bot');
  assert.equal((await call('/admin/block',{method:'POST',body:JSON.stringify({who:'hun_bot',days:3})})).status,200);
  assert.equal((await (await call('/admin/accounts')).json()).accounts[0].blocked,true);
  assert.equal((await call('/admin/block',{method:'POST',body:JSON.stringify({who:'hun_bot',days:-1})})).status,400);
  const config=await (await handle(req('/config'),env,m)).json();assert.equal(config.client_id,'cid');assert.ok(!JSON.stringify(config).includes('secret-value'));
});
