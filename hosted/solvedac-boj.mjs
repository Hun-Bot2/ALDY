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
  try{const d=JSON.parse(readFileSync(path,'utf8'));return {problems:d.problems??{},searches:d.searches??{},...(d.prefetch?{prefetch:d.prefetch}:{}),
    ...(d.month_skipped_at?{month_skipped_at:d.month_skipped_at}:{})};}catch{return {problems:{},searches:{}};}
}
export function saveBojCache(path,cache){
  if(!path){memoryCache=structuredClone(cache);return;}mkdirSync(dirname(path),{recursive:true,mode:0o700});
  const tmp=path+'.tmp';writeFileSync(tmp,JSON.stringify({schema_version:1,source:'solved.ac API v4',...cache}),{mode:0o600});renameSync(tmp,path);
}
const PAGE=50; // solved.ac search page size
const slim=p=>({title:p.titles?.find(t=>t.language==='ko')?.title??p.titles?.[0]?.title??p.titleKo??null,level:Number.isInteger(p.level)?p.level:null,
  tags:(p.tags??[]).map(t=>t.key).filter(k=>typeof k==='string'),solved_count:Number.isInteger(p.solvedUserCount)?p.solvedUserCount:null});
/** solved.ac client from `.env` (dev) or, in the packaged app, the OS keychain entry saved in 설정 › 앱 정보. */
export async function solvedAcFetchFromStores({env=process.env,readKeychain=null,...options}={}){
  const key=await solvedAcKeyFromStores({env,readKeychain});
  return key?createSolvedAcFetch({env:{SOLVED_AC_CLIENT_ID:key.id,SOLVED_AC_CLIENT_SECRET:key.secret},...options}):null;
}
/** The user's own solved.ac app key {id, secret}: `.env` (dev) first, else the keychain entry; null when neither. */
export async function solvedAcKeyFromStores({env=process.env,readKeychain=null}={}){
  const id=env.SOLVED_AC_CLIENT_ID?.trim(),secret=env.SOLVED_AC_CLIENT_SECRET?.trim();
  if(id&&secret)return {id,secret};
  let read=readKeychain;
  // The desktop shell's in-memory credential channel, reached through the parent process (parent-credentials.mjs);
  // absent outside the packaged app.
  const channel=globalThis[Symbol.for('aldy.nativeCredentials')];
  if(!read&&channel)read=()=>channel.get('solvedac');
  if(!read)return null;
  let stored=null;try{stored=JSON.parse(await read()??'null');}catch{return null;}
  return stored?.id&&stored?.secret?{id:String(stored.id),secret:String(stored.secret)}:null;
}
// Sentences the window shows as they are (in the three locales): what went wrong and what the learner can do.
export const SOLVEDAC_ERRORS=Object.freeze({
  key:'solved.ac 키가 맞지 않아요. 설정에서 Client ID와 Client Secret을 다시 저장해 주세요.',
  limit:'solved.ac 요청 한도에 닿았어요. 잠시 후 다시 눌러 주세요.',
  offline:'solved.ac에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.',
});
export function createSolvedAcFetch({env=process.env,fetcher=fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  const id=env.SOLVED_AC_CLIENT_ID?.trim(),secret=env.SOLVED_AC_CLIENT_SECRET?.trim();
  if(!id||!secret)return null;
  return async(path,query={})=>{
    for(let attempt=0;attempt<2;attempt++){
      const headers={'x-client-id':id,'x-client-secret':secret,accept:'application/json'};
      const r=await Promise.resolve(fetcher(`${API}${path}?${new URLSearchParams(query)}`,{headers})).catch(()=>{throw new Error(SOLVEDAC_ERRORS.offline);});
      if(r.status===401||r.status===403)throw new Error(SOLVEDAC_ERRORS.key);
      if(r.status===429&&attempt>0)throw new Error(SOLVEDAC_ERRORS.limit);
      if(r.status===429&&attempt===0){await sleep(Math.min(30,Number(r.headers.get('retry-after'))||5)*1000);continue;}
      if(!r.ok)throw new Error(`solved.ac ${path} ${r.status}`);
      return r.json();
    }
    throw new Error(SOLVEDAC_ERRORS.limit);
  };
}
// One refresh: metadata for recorded BOJ solves still missing a level (capped), then one search per next step.
export function refreshBojLane(options){return serialCache(()=>refreshBojLaneNow(options));}
async function refreshBojLaneNow({get,cachePath,solves,profile,startPoint=null,conceptCounts,now=new Date()}){
  if(!get)throw new Error('solved.ac credentials are not configured (SOLVED_AC_CLIENT_ID / SOLVED_AC_CLIENT_SECRET)');
  const cache=loadBojCache(cachePath),calls={metadata:0,search:0};
  for(const s of solves){
    if(calls.metadata>=MAX_METADATA_LOOKUPS)break;
    if(cache.problems[s.id]?.level!=null)continue;
    try{cache.problems[s.id]={...slim(await get(`/problems/${s.id}`)),fetched_at:now.toISOString()};}catch(error){if(/404/.test(error.message))cache.problems[s.id]={title:null,level:null,tags:[],solved_count:null,fetched_at:now.toISOString(),missing:true};else throw error;}
    calls.metadata++;
  }
  const plan=planBojLane({solves,cache:cache.problems,profile,startPoint,conceptCounts});
  for(const q of plan.queries){
    const data=await get('/problems',{q:q.query,sort:'solved',direction:'desc'});calls.search++;
    const ids=[];for(const p of data.problems??data.items??[]){const id=String(p.problemId);cache.problems[id]={...slim(p),fetched_at:now.toISOString()};ids.push(id);}
    cache.searches[q.query]={ids,total:data.total??null,fetched_at:now.toISOString()};
  }
  saveBojCache(cachePath,cache);
  return {calls,...bojRecommendations({cache,solves,profile,startPoint,conceptCounts})};
}
export function bojRecommendations({cache,solves,profile,startPoint=null,conceptCounts,date=null}){
  const results=Object.fromEntries(Object.entries(cache.searches).map(([q,v])=>[q,v.ids]));
  const plan=planBojLane({solves,cache:cache.problems,profile,startPoint,conceptCounts,results,date});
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
/** "나중에" on the month-fetch offer: the app does not ask again; the explorer button stays. */
export function skipMonth({cachePath,now=new Date()}){return serialCache(()=>{const cache=loadBojCache(cachePath);saveBojCache(cachePath,{...cache,month_skipped_at:now.toISOString()});});}
export function prefetchBoj(options){return serialCache(()=>prefetchBojNow(options));}
// Results come most-solved first, so the first `keep` problems of a level band inside the wide search are the same ones the
// band's own search would return. Only a band the wide page leaves short is searched by itself. Everything received is kept.
async function prefetchBojNow({get,cachePath,plan,solvedIds=[],offset=0,limit=3,now=new Date()}){
  if(!get)throw new Error('solved.ac credentials are not configured (SOLVED_AC_CLIENT_ID / SOLVED_AC_CLIENT_SECRET)');
  const cache=loadBojCache(cachePath),solved=new Set(solvedIds.map(String)),added=[],total=plan.groups.length;
  const plan_key=plan.groups.map(g=>g.query).join(' '),last=cache.prefetch;
  // A run that stopped half way goes on from there when the plan is the same and less than a day old.
  const unfinished=last?.plan_key===plan_key&&!last.finished_at&&now-new Date(last.started_at)<864e5,from=offset||(unfinished?last.done:0);
  const previous=from>0&&last?.plan_key===plan_key?last:null;let searches=previous?.searches??0;
  const search=async q=>{
    const data=await get('/problems',{q,page:'1',sort:'solved',direction:'desc'}),items=data.problems??data.items??[];searches++;
    const open=items.filter(p=>/^\d+$/.test(String(p.problemId))&&!solved.has(String(p.problemId)));
    for(const p of open){const id=String(p.problemId);if(!cache.problems[id]?.title)added.push(id);cache.problems[id]={...slim(p),fetched_at:now.toISOString()};}
    return {open,complete:Number.isInteger(data.count)?items.length>=data.count:items.length<PAGE};
  };
  const chunk=plan.groups.slice(from,from+limit);
  for(const g of chunk){
    const wide=await search(g.query);if(wide.complete)continue;
    for(const b of g.bands)if(b.query!==g.query&&wide.open.filter(p=>p.level>=b.lo&&p.level<=b.hi).length<g.keep)await search(b.query);
  }
  const done=from+chunk.length,tags=new Set(plan.groups.flatMap(g=>g.tags)),lo=plan.bands[0].lo,hi=plan.bands.at(-1).hi;
  // Different problems on this computer that the plan can use; a problem with several concepts counts once.
  const kept=Object.entries(cache.problems).filter(([id,p])=>!solved.has(id)&&p.level>=lo&&p.level<=hi&&p.tags?.some(x=>tags.has(x))).length;
  cache.prefetch={policy:plan.policy,plan_key,tier:plan.tier,level:plan.level,concepts:total,total,done,searches,kept,
    started_at:previous?.started_at??now.toISOString(),...(done>=total?{finished_at:now.toISOString()}:{})};
  saveBojCache(cachePath,cache);
  return {done,total,kept,added,prefetch:cache.prefetch};
}
