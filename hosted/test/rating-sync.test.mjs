// R46: the official Codeforces rating comes with 가져오기, only for learners who prepare for contests. Made-up account,
// fake Codeforces, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {desktopResponse} from '../local-desktop.mjs';
import {getPreferences,putPreferences} from '../core/store.mjs';
import {readLedger} from '../mastery/ledger.mjs';
import {appendLedger} from '../mastery/side-ledger.mjs';
import {priorFor} from '../mastery/calibration.mjs';
import {ratingEntries,ratingsOfAccounts,syncCodeforcesRatings} from '../mastery/ratings.mjs';
import {drawTickets} from '../mastery/draw-tickets.mjs';
import {catalogFromData} from '../mastery/catalog.mjs';
import {createDatabase} from './helpers/d1.mjs';
import {parseDailyLog} from '../mastery/daily-log.mjs';
import {withResultRows} from '../../desktop/backend/dailylog.mjs';

const history=n=>Array.from({length:n},(_,i)=>({contestId:100+i,contestName:'r'+i,rank:9,ratingUpdateTimeSeconds:1700000000+i*600000,oldRating:1500+i*10,newRating:1510+i*10}));
function setup(t,{contests=8,ratingFails=false}={}){
  const db=createDatabase(),urls=[],waits=[];t.after(()=>db.close());
  const submissionFetcher=async url=>{urls.push(String(url).split('?')[0].split('/').at(-1));
    if(!String(url).includes('user.rating'))return new Response(JSON.stringify({status:'OK',result:[]}));
    return ratingFails?new Response('',{status:429}):new Response(JSON.stringify({status:'OK',result:history(contests)}));};
  const call=async(learnerId,path,body)=>{const r=await desktopResponse(new Request('http://127.0.0.1/api/local/'+path,body?{method:'POST',body:JSON.stringify(body)}:{}),
    {db,learnerId,submissionFetcher,submissionSleep:async ms=>{waits.push(ms);}});return {status:r.status,...await r.json()};};
  return {db,urls,waits,call};
}
const press={platform:'codeforces',handle:'fixture_user'};
const contest=(db,id)=>putPreferences(db,id,{learner_profile:{purpose:'contest',answered_at:'2026-12-20T00:00:00Z'}});

test('one press brings the submissions and the rating; a second press that day asks for no rating',async t=>{
  const {db,urls,waits,call}=setup(t);await contest(db,'all-sites');
  assert.equal((await call('all-sites','submissions/sync',press)).status,'ok');
  assert.deepEqual(urls,['user.status','user.rating']);assert.ok(waits.includes(2000),'two seconds between Codeforces calls');
  assert.equal((await readLedger(db,'all-sites')).rating_observations.length,8);
  assert.deepEqual((await call('all-sites','submissions')).platforms.codeforces.rating,{rating:1580,contests:8,used:true});
  await call('all-sites','submissions/sync',press);
  assert.deepEqual(urls,['user.status','user.rating','user.status']);
});
test('only a contest learner is asked for: coding test, fundamentals, 백준만, no survey and AtCoder send no rating request',async t=>{
  const others={coding:{purpose:'coding_test'},basics:{purpose:'fundamentals'},'boj-only':{purpose:'contest',platform_scope:'baekjoon'},'no-survey':null};
  for(const [id,answers] of Object.entries(others)){
    const {db,urls,call}=setup(t);
    if(answers)await putPreferences(db,id,{learner_profile:{...answers,answered_at:'2026-12-20T00:00:00Z'}});
    await call(id,'submissions/sync',press);
    assert.deepEqual(urls,['user.status'],id);
    assert.equal((await call(id,'submissions')).platforms.codeforces.rating,null,id);
  }
  const {db,urls,call}=setup(t);await contest(db,'atcoder-user');await call('atcoder-user','submissions/sync',{platform:'atcoder',handle:'fixture_user'}).catch(()=>{});
  assert.ok(!urls.includes('user.rating'));
});
test('a refused rating request keeps the submissions and is asked again next time',async t=>{
  const {db,urls,call}=setup(t,{ratingFails:true});await contest(db,'refused');
  const r=await call('refused','submissions/sync',press);
  assert.deepEqual([r.status,r.rating_error],['ok',true]);
  await call('refused','submissions/sync',press);
  assert.equal(urls.filter(u=>u==='user.rating').length,2);
});
test('fetching again on another day adds only the new contests',async t=>{
  const db=createDatabase();t.after(()=>db.close());
  const run=(n,day)=>syncCodeforcesRatings(db,'owner',{handle:'fixture_user',now:new Date(day),fetcher:async()=>new Response(JSON.stringify({status:'OK',result:history(n)}))});
  assert.equal((await run(7,'2026-12-20T03:00:00Z')).added,7);
  assert.equal((await run(8,'2026-12-22T03:00:00Z')).added,1);
});
test('before the sixth rated contest the survey answer stands; from the sixth the official rating does',()=>{
  const prior=n=>priorFor('codeforces',ratingEntries('o','u',history(n),'2026-12-20T00:00:00.000000Z'),1200);
  assert.deepEqual([prior(5).source,prior(5).mean],['self_report',1200]);
  assert.deepEqual([prior(6).source,prior(6).mean],['codeforces_rating',1560]);
  const typed=[{entry_id:'m',occurred_at:'2026-12-20T00:00:00.000000Z',payload:{platform:'codeforces',handle:null,rating:1700,rated_participations:null}}];
  assert.equal(priorFor('codeforces',typed,1200).mean,1700,'a rating typed in the CLI has no contest count and is used');
});
test('ratings of another handle are left out',()=>{
  const rows=[...ratingEntries('o','someone_else',history(9),'2026-12-20T00:00:00.000000Z'),...ratingEntries('o','Fixture_User',history(6),'2026-12-20T00:00:00.000000Z')];
  assert.deepEqual([...new Set(ratingsOfAccounts(rows,{codeforces:'fixture_user'}).map(r=>r.payload.handle))],['Fixture_User']);
});
test('a rating takes back no draw ticket given before it was fetched',()=>{
  const key='codeforces:1A',catalog=catalogFromData({problems:[{key,
    platform:'codeforces',title:'P',url:'https://codeforces.com/problemset/problem/1/A',difficulty_kind:'cf_rating',difficulty_value:1400}]});
  const solve={problem_key:key,platform:'codeforces',title:'P',rating:1400,date:'2026-12-10',completed_on:'2026-12-10',occurred_at:'2026-12-10T03:00:00Z'};
  const tickets=ratings=>drawTickets({observations:[solve],catalog,ratings,selfRatings:{codeforces:1200},today:'2026-12-20'});
  const fetched=ratingEntries('o','u',history(9),'2026-12-20T03:00:00.000000Z');
  assert.equal(tickets([]).tickets,1);assert.equal(tickets(fetched).tickets,1);
  assert.deepEqual(tickets(fetched).levels.codeforces,tickets([]).levels.codeforces,'the bar moves the day after');
  assert.equal(drawTickets({observations:[{...solve,completed_on:'2026-12-21',date:'2026-12-21'}],catalog,ratings:fetched,selfRatings:{codeforces:1200},today:'2026-12-21'}).tickets,0);
});
test('a row written by the import says nothing about help, so it stays out of the ability (R36)',()=>{
  const url='https://codeforces.com/problemset/problem/1/A',empty='# 2026-12-10\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n';
  const catalog=catalogFromData({problems:[{key:'codeforces:1A',platform:'codeforces',title:'P',url}]});
  const [row]=parseDailyLog('codeforces/26-12-10.md',withResultRows(empty,[{url,solved:true}]),catalog,{solvedOnly:true}).rows;
  assert.equal(row.metadata.study.review_needed,null);
});
