import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardModel,dashboardQueues,reviewQueue,plannedReviews,problemMarks,contestPhase,filterContestPhase,calendarMarks,todayTask} from '../public/learning-data.mjs';
import {markLines,problemName} from '../public/ui.mjs';
const today='2026-10-29';
const actual=(id,key,outcome='independent')=>({id,problem_key:key,outcome,date:today,occurred_at:today+'T00:00:00Z',layer:'actual'});
test('dashboard counts actual attempts, deduplicates solved problems and prioritizes overdue work without inventing activity',()=>{
 const events=[actual('a','leetcode:a'),actual('a2','leetcode:a'),{...actual('old','leetcode:old'),'status':'superseded'},{id:'plan',date:today,layer:'plan',problem_key:'leetcode:next',progress:'pending',carried_from:'2026-10-28'},{id:'new',date:today,layer:'plan',problem_key:'leetcode:new',progress:'pending'}];
 const journal={reviews:{priority:[{problem_key:'leetcode:next',due_date:'2026-10-28'}],normal:[{problem_key:'leetcode:review',due_date:today},{problem_key:'leetcode:future',due_date:'2026-10-30'}]}};
 const model=dashboardModel(events,journal,today);
 assert.deepEqual(model.counts,{solved:1,attempts:2,overdue:1,reviews:2});
 assert.equal(model.plan.length,3);assert.equal(model.plan[0].problem_key,'leetcode:next');assert.equal(model.plan.some(r=>r.problem_key==='leetcode:future'),false);
 assert.equal(model.recent.length,2);assert.equal(model.trend.length,14);assert.equal(model.trend.at(-1).attempted,2);assert.equal(model.trend[0].attempted,0);
 assert.equal(events.length,5,'the projection does not modify recorded source events');
});
test('review queue labels policy deadlines separately from scheduled user plans',()=>{
 const rows=reviewQueue({reviews:{priority:[{problem_key:'atcoder:fixture',due_date:'2026-10-28'}],normal:[{problem_key:'atcoder:fixture',due_date:'2026-10-28'},{problem_key:'leetcode:future',due_date:'2026-11-01'}]}},today);
 assert.equal(rows.length,1);assert.equal(rows[0].policy_due,true);assert.equal(rows[0].date,'2026-10-28');assert.equal(rows[0].platform,'atcoder');assert.equal(rows[0].priority,'overdue');
});
test('overview keeps today, overdue and review work selectable once and retains frozen evidence over queue rows',()=>{
 const journal={available:true,plan:{snapshot_id:'current',date:today,slots:[
  {problem_key:'leetcode:new',kind:'practice',policy:'progression-v2',benefit_proxy:0.7},
  {problem_key:'leetcode:late',kind:'review',due_date:'2026-10-27',review_priority:'priority'},
  {problem_key:'leetcode:review',kind:'review',due_date:today},
 ]},reviews:{priority:[{problem_key:'leetcode:late',due_date:'2026-10-27'}],normal:[{problem_key:'leetcode:review',due_date:today},{problem_key:'leetcode:extra',due_date:today},{problem_key:'leetcode:future',due_date:'2026-11-01'}]}};
 const events=[{id:'carry',date:today,layer:'plan',problem_key:'leetcode:carried',progress:'pending',carried_from:'2026-10-28'}];
 const before=JSON.stringify({journal,events}),model=dashboardQueues(events,journal,today);
 assert.deepEqual(model.lanes.today.map(x=>x.problem_key),['leetcode:new']);
 assert.deepEqual(model.lanes.overdue.map(x=>x.problem_key),['leetcode:late','leetcode:carried']);
 assert.deepEqual(model.lanes.reviews.map(x=>x.problem_key),['leetcode:review','leetcode:extra']);
 assert.equal(model.lanes.overdue[0].snapshot_slot_index,1);assert.equal(model.lanes.overdue[0].snapshot_id,'current');
 assert.equal(model.lanes.overdue[1].snapshot_slot_index,undefined,'carried records do not inherit a current slot');
 assert.equal(model.lanes.today[0].benefit_proxy,0.7);assert.equal(new Set(model.work.map(x=>x.problem_key)).size,model.work.length);
 assert.equal(JSON.stringify({journal,events}),before);
});
test('one mark per problem: review before carried over before recommended, today told apart from later (R50)',()=>{
 const base={review_policy:'study-review-v1',review_step:'same',review_cause:'failed',stuck_on:'2026-10-28',due_date:null};
 const now={...base,problem_key:'a:1',review_of:'a:1',due_from:today,today:true},waiting={...base,problem_key:'a:2',review_of:'a:2',due_from:'2026-10-20',today:false};
 const later={...base,problem_key:'a:3',review_of:'a:3',review_step:'similar',due_from:'2026-11-02',today:false};
 const similar={...base,problem_key:'a:5',review_of:'a:4',review_step:'similar',due_from:today,today:true};
 const journal={reviews:{priority:[],normal:[now,waiting,later,similar]},plan:{slots:[{problem_key:'a:1',kind:'review'},{problem_key:'a:6',kind:'practice'}],
  progression:{recommendation_candidates:[{problem_key:'a:6'},{problem_key:'a:7'},{problem_key:'a:2'}]}}};
 const marks=problemMarks(journal,{overdue:[{problem_key:'a:7'},{problem_key:'a:3'}],picks:[{problem_key:'a:8'}],today});
 const said=key=>{const m=marks.get(key);return m&&[m.kind,m.state,m.label,m.value,m.step];};
 assert.deepEqual(said('a:1'),['review','today','오늘 복습',null,1]);assert.deepEqual(said('a:2'),['review','waiting','복습 대기',null,1]);
 assert.deepEqual(said('a:3'),['review','later','{value1} 복습 예정','11/2',2]);
 assert.deepEqual([said('a:5'),said('a:4')],[['review','today','오늘 복습',null,2],['review','today','오늘 복습',null,2]],'the similar problem and the one it checks');
 assert.deepEqual(said('a:6'),['planned','today','오늘 추천',null,null]);
 assert.deepEqual(said('a:7').slice(0,2),['overdue','waiting']);assert.deepEqual(said('a:8'),['planned','later','추천',null,null]);
 // On the calendar: today's on today, later ones on their day; one that waits for room has no day yet.
 const rows=plannedReviews(journal,today);assert.deepEqual(rows.map(r=>[r.review_of,r.date]),[['a:1',today],['a:3','2026-11-02'],['a:4',today]]);
 const groups=new Map(calendarMarks([...rows,{id:'p',layer:'plan',date:today,problem_key:'a:6',progress:'pending'}]).groups.map(([k,,r])=>[k,r.length]));
 assert.deepEqual([...groups],[['planned',1],['review',3]]);
 assert.equal(problemMarks(null).size,0);assert.deepEqual(plannedReviews(null,today),[]);
});
test('the badge is an icon: its words are the name, the step and the reason; a problem without a title is said by site and number',()=>{
 const review={review_policy:'study-review-v1',review_step:'same',review_cause:'failed',stuck_on:'2026-10-28',problem_key:'a:1',review_of:'a:1'};
 assert.deepEqual(markLines({kind:'review',state:'later',label:'{value1} 복습 예정',value:'11/2',step:1,review}),
  ['11/2 복습 예정','1단계 · 같은 문제','2026-10-28에 혼자 풀지 못했어요. 이번에는 혼자 풀어 보세요.']);
 assert.equal(markLines({kind:'review',state:'waiting',label:'복습 대기',value:null,step:1,review}).at(-1),'오늘 할 복습 수가 찼어요. 자리가 나면 나와요.');
 assert.deepEqual(markLines({kind:'planned',state:'today',label:'오늘 추천',value:null,step:null}),['오늘 추천']);
 assert.deepEqual([['분수찾기','baekjoon:1193'],['baekjoon:1193','baekjoon:1193'],[null,'atcoder:abc481_a'],['x:1','x:1'],[null,null]].map(a=>problemName(...a)),
  ['분수찾기','백준 1193','AtCoder abc481_a','x:1','']);
 const solved={type:'attempt',layer:'actual',date:today,outcome:'independent',problem_key:'baekjoon:1193',title:'분수찾기',id:'s'};
 assert.deepEqual(todayTask({plan:{date:today,slots:[]}},[solved],today).items,[{problem_key:'baekjoon:1193',title:'분수찾기',done:true}]);
});
test('today attempts settle dashboard rows and future scheduled reviews stay out of due lists',()=>{
 const model=dashboardQueues([actual('done','leetcode:done')],{plan:{snapshot_id:'p',date:today,slots:[{problem_key:'leetcode:done',kind:'practice'},{problem_key:'leetcode:future',kind:'review',due_date:'2026-11-01'}]}},today);
 assert.equal(model.work.length,0);assert.equal(model.lanes.overdue.length,0);assert.equal(model.lanes.reviews.length,0);
});
test('contest phases are explicit and unknown duration is never called ongoing or past',()=>{
 const now=new Date(today+'T12:00:00Z'),base={layer:'contest',platform:'atcoder'};
 const events=[{...base,id:'future',start_at:today+'T13:00:00Z',duration_minutes:120},{...base,id:'ongoing',start_at:today+'T11:00:00Z',duration_minutes:120},{...base,id:'past',start_at:today+'T08:00:00Z',duration_minutes:120},{...base,id:'unknown',start_at:today+'T08:00:00Z',duration_minutes:null}];
 assert.deepEqual(events.map(e=>contestPhase(e,now)),['upcoming','ongoing','past','unknown']);
 for(const phase of ['upcoming','ongoing','past'])assert.equal(filterContestPhase(events,{phase,now}).length,1);
 assert.equal(filterContestPhase(events,{phase:'all',now}).length,4);assert.equal(filterContestPhase(events,{phase:'all',platform:'leetcode',now}).length,0);
});
test('calendar remains bounded at three category marks while retaining ten-plus attempt records',()=>{
 const attempts=Array.from({length:12},(_,i)=>actual('a'+i,'leetcode:'+i,i<8?'independent':i===8?null:'failed'));
 const events=[...attempts,{id:'plan',date:today,layer:'plan',problem_key:'leetcode:next',progress:'pending'},{id:'mock',date:today,layer:'mock'}];
 const marks=calendarMarks(events);assert.equal(marks.visible.length,3);assert.equal(marks.groups.length,4);assert.equal(marks.total,14);assert.equal(marks.activityCount,12);assert.equal(marks.groups[0][2].length,8);assert.equal(marks.groups[1][2].length,4);assert.equal(events.length,14);
});

test('calendar evidence has explicit Monday ranges and never rewards repeated same-day attempts',async()=>{
 const {calendarLearningSummary}=await import('../public/learning-data.mjs');
 const rows=[{...actual('old','p'),date:'2026-10-01',pattern:'dp,dp'},
 {...actual('a','p'),pattern:'dp,graphs'}, {...actual('b','p'),pattern:'dp'},
 {...actual('bad','q','failed'),pattern:'dp'}, {...actual('unknown','u'),pattern:''},
 {...actual('corrected','x'),status:'superseded'}, {...actual('future','f'),date:'2026-10-30'}];
 const result=calendarLearningSummary(rows,{today});
 assert.equal(result.end,today);assert.equal(new Date(result.start+'T12:00:00Z').getUTCDay(),1);
 assert.equal(result.weeks.length,8);assert.equal(result.weeks.at(-1).to,today);
 assert.equal(result.monthly.solved,2);assert.equal(result.monthly.first,2);assert.equal(result.monthly.revisited,1);
 assert.equal(result.topics.find(t=>t.topic==='dp').solved,1);assert.equal(result.unknownTopics,1);
 assert.equal(result.monthly.rows.some(e=>['corrected','future'].includes(e.id)),false);
 assert.equal(calendarLearningSummary(rows,{today,platform:'atcoder'}).monthly.solved,0);
});
test('calendar evidence handles year boundaries, empty history and a Monday partial week',async()=>{
 const {calendarLearningSummary}=await import('../public/learning-data.mjs');
 const result=calendarLearningSummary([],{today:'2027-01-04'});
 assert.equal(result.start,'2026-11-16');assert.equal(result.weeks.at(-1).from,'2027-01-04');
 assert.equal(result.weeks.at(-1).to,'2027-01-04');assert.equal(result.monthly.solved,0);
 assert.deepEqual(result.topics,[]);
});
test('topic missingness is per problem and failed revisits never become successful revisits',async()=>{
 const {calendarLearningSummary}=await import('../public/learning-data.mjs');
 const rows=[{...actual('a','p'),date:'2026-10-01',pattern:''},
 {...actual('b','p'),pattern:'dp'}, {...actual('c','p','failed'),date:'2026-10-28'},
 {...actual('d','q','failed'),pattern:'graphs'}];
 const result=calendarLearningSummary(rows,{today});
 assert.equal(result.unknownTopics,0);assert.equal(result.monthly.solved,1);
 assert.equal(result.monthly.revisited,1);assert.equal(result.topics.length,1);
 assert.equal(result.topics[0].topic,'dp');
});
