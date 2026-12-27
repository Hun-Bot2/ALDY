import {mountRecommendationRemote, ingestionConfirmed, studyMarkdownFiles} from './recommendation-remote.mjs';
import {CONCEPT_GROUPS, filterConcepts} from './concept-filter.mjs';
import {PREFS_KEY as CHARACTER_PREFS, CHARACTERS, ROBOT_FRAMES, ROBOT_LEDS, ITEMS as CHARACTER_ITEMS, HAIR_SWATCH, RARITY, DRAWS_KEY,
    isOpen as itemOpen, loadDraws, drawChance, normalizePrefs, robotFaceName} from '../../hosted/public/character-unlocks.mjs';
import {headSVG as robotHead} from '../../hosted/public/robot.mjs';
import {installCompanionDock} from './companion-dock.mjs';
import {getLocale,uiFormat,uiText} from '../../hosted/public/locale.mjs';
import { installLocale } from './i18n.mjs';
import { installAppearance, normalizeAppearance } from '../../hosted/public/appearance.mjs';
import { installLoadingBot } from '../../hosted/public/loading-bot.mjs';
import { installClock } from './clock.mjs';
installLoadingBot();
import { EditorState, Compartment } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import { cpp } from '@codemirror/lang-cpp';
import { markdownLanguage, editorHighlighting } from './editor-theme.mjs';
import { codeIndent, codeIndentFile } from './code-indent.mjs';
import { configureDialog, markDialogSaved, requestDialogClose } from '../../hosted/public/overlays.mjs';
import { installSurvey } from './profile-survey.mjs';
import { applyLearningShell, createNavigation, NAVIGATION, icon, installDifficultyHiding, problemName, shortDifficulty } from '../../hosted/public/ui.mjs';
import { workspaceEvents, activeAttempts, outcomeText } from '../../hosted/public/workspace-data.mjs';
import { topicLabel } from '../../hosted/public/analytics-data.mjs';
import { suggestConcepts, problemCodeBlock, problemNotes, CONCEPT_KEYWORDS } from '../../hosted/mastery/concept-suggest.mjs';
import { createAccountRestorer, accountErrorMessage } from './account-session.mjs';
import { normalizeLayout, startupLayout, normalizeRoute, validatedProblem, problemFromUrl } from './layout-state.mjs';
import { installProblemPane } from './problem-view.mjs';
import { installStartPoint } from './start-point.mjs';
import { installContribution } from './contribution.mjs';

const $ = id => document.getElementById(id);
installClock($('topbar-clock'));
document.querySelectorAll('dialog').forEach(configureDialog);
const token = document.querySelector('meta[name=desktop-token]').content;
const frame = $('learning-frame');
let appearanceHydrated = false;
const appearance = installAppearance({
    onChange: (mode, effective) => {
        for (const b of $('appearance').querySelectorAll('[data-mode]')) { b.setAttribute('aria-checked', String(b.dataset.mode === mode)); b.tabIndex = b.dataset.mode === mode ? 0 : -1; } $('appearance-status').textContent = uiText(effective === 'dark' ? '다크 모드 적용됨' : '라이트 모드 적용됨');
        window.algorithmNativeAuth?.appearance?.(document.documentElement.dataset.learningWhite === 'true' ? 'light' : mode).catch(report);
    }
});
// Icon radio group: light / system / dark. Saved immediately, like the former autosaved select.
$('appearance').addEventListener('click', async event => { const choice = event.target.closest('[data-mode]')?.dataset.mode; if (!choice) return; const previous = appearance.get(); const mode = appearance.set(choice); try { await command('appearance-setting', { appearance: mode }); } catch (error) { appearance.set(previous); report(error); } });
$('appearance').addEventListener('keydown', event => { const buttons = [...$('appearance').querySelectorAll('[data-mode]')], index = buttons.indexOf(document.activeElement); if (index < 0) return; let next; if (event.key === 'Home') next = 0; else if (event.key === 'End') next = buttons.length - 1; else if (['ArrowRight', 'ArrowDown'].includes(event.key)) next = (index + 1) % buttons.length; else if (['ArrowLeft', 'ArrowUp'].includes(event.key)) next = (index + buttons.length - 1) % buttons.length; else return; event.preventDefault(); buttons[next].focus(); buttons[next].click(); });
const LAYOUT_KEY = 'aldy.desktop-layout.v2';
let layout;
try { layout = startupLayout(JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}')); } catch { layout = startupLayout(); }
let repo = null, path = null, repos = [], files = [], loading = false, draftTimer = null, saveQueue = Promise.resolve(), route = 'dashboard', layoutSupported = false, layoutHydrated = false, historyRequest = 0;
const buffers = new Map();
const language = new Compartment();
codeIndentFile(() => path ?? ''); // which language Enter and Tab follow outside a fenced block
const editor = new EditorView({
    state: EditorState.create({
        doc: '', extensions: [
            lineNumbers(), highlightActiveLine(), history(), codeIndent(), keymap.of([...defaultKeymap, ...historyKeymap]), editorHighlighting(), EditorView.lineWrapping, language.of(python()),
            EditorView.updateListener.of(update => {
                if (update.selectionSet || update.docChanged) { const position = update.state.selection.main.head, line = update.state.doc.lineAt(position); $('cursor-position').textContent = `Ln ${line.number}, Col ${position - line.from + 1}`; }
                if (update.docChanged && !loading && repo && path) {
                    const content = update.state.doc.toString(), target = { repoId: repo.id, path, content }; { const key = bufferKey(repo.id, path), wasDirty = buffers.get(key)?.dirty; buffers.set(key, { repoId: repo.id, path, content, dirty: true }); if (!wasDirty) renderBufferTabs(); }
                    $('draft-state').textContent = uiText('초안 저장 중…'); clearTimeout(draftTimer);
                    draftTimer = setTimeout(() => { saveQueue = saveQueue.catch(() => { }).then(() => command('draft', target)).then(() => { if (repo?.id === target.repoId && path === target.path) $('draft-state').textContent = uiText('초안 저장됨'); }).catch(report); }, 250);
                }
            })
        ]
    }), parent: $('editor')
});

let noticeTimer;
function notify(message, error = false, source = 'general') {
    clearTimeout(noticeTimer); const notice = $('notice'); notice.dataset.source = source; (document.querySelector('dialog[open]') ?? document.body).append(notice); notice.hidden = false; notice.replaceChildren(document.createTextNode(uiText(message))); notice.classList.toggle('error', error);
    if (error) { const dismiss = document.createElement('button'); dismiss.type = 'button'; dismiss.className = 'notice-dismiss'; dismiss.setAttribute('aria-label', uiText('오류 안내 닫기')); const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); const cross = document.createElementNS(svg.namespaceURI, 'path'); cross.setAttribute('d', 'M6 6l12 12M18 6 6 18'); svg.append(cross); dismiss.append(svg); dismiss.addEventListener('click', () => { notice.hidden = true; }); notice.append(dismiss); }
    else noticeTimer = setTimeout(() => { notice.hidden = true; notice.textContent = ''; }, Math.max(3500, notice.textContent.length * 100));
}
function report(error) {
    const message = error.message || String(error);
    if (/OS credential|Keychain/i.test(message)) notify(accountErrorMessage(error), true, 'account');
    else notify(message, true);
}
function clearNoticeFrom(source) { if ($('notice').dataset.source === source) { clearTimeout(noticeTimer); $('notice').hidden = true; $('notice').replaceChildren(); } }
const clearAccountNotice = () => clearNoticeFrom('account');
async function request(url, options = {}) { const r = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', 'X-Desktop-Token': token, ...options.headers } }); const data = await r.json(); if (!r.ok) throw Error(data.error || '요청 처리가 실패했습니다.'); return data; }
function command(command, input = {}) { return request('/desktop/api/command', { method: 'POST', body: JSON.stringify({ command, ...input }) }); }
function selected() { if (!repo) throw Error('저장소를 먼저 연결하세요.'); return repo.id; }
function current() { selected(); if (!path) throw Error('파일을 먼저 선택하세요.'); return { repoId: repo.id, path }; }
// Daily logs are dated in the policy time zone (Asia/Seoul), like the learning engine.
const todayKst = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
let dailyFolder = 'leetcode'; try { dailyFolder = ['leetcode', 'codeforces', 'atcoder', 'baekjoon'].includes(localStorage.getItem('aldy.daily-folder')) ? localStorage.getItem('aldy.daily-folder') : 'leetcode'; } catch { }
const action = (id, fn) => $(id).addEventListener('click', async event => { event.preventDefault(); try { await fn(); } catch (error) { report(error); } });
const bufferKey = (repoId, file) => repoId + '\0' + file;
function persistLayout() { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); if (layoutSupported) void command('layout-setting', { layout: { ...layout } }).catch(report); }
function applyLayout() {
    $('code-layout').style.setProperty('--explorer-width', layout.explorerWidth + 'px'); const available = $('code-layout').clientHeight, panelHeight = available ? Math.min(layout.panelHeight, Math.max(160, available - 220)) : layout.panelHeight; $('code-layout').style.setProperty('--panel-height', panelHeight + 'px');
    $('code-layout').classList.toggle('explorer-collapsed', layout.explorerCollapsed); $('code-layout').classList.toggle('panel-collapsed', layout.panelCollapsed);
    $('toggle-explorer').setAttribute('aria-pressed', String(layout.explorerCollapsed)); $('toggle-explorer').setAttribute('aria-expanded', String(!layout.explorerCollapsed)); { const label = uiText(layout.explorerCollapsed ? '파일 목록 펼치기' : '파일 목록 접기'), host = $('toggle-explorer'), span = host.querySelector(':scope>span'); if (span) span.textContent = label; else { const text = document.createElement('span'); text.textContent = label; host.replaceChildren(icon('panel'), text); } } $('toggle-panel').setAttribute('aria-expanded', String(!layout.panelCollapsed)); $('toggle-panel').textContent = uiText(layout.panelCollapsed ? '펼치기' : '접기');
    $('explorer-resizer').setAttribute('aria-valuenow', String(layout.explorerWidth)); $('panel-resizer').setAttribute('aria-valuenow', String(layout.panelHeight));
    for (const button of document.querySelectorAll('[data-panel]')) { const selected = button.dataset.panel === layout.panel; button.setAttribute('aria-selected', String(selected)); button.tabIndex = selected ? 0 : -1; }
    for (const id of ['record', 'git']) $('panel-' + id).hidden = id !== layout.panel;
    editor.requestMeasure();
}
function setPanel(panel) { layout = normalizeLayout({ ...layout, panel, panelCollapsed: false }); applyLayout(); persistLayout(); refreshHistoryIfVisible(); }
function refreshHistoryIfVisible() { if (!$('panel-record').hidden && !layout.panelCollapsed) void loadProblemHistory(); }
for (const button of document.querySelectorAll('[data-panel]')) {
    button.addEventListener('click', () => setPanel(button.dataset.panel));
    button.addEventListener('keydown', event => { const items = [...document.querySelectorAll('[data-panel]')], index = items.indexOf(button), delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0; if (delta) { event.preventDefault(); const next = items[(index + delta + items.length) % items.length]; setPanel(next.dataset.panel); next.focus(); } });
}
action('toggle-explorer', () => { layout.explorerCollapsed = !layout.explorerCollapsed; applyLayout(); persistLayout(); });
action('toggle-panel', () => { layout.panelCollapsed = !layout.panelCollapsed; applyLayout(); persistLayout(); });
function bindResizer(id, axis) {
    const divider = $(id); divider.setAttribute('aria-valuemin', axis === 'x' ? '160' : '160'); divider.setAttribute('aria-valuemax', axis === 'x' ? '440' : '520'); divider.addEventListener('pointerdown', event => {
        if (event.button !== 0) return; event.preventDefault(); divider.setPointerCapture(event.pointerId); divider.classList.add('resizing'); const start = axis === 'x' ? event.clientX : event.clientY, initial = axis === 'x' ? layout.explorerWidth : layout.panelHeight;
        const move = event => { const delta = (axis === 'x' ? event.clientX : event.clientY) - start; layout = normalizeLayout({ ...layout, [axis === 'x' ? 'explorerWidth' : 'panelHeight']: initial + (axis === 'x' ? delta : -delta) }); applyLayout(); };
        const finish = () => { divider.classList.remove('resizing'); divider.removeEventListener('pointermove', move); divider.removeEventListener('pointerup', finish); divider.removeEventListener('pointercancel', finish); persistLayout(); };
        divider.addEventListener('pointermove', move); divider.addEventListener('pointerup', finish); divider.addEventListener('pointercancel', finish);
    });
    divider.addEventListener('keydown', event => { const delta = axis === 'x' ? { ArrowLeft: -16, ArrowRight: 16 }[event.key] : { ArrowUp: 16, ArrowDown: -16 }[event.key]; if (delta) { event.preventDefault(); const key = axis === 'x' ? 'explorerWidth' : 'panelHeight'; layout = normalizeLayout({ ...layout, [key]: layout[key] + delta }); applyLayout(); persistLayout(); } });
}
bindResizer('explorer-resizer', 'x'); bindResizer('panel-resizer', 'y');

const nav = createNavigation({ active: 'dashboard', onNavigate: view => navigate(view) });
if (nav?.nodeType) $('desktop-navigation').append(nav);
else if (nav?.element) $('desktop-navigation').append(nav.element);
const dashboardNavigation = createNavigation({ active: 'dashboard', onNavigate: view => { $('dashboard-route-menu').open = false; navigate(view); } });
const TOP_ROUTES = ['dashboard', 'workspace', 'calendar', 'contests', 'explorer', 'analytics'];
for (const item of dashboardNavigation.querySelectorAll('[data-view]')) if (!TOP_ROUTES.includes(item.dataset.view)) item.remove();
dashboardNavigation.setAttribute('role','menu');for(const item of dashboardNavigation.querySelectorAll('[data-view]'))item.setAttribute('role','menuitem');
$('dashboard-navigation').append(dashboardNavigation);
for(const b of document.querySelectorAll('[data-panel]'))b.prepend(icon(b.dataset.panel==='git'?'code':'clock'));
$('study-files-tab').prepend(icon('file'));$('study-recommendations-tab').prepend(icon('network'));
// Code Workspace: one button style (primary only for the main action), every action with an icon + its label.
{
  const glyphs={'toggle-explorer':'panel','open-today':'file','import-today':'download','open-problem':'plus','save':'save','refresh-files':'refresh','connect-repository':'link',
    'start-github-sign-in':'github','capture-open':'external','capture-solved':'check','capture-wrong':'close','capture-skip':'skip','capture-cancel':'close','capture-review-yes':'review',
    'capture-review-no':'check','capture-stuck':'close','capture-resume':'external',
    'open-all-records':'search','preview':'eye','commit':'commit','sync':'download','push':'upload'};
  const decorate=(b,name)=>{if(!b||b.querySelector(':scope>.ui-icon'))return;
    if(b.dataset.uiPhrase){const label=document.createElement('span');label.dataset.uiPhrase=b.dataset.uiPhrase;label.textContent=b.textContent;delete b.dataset.uiPhrase;b.replaceChildren(label);}
    b.classList.remove('text-control','sync-action');b.classList.add('workspace-action');b.prepend(icon(name));};
  for(const [id,name] of Object.entries(glyphs))decorate($(id),name);
  for(const b of document.querySelectorAll('#workspace-start [data-pick]'))decorate(b,'folder');
  for(const [start,name] of [['register','link'],['clone','download'],['create','plus']])decorate(document.querySelector(`#workspace-start [data-start=${start}] button[type=submit]`),name);
}
installDifficultyHiding();
// Recommended problems open right here: solving one after another never goes back through the dashboard.
const recommendationRemote = mountRecommendationRemote($('recommendation-remote'), {load:()=>request('/api/journal'), loadBoj:()=>request('/api/local/boj'),
    open:row=>openInWorkspace({platform:row.platform,id:row.id,url:row.url,title:row.title}), translate:uiText});
function openInWorkspace(value) {
    const problem = validatedProblem(value); if (!problem) return; hideNext();
    navigate('workspace'); $('platform').value = problem.platform; $('problem-id').value = problem.id; $('problem-url').value = problem.url; $('problem-title').value = problem.title ?? '';
    $('problem-title').dataset.url = problem.url; // form.reset() keeps a hidden field: the title counts for this address only
    if (repo) $('problem-form').requestSubmit(); else notify('풀이 저장소를 먼저 연결한 뒤 문제를 열어주세요.');
}
// After a record: the next recommended problem, one press away.
let nextRow = null;
function hideNext() { nextRow = null; $('next-problem').hidden = true; }
function offerNext(except) {
    nextRow = recommendationRemote.next(except); if (!nextRow) { hideNext(); return; }
    $('next-problem-title').textContent = nextRow.title; $('next-problem-meta').replaceChildren(shortDifficulty(nextRow.platform, nextRow.difficulty) ?? '');
    $('next-problem').hidden = false;
}
$('next-problem-open').addEventListener('click', () => { if (nextRow) openInWorkspace({ platform: nextRow.platform, id: nextRow.id, url: nextRow.url, title: nextRow.title }); });
$('next-problem-close').addEventListener('click', hideNext);
function selectExplorerTab(recommendations){
    $('study-files-panel').hidden=recommendations;$('recommendation-remote').hidden=!recommendations;
    for(const [id,selected] of [['study-files-tab',!recommendations],['study-recommendations-tab',recommendations]]){const tab=$(id);tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;}
    if(recommendations)recommendationRemote.ensure();
}
for(const [id,recommendations] of [['study-files-tab',false],['study-recommendations-tab',true]]){
    $(id).addEventListener('click',()=>selectExplorerTab(recommendations));
    $(id).addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?false:event.key==='End'?true:!recommendations;selectExplorerTab(next);$(next?'study-recommendations-tab':'study-files-tab').focus();}});
}
const shellFooter=document.createElement('footer');shellFooter.className='desktop-status-footer';shellFooter.setAttribute('aria-label',uiText('앱 상태 및 계정'));
$('desktop-content').append(shellFooter);
shellFooter.append($('connection'));
const versionLabel = document.createElement('span'); versionLabel.id = 'app-version'; versionLabel.className = 'app-version'; shellFooter.append(versionLabel);
const updateButton = document.createElement('button'); updateButton.id = 'footer-update'; updateButton.type = 'button'; updateButton.hidden = true; versionLabel.after(updateButton);
// 알디 on the status bar's right end, on every screen (companion-dock.mjs); 꾸미기 opens settings → 캐릭터.
const companionDock = installCompanionDock({ footer: shellFooter, uiText, uiFormat, icon, characterUrl: new URL('/character.mjs', location.href).href,
    openDress: () => { openSettingsAt('settings-character'); renderCharacterSettings(); } });
const catalogLabel = document.createElement('span'); catalogLabel.id = 'app-catalog'; catalogLabel.className = 'app-version app-catalog'; catalogLabel.hidden = true; versionLabel.before(catalogLabel);
// Footer: the catalog the engine recommends from, next to the app version.
async function loadFooterCatalog() { try { const info = await request('/api/local/catalog-info'); catalogLabel.hidden = false; catalogLabel.textContent = info.available ? uiFormat('카탈로그 {value1}', { value1: info.version }) : uiText('카탈로그 없음 · 풀이 기록으로 추천'); catalogLabel.title = info.available ? uiFormat('학습 카탈로그 {value1} · 문제 {value2}개 · 개념 {value3}개', { value1: info.version, value2: Number(info.problems).toLocaleString(), value3: Number(info.concepts).toLocaleString() }) : ''; } catch { catalogLabel.hidden = true; } }
addEventListener('aldy:locale', () => { if (!catalogLabel.hidden) void loadFooterCatalog(); if (capture) renderCapture(); recommendationRemote.repaint(); if ($('code-history-content').querySelector('.code-history-row')) void loadProblemHistory(); });
// Connected platform accounts in the top bar (same status-text style as 엔진 연결됨). Unset → "입력" opens the settings row.
const accountStrip = document.createElement('div'); accountStrip.id = 'platform-accounts'; accountStrip.className = 'platform-accounts'; accountStrip.setAttribute('role', 'group'); accountStrip.setAttribute('aria-label', uiText('연결된 플랫폼 계정')); accountStrip.hidden = true;
// macOS app window uses an overlay title bar (main.rs main_window_chrome): the accounts sit in the title bar next to the
// traffic lights, and the bar is the window drag region. Elsewhere (Windows, dev browser) they join the footer.
const overlayTitlebar = Boolean(window.__TAURI_INTERNALS__) && /Mac/i.test(navigator.platform || navigator.userAgent);
if (overlayTitlebar) {
    document.documentElement.dataset.titlebar = 'overlay';
    const shellHeader = document.createElement('div'); shellHeader.className = 'desktop-status-header'; shellHeader.setAttribute('data-tauri-drag-region', 'deep'); shellHeader.setAttribute('aria-label', uiText('연결된 플랫폼 계정'));
    $('desktop-content').prepend(shellHeader); shellHeader.append(accountStrip);
} else { $('connection').after(accountStrip); }
const ACCOUNT_PLATFORMS = [['codeforces', 'CF'], ['atcoder', 'AtCoder'], ['solvedac', 'solved.ac']];
let lastAccounts = {}, solvedacRelay = false, solvedacMode = null, solvedacKeyStored = null; // keychain state of the solved.ac app key (null = unknown / browser preview)
function renderAccountStrip(accounts = lastAccounts) {
    lastAccounts = accounts ?? {};
    accountStrip.replaceChildren(...ACCOUNT_PLATFORMS.map(([key, name]) => {
        const b = document.createElement('span'); b.className = 'platform-account is-static'; b.dataset.platform = key; const handle = accounts[key];
        b.dataset.connected = String(Boolean(handle));
        const label = document.createElement('span'); label.className = 'platform-account-name'; label.textContent = name + ':';
        const value = document.createElement('span'); value.className = 'platform-account-handle'; value.textContent = handle || '—';
        b.append(label, value); b.title = handle ? name + ' · ' + handle : uiText('설정 › 플랫폼 제출 가져오기에서 입력');
        if (key === 'solvedac' && solvedacKeyStored !== null && (solvedacRelay ? solvedacMode === 'own_key' : true)) { const k = document.createElement('span'); k.className = 'platform-account-key'; k.dataset.stored = String(solvedacKeyStored); k.textContent = uiText(solvedacKeyStored ? 'solved.ac 키 저장됨' : 'solved.ac 키 없음'); b.append(k); b.title += ' · ' + uiText(solvedacKeyStored ? 'solved.ac 키가 키체인에 저장되어 있어요' : '설정 › 앱 정보에서 solved.ac 키를 저장하면 백준 추천을 받아요'); }
        return b;
    }));
    accountStrip.hidden = false;
}
async function loadAccountStrip() { try { const prefs = preferencesCache ?? await request('/api/preferences'); renderAccountStrip(prefs?.platform_accounts ?? {}); } catch { renderAccountStrip({}); } }
const languageGroup=$('ui-language').closest('.topbar-language');
languageGroup.after($('open-dashboard-settings'),$('account-trigger'));
$('open-dashboard-settings').removeAttribute('data-ui-phrase');{const label=document.createElement('span');label.className='topbar-label';label.dataset.uiPhrase='설정';label.textContent=uiText('설정');$('open-dashboard-settings').replaceChildren($('open-settings').querySelector('svg').cloneNode(true),label);}$('open-dashboard-settings').setAttribute('aria-label',uiText('설정'));$('open-dashboard-settings').title=uiText('설정');
function accountIcon(){const trigger=$('account-trigger'),label=document.createElement('span');label.className='topbar-label';label.textContent=githubAccount?'@'+githubAccount.login:'GitHub';trigger.replaceChildren(providerIconForAccount(),label);trigger.setAttribute('aria-label',githubAccount?`GitHub @${githubAccount.login}`:uiText('GitHub 계정'));trigger.title=trigger.getAttribute('aria-label');}
function providerIconForAccount(){return icon('github');}

for(const button of document.querySelectorAll('[data-dashboard-route]')){const item=NAVIGATION.find(n=>n.id===button.dataset.dashboardRoute);if(item){const label=document.createElement('span');label.textContent=button.textContent;label.dataset.uiPhrase=button.getAttribute('data-ui-phrase')??item.label;button.removeAttribute('data-ui-phrase');button.replaceChildren(icon(item.icon),label);}}
for(const brand of document.querySelectorAll('.app-brand,.dashboard-wordmark'))brand.addEventListener('click',event=>{event.preventDefault();navigate('dashboard');});
for (const button of document.querySelectorAll('[data-dashboard-route]')) button.addEventListener('click', () => navigate(button.dataset.dashboardRoute));
// Priority+ navigation: every route shows in the top bar while it fits; when the window narrows, routes move from the
// end into 더 보기, which appears only then. The current route stays marked inside the menu.
let currentTopRoute = 'dashboard', fitQueued = false;
function fitTopNavigation() {
    fitQueued = false;
    const nav = document.querySelector('.dashboard-top-navigation'), menu = $('dashboard-route-menu');
    if (!nav || nav.offsetParent === null) return;
    const buttons = [...nav.querySelectorAll(':scope>[data-dashboard-route]')];
    menu.open = false; buttons.forEach(b => { b.hidden = false; }); menu.hidden = true;
    // Fits when the last visible route (or 더 보기) ends before the next visible element in the bar (labels, actions).
    let next = nav.nextElementSibling; while (next && next.getBoundingClientRect().width === 0) next = next.nextElementSibling;
    const fits = () => { const limit = next ? next.getBoundingClientRect().left - 8 : nav.parentElement.getBoundingClientRect().right; const end = Math.max(...[...nav.children].filter(c => !c.hidden).map(c => c.getBoundingClientRect().right)); return end <= limit && nav.scrollWidth <= nav.clientWidth + 1; };
    if (!fits()) { menu.hidden = false; for (let i = buttons.length - 1; i > 0 && !fits(); i--) buttons[i].hidden = true; }
    const moved = new Set(buttons.filter(b => b.hidden).map(b => b.dataset.dashboardRoute));
    for (const item of dashboardNavigation.querySelectorAll('[data-view]')) item.hidden = !moved.has(item.dataset.view);
    menu.classList.toggle('has-current', moved.has(currentTopRoute));
    nav.dataset.overflow = String(moved.size);
}
const queueFit = () => { if (!fitQueued) { fitQueued = true; requestAnimationFrame(fitTopNavigation); } };
{ const ro = new ResizeObserver(queueFit); ro.observe(document.querySelector('.desktop-topbar')); for (const b of document.querySelectorAll('[data-dashboard-route]')) ro.observe(b); }
new MutationObserver(queueFit).observe(document.querySelector('.dashboard-top-navigation'), { characterData: true, subtree: true, childList: true });
$('dashboard-route-menu').addEventListener('keydown', event => { if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)&&$('dashboard-route-menu').open){event.preventDefault();const items=[...$('dashboard-navigation').querySelectorAll('button')],at=items.indexOf(document.activeElement),next=event.key==='Home'?0:event.key==='End'?items.length-1:(at+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next]?.focus();} if (event.key === 'Escape') { $('dashboard-route-menu').open = false; $('dashboard-route-menu').querySelector('summary').focus(); } });
document.addEventListener('pointerdown', event => { if (!$('dashboard-route-menu').contains(event.target)) $('dashboard-route-menu').open = false; });
action('open-dashboard-settings', () => { $('settings-drawer').showModal(); void loadSubmissionStatus();
    void startPoint.load(); });
function updateNavigation(view) {
    const learningShell = applyLearningShell(document.documentElement, view);
    window.algorithmNativeAuth?.appearance?.(learningShell ? 'light' : appearance.get()).catch(report);
    // 학습 계획 (legacy settings route) lives under 학습 관리 (analytics).
    const menuRoute = view === 'settings' ? 'analytics' : view;
    for (const button of document.querySelectorAll('[data-dashboard-route]')) button.setAttribute('aria-current', button.dataset.dashboardRoute === menuRoute ? 'page' : 'false'); currentTopRoute = view; queueFit();
    for (const button of $('desktop-navigation').querySelectorAll('[data-view],[data-route]')) { const id = button.dataset.view ?? button.dataset.route; button.title = NAVIGATION.find(item => item.id === id)?.label ?? id; button.setAttribute('aria-current', id === view ? 'page' : 'false'); button.classList.toggle('active', id === view); }
    const item = NAVIGATION.find(item => item.id === view); $('route-label').textContent = uiText(item?.label ?? '학습 설정');
}
// ⓘ tips written in the shell's HTML (settings): a click opens or closes one, a click elsewhere or Escape closes it, and
// an open panel moves left until it fits inside its drawer or the window, so it never makes the drawer scroll sideways.
function fitTip(wrap) {
    const panel = wrap.querySelector('.info-tip-panel'); if (!panel) return; panel.style.left = '';
    const r = panel.getBoundingClientRect(); if (!r.width) return;
    const box = wrap.closest('.drawer-body,dialog')?.getBoundingClientRect(), edge = Math.min(box ? box.right - 12 : Infinity, window.innerWidth - 8);
    const over = r.right - edge; if (over > 0) panel.style.left = `${-8 - over}px`;
}
document.addEventListener('click', event => {
    const button = event.target.closest?.('.info-tip-button'), wrap = button?.closest('.info-tip');
    for (const open of document.querySelectorAll('.info-tip.is-open')) if (open !== wrap) open.classList.remove('is-open');
    if (wrap) { wrap.classList.toggle('is-open'); button.setAttribute('aria-expanded', String(wrap.classList.contains('is-open'))); fitTip(wrap); }
});
document.addEventListener('mouseover', event => { const wrap = event.target.closest?.('.info-tip'); if (wrap) fitTip(wrap); });
document.addEventListener('focusin', event => { const wrap = event.target.closest?.('.info-tip'); if (wrap) fitTip(wrap); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') document.querySelectorAll('.info-tip.is-open').forEach(w => w.classList.remove('is-open')); });
let remindPlacement = () => {}; // set once the start point is installed (navigate can run before that)
function navigate(value, { notifyFrame = true, legacy = false } = {}) {
    const view = normalizeRoute(value);
    if (view === 'settings') { if (legacy) { route = 'settings'; $('workspace').hidden = false; $('tools').hidden = true; updateNavigation('settings'); if (notifyFrame) frame.contentWindow?.postMessage({ type: 'algorithm-navigate', view: 'today' }, location.origin); } else $('settings-drawer').showModal(); return; }
    route = view; $('workspace').hidden = view === 'workspace'; $('tools').hidden = view !== 'workspace'; updateNavigation(view);
    window.history.replaceState(null, '', '#' + view);
    if (view === 'workspace') { recommendationRemote.ensure(); applyLayout(); editor.requestMeasure(); remindPlacement(); return; }
    if (notifyFrame) frame.contentWindow?.postMessage({ type: 'algorithm-navigate', view: legacy ? value : view }, location.origin);
}
frame.addEventListener('load', () => { if (route !== 'workspace') frame.contentWindow.postMessage({ type: 'algorithm-navigate', view: route }, location.origin); });
action('tools-tab', () => navigate('workspace')); action('workspace-tab', () => navigate('calendar'));
action('open-settings', () => { $('settings-drawer').showModal(); void loadSubmissionStatus();
    void startPoint.load(); }); action('connect-repository', () => { $('settings-drawer').close(); navigate('workspace'); $('workspace-start').querySelector('input')?.focus(); });
{const label=document.createElement('span');label.dataset.uiPhrase='닫기';label.textContent=uiText('닫기');$('close-settings').replaceChildren(icon('close'),label);$('close-settings').classList.add('labelled-close');}
$('settings-drawer').querySelectorAll('.panel-note br').forEach(br=>br.replaceWith(document.createTextNode(' ')));
const settingsTabs=[...document.querySelectorAll('[data-settings-target]')];
const settingsGlyphs={'settings-repository':'code','settings-profile':'flag','submission-sync':'external','settings-character':'eye','settings-updates':'building'};
// Four tabs; light sections share a tab so the dialog keeps one size and only its content changes.
const SETTINGS_GROUPS={'settings-repository':['settings-repository','settings-account'],'settings-profile':['settings-profile','start-point'],
 'submission-sync':['submission-sync','settings-solvedac'],'settings-character':['settings-character'],'settings-updates':['settings-updates','settings-feedback','settings-guides','settings-legal']};
const settingsGroupOf=id=>Object.keys(SETTINGS_GROUPS).find(key=>SETTINGS_GROUPS[key].includes(id))??'settings-repository';
$('settings-drawer').querySelector('.settings-jump').setAttribute('role','tablist');
function selectSettingsSection(id,{focus=false}={}){
    const group=settingsGroupOf(id);
    for(const tab of settingsTabs){const active=tab.dataset.settingsTarget===group;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;}
    for(const [key,ids] of Object.entries(SETTINGS_GROUPS))for(const section of ids)$(section).hidden=key!==group||$(section).dataset.unavailable==='true';
    $('settings-drawer').querySelector('.drawer-body').dataset.group=group;
    const target=$(id);$('settings-drawer').querySelector('.drawer-body').scrollTop=0;if(id!==group)target?.scrollIntoView({block:'start'});
    if(focus)settingsTabs.find(tab=>tab.dataset.settingsTarget===group)?.focus();
}
settingsTabs.forEach((tab,index)=>{
    const id=tab.dataset.settingsTarget;tab.id='tab-'+id;tab.setAttribute('role','tab');tab.setAttribute('aria-controls',SETTINGS_GROUPS[id].join(' '));tab.prepend(icon(settingsGlyphs[id]));
    for(const section of SETTINGS_GROUPS[id]){$(section).setAttribute('role','tabpanel');$(section).setAttribute('aria-labelledby',tab.id);}
    tab.addEventListener('click',()=>{selectSettingsSection(id);if(id==='submission-sync')void startPoint.loadUsage();if(id==='settings-updates')void contribution.load();});
    tab.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?settingsTabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+settingsTabs.length)%settingsTabs.length;selectSettingsSection(settingsTabs[next].dataset.settingsTarget,{focus:true});});
});
selectSettingsSection('settings-repository');
$('account-popover').addEventListener('toggle', event => { if (event.newState === 'open') { $('account-popover').querySelector('button:not([hidden]):not(:disabled)')?.focus(); } });
document.addEventListener('keydown', event => { if (event.key === 'Escape') { document.querySelector('.toolbar-help-group')?.classList.add('help-dismissed'); } }, true);
const help = $('open-today'); for (const event of ['mouseenter', 'focus']) help.addEventListener(event, () => help.parentElement.classList.remove('help-dismissed'));
action('close-settings', () => requestDialogClose($('settings-drawer'))); action('open-problem', () => { $('problem-form').reset(); $('platform').value = dailyFolder; $('problem-dialog').showModal(); }); action('close-problem', () => requestDialogClose($('problem-dialog')));
action('keyboard-help', () => { if (!document.querySelector('dialog[open]')) $('shortcut-dialog').togglePopover(); }); action('close-shortcuts', () => $('shortcut-dialog').hidePopover());
for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('click', event => { if (event.target !== dialog) return; const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close(); });
$('repo-operation').addEventListener('change', () => { $('clone-url-field').hidden = $('repo-operation').value !== 'clone'; $('clone-url').required = $('repo-operation').value === 'clone'; });

function setText(text, file) { loading = true; editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text }, effects: language.reconfigure(file.endsWith('.cpp') ? cpp() : file.endsWith('.py') ? python() : file.endsWith('.md') ? markdownLanguage() : []) }); loading = false; $('filename').textContent = file; $('file-language').textContent = uiText(file.endsWith('.cpp') ? 'C++17' : file.endsWith('.py') ? 'Python 3' : file.endsWith('.md') ? 'Markdown' : '일반 텍스트'); $('draft-state').textContent = ''; refreshHistoryIfVisible(); renderBufferTabs(); highlightFile(); }
async function flushDraft() { clearTimeout(draftTimer); if (repo && path) { const target = { ...current(), content: editor.state.doc.toString() }; saveQueue = saveQueue.catch(() => { }).then(() => command('draft', target)); } await saveQueue; }
function renderBufferTabs() {
    const entries = [...buffers.values()].filter(item => item.repoId === repo?.id); $('buffer-tabs').replaceChildren(...entries.map(item => {
        const tab = document.createElement('span'); tab.className = 'buffer-tab'; tab.dataset.path = item.path;
        const button = document.createElement('button'); button.type = 'button'; button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(item.path === path)); button.append(icon('file'), document.createTextNode(item.path.split('/').slice(-2).join('/'))); button.title = item.path; button.addEventListener('click', () => loadFile(item.path).catch(report));
        const close = document.createElement('button'); close.type = 'button'; close.className = 'buffer-tab-close'; close.title = uiText('탭 닫기'); close.setAttribute('aria-label', uiText('탭 닫기') + ' · ' + item.path); close.append(icon('close')); close.addEventListener('click', () => closeBuffer(item).catch(report));
        // ● marks a tab whose content differs from the saved file (the draft is kept either way).
        tab.classList.toggle('dirty', Boolean(item.dirty)); if (item.dirty) { const dot = document.createElement('span'); dot.className = 'buffer-tab-dirty'; dot.textContent = '●'; dot.title = uiText('저장 전 변경 있음 · ⌘S로 저장'); button.append(dot); }
        tab.append(button, close); return tab; }));
}
// Closing a tab keeps the draft (autosaved) and the file; it only removes the tab. The neighbouring tab opens if this one was active.
async function closeBuffer(item) {
    const key = bufferKey(item.repoId, item.path), active = repo?.id === item.repoId && path === item.path;
    if (active) await flushDraft();
    const order = [...buffers.values()].filter(entry => entry.repoId === item.repoId), index = order.findIndex(entry => entry.path === item.path);
    buffers.delete(key);
    if (!active) { renderBufferTabs(); return; }
    const next = order.filter(entry => entry.path !== item.path)[Math.max(0, index - 1)];
    if (next) await loadFile(next.path); else { path = null; setText('', uiText('왼쪽에서 파일을 고르거나 문제 추가(⌘P)로 새 풀이를 시작하세요')); }
}
function highlightFile() { for (const button of $('files').querySelectorAll('button[data-path]')) button.setAttribute('aria-selected', String(button.dataset.path === path)); }
async function loadFile(file) {
    await flushDraft(); const r = await command('read', { repoId: selected(), path: file }); path = file; const content = r.draft?.content ?? r.content;
    buffers.set(bufferKey(repo.id, file), { repoId: repo.id, path: file, content, dirty: Boolean(r.draft && r.draft.content !== r.content) }); setText(content, file); if (r.draft) $('draft-state').textContent = uiText('저장된 초안 복원됨'); $('commit-paths').value = file;
    const parts = file.split('/');if(['atcoder','baekjoon','codeforces','leetcode'].includes(parts[0])){dailyFolder=parts[0];try{localStorage.setItem('aldy.daily-folder',dailyFolder);}catch{}} if (parts.length >= 3 && ['leetcode', 'atcoder', 'codeforces'].includes(parts[0])) { $('platform').value = parts[0]; $('problem-id').value = parts[1]; const match = r.content.match(/https:\/\/[^\s]+/); if (match) $('problem-url').value = match[0]; } refreshHistoryIfVisible();
}
const expandedPlatforms=new Set(['atcoder','baekjoon','codeforces','leetcode']);
function renderFiles() {
    const query=$('file-search').value.toLowerCase(),visible=studyMarkdownFiles(files,query),nodes=[];
    for(const platform of ['atcoder','baekjoon','codeforces','leetcode']){
        const group=document.createElement('li');group.className='study-platform-group';group.setAttribute('role','none');
        const toggle=document.createElement('button');toggle.type='button';toggle.className='study-platform-toggle';toggle.dataset.platformGroup=platform;
        toggle.append(icon('chevron'),icon('folder'),document.createTextNode(platform));toggle.setAttribute('aria-expanded',String(expandedPlatforms.has(platform)||Boolean(query)));
        const list=document.createElement('ul');list.setAttribute('role','group');list.hidden=!expandedPlatforms.has(platform)&&!query;
        toggle.addEventListener('click',()=>{dailyFolder=platform;try{localStorage.setItem('aldy.daily-folder',platform);}catch{}$('open-today').title=platform+' · '+todayKst();expandedPlatforms.has(platform)?expandedPlatforms.delete(platform):expandedPlatforms.add(platform);renderFiles();});
        for(const file of visible.filter(file=>file.split('/')[0].toLowerCase()===platform)){
            const li=document.createElement('li');li.setAttribute('role','none');li.className='study-file-row';
            const button=document.createElement('button');button.type='button';button.setAttribute('role','treeitem');button.dataset.path=file;button.title=file;button.setAttribute('aria-label',file);button.append(icon('file'),document.createTextNode(file.split('/').at(-1)));button.addEventListener('click',()=>loadFile(file).catch(report));
            const remove=document.createElement('button');remove.type='button';remove.className='study-file-delete';remove.setAttribute('aria-label',file+' 삭제');remove.title=uiText('파일 삭제');remove.append(icon('trash'));remove.addEventListener('click',()=>confirmFileDeletion(file));
            li.append(button,remove);list.append(li);
        }
        if(!list.childElementCount){const empty=document.createElement('li');empty.className='study-folder-empty';empty.textContent=uiText(query?'검색 결과 0건':'기록 0건');list.append(empty);}
        group.append(toggle,list);nodes.push(group);
    }
    $('files').replaceChildren(...nodes);$('explorer-empty').hidden=Boolean(repo);$('workspace-start').hidden=Boolean(repo);$('code-layout').classList.toggle('no-repository',!repo);$('tools').classList.toggle('no-repository',!repo);highlightFile();
}
$('files').addEventListener('keydown',event=>{
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    const buttons=[...$('files').querySelectorAll('button')].filter(b=>!b.closest('[hidden]')),index=buttons.indexOf(document.activeElement);if(index<0)return;
    event.preventDefault();const target=event.key==='Home'?0:event.key==='End'?buttons.length-1:Math.max(0,Math.min(buttons.length-1,index+(event.key==='ArrowDown'?1:-1)));buttons[target].focus();
});
let deleteTarget=null;
const deleteDialog=document.createElement('dialog');deleteDialog.id='delete-file-dialog';deleteDialog.className='file-delete-dialog';deleteDialog.setAttribute('aria-labelledby','delete-file-title');
const deleteTitle=document.createElement('h2');deleteTitle.id='delete-file-title';deleteTitle.textContent=uiText('파일을 삭제할까요?');
const deleteName=document.createElement('p');deleteName.className='delete-file-name';const deleteNote=document.createElement('p');deleteNote.textContent=uiText('복구본을 남깁니다. 이미 반영된 학습 이력은 유지됩니다.');
const deleteActions=document.createElement('div');deleteActions.className='button-row';const deleteCancel=document.createElement('button');deleteCancel.type='button';deleteCancel.textContent=uiText('취소');deleteCancel.autofocus=true;
const deleteConfirm=document.createElement('button');deleteConfirm.type='button';deleteConfirm.className='destructive';deleteConfirm.textContent=uiText('삭제');deleteActions.append(deleteCancel,deleteConfirm);deleteDialog.append(deleteTitle,deleteName,deleteNote,deleteActions);document.body.append(deleteDialog);configureDialog(deleteDialog);
deleteCancel.addEventListener('click',()=>deleteDialog.close());
function confirmFileDeletion(file){deleteTarget={repoId:selected(),path:file};deleteName.textContent=file;deleteDialog.showModal();}
deleteConfirm.addEventListener('click',async()=>{
    if(!deleteTarget)return;const target={...deleteTarget};deleteConfirm.disabled=true;deleteCancel.disabled=true;
    try{
        await flushDraft();const result=await command('delete-file',{...target,confirmed:true});buffers.delete(bufferKey(target.repoId,target.path));
        if(repo?.id===target.repoId&&path===target.path){path=null;setText('','파일을 선택하세요.');$('commit-paths').value=target.path;}
        deleteDialog.close();await refreshFiles();renderBufferTabs();notify('파일을 삭제했습니다.');clearTimeout(noticeTimer);
        const undo=document.createElement('button');undo.type='button';undo.textContent=uiText('되돌리기');undo.addEventListener('click',async()=>{undo.disabled=true;try{const restored=await command('restore-file',{repoId:target.repoId,recoveryId:result.recovery_id});await refreshFiles();if(repo?.id===target.repoId)await loadFile(restored.path);notify('파일을 복구했습니다.');}catch(error){undo.disabled=false;report(error);}});$('notice').append(undo);
        $('files').querySelector('button')?.focus();
    }catch(error){report(error);}finally{deleteConfirm.disabled=false;deleteCancel.disabled=false;}
});

async function refreshFiles() { if (!repo) { files = []; renderFiles(); return; } files = (await command('files', { repoId: repo.id })).files.sort((a, b) => a.localeCompare(b)); renderFiles(); }
$('file-search').addEventListener('input', renderFiles);
function connectionText(state) { const status=$('connection'),ok=state.engine==='running';status.dataset.connected=String(ok);status.textContent=uiText(ok?'엔진 연결됨':'엔진 연결 끊김');status.title=status.textContent;status.setAttribute('aria-label',status.title); }
async function refreshState({ selectRepoId } = {}) {
    const state = await request('/desktop/api/state'); if (!appearanceHydrated) { appearanceHydrated = true; appearance.set(normalizeAppearance(state.appearance)); } repos = state.repositories; if (state.layout && typeof state.layout === 'object') { layoutSupported = true; if (!layoutHydrated) { layout = startupLayout(state.layout); layoutHydrated = true; applyLayout(); } }
    if (state.version) { $('app-version').textContent = 'ALDY v' + state.version; $('app-version').title = uiText('앱 버전'); $('update-current-version').textContent = 'v' + state.version; }
    $('update-automatic').checked = state.updates?.automatic === true;
    const previous = selectRepoId ?? repo?.id; $('repositories').replaceChildren(...repos.map(r => { const option = document.createElement('option'); option.value = r.id; option.textContent = r.path.split(/[\\/]/).filter(Boolean).at(-1); option.title = r.path; return option; }));
    repo = repos.find(r => r.id === previous) ?? repos[0] ?? null; if (repo) { $('repositories').value = repo.id; $('repo-path').value = repo.path; $('sync-enabled').checked = Boolean(repo.sync); $('repo-branch').textContent = repo.path.split(/[\\/]/).at(-1); }
    connectionText(state); await refreshFiles();
}
$('repositories').addEventListener('change', async () => { try { await flushDraft(); repo = repos.find(r => r.id === $('repositories').value); $('repo-path').value = repo?.path ?? ''; path = null; setText('', '왼쪽에서 파일을 고르거나 문제 추가(⌘P)로 새 풀이를 시작하세요'); $('sync-enabled').checked = Boolean(repo.sync); $('repo-branch').textContent = repo.path.split(/[\\/]/).at(-1); await refreshFiles(); } catch (error) { report(error); } });
$('repository-form').addEventListener('submit', async event => { event.preventDefault(); try { const result = await command($('repo-operation').value, { path: $('repo-path').value, url: $('clone-url').value }); await refreshState({ selectRepoId: result.id }); $('settings-drawer').close(); navigate('workspace'); notify('저장소를 연결했습니다.'); } catch (error) { report(error); } });
function showDaily(result, line) { path = result.relative; buffers.set(bufferKey(repo.id, path), { repoId: repo.id, path, content: result.content }); setText(result.content, path); $('commit-paths').value = path; if (line) { const target = editor.state.doc.line(Math.min(line, editor.state.doc.lines)); editor.dispatch({ selection: { anchor: target.from }, scrollIntoView: true }); editor.focus(); } }
// 오늘 푼 문제 가져오기: Codeforces/AtCoder submissions are synced first for the handles saved in settings (the press is the
// explicit request), then today's known problems (those and today's placement test answers) go into today's logs.
async function importToday() {
    if (!repo) { notify('풀이 저장소를 먼저 연결한 뒤 가져와 주세요.'); return; }
    const button = $('import-today'); button.disabled = true; button.setAttribute('aria-busy', 'true');
    try {
        const accounts = preferencesCache?.platform_accounts ?? (await request('/api/preferences').catch(() => null))?.platform_accounts ?? {};
        for (const platform of ['codeforces', 'atcoder']) if (typeof accounts[platform] === 'string' && accounts[platform]) {
            try { await command('submissions-sync', { platform, handle: accounts[platform] }); } catch { /* the import still writes what is known */ }
        }
        await flushDraft();
        const result = await command('day-import', { repoId: repo.id, date: todayKst(), language: $('language').value });
        const skipped = result.skipped_drafts?.length ? ' · ' + uiFormat('편집 중이라 건너뜀: {value1}', { value1: result.skipped_drafts.join(', ') }) : '';
        if (result.rows) { await openToday(result.paths[0].split('/')[0]); notify(uiFormat('오늘 푼 문제 {value1}개를 오늘 기록에 넣었어요. 커밋은 Git 패널에서 해요.', { value1: result.rows }) + skipped); }
        else notify((result.found ? uiText('오늘 푼 문제는 이미 모두 기록에 있어요.') : uiText('가져올 오늘 문제가 없어요. Codeforces·AtCoder는 설정에 아이디를 넣으면 제출을 가져와요.')) + skipped);
    } catch (error) { notify(uiText('가져오기 실패: ') + error.message, true); }
    finally { button.disabled = false; button.removeAttribute('aria-busy'); }
}
action('import-today', importToday);
async function openToday(folder = dailyFolder) { await flushDraft(); const result = await command('daily-open', { repoId: selected(), date: todayKst(), folder }); showDaily(result, result.content.split(/\r?\n/).length); navigate('workspace'); await refreshFiles(); if (result.created) notify(result.relative + ' 파일을 만들었습니다.'); }
action('open-today', () => openToday());
$('problem-form').addEventListener('submit', async event => { event.preventDefault(); try { const typedUrl = $('problem-url').value, problem = problemFromUrl(typedUrl); $('platform').value = problem.platform; $('problem-id').value = problem.id; await flushDraft(); const folder = problem.platform; dailyFolder = folder; try { localStorage.setItem('aldy.daily-folder', folder); } catch { } const result = await command('daily-add', { repoId: selected(), date: todayKst(), folder, url: problem.url, title: (typedUrl === $('problem-title').dataset.url && $('problem-title').value.trim()) || problem.title, language: $('language').value }); showDaily(result, result.line); $('problem-dialog').close(); navigate('workspace'); await refreshFiles(); startCapture({ ...problem, folder, date: todayKst(), relative: result.relative, repoId: repo.id }); notify(result.added ? '오늘 기록에 문제를 추가했습니다.' : '이미 오늘 기록에 있는 문제입니다.'); } catch (error) { report(error); } });
action('refresh-files', refreshFiles);
async function saveCurrent() { const target = current(); await flushDraft(); await command('save', { ...target, content: editor.state.doc.toString() }); $('draft-state').textContent = uiText('파일 저장됨'); const saved = buffers.get(bufferKey(target.repoId, target.path)); if (saved) { saved.dirty = false; renderBufferTabs(); } notify('파일을 저장했습니다.'); }
action('save', saveCurrent);
/** Problem keys named in the open file: each problem URL (a Markdown log row) plus the problem picked with 문제 추가. */
function openProblemKeys() {
    const keys = new Map();
    for (const match of editor.state.doc.toString().matchAll(/https?:\/\/[^\s)>\]|]+/g)) { try { const problem = problemFromUrl(match[0]); keys.set((problem.platform + ':' + problem.id).toLowerCase(), problem); } catch { } }
    if ($('problem-id').value && !path) keys.set(($('platform').value + ':' + $('problem-id').value).toLowerCase(), { platform: $('platform').value, id: $('problem-id').value });
    return keys;
}
async function loadProblemHistory() {
    const requestId = ++historyRequest, keys = openProblemKeys(), box = $('code-history-content');
    if (!keys.size) { box.textContent = uiText('문제 링크가 있는 파일을 열면 그 문제들의 지난 기록이 여기에 보입니다.'); return; }
    box.textContent = uiText('기록을 확인하는 중…');
    try {
        const [journal, state] = await Promise.all([request('/api/journal'), request('/api/state')]); if (requestId !== historyRequest) return;
        const attempts = activeAttempts(workspaceEvents(journal, state)).filter(event => keys.has(String(event.problem_key ?? '').toLowerCase())).sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at)));
        box.replaceChildren();
        if (!attempts.length) { box.textContent = uiFormat('이 파일의 문제 {value1}개는 아직 지난 기록이 없어요. 커밋하면 여기에 쌓입니다.', { value1: keys.size }); return; }
        for (const attempt of attempts) {
            const row = document.createElement('div'); row.className = 'code-history-row';
            const date = document.createElement('time'), name = document.createElement('strong'), outcome = document.createElement('span'), duration = document.createElement('span');
            date.textContent = attempt.date; name.textContent = name.title = problemName(attempt.title, attempt.problem_key);
            outcome.textContent = uiText(outcomeText(attempt));
            duration.textContent = attempt.self_seconds != null ? uiFormat('{value1}초', { value1: attempt.self_seconds })
                : attempt.self_minutes != null ? uiFormat('{value1}분', { value1: attempt.self_minutes }) : uiText('시간 미기록');
            row.append(date, name, outcome, duration); box.append(row);
        }
    } catch { if (requestId === historyRequest) box.textContent = uiText('기록 불러오기가 실패했습니다. 문제 탐색에서 다시 확인하세요.'); }
}
action('open-all-records', () => navigate('explorer'));
function commitInput() { return { repoId: selected(), paths: $('commit-paths').value.split('\n').map(value => value.trim()).filter(Boolean), message: $('commit-message').value }; }
action('preview', async () => { const result = await command('preview', commitInput()); $('diff').textContent = [result.tracked, ...result.untracked.map(file => '--- /dev/null\n+++ ' + file.path + '\n' + file.content.split('\n').map(line => '+' + line).join('\n'))].filter(Boolean).join('\n'); setPanel('git'); });
action('commit', async () => { const result = await busy($('commit'), () => command('commit', commitInput())); const failed = result.ingestion?.status === 'error';
    $('diff').textContent = uiText('커밋: ') + result.commit + (failed ? uiText('\n학습 기록 수집 실패: ') + result.ingestion.error : uiText('\n학습 기록 수집 요청 완료'));
    notify(failed ? uiText('커밋 완료 · 학습 기록 수집 실패: ') + result.ingestion.error : '선택한 파일을 커밋했습니다.', failed);
    if (ingestionConfirmed(result.ingestion, repo?.id)) await recommendationRemote.refresh(); else recommendationRemote.stale(); learningChanged(); await refreshFiles(); });
$('sync-enabled').addEventListener('change', () => { if (repo) command('sync-setting', { repoId: selected(), enabled: $('sync-enabled').checked }).catch(report); else { $('sync-enabled').checked = false; notify('저장소를 먼저 연결하세요.', true); } });
/** The button turns its icon and cannot be pressed again until the work ends. */
async function busy(button, work) {
    button.setAttribute('aria-busy', 'true'); button.disabled = true;
    try { return await work(); } finally { button.removeAttribute('aria-busy'); button.disabled = false; }
}
const SYNC_RESULT = {
    disabled: '원격 동기화가 꺼져 있어요. 설정 › 저장소 · GitHub에서 켤 수 있어요.', up_to_date: '이미 최신입니다.', fast_forwarded: 'GitHub의 새 커밋을 받았습니다.',
    ahead: '받을 커밋이 없어요. 올리지 않은 커밋은 Push로 올려 주세요.', diverged: 'GitHub과 이 컴퓨터의 커밋이 갈라졌어요. 터미널에서 합쳐 주세요.',
    remote_history_rewritten: 'GitHub의 커밋 이력이 바뀌어 가져오지 않았어요. 터미널에서 확인해 주세요.',
};
action('sync', () => busy($('sync'), async () => notify(SYNC_RESULT[(await command('sync', { repoId: selected() })).state])));
action('push', () => busy($('push'), async () => {
    const { state, uncommitted } = await command('push', { repoId: selected() });
    if (state === 'pushed') notify(uncommitted ? uiFormat('GitHub에 올렸습니다. 커밋하지 않은 파일 {count}개는 빠졌어요.', { count: uncommitted }) : 'GitHub에 올렸습니다.');
    else notify(uncommitted ? uiFormat('올릴 커밋이 없어요. 바뀐 파일 {count}개를 먼저 커밋해 주세요.', { count: uncommitted }) : '이미 모두 올라가 있어요.');
}));

const nativeAuth = globalThis.algorithmNativeAuth;
const problemPane = installProblemPane({ $, native: nativeAuth, navigate, uiText, report });
// Footer: memory of the whole app (window, learning engine, web content), refreshed every 15 s while visible.
const memoryLabel = document.createElement('span'); memoryLabel.id = 'app-memory'; memoryLabel.className = 'app-version app-memory'; memoryLabel.hidden = true; catalogLabel.before(memoryLabel);
const memoryPart = { shell: () => uiText('앱 창'), engine: () => uiText('학습 엔진'), view: () => uiText('화면 표시') };
const megabytes = bytes => `${Math.max(1, Math.round(bytes / 1048576)).toLocaleString()} MB`;
async function loadMemory() {
    if (!nativeAuth?.appMemory || document.hidden) return;
    try {
      const memory = await nativeAuth.appMemory();
      memoryLabel.textContent = uiFormat('메모리 {value1}', { value1: megabytes(memory.total_bytes) });
      memoryLabel.title = memory.parts.map(part => `${memoryPart[part.part]?.() ?? part.part} ${megabytes(part.bytes)}`).join(' · ');
      memoryLabel.hidden = false;
    }
    catch { memoryLabel.hidden = true; }
}
void loadMemory(); setInterval(() => void loadMemory(), 15000); document.addEventListener('visibilitychange', () => void loadMemory());
// solved.ac key: saved to / removed from the OS keychain by the native shell; the engine reads it on each BOJ request.
const KEY_MASK = '************';
async function refreshSolvedacKey() {
    const status = $('solvedac-key-status'), form = $('solvedac-key-form');
    if (!nativeAuth?.solvedacKeyStatus) { status.textContent = uiText('브라우저 미리보기에서는 .env의 SOLVED_AC_CLIENT_ID · SOLVED_AC_CLIENT_SECRET을 씁니다.'); form.dataset.unavailable = ''; for (const control of form.elements) control.disabled = true; return; }
    try { const stored = await nativeAuth.solvedacKeyStatus(); solvedacKeyStored = Boolean(stored); renderAccountStrip(); status.textContent = uiText(stored ? '키체인에 저장됨 · 대시보드의 추천 새로 받기에서 바로 씁니다.' : '키를 저장하면 대시보드에서 백준 추천을 받을 수 있어요.'); $('solvedac-key-delete').disabled = !stored;
      // The stored values never reach this window: a fixed-length mask shows that both are saved.
      for (const id of ['solvedac-client-id', 'solvedac-client-secret']) $(id).placeholder = stored ? KEY_MASK : ''; form.dataset.stored = String(Boolean(stored));
      const save = form.querySelector('button[type=submit] span'); save.dataset.uiPhrase = stored ? '새 키로 바꾸기' : '키체인에 저장'; save.textContent = uiText(save.dataset.uiPhrase); }
    catch { status.textContent = uiText('키체인을 읽지 못했어요. 앱을 다시 열어 주세요.'); }
}
$('solvedac-key-form').addEventListener('submit', async event => { event.preventDefault(); if (!nativeAuth?.solvedacKeySave) return;
    try { await nativeAuth.solvedacKeySave($('solvedac-client-id').value, $('solvedac-client-secret').value); $('solvedac-client-id').value = ''; $('solvedac-client-secret').value = ''; markDialogSaved($('settings-drawer'), $('solvedac-client-id'), $('solvedac-client-secret')); }
    catch { $('solvedac-key-status').textContent = uiText('키를 저장하지 못했어요. 두 값을 다시 확인해 주세요.'); return; }
    // Saving a key is choosing it; deleting it goes back to ALDY's sign-in.
    await refreshSolvedacKey(); try { await startPoint.setWay('own'); } catch (error) { report(error); } });
$('solvedac-key-delete').addEventListener('click', async () => { if (!nativeAuth?.solvedacKeyDelete) return; try { await nativeAuth.solvedacKeyDelete(); } catch {}
    await refreshSolvedacKey(); try { if (solvedacRelay) await startPoint.setWay('aldy'); else await startPoint.load(); } catch (error) { report(error); } });
void refreshSolvedacKey(); void loadFooterCatalog();
// Saved data changed: the learning view reads it again in place, keeping its page, month and scroll position.
function learningChanged(reason = 'data') { frame.contentWindow?.postMessage({ type: 'algorithm-data-changed', reason }, location.origin); }
const startPoint = installStartPoint({ $, request, action, notify, problemPane, openExternal: url => openExternal(url),
    onAccount: account => {
      if (solvedacRelay === Boolean(account.relay) && solvedacMode === account.mode) return;
      solvedacRelay = Boolean(account.relay); solvedacMode = account.mode; renderAccountStrip();
    },
    signedIn: () => learningChanged('signed-in'),
    refresh: () => { recommendationRemote.stale(); learningChanged(); } });
remindPlacement = startPoint.remind;
// R44: the month's recommendation feedback, shown before anything is sent.
const contribution = installContribution({ $, request, action, notify, version: () => $('update-current-version').textContent.replace(/^v/, '') });
// GitHub sign-in (NW-2..NW-6): device flow in the native shell; the renderer only sees codes, the login and repository metadata.
const builtInClient = nativeAuth?.githubClientId ?? null; let githubAccount = null; let accountState = "loading", accountBusy = false, accountError = '';
$('github-sign-in').disabled = !nativeAuth; $('github-sign-out').disabled = !nativeAuth; $('github-status').textContent = uiText(nativeAuth ? '로그인 상태 확인 중…' : '브라우저 미리보기에서는 시스템 Git 인증을 사용합니다.');
$('github-client-advanced').open = false; $('github-client-advanced').hidden = Boolean(builtInClient) || !nativeAuth;
// GitHub sign-in/out lives in the top-bar account menu. The settings section stays only where a development build must
// enter its own OAuth Client ID (no built-in client), so the same controls are not shown twice.
{ const needsClientId = Boolean(nativeAuth) && !builtInClient; $('settings-account').dataset.unavailable = String(!needsClientId); if (!needsClientId) $('settings-account').hidden = true; }
let renderedAvatar = null;
function renderAccountImages() {
    const source = githubAccount?.avatar_data_url;
    if (renderedAvatar === source && renderedAvatar !== null) return;
    renderedAvatar = source;
    for (const id of ['account-avatar', 'settings-account-avatar']) {
        const target = $(id); target.replaceChildren();
        if (typeof source === 'string' && /^data:image\/(png|jpeg|gif|webp);base64,/.test(source)) {
            const img = document.createElement('img'); img.src = source; img.alt = ''; img.width = 36; img.height = 36; img.addEventListener('error', () => { target.textContent = githubAccount?.login.slice(0, 2).toUpperCase() || 'GH'; }, { once: true }); target.append(img);
        } else target.textContent = githubAccount?.login.slice(0, 2).toUpperCase() || 'GH';
    }
    accountIcon();
}
function renderAccountControl(error = accountError) {
    const labels = { loading: '계정 확인 중…', signed_out: 'GitHub 로그인이 필요합니다.', waiting: '브라우저에서 GitHub 승인을 완료하세요.', authenticated: 'GitHub 로그인됨', unavailable: 'GitHub 계정 확인 필요' };
    accountIcon();
    $('account-name').textContent = githubAccount ? `@${githubAccount.login}` : 'GitHub'; $('account-avatar').textContent = githubAccount ? githubAccount.login.slice(0, 2).toUpperCase() : 'GH';
    $('account-state').textContent = uiText(labels[accountState]); $('github-status').textContent = error || (accountState === 'authenticated' ? '' : uiText(labels[accountState])); $('account-error').hidden = !error; $('account-error').textContent = error;
    $('account-login').hidden = !['signed_out'].includes(accountState); $('account-login').disabled = accountBusy || !nativeAuth || !builtInClient;
    $('github-retry').hidden = accountState !== 'unavailable'; $('github-retry').disabled = accountBusy;
    $('account-retry').hidden = accountState !== 'unavailable'; $('account-retry').disabled = accountBusy;
    $('account-logout').hidden = !['authenticated', 'unavailable'].includes(accountState); $('account-logout').disabled = accountBusy;
    $('account-popover').setAttribute('aria-busy', String(accountBusy));
    $('settings-account-name').textContent = uiText(githubAccount ? `@${githubAccount.login}` : 'GitHub 계정'); $('github-client-advanced').hidden = Boolean(builtInClient) || !nativeAuth || accountState === 'authenticated';
    $('github-sign-in').hidden = accountState !== 'signed_out'; $('github-sign-in').disabled = accountBusy || !nativeAuth;
    $('github-sign-out').hidden = !['authenticated', 'unavailable'].includes(accountState); $('github-sign-out').disabled = accountBusy || !nativeAuth;
    renderedAvatar = null; renderAccountImages();
}
// The app may write only the repositories chosen on GitHub's page for it, so that page is one press away.
const REPOSITORY_ACCESS = 'https://github.com/apps/aldy-desktop/installations/new';
function signedInText() {
    const { login, repositories } = githubAccount;
    return repositories.length ? uiFormat('@{value1} 계정으로 로그인됨 · 쓸 수 있는 저장소 {value2}개', { value1: login, value2: repositories.length })
        : uiFormat('@{value1} 계정으로 로그인됨 · 풀이를 저장할 저장소를 골라 주세요.', { value1: login });
}
// After the GitHub page was opened, coming back to the app reads the list again until it changed (10 minutes at most).
let choosing = null;
const repositoryNames = () => githubAccount?.repositories.map(r => r.fullName).sort().join() ?? '';
function chooseRepositories() { choosing = { before: repositoryNames(), until: Date.now() + 600000 }; openExternal(REPOSITORY_ACCESS); }
window.addEventListener('focus', async () => {
    if (!choosing || accountBusy) return;
    if (Date.now() > choosing.until) { choosing = null; return; }
    await refreshAuth(); if (githubAccount && choosing && repositoryNames() !== choosing.before) { choosing = null; notify(signedInText()); }
});
for (const id of ['start-github-repositories', 'account-repositories']) action(id, chooseRepositories);
function renderAccount() {
    renderAccountControl();
    const names = githubAccount?.repositories.map(r => r.fullName) ?? [], first = names[0]?.split('/')[1];
    for (const id of ['start-github-repositories', 'account-repositories']) {
        const button = $(id); button.hidden = !githubAccount; delete button.dataset.uiPhrase;
        button.textContent = !first ? uiText('저장소 선택 ↗') : names.length === 1 ? `${first} ↗` : uiFormat('{name} 외 {count}개 ↗', { name: first, count: names.length - 1 });
        button.title = uiText('ALDY가 쓸 저장소 바꾸기') + (first ? '\n' + names.join('\n') : ''); button.classList.toggle('repository-choice', Boolean(first));
    }
    $('start-github-repositories').classList.toggle('primary', !first);
    const signedIn = Boolean(githubAccount), canSignIn = Boolean(nativeAuth && builtInClient);
    $('start-github-sign-in').hidden = signedIn || !canSignIn; $('start-github-sign-out').hidden = !signedIn;
    $('start-github-status').textContent = uiText(signedIn ? signedInText() : canSignIn ? '로그인하면 내가 고른 저장소에만 풀이를 저장해요. 컴퓨터에 이미 Git 인증(GitHub Desktop, gh, 키체인)이 있으면 로그인 없이도 가져오기와 Push가 됩니다.' : '컴퓨터의 Git 인증(GitHub Desktop, gh, 키체인)으로 가져오기와 Push가 됩니다.');
    const clone = document.querySelector('[data-start=clone]'), select = clone.elements.repository; select.closest('label').hidden = !signedIn;
    if (signedIn) { select.replaceChildren(new Option(uiText('저장소 선택…'), ''), ...githubAccount.repositories.map(r => new Option(`${r.fullName}${r.private ? uiText(' · 비공개') : ''}`, r.cloneUrl)));
        // One choice: no need to pick it again.
        if (first && names.length === 1 && !clone.elements.url.value) { select.selectedIndex = 1; select.dispatchEvent(new Event('change')); } }
    document.querySelector('[data-start=create] .start-check').hidden = !signedIn;
}
const accountRestorer = createAccountRestorer({
    nativeAuth, onChange: snapshot => {
        accountState = snapshot.status; accountBusy = snapshot.status === 'loading'; githubAccount = snapshot.profile; accountError = snapshot.error;
        if (snapshot.status === 'authenticated' || snapshot.status === 'signed_out') clearAccountNotice();
        renderAccount();
    }
});
function refreshAuth(options = {}) { return accountRestorer.restore(options); }
async function signIn(device, status) {
    if (accountBusy) return; accountRestorer.invalidate(); accountError = ''; clearAccountNotice(); accountBusy = true; accountState = 'waiting'; renderAccountControl();
    try {
        const clientId = $('github-client-id').value.trim() || builtInClient; if (!clientId) throw Error('시스템 Git 인증을 쓰거나 고급에서 Client ID를 입력하세요.');
        const flow = await nativeAuth.begin({ clientId }), url = new URL(flow.verification_uri); if (url.protocol !== 'https:' || url.hostname !== 'github.com') throw Error('잘못된 인증 주소');
        const code = document.createElement('strong'), link = document.createElement('a'), hint = document.createElement('span'); code.textContent = flow.user_code; link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = uiText('GitHub에서 코드 입력 ↗'); hint.className = 'panel-note'; hint.textContent = uiText('브라우저에서 이 코드를 입력하고 승인하세요. GitHub의 "Act on your behalf"는 고른 저장소에 풀이를 저장한다는 뜻이에요.');
        device.replaceChildren(code, link, hint); status.textContent = uiText('GitHub에서 승인을 기다리는 중…');
        for (const id of ['start-github-sign-in', 'github-sign-in']) $(id).disabled = true;
        try { await nativeAuth.complete({ flowId: flow.flowId }); } finally { device.replaceChildren(); for (const id of ['start-github-sign-in', 'github-sign-in']) $(id).disabled = false; }
        const result = await refreshAuth(); if (result.status === 'authenticated') notify('GitHub 로그인이 완료됐습니다.');
    } catch (error) { accountState = 'unavailable'; accountError = accountErrorMessage(error); renderAccountControl(); } finally { accountBusy = false; renderAccountControl(); }
}
document.addEventListener('keydown', event => { if (event.key === 'Escape' && $('account-popover').matches(':popover-open')) { event.preventDefault(); event.stopImmediatePropagation(); $('account-popover').hidePopover(); $('account-trigger').focus(); } }, true);
action('account-close', () => { $('account-popover').hidePopover(); $('account-trigger').focus(); });
action('account-login', () => signIn($('account-device'), $('account-state')));
action('account-retry', () => refreshAuth({ interactive: true }));
action('github-retry', () => refreshAuth({ interactive: true }));
action('account-logout', () => $('github-sign-out').click());
action('start-github-sign-in', () => signIn($('start-github-device'), $('start-github-status')));
action('github-sign-in', () => signIn($('github-device'), $('github-status')));
action('start-github-sign-out', () => $('github-sign-out').click());
// Start panel: the same register/create/clone commands as settings, with native folder pickers when the shell has them.
const picker = nativeAuth?.pickFolder;
const cloneTarget = form => { const parent = form.elements.parent.value.trim().replace(/[\\/]+$/, ''), name = form.elements.url.value.trim().match(/github\.com\/[^/]+\/([^/?#]+?)(?:\.git)?\/?$/)?.[1]; return parent && name ? parent + (parent.includes('\\') ? '\\' : '/') + name : ''; };
// GitHub's own page makes the repository: making it from the app would need the permission that can also delete one.
const newRepositoryPage = name => 'https://github.com/new?' + new URLSearchParams({ name, visibility: 'private', description: 'ALDY algorithm solutions' });
function newRemote(login, name) {
    if (!/^[\w.-]{1,100}$/.test(name) || /^\.+$/.test(name)) throw Error('저장소 이름은 영문, 숫자, -, _, . 만 쓸 수 있습니다.');
    return `https://github.com/${login}/${name}.git`;
}
const folderName = value => value.trim().replace(/[\\/]+$/, '').split(/[\\/]/).at(-1) ?? '';
for (const form of document.querySelectorAll('[data-start]')) {
    for (const button of form.querySelectorAll('[data-pick]')) { button.hidden = !picker; button.addEventListener('click', async () => { try { const folder = await picker(); if (folder) { form.elements[button.dataset.pick].value = folder; form.dispatchEvent(new Event('input')); } } catch (error) { report(error); } }); }
    if (form.dataset.start === 'clone') { form.elements.repository.addEventListener('change', () => { if (form.elements.repository.value) { form.elements.url.value = form.elements.repository.value; form.dispatchEvent(new Event('input')); } }); form.addEventListener('input', () => { const target = cloneTarget(form); form.querySelector('[data-target]').textContent = uiText(target ? '저장 위치: ' + target : ''); }); }
    form.addEventListener('submit', async event => {
        event.preventDefault(); const button = form.querySelector('[type=submit]'); button.disabled = true; button.setAttribute('aria-busy', 'true'); try {
            const operation = form.dataset.start, target = operation === 'clone' ? cloneTarget(form) : form.elements.path.value.trim(); if (!target) throw Error('GitHub 주소와 저장할 위치를 확인하세요.');
            let remote = null; if (operation === 'create' && githubAccount && form.elements.github.checked) { remote = newRemote(githubAccount.login, folderName(target)); }
            const result = await command(operation, { path: target, url: form.elements.url?.value.trim(), ...(remote ? { remote } : {}) }); await refreshState({ selectRepoId: result.id });
            if (remote) openExternal(newRepositoryPage(folderName(target)));
            notify(operation === 'clone' ? '저장소를 복제해 연결했습니다.' : remote ? '폴더를 만들었습니다. 열린 GitHub 화면에서 저장소를 만든 뒤, 위쪽 GitHub 메뉴에서 그 저장소를 고르면 Push할 수 있어요.' : '저장소를 연결했습니다.');
        } catch (error) { report(error); } finally { button.disabled = false; button.removeAttribute('aria-busy'); }
    });
}
action('github-sign-out', async () => { if (accountBusy) return; accountRestorer.invalidate(); accountBusy = true; accountError = ''; renderAccountControl(); try { await nativeAuth.signOut(); $('github-device').replaceChildren(); const result = await refreshAuth(); if (result.status === 'signed_out') notify('GitHub에서 로그아웃했습니다.'); } catch (error) { accountState = 'unavailable'; accountError = 'Logout을 눌러 로그아웃을 다시 시도하세요.'; } finally { accountBusy = false; renderAccountControl(); } });
// New version (docs/product.md R41): said once, then kept as a button in the footer. The download page opens; nothing installs itself.
function showUpdate(result) {
    const available = result.status === 'update_available';
    for (const id of ['update-open', 'footer-update']) $(id).hidden = !available;
    $('update-check').hidden = available; // one button at a time: check, then get
    if (available) $('footer-update').textContent = uiFormat('새 버전 v{version} 받기 ↗', { version: result.version });
    $('update-status').textContent = available ? uiFormat('새 버전이 나왔습니다: v{version}', { version: result.version }) : uiText('최신 버전입니다.');
}
action('update-check', async () => {
    const button = $('update-check'); button.disabled = true; $('update-status').textContent = uiText('확인하는 중…');
    try { showUpdate(await command('update-check')); } catch (error) { $('update-status').textContent = ''; throw error; } finally { button.disabled = false; }
});
for (const id of ['update-open', 'footer-update']) action(id, () => openExternal(homepageUrl('').slice(0, -1) + '#install'));
// At start, only when the learner turned it on, and at most one request a day. Offline: stay quiet, the button reports the reason.
const checkAtStart = () => command('update-check', { automatic: true }).then(result => {
    if (result.status === 'skipped') return;
    showUpdate(result); if (result.announce) notify(uiFormat('새 버전이 나왔습니다: v{version}. 아래 버튼으로 받을 수 있습니다.', { version: result.version }));
}).catch(() => {});
void checkAtStart();
$('update-automatic').addEventListener('change', async event => {
    const box = event.target;
    try { await command('update-automatic', { enabled: box.checked }); if (box.checked) await checkAtStart(); } catch (error) { box.checked = !box.checked; report(error); }
});


window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
    if (event.data?.type === 'algorithm-route-changed') { const value = normalizeRoute(event.data.view); if (value === 'settings' && route !== 'workspace') navigate('today', { notifyFrame: false, legacy: true }); else if (value !== 'workspace' && route !== 'workspace') navigate(value, { notifyFrame: false }); return; }
    if (event.data?.type === 'algorithm-open-goals') { openGoals(); return; }
    // The review settings made another plan (R49): the 추천 문제 list here follows it.
    if (event.data?.type === 'algorithm-plan-changed') { void recommendationRemote.refresh(); return; }
    if (event.data?.type === 'algorithm-time-limits-changed') { void loadChecks(); return; }
    if (event.data?.type === 'algorithm-notice') {
        const text = String(event.data.message ?? ''); if (text) notify(text, event.data.error === true, 'learning'); else clearNoticeFrom('learning');
        return;
    }
    if (event.data?.type === 'algorithm-companion') { companionDock.update({ mood: String(event.data.mood), line: String(event.data.line ?? ''), todo: event.data.todo ?? null }); return; }
    if (event.data?.type === 'algorithm-open-settings') {
      if (typeof event.data.section === 'string' && $(event.data.section)) { openSettingsAt(event.data.section); renderCharacterSettings(); }
      else { $('settings-drawer').showModal(); void loadSubmissionStatus(); }
      return;
    }
    if (event.data?.type === 'algorithm-solvedac-signin') { openSettingsAt('settings-solvedac'); $('solvedac-signin').click(); return; }
    if (event.data?.type !== 'algorithm-open-problem') return; openInWorkspace(event.data.problem);
});
window.addEventListener('keydown', event => {
    const modifier = event.metaKey || event.ctrlKey; if (document.querySelector('dialog[open]')) return;
    if (modifier && event.key.toLowerCase() === 'p') { event.preventDefault(); navigate('workspace'); $('problem-dialog').showModal(); return; }
    if (route !== 'workspace') return;
    if (modifier && event.key.toLowerCase() === 's') { event.preventDefault(); void saveCurrent().catch(report); }
    else if (modifier && event.key.toLowerCase() === 'b') { event.preventDefault(); $('toggle-explorer').click(); }
    else if (modifier && event.key.toLowerCase() === 'j') { event.preventDefault(); $('toggle-panel').click(); }
});
window.addEventListener('resize', applyLayout);
window.addEventListener('pagehide', () => { if (repo && path) fetch('/desktop/api/command', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Desktop-Token': token }, body: JSON.stringify({ command: 'draft', repoId: repo.id, path, content: editor.state.doc.toString() }), keepalive: true }).catch(() => { }); });
// Local only (this computer's own engine). Not while the window is hidden; coming back to the window asks at once.
const checkConnection = () => { if (!document.hidden) request('/desktop/api/health').then(connectionText).catch(() => connectionText({ engine: 'disconnected' })); };
setInterval(checkConnection, 15000); window.addEventListener('focus', checkConnection);
if (!/Mac/.test(navigator.platform)) for (const key of document.querySelectorAll('kbd')) key.textContent = key.textContent.replaceAll('⌘', 'Ctrl');
applyLayout(); navigate(location.hash.slice(1) || 'dashboard'); refreshState().catch(report); refreshAuth().catch(report);

// Platform submission capture (specs/submission-capture S6-S7). Network only when the user presses 동기화.
const SYNC_STATE = { ok: '완료', partial: '일부만 가져옴', error: '실패' };
function syncLine(info) {
    const counts = uiFormat("저장된 제출 {value1}개 (정답 {value2})", {value1: info.counts.submissions, value2: info.counts.accepted});
    if (!info.last) return counts + uiText(' · 동기화 전');
    const at = new Date(info.last.recorded_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' });
    return uiFormat("{value1} {value2} · 새 제출 {value3}개 · {value4}{value5}", {value1: at, value2: SYNC_STATE[info.last.status] ?? info.last.status, value3: info.last.fetched, value4: counts, value5: info.last.status === 'ok' ? '' : ' · ' + (info.last.detail ?? '')});
}
// Which Codeforces rating the plans use (R46): the official one from the sixth rated contest on, the survey answer before.
const ratingLine = r => !r ? '' : r.used ? uiFormat('추천은 공식 레이팅 {value1} 기준이에요', { value1: r.rating })
    : uiFormat('공식 레이팅은 대회 6번부터 추천에 써요 (지금 {value1}번)', { value1: r.contests });
async function loadSubmissionStatus() {
    try { const status = await command('submissions-status'); if (preferencesCache) preferencesCache.platform_accounts = { ...(preferencesCache.platform_accounts ?? {}), ...status.accounts }; renderAccountStrip(preferencesCache?.platform_accounts ?? status.accounts ?? {}); if (preferencesCache?.platform_accounts?.solvedac && !$('handle-solvedac').value) $('handle-solvedac').value = preferencesCache.platform_accounts.solvedac; for (const [platform, info] of Object.entries(status.platforms)) { const input = $('handle-' + platform); if (input && !input.value && info.handle) input.value = info.handle; const line = document.querySelector(`[data-sync-status="${platform}"]`); if (line) { line.textContent = syncLine(info); line.title = line.textContent; } }
        const rating = ratingLine(status.platforms.codeforces?.rating); $('codeforces-rating').textContent = rating; $('codeforces-rating').hidden = !rating; }
    catch (error) { $('submission-result').textContent = uiText('제출 상태 읽기 실패: ' + error.message); }
}
let pendingSubmissionLog = false;
async function writeSubmissionLog(confirmed) {
    if (!repo) { $('submission-result').textContent = uiText('저장소를 연결하면 가져온 제출을 기록 파일에 추가합니다.'); return; }
    const result = await command('submissions-log', { repoId: repo.id, confirmed });
    const skipped = result.skipped_drafts?.length ? uiFormat(" · 편집 중이라 건너뜀: {value1}", {value1: result.skipped_drafts.join(', ')}) : '';
    if (result.needsConfirmation) { pendingSubmissionLog = true; $('submission-confirm-text').textContent = uiText(uiFormat("기록 파일 {value1}개에 {value2}행을 추가합니다. 기존 행은 그대로 두고, 커밋은 Git 패널에서 직접 합니다.{value3}", {value1: result.files, value2: result.rows, value3: skipped})); $('submission-confirm').hidden = false; return; }
    pendingSubmissionLog = false; $('submission-confirm').hidden = true;
    $('submission-result').textContent = uiText((result.rows ? uiFormat("기록 파일 {value1}개에 {value2}행을 추가했습니다. Git 패널에서 커밋하세요.", {value1: result.files, value2: result.rows}) : uiText('기록 파일이 최신입니다.')) + skipped);
    if (result.rows) { await refreshFiles(); if (repo && path && result.paths.includes(path)) { const r = await command('read', { repoId: repo.id, path }); const content = r.draft?.content ?? r.content; buffers.set(bufferKey(repo.id, path), { repoId: repo.id, path, content }); setText(content, path); } }
}
document.querySelectorAll('[data-sync-platform]').forEach(button => button.addEventListener('click', async () => {
    const platform = button.dataset.syncPlatform, handle = $('handle-' + platform).value.trim();
    if (!handle) { $('submission-result').textContent = uiText('핸들을 먼저 입력하세요.'); return; }
    button.disabled = true; button.setAttribute('aria-busy', 'true'); $('submission-result').textContent = uiText(uiFormat("{value1} 제출을 가져오는 중…", {value1: platform === 'codeforces' ? 'Codeforces' : 'AtCoder'}));
    try { const result = await command('submissions-sync', { platform, handle }); $('submission-result').textContent = uiText(uiFormat("{value1} · 새 제출 {value2}개{value3}", {value1: SYNC_STATE[result.status] ?? result.status, value2: result.fetched, value3: result.status === 'ok' ? '' : ' · ' + (result.detail ?? '')})) + (result.rating_error ? ' · ' + uiText('레이팅은 다음에 가져오기를 누를 때 다시 받아요') : '');
        await loadSubmissionStatus(); if (result.status !== 'error') { markDialogSaved($('settings-drawer'), $('handle-' + platform)); await writeSubmissionLog(false); learningChanged(); } }
    catch (error) { $('submission-result').textContent = uiText('동기화 실패: ' + error.message); }
    finally { button.disabled = false; button.removeAttribute('aria-busy'); }
}));
action('save-solvedac', async () => {
    const handle = $('handle-solvedac').value.trim();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(handle)) { $('solvedac-status').textContent = uiText('영문·숫자·밑줄 3–20자로 입력하세요.'); return; }
    preferencesCache = await request('/api/preferences', { method: 'PUT', body: JSON.stringify({ platform_accounts: { ...(preferencesCache?.platform_accounts ?? {}), solvedac: handle } }) });
    markDialogSaved($('settings-drawer'), $('handle-solvedac')); renderAccountStrip(preferencesCache.platform_accounts); $('solvedac-status').textContent = uiText(uiFormat('solved.ac 아이디 {value1} 저장됨', { value1: handle }));
});
action('submission-confirm-write', async () => { if (pendingSubmissionLog) await writeSubmissionLog(true); });
action('submission-confirm-cancel', async () => { pendingSubmissionLog = false; $('submission-confirm').hidden = true; $('submission-result').textContent = uiText('다음 동기화 때 다시 물어봅니다.'); });

// B10 capture: "문제 열기" opens the page, "타이머 시작" starts and pauses the clock (R53): the learner says when solving begins.
// "맞았어요" fills today's row and commits that file (R19, R21).
// "틀렸어요" pauses the timer, counts an attempt and asks whether to go on. Going on keeps the row empty until a later
// answer records the accumulated time; "못 풀었어요" records that the learner could not solve it alone (R48).
const CAPTURE_KEY = 'aldy.capture.v1';
let capture = null, captureTick = null;
try { const saved = JSON.parse(localStorage.getItem(CAPTURE_KEY) || 'null'); if (saved && validatedProblem(saved) && /^\d{4}-\d{2}-\d{2}$/.test(saved.date)) capture = saved; } catch { }
const elapsedMs = () => (capture?.spentMs ?? 0) + (capture?.startedAt ? Date.now() - capture.startedAt : 0);
const elapsedMinutes = () => capture?.startedAt || capture?.spentMs ? Math.max(1, Math.ceil(elapsedMs() / 60000)) : null;
function persistCapture() { try { if (capture) localStorage.setItem(CAPTURE_KEY, JSON.stringify(capture)); else localStorage.removeItem(CAPTURE_KEY); } catch { } }
function renderCapture() {
    // R54: only before the first 틀렸어요. After one the learner has tried, and 못 풀었어요 says so.
    const skip = $('capture-skip'); skip.hidden = !capture?.canSkip || Boolean(capture.attempts);
    // The engine says whether the level reads a pass of this problem (R54, R55).
    skip.dataset.uiTitle = capture?.skipCounts ? '다른 문제를 추천하고 내 레벨에 반영해요. 다음 날 복습하려면 틀렸어요를 누르세요'
        : '다른 문제를 추천해요. 다음 날 복습하려면 틀렸어요를 누르세요';
    skip.title = uiText(skip.dataset.uiTitle);
    $('capture-bar').hidden = !capture; clearInterval(captureTick); renderCheck(); if (!capture) { $('capture-review').hidden = true; return; }
    const names = { leetcode: 'LeetCode', codeforces: 'Codeforces', atcoder: 'AtCoder', baekjoon: uiText('백준') };
    $('capture-title').textContent = names[capture.platform] + ' ' + (capture.title && capture.title !== capture.id ? capture.id + ' · ' + capture.title : capture.id);
    const clock = () => { const s = Math.floor(elapsedMs() / 1000); return Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
    const tick = () => {
        renderCheck();
        // The learner's own limit names the tier, so .capture-limit is not drawn while the difficulty is hidden (style.css).
        const limit = capture.ownLimit && (capture.startedAt || capture.spentMs) ? capture.checks?.[0] : null;
        $('capture-timer').textContent = capture.startedAt || capture.spentMs ? clock() : '';
        $('capture-limit').textContent = limit ? '/ ' + uiFormat('{value1}분', { value1: limit }) : '';
        $('capture-attempts').textContent = capture.attempts ? uiFormat('시도 {value1}회', { value1: capture.attempts }) : '';
    };
    const state = capture.startedAt ? 'running' : capture.spentMs ? 'paused' : 'ready', label = $('capture-clock-label');
    $('capture-bar').dataset.state = state; 
    label.dataset.uiPhrase = { running: '일시정지', paused: '이어서 재기', ready: '타이머 시작' }[state];
    label.textContent = uiText(label.dataset.uiPhrase);
    tick(); if (capture.startedAt) captureTick = setInterval(tick, 1000);
}
// While the timer runs, one line asks whether to go on: at the learner's own limit for the tier (R53), or at 40 minutes and
// once more (R52; an easy problem: once, sooner). `asked` is the minute of the last answer, so a limit changed on the way counts.
// It takes no focus, writes nothing by itself and shows no level: the server returns minutes only (GET /api/local/boj/check-minutes).
function renderCheck() {
    const minute = elapsedMs() / 60000, due = capture?.startedAt ? (capture.checks ?? []).filter(m => m <= minute) : [], at = due.at(-1);
    const show = at > (capture?.asked ?? 0) && $('capture-review').hidden, line = $('capture-check-text');
    if ($('capture-check').hidden === show) $('capture-check').hidden = !show;
    if (!show) return;
    const phrase = capture.ownLimit ? '정해 둔 {value1}분이 지났어요 · 못 풀었어요로 남기면 복습에 다시 나와요'
        : at === 40 ? '{value1}분이 지났어요 · 회사 시험의 한 문제 시간이에요' : '{value1}분이 지났어요 · 못 풀었어요로 남기면 복습에 다시 나와요';
    const text = uiFormat(phrase, { value1: at }); if (line.textContent !== text) line.textContent = text;
}
async function loadChecks() {
    const target = capture; if (!target) return;
    const id = target.platform === 'baekjoon' ? '?id=' + encodeURIComponent(target.id) : '';
    try { const { minutes, own = false } = await request('/api/local/boj/check-minutes' + id); target.checks = minutes; target.ownLimit = own; } catch { return; }
    if (capture === target) { persistCapture(); renderCapture(); }
}
// R54: whether the open problem is one of the recommendations, which can be passed over (GET /api/local/pick-skip).
async function loadSkip() {
    const target = capture; if (!target) return;
    try {
        const answer = await request('/api/local/pick-skip?url=' + encodeURIComponent(target.url));
        target.canSkip = answer.can_skip; target.skipCounts = answer.counts_in_level;
    } catch { return; }
    if (capture === target) { persistCapture(); renderCapture(); }
}
const checkSeen = () => { capture.asked = Math.floor(elapsedMs() / 60000); persistCapture(); renderCheck(); };
const startClock = () => { if (!capture || capture.startedAt) return; capture.startedAt = Date.now(); persistCapture(); renderCapture(); void loadChecks(); };
const pauseClock = () => { if (!capture?.startedAt) return; capture.spentMs = elapsedMs(); capture.startedAt = null; persistCapture(); renderCapture(); };
action('capture-clock', () => { if (capture?.startedAt) pauseClock(); else startClock(); });
action('capture-check-go', () => { if (capture?.checks) checkSeen(); });
action('capture-check-stop', () => {
    if (!capture?.checks) return;
    checkSeen(); pauseClock(); askResult('stuck');
});
function startCapture(problem) { if (capture && capture.url === problem.url) return renderCapture(); capture = { platform: problem.platform, id: problem.id, url: problem.url, title: problem.title, folder: problem.folder, date: problem.date, repoId: problem.repoId, startedAt: null }; persistCapture(); renderCapture(); void loadSkip(); }
function openExternal(url) { const link = document.createElement('a'); link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; document.body.append(link); link.click(); link.remove(); }
const openCaptured = () => { if (!capture) return; $('capture-review').hidden = true; if (!problemPane.open(capture.url, capture.title)) openExternal(capture.url); };
action('capture-open', openCaptured);
// Going on resumes the clock the learner had started; one who does not use the timer keeps it off.
action('capture-resume', () => { if (capture?.spentMs) startClock(); openCaptured(); });
action('capture-wrong', () => {
    if (!capture) return;
    if (capture.startedAt || $('capture-review').hidden) { capture.attempts = (capture.attempts ?? 0) + 1; pauseClock(); persistCapture(); renderCapture(); }
    askResult('stuck');
});
action('capture-cancel', () => { capture = null; persistCapture(); renderCapture(); notify('기록을 취소했습니다. 표의 빈 행은 편집기에서 지울 수 있습니다.'); });
// 어려워서 넘길래요 (R54): kept on this computer, never as a result. The next recommendation is offered in the same place.
action('capture-skip', async () => {
    if (!capture || $('capture-skip').disabled) return;
    const name = capture.title && capture.title !== capture.id ? capture.title : $('capture-title').textContent; let key;
    $('capture-skip').disabled = true;
    try { key = (await request('/api/local/pick-skip', { method: 'POST', body: JSON.stringify({ url: capture.url, minutes: elapsedMinutes() }) })).problem_key; }
    finally { $('capture-skip').disabled = false; }
    capture = null; persistCapture(); renderCapture();
    notify(uiFormat('{value1} 문제를 넘겼어요. 표의 빈 행은 편집기에서 지울 수 있어요.', { value1: name }));
    await recommendationRemote.refresh(); learningChanged(); offerNext(key);
});
// concept-suggest: every concept is a checkbox. The suggester's top five come first: the ones the body explanation or
// code names are marked ★, the rest are the concepts most often tagged on this platform. Nothing is tagged unless the
// learner checks it.
let conceptBody = '', conceptCode = '', pickedConcepts = [], shownSuggestions = [];
// filters beside the ★ legend: a group (easy problems are mostly 기초: implementation, strings), a search word, name order
let conceptGroup = 'all', conceptSort = 'suggested';
$('capture-concept-groups').replaceChildren(...[{ id: 'all', name: 'All' }, ...CONCEPT_GROUPS].map(g => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.group = g.id; b.textContent = g.name; // English in every language, like the concept names
    b.setAttribute('aria-checked', String(g.id === conceptGroup)); b.addEventListener('click', () => {
        conceptGroup = g.id; for (const x of $('capture-concept-groups').children) x.setAttribute('aria-checked', String(x === b)); renderConceptChips();
    }); return b;
}));
$('capture-concept-search').addEventListener('input', () => renderConceptChips());
$('capture-concept-sort').addEventListener('click', () => {
    conceptSort = conceptSort === 'name' ? 'suggested' : 'name';
    $('capture-concept-sort').setAttribute('aria-pressed', String(conceptSort === 'name')); renderConceptChips();
});
function conceptEvidence(suggestion) {
    if (!suggestion) return '';
    const why = suggestion.source === 'memo' ? uiFormat("메모의 '{value1}'", { value1: suggestion.evidence }) : suggestion.source === 'code' ? uiFormat("코드의 '{value1}'", { value1: suggestion.evidence }) : uiText('자주 나오는 개념');
    return uiFormat('{value1} 근거: {value2}', { value1: uiText(topicLabel(suggestion.concept)), value2: why });
}
function renderConceptChips(focus = null) {
    const memo = [$('capture-note').value, conceptBody].filter(Boolean).join('\n');
    const ranked = suggestConcepts({ memo, code: conceptCode, platform: capture?.platform ?? null }).suggestions, recommended = ranked.filter(s => s.source !== 'frequency');
    shownSuggestions = [...ranked, ...Object.keys(CONCEPT_KEYWORDS).filter(id => !ranked.some(s => s.concept === id)).map(concept => ({ concept, source: 'list', evidence: null }))];
    const visible = filterConcepts(shownSuggestions, { group: conceptGroup, query: $('capture-concept-search').value, sort: conceptSort, picked: pickedConcepts, label: c => uiText(topicLabel(c)) });
    $('capture-concept-chips').replaceChildren(...visible.map(s => {
        const chip = document.createElement('label'); chip.className = 'capture-chip'; chip.dataset.concept = s.concept; chip.dataset.recommended = String(s.source === 'memo' || s.source === 'code');
        const box = document.createElement('input'); box.type = 'checkbox'; box.value = s.concept; box.checked = pickedConcepts.includes(s.concept);
        const name = document.createElement('span'); name.textContent = uiText(topicLabel(s.concept));
        chip.append(box, name);
        if (s.source === 'memo' || s.source === 'code') {
            const mark = document.createElement('span'); mark.className = 'capture-star'; mark.textContent = '★';
            mark.setAttribute('aria-label', uiText('풀이에서 찾은 개념')); chip.append(mark);
        }
        chip.title = conceptEvidence(s.source === 'list' ? null : s); return chip;
    }));
    const shown = shownSuggestions.find(s => s.concept === focus && s.source !== 'list') ?? recommended[0];
    $('capture-concept-evidence').textContent = conceptEvidence(shown);
}
$('capture-note').addEventListener('input', () => renderConceptChips());
$('capture-concept-chips').addEventListener('change', event => {
    const box = event.target.closest('input[type=checkbox]'); if (!box) return;
    if (box.checked && pickedConcepts.length >= 5) { box.checked = false; notify('개념은 5개까지 고를 수 있어요.'); return; }
    pickedConcepts = box.checked ? [...pickedConcepts.filter(c => c !== box.value), box.value] : pickedConcepts.filter(c => c !== box.value);
    const shown = shownSuggestions.find(s => s.concept === box.value && s.source !== 'list'); if (shown) $('capture-concept-evidence').textContent = conceptEvidence(shown);
});
for (const type of ['mouseover', 'focusin']) $('capture-concept-chips').addEventListener(type, event => { const id = event.target.closest('.capture-chip')?.dataset.concept; if (id) $('capture-concept-evidence').textContent = conceptEvidence(shownSuggestions.find(s => s.concept === id && s.source !== 'list')); });
// The same panel asks for time, note and concepts; only the question and its answers differ (solved: with help or alone).
function askResult(when) {
    if (!capture) return; const minutes = elapsedMinutes(), solved = when === 'solved';
    for (const n of $('capture-review').querySelectorAll('[data-capture-when]')) n.hidden = n.dataset.captureWhen !== when;
    const label = $('capture-note-label'), hint = solved ? '예: 답을 이분 탐색으로 좁혀 찾음' : '예: 시간 초과를 줄이지 못함';
    label.dataset.uiPhrase = solved ? '어떻게 풀었나요?' : '어디서 막혔나요?'; label.textContent = uiText(label.dataset.uiPhrase);
    $('capture-note').dataset.uiPlaceholder = hint; $('capture-note').placeholder = uiText(hint); $('capture-minutes').value = minutes ?? ''; $('capture-minutes').dataset.timer = minutes ?? '';
    const relative = capture.folder + '/' + capture.date.slice(2) + '.md';
    const markdown = path === relative ? editor.state.doc.toString() : '';
    conceptCode = markdown ? problemCodeBlock(markdown, capture.url) : ''; conceptBody = markdown ? problemNotes(markdown, capture.url) : '';
    $('capture-note').value = ''; pickedConcepts = []; renderConceptChips();
    $('capture-review').hidden = false; $('capture-note').focus();
}
action('capture-solved', () => askResult('solved'));
/** solved false: could not solve it alone. review: help used (true) or not (false); a problem not solved has none. */
async function finishCapture({ solved = true, review = null }) {
    if (!capture) return; if (!repo || repo.id !== capture.repoId) throw Error('기록을 시작한 저장소를 선택하세요.');
    const raw = $('capture-minutes').value.trim(), minutes = raw === '' ? null : Number(raw);
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 525600)) throw Error('풀이 시간은 1 이상의 정수(분)로 입력하세요.');
    const timeSource = minutes === null ? null : String(minutes) === $('capture-minutes').dataset.timer ? 'timer' : 'manual';
    const relative = capture.folder + '/' + capture.date.slice(2) + '.md';
    if (path === relative) { await flushDraft(); await command('save', { repoId: repo.id, path, content: editor.state.doc.toString() }); }
    const result = await command('capture', { repoId: repo.id, folder: capture.folder, date: capture.date, solvedOn: todayKst(), url: capture.url, solved, minutes, review, timeSource, note: $('capture-note').value, concepts: pickedConcepts });
    capture = null; persistCapture(); renderCapture();
    if (path === result.relative) { buffers.set(bufferKey(repo.id, path), { repoId: repo.id, path, content: result.content }); setText(result.content, path); }
    await refreshFiles();
    const failed = result.ingestion?.status === 'error', name = result.problem_key;
    notify(failed ? uiFormat('커밋했어요. 학습 기록은 아직 읽지 못했어요: {value1}', { value1: result.ingestion.error })
        : uiFormat(solved ? '{value1} 풀이를 기록하고 커밋했어요.' : '{value1}을 못 푼 문제로 기록했어요. 복습 예정에 올라가요.', { value1: name }), failed);
    if (solved) void contribution.solved(result.problem_key);
    if (ingestionConfirmed(result.ingestion, repo?.id)) await recommendationRemote.refresh(); else recommendationRemote.stale(); learningChanged();
    offerNext(result.problem_key);
}
action('capture-review-yes', () => finishCapture({ review: true }));
action('capture-review-no', () => finishCapture({ review: false }));
action('capture-stuck', () => finishCapture({ solved: false }));
renderCapture();

// R29 first-run survey. Answers are self-reports kept in local preferences; only `purpose` is required.
const PROFILE_SKIP = 'aldy.profile-later.v1';
const survey = installSurvey({ today: () => todayKst() });
let preferencesCache = null;
const CONFIDENCE_TEXT = { 1: '하나도 기억이 안 나요', 2: '조금 기억나요', 3: '적당한 걸로 주세요', 4: '꽤 자신 있어요', 5: '자신 있어요' };
const PURPOSE_TEXT = { coding_test: '코딩 테스트·면접 통과', contest: '대회 레이팅 올리기', fundamentals: '알고리즘 기초 다지기' };
function renderProfileSummary() {
    const p = preferencesCache?.learner_profile;
    if (!p) { $('profile-summary').textContent = uiText('모든 개념 대상 · 설문으로 목적을 정할 수 있어요'); return; }
    const days = p.target_date ? Math.ceil((Date.parse(p.target_date + 'T00:00:00+09:00') - Date.now()) / 86400000) : null;
    // Line 1: purpose · level · goal; line 2: target date (D-n) · daily minutes.
    const profileLines = [[uiText(PURPOSE_TEXT[p.purpose]), p.platform_scope === 'baekjoon' ? uiText('백준만') : null, p.self_level ? uiText('시작 레벨') + ' ' + p.self_level + ' · ' + uiText(CONFIDENCE_TEXT[p.self_level]) : null, p.goal_text], [p.target_date ? p.target_date + (days !== null && days >= 0 ? ' (D-' + days + ')' : '') : null, uiFormat('하루 {value1}분', { value1: preferencesCache.weekday_minutes })]].map(line => line.filter(Boolean).join(' · ')).filter(Boolean);
    $('profile-summary').replaceChildren(...profileLines.map(line => { const s = document.createElement('span'); s.className = 'profile-summary-line'; s.textContent = line; return s; }));
}
function fillProfileForm() {
    const p = preferencesCache?.learner_profile ?? {};
    for (const radio of $('profile-form').querySelectorAll('[name=purpose]')) radio.checked = radio.value === p.purpose;
    document.querySelectorAll('input[name="self_level"]').forEach(r => { r.checked = r.value === String(p.self_level ?? ''); }); $('profile-cf').value = p.self_ratings?.codeforces ?? ''; $('profile-ac').value = p.self_ratings?.atcoder ?? '';
    for (const radio of document.querySelectorAll('[name=platform_scope]')) radio.checked = radio.value === (p.platform_scope ?? 'all');
    $('profile-target-tier').value = p.target_tier ?? '';
    $('profile-truthful').checked = p.truthful_consent === true;
    document.querySelectorAll('input[name="break_length"]').forEach(r => { r.checked = r.value === p.break_length; });
    $('profile-last-unaided').value = p.last_unaided_solve ?? '';
    $('profile-target-cf').value = p.target_ratings?.codeforces ?? ''; $('profile-target-ac').value = p.target_ratings?.atcoder ?? '';
    $('profile-tier').value = p.solvedac_tier ?? ''; $('profile-goal').value = p.goal_text ?? ''; $('profile-date').value = p.target_date ?? ''; $('profile-minutes').value = preferencesCache?.weekday_minutes ?? 60; survey.sync();
}
function openSettingsAt(id) { if (id === 'settings-solvedac') void startPoint.loadUsage(); if (!$('settings-drawer').open) $('settings-drawer').showModal(); void loadSubmissionStatus(); selectSettingsSection(id); }
function openProfile() { fillProfileForm(); if ($('settings-drawer').open && !requestDialogClose($('settings-drawer'))) return; $('profile-dialog').showModal(); }
async function loadProfile({ prompt = false } = {}) {
    try { preferencesCache = (await request('/api/state')).preferences ?? null; } catch { return; }
    renderProfileSummary(); renderBacklog(); renderAccountStrip(preferencesCache?.platform_accounts ?? {});
    let later = false; try { later = localStorage.getItem(PROFILE_SKIP) === '1'; } catch { }
    if (prompt && preferencesCache && !preferencesCache.learner_profile && !later && !document.querySelector('dialog[open]')) openProfile();
}
$('profile-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
        const purpose = $('profile-form').querySelector('[name=purpose]:checked')?.value; if (!purpose) throw Error('공부 목적을 골라 주세요.');
        const rating = id => { const v = $(id).value.trim(); if (v === '') return null; const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 4000) throw Error('레이팅은 0~4000 사이 정수로 입력하세요.'); return n === 0 ? null : n; };
        const cf = rating('profile-cf'), ac = rating('profile-ac'), targetCf = rating('profile-target-cf'), targetAc = rating('profile-target-ac'), minutes = Number($('profile-minutes').value || 60);
        if (!Number.isInteger(minutes) || minutes < 1 || minutes > 480) throw Error('하루 공부 시간은 1~480분 사이로 입력하세요.');
        const learner_profile = { schema_version: 1, purpose, self_level: Number(document.querySelector('input[name="self_level"]:checked')?.value) || null, self_ratings: { ...(cf !== null ? { codeforces: cf } : {}), ...(ac !== null ? { atcoder: ac } : {}) },
            target_ratings: { ...(targetCf !== null ? { codeforces: targetCf } : {}),
                ...(targetAc !== null ? { atcoder: targetAc } : {}) },
            solvedac_tier: $('profile-tier').value || null, goal_text: $('profile-goal').value.trim() || null, target_date: $('profile-date').value || null, answered_at: new Date().toISOString(),
            platform_scope: document.querySelector('[name=platform_scope]:checked')?.value ?? 'all', target_tier: $('profile-target-tier').value.replace('unrated', '') || null,
            // X5 returning learners: recorded only (they do not move the start level).
            truthful_consent: $('profile-truthful').checked || null,
            break_length: document.querySelector('input[name="break_length"]:checked')?.value || null,
            last_unaided_solve: $('profile-last-unaided').value || null };
        preferencesCache = await request('/api/preferences', { method: 'PUT', body: JSON.stringify({ learner_profile, weekday_minutes: minutes, ...(preferencesCache?.backlog_reset_on ? {} : { backlog_reset_on: todayKst() }) }) });
        $('profile-dialog').close(); renderProfileSummary(); recommendationRemote.stale(); learningChanged(); notify('학습 목표를 저장했습니다. 추천에 바로 반영됩니다.');
    } catch (error) { report(error); }
});
action('profile-later', () => { try { localStorage.setItem(PROFILE_SKIP, '1'); } catch { } $('profile-dialog').close(); notify('설정 › 목표 · 설문 · 배치 테스트에서 언제든 답할 수 있어요.'); });
action('close-profile', () => { try { localStorage.setItem(PROFILE_SKIP, '1'); } catch { } $('profile-dialog').close(); });
action('profile-edit', openProfile);
// The goal line of the dashboard opens the goal tab of settings.
function openGoals() { if (document.querySelector('dialog[open]')) return; $('open-dashboard-settings').click(); selectSettingsSection('settings-profile'); renderProfileSummary(); renderBacklog(); void startPoint.load(); }
action('open-solvedac-console', () => openExternal('https://backstage.solved.ac/ko/developer/docs'));
// Pages of the homepage (docs/product.md R28, R40), in the language the app is shown in.
action('open-algorithm-guide', () => openExternal(homepageUrl('research')));
action('open-user-guide', () => openExternal(homepageUrl('guide')));
const homepageUrl = page => `https://aldy.hun-bot.dev/${{ en: 'en/', ja: 'ja/' }[getLocale()] ?? ''}${page}/`;
for (const id of ['open-privacy', 'start-open-privacy']) action(id, () => openExternal(homepageUrl('privacy')));
for (const id of ['open-terms', 'start-open-terms']) action(id, () => openExternal(homepageUrl('terms')));
// Backlog reset: earlier recommendations stop carrying over from this day; recommendations and solve records stay.
function renderBacklog() { const d = preferencesCache?.backlog_reset_on; $('backlog-summary').textContent = d ? uiFormat('{value1}부터 추천한 새 문제만 오늘로 넘어옵니다.', { value1: d }) : uiText('안 푼 새 문제는 7일까지 오늘로 넘어옵니다.'); }
action('backlog-reset', async () => { preferencesCache = await request('/api/preferences', { method: 'PUT', body: JSON.stringify({ backlog_reset_on: todayKst() }) }); renderBacklog(); learningChanged(); notify(uiText('안 푼 새 문제를 비웠습니다. 오늘 추천한 문제부터 다시 넘어옵니다.')); });
void loadProfile({ prompt: true }).then(() => startPoint.offer()).then(() => contribution.offer());

// B8 Baekjoon lane: the cache is read on open; solved.ac is called only when "추천 새로 받기" is pressed.

installLocale(document, { getItem: key => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value) });
if(!path)$('filename').textContent=uiText('왼쪽에서 파일을 고르거나 문제 추가(⌘P)로 새 풀이를 시작하세요');

window.addEventListener("aldy:locale", () => { const item = NAVIGATION.find(item => item.id === normalizeRoute(location.hash.slice(1))); $("route-label").textContent = uiText(item?.label ?? "학습 설정"); applyLayout(); renderFiles(); if(!path)$('filename').textContent=uiText('왼쪽에서 파일을 고르거나 문제 추가(⌘P)로 새 풀이를 시작하세요'); renderAccountControl(); connectionText({engine:$("connection").dataset.connected==="true"?"running":"stopped"}); });

// Settings → 캐릭터: which character the dashboard shows, and the robot's colours. Kept in this origin's storage, where
// the dashboard (character-unlocks.mjs) reads it; a change there redraws the dashboard through the storage event.
const ROBOT_NAMES = { white: '흰색', charcoal: '먹색', yellow: '노랑', mint: '민트', pink: '분홍', sky: '하늘', ice: '얼음', amber: '호박', green: '초록', violet: '보라' };
function characterPrefs() { try { return JSON.parse(localStorage.getItem(CHARACTER_PREFS) ?? '{}') ?? {}; } catch { return {}; } }
function saveCharacter(patch) {
    const next = { ...characterPrefs(), ...patch }; delete next.on;
    try { localStorage.setItem(CHARACTER_PREFS, JSON.stringify(next)); } catch { }
    renderCharacterSettings(); companionDock.paint(); frame.contentWindow?.dispatchEvent(new StorageEvent('storage', { key: CHARACTER_PREFS }));
}
let preview = null; // the Live2D preview's controls
function renderCharacterSettings() {
    const prefs = characterPrefs(), chosen = CHARACTERS.includes(prefs.character) ? prefs.character : prefs.on === false ? 'off' : 'live2d';
    for (const b of document.querySelectorAll('#character-choice [data-character]')) b.setAttribute('aria-checked', String(b.dataset.character === chosen));
    $('robot-colours').hidden = chosen !== 'robot'; $('live2d-dress').hidden = chosen !== 'live2d';
    if (chosen === 'live2d') renderDress(normalizePrefs(prefs, loadDraws().owned));
    const swatches = (box, colours, key, fallback) => box.replaceChildren(...Object.entries(colours).map(([id, colour]) => {
        const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.id = id;
        b.setAttribute('aria-checked', String((prefs[key] ?? fallback) === id));
        const dot = document.createElement('i'); dot.style.background = colour; b.append(dot, document.createTextNode(uiText(ROBOT_NAMES[id])));
        b.addEventListener('click', () => saveCharacter({ [key]: id })); return b;
    }));
    swatches($('robot-frames'), ROBOT_FRAMES, 'frame', 'white'); swatches($('robot-leds'), ROBOT_LEDS, 'led', 'ice');
    // the robot head as the dashboard draws it, in the chosen colours
    // the robot head as the status bar draws it, in the chosen colours and face; its faces open by draws like her looks
    if (chosen === 'robot') {
        const open = normalizePrefs(prefs, loadDraws().owned);
        $('robot-preview').innerHTML = robotHead({ face: robotFaceName(open.robotFace), frame: open.frame, led: open.led, id: 'settings' });
        $('robot-faces').replaceChildren(itemGroup('robotFace', '표정', open));
    }
}
for (const b of document.querySelectorAll('#character-choice [data-character]')) b.addEventListener('click', () => saveCharacter({ character: b.dataset.character }));
renderCharacterSettings();

// One kind of item as chips: open ones pick it, locked ones show their rarity and the chance of the next draw.
function itemGroup(kind, title, prefs) {
    const wrap = document.createElement('div'); wrap.className = 'companion-group';
    const head = document.createElement('p'); head.className = 'companion-group-title'; head.textContent = uiText(title);
    const chips = document.createElement('div'); chips.className = 'companion-chips';
    for (const item of CHARACTER_ITEMS.filter(i => i.kind === kind)) {
        const owned = loadDraws().owned, open = itemOpen(item, owned), b = document.createElement('button');
        b.type = 'button'; b.className = 'companion-chip'; b.dataset.kind = kind; b.dataset.id = item.id;
        b.setAttribute('aria-pressed', String(prefs[kind] === item.id));
        if (kind === 'hair') { const dot = document.createElement('i'); dot.className = 'companion-swatch'; dot.style.background = HAIR_SWATCH[item.id]; b.append(dot); }
        const name = document.createElement('span'); name.textContent = uiText(item.name); b.append(name);
        if (!open) {
            b.disabled = true; b.append(icon('lock')); const days = document.createElement('span'); days.className = 'companion-days';
            days.textContent = uiText(RARITY[item.rarity].name); b.append(days);
            b.title = uiFormat('추첨으로 열려요 · 다음 추첨에서 {value1}%', { value1: drawChance(item, owned).toFixed(1) });
        } else b.addEventListener('click', () => saveCharacter({ [kind]: item.id }));
        chips.append(b);
    }
    wrap.append(head, chips); return wrap;
}

// Dress-up (Live2D): open items can be picked and show on the preview at once; locked ones show the days that open them.
function renderDress(prefs) {
    if (!preview && $('settings-drawer').open) {
        preview = import(new URL('/character.mjs', location.href).href).then(m => m.createCharacter($('character-preview'), prefs)).catch(() => null);
    }
    preview?.then(api => { if (!api) return; api.setFace(prefs.face, true); api.setHair(prefs.hair, true); void api.setOutfit(prefs.outfit, true); });
    const group = (kind, title) => itemGroup(kind, title, prefs);
    // 경례 comes with the lab coat: open once the coat is open, usable while she wears it
    const coat = CHARACTER_ITEMS.find(i => i.id === 'labcoat'), acts = document.createElement('div'); acts.className = 'companion-group';
    const actHead = document.createElement('p'); actHead.className = 'companion-group-title'; actHead.textContent = uiText('동작');
    const actChips = document.createElement('div'); actChips.className = 'companion-chips';
    const salute = document.createElement('button'); salute.type = 'button'; salute.className = 'companion-chip'; salute.dataset.action = 'salute';
    const coatOpen = itemOpen(coat, loadDraws().owned), worn = prefs.outfit === 'labcoat';
    salute.append(document.createTextNode(uiText('경례'))); salute.disabled = !coatOpen || !worn;
    if (!coatOpen) salute.append(icon('lock'));
    const note = document.createElement('span'); note.className = 'companion-days';
    note.textContent = coatOpen ? (worn ? '' : uiText('연구원 가운을 입으면')) : uiText('연구원 가운이 열리면'); salute.append(note);
    salute.addEventListener('click', () => preview?.then(api => api?.salute()));
    actChips.append(salute); acts.append(actHead, actChips);
    $('character-items').replaceChildren(group('face', '표정'), group('hair', '머리 색'), group('outfit', '옷'), acts);
}
// the preview loads once the tab is shown (the settings drawer opens often without it)
$('settings-drawer').addEventListener('toggle', () => { if ($('settings-drawer').open) renderCharacterSettings(); });
$('tab-settings-character').addEventListener('click', () => renderCharacterSettings());
// a draw on the dashboard opens an item: the open tab shows it at once
window.addEventListener('storage', event => { if (event.key !== DRAWS_KEY) return; companionDock.paint(); if ($('settings-drawer').open) renderCharacterSettings(); });
