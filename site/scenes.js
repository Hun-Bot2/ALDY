// The research pages' played scenes: a goal out of reach, five groups of learners who get better, five Baekjoon profiles, and the placement test.
// The build draws each scene's last step into the page; in the browser the same functions draw every step.
// Every number is a saved result (research/evidence/viz) or the app's own function. Between two steps only the drawing moves.
// A diamond is the problem the engine picked. Blue = the learner's own level, except with several learners: there a colour is a person.
const INK = '#1f2328', MUTED = '#5b6472', RULE = '#d5dae1', PICK = '#76B7B2', LEVEL = '#4E79A7', RIGHT_ANSWER = '#1a7f37', WRONG = '#c9303e';
const text = (px, py, body, { size = 14, fill = MUTED, weight = 400, anchor = 'start' } = {}) =>
  `<text x="${px}" y="${py}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${body}</text>`;
const fixed = value => Number(value).toFixed(1), percent = value => `${Math.round(value * 100)}%`;
const fill = (words, value) => words.replace('%', value);
const diamond = (px, py, r = 9, colour = PICK) =>
  `<path d="M${fixed(px)} ${fixed(py - r)}l${r} ${r}l${-r} ${r}l${-r} ${-r}z" fill="${colour}" stroke="${INK}" stroke-width="1.5"/>`;
/** The learner, standing on (px, py). */
const learner = (px, py, colour = LEVEL) => `<g transform="translate(${px} ${fixed(py)})"><path d="M-9 0c0-12 3-18 9-18s9 6 9 18z" fill="${colour}"/>`
  + `<circle cy="-25" r="10" fill="#fff" stroke="${INK}" stroke-width="1.4"/><path d="M-10-26a10 10 0 0 1 20 0c-6 1-14 1-20 0z" fill="${colour}"/>`
  + `<circle cx="-3.4" cy="-22" r="1.4" fill="${INK}"/><circle cx="3.4" cy="-22" r="1.4" fill="${INK}"/></g>`;

// A learner who stays at one level, and the problem of each week
const LEFT = 52, RIGHT = 318, WIDTH = 332, TOP = 28, BOTTOM = 170;
const between = (weeks, week, key) => {
  const i = Math.min(weeks.length, Math.floor(week)) - 1, next = weeks[i + 1];
  return next?.[key] == null ? weeks[i][key] : weeks[i][key] + (next[key] - weeks[i][key]) * (week - Math.floor(week));
};
/** One goal: the rating stays, and the problem of each week climbs towards the goal. */
export function climb({ gain, weeks }, week, words) {
  const x = w => LEFT + (w - 1) / 12 * (RIGHT - LEFT), y = v => BOTTOM - v / 400 * (BOTTOM - TOP), ground = y(0);
  const at = between(weeks, week, 'at'), chance = between(weeks, week, 'chance'), px = x(week), py = y(at), now = weeks[Math.floor(week) - 1];
  const path = [...weeks.filter(w => w.week <= week).map(w => `${fixed(x(w.week))} ${fixed(y(w.at))}`), `${fixed(px)} ${fixed(py)}`].join('L');
  const meter = value => fixed(value * (RIGHT - 14)), first = 14 + Number(meter(weeks[0].chance)), right = px > (LEFT + RIGHT) / 2;
  const said = fill(words.points, `${now.at > 0 ? '+' : now.at < 0 ? '−' : '±'}${Math.abs(now.at)}`), when = fill(words.week, now.week);
  return `<svg viewBox="0 0 ${WIDTH} 288" role="img" aria-label="${fill(words.goal, gain)}: ${when}, ${said}, ${words.meter} ${percent(now.chance)}">`
    + [200, 400].map(v => `<path d="M${LEFT} ${fixed(y(v))}H${RIGHT}" stroke="${RULE}" stroke-dasharray="2 4"/>${text(LEFT, fixed(y(v) - 5), `+${v}`, { size: 12.5 })}`).join('')
    + `<path d="M${LEFT} ${fixed(ground)}L${path}L${fixed(px)} ${fixed(ground)}Z" fill="${PICK}" fill-opacity=".22"/>`
    + `<path d="M14 ${fixed(ground)}H${RIGHT}" stroke="${LEVEL}" stroke-width="2"/>`
    + `<path d="M${path}" stroke="${INK}" stroke-width="2" fill="none" stroke-linejoin="round"/>${learner(26, ground)}`
    + text(LEFT, 189, words.mine, { fill: INK, weight: 600 }) + text(RIGHT, 189, fill(words.week, 13), { anchor: 'end' })
    + diamond(px, py) + text(fixed(px + (right ? 9 : -4)), fixed(py - 16), said, { size: 15, fill: INK, weight: 700, anchor: right ? 'end' : 'start' })
    + text(14, 234, words.meter, { size: 15, fill: INK, weight: 600 }) + text(RIGHT, 236, percent(now.chance), { size: 28, fill: INK, weight: 700, anchor: 'end' })
    + `<rect x="14" y="246" width="${RIGHT - 14}" height="14" rx="3" fill="#edf0f4"/><rect x="14" y="246" width="${meter(chance)}" height="14" rx="3" fill="${LEVEL}"/>`
    + `<path d="M${first} 242v22" stroke="${INK}" stroke-width="1.5"/>`
    + `${text(first, 281, `${fill(words.week, 1)} ${percent(weeks[0].chance)}`, { size: 12.5, anchor: 'middle' })}</svg>`;
}

// Five groups of learners who get better, and the engine's picks. Each has a scale of its own, one line a level.
const CHART = [30, 266], EDGE = 186, BELOW = 1.7, ABOVE = 4.5;
/**
 * One starting level. `some`: the weekly level of single learners, drawn thin; `weeks`: the averages of all of them,
 * [{ week, real, at, first, same, fresh, similar }], the last four added up from the first week: problems solved alone the first time, those
 * solved alone when they came back in a review (each problem counts once), new problems, and similar ones. words.labels: room for the level names.
 * The levels are contest strength: a Codeforces rating of 202 + 116.1 a solved.ac level. The heading says so and shows the rating itself.
 */
export function climber({ level, colour, weeks, some }, week, words) {
  const left = words.labels, x = w => left + 6 + (w - 1) / 12 * (EDGE - left - 18);
  const y = v => CHART[1] - (v - level + BELOW) / (BELOW + ABOVE) * (CHART[1] - CHART[0]);
  const now = weeks[Math.floor(week) - 1], path = list => list.map(([a, b]) => `${fixed(a)} ${fixed(b)}`).join('L');
  const upTo = (list, name) => [...list.filter(w => w.week <= week).map(w => [x(w.week), y(w[name])]), [x(week), y(between(list, week, name))]];
  const single = some.map(levels => path(upTo(levels.map((real, i) => ({ week: i + 1, real })), 'real')));
  const picks = upTo(weeks, 'at'), real = upTo(weeks, 'real'), [px, py] = picks.at(-1), [rx, ry] = real.at(-1);
  const sum = name => between(weeks, week, name), first = Math.round(sum('first')), same = Math.round(sum('same')), solved = first + same;
  // What the learner does in a week on average, new problems and both kinds of review.
  const aWeek = Math.round((sum('fresh') + sum('same') + sum('similar')) / week), fresh = Math.round(sum('fresh') / week);
  const rating = v => Math.round(202 + 116.1 * v).toLocaleString('en-US');
  const lines = [-1, 0, 1, 2, 3, 4].filter(k => level + k > 0).map(k => {
    const at = fixed(y(level + k)), here = Math.round(now.at) === level + k;
    return `<path d="M${left} ${at}H${EDGE}" stroke="${RULE}"${k ? ' stroke-dasharray="2 4"' : ''}/>`
      + text(left - 8, Number(at) + 4, words.levels[level + k], { size: 12, anchor: 'end', fill: here ? INK : MUTED, weight: here ? 700 : 400 });
  }).join('');
  return `<svg viewBox="0 -20 192 382" role="img" aria-label="${words.skill.replace('%', words.levels[level])}: `
    + `${fill(words.week, now.week)}, ${words.pick} ${words.levels[Math.round(now.at)]}, ${words.solved} ${solved}">`
    + text(0, -5, words.skill.replace('%', words.levels[level]), { size: 15, fill: INK, weight: 700 })
    + text(0, 14, `Codeforces ${[...new Set([weeks[0].real, between(weeks, week, 'real')].map(rating))].join(' → ')}`, { size: 12.5 }) + lines
    + `<path d="M${single.join('M')}" stroke="${colour}" stroke-opacity=".34" stroke-width="1.1" fill="none" stroke-linejoin="round"/>`
    + `<path d="M${path(real)}" stroke="${colour}" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<path d="M${path(picks)}" stroke="${INK}" stroke-width="1.8" fill="none" stroke-linejoin="round"/>`
    + `<g transform="translate(${fixed(rx)} ${fixed(ry - 3)})">${learner(0, 0, colour)}</g>${diamond(px, py, 8, colour)}`
    + text(0, 292, words.solved, { size: 13 }) + text(0, 320, solved, { size: 26, fill: INK, weight: 700 })
    + text(0, 340, words.alone.replace('%', first).replace('%', same), { size: 12.5 })
    + text(0, 358, words.pace.replace('%', aWeek).replace('%', fresh), { size: 12.5 }) + '</svg>';
}

// Five learners' Baekjoon profiles. A row is a tier: a dot is a problem solved that day, in the row and the colour of its own tier; the line is the tier
// of the profile, which adds up the hardest hundred. The two share the axis because both are solved.ac tiers.
const TIERS = ['#ad5600', '#435f7a', '#ec9a00', '#27e2a4', '#00b4fc', '#ff0062'], ROWS = 7, ROW = 34;
/** Least points of each tier: Bronze 5 to Ruby 5, the last one only to end Diamond 1. */
const LEAST = [30, 60, 90, 120, 150, 200, 300, 400, 500, 650, 800, 950, 1100, 1250, 1400, 1600, 1750, 1900, 2000, 2100, 2200, 2300, 2400, 2500, 2600, 2700];
export const tierAt = points => LEAST.findLastIndex(least => points >= least) + 1;
/** Where the points are inside their tier's row: 8 is the middle of Silver 3. */
const height = points => { const k = tierAt(points); return k - 0.5 + (points - LEAST[k - 1]) / (LEAST[k] - LEAST[k - 1]); };
export function profile({ level, colour, points, days }, week, words) {
  const left = words.labels, bottom = 30 + ROWS * ROW, low = Math.min(level, ...days.flat()), x = d => left + 4 + d / days.length * (EDGE - left - 14);
  const y = v => bottom - (v - low + 0.5) * ROW, day = Math.min(days.length, week * 7), whole = Math.floor(day);
  const now = points[whole] + ((points[whole + 1] ?? points[whole]) - points[whole]) * (day - whole), tier = tierAt(now), py = y(height(now));
  const rows = Array.from({ length: ROWS }, (_, i) => low + i).filter(k => k > 0 && k <= 25).map(k =>
    `<path d="M${left} ${y(k - 0.5)}H${EDGE}" stroke="${RULE}"/>`
    + text(left - 8, y(k) + 4, words.levels[k], { size: 12, anchor: 'end', fill: k === tier ? INK : MUTED, weight: k === tier ? 700 : 400 })).join('');
  let n = 0; // each problem a little above or below the middle of its row, so that neighbours stay apart
  const dots = days.slice(0, whole).flatMap((got, d) => got.map(k =>
    `<circle cx="${fixed(x(d + 0.5))}" cy="${fixed(y(k) + ((n++ * 7) % 17 - 8))}" r="2.1" fill="${TIERS[Math.floor((k - 1) / 5)]}"/>`));
  const line = [...points.slice(0, whole + 1).map((p, d) => `${fixed(x(d))} ${fixed(y(height(p)))}`), `${fixed(x(day))} ${fixed(py)}`].join('L');
  const first = 7 * (Math.max(1, Math.ceil(week - 1e-6)) - 1), solved = days.slice(first, whole).flat();
  const wide = solved.length > 12 ? Math.ceil(solved.length / Math.ceil(solved.length / 12)) : 12; // two even rows, never one left alone
  const chips = solved.map((k, i) => {
    const cx = i % wide * 16, cy = 306 + Math.floor(i / wide) * 17, dark = k <= 10;
    return `<rect x="${cx}" y="${cy}" width="14" height="14" rx="3" fill="${TIERS[Math.floor((k - 1) / 5)]}"/>`
      + text(cx + 7, cy + 11, 5 - (k - 1) % 5, { size: 11, weight: 700, anchor: 'middle', fill: dark ? '#fff' : INK });
  }).join('');
  const heading = `${words.levels[level]} → ${words.levels[tier]}`, said = words.points.replace('%', points[0].toLocaleString('en-US')).replace('%', Math.round(now).toLocaleString('en-US'));
  return `<svg viewBox="0 -20 192 360" role="img" aria-label="${fill(words.week, Math.floor(week))}: ${heading}, ${said}">`
    + text(0, -5, heading, { size: 15, fill: INK, weight: 700 }) + text(0, 14, said, { size: 12.5 }) + rows + `<path d="M${left} ${bottom}H${EDGE}" stroke="${RULE}"/>` + dots.join('')
    + `<path d="M${line}" stroke="#fff" stroke-width="6" fill="none" stroke-linejoin="round"/>`
    + `<path d="M${line}" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`
    + `<g transform="translate(${fixed(x(day))} ${fixed(py - 1)}) scale(.8)">${learner(0, 0, colour)}</g>` + text(0, 298, words.thisWeek, { size: 12.5 }) + chips + '</svg>';
}

// The placement test: what the engine believes after each answer
const SLOPE = 0.45, PRIOR_SD = 3, LEVELS = 20, chanceAt = (theta, level) => 1 / (1 + Math.exp(-SLOPE * (theta - level)));
/** The belief after `step` answers, as in hosted/mastery/placement.mjs; a part of a step counts that part of the next answer. */
export function belief({ start, items }, step) {
  const grid = Array.from({ length: 411 }, (_, i) => -5 + i * 0.1);
  const logs = grid.map(g => items.reduce((sum, item, i) => {
    const p = chanceAt(g, item.level); return sum + Math.max(0, Math.min(1, step - i)) * Math.log(item.solved ? p : 1 - p);
  }, -0.5 * ((g - start) / PRIOR_SD) ** 2));
  const top = Math.max(...logs), weights = logs.map(l => Math.exp(l - top)), all = weights.reduce((a, b) => a + b, 0);
  const mean = grid.reduce((s, g, i) => s + g * weights[i], 0) / all, sd = Math.sqrt(grid.reduce((s, g, i) => s + (g - mean) ** 2 * weights[i], 0) / all);
  return { grid, density: weights.map(w => w / all / 0.1), mean, sd };
}
const mark = (px, py, solved) => `<rect x="${fixed(px - 7)}" y="${fixed(py - 7)}" width="14" height="14" rx="3" fill="${solved ? RIGHT_ANSWER : WRONG}"/>`
  + `<path d="${solved ? 'M-3.4 .4l2.3 2.5l4.6-5.2' : 'M-3-3l6 6M3-3l-6 6'}" transform="translate(${fixed(px)} ${fixed(py)})" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round"/>`;
export function placement(person, step, words, width = 896) {
  const { grid, density, mean, sd } = belief(person, step), done = Math.floor(step + 1e-6), base = 118, tall = 300, part = step - done;
  const x = level => 44 + (level - 0.5) / LEVELS * (width - 52), y = d => base - d * tall, stack = {};
  const inside = grid.map((g, i) => [g, density[i]]).filter(([g]) => g >= 0.5 && g <= LEVELS + 0.5);
  const curve = inside.map(([g, d]) => `${fixed(x(g))} ${fixed(y(d))}`).join('L'), clamp = v => Math.max(0.5, Math.min(LEVELS + 0.5, v));
  const marks = person.items.slice(0, done).map(item => { const n = stack[item.level] = (stack[item.level] ?? 0) + 1; return mark(x(item.level), base - 9 - 16 * (n - 1), item.solved); });
  const next = person.items[done], label = `${words.guess} ${words.levels[Math.max(1, Math.min(LEVELS, Math.round(mean)))]} ±${sd.toFixed(1)}`;
  const near = x(clamp(person.real - 2)), side = x(mean) < 90 ? 'start' : x(mean) > width - 90 ? 'end' : 'middle';
  return `<svg viewBox="0 0 ${width} 158" role="img" aria-label="${person.name}: ${fill(words.after, done)}, ${label}">`
    + `<rect x="${fixed(near)}" y="22" width="${fixed(x(clamp(person.real + 2)) - near)}" height="${base - 22}" fill="${LEVEL}" fill-opacity=".13"/>`
    + `<path d="M${fixed(x(0.5))} ${base}L${curve}L${fixed(x(LEVELS + 0.5))} ${base}Z" fill="${INK}" fill-opacity=".07"/><path d="M${curve}" stroke="${INK}" stroke-width="2" fill="none"/>`
    + `<path d="M${fixed(x(person.real))} 22V${base}" stroke="${LEVEL}" stroke-width="2.5"/>${learner(18, base, person.colour)}<path d="M4 ${base}H${width - 4}" stroke="${INK}" stroke-width="1.2"/>`
    + marks.join('') + (next ? diamond(x(next.level), base - 9 - 16 * (stack[next.level] ?? 0) - (1 - Math.min(1, part * 1.6)) * 14, 8) : '')
    + Array.from({ length: LEVELS }, (_, i) => text(fixed(x(i + 1)), base + 15, 5 - i % 5, { size: 11.5, anchor: 'middle' })).join('')
    + words.tiers.map((name, i) => text(fixed(x(3 + 5 * i)), base + 33, name, { size: 13, fill: INK, weight: 600, anchor: 'middle' })
      + (i ? `<path d="M${fixed(x(0.5 + 5 * i))} ${base}v34" stroke="${RULE}"/>` : '')).join('')
    + text(fixed(Math.max(44, Math.min(width - 4, x(mean)))), 15, label, { size: 13.5, fill: INK, weight: 700, anchor: side }) + '</svg>';
}
/** The line beside a learner: the problem of this step, its chance, and the answer. */
export function placementSays(person, step, words) {
  const item = person.items[Math.max(0, Math.ceil(step) - 1)];
  if (step <= 0) return words.ready;
  return `${fill(words.problem, Math.ceil(step))} ${words.levels[item.level]} · ${words.chance} ${percent(chanceAt(person.real, item.level))} → <b>${item.solved ? words.solved : words.missed}</b>`;
}

// The player: the same buttons for the three scenes
function play(scene, { first, last, msPerStep, draw, says }) {
  const controls = scene.querySelector('.scene-controls'), range = controls.querySelector('input'), output = controls.querySelector('output');
  const button = controls.querySelector('[data-play]'), { start, stop: pause } = button.dataset;
  let frame = 0, at = last;
  const show = () => { draw(at); range.value = Math.floor(at + 1e-6); output.textContent = says(Math.floor(at + 1e-6)); };
  const label = playing => { button.querySelector('span').textContent = playing ? pause : start; };
  const stop = () => { cancelAnimationFrame(frame); frame = 0; label(false); };
  const run = (from, to = last) => {
    stop(); at = from; show();
    let before; label(true);
    const step = now => {
      before ??= now; // a frame's time can be earlier than the moment the play button was pressed
      at = Math.min(to, at + (now - before) / msPerStep); before = now; show();
      if (at < to) frame = requestAnimationFrame(step); else stop();
    };
    frame = requestAnimationFrame(step);
  };
  const go = to => { stop(); at = Math.max(first, Math.min(last, to)); show(); };
  button.addEventListener('click', () => (frame ? go(Math.floor(at)) : run(at >= last ? first : at)));
  range.addEventListener('input', () => go(Number(range.value)));
  controls.querySelector('[data-back]')?.addEventListener('click', () => go(Math.ceil(at) - 1));
  controls.querySelector('[data-next]')?.addEventListener('click', () => { if (at < last) run(Math.floor(at), Math.floor(at) + 1); });
  controls.hidden = false;
  // Plays once by itself when it comes into view, unless the visitor asked for less motion.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!still) {
    const seen = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { seen.disconnect(); if (!frame && at === last) run(first); }
    }, { threshold: .5 });
    seen.observe(scene);
  }
  return { show, again: () => (still ? go(last) : run(first)) };
}
const boxes = (scene, name) => [...scene.querySelectorAll(`[data-${name}]`)];
const widthOf = box => Math.max(320, Math.round(box.clientWidth));
function onResize(scene, player) {
  let width = scene.clientWidth;
  addEventListener('resize', () => { if (scene.clientWidth !== width) { width = scene.clientWidth; player.show(); } });
}
const SCENES = {
  goal(scene, { goals, words }) {
    play(scene, { first: 1, last: 13, msPerStep: 520, says: week => fill(words.week, week),
      draw: week => boxes(scene, 'panel').forEach((box, i) => { box.innerHTML = climb(goals[i], week, words); }) });
  },
  climbers(scene, { people, words }) {
    play(scene, { first: 1, last: 13, msPerStep: 620, says: week => fill(words.week, week),
      draw: week => boxes(scene, 'panel').forEach((box, i) => { box.innerHTML = climber(people[i], week, words); }) });
  },
  profiles(scene, { people, words }) {
    play(scene, { first: 0, last: 13, msPerStep: 900, says: week => fill(words.week, week),
      draw: week => boxes(scene, 'panel').forEach((box, i) => { box.innerHTML = profile(people[i], week, words); }) });
  },
  placement(scene, { people, words }) {
    const rows = boxes(scene, 'panel'), lines = boxes(scene, 'says');
    const player = play(scene, { first: 0, last: 8, msPerStep: 1150, says: step => fill(words.count, step),
      draw: step => people.forEach((person, i) => {
        rows[i].innerHTML = placement(person, step, words, widthOf(rows[i]));
        lines[i].innerHTML = placementSays(person, step, words);
      }) });
    player.show();
    onResize(scene, player);
  },
};
if (typeof document !== 'undefined') {
  document.querySelectorAll('[data-scene]').forEach(scene => SCENES[scene.dataset.scene](scene, JSON.parse(scene.querySelector('script').textContent)));
}
