import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateAllocation,topContributions,pipelineGeometry,NODE_LAYOUT,nodeFootprint} from '../ui/recommendation/presentation.ts';
const rows=levels=>levels.map((level,i)=>({problem_key:'leetcode:'+i,platform:'leetcode',difficulty:level}));
test('difficulty-aware display capacity gives five easy, three/four medium and one/two hard choices without changing order',()=>{
 for(const [width,height,medium,hard]of [[1050,900,4,2],[700,700,3,1]]){
  assert.equal(candidateAllocation(rows(Array(10).fill(1)),width,height).count,5);
  assert.equal(candidateAllocation(rows(Array(10).fill(2)),width,height).count,medium);
  assert.equal(candidateAllocation(rows(Array(10).fill(3)),width,height).count,hard);
 }
 const mixed=rows([1,2,1,3,1]);const before=JSON.stringify(mixed),result=candidateAllocation(mixed,1050,900);
 assert.equal(result.count,3);assert.equal(JSON.stringify(mixed),before);
 assert.equal(candidateAllocation([],1050,900).count,0);assert.equal(candidateAllocation(rows([1]),1050,900).count,1);
 assert.equal(candidateAllocation(Array.from({length:10},()=>({platform:'codeforces',difficulty:800})),1050,900).count,3,'native numeric ratings are not foreign easy categories');
});
test('Top-K plus Other conserves the full contribution sum with deterministic ties and no fake zero term',()=>{
 const factors=[{id:'D',value:.495},{id:'I',value:.05},{id:'C',value:.2},{id:'F',value:.3},{id:'K',value:0}];
 const result=topContributions(factors,3);assert.deepEqual(result.shown.map(f=>f.id),['D','F','C']);assert.equal(result.other,.05);
 assert.ok(Math.abs(result.shown.reduce((sum,f)=>sum+f.value,0)+result.other-1.045)<1e-12);
 assert.equal(topContributions(factors.map(f=>({...f,value:0}))).shown.length,0);
 assert.deepEqual(topContributions([{id:'B',value:1},{id:'A',value:1}],1).shown.map(f=>f.id),['A']);
});
test('shared layout uses equal Base/reason spacing and outer padding from visible footprints',()=>{
 for(const width of [420,600,1000]){
  const {positions,height}=pipelineGeometry(width,[6,3,6,5],1);
  assert.equal(positions[2][1].y-positions[2][0].y,NODE_LAYOUT.baseReasonGap);
  for(const nodes of [positions[2].slice(1),positions[3]])for(let i=1;i<nodes.length;i++)assert.equal(nodes[i].y-nodes[i-1].y,NODE_LAYOUT.gap);
  for(const points of positions)for(const p of points)assert.ok(p.y>=NODE_LAYOUT.padding&&p.y<=height-NODE_LAYOUT.padding);
  assert.ok(positions[2][0].y-22>=30);assert.ok(height-positions[2].at(-1).y-22>=30);
  assert.ok(positions[3][0].y-NODE_LAYOUT.candidateTop>=30);assert.ok(height-positions[3].at(-1).y-NODE_LAYOUT.candidateBottom>=30);
  assert.deepEqual(nodeFootprint('sources',width/4),{width:44,height:44});
 }
});

const {contributionBands,edgePoint}=await import('../ui/recommendation/presentation.ts');
test('contribution bands conserve score and width with exact Tableau values and neutral Other',()=>{
 const bands=contributionBands([{id:'D',label:'D',color:'#4E79A7',value:.5},{id:'F',label:'F',color:'#76B7B2',value:.3},{id:'C',label:'C',color:'#E15759',value:.2}],2,24);
 assert.deepEqual(bands.map(b=>b.color),['#4E79A7','#76B7B2','#525252']);
 assert.ok(Math.abs(bands.reduce((sum,b)=>sum+b.width,0)-24)<1e-12);
 assert.equal(bands.reduce((sum,b)=>sum+b.value,0),1);
 assert.ok(Math.abs(bands[0].offset-bands[0].width/2+12)<1e-12);
 assert.ok(Math.abs(bands.at(-1).offset+bands.at(-1).width/2-12)<1e-12);
 assert.deepEqual(contributionBands([],3,24),[]);
 assert.deepEqual(edgePoint({x:0,y:10},{x:100,y:50},0),{x:0,y:10});
 assert.deepEqual(edgePoint({x:0,y:10},{x:100,y:50},.5),{x:50,y:30});
 assert.deepEqual(edgePoint({x:0,y:10},{x:100,y:50},1),{x:100,y:50});
});
