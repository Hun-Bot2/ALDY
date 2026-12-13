// baseline-b: pure derived estimates. v1 modules remain unchanged.
import {fitAbility,priorFor,predict} from './calibration.mjs';
import {seoulDate} from '../core/policy.mjs';
import {deriveObservations} from './observations.mjs';
import {canonicalConfigHash} from './progression-hash.mjs';
import {defaultConfig} from './engine-config.mjs';
import {canonicalKey,recommendable,trustedConcepts} from './related.mjs';
import curriculum from './interview-curriculum.v1.json' with {type:'json'};
import {betaInformation,betaSurvival,betaQuantile} from './beta-math.mjs';
// Catalog versions are immutable. Cache only catalog metadata, never learner evidence.
const conceptCache=new WeakMap(),indexCache=new WeakMap();
function conceptsFor(problem){
  if(!problem)return new Set();
  if(!conceptCache.has(problem))conceptCache.set(problem,trustedConcepts(problem));
  return conceptCache.get(problem);
}
function catalogIndex(catalog){
  if(!indexCache.has(catalog)){
    const index=new Map();
    for(const p of catalog.problems.values())for(const c of conceptsFor(p)){
      if(!index.has(c))index.set(c,[]);index.get(c).push(p);
    }
    indexCache.set(catalog,index);
  }
  return indexCache.get(catalog);
}
const logit=p=>Math.log(p/(1-p)),sigmoid=x=>1/(1+Math.exp(-x));
export function leetCodeCells(observations,concept,config=defaultConfig,{intervals=true}={}){
  const ability=observations.filter(o=>o.kind==='ability'&&(!o.platform||o.platform==='leetcode')&&[1,2,3].includes(o.level));
  const fresh=!ability.some(o=>o.concepts.includes(concept));
  const cells=[];let delta=0;
  for(const level of [1,2,3]){
    const outside=ability.filter(o=>o.level===level&&!o.concepts.includes(concept));
    const own=ability.filter(o=>o.level===level&&o.concepts.includes(concept));
    const [a,b]=config.level_priors[level];
    const mean=fresh?a/(a+b):(a+outside.reduce((s,o)=>s+o.y,0))/(a+b+outside.length);
    const centre=sigmoid(logit(mean)+config.lambda*delta);
    const alpha=config.kappa*centre+own.reduce((s,o)=>s+o.y/o.concepts.length,0);
    const beta=config.kappa*(1-centre)+own.reduce((s,o)=>s+(1-o.y)/o.concepts.length,0);
    delta=own.length?logit(alpha/(alpha+beta))-logit(centre):0;
    cells.push({level,alpha,beta,n_own:own.length,n_level_outside:outside.length,prior:!fresh&&outside.length?'learner':'authored'});
  }
  const blocks=cells.map(c=>({alpha:c.alpha,beta:c.beta,members:[c.level]}));
  for(let i=0;i<blocks.length-1;){
    const a=blocks[i],b=blocks[i+1];
    if(a.alpha/(a.alpha+a.beta)<b.alpha/(b.alpha+b.beta)){
      blocks.splice(i,2,{alpha:a.alpha+b.alpha,beta:a.beta+b.beta,members:[...a.members,...b.members]});i=Math.max(0,i-1);
    }else i++;
  }
  const tail=(1-config.credible_mass)/2;
  return cells.map(cell=>{
    const block=blocks.find(b=>b.members.includes(cell.level));
    return {...cell,alpha:block.alpha,beta:block.beta,p:block.alpha/(block.alpha+block.beta),
      interval:intervals?[betaQuantile(tail,block.alpha,block.beta),betaQuantile(1-tail,block.alpha,block.beta)]:null};
  });
}


export function platformAbilities(observations,catalog,ratings=[],selfRatings={},crossPriors={}){
  return Object.fromEntries(['codeforces','atcoder'].map(platform=>{
    const rows=observations.filter(o=>o.kind==='ability'&&o.platform===platform).map(o=>({
      occurred_at:o.occurred_at,y:o.y,problem:catalog.problems.get(o.problem_key),
      weight:platform==='atcoder'&&catalog.problems.get(o.problem_key)?.atc_experimental?0.5:1,
    })).filter(o=>Number.isFinite(o.problem?.difficulty_value)&&o.problem.difficulty_kind===(platform==='atcoder'?'atc_irt':'cf_rating'));
    return [platform,fitAbility(platform,rows,priorFor(platform,ratings,selfRatings?.[platform]??null,crossPriors?.[platform]??null))];
  }));
}
export function platformPrediction(problem,abilities,config=defaultConfig){
  const p=predict(problem,abilities).p_mean,ability=abilities[problem.platform];
  if(p===null||!ability)return null;
  const a=problem.platform==='codeforces'?Math.LN10/400:(problem.atc_discrimination??0.004479398673070138);
  const z=1.2816,d=problem.difficulty_value;
  const lo=sigmoid(a*(ability.mean-z*ability.sd-d)),hi=sigmoid(a*(ability.mean+z*ability.sd-d));
  const fisher=ability.sd**2*a*a*p*(1-p);
  return {p,interval:[Math.min(lo,p),Math.max(hi,p)],n_own:ability.n,n_level_outside:0,
    prior:ability.n?'learner':['self_report','community_correspondence'].includes(ability.prior?.source)?ability.prior.source:'authored',information:fisher/(1+fisher)};
}


export function validatePrerequisites(graph){
  const active=new Set(),done=new Set();
  function visit(c){if(active.has(c))throw new Error('cyclic concept prerequisites');if(done.has(c))return;
    active.add(c);for(const p of graph[c]??[])visit(p);active.delete(c);done.add(c);}
  for(const c of Object.keys(graph))visit(c);
}
export function cellReadiness({concept,level,observations,catalog,config=defaultConfig,excludeConcept=null}){
  const eligible=(catalogIndex(catalog).get(concept)??[]).filter(p=>recommendable(p)&&p.platform==='leetcode'&&Number(p.difficulty_value)===level&&conceptsFor(p).has(concept)&&(!excludeConcept||!conceptsFor(p).has(excludeConcept)));
  const attempted=new Set(observations.map(o=>o.problem_key));
  const cell=leetCodeCells(observations.filter(o=>!excludeConcept||!o.concepts.includes(excludeConcept)),concept,config,{intervals:false})[level-1];
  const probability=betaSurvival(config.tau,cell.alpha,cell.beta);
  if(cell.n_own>0&&probability>=config.readiness_probability)return {state:'ready',probability,cell};
  if(!eligible.length||eligible.every(p=>attempted.has(p.key)))return {state:'waived',probability,waiver:eligible.length?'exhausted':'no_catalog_coverage',cell};
  return {state:'not_ready',probability,cell};
}
export function conceptReadiness({concept,observations,catalog,config=defaultConfig,targets=[],prerequisites=curriculum.prerequisites}){
  validatePrerequisites(prerequisites);
  const medium=cellReadiness({concept,level:2,observations,catalog,config});
  const dependencies=(prerequisites[concept]??[]).map(c=>({concept:c,...cellReadiness({concept:c,level:1,observations,catalog,config,excludeConcept:concept})}));
  if(targets.includes(concept))return {medium,prerequisites:dependencies.map(p=>({...p,state:'bypassed',note:'user target concept'})),eligible:true};
  return {medium,prerequisites:dependencies,eligible:dependencies.every(p=>p.state!=='not_ready')};
}
export function conceptFollowUp(observations,concept,date,config=defaultConfig){
  let failure=null;
  for(const o of observations.filter(o=>o.concepts.includes(concept)&&o.date<=date).toSorted((a,b)=>a.occurred_at.localeCompare(b.occurred_at)||a.id.localeCompare(b.id))){
    if(o.y===0)failure=o;
    else if(failure&&((o.level!==null&&failure.level!==null&&o.level<=failure.level)||
      (o.platform===failure.platform&&o.rating!==null&&failure.rating!==null&&o.rating<=failure.rating)))failure=null;
  }
  const expires=failure?new Date(Date.parse(failure.date)+config.follow_up_days*86400000).toISOString().slice(0,10):null;
  return {open:Boolean(failure&&date<expires),failed_observation_id:failure?.id??null,expires};
}

const variation=p=>JSON.stringify([...(p.tags??[])].map(String).sort());
const fnv=text=>{let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;};
export function planBaselineB({date,ledger,catalog,preferences={},priorPlans=[],config=defaultConfig,prerequisites=curriculum.prerequisites,learnerId='local-owner',configHash=null,scope=null,includeCandidates=false}){
  configHash??=canonicalConfigHash(config);
  if(scope&&(scope.kind!=='company'||!Array.isArray(scope.list)))throw new Error('invalid company scope');
  const companyRanks=scope?new Map(scope.list.filter(r=>catalog.problems.get(r.problem_key)?.platform==='leetcode').map(r=>[r.problem_key,r.rank])):null;
  const companyCounts=new Map();
  if(scope)for(const key of companyRanks.keys())for(const concept of conceptsFor(catalog.problems.get(key)))companyCounts.set(concept,(companyCounts.get(concept)??0)+1);
  const maxCompanyCount=Math.max(1,...companyCounts.values());
  const attempts=(ledger.attempts??[]).filter(a=>a.occurred_at&&seoulDate(new Date(a.occurred_at))<=date&&(!ledger.cutoff||Date.parse(a.occurred_at)<=Date.parse(ledger.cutoff)));
  const derived=deriveObservations(attempts,catalog),obs=derived.observations;
  const cutoff=ledger.cutoff?Date.parse(ledger.cutoff):Date.parse(`${date}T23:59:59.999+09:00`);
  const ratings=(ledger.rating_observations??[]).filter(r=>Date.parse(r.occurred_at)<=cutoff&&(!r.recorded_at||Date.parse(r.recorded_at)<=cutoff));
  const abilities=platformAbilities(obs,catalog,ratings);
  const attempted=new Set(obs.map(o=>o.problem_key)),exposed=new Set();
  const cooldown=preferences.mastery?.cooldown_days??30;
  for(const plan of priorPlans){
    const age=(Date.parse(date)-Date.parse(plan.date??plan.local_date))/86400000;
    if(age>=0&&age<cooldown)for(const slot of plan.slots??[])if(!attempted.has(slot.problem_key))exposed.add(canonicalKey(catalog,slot.problem_key));
  }
  const pool=[...catalog.problems.values()].filter(p=>recommendable(p)&&!attempted.has(p.key)&&!exposed.has(p.key)&&conceptsFor(p).size);
  const concepts=[...catalogIndex(catalog).keys()].sort();
  const poolByConcept=new Map();
  for(const p of pool)for(const c of conceptsFor(p)){if(!poolByConcept.has(c))poolByConcept.set(c,[]);poolByConcept.get(c).push(p);}
  const latest=derived.ability.at(-1),states={},all=[];
  validatePrerequisites(prerequisites);
  for(const concept of concepts){
    const own=derived.ability.filter(o=>o.concepts.includes(concept));
    const highest=Math.max(1,...own.filter(o=>o.platform==='leetcode').map(o=>o.level));
    const cells=leetCodeCells(obs,concept,config),readiness=conceptReadiness({concept,observations:obs,catalog,config,targets:preferences.mastery?.target_concepts??[],prerequisites});
    const follow_up=conceptFollowUp(obs,concept,date,config);
    const transferDone=own.some(o=>config.transfer_platforms.includes(o.platform)&&o.y===1);
    const seenVariations=new Map([1,2,3].map(l=>[l,new Set(obs.filter(o=>o.concepts.includes(concept)&&o.level===l).map(o=>variation(catalog.problems.get(o.problem_key))))]));
    const coverage={},actions=[];
    for(const level of [1,2,3]){
      const action=level<highest?'step_down':level===highest?'consolidate':level===highest+1?'step_up':'stretch';
      if(action==='stretch'&&!own.length)continue;
      const general=(poolByConcept.get(concept)??[]).filter(p=>p.platform==='leetcode'&&Number(p.difficulty_value)===level&&conceptsFor(p).has(concept));
      let candidates=scope?general.filter(p=>companyRanks.has(p.key)):general;
      const scopeMatch=!scope||candidates.length>0;
      if(scope&&!candidates.length&&scope.fill_from_general)candidates=general;
      const ties=p=>({coverage_gain:seenVariations.get(level).has(variation(p))?0:1,...(scope?{rank:companyRanks.get(p.key)??Number.MAX_SAFE_INTEGER}:{}),purity:conceptsFor(p).size,hash:fnv(`${learnerId}|${date}|${concept}|${p.key}`)});
      candidates.sort((a,b)=>{const x=ties(a),y=ties(b);return y.coverage_gain-x.coverage_gain||(scope?x.rank-y.rank:0)||x.purity-y.purity||x.hash-y.hash;});
      coverage[action]=scope&&!scopeMatch?'insufficient_company_coverage':candidates.length?'ok':'insufficient_catalog_coverage';
      if(candidates.length){const problem=candidates[0],cell=cells[level-1];actions.push({action,problem,estimate:cell,information:betaInformation(cell.alpha,cell.beta),tie_break:ties(problem),level,...(scope?{scope_match:scopeMatch}:{})});}
    }
    if(!scope&&readiness.medium.state!=='not_ready'&&!transferDone){
      const candidates=(poolByConcept.get(concept)??[]).filter(p=>config.transfer_platforms.includes(p.platform)&&conceptsFor(p).has(concept)&&!(config.exclude_experimental_atcoder&&p.platform==='atcoder'&&p.atc_experimental)&&
        (config.transfer_native_difficulty_floor===null||p.difficulty_value>=config.transfer_native_difficulty_floor)).map(problem=>({problem,estimate:platformPrediction(problem,abilities,config)})).filter(p=>p.estimate);
      const tie=p=>({coverage_gain:obs.some(o=>o.concepts.includes(concept)&&o.platform===p.platform&&variation(catalog.problems.get(o.problem_key))===variation(p))?0:1,purity:conceptsFor(p).size,hash:fnv(`${learnerId}|${date}|${concept}|${p.key}`)});
      candidates.sort((a,b)=>{const d=Math.abs(a.estimate.p-config.tau)-Math.abs(b.estimate.p-config.tau);const x=tie(a.problem),y=tie(b.problem);return d||y.coverage_gain-x.coverage_gain||x.purity-y.purity||x.hash-y.hash;});
      coverage.transfer=candidates.length?'ok':'insufficient_catalog_coverage';
      if(candidates.length){const {problem,estimate}=candidates[0];actions.push({action:'transfer',problem,estimate,information:estimate.information,tie_break:tie(problem),rating:problem.difficulty_value});}
    }
    for(const a of actions){
      const components={D:1-Math.abs(a.estimate.p-config.tau)/Math.max(config.tau,1-config.tau),I:a.information,C:a.tie_break.coverage_gain,F:follow_up.open?1:0,K:latest?.concepts.includes(concept)&&readiness.medium.state==='not_ready'?1:0};
      if(scope)components.company_share=(companyCounts.get(concept)??0)/maxCompanyCount;
      const w=scope?{...config.weights,company_share:0.3}:config.weights,B=w.challenge_fit*components.D+w.information*components.I+w.coverage*components.C+w.follow_up*components.F+w.continuity*components.K+(scope?0.3*components.company_share:0);
      const p=a.problem;
      all.push({policy:'progression-v2',config_version:config.version,config_sha256:configHash??canonicalConfigHash(config),catalog_version:catalog.version,concept,action:a.action,kind:a.action==='transfer'?'transfer':'practice',
        problem_key:p.key,platform:p.platform,...(a.level?{level:a.level}:{rating:a.rating}),estimate:{p:a.estimate.p,interval:a.estimate.interval,n_own:a.estimate.n_own,n_level_outside:a.estimate.n_level_outside,prior:a.estimate.prior},components,weights:w,benefit_proxy:B,
        ...(scope?{scope:{kind:'company',company_id:scope.company_id,company_name:scope.company_name,window:scope.window,layer_version:scope.layer_version,layer_sha256:scope.layer_sha256,upstream_commit_date:scope.upstream_commit_date},scope_match:a.scope_match,company_rank:companyRanks.get(p.key)??null,scope_label:a.scope_match?'Company list membership does not mean the problem will be asked.':`not in ${scope.company_name??scope.company_id} list`}:{}),
        readiness,follow_up,coverage,tie_break:a.tie_break,eligible:readiness.eligible,reason:`${concept}: ${a.action}; estimated solve probability ${a.estimate.p.toFixed(3)}, heuristic benefit ${B.toFixed(3)}.`,limitations:['estimates are not calibrated','benefit is a heuristic']});
    }
    states[concept]={concept,cells,readiness,follow_up,coverage};
  }
  const order=(a,b)=>b.benefit_proxy-a.benefit_proxy||b.tie_break.coverage_gain-a.tie_break.coverage_gain||(scope?(a.tie_break.rank??Number.MAX_SAFE_INTEGER)-(b.tie_break.rank??Number.MAX_SAFE_INTEGER):0)||a.tie_break.purity-b.tie_break.purity||a.tie_break.hash-b.tie_break.hash;
  let available=all.filter(a=>a.eligible).sort(order),deadlockWaiver=false;
  if(!available.length&&all.length){available=all.sort(order);deadlockWaiver=true;}
  for(const [concept,state] of Object.entries(states)){
    const best=all.filter(a=>a.concept===concept).sort(order)[0];
    state.best_action=best?.action??null;state.best_level=best?.level??best?.rating??null;
  }
  const winner=available[0]??null;
  if(winner){
    winner.alternatives=available.slice(1,4).map(a=>({concept:a.concept,action:a.action,benefit_proxy:a.benefit_proxy}));
    if(deadlockWaiver){winner.readiness={...winner.readiness,waiver:'candidate_coverage_deadlock'};winner.reason+=' Prerequisite coverage waiver prevents a deadlock.';}
  }
  const seenCandidates=new Set(),recommendation_candidates=[];
  for(const candidate of !includeCandidates?[]:deadlockWaiver?available.slice(0,1):available){
    if(seenCandidates.has(candidate.problem_key))continue;seenCandidates.add(candidate.problem_key);
    const problem=catalog.problems.get(candidate.problem_key);
    recommendation_candidates.push({...candidate,title:problem.title,url:problem.url,difficulty:problem.difficulty_value});
    if(recommendation_candidates.length===16)break;
  }
  return {policy:'progression-v2',config_version:config.version,config_sha256:configHash??canonicalConfigHash(config),status:winner?'available':scope?'insufficient_company_coverage':'insufficient_catalog_coverage',next:winner,concepts:states,diagnostics:{unknown_problems:derived.unknown_problems,invalid_attempts:derived.invalid_attempts},alternatives:winner?.alternatives??[],...(includeCandidates?{recommendation_candidates}:{})};
}
