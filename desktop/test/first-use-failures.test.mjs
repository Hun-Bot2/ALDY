// Failures a new user can meet, reproduced 2026-12-16: a crash that leaves the repository lock, Git without an identity,
// a wrong solved.ac key, and choices lost because the window's origin changed on every start.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,rmSync,utimesSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {APP_PORTS,listenStable} from '../dev.mjs';
import {commitFiles,createRepository,knownGitFailure,withRepositoryLock} from '../backend/repositories.mjs';
import {SOLVEDAC_ERRORS,createSolvedAcFetch} from '../../hosted/solvedac-boj.mjs';

const temporary=(t,name)=>{const dir=mkdtempSync(join(tmpdir(),name));t.after(()=>rmSync(dir,{recursive:true,force:true}));return dir;};

test('a lock left by a crash is taken over; a running one is respected',async t=>{
  const repo=createRepository(join(temporary(t,'aldy-lock-'),'sol')).path,lock=join(repo,'.git/aldy.lock');
  mkdirSync(lock);writeFileSync(join(lock,'pid'),'999999999');
  assert.equal(await withRepositoryLock(repo,()=>'done'),'done');assert.equal(existsSync(lock),false);
  // A lock from before 0.1.4 names no process: only its age tells.
  mkdirSync(lock);await assert.rejects(withRepositoryLock(repo,()=>1),/다른 작업이 진행 중/);
  const old=new Date(Date.now()-10*60*1000);utimesSync(lock,old,old);
  assert.equal(await withRepositoryLock(repo,()=>'done'),'done');
  await withRepositoryLock(repo,()=>assert.rejects(withRepositoryLock(repo,()=>1),/다른 작업이 진행 중/));
});

test('a failed commit stages nothing, so the retry works',t=>{
  const repo=createRepository(join(temporary(t,'aldy-retry-'),'sol')).path,git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8'});
  git('config','user.name','T');git('config','user.email','t@example.test');
  writeFileSync(join(repo,'a.md'),'a');writeFileSync(join(repo,'b.md'),'b');
  const hook=join(repo,'.git/hooks/pre-commit');mkdirSync(join(repo,'.git/hooks'),{recursive:true});
  writeFileSync(hook,'#!/bin/sh\nexit 1\n',{mode:0o755});
  assert.throws(()=>commitFiles(repo,['a.md','b.md'],'x'));assert.equal(git('diff','--cached','--name-only'),'');
  rmSync(hook);assert.ok(commitFiles(repo,['a.md'],'x').commit);
});

test('Git failures a user can fix say how',()=>{
  assert.match(knownGitFailure('*** Please tell me who you are.'),/이름과 이메일/);
  assert.match(knownGitFailure('xcode-select: note: No developer tools were found'),/설치되어 있지 않아요/);
  assert.match(knownGitFailure('nothing to commit, working tree clean'),/이미 같은 내용/);
  assert.equal(knownGitFailure('fatal: something else'),null);
});

test('solved.ac: a wrong key, the limit and no connection are told apart',async()=>{
  const get=fetcher=>createSolvedAcFetch({env:{SOLVED_AC_CLIENT_ID:'a',SOLVED_AC_CLIENT_SECRET:'b'},fetcher,sleep:async()=>{}})('/problems');
  await assert.rejects(get(async()=>new Response('{}',{status:401})),{message:SOLVEDAC_ERRORS.key});
  await assert.rejects(get(async()=>new Response('{}',{status:429})),{message:SOLVEDAC_ERRORS.limit});
  await assert.rejects(get(async()=>{throw new TypeError('fetch failed');}),{message:SOLVEDAC_ERRORS.offline});
});

test('the app takes the first free port of its list, the same one on every start',async t=>{
  // Ports the system just gave out, not APP_PORTS: a running ALDY or another test file may hold those.
  const servers=[],open=async ports=>{const s=createServer();servers.push(s);await listenStable(s,ports);return s;},close=s=>new Promise(done=>s.close(done));
  t.after(()=>Promise.all(servers.filter(s=>s.listening).map(close)));
  const a=await open([0]),b=await open([0]),ports=[a.address().port,b.address().port];await close(b);
  const second=await open([...ports,0]);assert.equal(second.address().port,ports[1],'moves past a busy port');
  await close(second);await close(a);
  for(let i=0;i<2;i++){const s=await open([...ports,0]);assert.equal(s.address().port,ports[0]);await close(s);}
  assert.ok(APP_PORTS.length>=2&&APP_PORTS.every(p=>p>1024&&p<49152),'fixed ports stay outside the ephemeral range');
});
