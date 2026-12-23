import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogFromData} from '../mastery/catalog.mjs';
import {planGoal,targetProfile,learnerState,conceptPlan,dayMode,milestones,GOAL_PLAN_VERSION} from '../mastery/goal-plan.mjs';
import {toCommonScale} from '../mastery/correspondence.mjs';

const C=(...ids)=>ids.map(id=>({id,status:'ai_reviewed',via:'test'}));
const cf=(id,d,concepts,start='2025-06-01T00:00:00Z',contest=id.replace(/[A-Z]\d?$/,''))=>({key:`codeforces:${id}`,platform:'codeforces',title:id,url:`https://codeforces.com/problemset/problem/${id}`,difficulty_kind:'cf_rating',difficulty_value:d,contest_id:contest,contest_start:start,concepts:C(...concepts)});
const catalog=catalogFromData({problems:[
  ...Array.from({length:12},(_,i)=>cf(`10${i}A`,1300,['greedy'])),
  ...Array.from({length:6},(_,i)=>cf(`20${i}B`,1400,['dynamic-programming'])),
  ...Array.from({length:4},(_,i)=>cf(`30${i}C`,1200,['sorting'])),
  cf('400A',900,['greedy']),cf('401A',1000,['greedy']),cf('402A',1150,['greedy']),
  cf('500A',1000,['arrays-hashing','sorting']),cf('501A',1000,['graph-traversal']),cf('502A',1100,['search-enumeration']),
  cf('600A',1250,['sorting','greedy']),cf('700A',1200,['greedy']),cf('700B',1300,['sorting']),
]});
const goal={kind:'contest',platform:'codeforces',target_rating:1400,target_date:'2027-03-01'};
const solve=(key,platform,difficulty,concepts,solved_on,extra={})=>({key,platform,difficulty,concepts,solved_on,...extra});

test('R34 common scale: AtCoder and solved.ac map monotonically onto CF rating, CF stays native',()=>{
  assert.deepEqual(toCommonScale('codeforces',1500),{value:1500,method:'native'});
  for(let v=-100;v<=3600;v+=100)assert.ok(toCommonScale('atcoder',v+100).value>=toCommonScale('atcoder',v).value);
  assert.equal(toCommonScale('atcoder',400).value,1200);assert.equal(toCommonScale('atcoder',-300).value,500);assert.equal(toCommonScale('atcoder',0).value,800);
  assert.ok(toCommonScale('baekjoon',10).value>toCommonScale('baekjoon',6).value);
  assert.equal(toCommonScale('leetcode',2),null);
});

test('R34 goal analysis: target concepts are weighted from contest problems near the target rating',()=>{
  const p=targetProfile(goal,catalog,'2026-12-14');
  assert.equal(p.target,1400);assert.equal(p.concepts[0].id,'greedy');
  assert.ok(p.concepts.every(c=>c.target_difficulty<=1400));
  assert.ok(Math.abs(p.concepts.reduce((a,c)=>a+c.weight,0)-1)<0.05);
  const set=targetProfile({kind:'problem_set',problems:[{platform:'baekjoon',difficulty:10,concepts:['sorting']},{platform:'baekjoon',difficulty:14,concepts:['dynamic-programming']}]},catalog,'2026-12-14');
  assert.equal(set.source,'problem_set');assert.deepEqual(set.concepts.map(c=>c.id).sort(),['dynamic-programming','sorting']);
});

test('R34 learner state: reach is the second-best solved difficulty per concept; plateau needs recent solves without a new max',()=>{
  const s=learnerState([
    solve('a','codeforces',1000,['greedy'],'2026-10-01'),solve('b','codeforces',1200,['greedy'],'2026-10-02'),
    solve('c','codeforces',1100,['greedy'],'2026-12-01'),solve('d','codeforces',1000,['greedy'],'2026-12-05'),solve('e','codeforces',1100,['greedy'],'2026-12-10'),
    solve('f','codeforces',1500,['greedy'],'2027-01-01')],'2026-12-14');
  assert.equal(s.concepts.greedy.n,5,'future solves are ignored');assert.equal(s.concepts.greedy.reach,1100);assert.equal(s.concepts.greedy.plateau,true);
});

test('R34 KST frontier: a locked target concept lends priority to its unmet prerequisite',()=>{
  const p=targetProfile(goal,catalog,'2026-12-14'),st=learnerState([],'2026-12-14');
  const plan=conceptPlan(p,st,1000,{'dynamic-programming':['tries'],tries:['string-processing']});
  const dp=plan.find(c=>c.id==='dynamic-programming');assert.equal(dp.status,'locked');assert.deepEqual(dp.missing,['tries']);
  const tries=plan.find(c=>c.id==='tries'),sp=plan.find(c=>c.id==='string-processing');
  assert.equal(tries.role,'prerequisite');assert.equal(tries.status,'locked');assert.equal(sp.status,'frontier');
  assert.ok(Math.abs(tries.priority-dp.priority/2)<1e-3&&Math.abs(sp.priority-dp.priority/4)<1e-3,'half per step up the chain');
});

test('R34 rhythm: Monday learn, Tuesday review, Saturday mock; milestones step to the target date',()=>{
  assert.equal(dayMode('2026-12-14'),'learn');assert.equal(dayMode('2026-12-15'),'review');assert.equal(dayMode('2026-12-19'),'mock');
  const m=milestones(1000,1400,'2026-12-14','2027-01-11');assert.equal(m.weeks,4);assert.equal(m.weekly_step,100);assert.equal(m.items.at(-1).level,1400);
  assert.equal(milestones(1000,1400,'2026-12-14',null).weeks,null);
  // a one-year goal: the list stops at 26 weeks unless all are asked for, and then the last week is the target
  assert.equal(milestones(1000,1400,'2026-12-14','2027-12-14').items.length,26);
  const year=milestones(1000,1400,'2026-12-14','2027-12-14',Infinity);assert.equal(year.items.length,year.weeks);assert.equal(year.items.at(-1).level,1400);
});

test('R34 learn day: picks avoid solved problems, sit near reach + stretch, carry native and converted difficulty',()=>{
  const solves=[solve('codeforces:400A','codeforces',900,['greedy'],'2026-12-01'),solve('codeforces:401A','codeforces',1000,['greedy'],'2026-12-02'),
    solve('baekjoon:1000','baekjoon',8,['arrays-hashing'],'2026-12-03'),solve('baekjoon:1001','baekjoon',9,['arrays-hashing','sorting'],'2026-12-04')];
  const r=planGoal({date:'2026-12-14',goal,solves,catalog});
  assert.equal(r.version,GOAL_PLAN_VERSION);assert.equal(r.mode,'learn');assert.equal(r.picks.length,3);
  const keys=r.picks.map(p=>p.problem_key);assert.equal(new Set(keys).size,3);
  for(const k of ['codeforces:400A','codeforces:401A'])assert.ok(!keys.includes(k));
  const g=r.picks.find(p=>p.concept==='greedy');assert.equal(g.kind,'stretch');assert.ok(g.common_difficulty.value>=1000&&g.common_difficulty.value<=1400);
  for(const p of r.picks){assert.equal(p.common_difficulty.scale,'codeforces_rating');assert.ok(p.native_difficulty!=null);assert.ok(p.reason.length>0);}
  assert.deepEqual(r,planGoal({date:'2026-12-14',goal,solves,catalog}),'deterministic');
});

test('R34 review day: a different problem sharing the solved concept, flagged reviews first, BOJ sources allowed',()=>{
  const solves=[solve('baekjoon:1001','baekjoon',9,['arrays-hashing','sorting'],'2026-12-10',{review:true}),solve('codeforces:401A','codeforces',1000,['greedy'],'2026-12-01')];
  const r=planGoal({date:'2026-12-15',goal,solves,catalog});
  assert.equal(r.mode,'review');
  const first=r.picks[0];assert.equal(first.kind,'review');assert.equal(first.review_of,'baekjoon:1001');assert.equal(first.problem_key,'codeforces:500A');
  assert.ok(r.picks.every(p=>!solves.some(s=>s.key===p.problem_key)));
  assert.ok(r.picks.some(p=>p.review_of==='codeforces:401A'));
});

test('R34 plateau concept gets same-level extra practice; mock day proposes an unsolved past contest',()=>{
  const solves=['a','b','c','d'].map((k,i)=>solve(`codeforces:x${k}`,'codeforces',1100,['greedy'],['2026-10-01','2026-11-25','2026-12-01','2026-12-08'][i]));
  const r=planGoal({date:'2026-12-14',goal,solves,catalog});
  const g=r.picks.find(p=>p.concept==='greedy');assert.equal(g.kind,'extra');assert.ok(Math.abs(g.common_difficulty.value-1100)<=200);
  const m=planGoal({date:'2026-12-19',goal,solves,catalog});assert.equal(m.mode,'mock');assert.equal(m.picks[0].kind,'mock_contest');assert.match(m.picks[0].url,/^https:\/\/codeforces\.com\/contest\//);
});

test('H9 stretch: normal flow targets reach + 300; three hard solves in 14 days switch to + 450',()=>{
  const wide=catalogFromData({problems:[1200,1300,1400,1450,1500,1550,1600].map((d,i)=>cf(`9${i}0A`,d,['greedy']))});
  const g={kind:'contest',platform:'codeforces',target_rating:1600};
  const base=[solve('codeforces:a1','codeforces',1000,['greedy'],'2026-11-01'),solve('codeforces:a2','codeforces',1000,['greedy'],'2026-11-02')];
  const n=planGoal({date:'2026-12-14',goal:g,solves:base,catalog:wide});
  assert.equal(n.pace.flow,'normal');assert.equal(n.pace.stretch,300);
  const pick=n.picks.find(p=>p.concept==='greedy');assert.equal(pick.wanted_difficulty,1300);
  const hard=['h1','h2','h3'].map((k,i)=>solve(`codeforces:${k}`,'codeforces',1250,['sorting'],`2026-12-1${i}`));
  const s=planGoal({date:'2026-12-14',goal:g,solves:[...base,...hard],catalog:wide});
  assert.equal(s.pace.flow,'strong');assert.equal(s.pace.stretch,450);assert.equal(s.pace.hard_recent_solves,3);
  assert.equal(s.picks.find(p=>p.concept==='greedy').wanted_difficulty,1450);
});
