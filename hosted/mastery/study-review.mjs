// What happens after a problem the learner could not solve alone: solved with help (Review 1, R35) or not solved
// (Result X, R48). Product R34 (4), R47: study-review-v1. Pure, no network.
//
//   marked ──next day──▶ the same problem ──solved alone──▶ 3 days later ──▶ a similar problem ──solved alone──▶ done
//                            ▲ not alone    │                                     │ not alone
//                            └──────────────┘                                     └▶ that problem's own review goes on
//
// - A solve without a mark (Review blank, an official sync) never moves a review: nobody knows whether it was helped.
// - A similar problem solved alone ends the review from either step, offered by the plan or found by the learner. One such
//   solve ends one review.
// - Without a similar problem at hand the last check is the same problem once more.
// - The learner sets the days, how many reviews a day and which come first (학습 관리 › 학습 계획, R49). The settings move
//   only when an open review comes back; what ended a review never depends on them, so changing one reopens nothing.
// The default days, the difficulty band and the concept overlap are authored, not fitted (research/README.md,
// "Justification status"; research/review_scheduling).
import {studyProblem} from './study-record.mjs';
import {canonicalKey,recommendable,trustedConcepts} from './related.mjs';
import {isRecordedFailure} from './observations.mjs';
import {candidateConcepts} from './prediction-tags.mjs';
import {problemConcepts,codingTestProblem} from './boj-lane.mjs';
import {SITE_LEVEL,lineLevel,mixesSites,siteLevel,siteProblems} from './site-level.mjs';
import {toCommonScale} from './correspondence.mjs';
import {seoulDate} from '../core/seoul-date.mjs';

export const REVIEW_POLICY='study-review-v1';
export const REVIEW=Object.freeze({same_after:1,similar_after:3, // days; 3 is the lower end of the goal plan's 3–30 (R34)
  confirm_after:3, // days after solving it alone from which solving the same problem alone again ends the review
  band:200,        // Codeforces points, the band of the concept map (R31 보충 2)
  boj_levels:2,    // solved.ac levels between two Baekjoon problems, the lane's step up (R38)
  overlap:0.5,     // shared concepts / all concepts of the two problems
  minutes:30});
const DAY=86400000,plusDays=(day,n)=>new Date(Date.parse(day)+n*DAY).toISOString().slice(0,10);
const SOLVED=new Set(['independent','assisted','reported_completion']);
const later=(a,b)=>a>b?a:b;
/** How many reviews a day has room for: the learner's own number, else as many as fit in the daily minutes. Two thirds of a day's
 * problems instead missed its registered rule (research/level_follow, D4b), so this stays. */
export const reviewsPerDay=({review,weekday_minutes})=>review?.per_day??Math.floor(weekday_minutes/REVIEW.minutes);

/** true = helped, false = alone, null = nobody said (R35, R36). A problem not solved alone (R48) counts as helped. */
const helpOf=(s,failed)=>failed?true:!s?null:s.review_needed===true||s.ai_help===true?true:s.review_needed===false||s.ai_help===false?false:null;
const dayOf=a=>a.study?.completed_on??a.study?.record_date??seoulDate(new Date(a.accepted_at??a.occurred_at));
const levelOf=key=>key.startsWith('baekjoon:');

/** Name and page of a problem. Baekjoon problems are in no catalog: theirs come from the ones received from solved.ac. */
export function problemLabel(key,{title=null,url=null}={},cache=null){
  const id=levelOf(key)?key.split(':')[1]:null,b=id?cache?.problems?.[id]:null;
  return {title:(title!==key?title:null)??b?.title??key,url:url??(b?`https://www.acmicpc.net/problem/${id}`:null)};
}
/** Concepts and difficulty of a problem, from the record, the catalog or the Baekjoon problems on this computer. */
function describe(key,{problem,catalog,cache}){
  const platform=key.split(':')[0],p=problem??catalog.problems.get(key)??null,b=levelOf(key)?cache?.problems?.[key.split(':')[1]]:null;
  const own=[...(problem?trustedConcepts(problem):[])],known=own.length?own:b?problemConcepts(b):[...candidateConcepts(catalog.problems.get(key))];
  const concepts=[...known].sort();
  const native=b?.level>0?b.level:['cf_rating','atc_irt'].includes(p?.difficulty_kind)?p.difficulty_value:null;
  return {key,platform,...problemLabel(key,p??{},cache),concepts,native,
    difficulty:native??p?.difficulty_value??null,common:native==null?null:toCommonScale(platform,native)?.value??null,
    level:levelOf(key)?native:siteLevel(p),line:levelOf(key)?native:lineLevel(p)};
}
const overlap=(a,b)=>{const all=new Set([...a,...b]).size;return all?a.filter(c=>b.includes(c)).length/all:0;};
/** How a Baekjoon problem is compared with one of another site.
 * measured: as solved.ac levels on the line of site-level.mjs when the problem to review is Silver 4 or harder. There the line is
 * at most about 10 points of solve chance off, while the community table behind `common` takes a Baekjoon problem for about 500
 * points easier than it is (research/level_link). Below Silver 4 the table stays: 800-900 points, the easiest problems there are.
 * level: a coding test on several sites uses no other problems than those with a level (R55).
 * common: "백준만" gets no problem of another site; one the learner solved is read as before. */
const scaleOf=profile=>profile?.platform_scope==='baekjoon'?'common':mixesSites(profile)?'level':'measured';
/** a: the problem to review. Same concepts at about the same difficulty; null when it is not, or when either difficulty is unknown. */
export function similarity(a,b,scale='measured'){
  const shared=overlap(a.concepts,b.concepts);
  if(shared<REVIEW.overlap||a.native==null||b.native==null)return null;
  const boj=[a,b].filter(x=>levelOf(x.key)).length;
  const [x,y]=scale==='measured'&&boj===1?[a.line,b.line]:[a.level,b.level];
  const byLevel=boj===2||boj===1&&(scale==='level'||scale==='measured'&&x>=SITE_LEVEL.lo);
  if(byLevel&&(x==null||y==null))return null;
  const gap=byLevel?Math.abs(x-y)/REVIEW.boj_levels:Math.abs(a.common-b.common)/REVIEW.band;
  return gap<=1?{shared,gap}:null;
}
const closer=(x,y)=>y.shared-x.shared||x.gap-y.gap;

/** One record per problem and day. The day's last mark counts, and a record without one does not erase it. asked: the
 * learner wants the problem back (Review 1), or could not solve it alone. */
function dailyRecords(attempts,catalog,cache){
  const rows=new Map();
  for(const a of [...attempts].sort((x,y)=>x.occurred_at.localeCompare(y.occurred_at)||x.id.localeCompare(y.id))){
    const failed=isRecordedFailure(a);if(!failed&&!SOLVED.has(a.recorded_outcome??a.outcome))continue;
    const key=canonicalKey(catalog,a.problem_key),problem=studyProblem({...a,problem_key:key},catalog);if(!problem)continue;
    const day=dayOf(a),id=day+'\0'+key,row=rows.get(id)??{key,day,helped:null,asked:false,failed:false,at:rows.size};
    const helped=helpOf(a.study,failed);
    if(helped!==null)Object.assign(row,{helped,failed,asked:failed||a.study.review_needed===true});
    if(!row.about||a.study)Object.assign(row,{id:a.id,about:describe(key,{problem,catalog,cache})});
    rows.set(id,row);
  }
  return [...rows.values()].sort((a,b)=>a.day.localeCompare(b.day)||a.at-b.at);
}
/** Similar problems the plans offered: problem → the problem it reviews. */
function offers(priorPlans,catalog){
  const out=new Map();
  for(const slot of priorPlans.flatMap(p=>p.slots??[])){
    if(slot.review_policy!==REVIEW_POLICY)continue;
    for(const key of [slot.problem_key,slot.similar?.problem_key])if(key&&key!==slot.review_of)out.set(canonicalKey(catalog,key),slot.review_of);
  }
  return out;
}

/** Reviews still open after the records up to a day, replayed in day order. tried: every problem solved or recorded as not
 * solved. done: how many reviews the records of each day answered. */
export function openReviews({attempts=[],catalog,cache=null,priorPlans=[],settings=REVIEW,scale='measured'}){
  const records=dailyRecords(attempts,catalog,cache),offered=offers(priorPlans,catalog),open=new Map(),tried=new Set(),marked=new Set();
  const done=new Map(),answered=day=>done.set(day,(done.get(day)??0)+1);
  for(let i=0;i<records.length;){
    const day=records[i].day,today=[];while(i<records.length&&records[i].day===day)today.push(records[i++]);
    const others=[];
    // The reviewed problem itself.
    for(const r of today){
      const review=open.get(r.key);
      if(!review){
        if(r.asked)open.set(r.key,{about:r.about,step:'same',marked_on:day,stuck_on:day,cause:r.failed?'failed':'helped',
          due_from:plusDays(day,settings.same_after),last_id:r.id});
        if(!marked.has(r.key))others.push(r);
        continue;
      }
      review.about=r.about;review.last_id=r.id;answered(day);
      if(r.helped===true)Object.assign(review,{step:'same',stuck_on:day,cause:r.failed?'failed':'helped',due_from:plusDays(day,settings.same_after)});
      else if(r.helped===false&&review.step==='same')Object.assign(review,{step:'similar',alone_on:day,due_from:plusDays(day,settings.similar_after)});
      else if(r.helped===false&&day>=plusDays(review.alone_on,REVIEW.confirm_after))open.delete(r.key);
      else review.due_from=later(review.due_from,plusDays(day,1)); // solved today: not again before tomorrow
    }
    // Another problem the learner marked for the first time today: alone, or (at the last step) with help.
    for(const r of others){
      if(r.helped===null||r.helped&&!r.asked)continue;
      const match=[...open.values()].filter(v=>v.about.key!==r.key&&v.stuck_on<day&&(!r.helped||v.step==='similar'))
        .map(v=>({v,linked:offered.get(r.key)===v.about.key,fit:similarity(v.about,r.about,scale)})).filter(m=>m.linked||m.fit)
        .sort((a,b)=>Number(b.linked)-Number(a.linked)||(a.fit&&b.fit?closer(a.fit,b.fit):0)
          ||a.v.marked_on.localeCompare(b.v.marked_on)||a.v.about.key.localeCompare(b.v.about.key))[0];
      if(match){open.delete(match.v.about.key);answered(day);}
    }
    for(const r of today){tried.add(r.key);if(r.helped!==null)marked.add(r.key);}
  }
  return {reviews:[...open.values()],tried,done};
}

/** Where a similar problem may come from: every site for a coding test (R55), Codeforces and AtCoder for contests. */
function sites({purpose,platform_scope}={}){
  if(platform_scope==='baekjoon')return [['baekjoon']];
  if(purpose==='contest')return [['codeforces','atcoder']];
  if(purpose==='coding_test')return [['baekjoon','codeforces','atcoder']];
  return [['baekjoon'],['codeforces','atcoder']];
}
function* problemsOf(platforms,{catalog,cache,purpose,atcoderMax}){
  if(platforms.includes('baekjoon'))for(const [id,p] of Object.entries(cache?.problems??{})){
    if(purpose==='coding_test'&&!codingTestProblem(p))continue;
    yield {about:describe('baekjoon:'+id,{catalog,cache}),solvers:p.solved_count??0};
  }
  if(purpose==='coding_test')for(const p of platforms.includes('codeforces')?siteProblems(catalog):[])yield {about:describe(p.key,{catalog,cache}),solvers:0};
  else for(const p of catalog.problems.values()){
    if(!platforms.includes(p.platform)||!recommendable(p)||p.platform==='atcoder'&&(p.atc_experimental||atcoderMax!=null&&p.difficulty_value>atcoderMax))continue;
    yield {about:describe(p.key,{catalog,cache}),solvers:0};
  }
}
const shown=a=>({problem_key:a.key,title:a.title,url:a.url,platform:a.platform,concepts:a.concepts,difficulty:a.difficulty});

/** Every open review with what to solve for it. due: it can be done today. today: it is one of the reviews of the day,
 * at most `limit` with the ones already answered today; only those get a similar problem. The most recent day comes first,
 * so a problem marked yesterday is not behind a long list, unless the learner wants the longest wait first. avoid: the new
 * problems the day already shows, which no review may take. */
export function planReviews({date,attempts=[],catalog,cache=null,priorPlans=[],profile=null,atcoderMax=null,limit=Infinity,settings={},avoid=[]}){
  const days={...REVIEW,...settings},scale=scaleOf(profile);
  const {reviews,tried,done}=openReviews({attempts,catalog,cache,priorPlans,settings:days,scale}),taken=new Set([...tried,...avoid]);
  const first=days.order==='waiting'?1:-1;
  const rows=reviews.filter(r=>profile?.platform_scope!=='baekjoon'||r.about.platform==='baekjoon')
    .sort((a,b)=>first*a.due_from.localeCompare(b.due_from)||a.about.key.localeCompare(b.about.key));
  const pools=sites(profile??{}).map(platforms=>({platforms,rows:null}));
  const similarTo=about=>{
    if(!about.concepts.length||about.native==null)return null;
    for(const pool of pools){
      pool.rows??=[...problemsOf(pool.platforms,{catalog,cache,purpose:profile?.purpose??null,atcoderMax})];
      let best=null;
      for(const p of pool.rows){
        if(taken.has(p.about.key)||p.about.key===about.key)continue;
        const fit=similarity(about,p.about,scale);if(!fit)continue;
        const order=best&&(closer(fit,best.fit)||best.solvers-p.solvers||p.about.key.localeCompare(best.about.key));
        if(!best||order<0)best={...p,fit};
      }
      if(best){taken.add(best.about.key);return best.about;}
    }
    return null;
  };
  let room=Math.max(0,limit-(done.get(date)??0));
  return rows.map(r=>{
    const due=r.due_from<=date,today=due&&room-->0,similar=today?similarTo(r.about):null;
    const next=r.step==='similar'&&similar?similar:r.about;
    const reason=r.step==='same'?`${r.stuck_on}에 ${r.cause==='failed'?'혼자 풀지 못했어요':'도움을 받아 풀었어요'}. 이번에는 혼자 풀어 보세요.`
      :next===similar?`‘${r.about.title}’ 문제를 혼자 다시 풀었어요. 비슷한 문제로 한 번 더 확인해요.`:'며칠 뒤에도 혼자 풀 수 있는지 한 번 더 확인해요.';
    return {...shown(next),kind:'review',review_policy:REVIEW_POLICY,review_step:r.step,review_cause:r.cause,review_of:r.about.key,review_of_title:r.about.title,
      marked_on:r.marked_on,stuck_on:r.stuck_on,due_from:r.due_from,due,today,due_date:null,similar:r.step==='same'&&similar?shown(similar):null,
      review_priority:'explicit',selection_source:'manual',last_observation_id:r.last_id,estimated_minutes:REVIEW.minutes,reason};
  });
}
