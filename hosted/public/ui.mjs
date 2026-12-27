import {uiText,uiFormat} from './locale.mjs';
import {reviewCopy} from './recommendation-copy.mjs';
import {PLATFORM_NAMES} from './workspace-data.mjs';
import {levelOf} from './platform-levels.mjs';
/** Shared presentation primitives; no learner-state or filesystem writes. */
export const NAVIGATION=Object.freeze([
 {id:'dashboard',label:'대시보드',icon:'dashboard'},{id:'workspace',label:'코드 워크스페이스',icon:'code'},{id:'calendar',label:'학습 캘린더',icon:'calendar'},
 {id:'explorer',label:'문제 탐색',icon:'search'},{id:'analytics',label:'학습 관리',icon:'chart'},
 {id:'contests',label:'대회 일정',icon:'flag'},{id:'company',label:'기업별 준비',icon:'building'},
 {id:'research',label:'연구 · 유사도',icon:'network'}
]);
export const ROUTE_ALIASES=Object.freeze({history:'analytics',similarity:'research',library:'research',journal:'dashboard',progress:'analytics'});
export function normalizeRoute(value){const route=String(value??'').replace(/^#/,'').split('?')[0];return NAVIGATION.some(n=>n.id===route)?route:ROUTE_ALIASES[route]??(route==='today'||route==='settings'?'settings':'dashboard');}
/** 학습 관리 = 학습 분석 (route analytics) | 학습 계획 (route settings): one page-level tab row on both pages. */
export function managementTabs(active,go){const nav=el('nav','management-tabs');nav.setAttribute('aria-label',uiText('학습 관리'));for(const[route,label]of [['analytics','학습 분석'],['settings','학습 계획'],['catalog','학습 카탈로그']]){const b=button(label,()=>{if(route!==active)go(route);},'management-tab');b.dataset.route=route;b.setAttribute('aria-current',route===active?'page':'false');nav.append(b);}return nav;}
// The desktop window owns the survey and the placement test; it opens them in settings.
export function openGoals(){window.parent.postMessage({type:'algorithm-open-goals'},window.location.origin);}
export function el(tag,className,text){const n=document.createElement(tag);if(className)n.className=className;if(text!=null)n.textContent=uiText(String(text));return n;}
// Lucide 1.64.0; license in LUCIDE-LICENSE.txt.
const ICONS={"dashboard":[["rect",{"width":"7","height":"9","x":"3","y":"3","rx":"1"}],["rect",{"width":"7","height":"5","x":"14","y":"3","rx":"1"}],["rect",{"width":"7","height":"9","x":"14","y":"12","rx":"1"}],["rect",{"width":"7","height":"5","x":"3","y":"16","rx":"1"}]],"calendar":[["path",{"d":"M8 2v3"}],["path",{"d":"M16 2v3"}],["rect",{"x":"3","y":"3","width":"18","height":"18","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"M8 13h.01"}],["path",{"d":"M12 13h.01"}],["path",{"d":"M16 13h.01"}],["path",{"d":"M8 17h.01"}],["path",{"d":"M12 17h.01"}],["path",{"d":"M16 17h.01"}]],"search":[["path",{"d":"m21 21-4.34-4.34"}],["circle",{"cx":"11","cy":"11","r":"8"}]],"chart":[["path",{"d":"M3 3v16a2 2 0 0 0 2 2h16"}],["path",{"d":"M18 17V9"}],["path",{"d":"M13 17V5"}],["path",{"d":"M8 17v-3"}]],"flag":[["path",{"d":"M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"}]],"building":[["path",{"d":"M10 12h4"}],["path",{"d":"M10 8h4"}],["path",{"d":"M14 21v-3a2 2 0 0 0-4 0v3"}],["path",{"d":"M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2"}],["path",{"d":"M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"}]],"network":[["rect",{"x":"16","y":"16","width":"6","height":"6","rx":"1"}],["rect",{"x":"2","y":"16","width":"6","height":"6","rx":"1"}],["rect",{"x":"9","y":"2","width":"6","height":"6","rx":"1"}],["path",{"d":"M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"}],["path",{"d":"M12 12V8"}]],"code":[["path",{"d":"m18 16 4-4-4-4"}],["path",{"d":"m6 8-4 4 4 4"}],["path",{"d":"m14.5 4-5 16"}]],"settings":[["path",{"d":"M14 17H5"}],["path",{"d":"M19 7h-9"}],["circle",{"cx":"17","cy":"17","r":"3"}],["circle",{"cx":"7","cy":"7","r":"3"}]],"chevron":[["path",{"d":"m9 18 6-6-6-6"}]],"chevronLeft":[["path",{"d":"m15 18-6-6 6-6"}]],"close":[["path",{"d":"M18 6 6 18"}],["path",{"d":"m6 6 12 12"}]],"play":[["path",{"d":"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"}]],"clock":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 6v6l4 2"}]],"check":[["path",{"d":"M20 6 9 17l-5-5"}]],"plus":[["path",{"d":"M5 12h14"}],["path",{"d":"M12 5v14"}]],"panel":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M15 3v18"}]],"external":[["path",{"d":"M15 3h6v6"}],["path",{"d":"M10 14 21 3"}],["path",{"d":"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"}]],"solved":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m16 9-5.5 5.5L8 12"}]],"attempted":[["circle",{"cx":"12","cy":"12","r":"1"}],["circle",{"cx":"12","cy":"12","r":"10"}]],"planned":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 6v6l4 2"}]],"review":[["path",{"d":"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"}],["path",{"d":"M21 3v5h-5"}],["path",{"d":"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"}],["path",{"d":"M8 16H3v5"}]],"overdue":[["circle",{"cx":"12","cy":"12","r":"10"}],["line",{"x1":"12","x2":"12","y1":"8","y2":"12"}],["line",{"x1":"12","x2":"12.01","y1":"16","y2":"16"}]],"contest":[["path",{"d":"M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"}]],"mock":[["path",{"d":"M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2"}],["path",{"d":"M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2"}],["path",{"d":"M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3"}],["path",{"d":"M4 22h16"}],["path",{"d":"M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z"}],["path",{"d":"M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3"}]],"funnel":[["path",{"d":"M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"}]],"ellipsis":[["circle",{"cx":"12","cy":"12","r":"1"}],["circle",{"cx":"19","cy":"12","r":"1"}],["circle",{"cx":"5","cy":"12","r":"1"}]],"unknown":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"}],["path",{"d":"M12 17h.01"}]]};
// Compact platform glyphs: initials for AtCoder, native bar motif for Codeforces.
ICONS.codeforces=[['path',{d:'M4 20V10h4v10M10 20V4h4v16M16 20V7h4v13'}]];
ICONS.atcoder=[['path',{d:'M3 19 9 5l6 14M6 14h6M18 5v14M15 8h6'}]];
// The initial, as for AtCoder.
ICONS.baekjoon=[['path',{d:'M7 4v16h6.5a4.25 4.25 0 0 0 0-8.5H7M7 4h5.5a3.75 3.75 0 0 1 0 7.5'}]];
ICONS.leetcode=[['path',{d:'m15 3-9 9a4 4 0 0 0 0 6l3 3h7M9 12h12'}]];
ICONS.github=[['path',{d:'M9 19c-4 1-4-2-6-2m12 5v-4c0-1 .1-2-.5-2.5 3-.3 6-1.5 6-6A5 5 0 0 0 19 6c.2-1 .2-2-.3-3-1.5 0-3 1-3.7 1.5a13 13 0 0 0-6 0C8 4 6.5 3 5 3c-.5 1-.5 2-.3 3A5 5 0 0 0 3 9.5c0 4.5 3 5.7 6 6-.6.5-.5 1.5-.5 2.5v4'}]];
// Additional Lucide 0.468.0 shapes, same ISC license: github.com/lucide-icons/lucide/tree/0.468.0/icons
ICONS.folder=[["path",{"d":"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"}]];
ICONS.file=[["path",{"d":"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"}],["path",{"d":"M14 2v4a2 2 0 0 0 2 2h4"}],["path",{"d":"M10 9H8"}],["path",{"d":"M16 13H8"}],["path",{"d":"M16 17H8"}]];
ICONS.trash=[["path",{"d":"M3 6h18"}],["path",{"d":"M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"}],["path",{"d":"M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"}],["line",{"x1":"10","x2":"10","y1":"11","y2":"17"}],["line",{"x1":"14","x2":"14","y1":"11","y2":"17"}]];
ICONS.fit=[["path",{"d":"M8 3H5a2 2 0 0 0-2 2v3"}],["path",{"d":"M21 8V5a2 2 0 0 0-2-2h-3"}],["path",{"d":"M3 16v3a2 2 0 0 0 2 2h3"}],["path",{"d":"M16 21h3a2 2 0 0 0 2-2v-3"}]];
ICONS.minus=[["path",{"d":"M5 12h14"}]];
ICONS.lock=[["rect",{"width":"18","height":"11","x":"3","y":"11","rx":"2","ry":"2"}],["path",{"d":"M7 11V7a5 5 0 0 1 10 0v4"}]];
// Lucide (ISC, see LUCIDE-LICENSE.txt): save, refresh-cw, eye, git-commit-horizontal, upload, download, link, log-out, book-open.
ICONS.save=[["path",{"d":"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"}],["path",{"d":"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"}],["path",{"d":"M7 3v4a1 1 0 0 0 1 1h7"}]];
ICONS.refresh=[["path",{"d":"M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"}],["path",{"d":"M21 3v5h-5"}]];
ICONS.eye=[["path",{"d":"M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"}],["circle",{"cx":"12","cy":"12","r":"3"}]];
ICONS.commit=[["circle",{"cx":"12","cy":"12","r":"3"}],["path",{"d":"M3 12h6"}],["path",{"d":"M15 12h6"}]];
ICONS.upload=[["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}],["path",{"d":"m17 8-5-5-5 5"}],["path",{"d":"M12 3v12"}]];
ICONS.download=[["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}],["path",{"d":"m7 10 5 5 5-5"}],["path",{"d":"M12 15V3"}]];
ICONS.link=[["path",{"d":"M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"}],["path",{"d":"M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"}]];
ICONS.logout=[["path",{"d":"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"}],["path",{"d":"m16 17 5-5-5-5"}],["path",{"d":"M21 12H9"}]];
// minus, gift and info (lucide shapes) for the daily target stepper and the draw row
ICONS.minus=[["path",{"d":"M5 12h14"}]];
// shirt (lucide) for 알디's dress-up button in the status bar
ICONS.shirt=[["path",{"d":"M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10"
  +"c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"}]];
ICONS.gift=[["rect",{"x":"3","y":"8","width":"18","height":"4","rx":"1"}],["path",{"d":"M12 8v13"}],
  ["path",{"d":"M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"}],["path",{"d":"M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"}]];
// skip-forward: go on to the next problem (어려워서 넘길래요)
ICONS.skip=[["path",{"d":"M5 4l10 8-10 8z"}],["path",{"d":"M19 5v14"}]];
ICONS.info=[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 16v-4"}],["path",{"d":"M12 8h.01"}]];
ICONS.book=[["path",{"d":"M12 7v14"}],["path",{"d":"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"}]];
export function icon(name){const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");for(const [k,v] of Object.entries({viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"2","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true"}))svg.setAttribute(k,v);svg.classList.add("ui-icon");svg.dataset.icon=name;for(const [tag,attributes] of ICONS[name]??ICONS.unknown){const child=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attributes))child.setAttribute(k,v);svg.append(child);}return svg;}
/** What a problem is now (R50), as an icon: shape = what it is, orange = for today. The words (name, step, reason) open on
 *  hover, or when its row gets the keyboard focus, and are the icon's accessible name. */
const MARKED=new WeakMap();
const STEPS={1:'1단계 · 같은 문제',2:'2단계 · 비슷한 문제'};
export function markLines(mark){
  const copy=reviewCopy(mark.review);
  return [uiFormat(mark.label,{value1:mark.value??''}),STEPS[mark.step]&&uiText(STEPS[mark.step]),
    copy&&uiFormat(copy.reason,{value1:copy.value}),mark.state==='waiting'&&copy&&uiText('오늘 할 복습 수가 찼어요. 자리가 나면 나와요.')].filter(Boolean);
}
const nameMark=node=>node.setAttribute('aria-label',markLines(MARKED.get(node)).join('. '));
/** Draws a mark into a node. steps: two dots under the icon say how far a review is. */
export function setMark(node,mark,{steps=false}={}){
  MARKED.set(node,mark);node.dataset.mark=mark.kind;node.dataset.state=mark.state;node.setAttribute('role','img');nameMark(node);
  node.title='';node.replaceChildren(icon(mark.kind)); // an empty title keeps the row's own tooltip away
  if(steps&&mark.step){const dots=el('span','review-steps');for(const n of [1,2])dots.append(el('i',n<=mark.step?'is-on':''));node.append(dots);}
  return node;
}
export const problemBadge=mark=>mark?setMark(el('span','problem-badge'),mark):null;
/** Puts the badge right after a problem's name; a long name is cut, never the badge. */
export function markName(name,mark){
  if(!mark)return name;
  const text=el('span','marked-name-text');text.append(...name.childNodes);name.classList.add('marked-name');name.append(text,problemBadge(mark));return name;
}
let markTip=null,markWatch=null;
function hideMark(){markWatch?.disconnect();markWatch=null;markTip?.remove();markTip=null;}
function showMark(node){
  hideMark();const mark=MARKED.get(node);if(!mark)return;
  markTip=el('div','mark-tip');markTip.setAttribute('aria-hidden','true');
  const [name,...rest]=markLines(mark);
  for(const [tag,line] of [['strong',name],...rest.map(line=>['span',line])]){const row=document.createElement(tag);row.textContent=line;markTip.append(row);}
  (node.closest('dialog[open]')??document.body).append(markTip);
  // Under the icon, or above it when there is no room; always inside the window.
  const at=node.getBoundingClientRect(),box=markTip.getBoundingClientRect(),room=8;
  const top=at.bottom+6+box.height+room>innerHeight?at.top-6-box.height:at.bottom+6;
  markTip.style.top=Math.max(room,top)+'px';markTip.style.left=Math.max(room,Math.min(at.left-10,document.documentElement.clientWidth-box.width-room))+'px';
  markWatch=new MutationObserver(()=>{if(!node.isConnected)hideMark();}); // the list was drawn again under the pointer
  markWatch.observe(document.body,{childList:true,subtree:true});
}
if(typeof document!=='undefined'&&document.addEventListener){
  document.addEventListener('mouseover',event=>{const node=event.target.closest?.('[data-mark]');if(node)showMark(node);else if(markTip)hideMark();});
  document.addEventListener('focusin',event=>{const node=event.target.matches?.(':focus-visible')&&event.target.querySelector('[data-mark]');if(node)showMark(node);else hideMark();});
  for(const type of ['focusout','mousedown','scroll'])document.addEventListener(type,()=>{if(markTip)hideMark();},true);
  document.documentElement?.addEventListener?.('mouseleave',()=>hideMark());
  document.addEventListener('keydown',event=>{if(event.key==='Escape')hideMark();});
  globalThis.window?.addEventListener?.('aldy:locale',()=>{hideMark();document.querySelectorAll('[data-mark]').forEach(node=>{if(MARKED.has(node))nameMark(node);});});
}
/** A problem's name on screen: its title, or the site and the number when no title is known. Never the stored key. */
export function problemName(title,key){
  if(title&&title!==key)return title;if(!key)return '';
  const cut=key.indexOf(':'),site=PLATFORM_NAMES[key.slice(0,cut)];return site?uiText(site)+' '+key.slice(cut+1):key;
}
// What the reader of the learner's files (mastery/daily-log.mjs, git-ingest.mjs) could not count, as one sentence that says where and
// what to do. {value1} is the file, the file and its line, or the problem. Left out, because nothing is wrong there: a row without
// a result yet, a row marked 0, and lines in a commit message that are not ALDY's (Co-Authored-By).
const IN_ORDER=/(^|:)(daily_outcome_unrecorded|daily_non_success_excluded|unknown_trailer)(:|$)/;
const READER_LINES={
 daily_invalid_row:'{value1}: 칸 수와 결과를 확인해 주세요. 결과는 1, X, 0 가운데 하나예요.',
 daily_invalid_review:'{value1}: Review 칸은 1이나 0으로 적어 주세요.',
 daily_invalid_minutes:'{value1}: Time 칸은 25m이나 90s처럼 적어 주세요.',
 daily_ambiguous_problem:'{value1}: 이름이 같은 문제가 여러 개예요. 문제 주소로 적어 주세요.',
 daily_unresolved_problem:'{value1}: 어떤 문제인지 찾지 못했어요. 문제 주소와 파일이 있는 폴더를 확인해 주세요.',
 daily_conflicting_rows:'{value1}: 결과가 서로 다른 줄이 있어요. 맞는 줄만 남겨 주세요.',
 daily_invalid_table:'{value1}: 표의 첫 줄을 Problem, Result, Time, Review, Memo 순서로 맞춰 주세요.',
 daily_invalid_date:'{value1}: 파일 이름의 날짜를 확인해 주세요.',
 daily_title_mismatch:'{value1}: 첫 줄을 # 2026-01-31처럼 파일의 날짜로 적어 주세요.',
 markdown_attempt_conflict:'{value1}: 먼저 읽은 기록과 내용이 달라요. 새로 푼 것이면 새 줄로 적어 주세요.',
 conflicting_markdown_metadata:'{value1}: 풀이 파일마다 학습 정보가 달라요. 하나로 맞춰 주세요.',
 invalid_markdown_metadata:'{value1}: 풀이 파일 위쪽의 학습 정보를 확인해 주세요.'};
function readerLine(flag){
 const own=flag.split(':'),at=own.findIndex(part=>Object.hasOwn(READER_LINES,part));
 if(at<0)return uiText('커밋 메시지에 적은 학습 정보를 확인해 주세요.');
 const file=own.slice(0,at).join(':'),rest=own.slice(at+1).join(':'),line=/^line_(\d+)$/.exec(rest)?.[1];
 const where=line?uiFormat('{value1} {value2}번째 줄',{value1:file,value2:line}):[file,problemName(null,rest)].filter(Boolean).join(' · ');
 return uiFormat(READER_LINES[own[at]],{value1:where});
}
/** One notice about the solutions repository, or null: why it is not read, else the first place to look at and how many more. */
export function syncNotice(status){
 const states=(status?.lastResults??[]).map(r=>r.status);
 if(states.includes('error'))return uiText('풀이 저장소를 읽지 못했어요. 설정에서 저장소 폴더를 확인해 주세요.');
 if(states.includes('history_rewritten'))return uiText('전에 읽은 커밋이 풀이 저장소에 없어 새 기록 읽기를 멈췄어요. 저장소를 새 폴더에 복제하거나 복사한 뒤, 설정에서 그 폴더를 연결해 주세요.');
 const flags=[...new Set((status?.lastWarnings??[]).flatMap(w=>w.flags??[]))].filter(flag=>!IN_ORDER.test(flag));if(!flags.length)return null;
 const more=flags.length-1;return readerLine(flags[0])+(more?' '+uiFormat('확인할 곳이 {value1}곳 더 있어요.',{value1:more}):'');
}
// Simple Icons, CC0-1.0; pinned source: https://github.com/simple-icons/simple-icons/tree/cd796c98565fc466923fc1128b962e133fa3c612/icons
const PROVIDER_ICONS={"gemini":"M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81","nvidia":"M8.948 8.798v-1.43a6.7 6.7 0 0 1 .424-.018c3.922-.124 6.493 3.374 6.493 3.374s-2.774 3.851-5.75 3.851c-.398 0-.787-.062-1.158-.185v-4.346c1.528.185 1.837.857 2.747 2.385l2.04-1.714s-1.492-1.952-4-1.952a6.016 6.016 0 0 0-.796.035m0-4.735v2.138l.424-.027c5.45-.185 9.01 4.47 9.01 4.47s-4.08 4.964-8.33 4.964c-.37 0-.733-.035-1.095-.097v1.325c.3.035.61.062.91.062 3.957 0 6.82-2.023 9.593-4.408.459.371 2.34 1.263 2.73 1.652-2.633 2.208-8.772 3.984-12.253 3.984-.335 0-.653-.018-.971-.053v1.864H24V4.063zm0 10.326v1.131c-3.657-.654-4.673-4.46-4.673-4.46s1.758-1.944 4.673-2.262v1.237H8.94c-1.528-.186-2.73 1.245-2.73 1.245s.68 2.412 2.739 3.11M2.456 10.9s2.164-3.197 6.5-3.533V6.201C4.153 6.59 0 10.653 0 10.653s2.35 6.802 8.948 7.42v-1.237c-4.84-.6-6.492-5.936-6.492-5.936z"};
export function providerIcon(provider){
 const path=PROVIDER_ICONS[provider];if(!path)return null;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [name,value]of Object.entries({viewBox:'0 0 24 24',fill:'currentColor','aria-hidden':'true',focusable:'false'}))svg.setAttribute(name,value);
 svg.classList.add('ai-provider-icon');svg.dataset.providerIcon=provider;
 const shape=document.createElementNS(svg.namespaceURI,'path');shape.setAttribute('d',path);svg.append(shape);return svg;
}
export function button(label,action,className='button secondary'){const b=el('button',className,label);b.type='button';if(action)b.addEventListener('click',action);return b;}
export function createNavigation({onNavigate,active='dashboard'}={}){const nav=el('nav','primary-nav');nav.setAttribute('aria-label','주요 메뉴');for(const item of NAVIGATION){const b=button('',()=>onNavigate?.(item.id),'nav-item');b.dataset.view=item.id;b.dataset.route=item.id;b.append(icon(item.icon),el('span','nav-label',item.label));b.querySelector(".nav-label").dataset.uiSource=item.label;nav.append(b);}nav.setActive=view=>{for(const b of nav.querySelectorAll('[data-view]')){const selected=b.dataset.view===normalizeRoute(view);b.setAttribute('aria-current',selected?'page':'false');b.classList.toggle('active',selected);}};nav.setActive(active);return nav;}
export function pageHeader(title,meta,actions){const h=el('header','page-header'),text=el('div','page-header-text');text.append(el('h1','page-heading',title));if(meta)text.append(el('p','meta',meta));h.append(text);if(actions){const toolbar=el('div','toolbar');toolbar.append(...(Array.isArray(actions)?actions:[actions]));h.append(toolbar);}return h;}
export function emptyState(message,detail,action,{variant='default'}={}){const state=el('div','empty-state'+(variant==='inline'?' empty-state-inline':''));state.append(el('p','empty-title',message));if(detail)state.append(el('p','meta',detail));if(action)state.append(action);return state;}
export function compactMetric(label,value,meta){const n=el('div','compact-metric');n.append(el('span','metric-label',label),el('strong','metric-value',value??'—'));if(meta)n.append(el('span','metric-meta',meta));return n;}
export function statusIndicator(kind,label){const n=el('span','status-indicator '+kind);n.append(el('i','status-dot'),el('span','',label));return n;}
export function chartContainer(title,note){const s=el('section','chart-container');s.append(el('h2','card-title',title));if(note)s.append(el('p','meta',note));return s;}
export function problemRow(problem,{onOpen,status,meta}={}){const row=button('',onOpen,'problem-row');const title=el('strong','problem-row-title');title.textContent=String(problem.title??problem.problem_key??problem.key??'');row.append(title);if(meta)row.append(el('span','meta',meta));if(status)row.append(statusIndicator(status.kind,status.label));return row;}
export function dataTable({columns=[],rows=[],caption,onRow}={}){const table=el('table','data-table');if(caption)table.append(el('caption','sr-only',caption));const head=el('thead'),tr=el('tr');for(const column of columns)tr.append(el('th','',column));head.append(tr);const body=el('tbody');rows.forEach((cells,i)=>{const row=el('tr');for(const value of cells){const cell=el('td');cell.append(value?.nodeType?value:document.createTextNode(String(value??'—')));row.append(cell);}if(onRow){row.tabIndex=0;row.addEventListener('click',()=>onRow(i));row.addEventListener('keydown',e=>{if(e.target===row&&['Enter',' '].includes(e.key)){e.preventDefault();onRow(i);}});}body.append(row);});table.append(head,body);return table;}

/** One visual shell policy for host and embedded pages. Never writes saved appearance. */
export function applyLearningShell(root,view){
 const active=NAVIGATION.some(item=>item.id===view)||view==='settings';
 root.dataset.dashboard=String(active);root.dataset.learningWhite=String(active);return active;
}
export function detailSection(name,...children){const n=el('section','inspector-section');n.append(el('h3','',name),...children);return n;}
export function detailFacts(entries){const dl=el('dl','inspector-facts');for(const [k,v]of entries)if(v!=null&&v!=='')dl.append(el('dt','',k),el('dd','',v));return dl;}
export function detailDisclosure(name,...children){const d=el('details','inspector-disclosure');d.append(el('summary','',name),...children);return d;}
/** Shared header for compact rails and full inspectors. Titles are stored user content. */
export function sidePanelHeading(title,{onClose=()=>{},caption='',level='h2'}={}){
 const head=el('header','side-panel-heading'),bar=el('div','inspector-caption'),close=button('×',onClose,'inspector-close');close.setAttribute('aria-label',uiText('상세 닫기'));
 if(caption)bar.append(el('span','',caption));bar.append(close);
 const heading=el(level,'side-panel-title');heading.textContent=title;head.append(bar,heading);return head;
}

export const TIER_NAMES=['Bronze','Silver','Gold','Platinum','Diamond','Ruby'],TIER_STEPS=['V','IV','III','II','I'];
/** solved.ac tier badge: the official solved.ac tier icon (bundled, /solvedac-tier/<level>.svg) and the level name as text. */
export function tierBadge(level,name){
  const span=document.createElement('span');span.className='tier-badge';
  if(!Number.isInteger(level)||level<1||level>30){span.dataset.tier='unrated';span.textContent=name||'티어 미기록';return span;}
  const tier=TIER_NAMES[Math.floor((level-1)/5)];span.dataset.tier=tier.toLowerCase();
  const mark=document.createElement('img');mark.className='tier-badge-mark';mark.src='/solvedac-tier/'+level+'.svg';mark.alt='';mark.setAttribute('aria-hidden','true');mark.decoding='async';
  const label=document.createElement('span');label.className='tier-badge-name';label.textContent=name||tier+' '+TIER_STEPS[(level-1)%5];span.append(mark,label);return span;
}
const LEETCODE_LEVELS={1:'Easy',2:'Medium',3:'Hard'};
/** Platform name + difficulty, the difficulty in a .difficulty-value span (hidden while 난이도 가리기 is on). */
export function platformWithDifficulty(platformKey,difficultyText){
  if(platformKey==='baekjoon'&&Number.isInteger(difficultyText))return nativeDifficulty({platform:platformKey,difficulty_value:difficultyText});
  const wrap=el('span','platform-difficulty');wrap.append(uiText(PLATFORM_NAMES[platformKey]??platformKey??''));
  if(difficultyText!==undefined&&difficultyText!==null&&difficultyText!==''){
    const d=document.createElement('span');d.className='difficulty-value';d.textContent=String(difficultyText);wrap.append(' · ',d);
  }
  return wrap;
}
/** List cell: platform + its own difficulty. 백준 → solved.ac tier icon; CF/AtCoder → number and rank/colour band name with that colour's dot. */
export function nativeDifficulty(p){
  if(p.platform==='baekjoon'){
    const wrap=el('span','platform-difficulty'),tier=tierBadge(Number.isInteger(p.difficulty_value)?p.difficulty_value:null);
    tier.classList.add('difficulty-value');wrap.append(uiText('백준')+' · ',tier);return wrap;
  }
  if(p.platform==='leetcode')return platformWithDifficulty(p.platform,LEETCODE_LEVELS[p.difficulty_value]||uiText('미기록'));
  const level=levelOf(p.platform,p.difficulty_value),wrap=platformWithDifficulty(p.platform,level?`${p.difficulty_value} · ${level.label}`:uiText('미기록'));
  if(level)wrap.querySelector('.difficulty-value')?.prepend(levelDot(level));
  return wrap;
}
const levelDot=level=>{const dot=el('i','level-dot');dot.style.setProperty('--level',level.color);dot.setAttribute('aria-hidden','true');return dot;};
/** Only the difficulty, for a narrow line that names the platform another way; null when it is not known. */
export function shortDifficulty(platformKey,value){
  if(value===undefined||value===null||value==='')return null;
  const wrap=el('span','platform-difficulty'),level=levelOf(platformKey,value);let shown;
  if(platformKey==='baekjoon'&&level)shown=tierBadge(value);
  else{shown=document.createElement('span');if(level)shown.append(levelDot(level));shown.append(String(value));}
  shown.classList.add('difficulty-value');wrap.append(shown);return wrap;
}
// 난이도 가리기 (advisor's advice: hide levels so the problem, not its rating, sets expectations). On by default; each hidden
// value reveals on click. Stored per device, for the window and the learning view inside it.
const HIDE_KEY='aldy.hide-difficulty.v1';
export const hidingDifficulty=()=>{try{return localStorage.getItem(HIDE_KEY)!=='false';}catch{return true;}};
function applyDifficultyHiding(){
  const root=document.documentElement;root.dataset.hideDifficulty=String(hidingDifficulty());
  root.style?.setProperty?.('--difficulty-hidden-label',JSON.stringify(uiText('난이도 미표시')));
}
export function setDifficultyHiding(hide){try{localStorage.setItem(HIDE_KEY,String(hide));}catch{}applyDifficultyHiding();}
export function installDifficultyHiding(){
  applyDifficultyHiding();
  // The label is CSS content, so a language switch has to set it again. The switch may be pressed in the other document.
  window.addEventListener?.('aldy:locale',applyDifficultyHiding);
  window.addEventListener?.('storage',event=>{if(event.key===HIDE_KEY)applyDifficultyHiding();});
  document.addEventListener('click',event=>{
    const n=event.target.closest?.('.difficulty-value');
    if(!n||document.documentElement.dataset.hideDifficulty!=='true'||n.classList.contains('is-revealed'))return;
    event.preventDefault();event.stopPropagation();n.classList.add('is-revealed');
  },true);
}
/** Attribution solved.ac asked for wherever its tier icons are shown (reply of 2026-12-13, docs/legal/solved-ac.md). */
export const TIER_ICON_CREDIT='티어 아이콘은 solved.ac의 자산입니다.';
export function tierCredit(){const n=document.createElement('small');n.className='tier-credit meta';n.textContent=uiText(TIER_ICON_CREDIT);return n;}
/** Legend row for the six tier families (badge per family, step I). */
export function tierLegend(caption='solved.ac 티어'){
  const row=document.createElement('div');row.className='tier-legend';const label=document.createElement('span');label.className='meta';label.textContent=caption;row.append(label);
  TIER_NAMES.forEach((name,i)=>row.append(tierBadge(i*5+1,name)));row.append(tierCredit());return row;
}
