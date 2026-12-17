#!/usr/bin/env node
// The relay on this computer, for trying the sign-in before a deploy: the same worker and ledger, real solved.ac, the
// developer's own app key from .env. Listens on 127.0.0.1 only.
//   node deploy/solvedac-relay/local.mjs [port]      then SOLVED_AC_RELAY_URL=http://localhost:8787
import {createServer} from 'node:http';
import {existsSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {handle} from './worker.mjs';
import {UsageLedger} from './ledger.mjs';
import {CALLBACK_PORTS,redirectUri} from '../../hosted/solvedac.mjs';

/** Durable Object storage on node:sqlite. */
export function sqlStorage(path=':memory:') {
  const db=new DatabaseSync(path);
  return {sql:{exec(query,...values) {
    const statement=db.prepare(query),rows=/^\s*SELECT/.test(query) ? statement.all(...values).map(r=>({...r})) : (statement.run(...values),[]);
    return {toArray:()=>rows};
  }}};
}
function limiter(limit) {
  const seen=new Map();let minute=0;
  return {limit:async({key})=>{
    const now=Math.floor(Date.now()/60e3);if (now!==minute) {seen.clear();minute=now;}
    seen.set(key,(seen.get(key) ?? 0)+1);return {success:seen.get(key)<=limit};
  }};
}
export async function startLocalRelay({port=8787,database=':memory:',clientId,clientSecret,adminToken=randomBytes(32).toString('hex'),fetcher=fetch}) {
  const ledger=new UsageLedger({storage:sqlStorage(database)});
  const env={SOLVED_AC_CLIENT_ID:clientId,SOLVED_AC_CLIENT_SECRET:clientSecret,ADMIN_TOKEN:adminToken,REDIRECT_URIS:CALLBACK_PORTS.map(redirectUri).join(','),
    RATE_LIMITER:limiter(120),OAUTH_LIMITER:limiter(10),LEDGER:{idFromName:n=>n,get:()=>({fetch:(url,init)=>ledger.fetch(new Request(url,init))})}};
  const server=createServer(async(incoming,outgoing)=>{
    const chunks=[];for await (const chunk of incoming) chunks.push(chunk);
    const body=chunks.length ? Buffer.concat(chunks) : undefined;
    const response=await handle(new Request(`http://localhost${incoming.url}`,{method:incoming.method,headers:incoming.headers,body}),env,{fetcher});
    outgoing.writeHead(response.status,Object.fromEntries(response.headers));outgoing.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  return {url:`http://localhost:${server.address().port}`,adminToken,close:()=>new Promise(r=>server.close(r))};
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const relay=await startLocalRelay({port:Number(process.argv[2] ?? 8787),clientId:process.env.SOLVED_AC_CLIENT_ID,clientSecret:process.env.SOLVED_AC_CLIENT_SECRET,
    adminToken:process.env.RELAY_ADMIN_TOKEN});
  console.log(`relay: ${relay.url}`);
}
