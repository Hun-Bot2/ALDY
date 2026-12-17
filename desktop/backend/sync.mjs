import {git,remoteGit,assertWritableGit} from './repositories.mjs';
export async function syncRepository(repo,{enabled=false}={}){if(!enabled)return {state:'disabled'};assertWritableGit(repo);if(git(repo,['status','--ignore-submodules=all','--porcelain']))throw new Error('커밋하지 않은 변경이 있어 가져오지 않았어요. 먼저 커밋해 주세요.');const branch=git(repo,['branch','--show-current']),upstream=git(repo,['rev-parse','--abbrev-ref','--symbolic-full-name','@{upstream}']);const remote=git(repo,['config',`branch.${branch}.remote`]);const previous=git(repo,['rev-parse',upstream]);await remoteGit(['fetch','--',remote],{repo});const current=git(repo,['rev-parse',upstream]);if(git(repo,['merge-base',previous,current])!==previous)return {state:'remote_history_rewritten'};const local=git(repo,['rev-parse','HEAD']),remoteHead=git(repo,['rev-parse',upstream]);if(local===remoteHead)return {state:'up_to_date'};const base=git(repo,['merge-base','HEAD',upstream]);if(base===local){git(repo,['merge','--ff-only',upstream]);return {state:'fast_forwarded',commit:git(repo,['rev-parse','HEAD'])};}if(base===remoteHead)return {state:'ahead',manual_push_required:true};return {state:'diverged',local,remote:remoteHead};}
const changedFiles=repo=>git(repo,['status','--ignore-submodules=all','--porcelain','-uall']).split('\n').filter(Boolean).length;
/** Push sends commits only, so changed files do not stop it; `uncommitted` lets the app say they stayed behind. */
export async function pushRepository(repo){
 assertWritableGit(repo);const uncommitted=changedFiles(repo);
 try{git(repo,['rev-parse','--verify','--quiet','HEAD']);}catch{return {state:'no_commits',uncommitted};}
 // A repository started in the app has a remote but no upstream yet: the first push sets it.
 const branch=git(repo,['branch','--show-current']),tracked=git(repo,['for-each-ref','--format=%(upstream)',`refs/heads/${branch}`]);
 let ahead=null;if(tracked)try{ahead=Number(git(repo,['rev-list','--count',`${tracked}..HEAD`]));}catch{}
 await remoteGit(tracked?['push']:['push','-u','origin',branch],{repo});
 return {state:ahead===0?'up_to_date':'pushed',uncommitted};
}

// Caller persists opt-in settings; this service owns no credentials or learner data.
export function createRemoteSync({loadRepositories,sync=syncRepository,intervalMs=15*60*1000,now=()=>new Date(),setIntervalFn=setInterval,clearIntervalFn=clearInterval}={}) {
 if(typeof loadRepositories!=='function'||!Number.isInteger(intervalMs)||intervalMs<1000)throw new Error('invalid remote sync configuration');
 let timer=null,running=false;const states=new Map();
 async function tick(){if(running)return;running=true;try{for(const repo of await loadRepositories()){if(!repo.sync_enabled){states.set(repo.id,{state:'disabled'});continue;}try{const result=await sync(repo.path,{enabled:true});states.set(repo.id,{...result,last_sync_at:now().toISOString(),error:null});}catch(error){states.set(repo.id,{state:'error',last_sync_at:now().toISOString(),error:error.message});}}}finally{running=false;}return Object.fromEntries(states);}
 return {tick,status:()=>({running,repositories:Object.fromEntries(states)}),start(){if(timer)return;timer=setIntervalFn(()=>{void tick().catch(()=>{});},intervalMs);timer?.unref?.();void tick().catch(()=>{});},stop(){if(timer)clearIntervalFn(timer);timer=null;}};
}
