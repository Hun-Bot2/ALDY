import {uiFormat,uiText,getLocale,applyLocale} from './locale.mjs';
import {installAppearance} from './appearance.mjs';
import {installLoadingBot} from './loading-bot.mjs';
installLoadingBot();
installAppearance();
import {closeInspector} from './overlays.mjs';
import {managementTabs,applyLearningShell,createNavigation,normalizeRoute,pageHeader,button as uiButton,icon,tierBadge,syncNotice,TIER_NAMES} from './ui.mjs';
import {renderCompany,renderContestSchedule} from './company.mjs';
import {editorProblem,contestDuration} from './workspace-data.mjs';
import {createWorkspace} from './workspace.mjs';
import {topicLabel} from './analytics-data.mjs';
import {infoTip} from './recommendation.mjs';
const PENDING_KEY = "adaptive-learning.pending-events.v1";
const PENDING_JOURNAL_KEY = "adaptive-learning.pending-journal-attempts.v1";
const PENDING_PARTICIPATION_KEY = "adaptive-learning.pending-participation.v1";
const API = "/api";
const $ = (selector, root = document) => root.querySelector(selector);
const app = $("#app");
const notice = $("#notice");
let noticeTimer = null;
let state = null;
let journalState = null;
let currentView = "dashboard";
let researchView='research',planPage='plan';
// What the learner is doing on 학습 계획 (goals typed, reviews chosen, saving, applied) lives here and not in the page: the
// shell can ask for a redraw at any moment. `saves` counts saved settings, see refresh().
let planInput={},saves=0;
if(window.location?.hash){currentView=normalizeRoute(window.location.hash);if(['#similarity','#library'].includes(window.location.hash))researchView=window.location.hash.slice(1);}
const embedded=Boolean(window.parent&&window.parent!==window);
if(embedded)document.body?.classList?.add('embedded');
applyLearningShell(document.documentElement,currentView);
const recommendationNavigation=$('#recommendation-navigation');
if(recommendationNavigation)recommendationNavigation.append(createNavigation({onNavigate:view=>{recommendationNavigation.closest('details').open=false;navigate(view);},active:currentView}));
const navigationHost=$('#primary-nav');
if(navigationHost)navigationHost.append(createNavigation({onNavigate:navigate,active:currentView}));
$('#open-learning-settings')?.addEventListener('click',()=>navigate('settings'));
const settingsIcon=$('.settings-icon');if(settingsIcon)settingsIcon.append(icon('settings'));
function navigate(view,{notify=true}={}){
 closeInspector({returnFocus:false});
 if(['similarity','library'].includes(view))researchView=view;
 // 학습 관리 › 학습 카탈로그 is a page of the settings route.
 if(view==='catalog'){planPage='catalog';view='settings';}else if(view==='settings')planPage='plan';
 if(normalizeRoute(view)!==currentView&&!planInput.saving&&!planInput.savingLimits)planInput={};
 currentView=normalizeRoute(view);applyLearningShell(document.documentElement,currentView);if(currentView==='research'&&!['similarity','library'].includes(view))researchView='research';
 if(window.history?.replaceState)window.history.replaceState(null,'','#'+currentView);
 if(state)render();
 if(notify&&embedded)window.parent.postMessage({type:'algorithm-route-changed',view:currentView},window.location.origin);
 window.scrollTo?.({top:0,behavior:'instant'});
}
// The character chosen in settings (the desktop shell writes it to this origin's storage) redraws the dashboard at once.

window.addEventListener('message',event=>{if(!embedded||event.source!==window.parent||event.origin!==window.location.origin)return;if(event.data?.type==='algorithm-navigate')navigate(event.data.view,{notify:false});
 if(event.data?.type==='algorithm-data-changed')void refreshInPlace(event.data.reason);});
// The shell saved something: read it again without leaving the page, the month or the scroll position.
// After a sign-in only a "sign in first" prompt on the screen is out of date.
async function refreshInPlace(reason){
 if(reason==='signed-in'&&!document.querySelector('.solvedac-signin'))return;
 const top=window.scrollY;app.style.minHeight=app.offsetHeight+'px';
 try{if(await refresh())window.scrollTo({top,behavior:'instant'});}finally{setTimeout(()=>{app.style.minHeight='';},600);}
}
window.addEventListener('hashchange',()=>navigate(window.location.hash));
let pendingWrites = [];
let pendingJournalWrites = [];
let pendingParticipation = null;
let providerSummary = "";

export function makeParticipation({ learnerId, contestId, mode, occurredAt, outcome, confirmedMinutes = null, entryId = crypto.randomUUID(), recordedAt = new Date() }) {
  return {
    schema_version: 1,
    entry_id: entryId,
    learner_id: learnerId,
    contest_id: contestId,
    mode,
    occurred_at: occurredAt,
    recorded_at: recordedAt.toISOString(),
    outcome,
    confirmed_minutes: confirmedMinutes,
    source: "manual",
    supersedes: null,
  };
}

export function activeEvents(events) {
  const superseded = new Set(events.map((event) => event.supersedes).filter(Boolean));
  return events.filter((event) => !superseded.has(event.event_id));
}

export function deliveryLabel(state) {
  return ({ scheduled: "Slack 일정 등록", posted: "Slack 게시 완료", unknown: "Slack 결과 확인 필요", missed: "Slack 게시 기한 지남", ready: "Slack 전송 대기", sending: "Slack 전송 중" })[state] || "Slack 기록 0건";
}

export function makeEvent({ kind, learnerId, payload, eventId = crypto.randomUUID(), now = new Date() }) {
  const timestamp = now.toISOString();
  return {
    schema_version: 1,
    event_id: eventId,
    learner_id: learnerId,
    occurred_at: timestamp,
    recorded_at: timestamp,
    kind,
    source: "manual",
    payload,
    supersedes: null,
  };
}

export function safeProblemUrl(problem) {
  if (!problem || typeof problem.canonical_url !== "string") return null;
  try {
    const url = new URL(problem.canonical_url);
    const hosts = new Set(["leetcode.com", "atcoder.jp", "codeforces.com", "www.acmicpc.net"]);
    return url.protocol === "https:" && hosts.has(url.hostname) && !url.port && !url.username && !url.password && !url.search && !url.hash && url.pathname !== "/" ? url.href : null;
  } catch { return null; }
}

export function evidenceLabel(value) {
  return ({ unknown: "확인된 기록 0건", learning: "학습 중", demonstrated: "풀이 기록", "transfer-evidenced": "응용 풀이 기록" })[value] ?? "기록 0건";
}

export function formatConfirmedMinutes(seconds) {
  const safe = Number.isFinite(Number(seconds)) && Number(seconds) > 0 ? Math.floor(Number(seconds)) : 0;
  return uiFormat("{value1}분", {value1: Math.floor(safe / 60)});
}

export function pendingEventIds(items) { return items.map((item) => item.event_id); }

function loadPending(learnerId) {
  try {
    const items = JSON.parse(localStorage.getItem(`${PENDING_KEY}:${encodeURIComponent(learnerId)}`) || "[]");
    return Array.isArray(items) ? items.filter((item) => item && typeof item.event_id === "string") : [];
  } catch { return []; }
}

function loadPendingJournal(learnerId) {
  try {
    const items = JSON.parse(localStorage.getItem(`${PENDING_JOURNAL_KEY}:${encodeURIComponent(learnerId)}`) || "[]");
    return Array.isArray(items) ? items.filter((item) => item?.learner_id === learnerId && typeof item.event_id === "string") : [];
  } catch { return []; }
}

function loadPendingParticipation(learnerId) {
  try {
    const item = JSON.parse(localStorage.getItem(`${PENDING_PARTICIPATION_KEY}:${encodeURIComponent(learnerId)}`) || "null");
    return item?.learner_id === learnerId && typeof item.entry_id === "string" ? item : null;
  } catch { return null; }
}

function savePending() {
  try { localStorage.setItem(`${PENDING_KEY}:${encodeURIComponent(state.learner_id)}`, JSON.stringify(pendingWrites)); }
  catch { showNotice("이 브라우저에 재시도 기록 저장이 실패했어요. 연결이 복구될 때까지 이 화면을 열어 두세요.", true); }
}

function savePendingJournal() {
  try { localStorage.setItem(`${PENDING_JOURNAL_KEY}:${encodeURIComponent(state.learner_id)}`, JSON.stringify(pendingJournalWrites)); }
  catch { showNotice("풀이 기록의 재시도 정보 저장이 실패했어요. 연결이 복구될 때까지 이 화면을 열어 두세요.", true); }
}

function savePendingParticipation() {
  try {
    const key = `${PENDING_PARTICIPATION_KEY}:${encodeURIComponent(state.learner_id)}`;
    if (pendingParticipation) localStorage.setItem(key, JSON.stringify(pendingParticipation));
    else localStorage.removeItem(key);
  } catch { showNotice("대회 기록의 재시도 정보 저장이 실패했어요. 연결이 복구될 때까지 이 화면을 열어 두세요.", true); }
}

async function request(path, options = {}) {
  const desktop=globalThis.algorithmDesktop?.connection?await globalThis.algorithmDesktop.connection():null;
  const headers={...options.headers,...(desktop?{'X-App-Token':desktop.token}:{})};
  const response = await fetch(`${desktop?.url??''}${API}${path}`, { credentials: "same-origin", ...options,headers });
  const contentType = response.headers.get("content-type") || "";
  const body = contentType.includes("application/json") ? await response.json() : await response.text();
  if (!response.ok) { const error = new Error(body?.error || uiFormat("요청에 실패했어요 ({value1}).", {value1: response.status})); error.status = response.status; throw error; }
  return body;
}

function showNotice(message, isError = false) {
  // In the app 알디 says it (the shell shows its own bubble), over any dialog of this page.
  if (embedded) { window.parent.postMessage({ type: "algorithm-notice", message: uiText(message), error: isError }, window.location.origin); return; }
  clearTimeout(noticeTimer);
  noticeTimer = null;
  notice.textContent = uiText(message);
  notice.classList.toggle("error", isError);
  notice.hidden = false;
  if (!isError) noticeTimer = setTimeout(clearNotice, 3500);
}

function clearNotice() {
  if (embedded) window.parent.postMessage({ type: "algorithm-notice", message: "", error: false }, window.location.origin);
  clearTimeout(noticeTimer);
  noticeTimer = null;
  notice.hidden = true;
  notice.textContent = "";
}

async function refresh() {
  app.setAttribute("aria-busy", "true");
  try {
    const started = saves, nextState = await request("/state");
    let nextJournal;
    try { nextJournal = await request("/journal"); }
    catch (error) { nextJournal = { available: false, reason: error.message }; }
    if (started !== saves) return await refresh(); // saved meanwhile: this answer may still hold the setting before it
    if (state?.learner_id !== nextState.learner_id) {
      pendingWrites = loadPending(nextState.learner_id).filter(item => item.learner_id === nextState.learner_id);
      pendingJournalWrites = loadPendingJournal(nextState.learner_id);
      pendingParticipation = loadPendingParticipation(nextState.learner_id);
    }
    state = nextState; journalState = nextJournal;
    $("#learner-label").textContent = uiText(state.learner_id ? "내 학습 기록" : "학습 기록");
    clearNotice();
    render();
    return true;
  } catch (error) {
    if (error.status === 401 || error.status === 403) { state = null; pendingWrites = []; pendingJournalWrites = []; pendingParticipation = null; }
    app.replaceChildren();
    app.append(node("h1", "page-heading", "학습 정보 불러오기가 실패했어요"), node("p", "intro", error.message));
    app.append(button("다시 불러오기", refresh));
    renderPending();
    showNotice("연결이 복구되면 다시 시도해 주세요.", true);
    return false;
  } finally { app.setAttribute("aria-busy", "false"); }
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null) { text=uiText(String(text)); element.textContent = String(text); }
  return element;
}

function button(label, action, className = "button") {
  const element = node("button", className, label);
  element.type = "button";
  element.addEventListener("click", action);
  return element;
}

function field(labelText, control, full = false) {
  const wrap = node("div", `field${full ? " full" : ""}`);
  const label = node("label", "", labelText);
  label.htmlFor = control.id;
  wrap.append(label, control);
  return wrap;
}

function input(id, type = "text", value = "") {
  const element = document.createElement("input");
  element.id = id;
  element.name = id;
  element.type = type;
  if (value !== undefined && value !== null) element.value = value;
  return element;
}

function select(id, options, value) {
  const element = document.createElement("select");
  element.id = id;
  element.name = id;
  for (const [optionValue, label] of options) {
    const option = node("option", "", label);
    option.value = optionValue;
    element.append(option);
  }
  if (value !== undefined) element.value = value;
  return element;
}

function section(title, description) {
  const heading = node("h1", "page-heading", title);
  const intro = node("p", "intro", description);
  return [heading, intro];
}

function problemMap() {
  const items = state?.curriculum?.problems || [];
  return new Map(items.filter((item) => item?.problem_key).map((item) => [item.problem_key, item]));
}

function problemTitle(key) {
  const annotation = state?.annotations?.[key];
  return annotation?.title || annotation?.name || problemMap().get(key)?.title || key || "문제 정보 확인 전";
}

function accessLabel(value) {
  return ({ free: "무료 접근", paid: "유료 접근", unknown: "접근 정보 미확인", unavailable: "현재 이용 불가" })[value] || "접근 정보 미확인";
}

function problemLink(key) {
  const problem = problemMap().get(key);
  const href = safeProblemUrl(problem);
  if (!href) return node("span", "", problemTitle(key));
  const link = node("a", "", problemTitle(key));
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.setAttribute("aria-label", uiFormat("{value1} 문제 페이지, 새 탭에서 열기", {value1: problemTitle(key)}));
  return link;
}

function render() {
  applyLocale(document);
  for (const tab of document.querySelectorAll("[data-view]")) {
    const selected = tab.dataset.view === normalizeRoute(currentView);
    tab.setAttribute("aria-current", selected ? "page" : "false");
    tab.classList.toggle("active", selected);
  }
  // Workspace routes own their DOM lifecycle, including stable graph refreshes.
  if (!["dashboard","calendar","explorer","analytics","contests","research"].includes(currentView)) { app.replaceChildren(); app.classList.remove("analytics-view","analytics-reference-three","calendar-view","plan-view"); }
  if (["dashboard","calendar","explorer","analytics","contests","research"].includes(currentView)) workspace.render(currentView==='research'?researchView:currentView);
  else if (currentView === "company") void renderCompany({root:app,request,preferences:state.preferences,onSaved:refresh,onError:error=>showNotice(error.message,true)});
  else if (currentView === "journal") renderJournal();
  else if (currentView === "progress") renderProgress();
  else if (currentView === "contests") renderContests();
  else if(currentView==='workspace')renderCodeEntry();
  else renderSettings();
  renderPending();
}

export function filterJournalDays(days, filters = {}) {
  const from = filters.from || "";
  const to = filters.to || "";
  const platform = (filters.platform || "").toLowerCase();
  const pattern = (filters.pattern || "").toLowerCase();
  const difficulty = (filters.difficulty || "").toLowerCase();
  const status = (filters.status || "").toLowerCase();
  const priority = (filters.priority || "").toLowerCase();
  return (Array.isArray(days) ? days : []).filter((day) => {
    if (from && day.date < from) return false;
    if (to && day.date > to) return false;
    const entries = Array.isArray(day.entries) ? day.entries : [];
    return entries.some((entry) => {
      const values = [entry.platform, entry.pattern, entry.difficulty, entry.status, entry.priority, entry.review_priority]
        .map((value) => String(value ?? "").toLowerCase());
      return (!platform || values[0] === platform)
        && (!pattern || values[1].includes(pattern))
        && (!difficulty || values[2].includes(difficulty))
        && (!status || values[3].includes(status))
        && (!priority || values[4] === priority || values[5] === priority);
    });
  }).map((day) => ({ ...day, entries: (Array.isArray(day.entries) ? day.entries : []).filter((entry) => {
    const values = [entry.platform, entry.pattern, entry.difficulty, entry.status, entry.priority, entry.review_priority]
      .map((value) => String(value ?? "").toLowerCase());
    return (!platform || values[0] === platform)
      && (!pattern || values[1].includes(pattern))
      && (!difficulty || values[2].includes(difficulty))
      && (!status || values[3].includes(status))
      && (!priority || values[4] === priority || values[5] === priority);
  }) }));
}

function journalFilters() {
  const card = node("section", "card journal-filters");
  const details = document.createElement("details");
  details.className = "journal-filter-details";
  const summary = document.createElement("summary");
  summary.append(node("strong", "", "기록 필터"), node("span", "meta", "날짜 · 플랫폼 · 패턴 · 난이도 · 상태 · 복습 우선순위"));
  details.append(summary);
  const form = document.createElement("form");
  form.className = "form-grid";
  const values = journalState?.days?.flatMap((day) => day.entries || []) || [];
  const choices = (key) => [...new Set(values.map((item) => item[key]).filter((value) => value !== null && value !== undefined && value !== "").map(String))].sort();
  const from = input("journal-from", "date");
  const to = input("journal-to", "date");
  const platform = select("journal-platform", [["", "모든 플랫폼"], ...choices("platform").map((value) => [value, value])]);
  const pattern = select("journal-pattern", [["", "모든 패턴"], ...choices("pattern").map((value) => [value, value])]);
  const difficulty = select("journal-difficulty", [["", "모든 난이도"], ...choices("difficulty").map((value) => [value, value])]);
  const status = select("journal-status", [["", "모든 상태"], ...choices("status").map((value) => [value, value])]);
  const priority = select("journal-priority", [["", "모든 우선순위"], ["priority", "우선 복습"], ["normal", "일반 복습"]]);
  form.append(field("시작 날짜", from), field("종료 날짜", to), field("플랫폼", platform), field("패턴", pattern), field("난이도", difficulty), field("상태", status), field("복습 우선순위", priority));
  const results = node("div", "journal-results");
  const renderFiltered = () => {
    const days = filterJournalDays(journalState?.days, { from: from.value, to: to.value, platform: platform.value, pattern: pattern.value, difficulty: difficulty.value, status: status.value, priority: priority.value });
    results.replaceChildren();
    if (!days.length) results.append(node("p", "empty", "조건에 맞는 학습 기록 0건이에요. 조건을 바꿔 보세요."));
    else for (const day of days) results.append(renderJournalDay(day));
  };
  form.addEventListener("change", renderFiltered);
  form.addEventListener("input", renderFiltered);
  details.append(form);
  card.append(details, results);
  renderFiltered();
  return card;
}

function renderJournal() {
  const date = journalState?.date || "";
  app.append(...section("학습 일지", "오늘의 계획과 풀이 기록이 날짜별로 쌓여요."));
  if (!journalState?.available) {
    const empty = node("section", "card");
    empty.append(node("h2", "", "일지 불러오기가 실패했어요"), node("p", "empty", journalState?.reason || "학습 일지 정보 불러오기가 실패했어요."));
    app.append(empty, todayShortcut());
    return;
  }
  const companyFocus=journalState.plan?.progression?.next;
  if(companyFocus?.scope)app.append(node('p','company-badge',uiFormat("{value1} · {value2} · {value3} · {value4} · 목록 #{value5}{value6}", {value1: companyFocus.scope.company_name, value2: companyFocus.scope.window, value3: companyFocus.scope.layer_version, value4: companyFocus.scope.upstream_commit_date, value5: companyFocus.company_rank??'해당 0건', value6: companyFocus.scope_match===false?' · 일반 보충':''})));
  app.append(todayPlanCard(), explanationUsageCard(), focusCard(), journalFilters(), reviewsCard(), patternHistoryCard(), weeklyCard(), upcomingCard());
  const limitations = Array.isArray(journalState.limitations) ? journalState.limitations.filter(Boolean) : [];
  if (limitations.length) {
    const note = node("section", "card journal-limitations");
    note.append(node("h2", "", "기록 범위 안내"));
    const list = node("ul", "event-list");
    for (const limitation of limitations) list.append(node("li", "event-row", typeof limitation === "string" ? limitation : limitation.message || limitation.reason || "확인 전인 기록 범위가 있어요."));
    note.append(list);
    app.append(note);
  }
  app.append(todayShortcut());
  if (date) app.setAttribute("data-journal-date", date);
}

function explanationUsageCard() {
  const card = node("details", "card explanation-usage");
  card.append(node("summary", "", "AI 설명 사용량"));
  card.append(node("p", "meta", "모델별 요청 · 재시도 · 토큰 · 응답 시간이에요."));
  const groups = journalState?.explanation_usage?.groups || [];
  if (!groups.length) { card.append(node("p", "empty", "기록된 API 호출 0건")); return card; }
  const wrap = node("div", "usage-table-wrap"), table = node("table", "usage-table");
  const head = node("tr", "");
  for (const label of ["공급자 / 모델", "요청 / 재시도", "성공 / 실패 / 결과 미확인", "입력 / 출력 토큰", "평균 응답 시간", "추정 비용 / 실제 비용 (USD)"]) head.append(node("th", "", label));
  const thead = node("thead", ""); thead.append(head); table.append(thead);
  const tbody = node("tbody", "");
  const covered = (value, known, total) => value === null ? "확인 불가" : uiFormat("{value1} ({value2}/{value3}건 확인)", {value1: value, value2: known, value3: total});
  for (const g of groups) {
    const row = node("tr", "");
    const cells = [`${g.provider} / ${g.model}`, `${g.requests} / ${g.retries}`, `${g.successes} / ${g.failures} / ${g.unresolved}`,
      `${covered(g.input_tokens, g.input_usage_known, g.requests)} / ${covered(g.output_tokens, g.output_usage_known, g.requests)}`,
      covered(g.latency_ms_mean === null ? null : `${Math.round(g.latency_ms_mean)}ms`, g.latency_known, g.requests),
      `${covered(g.estimated_cost_usd === null ? null : g.estimated_cost_usd.toFixed(6), g.estimated_cost_known, g.requests)} / ${covered(g.actual_cost_usd === null ? null : g.actual_cost_usd.toFixed(6), g.actual_cost_known, g.requests)}`];
    for (const cell of cells) row.append(node("td", "", cell));
    tbody.append(row);
  }
  table.append(tbody); wrap.append(table); card.append(wrap); return card;
}

function todayShortcut() {
  const card = node("section", "card");
  card.append(node("h2", "", "학습 기록 도구"), node("p", "meta", "목표 설정, 타이머, 백업과 복원은 오늘 화면에서 계속 사용할 수 있어요."));
  card.append(button("오늘 화면 열기", () => { currentView = "today"; render(); }, "button secondary"));
  return card;
}

function todayPlanCard() {
  const plan = journalState?.plan;
  const card = node("section", "card journal-plan");
  card.append(node("div", "card-head"));
  const head = card.firstChild;
  const title = node("h2", "", "오늘의 학습 계획");
  head.append(title, node("span", "tag", plan?.date || journalState?.date || "오늘"));
  if (!plan || !Array.isArray(plan.slots) || !plan.slots.length) {
    card.append(node("p", "empty", "기록된 학습 일지는 아래에서 계속 확인할 수 있어요."));
    return card;
  }
  const list = node("ol", "journal-plan-list");
  for (const slot of plan.slots) {
    const item = node("li", "journal-plan-item");
    item.dataset.problemKey = slot.problem_key || "";
    item.dataset.slotKind = slot.kind || "";
    const heading = node("div", "split");
    const name = slot.title || slot.problem_key || "학습 활동";
    const link = safeProblemUrl({ canonical_url: slot.url });
    if (link) {
      const anchor = node("a", "", name); anchor.href = link; anchor.target = "_blank"; anchor.rel = "noopener noreferrer";
      heading.append(anchor);
    } else heading.append(node("strong", "", name));
    heading.append(node("span", "tag", `${slot.platform || "플랫폼 미상"}${slot.difficulty ? ` · ${slot.difficulty}` : ""}`));
    if (slot.semantic_only) heading.append(node("span", "tag warning semantic-only", "의미 유사 후보 · 알고리즘 동등성 미검증"));
    item.append(heading);
    if (slot.concepts?.length) item.append(node("p", "meta", uiFormat("개념 · {value1}", {value1: slot.concepts.join(", ")})));
    if (slot.reason) {
      const rationale = document.createElement("details");
      rationale.className = "journal-plan-reason";
      const summary = node("summary", "meta", "추천 이유 보기");
      rationale.append(summary);
      if (slot.explanation?.results) {
        const comparison = node("div", "explanation-comparison");
        const statusLabels = {success:"생성 성공",failed:"생성 실패",not_configured:"설정 필요",not_generated:"생성 전",in_progress:"생성 중",unknown:"결과 확인 불가"};
        for (const result of slot.explanation.results) {
          const column = node("section", "explanation-provider");
          column.dataset.provider = result.provider;
          column.append(node("h4", "", result.provider === "gemini" ? "Gemini" : "NVIDIA NIM"));
          column.append(node("p", "meta", result.model || "모델 미설정"));
          column.append(node("span", "tag", statusLabels[result.status] || result.status));
          if (result.status === "success") {
            column.append(node("p", "reason", result.text));
            column.append(node("p", "meta", uiFormat("AI 작성 · 사실성 검증 전{value1}", {value1: result.cache_hit ? " · 저장된 결과" : ""})));
          } else column.append(node("p", "meta", result.error ? uiFormat("오류: {value1}{value2}", {value1: result.error.code, value2: result.error.http_status ? ` (${result.error.http_status})` : ""}) : "다른 모델의 설명을 선택해 주세요."));
          if (result.error?.provider_category && result.error.provider_category !== "unspecified") column.append(node("p", "meta", uiFormat("응답 분류: {value1}", {value1: result.error.provider_category})));
          if (result.error?.hint) column.append(node("p", "meta", result.error.hint));
          comparison.append(column);
        }
        rationale.append(comparison);
        if (slot.explanation.fallback) {
          rationale.append(node("p", "meta", "기본 설명"), node("p", "reason", slot.explanation.fallback.text));
        }
      } else rationale.append(node("p", "reason", slot.reason));
      const evidence = document.createElement("details");
      evidence.append(node("summary", "meta", "원래 추천 근거 보기"), node("p", "reason", slot.reason));
      if (slot.explanation?.evidence) evidence.append(node("pre", "explanation-evidence", JSON.stringify(slot.explanation.evidence, null, 2)));
      rationale.append(evidence);
      item.append(rationale);
    } else item.append(node("p", "reason", "제안 이유: 기록 전"));
    if (slot.estimated_minutes !== null && slot.estimated_minutes !== undefined) item.append(node("p", "meta", uiFormat("예상 {value1}분{value2}", {value1: slot.estimated_minutes, value2: slot.review_priority ? ` · ${slot.review_priority === "priority" ? "우선 복습" : "일반 복습"}` : ""})));
    const editor=editorProblem(slot);if(editor&&canOpenEditor())item.append(button('편집기에서 열기',()=>openEditor(editor)));
    list.append(item);
  }
  card.append(list);
  return card;
}


function focusCard() {
  const focus = journalState?.focus;
  const card = node("section", "card");
  card.append(node("h2", "", "이번 주 학습 초점"));
  if (!focus) card.append(node("p", "empty", "기록이 쌓이면 학습 초점이 여기에 보여요."));
  else {
    card.append(node("div", "split"));
    card.lastChild.append(node("strong", "", focus.pattern ? topicLabel(focus.pattern) : "학습 패턴 미확인"), node("span", "tag", progressionStatusLabel(focus.status)));
    card.append(node("p", "meta", progressionStageLabel(focus.stage)));
    if (focus.reason) {
      const rationale = document.createElement("details");
      rationale.className = "journal-plan-reason";
      rationale.append(node("summary", "meta", "초점 선정 이유 보기"), node("p", "reason", focus.reason));
      card.append(rationale);
    }
  }
  return card;
}

function reviewsCard() {
  const reviews = journalState?.reviews || {};
  const card = node("section", "card"); card.append(node("h2", "", "복습 목록"));
  for (const [key, label] of [["priority", "우선 복습"], ["normal", "일반 복습"]]) {
    const sectionNode = node("section", "review-group"); sectionNode.append(node("h3", "", label));
    const items = Array.isArray(reviews[key]) ? reviews[key] : [];
    if (!items.length) sectionNode.append(node("p", "empty", "예정된 문제 0건"));
    else {
      const list = node("ul", "problem-list");
      for (const review of items) {
        const row = node("li", "problem-row");
        row.append(node("strong", "", review.title || review.problem_key || "문제 정보 확인 전"));
        row.append(node("p", "meta", [review.platform, journalDifficulty(review.platform, review.difficulty), review.due_date, review.reason].filter(Boolean).join(" · ")));
        list.append(row);
      }
      sectionNode.append(list);
    }
    card.append(sectionNode);
  }
  return card;
}

function patternHistoryCard() {
  const card = node("section", "card journal-pattern-history");
  const details = document.createElement("details");
  details.className = "pattern-history-details";
  const summary = document.createElement("summary");
  const patterns = Array.isArray(journalState?.patterns) ? journalState.patterns : [];
  summary.append(node("strong", "", "개념 상태와 변경 기록"), node("span", "meta", uiFormat("{value1}개 개념", {value1: patterns.length})));
  details.append(summary);
  const content = node("div", "pattern-history-content");
  if (!patterns.length) content.append(node("p", "empty", "풀이를 기록하면 개념 상태가 여기에 보여요."));
  else {
    const list = node("ul", "event-list");
    for (const pattern of patterns) {
      const row = node("li", "event-row");
      row.append(node("div", "split")); row.firstChild.append(node("strong", "", pattern.pattern || "개념 미상"), node("span", "tag", progressionStatusLabel(pattern.status)));
      row.append(node("p", "meta", [progressionStageLabel(pattern.stage), pattern.changed_at, pattern.reason].filter(Boolean).join(" · ")));
      list.append(row);
    }
    content.append(list);
  }
  const changes = (journalState?.days || []).flatMap((day) => (day.entries || []).filter((entry) => entry.type === "mastery_change").map((entry) => ({ ...entry, date: day.date })));
  if (changes.length) {
    content.append(node("h3", "", "변경 내역"));
    const list = node("ul", "event-list");
    for (const entry of changes) list.append(node("li", "event-row", `${entry.date} · ${entry.pattern || entry.title || "개념 상태"} · ${progressionStatusLabel(entry.status)}${entry.reason ? ` · ${entry.reason}` : ""}`));
    content.append(list);
  }
  details.append(content);
  card.append(details);
  return card;
}

function weeklyCard() {
  // 이번 주: numbers as tiles, then breakdowns with readable names. Raw field names and notes stay out of the screen.
  const weekly = journalState?.weekly;
  const card = node("section", "card weekly-report"); card.append(node("h2", "", "이번 주"));
  if (!weekly || !Object.keys(weekly).length) { card.append(node("p", "empty", "이번 주 학습을 기록하면 여기에 보여요.")); return card; }
  const activity = weekly.activity || {}, review = weekly.review || {}, process = weekly.process || {}, onTime = review.on_time;
  const selfMinutes = process.self_reported_seconds_total !== undefined ? Math.round(process.self_reported_seconds_total / 60) : process.self_reported_minutes;
  const statusText = { insufficient_evidence: "기록이 더 필요해요", ok: "충분한 기록", sufficient: "충분한 기록" };
  const tiles = node("div", "weekly-tiles");
  const tile = (label, value, note) => { const t = node("div", "weekly-tile"); t.append(node("span", "weekly-tile-label", label), node("strong", "weekly-tile-value", value)); if (note) t.append(node("span", "meta", note)); tiles.append(t); };
  if (activity.total !== undefined) tile("풀이", uiFormat("{value1}회", { value1: activity.total }));
  if (process.planned_slots !== undefined) tile("계획 완료", `${process.done_slots ?? 0} / ${process.planned_slots}`);
  if (process.confirmed_timer_minutes !== undefined) tile("확인한 시간", uiFormat("{value1}분", { value1: process.confirmed_timer_minutes }), "타이머로 확인");
  if (selfMinutes !== undefined) tile("직접 적은 시간", uiFormat("{value1}분", { value1: selfMinutes }), "기록 파일의 시간 칸");
  if (onTime) tile("제때 한 복습", `${onTime.successes ?? 0} / ${onTime.n ?? 0}`, statusText[onTime.status] ?? null);
  if (review.lapse_rate !== undefined && review.lapse_rate !== null) tile("복습에서 막힘", `${Math.round(review.lapse_rate * 100)}%`, uiFormat("{value1}회 중", { value1: review.n ?? 0 }));
  card.append(tiles);
  const names = {
    by_platform: ["플랫폼별", { leetcode: "LeetCode", codeforces: "Codeforces", atcoder: "AtCoder", baekjoon: "백준" }],
    by_outcome: ["결과별", { independent: "혼자 해결", assisted: "도움 받아 해결", reported_completion: "해결로 기록", failed: "미해결" }],
    by_source: ["기록 방식", { manual: "직접 기록", markdown: "Markdown 기록", provider: "플랫폼 제출", app: "앱에서 기록" }],
    by_difficulty: ["난이도별", {}]
  };
  const groups = node("div", "weekly-groups");
  for (const [group, [title, labels]] of Object.entries(names)) {
    const rows = Object.entries(activity[group] || {}).sort((a, b) => b[1] - a[1]); if (!rows.length) continue;
    const total = rows.reduce((n, [, v]) => n + v, 0), box = node("div", "weekly-group"); box.append(node("h3", "", title));
    for (const [key, value] of rows) { const row = node("div", "weekly-bar"); const bar = node("i", ""); bar.style.setProperty("--share", String(value / total)); row.append(node("span", "", labels[key] ?? key.replace(/^(leetcode|codeforces|atcoder|baekjoon):/, "")), bar, node("strong", "", String(value))); box.append(row); }
    groups.append(box);
  }
  if (groups.children.length) card.append(groups);
  return card;
}

function upcomingCard() {
  const card = node("section", "card"); card.append(node("h2", "", "다가오는 학습"));
  const upcoming = Array.isArray(journalState?.upcoming) ? journalState.upcoming : [];
  if (!upcoming.length) card.append(node("p", "empty", "가까운 날짜의 예정 추천 0건"));
  else {
    const list = node("ul", "problem-list");
    for (const slot of upcoming) {
      const row = node("li", "problem-row");
      row.append(node("div", "split")); row.firstChild.append(node("strong", "", slot.title || slot.problem_key || "학습 활동"), node("span", "tag", slot.date || slot.platform || "예정"));
      row.append(node("p", "meta", [slot.platform, slot.difficulty, slot.reason].filter(Boolean).join(" · ")));
      if (slot.semantic_only) row.append(node("p", "meta semantic-only", "의미 유사 후보 · 알고리즘 동등성 미검증"));
      list.append(row);
    }
    card.append(list);
  }
  return card;
}

function renderJournalDay(day) {
  const card = node("section", "journal-day");
  const heading = node("div", "split"); heading.append(node("h3", "", formatJournalDate(day.date)), node("span", "tag", uiFormat("{value1}개 기록", {value1: day.entries.length})));
  card.append(heading);
  const list = node("ul", "event-list");
  for (const entry of day.entries) {
    const row = node("li", `event-row journal-entry ${entry.type || ""}`);
    const label = entry.status === "superseded" ? "수정" : entry.display_outcome === "O" || entry.display_outcome === "X" ? entry.display_outcome : entry.type === "recommendation" ? "계획" : entry.type === "mastery_change" ? "개념" : "기록";
    row.append(node("span", `journal-mark ${label === "O" ? "success" : label === "X" ? "failure" : entry.status === "superseded" ? "corrected" : ""}`, label));
    const content = node("div", "journal-entry-content");
    content.append(node("strong", "", entry.title || entry.problem_key || entry.pattern || "학습 기록"));
    const detail = [entry.platform, entry.difficulty, entry.pattern, entry.status ? progressionStatusLabel(entry.status) : null, entry.priority === "priority" || entry.review_priority === "priority" ? "우선 복습" : entry.priority === "normal" || entry.review_priority === "normal" ? "일반 복습" : null].filter(Boolean).join(" · ");
    if (detail) content.append(node("p", "meta", detail));
    if (entry.status === "superseded") content.append(node("p", "meta corrected-note", uiFormat("수정된 기록 · 현재 학습 근거에서 제외{value1}", {value1: entry.superseded_by ? uiFormat(" · 새 기록 {value1}", {value1: entry.superseded_by}) : ""})));
    if (entry.type === "attempt") {
      const timeBasis = ({ not_recorded: "시간 미기록", self_reported: "직접 입력한 시간", confirmed_intervals_same_day_not_attributed_to_attempt: "같은 날 확인된 타이머 (별도 기록)" })[entry.time_basis] || null;
      const attemptDetails = [entry.outcome ? outcomeLabel(entry.outcome) : null, ({practice:'연습',review:'알고 있는 문제 복습',transfer:'타 플랫폼 전이 검증'})[entry.activity_type] || null,
        entry.self_seconds != null ? uiFormat("직접 기록 {value1}s", {value1: entry.self_seconds}) : entry.self_minutes != null ? uiFormat("직접 기록 {value1}m", {value1: entry.self_minutes}) : null,
        Number.isFinite(Number(entry.confirmed_seconds)) && Number(entry.confirmed_seconds) > 0 ? uiFormat("확인 시간 {value1}", {value1: formatConfirmedMinutes(entry.confirmed_seconds)}) : null,
        timeBasis].filter(Boolean).join(" · ");
      if (attemptDetails) content.append(node("p", "meta", attemptDetails));
    }
    if (entry.reason) content.append(node("p", "reason", entry.reason));
    if (entry.semantic_only) content.append(node("p", "meta semantic-only", "의미 유사 후보 · 알고리즘 동등성 미검증"));
    if (entry.occurred_at) content.append(node("time", "meta", formatJournalTime(entry.occurred_at)));
    row.append(content); list.append(row);
  }
  card.append(list);
  return card;
}

function formatJournalDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return String(value || "날짜 미상");
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
}

function formatJournalTime(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(getLocale(), { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul" }).format(date) : "시각 미상";
}

function journalDifficulty(platform, value) {
  if (platform === "leetcode") return ({ 1: "Easy", 2: "Medium", 3: "Hard" })[value] || value;
  return value;
}

function progressionStageLabel(value) {
  return ({ practice: "새 문제 연습", review: "복습", step_down: "기초로 돌아가기", consolidate: "현재 수준 다지기", step_up: "다음 수준 도전", stretch: "상위 수준 탐색", transfer: "다른 플랫폼 전이", leetcode_easy: "Easy 기초", leetcode_medium: "Medium 적용", cross_platform_transfer: "다른 플랫폼 전이", retention_review: "간격 복습" })[value] || value || "단계 미확인";
}

function progressionStatusLabel(value) {
  return ({ available: "시작 가능", in_progress: "진행 중", blocked_prerequisite: "선행 조건 대기", retention_evidenced: "복습 근거 확인", remediation: "보완 필요", current: "현재 단계", complete: "완료", locked: "대기", superseded: "수정된 기록" })[value] || value || "상태 미확인";
}

function renderSettings(){
 // 학습 관리 › 학습 계획: same page-level tab row as 학습 분석, then this page's own sections as underline tabs.
 app.classList.add('plan-view');app.append(managementTabs(planPage==='catalog'?'catalog':'settings',view=>navigate(view)));
 if(planPage==='catalog'){void renderCatalog();return;}
 // One page: goals on the left; time-record check and backup on the right. 주간 보고 lives in 학습 분석.
 const layout=node('div','plan-layout'),side=node('div','plan-side'),main=node('div','plan-main');side.append(timerCard(),dataCard());
 main.append(preferencesCard(),...(journalState?.review_load?[reviewSettingsCard()]:[]),...(embedded?[timeLimitsCard()]:[]));layout.append(main,side);app.append(layout);
}
// 학습 카탈로그: what the problem catalog holds — totals, concepts × platform (shaded counts) and native difficulty bands per platform.
async function renderCatalog(){
 const page=node('div','catalog-page');app.append(page);
 let info;try{info=await request('/local/catalog-info');}catch{page.append(node('p','empty','카탈로그 정보는 데스크톱 앱에서 볼 수 있어요.'));return;}
 if(!page.isConnected)return;
 if(!info?.available){page.append(node('p','empty','사용 중인 카탈로그 0개 · 풀이 기록은 그대로 쓸 수 있어요.'));return;}
 const names={codeforces:'Codeforces',atcoder:'AtCoder',leetcode:'LeetCode',baekjoon:'백준'},num=n=>Number(n).toLocaleString(getLocale());
 const platforms=Object.entries(info.by_platform??{}).sort((a,b)=>b[1]-a[1]).map(([k])=>k);
 const stats=node('dl','catalog-strip'),stat=(label,value,note,platform)=>{const c=node('div','catalog-strip-cell');if(platform)c.dataset.platform=platform;c.append(node('dt','',label),node('dd','catalog-strip-value',value));if(note)c.append(node('dd','meta',note));stats.append(c);};
 stat('문제',num(info.problems),'전체');for(const p of platforms)stat(names[p]??p,num(info.by_platform[p]),info.sources?.[p]==='solvedac_cache'?uiText('solved.ac에서 받은 문제'):uiFormat('{value1}%',{value1:Math.round(info.by_platform[p]/info.problems*100)}),p);
 stat('개념',num(info.concepts),'분류 기준');stat('버전',info.version,info.built_at?String(info.built_at).slice(0,10)+' 생성':null);
 page.append(stats,node('p','meta catalog-holds-line','담긴 정보 · 제목 · 링크 · 플랫폼 고유 난이도 · 태그 · 개념 분류 — 문제 본문은 링크로 각 플랫폼에서 봐요'));
 const body=node('div','catalog-body'),concepts=node('section','catalog-concept-table');concepts.append(node('h2','',uiFormat('개념별 문제 수 · {value1}개',{value1:(info.concept_list??[]).length})));
 const table=document.createElement('table'),head=document.createElement('tr');for(const[i,h]of ['개념','전체',...platforms.map(p=>names[p]??p)].entries()){const th=node('th','',h);th.scope='col';if(i>=2)th.dataset.platform=platforms[i-2];head.append(th);}const thead=document.createElement('thead');thead.append(head);table.append(thead);
 const tbody=document.createElement('tbody'),list=info.concept_list??[],max=Math.max(1,...list.map(c=>c.problems)),pmax={};for(const p of platforms)pmax[p]=Math.max(1,...list.map(c=>c.by_platform?.[p]??0));
 for(const c of list){const tr=document.createElement('tr'),name=node('th','',topicLabel(c.id));name.scope='row';name.title=c.id;const total=node('td','catalog-total');const bar=node('i','');bar.style.setProperty('--share',String(c.problems/max));total.append(bar,node('span','',num(c.problems)));tr.append(name,total);
  for(const p of platforms){const v=c.by_platform?.[p]??0,td=node('td','catalog-cell',v?num(v):'0');td.dataset.platform=p;td.style.setProperty('--heat',String(v/pmax[p]));if(!v)td.classList.add('zero');tr.append(td);}tbody.append(tr);}
 table.append(tbody);concepts.append(table);
 const diff=node('section','catalog-difficulty');diff.append(node('h2','','플랫폼별 난이도 분포'));
 const order=k=>k==='미기록'?1e9:({Easy:1,Medium:2,Hard:3,Bronze:1,Silver:2,Gold:3,Platinum:4,Diamond:5,Ruby:6})[k]??(k==='2400+'?2400:parseInt(k,10));
 for(const p of platforms){const bands=Object.entries(info.by_difficulty?.[p]??{}).sort((a,b)=>order(a[0])-order(b[0]));if(!bands.length)continue;const box=node('div','catalog-diff-platform');box.dataset.platform=p;box.append(node('h3','',`${names[p]??p} · ${({codeforces:'레이팅',atcoder:'난이도 추정치',leetcode:'공식 난이도',baekjoon:'solved.ac 티어'})[p]??'난이도'}`));const top=Math.max(...bands.map(b=>b[1]));
  for(const[k,v]of bands){const row=node('div','catalog-diff-row'),bar=node('i','');bar.style.setProperty('--share',String(v/top));row.append(node('span','',k),bar,node('strong','',num(v)));box.append(row);}diff.append(box);}
 body.append(concepts,diff);page.append(body);
}
function renderCodeEntry(){app.append(pageHeader('코드 워크스페이스','저장소 연결 · 편집 · 실행'));app.append(node('p','empty','코드 도구는 데스크톱 앱에서 사용할 수 있습니다. 풀이 기록은 VS Code 저장소에서 작성하고 동기화하세요.'));}

function renderToday() {
  app.append(...section("오늘의 학습", "제안된 활동과 직접 남긴 기록을 확인해요."));
  const mission = state?.mission;
  const activities = Array.isArray(mission?.activities) ? mission.activities : [];
  const missionCard = node("section", "card");
  const missionHeading = node("h2", "", "오늘의 제안");
  missionHeading.id = "mission-title";
  missionCard.setAttribute("aria-labelledby", "mission-title");
  const missionHead = node("div", "card-head");
  missionHead.append(missionHeading);
  if (mission?.snapshot_status === "preview") missionHead.append(node("span", "tag warning", "미리보기 · 변경될 수 있음"));
  else if (mission?.snapshot_status === "frozen") missionHead.append(node("span", "tag", "오늘 확정"));
  missionCard.append(missionHead);
  if (activities.length) {
    const list = node("ul", "problem-list");
    for (const activity of activities) {
      const row = node("li", "problem-row");
      const top = node("div", "card-head");
      top.append(node("h3", "", ""));
      if (activity.problem_key) top.firstChild.append(problemLink(activity.problem_key));
      else {
        const title=node("span", "", activity.title || "연습할 대회 선택");
        if (activity.url && safeExternalUrl(activity.url)) {
          const link=node("a", "", title.textContent); link.href=activity.url;link.target="_blank";link.rel="noopener noreferrer";top.firstChild.append(link);
        } else top.firstChild.append(title);
      }
      top.append(node("span", "tag", ({practice:"연습",review:"복습",transfer:"응용",contest:"대회",virtual:"모의 대회",upsolve:"대회 복기"})[activity.type] || "학습"));
      row.append(top);
      const problem = problemMap().get(activity.problem_key);
      const detail = problem ? [problem?.platform || (activity.problem_key || "").split(":")[0], problem?.native_difficulty, accessLabel(problem?.access_state)].filter(Boolean).join(" · ") : "";
      if (detail) row.append(node("p", "meta", detail));
      if (problem?.review?.status) row.append(node("p", "meta", problem.review.status === "approved" ? "문제 정보 검토 완료" : "문제 정보 검토 중"));
      if (activity.estimated_minutes !== null && activity.estimated_minutes !== undefined && Number.isFinite(Number(activity.estimated_minutes))) row.append(node("p", "meta", uiFormat("예상 {value1}분", {value1: Number(activity.estimated_minutes)})));
      row.append(node("p", "reason", activity.reason || "제안 이유: 기록 전"));
      const timer = node("div", "actions");
      if(activity.problem_key) timer.append(button("이 문제 시간 기록 시작", () => startTimer(activity.problem_key), "button secondary"));
      else timer.append(button("대회 일정과 참여 기록 열기",()=>{currentView="contests";render();},"button secondary"));
      row.append(timer);
      list.append(row);
    }
    missionCard.append(list);
  } else {
    missionCard.append(node("p", "empty", mission ? "오늘 제안된 활동 0건" : "VS Code 풀이 기록을 동기화하면 오늘의 학습 제안이 준비돼요."));
  }
  app.append(missionCard);
  app.append(deliveryCard());
  app.append(timerCard());
  app.append(preferencesCard());
  void renderContestSchedule(app,request,error=>showNotice(error.message,true));
  app.append(dataCard());
}

function deliveryCard() {
  const card = node("section", "card");
  card.append(node("h2", "", "알림 전달 상태"), node("p", "meta", "Slack에 등록된 학습 알림 상태예요. 휴대전화 수신은 Slack 앱에서 확인해 주세요."));
  if (state?.delivery_reconciliation_required) card.append(node("p", "empty", "복원된 기록의 Slack 전달 상태를 확인하는 중이에요. 확인이 끝날 때까지 자동 전달이 멈춰 있어요."));
  const deliveries = Array.isArray(state?.delivery) ? state.delivery : [];
  if (!deliveries.length) card.append(node("p", "empty", state?.capabilities?.delivery_enabled ? "확인할 Slack 전달 기록 0건" : "Slack 학습 알림을 연결하면 여기서 쓸 수 있어요."));
  else {
    const list = node("ul", "event-list");
    for (const delivery of deliveries.slice(0, 5)) {
      const item = node("li", "event-row");
      const detail = delivery.last_error_code ? " · 전달 상태를 추가로 확인해야 해요" : "";
      item.append(node("strong", "", deliveryLabel(delivery.state)), node("p", "meta", `${delivery.local_date || "날짜 미상"}${delivery.retry_at ? uiFormat(" · 재시도 {value1}", {value1: delivery.retry_at}) : ""}${detail}`));
      list.append(item);
    }
    card.append(list);
  }
  return card;
}

function timerCard() {
  const card = node("section", "card");
  card.append(node("h2", "", "시간 기록 확인"), node("p", "meta", "끝난 기록의 시작·종료를 확인하면 확인한 시간에 들어가요."));
  const timers = state?.timers?.intervals || [];
  if (!timers.length) card.append(node("p", "plan-empty", "확인할 기록 0개"));
  for (const timer of timers) {
    const block = node("div", "timer-block");
    const status = ({ open: "진행 중 · 다시 열림", unconfirmed: "종료됨 · 시간 확인 필요", stopped: "종료됨 · 시간 확인 필요", confirmed: "확인 완료" })[timer.status] || "상태 확인 필요";
    block.append(node("p", "", problemTitle(timer.problem_key)), node("p", "meta", `${status} · ${timer.started_at || "시작 시간 미기록"}`));
    if (timer.status === "open") block.append(button("중단 기록", () => stopTimer(timer.interval_id), "button secondary"));
    if (["unconfirmed", "stopped"].includes(timer.status)) block.append(confirmTimerForm(timer));
    card.append(block);
  }
  return card;
}

function confirmTimerForm(timer) {
  const form = document.createElement("form");
  form.className = "timer-confirm form-grid";
  const start = input(`timer-start-${timer.interval_id}`, "datetime-local", toLocalInput(timer.started_at));
  const end = input(`timer-end-${timer.interval_id}`, "datetime-local", "");
  start.required = true;
  end.required = true;
  start.step = "0.001";
  end.step = "0.001";
  form.append(field("실제로 공부를 시작한 시각", start), field("실제로 공부를 마친 시각", end));
  const action = node("div", "actions full");
  const submit = node("button", "button secondary", "이 구간을 확인");
  submit.type = "submit";
  action.append(submit);
  form.append(action);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const started = new Date(`${start.value}+09:00`);
    const ended = new Date(end.value);
    const recordedStart = Date.parse(timer.started_at || "");
    const recordedStop = Date.parse(timer.stopped_at || "");
    if (!Number.isFinite(started.getTime()) || !Number.isFinite(ended.getTime()) || ended <= started || !Number.isFinite(recordedStart) || started.getTime() < recordedStart || (Number.isFinite(recordedStop) && ended.getTime() > recordedStop)) return showNotice("확인 구간은 기록된 시작과 종료 사이여야 하고, 종료 시각은 시작보다 뒤여야 해요.", true);
    await queueEvent("timer_confirmed", { interval_id: timer.interval_id, started_at: started.toISOString(), ended_at: ended.toISOString() });
  });
  return form;
}

export function toLocalInput(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 23);
}

async function startTimer(problemKey) {
  if (!problemKey) return showNotice("문제를 선택한 뒤 시작해 주세요.", true);
  await queueEvent("timer_started", { interval_id: crypto.randomUUID(), problem_key: problemKey });
}

async function stopTimer(intervalId) { await queueEvent("timer_stopped", { interval_id: intervalId }); }

async function queueEvent(kind, payload) {
  if (!state?.learner_id) return showNotice("학습자 정보 확인이 실패해 저장을 멈췄어요.", true);
  const event = makeEvent({ kind, learnerId: state.learner_id, payload });
  pendingWrites.push(event);
  savePending();
  await retryPending(event.event_id);
}

async function retryPending(eventId) {
  const event = pendingWrites.find((item) => item.event_id === eventId);
  if (!event) return;
  try {
    await request("/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(event) });
    pendingWrites = pendingWrites.filter((item) => item.event_id !== eventId);
    savePending();
    const refreshed = await refresh();
    showNotice(refreshed ? "기록을 저장했어요." : "기록은 저장했어요. 연결을 확인한 뒤 화면을 새로 고쳐 주세요.", !refreshed);
  } catch (error) {
    showNotice(uiFormat("기록 저장이 실패했어요. 같은 기록 ID로 다시 시도할 수 있어요. ({value1})", {value1: error.message}), true);
    render();
  }
}

function renderPending() {
  if (!pendingWrites.length && !pendingJournalWrites.length && !pendingParticipation) return;
  const region = node("section", "pending");
  region.setAttribute("aria-label", uiText("전송 대기 중인 기록"));
  const count = pendingWrites.length + pendingJournalWrites.length + Number(Boolean(pendingParticipation));
  region.append(node("p", "", uiFormat("전송 대기 기록 {value1}개가 있어요. 다시 시도하면 같은 기록 ID를 사용해요.", {value1: count})));
  const list = node("ul", "");
  for (const event of pendingWrites) list.append(node("li", "", `${event.kind} · ${event.payload.problem_key || event.payload.interval_id || "시간 기록"}`));
  for (const event of pendingJournalWrites) list.append(node("li", "", uiFormat("풀이 일지 · {value1}", {value1: event.problem_key})));
  if (pendingParticipation) list.append(node("li", "", uiFormat("대회 참여 · {value1}", {value1: pendingParticipation.contest_id})));
  region.append(list, button("대기 중인 기록 다시 보내기", retryAll, "button secondary"));
  app.append(region);
}

async function retryAll() {
  for (const event of [...pendingWrites]) {
    await retryPending(event.event_id);
    if (pendingWrites.some((item) => item.event_id === event.event_id)) break;
  }
  for (const event of [...pendingJournalWrites]) {
    await retryJournalAttempt(event.event_id);
    if (pendingJournalWrites.some((item) => item.event_id === event.event_id)) break;
  }
  if (pendingParticipation) await retryParticipation(pendingParticipation.entry_id);
}

async function retryJournalAttempt(eventId) {
  const attempt = pendingJournalWrites.find((item) => item.event_id === eventId);
  if (!attempt) return;
  try {
    const { learner_id, ...body } = attempt;
    await request("/journal/attempt", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    pendingJournalWrites = pendingJournalWrites.filter((item) => item.event_id !== eventId);
    savePendingJournal();
    const refreshed = await refresh();
    showNotice(refreshed ? "풀이 기록을 저장했어요." : "기록은 저장했어요. 연결을 확인한 뒤 화면을 새로 고쳐 주세요.", !refreshed);
    return true;
  } catch (error) {
    showNotice(uiFormat("풀이 기록 저장이 실패했어요. 같은 기록 ID로 다시 시도할 수 있어요. ({value1})", {value1: error.message}), true);
    render();
    return false;
  }
}

async function retryParticipation(entryId) {
  const entry = pendingParticipation;
  if (!entry || entry.entry_id !== entryId) return;
  try {
    await request("/participation", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(entry) });
    pendingParticipation = null;
    savePendingParticipation();
    const refreshed = await refresh();
    if(refreshed) document.querySelector("dialog[open]")?.close();
    showNotice(refreshed ? "대회 참여 기록을 저장했어요." : "기록은 저장했어요. 연결을 확인한 뒤 화면을 새로 고쳐 주세요.", !refreshed);
  } catch (error) {
    showNotice(uiFormat("대회 참여 기록 저장이 실패했어요. 같은 기록 ID로 다시 시도할 수 있어요. ({value1})", {value1: error.message}), true);
    render();
  }
}

let drawSummary=null;
function preferencesCard() {
  // 학습 목표: minutes inline, 월–일 row, then the focus-problem search; one save button at the end.
  const card = node("section", "card plan-goals");
  card.append(node("h2", "", "학습 목표"));
  const preferences = state?.preferences || {};
  const form = document.createElement("form");
  const grid = node("div", "plan-goal-fields");
  const minutes = input("weekday-minutes", "text", planInput.goals?.minutes ?? preferences.weekday_minutes ?? 60);
  // Typed only (no spinner arrows); validated on save.
  minutes.inputMode = "numeric"; minutes.pattern = "[0-9]*"; minutes.maxLength = 3; minutes.required = true; minutes.classList.add("minutes-input");
  const minutesRow=node("label","plan-minutes");minutesRow.append(node("span","plan-field-label","평일 목표 시간"),minutes,node("span","plan-minutes-unit","분"),node("span","meta","1–480분"));minutes.addEventListener("input",()=>{remember();drawSummary?.();});
  const rhythm=planInput.goals?.rhythm ?? preferences.weekly_rhythm ?? ["practice","review","practice","review","practice","virtual","upsolve"];
  const rhythmOptions=[["practice","새 문제 연습"],["review","복습"],["virtual","모의 대회"],["upsolve","대회 복기"]];
  // Weekly rhythm as a connected dot plot: four plan rows × seven days; one dot per day, joined across the week.
  // Click a cell (or use ↑/↓ on a day) to move that day's dot; the line shows the week's alternation at a glance.
  const week=node("fieldset","weekly-rhythm");week.append(node("legend","plan-field-label","요일별 학습"));
  const current=[...rhythm],remember=()=>{planInput.goals={minutes:minutes.value,rhythm:[...current]};},dayNames=["월","화","수","목","금","토","일"],chart=node("div","rhythm-chart"),hidden=node("div","");hidden.hidden=true;
  // Beside the chart: how the week adds up (days per plan type, weekday minutes in total).
  const summary=node("div","rhythm-summary");drawSummary=()=>{summary.replaceChildren(node("p","rhythm-summary-title","이번 주 구성"));for(const[type,label]of rhythmOptions){const n=current.filter(v=>v===type).length,row=node("div",`rhythm-summary-row plan-${type}`);const bar=node("i","");bar.style.setProperty("--share",String(n/7));row.append(node("span","",label),bar,node("strong","",uiFormat("{value1}일",{value1:n})));summary.append(row);}const m=Number(minutes.value);summary.append(node("p","meta rhythm-summary-total",Number.isInteger(m)&&m>0?uiFormat("평일 5일 × {value1}분 = 주 {value2}분",{value1:m,value2:m*5}):"평일 목표 시간을 숫자로 적어 주세요"));};
  const fields=current.map((value,index)=>{const f=document.createElement("input");f.type="hidden";f.id="rhythm-"+index;f.value=value;hidden.append(f);return f;});
  const draw=(focusDay=null)=>{
    chart.replaceChildren();chart.append(node("span","rhythm-corner"));
    dayNames.forEach((d,i)=>{const h=node("span",`rhythm-day${i===5?" sat":i===6?" sun":""}`,d);h.style.gridColumn=String(i+2);chart.append(h);});
    rhythmOptions.forEach(([type,label],r)=>{const l=node("span",`rhythm-type plan-${type}`,label);l.style.gridRow=String(r+2);chart.append(l);});
    const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("class","rhythm-line");svg.setAttribute("viewBox","0 0 100 100");svg.setAttribute("preserveAspectRatio","none");svg.setAttribute("aria-hidden","true");
    for(let r=0;r<rhythmOptions.length;r++){const g=document.createElementNS(ns,"line");const y=String((r+.5)/rhythmOptions.length*100);g.setAttribute("x1","0");g.setAttribute("x2","100");g.setAttribute("y1",y);g.setAttribute("y2",y);g.setAttribute("class","rhythm-guide");svg.append(g);}
    const line=document.createElementNS(ns,"polyline");line.setAttribute("points",current.map((v,i)=>`${(i+.5)/7*100},${(Math.max(0,rhythmOptions.findIndex(o=>o[0]===v))+.5)/rhythmOptions.length*100}`).join(" "));line.setAttribute("class","rhythm-path");svg.append(line);chart.append(svg);
    dayNames.forEach((d,i)=>rhythmOptions.forEach(([type,label],r)=>{const on=current[i]===type,b=node("button",`rhythm-cell plan-${type}${on?" on":""}`);b.type="button";b.style.gridColumn=String(i+2);b.style.gridRow=String(r+2);b.setAttribute("role","radio");b.setAttribute("aria-checked",String(on));b.setAttribute("aria-label",`${uiText(d)} · ${uiText(label)}`);b.tabIndex=on?0:-1;b.append(node("span","rhythm-dot"));
      const pick=t=>{current[i]=t;fields[i].value=t;remember();draw(i);drawSummary();};b.addEventListener("click",()=>pick(type));
      b.addEventListener("keydown",e=>{const k=e.key;if(k==="ArrowUp"||k==="ArrowDown"){e.preventDefault();pick(rhythmOptions[(r+(k==="ArrowDown"?1:rhythmOptions.length-1))%rhythmOptions.length][0]);}else if(k==="ArrowLeft"||k==="ArrowRight"){e.preventDefault();chart.querySelector(`.rhythm-cell.on[data-day="${(i+(k==="ArrowRight"?1:6))%7}"]`)?.focus();}});b.dataset.day=String(i);chart.append(b);}));
    if(focusDay!==null)chart.querySelector(`.rhythm-cell.on[data-day="${focusDay}"]`)?.focus();
  };
  draw();drawSummary();const rhythmRow=node("div","rhythm-row");rhythmRow.append(chart,summary);week.append(rhythmRow,hidden,node("p","meta weekly-rhythm-note","점을 눌러 요일마다 하나씩 고르세요 · 모의 대회 = 지난 대회를 제한 시간 안에 풀기 · 대회 복기 = 대회 뒤 못 푼 문제 풀기"));
  grid.append(minutesRow,week);form.append(grid);
  const action = node("div", "actions");
  const submit = node("button", "button", "목표 저장"); submit.type = "submit"; action.append(submit);
  form.append(action);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const value = Number(minutes.value);
    if (!Number.isInteger(value) || value < 1 || value > 480) return showNotice("평일 목표는 1분에서 480분 사이로 설정해 주세요.", true);
    // Only what this form shows: the server keeps the rest, so an older value of another setting never comes back.
    const weeklyRhythm=Array.from({length:7},(_,index)=>$("#rhythm-"+index,form).value);
    try {
      await request("/preferences", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ weekday_minutes: value,weekly_rhythm:weeklyRhythm }) });
      planInput.goals=null;saves++;
      if (await refresh()) showNotice("학습 목표를 저장했어요.");
    } catch (error) { showNotice(uiFormat("목표 저장이 실패했어요. {value1}", {value1: error.message}), true); }
  });
  card.append(form);
  return card;
}

/** 복습 (R49): how many reviews a day, when they come back and which first. Saving asks the engine for today's plan again and
 *  says so only when the answer carries the saved settings. Only this card is drawn again, from `planInput`. */
function reviewSettingsCard(){
 const load=journalState.review_load,saved=load.settings,now=planInput.review??saved,automatic=load.automatic;
 const card=node('section','card review-card'),head=node('div','review-card-head'),form=document.createElement('form');
 head.append(node('h2','','복습'),infoTip(document,['AI나 검색의 도움으로 풀었거나 못 푼 문제는 복습으로 다시 나와요.','1단계는 같은 문제를 혼자 다시 풀기, 2단계는 비슷한 문제를 혼자 풀기예요.',
   '여기서 바꾸면 앞으로 나올 복습에 적용되고, 이미 끝난 복습은 그대로예요.'].map(uiText),uiText('복습이란')));
 const select=(id,label,options,value)=>{
   const s=document.createElement('select');s.id='review-'+id;
   for(const[v,text]of options){const o=document.createElement('option');o.value=String(v);o.textContent=text;s.append(o);}
   s.value=String(value);const row=node('div','review-card-row'),l=node('label','plan-field-label',label);l.htmlFor=s.id;row.append(l,s);form.append(row);return s;
 };
 const days=(list,value)=>[...new Set([...list,value])].sort((a,b)=>a-b).map(n=>[n,n===1?uiText('다음 날'):uiFormat('{value1}일 뒤',{value1:n})]);
 const perDay=select('per-day','하루 복습 수',[['auto',uiFormat('자동 ({value1}개)',{value1:automatic})],[0,uiText('쉬기')],
   ...Array.from({length:10},(_,i)=>[i+1,uiFormat('하루 {value1}개',{value1:i+1})])],now.per_day??'auto');
 const same=select('same-after','같은 문제 다시 풀기',days([1,2,3,5,7,14],now.same_after),now.same_after);
 const similar=select('similar-after','비슷한 문제 풀기',days([3,5,7,14,21,30],now.similar_after),now.similar_after);
 const order=select('order','먼저 나올 복습',[['recent',uiText('최근에 푼 문제')],['waiting',uiText('오래 기다린 문제')]],now.order);
 const chosen=()=>({per_day:perDay.value==='auto'?null:Number(perDay.value),same_after:Number(same.value),similar_after:Number(similar.value),order:order.value});
 const equal=(a,b)=>Object.keys(b).every(k=>a[k]===b[k]);
 // How the pile fits the chosen number: the open reviews are the bar, one day's share is filled.
 const pace=node('div','review-card-pace'),bar=node('i','review-card-bar'),words=node('p','meta');pace.append(bar,words);
 const save=node('button','button','저장하고 엔진에 반영'),result=node('span','meta review-card-result'),actions=node('div','actions');
 save.type='submit';result.setAttribute('role','status');actions.append(save,result);form.append(pace,actions);
 const draw=()=>{
   const n=chosen().per_day??automatic,open=load.open;
   bar.hidden=!open;bar.style.setProperty('--share',String(open?Math.min(1,n/open):0));
   words.textContent=!open?uiText('도움을 받았거나 못 푼 문제를 기록하면 여기에 쌓여요.')
     :n===0?uiFormat('복습할 문제 {value1}개 · 쉬는 동안 그대로 남아 있어요',{value1:open})
     :uiFormat('복습할 문제 {value1}개 · 하루 {value2}개면 {value3}일',{value1:open,value2:n,value3:Math.ceil(open/n)});
   const saving=Boolean(planInput.saving);for(const control of form.elements)control.disabled=saving;
   save.disabled=saving||equal(chosen(),saved);if(saving)save.setAttribute('aria-busy','true');else save.removeAttribute('aria-busy');
   save.textContent=uiText(saving?'엔진에 반영하는 중…':'저장하고 엔진에 반영');
   result.textContent=planInput.applied==null?'':uiFormat('엔진에 반영되었습니다 · 오늘 복습 {value1}개',{value1:planInput.applied});
 };
 form.addEventListener('change',()=>{planInput.review=chosen();planInput.applied=null;draw();});draw();
 form.addEventListener('submit',async event=>{
   event.preventDefault();if(planInput.saving)return;
   const review=chosen();Object.assign(planInput,{review,saving:true,applied:null});draw();
   const again=()=>document.querySelector('.review-card')?.replaceWith(reviewSettingsCard()); // the card on screen may be a later one
   try{
     await request('/preferences',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({review})});saves++;
     const [nextState,nextJournal]=await Promise.all([request('/state'),request('/journal')]);state=nextState;journalState=nextJournal;
     if(!nextJournal.review_load||!equal(nextJournal.review_load.settings,review))throw Error(uiText('엔진이 새 설정으로 계획을 만들지 못했어요.'));
     Object.assign(planInput,{review:null,saving:false,applied:nextJournal.review_load.today});again();
     showNotice(uiFormat('엔진에 반영되었습니다 · 오늘 복습 {value1}개',{value1:planInput.applied}));
     if(embedded)window.parent.postMessage({type:'algorithm-plan-changed'},window.location.origin);
   }catch(error){
     planInput.saving=false;again();showNotice(uiFormat('복습 설정을 반영하지 못했어요. {value1}',{value1:error.message}),true);
   }
 });
 card.append(head,form);return card;
}

/** 제한 시간 (R53): minutes per solved.ac tier after which the timer of the workspace asks whether to go on. Saved on its own;
 *  no plan is made again. A running timer follows at once. */
function timeLimitsCard(){
 const tiers=TIER_NAMES.map(name=>name.toLowerCase()),stored=state.preferences.time_limits??{};
 const saved=Object.fromEntries(tiers.map(t=>[t,stored[t]??null])),now=planInput.limits??saved;
 const card=node('section','card limit-card'),head=node('div','review-card-head'),form=document.createElement('form');
 head.append(node('h2','','제한 시간'),infoTip(document,['백준 문제를 풀다가 정한 시간이 되면 타이머가 한 번 물어요: 계속 풀기 또는 못 풀었어요.',
   state.preferences.learner_profile?.purpose==='contest'?'자동은 푼 사람 10명 중 8명이 끝낼 시간에 물어요.'
     :'자동은 회사 시험의 한 문제 시간인 40분에, 그리고 푼 사람 10명 중 8명이 끝낼 시간에 물어요.',
   '풀고 있는 문제에도 바로 적용돼요.'].map(uiText),uiText('제한 시간이란')));
 const fields=tiers.map((tier,i)=>{
   const s=document.createElement('select'),value=now[tier];s.id='limit-'+tier;
   const minutes=[...new Set([10,15,20,25,30,40,50,60,70,80,90,100,120,150,180,...(value?[value]:[])])].sort((a,b)=>a-b);
   for(const[v,text]of [['auto',uiText('자동')],...minutes.map(n=>[n,uiFormat('{value1}분',{value1:n})]),[0,uiText('묻지 않기')]]){
     const o=document.createElement('option');o.value=String(v);o.textContent=text;s.append(o);
   }
   s.value=String(value??'auto');const row=node('div','review-card-row'),l=node('label','plan-field-label');l.htmlFor=s.id;
   l.append(tierBadge(i*5+1,TIER_NAMES[i]+' V–I'));row.append(l,s);form.append(row);return s;
 });
 const chosen=()=>Object.fromEntries(fields.map((s,i)=>[tiers[i],s.value==='auto'?null:Number(s.value)]));
 const save=node('button','button','제한 시간 저장'),result=node('span','meta review-card-result'),actions=node('div','actions');
 save.type='submit';result.setAttribute('role','status');actions.append(save,result);form.append(actions);
 const draw=()=>{
   const saving=Boolean(planInput.savingLimits),next=chosen();for(const control of form.elements)control.disabled=saving;
   save.disabled=saving||tiers.every(t=>next[t]===saved[t]);
   if(saving)save.setAttribute('aria-busy','true');else save.removeAttribute('aria-busy');
   save.textContent=uiText(saving?'저장하는 중…':'제한 시간 저장');result.textContent=planInput.limitsSaved?uiText('제한 시간을 저장했어요.'):'';
 };
 form.addEventListener('change',()=>{planInput.limits=chosen();planInput.limitsSaved=false;draw();});draw();
 form.addEventListener('submit',async event=>{
   event.preventDefault();if(planInput.savingLimits)return;
   const time_limits=chosen();Object.assign(planInput,{limits:time_limits,savingLimits:true,limitsSaved:false});draw();
   const again=()=>document.querySelector('.limit-card')?.replaceWith(timeLimitsCard()); // the card on screen may be a later one
   try{
     const next=await request('/preferences',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({time_limits})});saves++;
     state.preferences={...state.preferences,time_limits:next.time_limits};
     Object.assign(planInput,{limits:null,savingLimits:false,limitsSaved:true});again();
     window.parent.postMessage({type:'algorithm-time-limits-changed'},window.location.origin);
   }catch(error){
     planInput.savingLimits=false;again();showNotice(uiFormat('제한 시간을 저장하지 못했어요. {value1}',{value1:error.message}),true);
   }
 });
 card.append(head,form);return card;
}

function dataCard() {
  // Two columns: 백업 (download) | 복원 (pick a file, then restore).
  const card = node("section", "card backup-card"), backup = node("div", "backup-row"), restore = node("div", "backup-row");
  card.append(node("h2", "", "백업 · 복원"), node("p", "meta", "풀이 기록 · 목표 · 직접 추가한 대회 · 참여 기록이 JSON 파일 하나에 담겨요. 복원은 기록이 비어 있을 때 할 수 있어요."));
  if (state?.delivery_reconciliation_required) restore.append(node("p", "empty", "Slack 전달 내역을 확인하면 자동 전달이 다시 시작돼요."));
  const actions = node("div", "actions");
  actions.append(button("백업 파일 내려받기", exportData, "button secondary"));
  const form = document.createElement("form");
  const file = input("import-file", "file"); file.accept = "application/json,.json"; file.required = true;
  form.append(field("복원할 백업 파일", file, true));
  const submit = node("button", "button secondary", "이 파일로 복원"); submit.type = "submit";
  form.append(node("div", "actions")); form.lastChild.append(submit);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const selected = file.files?.[0];
    if (!selected) return showNotice("먼저 백업 파일을 선택해 주세요.", true);
    try {
      const content = JSON.parse(await selected.text());
      await request("/backup/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(content) });
      if (await refresh()) showNotice("전체 학습 기록을 복원했어요. Slack 전달 내역을 확인할 때까지 자동 전달은 멈춰 있어요.");
    } catch (error) { showNotice(uiFormat("전체 백업 복원이 실패했어요. 기록이 비어 있는 계정인지 확인해 주세요. {value1}", {value1: error.message}), true); }
  });
  backup.append(actions); restore.append(form); card.append(backup, restore);
  return card;
}

async function exportData() {
  try {
    const document = await request('/backup/export');
    const blob = new Blob([JSON.stringify(document,null,2)+'\n'],{type:'application/json'});
    const url = URL.createObjectURL(blob);
    const anchor = node("a", "", "");
    anchor.href = url;
    anchor.download = `adaptive-learning-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    showNotice("전체 학습 기록 백업 파일을 내려받았어요.");
  } catch (error) { showNotice(uiFormat("백업 내려받기가 실패했어요. {value1}", {value1: error.message}), true); }
}

function renderProgress() {
  app.append(...section("학습 기록", "기록된 근거와 확인 전인 부분을 함께 보여드려요."));
  const progress = state?.progress || {};
  const confirmedSeconds = Number(state?.timers?.confirmed_seconds ?? 0);
  const timerIntervals = state?.timers?.intervals || [];
  const confirmedCount = timerIntervals.filter((item) => item.status === "confirmed").length;
  const events = Array.isArray(state?.events) ? state.events : [];
  const currentEvents = activeEvents(events);
  const attempts = currentEvents.filter((event) => event.kind === "attempt");
  const statCard = node("section", "card");
  statCard.append(node("h2", "", "기록된 활동"));
  const stats = node("div", "stat-grid");
  stats.append(stat("확인한 학습 시간", confirmedCount ? formatConfirmedMinutes(confirmedSeconds) : "기록 0건"), stat("풀이 결과 기록", uiFormat("{value1}개", {value1: attempts.length})));
  statCard.append(stats);
  const unconfirmed = timerIntervals.filter((item) => item.status !== "confirmed").length;
  if (unconfirmed) statCard.append(node("p", "meta", uiFormat("학습 시간 합계는 확인된 기록 기준이에요 (확인 전 {value1}개 별도).", {value1: unconfirmed})));
  app.append(statCard);

  const timerCardProgress = node("section", "card");
  timerCardProgress.append(node("h2", "", "시간 기록 상태"));
  if (!timerIntervals.length) timerCardProgress.append(node("p", "empty", "실제 학습 시간을 기록하려면 시작과 종료를 직접 눌러 주세요."));
  else {
    const list = node("ul", "event-list");
    for (const interval of timerIntervals) {
      const item = node("li", "event-row");
      const label = interval.status === "confirmed" ? uiFormat("확인 완료 · {value1}", {value1: formatConfirmedMinutes(interval.confirmed_seconds)}) : interval.status === "open" ? "진행 중 · 아직 시간 미포함" : "종료됨 · 시간 확인 전, 합계 미포함";
      item.append(node("strong", "", problemTitle(interval.problem_key)), node("p", "meta", uiFormat("{value1} · 시작 {value2}", {value1: label, value2: interval.started_at || "시각 미기록"})));
      list.append(item);
    }
    timerCardProgress.append(list);
  }
  app.append(timerCardProgress);

  const concepts = progress.concepts || {};
  const conceptCard = node("section", "card");
  conceptCard.append(node("h2", "", "개념 근거"));
  const conceptNames = Object.keys(concepts);
  if (!conceptNames.length) conceptCard.append(node("p", "empty", "개념 근거는 풀이를 기록하면 쌓여요."));
  else {
    const list = node("ul", "problem-list");
    for (const name of conceptNames.sort()) {
      const item = node("li", "problem-row");
      item.append(node("div", "split"));
      item.firstChild.append(node("strong", "", name), node("span", "tag", evidenceLabel(concepts[name]?.state)));
      const evidence = concepts[name]?.evidence;
      if (evidence) item.append(node("p", "meta", Array.isArray(evidence) ? uiFormat("근거 {value1}개", {value1: evidence.length}) : String(evidence)));
      list.append(item);
    }
    conceptCard.append(list);
  }
  app.append(conceptCard);

  const problemStates = progress.problems || {};
  const problemCard = node("section", "card");
  problemCard.append(node("h2", "", "문제별 기록"));
  const problemKeys = Object.keys(problemStates);
  if (!problemKeys.length) problemCard.append(node("p", "empty", "문제별 결과를 기록하면 여기에 보여요."));
  else {
    const list = node("ul", "problem-list");
    for (const key of problemKeys.sort()) {
      const item = node("li", "problem-row");
      const head = node("div", "split"); head.append(problemLink(key), node("span", "tag", evidenceLabel(problemStates[key]?.state)));
      item.append(head);
      list.append(item);
    }
    problemCard.append(list);
  }
  app.append(problemCard);

  const problemProgress = progress.problems || {};
  const dueItems = Object.entries(problemProgress).filter(([, detail]) => typeof detail?.due_date === "string" && detail.due_date).map(([problem_key, detail]) => ({ problem_key, due_date: detail.due_date }));
  const dueCard = node("section", "card");
  dueCard.append(node("h2", "", "복습 예정"));
  if (!dueItems.length) dueCard.append(node("p", "empty", "확인 가능한 복습 예정일 0건"));
  else {
    const list = node("ul", "problem-list");
    for (const review of dueItems) {
      const item = node("li", "problem-row");
      item.append(problemLink(review.problem_key), node("p", "meta", uiFormat("복습 예정일 · {value1}", {value1: review.due_date})));
      list.append(item);
    }
    dueCard.append(list);
  }
  app.append(dueCard);

  const eventCard = node("section", "card");
  eventCard.append(node("h2", "", "최근 기록"));
  const recent = [...events].sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at))).slice(0, 20);
  if (!recent.length) eventCard.append(node("p", "empty", "학습을 기록하면 여기에 보여요."));
  else {
    const list = node("ul", "event-list");
    for (const event of recent) {
      const item = node("li", "event-row");
      const payload = event.payload || {};
      const subject = payload.problem_key ? problemTitle(payload.problem_key) : payload.interval_id || "시간 기록";
      const outcome = event.kind === "attempt" ? ` · ${payload.outcome ? outcomeLabel(payload.outcome) : "결과 미기록"}` : "";
      const source = event.source === "platform_import" ? "플랫폼에서 가져온 완료 표시" : "직접 기록";
      const correction = events.some((candidate) => candidate.supersedes === event.event_id);
      item.append(node("strong", "", subject), node("p", "meta", `${kindLabel(event.kind)}${outcome} · ${source}${correction ? " · 수정된 기록" : ""} · ${event.occurred_at || "시각 미기록"}`));
      list.append(item);
    }
    eventCard.append(list);
  }
  app.append(eventCard, dataCard());
}

function stat(label, value) {
  const item = node("div", "stat");
  item.append(node("strong", "", value), node("span", "", label));
  return item;
}

function outcomeLabel(value) { return ({ independent: "해결", assisted: "해결", failed: "미해결", reported_completion: "해결" })[value] || value; }
function kindLabel(value) { return ({ attempt: "풀이", timer_started: "시간 시작", timer_stopped: "시간 종료", timer_confirmed: "시간 확인" })[value] || value || "학습 기록"; }

function renderContests() {
  app.append(...section("대회 일정", "대회 정보의 출처와 최신 상태를 확인하고 직접 일정을 추가할 수 있어요."));
  const contests = Array.isArray(state?.contests) ? state.contests : [];
  const card = node("section", "card");
  card.append(node("h2", "", "확인된 일정"));
  const sources = Array.isArray(state?.contest_sources) ? state.contest_sources : [];
  if (sources.length) {
    const sourceList = node("ul", "event-list");
    for (const source of sources) {
      const statusLabel = source.status === "fresh" ? "최근 확인" : source.status === "stale" ? "이전 정보 사용 중" : "정보 가져오기 실패";
      const sourceItem = node("li", "event-row");
      sourceItem.append(node("strong", "", source.platform || source.name || "대회 정보 제공처"), node("p", "meta", `${statusLabel}${source.fetched_at ? uiFormat(" · 마지막 확인 {value1}", {value1: source.fetched_at}) : ""}`));
      sourceList.append(sourceItem);
    }
    card.append(sourceList);
  }
  if (!contests.length) card.append(node("p", "empty", "필요한 대회 일정은 직접 추가해 주세요."));
  else {
    const list = node("ul", "contest-list");
    for (const contest of contests) {
      const item = node("li", "contest-row");
      const heading = node("div", "split"); heading.append(node("strong", "", contest.title || "이름 미정 대회"), node("span", `tag${contest.stale ? " warning" : ""}`, contest.stale ? "정보가 오래됨" : contest.source === "manual" ? "직접 입력" : "제공처 정보"));
      item.append(heading);
      item.append(node("p", "meta", `${contest.platform || "플랫폼 미상"} · ${contest.start_at || "시각 미기록"} · ${contestDuration(contest.duration_minutes)}`));
      if (contest.source && contest.source !== "manual") item.append(node("p", "meta", uiFormat("출처 {value1}{value2}", {value1: contest.source, value2: contest.fetched_at ? uiFormat(" · 확인 {value1}", {value1: contest.fetched_at}) : ""})));
      if (contest.url && safeExternalUrl(contest.url)) {
        const link = node("a", "", "대회 페이지 열기"); link.href = contest.url; link.target = "_blank"; link.rel = "noopener noreferrer"; item.append(link);
      }
      if (contest.source === "manual" && contest.suitable !== undefined) item.append(node("p", "meta", contest.suitable ? "직접 학습 목표에 맞는 일정으로 표시했어요" : "학습 목표와 거리가 먼 일정으로 표시했어요"));
      else if (contest.suitable === false) item.append(node("p", "meta", "학습 목표 적합성은 확인 전이에요."));
      list.append(item);
    }
    card.append(list);
  }
  app.append(card, providerSyncCard(), manualContestForm(), participationCard());
  const history = participationHistory();
  if (history) app.append(history);
}

function providerSyncCard() {
  const card = node("section", "card");
  card.append(node("h2", "", "대회 일정과 풀이 기록 가져오기"), node("p", "meta", "Codeforces와 AtCoder의 공개 일정을 새로 확인하거나, 공개 핸들로 제출 기록을 가져와요."));
  if (providerSummary) card.append(node("p", "empty", providerSummary));
  const enabled = state?.capabilities?.providers_enabled === true;
  if (!enabled) card.append(node("p", "empty", "일정은 직접 추가하고 풀이 결과는 직접 기록할 수 있어요."));
  for (const [platform, label] of [["codeforces", "Codeforces"], ["atcoder", "AtCoder"]]) {
    const group = node("div", "timer-block");
    group.append(node("h3", "", label));
    const actions = node("div", "actions");
    const calendar = button(uiFormat("{value1} 일정 새로 확인", {value1: label}), () => syncProvider(platform), "button secondary");
    calendar.disabled = !enabled;
    actions.append(calendar);
    group.append(actions);
    const form = document.createElement("form");
    form.className = "form-grid";
    const handle = input(`provider-handle-${platform}`); handle.autocomplete = "off"; handle.maxLength = 64;
    form.append(field("공개 계정 이름", handle, true));
    const submit = node("button", "button secondary", "완료 기록 가져오기"); submit.type = "submit"; submit.disabled = !enabled;
    const submitWrap = node("div", "actions full"); submitWrap.append(submit); form.append(submitWrap);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const publicHandle = handle.value.trim();
      if (!publicHandle) return showNotice("공개 계정 이름을 입력해 주세요.", true);
      await syncProvider(platform, publicHandle);
    });
    group.append(form);
    card.append(group);
  }
  return card;
}

async function syncProvider(platform, handle) {
  if (state?.capabilities?.providers_enabled !== true) return showNotice("직접 입력해 주세요.", true);
  try {
    const result = await request("/providers/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ platform, ...(handle ? { handle } : {}) }) });
    const parts = [handle ? uiFormat("완료 기록 {value1}개를 가져왔어요.", {value1: Number(result.imported) || 0}) : "대회 일정을 확인했어요."];
    if (result.truncated) parts.push("이번 확인 범위 밖의 이전 기록이 있을 수 있어요.");
    if (result.historical_gap) parts.push("이전 기록 일부는 가져오기가 실패한 구간이 있어요.");
    if (result.status === "stale") parts.push("이전 확인 정보를 보여드려요.");
    if (result.status === "unavailable") parts.push("제공처 연결이 끊겼어요. 직접 입력을 이용해 주세요.");
    providerSummary = parts.join(" ");
    const refreshed = await refresh();
    if (refreshed) showNotice(providerSummary, result.status === "unavailable");
  } catch (error) { showNotice(uiFormat("가져오기에 실패했어요. 직접 기록할 수 있어요. {value1}", {value1: error.message}), true); }
}

function participationCard() {
  const card = node("section", "card");
  card.append(node("h2", "", "대회 참여 기록"), node("p", "meta", "실제 참여한 날짜와 결과를 직접 기록해요. 진행 시간은 본인이 확인한 경우에만 입력해요."));
  const form = document.createElement("form");
  const grid = node("div", "form-grid");
  const contests = Array.isArray(state?.contests) ? state.contests : [];
  const contest = select("participation-contest", [["", "직접 입력 또는 선택"] , ...contests.map((item) => [item.id, item.title || item.id]).filter(([id]) => id)]);
  const manualId = input("participation-contest-id"); manualId.maxLength = 200; manualId.placeholder = uiText("예: abc300");
  grid.append(field("대회 일정", contest, true), field("직접 입력한 대회 ID", manualId, true));
  grid.append(field("참여 방식", select("participation-mode", [["live", "실시간 참여"], ["virtual", "모의 대회 (지난 대회를 시간 재고)"], ["upsolve", "대회 복기 (끝난 뒤 못 푼 문제)"]])));
  grid.append(field("참여 결과", select("participation-outcome", [["completed", "완료"], ["partial", "일부 진행"], ["abandoned", "중단"], ["unknown", "확인 전"]])));
  const occurred = input("participation-occurred", "datetime-local"); occurred.required = true;
  grid.append(field("참여 날짜와 시각 (Asia/Seoul)", occurred));
  const minutes = input("participation-minutes", "number"); minutes.min = "0"; minutes.step = "1"; minutes.placeholder = uiText("모르면 비워 두기");
  grid.append(field("직접 확인한 진행 시간 (분, 선택)", minutes));
  form.append(grid);
  const actions = node("div", "actions"); const submit = node("button", "button", "참여 기록 저장"); submit.type = "submit"; actions.append(submit); form.append(actions);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (pendingParticipation) return showNotice("전송 대기 중인 대회 기록을 먼저 다시 보내 주세요.", true);
    const contestId = (contest.value || manualId.value).trim();
    const occurredAt = new Date(`${occurred.value}+09:00`);
    const confirmedMinutes = minutes.value === "" ? null : Number(minutes.value);
    if (!contestId) return showNotice("대회를 선택하거나 대회 ID를 입력해 주세요.", true);
    if (!Number.isFinite(occurredAt.getTime()) || occurredAt > new Date()) return showNotice("실제 참여 날짜와 시각을 확인해 주세요.", true);
    if (confirmedMinutes !== null && (!Number.isFinite(confirmedMinutes) || confirmedMinutes < 0)) return showNotice("확인한 진행 시간을 분 단위로 입력해 주세요.", true);
    pendingParticipation = makeParticipation({ learnerId: state.learner_id, contestId, mode: $("#participation-mode", form).value, occurredAt: occurredAt.toISOString(), outcome: $("#participation-outcome", form).value, confirmedMinutes });
    savePendingParticipation();
    await retryParticipation(pendingParticipation.entry_id);
  });
  card.append(form);
  return card;
}

function participationHistory() {
  const entries = Array.isArray(state?.participation) ? state.participation : [];
  const card = node("section", "card");
  card.append(node("h2", "", "참여 기록 내역"));
  if (!entries.length) { card.append(node("p", "empty", "대회 참여를 기록하면 여기에 보여요.")); return card; }
  const superseded = new Set(entries.map((entry) => entry.supersedes).filter(Boolean));
  const list = node("ul", "event-list");
  for (const entry of [...entries].sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at)))) {
    const item = node("li", "event-row");
    const contest = (state?.contests || []).find((candidate) => candidate.id === entry.contest_id);
    const labels = { live: "실시간", virtual: "모의 대회", upsolve: "대회 복기" };
    const outcomes = { completed: "완료", partial: "일부 진행", abandoned: "중단", unknown: "결과 미확인" };
    const detail = `${labels[entry.mode] || entry.mode} · ${outcomes[entry.outcome] || entry.outcome} · ${entry.confirmed_minutes === null ? "진행 시간 미기록" : uiFormat("확인 {value1}분", {value1: entry.confirmed_minutes})} · ${entry.occurred_at || "날짜 미상"}`;
    item.append(node("strong", "", contest?.title || entry.contest_id), node("p", "meta", `${detail}${superseded.has(entry.entry_id) ? " · 수정된 기록" : ""}`));
    list.append(item);
  }
  card.append(list);
  return card;
}

function safeExternalUrl(value) {
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
}

function manualContestForm() {
  const card = node("section", "card");
  card.append(node("h2", "", "대회 직접 추가"), node("p", "meta", "일정은 직접 입력할 수도 있어요."));
  const form = document.createElement("form");
  const grid = node("div", "form-grid");
  const title = input("contest-title"); title.required = true;
  const platform = select("contest-platform", [["atcoder", "AtCoder"], ["codeforces", "Codeforces"], ["leetcode", "LeetCode"], ["other", "기타"]]);
  const url = input("contest-url", "url"); url.required = true; url.placeholder = "https://...";
  const start = input("contest-start", "datetime-local"); start.required = true;
  const duration = input("contest-duration", "number"); duration.required = true; duration.min = "1";
  grid.append(field("대회 이름", title), field("플랫폼", platform), field("대회 페이지 (HTTPS)", url, true), field("시작 시각 (Asia/Seoul)", start), field("진행 시간 (분)", duration));
  const suitableWrap = node("div", "field");
  const suitableLabel = node("label", "check-line"); const suitable = input("contest-suitable", "checkbox");
  suitableLabel.append(suitable, document.createTextNode("내 학습 목표에 맞는 일정이에요"));
  suitableWrap.append(node("span", "", "학습 적합성 (직접 판단)"), suitableLabel);
  grid.append(suitableWrap);
  form.append(grid);
  const actions = node("div", "actions"); const submit = node("button", "button", "대회 저장"); submit.type = "submit"; actions.append(submit); form.append(actions);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const parsedUrl = safeExternalUrl(url.value);
    const minutes = Number(duration.value);
    if (!parsedUrl || !Number.isInteger(minutes) || minutes <= 0) return showNotice("HTTPS 대회 페이지와 올바른 진행 시간을 입력해 주세요.", true);
    const startDate = new Date(`${start.value}+09:00`);
    if (!Number.isFinite(startDate.getTime())) return showNotice("대회 시작 시각을 확인해 주세요.", true);
    try {
      await request("/contests/manual", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: crypto.randomUUID(), title: title.value.trim(), platform: platform.value, url: url.value.trim(), start_at: startDate.toISOString(), duration_minutes: minutes, suitable: suitable.checked }) });
      if (await refresh()) { document.querySelector("dialog[open]")?.close(); showNotice("대회 일정을 저장했어요."); }
    } catch (error) { showNotice(uiFormat("대회 일정 저장이 실패했어요. {value1}", {value1: error.message}), true); }
  });
  card.append(form);
  return card;
}

const canOpenEditor=()=>window.parent!==window||Boolean(globalThis.algorithmDesktop?.openProblem);
function openEditor(problem){if(globalThis.algorithmDesktop?.openProblem)return globalThis.algorithmDesktop.openProblem(problem);window.parent.postMessage({type:'algorithm-open-problem',problem},window.location.origin);}
const workspace = createWorkspace({root:app,getState:()=>state,getJournal:()=>journalState,adapters:{
  problemTitle,explanationUsageCard,providerSyncCard,manualContestForm,participationCard,participationHistory,canOpenEditor,openEditor,request,navigate,
  tools:()=>navigate("settings"),
  // today's plan again (after new Baekjoon picks); the dashboard redraws only if the plan changed, keeping its scroll
  async reloadJournal(){
    let next;try{next=await request("/journal");}catch{return;}
    const keys=j=>JSON.stringify((j?.plan?.slots??[]).map(s=>s.problem_key));if(keys(next)===keys(journalState)){journalState=next;return;}
    journalState=next;if(currentView!=='dashboard')return;
    const top=document.scrollingElement.scrollTop;render();requestAnimationFrame(()=>document.scrollingElement.scrollTo(0,top));
  },
  weeklyReport:()=>{const wrap=node('div','weekly-panel'),side=node('div','weekly-side');side.append(focusCard(),patternHistoryCard());wrap.append(weeklyCard(),side);if(state?.capabilities?.delivery_enabled)wrap.append(deliveryCard());wrap.append(button('전체 학습 일지 ›',()=>{currentView='journal';render();},'text-button weekly-journal-link'));return [wrap];},
  contestSchedule:(target,compact)=>renderContestSchedule(target,request,error=>showNotice(error.message,true),compact),
  async syncContests(){
    try{await request('/contests/sync',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({})});await refresh();showNotice('대회 일정 확인을 마쳤어요. 플랫폼별 출처 상태와 마지막 성공 시각을 확인해 주세요.');}
    catch(error){showNotice(error.message,true);}
  },
  async saveAttempt(payload){
    if(!pendingJournalWrites.some(item=>item.event_id===payload.event_id))pendingJournalWrites.push({...payload,learner_id:state.learner_id});savePendingJournal();
    return await retryJournalAttempt(payload.event_id);
  },
}});
refresh();
window.addEventListener('offline',()=>showNotice("오프라인이에요. 저장 대기 기록은 재시도 목록에서 확인해 주세요.",true));
window.addEventListener('online',()=>showNotice("연결이 복구됐어요. 전송 대기 기록을 확인해 주세요."));

// Local-only evidence polling; no refresh while the learner is entering an outcome.
let localRevision=null, localPollBusy=false, localSyncWarning=null;
async function pollLocalEvidence(){
  if(localPollBusy || document.hidden || !["dashboard","journal","calendar","explorer","analytics","contests"].includes(currentView) || app.getAttribute("aria-busy")==="true" || document.querySelector(".journal-attempt-details[open],dialog[open]") || document.activeElement?.matches("input,select,textarea"))return;
  localPollBusy=true;
  try{
    const result=await request("/local/sync");
    const warning=syncNotice(result.status);
    if(warning!==localSyncWarning){const previous=localSyncWarning;localSyncWarning=warning;if(warning)showNotice(warning,true);else if(previous)showNotice('풀이 저장소의 확인 항목이 해소됐어요.');}
    if(result.revision===localRevision)return;
    const filters=[...document.querySelectorAll('.journal-filters input,.journal-filters select')].map(el=>[el.id,el.value]);
    const filterOpen=document.querySelector('.journal-filter-details')?.open;
    if(await refresh()){
      localRevision=result.revision;
      for(const [id,value] of filters){const el=document.getElementById(id);if(el)el.value=value;}
      const detail=document.querySelector('.journal-filter-details');if(detail)detail.open=Boolean(filterOpen);
      document.querySelector('.journal-filters form')?.dispatchEvent(new Event('change'));
      if(warning)showNotice(warning,true);
    }
  }catch{/* Hosted Worker and offline mode have no local sync endpoint. Keep current view. */}
  finally{localPollBusy=false;}
}
if(globalThis.location?.hostname==='127.0.0.1'){
  // Commits made outside the app show up when the window is used again, or within 15 seconds.
  setInterval(pollLocalEvidence,15000);
  window.addEventListener('focus',()=>pollLocalEvidence());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollLocalEvidence();});
}

window.addEventListener("aldy:locale",()=>{const active=document.activeElement;if(active?.matches("input,textarea,select,[contenteditable=true]")){active.addEventListener("blur",()=>{if(state)render();},{once:true});return;}if(state)render();});
