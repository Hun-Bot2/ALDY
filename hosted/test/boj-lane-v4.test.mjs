// R52: boj-lane-v4. The level reads what the learner could not solve, a coding-test date spreads the picks over every type,
// and each plan keeps a forecast to compare with later. Problems and records are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogFromData} from '../mastery/catalog.mjs';
import {journalPlan} from '../mastery/journal.mjs';
import {normalizeProfile} from '../core/preferences.mjs';
import {BOJ_STEPS,bojLevel,problemConcepts,tagsOfType} from '../mastery/boj-lane.mjs';
import {bojLevelV4,checkMinutes,examPlan,levelReader,planBojLaneV4,soloChance,EXAM_TYPES,LANE_POLICY} from '../mastery/boj-lane-v4.mjs';
import {bojRecords,firstRecords,recentPace} from '../mastery/boj-plan.mjs';
import {drawTickets} from '../mastery/draw-tickets.mjs';
import {prefetchPlan,PREFETCH_BY_TIER} from '../mastery/boj-prefetch.mjs';

const TODAY='2026-12-23',profile=extra=>normalizeProfile({purpose:'coding_test',solvedac_tier:'silver3',answered_at:TODAY+'T00:00:00Z',...extra});
const tags=[...new Set(BOJ_STEPS.steps.filter(s=>s.coding_test).flatMap(s=>s.concepts.flatMap(c=>tagsOfType(c,s))))];
// Every type at every level from Bronze 5 to Platinum 5, but tries only above the window of a Silver 3 learner.
const problems=Object.fromEntries(tags.flatMap((tag,t)=>Array.from({length:16},(_,i)=>[String(10000+100*t+i),{title:tag+i,level:i+1,tags:[tag],solved_count:500}]))
  .filter(([,p])=>p.tags[0]!=='trie'||p.level>=13));
const catalog=catalogFromData({version:'fx',concepts:[],problems:[]});
let n=0;
const attempt=(id,day,kind,extra={})=>({id:'a'+(++n),problem_key:'baekjoon:'+id,outcome:kind==='failed'?'failed':'independent',recorded_outcome:kind==='failed'?'failed':'reported_completion',
  occurred_at:day+'T03:00:00Z',recorded_at:day+'T03:00:00Z',study:{concepts:[],completed_on:day,record_date:day,ai_help:null,title:id,
    review_needed:kind==='helped'?true:kind==='alone'?false:null},...extra});
const cache=Object.fromEntries(Array.from({length:30},(_,i)=>[String(i+1),{level:i+1,tags:['impl'],title:'L'+(i+1)}]));
const level=(attempts,extra={})=>bojLevelV4({records:bojRecords(firstRecords(attempts,catalog)),
  solves:attempts.filter(a=>a.outcome!=='failed').map(a=>({id:a.problem_key.split(':')[1],date:a.study.completed_on})),
  cache,profile:profile(),...extra});

test('level: alone raises it, help and "못 풀었어요" lower it alike, no mark changes nothing, minutes change nothing',()=>{
  const start=level([]),at=kind=>level([attempt(8,'2026-12-20',kind)]).mean;
  assert.deepEqual([start.level,start.source],[8,'self_report']);
  assert.ok(at('alone')>8);assert.ok(at('failed')<8);assert.equal(at('failed'),at('helped'));
  assert.equal(level([attempt(8,'2026-12-20','unmarked')]).source,'self_report');
  assert.equal(level([attempt(8,'2026-12-20','failed',{self_minutes:10})]).mean,level([attempt(8,'2026-12-20','failed',{self_minutes:90})]).mean);
  const hard=level([attempt(14,'2026-12-20','failed')]).mean,easy=level([attempt(3,'2026-12-20','failed')]).mean;assert.ok(easy<hard&&hard<8,'an easy problem not solved says more');
});

test('level: records settle it near the solves and misses, whatever the survey said',()=>{
  // Solves up to level 9 and misses from level 11 on: about 10.
  const mixed=Array.from({length:40},(_,i)=>{const l=7+i%7;return attempt(l,`2026-11-${String(1+i%28).padStart(2,'0')}`,l<=9||l===10&&i%2?'alone':'failed',{problem_key:`baekjoon:${100+i}`});});
  const wide={...cache,...Object.fromEntries(mixed.map((a,i)=>[a.problem_key.split(':')[1],{level:7+i%7,tags:[]}]))};
  for(const tier of ['bronze1','silver3','gold3']){
    const l=level(mixed,{cache:wide,profile:profile({solvedac_tier:tier})});
    assert.ok(Math.abs(l.mean-10)<1.3,`${tier}: ${l.mean}`);assert.equal(l.source,'marked_records');
  }
});

test('records: the first day counts, so a review that solves it later does not erase "못 풀었어요"',()=>{
  const mark=attempts=>firstRecords(attempts,catalog).map(r=>[r.date,r.y]);
  assert.deepEqual(mark([attempt(8,'2026-12-20','failed'),attempt(8,'2026-12-21','alone')]),[['2026-12-20',0]]);
  assert.deepEqual(mark([attempt(8,'2026-12-21','alone'),attempt(8,'2026-12-20','unmarked')]),[['2026-12-20',null]],'solved again: says nothing about the first time');
  assert.deepEqual(mark([attempt(8,'2026-12-20','unmarked'),attempt(8,'2026-12-20','helped')]),[['2026-12-20',0]],'a mark added the same day');
  assert.deepEqual(mark([attempt(8,'2026-12-20','failed',{study:null})]),[],'a verdict of the judge is no record of the learner');
});

test('level: a learner who never marks keeps the level of v3, and a placement test is the start from its day on',()=>{
  const solved=[12,12,13].map((l,i)=>attempt(l,`2026-12-1${i}`,'unmarked')),solves=solved.map(a=>({id:a.problem_key.split(':')[1],date:a.study.completed_on}));
  assert.equal(level(solved).level,bojLevel({solves,cache,profile:profile()}).level);
  const at='2026-12-15T05:00:00.000Z',items=[14,15,16,17,18].map(l=>({problem_id:'t'+l,level:l,answer:'solved',at}));
  const startPoint={placement:{started_at:at,finished_at:at,prior_level:13,prior_source:'self_report',current:null,items}};
  const old=[1,2,3].map(l=>attempt(l,'2026-12-10','failed')),tested=level([],{startPoint});
  assert.equal(tested.source,'placement');assert.equal(level(old,{startPoint}).level,tested.level,'records from before the test');
  assert.ok(level([attempt(16,'2026-12-16','failed')],{startPoint}).mean<tested.level,'one new record moves it');
  const read=levelReader({records:bojRecords(firstRecords(old,catalog)),cache,profile:profile(),startPoint});
  assert.ok(read('2026-12-12').level<read('2026-12-20').level,'before the test: the records of then');
});

const plan=(extra={},input={})=>planBojLaneV4({cache:problems,profile:profile({target_date:'2027-02-28',...extra}),date:TODAY,order:'score',limit:40,...input});
test('types: each one once, then three times, then those with harder problems only, then six',()=>{
  const left={...problems},counts={},order=[];
  for(let i=0;i<220;i++){
    const p=plan({},{cache:left,conceptCounts:counts,limit:1}),pick=p.candidates[0];if(!pick)break;
    order.push(p.exam);for(const c of pick.concepts)counts[c]=(counts[c]??0)+1;delete left[pick.id];
    if(!order.first&&EXAM_TYPES.every(c=>c==='tries'||counts[c]>=1)){order.first=i+1;assert.equal(counts.tries??0,0);}
  }
  assert.ok(order.first<=27,`every type in reach once after ${order.first} problems`);
  const opened=order.findIndex(e=>e.opened);assert.ok(opened>0);assert.ok(order.slice(0,opened).every(e=>e.each<=3));
  assert.ok(EXAM_TYPES.every(c=>counts[c]>=6||c==='tries'),JSON.stringify(EXAM_TYPES.filter(c=>!(counts[c]>=6))));assert.ok(counts.tries>=1);
});

test('types: a harder type is not opened just because little has been fetched',()=>{
  const few=Object.fromEntries(Object.entries(problems).filter(([,p])=>p.level===13).slice(0,8)),p=plan({},{cache:few});
  assert.equal(p.exam.opened,undefined);assert.deepEqual(p.candidates,[]);assert.ok(p.queries.every(q=>/\*[4-9]\.\./.test(q.query)),JSON.stringify(p.queries.map(q=>q.query)));
});

test('types: what the screen counts, and the most asked first when there is no time for all',()=>{
  const e=examPlan({date:TODAY,profile:profile({target_date:'2027-02-28'}),conceptCounts:{greedy:4,trees:1},pace:1});
  assert.deepEqual([e.days_left,e.types,e.round,e.short],[67,27,1,false]);assert.deepEqual(e.rounds[0],{each:1,done:2,left:25,per_day:1});assert.equal(e.rounds[1].left,25*3+2);
  for(const off of [{purpose:'contest'},{purpose:'fundamentals'}])assert.equal(examPlan({date:TODAY,profile:profile({target_date:'2027-02-28',...off})}),null);
  assert.equal(examPlan({date:TODAY,profile:profile()}),null);assert.equal(examPlan({date:'2027-02-28',profile:profile({target_date:'2027-02-28'})}),null);
  const soon=plan({target_date:'2027-01-02'});assert.equal(soon.exam.short,true);
  const far=plan();assert.deepEqual(far.steps[0].concepts,BOJ_STEPS.steps.find(s=>s.coding_test&&s.concepts.length).concepts);
  const known={implementation:1,'graph-traversal':1};
  assert.ok(plan({target_date:'2027-01-02'},{conceptCounts:known}).steps[0].concepts.includes('search-enumeration'),'the most asked type not met yet');
});

test('every type can be searched for and recognised on a problem, or its count would never fill',()=>{
  for(const c of EXAM_TYPES){const step=BOJ_STEPS.steps.find(s=>s.coding_test&&s.concepts.includes(c));assert.ok(problemConcepts({tags:tagsOfType(c,step)}).includes(c),c);}
  const lacking=Object.fromEntries(EXAM_TYPES.filter(c=>c!=='ordered-structures').map(c=>[c,1]));
  assert.match(plan({},{conceptCounts:lacking}).queries[0].query,/#treeset/);
  assert.ok(prefetchPlan({level:8,purpose:'coding_test',everyType:true}).groups.find(g=>g.concept==='ordered-structures').tags.includes('treeset'));
});

test('one press asks solved.ac at most six times, also while a harder type is opened',()=>{
  for(const n of [0,1,3,6,9])for(const tier of ['bronze3','silver3','gold1','platinum2'])for(const target_date of ['2027-01-02','2027-02-28',null]){
    const counts=Object.fromEntries(EXAM_TYPES.map(c=>[c,c==='tries'?0:n]));
    const p=planBojLaneV4({cache:problems,profile:profile({solvedac_tier:tier,...(target_date?{target_date}:{})}),date:TODAY,conceptCounts:counts});
    assert.ok(p.queries.length>0&&p.queries.length<=6,`${tier} ${n}: ${p.queries.length}`);
  }
  const all=prefetchPlan({level:8,purpose:'coding_test',everyType:true}),most=Math.max(...Object.values(PREFETCH_BY_TIER).map(t=>t.concepts));
  assert.equal(all.concepts.length,most);assert.equal(prefetchPlan({level:16,purpose:'coding_test',everyType:true}).concepts.length,most);
  assert.ok(all.concepts.includes('implementation')&&all.concepts.includes('graph-traversal'));
});

test('the plan keeps the forecast and what v3 would have said, and the screen still gets no chance',()=>{
  const run=(progressionVersion,attempts=[])=>journalPlan({date:TODAY,now:TODAY+'T03:00:00Z',ledger:{attempts,rating_observations:[]},catalog,priorPlans:[],progressionVersion,
    preferences:{weekday_minutes:60,learner_profile:profile({platform_scope:'baekjoon',target_date:'2027-02-28'})},boj:{problems,searches:{}}});
  const now=run('engine-4'),next=now.progression.next;assert.equal(now.progression.policy,LANE_POLICY);assert.equal(next.estimate.p,null);
  assert.ok(next.forecast.p>0.05&&next.forecast.p<0.95);assert.equal(next.forecast.model,LANE_POLICY);assert.ok(!next.reason.includes('%'));
  assert.equal(now.forecast_log.compare.policy,'boj-lane-v3');assert.ok(now.forecast_log.compare.pick.problem_key.startsWith('baekjoon:'));
  const older=run('engine-3');assert.equal(older.progression.policy,'boj-lane-v3');assert.equal('forecast_log' in older,false);assert.equal('forecast' in older.progression.next,false);
  assert.equal(soloChance(8,{mean:8,sd:2}),0.5);assert.ok(soloChance(6,{mean:8,sd:2})>soloChance(10,{mean:8,sd:2}));
});

test('tickets: an update takes back none; from the day after the first v4 plan its level decides',()=>{
  const solve=(id,day)=>({problem_key:'baekjoon:'+id,platform:'baekjoon',completed_on:day,date:day,title:String(id),occurred_at:day+'T00:00:00Z'});
  const observations=[solve(9,'2026-12-01'),solve(10,'2026-12-02'),solve(8,'2026-12-20')],base={observations,cache,profile:profile(),today:TODAY};
  const misses=[5,6,7].map((id,i)=>({id:String(id),date:`2026-12-1${i}`,y:0,minutes:30}));
  const before=drawTickets(base),after=drawTickets({...base,records:misses,v4From:'2026-12-15'});
  assert.equal(before.tickets,2);assert.equal(after.tickets,3,'level 8 is above the level after three misses');
  assert.equal(drawTickets({...base,records:misses,v4From:TODAY}).tickets,2,'nothing before the first v4 plan changes');
  assert.ok(after.levels.baekjoon.level<8);
});

test('pace: new problems of two weeks, at least one a day; the timer asks at 40 minutes and once more',()=>{
  const day=i=>`2026-12-${String(10+i).padStart(2,'0')}`,many=Array.from({length:28},(_,i)=>({key:'baekjoon:'+i,date:day(i%14),y:1}));
  assert.equal(recentPace([],TODAY),1);assert.equal(recentPace(many,TODAY),2);
  assert.deepEqual(checkMinutes(0),[40,70]);assert.deepEqual(checkMinutes(-4),[40]);assert.deepEqual(checkMinutes(8),[40,120]);
});
