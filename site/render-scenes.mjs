// The research page's played scenes in three languages: %GOAL_SCENE%, %CLIMB_SCENE%, %PLACEMENT_SCENE%.
import { readFileSync } from 'node:fs';
import { placementPosterior } from '../hosted/mastery/placement.mjs';
import { belief, climb, climber, placement, placementSays } from './scenes.js';

const saved = name => JSON.parse(readFileSync(new URL(`../research/evidence/viz/${name}.json`, import.meta.url), 'utf8'));
const { goals, learners } = saved('goal-weeks');
const TIERS = { ko: ['브론즈', '실버', '골드', '플래티넘', '다이아'], en: ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'],
  ja: ['ブロンズ', 'シルバー', 'ゴールド', 'プラチナ', 'ダイヤ'] };
/** solved.ac levels 1-25 by name: 8 = Silver 3. */
const levelNames = lang => Object.fromEntries(Array.from({ length: 25 }, (_, i) => [i + 1, `${TIERS[lang][Math.floor(i / 5)]} ${5 - i % 5}`]));
const data = value => `<script type="application/json">${JSON.stringify(value)}</script>`;
/** Play, the slider, and for the placement test one step back and forward. */
const controls = ({ play, stop, back, next }, { first, last, unit, now }) => `<div class="scene-controls" hidden>
      ${back ? `<button type="button" class="btn outline small" data-back>${back}</button>` : ''}
      <button type="button" class="btn outline small" data-play data-start="${play}" data-stop="${stop}"><span>${play}</span></button>
      ${next ? `<button type="button" class="btn outline small" data-next>${next}</button>` : ''}
      <input type="range" min="${first}" max="${last}" step="1" value="${last}" aria-label="${unit}"><output>${now}</output></div>`;
// Of 100 people, how many gained 200 points or more in 90 days, by starting rating. About 8,000 Codeforces users, 40,000 starts:
// ALDY-Research research/goal_backplan, B3.
const GAINED = [[null, 1199, 28], [1200, 1399, 14], [1400, 1599, 11], [1600, 1899, 10], [1900, null, 6]];
const GOAL = {
  ko: { goal: '90일 뒤 목표 +%점', points: '%점', meter: '풀 확률', week: '%주', mine: '내 레이팅', play: '재생', stop: '멈춤', weeks: '주',
    legend: ['내 레이팅 (그대로)', '엔진이 추천한 문제'], gained: 'Codeforces에서 90일에 200점 이상 오른 사람 (100명 중, 시작 레이팅별)', start: '시작 레이팅',
    people: n => `${n}명`, range: ([low, high]) => (low === null ? '1200 미만' : high === null ? '1900 이상' : `${low}–${high}`),
    note: `실제 Codeforces 학습자 ${learners}명의 기록을 앱의 엔진에 넣어 계산한, 매주 첫 추천의 가운데 값입니다.` },
  en: { goal: 'Goal: +% in 90 days', points: '%', meter: 'Chance to solve', week: 'Week %', mine: 'Your rating', play: 'Play', stop: 'Pause', weeks: 'week',
    legend: ['Your rating (unchanged)', 'What the engine recommends'],
    gained: 'People who gained 200 points or more in 90 days on Codeforces (out of 100, by starting rating)', start: 'Starting rating',
    people: n => `${n}`, range: ([low, high]) => (low === null ? 'below 1200' : high === null ? '1900 and above' : `${low}–${high}`),
    note: `Records of ${learners} real Codeforces learners in the app's engine, with a rating that stays the same for 90 days: the median of the first pick of each week.` },
  ja: { goal: '90日後の目標 +%', points: '%', meter: '解ける確率', week: '%週目', mine: '自分のレーティング', play: '再生', stop: '停止', weeks: '週',
    legend: ['自分のレーティング（変わらない）', 'エンジンがおすすめした問題'],
    gained: 'Codeforces で90日間に200以上上がった人（100人中、開始レーティング別）',
    start: '開始レーティング',
    people: n => `${n}人`, range: ([low, high]) => (low === null ? '1200未満' : high === null ? '1900以上' : `${low}–${high}`),
    note: `実際の Codeforces 学習者${learners}人の記録をアプリのエンジンに入れ、レーティングが90日間変わらないとしたときの、`
      + `毎週最初のおすすめの中央値です。` },
};

export function goalScene(lang) {
  const { play, stop, weeks, legend, gained, start, people, range, note, ...words } = GOAL[lang], last = goals[0].weeks.length;
  const slim = goals.map(({ gain, weeks: all }) => ({ gain, weeks: all.map(w => ({ week: w.week, at: w.above_rating, chance: w.chance })) }));
  return `<div class="scene" data-scene="goal">
    <p class="scene-legend"><span><i class="is-level"></i>${legend[0]}</span><span><i class="is-pick"></i>${legend[1]}</span></p>
    <div class="scene-panels">
${slim.map(g => `      <div><h4>${words.goal.replace('%', g.gain)}</h4><div data-panel>${climb(g, last, words)}</div></div>`).join('\n')}
    </div>
    ${controls({ play, stop }, { first: 1, last, unit: weeks, now: words.week.replace('%', last) })}
    ${data({ goals: slim, words })}
  </div>
  <p class="figure-note">${note}</p>
  <h4 class="scene-title">${gained}</h4>
  <table class="gained"><thead class="sr-only"><tr><th>${start}</th><th>${gained}</th></tr></thead><tbody>
${GAINED.map(([low, high, n]) => `    <tr><th scope="row">${range([low, high])}</th><td><i style="width:${n}%"></i><b>${people(n)}</b></td></tr>`).join('\n')}
  </tbody></table>`;
}

// Five groups of learners who get better, with the app's engine
const five = saved('five-learners');
const [each, total, problems, real] = [five.people, five.cells.length * five.people, five.problems, five.real_people].map(n => n.toLocaleString('en-US'));
// One colour for each learner: the tier they start in, two shades of Platinum.
const COLOURS = { 5: '#ad5600', 8: '#5b7894', 13: '#d18b00', 16: '#1fae84', 19: '#0d6b63' };
const CLIMB = {
  ko: { labels: 62, week: '%주', weeks: '주', pick: '추천', solved: '혼자 푼 문제', of: '/ %문제', parts: '새 문제 % · 복습 %', reviews: '복습: 같은 문제 %, 비슷한 문제 %', play: '재생', stop: '멈춤',
    legend: ['학습자 한 명의 실력', '실력의 평균', '추천한 문제 난이도의 평균'],
    note: `시작 레벨마다 가상 학습자 ${each}명씩, 모두 ${total}명에게 앱의 엔진 코드로 추천한 결과입니다. 레벨은 모두의 평균이고, 문제 수는 푼 양이 가운데인 10%의 평균입니다. `
      + `날마다 푸는 양, 쉬는 날, 실력이 오르내리는 길은 석 달 뒤 레이팅이 오른 실제 Codeforces 사용자 ${real}명의 기록에서 가져왔습니다. `
      + `옅은 선은 그 기록을 한 달씩 이어 만든 학습자로, 그룹마다 ${five.cells[0].some.length}명입니다. `
      + `실력은 혼자서 절반을 푸는 난이도이고, 문제는 solved.ac의 유형별 개수에 맞춰 만든 ${problems}개입니다. `
      + '문제 수는 실제 사용자가 푼 문제에 걸릴 시간을 계산한 뒤, 그 시간을 자기 레벨의 문제로 채운 수입니다. 문제에 쓰는 시간은 그 티어의 Codeforces 사용자가 대회에서 쓴 시간이고, 같은 문제의 복습은 그 3분의 2로 놓았습니다.' },
  en: { labels: 75, week: 'Week %', weeks: 'week', pick: 'picks', solved: 'Solved alone', of: 'of %', parts: '% new · % reviews', reviews: 'Reviews: % same, % similar', play: 'Play', stop: 'Pause',
    legend: ['Level of one learner', 'Average level', 'Average difficulty of the picks'],
    note: `${total} made-up learners, ${each} at each starting level, given picks by the app's engine code. Levels are the average of them all; `
      + `problems are the average of the middle 10% by how many they did. `
      + `How much they solve each day, their days off and how their level moves come from ${real} real Codeforces users whose rating was higher after three months. `
      + `The thin lines are ${five.cells[0].some.length} learners a group, made by joining months of those records. A level is the difficulty of which a learner solves half alone. `
      + `The ${problems} problems are made up to match the number of each type on solved.ac.`
      + ` To count problems, the time that the real users' problems should take is filled with problems at the learner's own level. `
      + `The time for a problem is the time Codeforces users of that tier took in contests; a repeated problem takes two thirds of it.` },
  ja: { labels: 66, week: '%週目', weeks: '週', pick: 'おすすめ', solved: '自力で解いた問題', of: '/ %問', parts: '新しい問題 % · 復習 %', reviews: '復習：同じ問題%、似た問題%', play: '再生', stop: '停止',
    legend: ['学習者1人の実力', '実力の平均', 'おすすめした問題の難易度の平均'],
    note: `開始レベルごとに仮想の学習者${each}人、合わせて${total}人に、アプリのエンジンのコードでおすすめした結果です。レベルは全員の平均で、問題数は解いた量が中央の10%の平均です。`
      + `毎日解く量、休む日、実力の動きは、3か月後にレーティングが上がった実際の Codeforces ユーザー${real}人の記録から取りました。`
      + `薄い線は、その記録を1か月ずつつないで作った学習者で、グループごとに${five.cells[0].some.length}人です。`
      + `実力は自力で半分を解ける難易度で、問題は solved.ac のタイプ別の数に合わせて作った${problems}問です。`
      + '問題数は、実際のユーザーが解いた問題にかかる時間を計算し、その時間を自分のレベルの問題で埋めた数です。1問にかかる時間は、そのティアの Codeforces ユーザーがコンテストでかけた時間で、同じ問題の復習はその3分の2と置きました。' },
};
export function climbScene(lang) {
  const { play, stop, weeks, legend, note, ...words } = { ...CLIMB[lang], levels: levelNames(lang) }, last = 13;
  const people = five.cells.map(({ level, some, weeks: all }) => {
    let solved = 0, fresh = 0, same = 0, similar = 0;
    return { level, colour: COLOURS[level], some, weeks: all.map(w => {
      fresh += w.fresh; same += w.same; similar += w.similar; solved += w.alone;
      return { week: w.week, real: w.real, at: w.pick, solved: Math.round(solved), fresh: Math.round(fresh), same: Math.round(same), similar: Math.round(similar) };
    }) };
  });
  return `<div class="scene" data-scene="climbers">
    <p class="scene-legend"><span><i class="is-one"></i>${legend[0]}</span><span><i class="is-person"></i>${legend[1]}</span>
      <span><i class="is-pick is-plain"></i>${legend[2]}</span></p>
    <div class="scene-five">
${people.map(p => `      <div data-panel>${climber(p, last, words)}</div>`).join('\n')}
    </div>
    ${controls({ play, stop }, { first: 1, last, unit: weeks, now: words.week.replace('%', last) })}
    ${data({ people, words })}
  </div>
  <p class="figure-note">${note}</p>`;
}

// The placement test
// The three learners of the README's video, with the same answers. The engine asks for the level it believes in; the answers were drawn from the real level.
const PEOPLE = [['A', 2.72, 1, '11101000', '#a8592b'], ['B', 12.72, 14, '01001101', '#b88a1e'], ['C', 19.09, 17, '11001011', '#3f8f86']];
function person([name, real, start, answers, colour]) {
  const items = [];
  for (const a of answers) {
    const { level } = placementPosterior(start, items);
    items.push({ level, solved: a === '1', answer: a === '1' ? 'solved' : 'missed' });
  }
  const app = placementPosterior(start, items), drawn = belief({ start, items }, items.length);
  if (Math.abs(app.mean - drawn.mean) > .01 || Math.abs(app.sd - drawn.sd) > .01) throw new Error(`The placement scene differs from the app for learner ${name}.`);
  return { name, real, start, colour, items: items.map(({ level, solved }) => ({ level, solved })) };
}
const PLACEMENT = {
  ko: { who: '학습자 %', real: '실제 실력', survey: '설문 답', problem: '문제 %:', chance: '풀 확률', solved: '풀었음', missed: '못 풀었음', ready: '첫 문제를 고르는 중',
    after: '%문제 뒤', guess: '추정', count: '%/8문제', play: '재생', stop: '멈춤', back: '← 이전', next: '다음 →', unit: '푼 문제 수',
    legend: ['엔진의 추정 (좁을수록 확신)', '실제 실력과 ±2레벨', '다음에 풀 문제'],
    note: '세 학습자는 예시입니다. 엔진은 실제 실력을 모른 채 답만 보고 추정을 옮깁니다. 문제를 고르고 추정하는 식은 앱과 같습니다.' },
  en: { who: 'Learner %', real: 'real level', survey: 'survey answer', problem: 'Problem %:', chance: 'chance', solved: 'solved', missed: 'not solved', ready: 'choosing the first problem',
    after: 'after % problems', guess: 'Estimate', count: '%/8', play: 'Play', stop: 'Pause', back: '← Back', next: 'Next →', unit: 'problems answered',
    legend: ['What the engine believes (narrow = sure)', 'Real level and ±2 levels', 'Next problem'],
    note: 'Three example learners. The engine does not know the real level: it moves its estimate by the answers alone. The problems and estimates come from the same formula as in the app.' },
  ja: { who: '学習者%', real: '実際の実力', survey: 'アンケートの答え', problem: '問題%：', chance: '解ける確率',
    solved: '解けた', missed: '解けなかった', ready: '最初の問題を選んでいます',
    after: '%問の後', guess: '推定', count: '%/8問', play: '再生', stop: '停止', back: '← 前へ', next: '次へ →', unit: '答えた問題の数',
    legend: ['エンジンの推定（狭いほど確信）', '実際の実力と±2レベル', '次に解く問題'],
    note: '3人の学習者は例です。エンジンは実際の実力を知らず、答えだけを見て推定を動かします。'
      + '問題の選び方と推定の式はアプリと同じです。' },
};
export function placementScene(lang) {
  const { play, stop, back, next, unit, legend, note, who, real, survey, ...words } = { ...PLACEMENT[lang], levels: levelNames(lang), tiers: TIERS[lang].slice(0, 4) };
  const people = PEOPLE.map(person).map(p => ({ ...p, name: who.replace('%', p.name) })), last = 8;
  return `<div class="scene" data-scene="placement">
    <p class="scene-legend"><span><i class="is-belief"></i>${legend[0]}</span><span><i class="is-real"></i>${legend[1]}</span><span><i class="is-pick"></i>${legend[2]}</span></p>
${people.map(p => `    <div class="scene-row"><p><span><b>${p.name}</b> ${real} ${words.levels[Math.round(p.real)]} · ${survey} ${words.levels[p.start]}</span>
      <span data-says>${placementSays(p, last, words)}</span></p>
      <div data-panel>${placement(p, last, words)}</div></div>`).join('\n')}
    ${controls({ play, stop, back, next }, { first: 0, last, unit, now: words.count.replace('%', last) })}
    ${data({ people, words })}
  </div>
  <p class="figure-note">${note}</p>`;
}
