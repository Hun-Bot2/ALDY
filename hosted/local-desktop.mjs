import {readFileSync} from 'node:fs';
import {deriveStudyObservations} from './mastery/observations.mjs';
import {searchProblems,exploreProblems,networkOfProblems,conceptProblems} from './local-problems.mjs';
// Local-only desktop bridge. The engine remains the sole learner-state writer.
import {publicError} from './public-error.mjs';
import {registerRepository} from './mastery/git-ingest.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {join} from 'node:path';
import {attachCatalog} from './mastery/catalog.mjs';
import {isCatalogName} from './mastery/catalog-names.mjs';
import {appendLedger,listEntries,FEEDBACK_NOTICE_VERSION} from './mastery/side-ledger.mjs';
import {feedbackConsent,feedbackFor,consentEntry,feedbackEntry,answeredElsewhere} from './mastery/recommendation-feedback.mjs';
import {parseDailyLog,dailyLogKeys} from './mastery/daily-log.mjs';
import {syncSubmissions,lastMark} from './mastery/submission-sync.mjs';
import {syncCodeforcesRatings,ratingStatus,ratingsOfAccounts} from './mastery/ratings.mjs';
import {isContestLearner} from './mastery/boj-plan.mjs';
import {getPreferences,putPreferences} from './core/store.mjs';
import {companySummary,validateCompanyFocus,companyScope} from './mastery/company.mjs';
import {companyMockContest,snapshotExposures} from './mastery/mock-contest.mjs';
import {buildWeeklyReport} from './mastery/weekly.mjs';
import {weekInfo} from './mastery/planner.mjs';
import {saveSnapshot} from './mastery/ledger.mjs';
import {normalizeMastery,timeLimitOf} from './core/preferences.mjs';
import {seoulDate} from './core/policy.mjs';
import {catalogFromData} from './mastery/catalog.mjs';
import {problemConcepts,levelName,bojStepOf} from './mastery/boj-lane.mjs';
import {bojLevelV4,examPlan,checkMinutes} from './mastery/boj-lane-v4.mjs';
import {bojInputs,bojRecords,firstRecords,otherProblems,passCounts,recentPace,withSkips} from './mastery/boj-plan.mjs';
import {filledElsewhere} from './mastery/site-level.mjs';
import {loadBojCache,refreshBojLane,bojRecommendations,solvedAcFetchFromStores,SOLVEDAC_ERRORS,searchBoj,prefetchBoj,skipMonth} from './solvedac-boj.mjs';
import {prefetchPlan,monthOpensOn,monthSurvey,unfinishedMonth} from './mastery/boj-prefetch.mjs';
import {SKIP_DAYS,skipEntry,skippablePick,skippedPicks,skips} from './mastery/pick-skip.mjs';
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
const SYNC_PLATFORMS=['codeforces','atcoder'];
let submissionSyncRunning=false,bojRefreshRunning=false;
const ratingFetchedOn=new Map(); // learner and handle → day: a rating changes only after a contest, so one request a day is enough
// Baekjoon rows for the explorer map: only problems already in the local solved.ac cache (explicit searches and
// picks), concepts only through the owner-approved tag map (unapproved → 개념 미기록). No network here.
export function bojExploreProblems(cachePath){
  let cache;try{cache=loadBojCache(cachePath);}catch{return [];}
  return Object.entries(cache.problems??{}).filter(([id,p])=>/^\d+$/.test(id)&&p?.title&&Number.isInteger(p.level)&&p.level>0&&!p.missing).map(([id,p])=>({
    key:'baekjoon:'+id,platform:'baekjoon',title:p.title,url:'https://www.acmicpc.net/problem/'+id,difficulty_kind:'solvedac_level',difficulty_value:p.level,
    tags:[...(p.tags??[])],boj_step:bojStepOf(p.tags??[]),solved_count:p.solved_count??null,concepts:problemConcepts(p).map(id=>({id,status:'approved',via:'solvedac_tag_map'}))}));
}
/** The first day a saved plan read the Baekjoon level from marked records, or null: boj-lane-v4, or v5 in local builds. */
async function firstMarkedPlanDay(db,learnerId){
  const row=await db.prepare('SELECT MIN(local_date) AS day FROM recommendation_snapshots WHERE learner_id=? AND (payload LIKE ? OR payload LIKE ?)')
    .bind(learnerId,'%"policy":"boj-lane-v4"%','%"policy":"boj-lane-v5"%').first();
  return row?.day??null;
}
export async function desktopResponse(request,{db,learnerId,catalogRoot,loadCatalog,loadCompany,gitSync,contestSchedule,submissionFetcher=fetch,submissionSleep,
  bojCachePath=null,solvedacGet,solvedacSearch=async()=>({get:await solvedAcFetchFromStores()})}) {
  const solvedac=async()=>solvedacGet===undefined?solvedacSearch():{get:solvedacGet};
  const {pathname:path,searchParams}=new URL(request.url),method=request.method;
  if(path==='/api/local/contest-sync'){if(method==='GET')return json(contestSchedule.status());if(method==='PUT')return json(await contestSchedule.configure(await request.json()));}
  if(path==='/api/local/repositories'){if(method==='GET')return json({repositories:(await db.prepare('SELECT repo_id,path_hint AS path,branch FROM git_repositories WHERE learner_id=? ORDER BY repo_id').bind(learnerId).all()).results});if(method==='POST'){const input=await request.json();if(!input||Object.keys(input).some(k=>!['repoId','path','branch'].includes(k)))throw new Error('invalid repository registration');return json(await registerRepository(db,learnerId,input),201);}}
  if(path==='/api/problems'&&method==='GET'){let catalog,ledger;try{({catalog,ledger}=await loadCatalog());}catch{return json({available:false,reason:'활성 카탈로그가 없습니다.',items:[],total:0});}if(searchParams.get('network')==='1'){
    // One count per solved problem and concept, however often it was solved.
    const solved={},seen=new Set();
    for(const o of deriveStudyObservations(ledger.attempts??[],catalog).observations){if(o.y!==1||seen.has(o.problem_key))continue;seen.add(o.problem_key);for(const c of o.concepts??[])solved[c]=(solved[c]??0)+1;}
    return json(networkOfProblems(catalog,searchParams,{solvedByConcept:solved,extraProblems:bojExploreProblems(bojCachePath)}));
  }
  if(searchParams.get('near_concept'))
    return json(conceptProblems(catalog,searchParams,{attemptedKeys:(ledger.attempts??[]).map(a=>a.problem_key),extraProblems:bojExploreProblems(bojCachePath)}));
  if(searchParams.get('explore')==='1'){const observations=deriveStudyObservations(ledger.attempts??[],catalog).observations;return json(exploreProblems(catalog,searchParams,{attemptedKeys:(ledger.attempts??[]).map(a=>a.problem_key),knownConcepts:observations.flatMap(o=>o.concepts??[]),extraProblems:bojExploreProblems(bojCachePath)}));}// The list shows 백준 problems from the same local solved.ac cache, topics through the approved tag map (else the raw solved.ac keys).
return json({...searchProblems(catalog,searchParams,{extraProblems:bojExploreProblems(bojCachePath).map(p=>p.concepts.length?{...p,tags:p.concepts.map(c=>c.id)}:p)}),boj_prefetch:loadBojCache(bojCachePath).prefetch??null});}
  if(path==='/api/health'&&method==='GET')return json({ok:true,api_version:1});
  if(path==='/api/local/ingest'&&method==='POST')return json(await gitSync.tick());
  // Read-only summary of the catalog in use (settings shows what it is and what it holds; switching stays owner-side).
  if(path==='/api/local/catalog-info'&&method==='GET'){
    let catalog;try{({catalog}=await loadCatalog());}catch{return json({available:false});}
    // Counts per platform, per concept × platform, and per native difficulty band (each platform on its own scale).
    const byPlatform={},perConcept={},conceptPlatform={},byDifficulty={};
    const band=p=>{const v=p.difficulty_value;if(v===null||v===undefined||v==='')return '미기록';if(p.difficulty_kind==='lc_level')return ({1:'Easy',2:'Medium',3:'Hard'})[Number(v)]??String(v);const n=Number(v);if(!Number.isFinite(n))return String(v);const lo=Math.max(0,Math.floor(n/400)*400);return lo>=2400?'2400+':lo===0?'0–399':`${lo}–${lo+399}`;};
    // 백준 is not in the catalog: its rows are the local solved.ac cache (problems fetched by explicit searches), solved.ac tiers as bands.
    const boj=bojExploreProblems(bojCachePath),tiers=['Bronze','Silver','Gold','Platinum','Diamond','Ruby'];
    const bojBand=p=>tiers[Math.floor((Number(p.difficulty_value)-1)/5)]??'미기록';
    for(const p of boj){byPlatform.baekjoon=(byPlatform.baekjoon??0)+1;const d=(byDifficulty.baekjoon??={});const b=bojBand(p);d[b]=(d[b]??0)+1;for(const id of new Set(p.concepts.map(c=>c.id))){perConcept[id]=(perConcept[id]??0)+1;const cp=(conceptPlatform[id]??={});cp.baekjoon=(cp.baekjoon??0)+1;}}
    for(const p of catalog.problems.values()){byPlatform[p.platform]=(byPlatform[p.platform]??0)+1;const d=(byDifficulty[p.platform]??={});const b=band(p);d[b]=(d[b]??0)+1;for(const id of new Set((p.concepts??[]).map(c=>c.id))){perConcept[id]=(perConcept[id]??0)+1;const cp=(conceptPlatform[id]??={});cp[p.platform]=(cp[p.platform]??0)+1;}}
    const conceptList=(catalog.concepts??[]).map(c=>({id:c.id,label:c.label??null,problems:perConcept[c.id]??0,by_platform:conceptPlatform[c.id]??{}})).sort((a,b)=>b.problems-a.problems||a.id.localeCompare(b.id));
    let built=null;try{built=JSON.parse(readFileSync(join(catalogRoot,catalog.version,'receipt.json'),'utf8')).built_at??null;}catch{}
    return json({available:catalog.problems.size>0,version:catalog.version??null,built_at:built,problems:catalog.problems.size+boj.length,sources:{baekjoon:'solvedac_cache'},by_platform:byPlatform,concepts:(catalog.concepts??[]).length,concept_list:conceptList,by_difficulty:byDifficulty});
  }
  if(path==='/api/catalog/use'&&method==='POST'){
    const {version}=await request.json();
    if(!isCatalogName(version))throw new Error('invalid catalog version');
    const info=attachCatalog(db.sqlite,join(catalogRoot,version,version+'.sqlite3'));
    const {readLedger}=await import('./mastery/ledger.mjs');const ledger=await readLedger(db,learnerId);
    const previous=ledger.catalog_switches.at(-1)?.payload.to_version??null;
    if(previous===version)return json({active:version,changed:false});
    const at=new Date().toISOString();
    await appendLedger(db,learnerId,{catalog_switches:[{schema_version:1,entry_id:randomUUID(),learner_id:learnerId,occurred_at:at,recorded_at:at,source:'manual',supersedes:null,payload:{from_version:previous,to_version:version,catalog_sha256:info.sha256}}]});
    return json({active:version,previous,sha256:info.sha256});
  }
  if(path==='/api/local/daily-log/validate'&&method==='POST'){
    const input=await request.json();
    if(typeof input.path!=='string'||typeof input.source!=='string'||input.source.length>1_000_000||('solvedOnly' in input&&typeof input.solvedOnly!=='boolean'))throw new Error('invalid daily log');
    // solvedOnly mirrors the v3 ingest (catalog-independent URLs such as Baekjoon); the catalog is optional there.
    let catalog=null;try{catalog=(await loadCatalog()).catalog;}catch(error){if(!input.solvedOnly)throw error;}
    return json(parseDailyLog(input.path,input.source,catalog,{solvedOnly:input.solvedOnly===true}));
  }
  // Recommendation feedback (specs/recommendation-feedback): local labels after explicit consent; never read by the planner.
  if(path==='/api/local/recommendation-feedback'&&method==='GET'){
    const entries=await listEntries(db,'recommendation_feedback',learnerId),ref=searchParams.get('snapshot_ref'),key=searchParams.get('problem_key');
    const answered=key&&answeredElsewhere(entries,key,ref)?[key]:[];
    return json({notice_version:FEEDBACK_NOTICE_VERSION,consent:feedbackConsent(entries),feedback:ref?feedbackFor(entries,ref):{},answered});
  }
  if(path==='/api/local/recommendation-feedback/consent'&&method==='POST'){
    const input=await request.json();
    if(!input||Object.keys(input).join()!=='consent'||!['granted','declined','withdrawn'].includes(input.consent))throw new Error('invalid feedback consent');
    const at=new Date().toISOString();await appendLedger(db,learnerId,{recommendation_feedback:[consentEntry({learnerId,consent:input.consent,id:'rfc-'+randomUUID(),at})]});
    return json({consent:feedbackConsent(await listEntries(db,'recommendation_feedback',learnerId))});
  }
  if(path==='/api/local/recommendation-feedback'&&method==='POST'){
    const input=await request.json(),entries=await listEntries(db,'recommendation_feedback',learnerId);
    // Once per problem: the day it was answered can still change its answer, another day cannot add one.
    if(input&&answeredElsewhere(entries,input.problem_key,input.snapshot_ref))return json({error:'already answered'},409);
    let entry;try{entry=feedbackEntry(entries,{learnerId,input,id:'rf-'+randomUUID(),at:new Date().toISOString()});}catch(error){if(error.status===409)return json({error:error.message},409);throw error;}
    await appendLedger(db,learnerId,{recommendation_feedback:[entry]});
    return json({feedback:feedbackFor(await listEntries(db,'recommendation_feedback',learnerId),entry.payload.snapshot_ref)});
  }
  // Submission capture (specs/submission-capture S6-S7). Network only on an explicit POST from the user.
  if(path==='/api/local/submissions'&&method==='GET'){
    const {readLedger}=await import('./mastery/ledger.mjs');const ledger=await readLedger(db,learnerId),preferences=await getPreferences(db,learnerId);
    const accounts=preferences.platform_accounts??{},counts={};
    for(const r of ledger.platform_submissions??[]){const c=counts[r.payload.platform]??={submissions:0,accepted:0};c.submissions++;if(r.payload.verdict==='accepted')c.accepted++;}
    return json({accounts,running:submissionSyncRunning,platforms:Object.fromEntries(SYNC_PLATFORMS.map(p=>{const m=lastMark(ledger,p,accounts[p]);return [p,{handle:accounts[p]??null,rating:isContestLearner(preferences)?ratingStatus(ledger.rating_observations,p,accounts[p]):null,counts:counts[p]??{submissions:0,accepted:0},last:m?{recorded_at:m.recorded_at,status:m.payload.status,fetched:m.payload.fetched,detail:m.payload.detail}:null}];}))});
  }
  if(path==='/api/local/submissions/sync'&&method==='POST'){
    const input=await request.json();
    if(!input||Object.keys(input).some(k=>!['platform','handle'].includes(k))||!SYNC_PLATFORMS.includes(input.platform))throw new Error('invalid submission sync request');
    const preferences=await getPreferences(db,learnerId),accounts=preferences.platform_accounts??{};
    const handle=typeof input.handle==='string'&&input.handle.trim()?input.handle.trim():accounts[input.platform];
    if(!handle)throw new Error('handle required');
    if(submissionSyncRunning)return json({error:'submission sync already running'},409);
    if(accounts[input.platform]!==handle)await putPreferences(db,learnerId,{platform_accounts:{...accounts,[input.platform]:handle}});
    submissionSyncRunning=true;
    try{
      const sleep=submissionSleep??(ms=>new Promise(done=>setTimeout(done,ms))),result=await syncSubmissions(db,learnerId,{platform:input.platform,handle,fetcher:submissionFetcher,sleep});
      // R46: the official Codeforces rating comes with the same press, for learners who prepare for contests.
      const asked=learnerId+'\0'+handle.toLowerCase(),today=seoulDate(new Date());
      if(input.platform!=='codeforces'||result.status==='error'||!isContestLearner(preferences)||ratingFetchedOn.get(asked)===today)return json(result);
      await sleep(2000); // Codeforces asks for one call per 2 s
      try{await syncCodeforcesRatings(db,learnerId,{handle,fetcher:submissionFetcher});ratingFetchedOn.set(asked,today);return json(result);}
      catch{return json({...result,rating_error:true});} // the submissions are stored; the next press asks again
    }
    finally{submissionSyncRunning=false;}
  }
  // 오늘 푼 문제 가져오기: one day's problems the app knows of but the day's log may not name yet: Codeforces/AtCoder
  // submissions (synced) and the Baekjoon problems of a placement test answered that day (풀었어요 → solved, 못 풀었어요 →
  // X, not solved alone (R48); 너무 쉬움/너무 어려움 were not attempted and stay out). The workspace writes them into the day's logs.
  if(path==='/api/local/solves/day'&&method==='GET'){
    const date=searchParams.get('date')??'';if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return json({error:'invalid date'},400);
    let ledger={attempts:[]},catalog=null;try{({ledger,catalog}=await loadCatalog());}catch{}
    const items=new Map();
    for(const a of ledger.attempts??[]){
      if(a.evidence_source!=='platform_submission'||a.id.slice(-10)!==date)continue;
      const p=catalog?.problems.get(a.problem_key);if(!p||!SYNC_PLATFORMS.includes(p.platform)||typeof p.url!=='string')continue;
      const prior=items.get(a.problem_key),solved=a.outcome==='independent'||prior?.solved===true;
      items.set(a.problem_key,{platform:p.platform,date,problem_key:a.problem_key,url:p.url,title:p.title,solved});
    }
    const placement=(await getPreferences(db,learnerId)).start_point?.placement;
    for(const it of placement?.items??[]){
      if(!['solved','missed'].includes(it.answer)||!/^\d+$/.test(String(it.problem_id))||!it.at||seoulDate(new Date(it.at))!==date)continue;
      const key='baekjoon:'+it.problem_id,title=it.title??catalog?.problems.get(key)?.title??null;
      items.set(key,{platform:'baekjoon',date,problem_key:key,url:'https://www.acmicpc.net/problem/'+it.problem_id,title,solved:it.answer==='solved',failed:it.answer==='missed'});
    }
    return json({items:[...items.values()].sort((x,y)=>x.platform.localeCompare(y.platform)||x.problem_key.localeCompare(y.problem_key))});
  }
  // Problem-days known only from platform submissions: the rows S7 may append to <platform>/YY-MM-DD.md.
  if(path==='/api/local/submissions/log-candidates'&&method==='GET'){
    const {ledger,catalog}=await loadCatalog(),items=[];
    for(const a of ledger.attempts){
      if(a.evidence_source!=='platform_submission')continue;
      const p=catalog.problems.get(a.problem_key);
      if(!p||!SYNC_PLATFORMS.includes(p.platform)||typeof p.url!=='string')continue;   // gym/unknown problems stay out of the log (SC-7)
      items.push({platform:p.platform,date:a.id.slice(-10),problem_key:a.problem_key,url:p.url,title:p.title,solved:a.outcome==='independent'});
    }
    return json({items:items.sort((x,y)=>x.date.localeCompare(y.date)||x.problem_key.localeCompare(y.problem_key))});
  }
  if(path==='/api/local/daily-log/keys'&&method==='POST'){
    const input=await request.json();
    if(typeof input.path!=='string'||typeof input.source!=='string'||input.source.length>1_000_000)throw new Error('invalid daily log');
    return json({keys:dailyLogKeys(input.path,input.source,(await loadCatalog()).catalog)});
  }
  if(path==='/api/company/mock'&&method==='POST'){
    const input=await request.json(),{catalog,ledger}=await loadCatalog(),layer=await loadCompany(catalog);
    const preferences=await getPreferences(db,learnerId),focus=input.focus??preferences.mastery?.company_focus;
    if(!focus)throw new Error('select a company focus first');validateCompanyFocus(focus,layer);
    const rows=(await db.prepare('SELECT kind,local_date,payload FROM recommendation_snapshots WHERE learner_id=?').bind(learnerId).all()).results.map(r=>({...r,payload:JSON.parse(r.payload)}));
    const date=seoulDate(new Date()),scope=companyScope(layer,focus);
    const kind='company_mock-'+createHash('sha256').update(JSON.stringify([catalog.version,scope.company_id,scope.window,scope.layer_sha256])).digest('hex').slice(0,24);
    const existing=rows.find(r=>r.kind===kind&&r.local_date===date);
    const report=buildWeeklyReport({ledger,catalog,plans:rows.map(r=>r.payload).filter(p=>Array.isArray(p.slots)),weekStart:weekInfo(date).weekStart,preferences});
    if(existing)return json({...existing.payload,frozen:true});
    const record=companyMockContest({catalog,attempts:ledger.attempts,exposures:snapshotExposures(rows),weakConcepts:report.weaknesses.map(w=>w.concept),learnerId,date,mastery:normalizeMastery(preferences.mastery),scope,count:input.count??2,minutes:input.minutes??45});
    return json(await saveSnapshot(db,learnerId,kind,date,record),201);
  }
  if(path==='/api/company'||path.startsWith('/api/company/')){
    let context;try{context=await loadCatalog();}catch{return json({available:false,reason:'company data not available for this catalog version'});}
    const {catalog,ledger}=context,layer=await loadCompany(catalog);
    if(!layer?.available)return json({available:false,reason:layer?.reason??'company data not available for this catalog version'});
    const companyId=path==='/api/company'?null:decodeURIComponent(path.slice('/api/company/'.length));
    if(method==='GET')return json({available:true,...companySummary(layer,catalog,ledger.attempts,{companyId,window:searchParams.get('window')??'all'})});
  }
  // B8 Baekjoon lane. GET reads the local cache only; POST /refresh is the only path that calls solved.ac.
  // Explorer: Baekjoon search via solved.ac, POST only (explicit learner action). Marks problems already recorded.
  if(path==='/api/local/boj/search'&&method==='POST'){
    const body=await request.json().catch(()=>({})),{get,needs=null}=await solvedac();
    if(!get)return json({configured:false,needs,items:[],total:0});
    const {readLedger}=await import('./mastery/ledger.mjs');const attempts=(await readLedger(db,learnerId)).attempts??[];
    const recorded=new Set(attempts.filter(a=>String(a.problem_key).startsWith('baekjoon:')).map(a=>a.problem_key));
    try{
      const result=await searchBoj({get,cachePath:bojCachePath,query:body.query,tier:body.tier,tag:body.tag,page:body.page});
      const items=result.ids.map(id=>{const m=result.problems[id]??{};const concepts=problemConcepts(m);return {key:'baekjoon:'+id,platform:'baekjoon',title:m.title??id,url:'https://www.acmicpc.net/problem/'+id,
        difficulty_kind:'solvedac_level',difficulty_value:m.level,difficulty_label:m.level!=null?levelName(m.level):null,tags:concepts.length?concepts:m.tags??[],solved_count:m.solved_count,recorded:recorded.has('baekjoon:'+id)};});
      return json({configured:true,source:'solved.ac',query:result.query,page:result.page,page_size:result.page_size,total:result.total,added:result.added.map(id=>'baekjoon:'+id),has_more:result.page*result.page_size<result.total,items});
    }catch(error){return json({configured:true,error:publicError(error),items:[],total:0},502);}
  }
  if(['/api/local/boj','/api/local/boj/check-minutes','/api/local/boj/refresh','/api/local/boj/prefetch','/api/local/boj/prefetch/skip','/api/local/pick-skip'].includes(path)){
    const {readLedger}=await import('./mastery/ledger.mjs');const ledger=await readLedger(db,learnerId);
    let catalog;try{catalog=(await loadCatalog()).catalog;}catch{catalog=catalogFromData({});}
    const observations=deriveStudyObservations(ledger.attempts??[],catalog).observations;
    const prefs=await getPreferences(db,learnerId),profile=prefs.learner_profile??null,startPoint=prefs.start_point??null,{get,needs=null}=await solvedac();
    const solves=bojInputs(observations,{}).solves,counts=cache=>bojInputs(observations,cache).conceptCounts,today=seoulDate(new Date());
    const first=firstRecords(ledger.attempts??[],catalog),records=bojRecords(withSkips(first,skips(ledger),catalog),{catalog,profile});
    const learner={solves,records,profile,startPoint,pace:recentPace(first,today)};
    const others=otherProblems({catalog,profile,attempts:ledger.attempts??[]});
    const monthPlan=cache=>{
      const level=bojLevelV4({...learner,cache:cache.problems}),everyType=Boolean(examPlan({date:today,profile}));
      const survey=monthSurvey({profile,everyType}),run=unfinishedMonth(cache.prefetch,survey);
      return {level,survey,plan:prefetchPlan({level:run?.level??level.level,purpose:profile?.purpose??null,conceptCounts:counts(cache),everyType,
        elsewhere:(lo,hi,n)=>filledElsewhere(others,lo,hi,n)})};
    };
    const cooldown=prefs.mastery?.cooldown_days??30,passed=skippedPicks(ledger,today,catalog,cooldown).map(k=>k.replace(/^baekjoon:/,''));
    const laneOf=cache=>bojRecommendations({...learner,cache,conceptCounts:counts(cache),date:today,exclude:passed,others});
    // 어려워서 넘길래요 (R54). GET: is the open problem a recommendation that can be passed over? POST: pass it over.
    if(path==='/api/local/pick-skip'){
      const input=method==='POST'?await request.json():{url:searchParams.get('url')};
      if(!['GET','POST'].includes(method)||typeof input?.url!=='string'||Object.keys(input).some(k=>!['url','minutes'].includes(k)))return json({error:'invalid skip request'},400);
      const from=seoulDate(new Date(Date.now()-SKIP_DAYS*864e5));
      const rows=(await db.prepare("SELECT kind,local_date,payload FROM recommendation_snapshots WHERE learner_id=? AND kind LIKE 'journal-%' AND local_date>=?")
        .bind(learnerId,from).all()).results.map(r=>({...JSON.parse(r.payload),date:r.local_date,snapshot_id:r.kind}));
      rows.sort((a,b)=>a.date.localeCompare(b.date)||String(a.prepared_at??'').localeCompare(String(b.prepared_at??'')));
      const pick=skippablePick({url:input.url,plans:rows,listed:laneOf(loadBojCache(bojCachePath)).candidates,ledger,catalog,date:today,days:cooldown});
      if(method==='GET')return json({can_skip:Boolean(pick),counts_in_level:Boolean(pick)&&passCounts(pick.problem_key,{catalog,profile})});
      if(!pick)return json({error:'not a recommendation that can be skipped'},409);
      const entry=skipEntry({learnerId,pick,minutes:input.minutes??null,id:'skip-'+randomUUID(),at:new Date().toISOString()});
      await appendLedger(db,learnerId,{practice_feedback:[entry]});
      return json({problem_key:pick.problem_key});
    }
    if(method==='GET'&&path==='/api/local/boj'){
      const cache=loadBojCache(bojCachePath),{plan,survey}=monthPlan(cache);
      const [{drawTickets},{profilePolicy},{defaultConfig}]=await Promise.all([import('./mastery/draw-tickets.mjs'),import('./mastery/engine-1.mjs'),
        import('./mastery/engine-config.mjs')]);
      const policy=profilePolicy(profile,defaultConfig);
      const markedFrom=await firstMarkedPlanDay(db,learnerId);
      const draws=drawTickets({observations,records:learner.records,markedFrom,cache:cache.problems??{},profile,startPoint,catalog,ratings:ratingsOfAccounts(ledger.rating_observations,prefs.platform_accounts),
        selfRatings:policy.self_ratings,crossPriors:policy.cross_priors,today});
      return json({configured:Boolean(get),needs,solves:solves.length,...laneOf(cache),draws,platform_scope:profile?.platform_scope??'all',
        month:{concepts:plan.concepts.length,problems:plan.problems,fetched:cache.prefetch??null,skipped_at:cache.month_skipped_at??null,next_at:monthOpensOn({last:cache.prefetch,plan,survey})}});
    }
    // Minutes after which the timer asks whether to go on: the learner's own limit for the tier (own: true, R53), or the app's
    // times. The level is not returned, so a hidden difficulty stays hidden.
    if(method==='GET'&&path==='/api/local/boj/check-minutes'){
      const cache=loadBojCache(bojCachePath),level=cache.problems[searchParams.get('id')]?.level,own=timeLimitOf(prefs.time_limits,level);
      if(own!==null)return json({minutes:own?[own]:[],own:true});
      return json({minutes:checkMinutes(level>0?level-bojLevelV4({...learner,cache:cache.problems}).level:0,profile?.purpose)});
    }
    if(method==='POST'&&path==='/api/local/boj/prefetch/skip'){await skipMonth({cachePath:bojCachePath});return json({ok:true});}
    // 한 달치 백준 문제 받기: the plan follows the learner's estimated level and recorded concepts; the screen calls this
    // repeatedly to show progress (each call runs the next few solved.ac searches). A month fetched less than four weeks ago is
    // refused here, so no way of asking gets past the button (R57).
    if(method==='POST'&&path==='/api/local/boj/prefetch'){
      if(!get)return json({configured:false,needs});
      const {plan,survey}=monthPlan(loadBojCache(bojCachePath));
      try{const result=await prefetchBoj({get,cachePath:bojCachePath,plan,survey,solvedIds:solves.map(s=>s.id)});
        return json({configured:true,...result,tier:plan.tier,level:{level:plan.level,name:levelName(plan.level)},concepts:plan.concepts.length,target:plan.problems});}
      catch(error){return json({configured:true,error:publicError(error)},502);}
    }
    if(method==='POST'&&path==='/api/local/boj/refresh'){
      if(!get&&needs==='signin')return json({configured:false,needs,error:SOLVEDAC_ERRORS.signin});
      if(bojRefreshRunning)return json({error:'BOJ refresh already running'},409);
      bojRefreshRunning=true;
      try{
        const result=await refreshBojLane({...learner,others,get,cachePath:bojCachePath,conceptCounts:counts});
        return json({configured:true,solves:solves.length,...laneOf(loadBojCache(bojCachePath)),calls:result.calls});
      }finally{bojRefreshRunning=false;}
    }
  }
  if(path==='/api/preferences'&&method==='PUT'){
    const input=await request.json();
    if(input?.mastery?.company_focus){const {catalog}=await loadCatalog();validateCompanyFocus(input.mastery.company_focus,await loadCompany(catalog));}
    return json(await putPreferences(db,learnerId,input));
  }
  return null;
}
