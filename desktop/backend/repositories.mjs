import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync, rmSync, statSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {safePath,atomicWrite} from './paths.mjs';
const GIT_MISSING='Git이 설치되어 있지 않아요. Git을 설치한 뒤 앱을 다시 열어 주세요.';
/** Failures a new user can fix, in words that say how; null for the rest. */
export function knownGitFailure(output){
  if(/xcode-select|no developer tools|xcrun: error/i.test(output))return GIT_MISSING;
  if(/tell me who you are|empty ident name|unable to auto-detect email|user\.useConfigOnly/i.test(output))
    return 'Git에 이름과 이메일이 없어 커밋하지 못했어요. 터미널에서 git config --global user.name 과 user.email 을 설정해 주세요.';
  if(/nothing to commit|nothing added to commit|no changes added/i.test(output))return '이미 같은 내용이 커밋되어 있어요.';
  return null;
}
export function git(repo,args) {try{return execFileSync('git',['-C',repo,...args],{encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe'],env:{...process.env,GIT_TERMINAL_PROMPT:'0'}}).trim();}catch(error){if(error.code==='ENOENT')throw new Error(GIT_MISSING);const stderr=String(error.stderr??'');const known=knownGitFailure(stderr+String(error.stdout??''));if(known)throw new Error(known);const reason=/authentication|credentials|could not read Username|permission denied/i.test(stderr)?'authentication failed; configure system Git credentials':/rejected|non-fast-forward/i.test(stderr)?'remote rejected the operation':/index.lock|unable to create.*lock/i.test(stderr)?'Git index is locked':error.code==='ETIMEDOUT'?'operation timed out':'operation failed';throw new Error(`Git ${args[0]}: ${reason}`);}}
export function registerRepository(path) { const root=realpathSync(path); if(realpathSync(git(root,['rev-parse','--show-toplevel']))!==root) throw new Error('select repository root'); return {path:root, branch:git(root,['branch','--show-current'])}; }
export function createRepository(path,{remote=null}={}) {if(remote!==null&&!/^https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+(?:\.git)?$/.test(remote)) throw new Error('expected GitHub HTTPS repository URL'); mkdirSync(path,{recursive:false}); git(path,['init','-q']); if(remote) git(path,['remote','add','origin',remote]); for(const d of ['leetcode','codeforces','atcoder','baekjoon','templates']) mkdirSync(join(path,d)); writeFileSync(join(path,'templates/daily.md'),'# YYYY-MM-DD\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n'); return registerRepository(path);}
export function cloneRepository(url,path) {if(!/^https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+(?:\.git)?$/.test(url)) throw new Error('expected GitHub HTTPS repository URL'); if(existsSync(path)) throw new Error('clone destination exists'); execFileSync('git',['clone','--',url,path],{timeout:120000,env:{...process.env,GIT_TERMINAL_PROMPT:'0'}}); return registerRepository(path);}
export function openProblem(repo,{platform,id,language='python',url}) { if(!['leetcode','codeforces','atcoder','baekjoon'].includes(platform)|| !/^[a-zA-Z0-9_-]+$/.test(id)||!['python','cpp'].includes(language)) throw new Error('invalid problem identity'); const parsed=new URL(url); const hosts={leetcode:'leetcode.com',codeforces:'codeforces.com',atcoder:'atcoder.jp',baekjoon:'www.acmicpc.net'}; if(parsed.protocol!=='https:'||parsed.hostname!==hosts[platform]||parsed.username||parsed.password) throw new Error('invalid problem link'); const relative=`${platform}/${id}/solution.${language==='python'?'py':'cpp'}`, path=safePath(repo,relative); mkdirSync(dirname(path),{recursive:true}); const content=language==='python'?`# ${url}\n\ndef solve():\n    pass\n\nif __name__ == '__main__':\n    solve()\n`:`// ${url}\n#include <iostream>\nint main() {\n    std::ios::sync_with_stdio(false);\n    std::cin.tie(nullptr);\n    return 0;\n}\n`; try{writeFileSync(path,content,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;} return {relative,content:readFileSync(path,'utf8')}; }
export function readFile(repo,path){return readFileSync(safePath(repo,path,{allowMissing:false}),'utf8');}
export function saveFile(repo,path,content){const target=safePath(repo,path);atomicWrite(target,content);}
export function assertWritableGit(repo){ if(existsSync(join(git(repo,['rev-parse','--absolute-git-dir']),'index.lock'))) throw new Error('Git index is locked'); if(!git(repo,['branch','--show-current']))throw new Error('detached HEAD'); if(git(repo,['ls-files','-u']))throw new Error('resolve Git conflicts first'); }
export function previewCommit(repo,paths){assertWritableGit(repo); if(!Array.isArray(paths)||!paths.length||paths.length>100)throw new Error('select 1 to 100 paths');for(const p of paths)safePath(repo,p);const trackedPaths=new Set(git(repo,['ls-files','-z']).split('\0'));const untracked=paths.filter(p=>!trackedPaths.has(p)).map(p=>{const target=safePath(repo,p,{allowMissing:false});if(statSync(target).size>1024*1024)throw new Error('file too large for commit preview');const content=readFileSync(target,'utf8');return {path:p,content};});let hasHead=true;try{git(repo,['rev-parse','--verify','--quiet','HEAD']);}catch{hasHead=false;}return {tracked:git(repo,['diff',...(hasHead?['HEAD']:[]),'--',...paths]),untracked,paths};}
export function commitFiles(repo,paths,message){assertWritableGit(repo);if(!Array.isArray(paths)||!paths.length||!message?.trim())throw new Error('paths and commit message required');for(const p of paths)safePath(repo,p); const staged=git(repo,['diff','--cached','--name-only','-z']).split('\0').filter(Boolean); if(staged.some(p=>!paths.includes(p))) throw new Error('unrelated staged changes must be committed separately'); 
  git(repo,['add','--',...paths]);
  try{git(repo,['commit','-m',message,'--',...paths]);}
  catch(error){
    // Leave the index as it was, so a retry is not blocked by files this attempt staged.
    const added=paths.filter(p=>!staged.includes(p));
    if(added.length)try{git(repo,['reset','-q','--',...added]);}catch{}
    throw error;
  }
  return {commit:git(repo,['rev-parse','HEAD'])};}
export function listFiles(repo){return git(repo,['ls-files','-z','--cached','--others','--exclude-standard']).split('\0').filter(Boolean).filter(p=>{try{safePath(repo,p,{allowMissing:false});return true;}catch{return false;}});}
// Shell bridges must wrap every repository mutation in this lock. Git's own index lock remains separate.
export async function withRepositoryLock(repo,operation){
  const lock=join(git(repo,['rev-parse','--absolute-git-dir']),'aldy.lock');
  try{mkdirSync(lock);}
  catch(e){
    if(e.code!=='EEXIST')throw e;
    if(!staleLock(lock))throw new Error('저장소에서 다른 작업이 진행 중이에요. 잠시 후 다시 해 주세요.');
    rmSync(lock,{recursive:true,force:true});mkdirSync(lock);
  }
  try{writeFileSync(join(lock,'pid'),String(process.pid));return await operation();}
  finally{rmSync(lock,{recursive:true,force:true});}
}
// A crash leaves the lock behind. It is stale when the process that took it is gone, or when it names no process
// (written before 0.1.4) and is older than any Git command may run.
const UNOWNED_LOCK_MS=3*60*1000;
function staleLock(lock){
  let pid=NaN;try{pid=Number(readFileSync(join(lock,'pid'),'utf8'));}catch{}
  if(Number.isInteger(pid)&&pid>0){
    if(pid===process.pid)return false;
    try{process.kill(pid,0);return false;}catch(error){return error.code==='ESRCH';}
  }
  try{return Date.now()-statSync(lock).mtimeMs>UNOWNED_LOCK_MS;}catch{return true;}
}
