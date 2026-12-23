import test from 'node:test';import assert from 'node:assert/strict';import {searchProblems,exploreProblems,networkOfProblems,conceptProblems} from '../local-problems.mjs';
const catalog={version:'fixture',problems:new Map([
 ['leetcode:alpha',{key:'leetcode:alpha',title:'Alpha',platform:'leetcode',url:'https://leetcode.com/problems/alpha/',difficulty_value:1,tags:['array'],concepts:[{id:'arrays-hashing',status:'ai_reviewed'}],content:'must not escape',hidden_tests:'secret'}],
 ['codeforces:1A',{key:'codeforces:1A',title:'Beta',platform:'codeforces',difficulty_value:800,tags:['math']}],
 ['leetcode:gamma',{key:'leetcode:gamma',title:'Gamma',platform:'leetcode',difficulty_value:2,tags:[]}]
])};
test('catalog exploration is paged, reproducible and returns metadata only',()=>{const result=searchProblems(catalog,new URLSearchParams('limit=1&offset=1'));assert.equal(result.total,3);assert.equal(result.items[0].key,'leetcode:alpha','several platforms: each easiest first, taken in turn (codeforces, then leetcode)');assert.equal(searchProblems(catalog,new URLSearchParams('platform=leetcode&limit=1&offset=1')).items[0].key,'leetcode:gamma','one platform: title order');const all=searchProblems(catalog);assert.ok(!JSON.stringify(all).includes('must not escape'));assert.ok(!JSON.stringify(all).includes('hidden_tests'));assert.equal(catalog.problems.get('leetcode:alpha').content,'must not escape');});
test('query facets preserve platform-specific difficulty and missing tags',()=>{assert.equal(searchProblems(catalog,new URLSearchParams('query=arrays-hashing')).items[0].key,'leetcode:alpha');assert.equal(searchProblems(catalog,new URLSearchParams('difficulty=1')).items[0].platform,'leetcode');assert.equal(searchProblems(catalog,new URLSearchParams('platform=codeforces&difficulty=1')).total,0);assert.deepEqual(searchProblems(catalog,new URLSearchParams('query=gamma')).items[0].tags,[]);});
test('invalid filters and unbounded pages fail closed',()=>{for(const params of ['limit=1000','offset=-1','platform=bad','difficulty=800','limit=0','query='+'x'.repeat(201)])assert.throws(()=>searchProblems(catalog,new URLSearchParams(params)));});

test('facets count the full matching catalog before the exact topic filter, not the page',()=>{
 const input={version:'paged',problems:new Map(Array.from({length:125},(_,i)=>['p'+i,{key:'p'+i,title:'Problem '+i,platform:i%2?'atcoder':'leetcode',difficulty_value:1,tags:i===0?[]:['array','array',i%2?'math':'arrays']}]))};
 const response=searchProblems(input,new URLSearchParams('facets=1&tag=array&limit=1&offset=90'));
 assert.equal(response.items.length,1);assert.equal(response.total,124);assert.equal(response.facets.total,125);
 assert.deepEqual(response.facets.topics.find(r=>r.key==='array'),{key:'array',count:124});
 assert.equal(response.facets.missing_tags,1);assert.equal(response.facets.basis,'query_platform_difficulty_before_tag');
 assert.equal(searchProblems(input,new URLSearchParams('tag=arr')).total,0,'topic is an exact native tag');
 assert.equal(searchProblems(input,new URLSearchParams('facets=1&platform=atcoder')).facets.total,62);
 assert.equal(searchProblems(input).facets,undefined,'ordinary search projection is unchanged');
});

test('facet missingness, empty results, limits and metadata boundaries remain explicit',()=>{
 const response=searchProblems(catalog,new URLSearchParams('facets=1&query=no-such-problem'));
 assert.deepEqual(response.facets.topics,[]);assert.equal(response.facets.total,0);
 const all=searchProblems(catalog,new URLSearchParams('facets=1'));assert.equal(all.facets.missing_tags,1);
 assert.ok(!JSON.stringify(all).includes('secret'));assert.ok(!JSON.stringify(all).includes('must not escape'));
 for(const params of ['tag='+'x'.repeat(201),'facets=yes'])assert.throws(()=>searchProblems(catalog,new URLSearchParams(params)));
 const many={problems:new Map(Array.from({length:210},(_,i)=>[i,{key:String(i),title:'P',tags:['tag'+i]}]))};
 const bounded=searchProblems(many,new URLSearchParams('facets=1')).facets;assert.equal(bounded.topic_count,210);assert.equal(bounded.topics.length,200);
});

test('concept exploration excludes recorded problems, preserves missingness and metadata-only provenance',()=>{
 const rows=[['old','known'],['new','unseen'],['apply','known'],['unknown',null]].map(([id,concept],i)=>({key:'codeforces:'+id,title:id,platform:'codeforces',url:'https://codeforces.com/problemset/problem/1/A',difficulty_value:800+i,concepts:concept?[{id:concept,status:'predicted',model_version:'fixture'}]:[],content:'private body'}));
 const c={version:'fixture',problems:new Map(rows.map(p=>[p.key,p]))},context={attemptedKeys:['codeforces:old'],knownConcepts:['known']};
 const result=exploreProblems(c,new URLSearchParams(),context);
 assert.equal(result.total,3);assert.deepEqual(result.groups.map(g=>g.lane),['unseen','application','unknown']);assert.ok(!JSON.stringify(result).includes('private body'));assert.equal(result.groups[0].items[0].concepts[0].status,'predicted');assert.deepEqual(result,exploreProblems(c,new URLSearchParams(),context));
 assert.throws(()=>exploreProblems(c,new URLSearchParams('platform=leetcode')));
});
test('exploration accepts Baekjoon rows from the local solved.ac cache and filters by platform',()=>{
 const extra=[{key:'baekjoon:1874',platform:'baekjoon',title:'스택 수열',url:'https://www.acmicpc.net/problem/1874',difficulty_kind:'solvedac_level',difficulty_value:9,tags:['stack'],concepts:[]},{key:'baekjoon:1000',platform:'baekjoon',title:'A+B',url:'u',difficulty_kind:'solvedac_level',difficulty_value:1,tags:[],concepts:[]}];
 const only=exploreProblems(catalog,new URLSearchParams('platform=baekjoon'),{extraProblems:extra,attemptedKeys:['baekjoon:1000']});
 assert.deepEqual(only.groups.flatMap(g=>g.items.map(i=>i.key)),['baekjoon:1874'],'attempted BOJ problems are excluded');
 assert.equal(only.groups[0].items[0].difficulty_kind,'solvedac_level');assert.equal(only.groups[0].lane,'unknown','no approved tag map → concept stays unknown');
 assert.match(only.scope,/boj_cache/);
 assert.throws(()=>exploreProblems(catalog,new URLSearchParams('platform=leetcode')),/invalid exploration filter/);
});
test('Baekjoon rows without a concept are grouped by their 단계별 section, never given a concept',()=>{
 const step={order:20,step:34,title:'백트래킹'};
 const extra=[{key:'baekjoon:15649',platform:'baekjoon',title:'N과 M (1)',url:'u',difficulty_kind:'solvedac_level',difficulty_value:8,tags:['backtrack'],boj_step:step,concepts:[]},{key:'baekjoon:9999',platform:'baekjoon',title:'untagged',url:'u',difficulty_kind:'solvedac_level',difficulty_value:3,tags:[],concepts:[]}];
 const result=exploreProblems({version:'v',problems:new Map()},new URLSearchParams('platform=baekjoon'),{extraProblems:extra});
 assert.deepEqual(result.groups.map(g=>g.lane),['boj_step','unknown']);
 assert.deepEqual(result.groups[0].step,step);assert.equal(result.groups[0].concept,null);assert.deepEqual(result.groups[0].items[0].concepts,[]);
});

test('platform chips: several platforms with their own levels, 백준 from the solved.ac cache, totals per platform',()=>{
 const boj=[{key:'baekjoon:1000',title:'A+B',platform:'baekjoon',difficulty_value:1,tags:['math']},{key:'baekjoon:1002',title:'터렛',platform:'baekjoon',difficulty_value:8,tags:['geometry']}];
 const all=searchProblems(catalog,new URLSearchParams(),{extraProblems:boj});
 assert.equal(all.total,5);assert.deepEqual(all.platform_totals,{codeforces:1,atcoder:0,baekjoon:2,leetcode:2});
 assert.deepEqual(all.items.slice(0,3).map(p=>p.platform),['codeforces','baekjoon','leetcode'],'every chosen platform is on the first page');
 assert.deepEqual(searchProblems(catalog,new URLSearchParams('platforms=baekjoon&level_baekjoon=silver'),{extraProblems:boj}).items.map(p=>p.key),['baekjoon:1002']);
 assert.deepEqual(searchProblems(catalog,new URLSearchParams('platforms=codeforces,leetcode&level_codeforces=newbie&level_leetcode=medium'),{extraProblems:boj}).items.map(p=>p.key).sort(),['codeforces:1A','leetcode:gamma']);
 assert.equal(searchProblems(catalog,new URLSearchParams('platforms=codeforces&level_codeforces=pupil')).total,0);
 assert.equal(searchProblems(catalog,new URLSearchParams('platforms='),{extraProblems:boj}).total,0,'no platform checked → empty list');
 assert.equal(searchProblems(catalog,new URLSearchParams('query=터렛'),{extraProblems:boj}).platform_totals.baekjoon,1);
 for(const params of ['platforms=bad','level_codeforces=gold','level_baekjoon=pupil'])assert.throws(()=>searchProblems(catalog,new URLSearchParams(params)));
});

test('map neighbours alternate the same platform and other platforms (백준 cache included), each problem once',()=>{
 const c=(id)=>[{id,status:'approved'}];
 const cat={version:'n',problems:new Map([
  ['codeforces:1A',{key:'codeforces:1A',title:'Src',platform:'codeforces',difficulty_value:1200,concepts:c('dp')}],
  ['codeforces:2A',{key:'codeforces:2A',title:'Near',platform:'codeforces',difficulty_value:1300,concepts:c('dp')}],
  ['codeforces:3A',{key:'codeforces:3A',title:'Far',platform:'codeforces',difficulty_value:2400,concepts:c('dp')}],
  ['atcoder:x',{key:'atcoder:x',title:'Other concept',platform:'atcoder',difficulty_value:800,concepts:c('graph')}]])};
 const boj=[{key:'baekjoon:1',title:'B1',platform:'baekjoon',difficulty_value:6,concepts:c('dp')},{key:'baekjoon:2',title:'B2',platform:'baekjoon',difficulty_value:25,concepts:c('dp')}];
 const r=exploreProblems(cat,new URLSearchParams('explore=1&around=codeforces:1A&near=3'),{extraProblems:boj});
 assert.deepEqual(r.neighbors.map(n=>n.item.key),['codeforces:2A','baekjoon:1','codeforces:3A']);
 assert.ok(r.neighbors.every(n=>n.concept==='dp'));
});

test('map neighbours: on the R33 common scale, near difficulty first, then more shared concepts',()=>{
 const c=(...ids)=>ids.map(id=>({id,status:'approved'}));
 const cat={version:'n',problems:new Map([['codeforces:1A',{key:'codeforces:1A',title:'Src',platform:'codeforces',difficulty_value:1200,concepts:c('dp','greedy')}]])};
 // Ruby (level 26) shares both concepts but is far; Silver shares one and is near; Silver with both concepts wins.
 const boj=[{key:'baekjoon:9',title:'far',platform:'baekjoon',difficulty_value:26,concepts:c('dp','greedy')},
  {key:'baekjoon:8',title:'near one',platform:'baekjoon',difficulty_value:9,concepts:c('dp')},
  {key:'baekjoon:7',title:'near both',platform:'baekjoon',difficulty_value:9,concepts:c('dp','greedy')}];
 const r=exploreProblems(cat,new URLSearchParams('explore=1&around=codeforces:1A&near=3'),{extraProblems:boj});
 assert.deepEqual(r.neighbors.map(n=>n.item.key),['baekjoon:7','baekjoon:8','baekjoon:9']);
});

test('the concept filter lists the problems counted in the network, and nothing else',()=>{
 const row=(key,...ids)=>({key,platform:'codeforces',id:key,title:key,difficulty:'1200',tags:[],concepts:ids.map(id=>({id,status:'approved'}))});
 const input={version:'fixture',problems:new Map([row('codeforces:1A','greedy','sorting'),row('codeforces:2A','greedy'),row('codeforces:3A','trees')].map(p=>[p.key,p]))};
 const listed=searchProblems(input,new URLSearchParams('concept=greedy'));
 assert.deepEqual(listed.items.map(p=>p.key).sort(),['codeforces:1A','codeforces:2A']);
 const network=networkOfProblems(input,new URLSearchParams(),{solvedByConcept:{greedy:1}});
 assert.equal(network.available,true);
 for(const node of network.nodes)assert.equal(searchProblems(input,new URLSearchParams('concept='+node.id)).total,node.problems);
});

test('a concept lists untried problems nearest the level, one judge after another',()=>{
 const p=(key,difficulty_value,id='dynamic-programming')=>[key,{key,title:key,platform:key.split(':')[0],difficulty_value,
  concepts:[{id,status:'ai_reviewed'}],content:'must not escape'}];
 const input={problems:new Map([p('codeforces:near',1200),p('codeforces:far',3000),p('codeforces:done',1200),p('codeforces:other',1200,'geometry'),p('codeforces:unrated',null)])};
 const boj=[8,9,25].map(level=>p('baekjoon:'+level,level)[1]);
 const ask=(params,options={})=>conceptProblems(input,new URLSearchParams(params),{attemptedKeys:['codeforces:done'],extraProblems:boj,...options});
 const all=ask('near_concept=dynamic-programming&level=9&platforms=baekjoon,codeforces&limit=10');
 assert.deepEqual(all.items.filter(x=>x.platform==='baekjoon').map(x=>x.key),['baekjoon:9','baekjoon:8','baekjoon:25']);
 assert.deepEqual(all.items.filter(x=>x.platform==='codeforces').map(x=>x.key),['codeforces:near','codeforces:far','codeforces:unrated'],'solved and other concepts are out, unknown level last');
 assert.deepEqual(all.items.slice(0,2).map(x=>x.platform),['baekjoon','codeforces']);assert.equal(all.total,6);
 assert.ok(!JSON.stringify(all).includes('must not escape'));
 assert.deepEqual(ask('near_concept=dynamic-programming&platforms=baekjoon&limit=2').items.map(x=>x.key),['baekjoon:8','baekjoon:9'],'without a level the easiest come first');
 assert.throws(()=>ask('near_concept='));
 for(const bad of ['platforms=bad','level=31','limit=11'])assert.throws(()=>ask('near_concept=dynamic-programming&'+bad),bad);
});
