// Daily plan for a learner who chose "백준만" in the survey (product R38). New problems come from the Baekjoon lane
// (boj-lane-v4, R52; boj-lane-v3 for engine-1 and engine-3) over problems this computer already fetched; no network.
// Reviews come from study-review.mjs (R47), limited to Baekjoon problems. For a coding test on several sites, problems of
// other sites join by type and level, mixed with Baekjoon at random (R55, site-level.mjs). Pure.
import {planBojLane,problemConcepts} from './boj-lane.mjs';
import {planBojLaneV4} from './boj-lane-v4.mjs';
import {markedOutcome} from './engine-1.mjs';
import {deriveStudyObservations,isRecordedFailure} from './observations.mjs';
import {canonicalKey} from './related.mjs';
import {mixesSites,siteLevel,siteProblems} from './site-level.mjs';
import {skippedPicks,skips} from './pick-skip.mjs';

export const PLAN_CANDIDATES=16; // as many as a daily plan keeps for the other platforms
export const isBojOnly=preferences=>preferences?.learner_profile?.platform_scope==='baekjoon';
/** Contest learners get Codeforces and AtCoder features such as the official rating (R46). */
export const isContestLearner=preferences=>preferences?.learner_profile?.purpose==='contest'&&!isBojOnly(preferences);
/** New problems come from the lane alone: the learner chose "백준만", or prepares for a coding test, where the lane also
 * holds Codeforces and AtCoder problems of the same types and levels (R55). */
export const newFromBoj=(preferences,daily)=>isBojOnly(preferences)||preferences?.learner_profile?.purpose==='coding_test'&&Boolean(daily?.next);
const bojId=o=>o.problem_key.split(':')[1];

/** Solved Baekjoon ids and recorded successes per concept (any platform) from the study observations. */
export function bojInputs(observations,cache){
  const conceptCounts={};
  for(const o of observations){
    const concepts=o.platform==='baekjoon'&&!o.concepts.length?problemConcepts(cache.problems?.[bojId(o)]):o.concepts;
    for(const c of concepts)conceptCounts[c]=(conceptCounts[c]??0)+1;
  }
  return {solves:observations.filter(o=>o.platform==='baekjoon').map(o=>({id:bojId(o),date:o.completed_on??o.date})),conceptCounts};
}

const SOLVED=new Set(['independent','assisted','reported_completion']);
/**
 * The first result of each problem, on any platform: {key, date, y, minutes}. y: 1 alone, 0 helped or not solved (R48),
 * null unmarked. Only the first day a problem was recorded counts, so solving it later as a review does not erase the day
 * it could not be solved (deriveStudyObservations keeps the last record instead).
 */
export function firstRecords(attempts,catalog){
  const first=new Map(),dayOf=a=>a.study?.completed_on??a.study?.record_date??null;
  const rows=attempts.filter(a=>isRecordedFailure(a)||SOLVED.has(a.recorded_outcome??a.outcome)).map(a=>({a,date:dayOf(a)}))
    .sort((x,y)=>(x.date??'9').localeCompare(y.date??'9')||x.a.occurred_at.localeCompare(y.a.occurred_at)||x.a.id.localeCompare(y.a.id));
  for(const {a,date} of rows){
    const key=canonicalKey(catalog,a.problem_key),s=a.study??null,old=first.get(key);
    if(old&&(old.y!==null||old.date!==date))continue;
    const y=markedOutcome({outcome:isRecordedFailure(a)?'failed':'solved',review_needed:s?.review_needed??null,ai_help:s?.ai_help??null});
    first.set(key,{key,date,y,minutes:a.self_seconds!=null?a.self_seconds/60:a.self_minutes??null});
  }
  return [...first.values()];
}
/**
 * The first results with the problems passed over as too hard (R54) among them: y 0, skipped. A problem counts once. As with an
 * `X` (R48), what is recorded on the same day takes the place of the pass, and a later result does not.
 */
export function withSkips(records,passed,catalog){
  const all=new Map(records.map(r=>[r.key,r]));
  for(const {problem_key,date,minutes=null} of [...passed].sort((a,b)=>a.date.localeCompare(b.date))){
    const key=canonicalKey(catalog,problem_key);
    if((all.get(key)?.date??'9')>date)all.set(key,{key,date,y:0,skipped:true,minutes});
  }
  return [...all.values()];
}
/** What the Baekjoon level reads: the first result of each Baekjoon problem. A coding-test learner on several sites is also
 * read from the Codeforces and AtCoder problems that have a level (R55), or half of the practice would say nothing. */
export const bojRecords=(records,{catalog=null,profile=null}={})=>records.flatMap(({key,...r})=>{
  if(key.startsWith('baekjoon:'))return [{id:key.split(':')[1],...r}];
  const level=catalog&&mixesSites(profile)?siteLevel(catalog.problems.get(key)):null;
  return level===null?[]:[{id:key,...r,level}];
});
/** Whether the Baekjoon level reads a pass of this problem (R54, R55): the record bar says so before the press. */
export const passCounts=(problem_key,{catalog,profile})=>bojRecords([{key:canonicalKey(catalog,problem_key),y:0}],{catalog,profile}).length>0;
/**
 * Pace (R52), a gamma-Poisson mean: (starting value · its weight + problems) / (its weight + days). Looking back 28 days
 * foretold the next two weeks best on 2,900 Codeforces people and again on others (research/level_follow, D3, without a starting
 * value). The two weights were set: with them the error is 0.45 problems a day instead of 0.41, and 0.83 before.
 * all: over every day, one a day to begin with. practice: over the days with practice only; it starts at what the owner
 * expects of the tier in an hour, times the learner's own minutes (real people also do fewer problems of their own difficulty the higher they are, 2.2 down to 1.3).
 */
export const PACE=Object.freeze({days:28,all:{start:1,weight:7},practice:{start:{bronze:5,silver:3,gold:2,platinum:1,diamond:1,ruby:1},weight:3}});
/** Baekjoon and the other sites in random order, half and half (R55). Each site keeps its own order by score. The coin is made
 * from the day and the two problems it decides between, so a plan made again on the same day shows the same problem. */
export function shuffleSites(rows,date){
  const boj=rows.filter(r=>r.platform==='baekjoon'),away=rows.filter(r=>r.platform!=='baekjoon'),out=[];
  while(boj.length&&away.length)out.push((coin([date,boj[0].problem_key,away[0].problem_key].join(' '))?boj:away).shift());
  return [...out,...boj,...away];
}
function coin(text){
  let h=2166136261;for(const c of text)h=Math.imul(h^c.charCodeAt(0),16777619);
  h=Math.imul(h^h>>>16,0x85ebca6b);h=Math.imul(h^h>>>13,0xc2b2ae35);return ((h^h>>>16)>>>31)===1;
}
/** The other sites' problems the lane may offer: none of them recorded before. */
export function otherProblems({catalog,profile,attempts=[]}){
  if(!mixesSites(profile))return [];
  const tried=new Set(attempts.map(a=>canonicalKey(catalog,a.problem_key)));
  return siteProblems(catalog).filter(p=>!tried.has(p.key));
}
const dayBefore=(date,n)=>new Date(Date.parse(date)-n*864e5).toISOString().slice(0,10);
/** New problems a day, days off included: whether the days left allow every type. */
export function recentPace(records,date){
  const dates=records.map(r=>r.date).filter(d=>d&&d<date).sort(),from=dayBefore(date,PACE.days),{start,weight}=PACE.all;
  const days=dates.length?Math.min(PACE.days,Math.round((Date.parse(date)-Date.parse(dates[0]))/864e5)):0;
  return (start*weight+dates.filter(d=>d>=from).length)/(weight+days);
}
/** Problems the learner does on a day with practice, new ones and reviews together, from the days before `date`. */
export function practicePace(attempts,date,{learner_profile:profile,weekday_minutes=60}={}){
  const from=dayBefore(date,PACE.days),days=new Map(),{start,weight}=PACE.practice,tier=/^[a-z]+/.exec(profile?.solvedac_tier??'')?.[0];
  for(const a of attempts){
    const day=a.study?.completed_on??a.study?.record_date;
    if(!day||day<from||day>=date||!(isRecordedFailure(a)||SOLVED.has(a.recorded_outcome??a.outcome)))continue;
    if(!days.has(day))days.set(day,new Set());days.get(day).add(a.problem_key);
  }
  return ((start[tier]??start.silver)*weekday_minutes/60*weight+[...days.values()].reduce((s,d)=>s+d.size,0))/(weight+days.size);
}

/** The lane as the daily plan reads it: picks shown on an earlier day wait out the cooldown unless nothing else is left.
 * The limit is taken after that, or the best 16 problems would be all there is until the cooldown ends.
 * reserved: problems today's reviews already use (R47). Problems the learner passed over (R54) wait out the cooldown too,
 * and do not come back when nothing else is left. */
export function planBojDaily({date,ledger,catalog,preferences,priorPlans=[],cache,limit=PLAN_CANDIDATES,reserved=[],lanePolicy='boj-lane-v4',compare=false}){
  const cutoff=ledger.cutoff?Date.parse(ledger.cutoff):Date.parse(`${date}T23:59:59.999+09:00`);
  const attempts=(ledger.attempts??[]).filter(a=>Date.parse(a.recorded_at??a.occurred_at)<=cutoff&&(!a.study?.completed_on||a.study.completed_on<=date));
  const {solves,conceptCounts}=bojInputs(deriveStudyObservations(attempts,catalog).observations,cache);
  const results=Object.fromEntries(Object.entries(cache.searches??{}).map(([q,v])=>[q,v.ids]));
  const input={solves,conceptCounts,results,cache:cache.problems??{},profile:preferences.learner_profile,startPoint:preferences.start_point??null,
    date,limit:Infinity,order:'score'};
  const records=firstRecords(attempts,catalog),v3=lanePolicy==='boj-lane-v3';
  const passed=skips(ledger).filter(s=>s.date<=date); // misses for the level, no work done for the pace
  const cooldown=preferences.mastery?.cooldown_days??30,out=new Set([...reserved,...skippedPicks(ledger,date,catalog,cooldown)]);
  const lane=v3?planBojLane(input):planBojLaneV4({...input,exclude:[...out].map(k=>k.replace(/^baekjoon:/,'')),pace:recentPace(records,date),
    records:bojRecords(withSkips(records,passed,catalog),{catalog,profile:preferences.learner_profile}),
    others:otherProblems({catalog,profile:preferences.learner_profile,attempts})});
  const exposed=new Set();
  for(const p of priorPlans){
    const age=(Date.parse(date)-Date.parse(p.date??p.local_date))/86400000;
    if(age>0&&age<cooldown)for(const s of p.slots??[])if(s.kind!=='review')exposed.add(canonicalKey(catalog,s.problem_key));
  }
  const choose=list=>{const free=list.filter(c=>!out.has(c.problem_key)),fresh=free.filter(c=>!exposed.has(c.problem_key));return fresh.length?fresh:free;};
  const site=boj=>choose(lane.candidates.filter(c=>(c.platform==='baekjoon')===boj)),mixed=!v3&&mixesSites(preferences.learner_profile);
  const picks=mixed?shuffleSites([...site(true),...site(false)],date):choose(lane.candidates);
  const rows=picks.slice(0,limit).map(c=>({
    policy:lane.policy,problem_key:c.problem_key,platform:c.platform??'baekjoon',title:c.title,url:c.url,kind:'practice',action:'practice',
    concept:c.concepts[0]??null,concepts:c.concepts,rating:c.native??c.level,difficulty:c.native??c.level,level_name:c.level_name,
    ...(c.converted?{converted:{level:c.level,method:c.converted}}:{}),role:c.role,step_title:c.step_title,
    estimate:{p:null,interval:null,prior:'unknown'},components:c.components,weights:c.weights,benefit_proxy:c.score,eligible:true,reason:c.reason,
    ...(c.forecast?{forecast:c.forecast}:{}),limitations:lane.limitations}));
  const daily={lane,rows,next:rows[0]??null};if(v3||!compare)return daily;
  // Saved with the plan before any result is known, never shown: what v3 would have said on the same day, to compare the
  // two with the records that follow (research/boj_lane_v4/compare.mjs).
  const old=planBojLane(input),pick=choose(old.candidates)[0];
  return {...daily,forecast_log:{policy:lane.policy,level:lane.level,
    compare:{policy:old.policy,level:old.level,pick:pick?{problem_key:pick.problem_key,level:pick.level}:null}}};
}

/** Puts the Baekjoon picks where the dashboard reads the engine's own; concept mastery and diagnostics stay.
 * platform_scope says where this plan's new problems come from; the profile keeps what the learner chose. */
export function bojProgression(progression,{lane,rows,next},scope='baekjoon'){
  const {goal,alternatives,recommendation_candidates,...rest}=progression;
  return {...rest,policy:lane.policy,engine_policy:progression.policy,platform_scope:'baekjoon',status:next?'available':'insufficient_local_problems',next,
    ...(progression.profile?{profile:{...progression.profile,concept_scope:'baekjoon-steps',platform_scope:scope,...(lane.goal?{target_tier:lane.goal.target_name}:{})}}:{}),
    boj:{level:lane.level,window:lane.window,entry:lane.entry,steps:lane.steps.map(s=>s.title),...(lane.goal?{goal:lane.goal}:{}),...(lane.exam?{exam:lane.exam}:{})},
    alternatives:rows.slice(1,4).map(r=>({problem_key:r.problem_key,concept:r.concept,benefit_proxy:r.benefit_proxy})),recommendation_candidates:rows};
}
