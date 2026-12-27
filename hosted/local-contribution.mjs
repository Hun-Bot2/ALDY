// Sending recommendation feedback (docs/product.md R24, R44), on the learner's computer. Nothing leaves without consent
// under the current notice and a press of "보내기" after the month's preview. The participant id and its secret are made
// here and kept next to the database (0600). The relay checks a GitHub or solved.ac account once and ties it to them;
// after that a bundle goes out with the secret alone. The app's GitHub token, which can write repositories, is never used
// here: GitHub is asked through a separate app without permissions, on the relay.
import {readFile,writeFile,rm,chmod} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {appendLedger,listEntries,FEEDBACK_NOTICE_VERSION} from './mastery/side-ledger.mjs';
import {readLedger} from './mastery/ledger.mjs';
import {feedbackConsent,consentEntry} from './mastery/recommendation-feedback.mjs';
import {skips} from './mastery/pick-skip.mjs';
import {contributionItems,duePeriods,checkBundle,CONTRIBUTION_SCHEMA} from './core/contribution.mjs';
import {seoulDate} from './core/policy.mjs';

const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
const nextMonth=p=>{const [y,m]=p.split('-').map(Number);return m===12?`${y+1}-01-01`:`${y}-${String(m+1).padStart(2,'0')}-01`;};
// A solve counts as following a recommendation for this long.
const ASK_DAYS=30;
const itemKey=i=>`${i.date}|${i.problem}`;

// solvedacToken: the token of ALDY's own solved.ac sign-in, or null.
export function createContributionService({db,learnerId,path=null,relayUrl=null,fetcher=fetch,now=()=>new Date(),solvedacToken=async()=>null}) {
  const relay=relayUrl?.replace(/\/$/,'')||null;
  let memory=null,github=null;
  async function load() {
    if (!path) return memory ?? {participant:null,secret:null,sent:[]};
    try { return JSON.parse(await readFile(path,'utf8')); } catch { return {participant:null,secret:null,sent:[]}; }
  }
  async function save(state) {
    if (!path) { memory=state; return; }
    await writeFile(path,JSON.stringify(state),{mode:0o600});await chmod(path,0o600);
  }
  async function consent() {
    const entries=await listEntries(db,'recommendation_feedback',learnerId),c=feedbackConsent(entries);
    // Consent given before sending existed (notice 1) covered this computer only: it is asked again.
    return {entries,consent:c,current:c?.state==='granted' && c.notice_version>=FEEDBACK_NOTICE_VERSION};
  }
  const post=(route,body,headers={})=>Promise.resolve().then(()=>fetcher(relay+route,{method:'POST',
    headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)})).catch(()=>null);
  // The relay's daily limits, as opposed to asking too fast: trying again today does not help.
  const full=async r=>r?.status===429 && ['ACCOUNT_FULL','CONTRIBUTIONS_FULL'].includes((await r.clone().json().catch(()=>null))?.error?.code);
  const identity=state=>({participant:state.participant,secret:state.secret});
  async function participant() {
    const state=await load();
    if (!state.participant) { state.participant=randomUUID();state.secret=randomBytes(32).toString('base64url');await save(state); }
    return state;
  }
  async function bound(service) { const state=await load();state.account=service;await save(state); }
  /** True once the relay knows an account for this participant. Uses the solved.ac sign-in when there is one. */
  async function checkAccount() {
    const state=await participant();
    if (state.account) return {ok:true};
    const token=await Promise.resolve().then(solvedacToken).catch(()=>null);
    if (!token) return {status:401,error:'SIGN_IN_REQUIRED'};
    const r=await post('/contribute/account',identity(state),{authorization:`Bearer ${token}`});
    if (r?.status===401) return {status:401,error:'SIGN_IN_REQUIRED'};
    if (await full(r)) return {status:429,error:'TRY_TOMORROW'};
    if (!r?.ok) return {status:502,error:'send failed'};
    await bound('solvedac');return {ok:true};
  }
  /** GitHub's device flow: a code to type at github.com/login/device. The relay asks and keeps no token. */
  async function githubStart() {
    if (!relay || !(await consent()).current) return {status:409,body:{error:'consent required'}};
    await participant();
    const r=await post('/contribute/github/start',{}),d=r?.ok ? await r.json().catch(()=>null) : null;
    if (!d?.device_code) return {status:502,body:{error:r?.status===503 ? 'GITHUB_OFF' : 'github failed'}};
    github={code:d.device_code,until:Date.now()+d.expires_in*1000};
    return {status:200,body:{user_code:d.user_code,verification_uri:d.verification_uri,interval:d.interval}};
  }
  async function githubCheck() {
    if (!github || Date.now()>github.until) { github=null;return {status:200,body:{state:'ended'}}; }
    const r=await post('/contribute/github/finish',{...identity(await participant()),device_code:github.code});
    if (r?.status===200) { github=null;await bound('github');return {status:200,body:{state:'done'}}; }
    if (await full(r)) { github=null;return {status:200,body:{state:'full'}}; }
    // 202: not typed yet. No answer or a limit: ask again later. Anything else ends this code.
    if (!r || r.status===202 || r.status===429 || r.status===502) return {status:200,body:{state:'waiting'}};
    github=null;return {status:200,body:{state:'ended'}};
  }
  async function plans() {
    const rows=(await db.prepare('SELECT kind,local_date,payload FROM recommendation_snapshots WHERE learner_id=? ORDER BY local_date,kind').bind(learnerId).all()).results;
    return rows.filter(r=>r.kind.startsWith('journal-')).map(r=>({...JSON.parse(r.payload),date:r.local_date,snapshot_id:r.kind}));
  }
  /** The months ready to send, each with its rows, for the preview. */
  async function preview() {
    const {entries,consent:c,current}=await consent(),state=await load();
    const base={relay:Boolean(relay),consent:c,current,sent:state.sent,participant:Boolean(state.participant),offer:false};
    if (!current || !relay) return {...base,due:[]};
    const consentDate=seoulDate(new Date(c.decided_at)),today=seoulDate(now()),periods=duePeriods({consentDate,today,sent:state.sent});
    if (!periods.length) return {...base,due:[]};
    const ledger=await readLedger(db,learnerId),all=await plans(),feedback=entries.filter(e=>e.payload?.kind==='feedback');
    // Titles are for the preview only: send() takes them out, and the relay would refuse them.
    const titles=new Map(all.flatMap(p=>(p.slots ?? []).map(sl=>[sl.problem_key,typeof sl.title==='string' ? sl.title.slice(0,120) : null])));
    const due=periods.map(period=>({period,items:contributionItems({plans:all,attempts:ledger.attempts,feedback,skipped:skips(ledger),
      since:period+'-01'<consentDate?consentDate:period+'-01',before:nextMonth(period)})
      .map(i=>({...i,title:titles.get(i.problem) ?? null}))}));
    // Shown by itself once per month; after 나중에 only settings opens it.
    return {...base,due,offer:due.some(d=>!(state.later ?? []).includes(d.period))};
  }
  async function later(periods) {
    const state=await load();
    state.later=[...new Set([...(state.later ?? []),...periods])].slice(-24);
    await save(state);
    return {status:200,body:{ok:true}};
  }
  /** Sends the chosen months without the rows the learner took out. A month with no rows left is marked done unsent. */
  async function send({periods,exclude=[],appVersion}) {
    const view=await preview();
    if (!view.current) return {status:409,body:{error:'consent required'}};
    const skip=new Set(exclude),results=[],chosen=view.due.filter(d=>periods.includes(d.period));
    // A month with every row taken out is closed here and needs no account.
    if (chosen.some(m=>m.items.some(i=>!skip.has(itemKey(i))))) {
      const account=await checkAccount();
      if (!account.ok) return {status:account.status,body:{error:account.error}};
    }
    const state=await load();
    for (const month of chosen) {
      const items=month.items.filter(i=>!skip.has(itemKey(i))).map(({title,...item})=>item),at=now().toISOString();
      if (!items.length) { state.sent.push({period:month.period,sent_at:at,items:0});results.push({period:month.period,items:0});continue; }
      const body={participant:state.participant,secret:state.secret,bundle_id:randomUUID(),schema_version:CONTRIBUTION_SCHEMA,period:month.period,app_version:appVersion,items};
      const problem=checkBundle(body);
      if (problem) return {status:400,body:{error:'invalid bundle: '+problem}};
      const r=await post('/contribute',body);
      // The relay no longer knows this participant (its records were deleted on request): check the account again.
      if (r?.status===401) { state.account=null;await save(state);return {status:401,body:{error:'SIGN_IN_REQUIRED',sent:results}}; }
      if (await full(r)) { await save(state);return {status:429,body:{error:'TRY_TOMORROW',sent:results}}; }
      if (!r?.ok) { await save(state);return {status:502,body:{error:'send failed',status:r?.status ?? null,sent:results}}; }
      state.sent.push({period:month.period,sent_at:at,items:items.length});results.push({period:month.period,items:items.length});
      await save(state);
    }
    await save(state);
    return {status:200,body:{sent:results}};
  }
  /** Stops taking part. What was sent is deleted on the relay first; if that fails nothing changes, so it can be pressed again. */
  async function withdraw() {
    const state=await load();
    if (state.participant && (state.account || state.sent.some(s=>s.items>0))) {
      if (!relay) return {status:502,body:{error:'relay unavailable'}};
      const r=await post('/contribute/withdraw',identity(state));
      if (!r?.ok) return {status:502,body:{error:'delete failed',status:r?.status ?? null}};
    }
    github=null;if (path) await rm(path,{force:true}); else memory=null;
    const at=now().toISOString();
    await appendLedger(db,learnerId,{recommendation_feedback:[consentEntry({learnerId,consent:'withdrawn',id:'rfc-'+randomUUID(),at})]});
    return {status:200,body:{consent:feedbackConsent(await listEntries(db,'recommendation_feedback',learnerId))}};
  }
  /** What to ask right after a solve: 'question' once per recommended problem, 'invite' before the learner has decided,
   *  null otherwise. The window keeps which ones it has shown. */
  async function ask(problem) {
    const {entries,consent:c,current}=await consent();
    if (!relay || (c && !current && c.state!=='granted')) return {ask:null};
    const since=seoulDate(new Date(now().getTime()-ASK_DAYS*864e5));
    const plan=(await plans()).filter(p=>p.date>=since && (p.slots ?? []).some(sl=>sl.problem_key===problem)).at(-1);
    if (!plan) return {ask:null};
    if (!current) return {ask:'invite'};
    if (entries.some(e=>e.payload?.kind==='feedback' && e.payload.problem_key===problem)) return {ask:null};
    const slot=plan.slots.find(sl=>sl.problem_key===problem);
    return {ask:'question',input:{snapshot_ref:plan.snapshot_id,problem_key:problem,slot_kind:slot.kind==='review' ? 'review' : 'slot',policy_version:plan.policy_bundle ?? null}};
  }
  return {preview,send,withdraw,later,githubStart,githubCheck,ask};
}

export async function contributionResponse(request,service) {
  const {pathname:path}=new URL(request.url),method=request.method;
  if (path==='/api/local/contribution' && method==='GET') return json(await service.preview());
  if (path==='/api/local/contribution/ask' && method==='GET') {
    const problem=new URL(request.url).searchParams.get('problem_key') ?? '';
    return /^[a-z]+:[A-Za-z0-9_-]{1,80}$/.test(problem) ? json(await service.ask(problem)) : json({error:'invalid request'},400);
  }
  if (path==='/api/local/contribution/github' && method==='POST') { const r=await service.githubStart();return json(r.body,r.status); }
  if (path==='/api/local/contribution/github/check' && method==='POST') { const r=await service.githubCheck();return json(r.body,r.status); }
  if (path==='/api/local/contribution/send' && method==='POST') {
    const input=await request.json().catch(()=>null);
    const ok=input && Object.keys(input).every(k=>['periods','exclude','app_version'].includes(k)) && Array.isArray(input.periods) &&
      input.periods.every(p=>/^\d{4}-\d{2}$/.test(p)) && (input.exclude===undefined || (Array.isArray(input.exclude) && input.exclude.every(x=>typeof x==='string' && x.length<200))) &&
      typeof input.app_version==='string';
    if (!ok) return json({error:'invalid request'},400);
    const r=await service.send({periods:input.periods,exclude:input.exclude ?? [],appVersion:input.app_version});
    return json(r.body,r.status);
  }
  if (path==='/api/local/contribution/later' && method==='POST') {
    const input=await request.json().catch(()=>null);
    if (!input || !Array.isArray(input.periods) || !input.periods.every(p=>/^\d{4}-\d{2}$/.test(p)) || input.periods.length>24) return json({error:'invalid request'},400);
    const r=await service.later(input.periods);return json(r.body,r.status);
  }
  // Withdrawing from the feedback card goes the same way, so what was sent is always deleted with it.
  const consentWithdrawal=path==='/api/local/recommendation-feedback/consent' && method==='POST' && (await request.clone().json().catch(()=>null))?.consent==='withdrawn';
  if ((path==='/api/local/contribution/withdraw' && method==='POST') || consentWithdrawal) { const r=await service.withdraw();return json(r.body,r.status); }
  return null;
}
