// Were the recommended problems similar? Criterion A (owner, 2026-12-12): the engine never sees the solved problem's
// official tags. The source problem keeps its title neighbours and difficulty, but its concepts are replaced by what the
// learner would tick: the ★ suggestions concept-suggest makes from the learner's own memo and code. The recommended
// problems are then scored against the source's official-tag core concepts (non-generic).
// Candidates are limited to Codeforces so both sides of the comparison use official tags.
// Two engine paths are scored:
// - engine1: what the app recommends (aldy-engine-1). The solve enters as the app writes it, a Markdown row whose tags are
//   the confirmed suggestions, and the plan's top three practice candidates are scored. engine-1 is not built to return
//   look-alikes: it also weighs new concepts, difficulty fit and information, so its overlap is expected to be lower.
// - related (CLI `related`, legacy journal): the similar-problem search, with and without title channels.
// Usage: node eval_similar.mjs <repo root> <catalog.sqlite3> <items.json from eval_shipped_gold.py> <out.json>
import {readFileSync,writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

const [root,catalogPath,itemsPath,out]=process.argv.slice(2);
const {attachCatalog,loadCatalog}=await import(root+'/hosted/mastery/catalog.mjs');
const {relatedCandidates,trustedConcepts,recommendable}=await import(root+'/hosted/mastery/related.mjs');
const {fitAll}=await import(root+'/hosted/mastery/calibration.mjs');
const {suggestConcepts,GENERIC_CONCEPTS,CONCEPT_SUGGEST_VERSION}=await import(root+'/hosted/mastery/concept-suggest.mjs');
const {planEngine1}=await import(root+'/hosted/mastery/engine-1.mjs');
const {defaultConfig}=await import(root+'/hosted/mastery/engine-config.mjs');
const {parseDailyLog}=await import(root+'/hosted/mastery/daily-log.mjs');
const {ratingPriorFromLevel}=await import(root+'/hosted/mastery/correspondence.mjs');
const TIERS=['bronze','silver','gold','platinum','diamond','ruby'];
const tierOf=level=>level>=1&&level<=30?TIERS[Math.floor((level-1)/5)]+(5-((level-1)%5)):null;
const ENGINE1_CONFIG={...defaultConfig,transfer_platforms:['codeforces']};
const URL_OF=key=>key.startsWith('codeforces:')?`https://codeforces.com/problemset/problem/${key.slice(11).match(/^\d+/)[0]}/${key.slice(11).replace(/^\d+/,'')}`
  :`https://www.acmicpc.net/problem/${key.slice(9)}`;
// The app's own path: Markdown row → parsed metadata → attempt → planEngine1 (official tags of the solve hidden).
function engine1Top(it,source,concepts,hidden){
  const tags=concepts.length?` tags: ${concepts.join(', ')}; tag_source: suggestion_confirmed;`:'';
  const md=`# 2026-12-09\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n| ${URL_OF(source.key)} | 1 | 30m | 0 |${tags} solved_at: 2026-12-09; date_source: app |\n`;
  const parsed=parseDailyLog((source.platform==='codeforces'?'codeforces':'baekjoon')+'/26-12-09.md',md,hidden,{solvedOnly:true});
  const attempts=parsed.rows.map(r=>({id:'a-'+r.metadata.problem_key,problem_key:r.metadata.problem_key,outcome:'reported_completion',
    occurred_at:'2026-12-09T00:00:00Z',self_minutes:r.metadata.self_minutes,study:r.metadata.study}));
  const tier=source.platform==='baekjoon'?tierOf(it.level):null;
  const preferences=tier?{learner_profile:{purpose:'contest',solvedac_tier:tier}}:{};
  const plan=planEngine1({date:'2026-12-09',ledger:{attempts,rating_observations:[]},catalog:hidden,preferences,config:ENGINE1_CONFIG,includeCandidates:true});
  return (plan.recommendation_candidates??[]).slice(0,K).map(r=>r.problem_key);
}

const sqlite=new DatabaseSync(':memory:');
attachCatalog(sqlite,catalogPath);
const catalog=loadCatalog(sqlite);
const items=JSON.parse(readFileSync(itemsPath,'utf8')).filter(i=>i.core.length);
const K=3,PLATFORMS=['codeforces'];
const core=set=>new Set([...set].filter(c=>!GENERIC_CONCEPTS.has(c)));
const baseAbilities=fitAll([],catalog,[]);
let seed=11;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;

// One learner per post: ability centred on the solved problem (they just solved it), as wide as a new learner's.
function abilitiesFor(rating){
  if(!Number.isFinite(rating))return baseAbilities;
  return {...baseAbilities,codeforces:{...baseAbilities.codeforces,mean:rating,sd:200}};
}
// A view of the catalog where the source problem carries only the learner's concepts (official tags hidden).
function hiddenCatalog(source,concepts){
  const problems=new Map(catalog.problems);
  problems.set(source.key,{...source,tags:[],concepts:concepts.map(id=>({id,status:'approved',via:'user:confirmed-suggestion'}))});
  return {...catalog,problems};
}
const bandPool=new Map();
function randomBand(rating,exclude){
  const lo=Math.round((rating-200)/100),hi=Math.round((rating+200)/100),key=lo+':'+hi;
  if(!bandPool.has(key))bandPool.set(key,[...catalog.problems.values()].filter(p=>p.platform==='codeforces'&&recommendable(p)
    &&p.difficulty_value>=rating-200&&p.difficulty_value<=rating+200&&trustedConcepts(p).size));
  const pool=bandPool.get(key).filter(p=>p.key!==exclude),pick=[];
  while(pick.length<K&&pick.length<pool.length){const p=pool[Math.floor(rnd()*pool.length)];if(!pick.includes(p))pick.push(p);}
  return pick.map(p=>p.key);
}
function score(keys,gold){
  const g=new Set(gold);
  const rows=keys.map(k=>{const c=core(trustedConcepts(catalog.problems.get(k)));const shared=[...c].filter(x=>g.has(x)).length;
    const union=new Set([...c,...g]).size;return {hit:shared>0,jaccard:union?shared/union:0};});
  return {n:keys.length,precision:rows.length?rows.filter(r=>r.hit).length/rows.length:0,any:rows.some(r=>r.hit),
    jaccard:rows.length?rows.reduce((s,r)=>s+r.jaccard,0)/rows.length:0};
}
const METHODS=['engine1','engine','engine_concept','engine_title','random_band','oracle_official_tags'];
const results=[];
for(const it of items){
  const memoStars=suggestConcepts({memo:it.memo,code:it.code,platform:it.platform,level:it.level}).suggestions.filter(s=>s.source!=='frequency').map(s=>s.concept);
  let source=catalog.problems.get(it.label),synthetic=false;
  if(!source){ // a Baekjoon solve: not in the catalog, so it has no title neighbours; only the learner's concepts link it.
    if(it.platform!=='baekjoon')continue;
    synthetic=true;source={key:it.label,platform:'baekjoon',title:'',url:'',difficulty_kind:'none',difficulty_value:null,access:'free',
      eligible:false,status:'active',reliability:'unknown',tags:[],concepts:[]};
  }
  // Baekjoon: the app's own solved.ac level → Codeforces correspondence (correspondence.mjs) centres the learner and the
  // random band, as the onboarding survey does.
  const rating=source.platform==='codeforces'?source.difficulty_value
    :ratingPriorFromLevel('codeforces',it.level)?.mean??baseAbilities.codeforces.mean;
  const abilities=abilitiesFor(rating);
  const hidden=hiddenCatalog(source,memoStars);
  const run=(cat,channel)=>relatedCandidates({sourceKey:source.key,catalog:cat,abilities,channel,platforms:PLATFORMS,limit:K}).candidates.map(c=>c.problem_key);
  const lists={
    engine1:engine1Top(it,source,memoStars,hiddenCatalog(source,[])),
    engine:run(hidden,null),
    engine_concept:run(hidden,'concept'),
    engine_title:synthetic?[]:run(hidden,'title_v2'),
    random_band:randomBand(rating,source.key),
    oracle_official_tags:synthetic?run(hiddenCatalog(source,it.core),null):run(catalog,null),
  };
  results.push({author:it.author,platform:it.platform,source:source.key,synthetic,memo_concepts:memoStars,gold:it.core,
    ...Object.fromEntries(METHODS.map(m=>[m,{keys:lists[m],...score(lists[m],it.core)}]))});
}
function summary(rows){
  const o={n:rows.length};
  for(const m of METHODS){const xs=rows.map(r=>r[m]),with3=xs.filter(x=>x.n);
    o[m]={returned:with3.length/Math.max(1,rows.length),precision_at_3:with3.length?with3.reduce((s,x)=>s+x.precision,0)/with3.length:null,
      any_at_3:with3.length?with3.filter(x=>x.any).length/with3.length:null,jaccard:with3.length?with3.reduce((s,x)=>s+x.jaccard,0)/with3.length:null};}
  return o;
}
// Paired bootstrap over authors: engine minus random_band precision@3 (posts where both returned candidates).
function diffCI(rows,a,b){
  const pairs=rows.filter(r=>r[a].n&&r[b].n),by=Object.groupBy(pairs,r=>r.author),authors=Object.keys(by),d=[];
  for(let i=0;i<2000;i++){let s=0,n=0;for(let k=0;k<authors.length;k++)for(const r of by[authors[Math.floor(rnd()*authors.length)]]){s+=r[a].precision-r[b].precision;n++;}d.push(s/n);}
  d.sort((x,y)=>x-y);const mean=pairs.reduce((s,r)=>s+r[a].precision-r[b].precision,0)/Math.max(1,pairs.length);
  return {n:pairs.length,mean,ci:[d[50],d[1949]]};
}
const shipped=results.filter(r=>!r.synthetic),boj=results.filter(r=>r.synthetic);
const res={suggester:CONCEPT_SUGGEST_VERSION,catalog:catalog.version,k:K,candidates:PLATFORMS,
  codeforces_sources:summary(shipped),baekjoon_sources_hypothetical:summary(boj),
  engine1_vs_random:diffCI(shipped,'engine1','random_band'),boj_engine1_vs_random:diffCI(boj,'engine1','random_band'),
  engine_vs_random:diffCI(shipped,'engine','random_band'),engine_vs_title:diffCI(shipped,'engine','engine_title'),
  boj_engine_vs_random:diffCI(boj,'engine','random_band'),
  memo_concepts_empty:results.filter(r=>!r.memo_concepts.length).length};
writeFileSync(out,JSON.stringify({...res,rows:results},null,1));
console.log(JSON.stringify(res,(k,v)=>typeof v==='number'?Math.round(v*1000)/1000:v,1));
