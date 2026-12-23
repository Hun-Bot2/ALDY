// "한 달치 백준 문제 받기": which solved.ac searches one fetch makes and how many problems it keeps. Pure.
// Sizes come from research/boj_prefetch (owner's pace by tier, 30 days, one level of growth a week, 95th percentile):
// a learner following BOJ 단계별로 풀어보기 needs `per_concept` untried problems in each concept of the steps reached in a
// month, spread over the levels the window can reach, so at least 3 choices stay inside the current window.
import {BOJ_STEPS,entryOrder,levelWindow,stepRound,tagsOfType,CODING_TEST_BAND} from './boj-lane.mjs';

export const PREFETCH_POLICY='boj-prefetch-month-v2'; // v2: one search per concept over all levels, then only the short bands
// Per tier family of the estimated level: concepts reached in a month (95th pct) and problems to keep per concept.
export const PREFETCH_BY_TIER=Object.freeze({
  bronze:{concepts:26,per_concept:9},silver:{concepts:26,per_concept:9},gold:{concepts:24,per_concept:13},
  platinum:{concepts:16,per_concept:9},diamond:{concepts:10,per_concept:9},ruby:{concepts:10,per_concept:9},
});
export const PREFETCH_GROWTH_LEVELS=4; // one level a week over 30 days
export const PREFETCH_BANDS=3;
const TIERS=['bronze','silver','gold','platinum','diamond','ruby'];
const MAX_TAGS=7; // solved.ac: searches without a user token take at most 8 terms (7 tags + the level range)

export function tierOf(level){return TIERS[Math.min(5,Math.max(0,Math.floor((Math.max(1,level)-1)/5)))];}

/** Plan for a learner at `level` (solved.ac 1–30). `conceptCounts` = recorded successes per concept (any platform).
 * everyType: before a coding test with a date the plan runs over all types from the first step (boj-lane-v4, R52); a month
 * then holds the most concepts any tier fetches, so the cost stays what the screen says. */
export function prefetchPlan({level,purpose=null,conceptCounts={},everyType=false,from=everyType?1:entryOrder(level),enough=stepRound({conceptCounts,purpose,from})}){
  const tier=tierOf(level),own=PREFETCH_BY_TIER[tier],coding=purpose==='coding_test';
  const size=everyType?{...own,concepts:Math.max(...Object.values(PREFETCH_BY_TIER).map(t=>t.concepts))}:own;
  const steps=BOJ_STEPS.steps.filter(s=>s.concepts.length&&s.query_tags.length&&(!coding||s.coding_test)&&s.order>=from);
  // Concepts in step order, skipping those already solved `enough` times, until the month's count is reached.
  const concepts=[];
  for(const s of steps)for(const c of s.concepts){
    if((conceptCounts[c]??0)>=enough)continue;
    let row=concepts.find(x=>x.id===c);
    if(!row){if(concepts.length>=size.concepts)continue;row={id:c,tags:[],step:s.order};concepts.push(row);}
    for(const t of tagsOfType(c,s))if(!row.tags.includes(t)&&row.tags.length<MAX_TAGS)row.tags.push(t);
  }
  // Levels: today's window up to the window after a month of growth, split into equal bands.
  const now=levelWindow(level,purpose),later=levelWindow(Math.min(30,level+PREFETCH_GROWTH_LEVELS),purpose);
  const lo=now.lo,hi=Math.max(now.hi,coding?Math.min(later.hi,CODING_TEST_BAND.hi):later.hi),span=hi-lo+1,n=Math.min(PREFETCH_BANDS,span);
  const bands=Array.from({length:n},(_,i)=>({lo:lo+Math.floor(i*span/n),hi:lo+Math.floor((i+1)*span/n)-1}));
  const keep=Math.ceil(size.per_concept/n);
  const query=(c,from,to)=>`(${c.tags.map(t=>'#'+t).join('|')}) *${from}..${to}`;
  const groups=concepts.map(c=>({concept:c.id,tags:[...c.tags],keep,query:query(c,lo,hi),bands:bands.map(b=>({...b,query:query(c,b.lo,b.hi)}))}));
  return {policy:PREFETCH_POLICY,level,tier,purpose,per_concept:keep*n,concepts:concepts.map(c=>c.id),bands,groups,problems:keep*n*concepts.length};
}
