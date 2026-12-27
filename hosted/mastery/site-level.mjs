// Codeforces and AtCoder problems on the solved.ac level scale, for a coding-test learner who practises on several sites
// (docs/product.md R55). Pure; the catalog is on this computer, so no request leaves it.
// level = (Codeforces difficulty − 202) / 116.1, measured on problems that are on both sites (research/level_link). Between
// Silver 4 and Gold 1 a second, separate set of problems agrees with it within one level (research/joi_link). The top is
// Platinum 5, where a coding-test plan ends anyway (owner, 2026-12-25); from Platinum 4 up the conversion is about 10 points
// of solve chance off, and only reviews use it there (study-review.mjs). AtCoder difficulties go through the app's AtCoder–Codeforces table first, as they did there.
// The problem keeps its own difficulty beside the converted level (R33).
import {toCommonScale} from './correspondence.mjs';
import {CODING_TEST_BAND,CODING_TEST_CONCEPTS,levelName} from './boj-lane.mjs';
import {canonicalKey,recommendable,trustedConcepts} from './related.mjs';

export const SITE_LEVEL=Object.freeze({method:'site-level-v1',zero:202,step:116.1,lo:7,hi:CODING_TEST_BAND.hi});
/** New problems of a Bronze learner come from Baekjoon alone; other sites join from Silver 5 (owner, 2026-12-25). */
export const SITES_FROM=6;
const SITES=new Set(['codeforces','atcoder']);
export const SITE_NAME=Object.freeze({codeforces:'Codeforces',atcoder:'AtCoder'});

/** A coding-test learner who did not choose "백준만". */
export const mixesSites=profile=>profile?.purpose==='coding_test'&&profile.platform_scope!=='baekjoon';
/** solved.ac level of a Codeforces or AtCoder problem on the line, or null below Silver 4, where two measurements lie 300 points apart. */
export function lineLevel(problem){
  if(!problem||!SITES.has(problem.platform)||problem.atc_experimental||!Number.isFinite(problem.difficulty_value))return null;
  if(!['cf_rating','atc_irt'].includes(problem.difficulty_kind))return null;
  const level=Math.round((toCommonScale(problem.platform,problem.difficulty_value).value-SITE_LEVEL.zero)/SITE_LEVEL.step);
  return level>=SITE_LEVEL.lo?level:null;
}
/** The levels a coding-test plan uses: Silver 4 – Platinum 5 (7–16). */
export function siteLevel(problem){
  const level=lineLevel(problem);return level!==null&&level<=SITE_LEVEL.hi?level:null;
}
const kept=new WeakMap(); // catalog → its rows: a plan asks for them more than once
/** Every problem of the other sites a coding-test plan may use: a level, and only types of Korean coding tests. */
export function siteProblems(catalog){
  if(kept.has(catalog))return kept.get(catalog);
  const rows=[];
  for(const p of catalog.problems.values()){
    const level=SITES.has(p.platform)&&recommendable(p)&&canonicalKey(catalog,p.key)===p.key?siteLevel(p):null;if(level===null)continue;
    const concepts=[...trustedConcepts(p)].sort();
    if(concepts.length&&concepts.every(c=>CODING_TEST_CONCEPTS.has(c)))rows.push(Object.freeze({key:p.key,platform:p.platform,title:p.title,url:p.url,level,
      native:p.difficulty_value,concepts,started:Date.parse(p.contest_start)||0}));
  }
  kept.set(catalog,rows);return rows;
}
/** "Codeforces 1100 (실버 3쯤)": the site's own number first, the converted level after it. */
export const siteDifficulty=p=>`${SITE_NAME[p.platform]} ${p.native} (${levelName(p.level)}쯤)`;
/** Types with at least n problems of the other sites between two levels: a month's fetch asks solved.ac for them once, and
 * not again for each short band of levels (boj-prefetch.mjs). */
export function filledElsewhere(others,lo,hi,n){
  const count=new Map();for(const p of others)if(p.level>=lo&&p.level<=hi)for(const c of p.concepts)count.set(c,(count.get(c)??0)+1);
  return new Set([...count].filter(([,k])=>k>=n).map(([c])=>c));
}
