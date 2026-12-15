import {mountRecommendationRemote, ingestionConfirmed, studyMarkdownFiles} from './recommendation-remote.mjs';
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
import { configureDialog, markDialogSaved, requestDialogClose } from '../../hosted/public/overlays.mjs';
import { installSurvey } from './profile-survey.mjs';
import { applyLearningShell, createNavigation, NAVIGATION, icon } from '../../hosted/public/ui.mjs';
import { workspaceEvents, activeAttempts, outcomeText } from '../../hosted/public/workspace-data.mjs';
import { topicLabel } from '../../hosted/public/analytics-data.mjs';
import { suggestConcepts, problemCodeBlock, problemNotes, CONCEPT_KEYWORDS } from '../../hosted/mastery/concept-suggest.mjs';
import { createAccountRestorer, accountErrorMessage } from './account-session.mjs';
import { normalizeLayout, startupLayout, normalizeRoute, validatedProblem, problemFromUrl } from './layout-state.mjs';
import { installProblemPane } from './problem-view.mjs';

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
const editor = new EditorView({
    state: EditorState.create({
        doc: '', extensions: [
            lineNumbers(), highlightActiveLine(), history(), keymap.of([...defaultKeymap, ...historyKeymap]), editorHighlighting(), EditorView.lineWrapping, language.of(python()),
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
    clearTimeout(noticeTimer); const notice = $('notice'); notice.dataset.source = source; (document.querySelector('dialog[open]') ?? document.body).append(notice); notice.hidden = false; notice.replaceChildren(document.createTextNode(message)); notice.classList.toggle('error', error);
    if (error) { const dismiss = document.createElement('button'); dismiss.type = 'button'; dismiss.className = 'notice-dismiss'; dismiss.setAttribute('aria-label', uiText('오류 안내 닫기')); const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); const cross = document.createElementNS(svg.namespaceURI, 'path'); cross.setAttribute('d', 'M6 6l12 12M18 6 6 18'); svg.append(cross); dismiss.append(svg); dismiss.addEventListener('click', () => { notice.hidden = true; }); notice.append(dismiss); }
    else noticeTimer = setTimeout(() => { notice.hidden = true; notice.textContent = ''; }, 3500);
}
function report(error) { const message = error.message || String(error); if (/OS credential|Keychain/i.test(message)) notify(accountErrorMessage(error), true, 'account'); else notify(message, true); }
function clearAccountNotice() { if ($('notice').dataset.source === 'account') { clearTimeout(noticeTimer); $('notice').hidden = true; $('notice').replaceChildren(); } }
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
  const glyphs={'toggle-explorer':'panel','open-today':'file','open-problem':'plus','save':'save','refresh-files':'refresh','connect-repository':'link',
    'start-github-sign-in':'github','start-github-sign-out':'logout','capture-open':'external','capture-solved':'check','capture-wrong':'close','capture-cancel':'close','capture-review-yes':'review','capture-review-no':'check',
    'open-all-records':'search','preview':'eye','commit':'commit','sync':'download','push':'upload'};
  const decorate=(b,name)=>{if(!b||b.querySelector(':scope>.ui-icon'))return;
    if(b.dataset.uiPhrase){const label=document.createElement('span');label.dataset.uiPhrase=b.dataset.uiPhrase;label.textContent=b.textContent;delete b.dataset.uiPhrase;b.replaceChildren(label);}
    b.classList.remove('text-control','sync-action');b.classList.add('workspace-action');b.prepend(icon(name));};
  for(const [id,name] of Object.entries(glyphs))decorate($(id),name);
  for(const b of document.querySelectorAll('#workspace-start [data-pick]'))decorate(b,'folder');
  for(const [start,name] of [['register','link'],['clone','download'],['create','plus']])decorate(document.querySelector(`#workspace-start [data-start=${start}] button[type=submit]`),name);
}
const recommendationRemote = mountRecommendationRemote($('recommendation-remote'), {load:()=>request('/api/journal'), translate:uiText});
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
const catalogLabel = document.createElement('span'); catalogLabel.id = 'app-catalog'; catalogLabel.className = 'app-version app-catalog'; catalogLabel.hidden = true; versionLabel.before(catalogLabel);
// Footer: the catalog the engine recommends from, next to the app version.
async function loadFooterCatalog() { try { const info = await request('/api/local/catalog-info'); catalogLabel.hidden = false; catalogLabel.textContent = info.available ? uiFormat('카탈로그 {value1}', { value1: info.version }) : uiText('카탈로그 없음 · 풀이 기록으로 추천'); catalogLabel.title = info.available ? uiFormat('학습 카탈로그 {value1} · 문제 {value2}개 · 개념 {value3}개', { value1: info.version, value2: Number(info.problems).toLocaleString(), value3: Number(info.concepts).toLocaleString() }) : ''; } catch { catalogLabel.hidden = true; } }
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
let lastAccounts = {}, solvedacKeyStored = null; // keychain state of the solved.ac app key (null = unknown / browser preview)
function renderAccountStrip(accounts = lastAccounts) {
    lastAccounts = accounts ?? {};
    accountStrip.replaceChildren(...ACCOUNT_PLATFORMS.map(([key, name]) => {
        const b = document.createElement('span'); b.className = 'platform-account is-static'; b.dataset.platform = key; const handle = accounts[key];
        b.dataset.connected = String(Boolean(handle));
        const label = document.createElement('span'); label.className = 'platform-account-name'; label.textContent = name + ':';
        const value = document.createElement('span'); value.className = 'platform-account-handle'; value.textContent = handle || '—';
        b.append(label, value); b.title = handle ? name + ' · ' + handle : uiText('설정 › 플랫폼 제출 가져오기에서 입력');
        if (key === 'solvedac' && solvedacKeyStored !== null) { const k = document.createElement('span'); k.className = 'platform-account-key'; k.dataset.stored = String(solvedacKeyStored); k.textContent = uiText(solvedacKeyStored ? 'solved.ac 키 저장됨' : 'solved.ac 키 없음'); b.append(k); b.title += ' · ' + uiText(solvedacKeyStored ? 'solved.ac 키가 키체인에 저장되어 있어요' : '설정 › 앱 정보에서 solved.ac 키를 저장하면 백준 추천을 받아요'); }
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
action('open-dashboard-settings', () => { $('settings-drawer').showModal(); void loadSubmissionStatus(); void loadCatalogInfo(); });
function updateNavigation(view) {
    const learningShell = applyLearningShell(document.documentElement, view);
    window.algorithmNativeAuth?.appearance?.(learningShell ? 'light' : appearance.get()).catch(report);
    // 학습 계획 (legacy settings route) lives under 학습 관리 (analytics).
    const menuRoute = view === 'settings' ? 'analytics' : view;
    for (const button of document.querySelectorAll('[data-dashboard-route]')) button.setAttribute('aria-current', button.dataset.dashboardRoute === menuRoute ? 'page' : 'false'); currentTopRoute = view; queueFit();
    for (const button of $('desktop-navigation').querySelectorAll('[data-view],[data-route]')) { const id = button.dataset.view ?? button.dataset.route; button.title = NAVIGATION.find(item => item.id === id)?.label ?? id; button.setAttribute('aria-current', id === view ? 'page' : 'false'); button.classList.toggle('active', id === view); }
    const item = NAVIGATION.find(item => item.id === view); $('route-label').textContent = uiText(item?.label ?? '학습 설정');
}
function navigate(value, { notifyFrame = true, legacy = false } = {}) {
    const view = normalizeRoute(value);
    if (view === 'settings') { if (legacy) { route = 'settings'; $('workspace').hidden = false; $('tools').hidden = true; updateNavigation('settings'); if (notifyFrame) frame.contentWindow?.postMessage({ type: 'algorithm-navigate', view: 'today' }, location.origin); } else $('settings-drawer').showModal(); return; }
    route = view; $('workspace').hidden = view === 'workspace'; $('tools').hidden = view !== 'workspace'; updateNavigation(view);
    window.history.replaceState(null, '', '#' + view);
    if (view === 'workspace') { recommendationRemote.ensure(); applyLayout(); editor.requestMeasure(); return; }
    if (notifyFrame) frame.contentWindow?.postMessage({ type: 'algorithm-navigate', view: legacy ? value : view }, location.origin);
}
frame.addEventListener('load', () => { if (route !== 'workspace') frame.contentWindow.postMessage({ type: 'algorithm-navigate', view: route }, location.origin); });
action('tools-tab', () => navigate('workspace')); action('workspace-tab', () => navigate('calendar'));
action('open-settings', () => { $('settings-drawer').showModal(); void loadSubmissionStatus(); void loadCatalogInfo(); }); action('connect-repository', () => { $('settings-drawer').close(); navigate('workspace'); $('workspace-start').querySelector('input')?.focus(); });
{const label=document.createElement('span');label.dataset.uiPhrase='닫기';label.textContent=uiText('닫기');$('close-settings').replaceChildren(icon('close'),label);$('close-settings').classList.add('labelled-close');}
$('settings-drawer').querySelectorAll('.panel-note br').forEach(br=>br.replaceWith(document.createTextNode(' ')));
const settingsTabs=[...document.querySelectorAll('[data-settings-target]')];
const settingsGlyphs={'settings-repository':'code','submission-sync':'external','settings-updates':'building','settings-profile':'flag'};
// Four tabs; light sections share a tab so the dialog keeps one size and only its content changes.
const SETTINGS_GROUPS={'settings-repository':['settings-repository','settings-account'],'settings-profile':['settings-profile','submission-sync'],'settings-updates':['settings-catalog','settings-solvedac','settings-updates','settings-legal']};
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
    tab.addEventListener('click',()=>selectSettingsSection(id));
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
    $('update-check').disabled = !state.updates?.configured; $('update-status').textContent = uiText(state.updates?.configured ? '업데이트 채널 설정됨' : '서명된 업데이트 채널은 설정 후 쓸 수 있습니다.');
    const selectedCatalog = $('catalogs').value; $('catalogs').replaceChildren(...(state.catalogs ?? []).map(version => { const option = document.createElement('option'); option.value = version; option.textContent = version; return option; })); if ([...$('catalogs').options].some(o => o.value === selectedCatalog)) $('catalogs').value = selectedCatalog;
    const noCatalog = !$('catalogs').options.length; $('catalog-state').hidden = !noCatalog; $('use-catalog').disabled = noCatalog; $('catalogs').disabled = noCatalog; if (noCatalog) $('catalogs').append(new Option('설치된 카탈로그 0개', ''));
    const previous = selectRepoId ?? repo?.id; $('repositories').replaceChildren(...repos.map(r => { const option = document.createElement('option'); option.value = r.id; option.textContent = r.path.split(/[\\/]/).filter(Boolean).at(-1); option.title = r.path; return option; }));
    repo = repos.find(r => r.id === previous) ?? repos[0] ?? null; if (repo) { $('repositories').value = repo.id; $('repo-path').value = repo.path; $('sync-enabled').checked = Boolean(repo.sync); $('repo-branch').textContent = repo.path.split(/[\\/]/).at(-1); }
    connectionText(state); await refreshFiles();
}
$('repositories').addEventListener('change', async () => { try { await flushDraft(); repo = repos.find(r => r.id === $('repositories').value); $('repo-path').value = repo?.path ?? ''; path = null; setText('', '왼쪽에서 파일을 고르거나 문제 추가(⌘P)로 새 풀이를 시작하세요'); $('sync-enabled').checked = Boolean(repo.sync); $('repo-branch').textContent = repo.path.split(/[\\/]/).at(-1); await refreshFiles(); } catch (error) { report(error); } });
$('repository-form').addEventListener('submit', async event => { event.preventDefault(); try { const result = await command($('repo-operation').value, { path: $('repo-path').value, url: $('clone-url').value }); await refreshState({ selectRepoId: result.id }); $('settings-drawer').close(); navigate('workspace'); notify('저장소를 연결했습니다.'); } catch (error) { report(error); } });
function showDaily(result, line) { path = result.relative; buffers.set(bufferKey(repo.id, path), { repoId: repo.id, path, content: result.content }); setText(result.content, path); $('commit-paths').value = path; if (line) { const target = editor.state.doc.line(Math.min(line, editor.state.doc.lines)); editor.dispatch({ selection: { anchor: target.from }, scrollIntoView: true }); editor.focus(); } }
async function openToday(folder = dailyFolder) { await flushDraft(); const result = await command('daily-open', { repoId: selected(), date: todayKst(), folder }); showDaily(result, result.content.split(/\r?\n/).length); navigate('workspace'); await refreshFiles(); if (result.created) notify(result.relative + ' 파일을 만들었습니다.'); }
action('open-today', () => openToday());
$('problem-form').addEventListener('submit', async event => { event.preventDefault(); try { const problem = problemFromUrl($('problem-url').value); $('platform').value = problem.platform; $('problem-id').value = problem.id; await flushDraft(); const folder = problem.platform; dailyFolder = folder; try { localStorage.setItem('aldy.daily-folder', folder); } catch { } const result = await command('daily-add', { repoId: selected(), date: todayKst(), folder, url: problem.url, title: $('problem-title').value.trim() || problem.title, language: $('language').value }); showDaily(result, result.line); $('problem-dialog').close(); navigate('workspace'); await refreshFiles(); startCapture({ ...problem, folder, date: todayKst(), relative: result.relative, repoId: repo.id }); notify(result.added ? '오늘 기록에 문제를 추가했습니다.' : '이미 오늘 기록에 있는 문제입니다.'); } catch (error) { report(error); } });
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
        for (const attempt of attempts) { const row = document.createElement('div'); row.className = 'code-history-row'; const date = document.createElement('time'); date.textContent = attempt.date; const name = document.createElement('strong'); name.textContent = attempt.title ?? attempt.problem_key; name.title = attempt.problem_key; const outcome = document.createElement('span'); outcome.textContent = outcomeText(attempt); const duration = document.createElement('span'); duration.textContent = uiText(attempt.self_seconds != null ? attempt.self_seconds + '초' : attempt.self_minutes != null ? attempt.self_minutes + '분' : '시간 미기록'); row.append(date, name, outcome, duration); box.append(row); }
    } catch { if (requestId === historyRequest) box.textContent = uiText('기록 불러오기가 실패했습니다. 문제 탐색에서 다시 확인하세요.'); }
}
action('open-all-records', () => navigate('explorer'));
function commitInput() { return { repoId: selected(), paths: $('commit-paths').value.split('\n').map(value => value.trim()).filter(Boolean), message: $('commit-message').value }; }
action('preview', async () => { const result = await command('preview', commitInput()); $('diff').textContent = [result.tracked, ...result.untracked.map(file => '--- /dev/null\n+++ ' + file.path + '\n' + file.content.split('\n').map(line => '+' + line).join('\n'))].filter(Boolean).join('\n'); setPanel('git'); });
action('commit', async () => { const result = await command('commit', commitInput()); $('diff').textContent = uiText('커밋: ' + result.commit + (result.ingestion?.status === 'error' ? '\n학습 기록 수집 실패: ' + result.ingestion.error : '\n학습 기록 수집 요청 완료')); notify(result.ingestion?.status === 'error' ? '커밋 완료 · 학습 기록 수집 실패: ' + result.ingestion.error : '선택한 파일을 커밋했습니다.', result.ingestion?.status === 'error'); if (ingestionConfirmed(result.ingestion, repo?.id)) await recommendationRemote.refresh(); else recommendationRemote.stale(); frame.contentWindow.location.reload(); await refreshFiles(); });
$('sync-enabled').addEventListener('change', () => { if (repo) command('sync-setting', { repoId: selected(), enabled: $('sync-enabled').checked }).catch(report); else { $('sync-enabled').checked = false; notify('저장소를 먼저 연결하세요.', true); } });
action('sync', async () => { const b = $('sync'); b.setAttribute('aria-busy', 'true'); b.disabled = true; try { notify('동기화: ' + (await command('sync', { repoId: selected() })).state); } finally { b.removeAttribute('aria-busy'); b.disabled = false; } });
action('push', async () => { notify('Push: ' + (await command('push', { repoId: selected() })).state); });
action('use-catalog', async () => { if (!$('catalogs').value) throw Error('카탈로그를 설치하면 여기에 표시됩니다.'); await command('catalog', { version: $('catalogs').value }); void loadFooterCatalog(); frame.contentWindow.location.reload(); notify('카탈로그를 선택했습니다.'); });

const nativeAuth = globalThis.algorithmNativeAuth;
const problemPane = installProblemPane({ $, native: nativeAuth, navigate, uiText, report });
// Footer: memory of the whole app (window, learning engine, web content), refreshed every 5 s while visible.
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
void loadMemory(); setInterval(() => void loadMemory(), 5000); document.addEventListener('visibilitychange', () => void loadMemory());
// solved.ac key: saved to / removed from the OS keychain by the native shell; the engine reads it on each BOJ request.
async function refreshSolvedacKey() {
    const status = $('solvedac-key-status'), form = $('solvedac-key-form');
    if (!nativeAuth?.solvedacKeyStatus) { status.textContent = uiText('브라우저 미리보기에서는 .env의 SOLVED_AC_CLIENT_ID · SOLVED_AC_CLIENT_SECRET을 씁니다.'); form.dataset.unavailable = ''; for (const control of form.elements) control.disabled = true; return; }
    try { const stored = await nativeAuth.solvedacKeyStatus(); solvedacKeyStored = Boolean(stored); renderAccountStrip(); status.textContent = uiText(stored ? '키체인에 저장됨 · 대시보드의 추천 새로 받기에서 바로 씁니다.' : '키를 저장하면 대시보드에서 백준 추천을 받을 수 있어요.'); $('solvedac-key-delete').disabled = !stored; }
    catch { status.textContent = uiText('키체인을 읽지 못했어요. 앱을 다시 열어 주세요.'); }
}
$('solvedac-key-form').addEventListener('submit', async event => { event.preventDefault(); if (!nativeAuth?.solvedacKeySave) return;
    try { await nativeAuth.solvedacKeySave($('solvedac-client-id').value, $('solvedac-client-secret').value); $('solvedac-client-id').value = ''; $('solvedac-client-secret').value = ''; markDialogSaved($('settings-drawer'), $('solvedac-client-id'), $('solvedac-client-secret')); }
    catch { $('solvedac-key-status').textContent = uiText('키를 저장하지 못했어요. 두 값을 다시 확인해 주세요.'); return; }
    await refreshSolvedacKey(); });
$('solvedac-key-delete').addEventListener('click', async () => { if (!nativeAuth?.solvedacKeyDelete) return; try { await nativeAuth.solvedacKeyDelete(); } catch {} await refreshSolvedacKey(); });
void refreshSolvedacKey(); void loadFooterCatalog();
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
function renderAccount() {
    renderAccountControl();
    const signedIn = Boolean(githubAccount), canSignIn = Boolean(nativeAuth && builtInClient);
    $('start-github-sign-in').hidden = signedIn || !canSignIn; $('start-github-sign-out').hidden = !signedIn;
    $('start-github-status').textContent = uiText(signedIn ? uiFormat("@{value1} 계정으로 로그인됨 · 저장소 {value2}개", {value1: githubAccount.login, value2: githubAccount.repositories.length}) : canSignIn ? '로그인하면 내 저장소 목록에서 고르거나 GitHub에 새 비공개 저장소를 만들 수 있어요. 컴퓨터에 이미 Git 인증(GitHub Desktop, gh, 키체인)이 있으면 그것으로도 가져오기와 Push가 됩니다.' : '컴퓨터의 Git 인증(GitHub Desktop, gh, 키체인)으로 가져오기와 Push가 됩니다.');
    const clone = document.querySelector('[data-start=clone]'), select = clone.elements.repository; select.closest('label').hidden = !signedIn;
    if (signedIn) { select.replaceChildren(new Option('저장소 선택…', ''), ...githubAccount.repositories.map(r => new Option(`${r.fullName}${r.private ? ' · 비공개' : ''}`, r.cloneUrl))); }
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
        const code = document.createElement('strong'), link = document.createElement('a'), hint = document.createElement('span'); code.textContent = flow.user_code; link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = uiText('GitHub에서 코드 입력 ↗'); hint.className = 'panel-note'; hint.textContent = uiText('브라우저에서 이 코드를 입력하고 승인하세요.');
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
const folderName = value => value.trim().replace(/[\\/]+$/, '').split(/[\\/]/).at(-1) ?? '';
for (const form of document.querySelectorAll('[data-start]')) {
    for (const button of form.querySelectorAll('[data-pick]')) { button.hidden = !picker; button.addEventListener('click', async () => { try { const folder = await picker(); if (folder) { form.elements[button.dataset.pick].value = folder; form.dispatchEvent(new Event('input')); } } catch (error) { report(error); } }); }
    if (form.dataset.start === 'clone') { form.elements.repository.addEventListener('change', () => { if (form.elements.repository.value) { form.elements.url.value = form.elements.repository.value; form.dispatchEvent(new Event('input')); } }); form.addEventListener('input', () => { const target = cloneTarget(form); form.querySelector('[data-target]').textContent = uiText(target ? '저장 위치: ' + target : ''); }); }
    form.addEventListener('submit', async event => {
        event.preventDefault(); const button = form.querySelector('[type=submit]'); button.disabled = true; try {
            const operation = form.dataset.start, target = operation === 'clone' ? cloneTarget(form) : form.elements.path.value.trim(); if (!target) throw Error('GitHub 주소와 저장할 위치를 확인하세요.');
            let remote = null; if (operation === 'create' && githubAccount && form.elements.github.checked) { const created = await nativeAuth.githubCreateRepository({ name: folderName(target), private: true }); remote = created.cloneUrl; notify(uiFormat("GitHub에 {value1} 저장소를 만들었습니다.", {value1: created.fullName})); }
            const result = await command(operation, { path: target, url: form.elements.url?.value.trim(), ...(remote ? { remote } : {}) }); await refreshState({ selectRepoId: result.id });
            notify(operation === 'clone' ? '저장소를 복제해 연결했습니다.' : remote ? '새 저장소를 만들고 GitHub 원격을 연결했습니다. 첫 커밋 후 Git 패널에서 Push하세요.' : '저장소를 연결했습니다.');
        } catch (error) { report(error); } finally { button.disabled = false; }
    });
}
action('github-sign-out', async () => { if (accountBusy) return; accountRestorer.invalidate(); accountBusy = true; accountError = ''; renderAccountControl(); try { await nativeAuth.signOut(); $('github-device').replaceChildren(); const result = await refreshAuth(); if (result.status === 'signed_out') notify('GitHub에서 로그아웃했습니다.'); } catch (error) { accountState = 'unavailable'; accountError = 'Logout을 눌러 로그아웃을 다시 시도하세요.'; } finally { accountBusy = false; renderAccountControl(); } });
action('update-check', async () => { const result = await command('update-check'); $('update-status').textContent = result.status + ' · ' + result.version; $('update-stage').disabled = result.status !== 'update_available'; });
action('update-stage', async () => { const result = await command('update-stage', { confirmed: true }); $('update-status').textContent = uiText('다운로드 검증 완료 · ' + result.version + ' · 설치 전'); $('update-stage').disabled = true; notify('서명과 해시를 검증한 업데이트 파일을 저장했습니다. 설치는 직접 실행해 주세요.'); });


window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
    if (event.data?.type === 'algorithm-route-changed') { const value = normalizeRoute(event.data.view); if (value === 'settings' && route !== 'workspace') navigate('today', { notifyFrame: false, legacy: true }); else if (value !== 'workspace' && route !== 'workspace') navigate(value, { notifyFrame: false }); return; }
    if (event.data?.type === 'algorithm-open-settings') { $('settings-drawer').showModal(); void loadSubmissionStatus(); return; }
    if (event.data?.type !== 'algorithm-open-problem') return; const problem = validatedProblem(event.data.problem); if (!problem) return;
    navigate('workspace'); $('platform').value = problem.platform; $('problem-id').value = problem.id; $('problem-url').value = problem.url; $('problem-title').value = problem.title ?? ''; if (repo) $('problem-form').requestSubmit(); else notify('풀이 저장소를 먼저 연결한 뒤 문제를 열어주세요.');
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
setInterval(() => request('/desktop/api/state').then(connectionText).catch(() => { connectionText({engine:'disconnected'}); }), 3000);
if (!/Mac/.test(navigator.platform)) for (const key of document.querySelectorAll('kbd')) key.textContent = key.textContent.replaceAll('⌘', 'Ctrl');
applyLayout(); navigate(location.hash.slice(1) || 'dashboard'); refreshState().catch(report); refreshAuth().catch(report);

// Platform submission capture (specs/submission-capture S6-S7). Network only when the user presses 동기화.
const SYNC_STATE = { ok: '완료', partial: '일부만 가져옴', error: '실패' };
function syncLine(info) {
    const counts = uiFormat("저장된 제출 {value1}개 (정답 {value2})", {value1: info.counts.submissions, value2: info.counts.accepted});
    if (!info.last) return counts + ' · 동기화 전';
    const at = new Date(info.last.recorded_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' });
    return uiFormat("{value1} {value2} · 새 제출 {value3}개 · {value4}{value5}", {value1: at, value2: SYNC_STATE[info.last.status] ?? info.last.status, value3: info.last.fetched, value4: counts, value5: info.last.status === 'ok' ? '' : ' · ' + (info.last.detail ?? '')});
}
async function loadCatalogInfo() {
    // Numbers first (aligned stat cells), then what the catalog holds (one fact per line), then its concepts.
    const box = $('catalog-info'), el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    box.replaceChildren();
    const stat = (label, value, note) => { const cell = el('div', 'catalog-stat'); cell.append(el('dt', '', uiText(label)), el('dd', 'catalog-stat-value', value)); if (note) cell.append(el('dd', 'catalog-stat-note', note)); box.append(cell); return cell; };
    try {
        const info = await request('/api/local/catalog-info');
        if (!info.available) { stat('사용 중', uiText('카탈로그 0개 · 풀이 기록은 그대로 쓸 수 있어요')); return; }
        const names = { codeforces: 'Codeforces', atcoder: 'AtCoder', leetcode: 'LeetCode', baekjoon: '백준' }, fmt = n => Number(n).toLocaleString();
        stat('문제', fmt(info.problems), Object.entries(info.by_platform).sort((a, b) => b[1] - a[1]).map(([k, v]) => (names[k] ?? k) + ' ' + fmt(v)).join(' · '));
        stat('개념', fmt(info.concepts));
        stat('사용 중', info.version, info.built_at ? String(info.built_at).slice(0, 10) : null);
        // Details (concepts × platform, difficulty bands) live in 학습 관리 › 학습 카탈로그.
        const more = el('button', 'text-control catalog-more', uiText('학습 관리 › 학습 카탈로그에서 자세히 보기 ›')); more.type = 'button';
        more.addEventListener('click', () => { $('settings-drawer').close(); navigate('today', { legacy: true }); frame.contentWindow?.postMessage({ type: 'algorithm-navigate', view: 'catalog' }, location.origin); });
        $('catalog-more-slot').replaceChildren(more);
    } catch { stat('사용 중', uiText('정보를 불러오지 못했어요')); }
}
async function loadSubmissionStatus() {
    try { const status = await command('submissions-status'); if (preferencesCache) preferencesCache.platform_accounts = { ...(preferencesCache.platform_accounts ?? {}), ...status.accounts }; renderAccountStrip(preferencesCache?.platform_accounts ?? status.accounts ?? {}); if (preferencesCache?.platform_accounts?.solvedac && !$('handle-solvedac').value) $('handle-solvedac').value = preferencesCache.platform_accounts.solvedac; for (const [platform, info] of Object.entries(status.platforms)) { const input = $('handle-' + platform); if (input && !input.value && info.handle) input.value = info.handle; const line = document.querySelector(`[data-sync-status="${platform}"]`); if (line) { line.textContent = syncLine(info); line.title = line.textContent; } } }
    catch (error) { $('submission-result').textContent = uiText('제출 상태 읽기 실패: ' + error.message); }
}
let pendingSubmissionLog = false;
async function writeSubmissionLog(confirmed) {
    if (!repo) { $('submission-result').textContent = uiText('저장소를 연결하면 가져온 제출을 기록 파일에 추가합니다.'); return; }
    const result = await command('submissions-log', { repoId: repo.id, confirmed });
    const skipped = result.skipped_drafts?.length ? uiFormat(" · 편집 중이라 건너뜀: {value1}", {value1: result.skipped_drafts.join(', ')}) : '';
    if (result.needsConfirmation) { pendingSubmissionLog = true; $('submission-confirm-text').textContent = uiText(uiFormat("기록 파일 {value1}개에 {value2}행을 추가합니다. 기존 행은 그대로 두고, 커밋은 Git 패널에서 직접 합니다.{value3}", {value1: result.files, value2: result.rows, value3: skipped})); $('submission-confirm').hidden = false; return; }
    pendingSubmissionLog = false; $('submission-confirm').hidden = true;
    $('submission-result').textContent = uiText((result.rows ? uiFormat("기록 파일 {value1}개에 {value2}행을 추가했습니다. Git 패널에서 커밋하세요.", {value1: result.files, value2: result.rows}) : '기록 파일이 최신입니다.') + skipped);
    if (result.rows) { await refreshFiles(); if (repo && path && result.paths.includes(path)) { const r = await command('read', { repoId: repo.id, path }); const content = r.draft?.content ?? r.content; buffers.set(bufferKey(repo.id, path), { repoId: repo.id, path, content }); setText(content, path); } }
}
document.querySelectorAll('[data-sync-platform]').forEach(button => button.addEventListener('click', async () => {
    const platform = button.dataset.syncPlatform, handle = $('handle-' + platform).value.trim();
    if (!handle) { $('submission-result').textContent = uiText('핸들을 먼저 입력하세요.'); return; }
    button.disabled = true; button.setAttribute('aria-busy', 'true'); $('submission-result').textContent = uiText(uiFormat("{value1} 제출을 가져오는 중…", {value1: platform === 'codeforces' ? 'Codeforces' : 'AtCoder'}));
    try { const result = await command('submissions-sync', { platform, handle }); $('submission-result').textContent = uiText(uiFormat("{value1} · 새 제출 {value2}개{value3}", {value1: SYNC_STATE[result.status] ?? result.status, value2: result.fetched, value3: result.status === 'ok' ? '' : ' · ' + (result.detail ?? '')})); await loadSubmissionStatus(); if (result.status !== 'error') { markDialogSaved($('settings-drawer'), $('handle-' + platform)); await writeSubmissionLog(false); frame.contentWindow.location.reload(); } }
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

// B10 capture: "문제 열기" starts the timer, "맞았어요" fills today's row and commits that file (R19, R21).
// "틀렸어요" pauses the timer and counts an attempt; the row keeps an empty result (unfinished, never a failure) until
// a later "맞았어요" records the accumulated time.
const CAPTURE_KEY = 'aldy.capture.v1';
let capture = null, captureTick = null;
try { const saved = JSON.parse(localStorage.getItem(CAPTURE_KEY) || 'null'); if (saved && validatedProblem(saved) && /^\d{4}-\d{2}-\d{2}$/.test(saved.date)) capture = saved; } catch { }
const elapsedMs = () => (capture?.spentMs ?? 0) + (capture?.startedAt ? Date.now() - capture.startedAt : 0);
const elapsedMinutes = () => capture?.startedAt || capture?.spentMs ? Math.max(1, Math.ceil(elapsedMs() / 60000)) : null;
function persistCapture() { try { if (capture) localStorage.setItem(CAPTURE_KEY, JSON.stringify(capture)); else localStorage.removeItem(CAPTURE_KEY); } catch { } }
function renderCapture() {
    $('capture-bar').hidden = !capture; clearInterval(captureTick); if (!capture) { $('capture-review').hidden = true; return; }
    const names = { leetcode: 'LeetCode', codeforces: 'Codeforces', atcoder: 'AtCoder', baekjoon: '백준' };
    $('capture-title').textContent = names[capture.platform] + ' ' + (capture.title && capture.title !== capture.id ? capture.id + ' · ' + capture.title : capture.id);
    const clock = () => { const s = Math.floor(elapsedMs() / 1000); return Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
    const tick = () => {
        if (capture?.startedAt) { $('capture-timer').textContent = clock() + (capture.attempts ? ' · ' + uiFormat('시도 {value1}회', { value1: capture.attempts }) : ''); return; }
        $('capture-timer').textContent = capture?.attempts ? uiFormat('시도 {value1}회 · 누적 {value2} · 문제 열기로 이어서 풀어요', { value1: capture.attempts, value2: clock() }) : uiText('문제 열기를 누르면 타이머가 시작됩니다');
    };
    $('capture-bar').dataset.state = capture.startedAt ? 'running' : capture.attempts ? 'paused' : 'ready';
    tick(); if (capture.startedAt) captureTick = setInterval(tick, 1000);
}
function startCapture(problem) { if (capture && capture.url === problem.url) return renderCapture(); capture = { platform: problem.platform, id: problem.id, url: problem.url, title: problem.title, folder: problem.folder, date: problem.date, repoId: problem.repoId, startedAt: null }; persistCapture(); renderCapture(); }
function openExternal(url) { const link = document.createElement('a'); link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; document.body.append(link); link.click(); link.remove(); }
action('capture-open', () => { if (!capture) return; if (!capture.startedAt) { capture.startedAt = Date.now(); persistCapture(); renderCapture(); } if (!problemPane.open(capture.url, capture.title)) openExternal(capture.url); });
action('capture-wrong', () => { if (!capture) return; if (!capture.startedAt) { notify('문제 열기를 누르면 타이머가 시작됩니다'); return; } capture.spentMs = elapsedMs(); capture.startedAt = null; capture.attempts = (capture.attempts ?? 0) + 1; persistCapture(); renderCapture(); notify(uiFormat('시도 {value1}회를 남겼어요. 다시 풀 때 문제 열기를 누르면 시간이 이어서 쌓여요.', { value1: capture.attempts })); });
action('capture-cancel', () => { capture = null; persistCapture(); renderCapture(); notify('기록을 취소했습니다. 표의 빈 행은 편집기에서 지울 수 있습니다.'); });
// concept-suggest: every concept is a checkbox. The suggester's top five come first: the ones the body explanation or
// code names are marked ★, the rest are the concepts most often tagged on this platform. Nothing is tagged unless the
// learner checks it.
let conceptBody = '', conceptCode = '', pickedConcepts = [], shownSuggestions = [];
function conceptEvidence(suggestion) {
    if (!suggestion) return '';
    const why = suggestion.source === 'memo' ? uiFormat("메모의 '{value1}'", { value1: suggestion.evidence }) : suggestion.source === 'code' ? uiFormat("코드의 '{value1}'", { value1: suggestion.evidence }) : uiText('자주 나오는 개념');
    return uiFormat('{value1} 근거: {value2}', { value1: uiText(topicLabel(suggestion.concept)), value2: why });
}
function renderConceptChips(focus = null) {
    const memo = [$('capture-note').value, conceptBody].filter(Boolean).join('\n');
    const ranked = suggestConcepts({ memo, code: conceptCode, platform: capture?.platform ?? null }).suggestions, recommended = ranked.filter(s => s.source !== 'frequency');
    shownSuggestions = [...ranked, ...Object.keys(CONCEPT_KEYWORDS).filter(id => !ranked.some(s => s.concept === id)).map(concept => ({ concept, source: 'list', evidence: null }))];
    $('capture-concept-chips').replaceChildren(...shownSuggestions.map(s => {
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
action('capture-solved', () => {
    if (!capture) return; const minutes = elapsedMinutes(); $('capture-minutes').value = minutes ?? ''; $('capture-minutes').dataset.timer = minutes ?? '';
    const relative = capture.folder + '/' + capture.date.slice(2) + '.md';
    const markdown = path === relative ? editor.state.doc.toString() : '';
    conceptCode = markdown ? problemCodeBlock(markdown, capture.url) : ''; conceptBody = markdown ? problemNotes(markdown, capture.url) : '';
    $('capture-note').value = ''; pickedConcepts = []; renderConceptChips();
    $('capture-review').hidden = false; $('capture-note').focus();
});
async function finishCapture(review) {
    if (!capture) return; if (!repo || repo.id !== capture.repoId) throw Error('기록을 시작한 저장소를 선택하세요.');
    const raw = $('capture-minutes').value.trim(), minutes = raw === '' ? null : Number(raw);
    if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 525600)) throw Error('풀이 시간은 1 이상의 정수(분)로 입력하세요.');
    const timeSource = minutes === null ? null : String(minutes) === $('capture-minutes').dataset.timer ? 'timer' : 'manual';
    const relative = capture.folder + '/' + capture.date.slice(2) + '.md';
    if (path === relative) { await flushDraft(); await command('save', { repoId: repo.id, path, content: editor.state.doc.toString() }); }
    const result = await command('capture', { repoId: repo.id, folder: capture.folder, date: capture.date, solvedOn: todayKst(), url: capture.url, minutes, review, timeSource, note: $('capture-note').value, concepts: pickedConcepts });
    capture = null; persistCapture(); renderCapture();
    if (path === result.relative) { buffers.set(bufferKey(repo.id, path), { repoId: repo.id, path, content: result.content }); setText(result.content, path); }
    await refreshFiles();
    notify(result.ingestion?.status === 'error' ? '커밋 완료 · 학습 기록 수집 실패: ' + result.ingestion.error : '기록하고 커밋했습니다: ' + result.problem_key, result.ingestion?.status === 'error');
    if (ingestionConfirmed(result.ingestion, repo?.id)) await recommendationRemote.refresh(); else recommendationRemote.stale(); frame.contentWindow.location.reload();
}
action('capture-review-yes', () => finishCapture(true));
action('capture-review-no', () => finishCapture(false));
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
    const profileLines = [[uiText(PURPOSE_TEXT[p.purpose]), p.self_level ? uiText('시작 레벨') + ' ' + p.self_level + ' · ' + uiText(CONFIDENCE_TEXT[p.self_level]) : null, p.goal_text], [p.target_date ? p.target_date + (days !== null && days >= 0 ? ' (D-' + days + ')' : '') : null, uiFormat('하루 {value1}분', { value1: preferencesCache.weekday_minutes })]].map(line => line.filter(Boolean).join(' · ')).filter(Boolean);
    $('profile-summary').replaceChildren(...profileLines.map(line => { const s = document.createElement('span'); s.className = 'profile-summary-line'; s.textContent = line; return s; }));
}
function fillProfileForm() {
    const p = preferencesCache?.learner_profile ?? {};
    for (const radio of $('profile-form').querySelectorAll('[name=purpose]')) radio.checked = radio.value === p.purpose;
    document.querySelectorAll('input[name="self_level"]').forEach(r => { r.checked = r.value === String(p.self_level ?? ''); }); $('profile-cf').value = p.self_ratings?.codeforces ?? ''; $('profile-ac').value = p.self_ratings?.atcoder ?? '';
    $('profile-target-cf').value = p.target_ratings?.codeforces ?? ''; $('profile-target-ac').value = p.target_ratings?.atcoder ?? '';
    $('profile-tier').value = p.solvedac_tier ?? ''; $('profile-goal').value = p.goal_text ?? ''; $('profile-date').value = p.target_date ?? ''; $('profile-minutes').value = preferencesCache?.weekday_minutes ?? 60; survey.sync();
}
function openSettingsAt(id) { if (!$('settings-drawer').open) $('settings-drawer').showModal(); void loadSubmissionStatus(); selectSettingsSection(id); }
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
            solvedac_tier: $('profile-tier').value || null, goal_text: $('profile-goal').value.trim() || null, target_date: $('profile-date').value || null, answered_at: new Date().toISOString() };
        preferencesCache = await request('/api/preferences', { method: 'PUT', body: JSON.stringify({ learner_profile, weekday_minutes: minutes, ...(preferencesCache?.backlog_reset_on ? {} : { backlog_reset_on: todayKst() }) }) });
        $('profile-dialog').close(); renderProfileSummary(); recommendationRemote.stale(); frame.contentWindow.location.reload(); notify('학습 목표를 저장했습니다. 추천에 바로 반영됩니다.');
    } catch (error) { report(error); }
});
action('profile-later', () => { try { localStorage.setItem(PROFILE_SKIP, '1'); } catch { } $('profile-dialog').close(); notify('설정 › 학습 · 아이디 연결에서 언제든 답할 수 있어요.'); });
action('close-profile', () => { try { localStorage.setItem(PROFILE_SKIP, '1'); } catch { } $('profile-dialog').close(); });
action('profile-edit', openProfile);
// The owner's blog, where the recommendation-algorithm article will live.
const ALGORITHM_GUIDE_URL = 'https://hun-bot.dev';
action('open-algorithm-guide', () => openExternal(ALGORITHM_GUIDE_URL));
action('open-solvedac-console', () => openExternal('https://backstage.solved.ac/ko/developer/docs'));
// Privacy policy and terms on the homepage (docs/product.md R28), in the language the app is shown in.
const legalUrl = page => `https://aldy.hun-bot.dev/${{ en: 'en/', ja: 'ja/' }[getLocale()] ?? ''}${page}/`;
for (const id of ['open-privacy', 'start-open-privacy']) action(id, () => openExternal(legalUrl('privacy')));
for (const id of ['open-terms', 'start-open-terms']) action(id, () => openExternal(legalUrl('terms')));
// Backlog reset: earlier recommendations stop carrying over from this day; recommendations and solve records stay.
function renderBacklog() { const d = preferencesCache?.backlog_reset_on; $('backlog-summary').textContent = d ? uiFormat('{value1}부터 쌓인 항목만 이월합니다.', { value1: d }) : uiText('풀지 않은 추천은 7일까지 오늘로 이월'); }
action('backlog-reset', async () => { preferencesCache = await request('/api/preferences', { method: 'PUT', body: JSON.stringify({ backlog_reset_on: todayKst() }) }); renderBacklog(); frame.contentWindow.location.reload(); notify(uiText('밀린 항목을 초기화했습니다. 오늘부터 새로 쌓입니다.')); });
void loadProfile({ prompt: true });

// B8 Baekjoon lane: the cache is read on open; solved.ac is called only when "추천 새로 받기" is pressed.

installLocale(document, { getItem: key => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value) });
if(!path)$('filename').textContent=uiText('왼쪽에서 파일을 고르거나 문제 추가(⌘P)로 새 풀이를 시작하세요');

window.addEventListener("aldy:locale", () => { const item = NAVIGATION.find(item => item.id === normalizeRoute(location.hash.slice(1))); $("route-label").textContent = uiText(item?.label ?? "학습 설정"); applyLayout(); if(!path)$('filename').textContent=uiText('왼쪽에서 파일을 고르거나 문제 추가(⌘P)로 새 풀이를 시작하세요'); renderAccountControl(); connectionText({engine:$("connection").dataset.connected==="true"?"running":"stopped"}); });
