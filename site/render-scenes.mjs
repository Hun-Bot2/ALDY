// The research pages' played scenes in three languages: %GOAL_SCENE%, %CLIMB_SCENE%, %PROFILE_SCENE%, %PLACEMENT_SCENE%.
import { readFileSync } from 'node:fs';
import { placementPosterior } from '../hosted/mastery/placement.mjs';
import { belief, climb, climber, placement, placementSays, profile, tierAt } from './scenes.js';

const saved = name => JSON.parse(readFileSync(new URL(`../research/evidence/viz/${name}.json`, import.meta.url), 'utf8'));
const { goals, learners } = saved('goal-weeks');
const TIERS = { ko: ['브론즈', '실버', '골드', '플래티넘', '다이아'], en: ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'],
  ja: ['ブロンズ', 'シルバー', 'ゴールド', 'プラチナ', 'ダイヤ'] };
/** solved.ac levels 1-25 by name: 8 = Silver 3. */
const levelNames = lang => Object.fromEntries(Array.from({ length: 25 }, (_, i) => [i + 1, `${TIERS[lang][Math.floor(i / 5)]} ${5 - i % 5}`]));
/** The conditions of a simulation, folded: the page shows what came out, and who wants to check opens the rest. */
const conditions = (title, rows, more = '') => `<details class="more"><summary>${title}</summary>
  <dl class="checks conditions">
${rows.map(([name, body]) => `    <div><dt>${name}</dt><dd>${body}</dd></div>`).join('\n')}
  </dl>${more}</details>`;
const ICONS = { people: '<path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-7 7-7s7 3 7 7M16 3.5a4 4 0 0 1 0 7M18 14.5c2.5.8 4 3.2 4 6.5"/>',
  learner: '<path d="M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM7 8c3 1 7 1 10 0M5 21c0-4 3-6 7-6s7 2 7 6"/>',
  pick: '<path d="M12 3l9 9-9 9-9-9z"/>', measure: '<path d="M4 20V4M4 20h16M8 16l4-5 3 3 5-7"/>' };
/** How the numbers came about, read from left to right: an icon, what it is, how many. */
const flow = steps => `<ol class="how">
${steps.map(([icon, name, detail]) => `    <li><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg><b>${name}</b><span>${detail}</span></li>`).join('\n')}
  </ol>`;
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
const COLOURS = { 5: '#ad5600', 8: '#5b7894', 13: '#d18b00', 16: '#1fae84', 19: '#0d6b63', 21: '#0089c2' };
const shown = five.cells[0].some.length, middle = (five.people / 10).toLocaleString('en-US');
const CLIMB = {
  ko: { labels: 62, skill: '실력 %', week: '%주', weeks: '주', pick: '추천', solved: '혼자 푼 문제', alone: '처음에 % · 복습에서 %', pace: '1주에 %문제 (새 문제 %)', play: '재생', stop: '멈춤',
    legend: ['학습자 한 명의 실력', '실력의 평균', '추천한 문제 난이도의 평균'],
    steps: [['people', '실제 기록', `Codeforces 사용자 ${real}명`], ['learner', '가상 학습자', `그룹마다 ${each}명`], ['pick', '앱의 엔진', '13주 동안 추천'], ['measure', '측정', '실력, 추천 난이도, 문제 수']],
    gained: '시작 레벨이 높을수록 천천히 오릅니다', gainedUnit: '13주 동안 오른 레벨', did: '푼 문제 셋 중 둘은 복습입니다', didUnit: '1주에 푼 문제', kinds: ['새 문제', '같은 문제 다시', '비슷한 문제'],
    title: '실험 조건 자세히', rows: [
      ['실험 방법', `가상 학습자 ${total}명에게 앱의 엔진이 13주 동안 문제를 추천했습니다.`],
      ['실제 기록', `실력이 오르내린 폭과 공부한 시간은 Codeforces 사용자 ${real}명의 실제 기록입니다. 석 달 뒤 레이팅이 오른 사람들입니다. 레이팅 116점을 한 레벨로 옮겼습니다.<br>시간은 연습과 대회를 모두 셉니다.`],
      ['정한 전제', '하루에 한 문제 이상을 풀거나, 복습을 합니다.<br>실제 사용자가 공부한 날은 그룹마다 가운데 값으로 91일 중 15–39일입니다. 그래서 문제 수는 대부분 이 전제로 정해집니다.<br>'
        + '못 푼 문제는 모두 기록하고, 복습을 먼저 풉니다.<br>복습으로 다시 나온 같은 문제는 혼자 풀고, 처음의 3분의 2만큼 시간이 걸립니다.<br>'
        + '날마다 풀면 실력이 더 빨리 오를 수 있지만, 이 자료로는 알 수 없어서 실제 기록대로 두었습니다.<br>석 달 뒤 레이팅이 오른 사람의 기록만 썼으므로, 모든 사용자의 평균보다 빨리 오릅니다.'],
      ['바꾼 조건', `시작 레벨. 다섯 그룹에 ${each}명씩입니다.`],
      ['고정한 조건', `추천 엔진, 문제 ${problems}개, 기간 13주.`],
      ['측정한 값', `<b>실력</b> 혼자서 절반을 풀 수 있는 문제의 티어. 굵은 선은 그룹의 평균, 옅은 선은 그룹마다 학습자 ${shown}명입니다.<br>`
        + `<b>추천 난이도</b> 그 주에 추천한 문제의 평균 레벨.<br><b>문제 수</b> 많이 푼 순서로 줄을 세워, 가운데 ${middle}명을 평균한 값입니다. 자기 레벨의 문제로 세었으므로, 쉬운 문제를 섞으면 같은 시간에 더 많이 풉니다.`],
    ] },
  en: { labels: 75, skill: 'Level: %', week: 'Week %', weeks: 'week', pick: 'picks',
    solved: 'Solved alone', alone: '% at first · % in review', pace: '% a week (% new)', play: 'Play', stop: 'Pause',
    legend: ['Level of one learner', 'Average level', 'Average difficulty of the picks'],
    steps: [['people', 'Real records', `${real} Codeforces users`], ['learner', 'Made-up learners', `${each} in each group`],
      ['pick', "The app's engine", 'picks for 13 weeks'], ['measure', 'Measured', 'level, difficulty, problems']],
    gained: 'The higher the start, the slower the rise', gainedUnit: 'Levels gained in 13 weeks',
    did: 'Two of three problems are reviews', didUnit: 'Problems a week', kinds: ['New', 'Same problem again', 'Similar problem'],
    title: 'All conditions', rows: [
      ['Method', `The app's engine picked problems for ${total} made-up learners for 13 weeks.`],
      ['Real records', `How the level goes up and down, and the study time, are real records of ${real} Codeforces users whose rating was higher after three months. `
        + `116 rating points are taken as one level.<br>The time covers practice and contests.`],
      ['Premises we set', 'At least one problem a day, or a review.<br>The median real user of each group studied on 15–39 of the 91 days, so this premise sets most of the number of problems.<br>'
        + 'Every missed problem is recorded, and reviews come first.<br>The same problem coming back in a review is solved alone, in two thirds of the first time.<br>'
        + 'Daily practice may raise the level faster. These records cannot tell by how much, so the level follows them as they are.<br>'
        + 'Only users whose rating rose are followed, so the rise is faster than the average of all users.'],
      ['What we changed', `The starting level: five groups of ${each}.`],
      ['What we kept fixed', `The engine, the ${problems} problems and the 13 weeks.`],
      ['What we measured', `<b>Level</b> The tier of the problems of which a learner solves half alone. Thick lines are group averages, thin lines ${shown} learners a group.<br>`
        + `<b>Difficulty of the picks</b> The average level of the problems picked that week.<br>`
        + `<b>Problems</b> The average of the middle ${middle} learners, ordered by how many they did.`
        + ` They are problems at the learner's own level; with easier ones mixed in, the same time holds more.`],
    ] },
  ja: { labels: 66, skill: '実力 %', week: '%週目', weeks: '週', pick: 'おすすめ', solved: '自力で解いた問題', alone: '初回 % · 復習で %', pace: '週%問（新しい問題 %）', play: '再生', stop: '停止',
    legend: ['学習者1人の実力', '実力の平均', 'おすすめした問題の難易度の平均'],
    steps: [['people', '実際の記録', `Codeforces ユーザー${real}人`], ['learner', '仮想の学習者', `グループごとに${each}人`], ['pick', 'アプリのエンジン', '13週間おすすめ'], ['measure', '測定', '実力、難易度、問題数']],
    gained: '開始レベルが高いほど、ゆっくり上がります', gainedUnit: '13週で上がったレベル', did: '解いた問題の3問に2問は復習です', didUnit: '1週間に解いた問題', kinds: ['新しい問題', '同じ問題をもう一度', '似た問題'],
    title: '実験の条件を詳しく', rows: [
      ['方法', `仮想の学習者${total}人に、アプリのエンジンが13週間問題をすすめました。`],
      ['実際の記録', `実力が上下した幅と勉強した時間は、Codeforces ユーザー${real}人の実際の記録です。3か月後にレーティングが上がった人たちです。レーティング116点を1レベルに置き換えました。<br>時間は練習とコンテストの両方を数えます。`],
      ['置いた前提', '1日に1問以上解くか、復習をします。<br>実際のユーザーが勉強した日は、グループごとの中央値で91日のうち15–39日です。そのため、問題数はほとんどこの前提で決まります。<br>'
        + '解けなかった問題はすべて記録し、復習を先に解きます。<br>復習でもう一度出た同じ問題は自力で解け、時間は最初の3分の2かかります。<br>毎日解けば、実力がもっと速く上がるかもしれません。この記録では分からないので、実際の記録どおりにしました。<br>3か月後にレーティングが上がった人の記録だけを使ったので、全ユーザーの平均より速く上がります。'],
      ['変えた条件', `開始レベル。5つのグループに${each}人ずつです。`],
      ['固定した条件', `エンジン、問題${problems}問、期間13週。`],
      ['測定した値', `<b>実力</b> 自力で半分を解ける問題のティア。太い線はグループの平均、薄い線はグループごとに学習者${shown}人です。<br>`
        + `<b>おすすめの難易度</b> その週にすすめた問題の平均レベル。<br><b>問題数</b> 多く解いた順に並べ、中央の${middle}人を平均した値です。自分のレベルの問題で数えたので、やさしい問題を混ぜると同じ時間でもっと多く解けます。`],
    ] },
};
const SHADE = [1, .5, .25]; // new, the same problem again, a similar one
export function climbScene(lang) {
  const { play, stop, weeks, legend, title, rows, steps, gained, gainedUnit, did, didUnit, kinds, ...words } = { ...CLIMB[lang], levels: levelNames(lang) }, last = 13;
  const people = five.cells.map(({ level, some, weeks: all }) => {
    let first = 0, fresh = 0, same = 0, similar = 0;
    return { level, colour: COLOURS[level], some, weeks: all.map(w => {
      fresh += w.fresh; same += w.same; similar += w.similar; first += w.alone;
      return { week: w.week, real: w.real, at: w.pick, first: Number(first.toFixed(1)), same: Number(same.toFixed(1)), fresh: Number(fresh.toFixed(1)), similar: Number(similar.toFixed(1)) };
    }) };
  });
  const rise = people.map(p => p.weeks.at(-1).real - p.level), week = people.map(({ weeks: all }) => ['fresh', 'same', 'similar'].map(k => all.at(-1)[k] / last));
  const most = Math.max(...week.map(w => w.reduce((a, b) => a + b))), name = p => `<th scope="row">${words.levels[p.level]}</th>`;
  return `${flow(steps)}
  <div class="scene" data-scene="climbers">
    <p class="scene-legend"><span><i class="is-one"></i>${legend[0]}</span><span><i class="is-person"></i>${legend[1]}</span>
      <span><i class="is-pick is-plain"></i>${legend[2]}</span></p>
    <div class="scene-five">
${people.map(p => `      <div data-panel>${climber(p, last, words)}</div>`).join('\n')}
    </div>
    ${controls({ play, stop }, { first: 1, last, unit: weeks, now: words.week.replace('%', last) })}
    ${data({ people, words })}
  </div>
  <div class="pair">
    <div><h4>${gained}</h4><p>${gainedUnit}</p>
      <table class="bars"><tbody>
${people.map((p, i) => `        <tr>${name(p)}<td><i style="width:${(rise[i] / Math.max(...rise) * 100).toFixed(1)}%;background:${p.colour}"></i></td><td>+${rise[i].toFixed(1)}</td></tr>`).join('\n')}
      </tbody></table></div>
    <div><h4>${did}</h4><p>${didUnit}<span class="kinds">${kinds.map((kind, i) => `<span><i style="opacity:${SHADE[i]}"></i>${kind}</span>`).join('')}</span></p>
      <table class="bars"><tbody>
${people.map((p, i) => `        <tr>${name(p)}<td>${week[i].map((v, k) => `<i title="${kinds[k]} ${v.toFixed(1)}" `
    + `style="width:${(v / most * 100).toFixed(1)}%;background:${p.colour};opacity:${SHADE[k]}"></i>`).join('')}</td>`
    + `<td>${Math.round(week[i].reduce((x, y) => x + y))}</td></tr>`).join('\n')}
      </tbody></table></div>
  </div>
  ${conditions(title, rows)}`;
}

// Five learners who solve what the app picks, and their Baekjoon profile (ALDY-Research research/level_follow/profile_learners.py)
const { learners: profiles, 'learners at each start': many } = saved('profile-learners');
const range = (names, [low, high]) => (low === high ? names[low] : `${names[low]}–${names[high]}`);
const PROFILE = {
  ko: { labels: 62, week: '%주', weeks: '주', points: '% → %점', thisWeek: '이번 주에 처음 푼 문제', play: '재생', stop: '멈춤',
    legend: ['그날 처음 푼 문제 (색은 문제의 티어)', '백준 프로필 티어'], title: '실험 조건 자세히', head: ['시작 티어', '레이팅', '실제 사용자', '이미 푼 문제', '그림의 학습자', '가운데 800명'], people: '명', problems: '개', rows: [
      ['푼 문제', '앱의 엔진이 추천한 문제입니다. 하루에 한 문제 이상을 풀거나, 복습을 합니다. 복습만 한 날과 끝내 풀지 못한 문제에는 점이 없습니다.'],
      ['실제 값', '레이팅이 오르내린 폭과 공부한 시간은 Codeforces 사용자의 실제 기록입니다. 석 달 뒤 레이팅이 오른 사람의 기록만 썼습니다. 공부한 기록이 없는 날에도 한 문제는 풀게 했습니다.'],
      ['계산한 값', '문제를 풀었는지는 실제 기록이 아닙니다. 실력과 난이도로 풀 확률을 구하고, 그 확률대로 정했습니다.'],
      ['시작 레이팅', '골드부터는 프로필 점수가 같은 실제 사용자의 Codeforces 레이팅(가운데 값)입니다. 브론즈와 실버는 비교할 Codeforces 기록이 없어 임의로 정했습니다. 그 티어 문제의 난이도와 같은 레이팅입니다.'],
      ['틀린 문제', '처음에 틀린 문제는 41–54%만 나중에 푼 것으로 셌습니다. Codeforces 사용자가 대회에서 못 푼 문제를 나중에 푼 비율입니다.'],
      ['그림의 학습자', `시작 티어마다 가상 학습자 ${many.toLocaleString('en-US')}명을 계산했습니다. 13주 뒤 프로필 점수가 높은 순서로 세웠을 때 한가운데에 있는 학습자입니다. 아래 표의 "가운데 800명"은 점수가 가장 높은 100명과 가장 낮은 100명을 뺀 범위입니다.`],
      ['시작 프로필', '이미 푼 문제의 수와 난이도, 보너스는 임의로 정했습니다. 다른 값 36가지로 바꿔 계산해도, 13주 뒤 티어는 같거나 한 단계만 달랐습니다.'],
      ['프로필 점수', '푼 문제 가운데 가장 어려운 100개의 레벨을 더하고, 푼 문제 수와 CLASS의 보너스를 얹은 값입니다. CLASS 보너스는 13주 동안 그대로 두었습니다.'],
    ] },
  en: { labels: 75, week: 'Week %', weeks: 'week', points: '% → % points', thisWeek: 'First solved this week', play: 'Play', stop: 'Pause',
    legend: ['A problem first solved that day (colour: its tier)', 'Baekjoon profile tier'], title: 'All conditions',
    head: ['Start', 'Rating', 'Real users', 'Already solved', 'Learner shown', 'Middle 800'], people: ' people', problems: '', rows: [
      ['Problems', "What the app's engine picks. Learners solve at least one problem a day, or do a review. Days with reviews only and problems never solved have no dot."],
      ['Real values', 'How the rating goes up and down, and the study time, are real records of Codeforces users. Only people whose rating was higher after three months are used. '
        + 'On days without a study record, learners still solve one problem.'],
      ['Calculated values', 'Whether a problem is solved is not a real record. The solve chance comes from skill and difficulty, and the result is drawn with that chance.'],
      ['Starting rating', 'From Gold up, the middle Codeforces rating of real users with the same profile points. '
        + 'For Bronze and Silver there are no Codeforces records to compare, so we set it ourselves, to the difficulty of the problems of that tier.'],
      ['Missed problems', 'Of the problems missed at first, 41–54% count as solved later. That is how often Codeforces users later solved what they missed in a contest.'],
      ['Learner shown', `We calculated ${many.toLocaleString('en-US')} made-up learners at each starting tier. `
         + `The one shown stands right in the middle when they are ordered by profile points after 13 weeks. "Middle 800" in the table leaves out the 100 highest and the 100 lowest.`],
      ['Starting profile', 'We set the number of solved problems, their difficulty and the bonus ourselves. With 36 other choices, the tier after 13 weeks was the same or one step away.'],
      ['Profile points', 'The levels of the 100 hardest solved problems, plus bonuses for the number solved and for CLASS. The CLASS bonus stays the same for the 13 weeks.'],
    ] },
  ja: { labels: 66, week: '%週目', weeks: '週', points: '% → %点', thisWeek: '今週初めて解いた問題', play: '再生', stop: '停止',
    legend: ['その日に初めて解いた問題（色は問題のティア）', 'Baekjoon のプロフィールのティア'], title: '実験の条件を詳しく',
    head: ['開始ティア', 'レーティング', '実際のユーザー', 'すでに解いた問題', '図の学習者', '中央の800人'], people: '人', problems: '問', rows: [
      ['解いた問題', 'アプリのエンジンがすすめた問題です。1日に1問以上解くか、復習をします。復習だけの日と、最後まで解けなかった問題には点がありません。'],
      ['実際の値', 'レーティングが上下した幅と勉強した時間は、Codeforces ユーザーの実際の記録です。3か月後にレーティングが上がった人の記録だけを使いました。勉強の記録がない日にも、1問は解かせました。'],
      ['計算した値', '問題が解けたかどうかは、実際の記録ではありません。実力と難易度から解ける確率を求め、その確率どおりに決めました。'],
      ['開始レーティング', 'ゴールドからは、プロフィールの点数が同じ実際のユーザーの Codeforces レーティング（中央値）です。ブロンズとシルバーは、比べられる Codeforces の記録がないので、こちらで決めました。そのティアの問題の難易度と同じレーティングです。'],
      ['解けなかった問題', '最初に解けなかった問題は、41–54%だけを後で解いたと数えました。Codeforces ユーザーがコンテストで解けなかった問題を後で解いた割合です。'],
      ['図の学習者', `開始ティアごとに仮想の学習者${many.toLocaleString('en-US')}人を計算しました。13週後のプロフィールの点数が高い順に並べたとき、ちょうど真ん中にいる学習者です。下の表の「中央の800人」は、点数が最も高い100人と最も低い100人を除いた範囲です。`],
      ['開始プロフィール', '解いた問題の数と難易度、ボーナスはこちらで決めました。別の36通りの値で計算しても、13週後のティアは同じか、1段階違うだけでした。'],
      ['プロフィールの点数', '解いた問題のうち最も難しい100問のレベルを足し、解いた問題数と CLASS のボーナスを加えた値です。CLASS のボーナスは13週の間変えていません。'],
    ] },
};
/** Codeforces points of a level: 202 + 116.1 a level (ALDY-Research research/level_link), to the nearest ten. */
const ratingOf = level => (Math.round((202 + 116.1 * level) / 10) * 10).toLocaleString('en-US');
const weeks13 = { ko: '13주 뒤의 백준 프로필 티어', en: 'Baekjoon profile tier after 13 weeks', ja: '13週後の Baekjoon のプロフィールのティア' };
export function profileScene(lang) {
  const { play, stop, weeks, legend, title, rows, head, people: unit, problems, ...words } = { ...PROFILE[lang], levels: levelNames(lang) }, last = 13;
  const people = profiles.map(({ level, points, days }) => ({ level, colour: COLOURS[level], points, days }));
  return `<div class="scene" data-scene="profiles">
    <p class="scene-legend"><span><i class="is-dot"></i>${legend[0]}</span><span><i class="is-line"></i>${legend[1]}</span></p>
    <div class="scene-five">
${people.map(p => `      <div data-panel>${profile(p, last, words)}</div>`).join('\n')}
    </div>
    ${controls({ play, stop }, { first: 0, last, unit: weeks, now: words.week.replace('%', last) })}
    ${data({ people, words })}
  </div>
  ${conditions(title, rows, `
  <p class="table-note">${weeks13[lang]}</p>
  <table class="table ends"><thead><tr>${head.map(cell => `<th scope="col">${cell}</th>`).join('')}</tr></thead><tbody>
${profiles.map(p => [ratingOf(p.skill), `${p.real_people.toLocaleString('en-US')}${unit}`, `${p.before}${problems}`, words.levels[tierAt(p.points.at(-1))],
    range(words.levels, p.tiers_10_90)]
    .reduce((row, cell, i) => `${row}<td data-label="${head[i + 1]}">${cell}</td>`, `    <tr><th scope="row">${words.levels[p.level]}</th>`)).join('</tr>\n')}</tr>
  </tbody></table>`)}`;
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
