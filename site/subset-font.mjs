// Cuts Pretendard down to the characters the homepage shows (about 2 MB to under 100 KB).
//   node site/subset-font.mjs
// Needs pyftsubset from fonttools with brotli (`pip install fonttools brotli`); set PYFTSUBSET to its path when it is
// not on PATH. Run it again whenever the page's text gains a new character; `node site/build.mjs` says when.
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageCharacters } from './build.mjs';

const SITE = dirname(fileURLToPath(import.meta.url));
const SOURCE = resolve(SITE, '../hosted/public/fonts/PretendardVariable.woff2');
const OUTPUT = join(SITE, 'fonts/Pretendard-subset.woff2');

const chars = await pageCharacters();
const glyphsFile = join(SITE, 'fonts/glyphs.txt');
await writeFile(glyphsFile, chars.join(''));
execFileSync(process.env.PYFTSUBSET || 'pyftsubset', [
  SOURCE,
  `--text-file=${glyphsFile}`,
  `--output-file=${OUTPUT}`,
  '--flavor=woff2',
  '--layout-features=*',
  '--no-ignore-missing-unicodes',
], { stdio: 'inherit' });
console.log(`${chars.length} characters -> ${OUTPUT}`);
