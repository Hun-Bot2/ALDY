// Recommendation feedback sending (docs/product.md R24, R44). Settings › 앱 정보 shows whether the learner takes part;
// once a month is over its rows are shown here first, and only "보내기" sends them. After a recommended problem is solved,
// a small window asks once whether it helped; it never takes the focus and closing it is an answer too. The engine builds the rows
// (hosted/local-contribution.mjs); nothing here talks to the relay.
import { uiFormat, uiText } from '../../hosted/public/locale.mjs';
import { levelLabel } from './start-point.mjs';

const ANSWERS = { helpful: '도움이 됐어요', not_helpful: '아니에요' };
const REASONS = { too_easy: '너무 쉬워요', too_hard: '너무 어려워요', unrelated: '관련이 적어요', already_known: '이미 아는 내용' };
const HELP = { self: '혼자', helped: '도움 받음', unknown: '도움 여부 모름' };
const TOMORROW = '오늘 보낼 수 있는 횟수를 다 썼어요. 내일 다시 눌러 주세요.';
const ASKED_KEY = 'aldy.feedback.asked.v1';
const rowKey = item => item.date + '|' + item.problem;
const day = iso => iso.slice(5, 10).replace('-', '.');
const monthLabel = period => uiFormat('{year}년 {month}월', { year: period.slice(0, 4), month: String(Number(period.slice(5))) });

/** The words for the first result after a recommendation: date, alone, with help or not solved, and minutes when known;
 *  for one that was not solved, also the day it was. A problem passed over as too hard says so first. */
export function outcomeText(outcome, recommended, skipped = null) {
  if (skipped) {
    const parts = [day(new Date(Date.parse(recommended) + skipped.after_days * 864e5).toISOString()), uiText('어려워서 넘김')];
    if (Number.isInteger(skipped.minutes)) parts.push(uiFormat('{n}분', { n: skipped.minutes }));
    return parts.join(' · ') + (outcome?.result ? ' → ' + outcomeText(outcome, recommended) : '');
  }
  if (!outcome?.result) return uiText('기록 없음');
  const parts = [day(outcome.on), uiText(outcome.result === 'not_solved' ? '못 풂' : HELP[outcome.help] ?? HELP.unknown)];
  if (Number.isInteger(outcome.minutes)) parts.push(uiFormat('{n}분', { n: outcome.minutes }));
  if (outcome.solved_after_days !== null)
    parts.push(uiFormat('{date} 풂', { date: day(new Date(Date.parse(recommended) + outcome.solved_after_days * 864e5).toISOString()) }));
  return parts.join(' · ');
}
/** The level the Baekjoon engine gave that day; everything that is sent about it is in the tooltip. */
const levelCell = level => level ? [levelLabel(Math.max(1, Math.min(30, Math.round(level.mean)))), uiFormat('{level} · 오차 ±{sd} · 표시한 기록 {n}개',
  { level: level.mean, sd: level.sd ?? '?', n: level.records })] : ['–', ''];
export function answerText(feedback) {
  if (!feedback) return uiText('답 없음');
  const answer = uiText(ANSWERS[feedback.verdict]);
  return feedback.reason ? answer + ' · ' + uiText(REASONS[feedback.reason]) : answer;
}
/** What the settings line says, by state. */
export function statusText(view) {
  if (!view.current) return view.consent?.state === 'granted'
    ? uiText('보내는 내용에 못 푼 문제, 어려워서 넘긴 문제, 추정 레벨이 더해졌어요. 다시 참여하면 한 달에 한 번 보낼 내용을 먼저 보여 드려요.')
    : uiText('참여하면 추천 문제를 풀었을 때 도움이 됐는지 묻고, 한 달에 한 번 보낼 내용을 확인한 뒤 보낼 수 있어요.');
  const sent = view.sent.filter(s => s.items > 0).length;
  const parts = [uiText('참여 중')];
  if (sent) parts.push(uiFormat('보낸 달 {n}개', { n: sent }));
  parts.push(view.due.length ? uiFormat('{month} 내용을 보낼 수 있어요', { month: monthLabel(view.due[0].period) }) : uiText('이번 달이 끝나면 보낼 내용을 보여 드려요'));
  return parts.join(' · ');
}

export function installContribution({ $, request, action, notify, version }) {
  let view = null, excluded = new Set();
  const rows = () => (view?.due ?? []).flatMap(d => d.items.map(item => ({ ...item, period: d.period })));
  function renderSettings() {
    const section = $('settings-feedback'), available = Boolean(view?.relay);
    section.dataset.unavailable = String(!available);
    section.hidden = !available || $('settings-drawer').querySelector('.drawer-body').dataset.group !== 'settings-updates';
    if (!available) return;
    $('feedback-status').textContent = statusText(view);
    $('feedback-join').hidden = view.current;
    $('feedback-leave').hidden = !view.current;
    const count = rows().length;
    $('feedback-preview').hidden = !view.current || !view.due.length;
    $('feedback-preview').textContent = uiFormat('보낼 내용 보기 ({n}개)', { n: count });
  }
  function renderDialog() {
    const list = rows(), chosen = list.filter(r => !excluded.has(rowKey(r))).length, answered = list.filter(r => r.feedback).length;
    const months = [...new Set(list.map(r => r.period))].map(monthLabel).join(', ');
    $('contribution-summary').textContent = uiFormat('{months} · 추천 {n}개 · 답 {a}개', { months, n: list.length, a: answered });
    const body = $('contribution-rows'); body.replaceChildren();
    for (const r of list) {
      const tr = document.createElement('tr'), box = document.createElement('input');
      box.type = 'checkbox'; box.checked = !excluded.has(rowKey(r)); box.setAttribute('aria-label', uiFormat('{problem} 보내기', { problem: r.problem }));
      box.addEventListener('change', () => { if (box.checked) excluded.delete(rowKey(r)); else excluded.add(rowKey(r)); renderDialog(); });
      const cells = [box, r.date.slice(5).replace('-', '.'), r.title ? r.title + ' · ' + r.problem : r.problem, levelCell(r.level), answerText(r.feedback), outcomeText(r.outcome, r.date, r.skipped)];
      for (const cell of cells) {
        const [value, hint] = Array.isArray(cell) ? cell : [cell, cell];
        const td = document.createElement('td'); if (typeof value === 'string') { td.textContent = value; td.title = hint; } else td.append(value); tr.append(td);
      }
      body.append(tr);
    }
    // Everything unchecked: the month is closed without sending, and the button says so.
    $('contribution-send').textContent = chosen ? uiFormat('{n}개 보내기', { n: chosen }) : uiText('이번 달은 보내지 않기');
    $('contribution-send').disabled = false;
  }
  async function load() {
    try { view = await request('/api/local/contribution'); } catch { return view; }
    renderSettings(); return view;
  }
  function open() {
    if (!view?.due.length) return;
    excluded = new Set(); $('contribution-status').textContent = ''; stopGithub(); $('contribution-github').hidden = true; renderDialog(); $('contribution-dialog').showModal();
  }
  /** Shows a finished month once, when nothing else is open. 나중에 waits for the next month; settings can still open it. */
  async function offer() {
    await load();
    if (!view?.offer || document.querySelector('dialog[open]')) return;
    open();
  }
  async function later() {
    const periods = (view?.due ?? []).map(d => d.period);
    $('contribution-dialog').close();
    try { await request('/api/local/contribution/later', { method: 'POST', body: JSON.stringify({ periods }) }); } catch { /* asked again next start */ }
    await load();
  }
  async function send() {
    const button = $('contribution-send'); button.disabled = true;
    $('contribution-status').textContent = uiText('보내는 중…');
    try {
      const result = await request('/api/local/contribution/send', { method: 'POST',
        body: JSON.stringify({ periods: view.due.map(d => d.period), exclude: [...excluded], app_version: version() || 'dev' }) });
      $('contribution-dialog').close();
      const total = result.sent.reduce((sum, s) => sum + s.items, 0);
      notify(total ? uiFormat('추천 피드백 {n}개를 보냈어요. 고맙습니다.', { n: total }) : uiText('이번 달은 보내지 않았어요.'));
    } catch (error) {
      const account = error?.message === 'SIGN_IN_REQUIRED'; $('contribution-github').hidden = !account;
      $('contribution-status').textContent = account
        ? uiText('처음 한 번만 계정을 확인해요. 설정에서 solved.ac로 로그인하거나 GitHub 계정으로 확인해 주세요.')
        : error?.message === 'TRY_TOMORROW' ? uiText(TOMORROW) : uiText('보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
      button.disabled = false; return;
    }
    await load();
  }
  // GitHub's code, typed once in the browser. The app's own GitHub sign-in is not used: its token can write repositories.
  let githubTimer = null;
  function stopGithub() { clearTimeout(githubTimer); githubTimer = null; $('contribution-github-code').replaceChildren(); $('contribution-github-start').hidden = false; }
  async function github() {
    const status = $('contribution-status'), button = $('contribution-github-start'); button.disabled = true;
    try {
      const flow = await request('/api/local/contribution/github', { method: 'POST', body: '{}' });
      const code = document.createElement('strong'), link = document.createElement('a');
      code.textContent = flow.user_code; link.href = 'https://github.com/login/device'; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.textContent = uiText('GitHub에서 코드 입력 ↗'); button.hidden = true; $('contribution-github-code').replaceChildren(code, link);
      status.textContent = uiText('GitHub에서 이 코드를 입력하면 바로 보내요. ALDY는 계정 번호만 확인해요.');
      const check = async () => {
        if (!$('contribution-dialog').open) return stopGithub();
        const { state } = await request('/api/local/contribution/github/check', { method: 'POST', body: '{}' }).catch(() => ({ state: 'waiting' }));
        if (githubTimer === null) return;
        if (state === 'waiting') { githubTimer = setTimeout(check, flow.interval * 1000); return; }
        stopGithub();
        if (state === 'done') { $('contribution-github').hidden = true; await send(); } else status.textContent = uiText(state === 'full' ? TOMORROW : '코드가 끝났어요. 다시 눌러 새 코드를 받아 주세요.');
      };
      githubTimer = setTimeout(check, flow.interval * 1000);
    } catch (error) {
      status.textContent = error?.message === 'GITHUB_OFF' ? uiText('설정에서 solved.ac로 로그인한 뒤 다시 눌러 주세요.') : uiText('GitHub에 연결하지 못했어요. 잠시 뒤 다시 눌러 주세요.');
    } finally { button.disabled = false; }
  }
  // Asked once per problem, right after it is solved. Shown counts as asked, so closing it is never followed by another.
  const askedBefore = () => { try { return JSON.parse(localStorage.getItem(ASKED_KEY) || '[]'); } catch { return []; } };
  function remember(key) { try { localStorage.setItem(ASKED_KEY, JSON.stringify([...askedBefore().filter(k => k !== key), key].slice(-2000))); } catch { /* asked again at worst */ } }
  let askTimer = null;
  const closeAsk = () => { clearTimeout(askTimer); $('solve-ask').hidden = true; };
  function showAsk(text, choices) {
    $('solve-ask-text').textContent = uiText(text);
    $('solve-ask-actions').replaceChildren(...choices.map(([label, run]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = uiText(label); b.addEventListener('click', run); return b;
    }));
    $('solve-ask').hidden = false;
  }
  function thank() { showAsk('고맙습니다. 저장했어요.', []); askTimer = setTimeout(closeAsk, 2000); }
  async function solved(problemKey) {
    closeAsk();
    const result = await request('/api/local/contribution/ask?problem_key=' + encodeURIComponent(problemKey)).catch(() => null), key = result?.ask === 'invite' ? 'invite' : problemKey;
    if (!result?.ask || askedBefore().includes(key)) return;
    remember(key);
    if (result.ask === 'invite') {
      showAsk('추천받은 문제를 푸셨네요. 추천이 도움이 됐는지 알려 주시면 추천을 고치는 데 써요. 보내기 전에 내용을 먼저 보여 드려요.', [
        ['참여하기', () => { closeAsk(); void join().then(() => solved(problemKey)); }],
        ['괜찮아요', () => { closeAsk(); void request('/api/local/recommendation-feedback/consent', { method: 'POST', body: JSON.stringify({ consent: 'declined' }) }).then(load); }]]);
      return;
    }
    const answer = (verdict, reason = null) => request('/api/local/recommendation-feedback', { method: 'POST', body: JSON.stringify({ ...result.input, verdict, reason }) });
    const failed = () => showAsk('저장이 실패했어요. 잠시 후 다시 시도해 주세요.', []);
    showAsk('추천받은 문제였어요. 도움이 됐나요?', [
      [ANSWERS.helpful, () => answer('helpful').then(thank, failed)],
      [ANSWERS.not_helpful, () => answer('not_helpful').then(() => showAsk('어떤 점이 아쉬웠나요?',
        Object.entries(REASONS).map(([reason, label]) => [label, () => answer('not_helpful', reason).then(thank, failed)])), failed)]]);
  }
  async function join() {
    const button = $('feedback-join'); if (button.disabled) return; button.disabled = true;
    try { await request('/api/local/recommendation-feedback/consent', { method: 'POST', body: JSON.stringify({ consent: 'granted' }) }); } finally { button.disabled = false; }
    await load(); notify(uiText('추천 피드백에 참여했어요. 추천 문제를 풀면 도움이 됐는지 한 번 물어봐요.'));
  }
  async function leave() {
    const button = $('feedback-leave'); button.disabled = true;
    try {
      await request('/api/local/contribution/withdraw', { method: 'POST', body: '{}' });
      notify(uiText('참여를 그만뒀어요. 보낸 기록도 지웠어요.'));
    } catch { notify(uiText('보낸 기록을 지우지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.'), true); }
    finally { button.disabled = false; }
    await load();
  }
  action('feedback-preview', async () => { await load(); if ($('settings-drawer').open) $('settings-drawer').close(); open(); });
  action('feedback-join', join);
  action('feedback-leave', leave);
  action('contribution-send', send);
  action('contribution-later', later);
  action('contribution-github-start', github);
  action('solve-ask-close', closeAsk);
  action('contribution-close', later);
  $('contribution-dialog').addEventListener('cancel', event => { event.preventDefault(); void later(); });
  void load();
  return { load, offer, solved };
}
