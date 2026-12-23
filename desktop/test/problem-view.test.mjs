import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bojProblem,paneBounds,paneSide} from '../ui/problem-view.mjs';

test('only Baekjoon problem links open in the problem pane', () => {
  assert.equal(bojProblem('https://www.acmicpc.net/problem/1000')?.url, 'https://www.acmicpc.net/problem/1000');
  assert.equal(bojProblem('1874')?.id, '1874');
  assert.equal(bojProblem('https://codeforces.com/problemset/problem/4/A'), null);
  assert.equal(bojProblem('https://www.acmicpc.net/status'), null);
  assert.equal(bojProblem('not a url'), null);
});

test('the native view follows the pane and hides when the pane is hidden or covered', () => {
  const rect = {left: 218.4, top: 96.6, width: 600.2, height: 700};
  assert.deepEqual(paneBounds({rect, shown: true, covered: false}), {x: 218, y: 97, width: 600, height: 700});
  assert.equal(paneBounds({rect, shown: false, covered: false}), null);
  assert.equal(paneBounds({rect, shown: true, covered: true}), null);
  assert.equal(paneBounds({rect: {...rect, width: 0}, shown: true, covered: false}), null);
});

test('the pane ends above what 알디 is saying where the two meet', () => {
  const rect = {left: 600, top: 97, width: 600, height: 700};
  assert.equal(paneBounds({rect, shown: true, covered: false, bubble: {left: 900, right: 1180, top: 700, bottom: 780}}).height, 595);
  assert.equal(paneBounds({rect, shown: true, covered: false, bubble: {left: 100, right: 400, top: 700, bottom: 780}}).height, 700, 'a bubble beside the pane changes nothing');
});

test('the pane sits left unless the learner chose right', () => {
  assert.equal(paneSide(null), 'left');
  assert.equal(paneSide('right'), 'right');
  assert.equal(paneSide('anything else'), 'left');
});

// With the problem page open the main window holds two webviews, and Tauri refuses a WebviewWindow argument
// ("current webview is not a WebviewWindow"): every main-window command takes the calling Webview instead.
test('main-window commands still work while the problem page shares the window', () => {
  for (const file of ['auth.rs', 'main.rs', 'problem_view.rs']) {
    const source = readFileSync(new URL(`../src-tauri/src/${file}`, import.meta.url), 'utf8');
    const commands = source.split('#[tauri::command]').slice(1).map(part => part.slice(0, part.indexOf('{')));
    for (const signature of commands) {
      if (/fn first_run_choose\b/.test(signature)) continue; // the single-webview onboarding window
      assert.doesNotMatch(signature, /WebviewWindow/, `${file}: ${signature.match(/fn \w+/)?.[0]}`);
    }
  }
  // get_webview_window("main") is None then too, which would send the next Baekjoon link to the browser.
  assert.doesNotMatch(readFileSync(new URL('../src-tauri/src/main.rs', import.meta.url), 'utf8'), /get_webview_window\("main"\)/);
});
