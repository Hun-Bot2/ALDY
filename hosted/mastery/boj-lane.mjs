// Roadmap B8 (product R29–R30): Baekjoon recommendations on the solved.ac level scale.
// Pure: the caller supplies BOJ solve observations, the local solved.ac problem cache and the survey profile.
// Order of concepts follows BOJ 단계별로 풀어보기 (boj-steps.v1.json); candidates come from small solved.ac searches
// for the next concept, never from a bulk catalog.
import steps from './boj-steps.v1.json' with {type:'json'};
import {SOLVEDAC_TAG_MAP,solvedacTagEntries} from './solvedac-tags.mjs';
import {levelFromRating} from './correspondence.mjs';
import {startPointLevel} from './placement.mjs';
import {seoulDate} from '../core/seoul-date.mjs';

export const BOJ_STEPS=steps;
/** Navigation grouping only (problem explorer): the 단계별로 풀어보기 section whose authored query_tags best match a
 * problem's solved.ac tags — most shared tags, then the more specific section (fewer tags), then the later section.
 * Not a concept assignment: mastery still reads concepts only from Memo tags or the approved tag map. */
export function bojStepOf(tags=[]){
  const own=new Set(tags),better=(x,y)=>{for(let i=0;i<x.length;i++)if(x[i]!==y[i])return x[i]>y[i];return false;};let best=null;
  for(const s of steps.steps){const hit=s.query_tags.filter(t=>own.has(t)).length;if(!hit)continue;
    const rank=[hit,-s.query_tags.length,s.order];if(!best||better(rank,best.rank))best={rank,step:s};}
  return best?{order:best.step.order,step:best.step.step,title:best.step.title}:null;
}
export const LEVEL_SOURCE=Object.freeze({recorded_solves:'기록한 풀이',self_report:'설문 티어',community_correspondence:'CF/AtCoder 레이팅 대응표',default:'기본값'});
// Silver 2 – Platinum 5 (R30, measured 2026-12-20, research/coding_test_range): the tony9402 coding-test list's 10–90%
// levels (Silver 4 – Gold 2) raised by +2, the gap between Samsung SW test and Kakao 2025 H2 round 1 problems (median
// Gold 3) and that list (median Gold 5). Only hi limits recommendations; lo documents the band.
export const CODING_TEST_BAND=Object.freeze({lo:9,hi:16});
// coding_test scope for BOJ: concepts of the step sections marked coding_test. Not the CF/AtCoder interview list,
// which leaves out implementation, number theory and geometry that Korean coding tests do use.
export const CODING_TEST_CONCEPTS=new Set(steps.steps.filter(s=>s.coding_test).flatMap(s=>s.concepts));
const CORE=CODING_TEST_CONCEPTS;
const RARE=new Set(SOLVEDAC_TAG_MAP.rare_tags.keys);
const TIERS=['bronze','silver','gold','platinum','diamond','ruby'];
export function tierLevel(tier){
  if(tier==='unrated')return 0;if(tier==='master')return 31;
  const m=/^([a-z]+)([1-5])$/.exec(tier??'');if(!m||!TIERS.includes(m[1]))return null;
  return TIERS.indexOf(m[1])*5+(6-Number(m[2]));
}
export function levelName(level){
  if(!Number.isInteger(level))return null;if(level===0)return 'Unrated';if(level>=31)return 'Master';
  const t=TIERS[Math.floor((level-1)/5)];return t[0].toUpperCase()+t.slice(1)+' '+['V','IV','III','II','I'][(level-1)%5];
}
// Concepts of a cached problem through the owner-approved B3 map only (unapproved map → no concepts).
const conceptsOfTags=new WeakMap(); // tags → concepts, kept for each tag map: a plan asks this for every problem
export function problemConcepts(problem,entries=solvedacTagEntries()){
  const tags=problem?.tags??[],key=tags.join();let known=conceptsOfTags.get(entries);
  if(!known)conceptsOfTags.set(entries,known=new Map());
  if(!known.has(key))known.set(key,Object.freeze([...new Set(entries.filter(e=>tags.includes(e.native_tag)).map(e=>e.concept_id))].sort()));
  return known.get(key);
}
/** The solved.ac tags to search for one type of a step: the step's own, unless none of them carries the type (step 14
 * teaches ordered sets, tag treeset, but searches set and hashset). */
export function tagsOfType(concept,step,entries=solvedacTagEntries()){
  const own=entries.filter(e=>e.concept_id===concept).map(e=>e.native_tag);
  return !own.length||step.query_tags.some(t=>own.includes(t))?step.query_tags:own;
}
/** Coding-test scope of a Baekjoon problem: up to Platinum 5 (R30), concepts of Korean coding tests, no rare tag. */
export const codingTestProblem=(p,concepts=problemConcepts(p))=>p.level<=CODING_TEST_BAND.hi&&!(p.tags??[]).some(t=>RARE.has(t))&&concepts.every(c=>CORE.has(c));
const median=xs=>{const s=[...xs].sort((a,b)=>a-b);return s.length?s.length%2?s[(s.length-1)/2]:(s[s.length/2-1]+s[s.length/2])/2:null;};
// Survey confidence 1–5 shifts a self-reported starting level (R29): 1 = "기억이 안 나요" goes back five levels,
// 3 = "적당한 것" keeps it. Without a tier or a rating it shifts the default level. Authored offsets; recorded solves are never shifted.
export const CONFIDENCE_OFFSET=Object.freeze({1:-5,2:-2,3:0,4:1,5:2});
// Success-only heuristic: the median level of the 10 most recent solves with a known level (≥3 needed),
// else the X5 start point (a finished placement test, else the 75th percentile of imported past solves),
// else the survey tier, else a CF/AtCoder rating through the community correspondence (R32), else a labelled default.
// A finished placement test measured the learner on its day: only newer solves replace it (R37, "새 풀이 기록 3개"). Solves from
// before it, and the test's own problems copied into the log, do not. A solve without a date still counts.
// on: the day the level is asked for; before the test it is the level of the records then.
export function sinceTest(solves,startPoint,on){
  const test=startPoint?.placement;if(!test?.finished_at||startPointLevel({placement:test})===null)return solves;
  const day=seoulDate(new Date(test.finished_at)),items=new Set(test.items.map(i=>String(i.problem_id)));
  if(on&&on<day)return solves;
  return solves.filter(s=>!s.date||s.date>day||s.date===day&&!items.has(String(s.id)));
}
export function bojLevel({solves=[],cache={},profile=null,startPoint=null,on=null}){
  const known=sinceTest(solves,startPoint,on).map(s=>({...s,level:cache[s.id]?.level})).filter(s=>Number.isInteger(s.level)&&s.level>0)
    .sort((a,b)=>String(b.date??'').localeCompare(String(a.date??''))).slice(0,10);
  if(known.length>=3)return {level:Math.round(median(known.map(s=>s.level))),source:'recorded_solves',n:known.length};
  const start=startPointLevel(startPoint);if(start)return {...start,n:known.length,...(start.n!=null?{start_n:start.n}:{})};
  const shift=CONFIDENCE_OFFSET[profile?.self_level]??0,clamp=x=>Math.max(1,Math.min(30,x+shift)),extra=shift?{confidence:profile.self_level,offset:shift}:{};
  const self=tierLevel(profile?.solvedac_tier);
  if(self!==null&&self>0)return {level:clamp(self),source:'self_report',n:known.length,...extra};
  for(const platform of ['codeforces','atcoder']){
    const mapped=levelFromRating(platform,profile?.self_ratings?.[platform]);
    if(mapped)return {level:clamp(mapped.level),source:'community_correspondence',from:platform,n:known.length,...extra};
  }
  return {level:clamp(6),source:'default',n:known.length,...extra};
}
// Where in BOJ 단계별로 풀어보기 to start for a level (authored): earlier steps count as passed for ordering only,
// they add no concept evidence. Bronze → 문법 1, low Silver → 연습 1, Silver II–Gold V → 브루트 포스, …
export const STEP_ENTRY=Object.freeze([[5,1],[8,7],[11,12],[13,16],[15,21],[Infinity,27]]);
export const entryOrder=level=>STEP_ENTRY.find(([max])=>level<=max)[1];
// Spread around the estimate (owner, 2026-12-10): four levels below for warm-up to two above for stretch, so a
// Silver III estimate yields Bronze II – Silver I. coding_test keeps the Platinum 5 ceiling (R30).
export const WINDOW_BELOW=4,WINDOW_ABOVE=2;
export function levelWindow(level,purpose){
  const lo=Math.max(1,level-WINDOW_BELOW),hi=level+WINDOW_ABOVE;
  return purpose==='coding_test'?{lo:Math.min(lo,CODING_TEST_BAND.hi),hi:Math.min(Math.max(hi,lo),CODING_TEST_BAND.hi)}:{lo,hi};
}
/** Window split into warm-up / current / stretch bands, searched separately so "most solved" sorting does not
 * fill every result with the easiest level. */
export function levelBands(window,level){
  const cut=Math.min(Math.max(level,window.lo),window.hi),mid=Math.max(window.lo,Math.min(cut-2,cut));
  const bands=[[window.lo,mid-1,'warmup'],[mid,cut,'current'],[cut+1,window.hi,'stretch']];
  return bands.filter(([lo,hi])=>lo<=hi).map(([lo,hi,role])=>({lo,hi,role}));
}
export const ROLE_LABEL=Object.freeze({warmup:'워밍업',current:'현재 수준',stretch:'도전'});
// One candidate per level, levels spread evenly from easiest to hardest available, then the best of the rest.
export function spreadByLevel(candidates,limit=5){
  const byLevel=new Map();for(const c of candidates){const list=byLevel.get(c.level)??[];list.push(c);byLevel.set(c.level,list);}
  const levels=[...byLevel.keys()].sort((a,b)=>a-b),picked=[];
  const n=Math.min(limit,levels.length);
  for(let i=0;i<n;i++){const level=levels[n===1?0:Math.round(i*(levels.length-1)/(n-1))];const best=byLevel.get(level).shift();if(best&&!picked.includes(best))picked.push(best);}
  for(const c of [...candidates].sort((a,b)=>b.score-a.score||a.id-b.id)){if(picked.length>=limit)break;if(!picked.includes(c))picked.push(c);}
  return picked.sort((a,b)=>a.level-b.level||b.score-a.score);
}
// Next steps in BOJ order whose concepts still have fewer than `enough` recorded successes (any platform).
// has: whether a step has a problem to give; without it every step counts.
export function nextSteps({conceptCounts={},purpose=null,enough=3,limit=2,from=1,has=()=>true}){
  const out=[];
  for(const s of steps.steps){
    if(s.order<from||!has(s))continue;
    if(!s.concepts.length||!s.query_tags.length)continue;
    if(purpose==='coding_test'&&!s.coding_test)continue;
    if(s.concepts.every(c=>(conceptCounts[c]??0)>=enough))continue;
    out.push(s);if(out.length>=limit)break;
  }
  return out;
}
/** How many successes make a step done now: 3, and 3 more each time every step from the start has them, so that the steps
 * begin again with the least practised concepts instead of ending. */
export function stepRound({conceptCounts={},purpose=null,from=1,enough=3,has=()=>true}){
  const open=steps.steps.filter(s=>s.order>=from&&has(s)&&s.concepts.length&&s.query_tags.length&&(purpose!=='coding_test'||s.coding_test));
  const least=Math.min(...open.flatMap(s=>s.concepts.map(c=>conceptCounts[c]??0)));
  return Number.isFinite(least)?(Math.floor(least/enough)+1)*enough:enough;
}
export function searchQueries(plan){
  return plan.steps.flatMap(s=>plan.bands.map(b=>({step:s.step,role:b.role,query:`(${s.query_tags.map(t=>'#'+t).join('|')}) *${b.lo}..${b.hi}`})));
}
// boj-lane-v3 (R38, owner 2026-12-16). Two changes from v2:
// - the pool is every fetched problem that carries a tag of the next steps, not only the last search results, so a
//   month fetched at once is used without another request;
// - the score says how close a problem is to the level wanted now. Without a goal that is the current estimate. With a
//   target tier and date it is the point of this week on the straight line from the start to the target, never below the
//   estimate and never outside the window.
// Weights are authored, not fitted. Step and solver terms keep their v2 size.
export const LANE_POLICY='boj-lane-v3',LANE_WEIGHTS=Object.freeze({step:1,level:0.5,solvers:0.6});
export const DAY_MS=86400000,isoDay=v=>/^\d{4}-\d{2}-\d{2}/.test(v??'')?v.slice(0,10):null;
/** The day the goal was saved in Korea, or today when that is earlier. */
export const goalAnchor=(profile,date)=>[profile?.answered_at?seoulDate(new Date(profile.answered_at)):null,date].filter(Boolean).sort()[0]??null;
/** from: the estimated level on the day the goal was saved, so that getting better does not move the start of the path. */
export function laneGoal({profile,level,window,date,from=null}){
  const target=tierLevel(profile?.target_tier),until=isoDay(profile?.target_date);
  if(!target||!date||!until||until<=date)return null;
  const anchor=goalAnchor(profile,date),self=tierLevel(profile.solvedac_tier);
  const start=from??(self>0?self:level),total=Math.max(1,(Date.parse(until)-Date.parse(anchor))/DAY_MS);
  const weekEnd=(Math.floor((Date.parse(date)-Date.parse(anchor))/DAY_MS/7)+1)*7;
  const path=start+(target-start)*Math.min(1,weekEnd/total),wanted=Math.min(window.hi,Math.max(level,Math.round(path)));
  return {target_level:target,target_name:levelName(target),target_date:until,days_left:Math.round((Date.parse(until)-Date.parse(date))/DAY_MS),
    start_level:start,anchored_on:anchor,week_level:wanted,week_name:levelName(wanted)};
}
/** Fetched problems that carry a tag of the step and lie in the window, most solved first. */
export function fetchedForStep(cache,step,window){
  const tags=new Set(step.query_tags);
  return Object.entries(cache).filter(([,p])=>Number.isInteger(p?.level)&&p.level>=window.lo&&p.level<=window.hi&&(p.tags??[]).some(t=>tags.has(t)))
    .sort(([a,p],[b,q])=>(q.solved_count??0)-(p.solved_count??0)||Number(a)-Number(b)).map(([id])=>id);
}
export const fitsLane=(p,window,purpose,entries)=>Number.isInteger(p?.level)&&p.level>=window.lo&&p.level<=window.hi
  &&(purpose!=='coding_test'||codingTestProblem(p,problemConcepts(p,entries)));
export function planBojLane({solves=[],cache={},profile=null,startPoint=null,conceptCounts={},results={},date=null,limit=5,order='level'}){
  const purpose=profile?.purpose??null,entries=solvedacTagEntries();
  const level=bojLevel({solves,cache,profile,startPoint}),window=levelWindow(level.level,purpose);
  const anchor=goalAnchor(profile,date),from=anchor?bojLevel({solves:solves.filter(s=>s.date&&s.date<=anchor),cache,profile,startPoint}).level:null;
  const goal=laneGoal({profile,level:level.level,window,date,from}),wanted=goal?.week_level??Math.min(level.level,window.hi);
  const entry=entryOrder(level.level),solved=new Set(solves.map(s=>String(s.id)));
  const upcoming=(has,from=entry)=>nextSteps({conceptCounts,purpose,from,has,enough:stepRound({conceptCounts,purpose,from,has})});
  // Searches ask for the next steps. Picks come from the next steps that have a problem here: a step whose problems are all
  // solved, or none of which is at this level, would otherwise hold its place and end the picks with others still left.
  // When the steps from the start have nothing more, the earlier ones give what they have.
  const open=new Set(Object.entries(cache).filter(([id,p])=>!solved.has(id)&&fitsLane(p,window,purpose,entries)).flatMap(([,p])=>p.tags??[]));
  const has=s=>s.query_tags.some(t=>open.has(t)),wantedSteps=upcoming(()=>true);
  const next=[upcoming(has),upcoming(has,1),wantedSteps].find(list=>list.length)??[];
  const plan={policy:LANE_POLICY,purpose,level:{...level,name:levelName(level.level)},window:{...window,lo_name:levelName(window.lo),hi_name:levelName(window.hi)},...(goal?{goal}:{}),
    bands:levelBands(window,level.level),entry:{order:entry,title:steps.steps[entry-1].title},
    steps:next.map(s=>({step:s.step,order:s.order,title:s.title,concepts:s.concepts,query_tags:s.query_tags})),tag_map_active:entries.length>0};
  plan.queries=searchQueries({...plan,steps:wantedSteps});
  const seen=new Set(),candidates=[],span=Math.max(1,window.hi-window.lo);
  for(const step of plan.steps)for(const id of [...plan.queries.filter(q=>q.step===step.step).flatMap(q=>results[q.query]??[]),...fetchedForStep(cache,step,window)]){
    const p=cache[id];if(solved.has(String(id))||seen.has(String(id))||!fitsLane(p,window,purpose,entries))continue;
    const concepts=problemConcepts(p,entries);
    seen.add(String(id));
    const role=plan.bands.find(b=>p.level>=b.lo&&p.level<=b.hi).role;
    const components={S:step.order===plan.steps[0].order?1:0.5,L:Math.max(0,1-Math.abs(p.level-wanted)/span),P:Math.min(1,Math.log10(1+(p.solved_count??0))/6)};
    const score=components.S*LANE_WEIGHTS.step+components.L*LANE_WEIGHTS.level+components.P*LANE_WEIGHTS.solvers;
    candidates.push({problem_key:`baekjoon:${id}`,id:Number(id),title:p.title??String(id),url:`https://www.acmicpc.net/problem/${id}`,level:p.level,level_name:levelName(p.level),
      concepts,step:step.step,step_title:step.title,solved_count:p.solved_count??null,role,components,weights:{...LANE_WEIGHTS},score,
      reason:`${ROLE_LABEL[role]} · 단계별 "${step.title}" 다음 개념 · ${levelName(p.level)} (현재 추정 ${levelName(level.level)}, `
        +`${LEVEL_SOURCE[level.source]}${level.offset?`, 시작 레벨 ${level.confidence}`:''})`
        +`${goal?` · 목표 ${goal.target_name} D-${goal.days_left}, 이번 주 ${goal.week_name}`:''} · 푼 사람 ${p.solved_count??'미확인'}명`,
      source:'solvedac_search'});
  }
  const byScore=(a,b)=>b.score-a.score||a.id-b.id;
  return {...plan,candidates:order==='score'?candidates.sort(byScore).slice(0,limit):spreadByLevel(candidates,limit),limitations:['level estimate is a success-only heuristic on the solved.ac scale','step concepts and the Silver 2–Platinum 5 band are authored/owner judgments, not validated outcomes',...(entries.length?[]:['solved.ac tag map not approved: concept filters cannot see BOJ tags'])]};
}
