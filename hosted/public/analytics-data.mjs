/** Presentation aggregates from recorded evidence. No estimates or durable state. */
import {uiFormat,uiText} from './locale.mjs';
import {activeAttempts,completion,localDate,shiftDate} from './workspace-data.mjs';

export function recordedSeconds(row) {
  if (Number.isFinite(row.self_seconds) && row.self_seconds >= 0) return row.self_seconds;
  if (Number.isFinite(row.self_minutes) && row.self_minutes >= 0) return row.self_minutes * 60;
  return null;
}
export function topicIds(row) {
  return [...new Set(String(row.pattern ?? '').split(',').map(value=>value.trim()).filter(Boolean))];
}
export function difficultyLabel(row) {
  const value=row.difficulty ?? row.difficulty_value;
  const label=row.platform==='leetcode' ? ({1:'Easy',2:'Medium',3:'Hard'}[value] ?? value) : value;
  return `${({leetcode:'LeetCode',codeforces:'Codeforces',atcoder:'AtCoder'})[row.platform] ?? row.platform ?? uiText('플랫폼 미기록')} · ${label ?? uiText('난이도 미기록')}`;
}
function groups(rows,key) {
  const map=new Map();
  for(const row of rows){const value=key(row);if(!map.has(value))map.set(value,[]);map.get(value).push(row);}
  return [...map].map(([key,rows])=>({key,rows,count:rows.length,solved:rows.filter(completion).length}));
}
export function aggregateAnalytics(events,{period='',platform='',grain='day'}={}) {
  const rows=activeAttempts(events).filter(row=>localDate(row.date)&&(!period||row.date.startsWith(period))&&(!platform||row.platform===platform));
  const solved=rows.filter(completion),failed=rows.filter(row=>row.outcome==='failed');
  const known=solved.length+failed.length,durations=rows.map(recordedSeconds).filter(value=>value!==null);
  const topics=new Map();
  for(const row of rows)for(const topic of topicIds(row)){if(!topics.has(topic))topics.set(topic,[]);topics.get(topic).push(row);}
  const byProblem=groups(rows,row=>row.problem_key??row.id);
  return {
    rows,solved,failed,unknown:rows.length-known,
    solvedProblems:new Set(solved.map(row=>row.problem_key).filter(Boolean)).size,
    attemptedProblems:new Set(rows.map(row=>row.problem_key).filter(Boolean)).size,
    activeDays:new Set(rows.map(row=>row.date)).size,
    successRate:known?solved.length/known:null,
    successDenominator:known,
    recordedSeconds:durations.length?durations.reduce((sum,value)=>sum+value,0):null,
    durationRecorded:durations.length,durationMissing:rows.length-durations.length,
    days:groups(rows,row=>row.date).sort((a,b)=>a.key.localeCompare(b.key)),
    trend:groups(rows,row=>grain==='week'?shiftDate(row.date,-((new Date(`${row.date}T12:00:00Z`).getUTCDay()+6)%7)):row.date).sort((a,b)=>a.key.localeCompare(b.key)),
    difficulties:groups(rows,difficultyLabel).sort((a,b)=>b.count-a.count||a.key.localeCompare(b.key)),
    topics:[...topics].map(([key,rows])=>({key,rows,count:rows.length,solved:rows.filter(completion).length})).sort((a,b)=>b.count-a.count||a.key.localeCompare(b.key)),
    missingTopics:rows.filter(row=>!topicIds(row).length).length,
    repeated:byProblem.filter(group=>group.count>1).sort((a,b)=>b.count-a.count||String(a.key).localeCompare(String(b.key))),
  };
}
/** Union confirmed spans only. Never sum timers into self-reported durations. */
export function confirmedTimerSummary(intervals=[],{period='',platform=''}={}) {
  const [year,month]=period.split('-').map(Number);
  const start=period?Date.UTC(year,(month||1)-1,1)-9*3600_000:-Infinity;
  const end=!period?Infinity:period.length===4?Date.UTC(year+1,0,1)-9*3600_000:Date.UTC(year,month,1)-9*3600_000;
  const spans=[];let unavailable=0;
  for(const interval of intervals){
    if(platform&&!String(interval.problem_key??'').startsWith(platform+':'))continue;
    if(interval.status!=='confirmed'){unavailable++;continue;}
    const rawFrom=Date.parse(interval.confirmed_start),rawTo=Date.parse(interval.confirmed_end);
    if(rawFrom>=end||rawTo<start)continue;
    const from=Math.max(start,rawFrom),to=Math.min(end,rawTo);
    if(!Number.isFinite(from)||!Number.isFinite(to)){unavailable++;continue;}
    if(to>=from)spans.push([from,to]);
  }
  spans.sort((a,b)=>a[0]-b[0]);let total=0,current=null;
  for(const span of spans){if(current&&span[0]<=current[1])current[1]=Math.max(current[1],span[1]);else{if(current)total+=current[1]-current[0];current=[...span];}}
  if(current)total+=current[1]-current[0];
  return {seconds:spans.length?total/1000:null,intervals:spans.length,unavailable};
}
export const TOPIC_LABELS={
 'bitmasks':'Bitmask', 'combinatorics-probability':'Combinatorics · Probability', 'constructive':'Constructive', 'data-structure-design':'Data Structure Design',
 'divide-and-conquer':'Divide and Conquer', 'flows-matching':'Flows · Matching', 'game-theory':'Game Theory', 'geometry':'Geometry', 'graph-ordering':'Topological Sort', 'heaps':'Heaps',
 'implementation':'Implementation', 'interactive':'Interactive', 'linear-algebra':'Linear Algebra', 'linked-lists':'Linked Lists', 'number-theory':'Number Theory',
 'ordered-structures':'Ordered Structures', 'polynomials-fft':'Polynomials · FFT', 'prefix-sums':'Prefix Sums', 'range-structures':'Range Structures', 'search-enumeration':'Brute Force',
 'shortest-paths':'Shortest Paths', 'spanning-trees':'Spanning Trees', 'string-algorithms':'String Algorithms', 'ternary-search':'Ternary Search', 'union-find':'Union-Find',
 'greedy':'Greedy', 'sorting':'Sorting', 'math-geometry':'Math · Geometry', 'arrays-hashing':'Arrays · Hashing', 'arrays':'Arrays', 'array':'Arrays', 'hash-table':'Hash Tables',
 'two-pointers':'Two Pointers', 'sliding-window':'Sliding Window', 'stack':'Stacks', 'stacks-queues':'Stacks · Queues', 'binary-search':'Binary Search', 'linked-list':'Linked Lists',
 'trees':'Trees', 'tree':'Trees', 'tries':'Tries', 'heap-priority-queue':'Heaps · Priority Queues', 'backtracking':'Backtracking', 'graphs':'Graphs', 'graph-traversal':'Graph Traversal',
 'advanced-graphs':'Advanced Graphs', 'dynamic-programming':'Dynamic Programming', '1d-dynamic-programming':'1D DP', '2d-dynamic-programming':'2D DP', 'intervals':'Intervals',
 'bit-manipulation':'Bit Manipulation', 'string-processing':'Strings', 'strings':'Strings', 'string':'Strings', 'breadth-first-search':'Breadth-First Search',
 'depth-first-search':'Depth-First Search'
};
export const topicLabel=id=>TOPIC_LABELS[id]??String(id).split(/[-_]/).map(w=>w?w[0].toUpperCase()+w.slice(1):w).join(' ');
export function durationLabel(seconds) {
  if(seconds===null||!Number.isFinite(seconds))return '미기록';
  if(seconds<60)return uiFormat("{value1}초", {value1: Math.round(seconds)});
  const minutes=Math.floor(seconds/60);return minutes>=60?uiFormat("{value1}시간 {value2}분", {value1: Math.floor(minutes/60), value2: minutes%60}):uiFormat("{value1}분", {value1: minutes});
}

/** Insight presentation only: every value retains its underlying recorded rows. */
export function aggregateInsight(rows,{dimension='platform',measure='problems',segment='platform',hideMissing=false,descending=true}={}) {
  const platform=row=>({leetcode:'LeetCode',codeforces:'Codeforces',atcoder:'AtCoder'})[row.platform]??row.platform??'미기록';
  const review=row=>row.review_needed===true?'복습 필요':row.review_needed===false?'복습 불필요':'미기록';
  const dimensions={platform:row=>[platform(row)],topic:row=>topicIds(row).length?topicIds(row).map(topicLabel):['미기록'],difficulty:row=>[difficultyLabel(row)],status:row=>[completion(row)?'해결':row.outcome==='failed'?'미해결':'결과 미상'],month:row=>[row.date.slice(0,7)]};
  const keys=dimensions[dimension]??dimensions.platform,map=new Map();
  const value=items=>measure==='records'?items.length:measure==='days'?new Set(items.map(r=>r.date)).size:measure==='average'?(()=>{const times=items.map(recordedSeconds).filter(t=>t!==null);return times.length?times.reduce((a,b)=>a+b,0)/times.length:null;})():new Set(items.map(r=>r.problem_key??r.id)).size;
  for(const row of rows)for(const key of new Set(keys(row))){if(hideMissing&&(key.includes('미기록')||key==='결과 미상'))continue;if(!map.has(key))map.set(key,[]);map.get(key).push(row);}
  return [...map].map(([key,items])=>{const parts=new Map();for(const row of items){const key=segment==='review'?review(row):platform(row);if(!parts.has(key))parts.set(key,[]);parts.get(key).push(row);}return {key,rows:items,value:value(items),segments:[...parts].map(([key,rows])=>({key,rows,value:value(rows)}))};}).filter(g=>!hideMissing||g.value!==null).sort((a,b)=>a.value===null?b.value===null?a.key.localeCompare(b.key):1:b.value===null?-1:(descending?b.value-a.value:a.value-b.value)||a.key.localeCompare(b.key));
}
