// A problem the learner says they could not solve alone (Result X, product R48), from the table to the plan, through real
// Git commits where the table matters. Made-up problems.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {catalogFromData} from '../mastery/catalog.mjs';
import {parseDailyLog} from '../mastery/daily-log.mjs';
import {ingestRepository,registerRepository} from '../mastery/git-ingest.mjs';
import {readLedger} from '../mastery/ledger.mjs';
import {appendLedger} from '../mastery/side-ledger.mjs';
import {deriveStudyObservations} from '../mastery/observations.mjs';
import {planEngine1,planEngine3,planEngine4,studyMastery} from '../mastery/engine-1.mjs';
import {openReviews,planReviews} from '../mastery/study-review.mjs';
import {journalPlan} from '../mastery/journal.mjs';
import {createDatabase} from './helpers/d1.mjs';

const none=()=>({version:'fx',problems:new Map(),aliases:new Map(),concepts:[]});
const link=id=>'https://www.acmicpc.net/problem/'+id;
const table=(date,rows,after='')=>`# ${date}\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}\n${after}`;
const parse=(rows,after)=>parseDailyLog('baekjoon/26-12-09.md',table('2026-12-09',rows,after),none(),{solvedOnly:true});

test('X is the learner\'s own "could not solve it"; 0 and a blank are not, with or without code',()=>{
  const p=parse([`| ${link(1000)} | X | 30m |  | stuck on the bound; tried_at: 2026-12-09; date_source: app |`,`| ${link(1001)} | 0 |  |  |  |`,`| ${link(1002)} |  |  |  |  |`,
    `| ${link(1003)} |  |  |  |  |`],`\n## B\n\n${link(1003)}\n\n\`\`\`python\nprint(1)\n\`\`\`\n`);
  assert.deepEqual(p.rows.map(r=>[r.metadata.problem_key,r.metadata.outcome,r.metadata.self_minutes,r.metadata.study.completed_on]),[['baekjoon:1000','failed',30,'2026-12-09']]);
  assert.deepEqual(p.flags,['daily_non_success_excluded:line_6','daily_outcome_unrecorded:line_7','daily_outcome_unrecorded:line_8'],'a wrong try leaves code under a blank row');
  assert.deepEqual(p.review_targets,[]);
});

const repository=t=>{
  const dir=mkdtempSync(join(tmpdir(),'aldy-failure-')),db=createDatabase();t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  const env={...process.env,GIT_AUTHOR_NAME:'f',GIT_AUTHOR_EMAIL:'f@example.test',GIT_COMMITTER_NAME:'f',GIT_COMMITTER_EMAIL:'f@example.test'};
  const git=(...a)=>execFileSync('git',['-C',dir,...a],{env,encoding:'utf8'});git('init','-q','-b','main');git('commit','-q','--allow-empty','-m','start');
  for(const folder of ['baekjoon','daily'])mkdirSync(join(dir,folder));
  const write=(day,rows,folder='baekjoon')=>writeFileSync(join(dir,folder,day.slice(2)+'.md'),table(day,rows));
  const commit=async day=>{git('add','.');git('commit','-qm','study');
    return ingestRepository(db,'owner','r',{solvedOnly:true,catalog:none(),now:new Date(day+'T12:00:00Z')});};
  return {db,write,commit,register:()=>registerRepository(db,'owner',{repoId:'r',path:dir}),
    records:async()=>(await readLedger(db,'owner')).attempts.map(a=>[a.study.record_date,a.outcome,a.study.review_needed]),
    open:async()=>openReviews({attempts:(await readLedger(db,'owner')).attempts,catalog:none()}).reviews.map(r=>[r.about.key,r.step,r.cause,r.due_from])};
};
const row=(id,result,review,day)=>`| ${link(id)} | ${result} | 5m | ${review} | ${result==='X'?'tried_at':'solved_at'}: ${day} |`;

test('through Git: each day keeps its own record, and a corrected row replaces only its day',async t=>{
  const r=repository(t);await r.register();
  r.write('2026-12-09',[row(1000,'X','','2026-12-09')]);await r.commit('2026-12-09');
  assert.deepEqual(await r.open(),[['baekjoon:1000','same','failed','2026-12-10']]);
  r.write('2026-12-10',[row(1000,'1','1','2026-12-10')]);await r.commit('2026-12-10');
  assert.deepEqual(await r.open(),[['baekjoon:1000','same','helped','2026-12-11']]);
  r.write('2026-12-11',[row(1000,'1','0','2026-12-11')]);await r.commit('2026-12-11');
  assert.deepEqual(await r.records(),[['2026-12-09','failed',null],['2026-12-10','independent',true],['2026-12-11','independent',false]]);
  assert.deepEqual(await r.open(),[['baekjoon:1000','similar','helped','2026-12-14']],'solved alone the next day: a similar problem follows');
  // The first day's file is saved again with another problem in it: the days after it stay as they are.
  r.write('2026-12-09',[row(1000,'X','','2026-12-09'),row(1001,'1','0','2026-12-09')]);assert.equal((await r.commit('2026-12-12')).observed,1);
  assert.deepEqual(await r.open(),[['baekjoon:1000','similar','helped','2026-12-14']]);
  // Tried again on the same day and solved: the day's last result counts, although nothing else in the row changed.
  r.write('2026-12-09',[row(1000,'1','','2026-12-09').replace('solved_at','tried_at'),row(1001,'1','0','2026-12-09')]);
  assert.equal((await r.commit('2026-12-12')).observed,1);
  assert.deepEqual((await r.records()).filter(([,,mark])=>mark===null),[['2026-12-09','independent',null]]);
});

test('through Git: several days, or two files of one day, in a single commit',async t=>{
  const r=repository(t);await r.register();
  r.write('2026-12-09',[row(1000,'1','1','2026-12-09')]);r.write('2026-12-10',[row(1000,'1','0','2026-12-10')]);
  r.write('2026-12-10',[row(1000,'1','0','2026-12-10')],'daily');
  await r.commit('2026-12-10');
  assert.deepEqual(await r.records(),[['2026-12-09','independent',true],['2026-12-10','independent',false]]);
});

test('a ledger from before: a day that a later day had replaced counts again, a corrected day does not',async t=>{
  const db=createDatabase();t.after(()=>db.close());
  const study=(record_date,completed_on,review_needed)=>({title:'A',url:link(1000),record_date,completed_on,concepts:[],difficulty:null,review_needed,ai_help:null});
  const entry=(id,supersedes,key,s,source='git')=>({schema_version:1,entry_id:id,learner_id:'owner',occurred_at:s.record_date+'T00:00:00Z',recorded_at:'2026-12-20T00:00:00Z',source,supersedes,
    payload:{repo_id:'r',sha:'a'.repeat(40),path:'baekjoon/x.md',problem_key:'baekjoon:'+key,outcome:'reported_completion',
      hints:null,self_minutes:null,activity_type:null,transfer_from:null,trailers:{},study:s}});
  await appendLedger(db,'owner',{git_observations:[
    entry('a',null,1000,study('2026-12-01','2026-12-01',true)),entry('b','a',1000,study('2026-12-05','2026-12-05',false)),
    entry('c',null,1001,study('2026-12-01','2026-12-01',true)),entry('d','c',1001,study('2026-12-08','2026-12-01',false)), // written later, solved that day
    entry('e',null,1002,study('2026-12-01','2026-12-01',true)),entry('f','e',1002,study('2026-12-02','2026-12-02',false),'manual_correction')]});
  assert.deepEqual((await readLedger(db,'owner')).git_observations.map(g=>g.entry_id).sort(),['a','b','d','f']);
});

const cf=(id,concept,rating)=>({key:`codeforces:${id}`,platform:'codeforces',title:id,url:`https://codeforces.com/problemset/problem/${id.slice(0,-1)}/A`,
  difficulty_kind:'cf_rating',difficulty_value:rating,tags:[],concepts:[{id:concept,status:'approved'}],eligible:true,status:'active',access:'free'});
const catalog=catalogFromData({version:'fx',concepts:[{id:'greedy',label:'greedy'}],problems:[1200,1210,1220,1230,1240,1250].map((d,i)=>cf(i+1+'A','greedy',d))});
let n=0;
const record=(key,day,kind)=>{
  const outcome=kind==='failed'||kind==='rejected'?'failed':'reported_completion';
  return {id:'r'+(++n),problem_key:key,outcome:outcome==='failed'?'failed':'independent',recorded_outcome:outcome,occurred_at:day+'T03:00:00Z',recorded_at:day+'T03:00:00Z',
    ...(kind==='rejected'?{evidence_source:'platform_submission'}
      :{study:{concepts:[],completed_on:day,record_date:day,review_needed:kind==='helped'?true:kind==='alone'?false:null,ai_help:null,title:key}})};
};
const plan=(engine,attempts,extra={})=>engine({date:'2026-12-12',ledger:{attempts,rating_observations:[]},catalog,preferences:{},includeCandidates:true,...extra});
const chance=p=>p.recommendation_candidates.find(r=>r.problem_key==='codeforces:6A').estimate.p;

test('engine-4: not solved alone lowers the ability as help does; a rejected submission changes nothing',()=>{
  const with_=kind=>plan(planEngine4,[record('codeforces:1A','2026-12-10',kind)]);
  assert.equal(chance(with_('failed')),chance(with_('helped')));assert.ok(chance(with_('failed'))<chance(with_('alone')));
  assert.equal(chance(with_('rejected')),chance(plan(planEngine4,[])));
  assert.ok(chance(plan(planEngine4,[record('codeforces:1A','2026-12-10','failed'),record('codeforces:1A','2026-12-11','alone')]))
    >chance(with_('failed')),'solved alone later: the last record counts');
  for(const older of [planEngine1,planEngine3])assert.deepEqual(plan(older,[record('codeforces:1A','2026-12-10','failed')]),plan(older,[]),'the older engines keep their input');
});

test('it is no solve: not in the solved list, the concept records or the tickets, and the plan offers it as a review only',()=>{
  const attempts=[record('codeforces:1A','2026-12-10','failed')];
  assert.deepEqual(deriveStudyObservations(attempts,catalog).observations,[]);assert.deepEqual(studyMastery(deriveStudyObservations(attempts,catalog).observations),{});
  assert.deepEqual(deriveStudyObservations(attempts,catalog,{failures:true}).observations.map(o=>[o.outcome,o.y]),[['failed',0]]);
  for(const [date,reviews] of [['2026-12-10',[]],['2026-12-11',['codeforces:1A']]]){
    const p=journalPlan({date,now:date+'T05:00:00Z',ledger:{attempts,rating_observations:[]},catalog,priorPlans:[],progressionVersion:'engine-4',preferences:{weekday_minutes:60}});
    assert.deepEqual(p.slots.filter(s=>s.kind==='review').map(s=>s.problem_key),reviews,date);
    assert.ok(!p.progression.recommendation_candidates.some(r=>r.problem_key==='codeforces:1A'),date+': never a new problem while its review is open');
  }
});

test('its review: the same steps as after help, and the reason says what happened',()=>{
  const at=(date,attempts)=>planReviews({date,attempts,catalog}).map(r=>[r.review_step,r.review_cause,r.due,r.reason]);
  const failed=record('codeforces:1A','2026-12-10','failed');
  assert.deepEqual(at('2026-12-11',[failed]),[['same','failed',true,'2026-12-10에 혼자 풀지 못했어요. 이번에는 혼자 풀어 보세요.']]);
  const alone=[failed,record('codeforces:1A','2026-12-11','alone')];assert.equal(at('2026-12-14',alone)[0][0],'similar');
  // The similar problem was too much as well: the first review ends and that problem's own begins.
  assert.deepEqual(planReviews({date:'2026-12-15',attempts:[...alone,record('codeforces:2A','2026-12-14','failed')],catalog}).map(r=>[r.review_of,r.review_step]),[['codeforces:2A','same']]);
  assert.deepEqual(at('2026-12-20',[record('codeforces:1A','2026-12-10','rejected')]),[],'a rejected submission opens nothing');
});
