import test from 'node:test';
import assert from 'node:assert/strict';
import {difficultyGroup,difficultyText,discoveryLayout,discoveryCandidates} from '../ui/explorer/discovery.ts';
test('native difficulty stays separate and missing values remain unknown',()=>{
 assert.equal(difficultyGroup({platform:'leetcode',difficulty:2}).label,'Medium');
 for(const value of [null,undefined,'',NaN])assert.equal(difficultyGroup({platform:'atcoder',difficulty_value:value}).key,'unknown');
 assert.equal(difficultyGroup({platform:'atcoder',difficulty_value:-10000}).key,'unknown');
 assert.equal(difficultyGroup({platform:'codeforces',difficulty_value:1500}).label,'1200–1599');
});
test('packed board preserves identities/ranks with nonoverlapping targets and no empty groups',()=>{
 for(const width of [260,600,1100]){
  const items=Array.from({length:17},(_,i)=>({key:String(i),platform:i<12?'leetcode':'atcoder',difficulty_value:i<12?i%3+1:400}));
  const layout=discoveryLayout(items,width);assert.equal(layout.nodes.length,17);
  for(const n of layout.nodes){assert.ok(n.x>=0&&n.x+n.width<=width);assert.ok(n.width>=44&&n.width<=270);assert.equal(n.item.key,String(n.rank));}
  for(const [i,n]of layout.nodes.entries())for(const m of layout.nodes.slice(i+1))assert.ok(n.x+n.width<=m.x||m.x+m.width<=n.x||n.y+46<=m.y||m.y+46<=n.y);
  assert.ok(discoveryLayout(items.slice(0,1),width).height<130);
 }
 assert.equal(discoveryLayout([],800).height,0);
 assert.deepEqual(discoveryCandidates({progression:{alternatives:[{concept:'dp'}]}}),[]);
});

test('Baekjoon difficulty groups by solved.ac tier family and keeps its own names',()=>{
 assert.deepEqual(difficultyGroup({platform:'baekjoon',difficulty_value:9}),{key:'tier1',label:'Silver',order:1});
 assert.equal(difficultyGroup({platform:'baekjoon',difficulty_value:0}).key,'unknown','Unrated stays unknown');
 assert.equal(difficultyText({platform:'baekjoon',difficulty_value:9}),'Silver II');
 assert.equal(difficultyText({platform:'codeforces',difficulty_value:1200}),'1200');
});
