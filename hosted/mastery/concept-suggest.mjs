// concept-suggest-v3 (research/korean_solutions, H18). Pure, no model, no network.
// Suggests up to five ALDY concepts for one solve from the user's own memo and code. The user confirms;
// nothing is applied automatically (R21, R22). Every suggestion carries the input that produced it.
// Scoring: memo keyword hit +0.5 (+0.01 per extra hit). When the memo names nothing specific (no hit, or only generic
// concepts), code keyword and standard-library hits +0.5. The no-hit order is how often each concept is an official tag:
// Baekjoon by solved.ac tier band (silver when the level is unknown), otherwise Codeforces. Generic concepts without a
// hit go last. Short Latin keywords (dp, lis, nim) count only as whole words. Scores: research/korean_solutions.

export const CONCEPT_SUGGEST_VERSION = 'concept-suggest-v3';
export const SUGGESTION_LIMIT = 5;

// Authored dictionary (Korean and English spellings seen in solution posts and code). Same as the research run.
export const CONCEPT_KEYWORDS = Object.freeze({
  'dynamic-programming': ['냅색', 'lis', '최장 증가', 'lcs', '최장 공통', '외판원', 'tsp', 'dp', '다이나믹', '동적 계획', '동적계획', '메모이제이션', 'memoization', '점화식', 'knapsack', '배낭'],
  'binary-search': ['이분 검색', '이진 검색', '이분 탐색', '이분탐색', '이진 탐색', '이진탐색', 'binary search', 'lower_bound', 'upper_bound', '매개 변수 탐색', 'parametric'],
  'graph-traversal': ['그래프 이론', '그래프', '연결 요소', '인접 리스트', '인접 행렬', 'bfs', 'dfs', '너비 우선', '깊이 우선', '그래프 탐색', 'flood fill', '플러드'],
  'shortest-paths': ['다익스트라', 'dijkstra', '벨만', 'bellman', '플로이드', 'floyd', '최단 경로', '최단경로', '0-1 bfs'],
  'greedy': ['그리디', 'greedy', '탐욕'],
  'sorting': ['정렬', 'sort'],
  'prefix-sums': ['부분합', '부분 합', '차분 배열', '누적 합', '누적합', 'prefix sum', '구간 합', '구간합', 'imos', '차분'],
  'two-pointers': ['투 포인터', '투포인터', 'two pointer', '두 포인터'],
  'sliding-window': ['윈도우', '슬라이딩 윈도우', 'sliding window'],
  'union-find': ['서로소 집합', '유니온 파인드', '유니온파인드', 'union find', 'union-find', 'dsu', '분리 집합', 'disjoint set'],
  'trees': ['트리의 지름', '트리', 'tree', 'lca', '최소 공통 조상', '서브트리', 'subtree', '트리 dp'],
  'range-structures': ['세그먼트 트리', '세그트리', 'segment tree', '펜윅', 'fenwick', 'bit ', 'lazy'],
  'number-theory': ['유클리드', '호제법', '소인수분해', '페르마', '오일러 피', '중국인의 나머지', '나머지 역원', '소수', '에라토스테네스', 'gcd', '최대공약수', '최소공배수', 'lcm', '모듈러', 'modular', '약수', '소인수', '정수론'],
  'combinatorics-probability': ['포함 배제', '포함-배제', '비둘기집', '조합', 'combination', 'nCr', '이항', '확률', '기댓값', '팩토리얼'],
  'bitmasks': ['비트마스킹', '비트 마스킹', '비트셋', 'bitset', '비트마스크', '비트 마스크', 'bitmask', 'xor', '비트 연산'],
  'stacks-queues': ['괄호', '스택', 'stack', '큐', 'queue', 'deque', '덱', '모노톤', 'monotonic'],
  'heaps': ['우선순위 큐', '우선순위큐', 'priority_queue', 'priority queue', 'heap', '힙', 'heapq'],
  'string-algorithms': ['라빈 카프', '라빈-카프', 'rabin', '롤링 해시', 'kmp', 'z 알고리즘', '해싱', 'hashing', 'suffix', '접미사', '매내처', 'manacher', '아호', 'aho'],
  'string-processing': ['문자열', '팰린드롬', 'palindrome'],
  'implementation': ['시뮬레이션', 'simulation', 'implementation'],
  'search-enumeration': ['브루트포스', '브루트 포스', 'brute force', '완전 탐색', '완전탐색', '백트래킹', 'backtracking', '전수'],
  'geometry': ['피타고라스', '다각형', '선분 교차', '기하', 'ccw', '볼록 껍질', 'convex hull', '외적'],
  'spanning-trees': ['최소 스패닝', 'mst', '크루스칼', 'kruskal', '프림', 'prim'],
  'graph-ordering': ['위상 정렬', '위상정렬', 'topological', 'scc', '강한 연결', '2-sat', '2sat'],
  'constructive': ['구성적', 'constructive', 'construct'],
  'game-theory': ['게임 이론', '스프라그', 'sprague', '님 게임', 'nim'],
  'divide-and-conquer': ['분할', '쿼드트리', '쿼드 트리', '거듭제곱', '분할 정복', '분할정복', 'divide and conquer'],
  'arrays-hashing': ['해시를 사용한 집합', '집합과 맵', '해시맵', 'hash map', 'unordered_map', 'dictionary', 'map<'],
  'flows-matching': ['최대 유량', 'network flow', '이분 매칭', 'bipartite matching', 'maxflow', 'max flow'],
  'tries': ['트라이', 'trie'],
  'ternary-search': ['삼분 탐색', 'ternary search'],
  'interactive': ['인터랙티브', 'interactive'],
  'polynomials-fft': ['fft', 'ntt', '고속 푸리에'],
  'linear-algebra': ['행렬 거듭제곱', 'matrix exponentiation', '가우스 소거', 'gaussian'],
  'ordered-structures': ['트리를 사용한 집합', 'multiset', 'ordered_set', 'treeset', 'std::set', 'map 자료구조'],
  'data-structure-design': ['자료구조 설계'],
  'linked-lists': ['연결 리스트', 'linked list'],
});
// Code-only patterns: standard-library names that point to one technique (Python, C++, Java, lower-case).
export const CODE_KEYWORDS = Object.freeze({
  'heaps': ['heapq', 'priorityqueue'],
  'binary-search': ['bisect', 'binarysearch', 'mid =', 'mid='],
  'search-enumeration': ['itertools', 'permutations(', 'next_permutation'],
  'ordered-structures': ['treeset', 'treemap'],
  'arrays-hashing': ['hashmap', 'hashset', 'defaultdict', 'counter('],
  'dynamic-programming': ['lru_cache', 'memo['],
  'graph-traversal': ['visited', 'visit['],
  'geometry': ['hypot', 'atan2', 'math.pi', 'm_pi'],
    'union-find': ['union(', 'find_parent'],
});
// A keyword occurrence does not count when it sits inside a longer word: preceded by one of `before` or followed by one of
// `after` (lower-case). 덱 in 인덱스, 트리 in 세그먼트 트리 or 스트리밍, 큐 in 우선순위 큐, 소수 in 소수점, 조합 in 조합하다,
// ordered_set in unordered_set (a hash set).
export const KEYWORD_GUARDS = Object.freeze({
  '덱': { before: ['인'], after: ['스'] },
  '트리': { before: ['세그먼트 ', '세그먼트', '세그', '펜윅 ', '펜윅', '엔', '스'] },
  'tree': { before: ['segment ', 'segment_', 'seg', 'fenwick ', 'fenwick_', 's'] },
  '큐': { before: ['순위 ', '순위'] },
  'queue': { before: ['priority_', 'priority ', 'priority'] },
  'combination': { after: ['s('] },
  '분할': { after: [' 집합'] },
  '그래프': { after: [' 이론'] },
  '소수': { after: ['점'] },
  '조합': { after: ['하', '해', '되', '된'] },
  'ordered_set': { before: ['un'] },
  'std::set': { before: ['unordered_'] },
});
// Tags that rarely show in a solution and say little to the learner; without a hit they go after the rest.
export const GENERIC_CONCEPTS = Object.freeze(new Set(['implementation', 'search-enumeration', 'constructive', 'sorting', 'string-processing', 'arrays-hashing']));
// Codeforces problems per concept (catalog concept_map over the open-r1 problem set); tie-breaker only.
const CF_CONCEPT_COUNTS = Object.freeze({
  'greedy': 2980, 'implementation': 2762, 'dynamic-programming': 2166, 'constructive': 1782, 'search-enumeration': 1776, 'graph-traversal': 1503,
  'binary-search': 1100, 'sorting': 1099, 'combinatorics-probability': 871, 'trees': 828, 'number-theory': 773, 'string-processing': 759,
  'bitmasks': 586, 'two-pointers': 560, 'geometry': 385, 'union-find': 363, 'divide-and-conquer': 299, 'shortest-paths': 271,
  'string-algorithms': 264, 'game-theory': 241, 'interactive': 225, 'flows-matching': 197, 'linear-algebra': 125, 'polynomials-fft': 94,
  'ternary-search': 60, 'graph-ordering': 35,
});
// Baekjoon problems per concept by tier band (solved.ac search totals, 2026-12-13); the no-hit order for Baekjoon solves.
const BOJ_BAND_COUNTS = Object.freeze({
  bronze: Object.freeze({
    'implementation': 3405, 'string-processing': 921, 'search-enumeration': 383, 'geometry': 141, 'greedy': 122, 'sorting': 109, 'number-theory': 70,
    'constructive': 54, 'arrays-hashing': 50, 'combinatorics-probability': 46, 'bitmasks': 16, 'dynamic-programming': 11, 'game-theory': 9, 'prefix-sums': 6,
    'string-algorithms': 2, 'binary-search': 1, 'stacks-queues': 1, 'sliding-window': 1, 'heaps': 1,
  }),
  silver: Object.freeze({
    'implementation': 2278, 'search-enumeration': 1044, 'greedy': 876, 'string-processing': 869, 'sorting': 854, 'arrays-hashing': 480, 'number-theory': 382,
    'graph-traversal': 370, 'dynamic-programming': 342, 'geometry': 263, 'constructive': 260, 'combinatorics-probability': 206, 'prefix-sums': 204,
    'binary-search': 176, 'stacks-queues': 171, 'bitmasks': 104, 'two-pointers': 76, 'ordered-structures': 55, 'trees': 49, 'heaps': 45, 'sliding-window': 43,
    'divide-and-conquer': 37, 'game-theory': 37, 'shortest-paths': 24, 'union-find': 11, 'linear-algebra': 8, 'linked-lists': 7, 'ternary-search': 7,
    'graph-ordering': 4, 'tries': 2, 'string-algorithms': 1, 'range-structures': 1, 'flows-matching': 1,
  }),
  gold: Object.freeze({
    'graph-traversal': 1910, 'dynamic-programming': 1720, 'implementation': 1513, 'greedy': 1184, 'search-enumeration': 1100, 'sorting': 843,
    'arrays-hashing': 574, 'prefix-sums': 543, 'binary-search': 534, 'number-theory': 528, 'string-processing': 520, 'combinatorics-probability': 494,
    'shortest-paths': 490, 'constructive': 459, 'geometry': 449, 'trees': 366, 'bitmasks': 269, 'heaps': 230, 'stacks-queues': 213, 'union-find': 211,
    'two-pointers': 176, 'ordered-structures': 156, 'graph-ordering': 152, 'divide-and-conquer': 130, 'game-theory': 126, 'spanning-trees': 109,
    'range-structures': 60, 'sliding-window': 51, 'ternary-search': 35, 'tries': 19, 'string-algorithms': 18, 'linear-algebra': 13, 'linked-lists': 11,
    'flows-matching': 7,
  }),
  platinum: Object.freeze({
    'dynamic-programming': 3377, 'graph-traversal': 3085, 'range-structures': 2062, 'implementation': 1798, 'trees': 1583, 'greedy': 1483, 'geometry': 1242,
    'combinatorics-probability': 1195, 'binary-search': 1145, 'sorting': 996, 'number-theory': 996, 'constructive': 920, 'bitmasks': 779, 'prefix-sums': 775,
    'arrays-hashing': 748, 'search-enumeration': 746, 'divide-and-conquer': 728, 'string-processing': 716, 'flows-matching': 602, 'shortest-paths': 553,
    'union-find': 478, 'string-algorithms': 424, 'game-theory': 387, 'stacks-queues': 362, 'graph-ordering': 359, 'heaps': 340, 'ordered-structures': 330,
    'linear-algebra': 278, 'two-pointers': 259, 'polynomials-fft': 179, 'spanning-trees': 161, 'tries': 150, 'sliding-window': 114, 'ternary-search': 93,
    'linked-lists': 44,
  }),
});
const bandOf = level => level >= 16 ? 'platinum' : level >= 11 ? 'gold' : level >= 6 ? 'silver' : 'bronze';
const CONCEPTS = Object.freeze(Object.keys(CONCEPT_KEYWORDS).sort());
const MAX_COUNT = Math.max(...Object.values(CF_CONCEPT_COUNTS));

function guarded(haystack, at, needle) {
  const guard = KEYWORD_GUARDS[needle];
  if (!guard) return false;
  return (guard.before ?? []).some(b => haystack.slice(Math.max(0, at - b.length), at) === b)
    || (guard.after ?? []).some(a => haystack.startsWith(a, at + needle.length));
}
// Short Latin keywords (dp, lis, nim, mst) count only as whole words: not inside list, animal or amstrong.
const SHORT_LATIN = /^[a-z]{1,3}$/, LATIN = /[a-z]/;
function insideWord(haystack, at, needle) {
  return SHORT_LATIN.test(needle) && (LATIN.test(haystack[at - 1] ?? '') || LATIN.test(haystack[at + needle.length] ?? ''));
}
function occurrences(haystack, needle) {
  const out = [];
  if (!needle) return out;
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + needle.length)) {
    if (!guarded(haystack, at, needle) && !insideWord(haystack, at, needle)) out.push(at);
  }
  return out;
}
function hits(text, dict = CONCEPT_KEYWORDS) {
  const lower = String(text ?? '').toLowerCase(), out = new Map();
  for (const concept of Object.keys(dict)) {
    let total = 0, first = null;
    for (const keyword of dict[concept]) {
      const found = occurrences(lower, keyword.toLowerCase());
      if (found.length) { total += found.length; if (!first || found[0] < first.at) first = { at: found[0], keyword }; }
    }
    if (total) out.set(concept, { count: total, keyword: first.keyword, at: first.at });
  }
  return out;
}
function sentenceAround(text, at, limit = 120) {
  const s = String(text);
  const start = Math.max(s.lastIndexOf('\n', at - 1), ...['. ', '! ', '? ', '。'].map(p => { const i = s.lastIndexOf(p, at - 1); return i < 0 ? -1 : i + p.length - 1; })) + 1;
  const ends = ['\n', '. ', '! ', '? ', '。'].map(p => s.indexOf(p, at)).filter(i => i >= 0);
  const end = ends.length ? Math.min(...ends) + 1 : s.length;
  const sentence = s.slice(start, end).trim();
  return sentence.length > limit ? sentence.slice(0, limit - 1) + '…' : sentence;
}

/**
 * @param {{memo?: string, code?: string, limit?: number, platform?: string|null, level?: number|null}} input
 * @returns {{version: string, suggestions: Array<{concept: string, source: 'memo'|'code'|'frequency', keyword: string|null, evidence: string|null}>}}
 */
export function suggestConcepts({ memo = '', code = '', limit = SUGGESTION_LIMIT, platform = null, level = null } = {}) {
  const priorCounts = platform === 'baekjoon' ? BOJ_BAND_COUNTS[bandOf(Number(level) || 6)] : CF_CONCEPT_COUNTS;
  const priorMax = Math.max(...Object.values(priorCounts));
  const memoHits = hits(memo);
  // The code is read when the memo names nothing specific (no hit, or only generic concepts such as 정렬 or 문자열).
  const memoSpecific = [...memoHits.keys()].some(concept => !GENERIC_CONCEPTS.has(concept));
  const useCode = !memoSpecific;
  const codeHits = useCode ? hits(code) : new Map();
  if (useCode) for (const [concept, hit] of hits(code, CODE_KEYWORDS)) if (!codeHits.has(concept)) codeHits.set(concept, hit);
  if (useCode && memoHits.size) for (const concept of [...codeHits.keys()]) if (GENERIC_CONCEPTS.has(concept) || memoHits.has(concept)) codeHits.delete(concept);
  const codeWeight = 0.5;
  const scored = CONCEPTS.map((concept, index) => {
    const m = memoHits.get(concept), c = codeHits.get(concept), hit = Boolean(m || c);
    const score = 0.1 * (priorCounts[concept] ?? 0) / priorMax + (m ? 0.5 + 0.01 * m.count : 0) + (c ? codeWeight : 0)
      - (GENERIC_CONCEPTS.has(concept) && !hit ? 20 : 0);
    return { concept, index, score, m, c };
  }).sort((a, b) => b.score - a.score || a.index - b.index);
  const suggestions = scored.slice(0, Math.max(0, Math.min(limit, SUGGESTION_LIMIT))).map(({ concept, m, c }) => (
    m ? { concept, source: 'memo', keyword: m.keyword, evidence: sentenceAround(memo, m.at) }
      : c ? { concept, source: 'code', keyword: c.keyword, evidence: sentenceAround(code, c.at, 100) }
        : { concept, source: 'frequency', keyword: null, evidence: null }));
  return { version: CONCEPT_SUGGEST_VERSION, suggestions };
}

// The learner's own words about one problem: the prose of its "## " section outside fenced blocks and without the
// problem URL. The explanation is written in the body, so this is what the concept suggestions read.
export function problemNotes(markdown, url) {
  const lines = String(markdown ?? '').split(/\r?\n/);
  const start = lines.findIndex((line, i) => /^##\s+/.test(line) && lines.slice(i, i + 4).some(next => next.includes(url)));
  if (start < 0) return '';
  const notes = []; let fenced = false;
  for (const line of lines.slice(start + 1)) {
    if (!fenced && /^##?\s+/.test(line)) break;
    if (/^```/.test(line)) { fenced = !fenced; continue; }
    if (!fenced && line.trim() && !line.includes(url)) notes.push(line.trim());
  }
  return notes.join('\n');
}

// The code block that belongs to one problem in a daily Markdown file: the first fenced block after the "## " section
// that names the problem URL. Empty when the file has none.
export function problemCodeBlock(markdown, url) {
  const lines = String(markdown ?? '').split(/\r?\n/);
  const start = lines.findIndex((line, i) => /^##\s+/.test(line) && lines.slice(i, i + 4).some(next => next.includes(url)));
  if (start < 0) return '';
  const open = lines.findIndex((line, i) => i > start && /^```/.test(line));
  if (open < 0 || lines.slice(start + 1, open).some(line => /^##\s+/.test(line))) return '';
  const close = lines.findIndex((line, i) => i > open && /^```\s*$/.test(line));
  return lines.slice(open + 1, close < 0 ? undefined : close).join('\n');
}
