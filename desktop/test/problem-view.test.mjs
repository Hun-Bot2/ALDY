import test from 'node:test';
import assert from 'node:assert/strict';
import {bojProblem,paneBounds} from '../ui/problem-view.mjs';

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
