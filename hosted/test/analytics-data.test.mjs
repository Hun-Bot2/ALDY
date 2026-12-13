import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregateAnalytics,confirmedTimerSummary,recordedSeconds,difficultyLabel} from '../public/analytics-data.mjs';
const attempt=(id,extra={})=>({id,layer:'actual',date:'2026-10-29',problem_key:'leetcode:authored',platform:'leetcode',difficulty:'Easy',outcome:'independent',...extra});
test('analytics excludes plans/corrections and distinguishes unique problems, attempts and unknown outcomes',()=>{
 const data=aggregateAnalytics([attempt('a',{self_seconds:40,pattern:'arrays-hashing,two-pointers'}),attempt('b',{outcome:'failed',self_minutes:2,pattern:'arrays-hashing'}),attempt('old',{status:'superseded',self_minutes:100}),attempt('u',{problem_key:'atcoder:authored',platform:'atcoder',difficulty:400,outcome:'unknown'}),attempt('p',{layer:'plan'})]);
 assert.equal(data.rows.length,3);assert.equal(data.solvedProblems,1);assert.equal(data.attemptedProblems,2);assert.equal(data.successRate,.5);assert.equal(data.successDenominator,2);assert.equal(data.unknown,1);assert.equal(data.recordedSeconds,160);assert.equal(data.durationMissing,1);assert.equal(data.repeated[0].count,2);assert.equal(data.topics[0].count,2);assert.equal(data.missingTopics,1);
});
test('period/platform and native difficulty remain distinct; absent time is not zero',()=>{
 const data=aggregateAnalytics([attempt('a'),attempt('b',{date:'2026-09-01'}),attempt('c',{platform:'atcoder',difficulty:1})],{period:'2026-10',platform:'leetcode'});
 assert.equal(data.rows.length,1);assert.equal(data.recordedSeconds,null);assert.equal(recordedSeconds({self_minutes:0}),0);assert.equal(recordedSeconds({confirmed_seconds:500}),null);assert.equal(difficultyLabel({platform:'atcoder',difficulty:1}),'AtCoder · 1');assert.equal(difficultyLabel({platform:'leetcode',difficulty:1}),'LeetCode · Easy');
});
test('confirmed timer durations are unioned and clipped, without manual time or open interval inference',()=>{
 const result=confirmedTimerSummary([{status:'confirmed',problem_key:'leetcode:a',confirmed_start:'2026-10-28T15:00:00Z',confirmed_end:'2026-10-28T15:10:00Z'},{status:'confirmed',problem_key:'leetcode:b',confirmed_start:'2026-10-28T15:05:00Z',confirmed_end:'2026-10-28T15:15:00Z'},{status:'open',problem_key:'leetcode:c',started_at:'2026-10-28T15:00:00Z'},{status:'confirmed',problem_key:'atcoder:a',confirmed_start:'2026-10-28T15:00:00Z',confirmed_end:'2026-10-28T16:00:00Z'}],{period:'2026-10',platform:'leetcode'});
 assert.deepEqual(result,{seconds:900,intervals:2,unavailable:1});assert.equal(confirmedTimerSummary([]).seconds,null);
});
test('unknown-only outcomes have no success-rate denominator and repeated identical topic labels count once',()=>{
 const data=aggregateAnalytics([attempt('u',{outcome:'unknown',pattern:'tree,tree'})]);assert.equal(data.successRate,null);assert.equal(data.topics[0].count,1);
});
test('timer month range uses Korean civil month boundaries rather than UTC day rollover',()=>{
 const result=confirmedTimerSummary([{status:'confirmed',problem_key:'leetcode:a',confirmed_start:'2026-10-31T14:50:00Z',confirmed_end:'2026-10-31T15:10:00Z'}],{period:'2026-10'});
 assert.equal(result.seconds,600);
});

import {aggregateInsight} from '../public/analytics-data.mjs';
test('Insight distinguishes rows, distinct problems and dates; tag membership is explicit and deduplicated',()=>{
 const rows=[attempt('1',{pattern:'array,arrays,tree'}),attempt('2',{date:'2026-10-30',pattern:'array'}),attempt('3',{problem_key:'codeforces:1A',platform:'codeforces',pattern:''})];
 assert.equal(aggregateInsight(rows,{dimension:'platform'})[0].value,1);
 assert.equal(aggregateInsight(rows,{dimension:'platform',measure:'records'})[0].value,2);
 assert.equal(aggregateInsight(rows,{dimension:'platform',measure:'days'})[0].value,2);
 const tags=aggregateInsight(rows,{dimension:'topic',measure:'records'});assert.equal(tags.find(g=>g.key==='Arrays').value,2);assert.ok(tags.some(g=>g.key==='미기록'));
 assert.ok(!aggregateInsight(rows,{dimension:'topic',hideMissing:true}).some(g=>g.key==='미기록'));
});
test('Insight means use only explicit nonnegative times and retain zero vs unavailable',()=>{
 const rows=[attempt('1',{self_seconds:0}),attempt('2',{self_minutes:2}),attempt('3'),attempt('4',{platform:'atcoder',self_seconds:-1})];
 const groups=aggregateInsight(rows,{measure:'average'});assert.equal(groups.find(g=>g.key==='LeetCode').value,60);assert.equal(groups.find(g=>g.key==='AtCoder').value,null);assert.equal(aggregateInsight(rows,{measure:'average',hideMissing:true}).length,1);
});
test('Insight retains native scales, explicit review missingness and shared row identities after sorting',()=>{
 const rows=[attempt('1',{difficulty:800,platform:'codeforces',review_needed:true}),attempt('2',{difficulty:800,platform:'atcoder',review_needed:false}),attempt('3',{difficulty:null,platform:'atcoder'})];
 const groups=aggregateInsight(rows,{dimension:'difficulty',segment:'review'});assert.ok(groups.some(g=>g.key==='AtCoder · 800'));assert.ok(groups.some(g=>g.key==='Codeforces · 800'));assert.ok(groups.some(g=>g.segments.some(s=>s.key==='미기록')));assert.equal(groups.flatMap(g=>g.rows).length,3);
 const byPlatform=aggregateInsight(rows,{measure:'records',descending:false});assert.deepEqual(byPlatform.map(g=>g.value),[1,2]);
});
test('Insight does not invent failures or derive time from dates',()=>{
 const rows=[attempt('1'),attempt('2',{outcome:'assisted'}),attempt('3',{outcome:'reported_completion'})];assert.deepEqual(aggregateInsight(rows,{dimension:'status',measure:'records'}).map(g=>[g.key,g.value]),[['해결',3]]);assert.equal(aggregateInsight(rows,{measure:'average'})[0].value,null);
});
