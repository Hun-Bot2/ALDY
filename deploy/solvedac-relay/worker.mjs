// solved.ac auth relay (roadmap B11). Holds the ALDY app credentials, exchanges and refreshes user tokens, and
// relays an allowlist of read-only API calls. Counts each account's use and refuses past the limit (ledger.mjs, R43);
// tokens and searches are neither stored nor logged. Feedback a learner chose to send is apart (contributions.mjs).
import {COST,USER_LIMIT,ACTION_COST,BLOCK} from '../../hosted/core/relay-limits.mjs';
import {bind,contribute,withdraw,summary,forgetAccount,prune} from './contributions.mjs';
import {CONTRIBUTION_LIMITS,checkBundle,checkWithdrawal as checkParticipant} from '../../hosted/core/contribution.mjs';
export {UsageLedger} from './ledger.mjs';
const UPSTREAM='https://solved.ac';
const MAX_BODY=4096,MAX_QUERY=1000;
// Only what the app asks for. Anything else is 404.
const ALLOW_GET=[/^\/api\/v4\/problems$/,/^\/api\/v4\/problems\/\d{1,7}$/];
const costOf=path=>path==='/api/v4/problems' ? COST.search : COST.other;
const PASS_HEADERS=['retry-after','x-ratelimit-limit','x-ratelimit-remaining','content-type'];

const json=(status,body,extra={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...extra}});
const fail=(status,code,message)=>json(status,{error:{code,message}});

function credentials(env) {
  if (!env.SOLVED_AC_CLIENT_ID || !env.SOLVED_AC_CLIENT_SECRET) throw new Error('relay is not configured');
  return {'x-client-id':env.SOLVED_AC_CLIENT_ID,'x-client-secret':env.SOLVED_AC_CLIENT_SECRET};
}
async function tokenKey(auth) {
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(auth));
  return Array.from(new Uint8Array(hash).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
}
const redirectAllowlist=env=>String(env.REDIRECT_URIS ?? '').split(',').map(s=>s.trim()).filter(Boolean);

/** The body, or null once it passes `max` bytes: the rest is never read, so a huge body costs nothing. */
async function readText(request,max) {
  if (Number(request.headers.get('content-length'))>max) return null;
  if (!request.body) return '';
  const reader=request.body.getReader(),parts=[];let size=0;
  for (;;) {
    const {done,value}=await reader.read();
    if (done) break;
    size+=value.byteLength;
    if (size>max) { await reader.cancel().catch(()=>{});return null; }
    parts.push(value);
  }
  const all=new Uint8Array(size);let at=0;
  for (const part of parts) { all.set(part,at);at+=part.byteLength; }
  return new TextDecoder().decode(all);
}
const readJson=async(request,max=MAX_BODY)=>{ try { return JSON.parse(await readText(request,max) ?? ''); } catch { return null; } };
// One home or server holds a whole IPv6 /64, so limits count that and not each of its addresses.
export function addressKey(request) {
  const ip=request.headers.get('cf-connecting-ip') ?? 'unknown';
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head,tail]=ip.toLowerCase().split('::'),left=head ? head.split(':') : [],right=tail ? tail.split(':') : [];
  const full=tail===undefined ? left : [...left,...Array(Math.max(0,8-left.length-right.length)).fill('0'),...right];
  return full.slice(0,4).map(part=>part.replace(/^0+(?=.)/,'')).join(':')+'::/64';
}
async function readForm(request) {
  const text=await readText(request,MAX_BODY);
  if (text===null) return null;
  const type=request.headers.get('content-type') ?? '';
  try {
    if (type.includes('application/json')) {
      const body=JSON.parse(text);
      return body && typeof body==='object' && !Array.isArray(body) ? Object.fromEntries(Object.entries(body).map(([k,v])=>[k,String(v)])) : null;
    }
    return Object.fromEntries(new URLSearchParams(text));
  } catch { return null; }
}
const only=(form,keys)=>Object.keys(form).every(k=>keys.includes(k));
const str=v=>typeof v==='string' && v.length>0 && v.length<=2048;

// Validates the grant so the relay cannot be used for anything but ALDY's PKCE sign-in and refresh.
export function tokenForm(form,env) {
  if (!form) return {error:'invalid_request'};
  if (form.grant_type==='authorization_code') {
    if (!only(form,['grant_type','code','redirect_uri','code_verifier']) || !str(form.code) || !str(form.code_verifier) || !/^[A-Za-z0-9._~-]{43,128}$/.test(form.code_verifier)) return {error:'invalid_request'};
    if (!redirectAllowlist(env).includes(form.redirect_uri)) return {error:'invalid_redirect_uri'};
    return {form};
  }
  if (form.grant_type==='refresh_token') {
    if (!only(form,['grant_type','refresh_token','scope']) || !str(form.refresh_token) || (form.scope!==undefined && !/^[a-z.: ]{1,200}$/.test(form.scope))) return {error:'invalid_request'};
    return {form};
  }
  return {error:'unsupported_grant_type'};
}

async function relay(fetcher,url,init,extra={}) {
  const upstream=await fetcher(url,init);
  const headers={'cache-control':'no-store',...extra};
  for (const h of PASS_HEADERS) { const v=upstream.headers.get(h); if (v!==null) headers[h]=v; }
  return new Response(await upstream.arrayBuffer(),{status:upstream.status,headers});
}

const ledgerOf=env=>async(action,input={})=>{
  const stub=env.LEDGER.get(env.LEDGER.idFromName('all'));
  return (await stub.fetch('https://ledger/',{method:'POST',body:JSON.stringify({action,...input})})).json();
};
const usageHeaders=u=>u ? {'x-aldy-usage':JSON.stringify({...u,handle:undefined})} : {};
const seconds=until=>String(Math.max(1,Math.ceil((until-Date.now())/1000)));
const REFUSALS={
  limit:u=>json(429,{error:{code:'ALDY_USER_LIMIT',message:'no units left'}},{'retry-after':seconds(u.refills_at),...usageHeaders(u)}),
  app_limit:u=>json(429,{error:{code:'ALDY_APP_LIMIT',message:'the app has used its units for today'}},{'retry-after':seconds(u.refills_at),...usageHeaders(u)}),
  blocked:u=>json(403,{error:{code:'ALDY_ACCOUNT_BLOCKED',message:'this account is blocked'}},usageHeaders(u)),
  paused:u=>json(503,{error:{code:'ALDY_PAUSED',message:'the relay is paused'}},usageHeaders(u)),
};

// The token is solved.ac's: only solved.ac can say whose it is, once per token. After that the hash answers.
async function identify(fetcher,env,auth,hash,ledger) {
  const r=await fetcher(`${UPSTREAM}/api/v4/me`,{method:'GET',headers:{...credentials(env),authorization:auth,accept:'application/json'}});
  if (!r.ok) return r.status===401 ? fail(401,'USER_TOKEN_REQUIRED','sign in with solved.ac first') : fail(502,'RELAY_ERROR','upstream request failed');
  const me=await r.json();
  if (!Number.isSafeInteger(me?.id) || !/^[A-Za-z0-9_]{1,40}$/.test(me?.handle ?? '')) return fail(502,'RELAY_ERROR','upstream request failed');
  await ledger('bind',{hash,id:me.id,handle:me.handle});
  return null;
}

async function admin(request,env,url,ledger) {
  const token=env.ADMIN_TOKEN ?? '';
  if (token.length<32) return fail(404,'NOT_FOUND','unknown route');
  // Hashes of equal length, so the comparison says nothing about the token.
  if (await tokenKey(request.headers.get('authorization') ?? '')!==await tokenKey(`Bearer ${token}`)) return fail(401,'ADMIN_ONLY','owner only');
  const action=url.pathname.slice('/admin/'.length);
  if (action==='accounts' && request.method==='GET') return json(200,await ledger('list'));
  if (action==='contributions' && request.method==='GET') return env.FEEDBACK ? json(200,await summary(env.FEEDBACK)) : fail(503,'NOT_READY','no database');
  if (action==='contributions/forget' && request.method==='POST') {
    if (!env.FEEDBACK) return fail(503,'NOT_READY','no database');
    const body=await readJson(request);
    const r=await forgetAccount(env.FEEDBACK,body?.account);return json(r.status,r.body);
  }
  if (request.method!=='POST' || !['block','unblock','forget','pause'].includes(action)) return fail(404,'NOT_FOUND','unknown route');
  const body=await readJson(request);
  const okWho=/^[A-Za-z0-9_]{1,40}$/.test(String(body?.who ?? '')),days=body?.days ?? null;
  if (action==='pause' ? typeof body?.paused!=='boolean' : !okWho || !(days===null || (Number.isInteger(days) && days>0 && days<=3650))) return fail(400,'INVALID','invalid input');
  const result=await ledger(action,action==='pause' ? {paused:body.paused} : {who:String(body.who),days});
  return json({not_found:404,still_blocked:409}[result.status] ?? 200,result);
}

const TOKEN=/^Bearer [A-Za-z0-9._~+/=-]{10,4096}$/;
// Who takes part, asked once when the participant is made. solved.ac: the sign-in the relay already carries. GitHub: a
// separate GitHub App without any permission (device flow, RFC 8628), run here, so the token GitHub issues can read
// nothing but the public profile and the app's own `repo` token never leaves the learner's computer.
async function accountId(r,service) {
  if (r.status===401 || r.status===403) return null;
  if (!r.ok) throw new Error('upstream request failed');
  const me=await r.json().catch(()=>null);
  if (!Number.isSafeInteger(me?.id)) throw new Error('upstream request failed');
  return `${service}:${me.id}`;
}
async function solvedacAccount(request,env,fetcher) {
  const auth=request.headers.get('authorization') ?? '';
  // GitHub's tokens carry a prefix (gho_, ghu_, ghp_, github_pat_): one sent here by mistake goes no further.
  if (!TOKEN.test(auth) || /^Bearer (gh[a-z]_|github_pat_)/.test(auth)) return null;
  return accountId(await fetcher(`${UPSTREAM}/api/v4/me`,{method:'GET',headers:{...credentials(env),authorization:auth,accept:'application/json'}}),'solvedac');
}
const githubForm=(fetcher,path,form)=>fetcher(`https://github.com/login/${path}`,{method:'POST',
  headers:{accept:'application/json','content-type':'application/x-www-form-urlencoded','user-agent':'aldy-relay'},body:new URLSearchParams(form).toString()});
async function githubStart(env,fetcher) {
  const r=await githubForm(fetcher,'device/code',{client_id:env.GITHUB_FEEDBACK_CLIENT_ID}),d=r.ok ? await r.json().catch(()=>null) : null;
  if (!str(d?.device_code) || !str(d?.user_code)) throw new Error('upstream request failed');
  return json(200,{device_code:d.device_code,user_code:d.user_code,verification_uri:'https://github.com/login/device',
    expires_in:Number(d.expires_in) || 900,interval:Math.max(8,Number(d.interval) || 5)});
}
/** {who} once approved, else {wait} or a refusal. */
async function githubFinish(env,fetcher,deviceCode) {
  const r=await githubForm(fetcher,'oauth/access_token',{client_id:env.GITHUB_FEEDBACK_CLIENT_ID,device_code:deviceCode,
    grant_type:'urn:ietf:params:oauth:grant-type:device_code'}),d=r.ok ? await r.json().catch(()=>null) : null;
  if (!d) throw new Error('upstream request failed');
  if (['authorization_pending','slow_down'].includes(d.error)) return {wait:true};
  if (d.error) return {refused:fail(410,'GITHUB_ENDED',d.error==='access_denied' ? 'denied' : 'code expired')};
  // Only a GitHub App's user token with no scope. Anything stronger means the wrong app is configured: refuse to use it.
  if (!/^ghu_/.test(d.access_token ?? '') || d.scope) return {refused:fail(503,'NOT_READY','github app is misconfigured')};
  const who=await accountId(await fetcher('https://api.github.com/user',{method:'GET',headers:{authorization:`Bearer ${d.access_token}`,
    accept:'application/vnd.github+json','user-agent':'aldy-relay','x-github-api-version':'2022-11-28'}}),'github');
  return who ? {who} : {refused:fail(401,'SIGN_IN_REQUIRED','github did not confirm the account')};
}
async function keyed(secret,text) {
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
}

// Feedback a learner chose to send (R44): an account once (/account, /github/*), then bundles with the participant's
// secret alone. Withdrawing needs only that secret, so what was sent can always be deleted, signed in or not.
const FEEDBACK_ROUTES=['/contribute','/contribute/withdraw','/contribute/account','/contribute/github/start','/contribute/github/finish'];
async function feedback(request,env,url,fetcher,now) {
  if (request.method!=='POST') return fail(405,'METHOD_NOT_ALLOWED','POST only');
  if (!env.FEEDBACK || !env.FEEDBACK_LIMITER || String(env.FEEDBACK_KEY ?? '').length<32) return fail(503,'NOT_READY','feedback is not configured');
  const route=url.pathname,address=addressKey(request);
  // Waiting for GitHub asks every 8 seconds, so it counts apart from the rest.
  const key=`${route==='/contribute/github/finish' ? 'wait' : 'ip'}:${address}`;
  if (!(await env.FEEDBACK_LIMITER.limit({key})).success) return json(429,{error:{code:'RELAY_RATE_LIMITED',message:'too many requests'}},{'retry-after':'60'});
  const text=await readText(request,route==='/contribute' ? CONTRIBUTION_LIMITS.bytes : MAX_BODY);
  if (text===null) return fail(413,'TOO_LARGE','body too large');
  let body=null;try { body=JSON.parse(text); } catch {}
  const reply=r=>json(r.status,r.body),keyOf=who=>keyed(env.FEEDBACK_KEY,who);
  if (route==='/contribute/withdraw') return reply(await withdraw(env.FEEDBACK,body));
  if (route==='/contribute') return reply(await contribute(env.FEEDBACK,body,{keyOf,now}));
  if (route.startsWith('/contribute/github/') && !env.GITHUB_FEEDBACK_CLIENT_ID) return fail(503,'GITHUB_OFF','github is not configured');
  if (route==='/contribute/github/start') return await githubStart(env,fetcher);
  // The cheap check first, so a malformed flood never reaches GitHub or solved.ac.
  const {device_code:code,...participant}=body && typeof body==='object' ? body : {};
  if (checkParticipant(participant) || (route==='/contribute/account' ? code!==undefined : !/^[A-Za-z0-9_-]{20,100}$/.test(code ?? ''))) return fail(400,'INVALID','fields');
  if (route==='/contribute/account') {
    const who=await solvedacAccount(request,env,fetcher);
    return who ? reply(await bind(env.FEEDBACK,participant,{who,keyOf,now})) : fail(401,'SIGN_IN_REQUIRED','sign in with solved.ac');
  }
  const g=await githubFinish(env,fetcher,code);
  return g.wait ? json(202,{waiting:true}) : g.refused ?? reply(await bind(env.FEEDBACK,participant,{who:g.who,keyOf,now}));
}

// Failures only, without anything about the person: a fixed route name, the status and the relay's own code. Request
// logs stay off in wrangler.jsonc because they would keep addresses and searches.
const routeName=path=>FEEDBACK_ROUTES.includes(path) || ['/oauth/token','/oauth/revoke','/usage','/config','/health'].includes(path) ? path
  : path.startsWith('/api/v4/problems') ? '/api/v4/problems' : path.startsWith('/admin/') ? '/admin' : 'other';
export async function noteFailure(request,response,log=console.error) {
  if (response.status<400 || response.status===404) return;
  const code=(await response.clone().json().catch(()=>null))?.error?.code;
  log(JSON.stringify({event:'failure',route:routeName(new URL(request.url).pathname),status:response.status,code:/^[A-Z_]{3,40}$/.test(code ?? '') ? code : null}));
}

export async function handle(request,env,{fetcher=fetch,now=Date.now()}={}) {
  const url=new URL(request.url);
  try {
    // Feedback runs apart from sign-in: its own database, limiter and key, checked before the sign-in limits, so either
    // keeps working when the other is unconfigured, failing or flooded.
    if (FEEDBACK_ROUTES.includes(url.pathname)) return await feedback(request,env,url,fetcher,now);
    // The app is open source, so limits in the app can be removed: the relay enforces its own and does not run without them.
    if (!env.RATE_LIMITER || !env.OAUTH_LIMITER || !env.LEDGER) return fail(503,'RELAY_NOT_READY','limits are not configured');
    const ledger=ledgerOf(env),address=addressKey(request);
    const tooMany=async key=>!(await env.RATE_LIMITER.limit({key})).success;
    const limited=()=>json(429,{error:{code:'RELAY_RATE_LIMITED',message:'too many requests'}},{'retry-after':'60'});
    if (await tooMany(`ip:${address}`)) return limited();
    if (url.pathname==='/health') return request.method==='GET' ? json(200,{ok:true}) : fail(405,'METHOD_NOT_ALLOWED','GET only');
    // Public facts the app needs before anyone signs in. The client ID is not a secret: it is in every authorize URL.
    if (url.pathname==='/config' && request.method==='GET') return json(200,{client_id:env.SOLVED_AC_CLIENT_ID ?? null,limits:{user:USER_LIMIT,costs:ACTION_COST,block:BLOCK}});
    if (url.pathname.startsWith('/admin/')) return await admin(request,env,url,ledger);
    if (url.pathname==='/oauth/token' || url.pathname==='/oauth/revoke') {
      if (request.method!=='POST') return fail(405,'METHOD_NOT_ALLOWED','POST only');
      // These spend the app's small pool for requests without a user (600 units), so they get a tighter limit.
      if (!(await env.OAUTH_LIMITER.limit({key:`oauth:${address}`})).success) return limited();
      const form=await readForm(request);
      let body;
      if (url.pathname==='/oauth/token') {
        const checked=tokenForm(form,env);
        if (checked.error) return json(400,{error:checked.error});
        body=checked.form;
      } else {
        if (!form || !only(form,['token']) || !str(form.token)) return json(400,{error:'invalid_request'});
        body=form;
      }
      return await relay(fetcher,`${UPSTREAM}/api/v4${url.pathname}`,{method:'POST',
        headers:{...credentials(env),'content-type':'application/x-www-form-urlencoded',accept:'application/json'},body:new URLSearchParams(body).toString()});
    }
    if (url.pathname==='/usage' || url.pathname.startsWith('/api/v4/')) {
      if (request.method!=='GET') return fail(405,'METHOD_NOT_ALLOWED','read-only relay');
      const own=url.pathname==='/usage';
      if (!own && !ALLOW_GET.some(r=>r.test(url.pathname))) return fail(404,'NOT_RELAYED','endpoint is not relayed');
      if (url.search.length>MAX_QUERY) return fail(414,'QUERY_TOO_LONG','query too long');
      // Every relayed call carries the user's own token, so it spends that user's budget, not the app's shared one.
      const auth=request.headers.get('authorization') ?? '';
      if (!/^Bearer [A-Za-z0-9._~+/=-]{10,4096}$/.test(auth)) return fail(401,'USER_TOKEN_REQUIRED','sign in with solved.ac first');
      const hash=await tokenKey(auth);
      if (await tooMany(`user:${hash}`)) return limited();
      const ask=()=>own ? ledger('usage',{hash}) : ledger('spend',{hash,units:costOf(url.pathname)});
      let answer=await ask();
      if (answer.status==='unknown') {
        // Made-up tokens would each cost a question to solved.ac.
        if (!(await env.OAUTH_LIMITER.limit({key:`id:${address}`})).success) return limited();
        const refused=await identify(fetcher,env,auth,hash,ledger);
        if (refused) return refused;
        answer=await ask();
      }
      if (own && answer.status==='ok') return json(200,answer.usage);
      if (answer.status!=='ok') return (REFUSALS[answer.status] ?? (()=>fail(502,'RELAY_ERROR','usage is unavailable')))(answer.usage);
      const headers={...credentials(env),authorization:auth,accept:'application/json'};
      const lang=request.headers.get('accept-language');
      if (lang && lang.length<=64) headers['accept-language']=lang;
      return await relay(fetcher,`${UPSTREAM}${url.pathname}${url.search}`,{method:'GET',headers},usageHeaders(answer.usage));
    }
    return fail(404,'NOT_FOUND','unknown route');
  } catch (error) {
    // Never echo upstream bodies or secrets in errors.
    return fail(502,'RELAY_ERROR',error.message==='relay is not configured' ? 'relay is not configured' : 'upstream request failed');
  }
}

/** Once a day: what is past its period is deleted, whether or not anyone used the relay. One failing does not stop the other. */
export async function clean(env,{now=Date.now(),log=console.error}={}) {
  const jobs={feedback:env.FEEDBACK && (()=>prune(env.FEEDBACK,now)),usage:env.LEDGER && (()=>ledgerOf(env)('prune'))};
  for (const [name,job] of Object.entries(jobs)) if (job) await job().catch(()=>log(JSON.stringify({event:'cleaning_failed',part:name})));
}

export default {
  async fetch(request,env,ctx) { const response=await handle(request,env);ctx.waitUntil(noteFailure(request,response).catch(()=>{}));return response; },
  async scheduled(event,env) { await clean(env); },
};
