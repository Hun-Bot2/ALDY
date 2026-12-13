// H14: compare policies inside the H13 simulator under identical conditions (paired seeds). Conditional result only.
// Usage: node research/simulator/run_h14.mjs [--seeds 10] [--learners 20] [--days 180] [--log]
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync,mkdirSync,createWriteStream} from 'node:fs';
import {cpus} from 'node:os';
import {fileURLToPath} from 'node:url';
import {loadCatalog} from '../../hosted/mastery/catalog.mjs';
import {prepare,newLearner,simulate,POLICIES,ASSUMPTIONS,SIM_VERSION} from './sim.mjs';

const ROOT=new URL('../../',import.meta.url).pathname,PL=process.env.ALDY_PL??ROOT+'private-learning',OUT=PL+'/sim-v1';
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i>0?Number(process.argv[i+1]):d;};
const STARTS=[1000,1200,1400],GAIN=400;

if(isMainThread){
  const seeds=arg('seeds',10),learners=arg('learners',20),days=arg('days',180),logOn=process.argv.includes('--log');
  const tasks=[];for(let s=0;s<seeds;s++)for(const start of STARTS)for(const policy of Object.keys(POLICIES))tasks.push({s,start,policy});
  mkdirSync(OUT,{recursive:true});const t0=Date.now(),results=[];let next=0,done=0;
  const n=Math.min(Math.max(1,cpus().length-2),tasks.length);
  await new Promise((res,rej)=>{for(let i=0;i<n;i++){const w=new Worker(fileURLToPath(import.meta.url),{workerData:{learners,days,logOn,PL}});
    const feed=()=>{if(next<tasks.length)w.postMessage(tasks[next++]);else w.postMessage(null);};
    w.on('message',m=>{if(m.ready)return feed();results.push(...m.rows);done++;if(done%20===0)console.log(`${done}/${tasks.length} tasks ${((Date.now()-t0)/1000).toFixed(0)}s`);feed();});
    w.on('error',rej);w.on('exit',()=>{if(done===tasks.length)res();});}});
  const SUF=process.env.SIM_VARIANT?'-'+process.env.SIM_VARIANT:'';writeFileSync(`${OUT}/h14-rows${SUF}.json`,JSON.stringify(results));
  const policies=Object.keys(POLICIES),summary={version:SIM_VERSION,assumptions:ASSUMPTIONS,seeds,learners_per_cell:learners,days,starts:STARTS,target_gain:GAIN,cells:{}};
  for(const start of STARTS){summary.cells[start]={};for(const p of policies){const rs=results.filter(r=>r.start===start&&r.policy===p);
    const reached=rs.filter(r=>r.reached_day!==null),days_=rs.map(r=>r.reached_day??days);
    const seedMeans=[...new Set(rs.map(r=>r.seed))].map(s=>{const x=rs.filter(r=>r.seed===s);return x.filter(r=>r.reached_day!==null).length/x.length;});
    summary.cells[start][p]={n:rs.length,reach_rate:reached.length/rs.length,reach_rate_seed_sd:Math.sqrt(seedMeans.reduce((a,v)=>a+(v-reached.length/rs.length)**2,0)/Math.max(1,seedMeans.length-1)),
      median_days_censored:days_.sort((a,b)=>a-b)[days_.length>>1],mean_gain:rs.reduce((a,r)=>a+r.final_ability-r.start,0)/rs.length,
      mean_solves:rs.reduce((a,r)=>a+r.solves,0)/rs.length,unproductive_share:rs.reduce((a,r)=>a+r.unproductive_attempts,0)/rs.reduce((a,r)=>a+r.attempts,0),
      mean_concepts:rs.reduce((a,r)=>a+r.concepts_practised,0)/rs.length};}}
  // Paired comparison vs goal_plan: same seed, start and learner id → identical learner draws.
  summary.paired_vs_goal_plan={};
  for(const p of policies.filter(x=>x!=='goal_plan')){const key=r=>`${r.seed}|${r.start}|${r.learner_id}`,gp=new Map(results.filter(r=>r.policy==='goal_plan').map(r=>[key(r),r]));
    const d=results.filter(r=>r.policy===p).map(r=>(r.reached_day??days)-(gp.get(key(r)).reached_day??days));const bs=[];let a=7;const rr=()=>((a=a*1103515245+12345>>>0)/4294967296);
    for(let b=0;b<2000;b++){let s=0;for(let i=0;i<d.length;i++)s+=d[Math.floor(rr()*d.length)];bs.push(s/d.length);}bs.sort((x,y)=>x-y);
    summary.paired_vs_goal_plan[p]={mean_days_slower_than_goal_plan:d.reduce((x,y)=>x+y,0)/d.length,ci95:[bs[50],bs[1949]]};}
  summary.runtime_s=(Date.now()-t0)/1000;writeFileSync(`${OUT}/h14-summary${SUF}.json`,JSON.stringify(summary,null,1));
  for(const start of STARTS){console.log(`start ${start} → target ${start+GAIN}`);for(const p of policies){const c=summary.cells[start][p];
    console.log(`  ${p.padEnd(22)} reach ${(c.reach_rate*100).toFixed(0).padStart(3)}% (seed sd ${(c.reach_rate_seed_sd*100).toFixed(0)}) median day ${c.median_days_censored} gain ${c.mean_gain.toFixed(0)} solves ${c.mean_solves.toFixed(0)} unproductive ${(c.unproductive_share*100).toFixed(0)}% concepts ${c.mean_concepts.toFixed(1)}`);}}
  console.log('paired days slower than goal_plan (all starts):',JSON.stringify(summary.paired_vs_goal_plan));console.log(`runtime ${summary.runtime_s}s`);
}else{
  const {learners,days,logOn,PL:pl}=workerData;const db=new DatabaseSync(':memory:');
  db.exec(`ATTACH DATABASE '${pl}/mastery/catalog-v4/catalog-v4.sqlite3' AS catalog`);
  const P=prepare(loadCatalog(db),JSON.parse(readFileSync(`${pl}/sim-v1/popularity.json`,'utf8')).counts);
  const concepts=[...new Set(P.problems.flatMap(p=>p.concepts))].sort();
  parentPort.on('message',t=>{if(!t)return process.exit(0);const rows=[];
    const stream=logOn?createWriteStream(`${pl}/sim-v1/replay-${t.policy}-s${t.s}-r${t.start}.jsonl`):null;
    for(let i=0;i<learners;i++){const id=`s${t.s}-r${t.start}-l${i}`,seed=(t.s*1000003+t.start*101+i*7919)>>>0;
      const L=newLearner({id,start:t.start,target:t.start+GAIN,seed,concepts});
      const r=simulate({P,policy:t.policy,learner:L,goal:{kind:'contest',platform:'codeforces',target_rating:t.start+GAIN},days,log:stream?e=>stream.write(JSON.stringify({seed:t.s,...e})+'\n'):()=>{}});
      rows.push({...r,seed:t.s});}
    stream?.end();parentPort.postMessage({rows});});
  parentPort.postMessage({ready:true});
}
