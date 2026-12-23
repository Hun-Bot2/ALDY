import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeItem,problemUrl,contributionFlow,sourceRecords} from '../ui/recommendation/model.ts';

const plan={snapshot_id:'authored-snapshot',date:'2026-11-12',policy_bundle:'journal-v2',event_cutoff:'2026-11-12T00:00:00Z'};
const slot=()=>({problem_key:'leetcode:authored',title:'합성 문제',platform:'leetcode',difficulty:1,kind:'practice',policy:'progression-v2',
  components:{D:0.8,I:0.1,C:1,F:0,K:0},weights:{challenge_fit:0.5,information:0.3,coverage:0.2,follow_up:0.3,continuity:0.2},benefit_proxy:0.63});

test('Sankey conserves positive contributions rather than weights; zero/invalid/review flows stay absent',()=>{
 const item=decodeItem(slot(),plan,0),flow=contributionFlow(item);
 assert.equal(flow.links.length,3);assert.equal(flow.links.find(l=>l.source==='D').value,.4);
 assert.ok(Math.abs(flow.links.reduce((n,l)=>n+l.value,0)-item.score)<1e-12);
 assert.equal(new Set(flow.links.map(l=>l.factor.color)).size,3);
 const zero=slot();for(const k in zero.components)zero.components[k]=0;zero.benefit_proxy=0;
 assert.equal(contributionFlow(decodeItem(zero,plan,0)),null);
 assert.equal(contributionFlow(decodeItem({...slot(),benefit_proxy:42},plan,0)),null);
 assert.equal(contributionFlow(decodeItem({problem_key:'leetcode:a',kind:'review'},plan,0)),null);
});

test('source records resolve only explicit engine identities, never topic proximity or the latest similar record',()=>{
 const raw={...slot(),follow_up:{failed_observation_id:'exact-observation',open:true}};
 const records=[{id:'exact-observation',layer:'actual',problem_key:'leetcode:base',title:'Base',date:'2026-11-01'},
  {id:'later',layer:'actual',problem_key:'leetcode:other',title:'Other',date:'2026-11-10'}];
 const resolved=sourceRecords(decodeItem(raw,plan,0),records);assert.equal(resolved[0].problemKey,'leetcode:base');assert.equal(resolved[0].entry.id,'exact-observation');assert.equal(resolved[0].factor,'F');
 assert.equal(sourceRecords(decodeItem(raw,plan,0),records.slice(1))[0].entry,null);
 assert.deepEqual(sourceRecords(decodeItem(slot(),plan,0),records),[]);
 const review=decodeItem({problem_key:'leetcode:base',kind:'review',last_observation_id:'exact-observation'},plan,0);
 assert.equal(sourceRecords(review,records)[0].entry.id,'exact-observation');
 const legacy=decodeItem({problem_key:'leetcode:other',components:{source_key:'leetcode:base'}},plan,0);
 const source=sourceRecords(legacy,records)[0];assert.equal(source.problemKey,'leetcode:base');assert.equal(source.entry,null,'problem reference is not a guessed attempt');
});

test('review summaries distinguish explicit user choice, dated schedule and missing evidence without interpreting prose',()=>{
  const base={problem_key:'leetcode:review',kind:'review',reason:'retention_risk=0.99; impossible causal claim'};
  assert.equal(decodeItem({...base,selection_source:'manual'},plan).summary,'직접 복습 대상으로 지정한 문제예요.');
  assert.match(decodeItem({...base,due_date:'2026-11-10'},plan).summary,/2026-11-10/);
  assert.match(decodeItem(base,plan).summary,/^복습 대상으로 포함된 문제예요\.$/);
  assert.ok(!decodeItem(base,plan).summary.includes('0.99'));
  assert.match(decodeItem({...base,due_date:'2026-11-20'},plan).summary,/2026-11-20/,'future dates are not described as overdue');
});

test('frozen terms reconcile before rounding and point to the actual slot; input remains unchanged',()=>{
  const raw=slot(),before=JSON.stringify(raw),item=decodeItem(raw,plan,3);
  assert.equal(item.scoreState,'available');assert.equal(item.score,0.63);
  assert.equal(item.factors.find(f=>f.id==='F').value,0);
  assert.equal(item.factors[0].pointer,'/slots/3/components/D');assert.equal(item.difficulty,'Easy');
  assert.equal(JSON.stringify(raw),before);
});
test('unknown components, strings, missing and nonfinite values do not become chart values',()=>{
  for(const change of [s=>s.components.extra=1,s=>s.components.D='0.8',s=>s.weights.information=NaN,s=>s.benefit_proxy=0.99,s=>delete s.components.C]){
    const raw=slot();change(raw);const item=decodeItem(raw,plan,0);assert.equal(item.scoreState,'invalid');assert.deepEqual(item.factors,[]);assert.equal(item.score,null);
  }
  assert.equal(decodeItem({problem_key:'leetcode:old',reason:'invented score 99'},plan).scoreState,'missing');
  assert.equal(decodeItem(null),null);
});
test('a recorded zero total is available and company contributions are included exactly once',()=>{
  const raw=slot();for(const key in raw.components)raw.components[key]=0;raw.benefit_proxy=0;
  assert.equal(decodeItem(raw,plan,0).score,0);
  const company=slot();company.scope={kind:'company'};company.components.company_share=0.5;company.weights.company_share=0.3;company.benefit_proxy=0.78;
  assert.equal(decodeItem(company,plan,0).factors.length,6);assert.equal(decodeItem(company,plan,0).scoreState,'available');
});
test('review scheduling has no fabricated practice score and unbound queue facts have no snapshot pointers',()=>{
  const raw={problem_key:'leetcode:review',kind:'review',due_date:'2026-11-11',review_priority:'priority'};
  const item=decodeItem(raw,plan,1);assert.equal(item.review,true);assert.equal(item.scoreState,'missing');assert.equal(item.evidence[0].pointer,'/slots/1/due_date');
  assert.deepEqual(decodeItem(raw).evidence,[]);
});
test('alternatives and prose cannot create relationships; only exceptions of the plan are told',()=>{
  const raw=slot();raw.alternatives=[{concept:'arrays',action:'transfer',benefit_proxy:0.8}];raw.estimate={prior:'authored'};
  raw.reason='You mastered graph traversal and similarity is 0.9';
  const item=decodeItem(raw,plan,0);assert.equal(item.evidence.length,0);
  assert.deepEqual(item.conditions,[]);assert.ok(!item.summary.includes('0.9'));
  raw.readiness={waiver:'candidate_coverage_deadlock'};assert.equal(decodeItem(raw,plan,0).conditions.length,1);
});
test('problem actions only open canonical supported HTTPS origins without credentials or tracking parameters',()=>{
  assert.equal(problemUrl('https://leetcode.com/problems/two-sum/'),'https://leetcode.com/problems/two-sum/');
  for(const url of ['javascript:alert(1)','https://leetcode.com.evil.test/x','https://user:pass@leetcode.com/x','https://leetcode.com/x?token=private','http://codeforces.com/problemset/problem/1/A'])assert.equal(problemUrl(url),null);
});

test('v3 exposes success-only mastery and explicit review factor labels with the same score contract',()=>{
 const item=decodeItem({...slot(),policy:'aldy-engine-1',problem_key:'codeforces:4A',platform:'codeforces'},plan,0);
 assert.equal(item.scoreState,'available');assert.equal(item.factors.find(f=>f.id==='C').label,'학습 필요성');assert.equal(item.factors.find(f=>f.id==='F').label,'명시적 복습 필요');
 assert.ok(contributionFlow(item));
});

test('engine-1 summaries name the factors the pick leads on, state ties, and fall back for older slots',()=>{
 const engine={...slot(),policy:'aldy-engine-1'};
 const led=decodeItem({...engine,reason_factors:['C','K']},plan,0);
 assert.deepEqual(led.leading.map(f=>f.id),['C','K']);
 assert.equal(led.summary,'다른 후보보다 앞선 기준: 학습 필요성 · 기록과의 개념 연결');
 assert.equal(decodeItem({...engine,reason_factors:[]},plan,0).summary,'점수가 같은 후보가 있어 문제 번호 순서로 골랐어요.');
 const old=decodeItem(engine,plan,0);assert.deepEqual(old.leading,[]);assert.match(old.summary,/기준이 선정 점수에 반영됐어요/);
 assert.deepEqual(decodeItem({...engine,reason_factors:['C'],benefit_proxy:9},plan,0).leading,[]);
});

test('engine-1 goal component G is shown only with its weight and must reconcile',()=>{
 const g={...slot(),policy:'aldy-engine-1',components:{D:0.8,I:0.1,C:1,F:0,K:0,G:0.5},weights:{...slot().weights,goal:0.3},benefit_proxy:0.63+0.15};
 const item=decodeItem(g,plan,0);assert.equal(item.scoreState,'available');assert.ok(item.factors.some(f=>f.id==='G'&&Math.abs(f.value-0.15)<1e-12));
 assert.equal(decodeItem({...g,weights:slot().weights},plan,0).scoreState,'invalid');
 assert.equal(decodeItem({...g,policy:'progression-v2'},plan,0).scoreState,'invalid');
});
