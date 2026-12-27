import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {syncNotice} from '../public/ui.mjs';
import {setLocale} from '../public/locale.mjs';
import {parseDailyLog} from '../mastery/daily-log.mjs';

const flagged=(...flags)=>syncNotice({lastWarnings:[{repo_id:'repo-51baa852f8330f38',flags}]});
const DAY='# 2026-12-25\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n',PROBLEM='https://www.acmicpc.net/problem/';
const read=row=>parseDailyLog('baekjoon/26-12-25.md',DAY+row+'\n',null,{solvedOnly:true}).flags.map(f=>'baekjoon/26-12-25.md:'+f);

test('a problem that is open, wrong so far or committed with other tools gives no notice',()=>{
 for(const row of [`| ${PROBLEM}1000 |  |  |  |  |`,`| ${PROBLEM}1000 | - |  |  |  |`,`| ${PROBLEM}1000 | 0 | 10m |  |  |`]){
  assert.equal(read(row).length,1,'the reader still leaves the row out: '+row);assert.equal(flagged(...read(row)),null);
 }
 assert.equal(flagged('unknown_trailer:Co-Authored-By'),null);assert.equal(syncNotice({lastWarnings:[]}),null);assert.equal(syncNotice(undefined),null);
});
test('a row that cannot be read names its file and line, and what to write',()=>{
 assert.equal(flagged(...read(`| ${PROBLEM}1000 | 1 | 25분 | 0 |  |`)),'baekjoon/26-12-25.md 5번째 줄: Time 칸은 25m이나 90s처럼 적어 주세요.');
 assert.match(flagged(...read(`| ${PROBLEM}1000 | 맞음 | 25m | 0 |  |`)),/^baekjoon\/26-12-25\.md 5번째 줄: 칸 수와 결과를/);
 assert.match(flagged(...read(`| ${PROBLEM}1000 | 1 | 25m | yes |  |`)),/Review 칸은 1이나 0/);
 assert.match(flagged(...read('| 모르는 문제 | 1 | 25m | 0 |  |')),/어떤 문제인지 찾지 못했어요/);
 const twice=read(`| ${PROBLEM}1000 | 1 | 25m | 0 |  |\n| ${PROBLEM}1000 | X | 25m |  |  |`);
 assert.equal(flagged(...twice),'baekjoon/26-12-25.md · 백준 1000: 결과가 서로 다른 줄이 있어요. 맞는 줄만 남겨 주세요.');
 assert.match(flagged('a.md:daily_invalid_table','b.md:daily_invalid_date','b.md:daily_outcome_unrecorded:line_5'),/^a\.md: .* 확인할 곳이 1곳 더 있어요\.$/);
 assert.match(flagged('markdown_attempt_conflict:leetcode:two-sum'),/^LeetCode two-sum: 먼저 읽은 기록과/);
});
test('every flag of the reader has its sentence, in each language, without an inner name',async()=>{
 const source=(await Promise.all(['daily-log','git-ingest','git-convention'].map(f=>readFile(new URL(`../mastery/${f}.mjs`,import.meta.url),'utf8')))).join('\n');
 const pattern=/['`](daily_[a-z_]+|[a-z]+_markdown_metadata|markdown_attempt_conflict|unknown_[a-z_]+|invalid_[a-z_]+|[a-z_]+_trailer|transfer_without_source)(?=['`:])/g;
 const names=[...new Set([...source.matchAll(pattern)].map(m=>m[1]))];
 assert.ok(names.length>=18,names.join(' '));const general=flagged('invalid_minutes');
 try{
  for(const lang of ['ko','en','ja']){
   setLocale(lang);
   for(const name of names){
    const text=name.startsWith('daily_')?flagged(`baekjoon/26-12-25.md:${name}:line_6`):flagged(name+':baekjoon:1000');if(text===null)continue;
    assert.doesNotMatch(text,/_|repo-|baekjoon:|[{}]/,lang+' '+name);if(lang!=='ko')assert.doesNotMatch(text,/[가-힣]/,lang+' '+name);
    if(lang==='ko'&&name.startsWith('daily_'))assert.notEqual(text,general,name+' has no sentence of its own');
   }
   for(const status of ['error','history_rewritten']){
    const text=syncNotice({lastResults:[{repo_id:'repo-1',status}]});assert.doesNotMatch(text,/repo-|_/);if(lang!=='ko')assert.doesNotMatch(text,/[가-힣]/);
   }
  }
  setLocale('en');assert.match(flagged('a.md:daily_invalid_table','b.md:daily_invalid_date'),/ 1 more place to check\.$/);
 }finally{setLocale('ko');}
});
