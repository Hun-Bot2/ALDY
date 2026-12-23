/** Bounded, read-only catalog projection. Statements, tests, vectors and learner rows are never returned. */
import {PLATFORM_ORDER,PLATFORM_LEVELS,levelOf} from './public/platform-levels.mjs';
import {toCommonScale} from './mastery/correspondence.mjs';
import {conceptNetwork} from './mastery/concept-network.mjs';
const PLATFORMS=new Set(PLATFORM_ORDER);
const integer=(value,fallback,max)=>{const n=value===null?fallback:Number(value);if(!Number.isInteger(n)||n<0||n>max)throw Error('invalid catalog pagination');return n;};
const normalized=value=>String(value??'').normalize('NFC').toLowerCase();
const LC_DIFFICULTY={1:'easy',2:'medium',3:'hard'};
// Filters: `platforms` (comma list) or the older single `platform`; `level_<platform>` is a native level id from
// PLATFORM_LEVELS ('unknown' = difficulty not recorded); the older `difficulty` 1/2/3 means LeetCode Easy/Medium/Hard.
// extraProblems: catalog-shaped rows from other local sources (the solved.ac metadata cache filled by explicit searches).
export function searchProblems(catalog,params=new URLSearchParams(),{extraProblems=[]}={}){
 const query=params.get('query')??'',platform=params.get('platform')??'',difficulty=params.get('difficulty')??'',tag=params.get('tag')??'',concept=params.get('concept')??'';
 const facets=params.get('facets')??'',listed=params.get('platforms');
 if(query.length>200||tag.length>200||concept.length>80
  ||facets&&!['0','1'].includes(facets)||platform&&!PLATFORMS.has(platform)||difficulty&&!['1','2','3'].includes(difficulty))throw Error('invalid catalog filters');
 const chosen=listed!==null?listed.split(',').filter(Boolean):platform?[platform]:PLATFORM_ORDER;
 if(chosen.length>PLATFORM_ORDER.length||chosen.some(p=>!PLATFORMS.has(p)))throw Error('invalid catalog filters');
 const levels={};
 for(const p of PLATFORM_ORDER){const id=params.get('level_'+p);if(!id)continue;if(id!=='unknown'&&!PLATFORM_LEVELS[p].some(l=>l.id===id))throw Error('invalid catalog filters');levels[p]=id;}
 if(difficulty)levels.leetcode=LC_DIFFICULTY[difficulty];
 const offset=integer(params.get('offset'),0,1_000_000),limit=integer(params.get('limit'),30,100);if(limit<1)throw Error('invalid catalog limit');
 const terms=normalized(query).split(/\s+/).filter(Boolean),include=new Set(chosen);
 // Text match first: per-platform totals for the platform chips ignore the platform and level choice.
 const pool=[...catalog.problems.values(),...extraProblems.filter(p=>!catalog.problems.has(p.key))].filter(p=>
  terms.every(t=>normalized([p.title,p.key,...p.tags??[],...(p.concepts??[]).map(c=>c.id)].join(' ')).includes(t)));
 if(concept)for(let i=pool.length-1;i>=0;i--)if(!(pool[i].concepts??[]).some(c=>c.id===concept))pool.splice(i,1);
 const platformTotals=Object.fromEntries(PLATFORM_ORDER.map(p=>[p,0]));for(const p of pool)if(PLATFORMS.has(p.platform))platformTotals[p.platform]++;
 const base=pool.filter(p=>{
  if((listed!==null||platform)&&!include.has(p.platform))return false;
  if(difficulty&&p.platform!=='leetcode')return false; // the older `difficulty` is a LeetCode-only scale
  const want=levels[p.platform];if(!want)return true;
  const level=levelOf(p.platform,p.difficulty_value);return want==='unknown'?!level:level?.id===want;
 });
 // Order: one platform → title order; several → each platform easiest first (its own scale), taken in turn, so every chosen platform appears on the first page.
 const byTitle=(a,b)=>String(a.title).localeCompare(String(b.title),'en')||String(a.key).localeCompare(String(b.key),'en');
 const rank=p=>{const n=Number(p.difficulty_value);return levelOf(p.platform,p.difficulty_value)?n:Infinity;};
 const lanes=PLATFORM_ORDER.map(p=>base.filter(x=>x.platform===p).sort((a,b)=>rank(a)-rank(b)||byTitle(a,b))).filter(l=>l.length);
 const ordered=lanes.length<=1?[...base].sort(byTitle):[];
 if(lanes.length>1){const longest=Math.max(...lanes.map(l=>l.length));for(let i=0;i<longest;i++)for(const lane of lanes)if(i<lane.length)ordered.push(lane[i]);
  ordered.push(...base.filter(p=>!PLATFORMS.has(p.platform)).sort(byTitle));}
 const matches=tag?ordered.filter(p=>(p.tags??[]).includes(tag)):ordered;
 const items=matches.slice(offset,offset+limit).map(p=>({key:p.key,title:p.title,platform:p.platform,url:p.url,difficulty_value:p.difficulty_value??null,difficulty_kind:p.difficulty_kind??null,tags:[...(p.tags??[])],concepts:(p.concepts??[]).map(c=>({id:c.id,status:c.status})),eligible:p.eligible===true,access:p.access??'unknown',status:p.status??'unknown',...(p.solved_count!=null?{solved_count:p.solved_count}:{})}));
 const response={available:true,catalog_version:catalog.version,items,total:matches.length,offset,limit,platforms:chosen,platform_totals:platformTotals};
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

/** 개념 연결망 of the catalog plus the local Baekjoon cache: counts per concept and pair, never problem rows. */
export function networkOfProblems(catalog,params=new URLSearchParams(),{solvedByConcept={},extraProblems=[]}={}){
 const platform=params.get('platform')??'';if(platform&&!EXPLORE_PLATFORMS.includes(platform))throw Error('invalid exploration filter');
 const rows=[...catalog.problems.values(),...extraProblems.filter(p=>!catalog.problems.has(p.key))].filter(p=>platform?p.platform===platform:EXPLORE_PLATFORMS.includes(p.platform));
 return {available:true,catalog_version:catalog.version,...conceptNetwork(rows,{solvedByConcept})};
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
 const neighbors=nearRecommended(catalog,params.get('around'),seen,extraProblems,integer(params.get('near'),2,3),platform?[platform]:EXPLORE_PLATFORMS);
 return {available:true,catalog_version:catalog.version,groups:selected,...(neighbors?{neighbors}:{}),total:all.reduce((n,g)=>n+g.items.length,0),concept_count:all.length,offset,scope:extraProblems.length?'existing_catalog_unattempted_cf_atcoder_plus_boj_cache':'existing_catalog_unattempted_cf_atcoder',has_more:all.length>selected.length||all.some(g=>g.items.length>3)};
}

// Problems around each recommended one ("같은 개념의 다른 문제"): untried, sharing at least one trusted concept.
// Difficulty is compared on the R33 common scale (Codeforces rating; AtCoder and solved.ac levels through the
// owner-approved correspondence table, correspondence.mjs), so a 백준 Silver and a CF 1200 can stand side by side.
// The converted value only orders candidates: it is never shown or stored as a problem's difficulty.
// Order per candidate: (1) within NEAR_BAND of the source on the common scale, (2) more shared concepts (Jaccard of the
// trusted concept sets), (3) smaller difficulty gap, (4) more solvers (solved.ac), (5) key. Slots alternate the source's
// platform and the other platforms (each other platform in turn), so every platform on the map gets a neighbour.
// NEAR_BAND = 200: the width of the Codeforces Pupil and Specialist ranks, i.e. "about the same rank".
export const NEAR_BAND=200;
const TRUSTED_CONCEPTS=['approved','ai_reviewed','predicted'];
const conceptsOf=p=>new Set((p.concepts??[]).filter(c=>TRUSTED_CONCEPTS.includes(c.status)).map(c=>c.id).filter(Boolean));
/** A problem's difficulty on the common scale; null when its judge gives none. */
const commonOf=p=>{const raw=p.difficulty_value??p.difficulty;if(raw===null||raw===undefined||raw==='')return null;const v=Number(raw);
 if(!Number.isFinite(v)||p.platform==='atcoder'&&v===-10000||p.platform==='baekjoon'&&!(Number.isInteger(v)&&v>=1))return null;return toCommonScale(p.platform,v)?.value??null;};

/** Untried problems of one concept, nearest to the learner's level first (개념 연결망's side panel). `level` is the
 * learner's solved.ac level; without one the easiest come first. Judges take turns, so every chosen one appears. */
export function conceptProblems(catalog,params,{attemptedKeys=[],extraProblems=[]}={}){
 const concept=params.get('near_concept')??'',platforms=(params.get('platforms')??EXPLORE_PLATFORMS.join(',')).split(',').filter(Boolean);
 const level=integer(params.get('level'),0,30),limit=integer(params.get('limit'),5,10);
 if(!concept||concept.length>80||!platforms.length||platforms.some(p=>!EXPLORE_PLATFORMS.includes(p)))throw Error('invalid exploration filter');
 const seen=new Set(attemptedKeys),target=level?toCommonScale('baekjoon',level).value:-Infinity;
 const far=p=>{const c=commonOf(p);return c===null?Infinity:target===-Infinity?c:Math.abs(c-target);};
 const open=[...catalog.problems.values(),...extraProblems.filter(p=>!catalog.problems.has(p.key))].filter(p=>!seen.has(p.key)&&conceptsOf(p).has(concept));
 const lanes=platforms.map(x=>open.filter(p=>p.platform===x).map(p=>[far(p),p])
  .sort(([a,p],[b,q])=>(a===b?0:a-b)||(q.solved_count??0)-(p.solved_count??0)||p.key.localeCompare(q.key)).map(([,p])=>p)).filter(l=>l.length);
 const items=[];for(let i=0;items.length<limit&&lanes.some(l=>i<l.length);i++)for(const lane of lanes)if(i<lane.length&&items.length<limit)items.push(lane[i]);
 return {available:true,total:open.length,items:items.map(p=>({key:p.key,title:p.title,platform:p.platform,url:p.url,difficulty_kind:p.difficulty_kind??null,
  difficulty_value:p.difficulty_value??null,tags:[...(p.tags??[])]}))};
}
export function nearRecommended(catalog,around,seen,extraProblems,perSource=2,platforms=EXPLORE_PLATFORMS){
 if(!around)return null;
 const keys=around.split(',').filter(Boolean).slice(0,16),pool=[...catalog.problems.values(),...extraProblems],used=new Set(keys),out=[];
 const scored=(source,list)=>{const c=conceptsOf(source),d=commonOf(source);
  return list.map(p=>{const pc=conceptsOf(p),shared=[...pc].filter(x=>c.has(x)),jaccard=shared.length/new Set([...c,...pc]).size,e=commonOf(p),gap=d!==null&&e!==null?Math.abs(e-d):Infinity;
   return {p,shared,jaccard,gap,inBand:gap<=NEAR_BAND};})
   .sort((a,b)=>Number(b.inBand)-Number(a.inBand)||b.jaccard-a.jaccard||a.gap-b.gap||(b.p.solved_count??0)-(a.p.solved_count??0)||a.p.key.localeCompare(b.p.key));};
 for(const key of keys){
  const source=catalog.problems.get(key)??extraProblems.find(p=>p.key===key);if(!source)continue;
  const concepts=conceptsOf(source);if(!concepts.size)continue;
  const open=pool.filter(p=>platforms.includes(p.platform)&&!seen.has(p.key)&&!used.has(p.key)&&[...conceptsOf(p)].some(c=>concepts.has(c)));
  const same=scored(source,open.filter(p=>p.platform===source.platform));
  // Other platforms in turn: best of each platform, then the second best of each, …
  const lanes=platforms.filter(x=>x!==source.platform).map(x=>scored(source,open.filter(p=>p.platform===x))).filter(l=>l.length);
  const other=[];for(let i=0;lanes.some(l=>i<l.length);i++)for(const l of [...lanes].sort((a,b)=>i<a.length&&i<b.length?Number(b[i].inBand)-Number(a[i].inBand)||b[i].jaccard-a[i].jaccard||a[i].gap-b[i].gap:0))if(i<l.length)other.push(l[i]);
  const near=[];for(let i=0;near.length<perSource&&(i<same.length||i<other.length);i++){if(i<same.length&&near.length<perSource)near.push(same[i]);if(i<other.length&&near.length<perSource)near.push(other[i]);}
  for(const n of near){used.add(n.p.key);const p=n.p;
   out.push({source:key,concept:n.shared[0],item:{key:p.key,title:p.title,platform:p.platform,url:p.url,difficulty_kind:p.difficulty_kind??null,difficulty_value:p.difficulty_value??null}});}
 }
 return out;
}
