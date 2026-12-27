// B5/B8 network side. Runs only on an explicit user request (solved.ac developer terms 7.2), with the user's own app
// credentials or, without them, through the sign-in relay (createRelayFetch). Stores a small local cache of problem metadata — title, level, tag keys, solver count —
// never statements, never redistributed (terms 7.3). acmicpc.net itself is never contacted.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {dirname} from 'node:path';
import {planBojLaneV4} from './mastery/boj-lane-v4.mjs';
import {finishedBefore,monthOpensOn,planKey} from './mastery/boj-prefetch.mjs';
import {COST} from './core/relay-limits.mjs';
import {seoulDate} from './core/seoul-date.mjs';

const API='https://solved.ac/api/v4';
export const MAX_METADATA_LOOKUPS=20;
let memoryCache=null; // used only when there is no cache file (in-memory engine, tests)
// Cache writers (lane refresh, explorer search) read, call solved.ac, then write the whole file: run them one at a time
// so a refresh never overwrites problems a search added in between.
let cacheChain=Promise.resolve();
function serialCache(fn){const run=cacheChain.then(fn,fn);cacheChain=run.catch(()=>{});return run;}
export function loadBojCache(path){
  if(!path)return memoryCache?structuredClone(memoryCache):{problems:{},searches:{}};
  try{const d=JSON.parse(readFileSync(path,'utf8'));return {problems:d.problems??{},searches:d.searches??{},...(d.prefetch?{prefetch:d.prefetch}:{}),...(d.refresh?{refresh:d.refresh}:{}),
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
  signin:'solved.ac 로그인 후 사용할 수 있는 기능입니다.',
  used_up:'solved.ac에서 지금 받을 수 있는 만큼 모두 받았어요. 0시(한국 시간)가 지나면 다시 받을 수 있어요.',
  app_limit:'오늘 ALDY 전체 사용량이 모두 찼어요. 0시(한국 시간)가 지나면 다시 받을 수 있어요.',
  blocked:'한도를 넘은 요청이 반복돼 계정이 잠겼어요. 설정 › 아이디 · solved.ac 키에서 풀리는 시각을 확인해 주세요.',
  paused:'solved.ac 로그인 연결을 잠시 멈췄어요. 나중에 다시 눌러 주세요.',
});
const RELAY_ERRORS={SIGN_IN_REQUIRED:'signin',USER_TOKEN_REQUIRED:'signin',ALDY_USER_LIMIT:'used_up',ALDY_APP_LIMIT:'app_limit',ALDY_ACCOUNT_BLOCKED:'blocked',ALDY_PAUSED:'paused',
  RATE_LIMITED:'limit',RELAY_RATE_LIMITED:'limit'};
/** The same `get` as createSolvedAcFetch, through ALDY's relay with the learner's sign-in (docs/product.md R43). */
export function createRelayFetch({client,usage=()=>null,now=Date.now}){
  return async(path,query={})=>{
    // Asking with nothing left counts towards a block, so the app does not ask: it knows from the last answer.
    const u=usage(),cost=path==='/problems'?COST.search:COST.other;
    if(u?.blocked&&(u.blocked_until===null||u.blocked_until>now()))throw new Error(SOLVEDAC_ERRORS.blocked);
    if(u&&u.refills_at>now()&&u.remaining<cost)throw new Error(SOLVEDAC_ERRORS.used_up);
    try{return await client.get('/api/v4'+path,query);}
    catch(error){
      if(RELAY_ERRORS[error.code])throw new Error(SOLVEDAC_ERRORS[RELAY_ERRORS[error.code]]);
      if(!error.status)throw new Error(SOLVEDAC_ERRORS.offline);
      throw new Error(`solved.ac ${path} ${error.status}`);
    }
  };
}
export function createSolvedAcFetch({env=process.env,fetcher=fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms)),onRate=()=>{}}={}){
  const id=env.SOLVED_AC_CLIENT_ID?.trim(),secret=env.SOLVED_AC_CLIENT_SECRET?.trim();
  if(!id||!secret)return null;
  return async(path,query={})=>{
    for(let attempt=0;attempt<2;attempt++){
      const headers={'x-client-id':id,'x-client-secret':secret,accept:'application/json'};
      const r=await Promise.resolve(fetcher(`${API}${path}?${new URLSearchParams(query)}`,{headers})).catch(()=>{throw new Error(SOLVEDAC_ERRORS.offline);});
      // solved.ac says what is left of this key's budget on every answer; the settings screen shows it.
      const header=name=>{const v=r.headers?.get?.(name);return v==null||v===''?NaN:Number(v);};
      const limit=header('x-ratelimit-limit'),remaining=header('x-ratelimit-remaining');
      if(Number.isFinite(limit)&&limit>0&&Number.isFinite(remaining))onRate({limit,remaining:Math.max(0,remaining),at:Date.now()});
      if(r.status===401||r.status===403)throw new Error(SOLVEDAC_ERRORS.key);
      if(r.status===429&&attempt>0)throw new Error(SOLVEDAC_ERRORS.limit);
      if(r.status===429&&attempt===0){await sleep(Math.min(30,Number(r.headers.get('retry-after'))||5)*1000);continue;}
      if(!r.ok)throw new Error(`solved.ac ${path} ${r.status}`);
      return r.json();
    }
    throw new Error(SOLVEDAC_ERRORS.limit);
  };
}
// The same search gives the same most-solved problems, so an answer younger than a day is used again: pressing a button
// repeatedly costs solved.ac nothing (docs/product.md R42). A new step or level is a new search and goes out at once.
export const REUSE_MS=864e5;
const recent=(at,now)=>{const age=now-new Date(at??NaN);return age>=0&&age<REUSE_MS;};
// One refresh: metadata for recorded BOJ problems still missing a level (capped), then one search per next step. Problems
// recorded as not solved (X) are looked up too: without a level they would not count (R52).
export function refreshBojLane(options){return serialCache(()=>refreshBojLaneNow(options));}
async function refreshBojLaneNow({get,cachePath,solves,records=[],profile,startPoint=null,conceptCounts,pace=1,others=[],now=new Date()}){
  if(!get)throw new Error('solved.ac credentials are not configured (SOLVED_AC_CLIENT_ID / SOLVED_AC_CLIENT_SECRET)');
  const cache=loadBojCache(cachePath),calls={metadata:0,search:0,reused:0};
  for(const id of new Set([...solves,...records].map(s=>String(s.id)))){
    if(!/^\d+$/.test(id))continue; // a record of another site (R55) brings its level
    if(calls.metadata>=MAX_METADATA_LOOKUPS)break;
    const known=cache.problems[id];if(known?.level!=null||known?.missing&&recent(known.fetched_at,now))continue;
    try{cache.problems[id]={...slim(await get(`/problems/${id}`)),fetched_at:now.toISOString()};}
    catch(error){
      if(!/404/.test(error.message))throw error;
      cache.problems[id]={title:null,level:null,tags:[],solved_count:null,fetched_at:now.toISOString(),missing:true};
    }
    calls.metadata++;
  }
  // A solve whose tags came just now counts for its types already, or the next press would search for other steps.
  const counts=typeof conceptCounts==='function'?conceptCounts(cache):conceptCounts;
  const learner={solves,records,profile,startPoint,conceptCounts:counts,pace,others,date:seoulDate(now)};
  const plan=planBojLaneV4({...learner,cache:cache.problems,results:searchResults(cache)});
  // A press repeated within a day, with nothing solved and the same level and survey, asks for the same types: it costs nothing.
  const key=createHash('sha256').update(JSON.stringify([plan.window,counts,profile])).digest('hex');
  const same=cache.refresh?.key===key&&recent(cache.refresh.at,now),queries=same?cache.refresh.queries:plan.queries;
  if(!same)cache.refresh={key,at:now.toISOString(),queries};
  for(const q of queries){
    if(recent(cache.searches[q.query]?.fetched_at,now)){calls.reused++;continue;}
    const data=await get('/problems',{q:q.query,sort:'solved',direction:'desc'});calls.search++;
    const ids=[];for(const p of data.problems??data.items??[]){const id=String(p.problemId);cache.problems[id]={...slim(p),fetched_at:now.toISOString()};ids.push(id);}
    cache.searches[q.query]={ids,total:data.total??null,fetched_at:now.toISOString()};
  }
  saveBojCache(cachePath,cache);
  return {calls,...bojRecommendations({...learner,cache})};
}
const searchResults=cache=>Object.fromEntries(Object.entries(cache.searches).map(([q,v])=>[q,v.ids]));
export function bojRecommendations({cache,solves,records=[],profile,startPoint=null,conceptCounts,pace=1,date=null,exclude=[],others=[]}){
  const plan=planBojLaneV4({solves,records,cache:cache.problems,profile,startPoint,conceptCounts,results:searchResults(cache),pace,date,exclude,others});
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
// "한 달치 백준 문제 받기" (plan: mastery/boj-prefetch.mjs). Runs the next `limit` searches of the plan, keeps the top `keep`
// problems of each search that the learner has not solved, and records progress in the cache. The caller repeats until `done`
// equals `total`, so the screen can show progress between chunks. Where to go on is read from the cache, never from the caller:
// a finished month answers `locked` until the day it opens again, and asks solved.ac nothing (R57).
/** "나중에" on the month-fetch offer: the app does not ask again; the explorer button stays. */
export function skipMonth({cachePath,now=new Date()}){return serialCache(()=>{const cache=loadBojCache(cachePath);saveBojCache(cachePath,{...cache,month_skipped_at:now.toISOString()});});}
export function prefetchBoj(options){return serialCache(()=>prefetchBojNow(options));}
// Results come most-solved first, so the first `keep` problems of a level band inside the wide search are the same ones the
// band's own search would return. Only a band the wide page leaves short is searched by itself. Everything received is kept.
async function prefetchBojNow({get,cachePath,plan,survey={},solvedIds=[],limit=3,now=new Date()}){
  if(!get)throw new Error('solved.ac credentials are not configured (SOLVED_AC_CLIENT_ID / SOLVED_AC_CLIENT_SECRET)');
  const cache=loadBojCache(cachePath),solved=new Set(solvedIds.map(String)),added=[],total=plan.groups.length;
  const plan_key=planKey(plan),last=cache.prefetch,next_at=monthOpensOn({last,plan,survey,now});
  if(next_at)return {locked:true,next_at,kept:last.kept,added};
  // A run that stopped half way goes on from there when the plan is the same and less than a week old: an account that ran
  // out of units gets them back within days, and starting over would spend them again.
  const unfinished=last?.plan_key===plan_key&&!last.finished_at&&now-new Date(last.started_at)<7*864e5,previous=unfinished?last:null,from=previous?.done??0;
  let searches=previous?.searches??0;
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
  const before=previous?previous.before??[]:finishedBefore(last,now);
  cache.prefetch={policy:plan.policy,plan_key,survey,...(before.length?{before}:{}),tier:plan.tier,level:plan.level,concepts:total,total,done,searches,kept,
    started_at:previous?.started_at??now.toISOString(),...(done>=total?{finished_at:now.toISOString()}:{})};
  saveBojCache(cachePath,cache);
  return {done,total,kept,added,prefetch:cache.prefetch};
}
