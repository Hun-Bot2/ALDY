import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogFromData} from '../mastery/catalog.mjs';
import {planEngine1,planEngine3,independentOutcome} from '../mastery/engine-1.mjs';
import {journalPlan} from '../mastery/journal.mjs';

// Codeforces problems 800..2000, all greedy; ids 1A..13A.
const problems=Array.from({length:13},(_,i)=>({key:`codeforces:${i+1}A`,platform:'codeforces',title:`CF ${i+1}A`,url:`https://codeforces.com/problemset/problem/${i+1}/A`,
  difficulty_kind:'cf_rating',difficulty_value:800+100*i,concepts:[{id:'greedy',status:'ai_reviewed',via:'tag:greedy'}]}));
const cat=()=>catalogFromData({problems,concepts:[{id:'greedy'}],tagConceptMap:[{platform:'codeforces',native_tag:'greedy',concept_id:'greedy',evidence_status:'ai_reviewed'}]});
const solve=(n,day,review,extra={})=>({id:`s${n}-${day}`,problem_key:`codeforces:${n}A`,outcome:'independent',recorded_outcome:'reported_completion',
  occurred_at:`2026-11-${String(day).padStart(2,'0')}T00:00:00Z`,recorded_at:`2026-11-${String(day).padStart(2,'0')}T01:00:00Z`,self_minutes:40,
  study:{title:`CF ${n}A`,url:`https://codeforces.com/problemset/problem/${n}/A`,record_date:`2026-11-${String(day).padStart(2,'0')}`,
    completed_on:`2026-11-${String(day).padStart(2,'0')}`,concepts:['greedy'],difficulty:null,review_needed:review,ai_help:null},...extra});
const p1000=plan=>plan.recommendation_candidates.find(r=>r.problem_key==='codeforces:3A').estimate.p;
// Hard solves (1500-2000 rated) on six days.
const hard=review=>[8,9,10,11,12,13].map((n,i)=>solve(n,i+1,review));
const args=attempts=>({date:'2026-11-20',catalog:cat(),ledger:{attempts},includeCandidates:true});

test('independent outcome: Review 1 or explicit AI help is a helped solve (0); Review 0 or unmarked is independent (1)',()=>{
  assert.equal(independentOutcome({review_needed:true,ai_help:null}),0);
  assert.equal(independentOutcome({review_needed:false,ai_help:true}),0);
  assert.equal(independentOutcome({review_needed:false,ai_help:null}),1);
  assert.equal(independentOutcome({review_needed:null,ai_help:null}),1);
});

test('engine-3 equals engine-1 when every solve is independent, apart from the policy id',()=>{
  const a=planEngine1(args(hard(false))),b=planEngine3(args(hard(false)));
  assert.equal(a.policy,'aldy-engine-1');assert.equal(b.policy,'aldy-engine-3');
  assert.equal(a.ability_outcome,undefined);assert.equal(b.ability_outcome,'independent-only');
  const strip=r=>({...r,policy:null});
  assert.deepEqual(b.recommendation_candidates.map(strip),a.recommendation_candidates.map(strip));
});

test('helped solves of hard problems do not raise engine-3 ability; engine-1 counts them as independent',()=>{
  const e1=planEngine1(args(hard(true))),e3=planEngine3(args(hard(true))),indep=planEngine3(args(hard(false)));
  // engine-1 ignores Review for ability: helped and independent solves give the same estimate.
  assert.equal(p1000(e1),p1000(planEngine1(args(hard(false)))));
  // engine-3: independent hard solves raise ability; helped ones lower it below the independent case.
  assert.ok(p1000(e3)<p1000(indep));
  assert.ok(p1000(e3)<p1000(e1));
  // The record contract is unchanged: every row is still a success.
  assert.equal(e3.diagnostics.success_records,6);assert.equal(e1.diagnostics.success_records,6);
});

test('closed loop: repeated helped solves above level stop engine-3 from rising, engine-1 keeps rising',()=>{
  const helped=[...Array(12)].map((_,i)=>solve(7+(i%7),i+1,true,{id:`h${i}`}));
  const step=k=>({e1:p1000(planEngine1(args(helped.slice(0,k)))),e3:p1000(planEngine3(args(helped.slice(0,k))))});
  const early=step(3),late=step(12);
  assert.ok(late.e1>=early.e1,'engine-1 estimate rises with every solve');
  assert.ok(late.e3<=early.e3,'engine-3 estimate does not rise on helped solves');
});

test('journal accepts engine-3 and keeps engine-1 as the default path',()=>{
  const ledger={attempts:hard(true),high_water:{}};
  const preferences={weekday_minutes:60,weekly_rhythm:Array(7).fill('practice')};
  const j3=journalPlan({date:'2026-11-20',now:'2026-11-20T00:00:00Z',ledger,catalog:cat(),preferences,progressionVersion:'engine-3',implementationHash:'x'});
  assert.equal(j3.policy_bundle,'journal-engine-3');assert.equal(j3.progression.policy,'aldy-engine-3');
  const j1=journalPlan({date:'2026-11-20',now:'2026-11-20T00:00:00Z',ledger,catalog:cat(),preferences,progressionVersion:'engine-1'});
  assert.equal(j1.policy_bundle,'journal-engine-1');assert.equal(j1.progression.policy,'aldy-engine-1');
  assert.throws(()=>planEngine1({...args([]),engine:'engine-9'}),/unknown engine/);
});
