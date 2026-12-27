// Roadmap X5 (docs/direction.md section 6.1): getting started for a returning Baekjoon learner, in the desktop app.
// - solved.ac sign-in (PKCE, localhost callback 47823–47825) with the user's own app key, or through ALDY's relay.
// - Import of past Baekjoon solves (`s@handle`, levels only, no dates): stored as a level summary, never as solves.
// - Optional placement test: problems at the current estimate, up on a solve, down on a miss (hosted/mastery/placement.mjs).
// Every solved.ac call runs only on an explicit learner action (solved.ac developer terms 7.2). Problem statements are
// never fetched; a placement problem opens in the in-app Baekjoon view.
import {getPreferences,putPreferences} from './core/store.mjs';
import {createSolvedAcClient,waitForCallback,fileStore} from './solvedac.mjs';
import {publicError} from './public-error.mjs';
import {seoulDate} from './core/seoul-date.mjs';
import {solvedAcKeyFromStores,createSolvedAcFetch,createRelayFetch,SOLVEDAC_ERRORS} from './solvedac-boj.mjs';
import {USER_LIMIT,ACTION_COST,BLOCK,OWN_KEY_LIMIT} from './core/relay-limits.mjs';
import {bojLevel,levelName} from './mastery/boj-lane.mjs';
import {ratingStart} from './mastery/boj-lane-v4.mjs';
import {PLACEMENT,gapAtStart,levelCode,pastSolveSummary,placementState,startPointLevel} from './mastery/placement.mjs';

// Above this many result pages (50 problems each) the import asks for the number of solves per level instead: 30 small
// searches, whatever the size, so one click never costs more than 31.
export const MAX_IMPORT_PAGES=30;
// ALDY's relay (deploy/solvedac-relay, docs/product.md R43, R44): solved.ac sign-in without a key of one's own, and the
// feedback a learner chose to send. A key of one's own still goes straight to solved.ac. SOLVED_AC_RELAY_URL overrides it
// in development; an empty value turns the relay off.
export const RELAY_URL='https://aldy-relay.hun-bot.workers.dev';
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8'}});
const memoryStore=()=>{const m=new Map();return {get:async k=>m.get(k)??null,set:async(k,v)=>{m.set(k,v);},delete:async k=>{m.delete(k);}};};

/** One service per local server: keeps the pending sign-in between the start request and the browser callback, and one
 *  client per way of connecting, because a refresh token used twice ends the sign-in. */
export function createStartPointService({tokenPath=null,keyLoader=solvedAcKeyFromStores,relayUrl=process.env.SOLVED_AC_RELAY_URL!==undefined?process.env.SOLVED_AC_RELAY_URL.trim():RELAY_URL,
  fetcher=fetch,callback=waitForCallback,now=()=>new Date()}={}){
  const store=tokenPath?fileStore(tokenPath):memoryStore(),relay=relayUrl?.replace(/\/$/,'')||null;
  let signIn={status:'idle',error:null},usage=null,ownRate=null,relayClientId=null,kept={};
  const own=key=>createSolvedAcClient({config:{mode:'direct',clientId:key.id,clientSecret:key.secret},store,fetcher});
  // A saved key is used first, unless the learner chose ALDY's sign-in. Both sign-ins are kept, so switching back needs no new one.
  const way=async()=>await store.get('way');
  const ownKey=async()=>relay&&await way()==='aldy'?null:keyLoader();
  async function client(){
    const key=await ownKey(),id=key?'own:'+key.id+':'+key.secret:relay;
    if(!id)return null;
    if(kept.id!==id)kept={id,key,client:key?own(key):createSolvedAcClient({config:{mode:'relay',clientId:relayClientId??'unknown',relay},store,fetcher,onUsage:u=>{usage={...usage,...u};}})};
    return kept;
  }
  /** {get, needs}: how to ask solved.ac now, or what is missing ('key' or 'signin'). */
  async function search(){
    const c=await client();if(!c)return {get:null,needs:'key'};
    const onRate=r=>{ownRate={...r,key:c.key.id};};
    if(c.key)return {get:createSolvedAcFetch({env:{SOLVED_AC_CLIENT_ID:c.key.id,SOLVED_AC_CLIENT_SECRET:c.key.secret},fetcher,onRate}),needs:null};
    if(!(await c.client.status()).signedIn)return {get:null,needs:'signin'};
    return {get:createRelayFetch({client:c.client,usage:()=>usage,now:()=>now().getTime()}),needs:null};
  }
  async function account(){
    const c=await client(),way_chosen=await way(),now_used={relay:Boolean(relay),mode:c?(c.key?'own_key':'aldy'):null,way:way_chosen,
      limits:{user:USER_LIMIT,costs:ACTION_COST,block:BLOCK,own:OWN_KEY_LIMIT}};
    if(!c)return {...now_used,configured:false,ready:false,signedIn:false,handle:null,usage:null,sign_in:signIn};
    const s=await c.client.status();
    return {...now_used,configured:true,ready:Boolean(c.key)||s.signedIn,signedIn:s.signedIn,handle:s.handle,usage:!c.key&&s.signedIn?usage:null,
      own_usage:c.key&&ownRate?.key===c.key.id?{limit:ownRate.limit,remaining:ownRate.remaining,at:ownRate.at}:null,sign_in:signIn};
  }
  /** 'aldy' or 'own': which of the two asks solved.ac from now on. Nothing is deleted. */
  async function chooseWay(next){
    if(!['aldy','own'].includes(next)||(next==='aldy'&&!relay))throw Object.assign(new Error('invalid solved.ac way'),{status:400});
    await store.set('way',next);if(signIn.status!=='waiting')signIn={status:'idle',error:null};
  }
  /** Asks the relay what is left. Only when the learner opens the solved.ac settings or presses the button there. */
  async function refreshUsage(){const c=await client();if(c&&!c.key&&(await c.client.status()).signedIn)await c.client.usage();}
  async function beginSignIn(){
    if(signIn.status==='waiting')return {authorizeUrl:signIn.authorizeUrl};
    if(relay&&!relayClientId&&!(await ownKey())){
      const r=await Promise.resolve(fetcher(relay+'/config')).catch(()=>null),config=r?.ok?await r.json().catch(()=>null):null;
      if(typeof config?.client_id!=='string')throw Object.assign(new Error(SOLVEDAC_ERRORS.offline),{status:502});
      relayClientId=config.client_id;kept={};
    }
    const c=(await client())?.client;if(!c)throw Object.assign(new Error('solved.ac 키를 먼저 저장하세요.'),{status:409});
    let session;
    const listening=new Promise((resolve,reject)=>{
      callback({onListening:port=>{session=c.beginSignIn({port});resolve(session);},expectedState:()=>session.state})
        .then(({code,state})=>c.completeSignIn({code,state,expectedState:session.state,verifier:session.verifier,redirect_uri:session.redirect_uri}))
        .then(r=>{signIn={status:'done',error:null,handle:r.handle};},e=>{signIn={status:'error',error:e.message};reject(e);});
    });
    await listening;
    signIn={status:'waiting',error:null,authorizeUrl:session.authorizeUrl};
    return {authorizeUrl:session.authorizeUrl};
  }
  async function signOut(){const c=await client();if(c)await c.client.signOut();usage=null;signIn={status:'idle',error:null};return {signedIn:false};}
  async function importPastSolves(){
    const a=await account(),{get}=await search();
    if(!a.signedIn||!a.handle||!get)throw Object.assign(new Error('solved.ac에 로그인한 뒤 가져올 수 있어요.'),{status:409});
    const ask=(q,page=1)=>get('/problems',{q,sort:'id',direction:'asc',page}),count=d=>d.total??d.count??0;
    const first=await ask('s@'+a.handle),levels=(first.problems??first.items??[]).map(p=>p.level),total=count(first);
    const pages=Math.ceil(total/50);
    if(pages<=MAX_IMPORT_PAGES)for(let page=2;page<=pages;page++){
      const data=await ask('s@'+a.handle,page),rows=data.problems??data.items??[];
      if(!rows.length)break;for(const p of rows)levels.push(p.level);
    }
    else{levels.length=0;for(let level=1;level<=30;level++)levels.push(...Array(count(await ask(`s@${a.handle} *${levelCode(level)}`))).fill(level));}
    return {handle:a.handle,...pastSolveSummary(levels),fetched_at:now().toISOString()};
  }
  async function pickProblem(level,handle,exclude){
    const {get,needs}=await search();
    if(!get)throw Object.assign(new Error(needs==='signin'?SOLVEDAC_ERRORS.signin:'solved.ac 키를 먼저 저장하세요.'),{status:409});
    const data=await get('/problems',{q:`*${levelCode(level)}`+(handle?` -s@${handle}`:''),sort:'solved',direction:'desc'});
    const p=(data.problems??data.items??[]).find(p=>!exclude.has(String(p.problemId)));
    if(!p)throw Object.assign(new Error('이 레벨에서 고를 문제가 없어요.'),{status:502});
    return {problem_id:String(p.problemId),level,title:p.titles?.find(t=>t.language==='ko')?.title??p.titles?.[0]?.title??p.titleKo??null};
  }
  // Only ALDY's own sign-in: a token from the learner's own key belongs to another app, and the relay cannot check it.
  async function feedbackToken(){const c=await client();if(!c||c.key||!(await c.client.status()).signedIn)return null;return c.client.accessToken();}
  return {account,search,chooseWay,refreshUsage,beginSignIn,signOut,importPastSolves,pickProblem,now,relayUrl:relay,feedbackToken};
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
    if(path==='/api/start-point/usage'&&method==='POST'){await service.refreshUsage();return json(view(prefs,await service.account()));}
    if(path==='/api/start-point/way'&&method==='POST'){await service.chooseWay((await request.json().catch(()=>null))?.way);return json(view(prefs,await service.account()));}
    if(path==='/api/start-point/signin'&&method==='POST')return json(await service.beginSignIn());
    if(path==='/api/start-point/signout'&&method==='POST'){await service.signOut();return json(view(prefs,await service.account()));}
    if(path==='/api/start-point/import'&&method==='POST')return json(await save({...start,past_solves:await service.importPastSolves()}));
    if(path==='/api/start-point/past-solves'&&method==='DELETE'){const {past_solves:_,...rest}=start;return json(await save(rest));}
    if(path==='/api/start-point/placement/start'&&method==='POST'){
      // The test starts where recommendations would start without it: past solves (75th percentile), else the survey.
      const {placement:_,...withoutPlacement}=start,account=await service.account();
      const profile=prefs.learner_profile??null,prior=ratingStart(bojLevel({profile,startPoint:withoutPlacement}),profile);
      const current=await service.pickProblem(prior.level,account.handle,new Set());
      const started=service.now().toISOString(),gap=gapAtStart(profile,seoulDate(service.now()));
      return json(await save({...withoutPlacement,placement:{started_at:started,finished_at:null,prior_level:prior.level,prior_source:prior.source,items:[],current,gap}}));
    }
    if(path==='/api/start-point/placement/answer'&&method==='POST'){
      const body=await request.json().catch(()=>({})),pl=start.placement;
      if(!pl?.current||pl.finished_at)return json({error:'진행 중인 배치 테스트가 없어요.'},409);
      if(!['solved','missed','too_easy','too_hard'].includes(body.answer))return json({error:'invalid answer'},400);
      const items=[...pl.items,{problem_id:pl.current.problem_id,level:pl.current.level,title:pl.current.title??null,answer:body.answer,at:service.now().toISOString()}];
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
  }catch(error){return json({error:publicError(error)},error.status??502);}
  return json({error:'not found'},404);
}
