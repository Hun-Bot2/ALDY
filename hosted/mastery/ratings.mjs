// Codeforces rating history (MS-605, R46). One documented API call, only when the learner presses 가져오기; the fetcher
// is injected so tests and offline runs never touch the network. Output is rating_observations.
// AtCoder has no documented rating API and its answer of 2026-12-16 does not cover one (docs/legal/atcoder.md), so an
// AtCoder rating comes only from the survey or the CLI.
import {appendLedger,listEntries} from './side-ledger.mjs';
import {isSettledRating} from './calibration.mjs';
const ENDPOINT='https://codeforces.com/api/user.rating?handle=';
const iso=seconds=>new Date(seconds*1000).toISOString().replace(/\.\d{3}Z$/,'.000000Z');
export function ratingEntries(learnerId,handle,changes,recordedAt) {
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(handle)) throw new Error('invalid Codeforces handle');
  return changes.map((c,i)=>({schema_version:1,entry_id:`cf-rating-${handle.toLowerCase()}-${c.contestId}`,learner_id:learnerId,
    occurred_at:iso(c.ratingUpdateTimeSeconds),recorded_at:recordedAt,source:'codeforces_api',supersedes:null,
    payload:{platform:'codeforces',handle,rating:c.newRating,rated_participations:i+1,contest_id:String(c.contestId),old_rating:c.oldRating,rank:c.rank}}));
}
export async function fetchCodeforcesRatings(handle,{fetcher=fetch,timeoutMs=10000}={}) {
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(handle)) throw new Error('invalid Codeforces handle');
  const response=await fetcher(ENDPOINT+encodeURIComponent(handle),{headers:{accept:'application/json','user-agent':'AlgorithmRAGEngine-mastery/1.0'},signal:AbortSignal.timeout(timeoutMs)});
  if (response.status===403 || response.status===429) throw new Error(`Codeforces API refused (${response.status}); stopping`);
  const body=await response.json();
  if (body.status!=='OK' || !Array.isArray(body.result)) throw new Error('Codeforces API returned no rating history');
  return body.result.filter(c=>Number.isInteger(c.contestId) && Number.isFinite(c.newRating) && Number.isFinite(c.oldRating) && Number.isInteger(c.ratingUpdateTimeSeconds));
}

/** Fetches the history and stores the contests not stored yet: a stored contest keeps the day it was first received. */
export async function syncCodeforcesRatings(db,learnerId,{handle,fetcher=fetch,now=new Date()}) {
  const changes=await fetchCodeforcesRatings(handle,{fetcher}),known=new Set((await listEntries(db,'rating_observations',learnerId)).map(e=>e.entry_id));
  const fresh=ratingEntries(learnerId,handle,changes,now.toISOString().replace(/\.\d{3}Z$/,'.000000Z')).filter(e=>!known.has(e.entry_id));
  if (fresh.length) await appendLedger(db,learnerId,{rating_observations:fresh});
  return {contests:changes.length,added:fresh.length};
}
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
/** Ratings of the account connected now: those fetched for another handle do not describe this learner. */
export const ratingsOfAccounts=(rows=[],accounts={})=>rows.filter(r=>r.payload.handle===null||!accounts?.[r.payload.platform]||same(r.payload.handle,accounts[r.payload.platform]));
/** What the settings screen says about the rating: its value, the contests behind it and whether plans use it yet. */
export function ratingStatus(rows=[],platform,handle) {
  const last=rows.filter(r=>r.payload.platform===platform&&r.payload.handle!==null&&handle&&same(r.payload.handle,handle))
    .sort((a,b)=>a.occurred_at.localeCompare(b.occurred_at)||a.entry_id.localeCompare(b.entry_id)).at(-1);
  return last?{rating:last.payload.rating,contests:last.payload.rated_participations,used:isSettledRating(last)}:null;
}
