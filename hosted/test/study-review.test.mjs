// study-review-v1 (R47): the marked problem again from the next day, then a similar problem, then done. Made-up problems.
import test from 'node:test';
import {lineLevel} from '../mastery/site-level.mjs';
import {toCommonScale} from '../mastery/correspondence.mjs';
import assert from 'node:assert/strict';
import {catalogFromData} from '../mastery/catalog.mjs';
import {createJournalService,journalPlan} from '../mastery/journal.mjs';
import {planReviews,openReviews,reviewsPerDay,similarity,REVIEW_POLICY} from '../mastery/study-review.mjs';
import {appendLedger} from '../mastery/side-ledger.mjs';
import {putPreferences} from '../core/store.mjs';
import {normalizeProfile} from '../core/preferences.mjs';
import {BOJ_STEPS} from '../mastery/boj-lane.mjs';
import {createDatabase} from './helpers/d1.mjs';

const cf=(id,concepts,rating)=>({key:`codeforces:${id}`,platform:'codeforces',title:'CF '+id,url:`https://codeforces.com/problemset/problem/${id.slice(0,-1)}/A`,
  difficulty_kind:'cf_rating',difficulty_value:rating,tags:[],concepts:concepts.map(c=>({id:c,status:'approved'})),eligible:true,status:'active',access:'free'});
const ids=['greedy','graph-traversal','binary-search'];
const catalog=catalogFromData({version:'fx',concepts:ids.map(id=>({id,label:id})),
  problems:[cf('1A',['greedy'],1200),cf('2A',['greedy'],1300),cf('3A',['greedy'],1900),cf('4A',['graph-traversal'],1200),cf('5A',['greedy','graph-traversal','binary-search'],1200)]});
// 1000 is the marked one; 1001 and 1002 are similar, 1003 too hard, 1004 another concept, 1005 too rare for a coding test.
const boj=(level,tags,solved_count=100)=>({title:'B',level,tags,solved_count});
const cache={searches:{},problems:{1000:boj(10,['greedy']),1001:boj(11,['greedy'],50),1002:boj(11,['greedy'],900),
  1003:boj(14,['greedy'],9000),1004:boj(10,['bfs'],9000),1005:boj(10,['greedy','cactus'],9999)}};
let n=0;
const solve=(key,day,mark,extra={})=>({id:'a'+(++n),problem_key:key,outcome:'reported_completion',recorded_outcome:'reported_completion',occurred_at:day+'T03:00:00Z',recorded_at:day+'T03:00:00Z',
  study:{concepts:[],completed_on:day,review_needed:mark==='helped'?true:mark==='alone'?false:null,ai_help:null,title:key},...extra});
const profile=(purpose,extra={})=>normalizeProfile({purpose,answered_at:'2026-12-01T00:00:00Z',...extra});
const rows=(date,attempts,{purpose='coding_test',extra,...rest}={})=>planReviews({date,attempts,catalog,cache,profile:profile(purpose,extra),...rest});
const due=(...args)=>rows(...args).filter(r=>r.due).map(r=>[r.review_step,r.problem_key]);
const O='baekjoon:1000',S='baekjoon:1002';

test('the same problem from the next day until it is solved alone, then a similar one three days later, then done',()=>{
  const marked=solve(O,'2026-12-10','helped'),again=solve(O,'2026-12-11','alone');
  assert.deepEqual(due('2026-12-10',[marked]),[]);
  for(const day of ['2026-12-11','2026-12-12','2027-03-01'])assert.deepEqual(due(day,[marked]),[['same',O]],day);
  assert.deepEqual(due('2026-12-13',[marked,again]),[]);
  assert.deepEqual(due('2026-12-14',[marked,again]),[['similar',S]],'most solved of the closest ones');
  assert.deepEqual(rows('2027-03-01',[marked,again,solve(S,'2026-12-14','alone')]),[]);
});
test('helped again: from the next day once more',()=>{
  const a=[solve(O,'2026-12-10','helped'),solve(O,'2026-12-11','helped')];
  assert.deepEqual(due('2026-12-11',a),[]);assert.deepEqual(due('2026-12-12',a),[['same',O]]);
  const b=[...a,solve(O,'2026-12-12','alone'),solve(O,'2026-12-14','helped')];
  assert.deepEqual(due('2026-12-15',b),[['same',O]],'help at the last step starts over');
});
test('a solve nobody marked moves nothing, on the same day or later',()=>{
  const C='codeforces:2A',m=solve(C,'2026-12-10','helped'),sync=day=>({...solve(C,day,null),study:null,evidence_source:'platform_submission'});
  assert.deepEqual(due('2026-12-11',[m,{...sync('2026-12-10'),occurred_at:'2026-12-10T09:00:00Z'}]),[['same',C]],'a later sync of that day keeps the mark');
  assert.deepEqual(due('2026-12-12',[m,sync('2026-12-12')]),[],'not twice on one day');
  assert.deepEqual(due('2026-12-13',[m,sync('2026-12-12')]),[['same',C]]);
  assert.deepEqual(due('2026-12-14',[solve(O,'2026-12-10','helped'),solve(O,'2026-12-11','alone'),solve(S,'2026-12-14',null)]),[['similar','baekjoon:1001']],'an unmarked similar solve: another one');
  assert.deepEqual(rows('2026-12-14',[solve(O,'2026-12-10',null)]),[],'nothing marked, nothing to review');
});
test('the last mark of a day counts: taking the mark back ends the review',()=>{
  const a=[solve(O,'2026-12-10','helped'),{...solve(O,'2026-12-10','alone'),occurred_at:'2026-12-10T09:00:00Z'}];
  assert.deepEqual(rows('2026-12-20',a),[]);
});
test('a similar problem solved alone ends one review, from the first step too; a different one ends none',()=>{
  const m=solve(O,'2026-12-10','helped'),after=key=>rows('2026-12-20',[m,solve(key,'2026-12-12','alone')]).length;
  assert.equal(after('baekjoon:1001'),0);assert.equal(after('codeforces:1A'),0,'another site: same concept, near on the common scale');
  assert.equal(after('baekjoon:1003'),1,'too hard');assert.equal(after('baekjoon:1004'),1,'another concept');assert.equal(after('codeforces:5A'),1,'one concept of three');
  assert.equal(rows('2026-12-20',[m,solve(S,'2026-12-10','alone')]).length,1,'solved on the day of the mark');
  assert.equal(rows('2026-12-20',[solve(S,'2026-12-01','alone'),m]).length,1,'solved before the mark');
  const two=[m,solve('baekjoon:1001','2026-12-10','helped'),solve(S,'2026-12-12','alone')];
  assert.deepEqual(rows('2026-12-20',two).map(r=>r.review_of),[O],'one solve, one review: the closer one');
});
test('help on the similar problem hands the review over to that problem',()=>{
  const a=[solve(O,'2026-12-10','helped'),solve(O,'2026-12-11','alone'),solve(S,'2026-12-14','helped')];
  assert.deepEqual(rows('2026-12-15',a).map(r=>[r.review_step,r.problem_key,r.review_of]),[['same',S,S]]);
  const first=[solve(O,'2026-12-10','helped'),solve(S,'2026-12-14','helped')];
  assert.equal(rows('2026-12-15',first).length,2,'before the marked problem was solved alone, both stay');
});
test('without a similar problem the last check is the same problem once more',()=>{
  const lonely=[solve('baekjoon:1004','2026-12-10','helped'),solve('baekjoon:1004','2026-12-11','alone')],only={profile:profile('coding_test',{platform_scope:'baekjoon'})};
  assert.equal(rows('2026-12-14',lonely)[0].problem_key,'codeforces:4A','another site has one at the same level (R55)');
  const [row]=rows('2026-12-14',lonely,only);assert.deepEqual([row.review_step,row.problem_key,row.similar],['similar','baekjoon:1004',null]);
  assert.equal(rows('2026-12-20',[...lonely,solve('baekjoon:1004','2026-12-13','alone')]).length,1,'too early to end it');
  assert.deepEqual(rows('2026-12-20',[...lonely,solve('baekjoon:1004','2026-12-14','alone')]),[]);
  const unknown=[solve('leetcode:x','2026-12-10','helped'),solve('leetcode:x','2026-12-11','alone')];
  assert.deepEqual(due('2026-12-14',unknown),[['similar','leetcode:x']],'no known level: no guess');
});
test('similar problems come from the site the goal is about, inside its scope',()=>{
  const a=[solve(O,'2026-12-10','helped'),solve(O,'2026-12-11','alone')];
  const from=(purpose,extra,c=cache)=>planReviews({date:'2026-12-14',attempts:a,catalog,cache:c,profile:profile(purpose,extra)})[0].problem_key;
  assert.equal(from('coding_test'),S);assert.equal(from('contest'),'codeforces:1A');assert.equal(from('contest',{platform_scope:'baekjoon'}),'baekjoon:1005');
  assert.equal(from('fundamentals'),'baekjoon:1005','a rare tag is out of a coding test only');
  const b=[solve('codeforces:2A','2026-12-10','helped'),solve('codeforces:2A','2026-12-11','alone')];
  assert.equal(planReviews({date:'2026-12-14',attempts:b,catalog,cache:null,profile:profile('coding_test')})[0].problem_key,'codeforces:1A','no Baekjoon problem here yet');
  assert.deepEqual(planReviews({date:'2026-12-14',attempts:b,catalog,cache,profile:profile('coding_test',{platform_scope:'baekjoon'})}),[]);
});
test('a contest review of a Baekjoon problem: solved.ac levels from Silver 4 up, the common scale below (R47)',()=>{
  const ladder=catalogFromData({version:'fx2',concepts:ids.map(id=>({id,label:id})),
    problems:Array.from({length:28},(_,i)=>cf(`${100+i}A`,['greedy'],800+100*i))});
  const at=(level,purpose)=>planReviews({date:'2026-12-14',attempts:[solve(O,'2026-12-10','helped'),solve(O,'2026-12-11','alone')],catalog:ladder,
    cache:{searches:{},problems:{1000:boj(level,['greedy'])}},profile:purpose?profile(purpose):null})[0];
  const ratings=ladder.problems;
  for(const purpose of ['contest','fundamentals',null])for(let level=1;level<=30;level++){
    const row=at(level,purpose),name=purpose+' level '+level;
    if(level>=7){assert.equal(lineLevel(ratings.get(row.problem_key)),Math.min(28,level),name+': 3500 is the hardest there is');continue;}
    const want=toCommonScale('baekjoon',level)?.value??null,off=p=>Math.abs(p.difficulty_value-want);
    const near=[...ratings.values()].some(p=>off(p)<=200);
    assert.equal(row.problem_key!==O,near,name);if(near)assert.ok(off(ratings.get(row.problem_key))<=50,name);
  }
  let last=0;for(let level=7;level<=30;level++){
    const now=ratings.get(at(level,'contest').problem_key).difficulty_value;assert.ok(now>=last,'a harder problem never brings an easier one');last=now;
  }
  for(const purpose of ['coding_test','contest'])assert.equal(ratings.get(at(14,purpose).problem_key).difficulty_value,1800,'202 + 116.1 × 14 = 1827');
});
test('while the same problem is due, a similar one is offered next to it; solving it counts even when it only shares the offer',()=>{
  const m=solve(O,'2026-12-10','helped'),[row]=rows('2026-12-11',[m]);
  assert.deepEqual([row.problem_key,row.similar.problem_key,row.review_policy],[O,S,REVIEW_POLICY]);
  const offered=[{date:'2026-12-11',slots:[{...row,similar:{problem_key:'baekjoon:1004'}}]}],done=solve('baekjoon:1004','2026-12-12','alone');
  assert.equal(openReviews({attempts:[m,done],catalog,cache}).reviews.length,1);
  assert.equal(openReviews({attempts:[m,done],catalog,cache,priorPlans:offered}).reviews.length,0);
});
test('two reviews never offer one problem, the latest day comes first, and only as many as fit look for one',()=>{
  const a=[solve(O,'2026-12-09','helped'),solve('baekjoon:1001','2026-12-10','helped')],list=rows('2026-12-20',a);
  assert.deepEqual(list.map(r=>r.problem_key),['baekjoon:1001',O]);assert.deepEqual(list.map(r=>r.similar?.problem_key??null),[S,'codeforces:1A']);
  assert.deepEqual(rows('2026-12-20',a,{limit:0}).map(r=>r.similar),[null,null]);
});
test('the learner sets the days, the number a day and the order; what ended a review stays ended (R49)',()=>{
  const m=solve(O,'2026-12-10','helped'),alone=solve(O,'2026-12-11','alone'),from=(attempts,settings)=>rows('2026-12-31',attempts,{settings}).map(r=>r.due_from);
  assert.deepEqual([from([m],{}),from([m],{same_after:7})],[['2026-12-11'],['2026-12-17']]);
  assert.deepEqual([from([m,alone],{}),from([m,alone],{similar_after:30})],[['2026-12-14'],['2027-01-10']]);
  const hard='baekjoon:1003',ended=[solve(hard,'2026-12-10','helped'),solve(hard,'2026-12-11','alone'),solve(hard,'2026-12-14','alone')];
  for(const similar_after of [3,30])assert.deepEqual(from(ended,{similar_after}),[],'a longer wait reopens nothing');
  const three=[solve(O,'2026-12-10','helped'),solve('baekjoon:1004','2026-12-11','helped'),solve(hard,'2026-12-12','helped')];
  const today=(options,attempts=three)=>rows('2026-12-20',attempts,options).filter(r=>r.today).map(r=>r.review_of);
  assert.deepEqual(today({limit:2}),[hard,'baekjoon:1004']);assert.deepEqual(today({limit:2,settings:{order:'waiting'}}),[O,'baekjoon:1004']);
  assert.deepEqual(today({limit:0}),[]);assert.equal(rows('2026-12-20',three,{limit:0}).length,3,'still open, only not today');
  // One of today's two is done: one is left. The pile does not refill the day.
  for(const mark of ['alone','helped','failed'])
    assert.deepEqual(today({limit:2},[...three,mark==='failed'?{...solve(hard,'2026-12-20',null),outcome:'failed',recorded_outcome:'failed'}:solve(hard,'2026-12-20',mark)]),['baekjoon:1004'],mark);
  assert.deepEqual([reviewsPerDay({weekday_minutes:60}),reviewsPerDay({weekday_minutes:60,review:{per_day:null}}),reviewsPerDay({weekday_minutes:60,review:{per_day:5}}),
    reviewsPerDay({weekday_minutes:60,review:{per_day:0}})],[2,2,5,0]);
});
test('similarity needs both levels; two Baekjoon problems compare solved.ac levels',()=>{
  const p=(key,native,common,concepts=['greedy'])=>({key,native,common,concepts,
    level:key.startsWith('baekjoon:')?native:lineLevel({platform:'codeforces',difficulty_kind:'cf_rating',difficulty_value:native})});
  assert.ok(similarity(p('baekjoon:1',10,1092),p('baekjoon:2',12,1154)));assert.equal(similarity(p('baekjoon:1',10,1092),p('baekjoon:2',13,1185)),null);
  assert.ok(similarity(p('baekjoon:1',10,1092),p('codeforces:1A',1200,1200)));assert.equal(similarity(p('baekjoon:1',null,null),p('codeforces:1A',1200,1200)),null);
  assert.equal(similarity(p('baekjoon:1',10,1092,[]),p('baekjoon:2',10,1092,[])),null);
  assert.ok(similarity(p('codeforces:1A',1400,1400),p('codeforces:2A',1600,1600)));
  assert.equal(similarity(p('codeforces:1A',1400,1400),p('codeforces:2A',1601,1601)),null);
});
test('the daily plan: a new pick is never the problem a review uses; engine-3 keeps its own queue',()=>{
  const tags=[...new Set(BOJ_STEPS.steps.flatMap(s=>s.query_tags))],more={searches:{},problems:{...cache.problems,...Object.fromEntries(tags.map((t,i)=>[3000+i,boj(11,[t])]))}};
  const attempts=[solve(O,'2026-12-10','helped')];
  const plan=(progressionVersion,date='2026-12-11')=>journalPlan({date,now:date+'T03:00:00Z',ledger:{attempts,rating_observations:[]},catalog,priorPlans:[],progressionVersion,
    preferences:{weekday_minutes:60,learner_profile:profile('contest',{platform_scope:'baekjoon',solvedac_tier:'gold5'})},boj:more});
  const slots=plan('engine-4').slots,used=slots.filter(s=>s.kind==='review').flatMap(s=>[s.problem_key,s.similar.problem_key]);
  assert.equal(used.length,2);assert.ok(slots.some(s=>s.kind!=='review'));assert.ok(slots.filter(s=>s.kind!=='review').every(s=>!used.includes(s.problem_key)));
  assert.deepEqual(plan('engine-4','2026-12-10').slots.filter(s=>s.kind==='review'),[]);
  assert.equal(plan('engine-3','2026-12-10').slots[0].problem_key,O);
});
test('through the stored log: marked, solved alone, similar one solved alone',async t=>{
  const db=createDatabase();t.after(()=>db.close());let i=0;
  await putPreferences(db,'owner',{learner_profile:profile('coding_test',{solvedac_tier:'gold5'})});
  const service=createJournalService({db,progressionVersion:'engine-4',catalogProvider:()=>catalog,bojCache:()=>cache});
  const log=async(key,day,review_needed)=>appendLedger(db,'owner',{git_observations:[{schema_version:1,entry_id:'g'+(++i),learner_id:'owner',
    occurred_at:day+'T03:00:00.000000Z',recorded_at:day+'T03:00:00.000000Z',source:'git',supersedes:null,
    payload:{problem_key:key,outcome:'reported_completion',hints:null,activity_type:'practice',transfer_from:null,self_minutes:null,trailers:{},repo_id:'fx',sha:'a'.repeat(40),path:'x.md',
      study:{title:key,url:null,record_date:day,completed_on:day,concepts:[],difficulty:null,review_needed,ai_help:null}}}]});
  const view=async day=>{const v=await service.view('owner',new Date(day+'T05:00:00Z'));
    return {today:v.plan.slots.filter(s=>s.kind==='review').map(s=>s.problem_key),next:v.upcoming.map(r=>[r.date,r.problem_key])};};
  await log(O,'2026-12-10',true);assert.deepEqual(await view('2026-12-10'),{today:[],next:[['2026-12-11',O]]});
  assert.deepEqual((await view('2026-12-11')).today,[O]);
  await log(O,'2026-12-11',false);assert.deepEqual((await view('2026-12-11')).today,[]);assert.deepEqual((await view('2026-12-14')).today,[S]);
  await log(S,'2026-12-14',false);assert.deepEqual(await view('2026-12-14'),{today:[],next:[]});
});
test('a Baekjoon record without a title gets its name from the problems on this computer, in records, corrections and chosen reviews',async t=>{
  const db=createDatabase();t.after(()=>db.close());const day='2026-12-10';
  const named={searches:{},problems:{...cache.problems,1000:{...cache.problems[1000],title:'분수찾기'}}};
  await putPreferences(db,'owner',{learner_profile:profile('coding_test',{solvedac_tier:'gold5'}),
    review_targets:[{date:day,problem_key:O},{date:day,problem_key:'baekjoon:9999'},{date:day,problem_key:'codeforces:1A'}]});
  const record=(id,key,title=null,supersedes=null)=>({schema_version:1,entry_id:id,learner_id:'owner',occurred_at:day+'T03:00:00.000000Z',recorded_at:day+'T03:00:00.000000Z',
    source:'git',supersedes,payload:{problem_key:key,outcome:'reported_completion',hints:null,activity_type:'practice',transfer_from:null,self_minutes:null,trailers:{},
      repo_id:'fx',sha:'a'.repeat(40),path:'x.md',study:{title,url:null,record_date:day,completed_on:day,concepts:[],difficulty:null,review_needed:true,ai_help:null}}});
  await appendLedger(db,'owner',{git_observations:[record('old',O),record('new',O,null,'old'),record('own',S,'내가 쓴 제목'),record('unknown','baekjoon:9999')]});
  const view=bojCache=>createJournalService({db,progressionVersion:'engine-4',catalogProvider:()=>catalog,bojCache}).view('owner',new Date('2026-12-11T05:00:00Z'));
  const v=await view(()=>named),titles=Object.fromEntries(v.days.flatMap(d=>d.entries).filter(e=>e.type==='attempt').map(e=>[e.id,e.title]));
  assert.deepEqual(titles,{old:'분수찾기',new:'분수찾기',own:'내가 쓴 제목',unknown:'baekjoon:9999'});
  assert.deepEqual(v.review_selections.map(r=>[r.title,r.url]),[['분수찾기','https://www.acmicpc.net/problem/1000'],['baekjoon:9999',null],
    ['CF 1A','https://codeforces.com/problemset/problem/1/A']]);
  assert.equal(v.reviews.normal.find(r=>r.problem_key===O).title,'분수찾기');
  assert.equal((await view(null)).review_selections[0].title,O,'nothing received yet');
});
test('saving the review settings makes a new plan with other reviews and the same new problem; the old settings give the old plan back (R49)',async t=>{
  // Every Baekjoon problem at hand is one a review may offer, so fewer reviews free problems the pick would like as well.
  const start=async (first,{scope={},marked=[2000,2001,2002,2003],level=i=>10+i%3}={})=>{
    const many={searches:{},problems:Object.fromEntries(Array.from({length:24},(_,i)=>[String(2000+i),boj(level(i),['brute'],900-i)]))};
    const db=createDatabase();t.after(()=>db.close());const now=new Date('2026-12-14T05:00:00Z');
    const service=createJournalService({db,progressionVersion:'engine-4',catalogProvider:()=>catalog,bojCache:()=>many});
    const set=review=>putPreferences(db,'owner',{weekday_minutes:120,learner_profile:profile('coding_test',{solvedac_tier:'gold5',...scope}),review});
    const day='2026-12-10',study=key=>({title:key,url:null,record_date:day,completed_on:day,concepts:[],difficulty:null,review_needed:true,ai_help:null});
    await set(first);await appendLedger(db,'owner',{git_observations:marked.map(id=>({schema_version:1,entry_id:'m'+id,learner_id:'owner',
      occurred_at:day+'T03:00:00Z',recorded_at:day+'T03:00:00Z',source:'git',supersedes:null,payload:{problem_key:'baekjoon:'+id,outcome:'reported_completion',hints:null,
        activity_type:'practice',transfer_from:null,self_minutes:null,trailers:{},repo_id:'fx',sha:'a'.repeat(40),path:'x.md',study:study('baekjoon:'+id)}}))});
    const seen=async()=>{const {plan}=await service.view('owner',now),of=review=>plan.slots.filter(s=>(s.kind==='review')===review);
      return {id:plan.snapshot_id,reviews:of(true).length,offered:of(true).map(s=>s.similar?.problem_key),next:of(false).map(s=>s.problem_key),
        first:plan.progression.next.problem_key,list:plan.progression.recommendation_candidates.map(r=>r.problem_key)};};
    return {set,seen,limit:time_limits=>putPreferences(db,'owner',{time_limits})};
  };
  const {set,seen,limit}=await start({});
  const auto=await seen();assert.equal(auto.reviews,4);assert.deepEqual(await seen(),auto,'nothing changed: the same plan');
  await limit({gold:30});assert.deepEqual(await seen(),auto,'a time limit reaches the timer only (R53)');
  for(const [review,count] of [[{per_day:1},1],[{per_day:0},0],[{same_after:14},0],[{per_day:3,order:'waiting'},3]]){
    await set(review);const p=await seen();
    assert.equal(p.reviews,count,JSON.stringify(review));assert.notEqual(p.id,auto.id);assert.deepEqual([p.next,p.first],[auto.next,auto.first],'the new problem stays');
    assert.ok(!p.offered.some(k=>p.next.includes(k)||p.list.includes(k)),'no problem twice');
  }
  await set({});assert.equal((await seen()).id,auto.id);
  // From a pause back to reviews: the new problem was chosen first, so no review may offer it.
  // At one level the most solved problem left is what both would take.
  const paused=await start({per_day:0},{scope:{platform_scope:'baekjoon'},marked:[2000],level:()=>11}),before=await paused.seen();
  assert.deepEqual([before.reviews,before.next],[0,['baekjoon:2001']]);
  await paused.set({per_day:4});const after=await paused.seen();
  assert.deepEqual([after.reviews,after.next,after.offered],[1,['baekjoon:2001'],['baekjoon:2002']]);assert.ok(!after.list.includes('baekjoon:2002'));
});
