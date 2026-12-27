// R55: a coding-test learner on several sites gets Baekjoon and Codeforces/AtCoder problems of the same types and levels at
// random, and Baekjoon alone while in Bronze. Problems and records are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogFromData} from '../mastery/catalog.mjs';
import {journalPlan} from '../mastery/journal.mjs';
import {normalizeProfile} from '../core/preferences.mjs';
import {levelReader} from '../mastery/boj-lane-v4.mjs';
import {bojRecords,shuffleSites} from '../mastery/boj-plan.mjs';
import {prefetchPlan} from '../mastery/boj-prefetch.mjs';
import {similarity} from '../mastery/study-review.mjs';
import {bojRecommendations} from '../solvedac-boj.mjs';
import {filledElsewhere,siteLevel,siteProblems} from '../mastery/site-level.mjs';

const date='2026-12-25',at='2026-12-25T00:00:00Z';
const problem=(key,rating,types,extra={})=>{const [platform,id]=key.split(':'),cf=platform==='codeforces';return {key,platform,title:'T'+id,
  url:cf?`https://codeforces.com/problemset/problem/${parseInt(id)}/A`:`https://atcoder.jp/contests/${id}/tasks/${id}_1`,
  difficulty_kind:cf?'cf_rating':'atc_irt',difficulty_value:rating,tags:[],
  concepts:types.map(t=>({id:t,status:'approved'})),eligible:true,status:'active',access:'free',...extra};};
const catalog=catalogFromData({version:'fx',concepts:[{id:'implementation',label:'implementation'},{id:'flow',label:'flow'}],problems:[
  ...Array.from({length:8},(_,i)=>problem(`codeforces:${1+i}A`,800+i*100,['implementation'])),problem('codeforces:90A',1100,['flow']),problem('codeforces:91A',1100,[]),
  problem('codeforces:92A',3000,['implementation'])]});
const cache={problems:Object.fromEntries(Array.from({length:21},(_,i)=>[String(2000+i),{title:'P'+i,level:4+i%7,tags:['impl'],solved_count:1000+i}])),searches:{}};
const profile=extra=>normalizeProfile({purpose:'coding_test',solvedac_tier:'silver3',answered_at:at,...extra});
const plan=(p,{attempts=[],priorPlans=[],boj=cache}={})=>journalPlan({date,now:at,ledger:{attempts,rating_observations:[]},catalog,priorPlans,progressionVersion:'engine-4',
  preferences:{weekday_minutes:120,learner_profile:p},boj});
const first=p=>p.slots.find(s=>s.kind!=='review'),site=row=>row.problem_key.split(':')[0];
const day=(d,key)=>({date:d,slots:[{problem_key:key,kind:'practice'}]});

test('level: the measured line, whole levels, and nothing outside Silver 4 – Platinum 5',()=>{
  const of=r=>siteLevel(problem('codeforces:1A',r,['implementation']));
  assert.deepEqual([800,900,1000,1100,1200,1500,2000,2100,2200].map(of),[null,null,7,8,9,11,15,16,null]);
  assert.equal(siteLevel({...problem('atcoder:abc1',400,[]),atc_experimental:true}),null);
  assert.equal(siteLevel({platform:'leetcode',difficulty_kind:'lc_level',difficulty_value:2}),null);
});

test('only problems with a level and types of Korean coding tests are used',()=>{
  assert.deepEqual(siteProblems(catalog).map(p=>[p.key,p.level]),[['codeforces:3A',7],['codeforces:4A',8],['codeforces:5A',9],['codeforces:6A',9],['codeforces:7A',10],['codeforces:8A',11]]);
});

test('the sites come at random, the same all day; the native difficulty stays beside the converted level',()=>{
  const on=d=>journalPlan({date:d,now:d+'T03:00:00.000Z',ledger:{attempts:[],rating_observations:[]},catalog,priorPlans:[],progressionVersion:'engine-4',
    preferences:{weekday_minutes:120,learner_profile:profile()},boj:cache});
  const days=Array.from({length:40},(_,i)=>new Date(Date.parse('2026-12-25')+i*864e5).toISOString().slice(0,10)),plans=days.map(on);
  const sites=plans.map(p=>site(first(p)));
  assert.deepEqual([...new Set(sites)].sort(),['baekjoon','codeforces']);assert.ok(sites.some((s,i)=>s===sites[i+1]),'not in turn');
  assert.equal(first(on(days[0])).problem_key,first(plans[0]).problem_key,'made again on the same day');
  const pick=first(plans[sites.indexOf('codeforces')]);
  assert.equal(pick.problem_key,'codeforces:4A','level 8, where the learner stands');
  assert.deepEqual([pick.difficulty,pick.converted],[1100,{level:8,method:'site-level-v1'}]);assert.match(pick.reason,/Codeforces 1100 \(Silver III쯤\)/);
  assert.deepEqual(Object.keys(pick.components),['S','L']);assert.equal(pick.estimate.p,null);
  for(const p of plans)assert.equal(p.slots.filter(s=>s.kind!=='review').length,1,'one new problem a day, as before');
});

test('Bronze: new problems, the dashboard list and the month come from Baekjoon alone; other sites join from Silver 5',()=>{
  const others=siteProblems(catalog),days=Array.from({length:20},(_,i)=>new Date(Date.parse(date)+i*864e5).toISOString().slice(0,10));
  const sites=(tier,boj=cache)=>new Set(days.flatMap(d=>journalPlan({date:d,now:d+'T03:00:00.000Z',ledger:{attempts:[],rating_observations:[]},catalog,priorPlans:[],
    progressionVersion:'engine-4',preferences:{weekday_minutes:120,learner_profile:profile({solvedac_tier:tier})},boj}).progression.recommendation_candidates.map(site)));
  const listed=tier=>new Set(bojRecommendations({cache,solves:[],profile:profile({solvedac_tier:tier}),conceptCounts:{},date,others}).candidates.map(site));
  for(const of of [sites,listed]){assert.deepEqual([...of('bronze1')],['baekjoon']);assert.deepEqual([...of('silver5')].sort(),['baekjoon','codeforces']);}
  assert.deepEqual([...sites('bronze1',{problems:{},searches:{}})],['codeforces'],'with no Baekjoon problem on this computer');
  const month=(level,elsewhere)=>prefetchPlan({level,purpose:'coding_test',everyType:true,elsewhere}),filled=(lo,hi)=>filledElsewhere(others,lo,hi,1);
  assert.deepEqual(month(5,filled),month(5,null));assert.notDeepEqual(month(6,filled),month(6,null));
});

test('"백준만" and contests stay as they were',()=>{
  const only=plan(profile({platform_scope:'baekjoon'}),{priorPlans:[day('2026-12-24','baekjoon:2000')]});
  assert.ok(only.progression.recommendation_candidates.every(r=>site(r)==='baekjoon'));
  const contest=plan(profile({purpose:'contest'}),{priorPlans:[day('2026-12-24','baekjoon:2000')]});
  assert.deepEqual(contest.slots.filter(s=>s.kind!=='review').map(site),['baekjoon','codeforces']);
});

test('without a Baekjoon problem the plan by type still works, and asks solved.ac nothing',()=>{
  const p=plan(profile({target_date:'2027-02-28'}),{boj:{problems:{},searches:{}}});
  assert.equal(site(first(p)),'codeforces');assert.equal(p.progression.boj.exam.types,27);
});

test('a tried problem does not come back, and a pick from an earlier day waits',()=>{
  const tried={id:'r',problem_key:'codeforces:4A',outcome:'independent',recorded_outcome:'independent',
    occurred_at:'2026-12-20T03:00:00Z',recorded_at:'2026-12-20T03:00:00Z',study:{concepts:[],completed_on:'2026-12-20'}};
  const keys=plan(profile(),{attempts:[tried],priorPlans:[day('2026-12-23','codeforces:3A'),day('2026-12-24','baekjoon:2000')]}).progression.recommendation_candidates.map(r=>r.problem_key);
  assert.ok(!keys.includes('codeforces:4A'));assert.ok(!keys.includes('codeforces:3A'));assert.ok(keys.some(k=>k.startsWith('codeforces:')));
});

test('the level reads a marked Codeforces problem for this learner only',()=>{
  const records=[{key:'codeforces:7A',date:'2026-12-20',y:1,minutes:null},{key:'codeforces:1A',date:'2026-12-21',y:0,minutes:null}];
  const mixed=bojRecords(records,{catalog,profile:profile()});
  assert.deepEqual(mixed.map(r=>[r.id,r.level]),[['codeforces:7A',10]],'800 has no level');
  assert.ok(levelReader({records:mixed,profile:profile()})().mean>8);
  for(const p of [profile({platform_scope:'baekjoon'}),profile({purpose:'contest'}),null])assert.deepEqual(bojRecords(records,{catalog,profile:p}),[]);
});

test('similar problems: a Baekjoon problem is compared by level where the line holds, on the common scale outside it',()=>{
  const baek=(level,common)=>({key:'baekjoon:1',concepts:['implementation'],native:level,common,level,line:level}),boj=baek(8,1700),easy=baek(3,700),hard=baek(17,1550);
  const cf=(native,level,line=level)=>({key:'codeforces:1A',concepts:['implementation'],native,common:native,level,line});
  for(const scale of ['level','measured']){
    assert.ok(similarity(boj,cf(1100,8),scale));
    assert.equal(similarity(boj,cf(1700,13),scale),null);assert.equal(similarity(boj,cf(800,null),scale),null);
    assert.equal(similarity(cf(1700,13),baek(19,1700),scale),null,'six levels apart');
    assert.ok(similarity(cf(1500,11),{...cf(1600,12),key:'codeforces:2A'},scale));
  }
  assert.ok(similarity(easy,cf(800,null)));assert.ok(similarity(easy,cf(900,null)),'as before R55 outside the line');
  assert.equal(similarity(easy,cf(800,null),'level'),null,'a coding test uses only problems with a level');
  assert.ok(similarity(hard,cf(2200,null,17)),'no top for a review');assert.equal(similarity(hard,cf(1500,11)),null);
  assert.equal(similarity(hard,cf(2200,null,17),'level'),null,'a coding test ends at Platinum 5');
  assert.equal(similarity(boj,cf(1100,8),'common'),null);assert.ok(similarity(boj,cf(1700,13),'common'));
});

test('the dashboard list holds both sites; a month asks once for a type other sites fill',()=>{
  const lane=bojRecommendations({cache,solves:[],profile:profile(),conceptCounts:{},date,others:siteProblems(catalog)});
  assert.equal(lane.candidates.length,5);assert.deepEqual([...new Set(lane.candidates.map(site))].sort(),['baekjoon','codeforces']);
  const others=siteProblems(catalog),input={level:8,purpose:'coding_test',everyType:true},all=prefetchPlan(input);
  const less=prefetchPlan({...input,elsewhere:(lo,hi)=>filledElsewhere(others,lo,hi,3)});
  const bands=(p,c)=>p.groups.find(g=>g.concept===c).bands.length;
  assert.deepEqual([bands(all,'implementation'),bands(less,'implementation'),bands(less,'sorting')],[3,0,3]);assert.deepEqual(less.concepts,all.concepts);
});

test('the mix is half and half, keeps the order of each site, and solving one problem keeps the rest of the list',()=>{
  const row=k=>({problem_key:k,platform:k.split(':')[0]}),range=n=>Array.from({length:n},(_,i)=>i);
  const boj=range(60).map(i=>row('baekjoon:'+(1000+i))),cf=range(60).map(i=>row(`codeforces:${100+i}A`));
  const days=range(200).map(i=>new Date(Date.parse(date)+i*864e5).toISOString().slice(0,10)),of=(list,s)=>list.filter(r=>site(r)===s);
  const lists=days.map(d=>shuffleSites([...boj,...cf],d)),share=lists.map(l=>of(l.slice(0,60),'baekjoon').length/60).reduce((a,b)=>a+b)/days.length;
  assert.ok(share>.47&&share<.53,'share of Baekjoon '+share);
  const firsts=lists.filter(l=>site(l[0])==='baekjoon').length/days.length;assert.ok(firsts>.4&&firsts<.6,'first of the day '+firsts);
  assert.deepEqual(of(lists[0],'baekjoon'),boj);assert.deepEqual(of(lists[0],'codeforces'),cf);
  assert.deepEqual(shuffleSites([...boj,...cf].filter(r=>r!==lists[0][0]),date),lists[0].slice(1));
  assert.deepEqual(shuffleSites(boj,date),boj);assert.deepEqual(shuffleSites(cf,date),cf);
});
