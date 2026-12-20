import test from 'node:test';
import assert from 'node:assert/strict';
import {canvasCandidates,alternativeLimit} from '../ui/recommendation/canvas.ts';
import {decodeItem} from '../ui/recommendation/model.ts';

const candidate=(key)=>({problem_key:key,title:key,kind:'practice',platform:'leetcode',policy:'progression-v2',components:{D:1,I:0,C:0,F:0,K:0},weights:{challenge_fit:.5,information:.3,coverage:.2,follow_up:.3,continuity:.2},benefit_proxy:.5});
test('canvas uses distinct stored identities in engine order and filters existing review/today work',()=>{
 const plan={snapshot_id:'s',date:'2026-11-12',progression:{recommendation_candidates:[candidate('a'),candidate('a'),candidate('b'),candidate('c')]},slots:[]};
 const before=JSON.stringify(plan),rows=canvasCandidates(plan,['b']);assert.deepEqual(rows.map(r=>r.problem_key),['a','c']);assert.equal(rows[1].snapshot_candidate_index,3);assert.equal(JSON.stringify(plan),before);
 const decoded=decodeItem(rows[1],plan,rows[1].snapshot_candidate_index,'/progression/recommendation_candidates');assert.equal(decoded.factors[0].pointer,'/progression/recommendation_candidates/3/components/D');
});
test('historical plans never reconstruct candidate identities from concept-only alternative summaries',()=>{
 const plan={snapshot_id:'old',slots:[candidate('a'),{problem_key:'review',kind:'review'}],progression:{alternatives:[{concept:'B',benefit_proxy:99}]}};
 const rows=canvasCandidates(plan);assert.equal(rows.length,1);assert.equal(rows[0].snapshot_slot_index,0);assert.equal(rows[0].snapshot_candidate_index,undefined);
 assert.deepEqual(canvasCandidates(undefined),[]);
});
test('primary cached AI output survives while candidate scores and pointers remain their own',()=>{
 const explanation={results:[{provider:'gemini',status:'success',text:'stored'}]};
 const plan={slots:[{...candidate('a'),explanation}],progression:{recommendation_candidates:[candidate('a'),candidate('b')]}};
 const rows=canvasCandidates(plan);assert.equal(rows[0].explanation,explanation);assert.equal(rows[1].explanation,undefined);
});
test('a plan slot the engine does not list (the Baekjoon pick) comes first, from the slots',()=>{
 const plan={slots:[{problem_key:'baekjoon:1874',title:'스택 수열',kind:'practice',platform:'baekjoon'},{problem_key:'r',kind:'review'},candidate('a')],
  progression:{recommendation_candidates:[candidate('a'),candidate('b')]}};
 const rows=canvasCandidates(plan);assert.deepEqual(rows.map(r=>r.problem_key),['baekjoon:1874','a','b']);
 assert.equal(rows[0].snapshot_slot_index,0);assert.equal(rows[1].snapshot_candidate_index,0);
});
test('alternatives adapt to actual available width and remain bounded',()=>{
 assert.equal(alternativeLimit(380),2);assert.equal(alternativeLimit(600),4);assert.equal(alternativeLimit(900),6);assert.equal(alternativeLimit(1200),8);
 assert.equal(alternativeLimit(1200,600),2);assert.equal(alternativeLimit(1200,1100),8);assert.equal(alternativeLimit(600,800),2);
 assert.equal(canvasCandidates({progression:{recommendation_candidates:Array.from({length:30},(_,i)=>candidate('p'+i))}}).length,16);
});

const {pipelineEvidence}=await import('../ui/recommendation/pipeline.ts');
test('pipeline separates exact source references from additive factor contributions',()=>{
 const raw={...candidate('a'),follow_up:{failed_observation_id:'observed-1'}};
 const plan={snapshot_id:'s',slots:[],progression:{recommendation_candidates:[raw]}};
 const evidence=pipelineEvidence(plan,[{layer:'actual',id:'observed-1',problem_key:'source',title:'Source record'}]);
 assert.equal(evidence[0].sources[0].problemKey,'source');assert.equal(evidence[0].sources[0].field,'/follow_up/failed_observation_id');
 assert.equal(evidence[0].sources[0].value,undefined,'no invented per-record weight');
 assert.equal(evidence[0].item.factors[0].value,.5);
 assert.deepEqual(pipelineEvidence({slots:[candidate('b')]})[0].sources,[],'no invented source from history');
});

const {baseProblemEvidence,conciseReason}=await import('../ui/recommendation/pipeline.ts');
test('base problem nodes deduplicate native identities and never identify unavailable observations or attach factor weights',()=>{
 const item=decodeItem({...candidate('a'),follow_up:{failed_observation_id:'unknown'}});
 assert.deepEqual(baseProblemEvidence([]),[]);
 const evidence=pipelineEvidence({slots:[{...candidate('a'),follow_up:{failed_observation_id:'unknown'}}]},[]);
 assert.equal(evidence[0].sources.length,1);assert.deepEqual(baseProblemEvidence(evidence[0].sources),[]);
 const refs=[{problemKey:'lc:base',title:'Base',field:'/first'},{problemKey:'lc:base',title:'Base',field:'/second'}];
 const bases=baseProblemEvidence(refs);assert.equal(bases.length,1);assert.equal(bases[0].references.length,2);assert.equal(bases[0].weight,null);
 assert.equal(conciseReason(item),'난이도 적합');
 assert.equal(conciseReason(decodeItem({...candidate('zero'),components:{D:0,I:0,C:0,F:0,K:0},benefit_proxy:0})),'기여값 모두 0');
 assert.equal(conciseReason(decodeItem({problem_key:'old',kind:'practice'})),'계산값 미확인');
});
