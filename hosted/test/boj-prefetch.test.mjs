import test from 'node:test';import assert from 'node:assert/strict';
import {prefetchPlan,PREFETCH_BY_TIER} from '../mastery/boj-prefetch.mjs';
import {prefetchBoj,loadBojCache} from '../solvedac-boj.mjs';

test('한 달치 plan: size by tier (research/boj_prefetch), step order, three level bands, short queries',()=>{
 const silver=prefetchPlan({level:8,purpose:'coding_test'}),gold=prefetchPlan({level:13,purpose:'coding_test'}),dia=prefetchPlan({level:22});
 assert.equal(silver.tier,'silver');assert.equal(silver.concepts.length,PREFETCH_BY_TIER.silver.concepts);assert.equal(silver.per_concept,9);
 assert.ok(gold.concepts.length<=PREFETCH_BY_TIER.gold.concepts&&gold.concepts.length>=15,'up to 24: the coding-test steps after its entry');assert.equal(gold.per_concept,15,'13 rounded up to 5 per band');
 assert.equal(dia.concepts.length,10);assert.ok(dia.problems<=gold.problems);
 for(const p of [silver,gold,dia]){
  assert.equal(p.bands.length,3);assert.equal(p.groups.length,p.concepts.length);assert.ok(p.groups.every(g=>g.bands.length===3));
  assert.ok(p.bands.every((b,i)=>b.lo<=b.hi&&(i===0||b.lo===p.bands[i-1].hi+1)),'bands tile the range');
  for(const s of p.groups.flatMap(g=>[g,...g.bands])){assert.ok(s.query.length<=100,s.query);assert.ok(s.query.split(/[|() ]+/).filter(Boolean).length<=8,s.query);}
 }
 assert.equal(silver.bands.at(-1).hi,14,'Silver III: window 4–10 grows to 14');assert.equal(gold.bands.at(-1).hi,17,'coding test stops at Platinum IV');
 assert.ok(!prefetchPlan({level:8,purpose:'coding_test',conceptCounts:{implementation:3}}).concepts.includes('implementation'),'done concepts are skipped');
 assert.ok(silver.groups.length*4*3<=600,'even the worst case fits the 600-unit bucket');
});

// A made-up judge: 400 problems over three tags, answered the way solved.ac does (most solved first, 50 a page).
const bank=Array.from({length:400},(_,i)=>({problemId:1000+i,titles:[{language:'ko',title:'P'+i}],level:4+(i*7)%11,solvedUserCount:(i*7919)%10007,
  tags:[{key:i%2?'dp':'greedy'},...(i%40===0?[{key:'rare'}]:[])]}));
const answer=q=>{const [,lo,hi]=/\*(\d+)\.\.(\d+)/.exec(q).map(Number),tags=[...q.matchAll(/#(\w+)/g)].map(m=>m[1]);
  const all=bank.filter(p=>p.level>=lo&&p.level<=hi&&p.tags.some(t=>tags.includes(t.key))).sort((a,b)=>b.solvedUserCount-a.solvedUserCount);
  return {count:all.length,items:all.slice(0,50)};};
const bands=[{lo:4,hi:7},{lo:8,hi:10},{lo:11,hi:14}];
const group=tag=>({concept:tag,tags:[tag],keep:3,query:`(#${tag}) *4..14`,bands:bands.map(b=>({...b,query:`(#${tag}) *${b.lo}..${b.hi}`}))});
const plan={policy:'p',tier:'silver',level:8,concepts:['dp','greedy','rare'],bands,groups:['dp','greedy','rare'].map(group)};

test('one wide search finds the same most-solved problems as a search per band',async()=>{
 const calls=[],get=async(_,q)=>{calls.push(q.q);return answer(q.q);},solvedIds=[String(answer('(#dp) *4..7').items[0].problemId)];
 const r=await prefetchBoj({get,cachePath:null,plan,solvedIds});
 assert.deepEqual(calls,plan.groups.map(g=>g.query),'three searches instead of nine');
 const cache=loadBojCache(null);assert.ok(!(solvedIds[0] in cache.problems),'solved problems are not kept');
 for(const g of plan.groups)for(const b of g.bands)
  for(const p of answer(b.query).items.filter(p=>!solvedIds.includes(String(p.problemId))).slice(0,3))assert.ok(String(p.problemId) in cache.problems,b.query);
 assert.equal(r.kept,new Set(r.added).size,'each problem counts once');assert.ok(cache.prefetch.finished_at);assert.equal(cache.prefetch.searches,3);
});

test('a band the wide page leaves short is searched by itself',async()=>{
 const calls=[],get=async(_,q)=>{calls.push(q.q);const r=answer(q.q);
  return q.q==='(#dp) *4..14'?{count:r.count,items:r.items.filter(p=>p.level<11)}:r;};
 await prefetchBoj({get,cachePath:null,plan:{...plan,policy:'short',groups:[{...plan.groups[0]}]}});
 assert.deepEqual(calls,['(#dp) *4..14','(#dp) *11..14']);
});

test('a run that stopped goes on from the last saved concept; a finished one is reused for a day',async()=>{
 const calls=[],get=async(_,q)=>{calls.push(q.q);return answer(q.q);},at=h=>new Date(Date.UTC(2026,11,16,h));
 const first=await prefetchBoj({get,cachePath:null,plan,limit:2,now:at(1)});assert.deepEqual([first.done,first.total],[2,3]);
 const again=await prefetchBoj({get,cachePath:null,plan,limit:2,now:at(2)});assert.equal(again.done,3);
 assert.deepEqual(calls,plan.groups.map(g=>g.query));assert.equal(loadBojCache(null).prefetch.searches,3);
 const pressedAgain=await prefetchBoj({get,cachePath:null,plan,limit:2,now:at(3)});
 assert.deepEqual([pressedAgain.done,pressedAgain.total,pressedAgain.reused,calls.length],[3,3,true,3],'no request for the same month on the same day');
 assert.equal((await prefetchBoj({get,cachePath:null,plan,limit:2,now:at(27)})).done,2,'a day later it starts over');
});
