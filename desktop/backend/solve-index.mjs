// SOLVES.md: one newest-first list of every recorded solve in the learner's repository, so the platform folders
// (<platform>/YY-MM-DD.md) still answer "which problem, which day, which concepts" on GitHub. Built only from
// the daily logs already in the repository: date, the learner's own link and heading, result, time, tags.
// Nothing from a problem page is fetched or stored (Baekjoon answer 2026-12-15: link, number and title only).
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {dailyHeader,dailyPath} from '../../hosted/mastery/daily-log.mjs';
import {safePath,atomicWrite} from './paths.mjs';

export const SOLVE_INDEX = 'SOLVES.md';
const MARKER = '<!-- aldy:solve-index -->';
const FOLDERS = ['baekjoon','codeforces','atcoder','leetcode','daily'];
const PLATFORMS = [
  ['acmicpc.net','Baekjoon',/^\/problem\/(\d+)/],
  ['codeforces.com','Codeforces',/^\/(?:problemset\/problem\/(\d+)\/|contest\/(\d+)\/problem\/)([A-Za-z]\d?)/],
  ['atcoder.jp','AtCoder',/^\/contests\/[^/]+\/tasks\/([a-z0-9_]+)/i],
  ['leetcode.com','LeetCode',/^\/problems\/([a-z0-9-]+)/i],
];
const cells = line => line.trim().replace(/^\||\|$/g,'').split('|').map(cell => cell.trim());
const clean = text => String(text ?? '').replace(/[|\r\n]/g,' ').replace(/\s+/g,' ').trim();

/** Platform and problem number for a problem URL, or null for anything else. */
export function problemRef(raw) {
  const match = /\((https:\/\/[^)\s]+)\)/.exec(raw) ?? /<(https:\/\/[^>\s]+)>/.exec(raw) ?? /(https:\/\/\S+)/.exec(raw);
  if (!match) return null;
  let url; try { url = new URL(match[1]); } catch { return null; }
  const host = url.hostname.replace(/^www\./,'');
  for (const [domain,platform,pattern] of PLATFORMS) {
    if (host !== domain) continue;
    const m = pattern.exec(url.pathname); if (!m) return null;
    const id = platform === 'Codeforces' ? (m[1] ?? m[2]) + m[3].toUpperCase() : m[1];
    return {url: url.href, platform, id};
  }
  return null;
}

const memoField = (memo,names) => {
  for (const part of memo.split(';')) {
    const m = /^\s*([^:=]+?)\s*[:=]\s*(.*)$/.exec(part);
    if (m && names.includes(m[1].trim().toLowerCase())) return m[2].trim();
  }
  return '';
};

/** Solve rows of one daily log. Rows without a result yet (planned problems) are left out. */
export function solveRows(relative,content) {
  const path = dailyPath(relative); if (!path) return [];
  const [, , short] = path, fileDate = '20' + short;
  const lines = content.split(/\r?\n/), header = lines.findIndex(line => dailyHeader(line));
  if (header < 0) return [];
  const names = dailyHeader(lines[header]), at = name => names.indexOf(name), rows = [];
  for (let i = header + 2; i < lines.length && /^\|/.test(lines[i]); i++) {
    const row = cells(lines[i]), ref = problemRef(row[0] ?? '');
    const result = (row[at('결과')] ?? '').toUpperCase();
    if (!ref || !['1','O','0','X'].includes(result)) continue;
    const memo = row[at('메모')] ?? '', solvedAt = memoField(memo,['solved_at','해결일']);
    const heading = lines.findIndex((line,j) => /^##\s+/.test(line) && lines.slice(j,j + 4).some(next => next.includes(ref.url) || next.includes(row[0])));
    rows.push({
      date: /^\d{4}-\d{2}-\d{2}$/.test(solvedAt) ? solvedAt : fileDate,
      platform: ref.platform, id: ref.id, url: ref.url,
      title: heading >= 0 ? clean(lines[heading].replace(/^##\s+/,'')) : '',
      solved: ['1','O'].includes(result),
      time: at('시간') >= 0 ? clean(row[at('시간')]) : '',
      concepts: memoField(memo,['tags','태그','concepts','개념']).split(',').map(clean).filter(Boolean),
      log: relative,
    });
  }
  return rows;
}

/** Every solve row in the repository's daily logs, newest first. */
export function collectSolves(repo) {
  const rows = [];
  for (const folder of FOLDERS) {
    const directory = join(repo,folder); if (!existsSync(directory)) continue;
    for (const name of readdirSync(directory).sort()) {
      const relative = `${folder}/${name}`; if (!dailyPath(relative)) continue;
      try { rows.push(...solveRows(relative,readFileSync(safePath(repo,relative,{allowMissing:false}),'utf8'))); } catch { /* unreadable log: skip */ }
    }
  }
  return rows.sort((a,b) => b.date.localeCompare(a.date) || a.log.localeCompare(b.log));
}

/** True when SOLVES.md is the file ALDY writes (not one the learner wrote). */
export function ownsSolveIndex(repo) {
  const target = safePath(repo,SOLVE_INDEX);
  return existsSync(target) && readFileSync(target,'utf8').startsWith(MARKER);
}

export function renderSolveIndex(rows) {
  const out = [MARKER,'# Solve index','','ALDY writes this file from the daily logs in this repository; edit the daily log, not this file.',''];
  if (!rows.length) out.push('No solves recorded yet.','');
  let month = '';
  for (const [i,row] of rows.entries()) {
    if (row.date.slice(0,7) !== month) {
      month = row.date.slice(0,7);
      out.push(`## ${month}`,'','| Date | Platform | Problem | Result | Time | Concepts | Log |','| --- | --- | --- | --- | --- | --- | --- |');
    }
    const label = row.title && row.title !== row.id ? `${row.id} · ${row.title}` : row.id;
    const cells = [row.date,row.platform,`[${label}](${row.url})`,row.solved ? 'Solved' : 'Not solved',row.time,row.concepts.join(', '),`[${row.log}](${row.log})`];
    out.push(`| ${cells.join(' | ')} |`.replace(/ {2,}\|/g,' |'));
    if (rows[i + 1]?.date.slice(0,7) !== month) out.push('');
  }
  return out.join('\n');
}

/**
 * Rewrites SOLVES.md when its content would change. A SOLVES.md the learner wrote (no ALDY marker) is never
 * touched. Returns the path to add to the commit, or null.
 */
export function updateSolveIndex(repo) {
  const target = safePath(repo,SOLVE_INDEX), prior = existsSync(target) ? readFileSync(target,'utf8') : null;
  if (prior !== null && !prior.startsWith(MARKER)) return null;
  const content = renderSolveIndex(collectSolves(repo));
  if (prior === content) return null;
  atomicWrite(target,content);
  return SOLVE_INDEX;
}
