import test from 'node:test';
import assert from 'node:assert/strict';
import {FACTOR_COLORS} from '../ui/recommendation/colors.ts';
import {decodeItem} from '../ui/recommendation/model.ts';
import {REGION_COLORS} from '../ui/recommendation/swarm.ts';

// Distance between two colours in OKLab x100, as seen with normal, protan or deutan vision
// (Machado, Oliveira and Fernandes 2009, full severity).
const VISION = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[.152286, 1.052583, -.204868], [.114503, .786281, .099216], [-.003882, -.048116, 1.051998]],
  deutan: [[.367322, .860646, -.227968], [.280085, .672501, .047413], [-.01182, .04294, .968881]],
};
const linear = hex => hex.slice(1).match(/../g).map(part => parseInt(part, 16) / 255)
  .map(v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
const oklab = ([r, g, b]) => {
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
    .0259040371 * l + .7827717662 * m - .808675766 * s];
};
const seen = (hex, vision) => oklab(VISION[vision].map(row => Math.min(1, Math.max(0, row.reduce((sum, w, i) => sum + w * linear(hex)[i], 0)))));
const distance = (a, b, vision) => 100 * Math.hypot(...seen(a, vision).map((v, i) => v - seen(b, vision)[i]));
const pairs = list => list.flatMap((a, i) => list.slice(i + 1).map(b => [a, b]));

test('criterion colours of one engine stay apart, for red-green colour blindness too', () => {
  for (const ids of [['D', 'I', 'C', 'F', 'K', 'G'], ['S', 'L', 'P']]) for (const [a, b] of pairs(ids)) {
    const at = vision => distance(FACTOR_COLORS[a], FACTOR_COLORS[b], vision);
    assert.ok(at('normal') >= 15, `${a} and ${b}: ${at('normal').toFixed(1)}`);
    assert.ok(Math.min(at('protan'), at('deutan')) >= 8, `${a} and ${b} without red-green: ${Math.min(at('protan'), at('deutan')).toFixed(1)}`);
  }
});

test('one idea has one colour in both engines, and two ideas never share one', () => {
  assert.equal(FACTOR_COLORS.D, FACTOR_COLORS.L);
  const { L, ...others } = FACTOR_COLORS;
  assert.equal(new Set(Object.values(others)).size, Object.keys(others).length);
});

test('a criterion does not wear the colour of today, of overdue problems or of reviews', () => {
  const kept = { today: '#F28E2B', overdue: REGION_COLORS.overdue, reviews: REGION_COLORS.reviews };
  for (const [id, color] of Object.entries(FACTOR_COLORS)) for (const [name, reserved] of Object.entries(kept)) {
    assert.ok(distance(color, reserved, 'normal') >= 14, `${id} and ${name}: ${distance(color, reserved, 'normal').toFixed(1)}`);
  }
});

test('decoded picks carry the shared colours', () => {
  for (const policy of ['boj-lane-v5', 'boj-lane-v4', 'boj-lane-v3']) {
    const lane = decodeItem({ problem_key: 'baekjoon:1000', policy, components: { S: 1, L: .5, P: .2 },
      weights: { step: .5, level: .3, solvers: .2 }, benefit_proxy: .5 + .15 + .04 });
    assert.deepEqual(lane.factors.map(f => [f.id, f.color]), ['S', 'L', 'P'].map(id => [id, FACTOR_COLORS[id]]), policy);
  }
});
