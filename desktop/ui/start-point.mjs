// Roadmap X5: solved.ac sign-in with the user's own key, past Baekjoon solves as the start point, and the optional
// placement test. The engine keeps everything locally (hosted/local-start-point.mjs); the problem opens in the in-app
// Baekjoon pane, and the answer buttons sit in that pane so the problem stays visible while answering.
import { uiFormat, uiText } from '../../hosted/public/locale.mjs';
import { fetchMonth } from '../../hosted/public/boj-month.mjs';

const LEVEL_FAMILIES = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Ruby'];
export function levelLabel(level) {
  if (!Number.isInteger(level) || level < 1 || level > 30) return '';
  return LEVEL_FAMILIES[Math.floor((level - 1) / 5)] + ' ' + ['V', 'IV', 'III', 'II', 'I'][(level - 1) % 5];
}
const SOURCE_TEXT = { placement: '배치 테스트', past_solves: '과거 기록 하위 25%' };

/** Text lines for the settings summary (pure, for tests). */
export function startPointSummary(view) {
  const lines = [], past = view?.past_solves, pl = view?.placement, start = view?.start_level;
  if (past) lines.push(uiFormat('과거 기록 {n}문제 · 중앙값 {median} · 최고 {max}', { n: past.n, median: levelLabel(past.median) || '–', max: levelLabel(past.max) || '–' }));
  if (pl && !pl.finished_at) lines.push(uiFormat('배치 테스트 진행 중 {n}/{max}', { n: pl.items.length, max: pl.state.max_items }));
  if (start) lines.push(uiFormat('지금 시작 레벨 {level} ({source})', { level: levelLabel(start.level), source: uiText(SOURCE_TEXT[start.source] ?? start.source) }));
  if (!lines.length) lines.push(uiText('아직 시작점이 없어요. 설문의 solved.ac 티어로 시작합니다.'));
  return lines;
}

/** New Baekjoon records that take over the start level (hosted/mastery/boj-lane.mjs); from here the test is moot. */
const RECORDS_DECIDE = 3;
/** Offer the placement test at start: key saved, not taken or skipped before, and too few new records to set the level. */
export function shouldOfferPlacement(view, lane) {
  return Boolean(view?.account?.configured && !view.placement && !view.placement_skipped_at && lane && lane.solves < RECORDS_DECIDE);
}

/** Offer the month of Baekjoon problems once: key saved, none fetched yet, not put off, and no placement test running. */
export function shouldOfferMonth(view, lane) {
  const testing = view?.placement && !view.placement.finished_at;
  return Boolean(view?.account?.configured && lane?.month && !lane.month.fetched && !lane.month.skipped_at && !testing);
}

export function installStartPoint({ $, request, action, notify, problemPane, openExternal, refresh = () => {} }) {
  let view = null;
  const render = () => {
    const a = view?.account ?? {}, pl = view?.placement, running = Boolean(pl && !pl.finished_at && pl.current);
    $('solvedac-account-status').textContent = !a.configured ? uiText('키를 저장하면 solved.ac로 로그인할 수 있어요.')
      : a.signedIn ? uiFormat('{handle} 계정으로 로그인됨', { handle: a.handle ?? '' })
        : a.sign_in?.status === 'waiting' ? uiText('브라우저에서 solved.ac 로그인을 마쳐 주세요.')
          : a.sign_in?.status === 'error' ? uiText('로그인하지 못했어요. 리디렉션 URI와 키를 확인해 주세요.') : uiText('로그인하지 않음');
    $('solvedac-signin').hidden = Boolean(a.signedIn); $('solvedac-signin').disabled = !a.configured; $('solvedac-signout').hidden = !a.signedIn;
    $('start-point-import').disabled = !a.signedIn;
    $('placement-start').disabled = !a.configured; $('placement-start').hidden = running;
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
    $('placement-progress').textContent = uiFormat('배치 테스트 {n}/{max} · {level}', { n: pl.items.length + 1, max: pl.state.max_items, level: levelLabel(cur.level) });
    $('placement-finish').disabled = !pl.state.can_finish;
  };
  const load = async () => { try { view = await request('/api/start-point'); render(); } catch { /* engine not ready */ } };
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

  action('solvedac-signin', async () => {
    const r = await request('/api/start-point/signin', { method: 'POST', body: '{}' }); openExternal(r.authorizeUrl);
    await load();
    // The callback lands in the engine; poll briefly so the status updates without reopening settings.
    for (let i = 0; i < 60 && view?.account?.sign_in?.status === 'waiting' && !view.account.signedIn; i++) { await new Promise(r => setTimeout(r, 2000)); await load(); }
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
      if (!result.ok) { label.textContent = result.note; return; }
      $('month-offer').close(); notify(result.note); refresh();
    } finally { monthButtons.forEach(b => { b.disabled = false; }); }
  };
  const skipMonth = async () => { await request(monthPath + '/skip', { method: 'POST', body: '{}' }); $('month-offer').close(); };
  /** Asks once, when no other dialog is open: after the survey, after the key is saved, or at app start. */
  const offer = async () => {
    await load();
    let lane = null; try { lane = await request('/api/local/boj'); } catch { return; }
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
  action('placement-finish', async () => { view = await request('/api/start-point/placement/finish', { method: 'POST', body: '{}' }); render(); done(); });
  for (const button of document.querySelectorAll('[data-placement-answer]')) button.addEventListener('click', async () => {
    const buttons = document.querySelectorAll('[data-placement-answer]'); buttons.forEach(b => { b.disabled = true; });
    try {
      view = await request('/api/start-point/placement/answer', { method: 'POST', body: JSON.stringify({ answer: button.dataset.placementAnswer }) }); render();
      if (view.placement?.finished_at) done(); else showProblem();
    } catch (error) { notify(error.message, true); } finally { buttons.forEach(b => { b.disabled = false; }); renderBar(); }
  });
  load();
  return { load, offer };
}
