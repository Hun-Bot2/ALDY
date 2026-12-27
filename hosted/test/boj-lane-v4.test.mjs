// R52: boj-lane-v4. The level reads what the learner could not solve, a coding-test date spreads the picks over every type,
// and each plan keeps a forecast to compare with later. Problems and records are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogFromData} from '../mastery/catalog.mjs';
import {journalPlan} from '../mastery/journal.mjs';
import {normalizeProfile} from '../core/preferences.mjs';
import {ACTION_COST,COST} from '../core/relay-limits.mjs';
import {BOJ_STEPS,bojLevel,entryOrder,problemConcepts,tagsOfType,tierLevel} from '../mastery/boj-lane.mjs';
import {bojLevelV4,checkMinutes,examPlan,levelReader,nextRound,planBojLaneV4,soloChance,EXAM_TYPES,LANE_POLICY,LEVEL_MODEL} from '../mastery/boj-lane-v4.mjs';
import {bojRecords,firstRecords,planBojDaily,practicePace,recentPace,withSkips} from '../mastery/boj-plan.mjs';
import {skipEntry} from '../mastery/pick-skip.mjs';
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
test('types: each one in reach once, then three times, then six; one with harder problems only waits for the level',()=>{
  const left={...problems},counts={},order=[];
  for(let i=0;i<220;i++){
    const p=plan({},{cache:left,conceptCounts:counts,limit:1}),pick=p.candidates[0];if(!pick)break;
    assert.ok(pick.level>=p.window.lo&&pick.level<=p.window.hi,`level ${pick.level} is outside ${p.window.lo}..${p.window.hi}`);
    order.push(p.exam.each??null);for(const c of pick.concepts)counts[c]=(counts[c]??0)+1;delete left[pick.id];
    if(!order.first&&EXAM_TYPES.every(c=>c==='tries'||counts[c]>=1))order.first=i+1;
  }
  assert.ok(order.first<=27,`every type in reach once after ${order.first} problems`);
  assert.deepEqual([...new Set(order)].slice(0,3),[1,3,6]);assert.ok(order.length>150,'the picks go on');
  assert.ok(EXAM_TYPES.every(c=>counts[c]>=6||c==='tries'),JSON.stringify(EXAM_TYPES.filter(c=>!(counts[c]>=6))));assert.equal(counts.tries??0,0);
  assert.ok(plan({solvedac_tier:'gold3'},{conceptCounts:counts}).steps[0].concepts.includes('tries'),'at Gold 3 its problems are in the window');
});

test('types: with harder problems only on this computer there is no pick, and the search asks inside the window',()=>{
  const few=Object.fromEntries(Object.entries(problems).filter(([,p])=>p.level===13).slice(0,8)),p=plan({},{cache:few});
  assert.deepEqual(p.candidates,[]);assert.ok(p.queries.every(q=>/\*[4-9]\.\./.test(q.query)),JSON.stringify(p.queries.map(q=>q.query)));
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

test('one press asks solved.ac at most six times',()=>{
  for(const n of [0,1,3,6,9])for(const tier of ['bronze3','silver3','gold1','platinum2'])for(const target_date of ['2027-01-02','2027-02-28',null]){
    const counts=Object.fromEntries(EXAM_TYPES.map(c=>[c,c==='tries'?0:n]));
    const p=planBojLaneV4({cache:problems,profile:profile({solvedac_tier:tier,...(target_date?{target_date}:{})}),date:TODAY,conceptCounts:counts});
    assert.ok(p.queries.length>0&&p.queries.length<=6,`${tier} ${n}: ${p.queries.length}`);
  }
  const all=prefetchPlan({level:8,purpose:'coding_test',everyType:true}),most=Math.max(...Object.values(PREFETCH_BY_TIER).map(t=>t.concepts));
  assert.equal(all.concepts.length,most);assert.equal(prefetchPlan({level:16,purpose:'coding_test',everyType:true}).concepts.length,most);
  assert.ok(all.concepts.includes('implementation')&&all.concepts.includes('graph-traversal'));
});

test('search: a type that has no problem at these levels does not hold the place of one that can be filled',()=>{
  // Every type but tries and spanning trees is solved once; those two have no problem in the window of a Silver 3 learner.
  const none=['tries','spanning-trees'],cache=Object.fromEntries(Object.entries(problems).filter(([,p])=>p.level>10||!problemConcepts(p).some(c=>none.includes(c))));
  const counts=Object.fromEntries(EXAM_TYPES.map(c=>[c,none.includes(c)?0:1])),results={},ask=(extra={})=>plan({},{cache,conceptCounts:counts,results,...extra});
  const types=p=>[...new Set(p.queries.map(q=>q.query.replace(/ .*/,'')))],first=ask();
  assert.equal(first.exam.round,1);assert.equal(first.exam.each,3,'the picks go on to the next round');
  assert.equal(types(first)[0],'('+first.steps[0].query_tags.map(t=>'#'+t).join('|')+')','the type worked on');assert.match(types(first)[1],/#mst/,'and one with no problem here');
  for(let day=0;day<3;day++)for(const q of ask().queries)results[q.query]=[];
  assert.ok(!types(ask()).some(q=>/#mst|#trie/.test(q)),'asked once at these levels, not again: '+types(ask()));
  const up=ask({profile:profile({target_date:'2027-02-28',solvedac_tier:'silver1'})});assert.match(types(up).join(),/#mst|#trie/,'other levels are another search');
  // Without a test date too.
  const free=(results={})=>types(plan({target_date:null},{cache,conceptCounts:counts,results}));assert.match(free().join(),/#mst|#trie/);assert.equal(free().length,2);
});

// Learners before a test who solved every type `n` times but one, which has no problem at their level and stays at nothing.
const STUCK=['tries','spanning-trees','string-algorithms'],COUNTS=(stuck,n)=>Object.fromEntries(EXAM_TYPES.map(c=>[c,c===stuck?0:n]));
const eachStuck=run=>{for(const tier of ['bronze3','silver3','gold4'])for(const stuck of STUCK)for(const n of [3,6])
  run({tier,stuck,n,counts:COUNTS(stuck,n),name:`${tier}, ${stuck} at 0, the rest at ${n}`});};
const typesAsked=p=>p.steps.flatMap(s=>s.concepts);
// The types a list of searches can find: one search of a step finds every type whose tags it names.
const typesFound=queries=>EXAM_TYPES.filter(c=>queries.some(q=>problemConcepts({tags:[...q.query.matchAll(/#(\w+)/g)].map(m=>m[1])}).includes(c)));

test('month: a type that stays at nothing keeps no other type out',()=>{
  eachStuck(({tier,counts,name})=>{
    const month=prefetchPlan({level:tierLevel(tier),purpose:'coding_test',everyType:true,conceptCounts:counts});
    assert.equal(month.concepts.length,26,name);assert.ok(month.groups.reduce((n,g)=>n+1+g.bands.length,0)*COST.search<=ACTION_COST.month,name);
  });
  const free=prefetchPlan({level:3,purpose:'coding_test',conceptCounts:COUNTS('tries',3)});assert.equal(free.concepts.length,26,'without a test date too');
});

test('month: all 27 types get their turn, those of the lowest round first',()=>{
  const counts={},met=new Set(),month=()=>prefetchPlan({level:8,purpose:'coding_test',everyType:true,conceptCounts:counts}).concepts;
  assert.ok(!month().includes('tries'),'26 of 27 fit: the last one waits');
  for(let m=0;m<6;m++){
    const now=month();for(const c of now)met.add(c);
    const round=c=>nextRound(counts[c]??0,true),out=EXAM_TYPES.filter(c=>!now.includes(c));
    assert.ok(out.length===1&&EXAM_TYPES.every(c=>round(c)<=round(out[0])),`month ${m+1}: ${out} waits, no type of a later round is fetched before it`);
    for(const c of now)counts[c]=(counts[c]??0)+1; // one problem of each type fetched
    if(m===1)assert.equal(met.size,27,'every type within two months');
  }
});

test('search: a press finds the types whose problems ran out, although one type stays at nothing',()=>{
  for(const target_date of ['2027-02-28',null])eachStuck(({tier,stuck,counts,name})=>{
    const results={},sent=[],ask=(extra={})=>plan({solvedac_tier:tier,target_date},{cache:{},conceptCounts:counts,results,...extra});
    const first=ask();assert.ok(first.queries.length<=6&&typesAsked(first).some(c=>c!==stuck),`${name}: the first press asks for a type that was solved before`);
    for(let day=0;day<BOJ_STEPS.steps.length;day++)for(const q of ask().queries){sent.push(q);results[q.query]=[];}
    const from=target_date?1:entryOrder(tierLevel(tier)),all=EXAM_TYPES.filter(c=>BOJ_STEPS.steps.some(s=>s.coding_test&&s.order>=from&&s.concepts.includes(c)));
    const found=typesFound(sent);assert.deepEqual(all.filter(c=>!found.includes(c)),[],name);
  });
});

test('search: at a new level the types that had no problem are asked again, but on a day without a pick not they alone',()=>{
  // Half the types have no Bronze problem. The rest were solved and ran out; every search was made one level lower.
  const none=EXAM_TYPES.slice(13),counts=Object.fromEntries(EXAM_TYPES.map(c=>[c,none.includes(c)?0:3])),results={};
  for(let day=0;day<40;day++)for(const q of plan({solvedac_tier:'bronze4'},{cache:{},conceptCounts:counts,results}).queries)results[q.query]=[];
  const up=plan({solvedac_tier:'bronze3'},{cache:{},conceptCounts:counts,results});
  assert.ok(typesAsked(up).some(c=>none.includes(c))&&typesAsked(up).some(c=>!none.includes(c)),typesAsked(up).join());
});

test('the goal tier is shown and moves no pick, whatever the learner wrote and whichever sites were chosen',()=>{
  const of=(extra,date=TODAY)=>{const {goal,...rest}=plan(extra,{date,limit:Infinity});return {goal,rest};};
  for(const platform_scope of ['baekjoon','all'])for(const purpose of ['coding_test','contest'])for(const solvedac_tier of ['bronze2','silver3','gold1'])for(const date of [TODAY,'2027-02-20']){
    const base=of({platform_scope,purpose,solvedac_tier},date);assert.equal(base.goal,undefined);
    for(const target_tier of ['bronze5','gold3','ruby1']){
      const p=of({platform_scope,purpose,solvedac_tier,target_tier},date);assert.deepEqual(p.rest,base.rest,[platform_scope,purpose,solvedac_tier,target_tier].join());
      assert.equal(Boolean(p.goal),platform_scope==='baekjoon','shown to those the survey asks');
    }
  }
  assert.deepEqual(of({platform_scope:'baekjoon',target_tier:'gold3'}).goal,{target_level:13,target_name:'Gold III',target_date:'2027-02-28',days_left:67});
  assert.deepEqual(of({platform_scope:'baekjoon',target_tier:'gold3',target_date:null}).goal,{target_level:13,target_name:'Gold III'},'without a date the tier alone');
  assert.equal(of({platform_scope:'baekjoon',target_tier:'gold3'},'2027-02-28').goal,undefined,'the day has come');
});

test('skip: a problem passed over is a miss that counts 1.25 times one not solved, once (R54)',()=>{
  const pass=(id,date)=>({problem_key:'baekjoon:'+id,date,minutes:null}),read=(attempts,passed)=>level(attempts,{records:bojRecords(withSkips(firstRecords(attempts,catalog),passed,catalog))});
  const on='2026-12-20',start=level([]).mean,missed=read([attempt(8,on,'failed')],[]),passed=read([],[pass(8,on)]);
  assert.ok(passed.mean<missed.mean&&missed.mean<start);assert.deepEqual([passed.n,passed.source],[1,'marked_records']);
  const same={...LEVEL_MODEL,skip:1};
  assert.equal(bojLevelV4({records:bojRecords(withSkips([],[pass(8,on)],catalog)),cache,profile:profile(),model:same}).mean,missed.mean,'at weight 1 it is an X');
  // Four passes weigh what five misses weigh.
  const at=(k,skipped)=>levelReader({records:Array.from({length:k},(_,i)=>({id:i,date:on,y:0,level:8,...(skipped?{skipped}:{})})),profile:profile()})().mean;
  assert.equal(at(4,true),at(5,false));
  // One problem, one result: the first. What is recorded the same day stands in its place, as after an X.
  const of=(attempts,passes)=>withSkips(firstRecords(attempts,catalog),passes,catalog).map(r=>[r.date,r.y,r.skipped===true]);
  assert.deepEqual(of([],[pass(8,'2026-12-20'),pass(8,'2026-11-01')]),[['2026-11-01',0,true]],'passed over again a month later');
  for(const kind of ['alone','failed'])assert.deepEqual(of([attempt(8,'2026-12-21',kind)],[pass(8,on)]),[[on,0,true]],kind+' on a later day');
  assert.deepEqual(of([attempt(8,on,'alone')],[pass(8,on)]),[[on,1,false]],'solved the same day after all');
  assert.deepEqual(of([attempt(8,'2026-12-01','alone')],[pass(8,on)]),[['2026-12-01',1,false]],'recorded before');
});

test('skip: it moves the level of the plan from the day it was pressed, also when that was long ago, and is no work done',()=>{
  const day=(date,passes,attempts=[])=>planBojDaily({date,catalog,cache:{problems,searches:{}},preferences:{learner_profile:profile({platform_scope:'baekjoon',target_date:'2027-02-28'})},
    ledger:{attempts,practice_feedback:passes.map(([id,at])=>skipEntry({learnerId:'o',pick:{problem_key:'baekjoon:'+id,snapshot_ref:'j'},id:id+at,at}))}});
  const base=day('2026-12-23',[]),old=[['10003','2026-11-01T03:00:00Z'],['10004','2026-11-02T03:00:00Z']],then=day('2026-12-23',old);
  assert.ok(then.lane.level.mean<base.lane.level.mean,'pressed before the level read them');assert.equal(then.lane.level.n,2);
  assert.deepEqual(day('2026-10-31',old).lane.level,day('2026-10-31',[]).lane.level,'nothing before the day it was pressed');
  assert.deepEqual([then.lane.exam.pace,then.lane.exam.rounds],[base.lane.exam.pace,base.lane.exam.rounds],'neither the pace nor the types solved');
  assert.ok(then.rows.some(r=>r.problem_key==='baekjoon:10003'),'offered again after the cooldown');
});

test('skip: with every problem of a type passed over, the next type gives the problem of the day',()=>{
  const one=(level,tag)=>({title:tag,level,tags:[tag],solved_count:500}),few={1:one(8,'impl'),2:one(8,'string'),...Object.fromEntries(Array.from({length:9},(_,i)=>[10+i,one(8,'dp')]))};
  for(const target_date of ['2027-02-28',null]){
    const rows=ids=>planBojDaily({date:TODAY,catalog,cache:{problems:few,searches:{}},preferences:{learner_profile:profile({platform_scope:'baekjoon',target_date})},
      ledger:{attempts:[],practice_feedback:ids.map(id=>skipEntry({learnerId:'o',pick:{problem_key:'baekjoon:'+id,snapshot_ref:'j'},id:'s'+id,at:TODAY+'T01:00:00Z'}))}}).rows;
    assert.ok(rows([]).some(r=>r.problem_key==='baekjoon:1'));assert.ok(rows([1,2]).length>0,'date '+target_date);assert.ok(rows([1,2]).every(r=>r.concepts.includes('dynamic-programming')));
  }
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

test('tickets: an update takes back none; from the day after the first plan of the new engine its level decides',()=>{
  const solve=(id,day)=>({problem_key:'baekjoon:'+id,platform:'baekjoon',completed_on:day,date:day,title:String(id),occurred_at:day+'T00:00:00Z'});
  const observations=[solve(9,'2026-12-01'),solve(10,'2026-12-02'),solve(8,'2026-12-20')],base={observations,cache,profile:profile(),today:TODAY};
  const misses=[5,6,7].map((id,i)=>({id:String(id),date:`2026-12-1${i}`,y:0,minutes:30}));
  const before=drawTickets(base),after=drawTickets({...base,records:misses,markedFrom:'2026-12-15'});
  assert.equal(before.tickets,2);assert.equal(after.tickets,3,'level 8 is above the level after three misses');
  assert.equal(drawTickets({...base,records:misses,markedFrom:TODAY}).tickets,2,'nothing before that plan changes');
  assert.ok(after.levels.baekjoon.level<8);
  // A problem passed over as too hard (R54) works as a miss: the days after get easier to beat, nothing is taken back.
  const passed=drawTickets({...base,records:misses.map(m=>({...m,skipped:true})),markedFrom:'2026-12-15'});
  assert.equal(passed.tickets,3);assert.ok(passed.levels.baekjoon.level<=after.levels.baekjoon.level);
  // Without a day the level comes from all records.
  assert.equal(drawTickets({...base,today:null}).levels.baekjoon.level,before.levels.baekjoon.level);
  assert.equal(drawTickets({...base,records:misses,markedFrom:'2026-12-15',today:null}).levels.baekjoon.level,after.levels.baekjoon.level);
});

test('types: without a test date a step that teaches two asks only for the one still missing',()=>{
  const counts=Object.fromEntries(BOJ_STEPS.steps.flatMap(s=>s.concepts).map(c=>[c,3])),two=BOJ_STEPS.steps.find(s=>s.title==='집합과 맵');
  assert.deepEqual(two.concepts,['arrays-hashing','ordered-structures']);counts['ordered-structures']=0;
  const cache={};for(let i=0;i<40;i++)cache[2000+i]={title:'h',level:8,tags:['hashset'],solved_count:90000};
  cache[3000]={title:'o',level:8,tags:['treeset'],solved_count:100};
  const plan=(more={})=>planBojLaneV4({cache,profile:{purpose:'contest',solvedac_tier:'silver3'},conceptCounts:{...counts,...more},date:'2026-12-24',limit:Infinity});
  assert.deepEqual(plan().candidates.map(c=>c.id),[3000]);
  assert.ok(plan({'ordered-structures':3}).candidates.some(c=>c.id===2000),'the next round begins with every type at three');
});

test('level: a Codeforces rating starts at the level measured for it, not at the row of the community table',()=>{
  const start=(rating,extra={})=>bojLevelV4({profile:normalizeProfile({purpose:'coding_test',self_ratings:{codeforces:rating},answered_at:TODAY+'T00:00:00Z',...extra})});
  assert.deepEqual([1200,1300,1500,1750,2000,2600].map(r=>start(r).level),[9,9,11,13,15,21]);
  assert.deepEqual([start(1500).source,start(1500).sd],['codeforces_rating',2.7]);
  assert.deepEqual([start(1199).level,start(1199).source],[7,'community_correspondence'],'below 1200 nothing was decided');
  assert.equal(start(1500,{solvedac_tier:'silver3'}).source,'self_report','a tier comes first');
  assert.equal(bojLevel({profile:{self_ratings:{codeforces:1500}}}).level,17,'the older engines keep the table');
  assert.equal(start(4000).level,30);assert.equal(start(1500,{self_level:1}).level,6,'the answer about confidence moves it as before');
});

test('level: a learner who goes on solving gets harder problems, one who does not gets easier ones',()=>{
  const day=i=>new Date(Date.UTC(2026,8,1)+i*864e5).toISOString().slice(0,10),row=(i,k,level,y)=>({id:`${i}-${k}`,date:day(i),y,level});
  const read=rows=>levelReader({records:rows,cache:Object.fromEntries(rows.map(r=>[r.id,{level:r.level}])),profile:profile({solvedac_tier:'silver1'})})().mean;
  const steady=Array.from({length:60},(_,i)=>[row(i,0,10,1),row(i,1,10,0)]).flat();assert.ok(Math.abs(read(steady)-10)<0.3,'half solved: the level stays');
  for(const [y,sign] of [[1,1],[0,-1]]){
    const rows=[...steady];let last=read(rows);
    for(let week=0;week<4;week++){for(let i=0;i<14;i++)rows.push(row(60+7*week+(i>>1),i%2,Math.round(last),y));const now=read(rows);assert.ok(sign*(now-last)>0.3,`${y}: ${last} to ${now}`);last=now;}
  }
});

test('pace: a starting value, then what the last 28 days show; the timer asks at 40 minutes and once more, sooner on an easy problem',()=>{
  const ago=n=>new Date(Date.parse(TODAY)-n*864e5).toISOString().slice(0,10),daily=(days,each)=>Array.from({length:days*each},(_,i)=>({key:'baekjoon:'+i,date:ago(1+i%days),y:1}));
  assert.equal(recentPace([],TODAY),1);assert.equal(recentPace(daily(28,2),TODAY),(7+56)/35);assert.equal(recentPace(daily(7,5),TODAY),3,'seven days of five');
  assert.equal(recentPace([...daily(7,5),{key:'x',date:TODAY,y:1}],TODAY),3,'today is not over');
  assert.ok(recentPace([{key:'x',date:ago(200),y:1}],TODAY)<0.3,'a learner on a break has less than one a day');
  const tried=(days,each,outcome='reported_completion')=>daily(days,each).map(r=>({problem_key:r.key,outcome,recorded_outcome:outcome,study:{completed_on:r.date}}));
  const of=(tier,minutes=60)=>({learner_profile:{solvedac_tier:tier},weekday_minutes:minutes});
  assert.deepEqual(['bronze5','silver1','gold3','platinum5','ruby1',undefined].map(t=>practicePace([],TODAY,of(t))),[5,3,2,1,1,3]);
  assert.equal(practicePace([],TODAY,of('gold3',120)),4,'twice the minutes');
  assert.equal(practicePace(tried(10,1),TODAY,of('silver1')),19/13);assert.equal(practicePace(tried(10,8),TODAY,of('silver1')),89/13);
  assert.equal(practicePace(tried(10,8,'failed'),TODAY,of('silver1')),89/13,'a problem not solved is a problem done');
  assert.equal(practicePace(tried(10,8).map(a=>({...a,study:{completed_on:ago(40)}})),TODAY,of('silver1')),3,'older days do not count');
  assert.deepEqual([0,1,8].map(gap=>checkMinutes(gap)),[[40,70],[40,90],[40,120]]);
  assert.deepEqual([-2,-3,-4,-12].map(gap=>checkMinutes(gap)),[[40],[35],[25],[25]],'four in five are done before a company test would end');
  assert.deepEqual([0,-2,-4].map(gap=>checkMinutes(gap,'contest')),[[70],[45],[25]],'one time for every problem without a company test');
});
