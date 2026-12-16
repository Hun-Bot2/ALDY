import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogFromData} from '../mastery/catalog.mjs';
import {planEngine3,planEngine4,markedOutcome} from '../mastery/engine-1.mjs';
import {journalPlan} from '../mastery/journal.mjs';

// Same fixture as mastery-engine-3: Codeforces problems 800..2000, all greedy; ids 1A..13A.
const problems=Array.from({length:13},(_,i)=>({key:`codeforces:${i+1}A`,platform:'codeforces',title:`CF ${i+1}A`,url:`https://codeforces.com/problemset/problem/${i+1}/A`,
  difficulty_kind:'cf_rating',difficulty_value:800+100*i,concepts:[{id:'greedy',status:'ai_reviewed',via:'tag:greedy'}]}));
const cat=()=>catalogFromData({problems,concepts:[{id:'greedy'}],tagConceptMap:[{platform:'codeforces',native_tag:'greedy',concept_id:'greedy',evidence_status:'ai_reviewed'}]});
const solve=(n,day,review)=>({id:`s${n}-${day}`,problem_key:`codeforces:${n}A`,outcome:'independent',recorded_outcome:'reported_completion',
  occurred_at:`2026-11-${String(day).padStart(2,'0')}T00:00:00Z`,recorded_at:`2026-11-${String(day).padStart(2,'0')}T01:00:00Z`,self_minutes:40,
  study:{title:`CF ${n}A`,url:`https://codeforces.com/problemset/problem/${n}/A`,record_date:`2026-11-${String(day).padStart(2,'0')}`,
    completed_on:`2026-11-${String(day).padStart(2,'0')}`,concepts:['greedy'],difficulty:null,review_needed:review,ai_help:null}});
const p1000=plan=>plan.recommendation_candidates.find(r=>r.problem_key==='codeforces:3A').estimate.p;
const hard=review=>[8,9,10,11,12,13].map((n,i)=>solve(n,i+1,review));
const args=attempts=>({date:'2026-11-20',catalog:cat(),ledger:{attempts},includeCandidates:true});

test('marked outcome: helped 0, marked independent 1, unmarked null (never invented)',()=>{
  assert.equal(markedOutcome({review_needed:true,ai_help:null}),0);
  assert.equal(markedOutcome({review_needed:null,ai_help:true}),0);
  assert.equal(markedOutcome({review_needed:false,ai_help:null}),1);
  assert.equal(markedOutcome({review_needed:null,ai_help:false}),1);
  assert.equal(markedOutcome({review_needed:null,ai_help:null}),null);
});

test('engine-4 equals engine-3 when every solve is marked, apart from the policy id and the history text',()=>{
  for(const review of [false,true]){
    const a=planEngine3(args(hard(review))),b=planEngine4(args(hard(review)));
    assert.equal(b.policy,'aldy-engine-4');assert.equal(b.ability_outcome,'marked-only');
    const strip=r=>({...r,policy:null,reason:null});
    assert.deepEqual(b.recommendation_candidates.map(strip),a.recommendation_candidates.map(strip));
  }
});

test('unmarked solves do not move engine-4 ability; engine-3 counts them as independent',()=>{
  const none=planEngine4(args([])),unmarked=planEngine4(args(hard(null))),e3=planEngine3(args(hard(null)));
  assert.equal(p1000(unmarked),p1000(none),'engine-4 stays on the prior when nothing is marked');
  assert.ok(p1000(e3)>p1000(unmarked),'engine-3 raises ability on unmarked hard solves');
  // Unmarked rows still count as solved: they are not recommended again and stay as concept records.
  assert.ok(!unmarked.recommendation_candidates.some(r=>['codeforces:8A','codeforces:13A'].includes(r.problem_key)));
  assert.equal(unmarked.concepts.greedy.successes,6);
});

test('engine-4 history text splits independent, helped and unmarked solves',()=>{
  const plan=planEngine4(args([solve(8,1,false),solve(9,2,true),solve(10,3,null)]));
  const m=plan.concepts.greedy;
  assert.deepEqual([m.independent,m.helped,m.unmarked],[1,1,1]);
  assert.match(plan.next.reason,/누적 성공 3회 \(혼자 1 · 도움 1 · 표시 없음 1\)/);
});

test('journal accepts engine-4',()=>{
  const preferences={weekday_minutes:120,weekly_rhythm:['practice','practice','practice','practice','practice','practice','practice']};
  const j=journalPlan({date:'2026-11-20',now:'2026-11-20T00:00:00Z',ledger:{attempts:hard(null)},catalog:cat(),preferences,progressionVersion:'engine-4',implementationHash:'x'});
  assert.equal(j.policy_bundle,'journal-engine-4');assert.equal(j.progression.policy,'aldy-engine-4');
});
