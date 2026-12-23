// boj-lane-v4 (product R52, owner 2026-12-23): Baekjoon picks whose level also reads what the learner could NOT solve, and
// a plan of problem types counted back from the test date. Pure, no network. boj-lane-v3 (boj-lane.mjs) stays an explicit
// path. The engine is provisional: which value was measured and which was set is written beside each constant.
//
//   records with a mark ──▶ level (mean, sd) ──▶ window of levels ─┐
//   test date, solves per type ──▶ which type next ────────────────┴▶ candidates, scored as in v3
import examTypes from './exam-types.v1.json' with {type:'json'};
import {BOJ_STEPS,CODING_TEST_BAND,CODING_TEST_CONCEPTS,LANE_WEIGHTS,LEVEL_SOURCE,ROLE_LABEL,DAY_MS,bojLevel,entryOrder,fetchedForStep,fitsLane,
  goalAnchor,isoDay,laneGoal,levelBands,levelName,levelWindow,nextSteps,problemConcepts,searchQueries,sinceTest,spreadByLevel,stepRound,tagsOfType} from './boj-lane.mjs';
import {PLACEMENT} from './placement.mjs';
import {solvedacTagEntries} from './solvedac-tags.mjs';
import {seoulDate} from '../core/seoul-date.mjs';

export const LANE_POLICY='boj-lane-v4';
const MAX_QUERIES=6;

// ── Level ────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Chance of solving a problem of level D alone, for a learner of level θ:   p = σ(slope · (θ − D))
// Solved alone → p.   Helped, or not solved (X, R48) → 1 − p.
// Minutes do not enter the level. With "not solved within t minutes" (1 − p · F(t)) the next test of 9,483 people was
// foretold worse than without it (Brier +0.0004 after one test, +0.0036 after three; research/boj_lane_v4, A2), and the
// minutes of solved problems added 1.9 points where 10 were needed (research/open_checks 6). use_minutes keeps that
// comparison repeatable; the app leaves it off.
// One miss on an easy problem moves the level far (helped on Bronze 5 from Silver III: three levels down). Making a miss
// count less (a slip of 2-20%) foretold the next test worse on both halves of the people, so it stays (README of the study).
export const LEVEL_MODEL=Object.freeze({
  use_minutes:false,
  slope:PLACEMENT.slope, // 0.45 a level, from Codeforces contests; not measured on Baekjoon (research/placement)
  half:33.4,step:1.27,spread:0.88, // AtCoder contests, other people within 6.6 points; Codeforces differs above Gold 4 (research/time_limit)
  drift:0.22, // levels a week: the 25 Codeforces points of calibration-v1 at 116 points a level; set there, not measured
  // How far a start level may be off (sd in levels): chosen on one half of the people, checked on the other (research/boj_lane_v4).
  start_sd:Object.freeze({self_report:2.7,community_correspondence:2.7,past_solves:2.7,recorded_solves:2.7,default:3.8})});
export const LEVEL_SOURCES=Object.freeze({...LEVEL_SOURCE,marked_records:'혼자 푼 기록과 못 푼 기록',placement:'배치 테스트',past_solves:'가져온 과거 기록'});
const GRID=Array.from({length:411},(_,i)=>-5+i*0.1),STEP=0.1; // as in placement.mjs
const sigmoid=x=>1/(1+Math.exp(-x));
/** Standard normal distribution (Abramowitz and Stegun 26.2.17, error below 1e-7). */
function normalCdf(z){
  const t=1/(1+0.2316419*Math.abs(z)),tail=Math.exp(-z*z/2)*0.3989422804014327
    *t*(0.319381530+t*(-0.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
  return z>=0?1-tail:tail;
}
/** Share of the people who solve a problem `gap` levels above their own that are done within so many minutes. */
export const solvedWithin=(minutes,gap,m=LEVEL_MODEL)=>normalCdf((Math.log(minutes/m.half)-Math.log(m.step)*gap)/m.spread);
/** Minutes in which that share of them is done (0.8 → about 70 at the own level). */
export const minutesFor=(gap,z=0.8416,m=LEVEL_MODEL)=>m.half*m.step**gap*Math.exp(z*m.spread);
/** Minutes after which the timer asks whether to go on: 40, what company tests give a problem (Kakao 43, LINE 40, Hyundai
 * 40), then the time by which four in five solvers are done at this distance, at most the 120 minutes a problem gets in the
 * longest company test (Samsung). Company minutes and the curve: research/time_limit. */
export function checkMinutes(gap){
  const second=Math.min(120,Math.round(minutesFor(gap)/5)*5);return second>=50?[40,second]:[40];
}
/** Chance to solve a problem of this level alone, with the uncertainty of the level averaged in. */
export const soloChance=(level,{mean,sd},m=LEVEL_MODEL)=>sigmoid(m.slope*(mean-level)/Math.sqrt(1+Math.PI*(m.slope*sd)**2/8));
function likelihood({y,level,minutes},mean,m){
  const done=m.use_minutes&&minutes>0?solvedWithin(minutes,level-mean,m):1;
  return GRID.map(g=>{const p=sigmoid(m.slope*(g-level));return y===1?p:1-p*done;});
}
function spreadOut(w,sd){
  const s=sd/STEP;if(s<0.3)return w;
  const r=Math.ceil(4*s),k=Array.from({length:2*r+1},(_,i)=>Math.exp(-0.5*((i-r)/s)**2)),z=k.reduce((a,b)=>a+b,0);
  return w.map((_,i)=>{let v=0;for(let j=-r;j<=r;j++)if(i+j>=0&&i+j<w.length)v+=w[i+j]*k[j+r];return v/z;});
}
function summary(w){
  const z=w.reduce((a,b)=>a+b,0),mean=GRID.reduce((s,g,i)=>s+g*w[i],0)/z;
  return {mean,sd:Math.sqrt(GRID.reduce((s,g,i)=>s+(g-mean)**2*w[i],0)/z)};
}
/** The level after each day of marked records, oldest first: [{date, mean, sd, n}]. */
export function levelPath(records,start,m=LEVEL_MODEL){
  let w=GRID.map(g=>Math.exp(-0.5*((g-start.level)/start.sd)**2)),last=null,n=0,mean=start.level;const out=[];
  for(let i=0;i<records.length;){
    const date=records[i].date??null;
    if(last&&date)w=spreadOut(w,m.drift*Math.sqrt(Math.max(0,Date.parse(date)-Date.parse(last))/DAY_MS/7));
    for(;i<records.length&&(records[i].date??null)===date;i++){const l=likelihood(records[i],mean,m);w=w.map((v,k)=>v*l[k]);n++;}
    const top=Math.max(...w);w=w.map(v=>v/top);last=date??last;const at=summary(w);mean=at.mean;out.push({date,n,...at});
  }
  return out;
}
/**
 * Reads the level of a day. records: the first result of each Baekjoon problem ({id, date, y: 1 alone, 0 helped or not
 * solved, null unmarked, minutes}). Unmarked solves say nothing about solving alone (R36): they only set the start, by
 * v3's rule, so a learner who never marks keeps the level of v3.
 * Returns before => level, from the records of earlier days only; without a day, from all of them.
 * A finished placement test is the start from its day on, and only records after it count (R37).
 */
export function levelReader({records=[],solves=[],cache={},profile=null,startPoint=null,model=LEVEL_MODEL}){
  const known=records.filter(r=>r.y===0||r.y===1).map(r=>({...r,level:cache[r.id]?.level})).filter(r=>Number.isInteger(r.level)&&r.level>0)
    .sort((a,b)=>String(a.date??'').localeCompare(String(b.date??'')));
  const marked=new Set(known.map(r=>String(r.id))),plain=solves.filter(s=>!marked.has(String(s.id)));
  const test=startPoint?.placement,tested=test?.finished_at?seoulDate(new Date(test.finished_at)):null,paths=new Map();
  function startOf(before){
    const {placement,...rest}=startPoint??{},point=tested&&before&&before<=tested?rest:startPoint;
    const start=bojLevel({solves:before?plain.filter(s=>!s.date||s.date<before):plain,cache,profile,startPoint:point});
    return {...start,sd:start.sd??model.start_sd[start.source],point};
  }
  return (before=null)=>{
    const {point,...start}=startOf(before),key=[start.level,start.sd,Boolean(point?.placement)].join();
    if(!paths.has(key))paths.set(key,levelPath(point?.placement?sinceTest(known,point):known,start,model));
    const path=paths.get(key),at=before?path.filter(d=>!d.date||d.date<before).at(-1):path.at(-1);
    const from={level:start.level,source:start.source,sd:start.sd};
    if(!at)return {...start,mean:start.level,n:0,start:from};
    return {level:Math.max(1,Math.min(30,Math.round(at.mean))),mean:Math.round(at.mean*100)/100,sd:Math.round(at.sd*100)/100,source:'marked_records',n:at.n,start:from};
  };
}
export const bojLevelV4=({before=null,...input})=>levelReader(input)(before);

// ── Types counted back from the test date ────────────────────────────────────────────────────────────────────────────
// People who had solved a type before a contest solved more of it: +0.25 log odds after one or two problems, 0.35 after
// three to five, 0.50 after six to ten (research/exam_date_plan, 1,392 contests). Each further problem adds less, so
// giving the next problem to the type with the fewest is best for any number of days left; the date decides how far the
// rounds get, and which types come first when there is no time for all of them.
export const EXAM_ROUNDS=Object.freeze([1,3,6]);
const TYPE_STEPS=BOJ_STEPS.steps.filter(s=>s.coding_test&&s.concepts.length&&s.query_tags.length);
export const EXAM_TYPES=Object.freeze([...new Set(TYPE_STEPS.flatMap(s=>s.concepts))]);
const share=c=>examTypes.types[c]??0;
/** null without a coding-test purpose and a test date in the future. pace: new problems a day (boj-plan.mjs). */
export function examPlan({date,profile,conceptCounts={},pace=1}){
  const until=isoDay(profile?.target_date);
  if(profile?.purpose!=='coding_test'||!date||!until||until<=date)return null;
  const met=n=>EXAM_TYPES.filter(c=>(conceptCounts[c]??0)>=n).length,days=Math.round((Date.parse(until)-Date.parse(date))/DAY_MS);
  const missing=EXAM_TYPES.length-met(1),left=n=>EXAM_TYPES.reduce((s,c)=>s+Math.max(0,n-(conceptCounts[c]??0)),0);
  return {target_date:until,days_left:days,types:EXAM_TYPES.length,rounds:EXAM_ROUNDS.map(n=>({each:n,done:met(n),left:left(n),per_day:Math.ceil(left(n)/days)})),
    round:EXAM_ROUNDS.find(n=>met(n)<EXAM_TYPES.length)??null,pace:Math.round(pace*100)/100,short:missing>days*pace};
}
/** At most two steps whose types still have fewer than `each` solves, one step for each type. */
function typeSteps({counts,each,has,short}){
  const out=[],taken=new Set(),steps=short?[...TYPE_STEPS].sort((a,b)=>Math.max(...b.concepts.map(share))-Math.max(...a.concepts.map(share))||a.order-b.order):TYPE_STEPS;
  for(const s of steps){
    const lack=s.concepts.filter(c=>(counts[c]??0)<each&&!taken.has(c)&&has(c,s));if(!lack.length)continue;
    for(const c of lack)taken.add(c);out.push({...s,lack,query_tags:[...new Set(lack.flatMap(c=>tagsOfType(c,s)))]});if(out.length===2)break;
  }
  return out;
}
/** The steps to work on now. in reach: a problem of the type inside the window; above: only harder ones, opened at their
 * easiest after every type in reach has three. With few problems on this computer hardly a type is in reach, so opening
 * also waits until more than half of all types have three. */
function examSteps({exam,counts,reach,above}){
  const find=(each,has)=>typeSteps({counts,each,has,short:exam.short&&each===1});
  const most=EXAM_TYPES.filter(c=>(counts[c]??0)>=3).length>EXAM_TYPES.length/2;
  for(const [each,has,open] of [[1,reach,false],[3,reach,false],[1,above,true],[6,reach,false]]){
    if(open&&!most)continue;
    const steps=find(each,has);if(steps.length)return {each,open,steps};
  }
  return null;
}

/** Baekjoon candidates of the day. records: bojRecords() of boj-plan.mjs; the other inputs are those of planBojLane (v3). */
export function planBojLaneV4({records=[],solves=[],cache={},profile=null,startPoint=null,conceptCounts={},results={},date=null,pace=1,limit=5,order='level',model=LEVEL_MODEL}){
  const purpose=profile?.purpose??null,entries=solvedacTagEntries(),read=levelReader({records,solves,cache,profile,startPoint,model});
  const level=read(),window=levelWindow(level.level,purpose),anchor=goalAnchor(profile,date);
  const goal=laneGoal({profile,level:level.level,window,date,from:anchor?read(anchor).level:null}),wanted=goal?.week_level??Math.min(level.level,window.hi);
  const solved=new Set(solves.map(s=>String(s.id))),ceiling={lo:window.hi+1,hi:CODING_TEST_BAND.hi},entry=entryOrder(level.level);
  const open=[],higher=[]; // problems left to solve, inside the window and above it
  for(const [id,p] of Object.entries(cache)){
    if(solved.has(id))continue;
    if(fitsLane(p,window,purpose,entries))open.push({id,p,concepts:problemConcepts(p,entries)});
    else if(fitsLane(p,ceiling,'coding_test',entries))higher.push({id,p,concepts:problemConcepts(p,entries)});
  }
  const holds=list=>{const set=new Set(list.flatMap(x=>x.concepts));return c=>set.has(c);};
  const exam=entries.length?examPlan({date,profile,conceptCounts,pace}):null,now=exam?examSteps({exam,counts:conceptCounts,reach:holds(open),above:holds(higher)}):null;
  const tags=new Set(open.flatMap(x=>x.p.tags??[])),has=s=>s.query_tags.some(t=>tags.has(t));
  const upcoming=(has,from=exam?1:entry)=>nextSteps({conceptCounts,purpose,from,has,enough:stepRound({conceptCounts,purpose,from,has})});
  // What a search asks for: the types still missing whether or not a problem of theirs is on this computer.
  const wantedSteps=exam?.round?typeSteps({counts:conceptCounts,each:exam.round,has:()=>true,short:exam.short&&exam.round===1}):upcoming(()=>true);
  const next=now?.steps??[upcoming(has),upcoming(has,1),wantedSteps].find(list=>list.length)??[];
  const plan={policy:LANE_POLICY,purpose,level:{...level,name:levelName(level.level)},window:{...window,lo_name:levelName(window.lo),hi_name:levelName(window.hi)},
    ...(goal?{goal}:{}),...(exam?{exam:{...exam,...(now?{each:now.each,opened:now.open}:{})}}:{}),
    bands:levelBands(window,level.level),entry:{order:entry,title:BOJ_STEPS.steps[entry-1].title},
    steps:next.map(s=>({step:s.step,order:s.order,title:s.title,concepts:s.lack??s.concepts,query_tags:s.query_tags})),tag_map_active:entries.length>0};
  // One press costs at most MAX_QUERIES searches (relay-limits.mjs), the types being opened above the window first.
  const above=now?.open?searchQueries({steps:next,bands:[{...ceiling,role:'stretch'}]}):[];
  plan.queries=[...above,...searchQueries({...plan,steps:wantedSteps})].slice(0,MAX_QUERIES);
  const seen=new Set(),candidates=[],span=Math.max(1,window.hi-window.lo);
  const poolOf=step=>{
    if(!now)return [...plan.queries.filter(q=>q.step===step.step).flatMap(q=>results[q.query]??[]),...fetchedForStep(cache,step,window)].map(String)
      .filter(id=>!solved.has(id)&&fitsLane(cache[id],window,purpose,entries)).map(id=>({id,p:cache[id],concepts:problemConcepts(cache[id],entries)}));
    // Only problems that hold a type still missing: a step may teach two types, and its popular problems often hold one.
    const rows=(now.open?higher:open).filter(x=>x.concepts.some(c=>step.concepts.includes(c))),low=Math.min(...rows.map(x=>x.p.level));
    return now.open?rows.filter(x=>x.p.level<=low+1):rows;
  };
  for(const [i,step] of plan.steps.entries())for(const {id,p,concepts} of poolOf(step)){
    if(seen.has(id))continue;seen.add(id);
    const role=plan.bands.find(b=>p.level>=b.lo&&p.level<=b.hi)?.role??'stretch';
    const components={S:i===0||step.order===plan.steps[0].order?1:0.5,L:Math.max(0,1-Math.abs(p.level-wanted)/span),P:Math.min(1,Math.log10(1+(p.solved_count??0))/6)};
    const score=components.S*LANE_WEIGHTS.step+components.L*LANE_WEIGHTS.level+components.P*LANE_WEIGHTS.solvers;
    const why=exam&&now?`시험까지 ${exam.days_left}일 · 유형마다 ${now.each}문제 채우기 · "${step.title}"`:`단계별 "${step.title}" 다음 개념`;
    candidates.push({problem_key:`baekjoon:${id}`,id:Number(id),title:p.title??id,url:`https://www.acmicpc.net/problem/${id}`,level:p.level,level_name:levelName(p.level),
      concepts,step:step.step,step_title:step.title,solved_count:p.solved_count??null,role,components,weights:{...LANE_WEIGHTS},score,
      // Kept with the plan before the result is known, to compare with it later. Not shown: the curve is another judge's.
      forecast:{p:Math.round(soloChance(p.level,level,model)*1000)/1000,model:LANE_POLICY},
      reason:`${ROLE_LABEL[role]} · ${why} · ${levelName(p.level)} (현재 추정 ${levelName(level.level)}, ${LEVEL_SOURCES[level.source]}`
        +`${level.offset?`, 시작 레벨 ${level.confidence}`:''})`
        +`${goal?` · 목표 ${goal.target_name} D-${goal.days_left}, 이번 주 ${goal.week_name}`:''} · 푼 사람 ${p.solved_count??'미확인'}명`,
      source:'solvedac_search'});
  }
  const byScore=(a,b)=>b.score-a.score||a.id-b.id;
  return {...plan,candidates:order==='score'?candidates.sort(byScore).slice(0,limit):spreadByLevel(candidates,limit),
    limitations:['the level uses a solve curve and solve times measured in contests of other judges','types, rounds and weights are authored; no learning gain was measured',
      ...(entries.length?[]:['solved.ac tag map not approved: concept filters cannot see BOJ tags'])]};
}
