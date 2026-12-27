// The homepage builds into a servable folder: every file a page points at is in the output, and the subset font
// holds every character the pages show (site/build.mjs throws otherwise).
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { build, DOMAIN, PAGES } from '../site/build.mjs';
import { downloadCount, homeButton, installerDownloads } from '../site/downloads.mjs';
import { LANGS, PREFIX } from '../site/layout.mjs';
import { readable, sentences } from '../site/lines.mjs';
import { AREAS, KINDS } from '../site/render-updates.mjs';
import { UPDATES } from '../site/updates.mjs';

test('the homepage builds with every referenced file and every character in its font', async () => {
  const out = await mkdtemp(join(tmpdir(), 'aldy-site-'));
  try {
    await build(out);
    assert.equal((await readFile(join(out, 'CNAME'), 'utf8')).trim(), DOMAIN);
    for (const { path } of PAGES) {
      const html = await readFile(join(out, path, 'index.html'), 'utf8');
      const url = `https://${DOMAIN}/${path ? `${path}/` : ''}`;
      assert.ok(html.includes(`<link rel="canonical" href="${url}">`), `${path || 'home'}: canonical URL matches the domain`);
      assert.ok(html.includes(`content="https://${DOMAIN}/og.png"`), `${path || 'home'}: link preview image is an absolute URL`);
      // Baekjoon is named as a problem source on every page, so the not-affiliated sentence stays with it (docs/legal).
      assert.ok(html.includes('ALDY는 백준 온라인 저지의 공식 앱이나 제휴 앱이 아닙니다.'), `${path || 'home'}: not-affiliated sentence`);
      assert.ok(!/%(ROOT|HOME|W|H|EQ:[a-z-]+)%/.test(html), `${path || 'home'}: every root placeholder is filled in`);
    }
    // Without JavaScript, or when the GitHub API does not answer, the download buttons open the latest release.
    for (const lang of LANGS) {
      const home = await readFile(join(out, PREFIX[lang], 'index.html'), 'utf8');
      const downloads = [...home.matchAll(/<a class="btn[^"]*download"[^>]*href="([^"]+)"/g)].map(match => match[1]);
      assert.equal(downloads.length, 4, `${lang}: download buttons`);
      for (const href of downloads) assert.equal(href, 'https://github.com/Hun-Bot2/ALDY/releases/latest');
    }
    // The privacy policy and the terms in the page's own language are linked from every page (docs/product.md R28).
    for (const { path, lang } of PAGES) {
      const html = await readFile(join(out, path, 'index.html'), 'utf8');
      const base = '../'.repeat(path.split('/').filter(Boolean).length) + PREFIX[lang];
      assert.ok(html.includes(`href="${base}privacy/"`) && html.includes(`href="${base}terms/"`), `${path || 'home'}: legal links`);
      assert.ok(html.includes(`<html lang="${lang}">`), `${path || 'home'}: page language`);
    }
    // The contents sit beside the sections, not inside the page head, so they can stay on screen for the whole page.
    for (const { path } of PAGES.filter(page => ['guide', 'research', 'updates'].includes(page.section.split('/')[0]))) {
      const html = await readFile(join(out, path, 'index.html'), 'utf8');
      assert.match(html, /<div class="with-toc">\s*<section class="page-head[^]*?<\/section>\s*<nav class="toc"/, `${path}: contents`);
      const targets = [...html.match(/<nav class="toc"[^]*?<\/nav>/)[0].matchAll(/href="#([^"]+)"/g)].map(match => match[1]);
      const sections = [...html.matchAll(/<section class="section[^"]*" id="([^"]+)"/g)].map(match => match[1]);
      assert.deepEqual(targets, sections, `${path}: one entry per section, in order`);
    }
    // Every version of the updates page folds, and only the newest starts open.
    for (const { path } of PAGES.filter(page => page.section === 'updates')) {
      const html = await readFile(join(out, path, 'index.html'), 'utf8');
      const folds = [...html.matchAll(/<section class="section wrap update"[^>]*>\s*<details( open)?>\s*<summary>/g)].map(match => Boolean(match[1]));
      assert.deepEqual(folds, UPDATES.map((_, place) => place === 0), `${path}: versions fold`);
    }
    // Every page exists in all three languages and names the other two.
    for (const { path, section } of PAGES) {
      const html = await readFile(join(out, path, 'index.html'), 'utf8');
      for (const other of LANGS) {
        assert.ok(PAGES.some(page => page.lang === other && page.section === section), `${section || 'home'}: ${other} version`);
        assert.ok(html.includes(`hreflang="${other}" href="https://${DOMAIN}/${PREFIX[other]}${section ? `${section}/` : ''}"`),
          `${path || 'home'}: alternate ${other}`);
      }
    }
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('every update is complete in the three languages and newest first', () => {
  for (const { version, date, summary, note, items } of UPDATES) {
    assert.ok(date === null || /^\d{4}-\d\d-\d\d$/.test(date), `${version}: date`);
    for (const lang of LANGS) {
      assert.ok(summary[lang], `${version}: ${lang} summary`);
      if (note) assert.ok(note[lang], `${version}: ${lang} note`);
      for (const item of items) {
        const label = `${version} ${item.ko[0]} ${lang}`;
        assert.ok(item[lang]?.length === 2 && item[lang].every(Boolean), `${label}: title and text`);
        assert.ok(!/%(?!HOME%)[A-Z]+%/.test(item[lang].join(' ')), `${label}: only %HOME% is filled in`);
        if (lang !== 'ko') assert.ok(!/[가-힣]/.test(item[lang].join('')), `${label}: no Korean left`);
      }
    }
    for (const { area, kind, ko } of items) assert.ok(AREAS.includes(area) && KINDS.includes(kind), `${version} ${ko[0]}: area and kind`);
  }
  assert.ok(UPDATES[0].items.some(item => item.main), 'the home page has changes to name');
  assert.ok(UPDATES.slice(1).every(({ date }) => date), 'only the newest version can be unreleased');
  const order = UPDATES.map(({ version }) => version.split('.').map(Number).reduce((sum, part) => sum * 1000 + part, 0));
  assert.deepEqual(order, order.toSorted((a, b) => b - a));
});

test('text wider than one line starts each sentence on its own line, and short text stays together', () => {
  const long = '로그인은 ALDY 서버를 거치므로 한 사람이 쓸 수 있는 양이 있습니다. 같은 화면의 막대가 쓴 양을 %로 보여 주고, 매일 0시에 다시 채워집니다.';
  assert.equal(readable(`<li>${long}</li>`), `<li>${long.replace('있습니다. ', '있습니다. <br class="fit">')}</li>`);
  assert.equal(readable('<p>첫 문장은 조금 길게 적어서 한 줄의 절반을 훨씬 넘기도록 합니다. 둘째는 짧습니다. 셋째 문장도 조금 길게 적어서 반드시 다음 줄로 넘어가게 합니다.</p>').split('<br').length, 2);
  assert.equal(readable('<li>문제를 고릅니다. 풀어 보세요.</li>'), '<li>문제를 고릅니다. 풀어 보세요.</li>');
  assert.equal(readable('<dd><b>확인함.</b> 짧은 글입니다.</dd>'), '<dd><b>확인함.</b> 짧은 글입니다.</dd>');
  assert.equal(readable(readable(`<li>${long}</li>`)), readable(`<li>${long}</li>`));
  assert.equal(sentences('Fixed goals starting a day early when saved before 9 a.m. Korean time.', 10).includes('<br>'), false);
});

test('the README line counts the installers of every version, without the datasets, and its homepage button is current', async () => {
  const asset = (name, download_count) => ({ name, download_count });
  const releases = [
    { assets: [asset('ALDY_0.1.8_aarch64.dmg', 3), asset('ALDY_0.1.8_x64-setup.exe', 3)] },
    { assets: [asset('ALDY_0.1.6_x64-setup.exe', 19)] },
    { assets: [asset('aldy-cfatbjlc-v1.tar.gz', 52)] },
    { assets: [] },
  ];
  assert.equal(installerDownloads(releases), 25);
  for (const [lang, readme] of [['ko', 'README.md'], ['en', 'README.en.md'], ['ja', 'README.ja.md']]) {
    const text = await readFile(new URL(`../${readme}`, import.meta.url), 'utf8');
    for (const theme of ['light', 'dark']) {
      const button = `docs/assets/home-${lang}-${theme}.svg`;
      assert.equal(await readFile(new URL(`../${button}`, import.meta.url), 'utf8'), homeButton(lang, theme), `${button}: run downloads.mjs home`);
      assert.ok(text.includes(button), `${readme} shows ${button}`);
      assert.ok(text.includes(`https://${DOMAIN}/badge/downloads-${lang}-${theme}.svg`), `${readme} shows the count (${theme})`);
      assert.match(downloadCount(lang, theme, 1234), />1,234(회|回)?</);
    }
  }
});
