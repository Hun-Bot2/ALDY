// goal-plan-v1 (product R34). Pure and deterministic: same inputs → same plan.
// Goal problems are analysed first (concept weights, target difficulty), compared with the learner's per-concept
// reach on the R33 common scale (CF rating), and turned into today's picks by the weekly rhythm:
// learn day → frontier concepts (KST outer fringe) slightly above reach (ZPD stretch), review day → a different
// problem of an already solved concept, mock day → a past contest or a target-like set. Plateaued concepts get
// same-level extra practice. Every threshold below is authored, not a validated learning effect.
import curriculum from './interview-curriculum.v1.json' with {type:'json'};
import {toCommonScale,CONVERSION_METHOD} from './correspondence.mjs';
import {trustedConcepts,recommendable} from './related.mjs';
import {codeforcesSolveProbability} from './calibration.mjs';
import {problemConcepts} from './boj-lane.mjs';

export const GOAL_PLAN_VERSION='goal-plan-v1';
export const DEFAULT_RHYTHM=['practice','review','practice','review','practice','virtual','upsolve']; // Mon..Sun
export const PARAMS=Object.freeze({
  stretch:300,          // learn pick: reach + 300 (common scale). research/practice_growth H9: +200–+400 practice is
                        // followed by more next-month growth than 0–+200 (within-user, observational)
  stretch_strong:450,   // strong flow: ≥ +400 bin of H9
  strong_window_days:14,strong_min_solves:3,strong_gap:200, // strong flow = ≥3 solves ≥ level+200 in 14 days (authored)
  band:100,             // ± around the wanted difficulty, widened once to 2×
  learned_n:2,          // solves in a concept before it counts as learned (KST)
  min_weight:0.02,      // target concepts below this share are noise
  plateau_days:21,plateau_min_solves:3,plateau_min_total:4,
  review_min_days:3,review_max_days:30,
  contest_window_days:730,contest_below:300,contest_above:100,
  start_default:800,new_concept_offset:-100,count:3,
});
const DAY=86400000,dayDiff=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/DAY),addDays=(d,n)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10);
const median=a=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:Math.round((s[m-1]+s[m])/2);};
const pct=(a,q)=>{const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(q*(s.length-1)+0.5))];};
const common=(platform,value)=>toCommonScale(platform,value);

export function dayMode(date,rhythm=DEFAULT_RHYTHM){
  const r=rhythm[(new Date(date+'T00:00:00Z').getUTCDay()+6)%7];
  return r==='review'?'review':['virtual','upsolve'].includes(r)?'mock':'learn';
}

// 1. Goal analysis: which concepts at which difficulty the goal asks for.
export function targetProfile(goal,catalog,date,params=PARAMS){
  let items=[],target=null,source;
  if(goal.kind==='contest'){
    target=common(goal.platform,goal.target_rating)?.value;if(target==null)throw new Error('goal target rating needs codeforces or atcoder');
    const all=[...catalog.problems.values()].filter(p=>p.platform===goal.platform&&p.difficulty_value!=null&&trustedConcepts(p).size).map(p=>({p,d:common(p.platform,p.difficulty_value).value}))
      .filter(x=>x.d>=target-params.contest_below&&x.d<=target+params.contest_above);
    const recent=all.filter(x=>x.p.contest_start&&dayDiff(date,x.p.contest_start.slice(0,10))<=params.contest_window_days&&x.p.contest_start.slice(0,10)<=date);
    const use=recent.length>=30?recent:all;source=use===recent?'recent_contests':'all_contests';
    items=use.map(x=>({concepts:[...trustedConcepts(x.p)],d:x.d}));
  }else if(goal.kind==='problem_set'){
    items=(goal.problems??[]).map(q=>({concepts:q.concepts??[],d:common(q.platform,q.difficulty)?.value??null})).filter(x=>x.concepts.length);
    const ds=items.map(x=>x.d).filter(d=>d!=null);target=ds.length?pct(ds,0.75):null;source='problem_set';
  }else throw new Error('unknown goal kind');
  const by=new Map();
  for(const it of items)for(const c of it.concepts){const e=by.get(c)??{n:0,ds:[]};e.n+=1/it.concepts.length;if(it.d!=null)e.ds.push(it.d);by.set(c,e);}
  const total=[...by.values()].reduce((a,e)=>a+e.n,0)||1;
  const concepts=[...by].map(([id,e])=>({id,weight:+(e.n/total).toFixed(4),target_difficulty:e.ds.length?Math.min(target??Infinity,pct(e.ds,0.75)):target}))
    .filter(c=>c.weight>=params.min_weight).sort((a,b)=>b.weight-a.weight||a.id.localeCompare(b.id));
  return {source,problems:items.length,target,concepts};
}

// 2. Learner reach per concept, from solves {key,platform,difficulty,concepts,solved_on,review,ai_help}.
export function learnerState(solves,date,params=PARAMS){
  const rows=solves.filter(s=>s.solved_on&&s.solved_on<=date).map(s=>({...s,d:common(s.platform,s.difficulty)?.value??null})).sort((a,b)=>a.solved_on.localeCompare(b.solved_on)||String(a.key).localeCompare(String(b.key)));
  const level=median(rows.filter(r=>r.d!=null).slice(-20).map(r=>r.d));
  const concepts={};
  for(const r of rows)for(const c of r.concepts??[]){
    const e=concepts[c]??={n:0,ds:[],last_on:null,max:null,max_on:null,recent:0,ai_help:0};
    e.n++;e.last_on=r.solved_on;if(r.ai_help)e.ai_help++;
    if(dayDiff(date,r.solved_on)<=params.plateau_days)e.recent++;
    if(r.d!=null){e.ds.push(r.d);if(e.max==null||r.d>e.max){e.max=r.d;e.max_on=r.solved_on;}}
  }
  for(const e of Object.values(concepts)){
    const s=[...e.ds].sort((a,b)=>b-a);e.reach=s.length>1?s[1]:s[0]??null;
    e.plateau=e.n>=params.plateau_min_total&&e.recent>=params.plateau_min_solves&&e.max_on!=null&&dayDiff(date,e.max_on)>params.plateau_days;
    delete e.ds;
  }
  return {level,solved:new Set(rows.map(r=>r.key)),rows,concepts};
}

// 3. Concept status (KST frontier) and priority.
export function conceptPlan(profile,state,start,prerequisites=curriculum.prerequisites,params=PARAMS){
  const learned=c=>(state.concepts[c]?.n??0)>=params.learned_n;
  const out=new Map();
  for(const t of profile.concepts){
    const s=state.concepts[t.id],reach=s?.reach??null,base=reach??start;
    const gap=Math.max(0,(t.target_difficulty??base)-base);
    const missing=(prerequisites[t.id]??[]).filter(p=>!learned(p));
    const status=learned(t.id)?(reach!=null&&t.target_difficulty!=null&&reach>=t.target_difficulty?'reached':s.plateau?'plateau':'learning'):missing.length?'locked':'frontier';
    out.set(t.id,{id:t.id,role:'target',weight:t.weight,target_difficulty:t.target_difficulty,reach,solves:s?.n??0,status,missing,priority:t.weight*(1+gap/100)});
  }
  // A locked target concept lends half its priority to each unmet prerequisite (walks up the chain).
  const lend=(id,amount,depth)=>{for(const p of prerequisites[id]??[]){if(learned(p)||depth>5)continue;
    const e=out.get(p)??{id:p,role:'prerequisite',weight:0,target_difficulty:null,reach:state.concepts[p]?.reach??null,solves:state.concepts[p]?.n??0,status:null,missing:(prerequisites[p]??[]).filter(q=>!learned(q)),priority:0};
    e.priority+=amount/2;e.status=e.missing.length?'locked':'frontier';out.set(p,e);lend(p,amount/2,depth+1);}};
  // Each lends its own share only: what it borrowed has already gone up the chain, and counting it again would make the
  // result depend on the order of the concepts.
  for(const [id,own] of [...out.values()].filter(e=>e.status==='locked').map(e=>[e.id,e.priority]))lend(id,own,0);
  return [...out.values()].map(e=>({...e,priority:+e.priority.toFixed(4)})).sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id));
}

// limit: how many weekly points to list. A plan that looks up a later week (engine-1) asks for all of them.
export function milestones(start,target,date,targetDate,limit=26){
  if(!targetDate||target==null||start==null||targetDate<=date)return {weeks:null,weekly_step:null,items:[]};
  const weeks=Math.max(1,Math.ceil(dayDiff(targetDate,date)/7)),step=(target-start)/weeks;
  return {weeks,weekly_step:Math.round(step),items:Array.from({length:Math.min(weeks,limit)},(_,i)=>({week:i+1,by:addDays(date,7*(i+1)),level:Math.round(start+step*(i+1))}))};
}

const candidatesFor=(catalog,platforms,concept,want,band,taken,score=()=>0)=>{
  const pick=width=>{let best=null;
    for(const p of catalog.problems.values()){
      if(!platforms.includes(p.platform)||!recommendable(p)||taken.has(p.key)||p.difficulty_value==null)continue;
      const cs=trustedConcepts(p);if(concept&&!cs.has(concept))continue;
      const d=common(p.platform,p.difficulty_value).value;if(Math.abs(d-want)>width)continue;
      const s=-Math.abs(d-want)/100-0.1*(cs.size-1)+score(p,cs,d);
      if(!best||s>best.s||s===best.s&&p.key<best.p.key)best={p,d,s};}
    return best;};
  return pick(band)??pick(band*2);
};
const view=(hit,kind,concept,reason,level,extra={})=>{const c=common(hit.p.platform,hit.p.difficulty_value);return {problem_key:hit.p.key,title:hit.p.title,url:hit.p.url,platform:hit.p.platform,
  kind,concept,native_difficulty:hit.p.difficulty_value,common_difficulty:{value:c.value,scale:'codeforces_rating',method:c.method},
  p_solve:level==null?null:+codeforcesSolveProbability(level,c.value).toFixed(2),reason,...extra};};

// 4. Today's picks.
export function planGoal({date,goal,solves=[],catalog,rhythm=DEFAULT_RHYTHM,prerequisites=curriculum.prerequisites,params=PARAMS}){
  const profile=targetProfile(goal,catalog,date,params),state=learnerState(solves,date,params);
  const cur=goal.current_rating!=null&&goal.kind==='contest'?common(goal.platform,goal.current_rating)?.value:null;
  const start=cur??state.level??params.start_default;
  const plan=conceptPlan(profile,state,start,prerequisites,params),pace=milestones(start,profile.target,date,goal.target_date);
  // Strong flow is judged against the level before the window, so the recent hard solves do not raise their own bar.
  const recent=r=>dayDiff(date,r.solved_on)<=params.strong_window_days;
  const before=median(state.rows.filter(r=>r.d!=null&&!recent(r)).slice(-20).map(r=>r.d))??start;
  const hardRecent=state.rows.filter(r=>r.d!=null&&recent(r)&&r.d>=before+params.strong_gap).length;
  const flow=hardRecent>=params.strong_min_solves?'strong':'normal',stretch=flow==='strong'?params.stretch_strong:params.stretch;
  const platforms=goal.kind==='contest'?[goal.platform]:(goal.platforms??['codeforces','atcoder']);
  const mode=dayMode(date,rhythm),taken=new Set(state.solved),picks=[],count=params.count;
  const add=x=>{if(x&&picks.length<count){taken.add(x.problem_key);picks.push(x);return true;}return false;};
  const learnPicks=()=>{
    const order=plan.filter(c=>c.status!=='locked'&&c.status!=='reached');
    for(let round=0;picks.length<count&&round<count;round++)for(const c of order){if(picks.length>=count)break;
      const reach=c.reach??start;let want,kind,reason;
      if(c.status==='plateau'){want=reach;kind='extra';reason=`${c.id}: 최고 난이도 ${c.reach}가 ${params.plateau_days}일째 같아요. 같은 수준 문제로 추가 학습해요.`;}
      else if(c.status==='frontier'){want=Math.min(c.target_difficulty??Infinity,start+params.new_concept_offset);kind='learn_new';const why=(prerequisites[c.id]??[]).length?`선수 개념(${prerequisites[c.id].join(', ')})을 마쳐서 지금 배울 수 있는 개념이에요.`:'바로 시작할 수 있는 개념이에요.';reason=`${c.id}: ${why} ${c.role==='prerequisite'?'목표 개념의 선수 개념이에요.':`목표 비중 ${Math.round(c.weight*100)}%.`}`;}
      else{want=Math.min(c.target_difficulty??Infinity,reach+stretch);kind='stretch';reason=`${c.id}: 지금 도달 ${reach} → 목표 ${c.target_difficulty}. ${flow==='strong'?`최근 ${params.strong_window_days}일 어려운 문제 ${hardRecent}개를 해결해서 +${stretch}`:`+${stretch}`} 위(${want}) 문제예요. 시간 제한 없이 풀어 보세요.`;}
      const hit=candidatesFor(catalog,platforms,c.id,want,params.band,taken,p=>p.contest_start&&dayDiff(date,p.contest_start.slice(0,10))<=params.contest_window_days?0.3:0);
      if(hit)add(view(hit,kind,c.id,reason,start,{wanted_difficulty:want}));}
  };
  if(mode==='review'){
    const due=state.rows.filter(r=>r.review===true||(dayDiff(date,r.solved_on)>=params.review_min_days&&dayDiff(date,r.solved_on)<=params.review_max_days))
      .sort((a,b)=>Number(b.review===true)-Number(a.review===true)||a.solved_on.localeCompare(b.solved_on)||String(a.key).localeCompare(String(b.key)));
    const usedSrc=new Set();
    for(const src of due){if(picks.length>=count)break;if(!src.concepts?.length||usedSrc.has(src.concepts.join('|')))continue;
      const sc=new Set(src.concepts),want=src.d??start;
      const hit=candidatesFor(catalog,platforms,null,want,params.band,taken,(p,cs)=>{const shared=[...cs].filter(c=>sc.has(c)).length;return shared?2*shared/new Set([...cs,...sc]).size:-Infinity;});
      if(hit&&hit.s>-Infinity){usedSrc.add(src.concepts.join('|'));
        add(view(hit,'review',src.concepts[0],`${src.key}(${src.solved_on})를 풀었으니 같은 개념의 다른 문제로 복습해요.${src.review===true?' 도움을 받아 푼 문제예요.':''}`,start,{review_of:src.key}));}}
    learnPicks();
  }else if(mode==='mock'&&goal.kind==='contest'){
    const lo=start-200,hi=(profile.target??start)+200,byContest=new Map();
    for(const p of catalog.problems.values()){if(p.platform!==goal.platform||!p.contest_id||!p.contest_start||p.contest_start.slice(0,10)>date||p.difficulty_value==null)continue;
      const e=byContest.get(p.contest_id)??{id:p.contest_id,start:p.contest_start,inBand:0,solved:0};const d=common(p.platform,p.difficulty_value).value;
      if(d>=lo&&d<=hi)e.inBand++;if(state.solved.has(p.key))e.solved++;byContest.set(p.contest_id,e);}
    const open=[...byContest.values()].filter(e=>e.solved===0&&e.inBand>=2),recent=open.filter(e=>dayDiff(date,e.start.slice(0,10))<=params.contest_window_days);
    const best=(recent.length?recent:open).sort((a,b)=>b.inBand-a.inBand||b.start.localeCompare(a.start)||a.id.localeCompare(b.id))[0];
    const url=id=>goal.platform==='codeforces'?`https://codeforces.com/contest/${id}`:`https://atcoder.jp/contests/${id}`;
    if(best)picks.push({kind:'mock_contest',contest_id:best.id,url:url(best.id),contest_start:best.start,reason:`목표 구간(${lo}–${hi}) 문제가 ${best.inBand}개 있는 지난 대회예요. 실제 시간 제한으로 풀어 보세요.`});
    else learnPicks();
  }else learnPicks();
  return {version:GOAL_PLAN_VERSION,date,mode,goal:{...goal},scale:{name:'codeforces_rating',conversion:CONVERSION_METHOD},
    target:profile,learner:{level:start,level_source:cur!=null?'goal_current_rating':state.level!=null?'recent_solves_median':'default',solves:state.rows.length},
    concepts:plan,pace:{...pace,stretch,flow,hard_recent_solves:hardRecent},picks,params:{...params}};
}

// Ledger observations (deriveStudyObservations) → solves. BOJ levels and, when the row has no tags, concepts come
// from the local solved.ac cache (R31); the Markdown row itself never carries a converted value. A synced solve has no log
// date, so the day the judge accepted it is used: unmarked solves still count as solved and as concept records (R36).
export function solvesFromObservations(observations,bojCache={problems:{}}){
  return observations.map(o=>{
    const boj=o.platform==='baekjoon'?bojCache.problems?.[o.problem_key.split(':')[1]]:null;
    const difficulty=o.platform==='baekjoon'?(boj?.level??null):['cf_rating','atc_irt'].includes(o.difficulty_kind)?o.difficulty:null;
    const concepts=o.concepts?.length?o.concepts:boj?problemConcepts(boj):[];
    return {key:o.problem_key,platform:o.platform,difficulty,concepts,solved_on:o.completed_on??o.date??o.accepted_on??null,review:o.review_needed??null,ai_help:o.ai_help??null};
  }).filter(s=>s.solved_on);
}

const MODE_LABEL={learn:'학습일',review:'복습일',mock:'모의 대회일'},KIND_LABEL={learn_new:'새 개념',stretch:'한 단계 위',extra:'추가 학습',review:'복습',mock_contest:'모의 대회'};
export function formatGoalPlan(r){
  const goal=r.goal.kind==='contest'?`${r.goal.platform} ${r.goal.target_rating}`:`문제 묶음 ${r.goal.name??''}`.trim();
  const lines=[`${r.date} ${MODE_LABEL[r.mode]} · 목표 ${goal} (공통 척도 CF ${r.target.target}) · 현재 ${r.learner.level} (${r.learner.level_source})`];
  if(r.pace.weeks)lines.push(`중간 목표: ${r.pace.weeks}주, 주당 +${r.pace.weekly_step} · 이번 주 ${r.pace.items[0].level} (${r.pace.items[0].by}까지)`);
  lines.push(`우선 개념: ${r.concepts.slice(0,5).map(c=>`${c.id}(${c.status}, ${c.role==='prerequisite'?'선수 개념':`비중 ${Math.round(c.weight*100)}%`})`).join(', ')}`);
  for(const p of r.picks)lines.push(p.kind==='mock_contest'?`- [${KIND_LABEL[p.kind]}] ${p.contest_id} ${p.url} — ${p.reason}`
    :`- [${KIND_LABEL[p.kind]}] ${p.title} (${p.platform} ${p.native_difficulty}, CF 환산 ${p.common_difficulty.value}, 예상 해결 확률 ${Math.round(p.p_solve*100)}%) ${p.url} — ${p.reason}`);
  return lines.join('\n');
}
