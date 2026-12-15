// Assembles the ALDY homepage into one folder that GitHub Pages can serve.
//   node site/build.mjs [outDir]        default outDir: site/dist
// Each page is a content fragment in site/pages wrapped by site/layout.mjs. The pages reuse the README's figures and
// screenshots, so those are copied from where they already live instead of being kept twice. The build stops when a
// page points at a file that is not in the output, or uses a character that the subset font does not hold.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMAIN, page } from './layout.mjs';

export { DOMAIN };
const SITE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(SITE, '..');

// path: folder the page is served from ('' is the home page). The source fragment is site/pages/<source>.html.
export const PAGES = [
  {
    path: '', source: 'index', title: 'ALDY · 매일 풀 문제를, 내 기록으로',
    description: 'ALDY는 매일 푼 알고리즘 문제를 Markdown으로 기록하고, 그 기록만으로 다음에 풀 '
      + 'Codeforces·AtCoder·백준 문제를 추천하는 데스크톱 앱입니다.',
  },
  {
    path: 'research', source: 'research', title: '추천 방식과 검증 · ALDY',
    description: 'ALDY가 문제를 추천하는 방식, 점수 계산식, 문제 카탈로그 규모, 평가 데이터와 지표, 재현 방법.',
  },
  {
    path: 'privacy', source: 'privacy', title: '개인정보 처리방침 · ALDY',
    description: 'ALDY 데스크톱 앱과 홈페이지가 다루는 정보, 저장 위치, 외부 서비스 연결, 문의처.',
  },
  {
    path: 'terms', source: 'terms', title: '이용약관 · ALDY',
    description: 'ALDY 데스크톱 앱과 홈페이지의 이용 조건.',
  },
];

// [path in the repository, path in the output]
const FILES = [
  ['site/styles.css', 'styles.css'],
  ['site/main.js', 'main.js'],
  ['site/og.png', 'og.png'],
  ['site/media/demo-baekjoon.mp4', 'media/demo-baekjoon.mp4'],
  ['site/media/demo-baekjoon.jpg', 'media/demo-baekjoon.jpg'],
  ['site/media/demo-codeforces.mp4', 'media/demo-codeforces.mp4'],
  ['site/media/demo-codeforces.jpg', 'media/demo-codeforces.jpg'],
  ['site/fonts/Pretendard-subset.woff2', 'fonts/Pretendard-subset.woff2'],
  ['hosted/public/fonts/Pretendard-LICENSE.txt', 'fonts/Pretendard-LICENSE.txt'],
  ['branding/aldy-icon.svg', 'favicon.svg'],
  ['branding/aldy-icon-256.png', 'assets/aldy-icon-256.png'],
  ['docs/assets/flow.png', 'assets/flow.png'],
  ...['mechanism', 'concept-benchmark', 'performance', 'why-this-problem']
    .map(name => [`docs/assets/evidence/${name}-ko-light.svg`, `assets/${name}-ko-light.svg`]),
  ...['survey', 'dashboard', 'workspace', 'calendar', 'analytics', 'settings']
    .map(name => [`docs/assets/screens/${name}.jpg`, `assets/screens/${name}.jpg`]),
];

// Files whose text is set in the subset font.
const TEXT_SOURCES = [
  'site/layout.mjs', 'site/main.js', 'site/build.mjs',
  ...PAGES.map(({ source }) => `site/pages/${source}.html`),
];

// Every character the pages can show: printable ASCII plus whatever else the sources contain.
export async function pageCharacters() {
  const chars = new Set();
  for (let code = 0x20; code < 0x7f; code += 1) chars.add(String.fromCodePoint(code));
  for (const file of TEXT_SOURCES) {
    for (const char of await readFile(join(ROOT, file), 'utf8')) {
      if (char.codePointAt(0) > 0x7e) chars.add(char);
    }
  }
  return [...chars].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
}

// Local files a page asks for: src, href, poster and data-zoom in the HTML, url() in the CSS.
function localReferences(text, pattern) {
  const refs = new Set();
  for (const match of text.matchAll(pattern)) refs.add(match[1].split('#')[0]);
  return [...refs].filter(ref => ref && !/^[a-z]+:/i.test(ref));
}

export async function build(outDir = join(SITE, 'dist')) {
  await rm(outDir, { recursive: true, force: true });
  for (const [from, to] of FILES) {
    await mkdir(dirname(join(outDir, to)), { recursive: true });
    await cp(join(ROOT, from), join(outDir, to));
  }
  await writeFile(join(outDir, 'CNAME'), `${DOMAIN}\n`);

  const missing = [];
  for (const { path, source, title, description } of PAGES) {
    const body = await readFile(join(SITE, 'pages', `${source}.html`), 'utf8');
    const html = page({ path, title, description, body });
    const dir = join(outDir, path);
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
