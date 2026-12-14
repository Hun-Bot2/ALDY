/** Bounded, read-only catalog projection. Statements, tests, vectors and learner rows are never returned. */
const PLATFORMS=new Set(['leetcode','codeforces','atcoder']);
const integer=(value,fallback,max)=>{const n=value===null?fallback:Number(value);if(!Number.isInteger(n)||n<0||n>max)throw Error('invalid catalog pagination');return n;};
const normalized=value=>String(value??'').normalize('NFC').toLowerCase();
export function searchProblems(catalog,params=new URLSearchParams()){
 const query=params.get('query')??'',platform=params.get('platform')??'',difficulty=params.get('difficulty')??'',tag=params.get('tag')??'';
 const facets=params.get('facets')??'';
 if(query.length>200||tag.length>200||facets&&!['0','1'].includes(facets)||platform&&!PLATFORMS.has(platform)||difficulty&&!['1','2','3'].includes(difficulty))throw Error('invalid catalog filters');
 const offset=integer(params.get('offset'),0,1_000_000),limit=integer(params.get('limit'),30,100);if(limit<1)throw Error('invalid catalog limit');
 const terms=normalized(query).split(/\s+/).filter(Boolean);
 const base=[...catalog.problems.values()].filter(p=>{
  if(platform&&p.platform!==platform)return false;
  if(difficulty&&(p.platform!=='leetcode'||Number(p.difficulty_value)!==Number(difficulty)))return false;
  const text=normalized([p.title,p.key,...p.tags??[],...(p.concepts??[]).map(c=>c.id)].join(' '));return terms.every(t=>text.includes(t));
 }).sort((a,b)=>String(a.title).localeCompare(String(b.title),'en')||String(a.key).localeCompare(String(b.key),'en'));
 const matches=tag?base.filter(p=>(p.tags??[]).includes(tag)):base;
 const items=matches.slice(offset,offset+limit).map(p=>({key:p.key,title:p.title,platform:p.platform,url:p.url,difficulty_value:p.difficulty_value??null,difficulty_kind:p.difficulty_kind??null,tags:[...(p.tags??[])],concepts:(p.concepts??[]).map(c=>({id:c.id,status:c.status})),eligible:p.eligible===true,access:p.access??'unknown',status:p.status??'unknown'}));
 const response={available:true,catalog_version:catalog.version,items,total:matches.length,offset,limit};
 if(facets==='1'){
  const topics=new Map(),platforms=new Map();let missingTags=0;
  for(const p of base){
   const tags=[...new Set((p.tags??[]).filter(t=>typeof t==='string'&&t.trim()))];
   if(!tags.length)missingTags++;
   for(const t of tags)topics.set(t,(topics.get(t)??0)+1);
   platforms.set(p.platform,(platforms.get(p.platform)??0)+1);
  }
  const rows=map=>[...map].map(([key,count])=>({key,count})).sort((a,b)=>b.count-a.count||String(a.key).localeCompare(String(b.key),'en'));
  response.facets={basis:'query_platform_difficulty_before_tag',total:base.length,missing_tags:missingTags,
   topics:rows(topics).slice(0,200),topic_count:topics.size,platforms:rows(platforms)};
 }
 return response;
}

/** Diversity browsing, not a recommender: exact catalog concepts and recorded keys only. */
// extraProblems: catalog-shaped rows from other local sources (the solved.ac metadata cache filled by explicit searches).
export const EXPLORE_PLATFORMS=['codeforces','atcoder','baekjoon'];
export function exploreProblems(catalog,params=new URLSearchParams(),{attemptedKeys=[],knownConcepts=[],extraProblems=[]}={}){
 const platform=params.get('platform')??'',query=params.get('query')??'';
 if(platform&&!EXPLORE_PLATFORMS.includes(platform)||query.length>200)throw Error('invalid exploration filter');
 const offset=integer(params.get('offset'),0,1_000_000),seen=new Set(attemptedKeys),known=new Set(knownConcepts),groups=new Map();
 for(const p of [...catalog.problems.values(),...extraProblems]){
  if(!EXPLORE_PLATFORMS.includes(p.platform)||platform&&p.platform!==platform||seen.has(p.key))continue;
  const concepts=[...new Set((p.concepts??[]).filter(c=>['approved','ai_reviewed','predicted'].includes(c.status)).map(c=>c.id).filter(Boolean))].sort();
  if(query&&!normalized([p.title,p.key,...concepts,...p.tags??[]].join(' ')).includes(normalized(query)))continue;
  const concept=concepts.find(c=>!known.has(c))??concepts[0]??null,step=!concept&&p.boj_step?p.boj_step:null;
  // BOJ problems without a concept are grouped by their 단계별로 풀어보기 section (navigation only, see bojStepOf).
  const lane=concept?(known.has(concept)?'application':'unseen'):step?'boj_step':'unknown';
  const groupKey=lane+':'+(concept??(step?step.order:'unknown'));if(!groups.has(groupKey))groups.set(groupKey,step?{concept:null,step,lane,items:[]}:{concept,lane,items:[]});
  groups.get(groupKey).items.push({key:p.key,title:p.title,platform:p.platform,url:p.url,difficulty_kind:p.difficulty_kind??null,difficulty_value:p.difficulty_value??null,tags:[...(p.tags??[])],...(p.boj_step?{boj_step:p.boj_step}:{}),concepts:(p.concepts??[]).map(c=>({id:c.id,status:c.status}))});
 }
 const all=[...groups.values()].sort((a,b)=>a.step&&b.step?a.step.order-b.step.order:String(a.concept).localeCompare(String(b.concept)));
 for(const group of all)group.items.sort((a,b)=>a.key.localeCompare(b.key));
 const selected=[];
 for(const lane of ['unseen','application','boj_step','unknown']){
  const rows=all.filter(g=>g.lane===lane);
  for(let i=0;i<Math.min(3,rows.length);i++){const group=rows[(offset*3+i)%rows.length],start=Math.floor(offset*3/Math.max(1,rows.length))*3;selected.push({...group,items:Array.from({length:Math.min(3,group.items.length)},(_,j)=>group.items[(start+j)%group.items.length])});}
 }
 const neighbors=nearRecommended(catalog,params.get('around'),seen,extraProblems,integer(params.get('near'),2,3));
 return {available:true,catalog_version:catalog.version,groups:selected,...(neighbors?{neighbors}:{}),total:all.reduce((n,g)=>n+g.items.length,0),concept_count:all.length,offset,scope:extraProblems.length?'existing_catalog_unattempted_cf_atcoder_plus_boj_cache':'existing_catalog_unattempted_cf_atcoder',has_more:all.length>selected.length||all.some(g=>g.items.length>3)};
}

// Problems around each recommended one: untried, same platform, sharing a concept, nearest in that platform's own difficulty.
const TRUSTED_CONCEPTS=['approved','ai_reviewed','predicted'];
function nearRecommended(catalog,around,seen,extraProblems,perSource=2){
 if(!around)return null;
 const keys=around.split(',').filter(Boolean).slice(0,16),pool=[...catalog.problems.values(),...extraProblems],used=new Set(keys),out=[];
 const known=p=>p.difficulty_value!==null&&p.difficulty_value!==undefined&&Number.isFinite(Number(p.difficulty_value))&&!(p.platform==='atcoder'&&Number(p.difficulty_value)===-10000);
 const conceptsOf=p=>[...new Set((p.concepts??[]).filter(c=>TRUSTED_CONCEPTS.includes(c.status)).map(c=>c.id).filter(Boolean))];
 for(const key of keys){
  const source=catalog.problems.get(key)??extraProblems.find(p=>p.key===key);if(!source)continue;
  const concepts=conceptsOf(source),d=Number(source.difficulty_value);if(!concepts.length)continue;
  const near=pool.filter(p=>p.platform===source.platform&&!seen.has(p.key)&&!used.has(p.key)&&conceptsOf(p).some(c=>concepts.includes(c)))
   .map(p=>({p,gap:known(source)&&known(p)?Math.abs(Number(p.difficulty_value)-d):1e9}))
   .sort((a,b)=>a.gap-b.gap||a.p.key.localeCompare(b.p.key)).slice(0,perSource).map(({p})=>p);
  for(const p of near){used.add(p.key);const shared=conceptsOf(p).find(c=>concepts.includes(c));
   out.push({source:key,concept:shared,item:{key:p.key,title:p.title,platform:p.platform,url:p.url,difficulty_kind:p.difficulty_kind??null,difficulty_value:p.difficulty_value??null}});}
 }
 return out;
}
