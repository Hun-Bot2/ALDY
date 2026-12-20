import test from 'node:test';
import assert from 'node:assert/strict';
import { levelLabel, placementLeftText, shouldOfferMonth, shouldOfferPlacement, startPointSummary } from '../ui/start-point.mjs';

test('solved.ac level labels', () => {
  assert.deepEqual([1, 4, 6, 15, 30, 0, 31].map(levelLabel), ['Bronze V', 'Bronze II', 'Silver V', 'Gold I', 'Ruby I', '', '']);
});

test('start point summary names the source of the start level', () => {
  assert.deepEqual(startPointSummary(null), ['아직 시작점이 없어요. 설문의 solved.ac 티어로 시작합니다.']);
  const view = { past_solves: { n: 173, p25: 2, median: 3, p75: 5, max: 15 },
    placement: { finished_at: null, items: [1, 2], state: { max_items: 8 } }, start_level: { level: 5, source: 'past_solves' } };
  assert.deepEqual(startPointSummary(view), ['과거 기록 173문제 · 중앙값 Bronze III · 최고 Gold I', '배치 테스트 진행 중 2/8', '지금 시작 레벨 Bronze I (과거 기록 상위 25%)']);
});

test('the placement test is offered once, only while it can still set the start level', () => {
  const view = { account: { configured: true }, placement: null, placement_skipped_at: null };
  assert.equal(shouldOfferPlacement(view, { solves: 0 }), true);
  assert.equal(shouldOfferPlacement({ ...view, account: { configured: false } }, { solves: 0 }), false);
  assert.equal(shouldOfferPlacement({ ...view, placement: { items: [] } }, { solves: 0 }), false);
  assert.equal(shouldOfferPlacement({ ...view, placement_skipped_at: '2026-12-16T00:00:00Z' }, { solves: 0 }), false);
  assert.equal(shouldOfferPlacement(view, { solves: 3 }), false);
  assert.equal(shouldOfferPlacement(view, null), false);
});

test('the month of problems is offered once, after the key, and not during a placement test', () => {
  const view = { account: { configured: true }, placement: null }, lane = { month: { problems: 234, fetched: null, skipped_at: null } };
  assert.equal(shouldOfferMonth(view, lane), true);
  assert.equal(shouldOfferMonth({ account: { configured: false } }, lane), false);
  assert.equal(shouldOfferMonth({ ...view, placement: { items: [] } }, lane), false);
  assert.equal(shouldOfferMonth({ ...view, placement: { finished_at: 'x' } }, lane), true);
  assert.equal(shouldOfferMonth(view, { month: { ...lane.month, fetched: { done: 78 } } }), false);
  assert.equal(shouldOfferMonth(view, { month: { ...lane.month, skipped_at: 'x' } }), false);
  assert.equal(shouldOfferMonth(view, null), false);
});

test('leaving a placement test says how far it got, whether the result counts, and its error', () => {
  const early = placementLeftText({ items: [1, 2], state: { max_items: 8, min_items: 5, estimate: { sd: 2.14 } } });
  assert.deepEqual(early, { progress: '2/8문제까지 답했어요.', accuracy: '5문제 전에 멈추면 결과를 시작 레벨로 쓰지 않아요. 지금 추정 오차 ±2.1레벨' });
  const late = placementLeftText({ items: [1, 2, 3, 4, 5, 6], state: { max_items: 8, min_items: 5, estimate: { sd: 1.2 } } });
  assert.equal(late.accuracy, '여기서 끝내면 결과는 쓰지만, 끝까지 풀 때보다 오차가 커요. 지금 추정 오차 ±1.2레벨');
});
