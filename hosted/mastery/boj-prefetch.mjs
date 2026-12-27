// "한 달치 백준 문제 받기": which solved.ac searches one fetch makes and how many problems it keeps. Pure.
// Sizes come from research/boj_prefetch (owner's pace by tier, 30 days, one level of growth a week, 95th percentile):
// a learner following BOJ 단계별로 풀어보기 needs `per_concept` untried problems in each concept of the steps reached in a
// month, spread over the levels the window can reach, so at least 3 choices stay inside the current window.
import {BOJ_STEPS,entryOrder,levelWindow,tagsOfType,CODING_TEST_BAND} from './boj-lane.mjs';
import {nextRound} from './boj-lane-v4.mjs';
import {SITES_FROM} from './site-level.mjs';
import {seoulDate} from '../core/seoul-date.mjs';

// v2: one search per concept over all levels, then only the short bands. v3: the least solved concepts first, none left out for good.
export const PREFETCH_POLICY='boj-prefetch-month-v3';
// Per tier family of the estimated level: concepts reached in a month (95th pct) and problems to keep per concept.
export const PREFETCH_BY_TIER=Object.freeze({
  bronze:{concepts:26,per_concept:9},silver:{concepts:26,per_concept:9},gold:{concepts:24,per_concept:13},
  platinum:{concepts:16,per_concept:9},diamond:{concepts:10,per_concept:9},ruby:{concepts:10,per_concept:9},
});
export const PREFETCH_GROWTH_LEVELS=4; // one level a week over 30 days
export const PREFETCH_BANDS=3;
export const PREFETCH_DAYS=28; // once in four weeks (R57)
const TIERS=['bronze','silver','gold','platinum','diamond','ruby'];
const MAX_TAGS=7; // solved.ac: searches without a user token take at most 8 terms (7 tags + the level range)

export function tierOf(level){return TIERS[Math.min(5,Math.max(0,Math.floor((Math.max(1,level)-1)/5)))];}

/** Plan for a learner at `level` (solved.ac 1–30). `conceptCounts` = recorded successes per concept (any platform).
 * everyType: before a coding test with a date the plan runs over all types from the first step (boj-lane-v4, R52); a month
 * then holds the most concepts any tier fetches, so the cost stays what the screen says. */
// elsewhere(lo, hi, n): the types other sites already have n problems of (R55). They are searched once over all levels.
// A Bronze learner's new problems come from Baekjoon alone, so every type is searched in full there.
export function prefetchPlan({level,purpose=null,conceptCounts={},everyType=false,elsewhere=null,from=everyType?1:entryOrder(level)}){
  const tier=tierOf(level),own=PREFETCH_BY_TIER[tier],coding=purpose==='coding_test';
  const size=everyType?{...own,concepts:Math.max(...Object.values(PREFETCH_BY_TIER).map(t=>t.concepts))}:own;
  const steps=BOJ_STEPS.steps.filter(s=>s.concepts.length&&s.query_tags.length&&(!coding||s.coding_test)&&s.order>=from);
  // The concepts of the month: the least solved first, in the rounds the lane fills them (nextRound), step order within a round. When
  // they do not all fit (27 types before a test, 26 a month) the ones left out are the most solved, so each gets its turn, and a
  // concept that has no problem at these levels keeps no other out. They are fetched in step order: a run that stopped half way
  // can go on after a few solves.
  const round=c=>nextRound(conceptCounts[c]??0,everyType),chosen=new Set([...new Set(steps.flatMap(s=>s.concepts))].sort((a,b)=>round(a)-round(b)).slice(0,size.concepts));
  const concepts=[];
  for(const s of steps)for(const c of s.concepts){
    if(!chosen.has(c))continue;
    let row=concepts.find(x=>x.id===c);
    if(!row){row={id:c,tags:[],step:s.order};concepts.push(row);}
    for(const t of tagsOfType(c,s))if(!row.tags.includes(t)&&row.tags.length<MAX_TAGS)row.tags.push(t);
  }
  // Levels: today's window up to the window after a month of growth, split into equal bands.
  const now=levelWindow(level,purpose),later=levelWindow(Math.min(30,level+PREFETCH_GROWTH_LEVELS),purpose);
  const lo=now.lo,hi=Math.max(now.hi,coding?Math.min(later.hi,CODING_TEST_BAND.hi):later.hi),span=hi-lo+1,n=Math.min(PREFETCH_BANDS,span);
  const bands=Array.from({length:n},(_,i)=>({lo:lo+Math.floor(i*span/n),hi:lo+Math.floor((i+1)*span/n)-1}));
  const keep=Math.ceil(size.per_concept/n);
  const query=(c,from,to)=>`(${c.tags.map(t=>'#'+t).join('|')}) *${from}..${to}`;
  const filled=(level>=SITES_FROM?elsewhere?.(lo,hi,size.per_concept):null)??new Set();
  const groups=concepts.map(c=>({concept:c.id,tags:[...c.tags],keep,query:query(c,lo,hi),bands:(filled.has(c.id)?[]:bands).map(b=>({...b,query:query(c,b.lo,b.hi)}))}));
  return {policy:PREFETCH_POLICY,level,tier,purpose,per_concept:keep*n,concepts:concepts.map(c=>c.id),bands,groups,problems:keep*n*concepts.length};
}
/** The searches of a plan as one key: the same key brings the same problems. The searches per band count too: a type that other
 * sites already fill has none, so "백준만" asks for more than "여러 사이트 함께" over the same types and levels. */
export const planKey=plan=>plan.groups.flatMap(g=>[g.query,...g.bands.map(b=>b.query)]).join(' ');
/** The survey answers the month depends on. A test date counts as given or not: moving it brings the same problems. */
export const monthSurvey=({profile=null,everyType=false})=>({purpose:profile?.purpose??null,dated:Boolean(everyType),platform_scope:profile?.platform_scope??'all'});
/** The run that stopped less than a week ago with these answers. It keeps the level it began with: the problems it brings can carry
 * the levels of recorded ones, and an estimate that moves half way would start the plan over. */
export const unfinishedMonth=(last,survey,now=new Date())=>last&&!last.finished_at&&now-new Date(last.started_at)<7*864e5
  &&Object.entries(survey).every(([k,v])=>last.survey?.[k]===v)?last:null;
/** The Korean day ('YYYY-MM-DD') a finished fetch holds the month until, or null when it holds nothing any more. */
function heldUntil(done,now){
  const finished=Date.parse(done?.finished_at??'');if(!Number.isFinite(finished))return null;
  const day=seoulDate(new Date(finished)),today=seoulDate(now),until=new Date(Date.parse(day)+PREFETCH_DAYS*864e5).toISOString().slice(0,10);
  return day<=today&&today<until?until:null; // a day still to come: the computer's clock was set back
}
/** The saved record with the finished fetches before it that still hold a month: going back to an earlier survey finds its own. */
export const finishedBefore=(last,now)=>last?[...(last.before??[]),last].filter(r=>heldUntil(r,now))
  .map(({policy,plan_key,survey,level,finished_at})=>({policy,plan_key,survey,level,finished_at})):[];
/** The Korean day from which the month can be fetched again, or null when it can be now (R57). `last` = the saved record of the
 * last fetch. A fetch that stopped half way goes on. Before that day the month opens when the survey changed, when the level left
 * the levels that were fetched, or when an older version fetched it (v2 left out the types solved three times); never for the
 * same searches. */
export function monthOpensOn({last,plan,survey,now=new Date()}){
  const key=planKey(plan);if(last&&!last.finished_at&&last.plan_key===key)return null;
  const same=r=>r.policy===plan.policy&&Object.entries(survey).every(([k,v])=>r.survey?.[k]===v)&&Math.abs(plan.level-r.level)<=PREFETCH_GROWTH_LEVELS;
  return finishedBefore(last,now).filter(r=>r.plan_key===key||same(r)).map(r=>heldUntil(r,now)).sort().at(-1)??null;
}
