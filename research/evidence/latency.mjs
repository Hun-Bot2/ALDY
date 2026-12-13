// Times one cold "today's recommendation" view per process, as the app's sidecar computes it: import the engine,
// open the learner DB, build the journal service, compute the view. Phases are reported separately.
// Usage: node latency.mjs <repo root> <learner sqlite (a COPY: the view may write snapshots)> <catalog root> [engine]
// Run it N times in fresh processes (run_latency.sh). Read-only use of hosted/; nothing in hosted/ is changed.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [rootArg,dbPath,catalogRoot,engine='engine-1']=process.argv.slice(2);
const root=pathToFileURL(resolve(rootArg)).href;
const t0=performance.now();
const {createDatabase}=await import(root+'/hosted/runtime/database.mjs');
const {createJournalService}=await import(root+'/hosted/mastery/journal.mjs');
const t1=performance.now();
const db=createDatabase(dbPath);
const journal=createJournalService({db,catalogRoot,progressionVersion:engine});
const t2=performance.now();
const view=await journal.view('local-owner',new Date());
const t3=performance.now();
const plan=view.plan??{};
console.log(JSON.stringify({total_ms:+(t3-t0).toFixed(1),import_ms:+(t1-t0).toFixed(1),open_ms:+(t2-t1).toFixed(1),view_ms:+(t3-t2).toFixed(1),
  engine,slots:(plan.slots??[]).length,node:process.version}));
