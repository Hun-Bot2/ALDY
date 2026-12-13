// solved.ac auth relay (roadmap B11). Holds the ALDY app credentials, exchanges and refreshes user tokens, and
// relays an allowlist of read-only API calls. Stateless: stores nothing, logs no tokens. Learner data stays on device.
const UPSTREAM='https://solved.ac';
const MAX_BODY=4096,MAX_QUERY=1000;
const HANDLE='[A-Za-z0-9_]{1,40}';
// Read-only endpoints ALDY needs (problem metadata, the user's own progress). Anything else is 404.
const ALLOW_GET=[
  /^\/api\/v4\/health$/,
  /^\/api\/v4\/me$/,
  /^\/api\/v4\/me\/tag-progress$/,
  /^\/api\/v4\/problems$/,
  /^\/api\/v4\/problems\/\d{1,7}$/,
  /^\/api\/v4\/tags$/,
  /^\/api\/v4\/classes$/,
  /^\/api\/v4\/policies\/[a-z0-9-]{1,64}$/,
  new RegExp(`^/api/v4/users/${HANDLE}$`),
  new RegExp(`^/api/v4/users/${HANDLE}/(activity/feed|activity/days|top-problems|rating/history)$`),
];
const PASS_HEADERS=['retry-after','x-ratelimit-limit','x-ratelimit-remaining','content-type'];

const json=(status,body,extra={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...extra}});
const fail=(status,code,message)=>json(status,{error:{code,message}});

function credentials(env) {
  if (!env.SOLVED_AC_CLIENT_ID || !env.SOLVED_AC_CLIENT_SECRET) throw new Error('relay is not configured');
  return {'x-client-id':env.SOLVED_AC_CLIENT_ID,'x-client-secret':env.SOLVED_AC_CLIENT_SECRET};
}
const redirectAllowlist=env=>String(env.REDIRECT_URIS ?? '').split(',').map(s=>s.trim()).filter(Boolean);

async function readForm(request) {
  const text=await request.text();
  if (text.length>MAX_BODY) return null;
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

async function relay(fetcher,url,init) {
  const upstream=await fetcher(url,init);
  const headers={'cache-control':'no-store'};
  for (const h of PASS_HEADERS) { const v=upstream.headers.get(h); if (v!==null) headers[h]=v; }
  return new Response(await upstream.arrayBuffer(),{status:upstream.status,headers});
}

export async function handle(request,env,{fetcher=fetch}={}) {
  const url=new URL(request.url);
  try {
    if (env.RATE_LIMITER) {
      const key=request.headers.get('cf-connecting-ip') ?? 'unknown';
      const {success}=await env.RATE_LIMITER.limit({key});
      if (!success) return fail(429,'RELAY_RATE_LIMITED','too many requests from this address');
    }
    if (url.pathname==='/health') return request.method==='GET' ? json(200,{ok:true}) : fail(405,'METHOD_NOT_ALLOWED','GET only');
    if (url.pathname==='/oauth/token' || url.pathname==='/oauth/revoke') {
      if (request.method!=='POST') return fail(405,'METHOD_NOT_ALLOWED','POST only');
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
    if (url.pathname.startsWith('/api/v4/')) {
      if (request.method!=='GET') return fail(405,'METHOD_NOT_ALLOWED','read-only relay');
      if (!ALLOW_GET.some(r=>r.test(url.pathname))) return fail(404,'NOT_RELAYED','endpoint is not relayed');
      if (url.search.length>MAX_QUERY) return fail(414,'QUERY_TOO_LONG','query too long');
      // Every relayed call carries the user's own token, so it spends that user's budget, not the app's shared one.
      const auth=request.headers.get('authorization') ?? '';
      if (!/^Bearer [A-Za-z0-9._~+/=-]{10,4096}$/.test(auth)) return fail(401,'USER_TOKEN_REQUIRED','sign in with solved.ac first');
      const headers={...credentials(env),authorization:auth,accept:'application/json'};
      const lang=request.headers.get('accept-language');
      if (lang && lang.length<=64) headers['accept-language']=lang;
      return await relay(fetcher,`${UPSTREAM}${url.pathname}${url.search}`,{method:'GET',headers});
    }
    return fail(404,'NOT_FOUND','unknown route');
  } catch (error) {
    // Never echo upstream bodies or secrets in errors.
    return fail(502,'RELAY_ERROR',error.message==='relay is not configured' ? 'relay is not configured' : 'upstream request failed');
  }
}

export default {fetch:(request,env)=>handle(request,env)};
