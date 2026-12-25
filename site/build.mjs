// Assembles the ALDY homepage into one folder that GitHub Pages can serve.
//   node site/build.mjs [outDir]        default outDir: site/dist
// Each page is a content fragment in site/pages wrapped by site/layout.mjs. The pages reuse the README's figures and
// screenshots, so those are copied from where they already live instead of being kept twice. The build stops when a
// page points at a file that is not in the output, or uses a character that the subset font does not hold.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMAIN, LANGS, page, pagePath, researchTabs } from './layout.mjs';
import { designPage } from './render-design.mjs';
import { climbScene, goalScene, placementScene, profileScene } from './render-scenes.mjs';
import { readable } from './lines.mjs';
import { latestUpdate, updatesPage } from './render-updates.mjs';

export { DOMAIN };
const SITE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(SITE, '..');

// One entry per page and language. section: '' for the home page, otherwise the folder name. The source fragment is
// site/pages/<section or index>.html for Korean and site/pages/<lang>/<...>.html for English and Japanese; path is the
// folder the page is served from.
const META = {
  ko: {
    '': ['ALDY · 매일 풀 문제를, 내 기록으로',
      'ALDY는 매일 푼 알고리즘 문제를 Markdown으로 기록하고, 그 기록만으로 다음에 풀 '
        + 'Codeforces·AtCoder·백준 문제를 추천하는 데스크톱 앱입니다.'],
    guide: ['사용 안내서 · ALDY', '설치한 뒤 설문, 저장소 연결, solved.ac 키 등록, 첫 풀이 기록까지의 순서.'],
    research: ['추천 방식과 검증 · ALDY',
      'ALDY가 Codeforces와 AtCoder 문제를 고르는 방식, 점수 계산식, 실제 대회 기록으로 확인한 결과.'],
    'research/baekjoon': ['백준 추천과 검증 · ALDY', 'ALDY가 백준 문제를 고르는 방식, 레벨 계산식, 백준 프로필과 배치 테스트의 모의실험, 한계.'],
    'research/data': ['공통 계산과 데이터 · ALDY', '두 추천이 함께 쓰는 입력, 개념, 하루 양과 복습, 문제 카탈로그 규모, 평가 데이터와 재현 방법.'],
    design: ['화면 설계 · ALDY', 'ALDY의 화면에서 위치, 크기, 모양, 색이 무엇을 뜻하는지와 그렇게 정한 이유.'],
    updates: ['업데이트 · ALDY', 'ALDY 버전마다 새로 생긴 기능, 바뀐 점, 고친 문제를 화면과 함께 정리한 목록.'],
    privacy: ['개인정보 처리방침 · ALDY', 'ALDY 데스크톱 앱과 홈페이지가 다루는 정보, 저장 위치, 외부 서비스 연결, 문의처.'],
    terms: ['이용약관 · ALDY', 'ALDY 데스크톱 앱과 홈페이지의 이용 조건.'],
  },
  en: {
    '': ['ALDY · Your next problem, from your own log',
      'ALDY is a desktop app that keeps a daily Markdown log of the algorithm problems you solve, and uses that log '
        + 'alone to recommend the next Codeforces, AtCoder and Baekjoon problems.'],
    guide: ['User guide · ALDY',
      'From installation to your first recorded solve: survey, repository, solved.ac key and commit.'],
    design: ['Design · ALDY', 'What position, size, shape and colour mean on the screens of ALDY, and why.'],
    research: ['Method and results · ALDY',
      'How ALDY picks Codeforces and AtCoder problems: score formulas, and what real contest records say about them.'],
    'research/baekjoon': ['Baekjoon: method and results · ALDY',
      'How ALDY picks Baekjoon problems: level formulas, simulations of the Baekjoon profile and the placement test, and limits.'],
    'research/data': ['Shared calculations and data · ALDY',
      'What both kinds of picks share: input, concepts, daily amount and reviews, catalog size, evaluation data, and how to reproduce it.'],
    updates: ['Updates · ALDY', 'What each version of ALDY added, changed and fixed, with pictures of the screens.'],
    privacy: ['Privacy policy · ALDY',
      'What the ALDY desktop app and website handle, where it is stored, which services they connect to, and whom to contact.'],
    terms: ['Terms of use · ALDY', 'Terms for using the ALDY desktop app and website.'],
  },
  ja: {
    '': ['ALDY · 次に解く問題を、自分の記録から',
      'ALDY は毎日解いたアルゴリズム問題を Markdown で記録し、その記録だけから次に解く '
        + 'Codeforces・AtCoder・Baekjoon の問題を推薦するデスクトップアプリです。'],
    guide: ['使い方ガイド · ALDY', 'アンケート、リポジトリの接続、solved.ac キーの登録、最初の解答の記録までの手順。'],
    design: ['画面設計 · ALDY', 'ALDY の画面で位置、大きさ、形、色が何を意味するかと、そう決めた理由。'],
    research: ['推薦の仕組みと検証 · ALDY',
      'ALDY が Codeforces と AtCoder の問題を選ぶ仕組み、スコアの計算式、実際のコンテストの記録で確かめた結果。'],
    'research/baekjoon': ['Baekjoon の推薦と検証 · ALDY',
      'ALDY が Baekjoon の問題を選ぶ仕組み、レベルの計算式、プロフィールとレベル診断のシミュレーション、限界。'],
    'research/data': ['共通の計算とデータ · ALDY', '2つのおすすめが共通で使う入力、概念、1日の量と復習、問題カタログの規模、評価データと再現方法。'],
    updates: ['アップデート · ALDY', 'ALDY のバージョンごとの新機能、変わった点、直した問題を画面と一緒にまとめた一覧。'],
    privacy: ['プライバシーポリシー · ALDY',
      'ALDY デスクトップアプリとウェブサイトが扱う情報、保存場所、外部サービスとの接続、問い合わせ先。'],
    terms: ['利用規約 · ALDY', 'ALDY デスクトップアプリとウェブサイトの利用条件。'],
  },
};

export const PAGES = LANGS.flatMap(lang => Object.entries(META[lang]).map(([section, [title, description]]) => ({
  lang, section, title, description,
  path: pagePath(lang, section).replace(/\/$/, ''),
  source: `${lang === 'ko' ? '' : `${lang}/`}${section || 'index'}`,
})));

// [path in the repository, path in the output]
const FILES = [
  ['site/styles.css', 'styles.css'],
  ['site/main.js', 'main.js'],
  ['site/og.png', 'og.png'],
  ['site/media/demo-tour.mp4', 'media/demo-tour.mp4'],
  ['site/media/demo-tour.jpg', 'media/demo-tour.jpg'],
  ['site/character.js', 'character.js'],
  ['site/scenes.js', 'scenes.js'],
  ['site/character-core.js', 'character-core.js'],
  ['site/media/character', 'media/character'],
  ['site/media/updates', 'media/updates'],
  ['site/media/design', 'media/design'],
  ['site/media/research', 'media/research'],
  ['site/media/guide', 'media/guide'],
  ['site/fonts/Pretendard-subset.woff2', 'fonts/Pretendard-subset.woff2'],
  ['hosted/public/fonts/Pretendard-LICENSE.txt', 'fonts/Pretendard-LICENSE.txt'],
  ['branding/aldy-icon.svg', 'favicon.svg'],
  ['branding/aldy-icon-256.png', 'assets/aldy-icon-256.png'],
  ...['flow', 'flow-en', 'flow-ja'].map(name => [`docs/assets/${name}.png`, `assets/${name}.png`]),
  ...['mechanism', 'concept-benchmark', 'performance', 'placement-accuracy', 'placement-tiers'].flatMap(name => LANGS
    .map(lang => [`docs/assets/evidence/${name}-${lang}-light.svg`, `assets/${name}-${lang}-light.svg`])),
  ...['survey', 'dashboard', 'explorer', 'workspace', 'calendar', 'analytics', 'settings', 'settings-solvedac']
    .map(name => [`docs/assets/screens/${name}.jpg`, `assets/screens/${name}.jpg`]),
];

// Files whose text is set in the subset font.
const TEXT_SOURCES = [
  'site/layout.mjs', 'site/main.js', 'site/scenes.js', 'site/build.mjs', 'site/updates.mjs', 'site/render-updates.mjs', 'site/render-design.mjs', 'site/design-words.mjs', 'site/render-scenes.mjs',
  ...PAGES.map(({ source }) => `site/pages/${source}.html`),
];
// Pretendard has no kana, kanji or full-width forms. Those characters are drawn by the visitor's Japanese system font
// (the Japanese font list in styles.css), so the subset leaves them out.
const JAPANESE = /[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/u;
const JAPANESE_BREAK = new RegExp(`(${JAPANESE.source})\\n\\s*(${JAPANESE.source})`, 'gu');

// Every character the pages can show: printable ASCII plus whatever else the sources contain.
export async function pageCharacters() {
  const chars = new Set();
  for (let code = 0x20; code < 0x7f; code += 1) chars.add(String.fromCodePoint(code));
  const texts = await Promise.all(TEXT_SOURCES.map(file => readFile(join(ROOT, file), 'utf8')));
  for (const text of texts) {
    for (const char of text) {
      if (char.codePointAt(0) > 0x7e && !JAPANESE.test(char)) chars.add(char);
    }
  }
  return [...chars].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
}

// Local files a page asks for: src, href, poster and data-zoom in the HTML, url() in the CSS.
function localReferences(text, pattern) {
  const refs = new Set();
  for (const match of text.matchAll(pattern)) refs.add(match[1].split(/[?#]/)[0]);
  return [...refs].filter(ref => ref && !/^[a-z]+:/i.test(ref));
}

// Browsers keep a file for a while under the same address, so a changed figure would still show the old one. Each
// local file a page points at gets ?v=<hash of its bytes>: the address changes exactly when the file does. The font
// is left alone so its preload and the stylesheet's url() stay one request.
function versioned(html, dir) {
  return html.replace(/(\s(?:src|href|poster|data-zoom)=")([^"?#]+)"/g, (whole, attr, ref) => {
    if (/^[a-z]+:/i.test(ref) || ref.startsWith('fonts/') || ref.includes('/fonts/')) return whole;
    const file = join(dir, ref);
    if (!existsSync(file) || !statSync(file).isFile()) return whole;
    const hash = createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10);
    return `${attr}${ref}?v=${hash}"`;
  });
}

async function replaceAsync(text, pattern, fn) {
  const parts = await Promise.all([...text.matchAll(pattern)].map(match => fn(match[1])));
  let i = 0;
  return text.replace(pattern, () => parts[i++]);
}

export async function build(outDir = join(SITE, 'dist')) {
  await rm(outDir, { recursive: true, force: true });
  for (const [from, to] of FILES) {
    await mkdir(dirname(join(outDir, to)), { recursive: true });
    await cp(join(ROOT, from), join(outDir, to), { recursive: true });
  }
  await writeFile(join(outDir, 'CNAME'), `${DOMAIN}\n`);

  const missing = [];
  for (const { lang, section, path, source, title, description } of PAGES) {
    let body = await readFile(join(SITE, 'pages', `${source}.html`), 'utf8');
    // The list of versions is written once, in site/updates.mjs.
    body = body.replace('%UPDATES%', () => updatesPage(lang)).replace('%LATEST%', () => latestUpdate(lang))
      .replace('%GOAL_SCENE%', () => goalScene(lang)).replace('%CLIMB_SCENE%', () => climbScene(lang))
      .replace('%PROFILE_SCENE%', () => profileScene(lang)).replace('%TABS%', () => researchTabs(lang, section)).replace('%PLACEMENT_SCENE%', () => placementScene(lang))
      .replace('%DESIGN%', () => designPage(lang, { width: 797, height: 440 }));
    // Japanese puts no space between words, so a line break inside a sentence would show as one. Join those lines.
    if (lang === 'ja') body = body.replace(JAPANESE_BREAK, '$1$2');
    if (!['privacy', 'terms'].includes(section)) body = readable(body);
    // Formulas are SVG made by site/math/render.mjs; %EQ:name% puts site/math/name.svg in place.
    body = await replaceAsync(body, /%EQ:([a-z0-9-]+)%/g, name => readFile(join(SITE, 'math', `${name}.svg`), 'utf8').then(svg => svg.trim()));
    const dir = join(outDir, path);
    const html = versioned(page({ lang, section, title, description, body }), dir);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'index.html'), html);
    for (const ref of localReferences(html, /\s(?:src|href|poster|data-zoom)="([^"]+)"/g)) {
      const target = join(dir, ref);
      if (!existsSync(target) && !PAGES.some(other => resolve(join(outDir, other.path)) === resolve(target))) {
        missing.push(`${path || 'home'}: ${ref}`);
      }
    }
  }
  const css = await readFile(join(outDir, 'styles.css'), 'utf8');
  for (const ref of localReferences(css, /url\(['"]?([^'")]+)['"]?\)/g)) {
    if (!existsSync(join(outDir, ref))) missing.push(`styles.css: ${ref}`);
  }
  if (missing.length) throw new Error(`Pages point at files that are not in the output:\n${missing.join('\n')}`);

  const held = new Set(await readFile(join(SITE, 'fonts/glyphs.txt'), 'utf8'));
  const absent = (await pageCharacters()).filter(char => !held.has(char));
  if (absent.length) {
    throw new Error(`The subset font lacks: ${absent.join(' ')}\nRun: node site/subset-font.mjs`);
  }
  return { outDir, files: FILES.length + PAGES.length + 1 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { outDir, files } = await build(process.argv[2] ? resolve(process.argv[2]) : undefined);
  console.log(`Wrote ${files} files to ${outDir}`);
}
