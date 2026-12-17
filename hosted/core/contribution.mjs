// Recommendation feedback contribution (docs/product.md R24, R25, R44). One source for the app, which builds the monthly
// bundle, and the relay, which checks it before storing. Worker-safe: no Node APIs.
// A bundle holds what was recommended, the learner's answer to "did this help?", and whether the problem was solved
// afterwards. It never holds a handle, memo text, code, repository paths, platform API answers, keys or tokens.

export const CONTRIBUTION_SCHEMA=1;
// A month is about 30 days × a few picks. 600 rows at the longest allowed (about 515 bytes) fit 384 KiB; a D1 row holds 2 MB.
// bundlesPerDay and perAccountDay bound what a flood can store: 500 × 384 KiB is under 200 MB a day against D1's 5 GB.
// bindsPerDay: taking part, leaving and joining again all day cannot use up D1's free 100,000 row writes.
// One learner sends one month at a time, so 12 a day still clears a year left unsent.
export const CONTRIBUTION_LIMITS={items:600,bytes:384*1024,bundlesPerDay:500,perAccountDay:12,bindsPerDay:5,participantsPerAccount:10,keepDays:730};

const PLATFORMS=['baekjoon','codeforces','atcoder','leetcode'];
const VERDICTS=['helpful','not_helpful'],REASONS=['too_easy','too_hard','unrelated','already_known'];
const HELP=['self','helped','unknown'],TIME_SOURCES=['timer','manual','submissions'];
const DATE=/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,PERIOD=/^\d{4}-(0[1-9]|1[0-2])$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,SECRET=/^[A-Za-z0-9_-]{43}$/;
const PROBLEM=/^(baekjoon|codeforces|atcoder|leetcode):[A-Za-z0-9_./-]{1,80}$/,TEXT=/^[A-Za-z0-9 ._:+-]{1,64}$/;

const plain=v=>v!==null && typeof v==='object' && !Array.isArray(v);
const exact=(o,keys)=>plain(o) && Object.keys(o).every(k=>keys.includes(k)) && keys.every(k=>k in o);
const intIn=(v,lo,hi)=>Number.isInteger(v) && v>=lo && v<=hi;
const orNull=(v,test)=>v===null || test(v);

/** The month a date belongs to ('YYYY-MM'). */
export const periodOf=date=>date.slice(0,7);
const nextPeriod=p=>{const [y,m]=p.split('-').map(Number);return m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`;};

function validItem(item) {
  if (!exact(item,['date','problem','platform','slot','rank','difficulty','p_mean','engine','feedback','outcome'])) return false;
  if (!DATE.test(item.date) || !PROBLEM.test(item.problem) || !PLATFORMS.includes(item.platform) || item.problem.split(':')[0]!==item.platform) return false;
  if (!['new','review'].includes(item.slot) || !intIn(item.rank,0,49) || !orNull(item.difficulty,v=>typeof v==='string' && TEXT.test(v))) return false;
  if (!orNull(item.p_mean,v=>typeof v==='number' && v>=0 && v<=1) || !orNull(item.engine,v=>typeof v==='string' && TEXT.test(v))) return false;
  const f=item.feedback,o=item.outcome;
  if (!orNull(f,v=>exact(v,['verdict','reason']) && VERDICTS.includes(v.verdict) && orNull(v.reason,r=>v.verdict==='not_helpful' && REASONS.includes(r)))) return false;
  return exact(o,['solved_on','after_days','help','minutes','time_source']) && orNull(o.solved_on,v=>DATE.test(v)) && orNull(o.after_days,v=>intIn(v,0,400)) &&
    (o.solved_on===null) === (o.after_days===null) && orNull(o.help,v=>HELP.includes(v)) && orNull(o.minutes,v=>intIn(v,0,1440)) &&
    orNull(o.time_source,v=>TIME_SOURCES.includes(v)) && (o.solved_on!==null || (o.help===null && o.minutes===null && o.time_source===null));
}

/** Checks a bundle as the relay receives it. Unknown or missing fields are refused, so nothing else can ride along. */
export function checkBundle(body) {
  if (!exact(body,['participant','secret','bundle_id','schema_version','period','app_version','items'])) return 'fields';
  if (!UUID.test(body.participant) || !SECRET.test(body.secret) || !UUID.test(body.bundle_id)) return 'ids';
  if (body.schema_version!==CONTRIBUTION_SCHEMA || !PERIOD.test(body.period) || typeof body.app_version!=='string' || !TEXT.test(body.app_version)) return 'version';
  if (!Array.isArray(body.items) || body.items.length===0 || body.items.length>CONTRIBUTION_LIMITS.items) return 'items';
  for (const item of body.items) if (!validItem(item) || periodOf(item.date)!==body.period) return 'item';
  return null;
}
export const checkWithdrawal=body=>exact(body,['participant','secret']) && UUID.test(body.participant) && SECRET.test(body.secret) ? null : 'fields';

// --- Building the bundle on the learner's computer -------------------------------------------------------------------

const kstDate=iso=>new Date(Date.parse(iso)+9*3600e3).toISOString().slice(0,10);
const days=(from,to)=>Math.round((Date.parse(to)-Date.parse(from))/864e5);
const SOLVED=new Set(['independent','assisted','reported_completion']);
// R36: only a marked solve says whether help was used. No mark is "unknown", never "self".
const helpOf=s=>!s ? 'unknown' : s.review_needed===true || s.ai_help===true ? 'helped' : s.review_needed===false || s.ai_help===false ? 'self' : 'unknown';
function difficultyText(slot) {
  const d=slot.difficulty ?? slot.level ?? null;
  if (d===null || d===undefined || d==='') return null;
  const text=String(d).slice(0,64);
  return TEXT.test(text) ? text : null;
}

/** One row per problem a day's plans showed (first plan of the day that showed it), from the day consent was given.
 *  plans: saved plan snapshots {date, slots, policy_bundle}; attempts: ledger.attempts; feedback: entries of kind feedback. */
export function contributionItems({plans,attempts,feedback,since,before}) {
  const answers=new Map();
  for (const e of feedback) answers.set(`${e.payload.snapshot_ref}|${e.payload.problem_key}`,e.payload);
  const solves=new Map();
  for (const a of [...attempts].sort((x,y)=>x.occurred_at.localeCompare(y.occurred_at))) {
    if (!SOLVED.has(a.recorded_outcome ?? a.outcome)) continue;
    const s=a.study ?? null,on=s?.completed_on ?? s?.record_date ?? kstDate(a.occurred_at),list=solves.get(a.problem_key) ?? [];
    const seconds=a.self_seconds ?? (a.self_minutes!=null ? a.self_minutes*60 : null);
    list.push({on,help:helpOf(s),minutes:seconds===null ? null : Math.min(1440,Math.round(seconds/60)),time_source:TIME_SOURCES.includes(s?.time_source) ? s.time_source : null});
    solves.set(a.problem_key,list);
  }
  const seen=new Map();
  for (const plan of [...plans].sort((a,b)=>a.date.localeCompare(b.date) || String(a.prepared_at ?? '').localeCompare(String(b.prepared_at ?? '')))) {
    if (!DATE.test(plan.date ?? '') || plan.date<since || plan.date>=before) continue;
    for (const [rank,slot] of (plan.slots ?? []).entries()) {
      const platform=String(slot.problem_key ?? '').split(':')[0];
      if (!PROBLEM.test(slot.problem_key ?? '') || !PLATFORMS.includes(platform)) continue;
      const key=`${plan.date}|${slot.problem_key}`,answer=answers.get(`${plan.snapshot_id}|${slot.problem_key}`) ?? null;
      const prior=seen.get(key);
      if (prior) { if (!prior.feedback && answer) prior.feedback={verdict:answer.verdict,reason:answer.reason ?? null}; continue; }
      const solve=(solves.get(slot.problem_key) ?? []).find(s=>s.on>=plan.date) ?? null;
      const engine=typeof plan.policy_bundle==='string' && TEXT.test(plan.policy_bundle) ? plan.policy_bundle : null;
      const p=slot.prediction?.p_mean;
      seen.set(key,{date:plan.date,problem:slot.problem_key,platform,slot:slot.kind==='review' ? 'review' : 'new',rank:Math.min(rank,49),
        difficulty:difficultyText(slot),p_mean:typeof p==='number' && p>=0 && p<=1 ? Math.round(p*1000)/1000 : null,engine,
        feedback:answer ? {verdict:answer.verdict,reason:answer.verdict==='not_helpful' ? answer.reason ?? null : null} : null,
        outcome:solve ? {solved_on:solve.on,after_days:Math.min(400,Math.max(0,days(plan.date,solve.on))),help:solve.help,minutes:solve.minutes,time_source:solve.time_source}
          : {solved_on:null,after_days:null,help:null,minutes:null,time_source:null}});
    }
  }
  // The relay takes at most this many rows a month; the earliest are kept.
  return [...seen.values()].slice(0,CONTRIBUTION_LIMITS.items);
}

/** The months that can be offered: complete (before this month), from the consent month on, and not yet sent. */
export function duePeriods({consentDate,today,sent}) {
  const done=new Set(sent.map(s=>s.period)),out=[];
  for (let p=periodOf(consentDate);p<periodOf(today);p=nextPeriod(p)) if (!done.has(p)) out.push(p);
  return out;
}
