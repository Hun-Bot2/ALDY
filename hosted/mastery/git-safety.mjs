// A repository folder can carry its own .git/config and hooks, and Git runs the programs they name. A clone never
// brings them, but a folder someone else prepared (a zip, a USB stick) does. So before Git works in a repository:
//   - hooks inside the repository are not run; a core.hooksPath from the user's own global configuration is kept;
//   - a repository whose own configuration names a program, or weakens the connection to GitHub, is refused.
import {execFileSync} from 'node:child_process';

const NO_HOOKS=process.platform==='win32'?'NUL':'/dev/null';
const OFF=/^(false|no|off|0|)$/i,SWITCH=/^(true|yes|on|1|false|no|off|0|)$/i;
const LFS=/^git-lfs (clean|smudge|filter-process)( --skip)?( --)?( %f)?$/;
const always=()=>true;
const RULES=[
  [/^core\.fsmonitor$/,value=>!SWITCH.test(value)],
  [/^core\.(sshcommand|gitproxy|askpass|alternaterefscommand)$/,always],
  [/^credential\.(.*\.)?helper$/,value=>/^!|[\\/]/.test(value)],
  [/^filter\..*\.(clean|smudge|process)$/,value=>!LFS.test(value)],
  [/^diff\.(external|.*\.(command|textconv))$/,always],
  [/^merge\..*\.driver$/,always],
  [/^gpg\.(.*\.)?(program|defaultkeycommand)$/,always],
  [/^remote\..*\.(uploadpack|receivepack|vcs|proxy)$/,always],
  [/^submodule\..*\.update$/,value=>value.startsWith('!')],
  [/^protocol\./,always],
  [/^http\.(.*\.)?(proxy|sslcainfo|sslcapath|curloptresolve)$/,always],
  [/^http\.(.*\.)?sslverify$/,value=>OFF.test(value)],
];

/** Reads `git config --show-scope --includes --list -z`: the user's own hooks folder, and what the repository may not set. */
export function readGitConfig(text){
  const parts=String(text).split('\0'),refused=[];let hooksPath=null;
  for(let i=0;i+1<parts.length;i+=2){
    const scope=parts[i],entry=parts[i+1],end=entry.indexOf('\n');
    // A key without a value means true.
    const key=(end<0?entry:entry.slice(0,end)).toLowerCase(),value=end<0?'true':entry.slice(end+1);
    if(scope==='local'||scope==='worktree'){
      if(RULES.some(([name,unsafe])=>name.test(key)&&unsafe(value)))refused.push(key);
    }else if(key==='core.hookspath')hooksPath=value;
  }
  return {hooksPath,refused};
}

export function gitGuard(hooksPath){
  return ['-c','core.hooksPath='+(hooksPath||NO_HOOKS),'-c','core.fsmonitor=false','-c','log.showSignature=false',
    '-c','diff.ignoreSubmodules=all','-c','fetch.recurseSubmodules=false','-c','push.recurseSubmodules=no'];
}

/** The options every Git command in this repository starts with. Throws when its own configuration is refused. */
export function guardRepository(repo,{run=execFileSync}={}){
  const text=run('git',['-C',repo,'config','--show-scope','--includes','--list','-z'],
    {encoding:'utf8',timeout:10000,maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe']});
  const {hooksPath,refused}=readGitConfig(text);
  if(refused.length)throw Object.assign(
    new Error(`이 저장소의 Git 설정(${[...new Set(refused)].slice(0,3).join(', ')})이 다른 프로그램을 실행하거나 연결을 바꿀 수 있어 멈췄어요. `+
      '직접 만든 설정이 아니라면 GitHub에서 저장소를 새로 받아 주세요.'),{code:'GIT_CONFIG_REFUSED'});
  return gitGuard(hooksPath);
}
