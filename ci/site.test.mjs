// The homepage builds into a servable folder: every file a page points at is in the output, and the subset font
// holds every character the pages show (site/build.mjs throws otherwise).
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { build, DOMAIN, PAGES } from '../site/build.mjs';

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
      assert.ok(!html.includes('%ROOT%'), `${path || 'home'}: every root placeholder is filled in`);
    }
    // Without JavaScript, or when the GitHub API does not answer, the download buttons open the latest release.
    const home = await readFile(join(out, 'index.html'), 'utf8');
    const downloads = [...home.matchAll(/<a class="btn[^"]*download"[^>]*href="([^"]+)"/g)].map(match => match[1]);
    assert.equal(downloads.length, 4);
    for (const href of downloads) assert.equal(href, 'https://github.com/Hun-Bot2/ALDY/releases/latest');
    // The privacy policy and the terms are linked from every page (docs/product.md R28).
    for (const { path } of PAGES) {
      const html = await readFile(join(out, path, 'index.html'), 'utf8');
      const root = path ? '../' : '';
      assert.ok(html.includes(`href="${root}privacy/"`) && html.includes(`href="${root}terms/"`), `${path || 'home'}: legal links`);
    }
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
