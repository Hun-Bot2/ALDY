import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {catalogFromData} from '../mastery/catalog.mjs';
import {parseDailyLog} from '../mastery/daily-log.mjs';
import {registerRepository,ingestRepository} from '../mastery/git-ingest.mjs';
import {readLedger} from '../mastery/ledger.mjs';
import {deriveStudyObservations} from '../mastery/observations.mjs';
import {planEngine1,studyMastery,studyReviewQueue} from '../mastery/engine-1.mjs';
import {planBaselineB} from '../mastery/baseline-b.mjs';
import {withPredictionTags} from '../mastery/prediction-tags.mjs';
import {createJournalService} from '../mastery/journal.mjs';
import {createDatabase} from './helpers/d1.mjs';
const problems=[
 {key:'codeforces:4A',platform:'codeforces',title:'CF A',url:'https://codeforces.com/problemset/problem/4/A',difficulty_kind:'cf_rating',difficulty_value:800,concepts:[{id:'greedy',status:'ai_reviewed',via:'tag:greedy'}]},
 {key:'codeforces:5A',platform:'codeforces',title:'CF B',url:'https://codeforces.com/problemset/problem/5/A',difficulty_kind:'cf_rating',difficulty_value:1000,concepts:[{id:'binary-search',status:'ai_reviewed',via:'tag:binary search'}]},
 {key:'atcoder:abc001_a',platform:'atcoder',title:'AC A',url:'https://atcoder.jp/contests/abc001/tasks/abc001_a',difficulty_kind:'atc_irt',difficulty_value:200,concepts:[]}
];
const cat=()=>catalogFromData({problems,concepts:[{id:'greedy'},{id:'binary-search'}],tagConceptMap:[{platform:'codeforces',native_tag:'greedy',concept_id:'greedy',evidence_status:'ai_reviewed'}]});
const body=(date='2026-11-01',time='12000m',review='1',memo='tags: greedy; difficulty: Hard; ai_help: true')=>`# ${date}\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n| [Own solution](https://leetcode.com/problems/not-in-catalog/) | 1 | ${time} | ${review} | ${memo} |\n\n## Own code\n\`\`\`python\nprint('correct')\n\`\`\`\n`;
function attempt(key,concept='greedy',extra={}){return {id:key,problem_key:`leetcode:${key}`,outcome:'independent',recorded_outcome:'reported_completion',occurred_at:'2026-11-01T00:00:00Z',recorded_at:'2026-11-10T00:00:00Z',self_minutes:60,study:{title:key,url:`https://leetcode.com/problems/${key}/`,record_date:'2026-11-01',completed_on:null,concepts:[concept],difficulty:{kind:'lc_level',value:3},review_needed:false,ai_help:null},...extra};}
test('the log parser accepts catalog-independent URL, long active time and explicit-only metadata',()=>{
 const result=parseDailyLog('leetcode/26-11-01.md',body(),cat(),{solvedOnly:true});
 const md=result.rows[0].metadata;assert.equal(md.outcome,'reported_completion');assert.equal(md.self_minutes,12000);assert.equal(md.study.ai_help,true);assert.equal(md.study.completed_on,null);assert.deepEqual(md.study.concepts,['greedy']);
 const empty=parseDailyLog('leetcode/26-11-01.md',body('2026-11-01','','',''),cat(),{solvedOnly:true}).rows[0].metadata;
 assert.equal(empty.self_minutes,null);assert.equal(empty.study.review_needed,null);assert.equal(empty.study.difficulty,null);assert.equal(empty.study.ai_help,null);
 assert.equal(parseDailyLog('leetcode/26-11-01.md',body().replace('| 1 | 12000','| X | 12000'),cat(),{solvedOnly:true}).rows[0].metadata.outcome,'failed','X is recorded, never as a solve');
});
test('real Git: no active catalog, delayed commit, multiple files and metadata correction yield one solved observation',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'aldy-study-')),db=createDatabase();t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
 const env={...process.env,GIT_AUTHOR_NAME:'fixture',GIT_AUTHOR_EMAIL:'fixture@example.test',GIT_COMMITTER_NAME:'fixture',GIT_COMMITTER_EMAIL:'fixture@example.test',GIT_AUTHOR_DATE:'2026-11-10T12:00:00Z',GIT_COMMITTER_DATE:'2026-11-10T12:00:00Z'};
 const git=(...args)=>execFileSync('git',['-C',dir,...args],{env,encoding:'utf8'}).trim();git('init','-q','-b','main');mkdirSync(join(dir,'leetcode'));
 const commit=(name,content)=>{writeFileSync(join(dir,'leetcode',name),content);git('add','.');git('commit','-qm','study');};
 commit('26-11-01.md',body());await registerRepository(db,'owner',{repoId:'solutions',path:dir});
 const ingest=()=>ingestRepository(db,'owner','solutions',{solvedOnly:true,now:new Date('2026-11-13T00:00:00Z')});
 assert.equal((await ingest()).observed,1);assert.equal((await ingest()).observed,0);
 commit('26-11-01.md',body().replace("print('correct')","print('note edited')"));assert.equal((await ingest()).observed,0);
 commit('26-11-08.md',body('2026-11-08','12000m','0','tags: greedy; difficulty: Hard; solved_at: 2026-11-01'));
 assert.equal((await ingest()).observed,1);const ledger=await readLedger(db,'owner');assert.equal(ledger.attempts.length,1);assert.equal(ledger.git_observations.length,1);
 const obs=deriveStudyObservations(ledger.attempts,cat()).observations;assert.equal(obs.length,1);assert.equal(obs[0].y,1);assert.equal(obs[0].completed_on,'2026-11-01');assert.equal(obs[0].self_seconds,720000);assert.equal(obs[0].review_needed,false);
 const old=await readLedger(db,'owner',{highWater:{...ledger.high_water,git_observations:1}});assert.equal(old.attempts[0].study.review_needed,true);
});
test('mastery preserves missingness, ignores failed-only rows and uses time, difficulty cohorts, review and cumulative successes',()=>{
 const a=attempt('a'),b=attempt('b','binary-search',{self_minutes:120});
 let obs=deriveStudyObservations([a,b],cat()).observations;assert.equal(obs[0].completed_on,null);assert.equal(obs[0].completion_date_source,'unknown');
 const original=studyMastery(obs).greedy;
 const slower=studyMastery(deriveStudyObservations([{...a,self_minutes:240},b],cat()).observations).greedy;assert.ok(slower.score<original.score);
 const review=studyMastery(deriveStudyObservations([{...a,study:{...a.study,review_needed:true}},b],cat()).observations).greedy;assert.ok(review.score<original.score);
 const more=studyMastery(deriveStudyObservations([a,b,attempt('c')],cat()).observations).greedy;assert.ok(more.coverage>original.coverage);
 const changedDifficulty=studyMastery(deriveStudyObservations([a,{...b,study:{...b.study,difficulty:{kind:'lc_level',value:1}}}],cat()).observations).greedy;assert.notEqual(changedDifficulty.fluency,original.fluency);
 const missing=deriveStudyObservations([{...a,self_minutes:null,study:{...a.study,difficulty:null,review_needed:null}}, {...b,outcome:'failed',recorded_outcome:'failed'}],cat()).observations;
 assert.equal(missing.length,1);assert.equal(missing[0].self_seconds,null);assert.equal(missing[0].difficulty,null);assert.equal(studyMastery(missing).greedy.fluency,null);
});
const prediction={key:'atcoder:abc001_a',platform:'atcoder',predicted_at:'2026-11-03T00:00:00Z',model_version:'fixture-v1',scores:{greedy:0.9},thresholds:{selective_90:0.8},threshold_source:'fixture'};
test('prediction adapter preserves map, provenance and versions, excludes below threshold and future data',()=>{
 const base=cat(),overlay=withPredictionTags(base,[prediction],{asOf:'2026-11-13T00:00:00Z'});
 assert.equal(base.problems.get(prediction.key).concepts.length,0);assert.equal(overlay.problems.get(prediction.key).concepts[0].status,'predicted');assert.equal(overlay.problems.get(prediction.key).concepts[0].model_version,'fixture-v1');assert.notEqual(overlay.version,base.version);
 assert.equal(withPredictionTags(base,[prediction],{asOf:'2026-11-01T00:00:00Z'}).version,base.version);
 assert.throws(()=>withPredictionTags(base,[{...prediction,scores:{greedy:NaN}}]),/scores/);
 const low=withPredictionTags(base,[{...prediction,scores:{greedy:0.2}}]);assert.equal(low.problems.get(prediction.key).concepts.length,0);
});
test('CF/AC-only policy ranks by learner needs, excludes solved, distinguishes reviews and works without LC readiness',()=>{
 const catalog=withPredictionTags(cat(),[prediction]),a=attempt('a');
 const args={date:'2026-11-13',catalog,ledger:{attempts:[a]}};
 const plan=planEngine1({...args,includeCandidates:true});assert.ok(plan.next);assert.ok(plan.recommendation_candidates.some(p=>p.platform==='atcoder'));assert.ok(plan.recommendation_candidates.every(p=>p.platform!=='leetcode'));
 const before=plan.recommendation_candidates.find(p=>p.problem_key==='codeforces:4A');
 const after=planEngine1({...args,ledger:{attempts:[{...a,study:{...a.study,review_needed:true}}]},includeCandidates:true}).recommendation_candidates.find(p=>p.problem_key==='codeforces:4A');assert.ok(after.benefit_proxy>before.benefit_proxy);
 assert.equal(studyReviewQueue({attempts:[{...a,study:{...a.study,review_needed:true}}]},catalog)[0].kind,'review');
 const solved={...a,problem_key:'codeforces:4A',study:null};assert.notEqual(planEngine1({...args,ledger:{attempts:[solved]}}).next?.problem_key,solved.problem_key);
 // Same success history, distinct documented policies. No learner-outcome superiority is asserted.
 const legacy=planBaselineB({...args,prerequisites:{}});assert.equal(legacy.policy,'progression-v2');assert.equal(plan.policy,'aldy-engine-1');assert.ok(plan.diagnostics.success_records>legacy.diagnostics.unknown_problems.length-1);
});
test('journal service wires v3 and prediction file into immutable snapshots',async t=>{
 const db=createDatabase(),dir=mkdtempSync(join(tmpdir(),'aldy-pred-'));t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
 const path=join(dir,'predictions.jsonl');writeFileSync(path,JSON.stringify(prediction)+'\n');
 const journal=createJournalService({db,progressionVersion:'engine-1',catalogProvider:()=>cat(),predictionPath:path});
 const view=await journal.view('owner',new Date('2026-11-13T00:00:00Z'));assert.equal(view.plan.policy_bundle,'journal-engine-1');
 assert.ok(view.plan.progression.recommendation_candidates.some(p=>p.platform==='atcoder'));
});
test('explicit metadata in details is supported; unknown date and tags are never guessed from prose/code',()=>{
 const source=body('2026-11-01','','','').replace('## Own code','## Own code\nhttps://leetcode.com/problems/not-in-catalog/\ntags: greedy\nsolved_at: 2026-10-25\n').replace('| 1 |','| |');
 const parsed=parseDailyLog('leetcode/26-11-01.md',source,cat(),{solvedOnly:true});assert.equal(parsed.rows.length,1);assert.deepEqual(parsed.rows[0].metadata.study.concepts,['greedy']);assert.equal(parsed.rows[0].metadata.study.completed_on,'2026-10-25');
 const template=source.replace("print('correct')",'');assert.equal(parseDailyLog('leetcode/26-11-01.md',template,cat(),{solvedOnly:true}).rows.length,0);
});
test('same history comparison: personalization changes concept order without false failures or LC candidates',()=>{
 const catalog=cat();catalog.problems.get('codeforces:5A').difficulty_value=800;
 const greedy=attempt('one','greedy'),binary=attempt('one','binary-search');
 const run=a=>planEngine1({date:'2026-11-13',ledger:{attempts:[{...a,study:{...a.study,review_needed:true}}]},catalog,includeCandidates:true});
 assert.equal(run(greedy).next.concept,'greedy');assert.equal(run(binary).next.concept,'binary-search');
 const delayed={...greedy,recorded_at:'2026-11-12T00:00:00Z'};assert.equal(run(greedy).next.problem_key,run(delayed).next.problem_key);
 const hard=studyMastery(deriveStudyObservations([greedy],catalog).observations).greedy;
 const easy=studyMastery(deriveStudyObservations([{...greedy,study:{...greedy.study,difficulty:{kind:'lc_level',value:1}}}],catalog).observations).greedy;assert.ok(hard.score>easy.score);
 const legacy=planBaselineB({date:'2026-11-13',ledger:{attempts:[greedy]},catalog,prerequisites:{}});assert.equal(legacy.diagnostics.unknown_problems.length,1);assert.equal(run(greedy).diagnostics.unknown_problems.length,0);
});
test('reasons say only what the score used: leading factors by margin, history only when recorded, ties stated',()=>{
 const catalog=withPredictionTags(cat(),[prediction]),a=attempt('a');
 const plan=planEngine1({date:'2026-11-13',catalog,ledger:{attempts:[a]},includeCandidates:true}),rows=plan.recommendation_candidates;
 const w=rows[0].weights,keys={D:'challenge_fit',I:'information',C:'coverage',F:'follow_up',K:'continuity'};
 for(const [i,row] of rows.entries()){
  assert.ok(Array.isArray(row.reason_factors)&&row.reason_factors.length<=2);
  const peers=rows.slice(i+1),margin=k=>row.components[k]*w[keys[k]]-(peers.length?peers.reduce((s,r)=>s+r.components[k]*w[keys[k]],0)/peers.length:0);
  for(const k of row.reason_factors)assert.ok(margin(k)>0,`${row.problem_key} leads on ${k}`);
  if(!row.reason_factors.length&&peers.length)assert.match(row.reason,/점수가 같아/);
  const m=plan.concepts[row.concept];
  if(/기록 시간/.test(row.reason))assert.ok(m?.timed_records>0);
  if(/복습 표시/.test(row.reason))assert.ok(m?.review_need>0);
  assert.equal(/풀이 기록의 개념과 연결/.test(row.reason),row.components.K>0);
 }
 const untimed=planEngine1({date:'2026-11-13',catalog,ledger:{attempts:[{...a,self_minutes:null}]},includeCandidates:true});
 assert.ok(untimed.recommendation_candidates.every(r=>!/기록 시간/.test(r.reason)));
});
test('goal: a target rating and date add the goal component; without them the plan is unchanged',()=>{
 const catalog=withPredictionTags(cat(),[prediction]),a=attempt('a');
 const base={date:'2026-11-13',catalog,ledger:{attempts:[a]},includeCandidates:true};
 const none=planEngine1(base);
 assert.equal(none.goal,undefined);assert.ok(none.recommendation_candidates.every(r=>!('G' in r.components)&&!('goal' in r.weights)));
 const profile={purpose:'contest',target_ratings:{codeforces:1000},target_date:'2027-01-08',answered_at:'2026-11-13T00:00:00Z'};
 const withGoal=planEngine1({...base,preferences:{learner_profile:profile}});
 assert.equal(withGoal.goal.platform,'codeforces');assert.equal(withGoal.goal.target_rating,1000);assert.equal(withGoal.goal.days_left,56);
 assert.ok(withGoal.goal.concepts.length>0);assert.equal(withGoal.goal.weight,0.5);
 for(const r of withGoal.recommendation_candidates.filter(r=>r.platform==='codeforces')){
  assert.ok(r.components.G>=0&&r.components.G<=1);assert.equal(r.weights.goal,0.5);
  const w=r.weights,sum=w.challenge_fit*r.components.D+w.information*r.components.I+w.coverage*r.components.C+w.follow_up*r.components.F+w.continuity*r.components.K+w.goal*r.components.G;
  assert.ok(Math.abs(sum-r.benefit_proxy)<1e-12);
  assert.match(r.reason,/목표 codeforces 1000 · D-56/);
 }
 // A goal more than 26 weeks away keeps its weekly point after the 26th week.
 const long={...profile,target_date:'2027-05-13',answered_at:'2026-05-10T00:00:00Z'};
 const later=planEngine1({...base,preferences:{learner_profile:long}}).goal;assert.ok(later.weeks>26);assert.equal(typeof later.this_week_common,'number');
 // Saved at 07:00 in Korea: the path starts that day, not the UTC day before.
 const early={...profile,answered_at:'2026-11-12T22:00:00Z'};
 assert.equal(planEngine1({...base,preferences:{learner_profile:early}}).goal.anchored_on,'2026-11-13');
 const past=planEngine1({...base,preferences:{learner_profile:{...profile,target_date:'2026-11-01'}}});
 assert.equal(past.goal,undefined);
 const noRating=planEngine1({...base,preferences:{learner_profile:{purpose:'contest',target_date:'2027-01-08'}}});
 assert.equal(noRating.goal,undefined);
});
