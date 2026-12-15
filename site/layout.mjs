// The shell every page shares: head, icon sprite, header and footer. `root` is the path from the page back to the
// site root ('' for the home page, '../' for a page in a folder), so the built site also works under a sub-path.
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

// path: '' for the home page, otherwise the folder name ('research', 'privacy', 'terms').
export function page({ path, title, description, body }) {
  const root = path ? '../' : '';
  const url = `https://${DOMAIN}/${path ? `${path}/` : ''}`;
  const home = root || './';
  const current = name => (path === name ? ' aria-current="page"' : '');
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="ALDY">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="https://${DOMAIN}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${root}assets/aldy-icon-256.png">
<link rel="preload" href="${root}fonts/Pretendard-subset.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${root}styles.css">
<script src="${root}main.js" defer></script>
</head>
<body>
<a class="skip-link" href="#main">본문으로 건너뛰기</a>

${SPRITE}

<header class="site-header">
  <div class="wrap header-row">
    <a class="brand" href="${home}" aria-label="ALDY 처음으로">
      ${MARK}
      <span class="brand-name">ALDY</span>
      <span class="brand-sub">Algorithm Daily</span>
    </a>
    <nav class="site-nav" aria-label="주요 메뉴">
      <a href="${root}#flow">사용 흐름</a>
      <a href="${root}#screens">화면</a>
      <a href="${root}research/"${current('research')}>추천 방식과 검증</a>
      <a href="${root}#install">설치</a>
    </nav>
    <a class="btn outline small" href="${REPO}">
      <svg class="icon" aria-hidden="true"><use href="#i-github"/></svg>GitHub
    </a>
  </div>
</header>

<main id="main">

${body.replaceAll('%ROOT%', root).trim()}

</main>

<footer class="site-footer">
  <div class="wrap footer-row">
    <p class="credit">백준 문제의 출처는 <a href="https://www.acmicpc.net">백준 온라인 저지</a>입니다.
      ALDY는 백준 온라인 저지의 공식 앱이나 제휴 앱이 아닙니다.</p>
    <p class="footer-links">
      <a href="${root}research/">추천 방식과 검증</a>
      <a href="${root}privacy/"${current('privacy')}>개인정보 처리방침</a>
      <a href="${root}terms/"${current('terms')}>이용약관</a>
      <a href="${REPO}">GitHub 저장소</a>
      <a href="mailto:contact@hun-bot.dev">contact@hun-bot.dev</a>
    </p>
  </div>
</footer>

</body>
</html>
`;
}
