// B4 (Baekjoon URLs in success-only ingest), R21 source labels and R29 survey profile boundaries.
import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogFromData} from '../mastery/catalog.mjs';
import {parseDailyLog,dailyPath} from '../mastery/daily-log.mjs';
import {keyFromPath} from '../mastery/git-convention.mjs';
import {deriveStudyObservations} from '../mastery/observations.mjs';
import {planEngine1,profilePolicy} from '../mastery/engine-1.mjs';
import {priorFor} from '../mastery/calibration.mjs';
import {normalizePreferences,normalizeProfile} from '../core/preferences.mjs';
import {SOLVEDAC_TAG_MAP,solvedacTagEntries} from '../mastery/solvedac-tags.mjs';

const empty=()=>catalogFromData({});
const log=(rows,date='2026-12-09')=>`# ${date}\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}\n`;

test('B4: acmicpc.net problem URLs become baekjoon keys in success-only ingest without a catalog entry',()=>{
 assert.ok(dailyPath('baekjoon/26-12-09.md'));
 assert.equal(keyFromPath('baekjoon/26-12-09.md'),null,'daily logs are not per-problem files');
 const source=log(['| https://www.acmicpc.net/problem/1000 | 1 | 12m | 0 | tags: implementation; solved_at: 2026-12-09; date_source: app; time_source: timer |','| [A+B - 2](https://acmicpc.net/problem/2558/) | 1 |  |  |  |']);
 const parsed=parseDailyLog('baekjoon/26-12-09.md',source,empty(),{solvedOnly:true});
 assert.deepEqual(parsed.flags,[]);
 assert.deepEqual(parsed.rows.map(r=>r.metadata.problem_key),['baekjoon:1000','baekjoon:2558']);
 const first=parsed.rows[0].metadata;
 assert.equal(first.self_minutes,12);assert.equal(first.study.time_source,'timer');assert.equal(first.study.date_source,'app');assert.equal(first.study.completed_on,'2026-12-09');
 const second=parsed.rows[1].metadata.study;
 assert.equal(second.time_source,undefined,'absent source stays absent');assert.equal(second.completed_on,null);assert.equal(second.review_needed,null);
 // A Baekjoon row in another platform's file is rejected, like other platforms.
 assert.deepEqual(parseDailyLog('codeforces/26-12-09.md',source,empty(),{solvedOnly:true}).flags,['daily_unresolved_problem:line_5','daily_unresolved_problem:line_6']);
});

test('B4: only numeric problem pages on acmicpc.net are accepted',()=>{
 for(const url of ['https://www.acmicpc.net/problemset','https://www.acmicpc.net/problem/abc','https://www.acmicpc.net/problem/0','https://acmicpc.net.evil.test/problem/1000','https://www.acmicpc.net/source/123']){
  const parsed=parseDailyLog('daily/26-12-09.md',log([`| ${url} | 1 |  |  |  |`]),empty(),{solvedOnly:true});
  assert.equal(parsed.rows.length,0,url);
 }
});

test('E2: user-recorded Baekjoon solves stay successes; X is a problem not solved alone (R48) and no solve',()=>{
 const parsed=parseDailyLog('baekjoon/26-12-09.md',log(['| https://www.acmicpc.net/problem/1000 | X |  |  |  |','| https://www.acmicpc.net/problem/1001 | 1 |  | 1 | ai_help: true |']),empty(),{solvedOnly:true});
 assert.deepEqual(parsed.flags,[]);assert.deepEqual(parsed.rows.map(r=>r.metadata.outcome),['failed','reported_completion']);
 const attempts=parsed.rows.map(r=>({id:'a-'+r.metadata.problem_key,problem_key:r.metadata.problem_key,outcome:r.metadata.outcome,occurred_at:'2026-12-09T00:00:00Z',self_minutes:r.metadata.self_minutes,study:r.metadata.study}));
 const {observations}=deriveStudyObservations(attempts,empty());
 assert.equal(observations.length,1);assert.equal(observations[0].y,1);assert.equal(observations[0].platform,'baekjoon');assert.equal(observations[0].ai_help,true);assert.equal(observations[0].review_needed,true);
 assert.equal(observations[0].completion_date_source,'unknown');
});

test('R21: an app-witnessed solve date carries its source into observations',()=>{
 const parsed=parseDailyLog('baekjoon/26-12-09.md',log(['| https://www.acmicpc.net/problem/1000 | 1 | 5m | 0 | solved_at: 2026-12-09; date_source: app; time_source: timer |']),empty(),{solvedOnly:true});
 const md=parsed.rows[0].metadata,{observations}=deriveStudyObservations([{id:'x',problem_key:md.problem_key,outcome:'reported_completion',occurred_at:'2026-12-10T00:00:00Z',self_minutes:5,study:md.study}],empty());
 assert.equal(observations[0].completion_date_source,'app');assert.equal(observations[0].time_source,'timer');assert.equal(observations[0].completed_on,'2026-12-09');
});

const profile=(extra={})=>({schema_version:1,purpose:'coding_test',answered_at:'2026-12-09T00:00:00.000Z',...extra});
test('R29: survey profile is validated, optional and keeps platform scales separate',()=>{
 assert.equal('learner_profile' in normalizePreferences({}),false,'no survey means no profile');
 const p=normalizeProfile(profile({self_level:3,self_ratings:{codeforces:1200},solvedac_tier:'silver3',goal_text:'  코테 통과 ',target_date:'2027-03-31'}));
 assert.deepEqual(p.self_ratings,{codeforces:1200});assert.equal(p.solvedac_tier,'silver3');assert.equal(p.goal_text,'코테 통과');assert.equal(p.self_level,3);
 assert.deepEqual(normalizeProfile(profile({self_ratings:{codeforces:1200,atcoder:0}})).self_ratings,{codeforces:1200},'0 is "no rating", not a rating of zero');
 assert.equal(normalizeProfile(profile({self_level:'basic'})).self_level,null,'first-draft answers meant something else: unknown, not guessed');
 for(const bad of [{purpose:'job'},{self_level:'expert'},{self_level:6},{self_level:0},{self_ratings:{baekjoon:1200}},{self_ratings:{codeforces:1200.5}},{solvedac_tier:'silver6'},{target_date:'2027-02-30'},{goal_text:'a\nb'},{extra:1},{answered_at:'nope'}])
  assert.throws(()=>normalizeProfile(profile(bad)),JSON.stringify(bad));
 assert.throws(()=>normalizePreferences({learner_profile:profile({purpose:'x'})}));
 assert.equal(normalizePreferences({learner_profile:null}).learner_profile,null);
});

test('R29: a self-reported rating replaces only the default prior, never an official rating',()=>{
 assert.deepEqual(priorFor('codeforces',[],1500),{mean:1500,sd:350,source:'self_report',at:null});
 assert.equal(priorFor('codeforces',[],null).source,'default');
 const official=[{entry_id:'r1',occurred_at:'2026-12-01T00:00:00Z',payload:{platform:'codeforces',rating:1100}}];
 assert.equal(priorFor('codeforces',official,1900).source,'codeforces_rating');assert.equal(priorFor('codeforces',official,1900).mean,1100);
 assert.equal(priorFor('atcoder',[],800).source,'self_report');
});

test('R29: coding_test purpose limits v3 candidates to interview-curriculum concepts; contest keeps all',()=>{
 const problems=[
  {key:'codeforces:1A',platform:'codeforces',title:'core',url:'https://codeforces.com/problemset/problem/1/A',difficulty_kind:'cf_rating',difficulty_value:1200,concepts:[{id:'greedy',status:'ai_reviewed',via:'tag:greedy'}]},
  {key:'codeforces:2A',platform:'codeforces',title:'fft',url:'https://codeforces.com/problemset/problem/2/A',difficulty_kind:'cf_rating',difficulty_value:1200,concepts:[{id:'polynomials-fft',status:'ai_reviewed',via:'tag:fft'}]},
  {key:'codeforces:3A',platform:'codeforces',title:'mixed',url:'https://codeforces.com/problemset/problem/3/A',difficulty_kind:'cf_rating',difficulty_value:1200,concepts:[{id:'greedy',status:'ai_reviewed',via:'tag:greedy'},{id:'flows-matching',status:'ai_reviewed',via:'tag:flows'}]},
 ];
 const catalog=catalogFromData({problems,concepts:[{id:'greedy'},{id:'polynomials-fft'},{id:'flows-matching'}]}),ledger={attempts:[]};
 const keys=plan=>[plan.next,...plan.alternatives].filter(Boolean).map(r=>r.problem_key).sort();
 const none=planEngine1({date:'2026-12-09',ledger,catalog,preferences:{}});
 assert.deepEqual(keys(none),['codeforces:1A','codeforces:2A','codeforces:3A']);assert.equal(none.profile,undefined,'no survey leaves output unchanged');
 const test=planEngine1({date:'2026-12-09',ledger,catalog,preferences:{learner_profile:profile({self_ratings:{codeforces:1500}})}});
 assert.deepEqual(keys(test),['codeforces:1A']);
 assert.equal(test.profile.concept_scope,'interview-curriculum-v1');assert.equal(test.profile.ability_priors.codeforces,'self_report');assert.equal(test.profile.source,'self_report');
 assert.equal(test.next.estimate.prior,'self_report');
 const contest=planEngine1({date:'2026-12-09',ledger,catalog,preferences:{learner_profile:profile({purpose:'contest'})}});
 assert.deepEqual(keys(contest),['codeforces:1A','codeforces:2A','codeforces:3A']);assert.equal(contest.profile.concept_scope,'all');
 const basics=planEngine1({date:'2026-12-09',ledger,catalog,preferences:{learner_profile:profile({purpose:'fundamentals'})}});
 assert.equal(basics.profile.tau,0.8);
 assert.equal(profilePolicy(profile({purpose:'fundamentals'}),{tau:0.7}).atcoder_max,null);assert.equal(profilePolicy(profile(),{tau:0.7}).atcoder_max,1696);
});

test('coding_test keeps AtCoder tasks at or below difficulty 1696 (Japanese prep list p90); unrated and contest pass',()=>{
 const at=(id,d)=>({key:`atcoder:${id}`,platform:'atcoder',title:id,url:`https://atcoder.jp/contests/abc1/tasks/${id}`,
  difficulty_kind:d===null?'none':'atc_irt',difficulty_value:d,concepts:[{id:'greedy',status:'ai_reviewed',via:'tag:greedy'}]});
 const catalog=catalogFromData({problems:[at('abc1_a',800),at('abc1_b',1696),at('abc1_c',1697),at('abc1_d',null)],concepts:[{id:'greedy'}]}),ledger={attempts:[]};
 const keys=plan=>[plan.next,...plan.alternatives].filter(Boolean).map(r=>r.problem_key).sort();
 const ct=planEngine1({date:'2026-12-09',ledger,catalog,preferences:{learner_profile:profile({self_ratings:{atcoder:1200}})}});
 assert.ok(!keys(ct).includes('atcoder:abc1_c'),'above the ceiling is left out');assert.ok(keys(ct).includes('atcoder:abc1_b'),'the ceiling itself stays');
 const contest=planEngine1({date:'2026-12-09',ledger,catalog,preferences:{learner_profile:profile({purpose:'contest',self_ratings:{atcoder:1200}})}});
 assert.ok(keys(contest).includes('atcoder:abc1_c'),'contest keeps every difficulty');
});

test('B3: solved.ac tag map is explicit, keeps unknown/broad tags unmapped and stays inactive until approved',()=>{
 const known=new Set(['arrays-hashing','binary-search','bitmasks','combinatorics-probability','constructive','data-structure-design','divide-and-conquer','dynamic-programming','flows-matching','game-theory','geometry','graph-ordering','graph-traversal','greedy','heaps','implementation','interactive','linear-algebra','linked-lists','number-theory','ordered-structures','polynomials-fft','prefix-sums','range-structures','search-enumeration','shortest-paths','sliding-window','sorting','spanning-trees','stacks-queues','string-algorithms','string-processing','ternary-search','trees','tries','two-pointers','union-find']);
 for(const m of SOLVEDAC_TAG_MAP.mappings){assert.ok(known.has(m.concept_id),m.native_tag);assert.match(m.native_tag,/^[a-z0-9_]+$/);}
 assert.equal(new Set(SOLVEDAC_TAG_MAP.mappings.map(m=>m.native_tag+'>'+m.concept_id)).size,SOLVEDAC_TAG_MAP.mappings.length);
 for(const broad of Object.keys(SOLVEDAC_TAG_MAP.unmapped))assert.ok(!SOLVEDAC_TAG_MAP.mappings.some(m=>m.native_tag===broad),broad);
 for(const broad of ['math','ds','adhoc'])assert.ok(broad in SOLVEDAC_TAG_MAP.unmapped,broad);
 // v4 keys (checked against GET /api/v4/tags 2026-12-09); v1 guesses such as implementation/data_structures must not return.
 for(const stale of ['implementation','data_structures','graphs','bruteforcing','sorting','disjoint_set','priority_queue','tree_set','hash_set'])assert.ok(!SOLVEDAC_TAG_MAP.mappings.some(m=>m.native_tag===stale),stale);
 const concepts=tag=>SOLVEDAC_TAG_MAP.mappings.filter(m=>m.native_tag===tag).map(m=>m.concept_id).sort();
 assert.deepEqual(concepts('tree_dp'),['dynamic-programming','trees']);assert.deepEqual(concepts('impl'),['implementation']);assert.deepEqual(concepts('hash'),['string-algorithms']);assert.deepEqual(concepts('hashset'),['arrays-hashing']);
 const active=solvedacTagEntries();
 assert.ok(active.every(e=>e.platform==='baekjoon'&&['approved'].includes(e.evidence_status)));
 assert.equal(active.length,SOLVEDAC_TAG_MAP.review.status==='approved'?SOLVEDAC_TAG_MAP.mappings.length:0);
});

test('R21: source-labelled Baekjoon rows survive real Git ingest into the append-only ledger',async t=>{
 const {mkdtempSync,mkdirSync,writeFileSync,rmSync}=await import('node:fs'),{execFileSync}=await import('node:child_process'),{join}=await import('node:path'),{tmpdir}=await import('node:os');
 const {registerRepository,ingestRepository}=await import('../mastery/git-ingest.mjs'),{readLedger}=await import('../mastery/ledger.mjs'),{createDatabase}=await import('./helpers/d1.mjs');
 const dir=mkdtempSync(join(tmpdir(),'aldy-boj-ingest-')),db=createDatabase();t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
 const env={...process.env,GIT_AUTHOR_NAME:'f',GIT_AUTHOR_EMAIL:'f@example.test',GIT_COMMITTER_NAME:'f',GIT_COMMITTER_EMAIL:'f@example.test'};
 const git=(...a)=>execFileSync('git',['-C',dir,...a],{env,encoding:'utf8'});git('init','-q','-b','main');mkdirSync(join(dir,'baekjoon'));
 writeFileSync(join(dir,'baekjoon/26-12-09.md'),log(['| https://www.acmicpc.net/problem/1000 | 1 | 7m | 0 | solved_at: 2026-12-09; date_source: app; time_source: timer |']));git('add','.');git('commit','-qm','study: solve baekjoon:1000');
 await registerRepository(db,'owner',{repoId:'r',path:dir});
 const report=await ingestRepository(db,'owner','r',{solvedOnly:true,catalog:empty(),now:new Date('2026-12-10T00:00:00Z')});
 assert.equal(report.observed,1,JSON.stringify(report));
 const ledger=await readLedger(db,'owner');const study=ledger.git_observations.at(-1).payload.study;
 assert.equal(study.time_source,'timer');assert.equal(study.date_source,'app');
});

test('backlog_reset_on is an optional validated date',async()=>{
 const {normalizePreferences}=await import('../core/preferences.mjs');
 assert.equal(normalizePreferences({backlog_reset_on:'2026-12-09'}).backlog_reset_on,'2026-12-09');
 for(const bad of ['2026-02-30','12/09',1])assert.throws(()=>normalizePreferences({backlog_reset_on:bad}));
});

test('concept-suggest-v1: picked suggestions are explicit tags with their source, in observations and in the ledger',async()=>{
 const parsed=parseDailyLog('baekjoon/26-12-09.md',log(['| https://www.acmicpc.net/problem/1000 | 1 | 5m | 0 | 답을 이분 탐색으로; tags: binary-search; tag_source: suggestion_confirmed; solved_at: 2026-12-09; date_source: app |']),empty(),{solvedOnly:true});
 const md=parsed.rows[0].metadata;assert.equal(md.study.tag_source,'suggestion_confirmed');
 const catalog=catalogFromData({concepts:[{id:'binary-search',label:'binary search'}]});
 const {observations}=deriveStudyObservations([{id:'x',problem_key:md.problem_key,outcome:'reported_completion',occurred_at:'2026-12-10T00:00:00Z',self_minutes:5,study:md.study}],catalog);
 assert.deepEqual(observations[0].concept_sources,[{id:'binary-search',status:'approved',via:'user:confirmed-suggestion'}]);
 const {normalizeEntry}=await import('../mastery/side-ledger.mjs');
 const entry=study=>({schema_version:1,entry_id:'e1',learner_id:'owner',occurred_at:'2026-12-10T00:00:00Z',recorded_at:'2026-12-10T00:00:00Z',source:'git',
  payload:{repo_id:'r1',sha:'a'.repeat(40),path:'baekjoon/26-12-09.md',problem_key:'baekjoon:1000',outcome:'reported_completion',hints:null,self_minutes:5,activity_type:null,transfer_from:null,trailers:{},study}});
 assert.equal(normalizeEntry('git_observations',entry(md.study)).payload.study.tag_source,'suggestion_confirmed');
 assert.throws(()=>normalizeEntry('git_observations',entry({...md.study,tag_source:'model'})),/source label/);
});
test('target ratings are optional per platform; 0 means none; bad values are refused',()=>{
 assert.deepEqual(normalizeProfile(profile()).target_ratings,{});
 assert.deepEqual(normalizeProfile(profile({target_ratings:{codeforces:1600,atcoder:0}})).target_ratings,{codeforces:1600});
 for(const bad of [{target_ratings:{baekjoon:1600}},{target_ratings:{codeforces:1600.5}},{target_ratings:{codeforces:5000}},{target_ratings:[]}])
  assert.throws(()=>normalizeProfile(profile(bad)),JSON.stringify(bad));
});

test('the last unaided solve may be today in Korea before 09:00, never tomorrow',()=>{
 const at=day=>normalizeProfile(profile({answered_at:'2026-12-20T22:00:00.000Z',last_unaided_solve:day}));
 assert.equal(at('2026-12-21').last_unaided_solve,'2026-12-21');assert.throws(()=>at('2026-12-22'),/last unaided/);
});
