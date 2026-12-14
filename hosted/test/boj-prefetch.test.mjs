import test from 'node:test';import assert from 'node:assert/strict';
import {prefetchPlan,PREFETCH_BY_TIER} from '../mastery/boj-prefetch.mjs';
import {prefetchBoj,loadBojCache} from '../solvedac-boj.mjs';

test('한 달치 plan: size by tier (research/boj_prefetch), step order, three level bands, short queries',()=>{
 const silver=prefetchPlan({level:8,purpose:'coding_test'}),gold=prefetchPlan({level:13,purpose:'coding_test'}),dia=prefetchPlan({level:22});
 assert.equal(silver.tier,'silver');assert.equal(silver.concepts.length,PREFETCH_BY_TIER.silver.concepts);assert.equal(silver.per_concept,9);
 assert.ok(gold.concepts.length<=PREFETCH_BY_TIER.gold.concepts&&gold.concepts.length>=15,'up to 24: the coding-test steps after its entry');assert.equal(gold.per_concept,15,'13 rounded up to 5 per band');
 assert.equal(dia.concepts.length,10);assert.ok(dia.problems<=gold.problems);
 for(const p of [silver,gold,dia]){
  assert.equal(p.bands.length,3);assert.equal(p.searches.length,p.concepts.length*3);
  assert.ok(p.bands.every((b,i)=>b.lo<=b.hi&&(i===0||b.lo===p.bands[i-1].hi+1)),'bands tile the range');
  for(const s of p.searches){assert.ok(s.query.length<=100,s.query);assert.ok(s.query.split(/[|() ]+/).filter(Boolean).length<=8,s.query);}
 }
 assert.equal(silver.bands.at(-1).hi,14,'Silver III: window 4–10 grows to 14');assert.equal(gold.bands.at(-1).hi,17,'coding test stops at Platinum IV');
 assert.ok(!prefetchPlan({level:8,purpose:'coding_test',conceptCounts:{implementation:3}}).concepts.includes('implementation'),'done concepts are skipped');
 assert.ok(silver.searches.length*3<=600,'fits the 600-unit bucket');
});

test('prefetchBoj runs the plan in chunks, keeps the top unsolved problems per search and records progress',async()=>{
 const plan={policy:'p',tier:'silver',level:8,concepts:['a','b'],searches:[{query:'q1',keep:2},{query:'q2',keep:2},{query:'q3',keep:2}]};
 const calls=[];const get=async(path,q)=>{calls.push(q.q);const base={q1:[1,2,3],q2:[2,4,5],q3:[6]}[q.q];return {count:base.length,items:base.map(id=>({problemId:id,titles:[{language:'ko',title:'P'+id}],level:5,tags:[]}))};};
 const first=await prefetchBoj({get,cachePath:null,plan,solvedIds:['1'],offset:0,limit:2});
 assert.deepEqual([first.done,first.total],[2,3]);assert.deepEqual(first.added,['2','3','4']);
 const last=await prefetchBoj({get,cachePath:null,plan,solvedIds:['1'],offset:first.done,limit:2});
 assert.deepEqual(calls,['q1','q2','q3']);assert.equal(last.done,3);
 const cache=loadBojCache(null);assert.ok(!('1' in cache.problems),'solved problems are not kept');
 assert.equal(cache.prefetch.kept,5);assert.ok(cache.prefetch.finished_at);assert.ok(!('5' in cache.problems),'only the top 2 of q2 (2, 4) are kept');
});
