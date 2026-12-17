import test from 'node:test';
import assert from 'node:assert/strict';
import {startLocal} from '../local.mjs';
import {catalogFromData} from '../mastery/catalog.mjs';

const token='0123456789abcdef0123456789abcdef',origin='tauri://localhost';
const catalog=catalogFromData({problems:[1,2,3,4].map(n=>({key:`codeforces:${n}A`,platform:'codeforces',title:`Authored ${n}`,
  url:`https://codeforces.com/problemset/problem/${n}/A`,difficulty_kind:'cf_rating',difficulty_value:1200,tags:['greedy'],concepts:[{id:'greedy',status:'ai_reviewed'}]}))});

test('a pick stays for the day: resetting the backlog or changing minutes does not use up another problem',async()=>{
  const service=await startLocal({port:0,database:':memory:',curriculum:{schema_version:1,curriculum_version:'test',problems:[],relationships:[]},
    apiOnly:true,appToken:token,allowedOrigin:origin,autoGitSync:false,catalogProvider:()=>catalog,companyProvider:()=>({available:false})});
  const request=async(path,method='GET',body)=>(await fetch(service.url+path,{method,headers:{'X-App-Token':token,origin,'content-type':'application/json'},
    ...(body?{body:JSON.stringify(body)}:{})})).json();
  const plan=async()=>{const {plan:p}=await request('/api/journal');return {id:p.snapshot_id,pick:p.slots.find(s=>s.kind!=='review')?.problem_key};};
  try {
    const first=await plan();assert.ok(first.pick);
    await request('/api/preferences','PUT',{backlog_reset_on:'2026-12-09'});
    assert.deepEqual(await plan(),first,'the reset is for the screen only: the saved plan is the same one');
    await request('/api/preferences','PUT',{weekday_minutes:90});
    const again=await plan();assert.notEqual(again.id,first.id);assert.equal(again.pick,first.pick,'another plan, the same pick');
    await request('/api/journal/attempt','POST',{event_id:'e1',problem_key:first.pick,outcome:'failed',hints:true});
    assert.notEqual((await plan()).pick,first.pick,'tried today: the next one comes');
  } finally {await service.close();}
});
