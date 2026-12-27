// boj-lane-v4 (product R52, owner 2026-12-24): Baekjoon picks whose level reads what the learner could and could NOT solve, and
// a plan of problem types counted back from the test date. Pure, no network. Only what passed a rule written down before the
// result goes in. The engine is provisional: which value was measured and which was set is written beside each constant.
// As first released on 2026-12-24 it is kept in research/boj_lane_v4/engine.mjs; since then a Codeforces rating has its own start.
//
//   records with a mark ──▶ level (mean, sd) ──▶ window of levels ─┐
//   test date, solves per type ──▶ which type next ────────────────┴▶ candidates, scored as in v3
//
// Every pick stays inside the window, near the level of today (owner 2026-12-25; research/goal_near_skill). A target tier is
// shown and moves no pick, and a type whose problems are all harder waits until the level reaches them.
import examTypes from './exam-types.v1.json' with {type:'json'};
import {BOJ_STEPS,CODING_TEST_CONCEPTS,LANE_WEIGHTS,LEVEL_SOURCE,ROLE_LABEL,DAY_MS,bojLevel,entryOrder,fetchedForStep,fitsLane,
  isoDay,levelBands,levelName,levelWindow,WINDOW_BELOW,problemConcepts,searchQueries,sinceTest,spreadByLevel,tagsOfType,tierLevel} from './boj-lane.mjs';
import {PLACEMENT} from './placement.mjs';
import {SITES_FROM,SITE_LEVEL,siteDifficulty} from './site-level.mjs';
import {solvedacTagEntries} from './solvedac-tags.mjs';
import {seoulDate} from '../core/seoul-date.mjs';

export const LANE_POLICY='boj-lane-v4';
const SEARCH_STEPS=2; // one press costs at most six searches, three bands of levels a step (relay-limits.mjs)

// ── Level ────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Chance of solving a problem of level D alone, for a learner of level θ:   p = σ(slope · (θ − D))
// Solved alone → p.   Helped, or not solved (X, R48) → 1 − p.   Passed over as too hard (R54) → (1 − p)^1.25.
// That a pass counts more than an X is the owner's judgement (2026-12-25), not a value from data. The size has a limit we set:
// with a share s of the misses passed over, the level settles ln(1 + 0.25·s) / 0.45 levels too low, half a level when all are
// (research/skip_weight: the level code follows this formula within 0.05 levels). Left out, passes made the picks harder.
// Minutes do not enter the level. With "not solved within t minutes" (1 − p · F(t)) the next test of 9,483 people was
// foretold worse than without it (Brier +0.0004 after one test, +0.0036 after three; research/boj_lane_v4, A2), and the
// minutes of solved problems added 1.9 points where 10 were needed (research/open_checks 6).
// One miss on an easy problem moves the level far (helped on Bronze 5 from Silver III: three levels down). Making a miss
// count less (a slip of 2-20%) foretold the next test worse on both halves of the people, so it stays (README of the study).
export const LEVEL_MODEL=Object.freeze({
  slope:PLACEMENT.slope, // 0.45 a level, between Codeforces contests (steeper) and practice (flatter); not measured on Baekjoon
  half:33.4,step:1.27,spread:0.88, // AtCoder contests, other people within 6.6 points; Codeforces differs above Gold 4 (research/time_limit)
  skip:1.25, // a problem passed over counts as this many problems not solved; set by the owner, see above
  drift:0.22, // levels a week: the 25 Codeforces points of calibration-v1 at 116 points a level; set there, not measured
  // How far a start level may be off (sd in levels): chosen on one half of the people, checked on the other (research/boj_lane_v4).
  start_sd:Object.freeze({self_report:2.7,codeforces_rating:2.7,community_correspondence:2.7,past_solves:2.7,recorded_solves:2.7,default:3.8})});
export const LEVEL_SOURCES=Object.freeze({...LEVEL_SOURCE,codeforces_rating:'Codeforces 레이팅',marked_records:'혼자 푼 기록과 못 푼 기록',placement:'배치 테스트',past_solves:'가져온 과거 기록'});
const GRID=Array.from({length:411},(_,i)=>-5+i*0.1),STEP=0.1; // as in placement.mjs
const sigmoid=x=>1/(1+Math.exp(-x));
/** Minutes in which a share of the people who solve a problem `gap` levels above their own are done (0.8 → about 70 at the own level). */
export const minutesFor=(gap,z=0.8416,m=LEVEL_MODEL)=>m.half*m.step**gap*Math.exp(z*m.spread);
/** Minutes after which the timer asks whether to go on: 40, what company tests give a problem (Kakao 43, LINE 40, Hyundai
 * 40), then the time by which four in five solvers are done at this distance, at most the 120 minutes a problem gets in the
 * longest company test (Samsung). On an easier problem four in five are done before the 40 minutes, so the timer asks once,
 * then; four levels easier is the easiest pick, and nothing below it asks sooner (25 minutes). A learner preparing for
 * contests has no company test in mind and gets the solvers' time alone. Company minutes and the curve: research/time_limit. */
export function checkMinutes(gap,purpose=null){
  const most=Math.min(120,Math.round(minutesFor(Math.max(-WINDOW_BELOW,gap))/5)*5);
  return purpose==='contest'||most<40?[most]:most>=50?[40,most]:[40];
}
/** Chance to solve a problem of this level alone, with the uncertainty of the level averaged in. */
export const soloChance=(level,{mean,sd},m=LEVEL_MODEL)=>sigmoid(m.slope*(mean-level)/Math.sqrt(1+Math.PI*(m.slope*sd)**2/8));
const likelihood=({y,level,skipped},m)=>GRID.map(g=>{const p=sigmoid(m.slope*(g-level));return y===1?p:skipped?(1-p)**m.skip:1-p;});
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
  let w=GRID.map(g=>Math.exp(-0.5*((g-start.level)/start.sd)**2)),last=null,n=0;const out=[];
  for(let i=0;i<records.length;){
    const date=records[i].date??null;
    if(last&&date)w=spreadOut(w,m.drift*Math.sqrt(Math.max(0,Date.parse(date)-Date.parse(last))/DAY_MS/7));
    for(;i<records.length&&(records[i].date??null)===date;i++){const l=likelihood(records[i],m);w=w.map((v,k)=>v*l[k]);n++;}
    const top=Math.max(...w);w=w.map(v=>v/top);last=date??last;out.push({date,n,...summary(w)});
  }
  return out;
}
/**
 * The start for a learner who gave a Codeforces rating and no tier: difficulty = 202 + 116.1 · level, measured on the 219 problems
 * that are on both sites (research/level_link; one problem lies 280 points, 2.4 levels, from the line). Chances from this line were
 * 0.7 points off on contests not used for it (H2). The community table, used before, takes Baekjoon problems for 528 points easier.
 * Below 1200, and for an AtCoder rating, nothing was decided: there the table stays.
 */
export const RATING_START=Object.freeze({from:1200,zero:202,step:116.1});
export function ratingStart(start,profile){
  const rating=profile?.self_ratings?.codeforces,{from,zero,step}=RATING_START;
  if(start.source!=='community_correspondence'||start.from!=='codeforces'||!(rating>=from))return start;
  return {...start,level:Math.max(1,Math.min(30,Math.round((rating-zero)/step)+(start.offset??0))),source:'codeforces_rating'};
}
/**
 * Reads the level of a day. records: the first result of each Baekjoon problem ({id, date, y: 1 alone, 0 helped or not
 * solved, null unmarked, skipped: passed over as too hard, minutes}); one of another site brings its own level
 * (site-level.mjs, R55). Unmarked solves say nothing about solving alone (R36): they only set the start, by
 * v3's rule (a Codeforces rating by ratingStart), so a learner who never marks keeps the level of v3.
 * Returns before => level, from the records of earlier days only; without a day, from all of them.
 * A finished placement test is the start from its day on, and only records after it count (R37).
 */
export function levelReader({records=[],solves=[],cache={},profile=null,startPoint=null,model=LEVEL_MODEL}){
  const known=records.filter(r=>r.y===0||r.y===1).map(r=>({...r,level:r.level??cache[r.id]?.level})).filter(r=>Number.isInteger(r.level)&&r.level>0)
    .sort((a,b)=>String(a.date??'').localeCompare(String(b.date??'')));
  const marked=new Set(known.map(r=>String(r.id))),plain=solves.filter(s=>!marked.has(String(s.id)));
  const test=startPoint?.placement,tested=test?.finished_at?seoulDate(new Date(test.finished_at)):null,paths=new Map();
  function startOf(before){
    const {placement,...rest}=startPoint??{},point=tested&&before&&before<=tested?rest:startPoint;
    const start=ratingStart(bojLevel({solves:before?plain.filter(s=>!s.date||s.date<before):plain,cache,profile,startPoint:point}),profile);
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
const ALL_TYPES=[...new Set(BOJ_STEPS.steps.flatMap(s=>s.concepts))];
const share=c=>examTypes.types[c]??0;
/** The number of solves a type with n of them is brought to next: 1, 3 and 6 before a test, and 3 more each time after that or
 * without a date. The month fetch takes the types in the same order (boj-prefetch.mjs). */
export const nextRound=(n,exam)=>(exam&&EXAM_ROUNDS.find(r=>n<r))||(Math.floor(n/3)+1)*3;
/** null without a coding-test purpose and a test date in the future. pace: new problems a day (boj-plan.mjs). */
export function examPlan({date,profile,conceptCounts={},pace=1}){
  const until=isoDay(profile?.target_date);
  if(profile?.purpose!=='coding_test'||!date||!until||until<=date)return null;
  const met=n=>EXAM_TYPES.filter(c=>(conceptCounts[c]??0)>=n).length,days=Math.round((Date.parse(until)-Date.parse(date))/DAY_MS);
  const missing=EXAM_TYPES.length-met(1),left=n=>EXAM_TYPES.reduce((s,c)=>s+Math.max(0,n-(conceptCounts[c]??0)),0);
  return {target_date:until,days_left:days,types:EXAM_TYPES.length,rounds:EXAM_ROUNDS.map(n=>({each:n,done:met(n),left:left(n),per_day:Math.ceil(left(n)/days)})),
    round:EXAM_ROUNDS.find(n=>met(n)<EXAM_TYPES.length)??null,pace:Math.round(pace*100)/100,short:missing>days*pace};
}
/** The first steps whose types still have fewer than `each` solves, one step for each type. */
function typeSteps({counts,each,has,short,limit=2}){
  const out=[],taken=new Set(),steps=short?[...TYPE_STEPS].sort((a,b)=>Math.max(...b.concepts.map(share))-Math.max(...a.concepts.map(share))||a.order-b.order):TYPE_STEPS;
  for(const s of steps){
    const lack=s.concepts.filter(c=>(counts[c]??0)<each&&!taken.has(c)&&has(c,s));if(!lack.length)continue;
    for(const c of lack)taken.add(c);out.push({...s,lack,query_tags:[...new Set(lack.flatMap(c=>tagsOfType(c,s)))]});if(out.length===limit)break;
  }
  return out;
}
/**
 * Without a test date: the first two steps, in the order of the list, with a type that has fewer solves than the round asks:
 * 3, and 3 more each time every type has them. Only the types still missing are asked for. A step may teach two types; until
 * 2026-12-24 step 14 never ended: it searched for set and hashset, both hashing, and waited for ordered sets (tag treeset).
 */
function listSteps({counts,from,purpose,has,limit=2}){
  const steps=BOJ_STEPS.steps.filter(s=>s.order>=from&&(purpose!=='coding_test'||s.coding_test)).map(s=>({...s,can:s.concepts.filter(c=>tagsOfType(c,s).length&&has(c,s))}));
  const n=c=>counts[c]??0,least=Math.min(...steps.flatMap(s=>s.can.map(n))),each=Number.isFinite(least)?(Math.floor(least/3)+1)*3:3;
  return steps.map(({can,...s})=>({...s,lack:can.filter(c=>n(c)<each)})).filter(s=>s.lack.length).slice(0,limit)
    .map(s=>({...s,query_tags:[...new Set(s.lack.flatMap(c=>tagsOfType(c,s)))]}));
}
/** The steps to work on now: every type with a problem inside the window once, then three times, then six. */
function examSteps({exam,counts,reach}){
  for(const each of EXAM_ROUNDS){const steps=typeSteps({counts,each,has:reach,short:exam.short&&each===1});if(steps.length)return {each,steps};}
  return null;
}
/** What the learner aims for, for the screen only (R38): the tier, and the days left when there is a date. The survey asks
 * for it after "백준만", so an answer left over from before another choice is not shown. */
export function targetTier({profile,date}){
  const target=profile?.platform_scope==='baekjoon'?tierLevel(profile.target_tier):null,until=isoDay(profile?.target_date);
  if(!target||until&&date&&until<=date)return null;
  return {target_level:target,target_name:levelName(target),...(until&&date?{target_date:until,days_left:Math.round((Date.parse(until)-Date.parse(date))/DAY_MS)}:{})};
}

/** Baekjoon candidates of the day. records: bojRecords() of boj-plan.mjs; the other inputs are those of planBojLane (v3).
 * exclude: problems the day cannot offer (passed over, R54; in a review, R47). A type left with none gives way to the next. */
export function planBojLaneV4({records=[],solves=[],cache={},profile=null,startPoint=null,conceptCounts={},results={},date=null,pace=1,limit=5,order='level',model=LEVEL_MODEL,
  exclude=[],others=[]}){
  const purpose=profile?.purpose??null,entries=solvedacTagEntries(),read=levelReader({records,solves,cache,profile,startPoint,model});
  const level=read(),window=levelWindow(level.level,purpose),wanted=Math.min(level.level,window.hi),goal=targetTier({profile,date});
  const solved=new Set([...solves.map(s=>s.id),...exclude].map(String)),entry=entryOrder(level.level);
  const open=[]; // problems left to solve inside the window
  for(const [id,p] of Object.entries(cache)){
    if(!solved.has(id)&&fitsLane(p,window,purpose,entries))open.push({id,p,concepts:problemConcepts(p,entries)});
  }
  // Codeforces and AtCoder problems on the same scale (R55): the caller leaves out the ones already recorded. A Bronze learner
  // gets them only when no Baekjoon problem is left in the window.
  for(const p of level.level>=SITES_FROM||!open.length?others:[])if(p.level>=window.lo&&p.level<=window.hi&&!solved.has(p.key))open.push({id:p.key,p,concepts:p.concepts});
  const holds=list=>{const set=new Set(list.flatMap(x=>x.concepts));return c=>set.has(c);};
  const reach=holds(open),exam=entries.length?examPlan({date,profile,conceptCounts,pace}):null,now=exam?examSteps({exam,counts:conceptCounts,reach}):null;
  const tags=new Set(open.flatMap(x=>x.p.tags??[])),away=open.filter(x=>x.p.platform),elsewhere=holds(away),here=(c,s)=>elsewhere(c)||tagsOfType(c,s).some(t=>tags.has(t));
  const bands=levelBands(window,level.level),upcoming=(has,from=exam?1:entry,limit=2)=>listSteps({counts:conceptCounts,purpose,from,has,limit});
  const ready=now?.steps??[upcoming(here),upcoming(here,1)].find(list=>list.length)??[];
  // Types without a problem on this computer, the least solved first. Each round is read by itself: a type that has no problem at these
  // levels stays at nothing, and must not hide the types solved three or six times whose problems ran out.
  const solvedOf=c=>conceptCounts[c]??0,roundOf=c=>nextRound(solvedOf(c),Boolean(exam));
  const rounds=[...new Set(ALL_TYPES.map(roundOf))].sort((a,b)=>a-b);
  const without=rounds.flatMap(each=>exam?typeSteps({counts:conceptCounts,each,has:c=>roundOf(c)===each&&!reach(c),short:exam.short&&each===1,limit:Infinity})
    :upcoming((c,s)=>roundOf(c)===each&&!here(c,s),undefined,Infinity));
  // Those never searched for at these levels: what one search did not find, the next one does not find either. The second place goes
  // to a type solved before, which has problems near this level: after a change of level all the others count as new again.
  const asked=s=>searchQueries({steps:[s],bands}).every(q=>results[q.query]),unasked=without.filter(s=>!asked(s));
  const fresh=[unasked[0],unasked.slice(1).find(s=>s.lack.some(c=>solvedOf(c)>0))??unasked[1]].filter(Boolean);
  const next=ready.length?ready:(fresh.length?fresh:without.slice(0,SEARCH_STEPS));
  const plan={policy:LANE_POLICY,purpose,level:{...level,name:levelName(level.level)},window:{...window,lo_name:levelName(window.lo),hi_name:levelName(window.hi)},
    ...(goal?{goal}:{}),...(exam?{exam:{...exam,...(now?{each:now.each}:{})}}:{}),
    bands,entry:{order:entry,title:BOJ_STEPS.steps[entry-1].title},
    steps:next.map(s=>({step:s.step,order:s.order,title:s.title,concepts:s.lack??s.concepts,query_tags:s.query_tags})),tag_map_active:entries.length>0};
  // A press searches for a type worked on today and for one that has no problem here yet.
  const search=[ready[0],fresh[0],ready[1],fresh[1]].filter(Boolean);
  plan.queries=searchQueries({bands,steps:ready.length?[...search.filter(s=>!asked(s)),...search.filter(asked)].slice(0,SEARCH_STEPS):next});
  const seen=new Set(),candidates=[],span=Math.max(1,window.hi-window.lo);
  const poolOf=step=>{
    if(!now)return [...plan.queries.filter(q=>q.step===step.step).flatMap(q=>results[q.query]??[]),...fetchedForStep(cache,step,window)].map(String)
      .filter(id=>!solved.has(id)&&fitsLane(cache[id],window,purpose,entries)).map(id=>({id,p:cache[id],concepts:problemConcepts(cache[id],entries)}))
      .concat(away.filter(x=>x.concepts.some(c=>(step.lack??step.concepts).includes(c))));
    // Only problems that hold a type still missing: a step may teach two types, and its popular problems often hold one.
    return open.filter(x=>x.concepts.some(c=>step.concepts.includes(c)));
  };
  for(const [i,step] of plan.steps.entries())for(const {id,p,concepts} of poolOf(step)){
    if(seen.has(id))continue;seen.add(id);
    const role=plan.bands.find(b=>p.level>=b.lo&&p.level<=b.hi)?.role??'stretch';
    // Other sites give no number of solvers, so their problems are only compared with each other (boj-plan.mjs mixes them).
    const other=Boolean(p.platform),components={S:i===0||step.order===plan.steps[0].order?1:0.5,L:Math.max(0,1-Math.abs(p.level-wanted)/span),
      ...(other?{}:{P:Math.min(1,Math.log10(1+(p.solved_count??0))/6)})};
    const score=components.S*LANE_WEIGHTS.step+components.L*LANE_WEIGHTS.level+(components.P??0)*LANE_WEIGHTS.solvers;
    const why=exam&&now?`시험까지 ${exam.days_left}일 · 유형마다 ${now.each}문제 채우기 · "${step.title}"`:`단계별 "${step.title}" 다음 개념`;
    // Among equals of another site: the fewest other types, then the newest contest.
    candidates.push({...(other?{problem_key:id,id:concepts.length*1e14-p.started,platform:p.platform,title:p.title,url:p.url,native:p.native,converted:SITE_LEVEL.method}
      :{problem_key:`baekjoon:${id}`,id:Number(id),platform:'baekjoon',title:p.title??id,url:`https://www.acmicpc.net/problem/${id}`}),level:p.level,level_name:levelName(p.level),
      concepts,step:step.step,step_title:step.title,solved_count:p.solved_count??null,role,components,weights:{...LANE_WEIGHTS},score,
      // Kept with the plan before the result is known, to compare with it later. Not shown: the curve is another judge's.
      forecast:{p:Math.round(soloChance(p.level,level,model)*1000)/1000,model:LANE_POLICY},
      reason:`${ROLE_LABEL[role]} · ${why} · ${other?siteDifficulty(p):levelName(p.level)} (현재 추정 ${levelName(level.level)}, ${LEVEL_SOURCES[level.source]}`
        +`${level.offset?`, 시작 레벨 ${level.confidence}`:''})`
        +(other?'':` · 푼 사람 ${p.solved_count??'미확인'}명`),
      source:other?'catalog':'solvedac_search'});
  }
  const byScore=(a,b)=>b.score-a.score||a.id-b.id;
  // The dashboard's list: most of it Baekjoon, the rest from the other sites (their scores have no number of solvers).
  const spread=()=>{
    const near=candidates.filter(c=>c.platform==='baekjoon'),far=candidates.filter(c=>c.platform!=='baekjoon');
    const few=Math.min(far.length,Math.max(Math.floor(limit/2),limit-near.length));
    return [...spreadByLevel(near,limit-few),...spreadByLevel(far,few)].sort((a,b)=>a.level-b.level||b.score-a.score);
  };
  return {...plan,candidates:order==='score'?candidates.sort(byScore).slice(0,limit):spread(),
    limitations:['the level uses a solve curve and solve times measured in contests of other judges','types, rounds and weights are authored; no learning gain was measured',
      ...(entries.length?[]:['solved.ac tag map not approved: concept filters cannot see BOJ tags'])]};
}
