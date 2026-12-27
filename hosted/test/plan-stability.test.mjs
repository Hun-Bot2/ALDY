import test from 'node:test';
import assert from 'node:assert/strict';
import {startLocal} from '../local.mjs';
import {catalogFromData} from '../mastery/catalog.mjs';
import {createJournalService} from '../mastery/journal.mjs';
import {appendLedger} from '../mastery/side-ledger.mjs';
import {putPreferences} from '../core/store.mjs';
import {normalizeProfile} from '../core/preferences.mjs';
import {BOJ_STEPS} from '../mastery/boj-lane.mjs';
import {workspaceEvents} from '../public/workspace-data.mjs';
import {createDatabase} from './helpers/d1.mjs';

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

// The learner of our studies does at least one problem a day and still falls behind: some picks stay undone, some reviews wait.
test('three weeks behind: 안 푼 새 문제 비우기 clears the list, and never the level, the picks, the pace or the reviews of any day',async t=>{
  const tags=[...new Set(BOJ_STEPS.steps.flatMap(step=>step.query_tags))];
  const boj={searches:{},problems:Object.fromEntries(Array.from({length:900},(_,i)=>
    [String(1000+i),{title:'B'+i,level:4+i%14,tags:[tags[i%tags.length]],solved_count:2000-i}]))};
  const dayOf=i=>new Date(Date.UTC(2026,11,1+i)).toISOString().slice(0,10);
  const profile=normalizeProfile({purpose:'coding_test',platform_scope:'baekjoon',solvedac_tier:'silver3',answered_at:'2026-12-01T00:00:00Z'});
  const live=async resets=>{
    const db=createDatabase();t.after(()=>db.close());const service=createJournalService({db,progressionVersion:'engine-4',catalogProvider:()=>catalog,bojCache:()=>boj}),out=[],carried=[];
    await putPreferences(db,'owner',{learner_profile:profile});
    for(let i=0;i<21;i++){
      const day=dayOf(i),now=new Date(day+'T05:00:00Z');
      if(resets.includes(i))await putPreferences(db,'owner',{learner_profile:profile,backlog_reset_on:day});
      const view=await service.view('owner',now),{plan,reviews}=view,pick=plan.slots.find(s=>s.kind!=='review'),review=plan.slots.find(s=>s.kind==='review');
      out.push({day,id:plan.snapshot_id,level:plan.progression.boj.level,slots:plan.slots.map(s=>s.problem_key),load:view.review_load,
        candidates:plan.progression.recommendation_candidates.map(r=>[r.problem_key,r.benefit_proxy]),waiting:[...reviews.priority,...reviews.normal].map(r=>[r.problem_key,r.due])});
      const preferences=resets.some(r=>r<=i)?{backlog_reset_on:dayOf(Math.max(...resets.filter(r=>r<=i)))}:{};
      carried.push(workspaceEvents(view,{preferences},{today:day}).filter(e=>e.carried_from).length);
      // One problem a day: a new one, or every third day a review. Half of the new ones are missed, so reviews pile up.
      const done=i%3===2&&review?review:pick,helped=done===pick&&i%2===0;
      await appendLedger(db,'owner',{git_observations:[{schema_version:1,entry_id:'g'+i,learner_id:'owner',occurred_at:day+'T06:00:00Z',recorded_at:day+'T06:00:00Z',
        source:'git',supersedes:null,
        payload:{problem_key:done.problem_key,outcome:'reported_completion',hints:null,activity_type:'practice',transfer_from:null,self_minutes:null,trailers:{},
          repo_id:'fx',sha:'a'.repeat(40),path:'x.md',study:{title:done.problem_key,url:null,record_date:day,completed_on:day,concepts:[],difficulty:null,review_needed:helped,ai_help:null}}}]});
    }
    return {out,carried};
  };
  const never=await live([]),pressed=await live([6,13,20]);
  assert.deepEqual(pressed.out,never.out,'every plan of the three weeks is the same one');
  assert.ok(never.carried.at(-1)>0,'there was something to clear');assert.equal(pressed.carried.at(-1),0,'the list of the day is clear');
  assert.ok(never.out.at(-1).waiting.length>1,'reviews were waiting');
  assert.notEqual(never.out.at(-1).level.mean??never.out.at(-1).level.level,never.out[0].level.mean??never.out[0].level.level,'the level did move in these weeks');
});
