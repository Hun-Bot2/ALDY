// Do the recommendation reasons match the score? For each learner (one author's solves from the evaluation set, ticked
// concepts = the ★ suggestions, review flag and time as written in the daily log) the plan is built with the shipped
// engine-1 and three things are checked on the top recommendation:
// 1. The reason text: "풀이 기록의 개념과 연결" iff the continuity component K > 0, and the claim that review, past
//    successes and recorded time shaped the order only when the learner's records carry them.
// 2. The capture screen's summary names the two largest weighted components. Are they also what sets the pick apart
//    from the other candidates (largest weighted-component margin over the mean of the other 15 kept candidates)?
// 3. The weighted components sum to benefit_proxy (the UI refuses to show a score otherwise).
// Usage: node eval_reasons.mjs <repo root> <catalog.sqlite3> <out.json> <items.json...>
import {readFileSync,writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const [root,catalogPath,out,...itemFiles]=process.argv.slice(2);
const {attachCatalog,loadCatalog}=await import(root+'/hosted/mastery/catalog.mjs');
const {suggestConcepts}=await import(root+'/hosted/mastery/concept-suggest.mjs');
const {planEngine1}=await import(root+'/hosted/mastery/engine-1.mjs');
const {defaultConfig}=await import(root+'/hosted/mastery/engine-config.mjs');
const {parseDailyLog}=await import(root+'/hosted/mastery/daily-log.mjs');
const sqlite=new DatabaseSync(':memory:');attachCatalog(sqlite,catalogPath);const catalog=loadCatalog(sqlite);
const items=itemFiles.flatMap(f=>JSON.parse(readFileSync(f,'utf8'))).filter(i=>i.platform==='codeforces');
const byAuthor=Object.groupBy(items,i=>i.author);
let seed=5;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
const URL_OF=key=>`https://codeforces.com/problemset/problem/${key.slice(11).match(/^\d+/)[0]}/${key.slice(11).replace(/^\d+/,'')}`;
const KEYS={D:'challenge_fit',I:'information',C:'coverage',F:'follow_up',K:'continuity'};
const rows=[];
for(const [author,list] of Object.entries(byAuthor)){
  for(const timed of [true,false])for(const reviewed of [true,false]){
    const lines=list.map(it=>{const stars=suggestConcepts({memo:it.memo,code:it.code,platform:it.platform}).suggestions.filter(s=>s.source!=='frequency').map(s=>s.concept);
      const tags=stars.length?` tags: ${stars.join(', ')}; tag_source: suggestion_confirmed;`:'';
      return `| ${URL_OF(it.label)} | 1 | ${timed?20+Math.floor(rnd()*40)+'m':''} | ${reviewed&&rnd()<0.4?1:0} |${tags} solved_at: 2026-12-09; date_source: app |`;});
    const md=`# 2026-12-09\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n${lines.join('\n')}\n`;
    const parsed=parseDailyLog('codeforces/26-12-09.md',md,catalog,{solvedOnly:true});
    const attempts=parsed.rows.map((r,i)=>({id:'a'+i,problem_key:r.metadata.problem_key,outcome:'reported_completion',
      occurred_at:'2026-12-09T00:00:00Z',self_minutes:r.metadata.self_minutes,study:r.metadata.study}));
    const plan=planEngine1({date:'2026-12-10',ledger:{attempts,rating_observations:[]},catalog,config:{...defaultConfig,transfer_platforms:['codeforces']},includeCandidates:true});
    const cands=plan.recommendation_candidates??[];if(!cands.length)continue;
    const top=cands[0],w=top.weights,contrib=c=>Object.fromEntries(Object.entries(KEYS).map(([k,n])=>[k,c.components[k]*w[n]]));
    const t=contrib(top),others=cands.slice(1,16).map(contrib);
    // What the screen names: reason_factors when the engine gives them, else the two largest weighted components.
    const shown=Array.isArray(top.reason_factors)?top.reason_factors:Object.entries(t).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,2).map(([k])=>k);
    const margin=Object.fromEntries(Object.keys(KEYS).map(k=>[k,t[k]-others.reduce((s,o)=>s+o[k],0)/Math.max(1,others.length)]));
    // An exact tie with the candidates below (no factor leads) has no decisive factor; the screen should then say so.
    const lead=Object.entries(margin).sort((a,b)=>b[1]-a[1])[0],decisive=lead[1]>1e-9?lead[0]:'tie';
    const sum=Object.values(t).reduce((a,b)=>a+b,0);
    const concepts=top.concepts,m=plan.concepts;
    const anyReview=concepts.some(c=>(m[c]?.review_records??0)>0),anyTime=concepts.some(c=>(m[c]?.timed_records??0)>0),anyHistory=concepts.some(c=>m[c]);
    const named=m[top.concept];
    // A claim is false when the text says the records shaped the order but the named concept has no such record.
    const claimsTime=/기록 시간/.test(top.reason),claimsReview=/복습/.test(top.reason);
    rows.push({author,timed,reviewed,problem:top.problem_key,reason:top.reason,K:top.components.K,
      link_claim_ok:top.reason.includes('풀이 기록의 개념과 연결')===(top.components.K>0),
      history_claim_ok:(!claimsTime||(named?.timed_records??0)>0)&&(!claimsReview||(named?.review_need??0)>0),
      history_parts:{review:anyReview,time:anyTime,successes:anyHistory},
      shown,decisive,decisive_shown:decisive==='tie'?shown.length===0&&/점수가 같아/.test(top.reason??''):shown.includes(decisive),sum_ok:Math.abs(sum-top.benefit_proxy)<1e-9});
  }
}
const n=rows.length,rate=f=>+(rows.filter(f).length/n).toFixed(3);
const res={n,link_claim_ok:rate(r=>r.link_claim_ok),history_claims_true:rate(r=>r.history_claim_ok),
  history_parts_true:{review:rate(r=>r.history_parts.review),time:rate(r=>r.history_parts.time),successes:rate(r=>r.history_parts.successes)},
  summary_names_decisive:rate(r=>r.decisive_shown),sum_ok:rate(r=>r.sum_ok),
  decisive_counts:Object.fromEntries([...Object.keys(KEYS),'tie'].map(k=>[k,rows.filter(r=>r.decisive===k).length])),
  shown_counts:Object.fromEntries(Object.keys(KEYS).map(k=>[k,rows.filter(r=>r.shown.includes(k)).length])),rows};
writeFileSync(out,JSON.stringify(res,null,1));
const {rows:_,...summary}=res;console.log(JSON.stringify(summary,null,1));
