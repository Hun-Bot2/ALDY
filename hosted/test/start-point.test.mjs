import test from 'node:test';
import assert from 'node:assert/strict';
import {PLACEMENT,GAP_CATEGORIES,gapAtStart,levelCode,pastSolveSummary,placementPosterior,placementState,startPointLevel,normalizeStartPoint} from '../mastery/placement.mjs';
import {bojLevel} from '../mastery/boj-lane.mjs';
import {normalizeProfile,normalizePreferences} from '../core/preferences.mjs';
import {createStartPointService,startPointResponse} from '../local-start-point.mjs';
import {createDatabase} from './helpers/d1.mjs';

const T='2026-12-15T00:00:00.000Z';
const item=(id,level,answer)=>({problem_id:String(id),level,answer,at:T});

test('level codes follow solved.ac search syntax',()=>{
  assert.deepEqual([1,3,6,15,30].map(levelCode),['b5','b3','s5','g1','r1']);
  assert.throws(()=>levelCode(0));assert.throws(()=>levelCode(31));
});

test('past solves: levels summarised, start is the 75th percentile (owner 2026-12-20), unrated left out',()=>{
  const s=pastSolveSummary([0,1,2,2,3,3,3,4,5,6,9,15]);
  assert.deepEqual(s,{n:11,p25:2,median:3,p75:5,max:15});
  assert.deepEqual(pastSolveSummary([]),{n:0,p25:null,median:null,p75:null,max:null});
  assert.deepEqual(startPointLevel({past_solves:{handle:'a',...s,fetched_at:T}}),{level:5,source:'past_solves',n:11,median:3,max:15});
});

test('break at the start: the date of the last solve without AI help first, else break_length, else fixed none',()=>{
  const today='2026-12-20';
  assert.deepEqual(gapAtStart({last_unaided_solve:'2026-12-10',break_length:'gt1y'},today),{category:'none',source:'last_unaided_solve',days:10});
  assert.deepEqual(gapAtStart({last_unaided_solve:'2026-11-20'},today),{category:'1to6m',source:'last_unaided_solve',days:30});
  assert.deepEqual(gapAtStart({last_unaided_solve:'2025-12-20'},today),{category:'gt1y',source:'last_unaided_solve',days:365});
  // Blank date (the learner does not remember): the break_length answer is used as it is.
  assert.deepEqual(gapAtStart({break_length:'6to12m'},today),{category:'6to12m',source:'break_length'});
  // Both blank: fixed to no break.
  assert.deepEqual(gapAtStart({},today),{category:'none',source:'fixed_none'});
  assert.deepEqual(gapAtStart(null,today),{category:'none',source:'fixed_none'});
  // A future or malformed date is ignored.
  assert.deepEqual(gapAtStart({last_unaided_solve:'2027-01-01',break_length:'lt1m'},today),{category:'lt1m',source:'break_length'});
  assert.deepEqual(GAP_CATEGORIES,['none','lt1m','1to6m','6to12m','gt1y']);
  // Stored with the test; a bad value is refused; older tests without it stay valid.
  const pl={started_at:T,finished_at:null,prior_level:5,prior_source:'self_report',items:[],current:null};
  assert.deepEqual(normalizeStartPoint({placement:{...pl,gap:{category:'lt1m',source:'break_length'}}}).placement.gap,{category:'lt1m',source:'break_length'});
  assert.ok(normalizeStartPoint({placement:pl}).placement);
  assert.throws(()=>normalizeStartPoint({placement:{...pl,gap:{category:'2y',source:'break_length'}}}));
  assert.throws(()=>normalizeStartPoint({placement:{...pl,gap:{category:'none',source:'guess'}}}));
});

test('placement posterior: no answers keep the prior; a solve moves up, a miss down; easy/hard buttons count as solve/miss',()=>{
  assert.equal(placementPosterior(8,[]).level,8);
  assert.ok(placementPosterior(8,[item(1,8,'solved')]).mean>8);
  assert.ok(placementPosterior(8,[item(1,8,'missed')]).mean<8);
  assert.deepEqual(placementPosterior(8,[item(1,8,'too_easy')]),placementPosterior(8,[item(1,8,'solved')]));
  assert.deepEqual(placementPosterior(8,[item(1,8,'too_hard')]),placementPosterior(8,[item(1,8,'missed')]));
  // Repeated misses walk down; the next problem is the rounded posterior mean.
  const items=[];let level=8;for(let i=0;i<4;i++){items.push(item(100+i,level,'missed'));level=placementState({prior_level:8,items}).next_level;}
  assert.ok(level<=4,`level ${level}`);
});

test('placement state: may finish after 5, must after 8',()=>{
  const items=n=>Array.from({length:n},(_,i)=>item(i+1,5,i%2?'solved':'missed'));
  assert.deepEqual([4,5,8].map(n=>{const s=placementState({prior_level:5,items:items(n)});return [s.can_finish,s.done];}),[[false,false],[true,false],[true,true]]);
  assert.equal(PLACEMENT.min_items,5);assert.equal(PLACEMENT.max_items,8);
});

test('start level priority: recorded solves, then a finished placement, then past solves, then the survey',()=>{
  const placement={started_at:T,finished_at:T,prior_level:6,prior_source:'past_solves',current:null,items:Array.from({length:5},(_,i)=>item(i+1,6,'missed'))};
  const past={handle:'a',n:10,p25:6,median:8,p75:9,max:12,fetched_at:T};
  const profile={solvedac_tier:'silver1'};
  assert.equal(bojLevel({profile}).source,'self_report');
  assert.deepEqual([bojLevel({profile,startPoint:{past_solves:past}}).source,bojLevel({profile,startPoint:{past_solves:past}}).level],['past_solves',9]);
  const pl=bojLevel({profile,startPoint:{past_solves:past,placement}});assert.equal(pl.source,'placement');assert.ok(pl.level<6);
  assert.equal(bojLevel({profile,startPoint:{past_solves:past,placement:{...placement,finished_at:null}}}).source,'past_solves','an unfinished test does not count');
  const cache={1:{level:10},2:{level:10},3:{level:10}};
  assert.equal(bojLevel({solves:[{id:'1'},{id:'2'},{id:'3'}],cache,profile,startPoint:{past_solves:past,placement}}).source,'recorded_solves');
});

test('survey: truthful-answer consent, break length and last unaided solve date are optional and validated',()=>{
  const base={schema_version:1,purpose:'fundamentals',answered_at:T};
  const p=normalizeProfile({...base,truthful_consent:true,break_length:'1to6m',last_unaided_solve:'2026-10-01'});
  assert.deepEqual([p.truthful_consent,p.break_length,p.last_unaided_solve],[true,'1to6m','2026-10-01']);
  assert.ok(!('break_length' in normalizeProfile({...base,break_length:null})));
  for(const bad of [{break_length:'long'},{truthful_consent:'yes'},{last_unaided_solve:'2026-13-01'},{last_unaided_solve:'2026-12-16'}])
    assert.throws(()=>normalizeProfile({...base,...bad}),undefined,JSON.stringify(bad));
});

test('start point validation: levels, answers and the shown problem only',()=>{
  const ok={past_solves:{handle:'a_b',n:3,p25:1,median:2,p75:3,max:3,fetched_at:T},
    placement:{started_at:T,finished_at:null,prior_level:2,prior_source:'past_solves',items:[item(1000,2,'solved')],current:{problem_id:'1001',level:2,title:'A-B'}}};
  assert.deepEqual(normalizePreferences({start_point:ok}).start_point,ok);
  for(const bad of [{x:1},{past_solves:{...ok.past_solves,p25:31}},{past_solves:{...ok.past_solves,handle:'a b'}},
    {placement:{...ok.placement,items:[item(1000,2,'maybe')]}},{placement:{...ok.placement,current:{problem_id:'1',level:2,title:'t',statement:'x'}}},
    {placement:{...ok.placement,items:Array.from({length:9},(_,i)=>item(i+1,2,'solved'))}}])
    assert.throws(()=>normalizePreferences({start_point:bad}),undefined,JSON.stringify(bad));
});

// A solved.ac stand-in: `s@me` lists four past solves; level searches return ids level*1000+k.
function fakeSolvedAc(){
  const calls=[];
  const fetcher=async(url,init={})=>{
    const u=new URL(url);calls.push({path:u.pathname,q:u.searchParams.get('q'),headers:init.headers});
    if(u.pathname==='/api/v4/oauth/token')return Response.json({access_token:'at',refresh_token:'rt',expires_in:3600,scope:'profile solves'});
    if(u.pathname==='/api/v4/me')return Response.json({handle:'me'});
    if(u.pathname==='/api/v4/oauth/revoke')return Response.json({});
    if(u.pathname==='/api/v4/problems'){
      const q=u.searchParams.get('q');
      if(q==='s@me')return Response.json({total:4,page:1,pageSize:50,problems:[1,3,3,9].map((level,i)=>({problemId:1000+i,level}))});
      const level=['b','s','g','p','d','r'].indexOf(q[1])*5+(6-Number(q[2]));
      return Response.json({total:20,problems:Array.from({length:20},(_,k)=>k+1).map(k=>({problemId:level*1000+k,level,titles:[{language:'ko',title:`P${level}-${k}`}]}))});
    }
    return new Response('{}',{status:404});
  };
  return {calls,fetcher};
}

test('server: sign in with the user key, import past solves, run a placement test to the end',async t=>{
  const db=createDatabase();t.after(()=>db.close());
  const {calls,fetcher}=fakeSolvedAc();let clock=0;
  const callback=async({onListening})=>{onListening(47823);await new Promise(r=>setTimeout(r,5));return {code:'c',state:session.state};};
  let session;
  const service=createStartPointService({keyLoader:async()=>({id:'cid',secret:'sec'}),fetcher,now:()=>new Date(Date.parse(T)+1000*clock++),
    callback:opts=>callback({onListening:port=>{opts.onListening(port);session=new URL(signinUrl??'http://x').searchParams;}})});
  let signinUrl=null;
  const call=async(path,method='GET',body)=>{
    const r=await startPointResponse(new Request('http://local'+path,{method,...(body?{body:JSON.stringify(body)}:{})}),{db,learnerId:'owner',service});return [r.status,await r.json()];};
  // Before sign-in, nothing to import.
  assert.equal((await call('/api/start-point/import','POST'))[0],409);
  const [, begin]=await call('/api/start-point/signin','POST');signinUrl=begin.authorizeUrl;
  const url=new URL(begin.authorizeUrl);assert.equal(url.origin+url.pathname,'https://solved.ac/oauth/authorize');
  assert.equal(url.searchParams.get('redirect_uri'),'http://localhost:47823/oauth/solvedac/callback');
  session={state:url.searchParams.get('state')};
  await new Promise(r=>setTimeout(r,30));
  const [, acct]=await call('/api/start-point');assert.deepEqual([acct.account.signedIn,acct.account.handle],[true,'me']);
  // Import: levels only, start at the 75th percentile.
  const [, imported]=await call('/api/start-point/import','POST');
  assert.deepEqual([imported.past_solves.n,imported.past_solves.p25,imported.past_solves.median,imported.start_level.source,imported.start_level.level],[4,1,3,'past_solves',3]);
  assert.ok(calls.filter(c=>c.path==='/api/v4/problems').every(c=>c.headers['x-client-secret']==='sec'),'search uses the user key');
  // Placement: starts at the start level, excludes the learner's solves, ends at 8.
  let [, st]=await call('/api/start-point/placement/start','POST');
  assert.deepEqual([st.placement.prior_level,st.placement.current.level],[3,3]);
  assert.deepEqual(st.placement.gap,{category:'none',source:'fixed_none'},'no survey answers: fixed to no break');
  assert.equal(calls.at(-1).q,'*b3 -s@me');
  assert.equal((await call('/api/start-point/placement/finish','POST'))[0],409,'not before 5');
  for(let i=0;i<8;i++){const [code,body]=await call('/api/start-point/placement/answer','POST',{answer:i<4?'missed':'too_easy'});assert.equal(code,200,JSON.stringify(body));st=body;}
  assert.equal(st.placement.items.length,8);assert.ok(st.placement.finished_at);assert.equal(st.placement.current,null);
  assert.equal(new Set(st.placement.items.map(i=>i.problem_id)).size,8,'no problem twice');
  assert.equal(st.start_level.source,'placement');
  assert.equal((await call('/api/start-point/placement/answer','POST',{answer:'solved'}))[0],409);
  // Skipping is remembered next to the other answers; an import cut at the page limit is stored too.
  const [skipCode,skipped]=await call('/api/start-point/placement/skip','POST');
  assert.equal(skipCode,200);assert.ok(skipped.placement_skipped_at);assert.ok(skipped.past_solves);
  const cut={past_solves:{...skipped.past_solves,truncated_from:6000}};
  assert.equal(normalizePreferences({start_point:cut}).start_point.past_solves.truncated_from,6000);
  // Removing the test falls back to past solves.
  const [, removed]=await call('/api/start-point/placement','DELETE');assert.equal(removed.start_level.source,'past_solves');
  // Sign-out revokes and forgets the handle.
  const [, out]=await call('/api/start-point/signout','POST');assert.equal(out.account.signedIn,false);
});

test('without a stored key and without the relay: not configured, sign-in refused',async t=>{
  const db=createDatabase();t.after(()=>db.close());
  const service=createStartPointService({keyLoader:async()=>null,relayUrl:null});
  const r=await startPointResponse(new Request('http://local/api/start-point'),{db,learnerId:'owner',service});
  assert.equal((await r.json()).account.configured,false);
  const s=await startPointResponse(new Request('http://local/api/start-point/signin',{method:'POST'}),{db,learnerId:'owner',service});
  assert.equal(s.status,409);
});
