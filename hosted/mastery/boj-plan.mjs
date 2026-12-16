// Daily plan for a learner who chose "백준만" in the survey (product R38). New problems come from the Baekjoon lane
// (boj-lane-v3: step order, solved.ac level, solver count) over problems this computer already fetched; no network.
// Reviews keep the engine's own rule and are limited to Baekjoon problems. Pure.
import {planBojLane,problemConcepts} from './boj-lane.mjs';
import {deriveStudyObservations} from './observations.mjs';
import {canonicalKey} from './related.mjs';

export const PLAN_CANDIDATES=16; // as many as a daily plan keeps for the other platforms
export const isBojOnly=preferences=>preferences?.learner_profile?.platform_scope==='baekjoon';
const bojId=o=>o.problem_key.split(':')[1];

/** Solved Baekjoon ids and recorded successes per concept (any platform) from the study observations. */
export function bojInputs(observations,cache){
  const conceptCounts={};
  for(const o of observations){
    const concepts=o.platform==='baekjoon'&&!o.concepts.length?problemConcepts(cache.problems?.[bojId(o)]):o.concepts;
    for(const c of concepts)conceptCounts[c]=(conceptCounts[c]??0)+1;
  }
  return {solves:observations.filter(o=>o.platform==='baekjoon').map(o=>({id:bojId(o),date:o.completed_on??o.date})),conceptCounts};
}

/** The lane as the daily plan reads it: picks shown on an earlier day wait out the cooldown unless nothing else is left. */
export function planBojDaily({date,ledger,catalog,preferences,priorPlans=[],cache,limit=PLAN_CANDIDATES}){
  const cutoff=ledger.cutoff?Date.parse(ledger.cutoff):Date.parse(`${date}T23:59:59.999+09:00`);
  const attempts=(ledger.attempts??[]).filter(a=>Date.parse(a.recorded_at??a.occurred_at)<=cutoff&&(!a.study?.completed_on||a.study.completed_on<=date));
  const {solves,conceptCounts}=bojInputs(deriveStudyObservations(attempts,catalog).observations,cache);
  const results=Object.fromEntries(Object.entries(cache.searches??{}).map(([q,v])=>[q,v.ids]));
  const lane=planBojLane({solves,conceptCounts,results,cache:cache.problems??{},profile:preferences.learner_profile,startPoint:preferences.start_point??null,date,limit,order:'score'});
  const exposed=new Set(),cooldown=preferences.mastery?.cooldown_days??30;
  for(const p of priorPlans){
    const age=(Date.parse(date)-Date.parse(p.date??p.local_date))/86400000;
    if(age>0&&age<cooldown)for(const s of p.slots??[])if(s.kind!=='review')exposed.add(canonicalKey(catalog,s.problem_key));
  }
  const fresh=lane.candidates.filter(c=>!exposed.has(c.problem_key)),rows=(fresh.length?fresh:lane.candidates).map(c=>({
    policy:lane.policy,problem_key:c.problem_key,platform:'baekjoon',title:c.title,url:c.url,kind:'practice',action:'practice',
    concept:c.concepts[0]??null,concepts:c.concepts,rating:c.level,difficulty:c.level,level_name:c.level_name,role:c.role,step_title:c.step_title,
    estimate:{p:null,interval:null,prior:'unknown'},components:c.components,weights:c.weights,benefit_proxy:c.score,eligible:true,reason:c.reason,
    limitations:lane.limitations}));
  return {lane,rows,next:rows[0]??null};
}

/** Puts the Baekjoon picks where the dashboard reads the engine's own; concept mastery and diagnostics stay. */
export function bojProgression(progression,{lane,rows,next}){
  const {goal,alternatives,recommendation_candidates,...rest}=progression;
  return {...rest,policy:lane.policy,engine_policy:progression.policy,platform_scope:'baekjoon',status:next?'available':'insufficient_local_problems',next,
    ...(progression.profile?{profile:{...progression.profile,concept_scope:'baekjoon-steps',platform_scope:'baekjoon',...(lane.goal?{target_tier:lane.goal.target_name}:{})}}:{}),
    boj:{level:lane.level,window:lane.window,entry:lane.entry,steps:lane.steps.map(s=>s.title),...(lane.goal?{goal:lane.goal}:{})},
    alternatives:rows.slice(1,4).map(r=>({problem_key:r.problem_key,concept:r.concept,benefit_proxy:r.benefit_proxy})),recommendation_candidates:rows};
}
