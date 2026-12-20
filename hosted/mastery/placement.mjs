// Roadmap X5 (docs/direction.md section 6.1, research/placement/README.md): start point for a returning Baekjoon
// learner. Pure: past-solve summary, the optional placement test (grid posterior, as in research/placement/simulate.py),
// and the start level the Baekjoon lane uses before new records exist.

// Constants of the placement model (research/placement/README.md, "Assumptions"):
// - SLOPE 0.6: P(solve) = σ(a·(θ − d)) on the solved.ac level scale. a is not measured on Baekjoon; 0.6 is the owner's
//   own report (easy Bronze ≈ 0.9, S3 ≈ 0.1, about 7 levels apart). Placement records will estimate it.
// - PRIOR_SD 3: the prior width the simulation used for the survey/past-solve start.
// - MIN_ITEMS 5 / MAX_ITEMS 8: with a ≥ 0.6 five problems put 77–96% of simulated learners within ±2 levels; after
//   eight the gain per problem is small.
export const PLACEMENT=Object.freeze({slope:0.6,prior_sd:3,min_items:5,max_items:8});
export const PLACEMENT_ANSWERS=Object.freeze({solved:1,missed:0,too_easy:1,too_hard:0});
const GRID=Array.from({length:411},(_,i)=>-5+i*0.1); // -5 … 36 in steps of 0.1, as in simulate.py
const clampLevel=x=>Math.max(1,Math.min(30,Math.round(x)));

/** solved.ac search code of a level: 1 → b5 … 30 → r1. */
export function levelCode(level){
  if(!Number.isInteger(level)||level<1||level>30)throw new Error('invalid solved.ac level');
  return 'bsgpdr'[Math.floor((level-1)/5)]+(5-(level-1)%5);
}

// Lower observed value at the quantile (no interpolation): the summary is always a level the learner solved, and ties go low.
const quantile=(sorted,q)=>sorted[Math.floor((sorted.length-1)*q)];
/** Summary of past solved.ac levels (unrated 0 left out). The start is the 25th percentile (owner, 2026-12-15:
 *  "skipping starts low"; the median fit the owner's own re-solve attempt, the maximum overstated it). */
export function pastSolveSummary(levels){
  const xs=levels.filter(l=>Number.isInteger(l)&&l>=1&&l<=30).sort((a,b)=>a-b);
  if(!xs.length)return {n:0,p25:null,median:null,p75:null,max:null};
  return {n:xs.length,p25:clampLevel(quantile(xs,0.25)),median:clampLevel(quantile(xs,0.5)),p75:clampLevel(quantile(xs,0.75)),max:xs.at(-1)};
}

/** Grid posterior over the learner's level after the answered items. */
export function placementPosterior(prior_level,items=[],{slope=PLACEMENT.slope,prior_sd=PLACEMENT.prior_sd}={}){
  const logp=GRID.map(g=>-0.5*((g-prior_level)/prior_sd)**2);
  for(const it of items){
    const y=PLACEMENT_ANSWERS[it.answer];if(y===undefined)throw new Error('invalid placement answer');
    GRID.forEach((g,i)=>{const q=1/(1+Math.exp(-slope*(g-it.level)));logp[i]+=Math.log(y?q:1-q);});
  }
  const top=Math.max(...logp),w=logp.map(l=>Math.exp(l-top)),z=w.reduce((a,b)=>a+b,0);
  const mean=GRID.reduce((s,g,i)=>s+g*w[i],0)/z,sd=Math.sqrt(GRID.reduce((s,g,i)=>s+(g-mean)**2*w[i],0)/z);
  return {mean:Math.round(mean*100)/100,sd:Math.round(sd*100)/100,level:clampLevel(mean)};
}

/** State of a placement run: the next level to ask (rounded posterior mean), whether it may or must end. */
export function placementState(placement){
  const items=placement?.items??[],post=placementPosterior(placement.prior_level,items);
  const done=Boolean(placement.finished_at)||items.length>=PLACEMENT.max_items;
  return {answered:items.length,can_finish:items.length>=PLACEMENT.min_items,done,next_level:done?null:post.level,estimate:post,...PLACEMENT};
}

/** Start level from X5 data, or null: a finished placement test first, else the past-solve 25th percentile. */
export function startPointLevel(start){
  const pl=start?.placement;
  if(pl?.finished_at&&(pl.items?.length??0)>=PLACEMENT.min_items){
    const e=placementPosterior(pl.prior_level,pl.items);return {level:e.level,source:'placement',n:pl.items.length,sd:e.sd};
  }
  const ps=start?.past_solves;
  if(Number.isInteger(ps?.p25))return {level:ps.p25,source:'past_solves',n:ps.n,median:ps.median,max:ps.max};
  return null;
}

const isIso=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const isLevel=v=>Number.isInteger(v)&&v>=1&&v<=30;
/** Validates preferences.start_point: {past_solves, placement, placement_skipped_at}; all optional. */
export function normalizeStartPoint(input){
  if(input===null)return null;
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['past_solves','placement','placement_skipped_at'].includes(k)))throw new Error('invalid start point');
  const out={};
  // The learner answered "skip" to the offer at start, so it is not shown again.
  if(input.placement_skipped_at!=null){
    if(!isIso(input.placement_skipped_at))throw new Error('invalid placement skip');
    out.placement_skipped_at=input.placement_skipped_at;
  }
  if(input.past_solves!=null){
    const p=input.past_solves,keys=['handle','n','p25','median','p75','max','fetched_at','truncated_from'];
    if(typeof p!=='object'||Object.keys(p).some(k=>!keys.includes(k))||typeof p.handle!=='string'||!/^[A-Za-z0-9_]{1,40}$/.test(p.handle)||!Number.isInteger(p.n)||p.n<0
      ||['p25','median','p75','max'].some(k=>p[k]!==null&&!isLevel(p[k]))||!isIso(p.fetched_at)
      ||(p.truncated_from!==undefined&&!Number.isInteger(p.truncated_from)))throw new Error('invalid past solves');
    out.past_solves={...p};
  }
  if(input.placement!=null){
    const p=input.placement,keys=['started_at','finished_at','prior_level','prior_source','items','current'];
    if(typeof p!=='object'||Object.keys(p).some(k=>!keys.includes(k))||!isIso(p.started_at)||(p.finished_at!=null&&!isIso(p.finished_at))||!isLevel(p.prior_level)
      ||typeof p.prior_source!=='string'||!/^[a-z_]{1,40}$/.test(p.prior_source)||!Array.isArray(p.items)||p.items.length>PLACEMENT.max_items)throw new Error('invalid placement');
    for(const it of p.items){
      // title (solved.ac's, kept since 2026-12-18 so the day's log can name the problem) is optional for older items
      const keys=Object.keys(it??{}).sort().join('|');
      if(!it||typeof it!=='object'||!['answer|at|level|problem_id','answer|at|level|problem_id|title'].includes(keys)||!/^[0-9]{1,6}$/.test(it.problem_id)
        ||!isLevel(it.level)||!(it.answer in PLACEMENT_ANSWERS)||!isIso(it.at)||(it.title!=null&&(typeof it.title!=='string'||it.title.length>200)))
        throw new Error('invalid placement item');
    }
    // current: the problem shown and not yet answered (solved.ac metadata only: id, level, title).
    const c=p.current??null;
    if(c!==null&&(typeof c!=='object'||Object.keys(c).sort().join('|')!=='level|problem_id|title'||!/^[0-9]{1,6}$/.test(c.problem_id)||!isLevel(c.level)
      ||(c.title!==null&&(typeof c.title!=='string'||c.title.length>200))))throw new Error('invalid placement problem');
    out.placement={...p,finished_at:p.finished_at??null,current:c,items:p.items.map(it=>({...it}))};
  }
  return out;
}
