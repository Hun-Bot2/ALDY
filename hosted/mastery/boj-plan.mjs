// Daily plan for a learner who chose "백준만" in the survey (product R38). New problems come from the Baekjoon lane
// (boj-lane-v4, R52; boj-lane-v3 for engine-1 and engine-3) over problems this computer already fetched; no network.
// Reviews come from study-review.mjs (R47), limited to Baekjoon problems. Pure.
import {planBojLane,problemConcepts} from './boj-lane.mjs';
import {planBojLaneV4} from './boj-lane-v4.mjs';
import {markedOutcome} from './engine-1.mjs';
import {deriveStudyObservations,isRecordedFailure} from './observations.mjs';
import {canonicalKey} from './related.mjs';

export const PLAN_CANDIDATES=16; // as many as a daily plan keeps for the other platforms
export const isBojOnly=preferences=>preferences?.learner_profile?.platform_scope==='baekjoon';
/** Contest learners get Codeforces and AtCoder features such as the official rating (R46). */
export const isContestLearner=preferences=>preferences?.learner_profile?.purpose==='contest'&&!isBojOnly(preferences);
/** New problems come from Baekjoon alone: the learner chose "백준만", or prepares for a coding test and has Baekjoon
 * problems on this computer (R38 보충). */
export const newFromBoj=(preferences,daily)=>isBojOnly(preferences)||preferences?.learner_profile?.purpose==='coding_test'&&Boolean(daily?.next);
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

const SOLVED=new Set(['independent','assisted','reported_completion']);
/**
 * The first result of each problem, on any platform: {key, date, y, minutes}. y: 1 alone, 0 helped or not solved (R48),
 * null unmarked. Only the first day a problem was recorded counts, so solving it later as a review does not erase the day
 * it could not be solved (deriveStudyObservations keeps the last record instead).
 */
export function firstRecords(attempts,catalog){
  const first=new Map(),dayOf=a=>a.study?.completed_on??a.study?.record_date??null;
  const rows=attempts.filter(a=>isRecordedFailure(a)||SOLVED.has(a.recorded_outcome??a.outcome)).map(a=>({a,date:dayOf(a)}))
    .sort((x,y)=>(x.date??'9').localeCompare(y.date??'9')||x.a.occurred_at.localeCompare(y.a.occurred_at)||x.a.id.localeCompare(y.a.id));
  for(const {a,date} of rows){
    const key=canonicalKey(catalog,a.problem_key),s=a.study??null,old=first.get(key);
    if(old&&(old.y!==null||old.date!==date))continue;
    const y=markedOutcome({outcome:isRecordedFailure(a)?'failed':'solved',review_needed:s?.review_needed??null,ai_help:s?.ai_help??null});
    first.set(key,{key,date,y,minutes:a.self_seconds!=null?a.self_seconds/60:a.self_minutes??null});
  }
  return [...first.values()];
}
/** What the Baekjoon level reads: the first result of each Baekjoon problem. */
export const bojRecords=records=>records.filter(r=>r.key.startsWith('baekjoon:')).map(({key,...r})=>({id:key.split(':')[1],...r}));
export const PACE_DAYS=14;
/** New problems a day over the last two weeks, at least one: whether the days left allow every type (R52). */
export function recentPace(records,date){
  const from=new Date(Date.parse(date)-PACE_DAYS*864e5).toISOString().slice(0,10);
  return Math.max(1,records.filter(r=>r.date&&r.date>from&&r.date<=date).length/PACE_DAYS);
}

/** The lane as the daily plan reads it: picks shown on an earlier day wait out the cooldown unless nothing else is left.
 * The limit is taken after that, or the best 16 problems would be all there is until the cooldown ends.
 * reserved: problems today's reviews already use (R47). */
export function planBojDaily({date,ledger,catalog,preferences,priorPlans=[],cache,limit=PLAN_CANDIDATES,reserved=[],lanePolicy='boj-lane-v4',compare=false}){
  const cutoff=ledger.cutoff?Date.parse(ledger.cutoff):Date.parse(`${date}T23:59:59.999+09:00`);
  const attempts=(ledger.attempts??[]).filter(a=>Date.parse(a.recorded_at??a.occurred_at)<=cutoff&&(!a.study?.completed_on||a.study.completed_on<=date));
  const {solves,conceptCounts}=bojInputs(deriveStudyObservations(attempts,catalog).observations,cache);
  const results=Object.fromEntries(Object.entries(cache.searches??{}).map(([q,v])=>[q,v.ids]));
  const input={solves,conceptCounts,results,cache:cache.problems??{},profile:preferences.learner_profile,startPoint:preferences.start_point??null,
    date,limit:Infinity,order:'score'};
  const records=firstRecords(attempts,catalog),v3=lanePolicy==='boj-lane-v3';
  const lane=v3?planBojLane(input):planBojLaneV4({...input,records:bojRecords(records),pace:recentPace(records,date)});
  const exposed=new Set(),cooldown=preferences.mastery?.cooldown_days??30;
  for(const p of priorPlans){
    const age=(Date.parse(date)-Date.parse(p.date??p.local_date))/86400000;
    if(age>0&&age<cooldown)for(const s of p.slots??[])if(s.kind!=='review')exposed.add(canonicalKey(catalog,s.problem_key));
  }
  const choose=list=>{const free=list.filter(c=>!reserved.includes(c.problem_key)),fresh=free.filter(c=>!exposed.has(c.problem_key));return fresh.length?fresh:free;};
  const rows=choose(lane.candidates).slice(0,limit).map(c=>({
    policy:lane.policy,problem_key:c.problem_key,platform:'baekjoon',title:c.title,url:c.url,kind:'practice',action:'practice',
    concept:c.concepts[0]??null,concepts:c.concepts,rating:c.level,difficulty:c.level,level_name:c.level_name,role:c.role,step_title:c.step_title,
    estimate:{p:null,interval:null,prior:'unknown'},components:c.components,weights:c.weights,benefit_proxy:c.score,eligible:true,reason:c.reason,
    ...(c.forecast?{forecast:c.forecast}:{}),limitations:lane.limitations}));
  const daily={lane,rows,next:rows[0]??null};if(v3||!compare)return daily;
  // Saved with the plan before any result is known, never shown: what v3 would have said on the same day, to compare the
  // two with the records that follow (research/boj_lane_v4/compare.mjs).
  const old=planBojLane(input),pick=choose(old.candidates)[0];
  return {...daily,forecast_log:{policy:lane.policy,level:lane.level,
    compare:{policy:old.policy,level:old.level,pick:pick?{problem_key:pick.problem_key,level:pick.level}:null}}};
}

/** Puts the Baekjoon picks where the dashboard reads the engine's own; concept mastery and diagnostics stay.
 * platform_scope says where this plan's new problems come from; the profile keeps what the learner chose. */
export function bojProgression(progression,{lane,rows,next},scope='baekjoon'){
  const {goal,alternatives,recommendation_candidates,...rest}=progression;
  return {...rest,policy:lane.policy,engine_policy:progression.policy,platform_scope:'baekjoon',status:next?'available':'insufficient_local_problems',next,
    ...(progression.profile?{profile:{...progression.profile,concept_scope:'baekjoon-steps',platform_scope:scope,...(lane.goal?{target_tier:lane.goal.target_name}:{})}}:{}),
    boj:{level:lane.level,window:lane.window,entry:lane.entry,steps:lane.steps.map(s=>s.title),...(lane.goal?{goal:lane.goal}:{}),...(lane.exam?{exam:lane.exam}:{})},
    alternatives:rows.slice(1,4).map(r=>({problem_key:r.problem_key,concept:r.concept,benefit_proxy:r.benefit_proxy})),recommendation_candidates:rows};
}
