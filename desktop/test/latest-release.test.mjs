// docs/product.md R41: every installed app can check for a new version, by itself only when the learner
// turned that on, and says so once per version.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startDesktop} from '../dev.mjs';
import {checkLatestRelease,LATEST_RELEASE} from '../backend/latest-release.mjs';

const reply=(tag,status=200)=>{
 const calls=[],fetcher=async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({tag_name:tag}),{status});};
 return {calls,fetcher};
};
const now=Date.parse('2026-12-17T00:00:00Z'),hour=3600000;

test('an older app hears about the new version once, and keeps the status afterwards',async()=>{
 const {calls,fetcher}=reply('v0.1.4');
 const first=await checkLatestRelease({currentVersion:'0.1.3',automatic:true,fetcher,now});
 assert.deepEqual(first.result,{status:'update_available',version:'0.1.4',current:'0.1.3',announce:true});
 const later=await checkLatestRelease({saved:first.saved,currentVersion:'0.1.3',automatic:true,fetcher,now:now+hour});
 assert.equal(later.result.status,'update_available');assert.equal(later.result.announce,false);
 assert.equal(calls.length,1,'one request a day at start');
 assert.equal(calls[0].url,LATEST_RELEASE);assert.deepEqual(Object.keys(calls[0].options.headers),['Accept'],'nothing about the learner is sent');
});

test('the button always asks again, and a day later the start check does too',async()=>{
 const {calls,fetcher}=reply('v0.1.5'),saved={checked_at:now,latest:'0.1.4',announced:'0.1.4'};
 const pressed=await checkLatestRelease({saved,currentVersion:'0.1.3',fetcher,now:now+hour});
 assert.equal(pressed.result.version,'0.1.5');assert.equal(pressed.result.announce,true,'a newer version is announced again');
 await checkLatestRelease({saved,currentVersion:'0.1.3',automatic:true,fetcher,now:now+25*hour});assert.equal(calls.length,2);
});

test('the same, a newer or an unreadable version offers no update',async()=>{
 for(const currentVersion of ['0.1.4','0.2.0']){
  const {result}=await checkLatestRelease({currentVersion,fetcher:reply('v0.1.4').fetcher,now});
  assert.equal(result.status,'current');assert.equal(result.announce,false);
 }
 await assert.rejects(checkLatestRelease({currentVersion:'0.1.3',fetcher:reply('latest').fetcher,now}),/확인하지 못했습니다/);
 await assert.rejects(checkLatestRelease({currentVersion:'0.1.3',fetcher:reply('v0.1.4',403).fetcher,now}),/확인하지 못했습니다/);
});

test('the button does not wait for a setting that installed apps never have',async()=>{
 const tools=await readFile(new URL('../ui/tools.mjs',import.meta.url),'utf8'),backend=await readFile(new URL('../dev.mjs',import.meta.url),'utf8');
 assert.ok(!/\$\('update-check'\)\.disabled\s*=\s*!/.test(tools));assert.ok(!backend.includes('DESKTOP_UPDATE_'));
});

test('the app does not contact GitHub at start until the learner turns the check on',async t=>{
 const appData=await mkdtemp(join(tmpdir(),'update-check-')),real=globalThis.fetch;let asked=0;
 globalThis.fetch=(url,options)=>{if(url===LATEST_RELEASE){asked++;return Promise.resolve(new Response('{"tag_name":"v9.0.0"}'));}return real(url,options);};
 const desktop=await startDesktop({appData,catalogRoot:join(appData,'none'),engineConnection:{url:'http://127.0.0.1:1',token:'x'.repeat(32)}});
 t.after(async()=>{globalThis.fetch=real;await desktop.close();await rm(appData,{recursive:true,force:true});});
 const token=desktop.token;
 const headers={Origin:desktop.url,'X-Desktop-Token':token,'Content-Type':'application/json'};
 const command=async input=>(await real(desktop.url+'/desktop/api/command',{method:'POST',headers,body:JSON.stringify(input)})).json();
 assert.equal((await command({command:'update-check',automatic:true})).status,'skipped');assert.equal(asked,0);
 assert.equal((await command({command:'update-check'})).version,'9.0.0');assert.equal(asked,1,'the button works with the setting off');
 await command({command:'update-automatic',enabled:true});
 assert.equal((await command({command:'update-check',automatic:true})).status,'update_available');assert.equal(asked,1,'and the start check reuses the answer of that day');
});
