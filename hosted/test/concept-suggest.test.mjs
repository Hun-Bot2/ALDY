import test from 'node:test';
import assert from 'node:assert/strict';
import {suggestConcepts, problemCodeBlock, problemNotes, CONCEPT_SUGGEST_VERSION, GENERIC_CONCEPTS, CONCEPT_KEYWORDS, KEYWORD_GUARDS} from '../mastery/concept-suggest.mjs';

test('memo keywords come first and carry the sentence that matched', () => {
  const {version, suggestions} = suggestConcepts({memo: '입력이 커서 답을 이분 탐색으로 좁혔다. 판정은 그리디로 했다.', code: 'from collections import deque'});
  assert.equal(version, CONCEPT_SUGGEST_VERSION);
  assert.deepEqual(suggestions.slice(0, 2).map(s => s.concept).sort(), ['binary-search', 'greedy']);
  const bs = suggestions.find(s => s.concept === 'binary-search');
  assert.equal(bs.source, 'memo'); assert.equal(bs.keyword, '이분 탐색');
  assert.equal(bs.evidence, '입력이 커서 답을 이분 탐색으로 좁혔다.');
  assert.ok(!suggestions.some(s => s.source === 'code'), 'code is used only when the memo names no concept');
});

test('code keywords are the fallback when the memo names no concept', () => {
  const code = 'import heapq\nq=[]\nheapq.heappush(q,(0,s))';
  const {suggestions} = suggestConcepts({memo: '거리가 작은 것부터 꺼내 갱신했다', code});
  assert.equal(suggestions[0].concept, 'heaps'); assert.equal(suggestions[0].source, 'code');
  assert.equal(suggestions[0].evidence, 'import heapq');
});

test('without any hit, frequent non-generic concepts fill the five slots', () => {
  const {suggestions} = suggestConcepts({memo: '', code: ''});
  assert.equal(suggestions.length, 5);
  assert.ok(suggestions.every(s => s.source === 'frequency' && s.evidence === null && !GENERIC_CONCEPTS.has(s.concept)));
  assert.deepEqual(suggestions.map(s => s.concept), ['greedy', 'dynamic-programming', 'graph-traversal', 'binary-search', 'combinatorics-probability']);
});

test('a generic concept is suggested only when the input names it', () => {
  assert.ok(!suggestConcepts({memo: '그래프 탐색으로 풀었다'}).suggestions.some(s => s.concept === 'implementation'));
  assert.equal(suggestConcepts({memo: '그냥 시뮬레이션 구현 문제'}).suggestions[0].concept, 'implementation');
});

test('a keyword inside a longer word is not a hit', () => {
  const concepts = memo => suggestConcepts({memo}).suggestions.filter(s => s.source === 'memo').map(s => s.concept);
  assert.deepEqual(concepts('인덱스를 하나씩 옮겼다'), []);
  assert.deepEqual(concepts('세그먼트 트리로 구간 최솟값을 구했다'), ['range-structures']);
  assert.deepEqual(concepts('우선순위 큐에서 가장 작은 거리를 꺼냈다'), ['heaps']);
  assert.deepEqual(concepts('소수점 아래 둘째 자리까지 출력'), []);
  assert.deepEqual(concepts('두 조건을 조합해서 판정했다'), []);
  assert.deepEqual(concepts('덱으로 양쪽에서 꺼냈다'), ['stacks-queues']);
  assert.deepEqual(concepts('트리에서 부모를 따라 올라갔다'), ['trees']);
  for (const keyword of Object.keys(KEYWORD_GUARDS)) assert.ok(Object.values(CONCEPT_KEYWORDS).flat().includes(keyword), keyword);
});

test('words that are not algorithm names suggest nothing', () => {
  const memo = '구현은 간단하다. 경우의 수가 적다. string과 set, 딕셔너리, 벡터를 썼다.';
  assert.deepEqual(suggestConcepts({memo}).suggestions.filter(s => s.source !== 'frequency'), []);
});

test('limit never exceeds five and every concept has keywords', () => {
  assert.equal(suggestConcepts({memo: 'dp bfs 정렬 그리디 투 포인터 스택 힙 트라이', limit: 9}).suggestions.length, 5);
  assert.equal(suggestConcepts({memo: 'dp', limit: 2}).suggestions.length, 2);
  for (const [id, words] of Object.entries(CONCEPT_KEYWORDS)) assert.ok(words.length > 0, id);
});

test('problemCodeBlock returns the block under the problem heading only', () => {
  const md = ['# 2026-12-12', '', '| Problem | Result | Time | Review | Memo |', '| --- | --- | --- | --- | --- |', '| https://www.acmicpc.net/problem/1 | 1 | | 0 | |', '',
    '## A', '', 'https://www.acmicpc.net/problem/1', '', '```python', 'print(1)', '```', '', '## B', '', 'https://www.acmicpc.net/problem/2', '', '```python', 'print(2)', '```', ''].join('\n');
  assert.equal(problemCodeBlock(md, 'https://www.acmicpc.net/problem/2'), 'print(2)');
  assert.equal(problemCodeBlock(md, 'https://www.acmicpc.net/problem/1'), 'print(1)');
  assert.equal(problemCodeBlock(md, 'https://www.acmicpc.net/problem/3'), '');
});

test('problemNotes reads the explanation written in the problem section, not code or the URL', () => {
  const md = ['# 2026-12-12', '', '## A', '', 'https://codeforces.com/problemset/problem/1760/F', '',
    '답을 이분 탐색으로 좁혔다.', '', '```python', 'print(sorted([1]))', '```', '', '판정은 그리디.', '',
    '## B', '', 'https://codeforces.com/problemset/problem/1/A', '', 'B의 설명', ''].join('\n');
  assert.equal(problemNotes(md, 'https://codeforces.com/problemset/problem/1760/F'), '답을 이분 탐색으로 좁혔다.\n판정은 그리디.');
  assert.equal(problemNotes(md, 'https://codeforces.com/problemset/problem/9/Z'), '');
  assert.deepEqual(suggestConcepts({memo: problemNotes(md, 'https://codeforces.com/problemset/problem/1760/F')}).suggestions.slice(0, 2).map(s => s.source), ['memo', 'memo']);
});

test('v3: short Latin keywords count only as whole words', () => {
  const stars = memo => suggestConcepts({memo}).suggestions.filter(s => s.source === 'memo').map(s => s.concept);
  assert.ok(!stars('list에 넣고 animal 순서로 출력').includes('dynamic-programming'));
  assert.ok(!stars('list에 넣고 animal 순서로 출력').includes('game-theory'));
  assert.ok(stars('LIS 길이를 구했다').includes('dynamic-programming'));
});

test('v3: solved.ac tag names and standard-library names are recognised', () => {
  const stars = (memo, code = '') => suggestConcepts({memo, code}).suggestions.filter(s => s.source !== 'frequency').map(s => s.concept);
  assert.ok(stars('비트마스킹으로 상태를 저장했다').includes('bitmasks'));
  assert.ok(stars('', 'import heapq\nheapq.heappush(q, (0, s))').includes('heaps'));
  assert.ok(stars('', 'PriorityQueue<int[]> pq = new PriorityQueue<>();').includes('heaps'));
  assert.ok(!stars('', 'PriorityQueue<int[]> pq = new PriorityQueue<>();').includes('stacks-queues'));
});

test('v3: a memo that names only generic concepts still reads the code', () => {
  const s = suggestConcepts({memo: '입력을 정렬한 뒤 찾았다', code: 'while (lo <= hi) { int mid = (lo + hi) / 2; }'}).suggestions;
  assert.equal(s[0].concept, 'sorting');
  assert.ok(s.some(x => x.concept === 'binary-search' && x.source === 'code'));
  const specific = suggestConcepts({memo: '그리디로 골랐다', code: 'int mid = (lo + hi) / 2;'}).suggestions;
  assert.ok(!specific.some(x => x.source === 'code'));
});

test('v3: with no hit, Baekjoon solves are ordered by how often each concept is tagged in that tier band', () => {
  const order = (platform, level) => suggestConcepts({memo: '쉽게 풀었다', platform, level}).suggestions.map(s => s.concept);
  assert.ok(order('baekjoon', 3).includes('geometry'));
  assert.ok(!order('codeforces').includes('geometry'));
  assert.deepEqual(order('baekjoon', null), order('baekjoon', 8));
  assert.ok(suggestConcepts({memo: '쉽게 풀었다', platform: 'baekjoon', level: 3}).suggestions.every(s => s.source === 'frequency'));
});

test('v3: unordered_set is a hash set, not an ordered structure', () => {
  const stars = memo => suggestConcepts({memo}).suggestions.filter(s => s.source === 'memo').map(s => s.concept);
  assert.ok(!stars('Unordered_set을 사용해서 중복검사').includes('ordered-structures'));
  assert.ok(stars('ordered_set으로 k번째 원소').includes('ordered-structures'));
});
