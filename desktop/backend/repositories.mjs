import {execFile,execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync, rmSync, statSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {safePath,atomicWrite} from './paths.mjs';
import {guardRepository} from '../../hosted/mastery/git-safety.mjs';
const GIT_MISSING='Git이 설치되어 있지 않아요. Git을 설치한 뒤 앱을 다시 열어 주세요.';
const GIT_BUSY='다른 Git 작업이 진행 중이에요. 잠시 후 다시 해 주세요.';
/** Failures a new user can fix, in words that say how; null for the rest. */
export function knownGitFailure(output){
  if(/xcode-select|no developer tools|xcrun: error/i.test(output))return GIT_MISSING;
  if(/tell me who you are|empty ident name|unable to auto-detect email|user\.useConfigOnly/i.test(output))
    return 'Git에 이름과 이메일이 없어 커밋하지 못했어요. 터미널에서 git config --global user.name 과 user.email 을 설정해 주세요.';
  if(/nothing to commit|nothing added to commit|no changes added/i.test(output))return '이미 같은 내용이 커밋되어 있어요.';
  if(/repository not found|requested URL returned error: 403|permission to \S+ denied/i.test(output))
    return 'GitHub에 이 저장소가 없거나 쓸 권한이 없어요. 저장소를 만들었는지, 위쪽 GitHub 메뉴에서 이 저장소를 골랐는지 확인해 주세요.';
  if(/authentication|credentials|could not read Username|permission denied/i.test(output))
    return 'GitHub 인증에 실패했어요. 위쪽 GitHub 메뉴에서 로그인한 뒤 다시 해 주세요.';
  if(/transport '[\w-]+' not allowed/i.test(output))return 'https 또는 ssh 주소로 연결된 저장소만 가져오고 올릴 수 있어요.';
  if(/non-fast-forward|fetch first|\[rejected\]/i.test(output))
    return 'GitHub에 이 컴퓨터로 받지 않은 커밋이 있어요. ‘가져오기’를 먼저 눌러 주세요.';
  if(/no upstream/i.test(output))return 'GitHub에 아직 올린 적이 없어요. Push를 먼저 눌러 주세요.';
  if(/index\.lock|unable to create.*lock/i.test(output))return GIT_BUSY;
  if(/not a git repository/i.test(output))return 'Git 저장소가 아닌 폴더예요. 저장소 폴더를 고르거나 ‘새로 시작’으로 만들어 주세요.';
  if(/could not resolve host|failed to connect|network is unreachable/i.test(output))return '인터넷에 연결되지 않아 GitHub에 닿지 못했어요.';
  return null;
}
const GIT_FAILED='Git 작업에 실패했어요. 터미널에서 같은 작업을 실행하면 이유를 볼 수 있어요.';
const GIT_ENV={GIT_TERMINAL_PROMPT:'0',LANGUAGE:'en',LC_MESSAGES:'C'};
// No local folder or helper program as a remote: the far side's hooks would run here.
const gitOptions=(timeout,env=process.env)=>({encoding:'utf8',timeout,maxBuffer:4*1024*1024,
  env:{...env,...GIT_ENV,GIT_ALLOW_PROTOCOL:env.GIT_ALLOW_PROTOCOL??'https:ssh'}});
/** Where the native shell leaves the way to ask for the app's GitHub token. Not in process.env: every child would get it. */
export const GIT_CREDENTIALS=Symbol.for('aldy.gitCredentials');
// Git's own text can hold an address with a credential, so only words written here reach the screen.
function gitFailure(error){
  if(error.code==='ENOENT')return new Error(GIT_MISSING);
  if(error.code==='ETIMEDOUT'||error.killed)return new Error('시간 안에 끝나지 않았어요. 인터넷 연결을 확인하고 다시 해 주세요.');
  if(error.code==='GIT_CONFIG_REFUSED')return error;
  return new Error(knownGitFailure(String(error.stderr??'')+String(error.stdout??''))??GIT_FAILED);
}
export function git(repo,args){
  try{return execFileSync('git',[...guardRepository(repo),'-C',repo,...args],{...gitOptions(30000),stdio:['ignore','pipe','pipe']}).trim();}
  catch(error){throw gitFailure(error);}
}
const runRemote=(args,timeout,env)=>new Promise((resolve,reject)=>{
  const child=execFile('git',args,gitOptions(timeout,env),(error,stdout,stderr)=>error?reject(Object.assign(error,{stdout,stderr})):resolve(stdout.trim()));
  child.stdin?.end();
});
const NO_ACCESS=/repository not found|returned error: 403|permission to \S+ denied/i;
const NO_SIGN_IN=/authentication|credentials|could not read (Username|Password)|askpass|permission denied/i;
/** Clone, fetch and push. They must not block this process: Git asks it for the app's GitHub token (askpass.mjs). */
export async function remoteGit(args,{timeout=60000,repo=null,env={...process.env,...globalThis[GIT_CREDENTIALS]}}={}){
  if(repo)try{args=[...guardRepository(repo),'-C',repo,...args];}catch(error){throw gitFailure(error);}
  const {GIT_ASKPASS,GIT_ASKPASS_REQUIRE,ALGORITHM_ASKPASS_PIPE,ALGORITHM_ASKPASS_SECRET,...computer}=env;
  let refused=null;
  if(ALGORITHM_ASKPASS_PIPE){
    // The app's sign-in first, without the computer's credential helpers: they would keep a token that ends in 8 hours.
    try{return await runRemote(['-c','credential.helper=',...args],timeout,env);}
    catch(error){const text=String(error.stderr);if(!NO_ACCESS.test(text)&&!NO_SIGN_IN.test(text))throw gitFailure(error);refused=error;}
  }
  // Signed out, or a repository not chosen for the app: the computer's own Git credentials.
  try{return await runRemote(args,timeout,computer);}
  catch(error){throw gitFailure(refused&&NO_ACCESS.test(String(refused.stderr))?refused:error);}
}
export function registerRepository(path) { const root=realpathSync(path); if(realpathSync(git(root,['rev-parse','--show-toplevel']))!==root) throw new Error('저장소 안의 폴더예요. 저장소의 맨 위 폴더를 골라 주세요.'); return {path:root, branch:git(root,['branch','--show-current'])}; }
export function createRepository(path,{remote=null}={}) {if(remote!==null&&!/^https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+(?:\.git)?$/.test(remote)) throw new Error('https://github.com/이름/저장소 형식의 주소를 넣어 주세요.'); mkdirSync(path,{recursive:false}); git(path,['init','-q']); if(remote) git(path,['remote','add','origin',remote]); for(const d of ['leetcode','codeforces','atcoder','baekjoon','templates']) mkdirSync(join(path,d)); writeFileSync(join(path,'templates/daily.md'),'# YYYY-MM-DD\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n'); return registerRepository(path);}
export async function cloneRepository(url,path) {if(!/^https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+(?:\.git)?$/.test(url)) throw new Error('https://github.com/이름/저장소 형식의 주소를 넣어 주세요.'); if(existsSync(path)) throw new Error('저장할 위치에 같은 이름의 폴더가 이미 있어요.'); await remoteGit(['clone','-q','--',url,path],{timeout:120000}); return registerRepository(path);}
export function openProblem(repo,{platform,id,language='python',url}) { if(!['leetcode','codeforces','atcoder','baekjoon'].includes(platform)|| !/^[a-zA-Z0-9_-]+$/.test(id)||!['python','cpp'].includes(language)) throw new Error('invalid problem identity'); const parsed=new URL(url); const hosts={leetcode:'leetcode.com',codeforces:'codeforces.com',atcoder:'atcoder.jp',baekjoon:'www.acmicpc.net'}; if(parsed.protocol!=='https:'||parsed.hostname!==hosts[platform]||parsed.username||parsed.password) throw new Error('invalid problem link'); const relative=`${platform}/${id}/solution.${language==='python'?'py':'cpp'}`, path=safePath(repo,relative); mkdirSync(dirname(path),{recursive:true}); const content=language==='python'?`# ${url}\n\ndef solve():\n    pass\n\nif __name__ == '__main__':\n    solve()\n`:`// ${url}\n#include <iostream>\nint main() {\n    std::ios::sync_with_stdio(false);\n    std::cin.tie(nullptr);\n    return 0;\n}\n`; try{writeFileSync(path,content,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;} return {relative,content:readFileSync(path,'utf8')}; }
export function readFile(repo,path){return readFileSync(safePath(repo,path,{allowMissing:false}),'utf8');}
export function saveFile(repo,path,content){const target=safePath(repo,path);atomicWrite(target,content);}
export function assertWritableGit(repo){ if(existsSync(join(git(repo,['rev-parse','--absolute-git-dir']),'index.lock'))) throw new Error(GIT_BUSY); if(!git(repo,['branch','--show-current']))throw new Error('지금 브랜치에 있지 않아요. 터미널에서 git switch로 브랜치를 골라 주세요.'); if(git(repo,['ls-files','-u']))throw new Error('Git 충돌을 먼저 해결해 주세요.'); }
export function previewCommit(repo,paths){assertWritableGit(repo); if(!Array.isArray(paths)||!paths.length||paths.length>100)throw new Error('미리 볼 파일을 1개에서 100개까지 골라 주세요.');for(const p of paths)safePath(repo,p);const trackedPaths=new Set(git(repo,['ls-files','-z']).split('\0'));const untracked=paths.filter(p=>!trackedPaths.has(p)).map(p=>{const target=safePath(repo,p,{allowMissing:false});if(statSync(target).size>1024*1024)throw new Error('file too large for commit preview');const content=readFileSync(target,'utf8');return {path:p,content};});let hasHead=true;try{git(repo,['rev-parse','--verify','--quiet','HEAD']);}catch{hasHead=false;}return {tracked:git(repo,['diff',...(hasHead?['HEAD']:[]),'--',...paths]),untracked,paths};}
export function commitFiles(repo,paths,message){assertWritableGit(repo);if(!Array.isArray(paths)||!paths.length||!message?.trim())throw new Error('커밋할 파일과 커밋 메시지를 넣어 주세요.');for(const p of paths)safePath(repo,p); const staged=git(repo,['diff','--cached','--name-only','-z']).split('\0').filter(Boolean); if(staged.some(p=>!paths.includes(p))) throw new Error('고르지 않은 파일이 이미 커밋 대기 중이에요. 그 파일도 함께 고르거나 먼저 커밋해 주세요.'); 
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
