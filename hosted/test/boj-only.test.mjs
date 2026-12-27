// R38: a learner who chose "백준만" gets new problems and reviews from Baekjoon only; everyone else gets the fetched
// Baekjoon pick first and the engine's own after it, except for a coding test (R38 보충).
import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogFromData} from '../mastery/catalog.mjs';
import {journalPlan} from '../mastery/journal.mjs';
import {laneGoal} from '../mastery/boj-lane.mjs';
import {planBojLaneV4 as planBojLane,LANE_POLICY} from '../mastery/boj-lane-v4.mjs';
import {normalizeProfile} from '../core/preferences.mjs';
import {bojRecommendations,loadBojCache,saveBojCache,skipMonth} from '../solvedac-boj.mjs';

const date='2026-12-16',answered_at='2026-12-16T00:00:00Z';
const cf=Array.from({length:6},(_,i)=>({key:`codeforces:${i+1}A`,platform:'codeforces',title:'CF'+i,url:`https://codeforces.com/problemset/problem/${i+1}/A`,
  difficulty_kind:'cf_rating',difficulty_value:900+i*100,tags:[],concepts:[{id:'implementation',status:'approved'}],eligible:true,status:'active',access:'free'}));
const catalog=catalogFromData({version:'fx',problems:cf,concepts:[{id:'implementation',label:'implementation'}]});
// Fetched by "한 달치 받기": in the cache, in no saved search.
const problems=Object.fromEntries(Array.from({length:21},(_,i)=>[String(2000+i),{title:'P'+i,level:4+i%7,tags:['impl'],solved_count:1000+i}]));
const cache={problems,searches:{}};
const solved=(id,key,study={})=>({id,problem_key:key,outcome:'independent',recorded_outcome:'independent',occurred_at:'2026-12-10T03:00:00Z',recorded_at:'2026-12-10T03:00:00Z',
  study:{concepts:[],completed_on:'2026-12-10',...study}});
const profile=extra=>normalizeProfile({purpose:'coding_test',solvedac_tier:'silver3',answered_at,...extra});
const plan=(p,{attempts=[],priorPlans=[],boj=cache}={})=>journalPlan({date,now:date+'T03:00:00Z',ledger:{attempts,rating_observations:[]},catalog,priorPlans,progressionVersion:'engine-4',
  preferences:{weekday_minutes:120,learner_profile:p},boj:p.platform_scope==='baekjoon'?boj:null});

test('new problems and reviews are all Baekjoon, from problems already fetched',()=>{
  const attempts=[solved('r1','baekjoon:2000',{review_needed:true,title:'P0',url:'https://www.acmicpc.net/problem/2000'}),solved('r2','codeforces:1A',{review_needed:true})];
  const only=plan(profile({platform_scope:'baekjoon'}),{attempts});
  assert.ok(only.slots.length>=2);assert.ok(only.slots.every(s=>s.problem_key.startsWith('baekjoon:')),JSON.stringify(only.slots.map(s=>s.problem_key)));
  assert.deepEqual(only.slots.filter(s=>s.kind==='review').map(s=>s.problem_key),['baekjoon:2000']);
  assert.equal(only.progression.policy,LANE_POLICY);assert.ok(only.progression.recommendation_candidates.length>5);
  assert.ok(only.progression.recommendation_candidates.every(r=>r.problem_key!=='baekjoon:2000'),'a solved problem is not new');
  const all=plan(profile({purpose:'contest'}),{attempts});
  assert.ok(all.slots.some(s=>s.problem_key==='codeforces:1A'));assert.equal(all.progression.policy,'aldy-engine-4');
  assert.ok(all.progression.recommendation_candidates.every(r=>r.platform==='codeforces'));
});

test('the score is the sum the dashboard shows, and decides the order',()=>{
  const rows=plan(profile({platform_scope:'baekjoon'})).progression.recommendation_candidates;
  for(const r of rows)assert.ok(Math.abs(r.benefit_proxy-(r.components.S*r.weights.step+r.components.L*r.weights.level+r.components.P*r.weights.solvers))<1e-12);
  assert.deepEqual(rows.map(r=>r.benefit_proxy),rows.map(r=>r.benefit_proxy).sort((a,b)=>b-a));
  assert.equal(rows[0].difficulty,8,'closest to the current level first');
});

test('a pick from an earlier day waits; today\'s stays the same on a second look',()=>{
  const p=profile({platform_scope:'baekjoon'}),first=plan(p).slots.at(-1).problem_key,slots=[{problem_key:first,kind:'practice'}];
  assert.notEqual(plan(p,{priorPlans:[{date:'2026-12-15',slots}]}).slots.at(-1).problem_key,first);
  assert.equal(plan(p,{priorPlans:[{date,slots}]}).slots.at(-1).problem_key,first);
});

test('no fetched problems: an empty plan, not problems from another site',()=>{
  const empty=plan(profile({platform_scope:'baekjoon'}),{boj:{problems:{},searches:{}}});
  assert.deepEqual(empty.slots,[]);assert.equal(empty.progression.status,'insufficient_local_problems');
});

test('boj-lane-v3: target tier and date move the wanted level along a straight path, inside the window; v4 shows the tier only',()=>{
  const p=profile({platform_scope:'baekjoon',target_tier:'gold4',target_date:'2027-02-10'}),window={lo:4,hi:10};
  const at=day=>laneGoal({profile:p,level:8,window,date:day}).week_level;
  assert.equal(at('2026-12-16'),9);assert.equal(at('2027-02-01'),10,'never above the window');
  assert.equal(laneGoal({profile:{...p,solvedac_tier:'bronze1'},level:8,window,date}).week_level,8,'never below the estimate');
  assert.equal(laneGoal({profile:p,level:8,window,date:'2027-02-10'}),null);
  const now=planBojLane({cache:problems,profile:p,date,order:'score'}),plain=planBojLane({cache:problems,profile:{...p,target_tier:undefined},date,order:'score'});
  assert.equal(now.candidates[0].level,8,'the level of today');assert.deepEqual(now.candidates,plain.candidates);assert.equal(now.goal.target_name,'Gold IV');
  assert.ok(!now.candidates[0].reason.includes('목표'),'what does not move the pick is no reason for it');
});

test('survey fields: known values only, and old profiles stay valid',()=>{
  assert.equal('platform_scope' in profile({}),false);
  assert.throws(()=>profile({platform_scope:'leetcode'}),/platform scope/);assert.throws(()=>profile({target_tier:'unrated'}),/target tier/);
});

test('the month offer: a fetched month feeds the lane, and "later" is remembered next to it',async()=>{
  saveBojCache(null,cache);await skipMonth({cachePath:null,now:new Date(answered_at)});
  const saved=loadBojCache(null);assert.equal(saved.month_skipped_at,'2026-12-16T00:00:00.000Z');assert.equal(Object.keys(saved.problems).length,21);
  assert.equal(bojRecommendations({cache:saved,solves:[],profile:profile({}),conceptCounts:{}}).candidates.length,5);
});
test('every site, contests (R38 보충): the fetched Baekjoon pick comes first, the engine pick and all reviews stay',()=>{
  const attempts=[solved('r1','baekjoon:2000',{review_needed:true,title:'P0',url:'https://www.acmicpc.net/problem/2000'}),solved('r2','codeforces:1A',{review_needed:true})];
  const p=profile({purpose:'contest'}),mixed=journalPlan({date,now:date+'T03:00:00Z',ledger:{attempts,rating_observations:[]},catalog,priorPlans:[],progressionVersion:'engine-4',
    preferences:{weekday_minutes:120,learner_profile:p},boj:cache});
  const fresh=plan=>plan.slots.filter(s=>s.kind!=='review').map(s=>s.problem_key);
  assert.ok(fresh(mixed)[0].startsWith('baekjoon:'),JSON.stringify(mixed.slots.map(s=>s.problem_key)));
  assert.equal(fresh(mixed)[1],mixed.progression.next.problem_key,'the engine pick follows');
  assert.deepEqual(mixed.slots.filter(s=>s.kind==='review').map(s=>s.problem_key).sort(),['baekjoon:2000','codeforces:1A']);
  assert.equal(mixed.progression.policy,'aldy-engine-4','the engine keeps its own candidates');
});
test('coding test on every site (R55): the lane gives the new problem, from another site when Baekjoon has none of the type',()=>{
  const attempts=[solved('r2','codeforces:1A',{review_needed:true})],greedy=catalogFromData({version:'fx',concepts:[{id:'greedy',label:'greedy'}],
    problems:cf.map(p=>({...p,concepts:[{id:'greedy',status:'approved'}]}))});
  const of=(purpose,boj)=>journalPlan({date,now:date+'T03:00:00Z',ledger:{attempts,rating_observations:[]},catalog:greedy,priorPlans:[],progressionVersion:'engine-4',
    preferences:{weekday_minutes:120,learner_profile:profile({purpose})},boj});
  const fresh=p=>p.slots.filter(s=>s.kind!=='review').map(s=>s.problem_key.split(':')[0]);
  const test=of('coding_test',cache);
  assert.deepEqual(fresh(test),['baekjoon']);assert.deepEqual(test.slots.filter(s=>s.kind==='review').map(s=>s.problem_key),['codeforces:1A'],'reviews stay on every site');
  assert.ok(test.progression.recommendation_candidates.slice(0,1).every(r=>r.platform==='baekjoon'),'Baekjoon has the first turn');
  assert.deepEqual([test.progression.platform_scope,test.progression.profile.platform_scope],['baekjoon','all']);
  assert.deepEqual(fresh(of('coding_test',{problems:{},searches:{}})),['codeforces']);assert.deepEqual(fresh(of('coding_test',null)),['codeforces']);
  assert.deepEqual(fresh(of('contest',cache)),['baekjoon','codeforces']);
});
