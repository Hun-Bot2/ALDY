// Roadmap X5 (docs/direction.md section 6.1): getting started for a returning Baekjoon learner, in the desktop app.
// - solved.ac sign-in with the user's own app key (direct mode, PKCE, localhost callback 47823–47825; no relay).
// - Import of past Baekjoon solves (`s@handle`, levels only, no dates): stored as a level summary, never as solves.
// - Optional placement test: problems at the current estimate, up on a solve, down on a miss (hosted/mastery/placement.mjs).
// Every solved.ac call runs only on an explicit learner action (solved.ac developer terms 7.2). Problem statements are
// never fetched; a placement problem opens in the in-app Baekjoon view.
import {getPreferences,putPreferences} from './core/store.mjs';
import {createSolvedAcClient,waitForCallback,fileStore} from './solvedac.mjs';
import {solvedAcKeyFromStores,createSolvedAcFetch} from './solvedac-boj.mjs';
import {bojLevel,levelName} from './mastery/boj-lane.mjs';
import {PLACEMENT,levelCode,pastSolveSummary,placementState,startPointLevel} from './mastery/placement.mjs';

// Imports stop after this many result pages (50 problems each, 5,000 problems), to bound the calls one click makes.
export const MAX_IMPORT_PAGES=100;
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8'}});
const memoryStore=()=>{const m=new Map();return {get:async k=>m.get(k)??null,set:async(k,v)=>{m.set(k,v);},delete:async k=>{m.delete(k);}};};

/** One service per local server: keeps the pending sign-in between the start request and the browser callback. */
export function createStartPointService({tokenPath=null,keyLoader=solvedAcKeyFromStores,fetcher=fetch,callback=waitForCallback,now=()=>new Date()}={}){
  const store=tokenPath?fileStore(tokenPath):memoryStore();
  let signIn={status:'idle',error:null};
  async function client(){
    const key=await keyLoader();
    return key?createSolvedAcClient({config:{mode:'direct',clientId:key.id,clientSecret:key.secret},store,fetcher}):null;
  }
  async function search(){const key=await keyLoader();return key?createSolvedAcFetch({env:{SOLVED_AC_CLIENT_ID:key.id,SOLVED_AC_CLIENT_SECRET:key.secret},fetcher}):null;}
  async function account(){
    const c=await client();if(!c)return {configured:false,signedIn:false,handle:null,sign_in:signIn};
    const s=await c.status();return {configured:true,signedIn:s.signedIn,handle:s.handle,sign_in:signIn};
  }
  async function beginSignIn(){
    const c=await client();if(!c)throw Object.assign(new Error('solved.ac 키를 먼저 저장하세요.'),{status:409});
    if(signIn.status==='waiting')return {authorizeUrl:signIn.authorizeUrl};
    let session;
    const listening=new Promise((resolve,reject)=>{
      callback({onListening:port=>{session=c.beginSignIn({port});resolve(session);}})
        .then(({code,state})=>c.completeSignIn({code,state,expectedState:session.state,verifier:session.verifier,redirect_uri:session.redirect_uri}))
        .then(r=>{signIn={status:'done',error:null,handle:r.handle};},e=>{signIn={status:'error',error:e.message};reject(e);});
    });
    await listening;
    signIn={status:'waiting',error:null,authorizeUrl:session.authorizeUrl};
    return {authorizeUrl:session.authorizeUrl};
  }
  async function signOut(){const c=await client();if(c)await c.signOut();signIn={status:'idle',error:null};return {signedIn:false};}
  async function importPastSolves(){
    const a=await account(),get=await search();
    if(!a.signedIn||!a.handle||!get)throw Object.assign(new Error('solved.ac에 로그인한 뒤 가져올 수 있어요.'),{status:409});
    const levels=[];let total=null,page=1;
    for(;page<=MAX_IMPORT_PAGES;page++){
      const data=await get('/problems',{q:'s@'+a.handle,sort:'id',direction:'asc',page});
      const rows=data.problems??data.items??[];total=data.total??total;
      for(const p of rows)levels.push(p.level);
      if(!rows.length||levels.length>=(total??0))break;
    }
    return {handle:a.handle,...pastSolveSummary(levels),fetched_at:now().toISOString(),...(total!=null&&levels.length<total?{truncated_from:total}:{})};
  }
  async function pickProblem(level,handle,exclude){
    const get=await search();if(!get)throw Object.assign(new Error('solved.ac 키를 먼저 저장하세요.'),{status:409});
    const data=await get('/problems',{q:`*${levelCode(level)}`+(handle?` -s@${handle}`:''),sort:'solved',direction:'desc'});
    const p=(data.problems??data.items??[]).find(p=>!exclude.has(String(p.problemId)));
    if(!p)throw Object.assign(new Error('이 레벨에서 고를 문제가 없어요.'),{status:502});
    return {problem_id:String(p.problemId),level,title:p.titles?.find(t=>t.language==='ko')?.title??p.titles?.[0]?.title??p.titleKo??null};
  }
  return {account,beginSignIn,signOut,importPastSolves,pickProblem,now};
}

function view(prefs,account){
  const start=prefs.start_point??{},pl=start.placement??null;
  const level=startPointLevel(start);
  return {account,past_solves:start.past_solves??null,placement_skipped_at:start.placement_skipped_at??null,
    placement:pl?{...pl,state:placementState(pl)}:null,start_level:level?{...level,name:levelName(level.level)}:null,limits:PLACEMENT};
}

export async function startPointResponse(request,{db,learnerId,service}){
  const {pathname:path}=new URL(request.url),method=request.method;
  if(!path.startsWith('/api/start-point'))return null;
  try{
    const prefs=await getPreferences(db,learnerId),start=prefs.start_point??{};
    const save=async next=>view(await putPreferences(db,learnerId,{start_point:next}),await service.account());
    if(path==='/api/start-point'&&method==='GET')return json(view(prefs,await service.account()));
    if(path==='/api/start-point/signin'&&method==='POST')return json(await service.beginSignIn());
    if(path==='/api/start-point/signout'&&method==='POST'){await service.signOut();return json(view(prefs,await service.account()));}
    if(path==='/api/start-point/import'&&method==='POST')return json(await save({...start,past_solves:await service.importPastSolves()}));
    if(path==='/api/start-point/past-solves'&&method==='DELETE'){const {past_solves:_,...rest}=start;return json(await save(rest));}
    if(path==='/api/start-point/placement/start'&&method==='POST'){
      // The test starts where recommendations would start without it: past solves (25th percentile), else the survey.
      const {placement:_,...withoutPlacement}=start,account=await service.account();
      const prior=bojLevel({profile:prefs.learner_profile??null,startPoint:withoutPlacement});
      const current=await service.pickProblem(prior.level,account.handle,new Set());
      return json(await save({...withoutPlacement,placement:{started_at:service.now().toISOString(),finished_at:null,prior_level:prior.level,prior_source:prior.source,items:[],current}}));
    }
    if(path==='/api/start-point/placement/answer'&&method==='POST'){
      const body=await request.json().catch(()=>({})),pl=start.placement;
      if(!pl?.current||pl.finished_at)return json({error:'진행 중인 배치 테스트가 없어요.'},409);
      if(!['solved','missed','too_easy','too_hard'].includes(body.answer))return json({error:'invalid answer'},400);
      const items=[...pl.items,{problem_id:pl.current.problem_id,level:pl.current.level,answer:body.answer,at:service.now().toISOString()}];
      const next={...pl,items,current:null},state=placementState(next);
      if(state.done)next.finished_at=service.now().toISOString();
      else{const account=await service.account();next.current=await service.pickProblem(state.next_level,account.handle,new Set(items.map(i=>i.problem_id)));}
      return json(await save({...start,placement:next}));
    }
    if(path==='/api/start-point/placement/finish'&&method==='POST'){
      const pl=start.placement;
      if(!pl||(pl.items?.length??0)<PLACEMENT.min_items)return json({error:`최소 ${PLACEMENT.min_items}문제를 풀어야 끝낼 수 있어요.`},409);
      return json(await save({...start,placement:{...pl,current:null,finished_at:pl.finished_at??service.now().toISOString()}}));
    }
    if(path==='/api/start-point/placement/skip'&&method==='POST')return json(await save({...start,placement_skipped_at:service.now().toISOString()}));
    if(path==='/api/start-point/placement'&&method==='DELETE'){const {placement:_,...rest}=start;return json(await save(rest));}
  }catch(error){return json({error:error.message},error.status??502);}
  return json({error:'not found'},404);
}
