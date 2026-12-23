// Repository rules checked on every pull request: documentation points at files that exist,
// the engine does not depend on UI or desktop code, and modules form no import cycle.
// Run: node --test ci/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tracked = execFileSync('git', ['ls-files'], {cwd: ROOT, encoding: 'utf8'}).split('\n').filter(Boolean);

// Studies and archived reviews keep the paths they had when they were written.
const FROZEN_DOCS = /^research\/|\/archive\//;

test('documentation links and repository paths point at tracked files', () => {
  const broken = [];
  for (const doc of tracked.filter(f => f.endsWith('.md') && !FROZEN_DOCS.test(f))) {
    const text = readFileSync(join(ROOT, doc), 'utf8');
    const refs = [
      ...[...text.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)].map(m => m[1]).filter(p => !/^[a-z]+:/i.test(p)),
      // Inline-code paths with a folder; bare names such as `solvedac-token.json` are runtime files, not repo paths.
      ...[...text.matchAll(/`((?:\.{1,2}\/)?[A-Za-z0-9_.-]+\/[A-Za-z0-9_./-]*\.[a-z]{1,5})`/g)].map(m => m[1]),
    ];
    for (const ref of new Set(refs)) {
      // Placeholders (YY-MM-DD.md, <dir>/…), absolute or home paths, and learner-log examples such as `baekjoon/26-12-12.md`.
      if (/[<>*{}]|YY-MM|^~|^\//.test(ref) || /^(baekjoon|codeforces|atcoder|leetcode)\//.test(ref)) continue;
      if (!existsSync(join(ROOT, dirname(doc), ref)) && !existsSync(join(ROOT, ref))) broken.push(`${doc} -> ${ref}`);
    }
  }
  // Paths the repo ignores on purpose (local config, private-learning/) are files the user creates, not broken links.
  const ignored = broken.length ? execFileSync('git', ['check-ignore', '--no-index', '--stdin'], {cwd: ROOT, encoding: 'utf8', input: broken.map(b => b.split(' -> ')[1]).join('\n')}).split('\n') : [];
  assert.deepEqual(broken.filter(b => !ignored.includes(b.split(' -> ')[1])), [], 'fix or remove these references');
});

// ---- import graph -------------------------------------------------------------------------------
const SOURCE = /^(hosted|desktop)\/.*\.(mjs|ts)$/;
const SKIP = /\/node_modules\/|\/test\/|^hosted\/generated\/|^desktop\/ui\/editor-bundle\.js$/;
// Bundles written by desktop/build.mjs: their imports are inlined, so they carry no edges worth checking.
const GENERATED = new Set(['hosted/public/explorer-view.mjs', 'hosted/public/recommendation.mjs', 'hosted/public/recommendation-graph.mjs', 'hosted/public/locale-catalog.mjs']);
const modules = tracked.filter(f => SOURCE.test(f) && !SKIP.test(f) && !GENERATED.has(f));
const known = new Set(tracked);

function importsOf(file) {
  const text = readFileSync(join(ROOT, file), 'utf8'), out = new Set();
  for (const m of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
    // git paths use /; path.relative gives \ on Windows.
    let target = relative(ROOT, resolve(ROOT, dirname(file), m[1])).split(sep).join('/');
    if (!known.has(target) && known.has(target.replace(/\.js$/, '.ts'))) target = target.replace(/\.js$/, '.ts');
    if (known.has(target)) out.add(target);
  }
  return [...out];
}
const graph = new Map(modules.map(f => [f, importsOf(f)]));

// The learner-state engine (hosted/, outside the served browser UI) must not depend on UI or desktop code.
const ENGINE = f => f.startsWith('hosted/') && !f.startsWith('hosted/public/');
const UI_OR_DESKTOP = f => f.startsWith('hosted/public/') || f.startsWith('desktop/');
// Known exceptions, each with its reason. Remove an entry when the import goes away; never add one without a reason.
const ALLOWED = new Map([
  ['hosted/mastery/explanations.mjs -> hosted/public/recommendation-copy.mjs', 'import-free copy table shared with the browser UI, which can only load hosted/public'],
  ['hosted/local-problems.mjs -> hosted/public/platform-levels.mjs', 'import-free table of native difficulty levels shared with the explorer UI (list filter on both sides), which can only load hosted/public'],
]);

test('the engine does not import UI or desktop code (except the listed, explained cases)', () => {
  const found = [];
  for (const [file, deps] of graph) if (ENGINE(file)) for (const dep of deps) if (UI_OR_DESKTOP(dep)) found.push(`${file} -> ${dep}`);
  assert.deepEqual(found.filter(edge => !ALLOWED.has(edge)), [], 'new engine → UI/desktop import');
  assert.deepEqual([...ALLOWED.keys()].filter(edge => !found.includes(edge)), [], 'stale exception: delete it from ALLOWED');
});

test('modules form no import cycle', () => {
  let index = 0; const stack = [], onStack = new Set(), idx = new Map(), low = new Map(), cycles = [];
  const visit = v => {
    idx.set(v, index); low.set(v, index++); stack.push(v); onStack.add(v);
    for (const w of graph.get(v) ?? []) {
      if (!graph.has(w)) continue;
      if (!idx.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
    }
    if (low.get(v) === idx.get(v)) { const scc = []; let w; do { w = stack.pop(); onStack.delete(w); scc.push(w); } while (w !== v); if (scc.length > 1) cycles.push(scc.sort()); }
  };
  for (const v of graph.keys()) if (!idx.has(v)) visit(v);
  assert.ok(graph.size > 100, `import graph looks empty (${graph.size} modules)`);
  assert.deepEqual(cycles, []);
});

// ---- agent instructions (private repository only; the public tree has none of these files) --------
test('Claude Code and Codex both find the folder rules and the skills', () => {
  const missing = tracked.filter(f => /(^|\/)AGENTS\.md$/.test(f)).filter(f => {
    const claude = f.replace(/AGENTS\.md$/, 'CLAUDE.md');
    return !existsSync(join(ROOT, claude)) || !readFileSync(join(ROOT, claude), 'utf8').includes('@AGENTS.md');
  });
  assert.deepEqual(missing, [], 'add a CLAUDE.md with "@AGENTS.md" beside each');
  const skills = root => tracked.filter(f => f.startsWith(root)).map(f => f.slice(root.length).split('/')[0]).sort();
  assert.deepEqual([...new Set(skills('.agents/skills/'))], [...new Set(skills('.claude/skills/'))], 'link each skill folder in .agents/skills');
});

test('the push hook asks before anything reaches GitHub and stays out of the way otherwise', async t => {
  const hook = join(ROOT, '.claude/hooks/ask-before-push.mjs');
  if (!existsSync(hook)) return t.skip('no agent files in this tree');
  const {askReason} = await import(pathToFileURL(hook).href);
  const asks = ['git push', 'git push --force origin main', 'cd /x && git push origin v1', 'git -C /a/b push', 'git -C "/a b" push', 'git -c user.name=x push',
    'npm test; git push', 'GIT_SSH=x git push', '(git push)', 'bash -c "git push"', 'git add -A\ngit push', 'if true; then git push; fi', 'gh release create v1', 'gh release delete v1 -y'];
  const passes = ['git status', 'git commit -m "fix: git push hook"', 'git log --grep push', 'echo git pushed', 'git stash push', 'gh release list', 'gh release view v1',
    'grep -rn "git push" docs', 'git config push.default simple', 'git fetch origin'];
  assert.deepEqual(asks.filter(c => !askReason(c)), [], 'must ask');
  assert.deepEqual(passes.filter(c => askReason(c)), [], 'must not ask');
});
