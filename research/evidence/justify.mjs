// Recommendation justification for one real plan. Two sources, same output schema (justification-v1):
//   saved     : a plan the app saved (recommendation_snapshots.payload) — what the learner was actually shown.
//   recompute : the current engine-1 on the same learner DB and date, with the earlier saved plans as exposures
//               (as journal.view passes them), so the pick is reproducible from the repository code.
// For the pick and the other 15 kept candidates: each component's raw value, its weight, its contribution
// (value × weight), the sum (= benefit_proxy), the margin over the mean of the candidates ranked below, the reason
// text, and the learner records behind the pick's concepts (problem key, solved date, concepts, review flag,
// recorded time; never memo text or statements). Read-only use of hosted/.
// Usage: node justify.mjs <repo root> <learner sqlite COPY> <catalog root> <date> <out.json> [saved|recompute] [snapshot id prefix]
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
const [rootArg,dbPath,catalogRoot,date,out,mode='recompute',snapPrefix=null]=process.argv.slice(2);
const root=pathToFileURL(resolve(rootArg)).href;
const {createDatabase}=await import(root+'/hosted/runtime/database.mjs');
const {readLedger}=await import(root+'/hosted/mastery/ledger.mjs');
const {activeLocalCatalog}=await import(root+'/hosted/mastery/journal.mjs');
const {planEngine1}=await import(root+'/hosted/mastery/engine-1.mjs');
const {defaultConfig}=await import(root+'/hosted/mastery/engine-config.mjs');
const {deriveStudyObservations}=await import(root+'/hosted/mastery/observations.mjs');
const db=createDatabase(dbPath);
const ledger=await readLedger(db,'local-owner');
const catalog=activeLocalCatalog(db,ledger,catalogRoot);
const pref=await db.prepare("select preferences from learners where learner_id='local-owner'").first();
const preferences=pref?JSON.parse(pref.preferences):{};
const snaps=(await db.prepare("select kind,local_date,payload from recommendation_snapshots where learner_id='local-owner' order by local_date,kind").all()).results
  .filter(r=>r.kind.startsWith('journal-')).map(r=>({...JSON.parse(r.payload),local_date:r.local_date,kind:r.kind}));
let plan,source;
if(mode==='saved'){
  const day=snaps.filter(s=>s.local_date===date);
  const s=snapPrefix?day.find(x=>x.kind.startsWith(snapPrefix)):day.at(-1);if(!s)throw new Error('no saved plan on '+date);
  plan=s.progression;source={kind:'saved_snapshot',snapshot_id:s.kind,saved_plans_that_day:day.length,prepared_at:s.prepared_at??null,implementation_sha256:s.implementation_sha256??null};
}else{
  const prior=snaps.filter(s=>s.local_date<date);
  plan=planEngine1({date,ledger,catalog,preferences,priorPlans:prior,config:defaultConfig,includeCandidates:true});
  source={kind:'recompute_current_code',prior_plans_as_exposures:prior.length};
}
const W={D:'challenge_fit',I:'information',C:'coverage',F:'follow_up',K:'continuity',G:'goal'};
const NAME={D:'난이도 적합도',I:'정보량',C:'학습 필요성',F:'복습 필요',K:'기록과의 개념 연결',G:'목표 대회 대비 부족 개념'};
const cands=plan.recommendation_candidates??[];
const row=(c,i)=>{
  const keys=Object.keys(W).filter(k=>k in c.components);
  const parts=Object.fromEntries(keys.map(k=>[k,{raw:c.components[k],weight:c.weights[W[k]]??0,contribution:c.components[k]*(c.weights[W[k]]??0)}]));
  const below=cands.slice(i+1);
  for(const k of keys){const m=below.length?below.reduce((s,r)=>s+r.components[k]*(r.weights[W[k]]??0),0)/below.length:null;parts[k].margin_over_lower_mean=m==null?null:parts[k].contribution-m;}
  const sum=keys.reduce((s,k)=>s+parts[k].contribution,0);
  return {rank:i+1,problem_key:c.problem_key,title:c.title,url:c.url,platform:c.platform,difficulty_native:c.difficulty,concepts:c.concepts,concept_named:c.concept,
    solve_probability:c.estimate?.p??null,probability_interval:c.estimate?.interval??null,ability_prior:c.estimate?.prior??null,
    components:parts,score:c.benefit_proxy,sum_check:Math.abs(sum-c.benefit_proxy)<1e-9,reason:c.reason,reason_factors:c.reason_factors??null,concept_evidence:c.concept_evidence??[]};
};
const rows=cands.map(row);
const top=rows[0];
// learner records behind the pick's concepts, up to the plan date
const obs=deriveStudyObservations((ledger.attempts??[]).filter(a=>!a.study?.completed_on||a.study.completed_on<=date),catalog).observations;
const records=top?obs.filter(o=>o.concepts.some(c=>top.concepts.includes(c))).map(o=>({problem_key:o.problem_key,completed_on:o.completed_on,platform:o.platform,
  difficulty_native:o.difficulty,concepts:o.concepts,review_needed:o.review_needed,self_seconds:o.self_seconds})):[];
const mastery=top?Object.fromEntries(top.concepts.filter(c=>plan.concepts?.[c]).map(c=>{const m=plan.concepts[c];return [c,{successes:m.successes,coverage:m.coverage,
  fluency:m.fluency,review_need:m.review_need,difficulty_support:m.difficulty_support,score:m.score,timed_records:m.timed_records,review_records:m.review_records}];})):{};
// why the pick and not the runner-up: per-component contribution difference
const vs=rows[1]?Object.fromEntries(Object.keys(top.components).map(k=>[k,top.components[k].contribution-(rows[1].components[k]?.contribution??0)])):null;
const ties=rows.filter(r=>Math.abs(r.score-top.score)<1e-12).length-1;
// claims in the reason text checked against the components and records
const claims={link:{text_says:/풀이 기록의 개념과 연결/.test(top.reason),true_value:top.components.K.raw>0},
  review:{text_says:/복습/.test(top.reason),true_value:Object.values(mastery).some(m=>(m.review_need??0)>0)},
  time:{text_says:/기록 시간/.test(top.reason),true_value:Object.values(mastery).some(m=>(m.timed_records??0)>0)}};
for(const c of Object.values(claims))c.ok=!c.text_says||c.true_value;
const res={schema:'justification-v1',date,source,policy:plan.policy,config_version:plan.config_version,config_sha256:plan.config_sha256,catalog_version:plan.catalog_version,
  profile:plan.profile?{purpose:plan.profile.purpose,concept_scope:plan.profile.concept_scope,tau:plan.profile.tau,ability_priors:plan.profile.ability_priors}:null,goal:plan.goal??null,
  component_names:NAME,formula:'score = Σ_k weight_k × component_k (k ∈ D, I, C, F, K, and G when a goal is set)',
  pick:top,runner_up_difference:vs,exact_ties_with_pick:ties,reason_claims:claims,learner_records_for_pick_concepts:records,concept_mastery:mastery,
  candidates:rows,success_records:plan.diagnostics?.success_records??null};
writeFileSync(out,JSON.stringify(res,null,1));
console.log(JSON.stringify({mode,pick:top?.problem_key,score:top?.score,reason:top?.reason,reason_factors:top?.reason_factors,claims,ties,records:records.length}));
