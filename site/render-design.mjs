// The design page (%DESIGN%): what a shape, a position, a size and a colour mean in the app, each drawn as the app draws
// it. The texts are written here in Korean; design-words.mjs has them in English and Japanese.
import { DESIGN_WORDS } from './design-words.mjs';

let lang = 'ko'; // the page being made
/** The page's language for a Korean text. */
const t = korean => {
  if (lang === 'ko') return korean;
  const words = DESIGN_WORDS[korean.replace(/\s*\n\s*/g, ' ')];
  if (!words) throw new Error(`site/design-words.mjs has no ${lang} for: ${korean}`);
  return words[lang === 'en' ? 0 : 1];
};
const INK = '#1b1f24', MUTED = '#6b7280', LINE = '#d5dae1';
const BLUE = '#4E79A7', ORANGE = '#F28E2B', GREEN = '#59A14F', TODAY = '#c2600a', REVIEW = '#0F62FE', PICK = '#76B7B2', LATE = '#DA1E28';
// Criterion colours, as in the app's desktop/ui/recommendation/colors.ts.
const ORDER = '#AF82D0', LEVEL_FIT = BLUE, SOLVERS = '#2F9E63';

const svg = (body, width = 132, height = 48) => `<svg class="mark" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">${body}</svg>`;
const circle = (x, y, r, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const line = (x1, y1, x2, y2, stroke, width, extra = '') => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${stroke}" stroke-width="${width}" fill="none" ${extra}/>`;
const diamond = (x, y, r, fill) => `<path d="M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z" fill="${fill}" stroke="${INK}" stroke-width="1.5"/>`;
const word = (x, y, text, extra = '') => `<text x="${x}" y="${y}" font-size="11" fill="${MUTED}" ${extra}>${text}</text>`;
const glyph = (x, y, color, path) => `<g transform="translate(${x} ${y})">${circle(0, 0, 11, color)}`
  + `<path d="${path}" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`;
const icon = (x, y, color, body, size = 24) => `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${color}" stroke-width="2" `
  + `stroke-linecap="round" stroke-linejoin="round">${body}</g>`;
const RETURN = '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5"/>';
const CLOCK = '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>';
const ALERT = '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>';
const STEP = 'M-5.5 5H-2V1.5H1.5V-2H5V-5.5', LEVEL = 'M-5 5V2M0 5V-1M5 5V-5', CHECK = 'M-5.5 0L-1.5 4L5.5 -4';
const swatch = colors => svg(colors.map((color, i) => `<rect x="${2 + i * 26}" y="13" width="22" height="22" rx="4" fill="${color}"/>`).join(''));

// The app's own buttons, drawn as pictures of buttons: they are not pressed here.
const button = (label, { role = '', iconPath = '', extra = '' } = {}) => `<span class="ui-sample ${extra}"${role ? ` style="--role:${role}"` : ''}>`
  + (iconPath ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${iconPath}"/></svg>` : '') + `${t(label)}</span>`;
const PLAY = 'M7 4v16l13-8z', DOWNLOAD = 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3', UNDO = 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5';
const TRASH = 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6';
const REFRESH = 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5';
const samples = (...items) => `<div class="ui-samples">${items.join('')}</div>`;

const table = (rows, heads = ['보이는 것', '뜻', '이렇게 정한 이유']) => `<table class="table marks">
    <thead><tr>${heads.map(head => `<th>${t(head)}</th>`).join('')}</tr></thead>
    <tbody>
${rows.map(([drawing, name, meaning, reason]) => `      <tr><th>${drawing}<span>${t(name)}</span></th><td class="meaning">${t(meaning)}</td><td>${t(reason)}</td></tr>`).join('\n')}
    </tbody>
  </table>`;
// A row of the app's own picture, shown at most at the size it has in the app.
const picture = (src, alt, width, height) => `<button type="button" class="shot update-shot" style="max-width:${width}px" data-zoom="%ROOT%${src}">
    <img src="%ROOT%${src}" width="${width}" height="${height}" loading="lazy" alt="${t(alt)}">
  </button>`;

const sections = () => [
  ['idea', '마크와 채널', `<p class="section-lead">${t(`화면에 그린 점, 선, 면이 <b>마크</b>이고, 그 마크의 위치, 크기, 모양, 색이 <b>채널</b>입니다.
    무엇을 보여 줄지 먼저 정하고, 그 값에 맞는 채널을 고릅니다.`)}</p>
  ${table([
    [svg(line(6, 40, 126, 40, LINE, 1) + circle(38, 40, 5, BLUE) + circle(98, 40, 5, BLUE) + line(6, 12, 60, 12, BLUE, 8) + line(6, 25, 104, 25, BLUE, 8)),
      '위치, 길이, 굵기', '양: 얼마나 큰가', '사람은 위치와 길이의 차이를 색의 진하기보다 정확하게 읽습니다. <a href="https://doi.org/10.1080/01621459.1984.10478080">Cleveland &amp; McGill, 1984</a>'],
    [svg(circle(24, 24, 11, REVIEW) + diamond(66, 24, 13, PICK) + circle(108, 24, 11, GREEN)),
      '모양, 색상', '종류: 무엇인가', '종류에는 크고 작음이 없으므로, 순서가 느껴지지 않는 채널을 씁니다. <a href="https://www.cs.ubc.ca/~tmm/talks/vad/VAD-marks.pdf">Munzner, Visualization Analysis and Design</a>'],
    [svg(circle(24, 24, 12, '#dce4ee', `stroke="${BLUE}" stroke-width="2"`) + circle(66, 24, 12, BLUE)
      + circle(108, 24, 11, BLUE) + circle(108, 24, 17, 'none', `stroke="${ORANGE}" stroke-width="2" stroke-dasharray="4 3"`)),
      '채움, 테두리', '상태: 했는가, 오늘인가', '마크의 위치와 색은 그대로 두고 상태만 덧붙일 수 있습니다.'],
  ], ['채널', '나타내는 값', '이유'])}`],

  ['today', '오늘의 학습', `<p class="section-lead">${t(`왼쪽 두 칸은 밀린 문제와 오늘 복습, 오른쪽 두 칸은 새로 추천한 문제와 그 이유입니다. 띠를 보면 왜 골랐는지 알 수 있습니다.`)}</p>
  ${picture(`media/design/today-map-${lang}.jpg`, '대시보드의 오늘의 학습. 밀린 문제, 오늘 복습, 추천 근거, 추천 후보의 네 칸', '%W%', '%H%')}
  ${table([
    [svg(['', '', '', ''].map((_, i) => `<rect x="${4 + i * 31}" y="6" width="31" height="36" fill="#fff" stroke="${LINE}"/>`).join('')
      + circle(19, 24, 6, LATE) + circle(50, 24, 6, REVIEW) + diamond(112, 24, 8, PICK)),
      '가로 위치', '지금 할 일의 종류', '밀린 문제, 오늘 복습, 추천 순서로 놓아 왼쪽부터 읽으면 됩니다.'],
    [svg(circle(42, 24, 12, REVIEW, `stroke="${INK}" stroke-width="1.5"`) + diamond(92, 24, 14, PICK)),
      '모양', '원은 밀린 문제와 복습, 마름모는 새 추천', '색을 구별하기 어려워도 모양으로 알 수 있습니다.'],
    [svg(line(6, 16, 104, 16, ORDER, 12) + line(6, 27, 104, 27, LEVEL_FIT, 6) + line(6, 34, 104, 34, SOLVERS, 4) + diamond(114, 24, 13, PICK)),
      '띠의 굵기', '그 기준이 점수에 보탠 크기', '가장 굵은 띠가 이 문제를 고른 가장 큰 이유입니다.'],
    [svg(glyph(24, 24, ORDER, STEP) + glyph(66, 24, LEVEL_FIT, LEVEL) + glyph(108, 24, SOLVERS, CHECK)),
      '띠의 색과 기호', '기준의 종류: 학습 순서, 레벨 맞음, 많이 푼 문제', '문제 상세 창의 점수표에서도 같은 색과 기호를 씁니다. 빨강과 초록을 구별하기 어려운 눈에도 나뉘는 색으로 골랐습니다.'],
  ])}`],

  ['icons', '문제 아이콘', `<p class="section-lead">${t(`문제 이름 옆의 작은 아이콘 하나가 그 문제의 현재 상태입니다. 마우스를 올리면 뜻과 이유가 글로 나옵니다.`)}</p>
  ${table([
    [svg(icon(12, 12, MUTED, RETURN) + icon(54, 12, MUTED, ALERT) + icon(96, 12, MUTED, CLOCK)),
      '모양', '복습, 밀린 문제, 추천', '글자 배지는 문제 이름을 밀어냈습니다. 모양만 남기고 글은 필요할 때 보입니다.'],
    [svg(icon(33, 12, MUTED, RETURN) + icon(75, 12, TODAY, RETURN)),
      '주황', '오늘 할 문제', '같은 모양에 색만 바꿔, 목록에서 오늘 할 것이 먼저 눈에 들어옵니다.'],
    [svg(icon(33, 5, TODAY, RETURN) + icon(75, 5, TODAY, RETURN)
      + [[40, 1], [50, 0], [82, 1], [92, 1]].map(([x, on]) => circle(x, 40, 3, on ? TODAY : '#fff', `stroke="${TODAY}" stroke-width="1.2"`)).join('')),
      '점 두 개', '복습 단계: 같은 문제, 비슷한 문제', '단계가 둘뿐이라 숫자보다 점이 짧습니다.'],
  ])}`],

  ['network', '개념 연결망', `<p class="section-lead">${t(`같은 문제에 자주 함께 나오는 개념을 선으로 이은 지도입니다. 개념을 누르면 풀어 볼 문제가 나옵니다.`)}</p>
  ${picture(`media/updates/0.1.7/concept-problems-${lang}.jpg`, '개념 연결망에서 Greedy를 누른 화면', 704, 440)}
  ${table([
    [svg(circle(24, 24, 6, BLUE) + circle(58, 24, 11, BLUE) + circle(104, 24, 18, BLUE)),
      '원의 넓이', '그 개념의 문제 수', '정확한 수보다 많고 적음이 중요한 값이라 넓이로 충분합니다. 정확한 수는 누르면 글로 나옵니다.'],
    [svg(line(10, 14, 122, 14, BLUE, 1.5) + line(10, 32, 122, 32, BLUE, 6)),
      '선의 굵기', '두 개념이 함께 나오는 정도', '굵은 선을 따라가면 함께 공부하기 좋은 개념이 보입니다.'],
    [svg(circle(22, 24, 11, BLUE) + circle(52, 24, 11, GREEN) + circle(82, 24, 11, '#b07aa1') + circle(112, 24, 11, PICK)),
      '색', '함께 나오는 개념끼리의 묶음', '주황과 빨강은 쓰지 않습니다. 주황은 오늘, 빨강은 오류와 밀린 문제에 씁니다.'],
    [svg(circle(42, 24, 13, '#dce4ee', `stroke="${BLUE}" stroke-width="2"`) + circle(92, 24, 13, BLUE)),
      '채움', '칠한 원은 푼 기록이 있는 개념', '빈 원을 찾으면 아직 안 풀어 본 개념이 보입니다.'],
    [svg(circle(66, 24, 12, BLUE) + circle(66, 24, 18, 'none', `stroke="${ORANGE}" stroke-width="2" stroke-dasharray="4 3"`)),
      '주황 점선', '오늘 추천에 나온 개념', '묶음의 색을 가리지 않고 겹쳐 보일 수 있는 채널이 테두리입니다.'],
  ])}`],

  ['charts', '숙련도와 달력', `<p class="section-lead">${t(`비교하려는 값은 같은 눈금 위에 놓습니다. 위치를 이미 쓴 화면에서만 진하기를 씁니다.`)}</p>
  ${table([
    [svg(line(8, 14, 124, 14, LINE, 1) + line(8, 34, 124, 34, LINE, 1) + circle(84, 14, 5, INK) + circle(46, 34, 5, INK)),
      '점의 가로 위치', '개념별 숙련도, 0에서 1', '모든 개념이 한 눈금에 있어 어느 개념이 약한지 바로 비교됩니다.'],
    [svg(['#eef1f4', '#b7cee4', '#85a8cb', '#567da7'].map((color, i) => `<rect x="${6 + i * 31}" y="11" width="26" height="26" rx="4" fill="${color}"/>`).join('')),
      '칸의 진하기', '그날 푼 문제 수: 0, 1, 2, 3 이상', '칸의 위치가 이미 날짜입니다. 남은 채널 중에 순서가 느껴지는 것이 진하기입니다.'],
  ])}`],

  ['colour', '색', `<p class="section-lead">${t(`화면의 틀은 무채색입니다. 색은 데이터, 오늘 할 일, <a href="#buttons">버튼의 역할</a>에만 씁니다.`)}</p>
  ${table([
    [swatch([INK, MUTED, LINE]), '먹색, 회색', '탭, 링크, 구분선, 주요 버튼', '틀에 색이 없어야 데이터의 색이 보입니다.'],
    [swatch([ORANGE, TODAY]), '주황', '오늘', '날짜, 아이콘, 연결망의 테두리에서 같은 뜻입니다. 글자와 아이콘에는 더 진한 주황을 씁니다.'],
    [swatch([LEVEL_FIT, ORDER, SOLVERS, '#A9B62F', '#E8799F']), '기준 색', '추천 기준의 종류', '난이도가 맞는지를 보는 기준은 백준, Codeforces, AtCoder에서 같은 파랑입니다. 다른 기준끼리는 색이 겹치지 않습니다.'],
    [swatch(['#ad5600', '#435f7a', '#ec9a00']), '티어 색', '백준은 solved.ac 티어, Codeforces와 AtCoder는 각 사이트의 레이팅 색', '이미 익숙한 색을 그대로 씁니다.'],
  ])}`],

  ['buttons', '버튼', `<p class="section-lead">${t(`버튼은 모양으로 중요한 정도를, 색으로 누르면 생기는 일을 나타냅니다.`)}</p>
  ${table([
    [samples(button('저장', { extra: 'primary' })), '먹색 채움', '그 구역에서 가장 먼저 할 일', '한 구역에 하나만 둡니다. 여럿이면 무엇을 눌러야 할지 다시 찾게 됩니다.'],
    [samples(button('추천 후보 더 보기')), '테두리', '그 밖의 일', '배경을 회색으로 채우면 누를 수 없는 버튼처럼 보여서, 흰 배경에 테두리만 둡니다.'],
    [samples(button('과거 백준 기록 가져오기', { role: '#1f5fa8', iconPath: DOWNLOAD })), '파랑', '다른 사이트의 자료를 가져오기', '앱이 외부에 연결되는 순간을 누르기 전에 알 수 있습니다.'],
    [samples(button('배치 테스트 시작', { role: '#2c6e25', iconPath: PLAY })), '초록', '테스트 시작', '시간이 드는 일을 시작한다는 표시입니다.'],
    [samples(button('안 푼 새 문제 비우기', { role: '#8a5300', iconPath: UNDO })), '갈색', '저장된 값 바꾸기', '지금 있는 값이 달라지므로 한 번 더 보게 합니다.'],
    [samples(button('키 삭제', { role: '#b3261e', iconPath: TRASH })), '빨강', '삭제, 로그아웃', '없어지는 일에만 씁니다. 색만으로 알리지 않도록 아이콘과 글자를 함께 둡니다.'],
    [samples(button('더 보기', { extra: 'hover' }), button('닫기')), '마우스를 올렸을 때', '지금 누를 버튼 하나', '테두리가 진해지고 옅은 바탕이 깔려, 나란히 있는 버튼과 헷갈리지 않습니다.'],
    [samples(button('받는 중', { iconPath: REFRESH, extra: 'busy' })), '진행 중', '일이 끝나기를 기다리는 중', '아이콘이 돌고 다시 눌리지 않습니다. 끝나면 결과가 글로 나옵니다.'],
    [samples(`<span class="ui-tab on">${t('시각화 보기')}</span>`, `<span class="ui-tab">${t('전체 문제')}</span>`), '탭', '굵은 글자와 밑줄이 지금 보는 화면', '모든 화면의 탭이 같은 모양이라 어디서든 현재 위치를 찾을 수 있습니다.'],
    [samples(`<span class="ui-switch"><i></i>${t('난이도 표시하기')}</span>`, `<span class="ui-switch on"><i></i>${t('난이도 표시하기')}</span>`), '스위치', '꺼짐과 켜짐', '손잡이의 위치와 채움이 함께 바뀝니다. 켜면 그 화면에서 바로 적용됩니다.'],
  ], ['모양', '뜻', '이렇게 정한 이유'])}`],

  ['rules', '화면과 글', `<ul class="facts">
    <li>${t('<b>상자 대신 간격.</b> 관련 있는 것은 가까이 두고, 묶음 사이는 간격이나 얇은 선 하나로 나눕니다.')}</li>
    <li>${t('<b>공간은 내용만큼.</b> 내용이 칸의 40%도 채우지 못하면 줄이거나 옆과 합칩니다.')}</li>
    <li>${t('<b>숫자에는 뜻을.</b> "5"가 아니라 "5 · 자신 있어요"로 적습니다.')}</li>
    <li>${t('<b>숨긴 값은 글로.</b> 난이도를 숨기면 모자이크 대신 "난이도 미표시"라고 적고, 색과 범례에서도 숨깁니다.')}</li>
    <li>${t('<b>설명은 필요할 때.</b> 첫 화면에는 그림과 짧은 이름만 두고, 자세한 설명은 정보 버튼을 누르면 나옵니다.')}</li>
  </ul>`],
];

export function designPage(of, { width, height }) {
  lang = of;
  const parts = sections(), contents = parts.map(([id, title]) => `  <a href="#${id}">${t(title)}</a>`).join('\n');
  const page = parts.map(([id, title, body]) => `<section class="section wrap" id="${id}">\n  <h2>${t(title)}</h2>\n  ${body}\n</section>`).join('\n\n');
  return `<nav class="toc" aria-label="${t('이 페이지의 내용')}">\n${contents}\n</nav>\n\n${page}`.replaceAll('%W%', width).replaceAll('%H%', height);
}
