import test from 'node:test';
import assert from 'node:assert/strict';
import {goalSummary,todayTask,dailyStreak,loadDailyTarget,saveDailyTarget} from '../public/learning-data.mjs';
const solve=(date,key)=>({layer:'actual',date,problem_key:key,status:'solved'});
test('goal summary reads purpose and D-day from the plan profile; missing stays null',()=>{
 assert.deepEqual(goalSummary({progression:{profile:{purpose:'coding_test',target_date:'2026-12-20'}}},'2026-12-10'),{purpose:'coding_test',label:'코딩 테스트·면접 통과',target_date:'2026-12-20',dday:10});
 assert.deepEqual(goalSummary({},'2026-12-10'),{purpose:null,label:null,target_date:null,dday:null});
});
test("today's task counts every problem recorded today against the learner's target",()=>{
 const journal={plan:{date:'2026-12-10',slots:[{problem_key:'a'}]}};
 const r=todayTask(journal,[solve('2026-12-10','baekjoon:1874'),solve('2026-12-10','baekjoon:1874')],'2026-12-10',2);
 assert.deepEqual([r.total,r.done,r.items.map(i=>i.problem_key+':'+i.done).join()],[2,1,'a:false,baekjoon:1874:true'],'a Baekjoon pick counts; one problem twice is one');
 const store=new Map(),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 assert.equal(loadDailyTarget(storage),null);saveDailyTarget(3,storage);assert.equal(loadDailyTarget(storage),3);
 saveDailyTarget(0,storage);assert.equal(loadDailyTarget(storage),null);
});
test("today's task counts recommended slots recorded today",()=>{
 const journal={plan:{date:'2026-12-10',slots:[{problem_key:'a'},{problem_key:'b'},{problem_key:'c'}]}};
 const r=todayTask(journal,[solve('2026-12-10','a'),solve('2026-12-09','b')],'2026-12-10');
 assert.equal(r.total,3);assert.equal(r.done,1);
 assert.equal(todayTask({plan:{date:'2026-12-09',slots:[{problem_key:'a'}]}},[],'2026-12-10').total,0,'an old plan is not today\'s task');
 const usual={plan:{...journal.plan,today:{total:5,pace:4.8}}};
 assert.deepEqual([todayTask(usual,[],'2026-12-10').total,todayTask(usual,[],'2026-12-10',2).total],[5,2],'without a target, as many as the learner usually does');
});
test('daily streak counts consecutive recorded days; today may still be open',()=>{
 const ev=['2026-12-07','2026-12-08','2026-12-09'].map(d=>solve(d,'x'+d));
 assert.equal(dailyStreak(ev,'2026-12-10').days,3);assert.equal(dailyStreak(ev,'2026-12-10').today_done,false);
 assert.equal(dailyStreak([...ev,solve('2026-12-10','y')],'2026-12-10').days,4);
 assert.equal(dailyStreak([solve('2026-12-05','z')],'2026-12-10').days,0);
 const s=dailyStreak(ev,'2026-12-10');assert.equal(s.recent.length,14);assert.equal(s.recent.at(-1).date,'2026-12-10');assert.equal(s.recent.at(-2).active,true);
 assert.equal(dailyStreak([{...solve('2026-12-09','q'),status:'superseded'}],'2026-12-10').days,0,'superseded rows do not count');
 assert.deepEqual(dailyStreak(ev,'2026-12-10').dates,['2026-12-09','2026-12-08','2026-12-07'],'streak dates walk back from yesterday when today is open');
 assert.equal(dailyStreak([solve('2026-11-01','a'),solve('2026-11-02','b'),solve('2026-11-03','c'),solve('2026-11-04','d'),...ev],'2026-12-10').longest,4,'longest run anywhere in history');
});
