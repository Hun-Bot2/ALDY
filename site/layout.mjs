// The shell every page shares: head, icon sprite, header and footer. `root` is the path from the page back to the
// site root ('' for the home page, '../' for a page in a folder, '../../' for en/research), so the built site also works
// under a sub-path. Korean pages sit at the root; English and Japanese ones under en/ and ja/.
export const DOMAIN = 'aldy.hun-bot.dev';
const REPO = 'https://github.com/Hun-Bot2/ALDY';

const SPRITE = `<svg width="0" height="0" class="sprite" aria-hidden="true">
  <symbol id="i-download" viewBox="0 0 24 24">
    <path d="M12 3v12m0 0-5-5m5 5 5-5M4 20h16"/>
  </symbol>
  <symbol id="i-arrow" viewBox="0 0 24 24">
    <path d="M4 12h16m0 0-6-6m6 6-6 6"/>
  </symbol>
  <symbol id="i-external" viewBox="0 0 24 24">
    <path d="M14 4h6v6m0-6-9 9M10 6H5v13h13v-5"/>
  </symbol>
  <symbol id="i-close" viewBox="0 0 24 24">
    <path d="M6 6l12 12M18 6 6 18"/>
  </symbol>
  <symbol id="i-new" viewBox="0 0 24 24">
    <path d="M12 4v16M4 12h16"/>
  </symbol>
  <symbol id="i-changed" viewBox="0 0 24 24">
    <path d="M4 8h15m0 0-4-4m4 4-4 4M20 16H5m0 0 4-4m-4 4 4 4"/>
  </symbol>
  <symbol id="i-fixed" viewBox="0 0 24 24">
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.4-3.4a6 6 0 0 1-7.9 7.9L6.6 20.4a2.1 2.1 0 0 1-3-3l6.6-6.6a6 6 0 0 1 7.9-7.9z"/>
  </symbol>
  <symbol id="i-mail" viewBox="0 0 24 24">
    <path d="M3 6h18v12H3zM3 7l9 6 9-6"/>
  </symbol>
  <symbol id="i-github" viewBox="0 0 24 24">
    <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5
      0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5
      -.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/>
    <path d="M9 18c-4.51 2-5-2-7-2"/>
  </symbol>
</svg>`;

const MARK = `<svg class="brand-mark" viewBox="100 100 824 824" aria-hidden="true">
        <defs><linearGradient id="mark-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#2e333a"/><stop offset="1" stop-color="#16191d"/>
        </linearGradient></defs>
        <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#mark-bg)"/>
        <path d="M318 742 L512 268 L706 742" fill="none" stroke="#fff" stroke-width="92"
          stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M392 598 L470 672 L640 500" fill="none" stroke="#edc948" stroke-width="72"
          stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;

export const LANGS = ['ko', 'en', 'ja'];
// Folder each language lives in.
export const PREFIX = { ko: '', en: 'en/', ja: 'ja/' };

// The not-affiliated sentence stays in Korean on every page, as the README does, with a translation next to it
// (docs/legal/boj-terms-2026-12-09.md).
const NOT_AFFILIATED = 'ALDY는 백준 온라인 저지의 공식 앱이나 제휴 앱이 아닙니다.';

const TEXT = {
  ko: {
    locale: 'ko_KR', skip: '본문으로 건너뛰기', home: 'ALDY 처음으로', menu: '주요 메뉴', languages: '언어',
    intro: '소개', news: '새로운 내용', onPage: '이 페이지', flow: '사용 흐름', screens: '화면', research: '추천 방식과 검증', install: '설치', design: '화면 설계', updates: '업데이트', guide: '사용 안내서',
    privacy: '개인정보 처리방침', terms: '이용약관', repo: 'GitHub 저장소',
    credit: `백준 문제의 출처는 <a href="https://www.acmicpc.net">백준 온라인 저지</a>입니다.
      ${NOT_AFFILIATED}`,
  },
  en: {
    locale: 'en_US', skip: 'Skip to content', home: 'ALDY home', menu: 'Main menu', languages: 'Language',
    intro: 'Home', news: "What's new", onPage: 'On this page', flow: 'How it works', screens: 'Screens', research: 'Method and results', install: 'Install', design: 'Design', updates: 'Updates',
    guide: 'User guide',
    privacy: 'Privacy policy', terms: 'Terms of use', repo: 'GitHub repository',
    credit: `Baekjoon problems come from <a href="https://www.acmicpc.net">Baekjoon Online Judge</a>.
      ${NOT_AFFILIATED} (ALDY is not an official or affiliated app of Baekjoon Online Judge.)`,
  },
  ja: {
    locale: 'ja_JP', skip: '本文へ移動', home: 'ALDY トップ', menu: 'メインメニュー', languages: '言語',
    intro: 'ホーム', news: '新しい内容', onPage: 'このページ', flow: '使い方', screens: '画面', research: '推薦の仕組みと検証', install: 'インストール', design: '画面設計', updates: 'アップデート', guide: '使い方ガイド',
    privacy: 'プライバシーポリシー', terms: '利用規約', repo: 'GitHub リポジトリ',
    credit: `Baekjoon の問題の出典は <a href="https://www.acmicpc.net">Baekjoon Online Judge</a> です。
      ${NOT_AFFILIATED}（ALDY は Baekjoon Online Judge の公式アプリや提携アプリではありません。）`,
  },
};
const LANG_NAME = { ko: '한국어', en: 'English', ja: '日本語' };

// lang: 'ko', 'en' or 'ja'. section: '' for the home page, otherwise 'guide', 'research', 'updates', 'privacy' or 'terms'.
export function pagePath(lang, section) {
  return `${PREFIX[lang]}${section ? `${section}/` : ''}`;
}

// The research pages: contests, Baekjoon, and what the two share. One row of tabs under the title; the header keeps one entry.
const RESEARCH = [
  ['research', { ko: ['대회', 'Codeforces · AtCoder'], en: ['Contests', 'Codeforces · AtCoder'], ja: ['コンテスト', 'Codeforces · AtCoder'] }],
  ['research/baekjoon', { ko: ['백준', '레벨 · 프로필 · 배치 테스트'], en: ['Baekjoon', 'level · profile · placement test'], ja: ['Baekjoon', 'レベル · プロフィール · レベル診断'] }],
  ['research/data', { ko: ['공통', '기록 · 복습 · 카탈로그 · 재현'], en: ['Shared', 'records · reviews · catalog · reproduce'], ja: ['共通', '記録 · 復習 · カタログ · 再現'] }],
];
export function researchTabs(lang, section) {
  return `<nav class="tabs" aria-label="${TEXT[lang].research}">
${RESEARCH.map(([name, words]) => `    <a href="%HOME%${name}/"${name === section ? ' aria-current="page"' : ''}><b>${words[lang][0]}</b><span>${words[lang][1]}</span></a>`).join('\n')}
  </nav>`;
}

export function page({ lang = 'ko', section = '', title, description, body }) {
  const t = TEXT[lang];
  const path = pagePath(lang, section);
  const root = '../'.repeat(path.split('/').filter(Boolean).length);
  const url = `https://${DOMAIN}/${path}`;
  const base = `${root}${PREFIX[lang]}`; // this language's home, relative to the page
  const home = base || './';
  const current = name => (section === name ? ' aria-current="page"' : section.startsWith(`${name}/`) ? ' aria-current="true"' : '');
  const alternates = LANGS.map(other => `<link rel="alternate" hreflang="${other}" href="https://${DOMAIN}/${pagePath(other, section)}">`)
    .concat(`<link rel="alternate" hreflang="x-default" href="https://${DOMAIN}/${pagePath('ko', section)}">`).join('\n');
  const switcher = LANGS.map(other => {
    const href = `${root}${pagePath(other, section)}` || './';
    return `<a href="${href}" hreflang="${other}" lang="${other}"${other === lang ? ' aria-current="true"' : ''}>${LANG_NAME[other]}</a>`;
  }).join('\n      ');
  const menu = [['', t.intro], ['guide', t.guide], ['research', t.research], ['design', t.design], ['updates', t.updates]]
    .map(([name, word]) => (name ? `<a href="${base}${name}/"${current(name)}>${word}</a>`
      : `<a href="${home}"${section === '' ? ' aria-current="page"' : ''}>${word}</a>`)).join('\n      ');
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${url}">
${alternates}
<meta property="og:type" content="website">
<meta property="og:site_name" content="ALDY">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="https://${DOMAIN}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="${t.locale}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${root}assets/aldy-icon-256.png">
<link rel="preload" href="${root}fonts/Pretendard-subset.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${root}styles.css">
<script src="${root}main.js" defer></script>
</head>
<body>
<a class="skip-link" href="#main">${t.skip}</a>

${SPRITE}

<header class="site-header">
  <div class="wrap header-row">
    <a class="brand" href="${home}" aria-label="${t.home}">
      ${MARK}
      <span class="brand-name">ALDY</span>
      <span class="brand-sub">Algorithm Daily</span>
    </a>
    <nav class="site-nav" aria-label="${t.menu}">
      ${menu}
    </nav>
    <nav class="lang-nav" aria-label="${t.languages}">
      ${switcher}
    </nav>
    <a class="btn outline small" href="${REPO}">
      <svg class="icon" aria-hidden="true"><use href="#i-github"/></svg>GitHub
    </a>
  </div>
</header>
<nav class="phone-nav" aria-label="${t.menu}">
  <div class="wrap phone-nav-row">
      ${menu}
  </div>
</nav>

${section === '' ? `<nav class="page-jump" aria-label="${t.onPage}"><div class="wrap page-jump-row">
  <span class="page-jump-label">${t.onPage}</span>
  <a href="#news">${t.news}</a>
  <a href="#flow">${t.flow}</a>
  <a href="#screens">${t.screens}</a>
  <a href="#install">${t.install}</a>
</div></nav>` : ''}

<main id="main">

${body.replaceAll('%HOME%', base).replaceAll('%ROOT%', root).trim()}

</main>

<footer class="site-footer">
  <div class="wrap footer-row">
    <p class="credit">${t.credit}</p>
    <div class="footer-side">
      <p class="footer-links">
        <a href="${base}guide/"${current('guide')}>${t.guide}</a>
        <a href="${base}research/"${current('research')}>${t.research}</a>
        <a href="${base}design/"${current('design')}>${t.design}</a>
        <a href="${base}updates/"${current('updates')}>${t.updates}</a>
        <a href="${base}privacy/"${current('privacy')}>${t.privacy}</a>
        <a href="${base}terms/"${current('terms')}>${t.terms}</a>
      </p>
      <p class="footer-contact">
        <a href="${REPO}"><svg class="icon" aria-hidden="true"><use href="#i-github"/></svg>${t.repo}</a>
        <a href="mailto:contact@hun-bot.dev"><svg class="icon" aria-hidden="true"><use href="#i-mail"/></svg>contact@hun-bot.dev</a>
      </p>
    </div>
  </div>
</footer>

</body>
</html>
`;
}
