#!/usr/bin/env node
// Ratchet on line length: in every file a change touches, the number of lines longer than LIMIT may not grow.
// Editing an existing long line passes; adding a new one fails. Generated bundles are skipped.
// Usage: node ci/long-lines.mjs <base-ref>   (CI passes the pull request's base commit)
import {execFileSync} from 'node:child_process';

const LIMIT = 200;
const SOURCE = /\.(mjs|js|ts|rs|py|css|sh)$/;
const GENERATED = /^hosted\/public\/(explorer-view|recommendation|recommendation-graph|locale-catalog)\.mjs$|^hosted\/generated\/|editor-bundle\.js$|\/node_modules\//;

const base = process.argv[2];
if (!base) { console.error('usage: node ci/long-lines.mjs <base-ref>'); process.exit(2); }
const git = (...args) => execFileSync('git', args, {encoding: 'utf8', maxBuffer: 1 << 28});
const longLines = text => text.split('\n').filter(line => line.length > LIMIT).length;
// A file the base does not have counts as empty.
const at = (ref, file) => { try { return execFileSync('git', ['show', `${ref}:${file}`], {encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore']}); } catch { return ''; } };

const mergeBase = git('merge-base', base, 'HEAD').trim();
const changed = git('diff', '--name-only', '--diff-filter=AM', mergeBase, 'HEAD').split('\n').filter(f => SOURCE.test(f) && !GENERATED.test(f));
const grew = [];
for (const file of changed) {
  const before = longLines(at(mergeBase, file)), after = longLines(at('HEAD', file));
  if (after > before) grew.push(`${file}: ${before} → ${after} lines over ${LIMIT} characters`);
}
if (grew.length) {
  console.error(`New lines over ${LIMIT} characters (split them):\n  ` + grew.join('\n  '));
  process.exit(1);
}
console.log(`long-lines: ${changed.length} changed source files, no new lines over ${LIMIT} characters`);
