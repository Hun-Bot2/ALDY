import {learningStageLabel,reviewCopy} from './recommendation-copy.mjs';
import {uiFormat,uiText,getLocale} from './locale.mjs';
import {topicLabel as storedTopicLabel} from './analytics-data.mjs';
import {COMPANY_WINDOW_LABELS} from './company.mjs';
import {renderResearchComparison} from './research-view.mjs';
import {managementTabs,openGoals,pageHeader,compactMetric,emptyState,icon,providerIcon,tierBadge,setMark,markName,problemName,nativeDifficulty,platformWithDifficulty,installDifficultyHiding,hidingDifficulty,setDifficultyHiding,detailSection as section,detailFacts as facts,detailDisclosure as disclosure} from './ui.mjs';
import {companionMood,LINES as COMPANION_LINES} from './companion.mjs';
import {ITEMS as CHARACTER_ITEMS,RARITY,loadDraws,saveDraws,drawItem,isOpen} from './character-unlocks.mjs';
import {calendarLearningSummary,dashboardQueues,reviewQueue,plannedReviews,problemMarks,contestPhase,filterContestPhase,calendarMarks,goalSummary,todayTask,dailyStreak,loadDailyTarget,saveDailyTarget} from './learning-data.mjs';
import {renderAnalytics} from './analytics.mjs';
import {infoTip} from './recommendation.mjs';
import {renderDashboardPipeline,renderRecommendationExplanation,problemUrl as recommendationUrl,AI_EXPLANATION} from './recommendation.mjs';
import {TIME_ZONE,localDate,shiftDate,calendarDates,navigateDate,workspaceEvents,activeAttempts,filterAttempts,completion,outcomeText as storedOutcomeText,outcomeSymbol,groupCounts,conversion,eventCategory,filterCalendarEvents,daySummary,contestList,pendingPlans,CARRY_DAYS,editorProblem,contestDuration,PLATFORM_NAMES,submissionLabel,EVIDENCE_LABELS} from './workspace-data.mjs';
const topicLabel=id=>uiText(storedTopicLabel(id));
const outcomeText=e=>uiText(storedOutcomeText(e));
const raw=(text)=>({uiRaw:true,text});
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined&&text!==null)n.textContent=text?.uiRaw?String(text.text):uiText(String(text));return n;};
const btn=(text,action,cls='button secondary')=>{const n=el('button',cls,text);n.type='button';if(text)n.dataset.focus=text;n.addEventListener('click',event=>{n.focus({preventScroll:true});action(event);});return n;};
const fmt=(v,options={dateStyle:'medium',timeStyle:'short'})=>Number.isFinite(new Date(v).getTime())?new Intl.DateTimeFormat(getLocale(),{timeZone:TIME_ZONE,hourCycle:'h23',...options}).format(new Date(v)):'시각 미기록';
const labelDate=d=>new Intl.DateTimeFormat(getLocale(),{dateStyle:'full',timeZone:'UTC'}).format(new Date(`${d}T12:00:00Z`));
const link=(title,url)=>{try{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)return null;const a=el('a','external-link',title+' ↗');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a;}catch{return null;}};
const recordedDuration=e=>e.self_seconds!=null?`${e.self_seconds}s`:e.self_minutes!=null?`${e.self_minutes}m`:'미기록';
import {openDialog,openInspector as showInspector,closeInspector,requestDialogClose} from './overlays.mjs';
import {fetchMonth,notConnected,opensText,signInButton} from './boj-month.mjs';
import {PLATFORM_ORDER,PLATFORM_LEVELS,levelText} from './platform-levels.mjs';
export {openDialog} from './overlays.mjs';
export function createWorkspace({root,getState,getJournal,adapters}) {
  let selectedDashboardProblem=null,dashboardDetailKey=null,dashboardRegion=null,disposeCanvas=()=>{},disposeCalendar=()=>{};
  // The study calendar shows details in a dialog over the month; the other views use the side panel.
  const openInspector=(title,content,options={})=>showInspector(title,content,{modal:view==='calendar',...options});
  let selected=localDate(new Date()),cursor=selected,view='dashboard';
  installDifficultyHiding();
  function difficultyToggle(onToggle){
    const b=btn('',()=>{setDifficultyHiding(!hidingDifficulty());sync();onToggle?.();},'difficulty-toggle');
    const sync=()=>{const shown=!hidingDifficulty();b.setAttribute('role','switch');b.setAttribute('aria-checked',String(shown));b.replaceChildren(el('span','difficulty-toggle-track'),el('span','','난이도 표시하기'));b.title=uiText(shown?'끄면 난이도를 가립니다':'켜면 난이도를 표시합니다 · 가린 값은 눌러서 하나씩 볼 수 있어요');};sync();return b;
  }
  let calendarPlatform='',showQueue=true,explorerOffset=0,researchTab='similarity',explorerRequest=0;
  let layers={solved:true,attempted:true,planned:true,mock:true,contest:true},filters={query:'',platform:'',outcome:'',difficulty:'',from:'',to:''};
  let contestPlatform='',contestScope='upcoming';
  let explorerMode='map',explorerVisual='map',explorerConcept='',mapSize=readMapSize(),explorerDimension='topics',explorerTag='',explorerFacetLimit=6,listChoice=readListChoice();
  // solved.ac paging for 더 받기: per search (words + tier); `added` = keys new to the local cache, highlighted once.
  const boj={key:'',page:1,done:false,busy:false,note:'',added:new Set(),month:null};
  // 한 달치 받기 progress (searches done / planned, problems kept); null when not running.
  // 전체 문제 리스트: which platforms are checked and each platform's own level (PLATFORM_LEVELS id); this device only.
  function readListChoice(){try{const v=JSON.parse(localStorage.getItem('aldy.explorer.list')??'{}'),platforms=Array.isArray(v.platforms)?v.platforms.filter(p=>PLATFORM_ORDER.includes(p)):PLATFORM_ORDER;
    const levels=Object.fromEntries(Object.entries(v.levels??{}).filter(([p,id])=>PLATFORM_LEVELS[p]&&(id==='unknown'||PLATFORM_LEVELS[p].some(l=>l.id===id))));return {platforms:[...platforms],levels};}catch{return {platforms:[...PLATFORM_ORDER],levels:{}};}}
  function saveListChoice(){try{localStorage.setItem('aldy.explorer.list',JSON.stringify(listChoice));}catch{}}
  // 지도 표시 개수(추천 수 · 추천당 같은 개념 문제 수): this device only, a display choice, not part of the plan.
  const MAP_MAX={recs:16,near:3};
  function readMapSize(){const ok=(v,max)=>Number.isInteger(v)&&v>=0&&v<=max;try{const v=JSON.parse(localStorage.getItem('aldy.explorer.mapSize')??'{}');return {recs:ok(v.recs,MAP_MAX.recs)&&v.recs>0?v.recs:10,near:ok(v.near,MAP_MAX.near)?v.near:2};}catch{return {recs:10,near:2};}}
  const data=()=>workspaceEvents(getJournal(),getState());
  const title=e=>problemName(e.title || adapters.problemTitle(e.problem_key),e.problem_key) || '학습 활동';
  const heading=(name,subtitle)=>pageHeader(name,subtitle);
  const empty=text=>{const state=emptyState(text);state.classList.add('empty');return state;};
  const card=(name,description)=>{const c=el('section','card analytics-card');c.append(el('h2','',name));if(description)c.append(el('p','meta',description));return c;};
  /** Judge and difficulty of a problem or record; the difficulty stays hidden while 난이도 가리기 is on. */
  const aboutProblem=e=>platformWithDifficulty(e.platform,e.platform==='leetcode'?LEVELS[e.difficulty]??e.difficulty:e.difficulty);
  function status(e){return e.layer==='actual'?outcomeText(e)+(e.platform_submissions?' · '+uiText('제출 확인'):''):uiText(e.layer==='contest'?'대회':e.layer==='mock'?'모의 대회':e.kind==='review'?'복습 예정':'학습 예정');}
  const symbol=e=>e.layer==='actual'?outcomeSymbol(e):e.layer==='contest'?'⚑':e.layer==='mock'?'◆':'◇';
  const LEVELS=['','Easy','Medium','Hard'];
  /** The learner chose Baekjoon only. (`progression.platform_scope` is where today's new problems came from: Baekjoon for every-site learners too.) */
  const bojOnly=()=>getJournal()?.plan?.progression?.profile?.platform_scope==='baekjoon';
  const spentTime=e=>e.self_seconds!=null?uiFormat('{value1}초',{value1:e.self_seconds}):e.self_minutes!=null?uiFormat('{value1}분',{value1:e.self_minutes}):uiText('미기록');
  const solvingTime=m=>m%60?(m>=60?uiFormat("{value1}시간 {value2}분", {value1: Math.floor(m/60), value2: m%60}):uiFormat("{value1}분", {value1: m})):uiFormat("{value1}시간", {value1: m/60});
  const mockMeta=e=>[uiFormat("풀이 시간 {value1}", {value1: solvingTime(e.duration_minutes)}),`E${e.composition?.easy ?? 0} M${e.composition?.medium ?? 0} H${e.composition?.hard ?? 0}`,uiFormat("기록 {value1}/{value2}", {value1: e.attempted, value2: e.problems.length})].join(' · ');
  // What each problem is now (R50): worked out once per journal, so every list shows the same badge.
  let markMemo={journal:null,state:null,picks:null,marks:null},bojPicks=null,bojLevel=0;
  const bojRequest=()=>adapters.request?adapters.request('/local/boj'):fetch('/api/local/boj',{cache:'no-store'}).then(r=>r.ok?r.json():null);
  const keepPicks=lane=>{bojPicks=lane?.candidates??[];bojLevel=lane?.level?.level??0;return lane;};
  function marks(){
    const journal=getJournal(),state=getState();
    if(markMemo.journal!==journal||markMemo.state!==state||markMemo.picks!==bojPicks)
      markMemo={journal,state,picks:bojPicks,marks:problemMarks(journal,{overdue:dashboardQueues(data(),journal).lanes.overdue,picks:bojPicks??[]})};
    return markMemo.marks;
  }
  /** A solved problem is no longer recommended; its review still counts. */
  const markOf=(key,{solved=false}={})=>{const mark=marks().get(key)??null;return solved&&mark?.kind!=='review'?null:mark;};
  const recommendationBadge=e=>{
    if(!e.recommended)return null;
    const icon=el('span','recommendation-badge');icon.setAttribute('role','img');icon.setAttribute('aria-label',uiText('시스템 추천 문제'));icon.title=uiText('시스템 추천 문제');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 20 20');svg.setAttribute('aria-hidden','true');
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M10 2l2.2 5.8L18 10l-5.8 2.2L10 18l-2.2-5.8L2 10l5.8-2.2Z');svg.append(path);icon.append(svg);return icon;
  };
  const companyBadge=e=>el('span','company-badge',`${e.scope.company_name??e.scope.company_id} · ${COMPANY_WINDOW_LABELS[e.scope.window]??e.scope.window}${e.scope_match===false?' · 일반 보충':''}`);
  const planSymbol=(node,mark,options)=>{node.className='event-symbol '+mark.kind+(mark.state==='today'?' is-today':'');return setMark(node,mark,options);};
  function row(e,action=()=>details(e)) {
    const b=btn('',action,`workspace-row ${e.layer}${e.layer==='actual'?' '+eventCategory(e):''}${e.status==='superseded'?' superseded':''}`);
    const kind=e.layer==='actual'?eventCategory(e):e.layer==='plan'?(e.priority==='overdue'?'overdue':e.kind==='review'?'review':'planned'):e.layer==='mock'?'mock':'contest';const mark=el('span','event-symbol '+kind);if(e.layer!=='actual'||kind==='solved')mark.append(icon(kind)); // owner 2026-12-09: only solved gets a mark; unsolved/unknown stay blank
    const text=el('span','row-text'),about=el('span','meta',e.layer==='mock'?mockMeta(e):null);text.append(el('strong','',raw(title(e))),about);
    if(e.layer!=='mock'){
      const topics=(e.pattern??'').split(',').map(value=>value.trim()).filter(Boolean).map(topicLabel).join(' · ');
      if(e.platform)about.append(aboutProblem(e));
      about.append([e.platform?'':null,topics||null].filter(part=>part!==null).join(' · ')||(e.platform?'':uiText('추가 정보 미기록')));
    }
    // The first icon of today's plan is its badge; a record keeps its result, and the badge after its name says when it comes back.
    const planned=e.status!=='superseded'&&e.layer==='plan'&&e.date>=localDate(new Date())?markOf(e.problem_key):null;
    if(planned)planSymbol(mark,planned);
    else if(e.layer==='actual'&&e.status!=='superseded')markName(text.firstChild,markOf(e.problem_key,{solved:true}));
    if(e.recommended&&e.layer==='actual')text.append(recommendationBadge(e));if(e.scope)text.append(companyBadge(e));
    b.append(mark,text);if(!planned)b.append(el('span','row-status',status(e)));return b;
  }
  function summaryStats(items) {
    const summary=daySummary(items),stats=el('div','day-stats');
    for(const [key,name,rows] of [['solved','해결',activeAttempts(items).filter(completion)],['attempted','시도',activeAttempts(items)],['unsolved','미해결',activeAttempts(items).filter(e=>e.outcome==='failed')]]) {
      const b=btn('',()=>drill(`${labelDate(selected)} · ${name}`,rows),'day-stat');b.dataset.stat=key;
      b.append(el('strong','',summary[key]),el('span','',name));stats.append(b);
    }
    if(summary.unknown)stats.append(el('p','meta day-unknown',uiFormat("결과 미상 {value1}회 · 시도 횟수 기준", {value1: summary.unknown})));
    return stats;
  }
  const shortDate=d=>`${Number(d.slice(5,7))}/${Number(d.slice(8))}`;
  function planStatus(e){return e.carried_from?uiFormat("{value1}부터 이월", {value1: shortDate(e.carried_from)}):status(e);}
  function dayContent(date,items){
    const c=el('div','day-content'),today=localDate(new Date());
    const todo=pendingPlans(items).sort((a,b)=>Number(Boolean(a.carried_from))-Number(Boolean(b.carried_from))||String(a.carried_from||'').localeCompare(String(b.carried_from||'')));
    const schedule=items.filter(e=>['mock','contest'].includes(e.layer)),done=activeAttempts(items),moved=items.filter(e=>e.layer==='plan'&&e.carried_to);
    if(!items.length){c.append(el('p','agenda-empty','다른 날짜를 선택하거나 풀이 저장소를 동기화해 보세요.'));return c;}
    if(todo.length||date>=today){
      const s=el('section','day-section plan'),h=el('div','day-section-head');
      h.append(el('h3','group-title',uiText(date<today?'남은 계획':'풀어야 할 문제')+' · '+todo.length));
      if(todo.some(e=>e.carried_from)){const note=el('span','meta','이월 포함');note.title=uiText(uiFormat("최근 {value1}일의 미시도 계획 · 원본 추천은 보존됩니다", {value1: CARRY_DAYS}));h.append(note);}
      s.append(h);
      const fresh=todo.filter(e=>!e.carried_from),carried=todo.filter(e=>e.carried_from);
      if(fresh.length){const grid=el('div','day-blocks');fresh.forEach(e=>grid.append(row(e)));s.append(grid);}
      else if(!carried.length)s.append(el('p','agenda-empty','오늘 계획을 모두 마쳤어요.'));
      if(carried.length){const grid=el('div','day-blocks carried');grid.setAttribute('aria-label',uiFormat("이월된 문제 {value1}개", {value1: carried.length}));s.append(el('h4','day-subtitle',uiFormat("이월된 문제 · {value1}", {value1: carried.length})));carried.forEach(e=>grid.append(row(e)));s.append(grid);}
      c.append(s);
    }
    if(moved.length){const s=el('p','day-moved');s.append(el('span','',uiFormat("오늘로 이월 · {value1}", {value1: moved.length})),document.createTextNode(' '+moved.map(title).join(', ')));c.append(s);}
    if(schedule.length){const s=el('section','day-section schedule'),grid=el('div','day-blocks');s.append(el('h3','group-title',uiFormat("일정 · {value1}", {value1: schedule.length})));schedule.forEach(e=>grid.append(row(e)));s.append(grid);c.append(s);}
    if(done.length){const s=el('section','day-section actual'),list=el('div','done-chips');s.append(el('h3','group-title',uiFormat("풀이 기록 · {value1}", {value1: done.length})));done.forEach(e=>list.append(row(e)));s.append(list);c.append(s);}
    return c;
  }
  function daily(date){
    selected=date;const content=el('div','daily-content');
    const items=calendarEvents().filter(e=>e.date===date);
    content.append(summaryStats(items),dayContent(date,items),el('p','meta',uiFormat("{value1} · 현재 캘린더 필터 기준 · 실제 풀이 시각과 계획 날짜를 구분해요.", {value1: TIME_ZONE})));
    openInspector(labelDate(date),content,{modal:true});
  }
  /** Opens a problem in the workspace; the same look wherever a list offers it. */
  function solveButton(label,editor,hint=''){
    const b=btn('',()=>adapters.openEditor(editor),'dashboard-open');b.append(icon('code'),el('span','',label));if(hint)b.title=uiText(hint);return b;
  }
  function problemActions(e){const actions=el('div','inspector-actions'),editor=editorProblem(e);if(editor&&adapters.canOpenEditor?.())actions.append(btn('편집기에서 열기',()=>{closeInspector({returnFocus:false});adapters.openEditor(editor);},'button primary'));return actions;}
  function details(e,inspectorOptions={}){
    if(e.layer==='contest')return contestDetails(e);
    if(e.layer==='plan')return recommendation(e,inspectorOptions);
    if(e.layer==='mock')return mockDetails(e);
    const c=el('div','problem-details'),actions=problemActions(e);
    c.append(section('학습',facts([['결과',outcomeText(e)],...(e.platform_submissions?[['플랫폼 채점',submissionLabel(e)]]:[]),['풀이 시각',fmt(e.occurred_at)],['직접 기록 시간',spentTime(e)],['출처',EVIDENCE_LABELS[e.evidence_source]??'수동 기록'],['주제',e.pattern?.split(',').map(x=>topicLabel(x.trim())).join(' · ')||'미기록']])));
    if(e.reason)c.append(section('복습 · 메모',el('p','inspector-note',raw(e.reason))));
    const editable=(getState()?.events || []).some(x=>x.event_id===e.id&&x.source==='manual')&&e.status!=='superseded';
    const controls=el('div','actions');if(editable)controls.append(btn('기록 수정',()=>edit(e)));else controls.append(el('p','meta',e.status==='superseded'?'수정 전 기록 · 읽기 전용':'기록 수정은 원본 풀이 저장소에서 가능합니다.'));c.append(section('기록 관리',controls));
    const attempts=data().filter(x=>x.layer==='actual'&&x.problem_key===e.problem_key).sort((a,b)=>b.date.localeCompare(a.date));
    // One record is already told above; from the second on, each on its own line.
    if(attempts.length>1){
      const history=el('ul','attempt-history');
      for(const x of attempts){
        const line=el('li');line.append(el('strong','',x.date),el('span','',outcomeText(x)+(x.status==='superseded'?' · '+uiText('수정 전'):'')),el('span','meta',spentTime(x)));
        if(x.reason)line.append(el('p','meta',raw(x.reason)));history.append(line);
      }
      c.append(section(uiFormat('모든 시도 · {value1}',{value1:attempts.length}),history));
    }
    openInspector(title(e),c,{...inspectorOptions,sourceUrl:e.url||getState()?.curriculum?.problems?.find(p=>p.problem_key===e.problem_key)?.canonical_url,metadata:e.platform&&aboutProblem(e),actions});
  }
  function recommendation(e,inspectorOptions={}){
    const c=el('div','recommendation-detail'),basic=el('div','recommendation-basic');
    // One strip of short facts first (status, dates, stage, time); the explanation follows.
    const strip=el('dl','rec-facts');
    for(const[label,value]of [['학습 상태',[status(e),e.platform_submissions?'제출 확인':null].filter(Boolean).join(' · ')],['계획 날짜',e.date],['복습 기한',e.due_date||e.review_date||null],
      ['학습 단계',learningStageLabel(e)],['예상 시간',e.estimated_minutes==null?null:uiFormat("{value1}분",{value1:e.estimated_minutes})]]){
      if(value==null||value==='')continue;
      const item=el('div','rec-fact');item.append(el('dt','',label),el('dd','',value));strip.append(item);
    }
    basic.append(strip);
    const plan=getJournal()?.plan,same=plan&&e.snapshot_id===plan.snapshot_id;
    const slotIndex=same?(e.snapshot_slot_index??plan.slots.findIndex(s=>s.problem_key===e.problem_key&&s.kind===e.kind)):-1;
    const candidateIndex=same&&Number.isInteger(e.snapshot_candidate_index)&&plan.progression?.recommendation_candidates?.[e.snapshot_candidate_index]?.problem_key===e.problem_key?e.snapshot_candidate_index:-1;
    const back=()=>document.querySelector('.problem-inspector .inspector-body')?.prepend(btn('추천 문제로 돌아가기',()=>recommendation(e),'rec-text-button'));
    const explanation=renderRecommendationExplanation({root:basic,item:e,plan:slotIndex>=0||candidateIndex>=0?plan:{snapshot_id:e.snapshot_id,date:e.date},
      index:candidateIndex>=0?candidateIndex:slotIndex,collection:candidateIndex>=0?'/progression/recommendation_candidates':'/slots',
      translate:uiText,records:data(),onSource:entry=>{details(entry);back();}});
    if(e.scope)basic.append(companyBadge(e));
    if(AI_EXPLANATION&&(e.explanation?.results??[]).some(r=>['success','failed','in_progress','unknown'].includes(r.status)))basic.append(explanationContent(e));
    if(explanation.showFlow){
      const visual=el('div','recommendation-visual');visual.hidden=true;
      const tabs=el('div','recommendation-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label',uiText('문제 상세 보기'));
      const id='problem-'+crypto.randomUUID(),panels=[basic,visual];
      const activate=index=>{
        for(const [i,tab]of [...tabs.children].entries()){tab.setAttribute('aria-selected',String(index===i));tab.tabIndex=index===i?0:-1;panels[i].hidden=index!==i;}
        if(index===1)explanation.showFlow(visual);
      };
      for(const [index,label]of ['문제 정보','시각화'].entries()){
        const tab=btn(label,()=>activate(index),'recommendation-tab'),panel=panels[index];
        tab.id=id+'-tab-'+index;tab.setAttribute('role','tab');tab.setAttribute('aria-controls',id+'-panel-'+index);
        panel.id=id+'-panel-'+index;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);
        tab.addEventListener('keydown',event=>{
          const next=event.key==='ArrowRight'||event.key==='End'?1:event.key==='ArrowLeft'||event.key==='Home'?0:null;
          if(next!==null){event.preventDefault();activate(next);tabs.children[next].focus();}
        });
        tabs.append(tab);
      }
      c.append(tabs,basic,visual);activate(0);
    }else c.append(basic);
    const pane=openInspector(title(e),c,{...inspectorOptions,sourceUrl:e.url,metadata:e.platform&&aboutProblem(e),actions:problemActions(e),
      onClose:()=>{explanation.dispose();if(!inspectorOptions.container&&selectedDashboardProblem===e.problem_key)selectedDashboardProblem=null;markDashboardSelection();}});
    if(pane){pane.dataset.problemKey=e.problem_key;selectedDashboardProblem=e.problem_key;markDashboardSelection();}else explanation.dispose();
  }
  function explanationContent(e,{showUnavailable=false}={}){
    const c=section('AI 설명');c.classList.add('comparison-content');
    const results=e.explanation?.results||[],available=results.some(r=>r.status==='success'&&typeof r.text==='string'&&r.text.trim());
    c.append(el('p','meta ai-explanation-note','AI 설명은 사실성 검증 전입니다.'));
    if(!available)c.append(el('p','meta','저장된 AI 설명 0개'));
    const labels={success:'저장됨',failed:'생성 실패',not_configured:'설정 필요',not_generated:'미생성',in_progress:'생성 중',unknown:'결과 확인 불가'},columns=el('div','explanation-comparison');
    for(const provider of ['gemini','nvidia']){
      const r=results.find(x=>x.provider===provider);
      if(!showUnavailable&&(!r||['not_configured','not_generated'].includes(r.status)))continue;
      const visible=r?.status==='success'&&typeof r.text==='string'&&r.text.trim();
      const item=el(visible?'article':'details','explanation-provider'+(visible?' provider-success':' provider-diagnostic'));item.dataset.provider=provider;
      const head=el(visible?'header':'summary','ai-provider-heading'),name=el('strong','',provider==='gemini'?'Gemini':'NVIDIA NIM');
      head.append(providerIcon(provider),name);if(!visible)head.append(el('span','provider-status',r?labels[r.status]||'상태 미상':'기록 0건'));item.append(head);
      if(visible){
        item.append(el('p','inspector-note ai-provider-text',raw(r.text)));
        const metadata=disclosure('모델 · 출처',...(r.model?[el('p','meta',raw(r.model))]:[]),el('p','meta',r.cache_hit?'저장된 결과':'기록된 모델 출력'));metadata.classList.add('ai-provider-metadata');item.append(metadata);
      }else{
        if(r?.model)item.append(el('p','meta',raw(r.model)));
        if(r?.error)item.append(el('p','notice error',`${r.error.code||'오류'} ${r.error.http_status||''}`),el('p','meta',r.error.hint||'다른 공급자의 설명을 선택해 주세요.'));
      }
      columns.append(item);
    }
    c.append(columns);
    if(e.explanation?.fallback)c.append(disclosure('기본 설명',el('p','inspector-note',e.explanation.fallback.text)));
    c.append(disclosure('설명 이용 안내',el('p','meta','화면은 저장된 설명을 보여 줍니다. 공급자별 생성은 기존 CLI의 explain 명령을 사용합니다. 공급자 상태는 저장 기록 기준입니다.')));return c;
  }
  function edit(previous,date=localDate(new Date()),key=''){
    if(!previous)return; // New attempts are authored in the VS Code repository.
    const c=el('div','record-editor');c.append(el('p','meta',previous?'수정 내용은 새 기록으로 추가되며 기존 시도는 보존돼요.':'추천 날짜와 별개로 실제 풀이한 날짜·시각을 기록해 주세요.'));
    if(!getJournal()?.available){c.append(empty('학습 도구의 기존 풀이 기록 양식을 이용해 주세요.'),btn('학습 도구',()=>{document.querySelector('.workspace-dialog')?.close();adapters.tools();}));return openDialog('풀이 기록',c);}
    const form=el('form','form-grid');
    const control=(name,label,type,value)=>{const wrap=el('label','field',label),n=el('input');n.name=name;n.id=`record-${name}`;n.type=type;n.value=value??'';wrap.htmlFor=n.id;wrap.append(n);form.append(wrap);return n;};
    const problem=control('problem','문제 키','text',previous?.problem_key||key);problem.required=true;problem.readOnly=!!previous;problem.placeholder=uiText('예: leetcode:two-sum');
    const options=el('datalist');options.id='record-problems';
    const choices=new Map();for(const x of [...data(),...(getState()?.curriculum?.problems || [])])if(x.problem_key)choices.set(x.problem_key,title(x));
    for(const [k,v]of choices){const o=el('option','',v);o.value=k;options.append(o);}problem.setAttribute('list',options.id);form.append(options);
    const dateInput=control('date','실제 풀이 날짜','date',previous?.date||date);dateInput.required=true;dateInput.max=localDate(new Date());
    const time=previous?.occurred_at?new Intl.DateTimeFormat('en-GB',{timeZone:TIME_ZONE,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(previous.occurred_at)):'12:00:00';
    const timeInput=control('time',uiFormat("시각 ({value1})", {value1: TIME_ZONE}),'time',time);timeInput.required=true;timeInput.step='0.001';
    const wrap=el('label','field','결과'),outcome=el('select');outcome.id='record-outcome';wrap.htmlFor=outcome.id;
    // Policy v3 (ADR 005): only solved / unsolved; help is not recorded.
    for(const [v,t]of [['independent','해결'],['failed','미해결']]){const o=el('option','',t);o.value=v;outcome.append(o);}outcome.value=previous&&!completion(previous)?'failed':'independent';wrap.append(outcome);form.append(wrap);
    const minutes=control('minutes','직접 사용한 시간 (예: 10m, 40s · 선택)','text',previous&&(previous.self_seconds!=null||previous.self_minutes!=null)?recordedDuration(previous):'');minutes.placeholder=uiText('10m 또는 40s');minutes.pattern='[0-9]+[ms]';
    const error=el('p','form-error full');error.setAttribute('role','alert');const submit=el('button','button primary','저장');submit.type='submit';const cancel=btn('취소',()=>requestDialogClose(d),'button secondary');const footer=el('div','dialog-actions full');footer.append(cancel,submit);form.append(error,footer);c.append(form);
    const d=openDialog('풀이 기록 수정',c);
    let submittedPayload=null;
    form.addEventListener('submit',async event=>{event.preventDefault();error.textContent='';
      const unchanged=previous&&dateInput.value===previous.date&&timeInput.value===time;
      const occurred=unchanged?previous.occurred_at:new Date(`${dateInput.value}T${timeInput.value}+09:00`).toISOString();
      if(new Date(occurred)>new Date()){error.textContent=uiText('풀이 기록은 현재 시각까지 저장할 수 있어요.');return;}
      const duration=minutes.value.trim();
      if(duration&&!/^\d{1,5}[ms]$/.test(duration)||duration&&parseInt(duration,10)>(duration.endsWith('s')?86400:1440)){error.textContent=uiText('시간은 10m 또는 40s처럼 입력해 주세요 (최대 24시간).');return;}
      const payload={event_id:crypto.randomUUID(),problem_key:problem.value.trim(),outcome:outcome.value,hints:outcome.value==='independent'?false:null,self_minutes:duration.endsWith('m')?parseInt(duration,10):null,...(duration.endsWith('s')?{self_seconds:parseInt(duration,10)}:{}),occurred_at:occurred,activity_type:previous?.activity_type||'practice',...(previous?{supersedes:previous.id}:{}),...(previous?.transfer_from?{transfer_from:previous.transfer_from}:{})};
      submittedPayload??=payload;for(const control of form.querySelectorAll('input,select'))control.disabled=true;submit.disabled=true;try{const ok=await adapters.saveAttempt(submittedPayload);if(ok)d.close();else error.textContent=uiText('저장이 실패했어요. 화면 상단의 오류와 재시도 기록을 확인해 주세요.');}catch(e){error.textContent=e.message;}finally{submit.disabled=false;}
    });
  }
  function mockDetails(e){
    // Selection record only: problems are solved and judged on LeetCode; results come from recorded attempts.
    const c=el('div','mock-detail');
    c.append(section('구성',facts([['날짜',labelDate(e.date)],['풀이 시간',solvingTime(e.duration_minutes)],['난이도',`Easy ${e.composition?.easy ?? 0} · Medium ${e.composition?.medium ?? 0} · Hard ${e.composition?.hard ?? 0}`],
      ['예상 해결',uiFormat("{value1}문제 (보수적) · 목표 {value2}", {value1: e.expected_solved, value2: e.target_expected})],['기록된 결과',uiFormat("{value1} / {value2}문제", {value1: e.attempted, value2: e.problems.length})],['선정 정책',e.policy || '미기록']])));
    const basis=section('선정 근거');
    if(e.archived)basis.append(el('p','notice','백업에서 복원된 보관 기록이에요.'));
    if(e.evidence_label)basis.append(el('p','inspector-note','LeetCode 풀이 근거가 부족해 기본 난이도 구성을 사용했어요.'),el('p','meta',e.evidence_label));
    for(const n of e.notes ?? [])basis.append(el('p','meta',n));
    if(basis.childElementCount>1)c.append(basis);
    const list=el('ol','mock-problems');
    for(const p of e.problems){
      const item=el('li',`mock-problem${p.result?' recorded':''}`),head=el('div','mock-problem-head');
      head.append(el('span','tag',LEVELS[p.level] || '레벨 미상'));const a=link(p.title || p.problem_key,p.url);head.append(a || el('strong','',p.title || p.problem_key));
      item.append(head,el('p','meta',[uiFormat("해결 확률 {value1}–{value2} (보수적–평균)", {value1: p.p_conservative, value2: p.p_mean}),(p.tags || []).join(', ') || '태그 미지정'].join(' · ')),el('p','mock-reason',p.reason));
      item.append(el('p',`mock-result${p.result?'':' pending-result'}`,p.result?[p.result.symbol,p.result.text].filter(Boolean).join(' ')+` · ${p.result.date}`:'첫 시도를 기록하면 여기에 보여요.'));
      list.append(item);
    }
    c.append(section(uiFormat("문제 · {value1}", {value1: e.problems.length}),list,el('p','meta','LeetCode에서 풀고 채점해 주세요. 결과는 VS Code 풀이 저장소에 작성하고 Git으로 동기화하면 여기에 표시돼요.')));
    openInspector(title(e),c);
  }
  // Contests are events to take part in: show when/how long and how to join; no suitability verdict or cache badge.
  const joined=e=>{const ps=getState()?.participation ?? [],gone=new Set(ps.map(p=>p.supersedes).filter(Boolean));return ps.filter(p=>!gone.has(p.entry_id)&&p.contest_id===(e.contest_id ?? e.id?.replace(/^contest:/,'')));};
  function contestDetails(e){const c=el('div','contest-detail');
    c.append(section('일정',facts([['플랫폼',e.platform||'미확인'],['시작 (KST)',fmt(e.start_at)||'미확인'],['진행 시간',e.duration_minutes==null?'미확인':contestDuration(e.duration_minutes)],...(e.rated_range?[['Rated 범위',e.rated_range]]:[])]),el('p','inspector-note contest-tip','처음 몇 문제에만 집중해도 충분해요. 끝난 뒤 못 푼 문제를 풀이와 함께 다시 보는 업솔빙으로 이어가 보세요.')));
    const records=joined(e),participation=section('참여');if(records.length)participation.append(el('p','meta',uiFormat("참여 기록: {value1}", {value1: records.map(r=>`${r.mode} · ${r.outcome} · ${fmt(r.occurred_at)}`).join(' / ')})));
    const actions=el('div','actions contest-actions');const a=link('대회 페이지 열기',e.url);if(a){a.className='button';actions.append(a);}
    actions.append(btn('참여 기록 남기기',()=>{const box=el('div');box.append(adapters.participationCard(),adapters.participationHistory());openDialog('대회 참여 기록',box);}),
      btn('캘린더에서 날짜 보기',()=>{selected=cursor=e.date;document.querySelector('dialog[open]')?.close();if(adapters.navigate)adapters.navigate('calendar');else render('calendar');}));participation.append(actions);c.append(participation);
    const source=el('details','inspector-disclosure contest-source');source.append(el('summary','','일정 출처'));const sourceFacts=el('dl','inspector-facts');
    for(const[k,v]of [['제공처',e.source==='manual'?'직접 입력':e.source_kind==='community_clist_mirror'?'커뮤니티 일정 미러 (CLIST → ContestDeck)':e.source_kind==='official'?'플랫폼 공식 일정':'제공처 정보'],[e.source==='manual'?'저장 시각':'마지막 동기화',e.fetched_at?fmt(e.fetched_at):'미확인'],['원본 갱신 시각',e.source_updated_at?fmt(e.source_updated_at):'제공처 미제공']])sourceFacts.append(el('dt','',k),el('dd','',v));
    source.append(sourceFacts,el('p','meta',e.stale?'최근 동기화에 실패해 이전에 받아 둔 일정이에요. 시작 시각은 대회 페이지에서 한 번 더 확인해 주세요.':'시작 시각과 참가 조건은 대회 페이지에서 확인해 주세요.'));c.append(section('출처',source));
    openInspector(title(e),c);
  }
  // Selecting a date shows it in the Inspector; while the Inspector is already open it follows the selection.
  // open: a click (or Enter) on a day also shows everything on it in a dialog; arrow keys only move the selection.
  function selectDay(date,{open=false}={}) {
    selected=date;
    // Same month on screen: patch selection in place (no rebuild, scroll and focus stay); otherwise full render.
    const cell=root.querySelector(`.calendar-cell[data-date="${date}"]`),detail=root.querySelector('.calendar-selected');
    if(view==='calendar'&&cell&&detail&&renderedCalendar===cursor.slice(0,7)){
      for(const c of root.querySelectorAll('.calendar-cell[data-date]')){const on=c.dataset.date===date,b=c.querySelector('.calendar-date');c.classList.toggle('selected',on);if(b){b.setAttribute('aria-pressed',String(on));b.tabIndex=on?0:-1;}}
      detail.replaceWith(calendarDetail(calendarEvents()));
    }else render();
    root.querySelector(`[data-date="${date}"] .calendar-date`)?.focus({preventScroll:true});
    if(open)daily(date);
  }
  function markDashboardSelection(){for(const row of root.querySelectorAll('.dashboard-work-row,.recommendation-alternative'))row.classList.toggle('selected',row.dataset.problemKey===selectedDashboardProblem);}
  let sideHeight=null; // the dashboard's one size observer, replaced on each redraw
  let stepperOpen=false; // the daily target stepper stays open across redraws until closed
  let justDrawn=null;    // the item the last draw opened, for her line until the next redraw
  // 알디 lives in the app's status bar (desktop/ui/companion-dock.mjs), on every screen. The dashboard only tells her
  // what it knows from the records: her mood, the line for it, and today's first open problem.
  function announceCompanion(streak,task){
    if(window.parent===window)return;
    const mood=companionMood({...streak,opened:!!justDrawn}),todo=task?.items?.find(i=>!i.done);
    const line=justDrawn?uiFormat('{value1}이(가) 열렸어요!',{value1:uiText(justDrawn.name)}):uiText(COMPANION_LINES[mood]);
    window.parent.postMessage({type:'algorithm-companion',mood,line,todo:todo?.title??null},window.location.origin);
  }
  function dashboard(){
    const events=data(),model=dashboardQueues(events,getJournal());let bojPromise=null;const bojOnce=()=>bojPromise??=bojRequest().then(keepPicks);const overview=el('article','dashboard-overview'),head=heading('대시보드',labelDate(model.today)),actions=el('div','page-actions');
    actions.append(difficultyToggle(),btn('학습 기록 보기',()=>{adapters.navigate?adapters.navigate('analytics'):render('analytics');},'rec-text-button'),btn('문제 탐색',()=>adapters.navigate?adapters.navigate('explorer'):render('explorer'),'rec-primary'));
    head.append(actions);overview.append(head);
    // Goal-oriented strip (process over volume): 목표 · 오늘의 과제 · 추첨. No solve/attempt counts.
    const summary=el('div','dashboard-summary goal-strip'),goal=goalSummary(getJournal()?.plan,model.today),task=todayTask(getJournal(),events,model.today,loadDailyTarget()),streak=dailyStreak(events,model.today);
    // One text line per item (no cards): icon + label + value + one short note.
    const item=(cls,glyph,label)=>{const row=el('p','goal-item '+cls);if(glyph)row.append(glyph);row.append(el('span','goal-label',label));summary.append(row);return row;};
    const goalRow=item('goal-target',icon('flag'),'목표');
    const goalName=btn(goal.label?uiText(goal.label)+(goal.tier?' · '+goal.tier:''):'목표 정하기',openGoals,'goal-value');goalName.title=uiText('목표 · 설문 · 배치 테스트 열기');goalRow.append(goalName,el('span','meta goal-note',goal.dday===null?(goal.label?'목표일 미정':'설문에 답하면 추천이 목표에 맞춰져요'):goal.dday>0?'D-'+goal.dday+' ('+goal.target_date+')':goal.dday===0?'D-day':'D+'+(-goal.dday)+' ('+goal.target_date+')'));
    const stepLine=el('span','meta goal-note');stepLine.hidden=true;goalRow.append(stepLine);
    bojOnce().then(lane=>{const entry=lane?.entry?.title,level=lane?.level?.name,exam=lane?.exam;if(!entry&&!level)return;
      const plan=exam?uiFormat('푼 유형 {value1}/{value2}개',{value1:exam.rounds[0].done,value2:exam.types}):entry?uiText('백준 단계')+' '+uiText(entry):null;
      stepLine.textContent='· '+[plan,level?uiText('현재 추정')+' '+level:null].filter(Boolean).join(' · ');stepLine.hidden=false;}).catch(()=>{});
    const pair=el('div','goal-pair');summary.append(pair);const pairItem=(cls,glyph,label)=>{const row=el('p','goal-item '+cls);if(glyph)row.append(glyph);row.append(el('span','goal-label',label));pair.append(row);return row;};
    const taskRow=pairItem('goal-task',icon('check'),'오늘의 과제');
    // one square per problem of the target, filled by today's records (titles of what was recorded on hover)
    const pips=el('span','goal-pips');pips.setAttribute('aria-hidden','true');const doneItems=task.items.filter(i=>i.done);
    for(let n=0;n<Math.min(task.total,10);n++){const pip=el('i','goal-pip'+(n<task.done?' is-done':''));if(doneItems[n])pip.title=problemName(doneItems[n].title,doneItems[n].problem_key);pips.append(pip);}
    taskRow.append(el('strong','goal-value',task.total?task.done+' / '+task.total:'—'),pips,el('span','meta goal-note',task.total?(task.done>=task.total?'완료':'오늘 기록한 문제가 채워져요'):'오늘 추천 0건'));
    // the daily target: how many problems a day; without one, what the learner usually does on a day decides
    const goalButton=btn(task.target?uiFormat('하루 {value1}문제',{value1:task.target}):uiText('하루 목표 정하기'),()=>{stepper.hidden=!stepper.hidden;stepperOpen=!stepper.hidden;},'goal-target-button');
    goalButton.title=uiText('오늘의 과제 개수 바꾸기');
    const stepper=el('span','goal-stepper');stepper.hidden=!stepperOpen;
    const setTarget=n=>{saveDailyTarget(Math.max(1,Math.min(10,n)));render('dashboard');};
    const current=task.target??Math.max(1,task.total);
    const minus=btn('',()=>setTarget(current-1),'goal-step'),plus=btn('',()=>setTarget(current+1),'goal-step');
    minus.append(icon('minus'));plus.append(icon('plus'));minus.setAttribute('aria-label',uiText('하나 줄이기'));plus.setAttribute('aria-label',uiText('하나 늘리기'));
    minus.disabled=current<=1;plus.disabled=current>=10;
    stepper.append(minus,el('strong','',uiFormat('{value1}문제',{value1:current})),plus);
    // 오늘의 과제 is the learner's own daily target, not a quota from the app: say so beside it
    const taskWhy=infoTip(document,['오늘의 과제는 내가 정하는 하루 목표예요.','하루 목표 정하기에서 하루에 풀 문제 수를 정하면, 오늘 기록한 문제가 칸을 채워요.',
      '정하지 않으면 공부하는 날에 평소 푸는 문제 수로 정해져요.'].map(uiText),uiText('오늘의 과제란'));
    taskRow.append(goalButton,stepper,taskWhy);
    // 추첨 (draw-ticket-v2): tickets from problems that were hard for the learner, a draw button, and what the next ticket
    // takes. The points come from the records (/api/local/boj → draws); the draws spent stay on this computer.
    const drawRow=pairItem('goal-streak',icon('gift'),'추첨');
    const drawValue=el('strong','goal-value','—'),drawNote=el('span','meta goal-note',uiText('기록으로 계산하는 중'));
    const drawButton=btn('뽑기',()=>{},'goal-target-button draw-button');drawButton.disabled=true;
    const why=infoTip(document,['백준 · Codeforces · AtCoder에서 내 실력보다 높은 문제를 풀면 1장씩 받아요.',
      '한 장으로 알디의 옷 · 머리색 · 표정 중 하나를 뽑아 열어요. 드문 모습일수록 덜 나와요.',
      'AI를 썼는지는 따지지 않아요. AI로 풀어서라도 열고 싶다면 그렇게 하셔도 돼요.'].map(uiText),uiText('추첨권이란'));
    why.classList.add('draw-info');
    drawRow.append(drawValue,drawNote,drawButton,why,el('span','meta goal-note draw-streak',uiFormat('연속 {value1}일',{value1:streak.days})));
    bojOnce().then(lane=>{
      const d=lane?.draws;if(!d)return void(drawNote.textContent=uiText('내 실력보다 높은 문제를 기록하면 추첨권이 생겨요'));
      const spent=loadDraws(),left=Math.max(0,d.tickets-spent.used),locked=CHARACTER_ITEMS.some(i=>!isOpen(i,spent.owned));
      drawValue.textContent=uiFormat('추첨권 {value1}장',{value1:left});
      // the level a problem has to beat right now: Baekjoon always, Codeforces/AtCoder once the learner solved there
      const beat=[d.levels?.baekjoon?.name?uiText('백준')+' '+d.levels.baekjoon.name:null,
        ...['codeforces','atcoder'].filter(p=>d.levels?.[p]?.n>0).map(p=>PLATFORM_NAMES[p]+' '+d.levels[p].rating)].filter(Boolean);
      drawNote.textContent=uiFormat('{value1}보다 높은 문제를 풀면 1장',{value1:beat.join(' · ')})
        +(d.today_tickets?' · '+uiFormat('오늘 +{value1}장',{value1:d.today_tickets}):'');
      // what the last draw opened, said here too (the character may be off)
      if(justDrawn)drawNote.textContent=uiFormat('{value1}({value2}) 열림 · 설정 → 캐릭터에서 골라 보세요',{value1:uiText(justDrawn.name),value2:uiText(RARITY[justDrawn.rarity].name)});
      drawButton.disabled=!left||!locked;if(!locked)drawButton.title=uiText('모두 열렸어요');
      drawButton.onclick=()=>{
        const now=loadDraws();if(d.tickets-now.used<=0)return;
        const random=()=>crypto.getRandomValues(new Uint32Array(1))[0]/2**32,item=drawItem(now.owned,random);if(!item)return;
        saveDraws({used:now.used+1,owned:[...now.owned,item.id]});justDrawn=item;
        render('dashboard');setTimeout(()=>{justDrawn=null;},4000);
      };
    }).catch(()=>{drawNote.textContent=uiText('추첨 정보를 불러오지 못했어요');});
    overview.append(summary);
    const layout=el('div','dashboard-layout'),primary=el('div','dashboard-primary'),aside=el('aside','dashboard-secondary');
    // 오늘 할 문제: what is to be done today — carried-over problems, today's reviews and the problems today's plan chose. The other
    // candidates open from their region of 오늘의 학습, in the side panel, with the same rows.
    const issue=el('section','dashboard-issues'),issueHead=el('div','section-heading'),issueCount=el('span','meta');
    issueHead.append(el('h2','','오늘 할 문제'),issueCount);issue.append(issueHead);
    const LANE_NAMES={overdue:'밀린 문제',reviews:'오늘 복습',today:'오늘 추천'};
    function laneNote(region){
      if(region!=='reviews')return null;
      const note=el('span','issue-lane-note'),waiting=getJournal()?.review_load?.waiting??0;
      if(waiting)note.append(el('span','meta',uiFormat('대기 {value1}개',{value1:waiting})));
      note.append(btn('복습 설정',()=>adapters.navigate?.('settings'),'text-button review-settings-link'));return note;
    }
    function issueRow(item,region,reason=''){
      const wrap=el('div','dashboard-work-row daily-issue-row');wrap.dataset.problemKey=item.problem_key;
      const main=row(item,()=>disposeCanvas.show?disposeCanvas.show(item):details(item));main.dataset.focus='dashboard-problem:'+item.problem_key;
      // The name has its own line, so a long one never hides what follows: judge and level, then why this problem is here
      // (a plain recommendation only names its kind of practice).
      const why=main.querySelector('.row-text>.meta'),titleNode=main.querySelector('.row-text>strong'),review=reviewCopy(item),origin=el('span','row-origin');
      origin.append(aboutProblem(item));titleNode.title=titleNode.textContent;titleNode.after(origin);
      why.textContent=reason||(review?uiFormat(review.line,{value1:review.short}):[item.carried_from?uiText('추천한 날')+' '+item.carried_from:item.due_date?uiText('복습 기한')+' '+item.due_date:null,
        uiText(learningStageLabel(item))].filter(Boolean).join(' · '));
      why.title=why.textContent;why.classList.add('dashboard-due');
      if(!reason&&!review&&!item.carried_from&&!item.due_date){why.classList.add('is-kind');origin.append(why);}
      // The first icon is the badge: a review's also shows its step.
      main.querySelector(':scope>.row-status')?.remove();
      const mark=markOf(item.problem_key)??{kind:'planned',state:'later',label:region==='overdue'?'밀린 문제':'추천',step:null};
      planSymbol(main.querySelector('.event-symbol'),mark,{steps:true});
      const action=el('div','daily-issue-actions'),url=recommendationUrl(item.url);
      // in the app: 풀기 opens it in the workspace and records it in today's log (solved later = a new line on that day)
      const editor=adapters.canOpenEditor?.()?editorProblem(item):null;
      if(editor)action.append(solveButton('풀기',editor,'코드 워크스페이스에서 열고 오늘 기록에 추가해요'));
      else if(url){const open=el('a','dashboard-open','문제 열기 ↗');open.href=url;open.target='_blank';open.rel='noopener noreferrer';action.append(open);}
      // A marked problem can also be reviewed with a similar one (R47): solving either alone moves the review on.
      const other=item.similar,otherUrl=other?recommendationUrl(other.url):null,otherEditor=other&&editor?editorProblem(other):null;
      if(otherEditor||otherUrl){
        const open=otherEditor?solveButton('비슷한 문제',otherEditor):el('a','dashboard-open','비슷한 문제 ↗');
        if(!otherEditor){open.href=otherUrl;open.target='_blank';open.rel='noopener noreferrer';}
        open.title=uiFormat('‘{value1}’ 문제를 열어요. 혼자 풀면 이 복습이 끝나요.',{value1:other.title});action.append(open);
      }
      wrap.append(main,action);return wrap;
    }
    const issueRows=(region,items,reasons=[])=>{const list=el('div','daily-issue-list');list.append(...items.map((item,i)=>issueRow(item,region,reasons[i])));return list;};
    /** The side panel's list for a region (Base · 추천 근거: the recommended problems with what counted most). */
    function regionList(region,items,reasons=[]){
      const box=document.createDocumentFragment(),note=laneNote(region);if(note)box.append(note);
      if(!items.length)box.append(el('p','dashboard-empty',region==='sources'?'저장된 추천 0건':'이 구역의 문제 0건'));
      else box.append(issueRows(region,items,reasons));
      return box;
    }
    function showIssues({today,...rest},colors){
      const regions={...rest,today:today.filter(item=>{const mark=markOf(item.problem_key);return mark?.kind==='planned'&&mark.state==='today';})};
      const lanes=Object.keys(LANE_NAMES).filter(region=>regions[region].length);
      issueCount.textContent=uiFormat('{value1}개',{value1:lanes.reduce((n,region)=>n+regions[region].length,0)});
      for(const region of lanes){
        const head=el('div','issue-lane-head'),name=el('h3','',uiText(LANE_NAMES[region])+' '+regions[region].length),note=laneNote(region);
        head.dataset.region=region;head.style.setProperty('--region-color',colors[region]);
        head.append(name);if(note)head.append(note);issue.append(head,issueRows(region,regions[region]));
      }
      if(!lanes.length)issue.append(el('p','dashboard-empty','오늘 계획을 모두 마쳤어요.'));
      markDashboardSelection();
    }
    const pipelineExplanation=el('section','pipeline-explanation');pipelineExplanation.hidden=true;aside.append(pipelineExplanation);
    const conceptMastery=document.createDocumentFragment(); // 개념별 숙련도, the side panel's last block
    disposeCanvas=renderDashboardPipeline({conceptRoot:conceptMastery,conceptLabel:topicLabel,openProblem:adapters.canOpenEditor?.()?problem=>adapters.openEditor(problem):undefined,refreshBoj:()=>(adapters.request?adapters.request('/local/boj/refresh',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}):fetch('/api/local/boj/refresh',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.json()))
      // new Baekjoon picks can change today's plan (R38 보충): reload it, after the list has shown them
      .then(result=>{setTimeout(()=>adapters.reloadJournal?.(),1200);return result;}),
      loadBoj:bojOnce,root:primary,explanationRoot:pipelineExplanation,plan:getJournal()?.plan,records:events,
      overdue:model.lanes.overdue,reviews:model.lanes.reviews,excluded:[...model.lanes.overdue,...model.lanes.reviews,...activeAttempts(events).filter(a=>a.date===model.today)].map(a=>a.problem_key),
      translate:uiText,regionList,onRegion:region=>{dashboardRegion=region;},
      // Layered detail in the existing selection panel (specs/hci-usability/problem-detail.md); the drawer is "전체 상세 보기".
      detailMeta:aboutProblem,
      detailActions:item=>{const actions=el('div','pipeline-detail-buttons'),url=recommendationUrl(item.url),editor=editorProblem(item);if(url){const a=el('a','button secondary','문제 원문 ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';actions.append(a);}if(editor&&adapters.canOpenEditor?.())actions.append(btn('편집기에서 열기',()=>adapters.openEditor(editor),'button primary'));return actions.childElementCount?actions:null;},
      aiSection:item=>(item.explanation?.results??[]).some(r=>r.status==='success'&&typeof r.text==='string'&&r.text.trim())?explanationContent(item):null,
      openFull:item=>details(item,{modal:true}),
      onBeforeDetailChange:()=>{if(pipelineExplanation.querySelector('.inspector-inline'))closeInspector({returnFocus:false});},
      onDetailSelect:item=>{selectedDashboardProblem=item.problem_key;dashboardDetailKey=item.problem_key;markDashboardSelection();},
      onDetailClose:()=>{selectedDashboardProblem=null;dashboardDetailKey=null;markDashboardSelection();}});
    // Local evidence polling re-renders the dashboard (a feedback write bumps the revision): keep the open selection.
    showIssues(disposeCanvas.regions,disposeCanvas.colors);
    if(dashboardDetailKey&&!disposeCanvas.showKey(dashboardDetailKey))dashboardDetailKey=null;
    else if(dashboardRegion)disposeCanvas.openRegion(dashboardRegion);
    primary.append(issue);
    // Each block of the side panel: a heading with its link at the end of the line, then compact rows.
    const asideBlock=(cls,name,link=null)=>{const panel=el('section',cls),head=el('div','section-heading');head.append(el('h2','',name));if(link)head.append(link);panel.append(head);return panel;};
    const asideEmpty=text=>el('p','meta aside-empty',text),goTo=route=>()=>adapters.navigate?adapters.navigate(route):render(route);
    const monthDay=date=>String(date??'').slice(5).replace('-','.');
    const recent=asideBlock('recent-activity','최근 활동',btn('전체 기록',goTo('analytics'),'text-button'));
    if(!model.recent.length)recent.append(asideEmpty('첫 시도를 기록하면 여기에 표시됩니다.'));
    for(const event of model.recent.slice(0,5)){
      const line=btn('',()=>details(event),'aside-row');line.title=title(event);
      line.append(markName(el('strong','',raw(title(event))),markOf(event.problem_key,{solved:true})),el('span','aside-row-end',status(event)),
        el('span','meta',[monthDay(event.date),uiText(PLATFORM_NAMES[event.platform]??event.platform)].filter(Boolean).join(' · ')));
      recent.append(line);
    }
    // 최근 14일 시도/해결 막대는 데일리 스트릭(기록한 날 여부)으로 대체했습니다.

    const contest=asideBlock('next-contest','다가오는 대회',btn('대회 일정',goTo('contests'),'text-button'));
    // Up to three upcoming contests (stored schedule), each with its D-day.
    const upcoming=events.filter(e=>e.layer==='contest'&&Date.parse(e.start_at)>=Date.now()).sort((x,y)=>Date.parse(x.start_at)-Date.parse(y.start_at)).slice(0,3);
    if(!upcoming.length)contest.append(asideEmpty('예정 대회를 불러오면 여기에 표시됩니다.'));
    for(const c of upcoming){
      const days=Math.round((Date.parse(localDate(new Date(c.start_at))+'T00:00:00Z')-Date.parse(model.today+'T00:00:00Z'))/864e5);
      const line=btn('',()=>contestDetails(c),'aside-row');line.title=title(c);
      line.append(el('strong','',raw(title(c))),el('span','aside-row-end',days>0?'D-'+days:'D-day'),el('span','meta',`${PLATFORM_NAMES[c.platform]??c.platform} · ${fmt(c.start_at)}`));
      contest.append(line);
    }
    // A live major contest (CF Div/Educational/Global, AtCoder ABC/ARC/AGC, LeetCode Weekly/Biweekly): one line with time left and its page.
    const MAJOR=/Div\.?\s?[1-4]|Educational|Global Round|Beginner Contest|Regular Contest|Grand Contest|Weekly Contest|Biweekly Contest|\bA[BRG]C\s?\d/i,nowMs=Date.now();
    const live=events.filter(e=>e.layer==='contest'&&MAJOR.test(e.title??'')&&Date.parse(e.start_at)<=nowMs&&nowMs<Date.parse(e.start_at)+(Number(e.duration_minutes)||0)*60000)[0];
    if(live){const left=Math.max(0,Math.round((Date.parse(live.start_at)+live.duration_minutes*60000-nowMs)/60000)),row=el('div','contest-live');row.append(el('span','contest-live-dot'),el('span','contest-live-label','진행 중'),btn(title(live),()=>contestDetails(live),'contest-live-name'),el('span','meta',uiFormat('{value1}분 남음',{value1:left})));const a=link('참가',live.url);if(a)row.append(a);contest.append(row);}
    aside.append(contest);
    aside.append(recent);
    const journal=getJournal(),focus=journal?.focus;if(focus?.pattern){const panel=asideBlock('current-focus','현재 학습 초점'),name=el('p','focus-name');
      name.append(el('strong','',topicLabel(focus.pattern)),el('span','meta',({step_up:'난이도 확장',step_down:'기초 점검',consolidate:'같은 난이도 연습',transfer:'다른 플랫폼 응용',stretch:'도전 문제',practice:'연습'})[focus.stage]??focus.stage??'단계 미기록'));panel.append(name);
      // Stored engine values for the focus concept: mastery (0–1), recorded successes, review flags, candidates in this concept.
      const p=(journal.patterns??[]).find(x=>x.pattern===focus.pattern);
      if(p&&Number.isFinite(p.score)){const meter=el('div','focus-meter');const bar=el('span','focus-bar');const fill=el('i','focus-fill');fill.style.width=Math.round(Math.max(0,Math.min(1,p.score))*100)+'%';bar.append(fill);meter.append(el('span','meta',uiText('숙련도')),bar,el('strong','',p.score.toFixed(2)+' / 1'));panel.append(meter);}
      const facts=[p&&Number.isFinite(p.successes)?uiFormat('성공 기록 {value1}건',{value1:p.successes}):null,p&&Number.isFinite(p.review_records)?uiFormat('복습 표시 {value1}건',{value1:p.review_records}):null,(()=>{const n=(journal.days?.[0]?.entries??[]).filter(e=>e.concept===focus.pattern).length;return n?uiFormat('이 개념 추천 후보 {value1}개',{value1:n}):null;})()].filter(Boolean);
      if(facts.length){const line=el('p','meta focus-facts');for(const f of facts)line.append(el('span','focus-fact',f));panel.append(line);}
      aside.append(panel);}
    // 이번 주: the stored weekly report's activity counts (records, per platform).
    const week=journal?.weekly;if(week?.activity){const panel=el('section','week-summary');panel.append(el('div','section-heading'));panel.firstChild.append(el('h2','','이번 주'),el('span','meta',`${String(week.week_start).slice(5)} – ${String(week.week_end).slice(5)}`));
      panel.append(el('p','week-total',uiFormat('기록 {value1}건',{value1:week.activity.total??0})));
      const list=el('div','week-platforms');for(const [platform,n] of Object.entries(week.activity.by_platform??{}).sort((a,b)=>b[1]-a[1])){const r=el('div','week-platform');const bar=el('span','focus-bar');const fill=el('i','focus-fill');fill.style.width=Math.round(n/Math.max(1,week.activity.total)*100)+'%';bar.append(fill);r.append(el('span','',PLATFORM_NAMES[platform]??platform),bar,el('strong','',String(n)));list.append(r);}
      if(list.childElementCount)panel.append(list);aside.append(panel);}
    aside.append(conceptMastery);
    // a comment marks her place (no wrapper, so the sidebar's sibling rules still apply)
    announceCompanion(streak,task);
    // A side column taller than the window sticks by its end, so its last block stays in view while the page scrolls.
    const stick=()=>{aside.style.top=Math.min(12,window.innerHeight-aside.offsetHeight-12)+'px';};
    sideHeight?.disconnect();sideHeight=new ResizeObserver(()=>{if(aside.isConnected)stick();else sideHeight.disconnect();});
    sideHeight.observe(aside);sideHeight.observe(document.documentElement);
    layout.append(primary,aside);overview.append(layout);root.append(overview);markDashboardSelection();
  }
  function calendarEvents(){
    // Reviews have their own switch in 필터, whether the plan of a day holds them or they wait for a later day.
    const isReview=e=>e.layer==='plan'&&e.kind==='review',all=data();
    const events=[...filterCalendarEvents(all.filter(e=>!isReview(e)),layers),...(showQueue?all.filter(e=>isReview(e)&&e.status!=='superseded'):[])]
      .filter(e=>!calendarPlatform||e.platform===calendarPlatform);
    if(showQueue)for(const item of [...reviewQueue(getJournal()),...plannedReviews(getJournal())])if((!calendarPlatform||item.platform===calendarPlatform)&&!events.some(e=>e.problem_key===item.problem_key&&e.date===item.date&&e.kind==='review'))events.push(item);
    return events;
  }
  // Calendar cells show one tag per category (icon + name + count, category colour); recorded = filled, scheduled = dashed.
  const DOT_KINDS=[['solved','해결'],['attempted','시도'],['review','복습'],['planned','예정'],['contest','대회']];
  const SCHEDULED=new Set(['planned','review','mock','contest']);
  const LAYER_MENU=[['solved','해결'],['attempted','시도'],['planned','예정'],['review','복습'],['mock','모의 대회'],['contest','대회']];
  function dayDots(list) {
    const by=new Map(calendarMarks(list).groups.map(([k,,rows])=>[k,rows])),dots=[],parts={recorded:[],scheduled:[]};
    for(const [k,name] of DOT_KINDS){
      const rows=k==='contest'?[...(by.get('contest')??[]),...(by.get('mock')??[])]:by.get(k);if(!rows?.length)continue;
      const kind=k==='contest'&&!by.has('contest')?'mock':k,label=kind==='mock'?'모의 대회':name;
      const dot=el('span',`calendar-tag calendar-event ${kind} ${SCHEDULED.has(kind)?'scheduled':'recorded'}`);dot.dataset.kind=kind;
      dot.title=uiText(`${label} ${rows.length} · ${rows.slice(0,4).map(title).join('; ')}${rows.length>4?' 외':''}`);dot.append(icon(kind),el('span','calendar-tag-name',label),el('span','calendar-tag-count',String(rows.length)));dots.push(dot);
      parts[SCHEDULED.has(kind)?'scheduled':'recorded'].push(`${label} ${rows.length}`);
    }
    return {dots,parts};
  }
  let menuOpen=null;
  function dismissMenu({returnFocus=false}={}) {
    const key=menuOpen;menuOpen=null;root.querySelector('.cal-menu')?.remove();
    for(const b of root.querySelectorAll('[aria-haspopup]'))b.setAttribute('aria-expanded','false');
    if(returnFocus&&key)root.querySelector(`[data-focus="menu:${key}"]`)?.focus({preventScroll:true});
  }
  function openMenu(key) {menuOpen=key;render();queueMicrotask(()=>root.querySelector('.cal-menu [role^=menuitem]:not(:disabled)')?.focus({preventScroll:true}));}
  function menuItem(label,key,{glyph,kind='menuitem',checked=false,onSelect,hint,disabled=false}) {
    const b=el('button','menu-item');b.type='button';b.disabled=disabled;b.setAttribute('role',kind);b.dataset.focus=`mi:${key}`;
    if(kind!=='menuitem'){b.setAttribute('aria-checked',String(checked));const mark=el('span','menu-check');if(checked)mark.append(icon('check'));b.append(mark);}
    if(glyph){const g=el('span',`menu-glyph ${glyph}`);g.append(icon(glyph));b.append(g);}
    b.append(el('span','menu-label',label));if(hint)b.append(el('kbd','menu-hint',hint));
    b.addEventListener('click',()=>onSelect());return b;
  }
  const menuHeading=text=>{const h=el('div','menu-heading',text);h.setAttribute('role','presentation');return h;};
  const menuSeparator=()=>{const s=el('div','menu-separator');s.setAttribute('role','separator');return s;};
  function toolMenu(key,{text='',name,glyph,active=false,content}) {
    const wrap=el('div','cal-menu-wrap'),open=menuOpen===key;
    const trigger=btn(text,()=>{if(menuOpen===key)dismissMenu({returnFocus:true});else openMenu(key);},`tb-button${text?'':' icon'}${active?' active':''}`);
    trigger.dataset.focus=`menu:${key}`;trigger.prepend(icon(glyph));trigger.setAttribute('aria-label',active?uiFormat("{value1} (적용 중)", {value1: name}):name);trigger.title=name;
    trigger.setAttribute('aria-haspopup','menu');trigger.setAttribute('aria-expanded',String(open));
    if(active){const dot=el('i','filter-dot');dot.setAttribute('aria-hidden','true');trigger.append(dot);}
    wrap.append(trigger);
    if(open){
      const menu=el('div','cal-menu');menu.setAttribute('role','menu');menu.setAttribute('aria-label',name);content(menu);
      menu.addEventListener('keydown',event=>{
        const items=[...menu.querySelectorAll('[role^=menuitem]:not(:disabled)')],at=items.indexOf(document.activeElement);
        const next={ArrowDown:(at+1)%items.length,ArrowUp:(at-1+items.length)%items.length,Home:0,End:items.length-1}[event.key];
        if(next!==undefined){event.preventDefault();items[next]?.focus();}
      });
      wrap.append(menu);
    }
    return wrap;
  }
  let renderedCalendar='';
  function renderCalendar(){
    renderedCalendar=cursor.slice(0,7);
    const events=calendarEvents(),today=localDate(new Date()),dates=calendarDates(cursor),focusDate=dates.includes(selected)?selected:dates[0];
    const filtersActive=!showQueue||Object.values(layers).some(v=>!v)||Boolean(calendarPlatform);
    const tools=el('div','calendar-toolbar'),left=el('div','calendar-navigation');tools.setAttribute('role','toolbar');tools.setAttribute('aria-label',uiText('캘린더 도구 모음'));
    const iconButton=(glyph,name,action)=>{const b=btn('',action,'tb-button icon');b.append(icon(glyph));b.setAttribute('aria-label',name);b.title=name;b.dataset.focus=`tb:${glyph}`;return b;};
    const prev=iconButton('chevronLeft','이전 달',()=>{cursor=navigateDate(cursor,-1);render();}),next=iconButton('chevron','다음 달',()=>{cursor=navigateDate(cursor,1);render();});
    prev.classList.remove('icon');prev.append(el('span','','이전'));next.classList.remove('icon');next.prepend(el('span','','다음'));next.append(next.querySelector('svg'));
    const pair=el('div','tb-group');pair.append(prev,next);
    // Title on the left; 오늘 + 이전/다음 at the right end, where calendar navigation usually sits.
    left.append(el('h2','month-title',new Intl.DateTimeFormat(getLocale(),{year:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${cursor}T12:00:00Z`))));
    const navigation=el('div','calendar-paging');navigation.append(btn('오늘',()=>{cursor=today;selectDay(today);},'tb-button calendar-today-button'),pair);
    const right=el('div','calendar-tools');
    const filter=toolMenu('filter',{text:'필터',name:'캘린더 필터',glyph:'funnel',active:filtersActive,content:menu=>{
      menu.append(menuHeading('기록'));
      for(const [k,name] of LAYER_MENU){
        if(k==='planned')menu.append(menuSeparator(),menuHeading('일정'));
        const checked=k==='review'?showQueue:layers[k];
        menu.append(menuItem(name,`layer:${k}`,{glyph:k,kind:'menuitemcheckbox',checked,onSelect:()=>{if(k==='review')showQueue=!showQueue;else layers[k]=!layers[k];render();}}));
      }
      menu.append(menuSeparator(),menuHeading('플랫폼'));
      for(const[v,t]of [['','모든 플랫폼'],['leetcode','LeetCode'],['codeforces','Codeforces'],['atcoder','AtCoder']])menu.append(menuItem(t,`platform:${v||'all'}`,{kind:'menuitemradio',checked:calendarPlatform===v,onSelect:()=>{calendarPlatform=v;render();}}));
      menu.append(menuSeparator(),menuItem('필터 초기화','reset',{disabled:!filtersActive,onSelect:()=>{layers={solved:true,attempted:true,planned:true,mock:true,contest:true};showQueue=true;calendarPlatform='';render();}}));
    }});
    right.append(filter,navigation);tools.append(left,right);root.append(tools);
    // Goal date, today's task and the daily streak (same values as the dashboard goal lines).
    const all=data(),journal=getJournal(),goal=goalSummary(journal?.plan,today),task=todayTask(journal,all,today,loadDailyTarget()),streak=dailyStreak(all,today),streakDates=new Set(streak.dates);
    const layout=el('div','calendar-workspace'),calendar=el('section','calendar-board month');calendar.setAttribute('aria-label',uiText('월간 학습 캘린더'));
    // Weekday headers carry the saved 요일별 학습 plan (학습 관리 › 학습 계획); nothing is shown before one is saved.
    const rhythm=getState()?.preferences?.weekly_rhythm,rhythmLabel={practice:'새 문제 연습',review:'복습',virtual:'모의 대회',upsolve:'대회 복기'};
    const headers=el('div','calendar-weekdays');['월','화','수','목','금','토','일'].forEach((day,index)=>{const head=el('span','calendar-weekday'+(index===5?' sat':index===6?' sun':''));head.append(el('span','calendar-weekday-name',day));const plan=Array.isArray(rhythm)?rhythmLabel[rhythm[index]]:null;if(plan){const tag=el('span',`calendar-weekday-plan plan-${rhythm[index]}`,plan);tag.title=uiText('요일별 학습 계획');head.append(tag);}headers.append(head);});calendar.append(headers);
    const grid=el('div','calendar-grid');grid.setAttribute('role','grid');
    for(const date of dates){
      const list=events.filter(e=>e.date===date),stats=daySummary(list),total=list.length,{dots,parts}=dayDots(list);
      const cell=el('div',`calendar-cell${[0,6].includes(new Date(date+'T12:00:00Z').getUTCDay())?' weekend':''}${date.slice(0,7)!==cursor.slice(0,7)?' outside':''}${date===selected?' selected':''}${date===today?' is-today':''}${date>today?' future':''}`);
      cell.dataset.date=date;cell.dataset.intensity='0';cell.setAttribute('role','gridcell');
      const dateButton=btn(String(Number(date.slice(-2))),()=>{},'calendar-date');dateButton.dataset.focus=`date:${date}`;dateButton.tabIndex=date===focusDate?0:-1;
      dateButton.setAttribute('aria-label',[labelDate(date),parts.recorded.length?uiFormat("기록 {value1}", {value1: parts.recorded.join(', ')}):null,parts.scheduled.length?uiFormat("일정 {value1}", {value1: parts.scheduled.join(', ')}):null,parts.recorded.length||parts.scheduled.length?null:uiText('활동 0건')].filter(Boolean).join(' · '));
      dateButton.setAttribute('aria-pressed',String(date===selected));if(date===today)dateButton.setAttribute('aria-current','date');
      dateButton.addEventListener('keydown',event=>{const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];if(delta){event.preventDefault();const target=shiftDate(date,delta);if(!calendarDates(cursor).includes(target))cursor=target;selectDay(target);}});
      cell.addEventListener('click',()=>selectDay(date,{open:true}));
      const head=el('div','cell-head');head.append(dateButton);
      if(streakDates.has(date)){cell.classList.add('in-streak');cell.title=uiText('데일리 스트릭');}
      if(date===today&&task.total){const mark=el('span','calendar-badge calendar-task');mark.append(icon('check'),document.createTextNode(`${task.done}/${task.total}`));mark.title=uiText('오늘의 과제');head.append(mark);}
      if(date===goal.target_date){const mark=el('span','calendar-badge calendar-goal');mark.append(icon('flag'),document.createTextNode(uiText('목표')));mark.title=goal.label??uiText('목표');head.append(mark);}
      const strip=el('div','calendar-tags');strip.setAttribute('aria-hidden','true');strip.append(...dots);cell.append(head,strip);grid.append(cell);
    }
    calendar.append(grid);const aside=calendarSidebar(events,today);layout.append(aside,calendar);root.append(layout);
  }
  function calendarSidebar(events,today){
    const aside=el('aside','calendar-sidebar');
    aside.append(calendarDetail(events),calendarSummary(today));return aside;
  }
  function calendarDetail(events){
    const detail=el('section','calendar-selected');detail.dataset.selectedDate=selected;detail.tabIndex=0;detail.setAttribute('role','region');detail.setAttribute('aria-label',uiText('선택 날짜 기록'));detail.append(el('h3','',labelDate(selected)));
    const items=events.filter(e=>e.date===selected);
    if(!items.length)detail.append(emptyState('이 날짜의 활동 0건',null,null,{variant:'inline'}));
    // Same categories, icons and names as the calendar tags.
    const marks=new Map(calendarMarks(items).groups.map(([k,,rows])=>[k,rows]));
    for(const [kind,label]of [['solved','해결'],['attempted','시도'],['review','복습'],['planned','예정'],['contest','대회'],['mock','모의 대회']]){const entries=marks.get(kind);if(!entries?.length)continue;const head=el('p',`calendar-list-label calendar-event ${kind}`);head.append(icon(kind),el('span','',uiText(label)),el('span','calendar-tag-count',String(entries.length)));detail.append(head);for(const e of entries){const b=btn('',()=>e.layer==='contest'?contestDetails(e):details(e),'calendar-record');b.append(el('span','',title(e)),el('span','meta',`${uiText(PLATFORM_NAMES[e.platform]??e.platform??'미기록')} · ${status(e)}`));detail.append(b);}}
    detail.append(btn('전체 상세 보기',()=>daily(selected),'text-button'));
    const scroll=el('span','calendar-scroll-hint');scroll.setAttribute('role','group');scroll.setAttribute('aria-label',uiText('기록 스크롤'));
    const scrollBy=direction=>detail.scrollBy({top:direction*Math.max(80,detail.clientHeight*.7),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    const up=btn('',()=>scrollBy(-1),'calendar-scroll-up'),down=btn('',()=>scrollBy(1),'calendar-scroll-down');up.append(icon('chevron'));down.append(icon('chevron'));up.setAttribute('aria-label',uiText('위로 스크롤'));down.setAttribute('aria-label',uiText('아래로 스크롤'));up.title=uiText('위로 스크롤');down.title=uiText('아래로 스크롤');scroll.append(el('span','calendar-scroll-text','스크롤'),up,down);scroll.hidden=true;
    const labels=[...detail.querySelectorAll('.calendar-list-label')],scrollLabel=labels.find(n=>n.textContent.startsWith(uiText('학습 예정')))??labels[0]??detail.querySelector('h3');scrollLabel.classList.add('calendar-scroll-heading');scrollLabel.append(scroll);
    const update=()=>{if(!detail.isConnected)return;scroll.hidden=detail.scrollHeight<=detail.clientHeight+1;up.disabled=detail.scrollTop<=1;down.disabled=detail.scrollTop+detail.clientHeight>=detail.scrollHeight-2;};
    const resize=new ResizeObserver(update),mutation=new MutationObserver(update);resize.observe(detail);mutation.observe(detail,{childList:true,subtree:true});detail.addEventListener('scroll',update,{passive:true});disposeCalendar=()=>{resize.disconnect();mutation.disconnect();detail.removeEventListener('scroll',update);};
    queueMicrotask(update);return detail;
  }
  // Evidence history: scope follows selected month/platform, independent of schedule visibility.
  function calendarSummary(today){
    const model=calendarLearningSummary(data(),{today,month:cursor.slice(0,7),platform:calendarPlatform});
    const aside=el('aside','calendar-summary learning-evidence');aside.setAttribute('aria-label',uiText('학습 근거'));
    const range=el('p','calendar-range meta',`${model.start} – ${model.end} · ${TIME_ZONE}`),grid=el('div','solved-grass');grid.setAttribute('role','group');grid.setAttribute('aria-label',uiText('최근 8주 해결 기록'));
    const solved=activeAttempts(data()).filter(e=>completion(e)&&(!calendarPlatform||e.platform===calendarPlatform));
    for(let date=model.start;date<=model.end;date=shiftDate(date,1)){
      const keys=new Set(solved.filter(e=>e.date===date).map(e=>e.problem_key)),cell=btn('',()=>{selected=cursor=date;daily(date);},'grass-cell');
      cell.dataset.level=String(Math.min(3,keys.size));cell.dataset.date=date;cell.title=uiText(uiFormat("{value1} · 해결 {value2}문제", {value1: date, value2: keys.size}));cell.setAttribute('aria-label',cell.title);grid.append(cell);
    }
    aside.append(range,grid,btn('상세 학습 분석',()=>adapters.navigate?adapters.navigate('analytics'):render('analytics'),'text-button'));return aside;
  }

  function showEvidence(name,rows){
    const content=el('div','learning-evidence-list'),byProblem=new Map();
    for(const entry of rows){const known=byProblem.get(entry.problem_key);if(!known||entry.date>known.date)byProblem.set(entry.problem_key,entry);}
    if(!byProblem.size)content.append(empty('이 범위의 풀이 기록 0건'));
    for(const entry of byProblem.values()){const item=el('div','learning-evidence-item');item.append(row(entry),el('p','meta',[...new Set(rows.filter(r=>r.problem_key===entry.problem_key).map(r=>r.date))].sort().join(' · ')));content.append(item);}
    openInspector(name,content,{metadata:'불러온 풀이 기록 · 원본 문제와 결과 확인'});
  }
  function renderContestList() {
    // 대회 일정: the next contest first (countdown + its page), then the list grouped 오늘 / 이번 주 / 그 이후, then sources.
    root.append(heading('대회 일정','다가오는 대회와 참가 링크'));
    const now=Date.now(),startMs=e=>Date.parse(e.start_at),endMs=e=>startMs(e)+(Number(e.duration_minutes)||0)*60000;
    const span=ms=>{const m=Math.max(0,Math.round(ms/60000)),d=Math.floor(m/1440),h=Math.floor(m%1440/60),mm=m%60;return d?uiFormat('{value1}일 {value2}시간',{value1:d,value2:h}):h?uiFormat('{value1}시간 {value2}분',{value1:h,value2:mm}):uiFormat('{value1}분',{value1:mm});};
    const timeOf=ms=>fmt(new Date(ms).toISOString(),{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    const dayOf=e=>fmt(e.start_at,{month:'long',day:'numeric',weekday:'short'});
    const relative=e=>{const phase=joined(e).length?'joined':contestPhase(e);if(phase==='ongoing')return {phase,text:uiFormat('진행 중 · {value1} 남음',{value1:span(endMs(e)-now)})};if(phase==='upcoming'){const days=Math.round((Date.parse(localDate(new Date(startMs(e)))+'T00:00:00Z')-Date.parse(localDate(new Date(now))+'T00:00:00Z'))/864e5);return {phase,text:days>=1?'D-'+days:uiFormat('{value1} 후 시작',{value1:span(startMs(e)-now)})};}return {phase,text:({joined:'참여함',past:'종료',unknown:'종료 시각 미상'})[phase]};};
    const pageLink=e=>{const a=link('대회 페이지',e.url);if(a)a.classList.add('contest-link');return a;};
    const all=data(),items=filterContestPhase(all,{platform:contestPlatform,phase:contestScope});
    const controls=el('div','contest-list-toolbar'),tabs=el('div','plan-tabs contest-tabs');tabs.setAttribute('role','tablist');
    for(const[v,t]of [['upcoming','예정'],['ongoing','진행 중'],['past','지난 대회'],['all','전체']]){const b=btn(t,()=>{contestScope=v;render();},'plan-tab');b.setAttribute('role','tab');b.setAttribute('aria-selected',String(contestScope===v));tabs.append(b);}
    const platform=el('select');platform.setAttribute('aria-label',uiText('대회 플랫폼'));platform.dataset.focus='contest-platform-filter';for(const[v,t]of [['','모든 플랫폼'],['codeforces','Codeforces'],['atcoder','AtCoder'],['leetcode','LeetCode'],['other','기타']]){const o=el('option','',t);o.value=v;platform.append(o);}platform.value=contestPlatform;platform.addEventListener('change',()=>{contestPlatform=platform.value;render();});
    const sync=btn('일정 새로 받기',async()=>{sync.disabled=true;sync.setAttribute('aria-busy','true');const busy=el('p','loading','대회 일정을 받는 중…');busy.setAttribute('role','status');list.prepend(busy);try{await adapters.syncContests?.();}finally{busy.remove();sync.disabled=false;sync.removeAttribute('aria-busy');}},'button secondary');sync.prepend(icon('refresh'));sync.disabled=!getState()?.capabilities?.contest_discovery;
    const tools=el('div','contest-list-tools');tools.append(platform,sync);controls.append(tabs,tools);root.append(controls);
    const list=el('section','contest-agenda');list.setAttribute('aria-label',uiText('조회된 대회 목록'));
    if(!items.length)list.append(empty(contestScope==='past'?'지난 대회 0개':'일정 새로 받기를 누르거나 아래에서 대회를 직접 추가해 주세요.'));
    const ordered=contestScope==='past'?[...items].reverse():items,group=e=>{if(contestScope==='past')return '지난 대회';const days=(startMs(e)-now)/86400000;return contestPhase(e)==='ongoing'||days<1&&new Date(startMs(e)).toDateString()===new Date(now).toDateString()?'오늘':days<7?'이번 주 (7일 안)':'그 이후';};
    let lastGroup=null;
    for(const e of ordered){
      const g=group(e);if(g!==lastGroup){lastGroup=g;list.append(el('h3','contest-group',g));}
      const r=relative(e),row=el('div','contest-row');row.dataset.platform=PLATFORM_NAMES[e.platform]?e.platform:'other';row.dataset.phase=r.phase;row.dataset.contestId=e.contest_id;
      const when=el('div','contest-when');when.append(el('strong','',dayOf(e)),el('span','meta',`${timeOf(startMs(e))}–${timeOf(endMs(e))} · ${contestDuration(e.duration_minutes)}`));
      const name=btn('',()=>contestDetails(e),'contest-name');name.append(el('span','contest-platform-badge',PLATFORM_NAMES[e.platform]??'기타'),el('strong','',raw(title(e))));name.title=title(e)+' · '+uiText('자세히');
      const badge=el('span','contest-when-badge',r.text);badge.dataset.phase=r.phase;
      row.append(badge,when,name);const a=pageLink(e);row.append(a??el('span',''));list.append(row);
    }
    root.append(list);const unknown=all.filter(e=>e.layer==='contest'&&contestPhase(e)==='unknown').length;if(unknown&&contestScope!=='all')root.append(el('p','meta',uiFormat("종료 시각 미상 {value1}개는 전체 탭에서 확인할 수 있습니다.", {value1: unknown})));
    contestSources(root);
  }
  function contestSources(target=root){
    // 일정 출처: three platform cells side by side, then one row of actions with the daily auto-check toggle.
    const panel=el('section','contest-sources');panel.append(el('h3','contest-group','일정 출처'));const grid=el('div','source-grid');
    for(const platform of ['codeforces','atcoder','leetcode']){
      const source=(getState()?.contest_sources || []).filter(s=>String(s.source).includes(platform)),cell=el('div','source-cell'),head=el('div','source-cell-head');
      head.append(el('strong','',PLATFORM_NAMES[platform]));const a=link(uiText('공식 일정'),platform==='leetcode'?'https://leetcode.com/contest/':platform==='atcoder'?'https://atcoder.jp/contests/':'https://codeforces.com/contests');if(a)head.append(a);cell.append(head);
      const s0=source[0];cell.append(el('span','meta',!s0?'일정 새로 받기로 확인':s0.fetched_at?uiFormat('{value1} · {value2}에 받음',{value1:({fresh:'최신',stale:'새로 받기 필요',unavailable:'받기 실패 · 이전 일정 표시'})[s0.status]??s0.status,value2:fmt(s0.fetched_at)}):'아직 받은 일정 0개'));grid.append(cell);
    }
    const actions=el('div','contest-source-actions');actions.append(btn('＋ 대회 직접 추가',()=>openDialog('대회 직접 추가',adapters.manualContestForm()),'button secondary'),btn('참여 기록',()=>{const c=el('div');c.append(adapters.participationCard(),adapters.participationHistory());openDialog('대회 참여 기록',c);},'button secondary'));
    const auto=el('div','contest-auto');actions.append(auto);void adapters.contestSchedule?.(auto,true);
    panel.append(grid,actions);target.append(panel);
  }
  function drill(name,rows){const c=el('div','drilldown');c.append(el('p','meta',uiFormat("{value1}개 원본 항목 · 현재 선택 범위", {value1: rows.length})));if(!rows.length)c.append(empty('기록된 항목 0건'));rows.forEach(e=>{const wrap=el('div');wrap.append(el('span','meta',e.date),row(e));c.append(wrap);});openInspector(name,c);}
  function analytics(){renderAnalytics({root,header:managementTabs('analytics',view=>adapters.navigate?adapters.navigate(view):render(view)),events:data(),state:getState(),journal:getJournal(),onDrill:drill,renderUsage:adapters.explanationUsageCard,renderWeekly:adapters.weeklyReport,onSelectDate:date=>{selected=cursor=date;adapters.navigate?adapters.navigate('calendar'):render('calendar');}});}
  let libraryFolder='';
  const fileSize=n=>n==null?'크기 미확인':n>=1048576?`${(n/1048576).toFixed(1)}MB`:`${Math.max(1,Math.round(n/1024))}KB`;
  function library(){

    const shell=el('section','library'),status=el('p','loading','자료 목록을 불러오는 중이에요.');status.setAttribute('role','status');shell.append(status);root.append(shell);
    (adapters.request?adapters.request('/local/library'):fetch('/api/local/library',{cache:'no-store'}).then(async response=>{if(!response.ok)throw Error('unavailable');return response.json();})).then(data=>{
      if(!shell.isConnected)return;if(!data.available)throw Error('unavailable');status.remove();drawLibrary(shell,data);
    }).catch(()=>{if(!shell.isConnected)return;status.className='meta';status.textContent=uiText('로컬 서버를 다시 시작한 뒤 연구 자료를 확인해 주세요.');});
  }
  function drawLibrary(shell,data){
    if(!data.folders.some(f=>f.id===libraryFolder))libraryFolder=data.folders[0]?.id ?? '';
    const tree=el('nav','library-folders'),pane=el('div','library-pane');tree.setAttribute('aria-label',uiText('자료 폴더'));
    const paint=()=>{
      tree.replaceChildren(el('p','library-tree-title','폴더'));
      for(const f of data.folders){const b=btn('',()=>{libraryFolder=f.id;paint();pane.querySelector('h2')?.focus({preventScroll:true});},'library-folder');b.dataset.focus=`folder:${f.id}`;b.setAttribute('aria-current',String(f.id===libraryFolder));b.append(el('span','library-folder-icon','▤'),el('span','library-folder-name',f.title),el('span','library-count',f.items.length));tree.append(b);}
      const folder=data.folders.find(f=>f.id===libraryFolder);pane.replaceChildren();if(!folder)return pane.append(empty('자료가 생기면 여기에 보여요.'));
      const crumb=el('p','library-crumb');crumb.append(el('span','','연구 자료'),el('span','library-crumb-sep','/'),el('strong','',folder.title));
      const title=el('h2','',folder.title);title.tabIndex=-1;pane.append(crumb,title);if(folder.description)pane.append(el('p','meta library-description',folder.description));
      const grid=el('div','library-grid');for(const item of folder.items)grid.append(libraryCard(item));pane.append(grid);
    };
    paint();shell.append(tree,pane);if(data.notice)shell.append(el('p','meta library-notice',data.notice));
  }
  function libraryCard(item){
    const b=btn('',()=>libraryPreview(item),`library-card ${item.kind}`);b.dataset.focus=`file:${item.id}`;
    const thumb=el('span','library-thumb');
    if(!item.available)thumb.append(el('span','library-thumb-label','파일 0개'));
    else if(item.kind==='image'){const img=el('img');img.src=item.url;img.alt='';img.loading='lazy';img.decoding='async';thumb.append(img);}
    else thumb.append(el('span','library-thumb-label',item.format.toUpperCase()),el('span','library-thumb-sub','페이지'));
    const meta=el('span','library-meta');meta.append(el('span','library-format',item.format.toUpperCase()),el('span','',fileSize(item.size)));if(item.private)meta.append(el('span','library-private','private'));
    b.append(thumb,el('strong','library-card-title',item.title));if(item.note)b.append(el('span','library-note',item.note));b.append(meta);
    if(!item.available)b.disabled=true;b.setAttribute('aria-label',`${item.title} · ${item.format.toUpperCase()} · ${fileSize(item.size)}${item.available?'':' · 파일 0개'}`);return b;
  }
  function libraryPreview(item){
    const c=el('div','library-preview');
    if(item.kind==='image'){const img=el('img','library-image');img.src=item.url;img.alt=item.title;c.append(img);}
    else{
      if(item.size>5*1048576)c.append(el('p','notice',uiFormat("큰 파일({value1})이라 여는 데 시간이 걸릴 수 있어요.", {value1: fileSize(item.size)})));
      const frame=el('iframe','library-frame');frame.title=item.title;frame.src=item.url;frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';c.append(frame);
      c.append(el('p','meta','격리된 오프라인 화면에서 열어요.'));
    }
    if(item.note)c.append(el('p','reason',item.note));
    const info=el('dl','detail-grid');for(const[k,v]of [['파일',item.path],['형식 · 크기',`${item.format.toUpperCase()} · ${fileSize(item.size)}`],['관련 문서',item.source || '미기록'],['공개 범위',item.private?'로컬 전용':'저장소에 포함된 자료']])info.append(el('dt','',k),el('dd','',v));
    const open=el('a','button secondary','새 탭에서 열기 ↗');open.href=item.url;open.target='_blank';open.rel='noopener noreferrer';
    c.append(info,open);openInspector(item.title,c);
  }
  let comparisonObserver=null;
  function similarity(){renderResearchComparison({root,openDialog:openInspector,canOpenEditor:()=>adapters.canOpenEditor?.(),onOpenEditor:problem=>adapters.openEditor?.(problem)});}
  function research(){root.append(heading('연구 · 유사도','저장된 자료와 비교 근거를 탐색합니다. 연구 결과는 학습 성과와 구분합니다.'));const tabs=el('div','segmented research-tabs');for(const[value,label]of [['similarity','유사도 비교'],['library','연구 라이브러리']]){const b=btn(label,()=>{researchTab=value;render('research');},'segment');b.setAttribute('aria-pressed',String(researchTab===value));tabs.append(b);}root.append(tabs);if(researchTab==='library')library();else similarity();}
  let disposeExplorer=()=>{};
  function explorer(){
    root.append(heading('문제 탐색','추천 후보를 먼저 살펴보고, 난이도별로 다음 문제를 찾아보세요.'));
    // Two pages, like 학습 관리: 시각화 보기 (concept map or topic distribution) and 전체 문제 리스트 보기 (search + list).
    const explorerTabs=el('div','plan-tabs');explorerTabs.setAttribute('role','tablist');explorerTabs.setAttribute('aria-label',uiText('문제 탐색 보기'));
    for(const[value,label]of [['visual','시각화 보기'],['list','전체 문제 리스트 보기']]){
      const b=btn(label,()=>{explorerMode=value==='list'?'list':explorerVisual;explorerOffset=0;void load();},'plan-tab');b.setAttribute('role','tab');b.dataset.explorerTab=value;explorerTabs.append(b);
    }
    const tabRow=el('div','problem-explorer-tabs'),tabActions=el('div','page-actions');const modes=el('div','segmented explorer-modes'),monthSlot=el('div','explorer-month');tabActions.append(modes,monthSlot,difficultyToggle(()=>{if(explorerMode==='map')boardControl?.update?.(mapSize.recs,mapSize.near);}));tabRow.append(explorerTabs,tabActions);root.append(tabRow);
    // `monthInfo`: when the month can be fetched again; asked once each time this screen opens and after a fetch.
    let monthInfo=null,monthDrawn=null,disposeCatalogBoard=()=>{},disposeNetwork=()=>{},shownMode='',boardControl=null,explorationPage=0,boardCache=null,boardCacheKey='';
    disposeExplorer=()=>disposeCatalogBoard();
    const controls=el('form','explorer-toolbar'),query=el('input'),platform=el('select');
    query.type='search';query.placeholder=uiText('문제 이름 · 식별자 · 태그 검색');query.setAttribute('aria-label',uiText('문제 검색'));query.value=filters.query;
    // Concept map: one platform or all (LeetCode has no concept map). The list uses the platform chips below.
    platform.setAttribute('aria-label',uiText('문제 플랫폼'));
    for(const[value,label]of [['','모든 플랫폼'],['codeforces','Codeforces'],['atcoder','AtCoder'],['baekjoon','백준']]){const o=el('option','',label);o.value=value;platform.append(o);}platform.value=PLATFORM_ORDER.includes(filters.platform)&&filters.platform!=='leetcode'?filters.platform:'';
    // Platform chips: each platform in its own colour, checked = its problems are listed; the level menu uses that platform's own scale.
    const chips=el('div','platform-chips'),chipCounts={};chips.setAttribute('role','group');chips.setAttribute('aria-label',uiText('플랫폼'));
    // Baekjoon only (R38): the list starts on Baekjoon until the learner picks platforms here.
    if(!localStorage.getItem('aldy.explorer.list')&&bojOnly())listChoice.platforms=['baekjoon'];
    for(const key of PLATFORM_ORDER){
      const chip=el('div','platform-chip'),toggle=el('label','platform-chip-toggle'),box=el('input'),level=el('select','platform-chip-level');
      chip.dataset.platform=key;box.type='checkbox';box.checked=listChoice.platforms.includes(key);box.dataset.focus='platform-chip:'+key;level.dataset.focus='platform-level:'+key;
      const name=uiText(PLATFORM_NAMES[key]??key);level.setAttribute('aria-label',uiFormat('{value1} 난이도',{value1:name}));
      for(const[value,label]of [['',uiText('모든 난이도')],...PLATFORM_LEVELS[key].map(l=>[l.id,levelText(key,l)]),['unknown',uiText('난이도 미기록')]]){const o=document.createElement('option');o.value=value;o.textContent=label;level.append(o);}
      level.value=listChoice.levels[key]??'';
      const sync=()=>{chip.classList.toggle('is-off',!box.checked);level.disabled=!box.checked;};sync();
      box.addEventListener('change',()=>{listChoice.platforms=PLATFORM_ORDER.filter(p=>p===key?box.checked:listChoice.platforms.includes(p));sync();saveListChoice();explorerOffset=0;if(!box.checked)for(const row of results.querySelectorAll('.explorer-row[data-platform="'+key+'"]'))row.remove();void load();});
      level.addEventListener('change',()=>{if(level.value)listChoice.levels[key]=level.value;else delete listChoice.levels[key];saveListChoice();explorerOffset=0;void load();});
      const count=el('span','platform-chip-count');chipCounts[key]=count;toggle.append(box,el('span','platform-chip-name',PLATFORM_NAMES[key]??key),count);chip.append(toggle,level);chips.append(chip);
    }
    const submit=el('button','button explorer-search-submit','검색');submit.type='submit';
    // Search field: underlined, exactly as wide as its placeholder, with 검색 right beside it.
    const searchField=el('span','explorer-search-field');searchField.append(query,submit);controls.append(searchField,chips);
    const fitQuery=()=>{const probe=document.createElement('span'),cs=getComputedStyle(query);probe.style.cssText=`position:absolute;visibility:hidden;white-space:pre;font:${cs.font};letter-spacing:${cs.letterSpacing}`;probe.textContent=query.placeholder;document.body.append(probe);const w=Math.ceil(probe.getBoundingClientRect().width)+parseFloat(cs.paddingLeft)+parseFloat(cs.paddingRight)+22;probe.remove();if(w>40)query.style.width=w+'px';};
    requestAnimationFrame(fitQuery);
    for(const[value,label]of [['map','오늘의 추천'],['network','개념 연결망'],['distribution','주제별 분포']]){
      const b=btn(label,()=>{explorerMode=explorerVisual=value;void load();},'segment');b.dataset.explorerMode=value;modes.append(b);
    }
    const results=el('section','explorer-results');root.append(results);
    const popup=(label,glyph,content)=>{
      const details=el('details','graph-popup'),summary=el('summary');summary.append(icon(glyph),el('span','',label));const body=el('div','graph-popup-body');body.append(content);details.append(summary,body);
      details.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();details.open=false;summary.focus();}const items=[...body.querySelectorAll('button:not(:disabled),select')],at=items.indexOf(document.activeElement);if(['ArrowDown','ArrowUp'].includes(event.key)&&!['SELECT','INPUT'].includes(event.target.tagName)){event.preventDefault();items[(at+(event.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus();}});
      return details;
    };
    const filterContent=el('div','graph-filter-content');filterContent.append(platform,btn('적용',()=>{filters.platform=platform.value;explorerOffset=0;void load();},'text-button'));
    const sizeContent=el('div','graph-map-size');
    // Sliders redraw the drawn map in place (no new request): the map always fetches the most it can show.
    for(const[field,label,min,max]of [['recs','추천 문제 수',1,MAP_MAX.recs],['near','추천당 같은 개념 문제',0,MAP_MAX.near]]){
      const row=el('label','graph-map-size-row'),slider=el('input'),value=el('output','graph-map-size-value',uiFormat('{value1}문제',{value1:mapSize[field]}));
      Object.assign(slider,{type:'range',min:String(min),max:String(max),step:'1',value:String(mapSize[field])});slider.dataset.focus='map-size:'+field;
      slider.addEventListener('input',()=>{mapSize={...mapSize,[field]:Number(slider.value)};value.textContent=uiFormat('{value1}문제',{value1:mapSize[field]});boardControl?.update?.(mapSize.recs,mapSize.near);});
      slider.addEventListener('change',()=>{try{localStorage.setItem('aldy.explorer.mapSize',JSON.stringify(mapSize));}catch{}});
      const name=el('span','graph-map-size-label');name.append(el('span','',label),value);row.append(name,slider);sizeContent.append(row);
    }
    const graphFilter=popup('필터','funnel',filterContent),graphDisplay=popup('표시','settings',sizeContent),graphTools=el('div','graph-view-tools');graphTools.append(graphFilter,graphDisplay);
    const outside=event=>{for(const popup of [graphFilter,graphDisplay])if(!popup.contains(event.target))popup.open=false;};document.addEventListener('pointerdown',outside);
    const escape=event=>{if(event.key==='Escape'){graphFilter.open=false;graphDisplay.open=false;}};
    disposeExplorer=()=>{disposeCatalogBoard();disposeNetwork();document.removeEventListener('pointerdown',outside);root.removeEventListener('keydown',escape);};
    const mountControls=()=>{if(explorerMode==='map'&&boardCache){const host=boardCache.querySelector('.discovery-board-host');controls.classList.add('graph-search');if(!controls.querySelector(':scope>.ui-icon'))controls.prepend(icon('search'));filterContent.prepend(platform);chips.remove();const zoomBar=host.querySelector('.graph-zoom-controls');host.append(controls);if(zoomBar)zoomBar.prepend(graphTools);else host.append(graphTools);requestAnimationFrame(fitQuery);}else{controls.classList.remove('graph-search');controls.querySelectorAll(':scope>.ui-icon').forEach(n=>n.remove());if(chips.parentNode!==controls)controls.append(chips);if(controls.nextSibling!==results)results.before(controls);requestAnimationFrame(fitQuery);}};
    root.addEventListener('keydown',escape);
    // 백준 rows come from the local solved.ac cache. This explicit call (검색 or solved.ac에서 더 받기) adds a page of solved.ac results to it.
    const BOJ_TIER={bronze:'b',silver:'s',gold:'g',platinum:'p',diamond:'d',ruby:'r'};
    // The engine explains a wrong key, the request limit and a lost connection in Korean; anything else is generic.
    const bojError=e=>uiText(/[가-힣]/.test(String(e))?String(e):'solved.ac 연결이 실패했습니다. 잠시 후 다시 눌러 주세요.');
    async function fetchBoj({restart=false}={}){
      const tier=BOJ_TIER[listChoice.levels.baekjoon]??'',key=query.value.trim()+'\0'+tier;
      if(restart||key!==boj.key)Object.assign(boj,{key,page:1,done:false});
      boj.busy=true;boj.note='';boj.needs=null;
      const post=body=>adapters.request?adapters.request('/local/boj/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}):fetch('/api/local/boj/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(r=>r.json());
      const response=await post({query:query.value,tier,page:boj.page}).catch(e=>({error:e?.message??true}));
      boj.busy=false;
      if(response.configured===false){boj.needs=response.needs;boj.note=notConnected(response.needs);return;}
      if(response.error){boj.note=bojError(response.error);return;}
      const added=response.added??[];boj.added=new Set(added);boj.page++;boj.done=response.has_more===false;
      boj.note=added.length?uiFormat('새로 받은 백준 {value1}문제 · 목록에 반영했어요',{value1:added.length}):uiText('이번 페이지는 모두 받아 둔 문제예요 · 다시 누르면 다음 페이지를 받아요');
      if(boj.done)boj.note+=' · '+uiText('이 검색의 solved.ac 결과를 모두 받았어요');
    }
    // 한 달치 백준 문제 받기 (research/boj_prefetch): the server plans the searches from the estimated tier; this loop asks for
    // a few searches at a time and moves the progress bar between them, then reloads the list (new rows highlighted).
    async function prefetchMonth(bar,label){
      const post=body=>adapters.request?adapters.request('/local/boj/prefetch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}):fetch('/api/local/boj/prefetch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(r=>r.json());
      boj.month={done:0,total:0,kept:0};boj.note='';boj.needs=null;let added=[];
      const onProgress=p=>{boj.month=p;if(bar.isConnected){bar.max=p.total;bar.value=p.done;label.textContent=p.text;}};
      try{const result=await fetchMonth(post,{onProgress,errorText:bojError});added=result.added;boj.note=result.note;boj.needs=result.needs;}
      finally{boj.month=null;monthInfo=null;boj.added=new Set(added);}
    }
    // Tab row: one button that fetches a month of Baekjoon problems; a progress bar while it runs, the last run in its tooltip.
    // Within four weeks of a fetch the day it opens again stands beside it (R57).
    function drawMonth(shown,response){
      monthDrawn=[shown,response];monthSlot.replaceChildren();if(!shown)return;
      const month=btn(boj.month?'받는 중…':'한 달치 백준 문제 받기',async()=>{if(boj.month||boj.busy)return;month.disabled=true;month.setAttribute('aria-busy','true');month.textContent=uiText('받는 중…');
        bar.hidden=false;label.hidden=false;await prefetchMonth(bar,label);void load();},'sync-action explorer-boj-month');
      month.dataset.focus='boj-month';
      const last=response.boj_prefetch,when=last?.finished_at?uiFormat('최근 한 달치 받기 {value1} · {value2}문제',{value1:localDate(last.finished_at),value2:last.kept}):'';
      month.title=[uiText('추정 티어로 한 달 동안 풀 단계의 개념마다 많이 푼 문제를 받아요'),uiText('4주에 한 번 받을 수 있어요.'),when].filter(Boolean).join('\n');
      const bar=document.createElement('progress');bar.className='explorer-boj-progress';bar.hidden=!boj.month;bar.setAttribute('aria-label',uiText('한 달치 받기 진행'));
      const label=el('span','meta explorer-boj-progress-label');label.hidden=!boj.month;
      if(boj.month){month.disabled=true;month.setAttribute('aria-busy','true');bar.max=boj.month.total||1;bar.value=boj.month.done;}
      else if(monthInfo?.next_at){month.disabled=true;label.hidden=false;label.textContent=opensText(monthInfo.next_at);label.id='boj-month-opens';month.setAttribute('aria-describedby',label.id);}
      monthSlot.append(bar,label,month);
    }
    // Something was saved while this screen stayed as it is (the survey, a record): only the month's button is drawn again.
    refreshMonth=()=>{
      monthInfo=null;if(explorerMode!=='list'||!monthDrawn||boj.month)return;
      void bojRequest().then(keepPicks).then(lane=>{monthInfo=lane?.month??{};if(monthSlot.isConnected&&!boj.month)drawMonth(...monthDrawn);}).catch(()=>{/* asked again with the next list */});
    };
    // End of the list: one more page of solved.ac results for the current search; new rows fade in highlighted.
    function moreFromSolvedac(){
      const box=el('div','explorer-boj-source'),note=el('span','meta explorer-boj-note',boj.note||undefined);note.setAttribute('role','status');
      const more=btn(boj.busy?'받는 중…':'solved.ac에서 더 받기',async()=>{if(boj.busy||boj.month)return;more.setAttribute('aria-busy','true');more.disabled=true;more.textContent=uiText('받는 중…');await fetchBoj();void load();},'sync-action explorer-boj-fetch');
      more.dataset.focus='boj-fetch';more.disabled=boj.busy||Boolean(boj.month)||(boj.done&&boj.key===query.value.trim()+'\0'+(BOJ_TIER[listChoice.levels.baekjoon]??''));if(boj.busy)more.setAttribute('aria-busy','true');
      box.append(note);if(boj.needs==='signin')box.append(signInButton());
      box.append(more);return box;
    }
    /** A concept's problems for the network's side panel: today's recommendations first, then untried ones near the learner's level. */
    async function conceptRows(id,picks){
      if(bojPicks===null)await bojRequest().then(keepPicks).catch(()=>{bojPicks=[];});
      const only=bojOnly(),today=picks.filter(p=>(p.concepts??[]).includes(id)).slice(0,5);
      const params=new URLSearchParams({near_concept:id,level:String(bojLevel),limit:'10',...(only?{platforms:'baekjoon'}:{})});
      const found=adapters.request?await adapters.request('/problems?'+params):await fetch('/api/problems?'+params).then(r=>r.json());
      const rows=[...today.map(p=>({...p,key:p.problem_key,difficulty_value:p.difficulty})),...(found.items??[]).filter(p=>!today.some(t=>t.problem_key===p.key))].slice(0,5);
      if(!rows.length&&only)return [el('p','meta','받아 둔 백준 문제 중 안 푼 문제 0개')];
      return rows.map(p=>{
        const line=el('div','net-problem'),open=btn('',()=>catalogDetails(p,activeAttempts(data()).filter(a=>a.problem_key===p.key)),'net-problem-name'),editor=editorProblem({...p,problem_key:p.key});
        open.append(markName(el('strong','',raw(p.title)),markOf(p.key)),aboutProblem({platform:p.platform,difficulty:p.difficulty_value}));line.append(open);
        if(editor&&adapters.canOpenEditor?.())line.append(solveButton('풀기',editor,'코드 워크스페이스에서 열고 오늘 기록에 추가해요'));
        return line;
      });
    }
    async function load(){
      // Keep the concept board mounted through list paging; only the list changes.
      const serial=++explorerRequest,focusKey=document.activeElement?.dataset?.focus;
      modes.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.explorerMode===explorerMode)));
      explorerTabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-selected',String((b.dataset.explorerTab==='list')===(explorerMode==='list'))));
      modes.hidden=explorerMode==='list';monthSlot.hidden=explorerMode!=='list';
      // Same view again (a filter, a page, a search): the screen stays and only the rows change when the answer arrives.
      const inPlace=shownMode===explorerMode&&!(explorerMode==='map'&&boardCache)&&Boolean(results.firstChild);
      if(!inPlace){controls.hidden=true;results.replaceChildren();}
      const loading=el('div','explorer-loading');loading.setAttribute('role','status');loading.setAttribute('aria-live','polite');loading.append(el('span','','불러오는 중…'));loading.classList.toggle('is-refresh',Boolean(explorerMode==='map'&&boardCache));results.setAttribute('aria-busy','true');if(!inPlace)results.replaceChildren(...(explorerMode==='map'&&boardCache?[boardCache]:[]),loading);
      try{
        // List and distribution: checked platforms with their own levels (백준 from the local solved.ac cache). The map asks only for the map.
        const params=new URLSearchParams({query:query.value,platforms:listChoice.platforms.join(','),tag:explorerTag,concept:explorerConcept,offset:String(explorerOffset),limit:'30'});
        for(const[key,id]of Object.entries(listChoice.levels))if(listChoice.platforms.includes(key))params.set('level_'+key,id);
        if(explorerMode==='distribution')params.set('facets','1');
        // Which Baekjoon problems are recommended today, for the badges (the dashboard asks for the same), and when the month opens.
        const lane=explorerMode==='list'&&(bojPicks===null||monthInfo===null)?bojRequest().then(keepPicks).catch(()=>{bojPicks??=[];return null;}):null;
        const response=['map','network'].includes(explorerMode)?{available:true,items:[],total:0}:adapters.request?await adapters.request('/problems?'+params):await fetch('/api/problems?'+params).then(r=>{if(!r.ok)throw Error('catalog unavailable');return r.json();});
        if(lane)monthInfo=(await lane)?.month??{};
        if(serial!==explorerRequest||!results.isConnected)return;
        for(const key of PLATFORM_ORDER)chipCounts[key].textContent=response.platform_totals?uiFormat('{value1}문제',{value1:Number(response.platform_totals[key]??0).toLocaleString()}):'';
        let visual=null;
        if(['map','network'].includes(explorerMode)||explorerMode==='distribution'&&response.facets)try{visual=await import('./explorer-view.mjs');}catch{/* The existing list remains available when the optional chart cannot load. */}
        if(serial!==explorerRequest||!results.isConnected)return;
        const content=document.createDocumentFragment();
        if(response.available===false){content.append(empty(response.reason??'카탈로그를 설치하면 여기에서 쓸 수 있습니다.'),btn('학습 분석으로',()=>{adapters.navigate?adapters.navigate('analytics'):render('analytics');}));results.replaceChildren(content);return;}
        if(explorerConcept&&explorerMode==='list'){
          const chosen=el('div','explorer-topic-selection');chosen.append(el('span','',uiText('선택 개념')+' · '+topicLabel(explorerConcept)));
          chosen.append(btn('개념 필터 해제',()=>{explorerConcept='';explorerOffset=0;void load();},'text-button explorer-topic-clear'));content.append(chosen);
        }
        if(explorerTag){
          const selected=el('div','explorer-topic-selection');selected.append(el('span','',uiText('선택 주제')+' · '+topicLabel(explorerTag)));
          selected.append(btn('주제 필터 해제',()=>{explorerTag='';explorerOffset=0;void load();},'text-button explorer-topic-clear'));content.append(selected);
        }
        if(explorerMode==='distribution'){
          const chart=el('section','explorer-distribution'),head=el('div','explorer-distribution-head'),group=el('select');
          group.setAttribute('aria-label',uiText('분포 기준'));group.dataset.focus='distribution:dimension';
          for(const[value,label]of [['topics','주제별'],['platforms','플랫폼별']]){const option=el('option','',label);option.value=value;group.append(option);}group.value=explorerDimension;
          group.addEventListener('change',()=>{explorerDimension=group.value;explorerFacetLimit=6;void load();});
          head.append(el('h2','','검색 범위의 분포'),group);chart.append(head);
          if(visual){
            chart.append(el('p','chart-note',uiFormat("검색 · 플랫폼 · 난이도 기준 {value1}개 · 페이지와 주제 선택에 무관한 전체 집계", {value1: response.facets.total})));
            const bars=el('div','explorer-distribution-bars');chart.append(bars);
            visual.renderDistribution({root:bars,facets:response.facets,dimension:explorerDimension,selected:explorerDimension==='topics'?explorerTag:listChoice.platforms.length===1?listChoice.platforms[0]:'',limit:explorerFacetLimit,translate:uiText,label:explorerDimension==='topics'?topicLabel:key=>PLATFORM_NAMES[key]??key,
              onSelect:key=>{if(explorerDimension==='topics')explorerTag=key;else{listChoice.platforms=[key];saveListChoice();chips.querySelectorAll('.platform-chip').forEach(c=>{const on=c.dataset.platform===key;c.querySelector('input').checked=on;c.classList.toggle('is-off',!on);c.querySelector('select').disabled=!on;});}explorerMode='list';explorerOffset=0;void load();},
              onMore:()=>{explorerFacetLimit+=6;void load();}});
            chart.append(el('p','chart-note',uiText('자료 출처')+' · '+response.catalog_version+' · '+uiText('카탈로그 태그는 플랫폼이 붙인 분류입니다.')));
          }else chart.append(el('p','meta','전체 문제 리스트 보기에서 문제를 찾아 주세요.'));
          content.append(chart);
        }
        if(explorerMode==='network'){
          const params=new URLSearchParams({network:'1'});
          const network=adapters.request?await adapters.request('/problems?'+params):await fetch('/api/problems?'+params).then(r=>r.json());
          if(serial!==explorerRequest||!results.isConnected)return;
          disposeNetwork();const host=el('section','concept-network-host');content.append(host);
          const picks=getJournal()?.plan?.progression?.recommendation_candidates??[],recommended=[...new Set(picks.slice(0,MAP_MAX.recs).flatMap(r=>r.concepts??[]))];
          if(visual&&network.nodes?.length)disposeNetwork=visual.renderNetwork({root:host,network,recommended,translate:uiText,topicLabel,problemsOf:id=>conceptRows(id,picks),
            onOpen:id=>{explorerConcept=id;explorerTag='';explorerMode='list';explorerOffset=0;listChoice.platforms=PLATFORM_ORDER.filter(p=>p!=='leetcode');render('explorer');}});
          else host.append(empty('이 범위의 개념 0개'));
        }
        if(explorerMode==='map'){
          const boardKey=[query.value,platform.value,explorationPage].join('\0');
          if(boardCache&&boardKey===boardCacheKey){content.append(boardCache);}else{
          disposeCatalogBoard();disposeCatalogBoard=()=>{};boardControl=null;
          const plan=getJournal()?.plan??{},recs=visual?visual.discoveryCandidates(plan).filter(r=>r.platform!=='leetcode'&&(!platform.value||r.platform===platform.value)).slice(0,MAP_MAX.recs):[];
          const params=new URLSearchParams({explore:'1',query:query.value,platform:platform.value,offset:String(explorationPage),
            around:recs.map(r=>r.problem_key).join(','),near:String(MAP_MAX.near)});
          const exploration=adapters.request?await adapters.request('/problems?'+params):await fetch('/api/problems?'+params).then(r=>r.json());
          if(serial!==explorerRequest||!results.isConnected)return;
          const board=el('section','discovery-catalog'),scope=el('div','exploration-scope');
          scope.append(el('span','meta',uiFormat(platform.value==='baekjoon'?"미시도 백준 {value1}문제 · {value2}개 개념 · 검색한 문제 기준":String(exploration.scope??'').includes('boj')?"미시도 CF·AtCoder·백준 {value1}문제 · {value2}개 개념":"미시도 CF·AtCoder {value1}문제 · {value2}개 개념", {value1: exploration.total??0, value2: exploration.concept_count??0})),btn('다른 개념 보기',()=>{explorationPage++;void load();},'text-button'));board.append(scope);
          const host=el('div','discovery-board-host'),note=el('p','chart-note','개념별 묶음');note.title=uiText('연결선은 저장된 분류 관계입니다.');board.append(host,note);content.append(board);
          // Without today's recommendations, a few untried problems per concept stand in (plain grey edges, no reasons).
          const sample=(exploration.groups??[]).filter(g=>g.concept).flatMap(g=>g.items.slice(0,2).map(i=>({...i,problem_key:i.key,concepts:[g.concept]})));
          if(visual&&(recs.length||sample.length))disposeCatalogBoard=boardControl=visual.renderRecommendationGraph({root:host,plan,candidates:recs.length?recs:sample,
            neighbors:recs.length?exploration.neighbors??[]:[],limit:mapSize.recs,maxNear:mapSize.near,translate:uiText,topicLabel,onSelect:p=>catalogDetails({...p,key:p.key??p.problem_key},[])});
          else host.append(empty('조건에 맞는 미시도 문제 0건'));
          boardCache=board;boardCacheKey=boardKey;
          }
        }
        if(explorerMode==='list'){
        const attempts=activeAttempts(data()),byProblem=new Map();
        for(const a of attempts){if(!byProblem.has(a.problem_key))byProblem.set(a.problem_key,[]);byProblem.get(a.problem_key).push(a);}
        const table=el('div','explorer-table'),header=el('div','explorer-row explorer-table-head');for(const name of ['문제','플랫폼 · 난이도','주제','내 기록'])header.append(el('span','',name));table.append(header);
        for(const p of response.items??[]){
          const records=byProblem.get(p.key)??[],b=btn('',()=>catalogDetails(p,records),'explorer-row');const name=el('span','problem-name');
          name.append(markName(el('strong','',raw(p.title)),markOf(p.key,{solved:records.some(completion)})),el('small','meta',p.platform==='baekjoon'?p.key.replace('baekjoon:','BOJ ')+(p.solved_count!=null?' · '+uiFormat('{value1}명 해결',{value1:Number(p.solved_count).toLocaleString()}):''):p.key));
          b.dataset.platform=p.platform;if(boj.added.has(p.key))b.classList.add('is-new');b.append(name,nativeDifficulty(p),el('span','topic-label',(p.tags??[]).slice(0,3).map(topicLabel).join(' · ')||'주제 미기록'),el('span','row-status',records.some(completion)?'해결':records.length?uiFormat("{value1}회 시도", {value1: records.length}):'미시도'));table.append(b);
        }
        boj.added=new Set(); // highlight once
        if(!listChoice.platforms.length)table.append(empty('플랫폼을 하나 이상 체크해 주세요.'));
        else if(!(response.items??[]).length)table.append(empty('검색 결과 0건입니다. 검색어나 조건을 바꿔 보세요.'));
        // The number of matches sits in the column head; "더 받기" sits where the list ends.
        const count=el('span','explorer-result-count',uiFormat('{value1}개 문제',{value1:Number(response.total??0).toLocaleString()}));
        count.dataset.total=String(response.total);count.setAttribute('role','status');header.firstChild.replaceChildren(count);
        const fullList=el('section','explorer-full-list');fullList.append(table);content.append(fullList);
        const pager=el('div','explorer-pager'),previous=btn('이전',()=>{explorerOffset=Math.max(0,explorerOffset-30);void load();}),next=btn('다음',()=>{explorerOffset+=30;void load();});
        previous.disabled=explorerOffset===0;next.disabled=explorerOffset+30>=(response.total??0);pager.append(previous,el('span','meta',uiFormat("{value1}페이지", {value1: Math.floor(explorerOffset/30)+1})),next);fullList.append(pager);
        const bojListed=listChoice.platforms.includes('baekjoon');drawMonth(bojListed,response);if(bojListed)pager.append(moreFromSolvedac());
        }
        results.replaceChildren(content);shownMode=explorerMode;controls.hidden=explorerMode==='network';mountControls();
        if(focusKey){const restored=[...root.querySelectorAll('[data-focus]')].find(n=>n.dataset.focus===focusKey);(restored??modes.querySelector('[aria-pressed="true"]'))?.focus({preventScroll:true});}
      }catch{
        if(serial===explorerRequest&&results.isConnected)results.replaceChildren(empty('카탈로그 불러오기가 실패했습니다.'),btn('다시 시도',()=>load()),btn('학습 분석',()=>{adapters.navigate?adapters.navigate('analytics'):render('analytics');}));
      }finally{if(serial===explorerRequest)results.setAttribute('aria-busy','false');}
    }
    // 검색 is the explicit action: with 백준 checked and a search word or tier chosen, it also asks solved.ac once (page 1).
    controls.addEventListener('submit',async event=>{event.preventDefault();filters.query=query.value;filters.platform=platform.value;explorerOffset=0;boj.note='';
      if(explorerMode!=='map'&&listChoice.platforms.includes('baekjoon')&&(query.value.trim()||listChoice.levels.baekjoon))await fetchBoj({restart:true});void load();});void load();
  }
  function catalogDetails(problem,attempts){
    const c=el('div','problem-details'),event={...problem,problem_key:problem.key},tags=[...new Set(problem.tags??[])];
    c.append(section('학습',facts([['기록',attempts.length?uiFormat("{value1}회 시도", {value1: attempts.length}):'미시도'],['문제 번호',problem.key.slice(problem.key.indexOf(':')+1)]])));
    if(tags.length){
      const links=el('div','actions');
      for(const tag of tags)links.append(btn(topicLabel(tag),()=>{
        explorerMode='list';explorerTag=tag;explorerOffset=0;closeInspector({returnFocus:false});render('explorer');
      },'button secondary'));
      c.append(section('같은 주제의 문제 찾기',links));
    }
    if(attempts.length){const records=section('풀이 이력');for(const attempt of attempts)records.append(row(attempt));c.append(records);}
    openInspector(problem.title,c,{sourceUrl:problem.url,metadata:aboutProblem({platform:problem.platform,difficulty:problem.difficulty_value??problem.difficulty}),actions:problemActions(event)});
  }
  let explorerEvidence=null,refreshMonth=()=>{};
  // The language counts too: without it a language change left this screen in the old one.
  const explorationEvidence=()=>JSON.stringify({locale:getLocale(),catalog:getJournal()?.plan?.catalog_version??getJournal()?.plan?.progression?.catalog_version??null,
    attempts:activeAttempts(data()).map(e=>[e.id,e.problem_key,e.pattern,e.outcome,e.date]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))});
  function refreshView(nextView){
    if(nextView==='explorer'&&view==='explorer'&&root.querySelector('.explorer-results')&&explorerEvidence===explorationEvidence()){refreshMonth();return;}
    render(nextView);
  }
  function render(nextView=view){disposeCalendar();disposeCalendar=()=>{};disposeExplorer();disposeExplorer=()=>{};if(root.querySelector('.inspector-inline'))closeInspector({returnFocus:false});disposeCanvas();disposeCanvas=()=>{};if(nextView!==view){closeInspector({returnFocus:false});menuOpen=null;}const focusKey=document.activeElement?.dataset?.focus;comparisonObserver?.disconnect();comparisonObserver=null;if(nextView==='library'||nextView==='similarity'){researchTab=nextView;nextView='research';}if(nextView==='history')nextView='analytics';const entering=nextView!==view;view=nextView;root.replaceChildren();if(entering){root.classList.remove('route-enter');void root.offsetWidth;root.classList.add('route-enter');}root.classList.toggle('analytics-view',view==='analytics');root.classList.toggle('analytics-reference-three',view==='analytics');root.classList.toggle('calendar-view',view==='calendar');if(view==='dashboard')dashboard();else if(view==='explorer'){explorerEvidence=explorationEvidence();explorer();}else if(view==='analytics')analytics();else if(view==='contests')renderContestList();else if(view==='research')research();else renderCalendar();if(focusKey)[...root.querySelectorAll('[data-focus]')].find(n=>n.dataset.focus===focusKey)?.focus({preventScroll:true});}
  document.addEventListener('pointerdown',event=>{if(menuOpen&&!event.target.closest?.('.cal-menu-wrap'))dismissMenu();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&menuOpen){event.preventDefault();event.stopPropagation();dismissMenu({returnFocus:true});}},true);
  document.addEventListener('keydown',event=>{if(document.querySelector('dialog[open]')||event.target.matches('input,textarea,select,[contenteditable=true]')||event.ctrlKey||event.altKey||event.metaKey)return;if(view!=='calendar')return;if(['j','k','t'].includes(event.key.toLowerCase())){event.preventDefault();if(event.key.toLowerCase()==='t'){cursor=localDate(new Date());selectDay(cursor);return;}cursor=navigateDate(cursor,event.key.toLowerCase()==='j'?1:-1);render();}});
  return {render:refreshView,openDay:daily,openRecord:previous=>{if(previous)edit(previous);}};
}
