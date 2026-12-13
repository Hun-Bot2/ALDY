#!/usr/bin/env node
// Minimal solved.ac CLI for development and personal use until the desktop flow (B10) lands.
//   node hosted/solvedac-cli.mjs login | status | get <path> [key=value ...] | logout
// Reads SOLVED_AC_CLIENT_ID plus SOLVED_AC_CLIENT_SECRET (direct) or SOLVED_AC_RELAY_URL (relay) from the environment or
// ./.env. Tokens are stored in a 0600 file (SOLVEDAC_TOKEN_FILE, default under the ALDY app-data directory).
import {existsSync,mkdirSync,readFileSync,writeFileSync,rmSync,chmodSync} from 'node:fs';
import {homedir,platform} from 'node:os';
import {dirname,join} from 'node:path';
import {spawn} from 'node:child_process';
import {createSolvedAcClient,solvedAcConfig,waitForCallback} from './solvedac.mjs';

function appData() {
  if (process.env.DESKTOP_APP_DATA) return process.env.DESKTOP_APP_DATA;
  if (platform()==='darwin') return join(homedir(),'Library/Application Support/dev.hun-bot.aldy');
  if (platform()==='win32') return join(process.env.APPDATA ?? homedir(),'dev.hun-bot.aldy');
  return join(process.env.XDG_DATA_HOME ?? join(homedir(),'.local/share'),'dev.hun-bot.aldy');
}
export function fileStore(path) {
  const read=()=>existsSync(path) ? JSON.parse(readFileSync(path,'utf8')) : {};
  return {
    get:async k=>read()[k] ?? null,
    set:async(k,v)=>{ mkdirSync(dirname(path),{recursive:true,mode:0o700}); const all=read(); all[k]=v; writeFileSync(path,JSON.stringify(all),{mode:0o600}); if (platform()!=='win32') chmodSync(path,0o600); },
    delete:async k=>{ const all=read(); delete all[k]; Object.keys(all).length ? writeFileSync(path,JSON.stringify(all),{mode:0o600}) : rmSync(path,{force:true}); },
  };
}
function openBrowser(url) {
  const [cmd,args]=platform()==='darwin' ? ['open',[url]] : platform()==='win32' ? ['cmd',['/c','start','',url]] : ['xdg-open',[url]];
  spawn(cmd,args,{stdio:'ignore',detached:true}).on('error',()=>{}).unref();
}

async function main([command,...rest]) {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const config=solvedAcConfig(process.env);
  const store=fileStore(process.env.SOLVEDAC_TOKEN_FILE ?? join(appData(),'solvedac-token.json'));
  const client=createSolvedAcClient({config,store});
  if (command==='login') {
    let session;
    const callback=waitForCallback({onListening:port=>{
      session=client.beginSignIn({port});
      console.log(`Opening solved.ac sign-in (${config.mode} mode). If the browser does not open, visit:\n${session.authorizeUrl}`);
      openBrowser(session.authorizeUrl);
    }});
    const {code,state}=await callback;
    console.log(JSON.stringify(await client.completeSignIn({code,state,expectedState:session.state,verifier:session.verifier,redirect_uri:session.redirect_uri})));
    return 0;
  }
  if (command==='status') { console.log(JSON.stringify(await client.status())); return 0; }
  if (command==='logout') { console.log(JSON.stringify(await client.signOut())); return 0; }
  if (command==='get' && rest[0]) {
    const query=Object.fromEntries(rest.slice(1).map(kv=>{const i=kv.indexOf('=');return i>0?[kv.slice(0,i),kv.slice(i+1)]:[kv,''];}));
    console.log(JSON.stringify(await client.get(rest[0],query),null,2));
    return 0;
  }
  console.error('usage: node hosted/solvedac-cli.mjs login | status | get /api/v4/<path> [key=value ...] | logout');
  return 2;
}

main(process.argv.slice(2)).then(code=>{process.exitCode=code;},error=>{console.error(`error: ${error.message}`);process.exitCode=1;});
