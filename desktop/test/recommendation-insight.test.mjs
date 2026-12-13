import test from 'node:test';
import assert from 'node:assert/strict';
import {conceptRows,bojLane,levelX} from '../ui/recommendation/insight.ts';

test('concept rows: stored mastery weakest first, candidate concepts without records last and unplaced',()=>{
 const plan={progression:{concepts:{dp:{score:.6,successes:5,review_need:0},graph:{score:.2,successes:2,review_need:1},bad:{score:4,successes:1}}}};
 const rows=conceptRows(plan,[['graph','greedy']]);
 assert.deepEqual(rows.map(r=>r.id),['graph','dp','bad','greedy']);
 assert.equal(rows.find(r=>r.id==='bad').score,null,'out-of-range score stays unknown');
 assert.deepEqual(rows.at(-1),{id:'greedy',score:null,successes:0,reviewNeed:null});
});
test('Baekjoon lane stays on the solved.ac level axis and drops invalid candidates',()=>{
 assert.equal(bojLane({candidates:[]}),null);
 const lane=bojLane({level:{level:9,name:'Silver II',source:'self_report'},window:{lo:8,hi:12},candidates:[{problem_key:'baekjoon:1',url:'u',level:10,level_name:'Silver I'},{problem_key:'baekjoon:2',url:'u',level:31}]});
 assert.equal(lane.candidates.length,1);
 assert.equal(lane.level.source,'self_report');
 assert.equal(levelX(1),.5/30);assert.equal(levelX(30),29.5/30);
});
