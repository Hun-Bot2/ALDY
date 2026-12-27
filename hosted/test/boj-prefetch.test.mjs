import test from 'node:test';import assert from 'node:assert/strict';
import {prefetchPlan,PREFETCH_BY_TIER} from '../mastery/boj-prefetch.mjs';
import {prefetchBoj,refreshBojLane,bojRecommendations,loadBojCache} from '../solvedac-boj.mjs';
import {BOJ_STEPS,entryOrder,problemConcepts,tagsOfType,tierLevel} from '../mastery/boj-lane.mjs';
import {EXAM_TYPES} from '../mastery/boj-lane-v4.mjs';
import {join} from 'node:path';
import {tempRoot} from './helpers/temp.mjs';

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
 assert.equal(silver.bands.at(-1).hi,14,'Silver III: window 4–10 grows to 14');assert.equal(gold.bands.at(-1).hi,16,'coding test stops at Platinum V');
 const dia1=prefetchPlan({level:22,conceptCounts:{[dia.concepts[0]]:3}}).concepts;
 assert.ok(dia1.length===10&&!dia1.includes(dia.concepts[0]),'when they do not all fit, a concept solved three times makes room for the next');
 assert.ok(prefetchPlan({level:8,purpose:'coding_test',conceptCounts:{implementation:3}}).concepts.includes('implementation'),'and when they fit it is fetched again');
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

test('a run that stopped goes on from the last saved concept; a finished one is held for four weeks',async()=>{
 const calls=[],get=async(_,q)=>{calls.push(q.q);return answer(q.q);},at=h=>new Date(Date.UTC(2026,11,16,h));
 const first=await prefetchBoj({get,cachePath:null,plan,limit:2,now:at(1)});assert.deepEqual([first.done,first.total],[2,3]);
 const again=await prefetchBoj({get,cachePath:null,plan,limit:2,now:at(2)});assert.equal(again.done,3);
 assert.deepEqual(calls,plan.groups.map(g=>g.query));assert.equal(loadBojCache(null).prefetch.searches,3);
 for(const h of [3,27,27*24]){
   const again=await prefetchBoj({get,cachePath:null,plan,limit:2,offset:1,now:at(h)});
   assert.deepEqual([again.locked,again.next_at,again.kept>0,calls.length],[true,'2027-01-13',true,3],'nothing is asked, whatever the caller sends');
 }
 assert.equal((await prefetchBoj({get,cachePath:null,plan,limit:2,now:at(28*24)})).done,2,'four weeks later it starts over');
});

test('with every problem solved and one type without any, both buttons bring problems of the other types',async t=>{
  const {root}=tempRoot(t,'boj-fetch-');
  for(const target_date of ['2027-02-28',null])for(const stuck of ['tries','spanning-trees'])for(const tier of ['bronze3','silver3','gold4'])for(const n of [3,6]){
    // Before a test all types count; without a date those of the steps from the learner's level on.
    const from=target_date?1:entryOrder(tierLevel(tier)),stepOf=c=>BOJ_STEPS.steps.find(s=>s.coding_test&&s.order>=from&&s.concepts.includes(c));
    const due=EXAM_TYPES.filter(c=>c!==stuck&&stepOf(c)),tagOf=c=>tagsOfType(c,stepOf(c)).find(tag=>problemConcepts({tags:[tag]}).includes(c));
    // 90 problems of each of these types, Bronze 5 to Gold 1, answered as solved.ac does.
    const all=due.flatMap((c,i)=>Array.from({length:90},(_,k)=>
      ({problemId:1000+100*i+k,titles:[{language:'ko',title:c+k}],level:1+k%15,solvedUserCount:9000-k,tags:[{key:tagOf(c)}]})));
    const get=async(_,{q})=>{
      const [,lo,hi]=/\*(\d+)\.\.(\d+)/.exec(q).map(Number),asked=[...q.matchAll(/#(\w+)/g)].map(m=>m[1]);
      const hits=all.filter(p=>p.level>=lo&&p.level<=hi&&asked.includes(p.tags[0].key)).sort((a,b)=>b.solvedUserCount-a.solvedUserCount);
      return {count:hits.length,items:hits.slice(0,50)};
    };
    const conceptCounts=Object.fromEntries(EXAM_TYPES.map(c=>[c,c===stuck?0:n]));
    const learner={solves:[],conceptCounts,profile:{purpose:'coding_test',solvedac_tier:tier,target_date,platform_scope:'baekjoon'}};
    const name=`${tier}, ${stuck} at 0, ${n} of each other, ${target_date??'no date'}`;
    const path=way=>join(root,[stuck,tier,n,way,target_date].join('-')+'.json'),day=d=>new Date(Date.parse('2026-12-27T03:00:00Z')+d*864e5);
    const types=file=>new Set(Object.values(loadBojCache(file).problems).flatMap(p=>p.tags)).size;
    const picks=file=>bojRecommendations({...learner,cache:loadBojCache(file),date:'2026-12-27'}).candidates.length;
    const plan=prefetchPlan({level:tierLevel(tier),purpose:'coding_test',everyType:Boolean(target_date),conceptCounts}),month=path('month'),press=path('press');
    for(let done=0;done<plan.groups.length;)({done}=await prefetchBoj({get,cachePath:month,plan,now:day(0)}));
    assert.ok(picks(month)>0&&types(month)>=due.length-1,`${name}: a month brings ${types(month)} types`);
    await refreshBojLane({...learner,get,cachePath:press,now:day(0)});assert.ok(picks(press)>0,`${name}: the first press brings a problem`);
    for(let d=1;d<21;d++)await refreshBojLane({...learner,get,cachePath:press,now:day(d)});
    assert.ok(types(press)>=due.length,`${name}: a press a day brings every type within three weeks, not ${types(press)} of ${due.length}`);
  }
});
