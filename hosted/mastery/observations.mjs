import {studyProblem} from './study-record.mjs';
// baseline-b evidence projection. Input is the existing policy-v3 attempt stream.
import {seoulDate} from '../core/policy.mjs';
import {canonicalKey,trustedConcepts} from './related.mjs';

const compare=(a,b)=>a.occurred_at.localeCompare(b.occurred_at)||a.id.localeCompare(b.id);
export function deriveObservations(attempts,catalog) {
  const dated=new Map(),unknown=[],invalid=[];
  for(const attempt of attempts){
    const key=canonicalKey(catalog,attempt.problem_key),problem=catalog.problems.get(key);
    if(!problem){unknown.push({id:attempt.id,problem_key:attempt.problem_key,reason:'unknown_problem'});continue;}
    const time=Date.parse(attempt.occurred_at);
    if(!Number.isFinite(time)||typeof attempt.id!=='string'||!['independent','assisted','reported_completion','failed'].includes(attempt.outcome)){
      invalid.push({id:attempt.id,problem_key:key,reason:'invalid_attempt'});continue;
    }
    const date=seoulDate(new Date(time)),token=`${key}\0${date}`;
    const row={...attempt,problem_key:key,occurred_at:new Date(time).toISOString(),date};
    const prior=dated.get(token);
    if(!prior||compare(prior,row)<0)dated.set(token,row);
  }
  const previous=new Map(),observations=[];
  for(const row of [...dated.values()].sort(compare)){
    const problem=catalog.problems.get(row.problem_key),concepts=[...trustedConcepts(problem)].sort();
    const prior=previous.get(row.problem_key),kind=prior?'retention':'ability';
    const level=problem.difficulty_kind==='lc_level'?Number(problem.difficulty_value):null;
    observations.push({id:row.id,problem_key:row.problem_key,platform:problem.platform,kind,
      date:row.date,occurred_at:row.occurred_at,level,rating:level===null?problem.difficulty_value:null,
      concepts,weight:concepts.length?1/concepts.length:0,y:row.outcome==='failed'?0:1,
      gap_days:prior?Math.round((Date.parse(row.date)-Date.parse(prior.date))/86400000):null,
      self_minutes:row.self_minutes??null,...(row.self_seconds!=null?{self_seconds:row.self_seconds}:{})});
    previous.set(row.problem_key,row);
  }
  const diagnosticOrder=(a,b)=>String(a.id).localeCompare(String(b.id))||String(a.problem_key).localeCompare(String(b.problem_key));
  return {observations,ability:observations.filter(o=>o.kind==='ability'),retention:observations.filter(o=>o.kind==='retention'),
    unknown_problems:unknown.sort(diagnosticOrder),invalid_attempts:invalid.sort(diagnosticOrder)};
}

/** The learner wrote that they could not solve it alone (Result X, R48); a verdict of the judge has no study record. */
export const isRecordedFailure=a=>(a.recorded_outcome??a.outcome)==='failed'&&Boolean(a.study);
// The day the judge accepted a synced solve. Kept apart from completed_on, which only the learner's log gives; the time of
// a Git row is when it was synced, so it never counts as a solve day.
const official=a=>{const at=a.accepted_at??(a.evidence_source==='platform_import'?a.occurred_at:null);return at?seoulDate(new Date(at)):null;};
// One row per problem, its last study record. Solves only, unless the caller asks for the problems the learner recorded as
// not solved alone too (R48: outcome 'failed', y 0). A rejected submission is not such a record and never comes back here.
// The v2 projection above remains reproducible.
export function deriveStudyObservations(attempts,catalog,{failures=false}={}){
  const byProblem=new Map(),invalid=[],unknown=[];
  for(const a of [...attempts].sort(compare)){
    const failed=isRecordedFailure(a);
    if(!(failed&&failures)&&!['independent','assisted','reported_completion'].includes(a.recorded_outcome??a.outcome))continue;
    const key=canonicalKey(catalog,a.problem_key),p=studyProblem({...a,problem_key:key},catalog);
    if(!p){unknown.push({id:a.id,problem_key:key,reason:'unknown_problem'});continue;}
    const s=a.study??null,completed=s?.completed_on??null;
    const seconds=a.self_seconds??(a.self_minutes!=null?a.self_minutes*60:null);
    byProblem.set(key,{id:a.id,problem_key:key,platform:p.platform,kind:'ability',y:failed?0:1,outcome:failed?'failed':'solved',
      occurred_at:a.occurred_at,recorded_at:a.recorded_at??null,date:completed??s?.record_date??null,completed_on:completed,
      completion_date_source:completed?(s?.date_source??'user'):'unknown',...(s?.time_source?{time_source:s.time_source}:{}),concepts:[...trustedConcepts(p)].sort(),
      difficulty_kind:p.difficulty_kind??null,difficulty:p.difficulty_value??null,rating:['cf_rating','atc_irt'].includes(p.difficulty_kind)?p.difficulty_value:null,
      ...(official(a)?{accepted_on:official(a)}:{}),self_seconds:seconds,self_minutes:seconds===null?null:seconds/60,review_needed:s?.review_needed??null,ai_help:s?.ai_help??null,
      title:p.title,url:p.url,concept_sources:p.concepts??[],source:s?'user:markdown':'legacy:catalog'});
  }
  const observations=[...byProblem.values()];
  return {observations,ability:observations,retention:[],unknown_problems:unknown,invalid_attempts:invalid};
}
