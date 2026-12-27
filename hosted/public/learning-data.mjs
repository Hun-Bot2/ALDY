/** Read-only workspace projections. Plans, review queues and attempts retain separate evidence roles. */
import {activeAttempts,completion,pendingPlans,localDate,shiftDate} from './workspace-data.mjs';
export function reviewQueue(journal,today=localDate(new Date())) {
  const rows=[...(journal?.reviews?.priority??[]),...(journal?.reviews?.normal??[])];
  return [...new Map(rows.filter(r=>r.problem_key&&r.due_date&&r.due_date<=today).map(r=>[r.problem_key,{...r,id:'queue:'+r.problem_key,date:r.due_date,layer:'plan',kind:'review',policy_due:true,progress:'pending',platform:r.platform??r.problem_key.split(':')[0],title:r.title??r.problem_key,priority:r.due_date<today?'overdue':'review'}])).values()];
}
const openReviewRows=journal=>[...(journal?.reviews?.priority??[]),...(journal?.reviews?.normal??[])].filter(r=>r.problem_key);
/** Open reviews (R47) as calendar entries: today's on today, the others on the day they come back. One that waits for room
 *  has no day yet and stays off the calendar. */
export function plannedReviews(journal,today=localDate(new Date())){
  const dayOf=r=>r.today?today:r.due_from>today?r.due_from:null;
  return openReviewRows(journal).filter(r=>r.review_policy&&dayOf(r)).map(r=>({...r,id:'review:'+(r.review_of??r.problem_key),date:dayOf(r),layer:'plan',
    policy_due:true,progress:'pending',priority:'review'}));
}
/** What a problem is to the learner now, one mark per problem for every list (R50). A review comes before a carried-over
 *  problem, and that before a recommendation. kind chooses the icon, state the colour (today or not), step how far a
 *  review is. label is translated by the caller, which fills {value1} with value. */
export function problemMarks(journal,{overdue=[],picks=[],today=localDate(new Date())}={}){
  const marks=new Map(),put=(key,mark)=>{if(key&&!marks.has(key))marks.set(key,mark);};
  for(const r of openReviewRows(journal)){
    const on=r.due_from??r.due_date??null,state=r.today??(on!==null&&on<=today)?'today':on>today?'later':'waiting';
    const label={today:'오늘 복습',waiting:'복습 대기',later:'{value1} 복습 예정'}[state],value=state==='later'?`${Number(on.slice(5,7))}/${Number(on.slice(8))}`:null;
    const mark={kind:'review',state,label,value,step:{same:1,similar:2}[r.review_step]??null,review:r};
    put(r.problem_key,mark);put(r.review_of,mark);
  }
  for(const r of overdue)put(r.problem_key,{kind:'overdue',state:'waiting',label:'밀린 문제',value:null,step:null});
  for(const s of journal?.plan?.slots??[])if(s.kind!=='review')put(s.problem_key,{kind:'planned',state:'today',label:'오늘 추천',value:null,step:null});
  for(const r of [...(journal?.plan?.progression?.recommendation_candidates??[]),...picks])
    put(r.problem_key,{kind:'planned',state:'later',label:'추천',value:null,step:null});
  return marks;
}
export function dashboardModel(events,journal,today=localDate(new Date())) {
  const attempts=activeAttempts(events),todayAttempts=attempts.filter(e=>e.date===today),due=reviewQueue(journal,today);
  const pending=pendingPlans(events.filter(e=>e.date===today)).map(e=>({...e,priority:e.carried_from?'overdue':e.kind==='review'?'review':'practice'}));
  const rank={overdue:0,review:1,practice:2},unique=new Map();
  for(const item of [...due,...pending].sort((a,b)=>rank[a.priority]-rank[b.priority]))if(!unique.has(item.problem_key))unique.set(item.problem_key,item);
  const plan=[...unique.values()];
  const counts={solved:new Set(todayAttempts.filter(completion).map(e=>e.problem_key)).size,attempts:todayAttempts.length,overdue:plan.filter(e=>e.priority==='overdue').length,reviews:plan.filter(e=>e.kind==='review').length};
  const trend=Array.from({length:14},(_,i)=>{const date=shiftDate(today,i-13),rows=attempts.filter(e=>e.date===date);return {date,rows,attempted:rows.length,solved:rows.filter(completion).length};});
  const upcoming=events.filter(e=>e.layer==='contest'&&Date.parse(e.start_at)>=Date.now()).sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at))[0]??null;
  return {today,counts,plan,recent:[...attempts].sort((a,b)=>String(b.occurred_at??b.date).localeCompare(String(a.occurred_at??a.date))).slice(0,8),trend,upcoming};
}
/** Distinct dashboard worklists; slot evidence wins over a derived queue projection. */
export function dashboardQueues(events,journal,today=localDate(new Date())) {
  const model=dashboardModel(events,journal,today);
  const attempted=new Set(activeAttempts(events).filter(e=>e.date>=today).map(e=>e.problem_key));
  const queued=new Map(model.plan.map(row=>[row.problem_key,row]));
  const slots=(journal?.plan?.slots??[]).map((slot,index)=>({...queued.get(slot.problem_key),...slot,
    id:'today-plan:'+index,layer:'plan',type:'recommendation',date:journal.plan.date??today,
    recommended:true,snapshot_id:journal.plan.snapshot_id,snapshot_slot_index:index}));
  const all=new Map();
  for(const item of [...slots,...model.plan])if(item.problem_key&&!attempted.has(item.problem_key)&&!all.has(item.problem_key))all.set(item.problem_key,item);
  const lanes={today:[],overdue:[],reviews:[]};
  for(const item of all.values()) {
    if(item.kind==='review'&&item.due_date&&item.due_date>today){all.delete(item.problem_key);continue;}
    const overdue=Boolean(item.due_date&&item.due_date<today || item.carried_from&&item.carried_from<today);
    const lane=overdue?'overdue':item.kind==='review'?'reviews':'today';
    lanes[lane].push({...item,priority:overdue?'overdue':item.kind==='review'?'review':'practice'});
  }
  return {...model,lanes,work:[...all.values()],todaySlots:slots.filter(s=>!attempted.has(s.problem_key))};
}
export function contestPhase(contest,now=new Date()) {
  const start=Date.parse(contest.start_at),clock=new Date(now).getTime();
  if(!Number.isFinite(start))return 'unknown';
  if(start>clock)return 'upcoming';
  const duration=Number(contest.duration_minutes);
  if(contest.duration_minutes==null||!Number.isFinite(duration))return 'unknown';
  return start+duration*60000>clock?'ongoing':'past';
}
export function filterContestPhase(events,{platform='',phase='upcoming',now=new Date()}={}) {
  return events.filter(e=>e.layer==='contest'&&(!platform||e.platform===platform)&&(phase==='all'||contestPhase(e,now)===phase))
    .sort((a,b)=>(phase==='past'?-1:1)*(Date.parse(a.start_at)-Date.parse(b.start_at))||a.id.localeCompare(b.id));
}
export function calendarMarks(events) {
  const attempts=activeAttempts(events);
  const groups=[['solved','해결',attempts.filter(completion)],['attempted','시도',attempts.filter(e=>!completion(e))],['planned','예정',pendingPlans(events).filter(e=>!e.policy_due&&e.kind!=='review')],
    ['review','복습',[...events.filter(e=>e.policy_due),...pendingPlans(events).filter(e=>!e.policy_due&&e.kind==='review')]],['mock','모의',events.filter(e=>e.layer==='mock')],['contest','대회',events.filter(e=>e.layer==='contest')]].filter(([, ,rows])=>rows.length);
  return {groups,visible:groups.slice(0,3),total:events.length,activityCount:attempts.length};
}

/** Recorded solving evidence, never a mastery score. First means first in loaded history. */
export function calendarLearningSummary(events,{today,month=today.slice(0,7),platform=''}={}) {
  const attempts=activeAttempts(events).filter(e=>e.problem_key&&e.date<=today&&(!platform||e.platform===platform));
  const solves=attempts.filter(completion).sort((a,b)=>a.date.localeCompare(b.date)||String(a.id).localeCompare(String(b.id)));
  const first=new Map();for(const row of solves)if(!first.has(row.problem_key))first.set(row.problem_key,row.date);
  const mondayOffset=(new Date(today+'T12:00:00Z').getUTCDay()+6)%7,start=shiftDate(today,-49-mondayOffset);
  const summarize=rows=>{
    const solved=rows.filter(completion),keys=new Set(solved.map(e=>e.problem_key));
    return {solved:keys.size,first: new Set(solved.filter(e=>first.get(e.problem_key)===e.date).map(e=>e.problem_key)).size,
      revisited:new Set(solved.filter(e=>first.get(e.problem_key)<e.date).map(e=>e.problem_key)).size,rows};
  };
  const monthly=attempts.filter(e=>e.date.startsWith(month)),topics=new Map(),unknown=new Set();
  for(const row of monthly.filter(completion)){
    const tags=[...new Set(String(row.pattern??'').split(',').map(t=>t.trim()).filter(Boolean))];
    if(!tags.length)unknown.add(row.problem_key);
    for(const tag of tags){if(!topics.has(tag))topics.set(tag,[]);topics.get(tag).push(row);}
  }
  for(const rows of topics.values())for(const row of rows)unknown.delete(row.problem_key);
  const weeks=Array.from({length:8},(_,i)=>{const from=shiftDate(start,i*7),to=[shiftDate(from,6),today].sort()[0];return {from,to,...summarize(attempts.filter(e=>e.date>=from&&e.date<=to))};});
  return {start,end:today,month,monthly:summarize(monthly),topics:[...topics].sort(([a],[b])=>a.localeCompare(b)).map(([topic,rows])=>({topic,...summarize(rows)})),unknownTopics:unknown.size,weeks};
}

/* Goal-oriented dashboard (2026-12-10): process over volume — a goal, today's assigned task and a daily streak.
 * No problem counts or study time are shown as targets. */
const PURPOSE_LABELS={coding_test:'코딩 테스트·면접 통과',contest:'대회 레이팅 올리기',fundamentals:'알고리즘 기초 다지기'};
/** Goal from the stored plan profile (survey): purpose and D-day; null fields stay unknown. */
export function goalSummary(plan,today){
  const profile=plan?.progression?.profile??{},purpose=typeof profile.purpose==='string'?profile.purpose:null;
  const target=typeof profile.target_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(profile.target_date)?profile.target_date:null;
  const dday=target?Math.round((Date.parse(target+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/864e5):null;
  const tier=typeof profile.target_tier==='string'?profile.target_tier:null;
  return {purpose,label:purpose?PURPOSE_LABELS[purpose]??purpose:null,...(tier?{tier}:{}),target_date:target,dday};
}
/** Today's task: how many problems to record today (the learner's own target, else what they usually do on a day, R52) and
 *  how many are recorded. Every problem recorded today counts, recommended or not, from any lane (the engine's plan,
 *  the Baekjoon picks, one opened by hand): a Baekjoon pick solved from the dashboard fills it like a plan slot. */
export function todayTask(journal,events,today,target=null){
  const plan=journal?.plan,slots=(plan?.date===undefined||plan?.date===today)?(plan?.slots??[]).filter(s=>s?.problem_key):[];
  const solvedToday=activeAttempts(events).filter(e=>e.date===today),recorded=[...new Set(solvedToday.map(e=>e.problem_key))];
  const items=[...slots.map(s=>({problem_key:s.problem_key,title:s.title??s.problem_key,done:recorded.includes(s.problem_key)})),
    ...recorded.filter(k=>!slots.some(s=>s.problem_key===k)).map(k=>({problem_key:k,title:solvedToday.find(e=>e.problem_key===k).title??k,done:true}))];
  const total=Number.isInteger(target)&&target>0?target:slots.length?plan.today?.total??slots.length:0;
  return {total,done:recorded.length,items,target:Number.isInteger(target)&&target>0?target:null};
}
/** The learner's daily target (problems a day), kept on this computer; null = follow today's plan. */
export const DAILY_TARGET_KEY='aldy.daily-target.v1';
export function loadDailyTarget(storage=globalThis.localStorage){
  try{const n=Number(storage?.getItem(DAILY_TARGET_KEY));return Number.isInteger(n)&&n>=1&&n<=10?n:null;}catch{return null;}
}
export function saveDailyTarget(n,storage=globalThis.localStorage){try{storage?.setItem(DAILY_TARGET_KEY,String(n));}catch{}}
/** Daily streak: consecutive days with at least one recorded solve, ending today (or yesterday while today is open). */
export function dailyStreak(events,today,window=14){
  const days=new Set(activeAttempts(events).map(e=>e.date).filter(Boolean)),shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
  const todayDone=days.has(today);let cursor=todayDone?today:shift(today,-1),count=0;
  const streakDates=[];while(days.has(cursor)){count++;streakDates.push(cursor);cursor=shift(cursor,-1);}
  const recent=Array.from({length:window},(_,i)=>{const date=shift(today,i-window+1);return {date,active:days.has(date)};});
  // Longest run of consecutive recorded days in the loaded history.
  let longest=0,run=0,prev=null;for(const d of [...days].filter(d=>d<=today).sort()){run=prev&&shift(prev,1)===d?run+1:1;longest=Math.max(longest,run);prev=d;}
  // All recorded days (never falls), and how long ago the last one was.
  const past=[...days].filter(d=>d<=today).sort(),total=past.length;
  const idle_days=total?Math.round((Date.parse(today+'T00:00:00Z')-Date.parse(past.at(-1)+'T00:00:00Z'))/864e5):null;
  return {days:count,today_done:todayDone,recent,dates:streakDates,longest,total,idle_days};
}
