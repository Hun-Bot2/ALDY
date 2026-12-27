// Turns site/updates.mjs into the updates page (%UPDATES%) and the short news on the home page (%LATEST%).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sentences } from './lines.mjs';
import { UPDATES } from './updates.mjs';

const MEDIA = join(dirname(fileURLToPath(import.meta.url)), 'media/updates');
export const AREAS = ['engine', 'review', 'record', 'workspace', 'ui', 'character', 'account'];
export const KINDS = ['new', 'changed', 'fixed'];

const WORDS = {
  ko: {
    contents: '버전 목록', pending: '준비 중', zoom: '크게 보기', all: '업데이트 전체 보기', guide: '처음이라면 사용 안내서 보기',
    kinds: { new: '새 기능', changed: '바뀜', fixed: '고침' },
    areas: {
      engine: '추천 엔진', review: '복습', record: '기록', workspace: '코드 워크스페이스', ui: '화면', character: '캐릭터', account: '계정과 보안',
    },
  },
  en: {
    contents: 'Versions', pending: 'coming soon', zoom: 'Enlarge', all: 'See all updates', guide: 'New here? Read the user guide',
    kinds: { new: 'New', changed: 'Changed', fixed: 'Fixed' },
    areas: {
      engine: 'Recommendation engine', review: 'Reviews', record: 'Records', workspace: 'Code workspace', ui: 'Screens',
      character: 'Character', account: 'Accounts and security',
    },
  },
  ja: {
    contents: 'バージョン一覧', pending: '準備中', zoom: '拡大する', all: 'アップデートをすべて見る', guide: '初めての方は使い方ガイドへ',
    kinds: { new: '新機能', changed: '変更', fixed: '修正' },
    areas: {
      engine: '推薦エンジン', review: '復習', record: '記録', workspace: 'コードワークスペース', ui: '画面',
      character: 'キャラクター', account: 'アカウントとセキュリティ',
    },
  },
};

export const anchor = version => `v${version.replaceAll('.', '-')}`;
export const imageFile = (version, image, lang) => `media/updates/${version}/${image}-${lang}.jpg`;
// Japanese puts no space after a full stop.
const entryText = ([title, text], lang) => sentences(`<b>${title}</b>${lang === 'ja' ? '' : ' '}${text}`.replaceAll('<br>', lang === 'ja' ? '' : ' '), 46);
const plain = html => html.replace(/<[^>]+>/g, '').replace(/[<>]/g, '').replace(/[.。]$/, '');

// Width and height in a JPEG's frame header. The pictures are taken at twice the size they have in the app; a tall one is
// shown smaller so the list stays readable, and a press enlarges it.
const TALLEST = 440;
function shownSize(version, image, lang) {
  const bytes = readFileSync(join(MEDIA, version, `${image}-${lang}.jpg`));
  for (let at = 2; at < bytes.length;) {
    const marker = bytes[at + 1];
    if (marker >= 0xc0 && marker <= 0xc2) {
      const [height, width] = [bytes.readUInt16BE(at + 5) / 2, bytes.readUInt16BE(at + 7) / 2];
      const scale = Math.min(1, TALLEST / height);
      return { width: Math.round(width * scale), height: Math.round(height * scale) };
    }
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  throw new Error(`${version}/${image}-${lang}.jpg: no frame header`);
}

function picture({ version, image, lang, title }) {
  const { width, height } = shownSize(version, image, lang);
  const src = `%ROOT%${imageFile(version, image, lang)}`;
  return `
        <button type="button" class="shot update-shot" style="max-width:${width}px" data-zoom="${src}" title="${WORDS[lang].zoom}">
          <img src="${src}" width="${width}" height="${height}" loading="lazy" alt="${plain(title)}">
        </button>`;
}

function item(version, entry, lang) {
  const [title] = entry[lang];
  return `
      <li>
        <span class="update-kind"><svg class="icon" aria-hidden="true"><use href="#i-${entry.kind}"/></svg>${WORDS[lang].kinds[entry.kind]}</span>
        <div>
        <p>${entryText(entry[lang], lang)}</p>${entry.image ? picture({ version, image: entry.image, lang, title }) : ''}
        </div>
      </li>`;
}

const name = update => `v${update.label ?? update.version}`;
const released = (update, lang) => update.date ?? WORDS[lang].pending;

export function updatesPage(lang) {
  const words = WORDS[lang];
  const contents = UPDATES.map(update => `  <a href="#${anchor(update.version)}">${name(update)}<small>${released(update, lang)}</small></a>`);
  // Every version folds; the newest starts open. main.js opens the one a link points to.
  const sections = UPDATES.map((update, place) => {
    const groups = AREAS.map(area => [area, update.items.filter(entry => entry.area === area)]).filter(([, items]) => items.length);
    return `<section class="section wrap update" id="${anchor(update.version)}">
  <details${place ? '' : ' open'}>
  <summary>
    <h2><span class="update-name">${name(update)}</span> <span class="update-date">${released(update, lang)}</span></h2>
    <span class="update-lead">${sentences(update.summary[lang], 48)}</span>
  </summary>${update.note ? `\n  <p class="news-policy">${update.note[lang]}</p>` : ''}
${groups.map(([area, items]) => `  <h3>${words.areas[area]}</h3>
  <ul class="update-list">${items.map(entry => item(update.version, entry, lang)).join('')}
  </ul>`).join('\n')}
  </details>
</section>`;
  });
  return `<nav class="toc" aria-label="${words.contents}">\n${contents.join('\n')}\n</nav>\n\n${sections.join('\n\n')}`;
}

// The home page names the newest version, its main changes and the way to the rest.
export function latestUpdate(lang) {
  const words = WORDS[lang];
  const [update] = UPDATES;
  const arrow = '<svg class="icon" aria-hidden="true"><use href="#i-arrow"/></svg>';
  return `<p class="section-lead">${update.summary[lang]}</p>
  <h3>${name(update)} <span class="update-date">${released(update, lang)}</span></h3>
  <ul class="facts">
${update.items.filter(entry => entry.main).map(entry => `    <li>${entryText(entry[lang], lang)}</li>`).join('\n')}
  </ul>
  <p class="more">
    <a class="btn outline" href="%HOME%updates/#${anchor(update.version)}">${words.all}${arrow}</a>
    <a class="btn outline" href="%HOME%guide/">${words.guide}${arrow}</a>
  </p>`;
}
