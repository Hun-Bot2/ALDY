// "어려워서 넘길래요" (docs/product.md R54): kept locally, another problem the same day. The level: boj-lane-v4.test.mjs and engine-inputs.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {startLocal} from '../local.mjs';
import {catalogFromData} from '../mastery/catalog.mjs';
import {normalizeEntry} from '../mastery/side-ledger.mjs';
import {skippablePick,skippedPicks,skipEntry} from '../mastery/pick-skip.mjs';
import {bojRecords,passCounts} from '../mastery/boj-plan.mjs';
import {levelReader} from '../mastery/boj-lane-v4.mjs';
import {workspaceEvents,pendingPlans} from '../public/workspace-data.mjs';

const token='0123456789abcdef0123456789abcdef',origin='tauri://localhost';
const problems=Array.from({length:40},(_,i)=>({key:`codeforces:${i+1}A`,platform:'codeforces',title:'P'+(i+1),
  url:`https://codeforces.com/problemset/problem/${i+1}/A`,difficulty_kind:'cf_rating',difficulty_value:800+i*20,concepts:[{id:'greedy',status:'approved'}]}));
const catalog=catalogFromData({problems});
const skipOf=(key,at,minutes=null)=>skipEntry({learnerId:'o',pick:{problem_key:key,snapshot_ref:'journal-a'},minutes,id:'s'+key+at,at});
const ledgerOf=(skipped=[],attempts=[])=>({practice_feedback:skipped,attempts});

test('a skip is a practice_feedback entry; minutes belong to a skip only, and older entries stay valid',()=>{
  const entry=skipOf('codeforces:1A','2026-12-24T03:00:00Z',12);
  assert.deepEqual(normalizeEntry('practice_feedback',entry).payload,
    {snapshot_ref:'journal-a',source_key:null,candidate_key:'codeforces:1A',verdict:'skip',channel:'too_hard',minutes:12});
  const {minutes,...older}=entry.payload;assert.equal(minutes,12);
  assert.doesNotThrow(()=>normalizeEntry('practice_feedback',{...entry,payload:older}));
  for(const bad of [{minutes:-1},{minutes:1.5},{minutes:'12'},{minutes:600000},{verdict:'related'},{other:1}])
    assert.throws(()=>normalizeEntry('practice_feedback',{...entry,payload:{...entry.payload,...bad}}),JSON.stringify(bad));
});

test('a skipped problem is left out for the cooldown, counted in Korean days, and comes back after it',()=>{
  // 16:00 UTC on the 23rd is the 24th in Korea.
  const ledger=ledgerOf([skipOf('codeforces:1A','2026-12-23T16:00:00Z')]);
  const on=(date,days)=>skippedPicks(ledger,date,catalog,days);
  assert.deepEqual([on('2026-12-23'),on('2026-12-24'),on('2027-01-22'),on('2027-01-23')],[[],['codeforces:1A'],['codeforces:1A'],[]]);
  assert.deepEqual(on('2026-12-27',3),[],'the learner\'s own cooldown counts');
  const other={...skipOf('codeforces:2A','2026-12-24T03:00:00Z')};other.payload={...other.payload,channel:'concept'};
  assert.deepEqual(skippedPicks(ledgerOf([other]),'2026-12-24',catalog),[],'a skip of another channel is not this one');
});

test('only a recommendation of the last week that was neither recorded nor skipped can be passed over',()=>{
  const url=problems[0].url,slot={problem_key:'codeforces:1A',url,kind:'practice'},plan=(date,row,extra={})=>({date,snapshot_id:'journal-'+date,slots:[row],...extra});
  const can=(over={})=>skippablePick({url,plans:[plan('2026-12-22',slot)],ledger:ledgerOf(),catalog,date:'2026-12-24',...over});
  assert.deepEqual(can(),{problem_key:'codeforces:1A',snapshot_ref:'journal-2026-12-22'},'a carried-over one too');
  assert.ok(can({url:url+'/?locale=en'}),'the address is compared, not its query');
  assert.equal(can({url:problems[1].url}),null,'nobody recommended it');
  assert.equal(can({url:'not an address'}),null);
  assert.equal(can({date:'2026-12-30'}),null,'older than what is carried over');
  assert.equal(can({plans:[plan('2026-12-22',{...slot,kind:'review'})]}),null,'a review has its own schedule');
  assert.equal(can({ledger:ledgerOf([skipOf('codeforces:1A','2026-12-24T01:00:00Z')])}),null,'once');
  const recorded=on=>ledgerOf([],[{problem_key:'codeforces:1A',occurred_at:on+'T03:00:00Z',study:{completed_on:null,record_date:on}}]);
  assert.equal(can({ledger:recorded('2026-12-23')}),null,'a recorded result stands');
  assert.ok(can({ledger:recorded('2026-12-20')}),'a record from before the recommendation does not');
  const candidate=plan('2026-12-24',{...slot,problem_key:'codeforces:9A',url:problems[8].url},{progression:{recommendation_candidates:[slot]}});
  assert.equal(can({plans:[candidate]}).snapshot_ref,'journal-2026-12-24','the other candidates of the plan count');
  const listed=[{problem_key:'baekjoon:1000',url:'https://www.acmicpc.net/problem/1000'}];
  assert.deepEqual(can({url:listed[0].url,listed}),{problem_key:'baekjoon:1000',snapshot_ref:'journal-2026-12-22'},'and the Baekjoon list of the dashboard');
});

test('a skipped plan is settled: it is neither carried over nor waiting, until it is recommended again',()=>{
  const row=date=>({type:'recommendation',id:'p'+date,problem_key:'codeforces:1A',local_date:date,snapshot_id:'journal-'+date,occurred_at:date+'T01:00:00Z',kind:'practice',platform:'codeforces'});
  const at=(days,skipped,today='2026-12-24')=>pendingPlans(workspaceEvents({available:true,skipped,days:days.map(date=>({date,entries:[row(date)]}))},null,{today}));
  assert.deepEqual(at(['2026-12-23'],[]).map(e=>[e.date,e.carried_from]),[['2026-12-24','2026-12-23']]);
  assert.deepEqual(at(['2026-12-23'],[{problem_key:'codeforces:1A',date:'2026-12-24'}]),[]);
  assert.equal(at(['2026-12-24'],[{problem_key:'codeforces:1A',date:'2026-11-20'}]).length,1);
});

test('whether a pass counts in the level is what the level itself reads (R54, R55)',()=>{
  const of=(problem_key,profile)=>{
    const counts=passCounts(problem_key,{catalog,profile}),records=bojRecords([{key:problem_key,date:'2026-12-20',y:0,skipped:true}],{catalog,profile}),cache={1000:{level:8,tags:[]}};
    const read=list=>levelReader({records:list,cache,profile:{...profile,solvedac_tier:'silver3'}})().mean;
    assert.equal(read(records)<read([]),counts,problem_key+' '+JSON.stringify(profile));return counts;
  };
  const cf='codeforces:16A',easy='codeforces:1A'; // 1100 points, and 800: no level on the solved.ac scale
  assert.deepEqual([of(cf,{purpose:'coding_test',platform_scope:'all'}),of(easy,{purpose:'coding_test',platform_scope:'all'})],[true,false]);
  assert.deepEqual([of(cf,{purpose:'coding_test',platform_scope:'baekjoon'}),of(cf,{purpose:'contest',platform_scope:'all'})],[false,false]);
  for(const purpose of ['coding_test','contest'])assert.equal(of('baekjoon:1000',{purpose,platform_scope:'all'}),true);
});

test('one press: the next problem comes the same day, without consent, and nothing is recorded as a result',async()=>{
  const service=await startLocal({port:0,database:':memory:',curriculum:{schema_version:1,curriculum_version:'t',problems:[],relationships:[]},apiOnly:true,
    appToken:token,allowedOrigin:origin,autoGitSync:false,progressionVersion:'engine-4',catalogProvider:()=>catalog});
  const request=(path,method='GET',body)=>fetch(service.url+path,{method,headers:{'X-App-Token':token,origin,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const get=async path=>(await request(path)).json(),can=async url=>(await get('/api/local/pick-skip?url='+encodeURIComponent(url))).can_skip;
  try{
    const before=await get('/api/journal'),first=before.plan.slots.find(s=>s.kind!=='review');assert.ok(first);
    assert.equal(before.skipped.length,0);assert.equal(await can(first.url),true);
    assert.equal((await get('/api/local/pick-skip?url='+encodeURIComponent(first.url))).counts_in_level,false,'no survey: the Codeforces ability does not read a pass');
    assert.equal(await can('https://codeforces.com/problemset/problem/999/Z'),false);
    assert.equal((await request('/api/local/pick-skip','POST',{url:'https://codeforces.com/problemset/problem/999/Z'})).status,409);
    for(const bad of [{},{url:1},{url:first.url,level:3}])assert.equal((await request('/api/local/pick-skip','POST',bad)).status,400,JSON.stringify(bad));
    assert.equal((await request('/api/local/pick-skip','POST',{url:first.url,minutes:-5})).status,400);
    const done=await request('/api/local/pick-skip','POST',{url:first.url,minutes:3});
    assert.equal(done.status,200);assert.deepEqual(await done.json(),{problem_key:first.problem_key});
    const after=await get('/api/journal'),next=after.plan.slots.find(s=>s.kind!=='review');
    assert.notEqual(next.problem_key,first.problem_key);assert.notEqual(after.plan.snapshot_id,before.plan.snapshot_id);
    assert.ok(!after.plan.progression.recommendation_candidates.some(r=>r.problem_key===first.problem_key));
    assert.equal(after.skipped[0].problem_key,first.problem_key);
    assert.ok(!after.days.some(d=>d.entries.some(e=>e.type==='attempt')),'no result was written');
    assert.equal((await get('/api/local/recommendation-feedback')).consent,null,'and no consent was needed or given');
    assert.equal(await can(first.url),false);assert.equal((await request('/api/local/pick-skip','POST',{url:first.url})).status,409,'a second press adds nothing');
    assert.equal((await get('/api/journal')).plan.snapshot_id,after.plan.snapshot_id,'the plan stays until something changes');
  }finally{await service.close();}
});
