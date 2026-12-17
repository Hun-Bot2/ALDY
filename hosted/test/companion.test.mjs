import test from 'node:test';
import assert from 'node:assert/strict';
import {STAGES,LINES,companionStage,companionMood,companionSvg} from '../public/companion.mjs';
import {dailyStreak} from '../public/learning-data.mjs';

const solve=date=>({layer:'actual',date,problem_key:'p'+date});
test('a missed day resets the streak but takes no repair away',()=>{
  const days=Array.from({length:20},(_,i)=>solve(new Date(Date.UTC(2026,10,1+i)).toISOString().slice(0,10)));
  const s=dailyStreak(days,'2026-11-25');assert.deepEqual([s.days,s.total,s.idle_days],[0,20,5]);
  assert.equal(companionStage(s.total).name,'상처 수리');assert.equal(companionMood(s),'charging');
  const back=dailyStreak([...days,solve('2026-11-25'),solve('2026-11-25')],'2026-11-25');
  assert.deepEqual([back.total,companionMood(back)],[21,'happy'],'two records on one day are one day');
});
test('stages go on after 14 days, and the last one has no next',()=>{
  assert.deepEqual([0,2,3,14,29,30,100,365,900].map(n=>companionStage(n).index),[0,0,1,3,3,4,6,7,7]);
  assert.deepEqual(companionStage(20).next,{name:'새 헤드셋',left:10,from:14,to:30});assert.equal(companionStage(365).next,null);
  assert.equal(companionMood({total:30,today_done:true,idle_days:0}),'moved');
  const none=dailyStreak([],'2026-12-17');assert.deepEqual([none.total,none.idle_days,companionMood(none)],[0,null,'ok']);
});
test('every mood has a line and every stage a drawing',()=>{
  for(const mood of Object.keys(LINES))for(let i=0;i<STAGES.length;i++)assert.doesNotMatch(companionSvg(mood,i),/undefined|NaN|<script/);
});
