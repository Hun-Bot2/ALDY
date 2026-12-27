/**
 * Dashboard view C and the Baekjoon level group (InfoVis redesign, phases 2–3).
 * C  concept mastery: concepts sorted weakest first, the stored mastery indicator as position on a 0–1 axis,
 *    the evidence amount as text (successes), a labelled marker when review is needed. Concepts a candidate
 *    targets without any record are listed with "기록 0건" and no point (missing stays unknown).
 * BOJ  solved.ac level axis (1 = Bronze V … 30 = Ruby I) kept separate from the probability axis (no scale
 *    conversion): learner level estimate as a reference line (dashed when it comes from survey/correspondence/
 *    default), the recommendation window as a band, one point per candidate at its level.
 * All values are stored engine output; nothing is recomputed.
 */
import {record,type Data} from './model.ts';
import {infoTip} from './target-fit.ts';
import {fill} from '../../../hosted/public/locale.mjs';
import {icon,tierBadge,shortDifficulty} from '../../../hosted/public/ui.mjs';

type T=(s:string)=>string;
const mk=(t:T)=>(tag:string,cls:string,text?:string)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=t(text);return n;};
const pct=(v:number)=>(Math.max(0,Math.min(1,v))*100).toFixed(2)+'%';
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;

export type ConceptRow={id:string;score:number|null;successes:number;reviewNeed:number|null};
/** Stored mastery plus candidate-targeted concepts without records; weakest first, unknown last. */
export function conceptRows(plan:unknown,candidateConcepts:string[][]=[]):ConceptRow[]{
 const stored=record(record(record(plan).progression).concepts),rows=new Map<string,ConceptRow>();
 for(const [id,value] of Object.entries(stored)){const c=record(value),score=num(c.score);rows.set(id,{id,score:score!==null&&score>=0&&score<=1?score:null,successes:num(c.successes)??0,reviewNeed:num(c.review_need)});}
 for(const id of candidateConcepts.flat())if(!rows.has(id))rows.set(id,{id,score:null,successes:0,reviewNeed:null});
 return [...rows.values()].sort((a,b)=>(a.score===null?1:0)-(b.score===null?1:0)||(a.score??0)-(b.score??0)||a.id.localeCompare(b.id));
}
export const REVIEW_MARK=.5;

export function createConceptView({translate:t,label,onFilter,onHover,countOf}:{translate:T;label:(id:string)=>string;onFilter:(id:string|null)=>void;onHover:(id:string|null)=>void;countOf?:()=>number}){
 const el=mk(t),section=el('section','concept-view');section.setAttribute('aria-label',t('개념별 숙련도'));
 const head=el('div','section-heading concept-head');head.append(el('h2','','개념별 숙련도'));
 // Filter state and its clear action live here, in the view that set it (no extra line in the candidate list).
 const clearBtn=el('button','concept-clear') as HTMLButtonElement;clearBtn.type='button';clearBtn.hidden=true;head.append(clearBtn);
 // One short line (scale + scope); details behind the ⓘ, like 목표 적합도.
 const sub=el('p','meta concept-sub','숙련도 0–1 · 모든 플랫폼 합산');
 sub.append(infoTip(document,[t('숙련도 지표 (0 = 근거 없음 · 1 = 기록·난이도·시간·복습 모두 충분)'),t('Codeforces · AtCoder · 백준 · LeetCode 기록을 합산합니다.'),t('약한 개념부터 · 누르면 후보 좁힘')],t('개념별 숙련도 읽는 법')));
 const axis=el('div','concept-row concept-axis');axis.setAttribute('aria-hidden','true');
 const scale=el('span','concept-scale');for(const v of [0,.5,1]){const tick=el('span','fit-tick');tick.style.left=pct(v);tick.textContent=v.toFixed(1);scale.append(tick);}
 axis.append(el('span',''),scale,el('span',''));
 const list=el('div','concept-list');list.setAttribute('role','list');
 const more=el('button','rec-text-button concept-more') as HTMLButtonElement;more.type='button';
 // Three rows shared with 목표 적합도 through subgrid: heading | legend line | body (axis starts level with its axis).
 const body=el('div','concept-body');body.append(axis,list,more);section.append(head,sub,body);
 let rows:ConceptRow[]=[],filter:string|null=null,expanded=false;const LIMIT=10;
 function render(){
  const shown=expanded?rows:rows.slice(0,LIMIT);list.replaceChildren();
  for(const row of shown){
   const b=el('button','concept-row concept-item') as HTMLButtonElement;b.type='button';b.dataset.concept=row.id;b.setAttribute('role','listitem');b.setAttribute('aria-pressed',String(filter===row.id));
   const name=el('span','concept-name');name.textContent=label(row.id);name.title=label(row.id);
   const track=el('span','concept-track');
   if(row.score!==null){const dot=el('i','fit-dot concept-dot');dot.style.left=pct(row.score);dot.dataset.score=String(row.score);track.append(dot);}
   const meta=el('span','concept-meta');const count=el('span','meta');count.textContent=fill(t('기록 {value1}건'),{value1:row.successes});meta.append(count);
   const review=row.reviewNeed!==null&&row.reviewNeed>=REVIEW_MARK;
   if(review){const chip=el('span','concept-review');const icon=el('i','concept-review-icon');icon.setAttribute('aria-hidden','true');chip.append(icon,document.createTextNode(t('복습 필요')));meta.append(chip);}
   b.setAttribute('aria-label',[label(row.id),row.score===null?t('기록 0건'):t('숙련도 지표')+' '+row.score.toFixed(2),fill(t('기록 {value1}건'),{value1:row.successes}),review?t('복습 필요'):''].filter(Boolean).join(' · '));
   b.append(name,track,meta);
   b.addEventListener('click',()=>{filter=filter===row.id?null:row.id;for(const n of list.querySelectorAll('.concept-item'))n.setAttribute('aria-pressed',String((n as HTMLElement).dataset.concept===filter));onFilter(filter);syncClear();});
   b.addEventListener('mouseenter',()=>onHover(row.id));b.addEventListener('mouseleave',()=>onHover(null));b.addEventListener('focus',()=>onHover(row.id));b.addEventListener('blur',()=>onHover(null));
   list.append(b);
  }
  more.hidden=rows.length<=LIMIT;more.textContent=t(expanded?'개념 접기':'개념 모두 보기')+(expanded?'':' ('+rows.length+')');more.setAttribute('aria-expanded',String(expanded));
 }
 function syncClear(){clearBtn.hidden=!filter;if(filter)clearBtn.textContent=label(filter)+(countOf?' · '+t('후보')+' '+countOf():'')+' · '+t('선택 해제');}
 clearBtn.onclick=()=>{filter=null;for(const n of list.querySelectorAll('.concept-item'))n.setAttribute('aria-pressed','false');onFilter(null);syncClear();};
 more.onclick=()=>{expanded=!expanded;render();};
 return {element:section,
  update(next:ConceptRow[]){rows=next;if(filter&&!rows.some(r=>r.id===filter)){filter=null;onFilter(null);}section.hidden=!rows.length;render();},
  highlight(ids:Set<string>){for(const n of list.querySelectorAll<HTMLElement>('.concept-item'))n.classList.toggle('is-linked',ids.has(n.dataset.concept!));},
  clear(){filter=null;for(const n of list.querySelectorAll('.concept-item'))n.setAttribute('aria-pressed','false');syncClear();}};
}

/** Before a coding test with a date (R52): how many types are solved, and what the present round still needs. */
export type BojExam={types:number;met:number;each:number;left:number;per_day:number};
export type BojLane={entry:string|null;exam:BojExam|null;level:{level:number;name:string;source:string}|null;
  window:{lo:number;hi:number;lo_name:string;hi_name:string}|null;
  candidates:{problem_key:string;title:string;url:string;level:number;level_name:string;step_title?:string;platform:string;native:number|null}[]};
export const BOJ_SOURCE_LABELS:Record<string,string>={marked_records:'혼자 푼 기록과 못 푼 기록 기준',placement:'배치 테스트 기준',past_solves:'가져온 과거 기록 기준',
 recorded_solves:'기록한 풀이 기준',self_report:'설문 티어 기준',codeforces_rating:'Codeforces 레이팅 기준',community_correspondence:'CF/AtCoder 레이팅 대응표 기준',default:'기본값'};
/** The level rests on the learner's own records, not on a start level. */
const fromRecords=(source:string)=>source==='marked_records'||source==='recorded_solves';
const TIERS=['Bronze','Silver','Gold','Platinum','Diamond','Ruby'];
/** solved.ac level 1–30 on its own axis; never converted to probability or another platform's scale. */
export const levelX=(level:number)=>(level-.5)/30;
function bojExam(value:unknown):BojExam|null{
 const v=record(value),types=v.types as number,rounds=Array.isArray(v.rounds)?v.rounds.map(record):[];if(!Number.isInteger(types)||!rounds.length)return null;
 const now=rounds.find(r=>(r.done as number)<types)??rounds[rounds.length-1];
 return {types,met:rounds[0].done as number,each:now.each as number,left:now.left as number,per_day:now.per_day as number};
}
/** "유형 12/27개 · 유형마다 1문제까지 15문제 남음 · 하루 1문제" */
export const examLine=(e:BojExam,t:T)=>[t('유형')+` ${e.met}/${e.types}`,
 e.left?fill(t('유형마다 {value1}문제까지 {value2}문제 남음'),{value1:e.each,value2:e.left}):null,
 e.left?fill(t('하루 {value1}문제'),{value1:e.per_day}):null].filter(Boolean).join(' · ');
export function bojLane(value:unknown):BojLane|null{
 const v=record(value),level=record(v.level),win=record(v.window),candidates=Array.isArray(v.candidates)?v.candidates.map(record):[];
 const valid=candidates.filter(c=>Number.isInteger(c.level)&&(c.level as number)>=1&&(c.level as number)<=30&&typeof c.url==='string');
 if(!valid.length&&!Number.isInteger(level.level))return null;
 const entry=record(v.entry);
 return {entry:typeof entry.title==='string'?entry.title:null,exam:bojExam(v.exam),
  level:Number.isInteger(level.level)?{level:level.level as number,name:String(level.name??''),source:String(level.source??'default')}:null,
  window:Number.isInteger(win.lo)&&Number.isInteger(win.hi)?{lo:win.lo as number,hi:win.hi as number,lo_name:String(win.lo_name??''),hi_name:String(win.hi_name??'')}:null,
  candidates:valid.map(c=>({problem_key:String(c.problem_key),title:String(c.title??c.problem_key),url:String(c.url),level:c.level as number,level_name:String(c.level_name??''),step_title:typeof c.step_title==='string'?c.step_title:undefined,
   platform:String(c.problem_key).split(':')[0],native:typeof c.native==='number'?c.native:null}))};
}

// SOLVEDAC_ERRORS.signin (hosted/solvedac-boj.mjs): the sign-in button follows this sentence.
const NEEDS_SIGN_IN='solved.ac 로그인 후 사용할 수 있는 기능입니다.';
// Why the last press failed, per page: the dashboard redraws as its parts load, and the reason must outlive that.
const lastFailure=new WeakMap<Document,string>();
function signInButton(t:T){
 const button=document.createElement('button');button.type='button';button.className='button secondary solvedac-signin';button.textContent=t('solved.ac로 로그인');
 button.onclick=()=>window.parent.postMessage({type:'algorithm-solvedac-signin'},window.location.origin);return button;
}
const SITE_PREFIX:Record<string,string>={baekjoon:'BOJ ',codeforces:'Codeforces ',atcoder:'AtCoder '};
export type BojOpen=(problem:{platform:string;id:string;url:string;title:string})=>void;
export function createBojGroup({translate:t,onOpen,onRefresh}:{translate:T;onOpen?:BojOpen;onRefresh?:()=>Promise<void>}){
 const el=mk(t),section=el('section','boj-group');section.setAttribute('aria-label',t('백준 추천'));section.hidden=true;
 return {element:section,update(lane:BojLane|null,note=''){
  section.hidden=!lane;section.replaceChildren();if(!lane)return;
  const showFailure=(message:string)=>{
   lastFailure.set(document,message);const line=section.querySelector('.boj-refresh-status')??status;
   line.textContent=t(message);if(message===NEEDS_SIGN_IN)line.append(' ',signInButton(t));
  };
  const mixed=lane.candidates.some(c=>c.platform!=='baekjoon');
  const head=el('div','section-heading');head.append(el('h2','',mixed?'추천 문제 · solved.ac 레벨':'백준 추천 · solved.ac 레벨'));
  // Explicit action only: one solved.ac search per press (the dashboard otherwise reads the local cache).
  if(onRefresh){const refresh=el('button','sync-action boj-refresh','추천 새로 받기') as HTMLButtonElement;refresh.type='button';refresh.onclick=async()=>{refresh.disabled=true;refresh.setAttribute('aria-busy','true');refresh.textContent=t('받는 중…');lastFailure.delete(document);status.textContent='';try{await onRefresh();}catch(error){const message=String((error as Error)?.message??error);
   showFailure(/credentials|SOLVED_AC/.test(message)?'solved.ac 키가 앱에 등록되면 추천을 받을 수 있어요.'
    :/already running/.test(message)?'이미 받는 중이에요. 잠시 후 확인해 주세요.':/[가-힣]/.test(message)?message:'solved.ac 응답을 받지 못했어요. 잠시 후 다시 눌러 주세요.');
  }finally{if(refresh.isConnected){refresh.disabled=false;refresh.removeAttribute('aria-busy');refresh.textContent=t('추천 새로 받기');}}};head.append(refresh);}
  const status=el('p','meta boj-refresh-status');status.setAttribute('role','status');status.textContent=note;
  const failure=lastFailure.get(document);if(failure&&!note)showFailure(failure);
  const legend=el('div','target-fit-legend');
  if(lane.level){const item=el('span','fit-legend-item'),line=el('i','boj-legend-level'+(fromRecords(lane.level.source)?'':' is-prior'));line.setAttribute('aria-hidden','true');item.append(line,document.createTextNode(t('현재 추정')+' '+lane.level.name+' · '+t(BOJ_SOURCE_LABELS[lane.level.source]??lane.level.source)));legend.append(item);}
  if(lane.window){const item=el('span','fit-legend-item is-track-key'),band=el('i','boj-legend-band');band.setAttribute('aria-hidden','true');item.append(band,document.createTextNode(t('추천 범위')+' '+lane.window.lo_name+' – '+lane.window.hi_name));legend.append(item);}
  const plan=lane.exam?examLine(lane.exam,t):lane.entry?t('시작 단계')+': '+t(lane.entry):null;
  if(plan){const item=el('span','fit-legend-item');item.textContent=plan;legend.append(item);}
  if(!lane.candidates.length){section.append(head,status,el('p','meta boj-empty','추천 새로 받기를 누르면 solved.ac에서 지금 단계에 맞는 문제를 받아 옵니다.'));if(lane.entry||lane.level)head.firstElementChild!.after(Object.assign(document.createElement('span'),{className:'meta boj-head-note',textContent:[lane.level?t('현재 추정')+' '+lane.level.name:null,plan].filter(Boolean).join(' · ')}));return;}
  const grid=el('div','target-fit-grid');
  const axis=el('div','fit-row boj-row boj-axis');axis.setAttribute('aria-hidden','true');const scale=el('span','fit-a');
  TIERS.forEach((tier,i)=>{const tick=el('span','fit-tick boj-tier-tick');tick.dataset.tier=tier.toLowerCase();tick.style.left=pct((i*5+2.5)/30);tick.textContent=tier;scale.append(tick);});
  axis.append(el('span','fit-name-head','문제'),el('span','boj-level-head','레벨'),scale);if(onOpen)axis.append(el('span',''));grid.append(axis);grid.classList.toggle('has-open',Boolean(onOpen));
  for(const c of lane.candidates){
   const a=el('div','fit-row fit-item boj-row');a.dataset.key=c.problem_key;a.setAttribute('role','listitem');
   const name=el('span','fit-name'),title=el('a','boj-title') as HTMLAnchorElement;title.href=c.url;title.target='_blank';title.rel='noopener noreferrer';title.textContent=c.title;title.title=c.title+' · '+t('새 탭에서 열기');const meta=el('small','meta');meta.textContent=(SITE_PREFIX[c.platform]??'')+c.problem_key.split(':')[1]+(c.step_title?' · '+t(c.step_title):'');name.append(title,meta);
   const track=el('span','fit-a');
   if(lane.window){const band=el('i','fit-band');band.style.left=pct(levelX(lane.window.lo)-.5/30);band.style.width=pct((lane.window.hi-lane.window.lo+1)/30);track.append(band);}
   if(lane.level){const line=el('i','fit-tau boj-level-line'+(fromRecords(lane.level.source)?'':' is-prior'));line.style.left=pct(levelX(lane.level.level));track.append(line);}
   const dot=el('i','fit-dot boj-dot');dot.style.left=pct(levelX(c.level));dot.dataset.level=String(c.level);dot.dataset.tier=c.level_name.split(' ')[0].toLowerCase();track.append(dot);
   const level=el('span','boj-level');const own=c.platform==='baekjoon'?null:shortDifficulty(c.platform,c.native);
   if(own)level.append(own);else{const badge=tierBadge(c.level,c.level_name);badge.classList.add('difficulty-value');level.append(badge);}
   a.append(name,level,track);
   if(onOpen){const open=el('button','boj-open') as HTMLButtonElement;open.type='button';open.append(icon('code'),t('풀기'));open.title=t('코드 워크스페이스에서 열고 오늘 기록에 추가해요');const id=c.problem_key.split(':')[1];open.onclick=()=>onOpen({platform:c.platform,id,url:c.url,title:c.title});a.append(open);}
   grid.append(a);
  }
  const legendItem=(cls:string,text:string)=>Object.assign(document.createElement('span'),{className:cls,textContent:t(text)});
  legend.append(legendItem('fit-legend-item meta is-track-key',mixed?'다른 사이트는 환산':'가로 위치 = solved.ac 레벨'));
  section.append(head,status,legend,grid);
 }};
}
