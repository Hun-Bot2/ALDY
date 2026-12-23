// Explicit study metadata only. No code/prose inference and no network access.
import {solvedacTagEntries} from './solvedac-tags.mjs';
const datePattern=/^\d{4}-\d{2}-\d{2}$/;
export const validStudyDate=s=>typeof s==='string'&&datePattern.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export const TIME_SOURCES=['timer','manual','submissions'];
export const DATE_SOURCES=['app','manual','submission','solvedac_feed'];
// Tags the user picked from concept-suggest chips: still explicit user tags, labelled so they stay distinguishable.
export const TAG_SOURCES=['suggestion_confirmed'];
export function parseStudyMetadata(memo='') {
  const get=name=>new RegExp(`(?:^|[;\\s])(?:${name})\\s*[:=]\\s*([^;]+)`,'i').exec(memo)?.[1]?.trim();
  const tags=get('tags|태그|concepts|개념');
  const difficulty=get('difficulty|난이도');
  // The day of the result: solved_at for a solve, tried_at for a problem the learner could not solve (R48).
  const completed=get('solved_at|해결일|tried_at|시도일');
  const ai=get('ai_help|AI도움');
  // R21 source labels, written by the app (timer/app completion) or by hand. Absent stays absent.
  const timeSource=get('time_source')?.toLowerCase(),dateSource=get('date_source')?.toLowerCase(),tagSource=get('tag_source')?.toLowerCase();
  const sources={...(TIME_SOURCES.includes(timeSource)?{time_source:timeSource}:{}),...(DATE_SOURCES.includes(dateSource)?{date_source:dateSource}:{}),...(TAG_SOURCES.includes(tagSource)?{tag_source:tagSource}:{})};
  return {...sources,concepts:tags?tags.split(',').map(x=>x.trim()).filter(Boolean):[],
    difficulty:difficulty&&/^(easy|medium|hard)$/i.test(difficulty)?{kind:'lc_level',value:({easy:1,medium:2,hard:3})[difficulty.toLowerCase()]}:null,
    completed_on:validStudyDate(completed)?completed:null,ai_help:/^(true|yes|1)$/i.test(ai??'')?true:/^(false|no|0)$/i.test(ai??'')?false:null};
}
/** The day a study record is about: the day the learner gave, else the day of the log. */
export const studyDay=study=>study.completed_on??study.record_date;
export function studyFromAttempt(attempt){return attempt.study??null;}
export function studyProblem(attempt,catalog){
  const s=studyFromAttempt(attempt),p=catalog.problems.get(attempt.problem_key);
  if(!s)return p;
  const known=new Set(catalog.concepts.map(c=>c.id));
  const explicit=[...new Set(s.concepts.flatMap(c=>known.has(c)?[c]:[...(catalog.tagConceptMap??[]),...solvedacTagEntries()].filter(m=>m.platform===attempt.problem_key.split(':')[0]&&m.native_tag===c&&['approved','ai_reviewed'].includes(m.evidence_status)).map(m=>m.concept_id)))];
  const mapped=(p?.concepts??[]).filter(c=>['approved','ai_reviewed'].includes(c.status));
  return {...p,key:attempt.problem_key,platform:attempt.problem_key.split(':')[0],title:s.title??p?.title??attempt.problem_key,url:s.url??p?.url??null,
    difficulty_kind:s.difficulty?.kind??p?.difficulty_kind??null,difficulty_value:s.difficulty?.value??p?.difficulty_value??null,
    concepts:explicit.length?explicit.map(id=>({id,status:'approved',via:s.tag_source==='suggestion_confirmed'?'user:confirmed-suggestion':'user:markdown-tag'})):mapped};
}
