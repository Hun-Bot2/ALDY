import {planEngine1,planEngine3,planEngine4,profilePolicy,studyReviewQueue} from './engine-1.mjs';
// Node journal composition for the opt-in v2 view; no durable evidence changes.
import {planBaselineB} from './baseline-b.mjs';
import {planBojDaily,bojProgression,isBojOnly,newFromBoj,practicePace} from './boj-plan.mjs';
import {planReviews,reviewsPerDay} from './study-review.mjs';
import {deriveObservations} from './observations.mjs';
import {replayReviewsV2} from './reviews-v2.mjs';
import {reviewQueue} from './reviews.mjs';
import {skippedPicks} from './pick-skip.mjs';
import {seoulDate} from '../core/policy.mjs';
import {normalizeReview} from '../core/preferences.mjs';
import {defaultConfig} from './engine-config.mjs';
import {canonicalConfigHash} from './progression-hash.mjs';

const isEngine=p=>p==='engine-1'||p==='engine-3'||p==='engine-4';
/** engine-1 and engine-3 keep the Baekjoon lane they were studied with. */
export const lanePolicyOf=policy=>policy==='engine-4'?'boj-lane-v4':'boj-lane-v3';
export function v2ReviewQueue(ledger,catalog,date,config=defaultConfig){
  const states=replayReviewsV2(deriveObservations(ledger.attempts,catalog).observations,config);
  // Preserve v1 ordering contract while using v2's configured intervals for risk.
  const rows=reviewQueue(states,catalog,date);
  for(const row of rows)row.retention_risk=Math.min(1,(row.overdue_days+1)/config.review_days[row.review_stage]);
  return rows.sort((a,b)=>Number(b.due)-Number(a.due)||b.urgency-a.urgency||b.retention_risk-a.retention_risk||a.due_date.localeCompare(b.due_date)||a.problem_key.localeCompare(b.problem_key));
}
/** The reviews of a day: study-review-v1 (R47) for engine-4; engine-1 and engine-3 keep the queue they were studied with. */
export function studyReviews({date,ledger,catalog,preferences,priorPlans=[],boj=null,policy='engine-4',config=defaultConfig,keep=null}){
  if(policy!=='engine-4')return studyReviewQueue(ledger,catalog).filter(r=>!(boj&&isBojOnly(preferences))||r.platform==='baekjoon');
  const cutoff=ledger.cutoff?Date.parse(ledger.cutoff):Date.parse(`${date}T23:59:59.999+09:00`),profile=preferences.learner_profile??null;
  const attempts=(ledger.attempts??[]).filter(a=>Date.parse(a.recorded_at??a.occurred_at)<=cutoff&&(!a.study?.completed_on||a.study.completed_on<=date));
  return planReviews({date,attempts,catalog,cache:boj,priorPlans,profile,atcoderMax:profilePolicy(profile,config).atcoder_max,
    limit:reviewsPerDay(preferences),settings:preferences.review??{},
    avoid:[...newProblems(keep).map(s=>s.problem_key),...passedOver(ledger,date,catalog,preferences)]});
}
/** What the engine applied from the learner's review settings, and how many reviews wait: the settings card shows this. */
export function reviewLoad(rows,preferences){
  const today=rows.filter(r=>r.today).length,later=rows.filter(r=>!r.due).length;
  return {settings:normalizeReview(preferences.review??{}),per_day:reviewsPerDay(preferences),automatic:reviewsPerDay({...preferences,review:null}),
    open:rows.length,today,waiting:rows.length-today-later,later};
}
/** Problems the learner passed over (R54), for as long as a shown problem is not shown again. */
export const passedOver=(ledger,date,catalog,preferences)=>skippedPicks(ledger,date,catalog,preferences.mastery?.cooldown_days??30);
const newProblems=plan=>(plan?.slots??[]).filter(s=>s.kind!=='review');
/** The day's reviews with the new problems an earlier plan of the day showed: for a change of the review settings only (R49). */
function keepNewProblems(plan,earlier){
  const used=new Set(reservedBy(plan.slots.filter(s=>s.kind==='review'))),{recommendation_candidates:rows=[],...rest}=earlier.progression;
  return {...plan,slots:[...plan.slots.filter(s=>s.kind==='review'),...newProblems(earlier)],notes:earlier.notes,...(earlier.forecast_log?{forecast_log:earlier.forecast_log}:{}),
    progression:{...rest,recommendation_candidates:rows.filter(r=>!used.has(r.problem_key))}};
}
/** Problems with an open review, and those the day's reviews offer: a new pick must not be one of them. A problem the
 * learner could not solve (R48) is not in the list of solved ones, so its review is what keeps it out. */
export const reservedBy=rows=>[...new Set(rows.flatMap(r=>[r.problem_key,r.review_of,r.similar?.problem_key]).filter(Boolean))];
/** How many problems today, new ones and reviews together, when the learner has set no number (R52). */
export function dayAmount(attempts,date,preferences){
  const pace=practicePace(attempts,date,preferences);
  return {total:Math.max(1,Math.min(10,Math.round(pace))),pace:Math.round(pace*10)/10};
}
export function journalPlanBaselineB({date,now,ledger,catalog,preferences,priorPlans=[],config=defaultConfig,implementationHash,learnerId='local-owner',
  scope=null,policy='baseline-b',boj=null,keep=null}){
  // boj: the Baekjoon problems fetched on this computer. "백준만" (R38): every new problem and review is Baekjoon's.
  // Otherwise (R38 보충) the Baekjoon pick comes first and the engine's own pick follows it. For a coding test the lane gives
  // every new problem: Baekjoon and the other sites at random, by type and level (R55).
  const reviews=isEngine(policy)?studyReviews({date,ledger,catalog,preferences,priorPlans,boj,policy,config,keep}):v2ReviewQueue(ledger,catalog,date,config);
  const reserved=isEngine(policy)?[...reservedBy(reviews),...passedOver(ledger,date,catalog,preferences)]:[];
  const daily=boj&&isEngine(policy)?planBojDaily({date,ledger,catalog,preferences,priorPlans,cache:boj,reserved,lanePolicy:lanePolicyOf(policy),compare:true}):null;
  const only=Boolean(daily)&&newFromBoj(preferences,daily);
  const engine={catalog_version:catalog.version,...(policy==='engine-1'?planEngine1:policy==='engine-3'?planEngine3:policy==='engine-4'?planEngine4:planBaselineB)({date,ledger,catalog,preferences,priorPlans,config,learnerId,scope,includeCandidates:true,...(isEngine(policy)?{boj,reserved}:{})})};
  const progression=only?bojProgression(engine,daily,isBojOnly(preferences)?'baekjoon':'all'):engine;
  const budget=preferences.weekday_minutes,slots=[];let used=0;
  // engine-4 says itself which reviews are today's (R47, R49); the older queues take what fits in the minutes.
  for(const row of reviews.filter(r=>r.today??r.due)){
    if(row.today===undefined&&used+row.estimated_minutes>budget)continue;
    slots.push({...row,kind:'review',reason:isEngine(policy)?row.reason:`${row.review_priority} review due ${row.due_date}`});used+=row.estimated_minutes;
  }
  const next=progression.next;
  if(next&&only)slots.push({...next,concepts:next.concepts,estimated_minutes:30});
  else{
    if(daily?.next)slots.push({...daily.next,concepts:daily.next.concepts,estimated_minutes:30});
    if(next){const p=catalog.problems.get(next.problem_key);slots.push({...next,title:p.title,url:p.url,concepts:[next.concept],estimated_minutes:30,difficulty:p.difficulty_value});}
  }
  const plan={date,prepared_at:now,event_cutoff:ledger.cutoff??now,policy_bundle:isEngine(policy)?`journal-${policy}`:'journal-v2',catalog_version:catalog.version,
    slots,progression,high_water:ledger.high_water,budget_minutes:budget,review_lane_minutes:used,notes:[...(next&&used+30>budget?['Review lane is separate from the 30-minute progression item; total suggested time exceeds the daily budget.']:[]),...(!next?['No concept-backed candidate; see coverage statuses.']:[])],
    ...(daily?.forecast_log?{forecast_log:daily.forecast_log}:{}),...(policy==='engine-4'?{today:dayAmount(ledger.attempts??[],date,preferences)}:{}),
    progression_config_sha256:canonicalConfigHash(config),implementation_sha256:implementationHash};
  return keep?keepNewProblems(plan,keep):plan;
}
const signature=state=>JSON.stringify({best_action:state.best_action??null,best_level:state.best_level??null,medium_ready:state.readiness.medium.state,prerequisites_state:state.readiness.prerequisites.map(p=>[p.concept,p.state]),follow_up_open:state.follow_up.open});
export function v2Transitions({ledger,catalog,preferences,config=defaultConfig,learnerId='local-owner'}){
  const observations=deriveObservations(ledger.attempts,catalog).observations,entries=[];
  let before=planBaselineB({date:observations[0]?.date??'2000-01-01',ledger:{...ledger,attempts:[],cutoff:observations[0]?.occurred_at??ledger.cutoff},catalog,preferences,config,learnerId});
  const rows=new Map(ledger.attempts.map(a=>[a.id,a])),attempts=[];
  for(const o of observations){
    attempts.push(rows.get(o.id));
    const after=planBaselineB({date:o.date,ledger:{...ledger,attempts,cutoff:o.occurred_at},catalog,preferences,config,learnerId});
    for(const [concept,state] of Object.entries(after.concepts)){
      const previous=before.concepts[concept];
      if(previous&&signature(previous)!==signature(state))entries.push({id:`mastery-${o.id}-${concept}`,type:'mastery_change',occurred_at:o.occurred_at,pattern:concept,stage:state.best_action??null,status:state.readiness.medium.state,cause_observation_id:o.id,
        before:{signature:JSON.parse(signature(previous)),cells:previous.cells},after:{signature:JSON.parse(signature(state)),cells:state.cells},reason:'Evidence-derived baseline-b action/readiness changed.'});
    }
    before=after;
  }
  return entries;
}

export const journalPlanEngine1=input=>journalPlanBaselineB({...input,policy:'engine-1'});
export const journalPlanEngine3=input=>journalPlanBaselineB({...input,policy:'engine-3'});
export const journalPlanEngine4=input=>journalPlanBaselineB({...input,policy:'engine-4'});
