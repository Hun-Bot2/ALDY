import test from 'node:test';
import assert from 'node:assert/strict';
import {remoteCandidates,ingestionConfirmed,studyMarkdownFiles} from '../ui/recommendation-remote.mjs';
test('remote preserves ranked CF/AC candidates and separate explicit reviews, excludes unsafe URLs',()=>{
 const a={problem_key:'codeforces:4A',url:'https://codeforces.com/problemset/problem/4/A',title:'Watermelon',difficulty:800,reason:'recorded reason'};
 const b={problem_key:'atcoder:abc001_a',url:'https://atcoder.jp/contests/abc001/tasks/abc001_1',kind:'review'};
 const journal={available:true,plan:{progression:{recommendation_candidates:[a,{...a,url:'javascript:alert(1)'},b]},slots:[b]}};
 assert.deepEqual(remoteCandidates(journal).map(p=>[p.key,p.review]),[['codeforces:4A',false],['atcoder:abc001_a',true]]);
 assert.equal(remoteCandidates(journal)[0].difficulty,800);assert.equal(remoteCandidates({available:false}).length,0);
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
