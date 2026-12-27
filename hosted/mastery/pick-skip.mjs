// "어려워서 넘길래요" (docs/product.md R54): the learner gives up a recommended problem as too hard and gets another one the same day.
// It is kept in the practice_feedback ledger on this computer, not as a solve record: nothing is written to the Markdown log
// and no review starts. The planner gives another problem and leaves this one out for the cooldown. The Baekjoon level reads it
// as a problem not solved that counts a little more than an `X` (boj-plan.mjs, withSkips; boj-lane-v4.mjs, LEVEL_MODEL.skip).
import {canonicalKey} from './related.mjs';
import {seoulDate} from '../core/seoul-date.mjs';

export const SKIP_CHANNEL='too_hard';
/** A recommendation can be passed over for as long as the dashboard carries it over (workspace-data.mjs, CARRY_DAYS). */
export const SKIP_DAYS=7;
const daysBetween=(from,to)=>Math.round((Date.parse(to)-Date.parse(from))/864e5);

/** Every problem passed over as too hard: {problem_key, date, minutes}. The level and the feedback bundle (R44) read it. */
export const skips=ledger=>(ledger.practice_feedback??[]).filter(e=>e.payload.verdict==='skip'&&e.payload.channel===SKIP_CHANNEL)
  .map(e=>({problem_key:e.payload.candidate_key,date:seoulDate(new Date(e.occurred_at)),minutes:e.payload.minutes??null}));
/** The keys the planner leaves out on `date`: passed over that day or in the `days` before it. */
export function skippedPicks(ledger,date,catalog,days=30){
  const open=skips(ledger).filter(s=>{const age=daysBetween(s.date,date);return age>=0&&age<days;});
  return [...new Set(open.map(s=>canonicalKey(catalog,s.problem_key)))].sort();
}

const address=url=>{try{const u=new URL(url);return u.host+u.pathname.replace(/\/$/,'');}catch{return null;}};
const recordDay=a=>a.study?.completed_on??a.study?.record_date??seoulDate(new Date(a.occurred_at));
/**
 * The recommendation an open problem is, when it can still be passed over: {problem_key, snapshot_ref}, or null.
 * plans: the saved plans, oldest first. listed: the Baekjoon list of the dashboard, which holds more than the plan does.
 * Null for a problem no one recommended, a review, one already recorded since, and one already passed over.
 */
export function skippablePick({url,plans=[],listed=[],ledger,catalog,date,days=30}){
  const wanted=address(url),same=row=>wanted!==null&&address(row.url)===wanted;
  const recent=plans.filter(p=>{const age=daysBetween(p.date,date);return age>=0&&age<=SKIP_DAYS;});
  let found=null;
  for(const plan of recent){
    const row=[...(plan.slots??[]),...(plan.progression?.recommendation_candidates??[])].find(r=>r.kind!=='review'&&same(r));
    if(row)found={problem_key:row.problem_key,snapshot_ref:plan.snapshot_id,date:plan.date};
  }
  const row=found?null:listed.find(same),last=recent.at(-1);
  if(row&&last)found={problem_key:row.problem_key,snapshot_ref:last.snapshot_id,date};
  if(!found)return null;
  const key=canonicalKey(catalog,found.problem_key);
  if(skippedPicks(ledger,date,catalog,days).includes(key))return null;
  if((ledger.attempts??[]).some(a=>canonicalKey(catalog,a.problem_key)===key&&recordDay(a)>=found.date))return null;
  return {problem_key:found.problem_key,snapshot_ref:found.snapshot_ref};
}
/** minutes: what the app's timer showed, null when the learner did not start it (R53). */
export const skipEntry=({learnerId,pick,minutes=null,id,at})=>({schema_version:1,entry_id:id,learner_id:learnerId,occurred_at:at,recorded_at:at,
  source:'manual',supersedes:null,payload:{snapshot_ref:pick.snapshot_ref,source_key:null,candidate_key:pick.problem_key,verdict:'skip',channel:SKIP_CHANNEL,minutes}});
