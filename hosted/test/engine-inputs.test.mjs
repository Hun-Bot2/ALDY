// Self-check of the recommendation engine's inputs. It runs in CI and before every installer is built, and needs no one
// to look at a screen. Four questions:
//  1 connection  does every survey answer reach the engine, and does the form offer exactly the values the engine knows?
//  2 agreement   do the survey, the dashboard and both engines count the same days and levels?
//  3 logic       do the weekly points lead to the target, for any length, day and hour, and never to easier problems?
//  4 the plan    are scores the sum of their parts, and are solved or out-of-scope problems left out?
//  5 the records do synced solves, official ratings, a placement test and Baekjoon records count, and do picks never run out?
// A new survey answer fails here until EFFECTS says what it changes. Problems are made up; no learner data is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalogFromData} from '../mastery/catalog.mjs';
import {planEngine4,CODING_TEST_ATCODER_MAX,GOAL_PACE_BAND} from '../mastery/engine-1.mjs';
import {bojLevel,laneGoal,levelWindow,planBojLane as planBojLaneV3,tierLevel,BOJ_STEPS,CONFIDENCE_OFFSET} from '../mastery/boj-lane.mjs';
import {bojLevelV4,planBojLaneV4 as planBojLane} from '../mastery/boj-lane-v4.mjs';
import {gapAtStart} from '../mastery/placement.mjs';
import {bojRecords,firstRecords,planBojDaily} from '../mastery/boj-plan.mjs';
import {prefetchPlan} from '../mastery/boj-prefetch.mjs';
import {skipEntry} from '../mastery/pick-skip.mjs';
import {bojRecommendations} from '../solvedac-boj.mjs';
import {conceptPlan} from '../mastery/goal-plan.mjs';
import {ENGINE_POLICY_FILES,journalPlan} from '../mastery/journal.mjs';
import {goalSummary} from '../public/learning-data.mjs';
import {addMonths,daysUntil,TIER_FAMILIES} from '../../desktop/ui/profile-survey.mjs';
import {BREAK_LENGTHS,PLATFORM_SCOPES,PROFILE_KEYS,PROFILE_LEVELS,PROFILE_PURPOSES,SOLVEDAC_TIERS,DEFAULT_REVIEW,normalizePreferences,
  normalizeProfile,normalizeReview} from '../core/preferences.mjs';
import curriculum from '../mastery/interview-curriculum.v1.json' with {type:'json'};

const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const html=read('desktop/ui/index.html'),tools=read('desktop/ui/tools.mjs');
const TODAY='2026-12-21',NOW='2026-12-21T03:00:00.000Z',DAY=86400000;
const addDays=(day,n)=>new Date(Date.parse(day)+n*DAY).toISOString().slice(0,10);

const CORE=curriculum.concept_order.slice(0,4),concepts=[...CORE,'fx-outside-interview'];
const problems=Array.from({length:150},(_,i)=>{
  const cf=i%2===0,id=cf?`${i+1}/A`:`abc${String(i).padStart(3,'0')}`;
  return {key:cf?`codeforces:${i+1}A`:`atcoder:${id}_a`,platform:cf?'codeforces':'atcoder',title:'P'+i,
    url:cf?`https://codeforces.com/problemset/problem/${id}`:`https://atcoder.jp/contests/${id}/tasks/${id}_a`,
    difficulty_kind:cf?'cf_rating':'atc_irt',difficulty_value:(cf?800:0)+i*16,tags:[],concepts:[{id:concepts[i%5],status:'approved'}],
    eligible:true,status:'active',access:'free',contest_date:'2026-10-01'};
});
const catalog=catalogFromData({version:'fx',problems,concepts:concepts.map(id=>({id,label:id}))});
const tags=[...new Set(BOJ_STEPS.steps.flatMap(s=>s.query_tags))];
const boj={searches:{},problems:Object.fromEntries(Array.from({length:600},(_,i)=>
  [String(1000+i),{title:'B'+i,level:1+i%30,tags:[tags[i%tags.length]],solved_count:100+i}]))};
const profile=extra=>normalizeProfile({purpose:'contest',answered_at:NOW,...extra});
const engine=(extra,{date=TODAY,attempts=[]}={})=>planEngine4({date,ledger:{attempts,rating_observations:[]},catalog,
  preferences:{learner_profile:profile(extra)},includeCandidates:true});
const lane=(extra,date=TODAY)=>planBojLane({cache:boj.problems,profile:profile(extra),date,order:'score',limit:16});
// Six solves the learner marked for review.
const toReview=Array.from({length:6},(_,i)=>({id:'r'+i,problem_key:`codeforces:${2*i+1}A`,outcome:'independent',recorded_outcome:'independent',
  occurred_at:'2026-12-10T03:00:00Z',recorded_at:'2026-12-10T03:00:00Z',study:{concepts:[],completed_on:'2026-12-10',review_needed:true}}));
const planOf=(extra,{minutes=120,attempts=[]}={})=>journalPlan({date:TODAY,now:NOW,ledger:{attempts,rating_observations:[]},catalog,priorPlans:[],
  progressionVersion:'engine-4',preferences:{weekday_minutes:minutes,learner_profile:profile(extra)},boj}),slots=(...x)=>planOf(...x).slots;
const day=extra=>slots(extra).map(s=>s.problem_key);
const order=plan=>plan.recommendation_candidates.map(r=>[r.problem_key,r.benefit_proxy]);
const picks=plan=>plan.candidates.map(r=>[r.problem_key,r.score]);
const goalCf={self_ratings:{codeforces:1200},target_ratings:{codeforces:1800},target_date:'2027-12-21'};
const goalBoj={platform_scope:'baekjoon',solvedac_tier:'silver3',target_tier:'gold3',target_date:'2027-06-21'};

// Every survey answer → what it must change ([one answer, another answer, what is compared]), or 'record' when it is kept only.
const EFFECTS={
  schema_version:'record',
  goal_text:'record', // the learner's own words
  truthful_consent:'record',
  purpose:[{purpose:'contest'},{purpose:'coding_test'},x=>order(engine({self_ratings:{atcoder:1700},...x}))],
  self_level:[{self_level:1},{self_level:5},x=>picks(lane({solvedac_tier:'gold5',...x}))],
  self_ratings:[{self_ratings:{codeforces:1000}},{self_ratings:{codeforces:1700}},x=>order(engine(x))],
  solvedac_tier:[{solvedac_tier:'silver5'},{solvedac_tier:'platinum3'},x=>[order(engine(x)),picks(lane(x))]],
  target_ratings:[{target_ratings:{codeforces:1300}},{target_ratings:{codeforces:2100}},x=>order(engine({...goalCf,...x}))],
  // Shown on the goal line; the problems follow the level of today (R38).
  target_tier:[{target_tier:'silver2'},{target_tier:'platinum1'},x=>goalSummary(planOf({...goalBoj,...x}),TODAY).tier],
  target_date:[{target_date:'2027-01-21'},{target_date:'2028-12-21'},x=>order(engine({...goalCf,...x}))],
  answered_at:[{answered_at:NOW},{answered_at:'2026-06-21T03:00:00.000Z'},x=>order(engine({...goalCf,target_date:'2027-03-21',...x}))],
  platform_scope:[{platform_scope:'all'},{platform_scope:'baekjoon'},x=>day(x)],
  break_length:[{break_length:'none'},{break_length:'gt1y'},x=>gapAtStart(profile(x),TODAY).category],
  last_unaided_solve:[{last_unaided_solve:'2026-12-20'},{last_unaided_solve:'2026-03-01'},x=>gapAtStart(profile(x),TODAY).category],
};

test('connection: every survey answer changes what it is for, or is declared as kept only',()=>{
  assert.deepEqual(Object.keys(EFFECTS).sort(),[...PROFILE_KEYS].sort(),'say in EFFECTS what the new answer changes');
  for(const [key,effect] of Object.entries(EFFECTS)){
    if(effect==='record')continue;
    const [a,b,view]=effect;assert.deepEqual(view(a),view(a),`${key}: the same answer gives the same plan`);
    assert.notDeepEqual(view(a),view(b),`${key}: the engine does not use this answer`);
  }
  for(const kept of [{goal_text:'x'},{truthful_consent:true}])
    assert.deepEqual([order(engine({...goalCf,...kept})),picks(lane({...goalBoj,...kept}))],[order(engine(goalCf)),picks(lane(goalBoj))]);
  const byTestDay=target_date=>lane({...goalBoj,purpose:'coding_test',target_date}).steps.map(s=>s.concepts);
  assert.notDeepEqual(byTestDay('2026-12-28'),byTestDay('2027-12-21'),'before a coding test the date decides which types come first');
  assert.deepEqual(picks(lane({...goalBoj,target_tier:'platinum1'})),picks(lane({...goalBoj,target_tier:null})),'a goal tier moves no pick');
  const reviews=minutes=>slots({},{minutes,attempts:toReview}).filter(s=>s.kind==='review').length;
  assert.deepEqual([reviews(30),reviews(120)],[1,4],'the daily minutes set how many reviews fit');
});

// The review settings of 학습 관리 › 학습 계획 (R49), as the plan of a stored day sees them.
test('connection: every review setting changes the reviews of the day, and none of them the new problems',()=>{
  const cfOf=i=>`codeforces:${2*i+1}A`,mark=(i,on,review_needed)=>({...toReview[i],id:`m${i}${on}`,occurred_at:on+'T03:00:00Z',recorded_at:on+'T03:00:00Z',
    study:{concepts:[],completed_on:on,review_needed}});
  const attempts=[mark(0,'2026-12-16',true),mark(1,'2026-12-18',true),mark(2,'2026-12-20',true),mark(3,'2026-12-10',true),mark(3,'2026-12-17',false)];
  const planned=(review,keep=null)=>{
    const p=journalPlan({date:TODAY,now:NOW,ledger:{attempts,rating_observations:[]},catalog,priorPlans:[],progressionVersion:'engine-4',keep,
      preferences:{weekday_minutes:240,learner_profile:profile({}),...(review?{review:normalizeReview(review)}:{})}});
    return {plan:p,reviews:p.slots.filter(s=>s.kind==='review').map(s=>s.review_of),rest:p.slots.filter(s=>s.kind!=='review').map(s=>s.problem_key)};
  };
  const base=planned(null);assert.equal(base.reviews.length,4);
  assert.deepEqual(planned({}),base,'the defaults are what the engine does without settings');
  for(const [key,value,expected] of [['per_day',1,[cfOf(2)]],['per_day',0,[]],['same_after',4,[cfOf(0),cfOf(3)]],['similar_after',10,[cfOf(2),cfOf(1),cfOf(0)]],
    ['order','waiting',[cfOf(0),cfOf(1),cfOf(3),cfOf(2)]]]){
    assert.ok(key in DEFAULT_REVIEW);const p=planned({[key]:value},base.plan);
    assert.deepEqual(p.reviews,expected,key);assert.deepEqual(p.rest,base.rest,key+' changes only reviews');
  }
  for(const bad of [{per_day:11},{per_day:-1},{per_day:1.5},{same_after:0},{similar_after:2},{order:'x'},{other:1},[],null])
    assert.throws(()=>normalizePreferences({review:bad}),/review settings/,JSON.stringify(bad));
  assert.deepEqual(normalizePreferences({review:{per_day:2}}).review,{...DEFAULT_REVIEW,per_day:2});assert.ok(!('review' in normalizePreferences({})));
});

// 어려워서 넘길래요 (R54).
test('connection: a problem passed over gives way to another, lowers the level a little more than an X, and leaves the other pick alone',()=>{
  const skip=key=>skipEntry({learnerId:'o',pick:{problem_key:key,snapshot_ref:'journal-a'},id:'s'+key,at:NOW});
  const planned=(extra,skipped=[],attempts=[])=>journalPlan({date:TODAY,now:NOW,ledger:{attempts,rating_observations:[],practice_feedback:skipped.map(skip)},catalog,
    priorPlans:[],progressionVersion:'engine-4',preferences:{weekday_minutes:120,learner_profile:profile(extra)},boj});
  const keys=plan=>plan.slots.map(s=>s.problem_key),level=plan=>plan.forecast_log.level;
  for(const extra of [{platform_scope:'baekjoon',solvedac_tier:'silver3'},{purpose:'coding_test',solvedac_tier:'gold5'}]){
    const base=planned(extra),[first]=keys(base),rows=base.progression.recommendation_candidates.map(r=>r.problem_key),then=planned(extra,[first]);
    assert.equal(rows[0],first);assert.ok(keys(then)[0]&&keys(then)[0]!==first);
    assert.ok(!then.progression.recommendation_candidates.some(r=>r.problem_key===first));
    let last=base;
    for(let n=0,out=[];n<4;n++){
      out.push(keys(last)[0]);const now=planned(extra,out);assert.ok(keys(now)[0]&&!out.includes(keys(now)[0]));
      assert.ok(level(now).mean<level(last).mean,'press '+n);last=now;
    }
    const failed=[{id:'x',problem_key:first,outcome:'failed',recorded_outcome:'failed',occurred_at:NOW,recorded_at:NOW,study:{concepts:[],record_date:TODAY,completed_on:null,review_needed:null}}];
    const missed=level(planned(extra,[],failed)).mean;assert.ok(level(then).mean<missed&&missed<level(base).mean,'R52, R54');
  }
  const both=planned({}),[bojPick,cfPick]=keys(both);assert.match(bojPick+cfPick,/^baekjoon:.*(codeforces|atcoder):/);
  const noBoj=keys(planned({},[bojPick])),noCf=keys(planned({},[cfPick]));
  assert.ok(noBoj[0]!==bojPick&&noBoj[1]===cfPick);assert.ok(noCf[0]===bojPick&&noCf[1]!==cfPick);
  // The Baekjoon list of the dashboard agrees with the plan.
  const list=exclude=>bojRecommendations({cache:{...boj,searches:{}},solves:[],profile:profile({solvedac_tier:'silver3'}),date:TODAY,exclude}),shown=list([]);
  const less=list([shown.candidates[0].problem_key.slice(9)]);
  assert.deepEqual(less.level,shown.level);assert.deepEqual(less.steps,shown.steps,'the types to fill stay');
  assert.ok(!less.candidates.some(c=>c.problem_key===shown.candidates[0].problem_key));assert.equal(less.candidates.length,shown.candidates.length);
});

test('connection: the form sends every answer and offers exactly the values the engine knows',()=>{
  const start=tools.indexOf('const learner_profile = {'),sent=tools.slice(start,tools.indexOf('};',start)).replace(/\/\/.*/g,'')+',';
  for(const key of PROFILE_KEYS)assert.match(sent,new RegExp(`[{,]\\s*${key}\\s*[:,]`),`the survey does not send ${key}`);
  const offered=name=>[...html.matchAll(new RegExp(`name="${name}" value="([^"]*)"`,'g'))].map(m=>m[1]).filter(Boolean).sort();
  for(const [name,known] of [['purpose',PROFILE_PURPOSES],['platform_scope',PLATFORM_SCOPES],['self_level',PROFILE_LEVELS],['break_length',BREAK_LENGTHS]])
    assert.deepEqual(offered(name),[...known].map(String).sort(),name);
  const tiers=['unrated',...TIER_FAMILIES.flatMap(([f])=>[5,4,3,2,1].map(n=>f+n)),'master'];
  assert.deepEqual([...SOLVEDAC_TIERS].sort(),[...tiers].sort());
  assert.deepEqual(tiers.map(tierLevel),tiers.map((_,i)=>i),'tiers are 0 to 31 in order');
  assert.deepEqual(Object.keys(CONFIDENCE_OFFSET).map(Number),[...PROFILE_LEVELS]);
});

// The presets of the form, and lengths around the edges: one day, a week, 26 weeks (an old limit), two years.
const presets=[...html.matchAll(/data-months="(\d+)"/g)].map(m=>addMonths(TODAY,Number(m[1])));
const targets=[...new Set([...presets,...[1,6,7,8,30,181,182,183,189,365,730].map(n=>addDays(TODAY,n))])];
// Saved around the change of day: 00:30, 08:59, 09:00 and 23:59 in Korea are all TODAY there.
const saves=['2026-12-20T15:30:00.000Z','2026-12-20T23:59:00.000Z','2026-12-21T00:00:00.000Z','2026-12-21T14:59:00.000Z'];

test('agreement: the survey, the dashboard and both engines count the same days, from the day saved in Korea',()=>{
  assert.ok(presets.length>=5);
  for(const target_date of targets)for(const answered_at of saves){
    const cf=engine({...goalCf,target_date,answered_at}).goal,b=lane({...goalBoj,target_date,answered_at}).goal,at=target_date+' saved '+answered_at;
    const shown=daysUntil(target_date,TODAY);
    assert.deepEqual([cf.days_left,b.days_left,goalSummary({progression:{profile:profile({target_date})}},TODAY).dday],[shown,shown,shown],at);
    assert.equal(cf.anchored_on,TODAY,at);
  }
});

test('logic: every week up to the target has a point, the points rise to the target and end on it',()=>{
  for(const target_date of targets){
    const days=daysUntil(target_date,TODAY),cf=[],bj=[];
    for(let n=0;n<days;n+=n+7<days?7:Math.max(1,days-1-n)){
      const date=addDays(TODAY,n),g=engine({...goalCf,target_date},{date}).goal,p=profile({...goalBoj,target_date});
      assert.ok(Number.isFinite(g?.this_week_common),`${target_date}: no weekly point on ${date}`);cf.push(g.this_week_common);
      bj.push(laneGoal({profile:p,level:tierLevel('silver3'),window:{lo:1,hi:30},date}).week_level);
    }
    for(const path of [cf,bj])assert.deepEqual(path,[...path].sort((a,b)=>a-b),`${target_date}: the path goes back`);
    assert.equal(cf.at(-1),1800,`${target_date}: the last week is not the target`);assert.equal(bj.at(-1),tierLevel('gold3'),target_date);
  }
  assert.equal(engine(goalCf,{date:goalCf.target_date}).goal,undefined,'no goal on or after its day');
});

test('logic: a goal starts where the learner is, and one already reached never leads to easier problems',()=>{
  const start=x=>engine({target_ratings:{codeforces:1800},target_date:'2027-12-21',...x}).goal;
  assert.deepEqual([start({}).start_source,start({solvedac_tier:'gold1'}).start_source],['default','survey_tier']);
  assert.equal(start({solvedac_tier:'gold1',self_ratings:{codeforces:1500}}).start_common,1500,'the learner\'s own rating comes first');
  assert.ok(start({solvedac_tier:'gold1'}).start_common>start({solvedac_tier:'silver1'}).start_common);
  for(const date of [TODAY,'2027-06-21','2027-12-20'])
    assert.equal(engine({self_ratings:{codeforces:1800},target_ratings:{codeforces:1200},target_date:'2027-12-21'},{date}).goal.this_week_common,1800);
});

test('logic: a stronger answer never gives an easier level or easier problems',()=>{
  const rising=(xs,name)=>assert.ok(xs.every((x,i)=>i===0||x>=xs[i-1]),`${name}: ${xs}`);
  const middle=rows=>{const d=rows.slice(0,10).map(r=>r.difficulty??r.level).sort((a,b)=>a-b);return d[Math.floor(d.length/2)];};
  const cfOnly=x=>middle(engine(x).recommendation_candidates.filter(r=>r.platform==='codeforces'));
  rising([900,1200,1500,1800].map(codeforces=>cfOnly({self_ratings:{codeforces}})),'rating');
  for(const base of [{},{solvedac_tier:'gold5'},{self_ratings:{codeforces:1400}}]){
    const levels=PROFILE_LEVELS.map(self_level=>bojLevel({profile:profile({...base,self_level})}).level);
    rising(levels,'start level');assert.ok(levels.at(-1)>levels[0],'the start level counts, with or without a tier: '+JSON.stringify(base));
  }
  const tiers=SOLVEDAC_TIERS.filter(t=>tierLevel(t)>0).sort((a,b)=>tierLevel(a)-tierLevel(b));
  rising(tiers.map(solvedac_tier=>bojLevel({profile:profile({solvedac_tier})}).level),'tier');
  rising(['silver5','gold5','platinum5'].map(solvedac_tier=>middle(lane({solvedac_tier}).candidates)),'Baekjoon problems by tier');
});

test('the plan: scores are the sum of their parts, in order, and leave out what is solved or out of scope',()=>{
  const solved='codeforces:21A',attempts=[{id:'s',problem_key:solved,outcome:'independent',recorded_outcome:'independent',
    occurred_at:'2026-12-10T03:00:00Z',recorded_at:'2026-12-10T03:00:00Z',study:{concepts:[],completed_on:'2026-12-10',review_needed:false}}];
  for(const purpose of PROFILE_PURPOSES)for(const goal of [{},goalCf]){
    const rows=engine({purpose,self_ratings:{codeforces:1200,atcoder:1600},...goal},{attempts}).recommendation_candidates,at=purpose+(goal.target_date?' with a goal':'');
    assert.ok(rows.length>0,at);
    for(const r of rows){
      const c=r.components,w=r.weights,sum=w.challenge_fit*c.D+w.information*c.I+w.coverage*c.C+w.follow_up*c.F+w.continuity*c.K+(w.goal??0)*(c.G??0);
      assert.ok(Math.abs(sum-r.benefit_proxy)<1e-12,`${at}: ${r.problem_key} is not the sum of its parts`);
      for(const [name,v] of Object.entries(c))assert.ok(v>=0&&v<=1,`${at}: ${name}=${v}`);
      assert.equal('G' in c,Boolean(goal.target_date),at);assert.notEqual(r.problem_key,solved,at);
      if(purpose!=='contest')assert.ok(!r.concepts.includes('fx-outside-interview'),at);
      if(purpose==='coding_test'&&r.platform==='atcoder')assert.ok(r.difficulty<=CODING_TEST_ATCODER_MAX,at);
    }
    const scores=rows.map(r=>r.benefit_proxy);assert.deepEqual(scores,[...scores].sort((a,b)=>b-a),at);
  }
  for(const purpose of PROFILE_PURPOSES)for(const tier of ['bronze5','silver3','gold1','platinum1','ruby1']){
    const plan=lane({purpose,solvedac_tier:tier}),range=levelWindow(tierLevel(tier),purpose);
    assert.ok(range.lo<=range.hi);assert.ok(plan.candidates.every(r=>r.level>=range.lo&&r.level<=range.hi),`${purpose} ${tier}`);
  }
  assert.ok(day({platform_scope:'baekjoon'}).every(key=>key.startsWith('baekjoon:')));
  assert.ok(GOAL_PACE_BAND>0);
});

// A solve as each source records it: synced from the judge (no log row), or a log row with its Review mark.
const synced=(problem_key,day)=>({id:`subday:${problem_key}:${day}`,problem_key,outcome:'independent',recorded_outcome:'reported_completion',
  occurred_at:day+'T03:00:00Z',recorded_at:'2026-12-20T03:00:00Z',accepted_at:day+'T03:00:00Z',evidence_source:'platform_submission'});
const logged=(problem_key,day,study={})=>({id:`log:${problem_key}:${day}`,problem_key,outcome:'independent',recorded_outcome:'independent',
  occurred_at:day+'T03:00:00Z',recorded_at:day+'T03:00:00Z',evidence_source:'git',study:{concepts:[],completed_on:day,review_needed:false,...study}});
const toTarget={target_ratings:{codeforces:2400},target_date:'2027-12-21'};
const goalOf=(attempts,{extra={},ratings=[],cache=null,date=TODAY}={})=>planEngine4({date,ledger:{attempts,rating_observations:ratings},catalog,
  preferences:{learner_profile:profile({...toTarget,...extra})},boj:cache}).goal;
const ratedOn=(day,rating)=>({entry_id:'r'+day,occurred_at:day+'T00:00:00Z',recorded_at:'2026-12-20T00:00:00Z',payload:{platform:'codeforces',rating}});

test('the records: a goal starts from the official rating, then synced and Baekjoon solves, before any default',()=>{
  const hard=problems.filter(p=>p.platform==='codeforces'&&p.difficulty_value>=1600&&p.difficulty_value<=2000);
  const g=goalOf(hard.map(p=>synced(p.key,'2026-11-01')));
  assert.equal(g.start_source,'records');assert.ok(g.start_common>=1600,'synced solves say where the learner is: '+g.start_common);
  assert.ok(g.concepts.some(c=>['learning','reached','plateau'].includes(c.status)),'synced solves count as concept records (R36)');
  const rated=goalOf([],{ratings:[ratedOn('2026-10-01',1500),ratedOn('2026-11-01',1700)],extra:{self_ratings:{codeforces:1000}}});
  assert.deepEqual([rated.start_source,rated.start_common],['official_rating',1700],'the official rating comes before the survey (R29)');
  assert.equal(goalOf([],{ratings:[ratedOn('2026-11-01',1700),ratedOn('2027-02-01',1900)],date:'2027-03-01'}).start_common,1700,'the path keeps the rating of the day it was saved');
  const plat=Object.entries(boj.problems).filter(([,p])=>p.level===18).slice(0,10).map(([id])=>logged('baekjoon:'+id,'2026-12-01',{title:'x'}));
  assert.equal(goalOf(plat,{cache:boj}).start_source,'records','Baekjoon solves count through the common scale (R33)');
});

test('the records: a goal prefers what can be learned now over locked and already reached concepts, in any order',()=>{
  const targets=ids=>({concepts:ids.map(id=>({id,weight:0.25,target_difficulty:1500}))}),none={concepts:{}};
  const by=ids=>conceptPlan(targets(ids),none,1200).map(c=>[c.id,c.priority]).sort((a,b)=>a[0].localeCompare(b[0]));
  assert.deepEqual(by(['shortest-paths','graph-traversal','stacks-queues']),by(['stacks-queues','graph-traversal','shortest-paths']));
  const g=goalOf([]);assert.ok(g.concepts.some(c=>c.status==='frontier'&&c.priority===1),JSON.stringify(g.concepts));
  for(const c of g.concepts)if(['locked','reached'].includes(c.status))assert.equal(c.priority,0,c.id);
});

test('the records: a placement test counts until three newer solves, and older or tested problems do not replace it',()=>{
  const at='2026-12-15T05:00:00.000Z',items=[16,17,18,19,20].map((level,i)=>({problem_id:String(1000+level-1+30*i),level,answer:'solved',at}));
  const startPoint={placement:{started_at:at,finished_at:at,prior_level:15,prior_source:'self_report',current:null,items}};
  const easy=Object.entries(boj.problems).filter(([,p])=>p.level===3).map(([id])=>id);
  const level=solves=>bojLevel({solves,cache:boj.problems,startPoint}).source;
  const on=(ids,date)=>ids.map(id=>({id,date}));
  assert.equal(level(on(easy.slice(0,5),'2025-03-01')),'placement','solves from before the test');
  assert.equal(level(on(items.map(i=>i.problem_id),'2026-12-15')),'placement','the test\'s own problems, copied into the log');
  assert.equal(level(on(easy.slice(0,3),'2026-12-16')),'recorded_solves','three new solves (R37)');
});

test('the records: the goal path of boj-lane-v3 keeps its start when the learner improves',()=>{
  const ids=Object.entries(boj.problems).filter(([,p])=>p.level===10).slice(0,4).map(([id])=>({id,date:'2027-06-01'}));
  const p=profile({target_tier:'gold1',target_date:'2027-12-21'});
  const goal=planBojLaneV3({cache:boj.problems,solves:ids,profile:p,date:'2027-06-20'}).goal;
  assert.equal(goal.start_level,6,'the level on the day the goal was saved');assert.equal(goal.week_level,10,'half-way from 6 to 15, not from today\'s 10');
});

test('the records: each way of marking a Baekjoon problem moves the level its own way, and the plan reads the same level (R52)',()=>{
  const rows=(result,study={})=>[11,12,13].map(i=>{const id=Object.keys(boj.problems).filter(k=>boj.problems[k].level===8)[i-11];
    return {id:'b'+i,problem_key:'baekjoon:'+id,outcome:result,recorded_outcome:result,occurred_at:'2026-12-19T03:00:00Z',recorded_at:'2026-12-19T03:00:00Z',
      ...(study.minutes?{self_minutes:study.minutes}:{}),study:{concepts:[],completed_on:'2026-12-19',...study}};});
  const at=attempts=>{
    const plan=planBojDaily({date:TODAY,ledger:{attempts,rating_observations:[]},catalog,preferences:{learner_profile:profile({solvedac_tier:'silver3'})},cache:boj});
    const records=bojRecords(firstRecords(attempts,catalog)),solves=attempts.filter(a=>a.outcome!=='failed').map(a=>({id:a.problem_key.split(':')[1],date:'2026-12-19'}));
    assert.deepEqual(plan.lane.level.mean,bojLevelV4({records,solves,cache:boj.problems,profile:profile({solvedac_tier:'silver3'})}).mean);
    return plan.lane.level.mean;
  };
  const start=at([]),alone=at(rows('independent',{review_needed:false})),helped=at(rows('independent',{review_needed:true})),missed=at(rows('failed'));
  assert.equal(start,8);assert.ok(alone>start);assert.ok(helped<start);assert.equal(missed,helped,'R48: both are "not solved alone"');
  assert.equal(at(rows('independent')),start,'R36: an unmarked solve says nothing about solving alone');
  assert.equal(at(rows('failed',{minutes:90})),missed,'minutes are kept, not used');
});

test('the plan: Baekjoon picks do not run out while fetched problems are left',()=>{
  const cache={searches:{},problems:Object.fromEntries(Array.from({length:60},(_,i)=>[String(5000+i),{title:'M'+i,level:8+i%6,tags:['sort'],solved_count:100+i}]))};
  const prefs={learner_profile:profile({solvedac_tier:'gold5'})},ask=(priorPlans,date,limit)=>planBojDaily({date,ledger:{attempts:[]},catalog,preferences:prefs,priorPlans,cache,limit});
  assert.equal(ask([],TODAY,999).rows.length,60);assert.equal(ask([],TODAY).rows.length,16,'a plan keeps 16');
  const prior=[],seen=new Set();
  for(let n=0;n<29;n++){
    const date=addDays(TODAY,n),key=ask(prior,date).next.problem_key;assert.ok(!seen.has(key),`day ${n+1} repeats ${key}`);
    seen.add(key);prior.push({date,slots:[{problem_key:key,kind:'practice'}]});
  }
  const counts=n=>Object.fromEntries(BOJ_STEPS.steps.flatMap(s=>s.concepts).map(c=>[c,n]));
  for(const purpose of PROFILE_PURPOSES)for(const n of [3,9]){
    const args={cache:boj.problems,profile:profile({purpose,solvedac_tier:'gold5'}),conceptCounts:counts(n),date:TODAY};
    assert.ok(planBojLane(args).candidates.length>0,`${purpose}: every step solved ${n} times leaves no problem`);
    assert.ok(prefetchPlan({level:11,purpose,conceptCounts:counts(n)}).problems>0,`${purpose}: nothing left to fetch`);
  }
});

test('the plan: a step with no problem at this level does not end the Baekjoon picks',()=>{
  // Problems of a few steps only: most of the next steps have none here, as when a learner fetched one kind of problem.
  const tags=['sort','brute','greedy','bfs','impl'],problems=Object.fromEntries(Array.from({length:40},(_,i)=>[String(7000+i),{title:'S'+i,level:9+i%4,tags:[tags[i%5]],solved_count:50}]));
  for(const purpose of PROFILE_PURPOSES){
    const cache={...problems},counts={},from=planBojLane({cache,profile:profile({purpose,solvedac_tier:'silver1'}),date:TODAY});
    for(let n=0;n<40;n++){
      const plan=planBojLane({cache,profile:profile({purpose,solvedac_tier:'silver1'}),conceptCounts:counts,date:TODAY,order:'score',limit:1}),pick=plan.candidates[0];
      assert.ok(pick,`${purpose}: the picks end after ${n} of 40 problems`);
      for(const c of pick.concepts)counts[c]=(counts[c]??0)+1;
      delete cache[pick.id];
    }
    // With problems of five types here, one search is for a type that has none.
    const here=new Set(Object.values(problems).map(p=>p.tags[0])),asked=[...new Set(from.queries.map(q=>q.query.replace(/ .*/,'')))];
    assert.equal(asked.length,2);assert.equal(asked.filter(q=>![...here].some(t=>q.includes('#'+t))).length,1,`${purpose}: ${asked}`);
  }
});

test('agreement: a level is called the same in the search and in the reason',()=>{
  for(const tier of ['silver3','gold5','platinum1'])for(const purpose of PROFILE_PURPOSES){
    const plan=planBojLane({cache:boj.problems,profile:profile({purpose,solvedac_tier:tier}),date:TODAY,order:'score',limit:999});
    for(const c of plan.candidates)assert.equal(c.role,plan.bands.find(b=>c.level>=b.lo&&c.level<=b.hi).role,`${purpose} ${tier}: level ${c.level}`);
  }
});

test('connection: a change in any file the engine runs makes a new plan',()=>{
  const files=new Set(ENGINE_POLICY_FILES.map(f=>new URL(f,new URL('../mastery/',import.meta.url)).pathname)),seen=new Set();
  // core/policy.mjs is the older planner; the engine takes only seoulDate through it, so what it imports is left out.
  const walk=url=>{if(seen.has(url.pathname))return;seen.add(url.pathname);assert.ok(files.has(url.pathname),`${url.pathname.split('/hosted/')[1]} is not in the plan's fingerprint`);
    if(url.pathname.endsWith('.mjs')&&!url.pathname.endsWith('/core/policy.mjs'))for(const [,to] of readFileSync(url,'utf8').matchAll(/^import .*?from '(\.[^']+)'/gm))walk(new URL(to,url));};
  walk(new URL('../mastery/engine-1.mjs',import.meta.url));walk(new URL('../mastery/boj-plan.mjs',import.meta.url));
});

// Answers the engine does not use yet. They are written down so that a change here is a decision, not an accident.
test('known gaps: answers that have no effect today',()=>{
  assert.deepEqual(order(engine({solvedac_tier:'gold1',self_level:1})),order(engine({solvedac_tier:'gold1',self_level:5})),
    'the start level moves Baekjoon picks only, not Codeforces and AtCoder');
  assert.deepEqual(order(engine({...goalCf,target_ratings:{codeforces:1800,atcoder:1600}})),order(engine(goalCf)),
    'with both target ratings only the Codeforces one is used');
  assert.equal(slots({},{minutes:30}).length,slots({},{minutes:240}).length,'the daily minutes do not change the number of new problems');
  assert.equal(bojLevel({profile:profile({solvedac_tier:'unrated'})}).source,'default','Unrated is read as no answer');
});
