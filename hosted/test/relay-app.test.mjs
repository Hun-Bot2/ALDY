// The app against the real relay code (worker + ledger on node:sqlite) and a made-up solved.ac (docs/product.md R43).
import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {handle} from '../../deploy/solvedac-relay/worker.mjs';
import {UsageLedger} from '../../deploy/solvedac-relay/ledger.mjs';
import {createStartPointService,startPointResponse,MAX_IMPORT_PAGES} from '../local-start-point.mjs';
import {SOLVEDAC_ERRORS,MAX_METADATA_LOOKUPS} from '../solvedac-boj.mjs';
import {desktopResponse} from '../local-desktop.mjs';
import {createDatabase} from './helpers/d1.mjs';
import {tempRoot} from './helpers/temp.mjs';
import {normalizePreferences,timeLimitOf,TIME_LIMIT_TIERS} from '../core/preferences.mjs';
import {TIER_NAMES} from '../public/ui.mjs';
import {ACTION_COST,COST,USER_LIMIT,BLOCK} from '../core/relay-limits.mjs';
import {prefetchPlan} from '../mastery/boj-prefetch.mjs';
import {planBojLaneV4} from '../mastery/boj-lane-v4.mjs';
import {BOJ_STEPS} from '../mastery/boj-lane.mjs';
import {PLACEMENT} from '../mastery/placement.mjs';
import {getPreferences,putPreferences} from '../core/store.mjs';
import {usageText,usageTable,usageNotes,shouldOfferMonth,usageMeter} from '../../desktop/ui/start-point.mjs';

const RELAY='https://relay.example';
function setup({key=null,solved=4,bojCachePath}={}) {
  const db=new DatabaseSync(':memory:'),sql={exec(q,...v){const s=db.prepare(q);const rows=/^\s*SELECT/.test(q)?s.all(...v).map(r=>({...r})):(s.run(...v),[]);return {toArray:()=>rows};}};
  const ledger=new UsageLedger({storage:{sql}}),asked=[],limiter={limit:async()=>({success:true})};
  const env={SOLVED_AC_CLIENT_ID:'aldy-id',SOLVED_AC_CLIENT_SECRET:'aldy-secret',REDIRECT_URIS:'http://localhost:47823/oauth/solvedac/callback',
    RATE_LIMITER:limiter,OAUTH_LIMITER:limiter,LEDGER:{idFromName:n=>n,get:()=>({fetch:(u,i)=>ledger.fetch(new Request(u,i))})}};
  const solvedAc=async(url,init={})=>{
    const u=new URL(url);asked.push({path:u.pathname,q:u.searchParams.get('q'),headers:init.headers});
    if(u.pathname.endsWith('/oauth/token'))return Response.json({access_token:'user-token-1',refresh_token:'rt',expires_in:3600,scope:'profile solves'});
    if(u.pathname.endsWith('/me'))return Response.json({id:7,handle:'me'});
    if(u.pathname.endsWith('/oauth/revoke'))return Response.json({});
    const q=u.searchParams.get('q')??'',page=Number(u.searchParams.get('page')??1),one=/^s@me \*/.test(q);
    const total=one?100:q==='s@me'?solved:20,n=Math.max(0,Math.min(50,total-(page-1)*50));
    return Response.json({count:total,problems:Array.from({length:n},(_,i)=>({problemId:page*1000+i,level:3,titles:[{language:'ko',title:'T'+i}],tags:[]}))});
  };
  let state=null;
  const service=createStartPointService({keyLoader:async()=>key,relayUrl:RELAY,fetcher:(url,init)=>handle(new Request(url,init),env,{fetcher:solvedAc}),
    callback:async({onListening})=>{onListening(47823);await new Promise(r=>setTimeout(r,5));return {code:'c',state};}});
  const app=createDatabase();
  const call=async(path,method='GET',body)=>{
    const request=()=>new Request('http://local'+path,{method,...(body?{body:JSON.stringify(body)}:{})});
    const r=await startPointResponse(request(),{db:app,learnerId:'owner',service})
      ??await desktopResponse(request(),{db:app,learnerId:'owner',loadCatalog:async()=>{throw new Error('none');},solvedacSearch:service.search,...(bojCachePath?{bojCachePath}:{})});
    return [r.status,await r.json()];
  };
  const signIn=async()=>{const [,r]=await call('/api/start-point/signin','POST');state=new URL(r.authorizeUrl).searchParams.get('state');
    // the sign-in finishes in the background: wait for its last answer (what the account has left), not for a fixed time
    for(let i=0;i<200&&!(await service.account()).usage;i++)await new Promise(d=>setTimeout(d,10));return r;};
  return {app,asked,call,signIn,ledger,service};
}

test('before signing in every solved.ac feature says what it needs and sends nothing',async t=>{
  const s=setup();t.after(()=>s.app.close());
  const [,lane]=await s.call('/api/local/boj');assert.deepEqual([lane.configured,lane.needs],[false,'signin']);
  const [,refresh]=await s.call('/api/local/boj/refresh','POST',{});assert.equal(refresh.error,SOLVEDAC_ERRORS.signin);
  for(const path of ['/api/local/boj/search','/api/local/boj/prefetch']){const [,r]=await s.call(path,'POST',{});assert.deepEqual([r.configured,r.needs],[false,'signin']);}
  assert.equal((await s.call('/api/start-point/placement/start','POST'))[1].error,SOLVEDAC_ERRORS.signin);
  const [,v]=await s.call('/api/start-point');assert.deepEqual([v.account.configured,v.account.ready,v.account.mode],[true,false,'aldy']);
  assert.equal(shouldOfferMonth(v,{month:{fetched:null}}),false,'nothing is offered that cannot run');
  assert.equal(s.asked.length,0);
});

test('the timer asks at the time of a company test, then at the time most solvers need; contest learners get the second only',async t=>{
  const s=setup();t.after(()=>s.app.close());
  assert.deepEqual((await s.call('/api/local/boj/check-minutes?id=1000'))[1],{minutes:[40,70]},'a problem of unknown level counts as the own level');
  const prefs=await getPreferences(s.app,'owner');
  await putPreferences(s.app,'owner',{...prefs,learner_profile:{purpose:'contest',answered_at:'2026-12-23T00:00:00Z'}});
  assert.deepEqual((await s.call('/api/local/boj/check-minutes'))[1],{minutes:[70]});assert.equal(s.asked.length,0);
});

test('the learner sets the limit of each tier: that minute alone, 0 asks nothing, an empty tier keeps the times of the app (R53)',async t=>{
  const bojCachePath=join(tempRoot(t,'time-limits-').root,'boj.json');
  writeFileSync(bojCachePath,JSON.stringify({problems:{1:{title:'b',level:5,tags:[]},2:{title:'s',level:6,tags:[]},3:{title:'g',level:13,tags:[]}},searches:{}}));
  const s=setup({bojCachePath});t.after(()=>s.app.close());
  const minutes=async id=>(await s.call('/api/local/boj/check-minutes?id='+id))[1],before=await minutes(3);assert.equal(before.own,undefined);
  const [code,saved]=await s.call('/api/preferences','PUT',{time_limits:{bronze:15,silver:0}});assert.equal(code,200);
  assert.deepEqual(saved.time_limits,{bronze:15,silver:0,gold:null,platinum:null,diamond:null,ruby:null});
  assert.deepEqual([await minutes(1),await minutes(2),await minutes(3)],[{minutes:[15],own:true},{minutes:[],own:true},before]);
  assert.equal((await minutes(404)).own,undefined,'an unknown level has no tier');
  await s.call('/api/preferences','PUT',{time_limits:{bronze:null,gold:75}});
  assert.deepEqual([(await minutes(1)).own,await minutes(3)],[undefined,{minutes:[75],own:true}],'changed at any time');assert.equal(s.asked.length,0);
  assert.deepEqual(TIER_NAMES.map(n=>n.toLowerCase()),TIME_LIMIT_TIERS,'the screen and the store name the same tiers');
  assert.deepEqual([0,1,5,6,30,31,null].map(l=>timeLimitOf({bronze:10,silver:20,ruby:90},l)),[null,10,10,20,90,null,null]);
  assert.ok(!('time_limits' in normalizePreferences({})));
  for(const bad of [null,[],{gold:4},{gold:301},{gold:12.5},{gold:'30'},{gold3:30}])
    assert.throws(()=>normalizePreferences({time_limits:bad}),/time limits/,JSON.stringify(bad));
});

test('signed in without a key: searches go out with the user token, and the app shows what is left',async t=>{
  const s=setup();t.after(()=>s.app.close());
  const begin=await s.signIn();assert.equal(new URL(begin.authorizeUrl).searchParams.get('client_id'),'aldy-id');
  const [,v]=await s.call('/api/start-point');assert.deepEqual([v.account.ready,v.account.handle,v.account.usage.remaining],[true,'me',USER_LIMIT.max]);
  const [code,found]=await s.call('/api/local/boj/search','POST',{query:'a'});assert.equal(code,200,JSON.stringify(found));assert.equal(found.items.length,20);
  const sent=s.asked.at(-1);assert.equal(sent.headers.authorization,'Bearer user-token-1');assert.equal(sent.headers['x-client-secret'],'aldy-secret');
  const [,after]=await s.call('/api/start-point');assert.equal(after.account.usage.remaining,USER_LIMIT.max-COST.search);
  assert.match(usageText(after.account.usage,ACTION_COST),/약 27번/);
  const [,out]=await s.call('/api/start-point/signout','POST');assert.deepEqual([out.account.ready,out.account.usage],[false,null]);
});

test('the app itself never asks with nothing left, so using it normally cannot block the account',async t=>{
  const s=setup();t.after(()=>s.app.close());await s.signIn();
  let last;for(let i=0;i<166+3*BLOCK.refusals;i++)last=await s.call('/api/local/boj/search','POST',{query:'a'});
  assert.equal(last[1].error,SOLVEDAC_ERRORS.used_up);
  const [account]=s.ledger.ledger.list({now:Date.now()}).accounts;
  assert.deepEqual([account.refused_today,account.blocked,account.units_today],[0,false,498]);
  s.ledger.ledger.block({who:'me',days:2,now:Date.now()});
  const [,v]=await s.call('/api/start-point/usage','POST');assert.equal(v.account.usage.blocked,true);assert.match(usageText(v.account.usage,ACTION_COST),/풀려요/);
  assert.equal((await s.call('/api/local/boj/search','POST',{query:'a'}))[1].error,SOLVEDAC_ERRORS.blocked);
});

test('importing past solves costs at most 31 searches, however many there are',async t=>{
  const s=setup({solved:6000});t.after(()=>s.app.close());await s.signIn();const before=s.asked.length;
  const [,r]=await s.call('/api/start-point/import','POST');
  assert.equal(r.past_solves.n,3000);assert.equal(s.asked.length-before,31);
  assert.equal(ACTION_COST.past_solves,(MAX_IMPORT_PAGES+1)*COST.search);
});

const CONCEPTS=[...new Set(BOJ_STEPS.steps.flatMap(s=>s.concepts))];
test('the costs on the screen are the most the code can ask for, and one full account covers a first day',()=>{
  let month=0,refresh=0;
  for(const purpose of [null,'coding_test','contest'])for(let level=1;level<=30;level++){
    // Whatever was solved before: nothing, every concept many times, or some of them.
    for(const everyType of [false,purpose==='coding_test'])for(const solved of [()=>0,()=>9,i=>i%4*3]){
      const conceptCounts=Object.fromEntries(CONCEPTS.map((c,i)=>[c,solved(i)]));
      const searches=prefetchPlan({level,purpose,everyType,conceptCounts}).groups.reduce((n,g)=>n+1+g.bands.filter(b=>b.query!==g.query).length,0);month=Math.max(month,searches);
    }
    const startPoint={past_solves:{n:10,p25:level,median:level,p75:level,max:level}};
    for(const target_date of [undefined,'2027-02-28'])
      refresh=Math.max(refresh,planBojLaneV4({profile:purpose?{purpose,target_date}:null,startPoint,date:'2026-12-23'}).queries.length);
  }
  assert.equal(ACTION_COST.month,month*COST.search);assert.equal(ACTION_COST.refresh,refresh*COST.search);
  assert.equal(ACTION_COST.placement,PLACEMENT.max_items*COST.search);
  const firstDay=ACTION_COST.month+ACTION_COST.past_solves+ACTION_COST.placement+ACTION_COST.refresh+MAX_METADATA_LOOKUPS;
  assert.ok(firstDay<=USER_LIMIT.max,`first day ${firstDay}`);
  assert.ok(USER_LIMIT.daily>=ACTION_COST.refresh+3*ACTION_COST.record+5*ACTION_COST.search_page,'an ordinary day fits the daily amount');
  assert.ok(USER_LIMIT.daily>=COST.search&&/0시/.test(SOLVEDAC_ERRORS.used_up),'after midnight at least one search works, as the message says');
  const limits={user:USER_LIMIT,costs:ACTION_COST,block:BLOCK},times=usage=>usageTable(limits,usage).map(r=>r.times);
  assert.deepEqual(times(null),['약 27번','166번','1번','20번','5번']);
  assert.deepEqual(times({remaining:65}),['약 3번','21번','5일 뒤 가능','2번','1일 뒤 가능']);
  assert.deepEqual(usageTable(limits,{remaining:500},'2027-01-24').map(r=>r.times)[2],'1월 24일부터','a held month shows its day, however many units are left');
  assert.equal(usageTable({...limits,user:{max:5000,daily:0}},{remaining:5000})[2].times,'1번','once in four weeks at most');
  assert.equal(usageNotes(limits).length,3);
});

test('with a saved key the learner can choose ALDY\'s sign-in and go back, and each shows its own limit',async t=>{
  const s=setup({key:{id:'mine',secret:'my-secret'}});t.after(()=>s.app.close());
  const account=async()=>(await s.call('/api/start-point'))[1].account;
  let a=await account();assert.deepEqual([a.mode,a.ready,a.usage],['own_key',true,null]);
  assert.deepEqual(usageMeter(a),{max:600,left:600,used:0,refresh:33,note:'solved.ac 한도 · 1초에 2씩 다시 차요',known:false});
  assert.deepEqual((await s.call('/api/start-point/way','POST',{way:'aldy'}))[1].account.mode,'aldy');
  const begin=await s.signIn();assert.equal(new URL(begin.authorizeUrl).searchParams.get('client_id'),'aldy-id','the sign-in is ALDY\'s, not the key\'s');
  a=await account();assert.deepEqual([a.mode,a.ready,a.handle,a.usage.remaining],['aldy',true,'me',USER_LIMIT.max]);
  await s.call('/api/local/boj/search','POST',{query:'a'});assert.equal(s.asked.at(-1).headers['x-client-id'],'aldy-id');
  await s.call('/api/start-point/way','POST',{way:'own'});a=await account();assert.deepEqual([a.mode,a.way],['own_key','own']);
  await s.call('/api/start-point/way','POST',{way:'aldy'});assert.equal((await account()).handle,'me','the first sign-in is still there');
  assert.equal((await s.call('/api/start-point/way','POST',{way:'other'}))[0],400);
  const broken=await startPointResponse(new Request('http://local/api/start-point/way',{method:'POST',body:'{'}),{db:s.app,learnerId:'owner',service:s.service});
  assert.equal(broken.status,400,'a broken body is a bad request, not a server error');
});

test('the usage bar shows the used share: the relay\'s answer, or solved.ac\'s for an own key, refilled since',()=>{
  const limits={user:USER_LIMIT,costs:ACTION_COST,block:BLOCK,own:{max:600,per_second:2}};
  const aldy=usageMeter({mode:'aldy',limits,usage:{remaining:125,blocked:false}});
  assert.deepEqual([aldy.used,aldy.left,aldy.max,aldy.refresh],[75,125,500,6]);
  assert.equal(usageMeter({mode:'aldy',limits,usage:{remaining:0,blocked:true,blocked_until:null}}),null,'a locked account gets a sentence instead');
  const own=usageMeter({mode:'own_key',limits,own_usage:{limit:600,remaining:300,at:1_000_000}},1_000_000+60_000);
  assert.deepEqual([own.left,own.used,own.known],[420,30,true],'300 left a minute ago, plus 2 a second');
  assert.equal(usageMeter({mode:'own_key',limits,own_usage:{limit:600,remaining:0,at:0}},10**9).left,600,'never more than the limit');
  assert.deepEqual(usageTable({...limits,user:{max:600,daily:0}},{remaining:10}).map(r=>[r.cost,r.times]).slice(0,2),[['최대 18','잠시 뒤 가능'],['3','3번']]);
});
