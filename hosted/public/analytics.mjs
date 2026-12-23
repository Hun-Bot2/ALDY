import {renderInsight} from './analytics-insight.mjs';
import {uiFormat,uiText} from './locale.mjs';
import {problemName} from './ui.mjs';
import {activeAttempts,completion,localDate,shiftDate} from './workspace-data.mjs';
import {calendarLearningSummary,dailyStreak} from './learning-data.mjs';
import {aggregateAnalytics,confirmedTimerSummary,durationLabel,recordedSeconds} from './analytics-data.mjs';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=uiText(String(text));return n;};
const button=(text,action,cls='text-button')=>{const n=el('button',cls,text);n.type='button';n.addEventListener('click',action);return n;};
const instances=new WeakMap();
function section(title,note,cls=''){
 const n=el('section','analytic-section '+cls),head=el('div','analytic-section-head');
 head.append(el('h2','',title));if(note)head.append(el('span','meta',note));n.append(head);return n;
}
function metric(label,value,note,action){
 const n=button('',action,'compact-metric');n.append(el('span','metric-label',label),el('strong','metric-value',value),el('span','metric-note',note));return n;
}
function select(label,choices,value,onChange){
 const wrap=el('label','filter-control'),control=el('select');wrap.append(el('span','sr-only',label),control);control.setAttribute('aria-label',label);
 for(const [key,text]of choices){const o=el('option','',text);o.value=key;control.append(o);}control.value=value;control.addEventListener('change',()=>onChange(control.value));return wrap;
}
function weeklyView(groups,onDrill){
 const host=el('div','analytics-weekly');host.setAttribute('aria-label',uiText('주간 학습 추이'));
 if(!groups.length){host.append(el('p','empty-state compact','선택 기간의 풀이 기록 0건'));return host;}
 if(groups.length<=3){
  host.classList.add('is-sparse');for(const g of groups){const row=button('',()=>onDrill?.(g.key+' 시작 주 · 풀이 기록',g.rows),'analytics-week-row');row.append(el('time','',g.key),el('strong','',uiFormat("해결 {value1}회", {value1: g.solved})),el('span','meta',uiFormat("전체 기록 {value1}회", {value1: g.count})));host.append(row);}return host;
 }
 const max=Math.max(1,...groups.map(g=>g.solved)),plot=el('div','analytics-week-plot');plot.style.setProperty('--weeks',groups.length);
 for(const [i,g]of groups.entries()){
  const b=button('',()=>onDrill?.(g.key+' 시작 주 · 풀이 기록',g.rows),'analytics-week-column');b.title=uiFormat("{value1} 시작 주 · 해결 기록 {value2}회 · 전체 기록 {value3}회", {value1: g.key, value2: g.solved, value3: g.count});b.setAttribute('aria-label',b.title);
  const track=el('span','week-track'),bar=el('i');bar.style.height=`${g.solved/max*100}%`;track.append(bar);b.append(el('span','week-value',g.solved),track,el('time','week-date',groups.length<=8||i===0||i===groups.length-1||i%Math.ceil(groups.length/6)===0?g.key.slice(5):''));plot.append(b);
 }host.append(plot);return host;
}
// Window shown by the activity map: a whole year when a year is selected, otherwise the 12 months ending with the
// selected (or current) month, so December continues into the next January instead of starting an empty year.
export function activityWindow(period,today){
 if(/^\d{4}$/.test(period))return {first:`${period}-01-01`,last:`${period}-12-31`,rolling:false};
 const end=/^\d{4}-\d{2}$/.test(period)?period:today.slice(0,7),[y,m]=end.split('-').map(Number);
 const start=new Date(Date.UTC(y,m-12,1)),last=new Date(Date.UTC(y,m,0));
 const iso=d=>d.toISOString().slice(0,10);return {first:iso(start),last:iso(last),rolling:true};
}
function heatmap(rows,{first,last},onDrill,onSelectDate,period){
 const byDate=new Map();for(const row of rows){if(!byDate.has(row.date))byDate.set(row.date,[]);byDate.get(row.date).push(row);}
 const host=el('div','activity-map-wrap'),map=el('div','activity-map'),months=el('div','activity-map-months');
 const offset=(new Date(first+'T12:00:00Z').getUTCDay()+6)%7;
 const weeks=Math.ceil(((Date.parse(last)-Date.parse(first))/86400000+1+offset)/7);host.style.setProperty('--heat-weeks',weeks);
 for(let date=first.slice(0,8)+'01';date<=last;){const [y,m]=date.split('-').map(Number),week=Math.floor((Math.round((Date.parse(date)-Date.parse(first))/86400000)+offset)/7);const label=el('span','',m===1&&date!==first?uiFormat('{value1}년 1월',{value1:String(y).slice(2)}):m+'월');if(m===1)label.classList.add('activity-map-year');label.style.left=`${week/weeks*100}%`;months.append(label);date=`${m===12?y+1:y}-${String(m===12?1:m+1).padStart(2,'0')}-01`;}
 for(let i=0;i<offset;i++)map.append(el('span','activity-map-spacer'));
 for(let date=first;date<=last;date=shiftDate(date,1)){const entries=byDate.get(date)??[],count=entries.length;const cell=button('',()=>onDrill?.(date+' · 실제 시도',entries),'activity-map-cell');cell.dataset.date=date;cell.dataset.level=String(count===0?0:count===1?1:count<=3?2:count<=6?3:4);const inScope=!period||date.startsWith(period);cell.dataset.inScope=String(inScope);cell.title=uiFormat("{value1} · 풀이 기록 {value2}회 · 해결 기록 {value3}회", {value1: date, value2: count, value3: entries.filter(completion).length})+(inScope?'':' · '+uiText('선택 기간 밖'));cell.setAttribute('aria-label',cell.title);cell.tabIndex=date===first?0:-1;cell.addEventListener('keydown',event=>{const delta={ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1}[event.key];if(delta){const target=map.querySelector(`[data-date="${shiftDate(date,delta)}"]`);if(target){event.preventDefault();cell.tabIndex=-1;target.tabIndex=0;target.focus();}}if(event.key==='c'&&onSelectDate){event.preventDefault();onSelectDate(date);}});map.append(cell);}
 const legend=el('div','activity-map-legend');for(const [level,label]of ['미기록','1회','2–3회','4–6회','7회+'].entries()){const step=el('span','heatmap-legend-step'),mark=el('i','activity-map-cell');mark.dataset.level=String(level);mark.setAttribute('aria-hidden','true');step.append(mark,document.createTextNode(uiText(label)));legend.append(step);}legend.append(el('span','meta','클릭: 원본 시도 · C: 캘린더'));
 const weekdays=el('div','activity-map-weekdays');for(const day of ['월','','수','','금','',''])weekdays.append(el('span','',day));
 const board=el('div','activity-map-board');board.append(weekdays,map);host.append(months,board,legend);return host;
}
export function renderAnalytics({root,events=[],state={},journal={},onDrill,onSelectDate,renderUsage,renderWeekly,header=null}={}){
 let filters=instances.get(root);
 if(!filters){filters={period:localDate(new Date()).slice(0,7),platform:'',tab:'overview',insight:{dimension:'platform',measure:'problems',segment:'platform',hideMissing:false,descending:true}};instances.set(root,filters);}
 const draw=()=>{
  const focusLabel=root.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null;
  if(focusLabel)queueMicrotask(()=>[...root.querySelectorAll('[aria-label]')].find(n=>n.getAttribute('aria-label')===focusLabel)?.focus({preventScroll:true}));
  root.replaceChildren(...(header?[header]:[]));root.classList.add('analytics-view','analytics-reference-three');
  const today=localDate(new Date()),dates=activeAttempts(events).map(r=>r.date).filter(Boolean),years=[...new Set([today.slice(0,4),...dates.map(d=>d.slice(0,4))])].sort().reverse(),periods=[['','전체 기록']];
  for(const year of years){periods.push([year,uiFormat('{value1}년 전체',{value1:year})]);for(let month=12;month>=1;month--){const key=year+'-'+String(month).padStart(2,'0');if(key<=today.slice(0,7))periods.push([key,uiFormat('{value1}년 {value2}월',{value1:year,value2:month})]);}}
  const toolbar=el('div','analytics-topbar'),tabs=el('div','analysis-tabs'),controls=el('div','page-toolbar');
  tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label',uiText('분석 화면'));
  const keys=[['overview','개요'],['weekly','주간 보고'],['insight','세부 분석']];
  for(const [key,name]of keys){
   const b=button(name,()=>{filters.tab=key;draw();root.querySelector('[role=tab][aria-selected=true]')?.focus();},'analysis-tab');b.id='analytics-'+key;b.setAttribute('role','tab');b.setAttribute('aria-controls','analytics-content');b.setAttribute('aria-selected',String(filters.tab===key));b.tabIndex=filters.tab===key?0:-1;
   b.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();{const i=keys.findIndex(k=>k[0]===filters.tab),n=keys.length;filters.tab=keys[e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowRight'?1:n-1))%n][0];}draw();root.querySelector('[role=tab][aria-selected=true]')?.focus();}});tabs.append(b);
  }
  controls.append(select('분석 기간',periods,filters.period,v=>{filters.period=v;draw();}),select('분석 플랫폼',[['','모든 플랫폼'],['baekjoon','백준'],['leetcode','LeetCode'],['codeforces','Codeforces'],['atcoder','AtCoder']],filters.platform,v=>{filters.platform=v;draw();}),el('span','meta','Asia/Seoul'));
  toolbar.append(tabs,controls);root.append(toolbar);
  const panel=el('section','analytics-tabpanel');panel.id='analytics-content';panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','analytics-'+filters.tab);root.append(panel);
  const data=aggregateAnalytics(events,filters),reviewRows=data.rows.filter(r=>r.review_needed===true);
  if(filters.tab==='weekly'){panel.append(...(renderWeekly?.()??[]));return;}
  if(filters.tab==='insight'){
   panel.append(renderInsight({rows:data.rows,options:filters.insight,onChange:(key,value)=>{filters.insight[key]=value;draw();},onDrill}));
   const evidence=section('기록 근거',null,'analytics-evidence'),facts=el('dl','analytics-evidence-facts'),timers=confirmedTimerSummary(state?.timers?.intervals??[],filters);
   const add=(label,value)=>{const item=el('div','analytics-fact');item.append(el('dt','',label),el('dd','',value));facts.append(item);};
   add('활동일',data.activeDays+'일');add('직접 기록한 시간',durationLabel(data.recordedSeconds));add('시간 미기록',data.durationMissing+'회');add('확인된 타이머',durationLabel(timers.seconds));
   add('복습 여부 미기록',data.rows.filter(r=>r.review_needed!==true&&r.review_needed!==false).length+'회');
   if(filters.period.length===7){const model=calendarLearningSummary(events,{today,month:filters.period,platform:filters.platform});add('첫 해결 / 다른 날 재해결',uiFormat("{value1} / {value2}문제", {value1: model.monthly.first, value2: model.monthly.revisited}));}
   const backlog=[...(journal?.reviews?.priority??[]),...(journal?.reviews?.normal??[])].filter(r=>(r.due===true||r.due_date&&r.due_date<=today)&&(!filters.platform||r.platform===filters.platform||r.problem_key?.startsWith(filters.platform+':')));
   add('오늘 복습할 문제',uiFormat('{value1}문제',{value1:new Set(backlog.map(r=>r.problem_key)).size}));
   const usageGroups=journal?.explanation_usage?.groups??[];add('AI 설명 요청',uiFormat('{value1}회',{value1:usageGroups.reduce((n,g)=>n+(g.requests??0),0)}));
   evidence.append(facts);panel.append(evidence);
   const usage=usageGroups.length?renderUsage?.():null;if(usage){const box=section('AI 설명 사용량',null,'analytics-usage');if(usage.tagName==='DETAILS')box.append(...[...usage.children].filter(n=>n.tagName!=='SUMMARY'));else box.append(usage);panel.append(box);}return;
  }
  const overview=el('section','analytics-overview');overview.setAttribute('aria-label',uiText('선택 범위 학습 요약'));
  overview.append(metric('해결 문제',data.solvedProblems+'개',uiFormat("고유 문제 · 해결 기록 {value1}회", {value1: data.solved.length}),()=>onDrill?.('해결 기록',data.solved)),metric('복습 필요 기록',reviewRows.length+'회','사용자가 명시한 기록',()=>onDrill?.('명시된 복습 필요 기록',reviewRows)),metric('반복 기록 문제',data.repeated.length+'개','같은 문제에 두 번 이상 기록',()=>onDrill?.('반복 기록',data.repeated.flatMap(g=>g.rows))),(()=>{const streak=dailyStreak(events,today);return metric('데일리 스트릭',uiFormat('{value1}일',{value1:streak.days}),uiFormat('가장 긴 기록 {value1}일',{value1:streak.longest}),()=>onDrill?.('데일리 스트릭',activeAttempts(events).filter(e=>streak.dates.includes(e.date))));})());panel.append(overview);
  const span=activityWindow(filters.period,today),annual=section('연간 활동 지도',span.rolling?uiFormat('{value1} – {value2} · 최근 12개월 · 선택 기간 강조',{value1:span.first.slice(0,7),value2:span.last.slice(0,7)}):uiFormat("{value1}년 · 현재 기간 / 플랫폼 적용", {value1: span.first.slice(0,4)}),'analytics-annual');
  annual.append(heatmap(aggregateAnalytics(events,{...filters,period:''}).rows.filter(r=>r.date>=span.first&&r.date<=span.last),span,onDrill,onSelectDate,filters.period));panel.append(annual);
  const split=el('div','analytics-learning-row'),weekly=section('주간 학습 추이','월요일 시작'),repeat=section('반복 기록 문제',null,'analytics-repeat-primary');
  weekly.append(weeklyView(aggregateAnalytics(events,{...filters,grain:'week'}).trend,onDrill));
  if(!data.repeated.length)repeat.append(el('p','empty-state compact','선택 범위의 반복 기록 0건'));
  for(const g of data.repeated){
    const name=problemName(g.rows[0].title,g.key),b=button('',()=>onDrill?.('반복 기록 · '+name,g.rows),'repeat-problem'),text=el('span','',name);
    text.title=text.textContent;b.append(text,el('strong','',g.count+'회'));repeat.append(b);}
  split.append(weekly,repeat);panel.append(split);
  const recent=section('최근 풀이 기록',null,'analytics-recent-section'),head=el('div','analytics-record-head');head.append(el('span','','날짜'),el('span','','문제'),el('span','','플랫폼'),el('span','','풀이 시간'));recent.append(head);
  const sorted=[...data.rows].sort((a,b)=>b.date.localeCompare(a.date)||String(b.occurred_at??'').localeCompare(String(a.occurred_at??'')));
  if(!sorted.length)recent.append(el('p','analytics-period-empty empty-state compact','선택 범위의 풀이 기록 0건'));
  for(const r of sorted.slice(0,6)){const b=button('',()=>onDrill?.(r.title??r.problem_key,[r]),'analytics-record-row'),title=el('span','record-title',problemName(r.title,r.problem_key));title.title=title.textContent;b.append(el('time','',r.date),title,el('span','',({leetcode:'LeetCode',codeforces:'Codeforces',atcoder:'AtCoder'})[r.platform]??r.platform),el('span','',durationLabel(recordedSeconds(r))));recent.append(b);}
  if(sorted.length)recent.append(button(uiFormat("전체 풀이 기록 {value1}회", {value1: sorted.length}),()=>onDrill?.('현재 필터 · 전체 풀이 기록',sorted),'analytics-all-records text-button'));panel.append(recent);
 };
 draw();
}
