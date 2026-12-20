import test from 'node:test';
import assert from 'node:assert/strict';
import {remoteCandidates,nextCandidate,ingestionConfirmed,studyMarkdownFiles} from '../ui/recommendation-remote.mjs';
test('remote preserves ranked CF/AC candidates and separate explicit reviews, excludes unsafe URLs',()=>{
 const a={problem_key:'codeforces:4A',url:'https://codeforces.com/problemset/problem/4/A',title:'Watermelon',difficulty:800,reason:'recorded reason'};
 const b={problem_key:'atcoder:abc001_a',url:'https://atcoder.jp/contests/abc001/tasks/abc001_1',kind:'review'};
 const journal={available:true,plan:{progression:{recommendation_candidates:[a,{...a,url:'javascript:alert(1)'},b]},slots:[b]}};
 assert.deepEqual(remoteCandidates(journal).map(p=>[p.key,p.review]),[['codeforces:4A',false],['atcoder:abc001_a',true]]);
 assert.equal(remoteCandidates(journal)[0].difficulty,800);assert.equal(remoteCandidates({available:false}).length,0);
});
test('the dashboard Baekjoon picks follow the engine rows, and the next one skips the problem just recorded',()=>{
 const a={problem_key:'codeforces:4A',url:'https://codeforces.com/problemset/problem/4/A',title:'Watermelon'};
 const boj={candidates:[{problem_key:'baekjoon:1874',url:'https://www.acmicpc.net/problem/1874',title:'스택 수열',level_name:'Silver II'},
  {problem_key:'codeforces:4A',url:a.url,title:'dup'}]};
 const rows=remoteCandidates({available:true,plan:{progression:{recommendation_candidates:[a]}}},boj);
 assert.deepEqual(rows.map(r=>[r.key,r.id,r.difficulty]),[['codeforces:4A','4A',null],['baekjoon:1874','1874','Silver II']]);
 assert.equal(nextCandidate(rows,'codeforces:4A').key,'baekjoon:1874');assert.equal(nextCandidate(rows.slice(0,1),'codeforces:4A'),null);
});
test('only confirmed current repository ingestion permits refresh',()=>{
 assert.equal(ingestionConfirmed({lastResults:[{repo_id:'other',status:'ok'}]},'solutions'),false);
 for(const status of ['error','history_rewritten','pending'])assert.equal(ingestionConfirmed({lastResults:[{repo_id:'solutions',status}]},'solutions'),false);
 for(const status of ['ok','up_to_date'])assert.equal(ingestionConfirmed({lastResults:[{repo_id:'solutions',status}]},'solutions'),true);
});

test('study explorer only presents platform Markdown without touching storage',()=>{
 const files=['README.md','.vscode/tasks.json','atcoder/a.md','baekjoon/26-12-09.md','codeforces/2026/one.md','leetcode/code.py','leetcode/two.MD','templates/daily.md'];
 assert.deepEqual(studyMarkdownFiles(files),['atcoder/a.md','baekjoon/26-12-09.md','codeforces/2026/one.md','leetcode/two.MD']);assert.deepEqual(studyMarkdownFiles(files,'one'),['codeforces/2026/one.md']);assert.equal(files.length,8);
});
