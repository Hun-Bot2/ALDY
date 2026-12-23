// Baekjoon problem pane: the official problem page beside the editor at equal width, left by default, right on request.
// The page is a native child webview (acmicpc.net forbids framing) that the desktop shell places over #problem-pane-view.
// Display only, as Baekjoon allowed (docs/legal/boj-terms-2026-12-09.md): this module never reads the page; it only
// reports where the pane is, and hides the view while a dialog or popover would sit under it.
import { problemFromUrl } from './layout-state.mjs';

/** The canonical problem for a Baekjoon problem URL, or null. */
export function bojProblem(url) {
  try { const problem = problemFromUrl(url); return problem.platform === 'baekjoon' ? problem : null; } catch { return null; }
}

/**
 * The pane rectangle in CSS pixels, or null when the view must be hidden. bubble: what 알디 is saying; the native view is
 * drawn over the page, so where they meet it ends just above her bubble.
 */
export function paneBounds({ rect, shown, covered, bubble = null }) {
  if (!shown || covered || !rect || rect.width < 40 || rect.height < 40) return null;
  const meets = bubble && bubble.left < rect.left + rect.width && bubble.right > rect.left && bubble.top < rect.top + rect.height && bubble.bottom > rect.top;
  const height = meets ? bubble.top - 8 - rect.top : rect.height;
  if (height < 40) return null;
  return { x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(height) };
}

/** Which side the pane sits on: 'left' unless the learner chose 'right'. */
export function paneSide(stored) { return stored === 'right' ? 'right' : 'left'; }

export function installProblemPane({ $, native, navigate, uiText, report, storage = globalThis.localStorage }) {
  const pane = $('problem-pane'), slot = $('problem-pane-view'), layout = $('code-layout');
  const readSide = () => { try { return paneSide(storage?.getItem('aldy.problem.side')); } catch { return 'left'; } };
  const applySide = side => layout.classList.toggle('problem-right', side === 'right');
  applySide(readSide());
  let current = null, sent = '', frame = 0;
  const available = typeof native?.problemViewShow === 'function';
  const open_ = selector => { try { return Boolean(document.querySelector(selector)); } catch { return false; } };
  const covered = () => open_('dialog[open]') || open_(':popover-open');
  const bubble = () => document.querySelector('#notice:not([hidden]),#solve-ask:not([hidden])')?.getBoundingClientRect() ?? null;
  const bounds = () => paneBounds({ rect: slot.getBoundingClientRect(), shown: Boolean(current) && !pane.hidden && !$('tools').hidden && !document.hidden, covered: covered(), bubble: bubble() });
  const sync = () => {
    if (!current || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0; const next = bounds(), key = JSON.stringify(next);
      if (key === sent) return; sent = key; native.problemViewBounds(next).catch(report);
    });
  };
  function close() {
    if (!current) return; current = null; sent = ''; pane.hidden = true; layout.classList.remove('has-problem');
    native.problemViewClose().catch(report);
  }
  /** Opens a Baekjoon problem in the pane. False when this is not the desktop app or not a Baekjoon problem. */
  function open(url, title = '') {
    const problem = bojProblem(url);
    if (!available || !problem) return false;
    current = problem; pane.hidden = false; layout.classList.add('has-problem');
    $('problem-pane-title').textContent = `${uiText('백준')} ${problem.id}${title && title !== problem.id ? ' · ' + title : ''}`;
    navigate('workspace');
    requestAnimationFrame(() => {
      const next = bounds(); sent = JSON.stringify(next);
      native.problemViewShow(problem.url, next).catch(error => { report(error); close(); });
    });
    return true;
  }
  if (available) {
    new ResizeObserver(sync).observe(slot);
    window.addEventListener('resize', sync);
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('toggle', sync, true);
    new MutationObserver(sync).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open', 'hidden', 'class'] });
    // Baekjoon links clicked anywhere in the app (picks, explorer) arrive from the shell as this event.
    window.addEventListener('aldy:problem-link', event => { if (!open(event.detail)) native.problemViewBrowser(String(event.detail)).catch(report); });
    $('problem-pane-close').addEventListener('click', close);
    $('problem-pane-swap').addEventListener('click', () => {
      const side = readSide() === 'right' ? 'left' : 'right'; applySide(side);
      try { storage?.setItem('aldy.problem.side', side); } catch { /* the swap still applies for this session */ }
    });
    $('problem-pane-browser').addEventListener('click', () => { if (current) native.problemViewBrowser(current.url).catch(report); });
  }
  return { open, close, get current() { return current; } };
}
