// Release smoke: start the desktop backend the way the packaged app does (DESKTOP_PACKAGED=1, fresh app data) on the
// datasets that go into the installer, then check what a new user sees first. Run after package-stage, before the
// Tauri bundle. Usage: node desktop/release-smoke.mjs <datasets dir> [--max-ms 3000]
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {CATALOG_NAME,COMPANY_NAME,newestFirst} from '../hosted/mastery/catalog-names.mjs';

const args=process.argv.slice(2);
const datasets=resolve(args[0]??'desktop/stage/datasets');
const flag=args.indexOf('--max-ms');
const maxMs=flag>=0?Number(args[flag+1]):3000;
if(!(maxMs>0))throw Error('--max-ms needs a positive number');
const names=await readdir(datasets);
const catalog=names.filter(n=>CATALOG_NAME.test(n)).sort(newestFirst)[0];
const company=names.filter(n=>COMPANY_NAME.test(n)).sort(newestFirst)[0];
if(!catalog)throw Error(`no catalog in ${datasets}`);

process.env.DESKTOP_PACKAGED='1';
const {startDesktop}=await import('./dev.mjs');
const appData=await mkdtemp(join(tmpdir(),'aldy-release-smoke-'));
const checks=[];
const check=(ok,label,detail='')=>{checks.push({ok,label,detail});if(!ok)process.exitCode=1;};
const desktop=await startDesktop({appData,catalogRoot:datasets});
try{
  const first=await fetch(desktop.launchUrl,{redirect:'manual'});
  const cookie=(first.headers.getSetCookie?.()??[]).map(c=>c.split(';')[0]).join('; ');
  const get=async path=>{
    const start=performance.now();
    const response=await fetch(desktop.url+path,{headers:{cookie,'x-desktop-token':desktop.token}});
    const body=await response.json();
    return {status:response.status,body,ms:Math.round(performance.now()-start)};
  };
  const info=await get('/api/local/catalog-info');
  check(info.status===200&&info.body.available,'catalog attached',JSON.stringify(info.body.version));
  check(info.body.version===catalog,'newest catalog selected',`${info.body.version} (expected ${catalog})`);
  for(const platform of ['codeforces','atcoder','leetcode']){
    const count=info.body.by_platform?.[platform]??info.body.counts?.[platform]??0;
    check(count>0,`${platform} problems present`,String(count));
  }
  if(company){
    const lists=await get('/api/company');
    check(lists.status===200&&lists.body.available&&lists.body.version===company,'company lists attached',String(lists.body.version));
  }
  for(const path of ['/api/state','/api/journal']){
    const r=await get(path);
    check(r.status===200,`${path} responds`,String(r.status));
    check(r.ms<=maxMs,`${path} within ${maxMs} ms`,`${r.ms} ms`);
  }
}finally{
  await desktop.close();
  await rm(appData,{recursive:true,force:true});
}
for(const c of checks)console.log(`${c.ok?'ok  ':'FAIL'} ${c.label}${c.detail?` — ${c.detail}`:''}`);
