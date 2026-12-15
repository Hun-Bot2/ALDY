import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {problemRef,solveRows,collectSolves,renderSolveIndex,updateSolveIndex,SOLVE_INDEX} from '../backend/solve-index.mjs';

const daily = (date,rows,sections = '') => `# ${date}\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}\n${sections}`;

test('problem links give platform and number', () => {
  assert.deepEqual(problemRef('https://www.acmicpc.net/problem/1000'), {url: 'https://www.acmicpc.net/problem/1000', platform: 'Baekjoon', id: '1000'});
  assert.equal(problemRef('[x](https://codeforces.com/contest/4/problem/a)').id, '4A');
  assert.equal(problemRef('<https://atcoder.jp/contests/abc300/tasks/abc300_a>').id, 'abc300_a');
  assert.equal(problemRef('https://leetcode.com/problems/two-sum/').id, 'two-sum');
  assert.equal(problemRef('https://example.com/problem/1'), null);
  assert.equal(problemRef('not a link'), null);
});

test('a daily log yields its solves with date, title, time and concepts; planned rows are left out', () => {
  const content = daily('2026-12-15', [
    '| https://www.acmicpc.net/problem/1000 | 1 | 12m | 0 | tags: math, implementation; tag_source: suggestion_confirmed; solved_at: 2026-12-14; date_source: app |',
    '| https://www.acmicpc.net/problem/1001 | 0 | 30m | 1 | stuck on input |',
    '| https://www.acmicpc.net/problem/1002 | | | 0 | |',
  ], '\n## A+B\n\nhttps://www.acmicpc.net/problem/1000\n\n```python\nprint(sum(map(int, input().split())))\n```\n');
  const rows = solveRows('baekjoon/26-12-15.md', content);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {date: '2026-12-14', platform: 'Baekjoon', id: '1000', url: 'https://www.acmicpc.net/problem/1000', title: 'A+B',
    solved: true, time: '12m', concepts: ['math', 'implementation'], log: 'baekjoon/26-12-15.md'});
  assert.equal(rows[1].date, '2026-12-15');
  assert.equal(rows[1].solved, false);
  assert.deepEqual(rows[1].concepts, []);
  assert.deepEqual(solveRows('notes/26-12-15.md', content), []);
});

test('the index lists every platform newest first, grouped by month, with links to the problem and the log', () => {
  const repo = mkdtempSync(join(tmpdir(), 'solve-index-'));
  try {
    mkdirSync(join(repo, 'baekjoon')); mkdirSync(join(repo, 'codeforces'));
    writeFileSync(join(repo, 'baekjoon/26-11-30.md'), daily('2026-11-30', ['| https://www.acmicpc.net/problem/2557 | 1 | 3m | 0 | tags: implementation |']));
    writeFileSync(join(repo, 'codeforces/26-12-02.md'), daily('2026-12-02', ['| https://codeforces.com/problemset/problem/4/A | 1 | 9m | 0 | |']));
    const rows = collectSolves(repo);
    assert.deepEqual(rows.map(r => r.id), ['4A', '2557']);
    const text = renderSolveIndex(rows);
    assert.ok(text.indexOf('## 2026-12') < text.indexOf('## 2026-11'));
    assert.ok(text.includes('| 2026-12-02 | Codeforces | [4A](https://codeforces.com/problemset/problem/4/A) | Solved | 9m |'
      + ' | [codeforces/26-12-02.md](codeforces/26-12-02.md) |'));
    assert.match(text, /\| 2026-11-30 \| Baekjoon \| \[2557\]\(https:\/\/www\.acmicpc\.net\/problem\/2557\) \| Solved \| 3m \| implementation \|/);

    assert.equal(updateSolveIndex(repo), SOLVE_INDEX);
    assert.equal(updateSolveIndex(repo), null, 'unchanged index is not rewritten');
    writeFileSync(join(repo, SOLVE_INDEX), '# My own notes\n');
    assert.equal(updateSolveIndex(repo), null, 'a SOLVES.md the learner wrote is kept');
    assert.equal(readFileSync(join(repo, SOLVE_INDEX), 'utf8'), '# My own notes\n');
  } finally { rmSync(repo, {recursive: true, force: true}); }
});

test('an empty repository still gets a readable index', () => {
  assert.match(renderSolveIndex([]), /No solves recorded yet\./);
});
