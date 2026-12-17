import test from 'node:test';
import assert from 'node:assert/strict';
import {startLocal} from '../local.mjs';
import {catalogFromData} from '../mastery/catalog.mjs';
import {normalizeEntry} from '../mastery/side-ledger.mjs';

// specs/recommendation-feedback: consent gate, supersede, and no effect on recommendations (RF-1, RF-4, RF-5).
const curriculum={schema_version:1,curriculum_version:'test',problems:[],relationships:[]};
const token='0123456789abcdef0123456789abcdef',origin='tauri://localhost';
const catalog=catalogFromData({problems:[1,2,3].flatMap(level=>[1,2].map(n=>({key:`leetcode:fixture-${level}-${n}`,platform:'leetcode',title:`Authored ${level} ${n}`,url:`https://leetcode.com/problems/fixture-${level}-${n}/`,difficulty_kind:'lc_level',difficulty_value:level,tags:['arrays'],concepts:[]}))),concepts:[],relations:[]});

test('payload validator: consent and feedback kinds, helpful takes no reason',()=>{
  const env=payload=>({schema_version:1,entry_id:'e',learner_id:'o',occurred_at:'2026-11-12T00:00:00Z',recorded_at:'2026-11-12T00:00:00Z',source:'manual',payload,supersedes:null});
  const fb={kind:'feedback',snapshot_ref:'journal-x',problem_key:'leetcode:two-sum',slot_kind:'candidate',verdict:'not_helpful',reason:'too_hard',policy_version:null};
  assert.doesNotThrow(()=>normalizeEntry('recommendation_feedback',env(fb)));
  assert.doesNotThrow(()=>normalizeEntry('recommendation_feedback',env({kind:'consent',consent:'granted',notice_version:1})));
  for(const bad of [{...fb,verdict:'helpful'},{...fb,reason:'boring'},{...fb,slot_kind:'other'},{...fb,extra:1},{kind:'consent',consent:'maybe',notice_version:1},{kind:'consent',consent:'granted'}])
    assert.throws(()=>normalizeEntry('recommendation_feedback',env(bad)));
});

test('feedback requires consent, supersedes per snapshot/problem, and leaves the journal plan unchanged',async()=>{
  const service=await startLocal({port:0,database:':memory:',curriculum,apiOnly:true,appToken:token,allowedOrigin:origin,autoGitSync:false,catalogProvider:()=>catalog});
  const request=(path,method='GET',body)=>fetch(service.url+path,{method,headers:{'X-App-Token':token,origin,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  try{
    const before=await(await request('/api/journal')).json();
    assert.ok(before.plan?.snapshot_id,'fixture produces a journal snapshot');
    const ref=before.plan.snapshot_id,answer={snapshot_ref:ref,problem_key:'leetcode:fixture-1-1',slot_kind:'candidate',verdict:'helpful',reason:null,policy_version:'journal-baseline-b'};
    let state=await(await request('/api/local/recommendation-feedback?snapshot_ref='+encodeURIComponent(ref))).json();
    assert.equal(state.consent,null);assert.equal(state.notice_version,2);
    assert.equal((await request('/api/local/recommendation-feedback','POST',answer)).status,409,'no feedback before consent');
    assert.equal((await request('/api/local/recommendation-feedback/consent','POST',{consent:'maybe'})).status,400);
    assert.equal((await(await request('/api/local/recommendation-feedback/consent','POST',{consent:'granted'})).json()).consent.state,'granted');
    assert.equal((await request('/api/local/recommendation-feedback','POST',answer)).status,200);
    const changed=await(await request('/api/local/recommendation-feedback','POST',{...answer,verdict:'not_helpful',reason:'too_easy'})).json();
    assert.deepEqual({verdict:changed.feedback['leetcode:fixture-1-1'].verdict,reason:changed.feedback['leetcode:fixture-1-1'].reason},{verdict:'not_helpful',reason:'too_easy'});
    state=await(await request('/api/local/recommendation-feedback?snapshot_ref='+encodeURIComponent(ref))).json();
    assert.equal(Object.keys(state.feedback).length,1,'one active answer per problem');
    // Asked once per problem: another day that recommends it again neither asks nor takes a second answer.
    const other=await(await request('/api/local/recommendation-feedback?snapshot_ref=journal-later&problem_key=leetcode%3Afixture-1-1')).json();
    assert.deepEqual(other.answered,['leetcode:fixture-1-1']);
    assert.equal((await request('/api/local/recommendation-feedback','POST',{...answer,snapshot_ref:'journal-later'})).status,409);
    const same=await(await request('/api/local/recommendation-feedback?snapshot_ref='+encodeURIComponent(ref)+'&problem_key=leetcode%3Afixture-1-1')).json();
    assert.deepEqual(same.answered,[],'the day it was answered is not "elsewhere"');
    assert.equal((await(await request('/api/local/recommendation-feedback/consent','POST',{consent:'withdrawn'})).json()).consent.state,'withdrawn');
    assert.equal((await request('/api/local/recommendation-feedback','POST',answer)).status,409,'withdrawal stops collection');
    const after=await(await request('/api/journal')).json();
    assert.equal(after.plan?.snapshot_id,before.plan?.snapshot_id,'feedback and consent never rotate the recommendation');
    assert.deepEqual(after.plan?.slots,before.plan?.slots);
  }finally{await service.close();}
});
