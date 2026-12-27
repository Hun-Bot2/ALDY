// "한 달치 백준 문제 받기" once in four weeks (docs/product.md R57): the rule alone, then the local server with a made-up solved.ac.
import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';import {join} from 'node:path';
import {monthOpensOn,monthSurvey,planKey,prefetchPlan,PREFETCH_POLICY} from '../mastery/boj-prefetch.mjs';
import {catalogFromData} from '../mastery/catalog.mjs';
import {desktopResponse} from '../local-desktop.mjs';
import {getPreferences,putPreferences} from '../core/store.mjs';import {appendLedger} from '../mastery/side-ledger.mjs';
import {fetchMonth,opensText} from '../public/boj-month.mjs';
import {setLocale} from '../public/locale.mjs';
import {createDatabase} from './helpers/d1.mjs';import {tempRoot} from './helpers/temp.mjs';

const planOf=(level,q='a',policy=PREFETCH_POLICY)=>({policy,level,groups:[{query:q,bands:[]}]});
const survey=monthSurvey({profile:{purpose:'coding_test'},everyType:true});
const record=(o={})=>({policy:PREFETCH_POLICY,plan_key:'a',survey,level:10,finished_at:'2026-12-27T03:00:00Z',...o});
const opens=(o={})=>monthOpensOn({last:record(),plan:planOf(10,'b'),survey,now:new Date('2026-12-28T03:00:00Z'),...o});

test('it opens on the Korean day four weeks after the last fetch ended',()=>{
  const at=now=>opens({now:new Date(now)});
  assert.equal(at('2026-12-27T03:00:01Z'),'2027-01-24','the same day');assert.equal(at('2027-01-23T03:00:00Z'),'2027-01-24','day 27');
  assert.equal(at('2027-01-23T14:59:59Z'),'2027-01-24','one second before midnight in Korea');assert.equal(at('2027-01-23T15:00:00Z'),null,'midnight in Korea, day 28');
  const late=now=>opens({last:record({finished_at:'2026-12-27T15:30:00Z'}),now:new Date(now)});
  assert.deepEqual([late('2027-01-24T14:59:59Z'),late('2027-01-24T15:00:00Z')],['2027-01-25',null],'finished at 00:30 on the 28th in Korea');
  assert.equal(monthOpensOn({last:null,plan:planOf(10),survey}),null,'never fetched');
  assert.equal(opens({now:new Date('2026-12-20T03:00:00Z')}),null,'the clock of the computer was set back');
});

test('before that it opens for another survey, a level more than four away and a fetch by an older version, never for the same searches',()=>{
  const profile={purpose:'coding_test',platform_scope:'all',target_date:'2027-02-28'},changed=(p,everyType=true)=>monthSurvey({profile:{...profile,...p},everyType});
  assert.equal(opens({survey:changed({target_date:'2027-05-01'})}),'2027-01-24','a test date that only moves changes nothing');
  for(const s of [changed({purpose:'contest'}),changed({platform_scope:'baekjoon'}),changed({target_date:null},false)]){
    assert.equal(opens({survey:s}),null,JSON.stringify(s));
    assert.equal(opens({survey:s,plan:planOf(10,'a')}),'2027-01-24','the same searches bring the same problems');
  }
  assert.deepEqual([14,15,6,5].map(level=>opens({plan:planOf(level,'b')})),['2027-01-24',null,'2027-01-24',null],'+4, +5, −4, −5');
  assert.equal(opens({last:record({policy:'boj-prefetch-month-v2',survey:undefined})}),null,'v0.1.6 and v0.1.7');
  assert.equal(opens({last:record({finished_at:undefined,plan_key:'b'})}),null,'a fetch that stopped goes on');
});

test('a type other sites fill is asked for less, so leaving the other sites is another month',()=>{
  const at=(level,filled)=>planKey(prefetchPlan({level,purpose:'coding_test',everyType:true,elsewhere:filled?()=>new Set(['implementation']):null}));
  assert.notEqual(at(8,true),at(8,false));assert.equal(at(4,true),at(4,false),'in Bronze the problems come from Baekjoon either way');
});

test('changing the survey and changing it back does not open the month a second time',()=>{
  const other=monthSurvey({profile:{purpose:'contest'}}),last=record({plan_key:'c',survey:other,finished_at:'2026-12-30T03:00:00Z',before:[record()]});
  assert.equal(opens({last,now:new Date('2027-01-02T03:00:00Z')}),'2027-01-24','counted from the fetch with these answers');
  assert.equal(opens({last,survey:other,now:new Date('2027-01-02T03:00:00Z')}),'2027-01-27');
  assert.equal(opens({last:{...last,finished_at:undefined},now:new Date('2027-01-02T03:00:00Z')}),'2027-01-24','also when the second fetch stopped half way');
});

// 20 Codeforces problems of one type at Silver 4 to Gold 5: more than the 9 a month brings of it.
const catalog=catalogFromData({version:'fx',concepts:[{id:'implementation',label:'implementation'}],problems:Array.from({length:20},(_,i)=>
  ({key:`codeforces:${i+1}A`,platform:'codeforces',title:'T'+i,url:`https://codeforces.com/problemset/problem/${i+1}/A`,difficulty_kind:'cf_rating',
    difficulty_value:1100+i%4*100,tags:[],concepts:[{id:'implementation',status:'approved'}],eligible:true,status:'active',access:'free'}))});
for(const [name,credentials] of [['an own key',get=>({solvedacGet:get})],['ALDY\'s sign-in',get=>({solvedacSearch:async()=>({get})})]])
test(`the local server holds the month for ${name}, and only the month`,async t=>{
  const db=createDatabase();t.after(()=>db.close());
  const cachePath=join(tempRoot(t,'month-').root,'boj.json');let asked=0,failAt=Infinity;
  const get=async(path,q)=>{if(++asked>=failAt)throw new Error('stop');const level=Number(/\*(\d+)\.\./.exec(q.q??'')?.[1]??5);
    return {count:1,items:[{problemId:1000+asked,titles:[{language:'ko',title:'P'}],level,solvedUserCount:9,tags:[{key:'dp'}]}]};};
  const call=async(path,method='GET',body)=>(await desktopResponse(new Request('http://local'+path,{method,...(body?{body:JSON.stringify(body)}:{})}),
    {db,learnerId:'owner',loadCatalog:async()=>({catalog,ledger:{attempts:[]}}),bojCachePath:cachePath,...credentials(get)})).json();
  const profile=async p=>{const prefs=await getPreferences(db,'owner');
    await putPreferences(db,'owner',{...prefs,learner_profile:{purpose:'coding_test',solvedac_tier:'silver3',answered_at:'2026-12-23T00:00:00Z',...p}});};
  const month=async()=>(await call('/api/local/boj')).month,press=()=>fetchMonth(body=>call('/api/local/boj/prefetch','POST',body));
  const edit=change=>{const cache=JSON.parse(readFileSync(cachePath,'utf8'));change(cache.prefetch);writeFileSync(cachePath,JSON.stringify(cache));};
  const daysAgo=d=>edit(p=>{p.finished_at=new Date(Date.now()-d*864e5).toISOString();});
  await profile({});assert.equal((await month()).next_at,null);

  failAt=8;assert.equal((await press()).ok,false);const stopped=(await month()).fetched;assert.ok(stopped.done>0&&stopped.done<stopped.total);
  assert.equal((await month()).next_at,null,'a fetch that stopped is not held');
  failAt=Infinity;asked=0;assert.equal((await press()).ok,true);assert.equal(asked,stopped.total-stopped.done,'and goes on where it stopped');

  const {next_at}=await month();assert.match(next_at,/^\d{4}-\d\d-\d\d$/);asked=0;
  for(const offset of [undefined,0,1,3,999]){
    const r=await call('/api/local/boj/prefetch','POST',{offset});assert.deepEqual([r.configured,r.locked,r.next_at,r.kept>0],[true,true,next_at,true],`offset ${offset}`);
  }
  assert.deepEqual(await press(),{ok:false,added:[],note:opensText(next_at)});daysAgo(27);assert.equal((await press()).ok,false);
  await profile({target_date:'2099-02-28'});assert.equal((await month()).next_at,null,'a test date was added');
  await profile({platform_scope:'baekjoon'});assert.equal((await month()).next_at,null,'another choice of sites');await profile({});
  assert.equal(asked,0,'nothing was asked of solved.ac');

  assert.equal((await call('/api/local/boj/search','POST',{query:'a'})).configured,true);assert.equal(asked,1,'the search of the explorer works');
  const refresh=await call('/api/local/boj/refresh','POST',{});assert.ok(!refresh.error&&!refresh.locked&&asked>1,'and so does 추천 새로 받기');

  edit(p=>{p.policy='boj-prefetch-month-v2';p.plan_key='old';delete p.survey;});assert.equal((await month()).next_at,null);
  assert.equal((await press()).ok,true,'a month fetched by an older version opens');assert.ok((await month()).next_at,'once');
  daysAgo(28);assert.equal((await month()).next_at,null);assert.equal((await press()).ok,true,'and again after four weeks');
});

test('a level that becomes clearer while the month comes in does not start it over',async t=>{
  const db=createDatabase();t.after(()=>db.close());const cachePath=join(tempRoot(t,'month-level-').root,'boj.json');let asked=0;
  // Ten problems the learner could not solve, recorded before signing in: their levels arrive with the month itself.
  const failed=Array.from({length:10},(_,i)=>({problemId:3000+i,titles:[{language:'ko',title:'F'+i}],level:5+i%3,solvedUserCount:99,tags:[{key:'dp'}]}));
  const day=new Date(Date.now()-5*864e5).toISOString();
  await appendLedger(db,'owner',{git_observations:failed.map((p,i)=>({schema_version:1,entry_id:'g'+i,learner_id:'owner',occurred_at:day,recorded_at:day,source:'git',supersedes:null,
    payload:{repo_id:'r',sha:'a'.repeat(40),path:'baekjoon/x.md',problem_key:'baekjoon:'+p.problemId,outcome:'failed',hints:null,self_minutes:null,activity_type:null,
      transfer_from:null,trailers:{},study:{title:'F',url:'https://www.acmicpc.net/problem/'+p.problemId,record_date:day.slice(0,10),completed_on:day.slice(0,10),concepts:[],
        difficulty:null,review_needed:null,ai_help:null}}}))});
  const prefs=await getPreferences(db,'owner');
  await putPreferences(db,'owner',{...prefs,learner_profile:{purpose:'coding_test',solvedac_tier:'silver1',answered_at:'2026-12-23T00:00:00Z'}});
  const get=async()=>{asked++;return {count:failed.length,items:failed};};
  const call=async(path,method='GET',body)=>(await desktopResponse(new Request('http://local'+path,{method,...(body?{body:JSON.stringify(body)}:{})}),
    {db,learnerId:'owner',loadCatalog:async()=>({catalog,ledger:{attempts:[]}}),bojCachePath:cachePath,solvedacGet:get})).json();
  const before=(await call('/api/local/boj')).level,done=[],total=(await call('/api/local/boj')).month.concepts;
  const result=await fetchMonth(async body=>{const r=await call('/api/local/boj/prefetch','POST',body);done.push(r.done);return r;}),after=(await call('/api/local/boj')).level;
  assert.notEqual(after.level,before.level,'the estimate did move');
  assert.ok(done.every((n,i)=>!i||n>done[i-1]),`the bar only goes forward: ${done}`);assert.equal(asked,total,'each type is asked once');
  assert.ok(result.ok&&result.note.includes(before.name)&&!result.note.includes(after.name),'the sentence names the level the month was made for');
});

test('the day is written as each language writes it',t=>{
  t.after(()=>setLocale('ko',{notify:false}));
  const said=l=>{setLocale(l,{notify:false});return opensText('2027-01-24');};
  assert.deepEqual(['ko','en','ja'].map(said),['1월 24일부터 다시 받을 수 있어요','Available again from Jan 24','1月24日からまた取得できます']);
});
