import {problemKey} from './events.mjs';
import {seoulDate} from './seoul-date.mjs';
import {normalizeStartPoint} from '../mastery/placement.mjs';
export const DEFAULT_RHYTHM = ['practice','review','practice','review','practice','virtual','upsolve'];
export const defaultPreferences = () => ({weekday_minutes:60,target_keys:[],weekly_rhythm:[...DEFAULT_RHYTHM]});
// Optional mastery-system settings (specs/mastery-system/design.md section 5). Absent means defaults;
// existing preference documents stay valid unchanged.
export const DEFAULT_MASTERY = {practice_platform:'leetcode',contest_platforms:['codeforces','atcoder'],target_concepts:[],cooldown_days:30,
  explore_cap:0.25,weekend_window:{sat:['20:00','24:00'],sun:['14:00','24:00']}};
export function normalizeMastery(input={}) {
  if (!input || typeof input!=='object' || Array.isArray(input) || Object.keys(input).some(k=>!(k in DEFAULT_MASTERY)&&k!=='company_focus')) throw new Error('invalid mastery settings');
  const m={...structuredClone(DEFAULT_MASTERY),...structuredClone(input)};
  if (!['leetcode','codeforces','atcoder'].includes(m.practice_platform) || !Array.isArray(m.contest_platforms) || !m.contest_platforms.length || m.contest_platforms.some(p=>!['codeforces','atcoder'].includes(p)) || new Set(m.contest_platforms).size!==m.contest_platforms.length) throw new Error('invalid mastery platforms');
  if (!Array.isArray(m.target_concepts) || m.target_concepts.some(c=>typeof c!=='string' || !/^[a-z0-9-]{1,60}$/.test(c))) throw new Error('invalid mastery target concepts');
  if (!Number.isInteger(m.cooldown_days) || m.cooldown_days<0 || m.cooldown_days>365) throw new Error('invalid mastery cooldown');
  if (typeof m.explore_cap!=='number' || !(m.explore_cap>=0 && m.explore_cap<=0.5)) throw new Error('invalid mastery explore cap');
  const hhmm=/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
  if (!m.weekend_window || typeof m.weekend_window!=='object' || Object.keys(m.weekend_window).sort().join('|')!=='sat|sun') throw new Error('invalid mastery weekend window');
  for (const day of ['sat','sun']) { const w=m.weekend_window[day]; if (!Array.isArray(w) || w.length!==2 || w.some(t=>typeof t!=='string' || !hhmm.test(t)) || w[0]>=w[1]) throw new Error('invalid mastery weekend window'); }
  if ('company_focus' in input) {
    const f=input.company_focus;
    if(f!==null&&(!f||Object.keys(f).sort().join('|')!=='company_id|fill_from_general|window'||typeof f.company_id!=='string'||!/^[a-z0-9-]{1,120}$/.test(f.company_id)||!['30d','3m','6m','gt6m','all'].includes(f.window)||typeof f.fill_from_general!=='boolean'))throw new Error('invalid company focus');
  }
  return m;
}
// Reviews (product R49): the learner's own pace, set in 학습 관리 › 학습 계획. per_day null = as many as fit in the daily
// minutes, 0 = none for now. same_after and similar_after are days; order says which come first when more are waiting.
export const DEFAULT_REVIEW=Object.freeze({per_day:null,same_after:1,similar_after:3,order:'recent'});
export const REVIEW_ORDERS=Object.freeze(['recent','waiting']);
export function normalizeReview(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!(k in DEFAULT_REVIEW)))throw new Error('invalid review settings');
  const r={...DEFAULT_REVIEW,...input},days=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
  if(r.per_day!==null&&!days(r.per_day,0,10)||!days(r.same_after,1,14)||!days(r.similar_after,3,30)||!REVIEW_ORDERS.includes(r.order))
    throw new Error('invalid review settings');
  return r;
}
// Time limits (product R53): minutes the learner sets for each solved.ac tier, in 학습 관리 › 학습 계획. null = the timer's own
// times (checkMinutes), 0 = the timer asks nothing. They reach the timer only: no plan, level or record reads them.
export const TIME_LIMIT_TIERS=Object.freeze(['bronze','silver','gold','platinum','diamond','ruby']);
export const DEFAULT_TIME_LIMITS=Object.freeze(Object.fromEntries(TIME_LIMIT_TIERS.map(tier=>[tier,null])));
export function normalizeTimeLimits(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!TIME_LIMIT_TIERS.includes(k)))throw new Error('invalid time limits');
  const limits={...DEFAULT_TIME_LIMITS,...input};
  if(Object.values(limits).some(v=>v!==null&&v!==0&&!(Number.isInteger(v)&&v>=5&&v<=300)))throw new Error('invalid time limits');
  return limits;
}
/** The learner's limit for a problem of this solved.ac level (1–30); null when none is set or the level is unknown. */
export function timeLimitOf(limits,level){
  return Number.isInteger(level)&&level>=1&&level<=30?limits?.[TIME_LIMIT_TIERS[Math.floor((level-1)/5)]]??null:null;
}
// First-run survey (product R29). Every value is the learner's own answer, labelled self_report; none of it is
// evidence of mastery, and platform scales stay separate (no CF/AtCoder/solved.ac conversion).
export const PLATFORM_SCOPES=['all','baekjoon'];
export const PROFILE_PURPOSES=['coding_test','contest','fundamentals'];
// self_level: 1–5 confidence relative to the learner's own tier (1 기억이 안 나요 … 3 적당한 것 … 5 자신 있어요).
// Answers saved with the first survey draft (new/basic/intermediate/advanced) had another meaning and become unknown.
export const PROFILE_LEVELS=[1,2,3,4,5];
const LEGACY_LEVELS=['new','basic','intermediate','advanced'];
export const SOLVEDAC_TIERS=['unrated',...['bronze','silver','gold','platinum','diamond','ruby'].flatMap(t=>[5,4,3,2,1].map(n=>t+n)),'master'];
// Returning learners (X5, direction.md section 6.1): the learner's agreement to answer truthfully, how long they paused
// algorithm practice, and the date of their last solve without AI help. Recorded only; they do not move the start.
export const BREAK_LENGTHS=['none','lt1m','1to6m','6to12m','gt1y'];
const isDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
/** Every answer of the survey. hosted/test/engine-inputs.test.mjs fails for a key without a declared effect. */
export const PROFILE_KEYS=Object.freeze(['schema_version','purpose','self_level','self_ratings','target_ratings',
  'solvedac_tier','platform_scope','target_tier','goal_text','target_date','answered_at','truthful_consent','break_length','last_unaided_solve']);
export function normalizeProfile(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!PROFILE_KEYS.includes(k)))throw new Error('invalid learner profile');
  const p={schema_version:1,self_level:null,self_ratings:{},target_ratings:{},solvedac_tier:null,goal_text:null,target_date:null,...structuredClone(input)};
  if(p.schema_version!==1||!PROFILE_PURPOSES.includes(p.purpose))throw new Error('invalid profile purpose');
  if(LEGACY_LEVELS.includes(p.self_level))p.self_level=null;
  if(p.self_level!==null&&!PROFILE_LEVELS.includes(p.self_level))throw new Error('invalid profile level');
  const r=p.self_ratings;
  if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(k=>!['codeforces','atcoder'].includes(k)||!Number.isInteger(r[k])||r[k]<0||r[k]>4000))throw new Error('invalid self-reported ratings');
  for(const k of Object.keys(r))if(r[k]===0)delete r[k]; // 0 means "no rating" in the survey, not a rating of zero
  // Target rating per platform (optional); with a target date it turns on the goal component of the daily plan.
  const g=p.target_ratings;
  if(!g||typeof g!=='object'||Array.isArray(g)||Object.keys(g).some(k=>!['codeforces','atcoder'].includes(k)||!Number.isInteger(g[k])||g[k]<0||g[k]>4000))throw new Error('invalid target ratings');
  for(const k of Object.keys(g))if(g[k]===0)delete g[k];
  if(p.solvedac_tier!==null&&!SOLVEDAC_TIERS.includes(p.solvedac_tier))throw new Error('invalid solved.ac tier');
  // Where the learner solves (R38): 'baekjoon' keeps new problems and reviews on Baekjoon; absent means all platforms.
  for(const k of ['platform_scope','target_tier'])if(p[k]===undefined||p[k]===null)delete p[k];
  if('platform_scope' in p&&!PLATFORM_SCOPES.includes(p.platform_scope))throw new Error('invalid platform scope');
  if('target_tier' in p&&(p.target_tier==='unrated'||!SOLVEDAC_TIERS.includes(p.target_tier)))throw new Error('invalid target tier');
  if(p.goal_text!==null&&(typeof p.goal_text!=='string'||p.goal_text.length>200||/[\u0000-\u001f]/.test(p.goal_text)))throw new Error('invalid goal text');
  if(p.goal_text!==null)p.goal_text=p.goal_text.trim()||null;
  if(p.target_date!==null&&!isDate(p.target_date))throw new Error('invalid target date');
  if(typeof p.answered_at!=='string'||!Number.isFinite(Date.parse(p.answered_at)))throw new Error('invalid profile timestamp');
  for(const k of ['truthful_consent','break_length','last_unaided_solve'])if(p[k]===undefined||p[k]===null)delete p[k];
  if('truthful_consent' in p&&typeof p.truthful_consent!=='boolean')throw new Error('invalid truthful-answer consent');
  if('break_length' in p&&!BREAK_LENGTHS.includes(p.break_length))throw new Error('invalid break length');
  if('last_unaided_solve' in p&&(!isDate(p.last_unaided_solve)||p.last_unaided_solve>seoulDate(new Date(p.answered_at))))throw new Error('invalid last unaided solve date');
  return p;
}
const PREFERENCE_KEYS=['weekday_minutes','target_keys','weekly_rhythm','mastery','review_targets','platform_accounts',
  'learner_profile','backlog_reset_on','start_point','review','time_limits'];
export function normalizePreferences(input) {
  if (!input || typeof input!=='object' || Array.isArray(input) || Object.keys(input).some(k=>!PREFERENCE_KEYS.includes(k))) throw new Error('invalid preferences');
  const next={...defaultPreferences(),...input};
  if(!Number.isInteger(next.weekday_minutes)||next.weekday_minutes<1||next.weekday_minutes>480||!Array.isArray(next.target_keys)||new Set(next.target_keys).size!==next.target_keys.length)throw new Error('invalid preferences');
  next.target_keys.forEach(problemKey);
  if(!Array.isArray(next.weekly_rhythm)||next.weekly_rhythm.length!==7||next.weekly_rhythm.some(day=>!['practice','review','virtual','upsolve'].includes(day)))throw new Error('invalid weekly rhythm');
  if ('review_targets' in next) {
    if(!Array.isArray(next.review_targets)||next.review_targets.length>1000)throw new Error('invalid review targets');
    const seen=new Set();
    for(const target of next.review_targets){
      if(!target||Object.keys(target).sort().join('|')!=='date|problem_key')throw new Error('invalid review target');
      problemKey(target.problem_key);
      if(typeof target.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(target.date))throw new Error('invalid review date');
      const date=new Date(target.date+'T12:00:00Z');
      if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==target.date)throw new Error('invalid review date');
      const key=target.date+':'+target.problem_key;if(seen.has(key))throw new Error('invalid duplicate review target');seen.add(key);
    }
  }
  if ('platform_accounts' in next) {
    const a=next.platform_accounts;
    if(!a||typeof a!=='object'||Array.isArray(a)||Object.keys(a).some(k=>!['codeforces','atcoder','solvedac'].includes(k)||typeof a[k]!=='string'||!/^[A-Za-z0-9_.-]{1,64}$/.test(a[k])))throw new Error('invalid platform accounts');
  }
  if ('mastery' in next) next.mastery=normalizeMastery(next.mastery);
  // Backlog reset (owner 2026-12-09): plans dated before this day stop carrying over. Display only; nothing is deleted.
  if ('backlog_reset_on' in next && next.backlog_reset_on!==null){const v=next.backlog_reset_on;if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||new Date(v+'T12:00:00Z').toISOString().slice(0,10)!==v)throw new Error('invalid backlog reset date');}
  if ('learner_profile' in next && next.learner_profile!==null) next.learner_profile=normalizeProfile(next.learner_profile);
  if ('start_point' in next) next.start_point=normalizeStartPoint(next.start_point);
  if ('review' in next) next.review=normalizeReview(next.review);
  if ('time_limits' in next) next.time_limits=normalizeTimeLimits(next.time_limits);
  return structuredClone(next);
}
