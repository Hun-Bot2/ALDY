// One engine-1 plan on a learner DB with its candidates kept, plus phase timings (catalog load, engine plan warm x N).
// The plan is what the app computes for that day (same ledger, catalog, preferences); this script only reads.
// Usage: node plan_case.mjs <repo root> <learner sqlite COPY> <catalog root> <out.json> [date YYYY-MM-DD] [runs=20]
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
const [rootArg,dbPath,catalogRoot,out,dateArg,runsArg]=process.argv.slice(2);
const root=pathToFileURL(resolve(rootArg)).href;
const {createDatabase}=await import(root+'/hosted/runtime/database.mjs');
const {readLedger}=await import(root+'/hosted/mastery/ledger.mjs');
const {activeLocalCatalog}=await import(root+'/hosted/mastery/journal.mjs');
const {planEngine1,FACTOR_WEIGHT}=await import(root+'/hosted/mastery/engine-1.mjs');
const {defaultConfig}=await import(root+'/hosted/mastery/engine-config.mjs');
const db=createDatabase(dbPath);
const date=dateArg??new Date(Date.now()+9*3600e3).toISOString().slice(0,10);
let t=performance.now();const ledger=await readLedger(db,'local-owner');const ledgerMs=performance.now()-t;
t=performance.now();const catalog=activeLocalCatalog(db,ledger,catalogRoot);const catalogMs=performance.now()-t;
// preferences live in learners.preferences (JSON); only the fields the policy reads are copied into the output.
const prefRow=await db.prepare("select preferences from learners where learner_id='local-owner'").first();
let preferences={};try{preferences=prefRow?JSON.parse(prefRow.preferences):{};}catch{}
const plans=[];const N=Number(runsArg??20);let plan;
for(let i=0;i<N;i++){t=performance.now();plan=planEngine1({date,ledger,catalog,preferences,config:defaultConfig,includeCandidates:true});plans.push(performance.now()-t);}
const q=(xs,p)=>{const s=[...xs].sort((a,b)=>a-b);return +s[Math.min(s.length-1,Math.floor(p*(s.length-1)))].toFixed(1);};
writeFileSync(out,JSON.stringify({date,config_version:plan.config_version,config_sha256:plan.config_sha256,catalog_version:plan.catalog_version,
  timings_ms:{ledger_read:+ledgerMs.toFixed(1),catalog_load:+catalogMs.toFixed(1),plan_warm_median:q(plans,0.5),plan_warm_p90:q(plans,0.9),runs:N},
  catalog_problems:catalog.problems.size,success_records:plan.diagnostics?.success_records,profile:plan.profile??null,goal:plan.goal??null,
  factor_weight_keys:FACTOR_WEIGHT,next:plan.next,candidates:plan.recommendation_candidates,concepts:plan.concepts},null,1));
console.log(JSON.stringify({date,timings:{ledger:ledgerMs,catalog:catalogMs,plan_median:q(plans,0.5)},records:plan.diagnostics,next:plan.next?.problem_key,cands:plan.recommendation_candidates?.length}));
