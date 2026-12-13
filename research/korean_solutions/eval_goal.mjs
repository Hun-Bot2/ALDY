// Does the goal component plan backward from the target? Offline simulation, no learning outcome is claimed.
// Each learner starts from one author's Codeforces solves in the evaluation set (ticked concepts = ★ suggestions).
// Goal: Codeforces rating = the learner's starting ability + 400, due in 28 days. Every day the learner is assumed to
// solve the plan's top pick, which is added to the records; the same run is repeated without the goal.
// The simulation is set in the past (START, default 2026-03-01): the catalog view holds only problems from contests that
// had started by then, so the plan cannot pick a problem that did not exist yet.
// Measured on the 28 picks:
// - goal concept coverage: the goal analysis' concept weights (targetProfile) covered by at least one pick, and the
//   share of picks that carry one of the goal's top five concepts;
// - pace: mean |pick difficulty − that week's milestone| on the common scale. This one only confirms that the plan
//   follows the path it was given (circular by design);
// - future coverage (not circular): the concept distribution of Codeforces problems near the target rating in contests
//   held in the six months after START, covered by at least one pick. The goal analysis never sees those contests.
// Usage: node eval_goal.mjs <repo root> <catalog.sqlite3> <out.json> <items.json...>
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const [rootArg,catalogPath,out,...itemFiles]=process.argv.slice(2);
const root=pathToFileURL(resolve(rootArg)).href;
const {attachCatalog,loadCatalog}=await import(root+'/hosted/mastery/catalog.mjs');
const {suggestConcepts}=await import(root+'/hosted/mastery/concept-suggest.mjs');
const {planEngine1}=await import(root+'/hosted/mastery/engine-1.mjs');
const {defaultConfig}=await import(root+'/hosted/mastery/engine-config.mjs');
const {trustedConcepts}=await import(root+'/hosted/mastery/related.mjs');
const {targetProfile,milestones}=await import(root+'/hosted/mastery/goal-plan.mjs');
const {toCommonScale}=await import(root+'/hosted/mastery/correspondence.mjs');
const sqlite=new DatabaseSync(':memory:');attachCatalog(sqlite,catalogPath);const full=loadCatalog(sqlite);
const START=process.env.START??'2026-03-01',FUTURE_END=new Date(Date.parse(START)+182*86400000).toISOString().slice(0,10);
const catalog={...full,problems:new Map([...full.problems].filter(([,p])=>!p.contest_start||p.contest_start.slice(0,10)<=START))};
// Two seed sources:
// - blog items (default): one learner per Codeforces author in the evaluation sets; ticked concepts = ★ suggestions;
//   starting rating = the median difficulty of their solves;
// - SEEDS=<file> from cf_seeds.py: real anonymized Codeforces histories (denkCF/UsersCodeforcesSubmissionsEnd2024,
//   CC BY 4.0, Daniel Volostnov); the last 40 accepted problems before START with their catalog concepts, and the
//   user's actual rating then.
// GAIN (default 400) is added to the starting rating for the target; DAYS (default 28) is the time to the target.
const DAYS=Number(process.env.DAYS??28),GAIN=Number(process.env.GAIN??400),config={...defaultConfig,transfer_platforms:['codeforces']};
const addDays=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const attemptOf=(key,concepts,date,i)=>({id:'s'+i,problem_key:key,outcome:'reported_completion',occurred_at:date+'T00:00:00Z',self_minutes:40,
  study:{concepts,tags:concepts,tag_source:'suggestion_confirmed',completed_on:date,review_needed:false}});
const median=xs=>{const v=xs.filter(Number.isFinite).sort((a,b)=>a-b);return v.length?v[v.length>>1]:null;};
let seeds;
if(process.env.SEEDS){
  seeds=JSON.parse(readFileSync(process.env.SEEDS,'utf8')).slice(0,Number(process.env.LEARNERS??200)).map(u=>({learner:u.learner,startRating:u.rating,
    seed:u.solves.filter(x=>catalog.problems.has(x.key)).map((x,i)=>attemptOf(x.key,[...trustedConcepts(catalog.problems.get(x.key))],x.on,i))}));
}else{
  const items=itemFiles.flatMap(f=>JSON.parse(readFileSync(f,'utf8'))).filter(i=>i.platform==='codeforces');
  const ticked=it=>suggestConcepts({memo:it.memo,code:it.code,platform:'codeforces'}).suggestions.filter(s=>s.source!=='frequency').map(s=>s.concept);
  seeds=Object.values(Object.groupBy(items,i=>i.author)).slice(0,Number(process.env.LEARNERS??20)).map((list,n)=>({learner:'L'+String(n+1).padStart(2,'0'),
    startRating:median(list.map(i=>catalog.problems.get(i.label)?.difficulty_value))??1200,
    seed:list.map((it,i)=>attemptOf(it.label,ticked(it),addDays(START,-30+i),i))}));
}
const res=[];
for(const {learner,startRating,seed} of seeds){
  const target=Math.round((startRating+GAIN)/100)*100,targetDate=addDays(START,DAYS);
  const analysis=targetProfile({kind:'contest',platform:'codeforces',target_rating:target},catalog,START);
  const weights=new Map(analysis.concepts.map(c=>[c.id,c.weight])),top5=new Set(analysis.concepts.slice(0,5).map(c=>c.id));
  const future=new Map();let futureTotal=0;
  for(const p of full.problems.values()){
    if(p.platform!=='codeforces'||!p.contest_start||p.difficulty_value==null)continue;const day=p.contest_start.slice(0,10);
    if(day<=START||day>FUTURE_END||p.difficulty_value<target-300||p.difficulty_value>target+100)continue;
    const cs=[...trustedConcepts(p)];for(const c of cs){future.set(c,(future.get(c)??0)+1/cs.length);futureTotal+=1/cs.length;}
  }
  const pace=milestones(toCommonScale('codeforces',startRating).value,analysis.target,START,targetDate);
  const run=withGoal=>{
    const attempts=[...seed],picks=[];
    for(let d=0;d<DAYS;d++){
      const date=addDays(START,d),profile=withGoal?{learner_profile:{purpose:'contest',target_ratings:{codeforces:target},target_date:targetDate,answered_at:START+'T09:00:00+09:00'}}:{};
      const plan=planEngine1({date,ledger:{attempts},catalog,config,preferences:profile});if(!plan.next)break;
      const p=catalog.problems.get(plan.next.problem_key),cs=[...trustedConcepts(p)];
      picks.push({key:p.key,d:toCommonScale('codeforces',p.difficulty_value).value,concepts:cs,week:Math.floor(d/7)});
      attempts.push(attemptOf(p.key,cs,date,attempts.length));
    }
    const covered=new Set(picks.flatMap(x=>x.concepts)),seen=new Set();
    // Daily trace for the figure: pick difficulty, that week's milestone, future coverage so far.
    const trace=picks.map((x,day)=>{for(const c of x.concepts)seen.add(c);
      return {day,key:x.key,d:x.d,milestone:pace.items[x.week]?.level??null,concepts:x.concepts,
        future_so_far:+[...future].reduce((s,[c,w])=>s+(seen.has(c)?w/futureTotal:0),0).toFixed(3)};});
    return {trace,picks:picks.length,
      future_covered:+[...future].reduce((s,[c,w])=>s+(covered.has(c)?w/futureTotal:0),0).toFixed(3),
      goal_weight_covered:+[...weights].reduce((s,[c,w])=>s+(covered.has(c)?w:0),0).toFixed(3),
      top5_share:+(picks.filter(x=>x.concepts.some(c=>top5.has(c))).length/Math.max(1,picks.length)).toFixed(3),
      pace_error:+(picks.reduce((s,x)=>s+Math.abs(x.d-(pace.items[x.week]?.level??analysis.target)),0)/Math.max(1,picks.length)).toFixed(1),
      mean_difficulty:Math.round(picks.reduce((s,x)=>s+x.d,0)/Math.max(1,picks.length))};
  };
  res.push({learner,start:startRating,target,start_common:pace.items.length?toCommonScale('codeforces',startRating).value:null,
    target_common:analysis.target,goal:run(true),none:run(false),
    future_concepts:[...future].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([c,w])=>({concept:c,share:+(w/futureTotal).toFixed(3)}))});
  process.stderr.write('.');
}
const mean=(k,m)=>+(res.reduce((s,r)=>s+r[m][k],0)/res.length).toFixed(3);
const keys=['future_covered','goal_weight_covered','top5_share','pace_error','mean_difficulty'];
const summary={learners:res.length,days:DAYS,gain:GAIN,seeds:process.env.SEEDS?'codeforces-submissions':'blog-authors',start:START,future_window:[START,FUTURE_END],
  with_goal:Object.fromEntries(keys.map(k=>[k,mean(k,'goal')])),without_goal:Object.fromEntries(keys.map(k=>[k,mean(k,'none')])),
  goal_better:{future:res.filter(r=>r.goal.future_covered>r.none.future_covered).length,
    future_worse:res.filter(r=>r.goal.future_covered<r.none.future_covered).length,
    coverage:res.filter(r=>r.goal.goal_weight_covered>r.none.goal_weight_covered).length,
    top5:res.filter(r=>r.goal.top5_share>r.none.top5_share).length,
    pace:res.filter(r=>r.goal.pace_error<r.none.pace_error).length}};
writeFileSync(out,JSON.stringify({summary,learners:res},null,1));console.log('\n'+JSON.stringify(summary,null,1));
