// Success-only CF/AtCoder policy, reusing v2 native difficulty estimates and weights.
import {deriveStudyObservations} from './observations.mjs';
import {platformAbilities,platformPrediction} from './baseline-b.mjs';
import {defaultConfig} from './engine-config.mjs';
import {canonicalConfigHash} from './progression-hash.mjs';
import {canonicalKey,recommendable} from './related.mjs';
import {candidateConcepts} from './prediction-tags.mjs';
import curriculum from './interview-curriculum.v1.json' with {type:'json'};
import {ratingPriorFromLevel} from './correspondence.mjs';
import {tierLevel} from './boj-lane.mjs';
import {targetProfile,learnerState,conceptPlan,milestones,solvesFromObservations,PARAMS as GOAL_PARAMS} from './goal-plan.mjs';
import {toCommonScale} from './correspondence.mjs';
// Survey purpose (R29) → declared policy scope. Authored choices, not validated learning effects:
// coding_test/fundamentals keep candidates inside the interview curriculum concepts; fundamentals also targets a higher
// success probability. contest (or no survey) keeps every concept. Self-reported ratings only replace the default prior.
const CORE=new Set(curriculum.concept_order);
// coding_test ceiling on AtCoder (owner, 2026-12-20; research/coding_test_range/measure_jp_us.py): the 90th percentile of
// AtCoder Problems difficulty in E869120's 精選100問, the common Japanese prep list (35 rated tasks, 10–90% 335–1696).
// Like the Baekjoon band only the top limits; unrated tasks pass. Codeforces and LeetCode have no measured ceiling
// (US big-tech problems were not harder than NeetCode, and LeetCode carries only Easy/Medium/Hard).
export const CODING_TEST_ATCODER_MAX=1696;
export function profilePolicy(profile,config){
  const purpose=profile?.purpose??null,scoped=['coding_test','fundamentals'].includes(purpose);
  return {purpose,source:profile?'self_report':'none',concept_scope:scoped?curriculum.version:'all',
    atcoder_max:purpose==='coding_test'?CODING_TEST_ATCODER_MAX:null,tau:purpose==='fundamentals'?Math.max(config.tau,0.8):config.tau,
    self_ratings:profile?.self_ratings??{},target_ratings:profile?.target_ratings??{},target_date:profile?.target_date??null,answered_at:profile?.answered_at??null,
    // R32: a survey solved.ac tier seeds CF/AtCoder priors through the community correspondence (cold start only).
    cross_priors:Object.fromEntries(['codeforces','atcoder'].map(p=>[p,ratingPriorFromLevel(p,tierLevel(profile?.solvedac_tier))]).filter(([,v])=>v))};
}
const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const bounded=x=>Math.max(0,Math.min(1,x));
export function studyMastery(observations,catalog=null){
  const concepts={};
  for(const concept of new Set(observations.flatMap(o=>o.concepts))){
    const rows=observations.filter(o=>o.concepts.includes(concept));
    // Time comparisons require matching platform, scale and difficulty. Missing is never fast.
    const times=rows.flatMap(o=>{
      if(o.self_seconds===null||o.difficulty===null)return [];
      const peers=observations.filter(p=>p.platform===o.platform&&p.difficulty_kind===o.difficulty_kind&&p.difficulty===o.difficulty&&p.self_seconds>0);
      const reference=mean(peers.map(p=>p.self_seconds));
      return reference?[1/(1+o.self_seconds/reference)]:[];
    });
    const review=rows.filter(o=>o.review_needed!==null),reviewNeed=mean(review.map(o=>Number(o.review_needed)));
    const fluency=mean(times),coverage=rows.length/(rows.length+3);
    const difficulties=rows.flatMap(o=>{
      if(o.difficulty===null)return [];
      if(o.platform==='leetcode'&&o.difficulty_kind==='lc_level')return [o.difficulty/3];
      const native=[...(catalog?.problems.values()??[])].filter(p=>p.platform===o.platform&&p.difficulty_kind===o.difficulty_kind&&Number.isFinite(p.difficulty_value));
      return native.length?[native.filter(p=>p.difficulty_value<=o.difficulty).length/native.length]:[];
    });
    const difficultySupport=mean(difficulties);
    const parts=[[coverage,1],...(difficultySupport!==null?[[difficultySupport,1]]:[]),...(fluency!==null?[[fluency,1]]:[]),...(reviewNeed!==null?[[1-reviewNeed,1]]:[])];
    const marks=rows.map(markedOutcome);
    const independent=marks.filter(y=>y===1).length,helped=marks.filter(y=>y===0).length,unmarked=marks.filter(y=>y===null).length;
    concepts[concept]={concept,successes:rows.length,independent,helped,unmarked,score:mean(parts.map(([x])=>x)),coverage,fluency,review_need:reviewNeed,
      timed_records:times.length,review_records:review.length,difficulty_support:difficultySupport,difficulty_known:rows.filter(o=>o.difficulty!==null).length,estimate_kind:'success-only-heuristic'};
  }
  return concepts;
}
export function studyReviewQueue(ledger,catalog){
  return deriveStudyObservations(ledger.attempts??[],catalog).observations.filter(o=>o.review_needed===true).map(o=>({problem_key:o.problem_key,title:o.title,url:o.url,platform:o.platform,kind:'review',concepts:o.concepts,review_priority:'explicit',selection_source:'manual',last_observation_id:o.id,due:true,due_date:null,estimated_minutes:30,reason:'사용자가 복습 필요로 표시한 해결 기록입니다.',completion_date:o.completed_on}));
}
// Goal (R34 in the daily plan): with a target rating and a target date in the survey, the goal-plan analysis runs on
// the same records. The concepts that problems near the target rating carry in recent contests, weighted by how far the
// learner's reach is below their target difficulty (goal-plan conceptPlan priority, prerequisites lent), become a sixth
// component G = (the candidate's highest concept priority / the highest priority) × pace fit. Pace fit is how close the
// candidate's difficulty (common scale) is to this week's milestone on the straight path from the current level to the
// target by the target date: 1 − |difficulty − milestone| / GOAL_PACE_BAND, floored at 0. GOAL_WEIGHT and the band are
// authored, not fitted. Without a goal nothing changes: no G component, the same weights and the same order.
export const GOAL_WEIGHT=0.5,GOAL_PACE_BAND=300;
const DAY_MS=86400000;
export function goalContext(profile,abilities,catalog,date,observations){
  const platform=['codeforces','atcoder'].find(p=>Number.isInteger(profile.target_ratings?.[p])&&profile.target_ratings[p]>0);
  if(!platform||!profile.target_date||profile.target_date<=date)return null;
  const target_rating=profile.target_ratings[platform];
  let analysis;try{analysis=targetProfile({kind:'contest',platform,target_rating},catalog,date);}catch{return null;}
  if(!analysis.concepts.length)return null;
  // The path is anchored on the day the goal was saved (answered_at): its start is the self-reported rating then, else
  // the level of the records up to that day. Re-deriving the start every day would let each new success lift the
  // whole path, and the plan would no longer be planned backward from the target.
  const solves=solvesFromObservations(observations),anchor=String(profile.answered_at??date).slice(0,10)<=date?String(profile.answered_at??date).slice(0,10):date;
  const own=profile.self_ratings?.[platform]??null,anchored=learnerState(solves,anchor).level;
  const start=(own!=null?toCommonScale(platform,own)?.value:null)??anchored??GOAL_PARAMS.start_default;
  const state=learnerState(solves,date),plan=conceptPlan(analysis,state,state.level??start);
  const path=milestones(start,analysis.target,anchor,profile.target_date),week=Math.floor((Date.parse(date)-Date.parse(anchor))/DAY_MS/7);
  const top=Math.max(0,...plan.map(c=>c.priority)),pace={weeks:path.weeks,items:path.items.slice(week)};
  return {platform,target_rating,target_date:profile.target_date,days_left:Math.round((Date.parse(profile.target_date)-Date.parse(date))/DAY_MS),
    source:analysis.source,anchored_on:anchor,start_common:start,target_common:analysis.target,weeks:pace.weeks,this_week_common:pace.items[0]?.level??null,
    priority:new Map(plan.map(c=>[c.id,top?c.priority/top:0])),
    concepts:plan.slice(0,6).map(c=>({id:c.id,weight:c.weight,status:c.status,reach:c.reach,target_difficulty:c.target_difficulty,priority:top?+(c.priority/top).toFixed(3):0}))};
}

// Reasons say only what the score used. reason_factors are the weighted components on which the pick leads the
// candidates ranked below it among the 16 a plan keeps (recommendation_candidates), largest margin first, so they can be
// recomputed from a saved plan. The absolute largest component (usually challenge fit) is high for every candidate and
// does not say why this one was chosen.
const REASONED=16;
export const FACTOR_WEIGHT={D:'challenge_fit',I:'information',C:'coverage',F:'follow_up',K:'continuity',G:'goal'};
const FACTOR_TEXT={D:'난이도 적합도',I:'정보량',C:'학습 필요성',F:'복습 필요',K:'기록과의 개념 연결',G:'목표 대회 대비 부족 개념'};
function explain(row,peers,mastery,goal){
  const value=(r,k)=>(r.components[k]??0)*(r.weights[FACTOR_WEIGHT[k]]??0);
  const margins=Object.keys(FACTOR_WEIGHT).filter(k=>k in row.components).map(k=>[k,value(row,k)-(peers.length?peers.reduce((s,r)=>s+value(r,k),0)/peers.length:0)]);
  row.reason_factors=margins.filter(([,m])=>m>1e-9).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,2).map(([k])=>k);
  const m=mastery[row.concept];
  const solved=m&&(row.policy==='aldy-engine-4'?`누적 성공 ${m.successes}회 (혼자 ${m.independent} · 도움 ${m.helped} · 표시 없음 ${m.unmarked})`:`누적 성공 ${m.successes}회`);
  const history=m?[solved,...(m.review_need>0?['복습 표시']:[]),...(m.timed_records?[`기록 시간 ${m.timed_records}회`]:[])]:[];
  row.reason=[`${row.concept}: ${row.components.K>0?'풀이 기록의 개념과 연결':'새 개념 탐색'}`,`${row.platform} 고유 난이도 ${row.difficulty??'미확인'}`,
    ...(history.length?[history.join(' · ')]:[]),
    ...(goal?[`목표 ${goal.platform} ${goal.target_rating} · D-${goal.days_left}${goal.this_week_common!=null?` · 이번 주 목표 ${goal.this_week_common}`:''}`]:[]),...(row.reason_factors.length?['다른 후보보다 앞선 기준: '+row.reason_factors.map(k=>FACTOR_TEXT[k]).join(' · ')]
      :peers.length?['아래 후보들과 점수가 같아 문제 번호 순서로 골랐습니다']:[])].join('; ')+'.';
}
// engine-3 (R35, owner 2026-12-14): Review 1 means the solve needed outside help (AI or web search); Review 0 is an
// independent solve (official references allowed). Every row stays a success in the record. Only the ability estimate
// differs: a helped solve is 'not solved independently' (y = 0), an independent or unmarked solve is y = 1.
// engine-1 keeps y = 1 for every solve and its output is unchanged.
// engine-4 (owner 2026-12-15, research/x0_baseline): only solves the learner marked update the ability. Review 0 = y 1,
// Review 1 = y 0; an unmarked solve (official sync, imported history, a Markdown row without Review) is left out of the
// ability estimate, which then stays on the official rating. Unmarked solves still count as solved and as concept
// records. X0 showed that counting them as independent (engine-1/engine-3 without marks) predicts worse than the rating.
export const ABILITY_OUTCOMES=Object.freeze({'engine-1':'all-solves','engine-3':'independent-only','engine-4':'marked-only'});
export const POLICY_IDS=Object.freeze({'engine-1':'aldy-engine-1','engine-3':'aldy-engine-3','engine-4':'aldy-engine-4'});
export const independentOutcome=o=>o.review_needed===true||o.ai_help===true?0:1;
/** engine-4: 0 helped, 1 marked independent, null unmarked (never invented). */
export const markedOutcome=o=>o.review_needed===true||o.ai_help===true?0:o.review_needed===false||o.ai_help===false?1:null;
export const planEngine3=input=>planEngine1({...input,engine:'engine-3'});
export const planEngine4=input=>planEngine1({...input,engine:'engine-4'});
export function planEngine1({date,ledger,catalog,preferences={},priorPlans=[],config=defaultConfig,learnerId='local-owner',includeCandidates=false,engine='engine-1'}){
  if(!POLICY_IDS[engine])throw new Error('unknown engine');
  const policyId=POLICY_IDS[engine],outcomeMode=ABILITY_OUTCOMES[engine],independentOnly=outcomeMode!=='all-solves';
  const cutoff=ledger.cutoff?Date.parse(ledger.cutoff):Date.parse(`${date}T23:59:59.999+09:00`);
  const attempts=(ledger.attempts??[]).filter(a=>Date.parse(a.recorded_at??a.occurred_at)<=cutoff&&(!a.study?.completed_on||a.study.completed_on<=date));
  const derived=deriveStudyObservations(attempts,catalog),obs=derived.observations,mastery=studyMastery(obs,catalog);
  const outcomeOf=outcomeMode==='marked-only'?markedOutcome:outcomeMode==='independent-only'?independentOutcome:()=>1;
  const native=obs.filter(o=>o.rating!==null&&o.completed_on!==null).map(o=>({...o,kind:'ability',y:outcomeOf(o),occurred_at:`${o.completed_on}T00:00:00+09:00`})).filter(o=>o.y!==null).sort((a,b)=>a.occurred_at.localeCompare(b.occurred_at)||a.id.localeCompare(b.id));
  const profile=profilePolicy(preferences.learner_profile,config),policyConfig=profile.tau===config.tau?config:{...config,tau:profile.tau};
  const abilities=platformAbilities(native,catalog,(ledger.rating_observations??[]).filter(r=>Date.parse(r.recorded_at??r.occurred_at)<=cutoff),profile.self_ratings,profile.cross_priors);
  const goal=goalContext(profile,abilities,catalog,date,obs);
  const solved=new Set(obs.map(o=>o.problem_key)),exposed=new Set();
  for(const p of priorPlans){const age=(Date.parse(date)-Date.parse(p.date??p.local_date))/86400000;if(age>=0&&age<(preferences.mastery?.cooldown_days??30))for(const s of p.slots??[])if(s.kind!=='review')exposed.add(canonicalKey(catalog,s.problem_key));}
  const rows=[];
  for(const p of catalog.problems.values()){
    if(!config.transfer_platforms.includes(p.platform)||!recommendable(p)||solved.has(p.key)||exposed.has(p.key)||config.exclude_experimental_atcoder&&p.platform==='atcoder'&&p.atc_experimental)continue;
    const concepts=[...candidateConcepts(p)].sort();if(!concepts.length)continue;
    if(profile.concept_scope!=='all'&&!concepts.every(c=>CORE.has(c)))continue;
    if(profile.atcoder_max!==null&&p.platform==='atcoder'&&p.difficulty_kind==='atc_irt'&&p.difficulty_value>profile.atcoder_max)continue;
    const estimate=platformPrediction(p,abilities,policyConfig);
    const need=mean(concepts.map(c=>1-(mastery[c]?.score??0))),review=mean(concepts.map(c=>mastery[c]?.review_need??0));
    const shared=concepts.filter(c=>mastery[c]);
    const components={D:estimate?bounded(1-Math.abs(estimate.p-policyConfig.tau)/Math.max(policyConfig.tau,1-policyConfig.tau)):0,I:estimate?.information??0,C:need,F:review,K:shared.length/concepts.length};
    if(goal){
      const d=p.difficulty_value==null?null:toCommonScale(p.platform,p.difficulty_value)?.value??null;
      const pace=goal.this_week_common==null?1:d==null?0:bounded(1-Math.abs(d-goal.this_week_common)/GOAL_PACE_BAND);
      components.G=Math.max(0,...concepts.map(c=>goal.priority.get(c)??0))*pace;
    }
    const w=goal?{...config.weights,goal:GOAL_WEIGHT}:config.weights;
    const B=w.challenge_fit*components.D+w.information*components.I+w.coverage*components.C+w.follow_up*components.F+w.continuity*components.K+(goal?w.goal*components.G:0);
    const concept=shared.sort((a,b)=>mastery[a].score-mastery[b].score||a.localeCompare(b))[0]??concepts[0];
    rows.push({policy:policyId,problem_key:p.key,platform:p.platform,title:p.title,url:p.url,kind:'practice',action:'practice',concept,concepts,
      rating:p.difficulty_value,difficulty:p.difficulty_value,estimate:estimate??{p:null,interval:null,prior:'unknown'},components,weights:w,benefit_proxy:B,eligible:true,
      concept_evidence:p.concepts.filter(c=>concepts.includes(c.id)),readiness:{eligible:true,medium:{state:'not_required'},prerequisites:[]},
      tie_break:{coverage_gain:shared.length?0:1,purity:concepts.length},reason:null,
      limitations:['success-only mastery is a heuristic','difficulty probabilities are uncalibrated','prediction scores are not validated confidence',...(profile.concept_scope!=='all'?['survey purpose limits candidates to interview-curriculum concepts (authored scope)']:[])]});
  }
  rows.sort((a,b)=>b.benefit_proxy-a.benefit_proxy||a.problem_key.localeCompare(b.problem_key));
  for(const [i,row] of rows.slice(0,REASONED).entries())explain(row,rows.slice(i+1,REASONED),mastery,goal);
  const next=rows[0]??null;
  for(const [c,s] of Object.entries(mastery)){s.best_action='practice';s.best_level=null;s.readiness={medium:{state:'not_required'},prerequisites:[],eligible:true};s.cells=[];}
  return {policy:policyId,...(independentOnly?{ability_outcome:ABILITY_OUTCOMES[engine]}:{}),config_version:config.version,config_sha256:canonicalConfigHash(config),catalog_version:catalog.version,status:next?'available':'insufficient_catalog_coverage',next,concepts:mastery,diagnostics:{unknown_problems:derived.unknown_problems,invalid_attempts:derived.invalid_attempts,success_records:obs.length},...(profile.source==='none'?{}:{profile:{purpose:profile.purpose,source:profile.source,concept_scope:profile.concept_scope,tau:profile.tau,target_date:profile.target_date,ability_priors:Object.fromEntries(Object.entries(abilities).map(([k,a])=>[k,a?.prior?.source??null]))}}),...(goal?{goal:(({priority,...rest})=>({...rest,weight:GOAL_WEIGHT}))(goal)}:{}),alternatives:rows.slice(1,4).map(r=>({problem_key:r.problem_key,concept:r.concept,benefit_proxy:r.benefit_proxy})),...(includeCandidates?{recommendation_candidates:rows.slice(0,16)}:{})};
}
