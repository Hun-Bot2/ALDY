/** Executable loopback prototype. Native shell selection remains ADR007 DA-0 gated. */
import {createServer} from 'node:http';
import {randomBytes,createHash} from 'node:crypto';
import {readFile as read, mkdir, chmod} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createSupervisor} from './backend/supervisor.mjs';
import {appDataRoot,readJson,atomicWrite,safePath} from './backend/paths.mjs';
import {deleteStudyFile,restoreStudyFile} from './backend/study-files.mjs';
import * as repositories from './backend/repositories.mjs';
import {saveDraft,loadDraft} from './backend/drafts.mjs';
import {prepareDailyLog,openDailyLog,addProblemToDaily,readDailyOrTemplate,withResultRows,completeDailyRow} from './backend/dailylog.mjs';
import {updateSolveIndex,ownsSolveIndex,SOLVE_INDEX} from './backend/solve-index.mjs';
import {dailyPath} from '../hosted/mastery/daily-log.mjs';
// A commit that touches a daily log also refreshes SOLVES.md, the repository's newest-first solve list.
function commitWithIndex(root,paths,message){
 let index=null;
 if(Array.isArray(paths)&&paths.some(p=>dailyPath(p))&&!paths.includes(SOLVE_INDEX)){
  // Also when its content is current but an earlier commit failed and left it uncommitted.
  const uncommitted=()=>ownsSolveIndex(root)&&repositories.git(root,['status','--porcelain','--',SOLVE_INDEX]);
  index=updateSolveIndex(root)??(uncommitted()?SOLVE_INDEX:null);
 }
 return repositories.commitFiles(root,index?[...paths,index]:paths,message);
}
import {checkLatestRelease} from './backend/latest-release.mjs';
import {availableCatalogs,installDatasets} from './backend/datasets.mjs';
import {detectToolchains,runFile} from './backend/runner.mjs';
import {syncRepository,pushRepository} from './backend/sync.mjs';
const ROOT=fileURLToPath(new URL('..',import.meta.url));
const json=(r,value,status=200)=>{r.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});r.end(JSON.stringify(value));};
// A request without a body (DELETE) reads as {}; malformed JSON still fails.
async function body(request){let size=0,chunks=[];for await(const chunk of request){size+=chunk.length;if(size>2*1024*1024)throw Error('request too large');chunks.push(chunk);}
 return JSON.parse(Buffer.concat(chunks).toString()||'{}');
}
// The installed app has no catalog picker, so a research catalog chosen before the bundled one existed would stay
// selected forever. The bundled (aldy-*) catalog replaces it at start; a development run keeps the chosen one.
const staysOnResearchCatalog=(newest,active)=>process.env.DESKTOP_PACKAGED==='1'&&newest.startsWith('aldy-')&&!active?.startsWith('aldy-');
// The window's saved choices (language, skipped survey, running timer) live in browser storage, which belongs to one
// host:port. The installed app therefore asks for the same port on every start; a busy port falls through to the next.
// Pages load scripts from this server only, so a title or file name that slipped through as HTML could not run.
const pagePolicy=ancestors=>"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src 'self'; "+
 `object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors '${ancestors}'`;
export const APP_PORTS=Object.freeze([47813,47814,47815]);
const portsFor=port=>port===0&&process.env.DESKTOP_PACKAGED==='1'?[...APP_PORTS,0]:[port];
export async function listenStable(server,ports){
 for(const [i,candidate] of ports.entries()){
  try{
   await new Promise((yes,no)=>{
    server.once('error',no);
    server.listen(candidate,'127.0.0.1',()=>{server.off('error',no);yes();});
   });
   return;
  }catch(error){if(i===ports.length-1||!['EADDRINUSE','EACCES'].includes(error.code))throw error;}
 }
}
/** App version shown in the footer and compared with the latest release; a test keeps it equal to tauri.conf.json and Cargo.toml. */
export const APP_VERSION='0.1.7';
export async function startDesktop({port=0,appData=appDataRoot(),catalogRoot=process.env.DESKTOP_CATALOG_ROOT??join(ROOT,'private-learning/mastery'),companyRoot=catalogRoot,engineConnection=null,engineArgs=[],initialState=null}={}){
 await mkdir(appData,{recursive:true,mode:0o700});if(process.platform!=='win32')await chmod(appData,0o700);const freshDatabase=!existsSync(join(appData,'learner.sqlite3'));if(process.env.DESKTOP_PACKAGED==='1'){installDatasets(catalogRoot,join(appData,'catalogs'));catalogRoot=join(appData,'catalogs');companyRoot=catalogRoot;}const statePath=join(appData,'state.json'),state=initialState??readJson(statePath,{repositories:[]});
 const token=randomBytes(32).toString('hex'),sessionName='mastery_'+randomBytes(8).toString('hex'),launchKey=randomBytes(32).toString('hex'),runs=new Map(),activeRuns=new Map();let closing=false;let supervisor=null,connection=engineConnection,origin=null,busy=new Set();
 const persist=()=>atomicWrite(statePath,JSON.stringify(state,null,2)+'\n');
 const tracked=async operation=>{const controller=new AbortController(),pending=Promise.resolve().then(()=>operation(controller.signal));runs.set(controller,pending);try{return await pending;}finally{runs.delete(controller);}};
 const engine=async(path,{method='GET',body:payload}={})=>{if(!connection)throw Error('engine reconnecting');const r=await fetch(connection.url+path,{method,headers:{Origin:origin,'X-App-Token':connection.token,'Content-Type':'application/json'},...(payload?{body:JSON.stringify(payload)}:{})});const result=await r.json();if(!r.ok)throw Error(result.error??'engine request failed');return result;};
 async function registerEngine(repo){const branch=repositories.git(repo.path,['branch','--show-current']);try{repositories.git(repo.path,['rev-parse','HEAD']);}catch{return {status:'awaiting_first_commit'};}return engine('/api/local/repositories',{method:'POST',body:{repoId:repo.id,path:repo.path,branch}});}
 // Submission capture S7: append platform-reported problem-days to <platform>/YY-MM-DD.md. Large backfills return the
 // counts first and write only after confirmation. Nothing is committed here (the Git panel stays explicit).
 const CONFIRM_ROWS=10;
 async function appendSubmissionRows(repo,confirmed){
  const {items}=await engine('/api/local/submissions/log-candidates'),byFile=new Map();
  for(const item of items){const key=item.platform+'/'+item.date;if(!byFile.has(key))byFile.set(key,[]);byFile.get(key).push(item);}
  const plan=[],skipped=[];
  for(const group of byFile.values()){
   const file=readDailyOrTemplate(repo.path,{date:group[0].date,folder:group[0].platform});
   const {keys}=file.exists?await engine('/api/local/daily-log/keys',{method:'POST',body:{path:file.relative,source:file.content}}):{keys:[]};
   const rows=group.filter(item=>!keys.includes(item.problem_key));
   if(!rows.length)continue;
   // An unsaved editor draft of this file would overwrite the new rows on its next save: leave that file alone.
   const draft=file.exists?loadDraft(appData,repo.path,file.relative):null;
   if(draft&&draft.content!==file.content){skipped.push(file.relative);continue;}
   plan.push({...file,rows});
  }
  const summary={files:plan.length,rows:plan.reduce((n,f)=>n+f.rows.length,0),paths:plan.map(f=>f.relative),skipped_drafts:skipped};
  if(!confirmed&&summary.rows>CONFIRM_ROWS)return {...summary,needsConfirmation:true,written:false};
  for(const file of plan){
   const content=withResultRows(file.content,file.rows);
   const validated=await engine('/api/local/daily-log/validate',{method:'POST',body:{path:file.relative,source:content}});
   const recorded=new Set((validated.rows??[]).map(r=>r.metadata.problem_key));
   const missing=file.rows.filter(r=>!recorded.has(r.problem_key));
   if(missing.length)throw Error(`${file.relative}: rows did not validate (${missing.map(r=>r.problem_key).join(', ')})`);
   repositories.saveFile(repo.path,file.relative,content);
   // A draft identical to the old file would restore the old text on reopen: move it along with the file.
   if(file.exists&&loadDraft(appData,repo.path,file.relative))saveDraft(appData,repo.path,file.relative,content);
  }
  return {...summary,needsConfirmation:false,written:true};
 }
 // 오늘 푼 문제 가져오기: one day's known problems (synced submissions, placement test answers) become rows of that
 // day's <platform>/YY-MM-DD.md with their result, each with a heading and an empty code block like 문제 추가 makes.
 // Problems the file already names are left alone; a file with unsaved editor changes is skipped. Nothing is committed.
 async function appendDayRows(repo,date,language){
  const {items}=await engine('/api/local/solves/day?date='+encodeURIComponent(date)),byFolder=new Map(),written=[],skipped=[];let rows=0,unrecognised=0;
  for(const item of items){if(!byFolder.has(item.platform))byFolder.set(item.platform,[]);byFolder.get(item.platform).push(item);}
  for(const [folder,group] of byFolder){
   const file=readDailyOrTemplate(repo.path,{date,folder});
   const {keys}=file.exists?await engine('/api/local/daily-log/keys',{method:'POST',body:{path:file.relative,source:file.content}}):{keys:[]};
   const fresh=group.filter(item=>!keys.includes(item.problem_key));if(!fresh.length)continue;
   const draft=file.exists?loadDraft(appData,repo.path,file.relative):null;
   if(draft&&draft.content!==file.content){skipped.push(file.relative);continue;}
   const content=withResultRows(file.content,fresh);
   const validated=await engine('/api/local/daily-log/validate',{method:'POST',body:{path:file.relative,source:content}});
   const recorded=new Set((validated.rows??[]).map(r=>r.metadata.problem_key));unrecognised+=fresh.filter(r=>!recorded.has(r.problem_key)).length;
   repositories.saveFile(repo.path,file.relative,content);
   let last=content;for(const item of fresh)last=addProblemToDaily(repo.path,{date,folder,url:item.url,title:item.title??item.problem_key,language}).content;
   if(file.exists&&draft)saveDraft(appData,repo.path,file.relative,last);
   written.push(file.relative);rows+=fresh.length;
  }
  return {found:items.length,rows,files:written.length,paths:written,skipped_drafts:skipped,unrecognised};
 }
 const commands=async input=>{
  if(closing)throw Error('desktop shutting down');
  const {command}=input;
  if(['register','create','clone'].includes(command)){
   if(typeof input.path!=='string'||!input.path.trim())throw Error('repository path required');
   const info=command==='create'?repositories.createRepository(resolve(input.path),{remote:typeof input.remote==='string'&&input.remote?input.remote:null}):command==='clone'?await repositories.cloneRepository(input.url,resolve(input.path)):repositories.registerRepository(resolve(input.path));
   const id='repo-'+createHash('sha256').update(info.path).digest('hex').slice(0,16);let repo=state.repositories.find(r=>r.id===id);
   if(!repo){repo={id,path:info.path,sync:false};state.repositories.push(repo);persist();}
   return {...repo,ingestion:await registerEngine(repo)};
  }
  // Off unless the learner turns it on: without it the app contacts GitHub for a version only when the button is pressed.
  if(command==='update-automatic'){state.updateAutomatic=input.enabled===true;persist();return {automatic:state.updateAutomatic};}
  if(command==='update-check')return tracked(async signal=>{
   const automatic=input.automatic===true;if(automatic&&state.updateAutomatic!==true)return {status:'skipped'};
   const checked=await checkLatestRelease({saved:state.update??{},currentVersion:APP_VERSION,automatic,signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
   state.update=checked.saved;persist();return checked.result;
  });
  if(command==='appearance-setting'){if(!['system','light','dark'].includes(input.appearance))throw Error('invalid appearance');state.appearance=input.appearance;persist();return {appearance:state.appearance};}
  if(command==='layout-setting'){
   const inputLayout=input.layout,allowed=['explorerWidth','panelHeight','explorerCollapsed','panelCollapsed','panel'];
   if(!inputLayout||typeof inputLayout!=='object'||Array.isArray(inputLayout)||Object.keys(inputLayout).some(k=>!allowed.includes(k)))throw Error('invalid layout settings');
   const layout={...(state.layout??{})};
   for(const [key,value]of Object.entries(inputLayout)){
    if(['explorerCollapsed','panelCollapsed'].includes(key)){if(typeof value!=='boolean')throw Error('invalid layout flag');layout[key]=value;}
    else if(key==='panel'){if(!['record','git'].includes(value))throw Error('invalid workspace panel');layout[key]=value;}
    else{if(typeof value!=='number'||!Number.isFinite(value))throw Error('invalid layout dimension');const [min,max]=key==='explorerWidth'?[160,440]:[160,520];layout[key]=Math.max(min,Math.min(max,Math.round(value)));}
   }
   state.layout=layout;persist();return {layout};
  }
  if(command==='catalog')return engine('/api/catalog/use',{method:'POST',body:{version:input.version}});
  if(command==='submissions-status')return engine('/api/local/submissions');
  if(command==='submissions-sync')return engine('/api/local/submissions/sync',{method:'POST',body:{platform:input.platform,...(typeof input.handle==='string'&&input.handle.trim()?{handle:input.handle.trim()}:{})}});
  const repo=state.repositories.find(r=>r.id===input.repoId);if(!repo)throw Error('unknown registered repository');
  if(command==='cancel-run'){activeRuns.get(repo.id)?.abort();return {cancelled:true};}
  if(command==='draft'){safePath(repo.path,input.path,{allowMissing:false});saveDraft(appData,repo.path,input.path,input.content);return {saved:true};}
  if(busy.has(repo.id))throw Error('repository operation already running');busy.add(repo.id);
  try{
   switch(command){
    case 'files':return {files:repositories.listFiles(repo.path)};
    case 'delete-file':return repositories.withRepositoryLock(repo.path,()=>deleteStudyFile(appData,repo.path,input.path,{confirmed:input.confirmed}));
    case 'restore-file':return repositories.withRepositoryLock(repo.path,()=>restoreStudyFile(appData,repo.path,input.recoveryId));
    case 'read':return {content:repositories.readFile(repo.path,input.path),draft:loadDraft(appData,repo.path,input.path)};
    case 'sync-setting':if(typeof input.enabled!=='boolean')throw Error('enabled must be boolean');repo.sync=input.enabled;persist();return {enabled:repo.sync};
    case 'open':return repositories.withRepositoryLock(repo.path,()=>repositories.openProblem(repo.path,input));
    case 'daily-open':return repositories.withRepositoryLock(repo.path,()=>openDailyLog(repo.path,{date:input.date,folder:input.folder}));
    case 'daily-add':return repositories.withRepositoryLock(repo.path,()=>addProblemToDaily(repo.path,{date:input.date,folder:input.folder,url:input.url,title:input.title,language:input.language}));
    case 'save':return repositories.withRepositoryLock(repo.path,()=>{repositories.saveFile(repo.path,input.path,input.content);saveDraft(appData,repo.path,input.path,input.content);return {saved:true};});
    case 'record':return await repositories.withRepositoryLock(repo.path,async()=>{const prepared=prepareDailyLog(repo.path,input);const validated=await engine('/api/local/daily-log/validate',{method:'POST',body:{path:prepared.relative,source:prepared.content}});if(!Array.isArray(validated.flags)||validated.flags.length)throw Error('Daily log validation failed: '+(validated.flags??['invalid validation response']).join(', '));repositories.saveFile(repo.path,prepared.relative,prepared.content);return prepared;});
    // B10: the answer in the record bar (solved alone, solved with help, not solved alone: R35, R48) fills today's row (timer
    // minutes, review choice, app date), validates it with the v3 parser,
    // saves and commits only that daily file, then asks the engine to ingest. Unrelated work stays untouched.
    case 'capture':{
     if(!['leetcode','codeforces','atcoder','baekjoon'].includes(input.folder))throw Error('invalid folder');
     const result=await repositories.withRepositoryLock(repo.path,async()=>{
      const file=readDailyOrTemplate(repo.path,{date:input.date,folder:input.folder});
      const draft=file.exists?loadDraft(appData,repo.path,file.relative):null;
      if(draft&&draft.content!==file.content)throw Error(file.relative+': save or discard the open editor changes first');
      const content=completeDailyRow(file.content,{url:input.url,date:input.solvedOn??input.date,solved:input.solved??true,minutes:input.minutes??null,review:input.review??null,timeSource:input.timeSource??null,note:input.note??null,concepts:input.concepts??[]});
      const validated=await engine('/api/local/daily-log/validate',{method:'POST',body:{path:file.relative,source:content,solvedOnly:true}});
      const key=(validated.rows??[]).find(r=>r.metadata.study?.url===input.url||r.raw.includes(input.url))?.metadata.problem_key;
      if(!key)throw Error('Daily log validation failed: '+((validated.flags??[]).join(', ')||'row not recognised'));
      repositories.saveFile(repo.path,file.relative,content);if(draft)saveDraft(appData,repo.path,file.relative,content);
      const committed=commitWithIndex(repo.path,[file.relative],(input.solved===false?'study: try ':'study: solve ')+key);
      return {relative:file.relative,content,problem_key:key,commit:committed.commit};
     });
     try{const registration=await registerEngine(repo);return {...result,registration,ingestion:await engine('/api/local/ingest',{method:'POST',body:{}})};}
     catch(error){return {...result,ingestion:{status:'error',error:error.message},notice:'Commit saved locally; retry ingestion, not commit.'};}
    }
    case 'day-import':{
     if(!/^\d{4}-\d{2}-\d{2}$/.test(input.date??''))throw Error('invalid date');
     return await repositories.withRepositoryLock(repo.path,()=>appendDayRows(repo,input.date,['python','cpp'].includes(input.language)?input.language:'python'));
    }
    case 'submissions-log':return await repositories.withRepositoryLock(repo.path,()=>appendSubmissionRows(repo,input.confirmed===true));
    case 'preview':return repositories.previewCommit(repo.path,input.paths);
    case 'commit':{const committed=await repositories.withRepositoryLock(repo.path,()=>commitWithIndex(repo.path,input.paths,input.message));try{const registration=await registerEngine(repo);return {...committed,registration,ingestion:await engine('/api/local/ingest',{method:'POST',body:{}})};}catch(error){return {...committed,ingestion:{status:'error',error:error.message},notice:'Commit saved locally; retry ingestion, not commit.'};}}
    case 'run':{const controller=new AbortController();const pending=runFile(repo.path,input.path,{signal:controller.signal,input:input.input??'',line:Number.isInteger(input.line)&&input.line>0?input.line:1,...(input.tests?{tests:input.tests}:{})});runs.set(controller,pending);activeRuns.set(repo.id,controller);try{return await pending;}finally{runs.delete(controller);activeRuns.delete(repo.id);}}
    case 'sync':{const result=await repositories.withRepositoryLock(repo.path,()=>syncRepository(repo.path,{enabled:repo.sync}));if(result.state==='fast_forwarded')await engine('/api/local/ingest',{method:'POST',body:{}});return result;}
    case 'push':return repositories.withRepositoryLock(repo.path,()=>pushRepository(repo.path));
    default:throw Error('unknown desktop command');
   }
  }finally{busy.delete(repo.id);}
 };
 let launched=false;
 const hasSession=req=>(req.headers.cookie??'').split(';').map(x=>x.trim()).includes(sessionName+'='+token);
 const server=createServer(async(req,res)=>{
  try{
   if(req.headers.host!==new URL(origin).host){res.writeHead(403);res.end();return;}
   if(req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!==origin)){res.writeHead(403);res.end();return;}
   const url=new URL(req.url,origin);
   if(url.pathname.startsWith('/desktop/api/')){
    if(req.headers['x-desktop-token']!==token){json(res,{error:'desktop token required'},403);return;}
    if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin){json(res,{error:'same-origin required'},403);return;}
    if(url.pathname==='/desktop/api/state'&&req.method==='GET'){json(res,{version:APP_VERSION,repositories:state.repositories,appearance:state.appearance??'light',layout:state.layout??{},catalogs:availableCatalogs(catalogRoot),engine:supervisor?.state??'running',updates:{automatic:state.updateAutomatic===true},toolchains:detectToolchains()});return;}
    // Asked again and again while the window is open, so it only says whether the engine answers.
    if(url.pathname==='/desktop/api/health'&&req.method==='GET'){json(res,{engine:supervisor?.state??'running'});return;}
    if(url.pathname==='/desktop/api/command'&&req.method==='POST'){json(res,await commands(await body(req)));return;}
    json(res,{error:'not found'},404);return;
   }
   if(req.method==='GET'&&url.pathname==='/'){
    // Any program on this computer can ask for this page, and the page holds the command token. So the window brings a
    // key that works once and gets the session cookie for it; later loads need the cookie.
    if(!launched&&url.searchParams.get('key')===launchKey){
     launched=true;
     res.writeHead(302,{Location:'/','Set-Cookie':`${sessionName}=${token}; HttpOnly; SameSite=Strict; Path=/`,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
     res.end();return;
    }
    if(!hasSession(req)){res.writeHead(403,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end('ALDY 앱 창에서만 열 수 있어요.');return;}
    const html=(await read(new URL('./ui/index.html',import.meta.url),'utf8')).replace('{{TOKEN}}',token);
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':pagePolicy('none')});res.end(html);return;
   }
   const assets={'/desktop/ui/style.css':['./ui/style.css','text/css'],'/desktop/ui/editor-bundle.js':['./ui/editor-bundle.js','text/javascript']};
   if(req.method==='GET'&&assets[url.pathname]){const [file,type]=assets[url.pathname],content=await read(new URL(file,import.meta.url));
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});res.end(content);return;}
   // Research tools for a development run. The installed app does not ship them, and /comparison/ shows what answers on a
   // fixed local port: another program there would run its page with this app's rights.
   if(process.env.DESKTOP_PACKAGED==='1'&&/^\/(api\/local\/)?(comparison|library)(\/|$)/.test(url.pathname)){json(res,{available:false,reason:'development_only'},503);return;}
   if(!connection){json(res,{error:'engine reconnecting'},503);return;}
   const allowed=url.pathname.startsWith('/api/')||['/workspace/','/index.html','/app.mjs','/workspace.mjs','/workspace-data.mjs','/company.mjs','/styles.css','/design-system.css','/ui.mjs','/overlays.mjs','/appearance.mjs','/loading-bot.mjs','/locale.mjs','/locale-catalog.mjs','/analytics.mjs','/analytics-data.mjs','/analytics.css','/analytics-insight.mjs','/analysis-layout.css','/motion.css','/components.css','/usability.css','/explorer-view.mjs','/company.css','/learning-data.mjs','/learning-views.mjs','/research-view.mjs','/platform-levels.mjs','/workspace-layout.css','/recommendation-copy.mjs','/boj-month.mjs','/companion.mjs','/character.mjs','/character-unlocks.mjs','/robot.mjs','/recommendation.mjs','/recommendation-graph.mjs','/recommendation.css','/recommendation-LICENSES.txt','/fonts/PretendardVariable.woff2','/fonts/JetBrainsMonoVariable.woff2','/fonts/Pretendard-LICENSE.txt','/fonts/JetBrainsMono-LICENSE.txt','/fonts/manifest.json','/solvedac-tier/NOTICE.txt','/boj/logo.png','/boj/NOTICE.txt'].includes(url.pathname)||/^\/solvedac-tier\/(?:[0-9]|[12][0-9]|30)\.svg$/.test(url.pathname)||/^\/character\/(?:rig\.json|[a-z0-9-]+\.webp)$/.test(url.pathname)||/^\/library\/file\/[a-z0-9-]+$/.test(url.pathname)||url.pathname.startsWith('/comparison/');
   if(!allowed){json(res,{error:'not found'},404);return;}
   if(!hasSession(req)){json(res,{error:'desktop session required'},403);return;}
   if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin){json(res,{error:'same-origin required'},403);return;}
   const path=url.pathname==='/workspace/'?'/'+url.search:url.pathname+url.search;
   const headers={Origin:origin,'X-App-Token':connection.token};if(req.headers['content-type'])headers['Content-Type']=req.headers['content-type'];
   const payload=!['GET','HEAD'].includes(req.method)?JSON.stringify(await body(req)):undefined;
   const response=await fetch(connection.url+path,{method:req.method,headers,...(payload?{body:payload}:{})});
   // Read the whole answer before the first header goes out: an engine that stops half way is then an error, not a crash.
   const content=Buffer.from(await response.arrayBuffer()),sent=Object.fromEntries(response.headers);
   if(sent['content-type']?.startsWith('text/html'))sent['content-security-policy']??=pagePolicy('self');
   res.writeHead(response.status,sent);res.end(content);
  }catch(error){if(res.headersSent)res.destroy();else json(res,{error:error.message},400);}
 });
 await listenStable(server,portsFor(port));origin=`http://127.0.0.1:${server.address().port}`;
 try{
  if(!connection){supervisor=createSupervisor({origin,credentials:globalThis[Symbol.for('aldy.nativeCredentials')]??null,args:[join(ROOT,'hosted/local.mjs'),'--port','0','--database',join(appData,'learner.sqlite3'),'--catalog-root',catalogRoot,'--company-root',companyRoot,...engineArgs],onState:state=>{if(state!=='running')connection=null;else connection=supervisor.connection;}});connection=await supervisor.start();}
  if(supervisor){
   const version=availableCatalogs(catalogRoot)[0];
   const info=version&&!freshDatabase?await engine('/api/local/catalog-info'):null;
   if(version&&(!info?.available||staysOnResearchCatalog(version,info.version)))await engine('/api/catalog/use',{method:'POST',body:{version}});
  }
 }catch(e){await supervisor?.stop();await new Promise(resolve=>server.close(resolve));throw e;}
 const periodic=setInterval(()=>{for(const repo of state.repositories)if(repo.sync)commands({command:'sync',repoId:repo.id}).then(result=>{repo.last_sync={at:new Date().toISOString(),...result};persist();}).catch(error=>{repo.last_sync={at:new Date().toISOString(),state:'error',error:error.message};persist();});},15*60*1000);periodic.unref();
 return {url:origin,launchUrl:origin+'/?key='+launchKey,token,commands,async close(){closing=true;clearInterval(periodic);for(const controller of runs.keys())controller.abort();await Promise.allSettled([...runs.values()]);await supervisor?.stop();await new Promise(resolve=>server.close(resolve));}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){if(existsSync(join(ROOT,'.env')))process.loadEnvFile(join(ROOT,'.env'));const app=await startDesktop({appData:process.env.DESKTOP_APP_DATA||undefined,port:Number(process.env.DESKTOP_PORT??0)});console.log('Desktop development preview (opens once): '+app.launchUrl);for(const event of ['SIGINT','SIGTERM'])process.once(event,async()=>{await app.close();process.exit(0);});}
