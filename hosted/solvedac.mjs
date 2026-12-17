// solved.ac API v4 client (roadmap B5–B6, B11). Two modes:
//   direct: the user's own app credentials from the environment (SOLVED_AC_CLIENT_ID / SOLVED_AC_CLIENT_SECRET)
//   relay:  ALDY's relay holds the secret and counts this account's use (R43); this process never sees the secret.
// Tokens go only to an injected store: a 0600 file in the app-data directory (solvedac-token.json), shared by the desktop
// app and the CLI. Nothing here logs tokens.
import {createHash,randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {existsSync,mkdirSync,readFileSync,writeFileSync,rmSync,chmodSync} from 'node:fs';
import {platform} from 'node:os';
import {dirname} from 'node:path';

export function fileStore(path) {
  const read=()=>existsSync(path) ? JSON.parse(readFileSync(path,'utf8')) : {};
  return {
    get:async k=>read()[k] ?? null,
    set:async(k,v)=>{ mkdirSync(dirname(path),{recursive:true,mode:0o700}); const all=read(); all[k]=v;
      writeFileSync(path,JSON.stringify(all),{mode:0o600}); if (platform()!=='win32') chmodSync(path,0o600); },
    delete:async k=>{ const all=read(); delete all[k]; Object.keys(all).length ? writeFileSync(path,JSON.stringify(all),{mode:0o600}) : rmSync(path,{force:true}); },
  };
}

export const AUTHORIZE_URL='https://solved.ac/oauth/authorize';
export const CALLBACK_PORTS=[47823,47824,47825];
export const CALLBACK_PATH='/oauth/solvedac/callback';
export const DEFAULT_SCOPES=['profile','solves','offline.access'];
const UPSTREAM='https://solved.ac';
const REFRESH_MARGIN_MS=60_000;
const b64url=buf=>Buffer.from(buf).toString('base64url');
export const redirectUri=port=>`http://localhost:${port}${CALLBACK_PATH}`;

export function pkcePair(random=randomBytes) {
  const verifier=b64url(random(48));
  return {verifier,challenge:b64url(createHash('sha256').update(verifier).digest())};
}

export function solvedAcConfig(env=process.env) {
  const clientId=env.SOLVED_AC_CLIENT_ID?.trim();
  if (!clientId) throw new Error('SOLVED_AC_CLIENT_ID is not set');
  const relay=env.SOLVED_AC_RELAY_URL?.trim() || null;
  if (relay) {
    if (!/^https:\/\/[^\s/]+(\/[^\s]*)?$/.test(relay) && !/^http:\/\/localhost(:\d+)?(\/|$)/.test(relay)) throw new Error('SOLVED_AC_RELAY_URL must be https (or http://localhost for tests)');
    return {mode:'relay',clientId,relay:relay.replace(/\/$/,'')};
  }
  const clientSecret=env.SOLVED_AC_CLIENT_SECRET?.trim();
  if (!clientSecret) throw new Error('set SOLVED_AC_RELAY_URL, or SOLVED_AC_CLIENT_SECRET for direct mode');
  return {mode:'direct',clientId,clientSecret};
}

export function createSolvedAcClient({config,store,fetcher=fetch,now=Date.now,random=randomBytes,scopes=DEFAULT_SCOPES,onUsage=()=>{}}) {
  if (!config?.clientId || !['direct','relay'].includes(config.mode)) throw new Error('invalid solved.ac config');
  if (!store?.get || !store?.set || !store?.delete) throw new Error('token store required');
  // A token belongs to the app that asked for it, so ALDY's own sign-in and the one with the user's key are kept apart.
  const KEY=config.mode==='relay' ? 'solvedac-relay' : 'solvedac';
  const appHeaders=()=>config.mode==='direct' ? {'x-client-id':config.clientId,'x-client-secret':config.clientSecret} : {};
  const base=config.mode==='direct' ? `${UPSTREAM}/api/v4` : `${config.relay}`;
  const tokenUrl=config.mode==='direct' ? `${UPSTREAM}/api/v4/oauth/token` : `${config.relay}/oauth/token`;
  const revokeUrl=config.mode==='direct' ? `${UPSTREAM}/api/v4/oauth/revoke` : `${config.relay}/oauth/revoke`;
  const apiUrl=path=>config.mode==='direct' ? `${UPSTREAM}${path}` : `${base}${path}`;
  let refreshing=null;

  async function postForm(url,body) {
    const r=await fetcher(url,{method:'POST',headers:{...appHeaders(),'content-type':'application/x-www-form-urlencoded',accept:'application/json'},body:new URLSearchParams(body).toString()});
    let data=null; try { data=await r.json(); } catch {}
    if (!r.ok) throw Object.assign(new Error(`solved.ac token endpoint ${r.status}${typeof data?.error==='string' ? `: ${data.error}` : ''}`),{status:r.status});
    return data;
  }
  async function save(data) {
    if (typeof data?.access_token!=='string' || !Number.isFinite(data.expires_in)) throw new Error('solved.ac returned no token');
    const prior=await load();
    const record={access_token:data.access_token,expires_at:now()+data.expires_in*1000,scope:data.scope ?? null,
      // Refresh tokens rotate and are single-use: keep the new one, never the spent one.
      refresh_token:data.refresh_token ?? null,handle:prior?.handle ?? null};
    await store.set(KEY,JSON.stringify(record));
    return record;
  }
  async function load() { const raw=await store.get(KEY); if (!raw) return null; try { return JSON.parse(raw); } catch { return null; } }

  async function token() {
    const t=await load();
    if (!t) throw Object.assign(new Error('not signed in to solved.ac'),{code:'SIGN_IN_REQUIRED'});
    if (t.expires_at-REFRESH_MARGIN_MS>now()) return t.access_token;
    if (!t.refresh_token) { await store.delete(KEY); throw Object.assign(new Error('solved.ac session expired; sign in again'),{code:'SIGN_IN_REQUIRED'}); }
    // One refresh at a time: presenting a refresh token twice ends the whole sign-in.
    refreshing??=(async()=>{ try { return (await save(await postForm(tokenUrl,{grant_type:'refresh_token',refresh_token:t.refresh_token})))?.access_token; }
      catch (e) {
        // Only a refused refresh token ends the sign-in. No connection, a limit or a server error leaves it for the next try.
        if (![400,401].includes(e.status)) throw Object.assign(new Error('solved.ac refresh did not get through'),{code:e.status===429 ? 'RATE_LIMITED' : 'OFFLINE'});
        await store.delete(KEY); throw Object.assign(new Error(`solved.ac refresh failed; sign in again (${e.message})`),{code:'SIGN_IN_REQUIRED'}); }
      finally { refreshing=null; } })();
    return refreshing;
  }

  return {
    mode:config.mode,
    beginSignIn({port=CALLBACK_PORTS[0]}={}) {
      const {verifier,challenge}=pkcePair(random),state=b64url(random(24)),redirect_uri=redirectUri(port);
      const url=new URL(AUTHORIZE_URL);
      for (const [k,v] of Object.entries({response_type:'code',client_id:config.clientId,redirect_uri,scope:scopes.join(' '),state,code_challenge:challenge,code_challenge_method:'S256'})) url.searchParams.set(k,v);
      return {authorizeUrl:url.toString(),state,verifier,redirect_uri};
    },
    async completeSignIn({code,state,expectedState,verifier,redirect_uri}) {
      if (!code || state!==expectedState) throw new Error('solved.ac sign-in state mismatch');
      const record=await save(await postForm(tokenUrl,{grant_type:'authorization_code',code,redirect_uri,code_verifier:verifier}));
      const me=await (config.mode==='relay' ? this.usage() : this.get('/api/v4/me')).catch(()=>null);
      if (typeof me?.handle==='string') { record.handle=me.handle; await store.set(KEY,JSON.stringify(record)); }
      return {signedIn:true,handle:record.handle,scope:record.scope};
    },
    async status() { const t=await load(); return {signedIn:Boolean(t),handle:t?.handle ?? null,mode:config.mode}; },
    async signOut() {
      const t=await load();
      if (t?.refresh_token || t?.access_token) await postForm(revokeUrl,{token:t.refresh_token ?? t.access_token}).catch(()=>null);
      await store.delete(KEY);
      return {signedIn:false};
    },
    /** The current access token, refreshed when due. For the relay to check who sends feedback. */
    accessToken:()=>token(),
    /** Relay only: what this account has left. */
    async usage() {
      const r=await fetcher(`${config.relay}/usage`,{headers:{authorization:`Bearer ${await token()}`,accept:'application/json'}});
      if (!r.ok) throw Object.assign(new Error(`relay usage ${r.status}`),{status:r.status});
      const data=await r.json(); onUsage(data); return data;
    },
    /** GET an API path such as `/api/v4/problems/1000`. Returns parsed JSON; 429 carries retryAfter seconds. */
    async get(path,query={}) {
      if (!/^\/api\/v4\/[A-Za-z0-9_\-/.]+$/.test(path)) throw new Error('invalid solved.ac path');
      const url=new URL(apiUrl(path));
      for (const [k,v] of Object.entries(query)) if (v!==undefined && v!==null) url.searchParams.set(k,String(v));
      const r=await fetcher(url.toString(),{headers:{...appHeaders(),authorization:`Bearer ${await token()}`,accept:'application/json'}});
      let data=null; try { data=await r.json(); } catch {}
      const left=config.mode==='relay' && r.headers.get('x-aldy-usage'); if (left) try { onUsage(JSON.parse(left)); } catch {}
      // ALDY's own limits name themselves; any other 429 is solved.ac's.
      const own=/^ALDY_/.test(data?.error?.code ?? '') ? data.error.code : null;
      if (r.status===429) throw Object.assign(new Error('solved.ac rate limit'),{code:own ?? 'RATE_LIMITED',retryAfter:Number(r.headers.get('retry-after') ?? 1)});
      if (!r.ok) throw Object.assign(new Error(`solved.ac ${r.status}${typeof data?.error?.code==='string' ? `: ${data.error.code}` : ''}`),{status:r.status,code:data?.error?.code ?? null});
      return data;
    },
  };
}

/** Waits for the browser redirect on the first free callback port. Resolves {code,state,port}.
 *  `expectedState()`: a request with another state is not the answer to this sign-in (any web page can call the port). */
export function waitForCallback({ports=CALLBACK_PORTS,timeoutMs=300_000,onListening=()=>{},expectedState=null}={}) {
  return new Promise((resolve,reject)=>{
    const tryPort=i=>{
      if (i>=ports.length) return reject(new Error(`callback ports ${ports.join(', ')} are all in use`));
      const server=createServer((req,res)=>{
        const url=new URL(req.url,`http://localhost:${ports[i]}`);
        if (url.pathname!==CALLBACK_PATH) { res.writeHead(404).end(); return; }
        const code=url.searchParams.get('code'),state=url.searchParams.get('state'),error=url.searchParams.get('error');
        if (expectedState && state!==expectedState() && !(error && state===null)) { res.writeHead(400).end(); return; }
        res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end(`<!doctype html><meta charset="utf-8"><title>ALDY</title><p>${error?'solved.ac 로그인이 취소되었어요.':'solved.ac 로그인 완료. 이 창을 닫고 ALDY로 돌아가세요.'}</p>`);
        clearTimeout(timer); server.close();
        error ? reject(new Error(`solved.ac sign-in: ${error}`)) : resolve({code,state,port:ports[i]});
      });
      const timer=setTimeout(()=>{server.close();reject(new Error('solved.ac sign-in timed out'));},timeoutMs);
      server.once('error',e=>{clearTimeout(timer); e.code==='EADDRINUSE' ? tryPort(i+1) : reject(e);});
      server.listen(ports[i],'localhost',()=>onListening(ports[i]));
    };
    tryPort(0);
  });
}
