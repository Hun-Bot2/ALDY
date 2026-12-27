// Recommendation feedback contribution (docs/product.md R24, R25, R44). One source for the app, which builds the monthly
// bundle, and the relay, which checks it before storing. Worker-safe: no Node APIs.
// A bundle holds what was recommended, the level the engine gave the learner that day, the learner's answer to "did this
// help?", whether it was passed over as too hard, and the first result that followed. It never holds a handle, memo text, code, repository paths, platform API
// answers, keys or tokens.

// 2 (2026-12-24): problems that could not be solved with their minutes, problems passed over as too hard (R54), the engine's
// level on that day, the Baekjoon engine's own name and the step of a review. Version 1, sent by apps up to 0.1.7, is still taken.
export const CONTRIBUTION_SCHEMA=2;
// A month is about 30 days × a few picks. 600 rows at the longest allowed (about 690 bytes) fit 448 KiB; a D1 row holds 2 MB.
// bundlesPerDay and perAccountDay bound what a flood can store: 500 × 448 KiB is under 230 MB a day against D1's 5 GB.
// bindsPerDay: taking part, leaving and joining again all day cannot use up D1's free 100,000 row writes.
// One learner sends one month at a time, so 12 a day still clears a year left unsent.
export const CONTRIBUTION_LIMITS={items:600,bytes:448*1024,bundlesPerDay:500,perAccountDay:12,bindsPerDay:5,participantsPerAccount:10,keepDays:730};

const PLATFORMS=['baekjoon','codeforces','atcoder','leetcode'];
const VERDICTS=['helpful','not_helpful'],REASONS=['too_easy','too_hard','unrelated','already_known'];
const HELP=['self','helped','unknown'],TIME_SOURCES=['timer','manual','submissions'];
const RESULTS=['solved','not_solved'],STEPS=['same','similar'];
// Where the level started (boj-lane.mjs, bojLevel); later moved by the learner's marked records.
const LEVEL_STARTS=['self_report','codeforces_rating','community_correspondence','past_solves','recorded_solves','placement','default'];
const DATE=/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,PERIOD=/^\d{4}-(0[1-9]|1[0-2])$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,SECRET=/^[A-Za-z0-9_-]{43}$/;
const PROBLEM=/^(baekjoon|codeforces|atcoder|leetcode):[A-Za-z0-9_./-]{1,80}$/,TEXT=/^[A-Za-z0-9 ._:+-]{1,64}$/;

const plain=v=>v!==null && typeof v==='object' && !Array.isArray(v);
const exact=(o,keys)=>plain(o) && Object.keys(o).every(k=>keys.includes(k)) && keys.every(k=>k in o);
const intIn=(v,lo,hi)=>Number.isInteger(v) && v>=lo && v<=hi;
const orNull=(v,test)=>v===null || test(v);
const inRange=(v,lo,hi)=>typeof v==='number' && v>=lo && v<=hi;

/** The month a date belongs to ('YYYY-MM'). */
export const periodOf=date=>date.slice(0,7);
const nextPeriod=p=>{const [y,m]=p.split('-').map(Number);return m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`;};

const outcome1=o=>exact(o,['solved_on','after_days','help','minutes','time_source']) && orNull(o.solved_on,v=>DATE.test(v)) && orNull(o.after_days,v=>intIn(v,0,400)) &&
  (o.solved_on===null) === (o.after_days===null) && orNull(o.help,v=>HELP.includes(v)) && orNull(o.minutes,v=>intIn(v,0,1440)) &&
  orNull(o.time_source,v=>TIME_SOURCES.includes(v)) && (o.solved_on!==null || (o.help===null && o.minutes===null && o.time_source===null));
// The first result after the recommendation; for one that was not solved, also how many days until it was.
function outcome2(o) {
  if (!exact(o,['result','on','after_days','help','minutes','time_source','solved_after_days'])) return false;
  if (o.result===null) return Object.values(o).every(v=>v===null);
  return RESULTS.includes(o.result) && typeof o.on==='string' && DATE.test(o.on) && intIn(o.after_days,0,400) && (o.result==='solved' ? HELP.includes(o.help) : o.help===null) &&
    orNull(o.minutes,v=>intIn(v,0,1440)) && orNull(o.time_source,v=>TIME_SOURCES.includes(v)) &&
    orNull(o.solved_after_days,v=>o.result==='not_solved' && intIn(v,o.after_days,400));
}
const level2=l=>exact(l,['mean','sd','records','start']) && inRange(l.mean,-10,50) && orNull(l.sd,v=>inRange(v,0,20)) && intIn(l.records,0,100000) && LEVEL_STARTS.includes(l.start);
// Passed over as too hard (R54), kept apart from the result: a skip is not "not solved", and a solve can still follow it.
// The button is offered for a week after the recommendation (pick-skip.mjs, SKIP_DAYS).
const SKIP_WITHIN=7;
const skip2=s=>exact(s,['after_days','minutes']) && intIn(s.after_days,0,SKIP_WITHIN) && orNull(s.minutes,v=>intIn(v,0,1440));
const ITEM=['date','problem','platform','slot','rank','difficulty','p_mean','engine','feedback','outcome'];

function validItem(item,version) {
  if (!exact(item,version===1 ? ITEM : [...ITEM,'step','level','skipped'])) return false;
  if (!DATE.test(item.date) || !PROBLEM.test(item.problem) || !PLATFORMS.includes(item.platform) || item.problem.split(':')[0]!==item.platform) return false;
  if (!['new','review'].includes(item.slot) || !intIn(item.rank,0,49) || !orNull(item.difficulty,v=>typeof v==='string' && TEXT.test(v))) return false;
  if (!orNull(item.p_mean,v=>typeof v==='number' && v>=0 && v<=1) || !orNull(item.engine,v=>typeof v==='string' && TEXT.test(v))) return false;
  if (version===2 && (!orNull(item.step,v=>item.slot==='review' && STEPS.includes(v)) || !orNull(item.level,v=>item.platform==='baekjoon' && level2(v)))) return false;
  if (version===2 && !orNull(item.skipped,v=>item.slot==='new' && skip2(v))) return false;
  const f=item.feedback;
  if (!orNull(f,v=>exact(v,['verdict','reason']) && VERDICTS.includes(v.verdict) && orNull(v.reason,r=>v.verdict==='not_helpful' && REASONS.includes(r)))) return false;
  return version===1 ? outcome1(item.outcome) : outcome2(item.outcome);
}

/** Checks a bundle as the relay receives it. Unknown or missing fields are refused, so nothing else can ride along. */
export function checkBundle(body) {
  if (!exact(body,['participant','secret','bundle_id','schema_version','period','app_version','items'])) return 'fields';
  if (!UUID.test(body.participant) || !SECRET.test(body.secret) || !UUID.test(body.bundle_id)) return 'ids';
  if (![1,CONTRIBUTION_SCHEMA].includes(body.schema_version) || !PERIOD.test(body.period) || typeof body.app_version!=='string' || !TEXT.test(body.app_version)) return 'version';
  if (!Array.isArray(body.items) || body.items.length===0 || body.items.length>CONTRIBUTION_LIMITS.items) return 'items';
  for (const item of body.items) if (!validItem(item,body.schema_version) || periodOf(item.date)!==body.period) return 'item';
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

/** The level the Baekjoon engine gave that day: {mean, sd, records, start}, or null when the plan kept none. */
function levelOf(level) {
  if (typeof level?.mean!=='number') return null;
  const start=level.start?.source ?? level.source,out={mean:level.mean,sd:typeof level.sd==='number' ? level.sd : null,records:level.source==='marked_records' ? level.n ?? 0 : 0,start};
  return level2(out) ? out : null;
}

/** One row per problem a day's plans showed (first plan of the day that showed it), from the day consent was given.
 *  plans: saved plan snapshots {date, slots, policy_bundle}; attempts: ledger.attempts; feedback: entries of kind feedback;
 *  skipped: problems passed over as too hard {problem_key, date, minutes} (pick-skip.mjs, skips). */
export function contributionItems({plans,attempts,feedback,skipped=[],since,before}) {
  const answers=new Map();
  for (const e of feedback) answers.set(`${e.payload.snapshot_ref}|${e.payload.problem_key}`,e.payload);
  const results=new Map();
  for (const a of attempts) {
    // "Not solved" only when the learner recorded it (R48): a rejected submission has no study record.
    const failed=(a.recorded_outcome ?? a.outcome)==='failed' && Boolean(a.study);
    if (!failed && !SOLVED.has(a.recorded_outcome ?? a.outcome)) continue;
    const s=a.study ?? null,on=s?.completed_on ?? s?.record_date ?? kstDate(a.occurred_at),list=results.get(a.problem_key) ?? [];
    const seconds=a.self_seconds ?? (a.self_minutes!=null ? a.self_minutes*60 : null);
    list.push({on,at:a.occurred_at,failed,help:failed ? null : helpOf(s),minutes:seconds===null ? null : Math.min(1440,Math.round(seconds/60)),
      time_source:TIME_SOURCES.includes(s?.time_source) ? s.time_source : null});
    results.set(a.problem_key,list);
  }
  // On one day a miss comes before the solve that followed it.
  for (const list of results.values()) list.sort((x,y)=>x.on.localeCompare(y.on) || Number(y.failed)-Number(x.failed) || x.at.localeCompare(y.at));
  const seen=new Map();
  for (const plan of [...plans].sort((a,b)=>a.date.localeCompare(b.date) || String(a.prepared_at ?? '').localeCompare(String(b.prepared_at ?? '')))) {
    if (!DATE.test(plan.date ?? '') || plan.date<since || plan.date>=before) continue;
    for (const [rank,slot] of (plan.slots ?? []).entries()) {
      const platform=String(slot.problem_key ?? '').split(':')[0];
      if (!PROBLEM.test(slot.problem_key ?? '') || !PLATFORMS.includes(platform)) continue;
      const key=`${plan.date}|${slot.problem_key}`,answer=answers.get(`${plan.snapshot_id}|${slot.problem_key}`) ?? null;
      const prior=seen.get(key);
      if (prior) { if (!prior.feedback && answer) prior.feedback={verdict:answer.verdict,reason:answer.reason ?? null}; continue; }
      const after=(results.get(slot.problem_key) ?? []).filter(r=>r.on>=plan.date),first=after[0] ?? null,later=first?.failed ? after.find(r=>!r.failed) ?? null : null;
      const since=r=>Math.min(400,Math.max(0,days(plan.date,r.on)));
      // The skip answers this recommendation when it came within the week and no result was recorded before it.
      const skip=slot.kind==='review' ? null : skipped.filter(s=>s.problem_key===slot.problem_key && s.date>=plan.date && days(plan.date,s.date)<=SKIP_WITHIN &&
        !(first && first.on<s.date)).sort((x,y)=>x.date.localeCompare(y.date))[0] ?? null;
      // The Baekjoon engine as it stood when the plan was saved, before any result (boj-plan.mjs, forecast_log).
      const lane=platform==='baekjoon' ? plan.forecast_log ?? null : null,name=lane?.policy ?? (slot.converted ? slot.policy : plan.policy_bundle);
      const engine=typeof name==='string' && TEXT.test(name) ? name : null;
      const p=slot.prediction?.p_mean;
      seen.set(key,{date:plan.date,problem:slot.problem_key,platform,slot:slot.kind==='review' ? 'review' : 'new',rank:Math.min(rank,49),
        step:slot.kind==='review' && STEPS.includes(slot.review_step) ? slot.review_step : null,
        difficulty:difficultyText(slot),level:levelOf(lane?.level),p_mean:typeof p==='number' && p>=0 && p<=1 ? Math.round(p*1000)/1000 : null,engine,
        feedback:answer ? {verdict:answer.verdict,reason:answer.verdict==='not_helpful' ? answer.reason ?? null : null} : null,
        skipped:skip ? {after_days:days(plan.date,skip.date),minutes:Number.isInteger(skip.minutes) ? Math.min(1440,skip.minutes) : null} : null,
        outcome:first ? {result:first.failed ? 'not_solved' : 'solved',on:first.on,after_days:since(first),help:first.help,minutes:first.minutes,time_source:first.time_source,
          solved_after_days:later ? since(later) : null}
          : {result:null,on:null,after_days:null,help:null,minutes:null,time_source:null,solved_after_days:null}});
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
