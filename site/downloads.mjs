// The line under the README's download buttons: the homepage as an outlined button, and how often the installers of every
// version were downloaded. Icon and words, as in the app. One picture per language, for GitHub's light and dark pages.
//   node site/downloads.mjs count <output folder>   counts and writes downloads-<lang>-<theme>.svg, when the site is published
//   node site/downloads.mjs home <output folder>    writes home-<lang>-<theme>.svg (committed in docs/assets)
// GITHUB_TOKEN is optional and raises the request limit.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DOMAIN, LANGS, PREFIX } from './layout.mjs';

const RELEASES = 'https://api.github.com/repos/Hun-Bot2/ALDY/releases?per_page=100';
const FOLDER = 'badge';
const FONT = "-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Hiragino Sans','Segoe UI','Malgun Gothic','Yu Gothic UI','Noto Sans KR',sans-serif";
// GitHub's own text and border colours.
const THEMES = {
  light: { ink: '#1f2328', muted: '#59636e', line: '#8c959f' },
  dark: { ink: '#f0f6fc', muted: '#9198a1', line: '#656c76' },
};
const ICONS = {
  globe: '<circle cx="12" cy="12" r="9.5"/><path d="M12 2.5a13.8 13.8 0 0 0 0 19 13.8 13.8 0 0 0 0-19M2.5 12h19"/>',
  download: '<path d="M12 3v12m0 0-5-5m5 5 5-5M4 20h16"/>',
};
const WORDS = {
  ko: { home: '홈페이지', downloads: '누적 다운로드', times: n => `${n}회` },
  en: { home: 'Homepage', downloads: 'Total downloads', times: n => n },
  ja: { home: 'ホームページ', downloads: '累計ダウンロード', times: n => `${n}回` },
};

function picture({ lang, theme, icon, word, value, outlined }) {
  const c = THEMES[theme];
  const frame = `<rect x=".75" y=".75" width="358.5" height="54.5" rx="10" fill="none" stroke="${c.line}" stroke-width="1.5"/>`;
  const end = outlined ? `font-size="15" fill="${c.muted}"` : `font-size="20" font-weight="700" fill="${c.ink}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="56" viewBox="0 0 360 56" lang="${lang}" font-family="${FONT}">
  ${outlined ? frame : ''}<g transform="translate(32 16)" fill="none" stroke="${c.ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[icon]}</g>
  <text x="80" y="34" font-size="17" font-weight="650" fill="${c.ink}">${word}</text>
  <text x="332" y="${outlined ? 33.5 : 34.5}" text-anchor="end" ${end}>${value}</text>
</svg>
`;
}

export const homeButton = (lang, theme) =>
  picture({ lang, theme, icon: 'globe', word: WORDS[lang].home, value: `${DOMAIN}/${PREFIX[lang]}`.replace(/\/$/, ''), outlined: true });

export const downloadCount = (lang, theme, count) =>
  picture({ lang, theme, icon: 'download', word: WORDS[lang].downloads, value: WORDS[lang].times(count.toLocaleString('en-US')) });

export function installerDownloads(releases) {
  return releases.flatMap(release => release.assets)
    .filter(asset => /\.(dmg|exe)$/.test(asset.name))
    .reduce((sum, asset) => sum + asset.download_count, 0);
}

async function get(url, headers = {}) {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response;
}

async function save(folder, name, draw) {
  await mkdir(folder, { recursive: true });
  for (const lang of LANGS) {
    for (const theme of Object.keys(THEMES)) {
      const file = `${name}-${lang}-${theme}.svg`;
      const text = await draw(lang, theme, file);
      if (text) await writeFile(join(folder, file), text);
    }
  }
}

async function countDownloads(folder) {
  const token = process.env.GITHUB_TOKEN;
  try {
    const releases = await (await get(RELEASES, token ? { authorization: `Bearer ${token}` } : {})).json();
    const count = installerDownloads(releases);
    await save(join(folder, FOLDER), 'downloads', (lang, theme) => downloadCount(lang, theme, count));
    console.log(`Installer downloads: ${count}`);
  } catch (error) {
    // The site is published all the same, with the pictures it shows now.
    console.warn(`Download count kept: ${error.message}`);
    await save(join(folder, FOLDER), 'downloads', (lang, theme, file) =>
      get(`https://${DOMAIN}/${FOLDER}/${file}`).then(response => response.text()).catch(() => null));
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [what, folder] = process.argv.slice(2);
  if (what === 'count' && folder) await countDownloads(folder);
  else if (what === 'home' && folder) await save(folder, 'home', homeButton);
  else { console.error('usage: node site/downloads.mjs count|home <output folder>'); process.exitCode = 2; }
}
