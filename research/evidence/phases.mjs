// Phase split of one cold recommendation in one fresh process: engine import, DB open + ledger read, catalog load,
// engine-1 plan (cold, first call). Same inputs as the app's sidecar. Read-only use of hosted/.
// Usage: node phases.mjs <repo root> <learner sqlite COPY> <catalog root> <date>   (run_phases.sh repeats it)
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [rootArg,dbPath,catalogRoot,date]=process.argv.slice(2);
const root=pathToFileURL(resolve(rootArg)).href;
const t0=performance.now();
const {createDatabase}=await import(root+'/hosted/runtime/database.mjs');
const {readLedger}=await import(root+'/hosted/mastery/ledger.mjs');
const {activeLocalCatalog}=await import(root+'/hosted/mastery/journal.mjs');
const {planEngine1}=await import(root+'/hosted/mastery/engine-1.mjs');
const {defaultConfig}=await import(root+'/hosted/mastery/engine-config.mjs');
const t1=performance.now();
const db=createDatabase(dbPath);const ledger=await readLedger(db,'local-owner');
const pref=await db.prepare("select preferences from learners where learner_id='local-owner'").first();
const t2=performance.now();
const catalog=activeLocalCatalog(db,ledger,catalogRoot);
const t3=performance.now();
planEngine1({date,ledger,catalog,preferences:pref?JSON.parse(pref.preferences):{},config:defaultConfig,includeCandidates:true});
const t4=performance.now();
const f=x=>+x.toFixed(1);
console.log(JSON.stringify({import_ms:f(t1-t0),db_ledger_ms:f(t2-t1),catalog_ms:f(t3-t2),engine_plan_ms:f(t4-t3),total_ms:f(t4-t0)}));
