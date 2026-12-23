// B8 Baekjoon lane: step order, solved.ac level scale, coding-test band and rare-tag exclusion (R29–R30).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {tierLevel,levelName,bojLevel,levelWindow,levelBands,nextSteps,planBojLane,BOJ_STEPS} from '../mastery/boj-lane.mjs';
import {SOLVEDAC_TAG_MAP} from '../mastery/solvedac-tags.mjs';
import {refreshBojLane,createSolvedAcFetch,loadBojCache} from '../solvedac-boj.mjs';

test('solved.ac tiers map to their own 1–30 level scale and back',()=>{
 assert.equal(tierLevel('bronze5'),1);assert.equal(tierLevel('silver3'),8);assert.equal(tierLevel('gold1'),15);assert.equal(tierLevel('platinum4'),17);assert.equal(tierLevel('ruby1'),30);
 assert.equal(tierLevel('unrated'),0);assert.equal(tierLevel('silver6'),null);
 assert.equal(levelName(8),'Silver III');assert.equal(levelName(17),'Platinum IV');
});

test('BOJ step order keeps all 75 sections, no problem lists, and valid tag keys',()=>{
 assert.equal(BOJ_STEPS.steps.length,75);assert.deepEqual(BOJ_STEPS.steps.map(s=>s.order),[...Array(75).keys()].map(i=>i+1));
 assert.equal(new Set(BOJ_STEPS.steps.map(s=>s.step)).size,75);
 for(const s of BOJ_STEPS.steps){assert.deepEqual(Object.keys(s).sort(),['coding_test','concepts','order','query_tags','step','title']);for(const t of s.query_tags)assert.match(t,/^[a-z0-9_]+$/);}
 assert.equal(BOJ_STEPS.steps[0].title,'문법 1. 입출력과 사칙연산');assert.equal(BOJ_STEPS.steps.find(s=>s.step===36).coding_test,false,'network flow is beyond coding tests');
});

test('level estimate: recorded solves (≥3 known levels) > survey tier > labelled default',()=>{
 const cache={1:{level:8},2:{level:10},3:{level:12},4:{level:null}};
 assert.deepEqual(bojLevel({solves:[{id:'1'},{id:'2'},{id:'3'}],cache,profile:{solvedac_tier:'bronze1'}}),{level:10,source:'recorded_solves',n:3});
 assert.deepEqual(bojLevel({solves:[{id:'1'},{id:'4'}],cache,profile:{solvedac_tier:'silver2'}}),{level:9,source:'self_report',n:1});
 assert.equal(bojLevel({solves:[],cache,profile:null}).source,'default');
});

test('window spreads four levels below to two above; coding_test never goes above Platinum 5',()=>{
 assert.deepEqual(levelWindow(8,'coding_test'),{lo:4,hi:10},'Silver III → Bronze II – Silver I');
 assert.deepEqual(levelWindow(2,'coding_test'),{lo:1,hi:4});
 assert.deepEqual(levelWindow(16,'coding_test'),{lo:12,hi:16});
 assert.deepEqual(levelWindow(20,'coding_test'),{lo:16,hi:16});
 assert.deepEqual(levelWindow(16,'contest'),{lo:12,hi:18});
 assert.deepEqual(levelBands(levelWindow(8,'coding_test'),8).map(b=>[b.lo,b.hi,b.role]),[[4,5,'warmup'],[6,8,'current'],[9,10,'stretch']]);
});

test('picks spread over levels instead of five of one tier',()=>{
 const profile={purpose:'coding_test',solvedac_tier:'silver3'},conceptCounts={implementation:9,'string-processing':9,'number-theory':9,geometry:9,'search-enumeration':9,sorting:9};
 const plan=planBojLane({profile,conceptCounts}),cache={},results={};let id=100;
 for(const q of plan.queries.filter(q=>q.step===plan.steps[0].step)){const band=plan.bands.find(b=>b.role===q.role);results[q.query]=[];
  for(let level=band.lo;level<=band.hi;level++)for(let k=0;k<3;k++){cache[id]={title:'P'+id,level,tags:['set'],solved_count:level===9?99999:1000};results[q.query].push(String(id++));}}
 const levels=planBojLane({profile,conceptCounts,cache,results}).candidates.map(c=>c.level);
 assert.equal(levels.length,5);assert.equal(levels[0],4);assert.equal(levels.at(-1),10);assert.ok(new Set(levels).size===5,levels.join());
});

test('next steps follow BOJ order and skip covered or non-coding-test sections',()=>{
 const first=nextSteps({conceptCounts:{},purpose:'coding_test'});
 assert.deepEqual(first.map(s=>s.title),['문법 1. 입출력과 사칙연산','문법 2. 조건문']);
 const later=nextSteps({conceptCounts:{implementation:5,'string-processing':3,'number-theory':4,geometry:3,'search-enumeration':3,sorting:3},purpose:'coding_test'});
 assert.equal(later[0].title,'집합과 맵');
 const all=Object.fromEntries(BOJ_STEPS.steps.flatMap(s=>s.concepts).map(c=>[c,9]));
 assert.deepEqual(nextSteps({conceptCounts:all,purpose:'coding_test'}),[]);
});

test('candidates: unsolved, inside the window, rare tags and non-core concepts excluded for coding_test',()=>{
 const rare=SOLVEDAC_TAG_MAP.rare_tags.keys[0];
 const profile={purpose:'coding_test',solvedac_tier:'silver3'},conceptCounts={implementation:9,'string-processing':9,'number-theory':9,geometry:9,'search-enumeration':9,sorting:9};
 const plan=planBojLane({profile,conceptCounts});
 assert.equal(plan.steps[0].title,'집합과 맵');assert.deepEqual(plan.queries.filter(q=>q.step===plan.steps[0].step).map(q=>q.query),['(#set|#hashset) *4..5','(#set|#hashset) *6..8','(#set|#hashset) *9..10']);
 const cache={10:{title:'A',level:9,tags:['set','hashset'],solved_count:900},11:{title:'B',level:9,tags:['set',rare],solved_count:5000},12:{title:'C',level:14,tags:['set'],solved_count:100},13:{title:'D',level:8,tags:['set'],solved_count:20},14:{title:'E',level:9,tags:['set','flow'],solved_count:10}};
 const result=planBojLane({profile,conceptCounts,cache,solves:[{id:'13'}],results:{[plan.queries[2].query]:['10','11','12','13','14']}});
 const ids=result.candidates.map(c=>c.id);
 assert.ok(ids.includes(10));assert.ok(!ids.includes(11),'rare tag');assert.ok(!ids.includes(12),'outside window');assert.ok(!ids.includes(13),'already solved');
 assert.equal(result.candidates[0].url,'https://www.acmicpc.net/problem/10');assert.match(result.candidates[0].reason,/설문 티어/);
 if(!result.tag_map_active)assert.ok(ids.includes(14),'without an approved map concepts are unknown, not guessed');
});

test('refresh: only solved.ac (never acmicpc.net), capped lookups, local cache without statements',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'boj-cache-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const urls=[];
 const fetcher=async(url,opts)=>{urls.push(url);assert.equal(opts.headers['x-client-id'],'id');
  if(url.includes('/problems/1000?'))return new Response(JSON.stringify({problemId:1000,titles:[{language:'ko',title:'A+B'}],level:1,tags:[{key:'impl'},{key:'arithmetic'}],solvedUserCount:300000,description:'should not be stored'}));
  if(url.includes('/problems?'))return new Response(JSON.stringify({total:1,problems:[{problemId:2557,titles:[{language:'ko',title:'Hello World'}],level:1,tags:[{key:'impl'}],solvedUserCount:400000}]}));
  return new Response('{}',{status:404});};
 const get=createSolvedAcFetch({env:{SOLVED_AC_CLIENT_ID:'id',SOLVED_AC_CLIENT_SECRET:'secret'},fetcher});
 assert.equal(createSolvedAcFetch({env:{}}),null);
 const path=join(dir,'cache.json');
 const out=await refreshBojLane({get,cachePath:path,solves:[{id:'1000',date:'2026-12-09'}],profile:{purpose:'coding_test'},conceptCounts:{}});
 assert.ok(urls.every(u=>u.startsWith('https://solved.ac/api/v4/')));assert.equal(out.calls.metadata,1);assert.equal(out.calls.search,6,'two steps × three level bands');
 const raw=readFileSync(path,'utf8');assert.ok(!raw.includes('should not be stored'));
 assert.deepEqual(loadBojCache(path).problems['1000'].tags,['impl','arithmetic']);
 await assert.rejects(refreshBojLane({get:null,cachePath:path,solves:[],profile:null}),/credentials/);
});

test('refresh: a problem recorded as not solved gets its level too, so it counts; an unknown one is asked for once a day',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'boj-cache-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const asked=[],now=new Date('2026-12-23T03:00:00Z'),get=async path=>{asked.push(path);if(path==='/problems/99999')throw new Error('solved.ac 404');
  return path==='/problems'?{total:0,problems:[]}:{problemId:Number(path.split('/').pop()),titles:[],level:4,tags:[],solvedUserCount:1};};
 const press=()=>refreshBojLane({get,cachePath:join(dir,'boj.json'),solves:[],records:[{id:'1001',date:'2026-12-22',y:0},{id:'99999',date:'2026-12-22',y:0}],
  profile:{purpose:'coding_test',solvedac_tier:'silver3'},conceptCounts:{},now});
 const first=await press();assert.equal(first.calls.metadata,2);assert.ok(first.level.level<8,'missing a Bronze 2 problem lowers a Silver 3 start');
 assert.equal((await press()).calls.metadata,0);assert.equal(asked.filter(p=>p.startsWith('/problems/')).length,2);
});

test('R29: confidence 1–5 shifts only a self-reported start; recorded solves are not shifted',async()=>{
 const {CONFIDENCE_OFFSET,entryOrder}=await import('../mastery/boj-lane.mjs');
 assert.deepEqual(Object.keys(CONFIDENCE_OFFSET),['1','2','3','4','5']);
 const silver1={purpose:'coding_test',solvedac_tier:'silver1'};
 assert.equal(bojLevel({profile:{...silver1,self_level:3}}).level,10);
 const rusty=bojLevel({profile:{...silver1,self_level:1}});assert.deepEqual([rusty.level,rusty.confidence,rusty.offset],[5,1,-5]);
 const cache={1:{level:12},2:{level:12},3:{level:12}};
 assert.equal(bojLevel({solves:[{id:'1'},{id:'2'},{id:'3'}],cache,profile:{...silver1,self_level:1}}).level,12);
 // A returning Silver I at confidence 1 restarts near the basics; at 3 it skips the grammar steps.
 const back=planBojLane({profile:{...silver1,self_level:1}}),ok=planBojLane({profile:{...silver1,self_level:3}});
 assert.equal(back.entry.order,1);assert.equal(back.steps[0].title,'문법 1. 입출력과 사칙연산');
 assert.equal(ok.entry.order,12);assert.equal(ok.steps[0].title,'브루트 포스');
 assert.equal(entryOrder(1),1);assert.equal(entryOrder(20),27);
});

test('R32: community correspondence is a labelled cold-start prior both ways',async()=>{
 const {ratingPriorFromLevel,levelFromRating,CORRESPONDENCE}=await import('../mastery/correspondence.mjs');
 assert.equal(CORRESPONDENCE.rows.length,8);
 for(let l=1;l<=31;l++)assert.equal(CORRESPONDENCE.rows.filter(r=>l>=r.level[0]&&l<=r.level[1]).length,1,'level '+l+' in exactly one row');
 const gold1=ratingPriorFromLevel('codeforces',15);assert.equal(gold1.source,'community_correspondence');assert.equal(gold1.mean,1300);assert.ok(gold1.sd>=350);
 assert.equal(ratingPriorFromLevel('atcoder',15).mean,600);assert.equal(ratingPriorFromLevel('baekjoon',15),null);
 assert.deepEqual(levelFromRating('codeforces',1500),{level:17,row:'Platinum V – Platinum IV'});
 const viaCf=bojLevel({profile:{purpose:'coding_test',self_ratings:{codeforces:1500}}});assert.deepEqual([viaCf.level,viaCf.source,viaCf.from],[17,'community_correspondence','codeforces']);
 assert.equal(bojLevel({profile:{solvedac_tier:'gold4',self_ratings:{codeforces:1500}}}).source,'self_report','a stated tier wins');
 const {priorFor}=await import('../mastery/calibration.mjs');
 assert.equal(priorFor('codeforces',[],null,gold1).source,'community_correspondence');
 assert.equal(priorFor('codeforces',[],1100,gold1).source,'self_report','self-reported rating wins');
});

test('R33: solved.ac level converts per level, labelled, native kept, monotone',async()=>{
 const {convertLevel,CONVERSION_METHOD}=await import('../mastery/correspondence.mjs');
 const s5=convertLevel('codeforces',6),s1=convertLevel('codeforces',10);
 assert.deepEqual([s5.source,s5.method,s5.native],['converted',CONVERSION_METHOD,{scale:'solvedac_level',value:6}]);
 assert.ok(s1.value>s5.value,'Silver I above Silver V (no longer one band)');
 assert.ok(s5.value>=800&&convertLevel('codeforces',13).value<1200,'Bronze–Gold III stays inside the owner row 800–1199');
 for(const p of ['codeforces','atcoder'])for(let l=2;l<=31;l++)assert.ok(convertLevel(p,l).value>convertLevel(p,l-1).value,p+' level '+l+' strictly above '+(l-1));
 assert.ok(s5.band[0]<s5.value&&s5.band[1]>s5.value);
 assert.equal(convertLevel('baekjoon',6),null);assert.equal(convertLevel('codeforces',0),null);
});

test('coding_test scope for BOJ is the coding_test step concepts (implementation included, flow excluded)',async()=>{
 const {CODING_TEST_CONCEPTS}=await import('../mastery/boj-lane.mjs');
 for(const c of ['implementation','number-theory','geometry','stacks-queues'])assert.ok(CODING_TEST_CONCEPTS.has(c),c);
 const plan=planBojLane({profile:{purpose:'coding_test',solvedac_tier:'silver1',self_level:1}});
 const q=plan.queries[0].query,cache={1157:{title:'단어 공부',level:5,tags:['impl','string'],solved_count:90000}};
 assert.deepEqual(planBojLane({profile:{purpose:'coding_test',solvedac_tier:'silver1',self_level:1},cache,results:{[q]:['1157']}}).candidates.map(c=>c.id),[1157]);
});
test('bojStepOf picks the section sharing most tags, then the more specific and later one; null without a match',async()=>{
 const {bojStepOf}=await import('../mastery/boj-lane.mjs');
 assert.equal(bojStepOf(['backtrack','brute','set']).title,'백트래킹');
 assert.equal(bojStepOf(['dijkstra']).title,'그래프 3. 최단 경로');
 assert.equal(bojStepOf(['no-such-tag']),null);assert.equal(bojStepOf([]),null);
});

test('pressing 추천 새로 받기 again the same day asks solved.ac nothing; a day later it asks again',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'boj-reuse-'));let asked=0;
 const get=async()=>{asked++;return {total:1,problems:[{problemId:1874,titles:[{language:'ko',title:'스택 수열'}],level:9,tags:[{key:'stack'}],solvedUserCount:4}]};};
 const press=hour=>refreshBojLane({get,cachePath:join(dir,'boj.json'),solves:[],profile:{purpose:'coding_test'},conceptCounts:{},now:new Date(Date.UTC(2026,11,16,hour))});
 try{
  const first=await press(1),sent=asked;assert.ok(sent>0);assert.equal(first.calls.search,sent);
  for(let i=0;i<20;i++){const again=await press(2);assert.equal(again.calls.search,0);assert.equal(again.calls.reused,sent);assert.deepEqual(again.candidates,first.candidates);}
  assert.equal(asked,sent);await press(26);assert.equal(asked,2*sent);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
