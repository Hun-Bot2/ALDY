// B5/B8 network side. Runs only on an explicit user request (solved.ac developer terms 7.2) with the user's own app
// credentials (direct mode, .env). Stores a small local cache of problem metadata — title, level, tag keys, solver count —
// never statements, never redistributed (terms 7.3). acmicpc.net itself is never contacted.
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {dirname} from 'node:path';
import {planBojLane} from './mastery/boj-lane.mjs';

const API='https://solved.ac/api/v4';
export const MAX_METADATA_LOOKUPS=20;
let memoryCache=null; // used only when there is no cache file (in-memory engine, tests)
// Cache writers (lane refresh, explorer search) read, call solved.ac, then write the whole file: run them one at a time
// so a refresh never overwrites problems a search added in between.
let cacheChain=Promise.resolve();
function serialCache(fn){const run=cacheChain.then(fn,fn);cacheChain=run.catch(()=>{});return run;}
export function loadBojCache(path){
  if(!path)return memoryCache?structuredClone(memoryCache):{problems:{},searches:{}};
  try{const d=JSON.parse(readFileSync(path,'utf8'));return {problems:d.problems??{},searches:d.searches??{},...(d.prefetch?{prefetch:d.prefetch}:{})};}catch{return {problems:{},searches:{}};}
}
export function saveBojCache(path,cache){
  if(!path){memoryCache=structuredClone(cache);return;}mkdirSync(dirname(path),{recursive:true,mode:0o700});
  const tmp=path+'.tmp';writeFileSync(tmp,JSON.stringify({schema_version:1,source:'solved.ac API v4',...cache}),{mode:0o600});renameSync(tmp,path);
}
const slim=p=>({title:p.titles?.find(t=>t.language==='ko')?.title??p.titles?.[0]?.title??p.titleKo??null,level:Number.isInteger(p.level)?p.level:null,
  tags:(p.tags??[]).map(t=>t.key).filter(k=>typeof k==='string'),solved_count:Number.isInteger(p.solvedUserCount)?p.solvedUserCount:null});
/** solved.ac client from `.env` (dev) or, in the packaged app, the OS keychain entry saved in 설정 › 앱 정보. */
export async function solvedAcFetchFromStores({env=process.env,readKeychain=null,...options}={}){
  const direct=createSolvedAcFetch({env,...options});if(direct)return direct;
  let read=readKeychain;
  // The desktop shell's in-memory credential channel (desktop/runtime/bootstrap.mjs); absent outside the packaged app.
  const channel=globalThis[Symbol.for('aldy.nativeCredentials')];
  if(!read&&channel)read=()=>channel.get('solvedac');
  if(!read)return null;
  let stored=null;try{stored=JSON.parse(await read()??'null');}catch{return null;}
  if(!stored?.id||!stored?.secret)return null;
  return createSolvedAcFetch({env:{SOLVED_AC_CLIENT_ID:stored.id,SOLVED_AC_CLIENT_SECRET:stored.secret},...options});
}
export function createSolvedAcFetch({env=process.env,fetcher=fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  const id=env.SOLVED_AC_CLIENT_ID?.trim(),secret=env.SOLVED_AC_CLIENT_SECRET?.trim();
  if(!id||!secret)return null;
  return async(path,query={})=>{
    for(let attempt=0;attempt<2;attempt++){
      const r=await fetcher(`${API}${path}?${new URLSearchParams(query)}`,{headers:{'x-client-id':id,'x-client-secret':secret,accept:'application/json'}});
      if(r.status===429&&attempt===0){await sleep(Math.min(30,Number(r.headers.get('retry-after'))||5)*1000);continue;}
      if(!r.ok)throw new Error(`solved.ac ${path} ${r.status}`);
      return r.json();
    }
    throw new Error('solved.ac rate limited');
  };
}
// One refresh: metadata for recorded BOJ solves still missing a level (capped), then one search per next step.
export function refreshBojLane(options){return serialCache(()=>refreshBojLaneNow(options));}
async function refreshBojLaneNow({get,cachePath,solves,profile,conceptCounts,now=new Date()}){
  if(!get)throw new Error('solved.ac credentials are not configured (SOLVED_AC_CLIENT_ID / SOLVED_AC_CLIENT_SECRET)');
  const cache=loadBojCache(cachePath),calls={metadata:0,search:0};
  for(const s of solves){
    if(calls.metadata>=MAX_METADATA_LOOKUPS)break;
    if(cache.problems[s.id]?.level!=null)continue;
    try{cache.problems[s.id]={...slim(await get(`/problems/${s.id}`)),fetched_at:now.toISOString()};}catch(error){if(/404/.test(error.message))cache.problems[s.id]={title:null,level:null,tags:[],solved_count:null,fetched_at:now.toISOString(),missing:true};else throw error;}
    calls.metadata++;
  }
  const plan=planBojLane({solves,cache:cache.problems,profile,conceptCounts});
  for(const q of plan.queries){
    const data=await get('/problems',{q:q.query,sort:'solved',direction:'desc'});calls.search++;
    const ids=[];for(const p of data.problems??data.items??[]){const id=String(p.problemId);cache.problems[id]={...slim(p),fetched_at:now.toISOString()};ids.push(id);}
    cache.searches[q.query]={ids,total:data.total??null,fetched_at:now.toISOString()};
  }
  saveBojCache(cachePath,cache);
  return {calls,...bojRecommendations({cache,solves,profile,conceptCounts})};
}
export function bojRecommendations({cache,solves,profile,conceptCounts}){
  const results=Object.fromEntries(Object.entries(cache.searches).map(([q,v])=>[q,v.ids]));
  const plan=planBojLane({solves,cache:cache.problems,profile,conceptCounts,results});
  return {...plan,cached_queries:plan.queries.map(q=>({...q,fetched_at:cache.searches[q.query]?.fetched_at??null}))};
}
// Explorer search over Baekjoon problems through solved.ac (problems there are BOJ problems). Runs only when the
// learner presses search or turns a page; results add title/level/tags to the same local metadata cache.
export const BOJ_TIER_FILTERS=Object.freeze({b:'Bronze',s:'Silver',g:'Gold',p:'Platinum',d:'Diamond',r:'Ruby'});
export const BOJ_PAGE_SIZE=50;
export function bojSearchQuery({query='',tier='',tag=''}={}){
  const words=String(query).replace(/[*#()|!&@$<>=~"'\\]/g,' ').trim().split(/\s+/).filter(Boolean).slice(0,6);
  const parts=[...words];
  if(Object.hasOwn(BOJ_TIER_FILTERS,tier))parts.push('*'+tier);
  if(/^[a-z0-9_]{1,40}$/.test(String(tag)))parts.push('#'+tag);
  return parts.join(' ')||'*b..r';
}
export function searchBoj(options){return serialCache(()=>searchBojNow(options));}
async function searchBojNow({get,cachePath,query,tier,tag,page=1,now=new Date()}){
  if(!get)throw new Error('solved.ac credentials are not configured (SOLVED_AC_CLIENT_ID / SOLVED_AC_CLIENT_SECRET)');
  const q=bojSearchQuery({query,tier,tag}),p=Math.max(1,Math.min(1000,Number.parseInt(page,10)||1));
  const data=await get('/problems',{q,page:String(p),sort:'solved',direction:'desc'});
  const cache=loadBojCache(cachePath),ids=[],added=[];
  for(const item of data.problems??data.items??[]){const id=String(item.problemId);if(!/^\d+$/.test(id))continue;if(!cache.problems[id]?.title)added.push(id);cache.problems[id]={...slim(item),fetched_at:now.toISOString()};ids.push(id);}
  saveBojCache(cachePath,cache);
  return {query:q,page:p,page_size:BOJ_PAGE_SIZE,added,total:Number.isInteger(data.count)?data.count:Number.isInteger(data.total)?data.total:ids.length,ids,problems:Object.fromEntries(ids.map(id=>[id,cache.problems[id]]))};
}
// "한 달치 백준 문제 받기" (plan: mastery/boj-prefetch.mjs). Runs `limit` searches of the plan from `offset`, keeps the top
// `keep` problems of each search that the learner has not solved, and records progress in the cache. The caller repeats
// with the returned `done` until it equals `total`, so the screen can show progress between chunks.
export function prefetchBoj(options){return serialCache(()=>prefetchBojNow(options));}
async function prefetchBojNow({get,cachePath,plan,solvedIds=[],offset=0,limit=6,now=new Date()}){
  if(!get)throw new Error('solved.ac credentials are not configured (SOLVED_AC_CLIENT_ID / SOLVED_AC_CLIENT_SECRET)');
  const cache=loadBojCache(cachePath),solved=new Set(solvedIds.map(String)),added=[],chunk=plan.searches.slice(offset,offset+limit);
  let kept=0;
  for(const s of chunk){
    const data=await get('/problems',{q:s.query,page:'1',sort:'solved',direction:'desc'});let n=0;
    for(const item of data.problems??data.items??[]){
      const id=String(item.problemId);if(!/^\d+$/.test(id)||solved.has(id))continue;
      if(!cache.problems[id]?.title)added.push(id);
      cache.problems[id]={...slim(item),fetched_at:now.toISOString()};kept++;
      if(++n>=s.keep)break;
    }
  }
  const done=offset+chunk.length,previous=cache.prefetch?.policy===plan.policy&&offset>0?cache.prefetch:null;
  cache.prefetch={policy:plan.policy,tier:plan.tier,level:plan.level,concepts:plan.concepts.length,total:plan.searches.length,done,
    kept:(previous?.kept??0)+kept,started_at:previous?.started_at??now.toISOString(),...(done>=plan.searches.length?{finished_at:now.toISOString()}:{})};
  saveBojCache(cachePath,cache);
  return {done,total:plan.searches.length,kept:cache.prefetch.kept,added,prefetch:cache.prefetch};
}
