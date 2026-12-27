import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {checkBundle,contributionItems,duePeriods,CONTRIBUTION_LIMITS} from '../core/contribution.mjs';
import {skipEntry,SKIP_DAYS} from '../mastery/pick-skip.mjs';
import {readFileSync} from 'node:fs';
import {bind,contribute,withdraw,summary,forgetAccount,prune} from '../../deploy/solvedac-relay/contributions.mjs';
import {handle,noteFailure,addressKey,clean} from '../../deploy/solvedac-relay/worker.mjs';

const MIGRATIONS=['0001_feedback.sql','0002_feedback_rows.sql'];
// D1's prepare/bind/first/all/run/batch on node:sqlite.
function fakeD1() {
  const db=new DatabaseSync(':memory:');
  for (const file of MIGRATIONS) db.exec(readFileSync(new URL('../../deploy/solvedac-relay/migrations/'+file,import.meta.url),'utf8'));
  const statement=(sql,values=[])=>({sql,values,bind:(...v)=>statement(sql,v),
    run() { const r=db.prepare(sql).run(...values); return {results:[],meta:{changes:Number(r.changes)}}; },
    all() { return /^\s*SELECT/i.test(sql) ? {results:db.prepare(sql).all(...values).map(r=>({...r})),meta:{changes:0}} : this.run(); },
    first() { const r=db.prepare(sql).get(...values); return r ? {...r} : null; }});
  return {db,prepare:sql=>statement(sql),
    async batch(list) { db.exec('BEGIN'); try { const out=list.map(s=>s.all()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } }};
}
const id='0f8fad5b-d9cb-469f-a165-70867728950e',other='7c9e6679-7425-40de-944b-e07fc1f90ae7',secret='s'.repeat(43);
const solved={result:'solved',on:'2026-12-04',after_days:1,help:'self',minutes:12,time_source:'timer',solved_after_days:null};
const missed={result:'not_solved',on:'2026-12-03',after_days:0,help:null,minutes:45,time_source:'timer',solved_after_days:2};
const nothing={result:null,on:null,after_days:null,help:null,minutes:null,time_source:null,solved_after_days:null};
const item=(over={})=>({date:'2026-12-03',problem:'baekjoon:1000',platform:'baekjoon',slot:'new',step:null,rank:0,difficulty:'5',
  level:{mean:5.21,sd:1.3,records:12,start:'self_report'},p_mean:null,engine:'boj-lane-v4',feedback:{verdict:'not_helpful',reason:'too_easy'},skipped:null,outcome:solved,...over});
// What the app sent up to 0.1.7.
const item1=(over={})=>({date:'2026-12-03',problem:'baekjoon:1000',platform:'baekjoon',slot:'new',rank:0,difficulty:'5',p_mean:0.7,engine:'aldy-engine-4',
  feedback:{verdict:'not_helpful',reason:'too_easy'},outcome:{solved_on:'2026-12-04',after_days:1,help:'self',minutes:12,time_source:'timer'},...over});
const LATER=Date.UTC(2027,0,2),keyOf=async who=>'key of '+who;
const bundle=(over={})=>({participant:id,secret,bundle_id:'9b2d3a3e-1c4f-4b8e-9f0a-2b3c4d5e6f70',schema_version:2,period:'2026-12',app_version:'0.1.7',items:[item()],...over});

test('a bundle carries only the listed fields', ()=>{
  assert.equal(checkBundle(bundle()),null);
  assert.equal(checkBundle({...bundle(),handle:'hun_bot'}),'fields');
  assert.equal(checkBundle(bundle({items:[{...item(),memo:'my notes'}]})),'item');
  assert.equal(checkBundle(bundle({items:[item({problem:'codeforces:1A'})]})),'item','platform must match the problem');
  assert.equal(checkBundle(bundle({items:[item({date:'2026-11-30'})]})),'item','items belong to the bundle month');
  assert.equal(checkBundle(bundle({items:[item({feedback:{verdict:'helpful',reason:'too_easy'}})]})),'item','a reason only with not helpful');
  for (const outcome of [missed,nothing]) assert.equal(checkBundle(bundle({items:[item({outcome})]})),null);
  for (const outcome of [{...nothing,help:'self'},{...missed,help:'self'},{...solved,solved_after_days:3},{...missed,after_days:3},{...solved,note:'x'},{...solved,result:'wrong'}])
    assert.equal(checkBundle(bundle({items:[item({outcome})]})),'item',JSON.stringify(outcome));
  for (const level of [{mean:5},{mean:'5',sd:1,records:1,start:'default'},{mean:5,sd:1,records:1,start:'my notes'},{mean:500,sd:1,records:1,start:'default'}])
    assert.equal(checkBundle(bundle({items:[item({level})]})),'item',JSON.stringify(level));
  assert.equal(checkBundle(bundle({items:[item({problem:'codeforces:1A',platform:'codeforces'})]})),'item','the level is the Baekjoon engine\'s');
  assert.equal(checkBundle(bundle({items:[item({step:'same'})]})),'item','only a review has a step');
  assert.equal(checkBundle(bundle({items:[item({slot:'review',step:'same'})]})),null);
  for (const skipped of [{after_days:0,minutes:null},{after_days:SKIP_DAYS,minutes:12}])
    assert.equal(checkBundle(bundle({items:[item({skipped,outcome:nothing})]})),null,JSON.stringify(skipped));
  for (const skipped of [{after_days:SKIP_DAYS+1,minutes:1},{after_days:1},{after_days:1,minutes:1.5},{after_days:1,minutes:1,memo:'too long'},true])
    assert.equal(checkBundle(bundle({items:[item({skipped})]})),'item',JSON.stringify(skipped));
  assert.equal(checkBundle(bundle({items:[item({slot:'review',step:'same',skipped:{after_days:0,minutes:1}})]})),'item','a review cannot be passed over');
  assert.equal(checkBundle(bundle({items:[]})),'items');
  assert.equal(checkBundle(bundle({items:Array(CONTRIBUTION_LIMITS.items+1).fill(item())})),'items');
  assert.equal(checkBundle(bundle({secret:'short'})),'ids');
});

test('the relay keeps one copy per participant and month, and withdrawal deletes all of it', async()=>{
  const d1=fakeD1();
  assert.equal((await contribute(d1,bundle(),{keyOf,now:LATER})).status,401,'an account comes first');
  await bind(d1,{participant:id,secret},{keyOf,who:'github:42'});
  assert.deepEqual((await bind(d1,{participant:id,secret},{keyOf,who:'solvedac:7'})).body,{ok:true,service:'github'},'the first account stays');
  assert.equal((await contribute(d1,bundle(),{keyOf,now:LATER})).status,200);
  assert.equal((await contribute(d1,bundle({items:[item(),item({problem:'baekjoon:1001'})]}),{keyOf,now:LATER})).status,200,'sending a month again replaces it');
  assert.equal((await contribute(d1,bundle({period:'2026-11',items:[item({date:'2026-11-20'})]}),{keyOf,now:LATER})).status,200);
  assert.deepEqual(await summary(d1),{baekjoon:{results:3,participants:1,not_solved:0,timed:3},participants:1,accounts:1,
    periods:[{period:'2026-11',bundles:1,items:1},{period:'2026-12',bundles:1,items:2}]});
  assert.equal((await contribute(d1,bundle({secret:'t'.repeat(43)}),{keyOf,now:LATER})).status,403,'another secret cannot write to this id');
  assert.equal((await withdraw(d1,{participant:id,secret:'t'.repeat(43)})).status,403,'nor delete it');
  assert.deepEqual((await withdraw(d1,{participant:id,secret})).body,{ok:true,deleted:2});
  assert.deepEqual(await summary(d1),{baekjoon:{results:0,participants:0,not_solved:0,timed:0},participants:0,accounts:0,periods:[]});
  assert.deepEqual((await withdraw(d1,{participant:other,secret})).body,{ok:true,deleted:0});
  const stored=d1.db.prepare('SELECT * FROM bundle').all();
  assert.equal(stored.length,0);
});

test('an app from before version 2 can still send, and its rows are never read as a miss', async()=>{
  assert.equal(checkBundle(bundle({schema_version:1,items:[item1()]})),null);
  assert.equal(checkBundle(bundle({schema_version:1,items:[item()]})),'item','a version keeps to its own fields');
  assert.equal(checkBundle(bundle({items:[item1()]})),'item');
  assert.equal(checkBundle(bundle({schema_version:3})),'version');
  const d1=fakeD1();await bind(d1,{participant:id,secret},{keyOf,who:'github:42'});await bind(d1,{participant:other,secret},{keyOf,who:'github:43'});
  const open=item1({problem:'baekjoon:1002',outcome:{solved_on:null,after_days:null,help:null,minutes:null,time_source:null}});
  assert.equal((await contribute(d1,bundle({schema_version:1,items:[item1(),open]}),{keyOf,now:LATER})).status,200);
  assert.equal((await contribute(d1,bundle({participant:other,items:[item(),item({problem:'baekjoon:1001',outcome:missed}),item({problem:'baekjoon:1003',outcome:nothing}),
    item({problem:'baekjoon:1004',outcome:{...solved,help:'unknown'}}),item({problem:'baekjoon:1005',slot:'review',step:'similar'}),
    item({problem:'baekjoon:1006',skipped:{after_days:0,minutes:3},outcome:nothing}),item({problem:'baekjoon:1007',skipped:{after_days:0,minutes:null}})]}),{keyOf,now:LATER})).status,200);
  const rows=sql=>d1.db.prepare(sql).all().map(r=>Object.values(r));
  assert.deepEqual(rows('SELECT problem,result,result_on FROM feedback_row WHERE schema_version=1 ORDER BY problem'),[['baekjoon:1000','solved','2026-12-04'],['baekjoon:1002',null,null]]);
  assert.deepEqual(rows('SELECT problem,skipped_after_days,skipped_minutes,result FROM feedback_row WHERE skipped_after_days IS NOT NULL ORDER BY problem'),
    [['baekjoon:1006',0,3,null],['baekjoon:1007',0,null,'solved']],'a skip is its own column, never a result');
  assert.deepEqual(rows('SELECT problem,skipped_after_days FROM baekjoon_result WHERE skipped_after_days IS NOT NULL'),[['baekjoon:1007',0]]);
  assert.deepEqual(rows('SELECT problem,problem_level,level,level_sd,level_records,level_start,result,alone,minutes,solved_after_days FROM baekjoon_result ORDER BY problem'),[
    ['baekjoon:1000',5,5.21,1.3,12,'self_report','solved',1,12,null],['baekjoon:1001',5,5.21,1.3,12,'self_report','not_solved',0,45,2],
    ['baekjoon:1004',5,5.21,1.3,12,'self_report','solved',null,12,null],['baekjoon:1007',5,5.21,1.3,12,'self_report','solved',1,12,null]],
    'reviews, open and only skipped problems and version 1 stay out; an unmarked solve is unknown');
  assert.deepEqual((await summary(d1)).baekjoon,{results:4,participants:1,not_solved:1,timed:4});
  await withdraw(d1,{participant:other,secret});
  assert.deepEqual(rows('SELECT COUNT(*) FROM feedback_row WHERE schema_version=2'),[[0]],'withdrawal empties the views too');
});

test('the relay stops taking bundles for the day at the cap', async()=>{
  const d1=fakeD1(),day=Math.floor(LATER/864e5);
  for (const participant of [id,other]) await bind(d1,{participant,secret},{keyOf,who:'github:42'});
  await contribute(d1,bundle(),{keyOf,now:LATER});
  d1.db.prepare('UPDATE received SET bundles=? WHERE day=?').run(CONTRIBUTION_LIMITS.bundlesPerDay,day);
  assert.equal((await contribute(d1,bundle({participant:other}),{keyOf,now:LATER})).status,429);
});

test('the daily cleaning keeps the promised periods without anyone sending', async()=>{
  const d1=fakeD1(),day=864e5;
  for (const participant of [id,other]) await bind(d1,{participant,secret},{keyOf,who:'github:42',now:LATER});
  await contribute(d1,bundle(),{keyOf,now:LATER});
  const count=table=>d1.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  await prune(d1,LATER+day);assert.deepEqual(['bundle','participant','sender'].map(count),[1,2,0],'the daily count goes the next day');
  await prune(d1,LATER+32*day);assert.deepEqual(['bundle','participant','received'].map(count),[1,1,0],'an account that sent nothing goes after a month');
  await prune(d1,LATER+731*day);assert.deepEqual(['bundle','participant'].map(count),[0,0],'after two years the account number goes with the rows');
  const asked=[],said=[],ledger={idFromName:n=>n,get:()=>({fetch:async(u,i)=>{asked.push(JSON.parse(i.body).action);return Response.json({status:'ok'});}})};
  await clean({FEEDBACK:{prepare() { throw new Error('down'); }},LEDGER:ledger},{log:line=>said.push(line)});
  assert.deepEqual([asked,said],[['prune'],['{"event":"cleaning_failed","part":"feedback"}']]);
});

test('switching feedback off and on again is limited per account and day, and leaves no rows behind', async()=>{
  const d1=fakeD1(),who='github:42',on=(now=LATER)=>bind(d1,{participant:id,secret},{who,keyOf,now}),off=()=>withdraw(d1,{participant:id,secret});
  for (let i=0;i<CONTRIBUTION_LIMITS.bindsPerDay;i++) { assert.equal((await on()).status,200);assert.equal((await off()).status,200); }
  assert.equal((await on()).body.error.code,'ACCOUNT_FULL');
  assert.equal(d1.db.prepare('SELECT COUNT(*) AS n FROM participant').get().n,0);
  assert.equal(d1.db.prepare('SELECT COUNT(*) AS n FROM sender').get().n,1);
  assert.equal((await on(LATER+864e5)).status,200,'the next day it works again');
});

test('a bundle that arrives while its participant withdraws leaves nothing', async()=>{
  const d1=fakeD1();await bind(d1,{participant:id,secret},{keyOf,who:'github:42'});
  const racing={...d1,batch:async list=>{ await withdraw(d1,{participant:id,secret});return d1.batch(list); }};
  assert.equal((await contribute(racing,bundle(),{keyOf,now:LATER})).status,401);
  assert.equal(d1.db.prepare('SELECT COUNT(*) AS n FROM bundle').get().n,0);
});

test('one IPv6 network counts as one address, and a body past the limit is not read to its end', async()=>{
  const key=ip=>addressKey(new Request('https://relay.example/',{headers:{'cf-connecting-ip':ip}}));
  assert.equal(key('203.0.113.7'),'203.0.113.7');
  assert.equal(key('2001:db8:0:1::5'),key('2001:0db8:0000:0001:aaaa:bbbb:cccc:dddd'));
  assert.notEqual(key('2001:db8:0:1::5'),key('2001:db8:0:2::5'));
  let pulled=0;
  const endless=new ReadableStream({pull(c) { pulled++;c.enqueue(new Uint8Array(65536).fill(97)); }});
  const r=await handle(new Request('https://relay.example/contribute',{method:'POST',body:endless,duplex:'half'}),
    {FEEDBACK:fakeD1(),FEEDBACK_LIMITER:{limit:async()=>({success:true})},FEEDBACK_KEY:'k'.repeat(40)});
  assert.equal(r.status,413);assert.ok(pulled<12,`${pulled} parts read`);
});

test('a month is taken only once it is over, and the owner can delete by account', async()=>{
  const d1=fakeD1(),dec31=Date.UTC(2026,11,31,14,0),jan1kst=Date.UTC(2026,11,31,15,30);
  await bind(d1,{participant:id,secret},{keyOf,who:'github:42'});await bind(d1,{participant:other,secret},{keyOf,who:'solvedac:42'});
  assert.equal((await contribute(d1,bundle(),{keyOf,now:dec31})).body.error.message,'month not over');
  assert.equal((await contribute(d1,bundle(),{keyOf,now:jan1kst})).status,200,'00:30 on 1 January in Seoul');
  assert.equal((await contribute(d1,bundle({participant:other}),{keyOf,now:jan1kst})).status,200);
  assert.equal((await forgetAccount(d1,'github:x')).status,400);
  assert.deepEqual((await forgetAccount(d1,'github:42')).body,{ok:true,account:'github:42',deleted:1});
  assert.deepEqual(d1.db.prepare('SELECT account FROM participant').all().map(r=>r.account),['solvedac:42'],'the other service\'s 42 stays');
});

test('one account sends at most its daily share, and the count is gone the next day', async()=>{
  const d1=fakeD1(),day=Date.UTC(2027,0,2);
  await bind(d1,{participant:id,secret},{keyOf,who:'github:42'});await bind(d1,{participant:other,secret},{keyOf,who:'solvedac:42'});
  for (let i=0;i<CONTRIBUTION_LIMITS.perAccountDay;i++) assert.equal((await contribute(d1,bundle(),{keyOf,now:day})).status,200);
  assert.equal((await contribute(d1,bundle(),{keyOf,now:day})).body.error.code,'ACCOUNT_FULL');
  assert.equal((await contribute(d1,bundle({participant:other}),{keyOf,now:day})).status,200,'another account still can');
  assert.equal((await contribute(d1,bundle(),{keyOf,now:day+864e5})).status,200);
  await prune(d1,day+864e5);
  assert.equal(d1.db.prepare('SELECT COUNT(*) AS n FROM sender').get().n,1,'only today\'s count is kept');
  assert.deepEqual(d1.db.prepare('SELECT account FROM participant ORDER BY account').all().map(r=>r.account),['github:42','solvedac:42'],
    'the same number on the two services stays two accounts');
});

// solved.ac and GitHub as the relay sees them. `device` is what GitHub answers while the learner types the code.
const services=(calls=[],device={answer:{access_token:'ghu_no_permission_1',scope:'',token_type:'bearer'}})=>async(url,init)=>{
  const auth=new Headers(init?.headers).get('authorization');calls.push([url,auth]);
  if (url==='https://solved.ac/api/v4/me') return auth==='Bearer solved_token_123' ? Response.json({id:7,handle:'someone'}) : new Response('{}',{status:401});
  if (url==='https://github.com/login/device/code') return Response.json({device_code:'d'.repeat(40),user_code:'WDJB-MJHT',expires_in:900,interval:5});
  if (url==='https://github.com/login/oauth/access_token') return Response.json(device.answer);
  if (url==='https://api.github.com/user') return auth==='Bearer ghu_no_permission_1' ? Response.json({id:42,login:'someone'}) : new Response('{}',{status:401});
  throw Error('unexpected '+url);
};
const yes={limit:async()=>({success:true})},no={limit:async()=>({success:false})};
const feedbackEnv=()=>({FEEDBACK:fakeD1(),FEEDBACK_LIMITER:yes,FEEDBACK_KEY:'k'.repeat(40),SOLVED_AC_CLIENT_ID:'c',SOLVED_AC_CLIENT_SECRET:'s',GITHUB_FEEDBACK_CLIENT_ID:'Iv1.x'});
const call=(env,fetcher,route,body,headers={})=>handle(new Request('https://r/contribute'+route,{method:'POST',
  headers:{'content-type':'application/json',...headers},body:typeof body==='string' ? body : JSON.stringify(body)}),env,{fetcher,now:LATER});
const me={participant:id,secret},solvedac={authorization:'Bearer solved_token_123'};
const accounts=env=>env.FEEDBACK.db.prepare('SELECT account FROM participant ORDER BY account').all().map(r=>r.account);

test('an account is checked once; bundles and withdrawal then need only the participant\'s secret', async()=>{
  const calls=[],fetcher=services(calls),env=feedbackEnv();
  assert.equal((await call(env,fetcher,'',bundle())).status,401,'no account yet');
  assert.equal((await call(env,fetcher,'/account',me)).status,401,'no sign-in');
  assert.equal((await call(env,fetcher,'/account',me,{authorization:'Bearer made_up_token_1'})).status,401);
  assert.equal((await call(env,fetcher,'/account',me,solvedac)).status,200);
  assert.deepEqual(accounts(env),['solvedac:7']);
  const before=calls.length;
  assert.equal((await call(env,fetcher,'',bundle())).status,200);
  assert.equal((await call(env,fetcher,'',bundle({secret:'t'.repeat(43)}))).status,403);
  assert.equal((await call(env,fetcher,'/account',{...me,handle:'x'},solvedac)).status,400);
  assert.equal(calls.length,before,'neither a bundle nor a malformed request reaches solved.ac or GitHub');
  assert.ok(/^[0-9a-f]{64}$/.test(env.FEEDBACK.db.prepare('SELECT account FROM sender').get().account),'the day\'s count holds a keyed hash');
  assert.equal((await call(env,fetcher,'/withdraw',me)).status,200,'signed out, still deletes');
  assert.deepEqual(accounts(env),[]);
});

test('a GitHub token never passes: GitHub is asked by the relay through an app without permissions', async()=>{
  const calls=[],device={answer:{error:'authorization_pending'}},fetcher=services(calls,device),env=feedbackEnv();
  // The app's own repository token, sent by mistake or by a changed app, is not forwarded anywhere.
  for (const token of ['gho_repo_scope_token','ghp_personal_token_1','github_pat_11ABCDEFG'])
    assert.equal((await call(env,fetcher,'/account',me,{authorization:'Bearer '+token})).status,401);
  assert.equal(calls.length,0);
  const start=await(await call(env,fetcher,'/github/start',{})).json(),finish=()=>call(env,fetcher,'/github/finish',{...me,device_code:start.device_code});
  assert.equal(start.user_code,'WDJB-MJHT');assert.ok(start.interval>=8);
  assert.equal((await finish()).status,202,'the code is not typed yet');
  for (const answer of [{access_token:'gho_repo_scope_token',scope:'repo'},{access_token:'ghu_no_permission_1',scope:'repo'}]) {
    device.answer=answer;assert.equal((await finish()).status,503,'a token that can do more means the wrong app: not used');
  }
  assert.ok(!calls.some(([url])=>url==='https://api.github.com/user'));
  device.answer={error:'expired_token'};assert.equal((await finish()).status,410);
  device.answer={access_token:'ghu_no_permission_1',scope:''};
  const done=await finish(),text=await done.text();
  assert.equal(done.status,200);assert.ok(!text.includes('ghu_'),'the token is not handed on');
  assert.deepEqual(accounts(env),['github:42']);
  assert.equal((await call({...env,GITHUB_FEEDBACK_CLIENT_ID:undefined},fetcher,'/github/start',{})).status,503);
});

test('feedback and sign-in run apart: neither needs the other to be configured or under its limit', async()=>{
  const fetcher=services(),env=feedbackEnv();
  // No sign-in limits or ledger: sign-in answers 503, feedback still works.
  assert.equal((await handle(new Request('https://r/health'),env)).status,503);
  await call(env,fetcher,'/account',me,solvedac);
  assert.equal((await call(env,fetcher,'',bundle())).status,200);
  // Sign-in flooded: its limiters refuse everything, feedback has its own.
  assert.equal((await call({...env,RATE_LIMITER:no,OAUTH_LIMITER:no,LEDGER:{}},fetcher,'',bundle())).status,200);
  // Feedback unconfigured or flooded: sign-in routes are untouched.
  const signIn={RATE_LIMITER:yes,OAUTH_LIMITER:yes,LEDGER:{}};
  assert.equal((await handle(new Request('https://r/health'),signIn)).status,200);
  assert.equal((await call(signIn,fetcher,'',bundle())).status,503);
  assert.equal((await handle(new Request('https://r/health'),{...env,...signIn,FEEDBACK_LIMITER:no})).status,200);
  assert.equal((await call({...env,FEEDBACK_LIMITER:no},fetcher,'',bundle())).status,429);
  assert.equal((await call({...env,FEEDBACK_KEY:'short'},fetcher,'',bundle())).status,503,'no key, no feedback');
});

test('contribute routes are POST only and refuse oversized bodies', async()=>{
  const fetcher=services(),env=feedbackEnv();
  assert.equal((await handle(new Request('https://r/contribute'),env,{fetcher})).status,405);
  assert.equal((await call(env,fetcher,'','x'.repeat(CONTRIBUTION_LIMITS.bytes+1))).status,413);
  assert.equal((await call(env,fetcher,'/account','x'.repeat(5000))).status,413);
  assert.equal((await call(env,fetcher,'','{not json')).status,400);
  assert.equal((await call(env,fetcher,'/github/finish','null')).status,400);
});

test('the failure log names a route and a code, never a person, a search or an address', async()=>{
  const lines=[],note=(url,status,body)=>noteFailure(new Request(url,{headers:{'cf-connecting-ip':'203.0.113.9',authorization:'Bearer secret_token'}}),
    new Response(JSON.stringify(body),{status}),line=>lines.push(line));
  await note('https://r/api/v4/problems?query=s%40some_handle',429,{error:{code:'ALDY_USER_LIMIT',message:'some_handle'}});
  await note('https://r/api/v4/problems/1000',502,{error:{code:'free text some_handle'}});
  await note('https://r/contribute',200,{ok:true});await note('https://r/wp-login.php',404,{});
  assert.deepEqual(lines.map(l=>JSON.parse(l)),[{event:'failure',route:'/api/v4/problems',status:429,code:'ALDY_USER_LIMIT'},
    {event:'failure',route:'/api/v4/problems',status:502,code:null}]);
});

test('items: what each day showed, the answer given, and the solve that followed', ()=>{
  const plans=[
    {date:'2026-12-02',snapshot_id:'journal-a',policy_bundle:'journal-engine-4',prepared_at:'2026-12-02T00:00:00Z',
      forecast_log:{policy:'boj-lane-v4',level:{level:5,mean:5.21,sd:1.3,speed:0.02,source:'marked_records',n:12,start:{level:6,source:'self_report',sd:2.7}},compare:{policy:'boj-lane-v3'}},
      slots:[{problem_key:'baekjoon:1000',kind:'practice',difficulty:5},{problem_key:'codeforces:1A',kind:'review',review_step:'same',difficulty:800,prediction:{p_mean:0.81234}},
        {problem_key:'baekjoon:1003',kind:'practice',difficulty:7}]},
    {date:'2026-12-02',snapshot_id:'journal-b',policy_bundle:'aldy-engine-4',prepared_at:'2026-12-02T05:00:00Z',slots:[{problem_key:'baekjoon:1000',kind:'practice'}]},
    {date:'2026-11-30',snapshot_id:'journal-old',slots:[{problem_key:'baekjoon:2000',kind:'practice'}]},
    {date:'2026-12-03',snapshot_id:'journal-c',slots:[{problem_key:'secret/path',kind:'practice'}]},
  ];
  const feedback=[{payload:{snapshot_ref:'journal-b',problem_key:'baekjoon:1000',verdict:'helpful',reason:null}}];
  const attempts=[{problem_key:'baekjoon:1000',outcome:'independent',occurred_at:'2026-12-04T03:00:00Z',self_seconds:600,
    study:{completed_on:'2026-12-04',review_needed:true,time_source:'timer'}},
    {problem_key:'codeforces:1A',outcome:'independent',occurred_at:'2026-11-01T03:00:00Z'},
    // A miss the learner recorded, then the solve; a rejected submission of the judge (no study record) is neither.
    {problem_key:'baekjoon:1003',outcome:'independent',occurred_at:'2026-12-05T01:00:00Z',study:{completed_on:'2026-12-05',review_needed:false}},
    {problem_key:'baekjoon:1003',outcome:'failed',occurred_at:'2026-12-05T01:00:00Z',self_minutes:45,study:{record_date:'2026-12-03'}},
    {problem_key:'codeforces:1A',outcome:'failed',occurred_at:'2026-12-03T03:00:00Z'}];
  const items=contributionItems({plans,attempts,feedback,since:'2026-12-01',before:'2027-01-01'}),level={mean:5.21,sd:1.3,records:12,start:'self_report'};
  assert.deepEqual(items,[
    {date:'2026-12-02',problem:'baekjoon:1000',platform:'baekjoon',slot:'new',rank:0,step:null,difficulty:'5',level,p_mean:null,engine:'boj-lane-v4',
      feedback:{verdict:'helpful',reason:null},skipped:null,outcome:{result:'solved',on:'2026-12-04',after_days:2,help:'helped',minutes:10,time_source:'timer',solved_after_days:null}},
    {date:'2026-12-02',problem:'codeforces:1A',platform:'codeforces',slot:'review',rank:1,step:'same',difficulty:'800',level:null,p_mean:0.812,engine:'journal-engine-4',
      feedback:null,skipped:null,outcome:nothing},
    {date:'2026-12-02',problem:'baekjoon:1003',platform:'baekjoon',slot:'new',rank:2,step:null,difficulty:'7',level,p_mean:null,engine:'boj-lane-v4',
      feedback:null,skipped:null,outcome:{result:'not_solved',on:'2026-12-03',after_days:1,help:null,minutes:45,time_source:null,solved_after_days:3}},
  ]);
  assert.equal(checkBundle(bundle({items})),null,'what the app builds is what the relay accepts');
});

test('a skip goes with the recommendation it answered, beside the result and never as one', ()=>{
  const slot=(key,kind='practice')=>({problem_key:key,kind,difficulty:5}),plan=(date,...slots)=>({date,snapshot_id:'journal-'+date,slots});
  const plans=[plan('2026-12-01',slot('baekjoon:1'),slot('baekjoon:2')),plan('2026-12-03',slot('baekjoon:1'),slot('baekjoon:3','review'),slot('baekjoon:4')),plan('2026-12-20',slot('baekjoon:2'))];
  const attempts=[{problem_key:'baekjoon:1',outcome:'independent',occurred_at:'2026-12-09T03:00:00Z',study:{completed_on:'2026-12-09',review_needed:false}},
    {problem_key:'baekjoon:4',outcome:'independent',occurred_at:'2026-12-04T03:00:00Z',study:{completed_on:'2026-12-04',review_needed:false}}];
  const skipped=[{problem_key:'baekjoon:1',date:'2026-12-04',minutes:7},{problem_key:'baekjoon:2',date:'2026-12-20',minutes:null},
    {problem_key:'baekjoon:3',date:'2026-12-03',minutes:1},{problem_key:'baekjoon:4',date:'2026-12-05',minutes:2000}];
  const items=contributionItems({plans,attempts,feedback:[],skipped,since:'2026-12-01',before:'2027-01-01'});
  assert.deepEqual(items.map(i=>[i.date.slice(8),i.problem,i.skipped,i.outcome.result]),[
    ['01','baekjoon:1',{after_days:3,minutes:7},'solved'],['01','baekjoon:2',null,null],['03','baekjoon:1',{after_days:1,minutes:7},'solved'],
    ['03','baekjoon:3',null,null],['03','baekjoon:4',null,'solved'],['20','baekjoon:2',{after_days:0,minutes:null},null]],
    'not a recommendation of 19 days before, not a review, not one already recorded');
  assert.equal(checkBundle(bundle({items})),null);
});

test('a month is offered once it is over, from the month consent was given, until it is sent', ()=>{
  assert.deepEqual(duePeriods({consentDate:'2026-12-17',today:'2026-12-31',sent:[]}),[]);
  assert.deepEqual(duePeriods({consentDate:'2026-12-17',today:'2027-02-01',sent:[{period:'2026-12'}]}),['2027-01']);
  assert.deepEqual(duePeriods({consentDate:'2026-11-05',today:'2027-01-02',sent:[]}),['2026-11','2026-12']);
});

test('the app sends a finished month only after consent and a press, without the rows taken out, and withdrawal deletes it', async t=>{
  const {createDatabase}=await import('../runtime/database.mjs');
  const {appendLedger}=await import('../mastery/side-ledger.mjs');
  const {saveSnapshot}=await import('../mastery/ledger.mjs');
  const {consentEntry,feedbackEntry}=await import('../mastery/recommendation-feedback.mjs');
  const {createContributionService}=await import('../local-contribution.mjs');
  const db=createDatabase();t.after(()=>db.close());
  const env=feedbackEnv(),d1=env.FEEDBACK,device={answer:{error:'authorization_pending'}},upstream=services([],device);
  const calls=[],fetcher=(url,init)=>{calls.push(url.replace('https://relay.example',''));return handle(new Request(url,init),env,{fetcher:upstream,now:LATER});};
  let clock='2026-12-10T03:00:00Z';
  const service=createContributionService({db,learnerId:'owner',relayUrl:'https://relay.example',fetcher,now:()=>new Date(clock)});
  const slots=[{problem_key:'baekjoon:1000',kind:'practice'},{problem_key:'baekjoon:1001',kind:'practice'}];
  await saveSnapshot(db,'owner','journal-x','2026-12-11',{date:'2026-12-11',policy_bundle:'aldy-engine-4',slots});
  assert.deepEqual((await service.preview()).due,[],'nothing before consent');
  await appendLedger(db,'owner',{recommendation_feedback:[consentEntry({learnerId:'owner',consent:'granted',id:'rfc-1',at:clock})]});
  await appendLedger(db,'owner',{recommendation_feedback:[feedbackEntry([{payload:{kind:'consent',consent:'granted',notice_version:3},entry_id:'rfc-1',recorded_at:clock}],
    {learnerId:'owner',id:'rf-1',at:clock,input:{snapshot_ref:'journal-x',problem_key:'baekjoon:1000',slot_kind:'slot',verdict:'helpful',reason:null,policy_version:null}})]});
  await appendLedger(db,'owner',{practice_feedback:[skipEntry({learnerId:'owner',pick:{problem_key:'baekjoon:1000',snapshot_ref:'journal-x'},minutes:4,id:'skip-1',at:'2026-12-12T03:00:00Z'})]});
  assert.deepEqual((await service.preview()).due,[],'December is offered once it is over');
  clock='2027-01-02T03:00:00Z';
  const view=await service.preview();
  assert.equal(view.due.length,1);assert.equal(view.due[0].period,'2026-12');
  assert.deepEqual(view.due[0].items.map(i=>[i.problem,i.feedback?.verdict ?? null]),[['baekjoon:1000','helpful'],['baekjoon:1001',null]]);
  assert.deepEqual(view.due[0].items.map(i=>i.skipped),[{after_days:1,minutes:4},null],'the preview shows the skip before it is sent');
  assert.equal(calls.length,0,'the preview stays on this computer');
  const signedOut=await service.send({periods:['2026-12'],exclude:[],appVersion:'0.1.5'});
  assert.equal(signedOut.status,401);assert.equal(signedOut.body.error,'SIGN_IN_REQUIRED');assert.equal(calls.length,0,'nothing leaves without an account');
  assert.equal((await service.githubStart()).body.user_code,'WDJB-MJHT');
  assert.equal((await service.githubCheck()).body.state,'waiting');
  device.answer={access_token:'ghu_no_permission_1',scope:''};
  assert.equal((await service.githubCheck()).body.state,'done');
  calls.length=0;
  const sent=await service.send({periods:['2026-12'],exclude:['2026-12-11|baekjoon:1001'],appVersion:'0.1.5'});
  assert.equal(sent.status,200);assert.deepEqual(sent.body.sent,[{period:'2026-12',items:1}]);
  const stored=JSON.parse(d1.db.prepare('SELECT payload FROM bundle').get().payload);
  assert.deepEqual(stored.map(i=>[i.problem,i.skipped]),[['baekjoon:1000',{after_days:1,minutes:4}]],'the row taken out was not sent');
  assert.deepEqual((await service.preview()).due,[],'a sent month is not offered again');
  const gone=await service.withdraw();
  assert.equal(gone.status,200);assert.equal(gone.body.consent.state,'withdrawn');
  assert.equal(d1.db.prepare('SELECT COUNT(*) AS n FROM bundle').get().n,0,'what was sent is deleted');
  assert.deepEqual(calls,['/contribute','/contribute/withdraw']);
});

for (const notice_version of [1,2]) test(`consent under notice ${notice_version}, before what is sent today, is asked again before anything is offered`, async t=>{
  const {createDatabase}=await import('../runtime/database.mjs');
  const {appendLedger}=await import('../mastery/side-ledger.mjs');
  const {createContributionService}=await import('../local-contribution.mjs');
  const db=createDatabase();t.after(()=>db.close());
  const at='2026-11-01T00:00:00Z';
  await appendLedger(db,'owner',{recommendation_feedback:[{schema_version:1,entry_id:'rfc-old',learner_id:'owner',occurred_at:at,recorded_at:at,source:'manual',supersedes:null,
    payload:{kind:'consent',consent:'granted',notice_version}}]});
  const service=createContributionService({db,learnerId:'owner',relayUrl:'https://relay.example',fetcher:()=>assert.fail('no network'),now:()=>new Date('2027-01-05T00:00:00Z')});
  const view=await service.preview();
  assert.equal(view.current,false);assert.deepEqual(view.due,[]);
  assert.equal((await service.send({periods:['2026-12'],appVersion:'0.1.5'})).status,409);
});

test('a full month of the longest rows fits the size the relay takes', ()=>{
  const longest=item({problem:'baekjoon:'+'x'.repeat(80),slot:'new',skipped:{after_days:SKIP_DAYS,minutes:1440},difficulty:'y'.repeat(64),engine:'z'.repeat(64),p_mean:0.123,
    level:{mean:-9.99,sd:10.12,records:100000,start:'community_correspondence'},feedback:{verdict:'not_helpful',reason:'already_known'},
    outcome:{result:'not_solved',on:'2026-12-31',after_days:400,help:null,minutes:1440,time_source:'submissions',solved_after_days:400}});
  const full=bundle({items:Array(CONTRIBUTION_LIMITS.items).fill(longest),app_version:'v'.repeat(64)});
  assert.equal(checkBundle(full),null);
  assert.ok(JSON.stringify(full).length<=CONTRIBUTION_LIMITS.bytes,JSON.stringify(full).length+' bytes');
});

test('the question comes after a recommended problem is solved, once, and only from those who take part', async t=>{
  const {createDatabase}=await import('../runtime/database.mjs');
  const {appendLedger,listEntries}=await import('../mastery/side-ledger.mjs');
  const {saveSnapshot}=await import('../mastery/ledger.mjs');
  const {consentEntry,feedbackEntry}=await import('../mastery/recommendation-feedback.mjs');
  const {createContributionService}=await import('../local-contribution.mjs');
  const db=createDatabase();t.after(()=>db.close());
  const at='2026-12-12T03:00:00Z',service=createContributionService({db,learnerId:'owner',relayUrl:'https://relay.example',fetcher:()=>assert.fail('no network'),now:()=>new Date(at)});
  await saveSnapshot(db,'owner','journal-x','2026-12-11',{date:'2026-12-11',policy_bundle:'aldy-engine-4',
     slots:[{problem_key:'baekjoon:1000',kind:'review'},{problem_key:'baekjoon:1001',kind:'practice'}]});
  await saveSnapshot(db,'owner','journal-old','2026-10-01',{date:'2026-10-01',slots:[{problem_key:'baekjoon:3000',kind:'practice'}]});
  assert.deepEqual(await service.ask('baekjoon:1000'),{ask:'invite'});
  assert.deepEqual(await service.ask('baekjoon:2000'),{ask:null},'a problem ALDY did not recommend');
  assert.deepEqual(await service.ask('baekjoon:3000'),{ask:null},'recommended too long ago');
  const consent=(state,id)=>appendLedger(db,'owner',{recommendation_feedback:[consentEntry({learnerId:'owner',consent:state,id,at})]});
  await consent('granted','rfc-1');
  const asked=await service.ask('baekjoon:1000');
  assert.deepEqual(asked,{ask:'question',input:{snapshot_ref:'journal-x',problem_key:'baekjoon:1000',slot_kind:'review',policy_version:'aldy-engine-4'}});
  await appendLedger(db,'owner',{recommendation_feedback:[feedbackEntry(await listEntries(db,'recommendation_feedback','owner'),
    {learnerId:'owner',id:'rf-1',at,input:{...asked.input,verdict:'helpful',reason:null}})]});
  assert.deepEqual(await service.ask('baekjoon:1000'),{ask:null},'answered: never again');
  assert.equal((await service.ask('baekjoon:1001')).ask,'question');
  await consent('withdrawn','rfc-2');
  assert.deepEqual(await service.ask('baekjoon:1001'),{ask:null},'stopped: no question and no invitation');
});
