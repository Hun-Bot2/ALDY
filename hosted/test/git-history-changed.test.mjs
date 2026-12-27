// A learner changes commits the app has read: amend, rebase, reset, another branch, a forced push, a clean-up. The app reads on by
// itself, and nothing the learner sees differs from a learner who never changed a commit (product.md R56).
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cpSync,mkdtempSync,mkdirSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {createDatabase} from './helpers/d1.mjs';
import {ingestRepository,registerRepository} from '../mastery/git-ingest.mjs';
import {createGitSync} from '../mastery/git-sync.mjs';
import {readLedger} from '../mastery/ledger.mjs';
import {appendLedger} from '../mastery/side-ledger.mjs';
import {catalogFromData} from '../mastery/catalog.mjs';
import {deriveStudyObservations} from '../mastery/observations.mjs';
import {drawTickets} from '../mastery/draw-tickets.mjs';
import {firstRecords,planBojDaily} from '../mastery/boj-plan.mjs';
import {journalPlan} from '../mastery/journal.mjs';
import {BOJ_STEPS} from '../mastery/boj-lane.mjs';
import {normalizeProfile} from '../core/preferences.mjs';
import {getPreferences} from '../core/store.mjs';
import {syncNotice} from '../public/ui.mjs';

const TODAY='2026-12-25',START=Date.parse('2026-12-25T01:00:00Z'),TAGS=[...new Set(BOJ_STEPS.steps.flatMap(s=>s.query_tags))];
const BOJ={searches:{},problems:Object.fromEntries(Array.from({length:600},(_,i)=>[String(1000+i),
  {title:'B'+i,level:1+i%30,tags:[TAGS[i%TAGS.length]],solved_count:100+i}]))};
const CATALOG=catalogFromData({version:'fx',problems:[],concepts:[]});
const PREFERENCES={weekday_minutes:120,learner_profile:normalizeProfile({purpose:'coding_test',answered_at:new Date(START).toISOString(),
  platform_scope:'baekjoon',solvedac_tier:'silver3',target_tier:'gold3',target_date:'2027-06-21'})};
const ENV={...process.env,GIT_AUTHOR_NAME:'t',GIT_AUTHOR_EMAIL:'t@x',GIT_COMMITTER_NAME:'t',GIT_COMMITTER_EMAIL:'t@x',GIT_EDITOR:'true',GIT_SEQUENCE_EDITOR:'true'};
const made=[];
const folder=()=>{const dir=mkdtempSync(join(tmpdir(),'history-'));made.push(dir);return dir;};
test.after(()=>{for(const dir of made)rmSync(dir,{recursive:true,force:true});});

function repo(dir=folder()) {
  const run=(...a)=>execFileSync('git',['-C',dir,...a],{encoding:'utf8',env:ENV,stdio:['ignore','pipe','pipe']}).trim();
  if (!dir.endsWith('-copy')) run('init','-q','-b','main');
  // Without a message the commit keeps its own; an amend keeps the author's date, as Git does.
  const commit=(files,message,date,...flags)=>{
    for (const [path,body] of Object.entries(files)) { mkdirSync(dirname(join(dir,path)),{recursive:true}); writeFileSync(join(dir,path),body); }
    run('add','-A');
    const at=`2026-12-${date ?? 24}T21:00:00+09:00`,dates={GIT_COMMITTER_DATE:at,...(flags.includes('--amend')?{}:{GIT_AUTHOR_DATE:at})};
    execFileSync('git',['-C',dir,'commit','-q',...flags,...(message?['-m',message]:['--no-edit'])],{env:{...ENV,...dates}});
    return run('rev-parse','HEAD');
  };
  return {dir,run,commit};
}
const row=([id,result,time='20m',review='0',memo=''])=>`| https://www.acmicpc.net/problem/${id} | ${result} | ${time} | ${review} | ${memo} |`;
const log=(date,...rows)=>({[`baekjoon/26-12-${date}.md`]:`# 2026-12-${date}\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n${rows.map(row).join('\n')}\n`});
const D20=log(20,[1010,'1'],[1014,'X','40m','']),D21=log(21,[1012,'1','15m']),D22=log(22,[1040,'X','50m','']),D23=log(23,[1041,'1','25m','1']);
const base=r=>{r.commit({'README.md':'base'},'base',19);r.commit(D20,'day 20',20);r.commit(D21,'day 21',21);};

/** One learner with this repository. Every reading is a second later unless it is told otherwise. */
async function learner(r,{db=createDatabase(),id='repo-a'}={}) {
  let clock=START;await registerRepository(db,'owner',{repoId:id,path:r.dir});
  const read=({later=1000,...more}={})=>ingestRepository(db,'owner',id,{solvedOnly:true,now:new Date(clock+=later),...more});
  const count=table=>db.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  const see=async()=>{
    const ledger=await readLedger(db,'owner'),lane=planBojDaily({date:TODAY,ledger,catalog:CATALOG,preferences:PREFERENCES,cache:BOJ});
    const now=new Date(START).toISOString(),given={ledger,catalog:CATALOG,preferences:PREFERENCES,boj:BOJ,priorPlans:[],progressionVersion:'engine-4'};
    const plan=date=>journalPlan({...given,date,now}).slots.map(s=>[s.kind ?? s.slot_kind,s.problem_key,s.due_date ?? s.date ?? ''].join(' '));
    const draws=drawTickets({observations:deriveStudyObservations(ledger.attempts,CATALOG).observations,records:firstRecords(ledger.attempts,CATALOG),
      cache:BOJ.problems,profile:PREFERENCES.learner_profile,catalog:CATALOG,today:TODAY});
    return {solves:ledger.attempts.map(a=>[a.problem_key,a.recorded_outcome,a.occurred_at.slice(0,10),a.self_minutes,a.study?.review_needed ?? null].join(' ')).sort(),
      level:lane.lane.level,next:lane.next?.problem_key ?? null,tickets:draws.tickets,reviews:(await getPreferences(db,'owner')).review_targets ?? [],
      days:Object.fromEntries(['2026-12-25','2026-12-26','2026-12-28','2027-01-02'].map(d=>[d,plan(d)]))};
  };
  return {db,read,see,count,records:()=>count('git_observations'),marks:()=>count('git_watermarks')};
}
/** Reads `before`, lets the learner change history, reads on, and compares with a learner who has only ever had `plain`. The app reads
 * every few seconds, so the same is done once more with a reading after each step of the change. */
async function sameAsUnchanged({before,change,plain,status='ok'}) {
  const r=repo(),c=repo();before(r);const x=await learner(r);await x.read();
  const log=()=>x.db.sqlite.prepare('SELECT canonical FROM git_observations ORDER BY sequence').all(),rows=log();
  const schema=()=>x.db.sqlite.prepare('SELECT name,sql FROM sqlite_master ORDER BY name').all(),tables=schema();
  change(r);const report=await x.read();assert.equal(report.status,status);
  assert.deepEqual(log().slice(0,rows.length),rows,'what was read stays in the log');
  const after=[x.records(),x.marks()];assert.equal((await x.read()).status,'up_to_date');assert.deepEqual([x.records(),x.marks()],after,'a second reading adds nothing');
  assert.deepEqual(schema(),tables,'the tables stay as they are');
  plain(c);const y=await learner(c);await y.read();const seen=await x.see();assert.deepEqual(seen,await y.see());
  const o=repo();before(o);const z=await learner(o);await z.read();for(const step of change.steps ?? [change]){step(o);await z.read();}
  assert.deepEqual(await z.see(),seen,'with a reading after each step');
  return {r,x,report,seen};
}
const and=(...steps)=>Object.assign(r=>{for(const step of steps)step(r);},{steps}),commit=(...a)=>r=>r.commit(...a),git=(...a)=>r=>r.run(...a);

test('an amend and a rebase of several commits: read on, every solve once',async()=>{
  await sameAsUnchanged({before:base,change:and(commit(D21,'better words',21,'--amend'),commit(D22,'day 22',22)),plain:and(base,commit(D22,'day 22',22))});
  await sameAsUnchanged({before:base,change:and(commit(D21,'one',21,'--amend'),commit(D21,'two',21,'--amend')),plain:base});
  const root=r=>r.run('rev-list','--max-parents=0','HEAD');
  const {report}=await sameAsUnchanged({before:and(base,commit(D22,'day 22',22)),plain:and(base,commit(D22,'day 22',22),commit(D23,'day 23',23)),
    change:and(r=>r.run('reset','-q','--soft',root(r)),git('commit','-q','-m','three days in one'),commit(D23,'day 23',23))});
  assert.match(report.note,/^history changed after [0-9a-f]{40}: read on from [0-9a-f]{40}$/);assert.equal(report.observed,1);
});
test('a row corrected or added in the changed commit: the new commit counts',async()=>{
  const solved=log(21,[1012,'X','15m','']),both=log(21,[1012,'1','15m'],[1013,'1','12m']);
  const {seen}=await sameAsUnchanged({before:r=>{r.commit({'README.md':'base'},'base',19);r.commit(solved,'day 21',21);},change:commit(D21,null,21,'--amend'),
    plain:r=>{r.commit({'README.md':'base'},'base',19);r.commit(D21,'day 21',21);}});
  assert.deepEqual(seen.solves,['baekjoon:1012 reported_completion 2026-12-20 15 false']);
  await sameAsUnchanged({before:base,change:commit(both,null,21,'--amend'),plain:r=>{r.commit({'README.md':'base'},'base',19);r.commit(D20,'day 20',20);r.commit(both,'day 21',21);}});
  // Written in two steps, both read; a change below them gives the same last word and no new record.
  const steps=and(commit({'README.md':'base'},'base',19),commit(solved,'tried',21),commit(D21,'solved',21));
  const {x}=await sameAsUnchanged({before:steps,plain:steps,
    change:and(git('reset','-q','--hard','HEAD~2'),commit(solved,'tried, other words',21),commit(D21,'solved, other words',21))});
  assert.equal(x.records(),2,'the two entries of the first reading, none of the second');
});
test('a row removed by the change keeps its record, as a row deleted in a new commit does',async()=>{
  const two=log(21,[1012,'1','15m'],[1013,'1','12m']),start=r=>{r.commit({'README.md':'base'},'base',19);r.commit(two,'day 21',21);};
  await sameAsUnchanged({before:start,change:commit(D21,null,21,'--amend'),plain:start});
  await sameAsUnchanged({before:start,change:commit(D21,'a row less',22),plain:start});
});
test('a reset to an older commit keeps what was read, and new work is read from there',async()=>{
  const all=and(base,commit(D22,'day 22',22));
  const {report}=await sameAsUnchanged({before:all,change:git('reset','-q','--hard','HEAD~1'),plain:all,status:'anchored'});assert.equal(report.observed,0);
  await sameAsUnchanged({before:all,change:and(git('reset','-q','--hard','HEAD~1'),commit(D23,'day 23',23)),plain:and(all,commit(D23,'day 23',23))});
  // Back to the commits that were dropped: each state of the branch is read, the last one counts.
  const r=repo();all(r);const tip=r.run('rev-parse','HEAD'),x=await learner(r);await x.read();
  r.run('reset','-q','--hard','HEAD~1');r.commit(log(22,[1040,'1','50m']),'day 22 again',22);await x.read();
  assert.ok((await x.see()).solves.includes('baekjoon:1040 reported_completion 2026-12-21 50 false'));
  r.run('reset','-q','--hard',tip);assert.equal((await x.read()).status,'ok');assert.deepEqual((await x.see()).solves.filter(s=>s.includes('1040')),['baekjoon:1040 failed 2026-12-21 50 ']);
});
test('solves written in commit messages stay one record; a second try is a second record',async()=>{
  const words=(problem,outcome,extra='')=>`solve ${problem}${extra}\n\nOutcome: ${outcome}\nHints: none`,file=(n,body)=>({[`baekjoon/${n}.py`]:body});
  const first=commit(file(1010,'a'),words(1010,'failed'),20),second=commit(file(1010,'b'),words(1010,'independent'),21),start=commit({'README.md':'b'},'base',19);
  await sameAsUnchanged({before:and(start,first,second),plain:and(start,first,second),change:commit({},words(1010,'independent',' with other words'),21,'--amend')});
  await sameAsUnchanged({before:and(start,first,second),plain:and(start,first,second),change:r=>{r.run('checkout','-q','-b','side','HEAD~2');r.commit({'notes.txt':'n'},'notes',19);
    r.run('rebase','-q','side','main');}});
  // Dropped and committed again with a new date: the same file is the same solve. The same words another day about a new file are not.
  await sameAsUnchanged({before:and(start,first,second),plain:and(start,first,second),change:and(git('reset','-q','--soft','HEAD~1'),commit({},words(1010,'independent'),23))});
  const again=repo();and(start,first)(again);const x=await learner(again);await x.read();again.run('reset','-q','--hard','HEAD~1');
  again.commit(file(1010,'c'),words(1010,'failed'),23);await x.read();assert.equal((await x.see()).solves.length,2);
  // The app reads every few seconds, so also between the reset and the new commit: with the same words, and with other words.
  for(const [outcome,want] of [['independent','independent'],['failed','failed']]){
    const r=repo();and(start,first,second)(r);const z=await learner(r);await z.read();r.run('reset','-q','--soft','HEAD~1');assert.equal((await z.read()).status,'anchored');
    r.commit({},words(1010,outcome),23);await z.read();r.run('commit','-q','--amend','-m',words(1010,outcome,' again'));await z.read();
    assert.deepEqual((await z.see()).solves.map(s=>s.split(' ')[1]),['failed',want],'read in between: '+outcome);
  }
  // The outcome corrected in the message, and two tries of one problem on one day.
  const day=(r,outcome,hour,...flags)=>execFileSync('git',['-C',r.dir,'commit','-q','--allow-empty-message','--allow-empty',...flags,'-m',words(1010,outcome)+'\nProblem: baekjoon:1010'],
    {env:{...ENV,...(flags.length?{}:{GIT_AUTHOR_DATE:`2026-12-20T${hour}:00:00+09:00`}),GIT_COMMITTER_DATE:`2026-12-20T${hour}:00:00+09:00`}});
  const twice=repo();start(twice);day(twice,'failed',10);day(twice,'failed',15);const y=await learner(twice);await y.read();assert.equal((await y.see()).solves.length,2);
  day(twice,'independent',15,'--amend');await y.read();
  assert.deepEqual((await y.see()).solves.map(s=>s.split(' ')[1]),['failed','independent']);
});
test('attempts written in front matter and code files without a table stay one record',async()=>{
  const note={'baekjoon/prefix.md':'---\nid: bj-10986\n---\nnote'},code=body=>({'baekjoon/1010.py':body}),start=commit({'README.md':'b'},'base',19);
  await sameAsUnchanged({before:and(start,commit(note,'note',20),commit(code('a'),'solve',21)),change:commit(code('a2'),null,21,'--amend'),
    plain:and(start,commit(note,'note',20),commit(code('a'),'solve',21))});
});
test('another branch and back, and a forced push that was fetched',async()=>{
  await sameAsUnchanged({before:base,plain:and(base,commit(D22,'day 22',22)),
    change:and(git('checkout','-q','-b','other','HEAD~1'),commit({'x.txt':'x'},'other work',22),git('checkout','-q','main'),commit(D22,'day 22',22))});
  const far=repo();base(far);const r=repo();r.run('remote','add','origin',far.dir);r.run('fetch','-q');r.run('reset','-q','--hard','origin/main');const x=await learner(r);await x.read();
  far.commit(D21,'pushed with force',21,'--amend');far.commit(D22,'day 22',22);r.run('fetch','-q');r.run('reset','-q','--hard','origin/main');assert.equal((await x.read()).status,'ok');
  const plain=repo();base(plain);plain.commit(D22,'day 22',22);const y=await learner(plain);await y.read();assert.deepEqual(await x.see(),await y.see());
});
test('the old commit cleaned out of the folder: read on from the newest commit read before that is still there',async()=>{
  const clean=r=>{r.run('reflog','expire','--expire=now','--all');r.run('gc','-q','--prune=now');};
  const {report}=await sameAsUnchanged({before:base,change:and(commit(D21,'other words',21,'--amend'),commit(D22,'day 22',22),clean),plain:and(base,commit(D22,'day 22',22))});
  assert.equal(report.observed,1);
});
test('a learner whom the version before stopped reads on by itself',async()=>{
  const r=repo();base(r);const x=await learner(r);await x.read();const old=r.run('rev-parse','HEAD');r.commit(D21,'other words',21,'--amend');r.commit(D22,'day 22',22);
  const at='2026-12-25T01:00:05Z';
  await appendLedger(x.db,'owner',{git_watermarks:[{schema_version:1,entry_id:'wm-stopped',learner_id:'owner',occurred_at:at,recorded_at:at,source:'git',supersedes:null,
    payload:{repo_id:'repo-a',branch:'main',last_processed_sha:old,status:'history_rewritten',observed:0,detail:`watermark ${old} is not an ancestor of main`}}]});
  assert.equal((await x.read({later:10000})).status,'ok');assert.equal((await x.read()).status,'up_to_date');
  const plain=repo();base(plain);plain.commit(D22,'day 22',22);const y=await learner(plain);await y.read();assert.deepEqual(await x.see(),await y.see());
});
test('readings within one second go on from the newest, whatever the ids',async()=>{
  for(let i=0;i<12;i++){
    const r=repo();r.commit({'README.md':'b'},'base',19);r.commit(D20,'day 20',20);const x=await learner(r,{id:'repo-'+i});await x.read();
    r.commit(D20,'other words',20,'--amend');r.commit(D21,'day 21',21);assert.equal((await x.read({later:0})).status,'ok');assert.equal((await x.read({later:0})).status,'up_to_date','repo-'+i);
  }
});
test('back to commits read before, each state read: the ids in the log never meet',async()=>{
  // In one second: the marks go A, B, A, B.
  const r=repo();base(r);const tip=r.run('rev-parse','HEAD'),x=await learner(r);await x.read();const seen=await x.see();
  for(const place of ['HEAD~1',tip,'HEAD~1',tip,'HEAD~1',tip]){r.run('reset','-q','--hard',place);assert.notEqual((await x.read({later:0})).status,'history_rewritten');}
  assert.deepEqual(await x.see(),seen);
  // A row, another word for it on another commit, and back to the first by way of the commit below both.
  const words=file=>commit(file,'solve 1050\n\nOutcome: '+(file===D22?'failed':'done')+'\nProblem: baekjoon:1050',22);
  for(const write of [f=>commit(f,'day 22',22),words]){
    const o=repo();and(base,write(D22))(o);const first=o.run('rev-parse','HEAD'),y=await learner(o);await y.read();const start=await y.see();
    o.run('reset','-q','--hard','HEAD~1');await y.read();write(log(22,[1040,'1','50m']))(o);await y.read();const second=o.run('rev-parse','HEAD');assert.notDeepEqual(await y.see(),start);
    for(const place of ['HEAD~1',first,'HEAD~1',second,'HEAD~1',first]){o.run('reset','-q','--hard',place);await y.read();}
    assert.deepEqual((await y.see()).solves,start.solves);
  }
});
test('a solve committed again with a new date is found in a new folder, read before or not',async()=>{
  const words='solve 1010\n\nOutcome: failed',file={'baekjoon/1010.py':'a'};
  for(const readBefore of [true,false]){
    const r=repo();base(r);r.commit(file,words,22);const x=await learner(r);await x.read();const seen=await x.see();
    r.run('reset','-q','--soft','HEAD~1');execFileSync('git',['-C',r.dir,'commit','-q','--date','2026-12-22T21:07:00+09:00','-m',words],{env:ENV});
    if(readBefore){await x.read();assert.deepEqual(await x.see(),seen);const n=x.records();await x.read();assert.equal(x.records(),n);}
    const copy=join(folder(),'solutions-copy');execFileSync('git',['clone','-q',r.dir,copy],{env:ENV,stdio:'pipe'});
    const y=await learner({dir:copy},{db:x.db,id:'repo-b'});await y.read({later:60000});assert.deepEqual(await y.see(),seen,'read before: '+readBefore);
    // A second try in the new folder, later that day, is a second record; the old folder read again adds none.
    repo(copy).commit({'baekjoon/1010.py':'b'},words,23);await y.read({later:90000});const n=(await y.see()).solves.length;assert.equal(n,seen.solves.length+1);
    await x.read({later:120000});assert.equal((await x.see()).solves.length,n);
  }
});
test('no shared commit: reading stops with every record kept, and the same repository in a new folder is read once',async t=>{
  const cases={
    'the very first commit changed':r=>{r.run('checkout','-q','--orphan','fresh');r.run('commit','-q','-m','everything in one');r.run('branch','-q','-M','main');},
    'another repository in the folder':r=>{
      for(const part of ['.git','baekjoon'])rmSync(join(r.dir,part),{recursive:true});
      repo(r.dir).commit({'other.txt':'o'},'other',19);r.commit(D22,'day 22',22);}};
  for(const [name,change] of Object.entries(cases)){
    const r=repo();base(r);const x=await learner(r);await x.read();const seen=await x.see();change(r);
    const n=x.records();assert.equal((await x.read()).status,'history_rewritten',name);const marks=x.marks();
    assert.equal((await x.read()).status,'history_rewritten');assert.deepEqual([x.records(),x.marks()],[n,marks],name+': one entry says so');assert.deepEqual(await x.see(),seen,name);
    const sync=createGitSync({db:x.db,learnerId:'owner'});t.after(()=>sync.close());assert.match(syncNotice(await sync.tick()),/새 폴더/);
    const copy=join(folder(),'solutions-copy');
    if(name.startsWith('another'))cpSync(r.dir,copy,{recursive:true});else execFileSync('git',['clone','-q',r.dir,copy],{env:ENV,stdio:'pipe'});
    await registerRepository(x.db,'owner',{repoId:'repo-b',path:copy});const status=await sync.tick();
    assert.deepEqual(status.lastResults.map(s=>s.status),['read_elsewhere','ok']);assert.equal(syncNotice(status),null,name);
    if(name.startsWith('another'))assert.equal((await x.see()).solves.length,seen.solves.length+1);else assert.deepEqual(await x.see(),seen);
    repo(copy).commit(D23,'day 23',23);await sync.tick();assert.ok((await x.see()).solves.some(s=>s.startsWith('baekjoon:1041')),'the new folder is read on');
  }
});
test('a new folder of the same repository counts no solve twice, however it was written',async()=>{
  const metadata='---\nlearning_schema: 1\nproblem: baekjoon:1015\nattempt: first\noutcome: O\nhints: none\nminutes: 20\n---\nnote\n';
  const all=r=>{base(r);r.commit({'baekjoon/1020.py':'a'},'solve',22);r.commit({'baekjoon/1021.py':'b'},'solve 1021\n\nOutcome: failed',22);r.commit({'notes/a.md':metadata},'note',22);};
  const changes={'the same commits':()=>{},'every commit written again':r=>r.run('rebase','-q','--root','--force-rebase'),
    'everything in one commit':r=>{r.run('checkout','-q','--orphan','fresh');r.run('commit','-q','-m','everything in one');r.run('branch','-q','-M','main');}};
  for(const [name,change] of Object.entries(changes)){
    const r=repo();all(r);const x=await learner(r);await x.read();const seen=await x.see();assert.equal(seen.solves.length,6,seen.solves.join('\n'));change(r);
    const copy=join(folder(),'solutions-copy');execFileSync('git',['clone','-q',r.dir,copy],{env:ENV,stdio:'pipe'});
    const y=await learner({dir:copy},{db:x.db,id:'repo-b'});assert.equal((await y.read({later:60000})).status,'ok');assert.deepEqual(await y.see(),seen,name);
  }
});
test('a folder moved to another place says nothing once the new place is connected',async t=>{
  const r=repo();base(r);const x=await learner(r);await x.read();const seen=await x.see(),place=join(folder(),'solutions-copy');renameSync(r.dir,place);
  const sync=createGitSync({db:x.db,learnerId:'owner'});t.after(()=>sync.close());
  assert.match(syncNotice(await sync.tick()),/읽지 못했어요/);
  await registerRepository(x.db,'owner',{repoId:'repo-b',path:place});const status=await sync.tick();
  assert.equal(status.lastError,null);assert.equal(syncNotice(status),null);assert.deepEqual(await x.see(),seen);
});
test('a shallow clone without the shared commit stops and keeps its records',async()=>{
  const far=repo();base(far);const dir=join(folder(),'solutions-copy');execFileSync('git',['clone','-q','--depth','1','file://'+far.dir,dir],{env:ENV,stdio:'pipe'});
  const r=repo(dir),x=await learner(r);await x.read();const n=x.records();far.commit(D21,'forced',21,'--amend');
  r.run('fetch','-q','--depth','1','origin','+main:refs/remotes/origin/main');r.run('reset','-q','--hard','origin/main');
  assert.equal((await x.read()).status,'history_rewritten');assert.equal(x.records(),n);
});
test('a line put right in a later commit gives no notice, a deleted file neither',async()=>{
  const wrong=log(22,[1040,'1','오십분']),r=repo();r.commit({'README.md':'b'},'base',19);r.commit(wrong,'day 22',22);const flagged=await learner(r);
  assert.match(Object.values((await flagged.read()).flags).flat()[0],/daily_invalid_minutes/);
  r.commit(log(22,[1040,'1','50m']),'time put right',22);const x=await learner(r);assert.deepEqual((await x.read()).flags,{});
  r.commit(wrong,'wrong again',22);r.run('rm','-q','baekjoon/26-12-22.md');r.run('commit','-q','-m','file deleted');const y=await learner(r);assert.deepEqual((await y.read()).flags,{});
});
