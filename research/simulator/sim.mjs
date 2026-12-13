// H13 learner simulator (research only). A device that shows how recommendation policies play out under STATED
// assumptions. It does not claim to reproduce real human growth (S3 showed prediction models do not). Every
// assumption below carries its source; "authored" means no data supports the value.
// Policies call the real engine module (hosted/mastery/goal-plan.mjs), so the policy under test is the app's own code.
import {planGoal,PARAMS} from '../../hosted/mastery/goal-plan.mjs';
import {trustedConcepts,recommendable} from '../../hosted/mastery/related.mjs';

export const SIM_VERSION='aldy-sim-v1';
// Sensitivity variants, fixed before seeing their results (SIM_VARIANT env): concept gain and which attempts the H9 bins count.
export const VARIANTS={
  base:{concept_gain:'flat',h9_counts:'attempts'},
  concept_none:{concept_gain:'none',h9_counts:'attempts'},
  concept_near:{concept_gain:'near',h9_counts:'attempts'},
  solved_bins:{concept_gain:'flat',h9_counts:'solved'},
  solved_bins_concept_none:{concept_gain:'none',h9_counts:'solved'},
  solved_bins_concept_near:{concept_gain:'near',h9_counts:'solved'},
};
export const VARIANT_NAME=process.env.SIM_VARIANT??'base';const V=VARIANTS[VARIANT_NAME];
export const ASSUMPTIONS=Object.freeze({variant:{name:VARIANT_NAME,...V,
    meaning:'concept_gain: flat = +gain_per_solve on every solve; near = only for problems at most 200 below current ability; none = offsets fixed. h9_counts: attempts = gap bins over all attempts (H9 as measured); solved = gap bins over solved attempts only (self-selection discount)'},
  success:{intercept:0.0822,slope_vs_elo:0.7744,source:'A2 contest exposure fit, pre-2023 (research/solve_prob_calibration)'},
  monthly_gain:{
    bins:{lt_m200:-2.6,m200_0:0,p0_200:13.1,p200_400:31.1,ge_400:42.9},log_n:5.2,solve_share:16.2,level_per_100:-21.2,
    reference_month:{bin:'m200_0',n:30,solve_share:0.6,gain:14.8},
    source:'H9 within-user coefficients, established users (research/practice_growth); the constant is set so the reference month gains the observed mean +14.8; the level term pulls ability back toward the start (within-user reading). Associations, not causal effects.'},
  concepts:{offset_sd:100,gain_per_solve:4,source:'authored'},
  day:{attempts:3,source:'authored budget (problems per day, not minutes: denkCF has no solving time)'},
  goal:{rule:'ability + target-weighted concept offsets >= target rating',source:'authored'},
});
const LN=Math.log(10)/400;
const G=ASSUMPTIONS.monthly_gain,REF=G.reference_month;
const C0=REF.gain-(G.bins[REF.bin]+G.log_n*Math.log1p(REF.n)+G.solve_share*REF.solve_share);
const bin=g=>g<-200?'lt_m200':g<0?'m200_0':g<200?'p0_200':g<400?'p200_400':'ge_400';

// Deterministic PRNG (mulberry32) so every run is reproducible from its seed.
export function rng(seed){let a=seed>>>0;return ()=>{a=a+0x6D2B79F5>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
const gauss=r=>Math.sqrt(-2*Math.log(r()+1e-12))*Math.cos(2*Math.PI*r());
const addDays=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);

export function prepare(catalog,popularity={}){
  const problems=[...catalog.problems.values()].filter(p=>p.platform==='codeforces'&&recommendable(p)&&p.difficulty_value!=null&&trustedConcepts(p).size)
    .map(p=>({key:p.key,d:p.difficulty_value,concepts:[...trustedConcepts(p)],contest:p.contest_id,pop:popularity[p.key]??0}));
  const byPop=[...problems].sort((a,b)=>b.pop-a.pop||a.key.localeCompare(b.key));
  const byKey=new Map(problems.map(p=>[p.key,p]));
  const byContest=new Map();for(const p of problems){if(!byContest.has(p.contest))byContest.set(p.contest,[]);byContest.get(p.contest).push(p);}
  return {catalog,problems,byPop,byKey,byContest};
}

export function newLearner({id,start,target,seed,concepts}){
  const r=rng(seed);const off={};for(const c of concepts)off[c]=ASSUMPTIONS.concepts.offset_sd*gauss(r);
  return {id,start,target,theta:start,off,r,solves:[],solved:new Set(),month:[],reached_day:null};
}
const estimate=L=>{const ds=L.solves.slice(-20).map(s=>s.difficulty).sort((a,b)=>a-b);return ds.length?ds[ds.length>>1]:L.start;};

export const POLICIES={
  random:(L,P)=>{const out=[];for(let i=0;i<200&&out.length<3;i++){const p=P.problems[Math.floor(L.r()*P.problems.length)];if(!L.solved.has(p.key)&&!out.includes(p))out.push(p);}return out;},
  popularity:(L,P)=>{const out=[];for(const p of P.byPop){if(!L.solved.has(p.key))out.push(p);if(out.length===3)break;}return out;},
  level_matched:(L,P)=>{const e=estimate(L),pool=P.problems.filter(p=>Math.abs(p.d-e)<=100&&!L.solved.has(p.key));const out=[];
    while(pool.length&&out.length<3)out.push(pool.splice(Math.floor(L.r()*pool.length),1)[0]);return out;},
  goal_plan:(L,P,day,date,goal,params=PARAMS)=>{
    const plan=planGoal({date,goal:{...goal,current_rating:estimate(L)},solves:L.solves,catalog:P.catalog,params}); // level = what the app can see (solved difficulties), never the hidden ability
    const picks=[];
    for(const x of plan.picks){
      if(x.kind==='mock_contest'){const e=estimate(L);for(const p of [...(P.byContest.get(x.contest_id)??[])].sort((a,b)=>Math.abs(a.d-e)-Math.abs(b.d-e)||a.key.localeCompare(b.key)))
        {if(!L.solved.has(p.key)&&picks.length<3)picks.push(p);}}
      else{const p=P.byKey.get(x.problem_key);if(p)picks.push(p);}
    }
    return picks.slice(0,3);
  },
};
POLICIES.goal_plan_stretch150=(L,P,day,date,goal)=>POLICIES.goal_plan(L,P,day,date,goal,{...PARAMS,stretch:150,stretch_strong:150});

function targetWeights(goal,P){
  const lo=goal.target_rating-300,hi=goal.target_rating+100,w={};let n=0;
  for(const p of P.problems)if(p.d>=lo&&p.d<=hi){for(const c of p.concepts)w[c]=(w[c]??0)+1/p.concepts.length;n++;}
  for(const c in w)w[c]/=n||1;return w;
}
const performance=(L,w)=>L.theta+Object.entries(w).reduce((a,[c,x])=>a+x*(L.off[c]??0),0);

// One learner under one policy. log(event) receives replay events (research/simulator/replay-contract.md).
export function simulate({P,policy,learner:L,goal,days=180,startDate='2025-01-06',log=()=>{}}){
  const w=targetWeights(goal,P),A=ASSUMPTIONS.success;let attempts=0,wasted=0;const seen=new Set();
  for(let day=0;day<days;day++){
    const date=addDays(startDate,day),picks=POLICIES[policy](L,P,day,date,goal);
    for(const p of picks.slice(0,ASSUMPTIONS.day.attempts)){
      const o=p.concepts.reduce((a,c)=>a+(L.off[c]??0),0)/p.concepts.length,ability=L.theta+o;
      const prob=1/(1+Math.exp(-(A.intercept+A.slope_vs_elo*LN*(ability-p.d)))),ok=L.r()<prob;attempts++;if(prob<0.1)wasted++;
      L.month.push({gap:p.d-L.theta,ok});for(const c of p.concepts)seen.add(c);
      if(ok){L.solved.add(p.key);const g=V.concept_gain==='none'||(V.concept_gain==='near'&&p.d<ability-200)?0:ASSUMPTIONS.concepts.gain_per_solve;L.solves.push({key:p.key,platform:'codeforces',difficulty:p.d,concepts:p.concepts,solved_on:date,review:null,ai_help:null});
        for(const c of p.concepts)L.off[c]=(L.off[c]??0)+g;}
      log({type:'attempt',simulation_day:day,learner_id:L.id,policy,problem_key:p.key,concept:p.concepts[0],problem_difficulty:p.d,ability,p_success:+prob.toFixed(3),success:ok});
    }
    if((day+1)%30===0){
      const n=L.month.length,share={lt_m200:0,m200_0:0,p0_200:0,p200_400:0,ge_400:0},cnt=V.h9_counts==='solved'?L.month.filter(m=>m.ok):L.month;for(const m of cnt)share[bin(m.gap)]+=1/n;
      const solve=n?L.month.filter(m=>m.ok).length/n:0;
      const gain=C0+(n?Object.entries(share).reduce((a,[b,s])=>a+G.bins[b]*s,0):0)+G.log_n*Math.log1p(n)+G.solve_share*solve+G.level_per_100*(L.theta-L.start)/100;
      const before=L.theta;L.theta+=gain;L.month=[];
      log({type:'month',simulation_day:day,learner_id:L.id,policy,ability_before:before,ability_after:L.theta,gain});
    }
    if(L.reached_day===null&&performance(L,w)>=goal.target_rating){L.reached_day=day;log({type:'goal_reached',simulation_day:day,learner_id:L.id,policy});}
  }
  return {learner_id:L.id,policy,start:L.start,target:goal.target_rating,reached_day:L.reached_day,final_ability:L.theta,final_performance:performance(L,w),
    solves:L.solves.length,attempts,unproductive_attempts:wasted,concepts_practised:seen.size};
}
