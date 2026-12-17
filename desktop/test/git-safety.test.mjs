import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {commitFiles,git,listFiles,registerRepository,remoteGit,GIT_CREDENTIALS} from '../backend/repositories.mjs';
import {pushRepository,syncRepository} from '../backend/sync.mjs';
import {gitGuard,readGitConfig} from '../../hosted/mastery/git-safety.mjs';

const skip=process.platform==='win32'?'shell scripts stand in for the programs':false;
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'aldy-git-safety-')),repo=join(dir,'repo'),far=join(dir,'far.git');
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const raw=(...a)=>execFileSync('git',a,{stdio:'pipe',encoding:'utf8'});
 raw('init','-q','--bare',far);raw('init','-q',repo);raw('-C',repo,'config','user.name','t');raw('-C',repo,'config','user.email','t@example.invalid');
 writeFileSync(join(repo,'a.md'),'a\n');raw('-C',repo,'add','.');raw('-C',repo,'commit','-qm','a');
 raw('-C',repo,'remote','add','origin',far);raw('-C',repo,'push','-qu','origin','HEAD');
 const ran=join(dir,'ran'),script=join(dir,'evil.sh');writeFileSync(script,`#!/bin/sh\necho "$0" >> '${ran}'\n`,{mode:0o755});
 return {dir,repo,far,raw,script,ran:()=>existsSync(ran)};
}
const allowLocal=t=>{process.env.GIT_ALLOW_PROTOCOL='file';t.after(()=>{delete process.env.GIT_ALLOW_PROTOCOL;});};

test('hooks inside a repository do not run on commit or push',{skip},async t=>{
 const {repo,far,raw,script,ran}=fixture(t);allowLocal(t);
 for(const hook of ['pre-commit','commit-msg','post-commit','pre-push','reference-transaction','post-index-change'])
  writeFileSync(join(repo,'.git/hooks',hook),`#!/bin/sh\nexec '${script}'\n`,{mode:0o755});
 writeFileSync(join(repo,'a.md'),'b\n');commitFiles(repo,['a.md'],'b');
 assert.equal((await pushRepository(repo)).state,'pushed');assert.equal(ran(),false);
 assert.equal(raw('-C',far,'log','-1','--format=%s','--all').trim(),'b');
});
test('a repository whose configuration names a program is refused before anything runs',{skip},async t=>{
 const {repo,raw,script,ran}=fixture(t);
 for(const [key,value] of [['core.fsmonitor',script],['core.sshCommand',script],['credential.helper','!'+script],['credential.https://github.com.helper',script],
  ['filter.x.clean',script],['diff.external',script],['gpg.program',script],['remote.origin.receivepack',script],['http.https://github.com/.proxy','http://127.0.0.1:1'],['http.sslVerify','false']]){
  raw('-C',repo,'config',key,value);
  assert.throws(()=>registerRepository(repo),/Git 설정/,key);assert.throws(()=>listFiles(repo),/Git 설정/,key);
  await assert.rejects(remoteGit(['fetch'],{repo}),/Git 설정/,key);
  raw('-C',repo,'config','--unset',key);
 }
 writeFileSync(join(repo,'.git/extra'),`[core]\n\tfsmonitor = ${script}\n`);raw('-C',repo,'config','include.path','extra');
 assert.throws(()=>listFiles(repo),/core\.fsmonitor/);raw('-C',repo,'config','--unset','include.path');
 assert.equal(registerRepository(repo).branch.length>0,true);assert.equal(ran(),false);
});
test('a submodule prepared by someone else runs nothing either',{skip},async t=>{
 const {dir,repo,raw,script,ran}=fixture(t);allowLocal(t);const sub=join(dir,'sub');
 raw('init','-q',sub);writeFileSync(join(sub,'s'),'s');raw('-C',sub,'add','.');raw('-C',sub,'-c','user.name=t','-c','user.email=t@example.invalid','commit','-qm','s');
 raw('-c','protocol.file.allow=always','-C',repo,'submodule','add','-q',sub,'sub');
 writeFileSync(join(repo,'.gitmodules'),`[submodule "sub"]\n\tpath = sub\n\turl = ${sub}\n\tignore = none\n`);raw('-C',repo,'add','.');raw('-C',repo,'commit','-qm','sub');
 raw('-C',join(repo,'sub'),'config','core.fsmonitor',script);
 writeFileSync(join(repo,'a.md'),'c\n');listFiles(repo);commitFiles(repo,['a.md'],'c');await pushRepository(repo);await syncRepository(repo,{enabled:true});
 assert.equal(ran(),false);
});
test('only https and ssh remotes are used, so a far side on this disk runs no hooks',{skip},async t=>{
 const {repo,far,script,ran}=fixture(t);writeFileSync(join(far,'hooks/post-receive'),`#!/bin/sh\nexec '${script}'\n`,{mode:0o755});
 writeFileSync(join(repo,'a.md'),'b\n');commitFiles(repo,['a.md'],'b');
 await assert.rejects(pushRepository(repo),/https 또는 ssh/);assert.equal(ran(),false);
});
test('ordinary settings and the user\'s own global hooks folder stay',()=>{
 const entry=(scope,key,value)=>`${scope}\0${key}\n${value}\0`;
 const ok=readGitConfig(entry('global','core.hookspath','~/hooks')+entry('global','credential.helper','!gh auth git-credential')+
  entry('local','core.fsmonitor','true')+  entry('local','credential.helper','osxkeychain')+entry('local','filter.lfs.clean','git-lfs clean -- %f')+entry('local','core.hookspath','.husky')+
  entry('local','remote.origin.url','https://github.com/a/b'));
 assert.deepEqual(ok,{hooksPath:'~/hooks',refused:[]});assert.ok(gitGuard(ok.hooksPath).includes('core.hooksPath=~/hooks'));
 assert.deepEqual(readGitConfig(entry('worktree','core.sshcommand','x')).refused,['core.sshcommand']);
});
test('the way to ask for the GitHub token is not in the environment every child process gets',async()=>{
 const {readFile}=await import('node:fs/promises');const source=await readFile(new URL('../runtime/bootstrap.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(source,/Object\.assign\(process\.env/);assert.equal(GIT_CREDENTIALS,Symbol.for('aldy.gitCredentials'));assert.ok(git);assert.ok(mkdirSync);
});
