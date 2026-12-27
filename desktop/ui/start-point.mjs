// Roadmap X5: solved.ac sign-in with the user's own key, past Baekjoon solves as the start point, and the optional
// placement test. The engine keeps everything locally (hosted/local-start-point.mjs); the problem opens in the in-app
// Baekjoon pane, and the answer buttons sit in that pane so the problem stays visible while answering.
import { uiFormat, uiText } from '../../hosted/public/locale.mjs';
import { fetchMonth, monthDay } from '../../hosted/public/boj-month.mjs';

const LEVEL_FAMILIES = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Ruby'];
export function levelLabel(level) {
  if (!Number.isInteger(level) || level < 1 || level > 30) return '';
  return LEVEL_FAMILIES[Math.floor((level - 1) / 5)] + ' ' + ['V', 'IV', 'III', 'II', 'I'][(level - 1) % 5];
}
const SOURCE_TEXT = { placement: '배치 테스트', past_solves: '과거 기록 상위 25%' };

/** Text lines for the settings summary (pure, for tests). */
export function startPointSummary(view) {
  const lines = [], past = view?.past_solves, pl = view?.placement, start = view?.start_level;
  if (past) lines.push(uiFormat('과거 기록 {n}문제 · 중앙값 {median} · 최고 {max}', { n: past.n, median: levelLabel(past.median) || '–', max: levelLabel(past.max) || '–' }));
  if (pl && !pl.finished_at) lines.push(uiFormat('배치 테스트 진행 중 {n}/{max}', { n: pl.items.length, max: pl.state.max_items }));
  if (start) lines.push(uiFormat('지금 시작 레벨 {level} ({source})', { level: levelLabel(start.level), source: uiText(SOURCE_TEXT[start.source] ?? start.source) }));
  if (!lines.length) lines.push(uiText('아직 시작점이 없어요. 설문의 solved.ac 티어로 시작합니다.'));
  return lines;
}

/** solved.ac can be asked now: with the user's own key, or signed in through ALDY. */
const canFetch = view => view?.account?.ready ?? view?.account?.configured;
/** From this many new Baekjoon records on, the level moves with the records and the test is not offered (hosted/mastery/boj-lane-v4.mjs). */
const RECORDS_DECIDE = 3;
/** Offer the placement test at start: key saved, not taken or skipped before, and too few new records to set the level. */
export function shouldOfferPlacement(view, lane) {
  return Boolean(canFetch(view) && !view.placement && !view.placement_skipped_at && lane && lane.solves < RECORDS_DECIDE);
}

/** Offer the month of Baekjoon problems once: key saved, none fetched yet, not put off, and no placement test running. */
export function shouldOfferMonth(view, lane) {
  const testing = view?.placement && !view.placement.finished_at;
  return Boolean(canFetch(view) && lane?.month && !lane.month.fetched && !lane.month.skipped_at && !testing);
}

/** What ALDY's sign-in has left, in words (pure, for tests); null with the user's own key or before the first answer. */
export function usageText(usage, costs, now = Date.now()) {
  if (!usage) return null;
  if (usage.blocked && (usage.blocked_until === null || usage.blocked_until > now)) {
    return usage.blocked_until === null ? uiText('계정이 잠겼어요. contact@hun-bot.dev로 문의해 주세요.')
      : uiFormat('계정이 잠겼어요. {time}에 풀려요.', { time: new Date(usage.blocked_until).toLocaleString(globalThis.document?.documentElement.lang || 'ko', { dateStyle: 'medium', timeStyle: 'short' }) });
  }
  const refresh = timesLeft(usage.remaining, costs.refresh);
  return refresh ? uiFormat('백준 추천을 약 {n}번 더 새로 받을 수 있어요. 매일 0시(한국 시간)에 다시 늘어나요.', { n: refresh })
    : uiText('0시(한국 시간)가 지나면 백준 추천을 다시 새로 받을 수 있어요.');
}
/** The bar above the table, like a usage meter: how much of the budget is used, in percent, and what is left (pure, for tests).
 *  ALDY's sign-in: the relay's last answer. Own key: solved.ac's last answer, refilled since at its rate; full before the first. */
export function usageMeter(account, now = Date.now()) {
  const l = account?.limits; if (!l) return null;
  if (account.mode === 'own_key') {
    const r = account.own_usage, max = r?.limit ?? l.own.max;
    const left = r ? Math.min(max, r.remaining + Math.max(0, Math.floor((now - r.at) / 1000)) * l.own.per_second) : max;
    return { max, left, used: Math.round((max - left) / max * 100), refresh: timesLeft(left, l.costs.refresh),
      note: uiFormat('solved.ac 한도 · 1초에 {n}씩 다시 차요', { n: l.own.per_second }), known: Boolean(r) };
  }
  const u = account.usage; if (!u || (u.blocked && (u.blocked_until === null || u.blocked_until > now))) return null;
  const max = l.user.max, left = Math.min(max, u.remaining);
  return { max, left, used: Math.round((max - left) / max * 100), refresh: timesLeft(left, l.costs.refresh),
    note: uiFormat('ALDY 한도 · 매일 0시(한국 시간)에 {n}씩 채워져요', { n: l.user.daily }), known: true };
}
const ownKeyNotes = ({ own }) => [
  uiText('숫자는 한 기능만 쓸 때예요. 무엇을 쓰든 같은 양에서 빠져요.'),
  uiFormat('solved.ac이 이 앱 키에 정한 한도예요. 다 쓰면 1초에 {n}씩 다시 차서 {minutes}분이면 가득 차요.', { n: own.per_second, minutes: Math.ceil(own.max / own.per_second / 60) }),
];
const timesLeft = (units, cost) => Math.floor(Math.max(0, units) / cost);
/** How often each button still works, so nobody has to count solved.ac units (pure, for tests). Before sign-in: a new account.
 *  The month is fetched once in four weeks (R57): once at most, or the day it opens again (`monthNext`). */
export function usageTable({ user, costs }, usage, monthNext = null) {
  const left = usage ? Math.min(user.max, usage.remaining ?? usage.left) : user.max;
  return [['백준 추천 새로 받기', costs.refresh, true], ['문제 탐색에서 백준 더 받기', costs.search_page], ['한 달치 백준 문제 받기', costs.month, false, 1],
    ['배치 테스트', costs.placement], ['과거 기록 가져오기', costs.past_solves]].map(([label, cost, about, most = Infinity]) => {
    const n = Math.min(most, timesLeft(left, cost)), days = Math.ceil((cost - left) / user.daily);
    const later = user.daily ? uiFormat('{days}일 뒤 가능', { days }) : uiText('잠시 뒤 가능');
    if (most === 1 && monthNext) return { label: uiText(label), cost: uiFormat('{n}', { n: cost }), times: uiFormat('{day}부터', { day: monthDay(monthNext) }) };
    return { label: uiText(label), cost: uiFormat(about ? '최대 {n}' : '{n}', { n: cost }), times: n ? uiFormat(about ? '약 {n}번' : '{n}번', { n }) : later };
  });
}
/** The rules under the table, from the numbers the relay enforces (hosted/core/relay-limits.mjs). */
export function usageNotes({ block }) {
  const [first, second] = block.days;
  return [
    uiText('숫자는 한 기능만 쓸 때예요. 무엇을 쓰든 같은 양에서 빠져요.'),
    uiText('다 쓰면 앱이 요청을 멈추고, 0시(한국 시간)에 다시 채워져요.'),
    uiFormat('프로그램 등으로 다 쓴 뒤에도 하루 {refusals}번 요청하면 {first}일, 두 번째는 {second}일 동안 잠겨요. 세 번째부터는 문의해야 풀려요.', { refusals: block.refusals, first, second }),
  ];
}

/** What leaving a running placement test costs, in words: how far it got, whether the result will be used, its error. */
export function placementLeftText(pl) {
  const n = pl.items.length, st = pl.state ?? {}, sd = st.estimate?.sd, min = st.min_items ?? 5;
  return { progress: uiFormat('{n}/{max}문제까지 답했어요.', { n, max: st.max_items ?? 8 }),
    accuracy: (n < min ? uiFormat('{min}문제 전에 멈추면 결과를 시작 레벨로 쓰지 않아요.', { min }) : uiText('여기서 끝내면 결과는 쓰지만, 끝까지 풀 때보다 오차가 커요.'))
      + (Number.isFinite(sd) ? ' ' + uiFormat('지금 추정 오차 ±{sd}레벨', { sd: sd.toFixed(1) }) : '') };
}

export function installStartPoint({ $, request, action, notify, problemPane, openExternal, refresh = () => {}, signedIn = () => {}, onAccount = () => {} }) {
  let view = null, monthNext = null; // the day the month of Baekjoon problems can be fetched again
  const render = () => {
    const a = view?.account ?? {}; onAccount(a);
    const pl = view?.placement, running = Boolean(pl && !pl.finished_at && pl.current);
    // Two ways to ask solved.ac. The chosen one is shown with its own limit; the other keeps what it has.
    const relay = Boolean(a.relay), own = a.mode === 'own_key', wantsKey = !relay || own || a.way === 'own', waiting = wantsKey && !own && relay;
    $('solvedac-way').hidden = !relay; $('solvedac-own-key').hidden = !wantsKey;
    for (const input of document.querySelectorAll('[name=solvedac-way]')) input.checked = input.value === (wantsKey ? 'own' : 'aldy');
    // The key form alone while a key is still missing: what is below belongs to the other way.
    $('solvedac-relay').hidden = waiting;
    // A usage bar for the way in use; a locked account gets its sentence instead.
    const meter = (own || a.signedIn) ? usageMeter(a) : null, blockedText = !own && a.usage?.blocked ? usageText(a.usage, a.limits?.costs) : null;
    $('solvedac-usage-text').hidden = !blockedText; $('solvedac-usage-text').textContent = blockedText ?? '';
    $('solvedac-meter').hidden = !meter;
    if (meter) {
      $('solvedac-meter-used').textContent = uiFormat('{n}% 사용', { n: meter.used });
      $('solvedac-meter-fill').style.width = meter.used + '%'; $('solvedac-meter').dataset.level = meter.used >= 80 ? 'high' : 'normal';
      $('solvedac-meter-track').setAttribute('aria-valuenow', String(meter.used));
      $('solvedac-meter-left').textContent = uiFormat('{left} / {max} 남음 · 추천 약 {n}번', { left: meter.left, max: meter.max, n: meter.refresh });
      $('solvedac-meter-note').textContent = meter.note;
    }
    $('solvedac-usage-details').hidden = !meter;
    if (meter) {
      const cell = (tag, text) => { const el = document.createElement(tag); el.textContent = text; return el; };
      const limits = own ? { ...a.limits, user: { max: meter.max, daily: 0 } } : a.limits;
      $('solvedac-usage-rows').replaceChildren(...usageTable(limits, { remaining: meter.left }, monthNext).map(r => {
        const tr = document.createElement('tr'); tr.append(cell('th', r.label), cell('td', r.cost), cell('td', r.times)); return tr; }));
      $('solvedac-usage-rules').replaceChildren(...(own ? ownKeyNotes(a.limits) : usageNotes(a.limits)).map(text => cell('p', text)));
    }
    $('solvedac-account-status').textContent = !a.configured ? uiText('키를 저장하면 solved.ac로 로그인할 수 있어요.')
      : a.signedIn ? uiFormat('{handle} 계정으로 로그인됨', { handle: a.handle ?? '' })
        : a.sign_in?.status === 'waiting' ? uiText('브라우저에서 solved.ac 로그인을 마쳐 주세요.')
          : a.sign_in?.status === 'error' ? uiText('로그인하지 못했어요. 리디렉션 URI와 키를 확인해 주세요.') : own ? uiText('백준 추천은 키만으로 받아요. 로그인은 과거 기록을 가져올 때 필요해요.') : uiText('로그인하면 백준 추천과 문제 받기를 사용할 수 있어요.');
    $('solvedac-signin').hidden = Boolean(a.signedIn); $('solvedac-signin').disabled = !a.configured; $('solvedac-signout').hidden = !a.signedIn;
    $('start-point-import').disabled = !a.signedIn;
    $('placement-start').disabled = !canFetch(view); $('placement-start').hidden = running;
    const startLabel = $('placement-start').querySelector('span');
    startLabel.dataset.uiPhrase = pl?.finished_at ? '배치 테스트 다시 하기' : '배치 테스트 시작'; startLabel.textContent = uiText(startLabel.dataset.uiPhrase);
    $('placement-resume').hidden = !running; $('placement-clear').hidden = !pl;
    const line = text => { const s = document.createElement('span'); s.className = 'profile-summary-line'; s.textContent = text; return s; };
    $('start-point-summary').replaceChildren(...startPointSummary(view).map(line));
    renderBar();
  };
  const renderBar = () => {
    const pl = view?.placement, bar = $('placement-bar'), cur = pl && !pl.finished_at ? pl.current : null;
    bar.hidden = !cur;
    if (!cur) return;
    // the level of the problem stays hidden while it is being solved (knowing it changes how one approaches it)
    $('placement-progress').textContent = uiFormat('배치 테스트 {n}/{max}', { n: pl.items.length + 1, max: pl.state.max_items });
    $('placement-finish').disabled = !pl.state.can_finish;
  };
  const load = async () => { try { view = await request('/api/start-point'); render(); } catch { /* engine not ready */ } };
  const keepMonth = lane => { monthNext = lane?.month?.next_at ?? null; return lane; };
  /** The learner opened the solved.ac settings: show what is left now, and when the month opens again. */
  const loadUsage = async () => {
    void request('/api/local/boj').then(keepMonth).then(() => { if (view) render(); }).catch(() => { /* the table keeps its last answer */ });
    if (view?.account?.mode !== 'aldy' || !view.account.signedIn) return;
    try { view = await request('/api/start-point/usage', { method: 'POST', body: '{}' }); render(); } catch { await load(); /* the last known number stays; an ended sign-in shows */ }
  };
  const showProblem = () => {
    const cur = view?.placement?.current; if (!cur) return;
    const url = 'https://www.acmicpc.net/problem/' + cur.problem_id;
    if (!problemPane.open(url, cur.title ?? '')) openExternal(url);
    renderBar();
  };
  const done = () => {
    const s = view?.start_level;
    notify(s ? uiFormat('배치 테스트를 마쳤어요. 시작 레벨 {level}', { level: levelLabel(s.level) }) : uiText('배치 테스트를 마쳤어요.'));
    problemPane.close?.(); renderBar(); refresh(); void offer();
  };

  const setWay = async way => { view = await request('/api/start-point/way', { method: 'POST', body: JSON.stringify({ way }) }); render(); await loadUsage(); };
  for (const input of document.querySelectorAll('[name=solvedac-way]')) input.addEventListener('change', async () => {
    // Only where requests go changes: the learning view behind has nothing to show differently.
    try { await setWay(input.value); } catch (error) { render(); notify(error.message, true); }
  });
  action('solvedac-signin', async () => {
    const r = await request('/api/start-point/signin', { method: 'POST', body: '{}' }); openExternal(r.authorizeUrl);
    await load();
    // The callback lands in the engine; poll briefly so the status updates without reopening settings.
    for (let i = 0; i < 60 && view?.account?.sign_in?.status === 'waiting' && !view.account.signedIn; i++) { await new Promise(r => setTimeout(r, 2000)); await load(); }
    if (view?.account?.mode === 'aldy' && view.account.signedIn) { await loadUsage(); signedIn(); }
  });
  action('solvedac-signout', async () => { view = await request('/api/start-point/signout', { method: 'POST', body: '{}' }); render(); });
  action('start-point-import', async () => {
    $('start-point-import').disabled = true;
    try {
      view = await request('/api/start-point/import', { method: 'POST', body: '{}' }); render(); refresh();
      notify(uiFormat('과거 백준 기록 {n}문제를 가져왔어요.', { n: view.past_solves?.n ?? 0 }));
    }
    finally { $('start-point-import').disabled = !view?.account?.signedIn; }
  });
  const start = async () => {
    view = await request('/api/start-point/placement/start', { method: 'POST', body: '{}' }); render();
    for (const id of ['settings-drawer', 'placement-offer']) if ($(id).open) $(id).close();
    showProblem();
  };
  const skip = async () => {
    view = await request('/api/start-point/placement/skip', { method: 'POST', body: '{}' }); render(); $('placement-offer').close(); void offer();
  };
  const monthPath = '/api/local/boj/prefetch', monthButtons = ['month-offer-skip', 'month-offer-start'].map($);
  const offerMonth = lane => {
    if (!shouldOfferMonth(view, lane)) return;
    $('month-offer-size').textContent = uiFormat('{level} 기준 · 개념 {n}개', { level: levelLabel(lane.level?.level), n: lane.month.concepts });
    $('month-offer').showModal();
  };
  const takeMonth = async () => {
    const box = $('month-offer-progress'), bar = box.querySelector('progress'), label = box.querySelector('span');
    monthButtons.forEach(b => { b.disabled = true; }); box.hidden = false; bar.value = 0; label.textContent = uiText('받는 중…');
    try {
      const result = await fetchMonth(body => request(monthPath, { method: 'POST', body: JSON.stringify(body) }), {
        onProgress: p => { bar.max = p.total; bar.value = p.done; label.textContent = p.text; }, errorText: e => uiText(String(e)) });
      if (!result.ok) { label.textContent = result.note; void loadUsage(); return; }
      $('month-offer').close(); notify(result.note); refresh();
    } finally { monthButtons.forEach(b => { b.disabled = false; }); }
  };
  const skipMonth = async () => { await request(monthPath + '/skip', { method: 'POST', body: '{}' }); $('month-offer').close(); };
  /** Asks once, when no other dialog is open: after the survey, after the key is saved, or at app start. */
  const offer = async () => {
    await load();
    let lane = null; try { lane = keepMonth(await request('/api/local/boj')); } catch { return; }
    if (document.querySelector('dialog[open]')) return;
    if (!shouldOfferPlacement(view, lane)) { offerMonth(lane); return; }
    $('placement-offer-level').textContent = uiFormat('지금 예상 레벨: {level}', { level: levelLabel(lane.level?.level) });
    $('placement-offer').showModal();
  };
  for (const id of ['profile-dialog', 'settings-drawer']) $(id).addEventListener('close', () => void offer());
  $('placement-offer').addEventListener('cancel', event => { event.preventDefault(); $('placement-offer-skip').click(); });
  // Escape puts it off like 나중에; while a fetch runs the window stays so its result is seen.
  $('month-offer').addEventListener('cancel', event => { event.preventDefault(); if (!monthButtons[0].disabled) monthButtons[0].click(); });
  action('month-offer-start', takeMonth);
  action('month-offer-skip', skipMonth);
  action('placement-offer-start', start);
  action('placement-offer-skip', skip);
  action('placement-start', start);
  action('placement-resume', async () => { if ($('settings-drawer').open) $('settings-drawer').close(); showProblem(); });
  action('placement-clear', async () => { view = await request('/api/start-point/placement', { method: 'DELETE' }); render(); refresh(); });
  // Leaving a running test (the problem closed, or back in the workspace): ask to go on, and say what stopping costs.
  // The level is a posterior over the answers (placement.mjs): with fewer than 5 it is not used at all, and its
  // spread (sd, in levels) narrows with each answer up to 8.
  let reminded = false;
  const leftDialog = () => {
    const pl = view?.placement; if (!pl || pl.finished_at || !pl.current || $('placement-left').open) return;
    const text = placementLeftText(pl);
    $('placement-left-progress').textContent = text.progress; $('placement-left-accuracy').textContent = text.accuracy;
    reminded = true; $('placement-left').showModal();
  };
  $('problem-pane-close').addEventListener('click', () => setTimeout(leftDialog, 0));
  action('placement-left-resume', () => { $('placement-left').close(); showProblem(); });
  action('placement-left-later', () => $('placement-left').close());
  /** Back in the workspace with a test left open: ask once per session. */
  const remind = () => { if (!reminded && $('problem-pane').hidden) leftDialog(); };
  action('placement-finish', async () => { view = await request('/api/start-point/placement/finish', { method: 'POST', body: '{}' }); render(); done(); });
  for (const button of document.querySelectorAll('[data-placement-answer]')) button.addEventListener('click', async () => {
    const buttons = document.querySelectorAll('[data-placement-answer]'); buttons.forEach(b => { b.disabled = true; });
    try {
      view = await request('/api/start-point/placement/answer', { method: 'POST', body: JSON.stringify({ answer: button.dataset.placementAnswer }) }); render();
      if (view.placement?.finished_at) done(); else showProblem();
    } catch (error) { notify(error.message, true); } finally { buttons.forEach(b => { b.disabled = false; }); renderBar(); }
  });
  load();
  return { load, offer, loadUsage, setWay, remind };
}
