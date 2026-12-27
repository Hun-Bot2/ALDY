// draw-ticket-v3: tickets for 알디's draws. One ticket for each problem solved that was above the learner's own level
// at the time, on Baekjoon, Codeforces or AtCoder (owner, 2026-12-18). Pure and deterministic: the same records always
// give the same tickets, so nothing is stored but the draws spent.
//
// "The learner's own level" is the engine's own estimate from the solves recorded BEFORE this one (a later rise takes
// nothing away), so no new constant is introduced here:
// - Baekjoon: the level of the lane that made the plans (solved.ac scale): boj-lane-v3 up to the first day a boj-lane-v4
//   plan was saved, boj-lane-v4 from the next day, and the lower of the two on that day, so an update takes back no ticket.
//   Above = the problem's level is higher. That level also reads what the learner could not solve, problems passed over as
//   too hard included (R54): they lower it for the days after, so more solves are above it and no ticket is taken back.
// - Codeforces / AtCoder: the practice ability of calibration.mjs (platformAbilities, the same prior and update the
//   engine uses). Above = the problem's rating is higher than the ability mean, i.e. the model gave it less than an even
//   chance (p < 0.5) at that moment.
// - LeetCode has no rating scale to compare with (Easy/Medium/Hard only), so it gives no tickets.
// AI or search help is not taken into account: whether to open looks that way is left to the learner's conscience.
// Limitation: on Codeforces and AtCoder only solves are read here, so that ability only rises.
import {bojLevel,levelName} from './boj-lane.mjs';
import {levelReader} from './boj-lane-v4.mjs';
import {platformAbilities} from './baseline-b.mjs';
import {seoulDate} from '../core/seoul-date.mjs';

export const DRAW_POLICY='draw-ticket-v3';
const RATED=new Set(['codeforces','atcoder']);
const bojId=o=>String(o.problem_key).split(':')[1];
const dayOf=o=>o.completed_on??o.date??null;

/** Whether one solve was above the learner's level, on the platform's own scale. */
export function aboveLevel({difficulty,learner}){
  if(!Number.isFinite(difficulty)||!Number.isFinite(learner))return {above:false,problem:difficulty??null,learner:learner??null};
  return {above:difficulty>learner,problem:difficulty,learner};
}

/**
 * observations: deriveStudyObservations() output (one per problem). cache: solved.ac problem cache (levels).
 * catalog: the problem catalog (Codeforces/AtCoder ratings). ratings, selfRatings, crossPriors: the engine's ability priors.
 * records: bojRecords() of boj-plan.mjs. markedFrom: the first day whose plan read the level from them, or null. today: 'YYYY-MM-DD' (Seoul).
 */
export function drawTickets({observations=[],records=[],markedFrom=null,cache={},profile=null,startPoint=null,catalog=null,ratings=[],selfRatings={},crossPriors={},today=null}){
  const solves=observations.filter(o=>dayOf(o)&&(o.platform==='baekjoon'||RATED.has(o.platform)))
    .sort((a,b)=>dayOf(a).localeCompare(dayOf(b))||String(a.recorded_at??a.occurred_at).localeCompare(String(b.recorded_at??b.occurred_at)));
  const bojEarlier=[],ratedEarlier=[],scored=[];let tickets=0,todayTickets=0;
  const bojSolves=solves.filter(o=>o.platform==='baekjoon').map(o=>({id:bojId(o),date:dayOf(o)}));
  const marked=markedFrom?levelReader({records,solves:bojSolves,cache,profile,startPoint}):null;
  const older=on=>bojLevel({solves:bojEarlier,cache,profile,startPoint,on}).level;
  const levelOn=day=>!marked||day<markedFrom?older(day):day>markedFrom?marked(day).level:Math.min(older(day),marked(day).level);
  // A rating counts from the day after it was fetched, so fetching one takes back no ticket given before it.
  const known=ratings.map(r=>({r,on:seoulDate(new Date(r.recorded_at??r.occurred_at))}));
  const abilityOf=(platform,day)=>platformAbilities(ratedEarlier,catalog,day?known.filter(k=>k.on<day).map(k=>k.r):ratings,selfRatings,crossPriors)[platform];
  for(const s of solves){
    let r=null,name=null;
    if(s.platform==='baekjoon'){
      const level=cache[bojId(s)]?.level,learner=levelOn(dayOf(s));
      if(Number.isInteger(level)&&level>0){r=aboveLevel({difficulty:level,learner});name=levelName(level);}
      bojEarlier.push({id:bojId(s),date:dayOf(s)});
    }else if(catalog&&Number.isFinite(s.rating)){
      const mean=abilityOf(s.platform,dayOf(s))?.mean;
      r=aboveLevel({difficulty:s.rating,learner:Number.isFinite(mean)?Math.round(mean):null});name=String(s.rating);
      ratedEarlier.push({...s,kind:'ability',y:1,occurred_at:`${dayOf(s)}T00:00:00+09:00`});
    }
    if(!r?.above)continue;
    tickets++;if(dayOf(s)===today)todayTickets++;
    scored.push({problem_key:s.problem_key,title:s.title,platform:s.platform,day:dayOf(s),difficulty:r.problem,difficulty_name:name,learner:r.learner});
  }
  const level=today?levelOn(today):marked?marked().level:older(null),rated={}; // no day given: from all records
  if(catalog)for(const p of RATED){const a=abilityOf(p,today);if(a)rated[p]={rating:Math.round(a.mean),status:a.status,n:a.n};}
  // the levels a problem must beat right now, per platform, for the screen
  return {policy:DRAW_POLICY,tickets,today_tickets:todayTickets,levels:{baekjoon:{level,name:levelName(level)},...rated},recent:scored.slice(-5).reverse()};
}
