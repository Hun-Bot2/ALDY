// Close-ups of what a version changed, for the homepage's updates page, in the three languages of the app.
//   node docs/assets/tools/update-shots.mjs <problem list: clone of tony9402/baekjoon> <output folder> [ko,en,ja]
// The learner, the repository and the records are made up and thrown away; the problems are real. No outside service is asked:
// solved.ac's answers come from the problem list. ALDY_DATASETS = folder of the released catalog.
// ONLY=survey: the survey's pictures alone. ONLY=screens: the whole screens of the README, the guide and the homepage, with seven
// weeks of made-up records.
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startDesktop} from '../../../desktop/dev.mjs';
import {startLocal} from '../../../hosted/local.mjs';

const [listDir,outDir,langs='ko,en,ja']=process.argv.slice(2);
if(!listDir||!outDir){console.error('usage: node update-shots.mjs <problem list> <output folder> [ko,en,ja]');process.exit(2);}
const CHROME=process.env.CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const DATASETS=process.env.ALDY_DATASETS??'/Applications/ALDY.app/Contents/Resources/datasets';
const output=resolve(outDir),temp=await mkdtemp(join(tmpdir(),'aldy-shots-'));await mkdir(output,{recursive:true});
const list=Object.values(JSON.parse(await readFile(join(listDir,'scripts/database.json'),'utf8'))).filter(p=>p.level>0);
const problems=Object.fromEntries(list.map(p=>[String(p.problemId),{title:p.titleKo,level:p.level,tags:p.tags.map(t=>t.key),solved_count:Math.round(10**(5-0.12*p.level)),
  fetched_at:new Date().toISOString()}]));
const day=back=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul'}).format(new Date(Date.now()-back*864e5));
// [days ago, problem, minutes, result]: alone, helped or not solved. The learner starts from Silver 3.
const RECORDS=[
  [9,1012,35,'alone','graph-traversal'],[8,1181,18,'alone','sorting'],[7,1463,40,'helped','dynamic-programming'],[6,2606,22,'alone','graph-traversal'],
  [5,1874,31,'alone','stacks-queues'],[4,1541,20,'alone','greedy'],[3,11047,15,'alone','greedy'],[2,1654,48,'failed','binary-search'],
  [1,11053,52,'failed','dynamic-programming'],[1,9012,12,'alone','stacks-queues']];
const SCREENS=process.env.ONLY==='screens';
// The README's learner: some days are missed, some problems need help, some are not solved.
if(SCREENS)RECORDS.push(
  [48,2798,14,'alone','brute-force'],[47,9012,24,'alone','stacks-queues'],[45,1018,41,'helped','brute-force'],[44,10828,16,'alone','stacks-queues'],
  [43,11399,19,'alone','greedy'],[41,2606,44,'helped','graph-traversal'],[40,1920,21,'alone','binary-search'],[37,11047,17,'alone','greedy'],
  [36,1003,50,'failed','dynamic-programming'],[35,2164,11,'alone','stacks-queues'],[34,4949,23,'alone','stacks-queues'],[31,1003,33,'alone','dynamic-programming'],
  [30,1260,46,'helped','graph-traversal'],[29,1181,15,'alone','sorting'],[27,1966,37,'alone','stacks-queues'],[26,11724,28,'alone','graph-traversal'],
  [23,2579,39,'alone','dynamic-programming'],[22,1931,55,'failed','greedy'],[22,10816,18,'alone','binary-search'],[20,1260,25,'alone','graph-traversal'],
  [19,2805,47,'helped','binary-search'],[16,9095,20,'alone','dynamic-programming'],[15,2667,49,'alone','graph-traversal'],[14,11726,17,'alone','dynamic-programming'],
  [13,1931,42,'helped','greedy'],[12,4963,31,'alone','graph-traversal'],[10,2644,34,'alone','graph-traversal']);
const row=([back,id,minutes,kind,tag])=>`| https://www.acmicpc.net/problem/${id} | ${kind==='failed'?'X':1} | ${minutes}m | ${kind==='failed'?'':kind==='helped'?1:0} | `
  +`${kind==='failed'?'tried_at':'solved_at'}: ${day(back)}; tags: ${tag}; tag_source: suggestion_confirmed; date_source: app; time_source: timer |`;
const pause=ms=>new Promise(r=>setTimeout(r,ms)),token='0123456789abcdef0123456789abcdef';
let desktop,engine,socket;
const chrome=spawn(CHROME,['--headless=new','--disable-gpu','--no-first-run','--hide-scrollbars',
  '--remote-debugging-port=0','--user-data-dir='+join(temp,'chrome'),'about:blank'],{stdio:'ignore'});
try{
  let port;for(let i=0;i<100&&!port;i++){await pause(100);port=(await readFile(join(temp,'chrome/DevToolsActivePort'),'utf8').catch(()=>'')).split('\n')[0];}
  const connection={url:'http://127.0.0.1:1',token},data=join(temp,'engine');await mkdir(data,{recursive:true});
  await writeFile(join(data,'solvedac-boj-cache.json'),JSON.stringify({schema_version:1,problems,searches:{},month_skipped_at:new Date().toISOString()}));
  desktop=await startDesktop({appData:join(temp,'app'),catalogRoot:DATASETS,engineConnection:connection});
  engine=await startLocal({port:0,database:join(data,'learner.sqlite3'),
    curriculum:{schema_version:1,curriculum_version:'none',problems:[],relationships:[]},catalogRoot:DATASETS,
    appToken:token,allowedOrigin:desktop.url,gitSyncIntervalMs:1000,solvedacGet:async()=>({problems:[],total:0})});
  connection.url=engine.url;
  const ask=async(path,body)=>(await(await fetch(engine.url+path,{method:body?'POST':'GET',
    headers:{Origin:desktop.url,'X-App-Token':token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})).json());
  const used=await ask('/api/catalog/use',{version:'aldy-cfatbjlc-v1'});
  if(used.error)throw Error('catalog: '+used.error);
  // the repository with its records
  const repo=join(temp,'solutions'),git=(...a)=>execFileSync('git',['-C',repo,...a],{stdio:'ignore'});await mkdir(join(repo,'baekjoon'),{recursive:true});
  git('init','-b','main');git('config','user.name','Example');git('config','user.email','example@example.invalid');
  for(const back of new Set(RECORDS.map(r=>r[0])))await writeFile(join(repo,'baekjoon',day(back).slice(2)+'.md'),
    `# ${day(back)}\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n${RECORDS.filter(r=>r[0]===back).map(row).join('\n')}\n`);
  git('add','-A');git('commit','-m','study: records');
  const target=await(await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(desktop.launchUrl+'#dashboard')}`,{method:'PUT'})).json();
  socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>{socket.onopen=r;});
  let seq=0;const jobs=new Map();socket.onmessage=e=>{const m=JSON.parse(e.data);jobs.get(m.id)?.(m);jobs.delete(m.id);};
  const call=(method,params={})=>new Promise((yes,no)=>{
    const id=++seq;jobs.set(id,m=>m.error?no(Error(m.error.message)):yes(m.result));socket.send(JSON.stringify({id,method,params}));
  });
  const js=async expression=>{
    const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails).slice(0,600));
    return r.result.value;
  };
  const wait=async(expression,ms=20000)=>{for(let i=0;i<ms/80;i++){if(await js(expression))return;await pause(80);}throw Error('Timed out: '+expression);};
  const inside=e=>js(`(()=>{const d=document.getElementById('learning-frame').contentDocument;return ${e}})()`);
  const waitInside=async(e,ms=20000)=>{for(let i=0;i<ms/80;i++){if(await inside(e))return;await pause(80);}throw Error('Timed out inside: '+e);};
  const set=(id,text)=>js(`document.getElementById('${id}').value=${JSON.stringify(text)}`),press=id=>js(`document.getElementById('${id}').click()`);
  // One picture: the smallest box around the elements, with a margin, inside the window. frame: they are in the learning view.
  let tall=800;
  const shot=async(name,selectors,{frame=false,pad=16,maxHeight=800,maxWidth=1280}={})=>{
    await pause(400);const box=await js(`(()=>{const f=document.getElementById('learning-frame'),d=${frame?'f.contentDocument':'document'},
      o=${frame?'f.getBoundingClientRect()':'{left:0,top:0}'};
      const r=${JSON.stringify(selectors)}.flatMap(s=>[...d.querySelectorAll(s)]).filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect());
      if(!r.length)return null;
      const x=Math.min(...r.map(b=>b.left)),y=Math.min(...r.map(b=>b.top));
      return {x:x+o.left,y:y+o.top,w:Math.max(...r.map(b=>b.right))-x,h:Math.max(...r.map(b=>b.bottom))-y};})()`);
    if(!box)throw Error(name+': nothing to show');const x=Math.max(0,box.x-pad),y=Math.max(0,box.y-pad);
    const clip={x,y,width:Math.min(1280-x,maxWidth,box.w+2*pad),height:Math.min(tall-y,maxHeight,box.h+2*pad),scale:1};
    const {data:bytes}=await call('Page.captureScreenshot',{format:'jpeg',quality:86,clip});
    await writeFile(join(output,name+'.jpg'),Buffer.from(bytes,'base64'));console.log(name,Math.round(clip.width)+'×'+Math.round(clip.height));
  };
  const screen=async name=>{
    await pause(1500);const {data:bytes}=await call('Page.captureScreenshot',{format:'png'});
    await writeFile(join(output,name+'.png'),Buffer.from(bytes,'base64'));console.log(name);
  };
  await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:2,mobile:false});
  await wait("document.querySelector('#connection')?.textContent==='엔진 연결됨'",60000);await wait("document.querySelector('#profile-dialog').open");
  // 0 the survey: the tier picker, open over the next question. Then the answers and the repository.
  for(const lang of langs.split(',')){
    await js(`localStorage.setItem('aldy.locale','${lang}');location.reload()`);await pause(1500);
    await wait("document.querySelector('#profile-dialog').open&&document.documentElement.lang==='"+lang+"'");await pause(800);
    await js("document.querySelector('#profile-form [value=coding_test]').click()");await press('profile-tier-button');
    await wait("Boolean(document.querySelector('#profile-tier-picker [data-value=silver3]'))");
    await shot('survey-tier-'+lang,['.rating-cards:not(.target-ratings)','#profile-tier-picker'],{pad:12});
    await press('profile-tier-button');
    if(SCREENS){ // the whole survey as a new learner sees it, and nothing else of this part
      await call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});
      await js("document.querySelector('#profile-form').scrollTop=0;document.querySelector('#profile-form [value=coding_test]').scrollIntoView({block:'center'})");
      await screen('survey-'+lang);
      await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:2,mobile:false});continue;
    }
    // How to write a goal, for the guide: a contest (target rating and date) and a coding test on Baekjoon alone (target tier and date).
    const scope=v=>js(`document.querySelector('[name=platform_scope][value=${v}]').click()`);
    for(const [purpose,rating,target,months] of [['contest','1300','1400',3],['coding_test','','',3]]){
      await js(`document.querySelector('#profile-form [value=${purpose}]').click()`);await set('profile-cf',rating);await set('profile-target-cf',target);
      await scope(purpose==='contest'?'all':'baekjoon');
      if(purpose!=='contest'){
        await press('profile-target-tier-button');await wait("Boolean(document.querySelector('#profile-target-tier-picker [data-value=gold3]'))");
        await js("document.querySelector('#profile-target-tier-picker [data-value=gold3]').click()");
      }
      await js(`document.querySelector('.goal-grid [data-months="${months}"]').click();document.querySelector('.target-ratings').scrollIntoView({block:'center'})`);
      await shot(`survey-goal-${purpose==='contest'?'contest':'exam'}-${lang}`,['.target-ratings','.goal-grid .date-field'],{pad:12});
    }
    await js("document.querySelector('#profile-target-tier').value=''");await scope('all');await set('profile-cf','');await set('profile-target-cf','');
  }
  if(process.env.ONLY!=='survey'){
  await js("document.querySelector('#profile-form [value=coding_test]').click()");await press('profile-tier-button');
  await wait("Boolean(document.querySelector('#profile-tier-picker [data-value=silver3]'))");
  await js("document.querySelector('#profile-tier-picker [data-value=silver3]').click()");await set('profile-date',day(-90));
  await js("document.querySelector('#profile-form').requestSubmit()");await wait("!document.querySelector('#profile-dialog').open");
  if(SCREENS){ // the workspace before a repository is connected
    await call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});
    for(const lang of langs.split(',')){
      await js(`localStorage.setItem('aldy.locale','${lang}');location.reload()`);await pause(1500);
      await wait("Boolean(document.querySelector('#connection')?.textContent)&&document.documentElement.lang==='"+lang+"'");
      await js("document.querySelector('[data-dashboard-route=workspace]').click()");await pause(6000);await screen('workspace-'+lang);
    }
  }
  await press('open-settings');await js("document.querySelector('[data-settings-target=settings-repository]')?.click()");await set('repo-operation','register');
  await set('repo-path',repo);
  await js("document.querySelector('#repository-form').requestSubmit()");
  await wait("document.querySelector('#repositories').options.length===1&&!document.querySelector('#settings-drawer').open");
  for(let i=0;i<60&&!((await ask('/api/local/boj')).solves>=8);i++){await ask('/api/local/ingest',{});await pause(300);}
  const lane=await ask('/api/local/boj');console.log('records read:',lane.solves,'| level',lane.level?.name);if(!lane.solves)throw Error('no record was read');
  if(SCREENS){
    const CODE=['from collections import deque','','n, m = map(int, input().split())','maze = [input() for _ in range(n)]','dist = [[0] * m for _ in range(n)]',
      'dist[0][0] = 1','queue = deque([(0, 0)])','while queue:','    r, c = queue.popleft()','    for nr, nc in (r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1):',
      "        if 0 <= nr < n and 0 <= nc < m and maze[nr][nc] == '1' and not dist[nr][nc]:",'            dist[nr][nc] = dist[r][c] + 1',
      '            queue.append((nr, nc))','print(dist[n - 1][m - 1])'].join('\n');
    await call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});
    for(const lang of langs.split(',')){
      await js(`localStorage.setItem('aldy.locale','${lang}');location.reload()`);await pause(1500);
      await wait("Boolean(document.querySelector('#connection')?.textContent)&&document.documentElement.lang==='"+lang+"'");await pause(1500);
      const page=name=>js(`document.querySelector('[data-dashboard-route=${name}]').click()`),whole=name=>screen(name+'-'+lang);
      await page('dashboard');await waitInside("!!d.querySelector('.pipeline-region[data-region=today]')");await pause(6000);await whole('dashboard');
      await page('workspace');await pause(800);
      await js("document.querySelector('#open-problem').click()");await wait("document.querySelector('#problem-dialog').open");
      await set('problem-url','2178');await js("document.querySelector('#problem-form').requestSubmit()");
      await wait("!document.querySelector('#capture-bar').hidden");await js("document.querySelector('.cm-content').focus()");await pause(300);
      await call('Input.insertText',{text:CODE});await press('capture-open');await press('capture-clock');await pause(6000);await whole('record');
      await press('capture-cancel');await pause(6000);await page('calendar');await whole('calendar');await page('analytics');await whole('analytics');
      await press('open-settings');await js("document.querySelector('[data-settings-target=submission-sync]').click()");await whole('settings');
      await js("document.querySelector('#settings-drawer').close?.()");
      await page('explorer');const net="document.getElementById('learning-frame').contentDocument";
      await wait(`!!(${net}.querySelector('iframe')?.contentDocument??${net}).querySelector('[data-explorer-mode=network]')`);
      await js(`(${net}.querySelector('iframe')?.contentDocument??${net}).querySelector('[data-explorer-mode=network]').click()`);await pause(4000);await whole('explorer');
    }
  }
  if(!SCREENS){
  const size=height=>call('Emulation.setDeviceMetricsOverride',{width:1280,height,deviceScaleFactor:2,mobile:false});
  const resize=async height=>{tall=height;await size(height);await pause(500);};
  const go=route=>js(`document.querySelector('[data-dashboard-route=${route}]').click()`);
  for(const lang of langs.split(',')){
    // The language is set before a screen opens, as a learner has it.
    await js(`localStorage.setItem('aldy.locale','${lang}');location.reload()`);await pause(1500);
    await wait("Boolean(document.querySelector('#connection')?.textContent)&&document.documentElement.lang==='"+lang+"'");await pause(1200);
    const one=(name,...rest)=>shot(`${name}-${lang}`,...rest);
    // 1 the dashboard: the goal with its types, then today's review in the side panel
    await go('dashboard');
    await waitInside("/5\\/27|[1-9]\\d?\\/27/.test(d.querySelector('.boj-group')?.textContent??'')&&d.querySelector('.pipeline-region[data-region=today]')");
    await pause(1200);
    await resize(1500);await one('goal-types',['.boj-group'],{frame:true,maxHeight:420});
    await one('today-map',['.learning-pipeline'],{frame:true,pad:8,maxHeight:502});
    await inside("d.querySelector('.pipeline-region[data-region=reviews]').click()");await pause(700);
    await one('review-today',['.recommendation-pipeline','.pipeline-explanation'],{frame:true});
    // 2 the window of one problem: the reason and the score at once
    await inside("d.querySelector('.pipeline-region[data-region=today]').click()");await pause(500);
    await inside("(d.querySelector('.pipeline-explanation .daily-issue-row .workspace-row')??d.querySelector('.pipeline-explanation .workspace-row')).click()");
    await pause(400);
    await inside("d.querySelector('.pipeline-detail-full').click()");await pause(500);await one('problem-window',['dialog[open]'],{frame:true,pad:0});
    await inside("d.querySelector('dialog[open] .inspector-close').click()");
    // 3 a concept in the network lists problems to solve
    await go('explorer');const map=e=>js(`(()=>{let d=document.getElementById('learning-frame').contentDocument;d=d.querySelector('iframe')?.contentDocument??d;return ${e}})()`);
    const waitMap=async e=>{for(let i=0;i<250;i++){if(await map(e))return;await pause(80);}throw Error('Timed out in the explorer: '+e);};
    await waitMap("!!d.querySelector('[data-explorer-mode=network]')");await map("d.querySelector('[data-explorer-mode=network]').click()");
    await waitMap("d.querySelectorAll('.net-node').length>5");await pause(1500);
    await map("[...d.querySelectorAll('.net-node')].find(n=>/Greedy/.test(n.textContent)).dispatchEvent(new MouseEvent('click',{bubbles:true}))");
    await waitMap("!!d.querySelector('.net-problem .dashboard-open')");
    await one('concept-problems',['body'],{pad:0});
    // 4 reviews are set on the progress page
    await resize(1500);await go('analytics');await pause(1500);await js("document.getElementById('learning-frame').contentWindow.location.hash='#settings'");
    await waitInside("!!d.querySelector('#review-per-day')");
    await pause(500);await one('review-settings',['.review-card'],{frame:true});
    // Chosen on the screen only, never saved: the timer below still asks at its own times.
    await inside("[['bronze',20],['silver',40],['gold',60]].forEach(([t,m])=>{const e=d.querySelector('#limit-'+t);e.value=m;e.dispatchEvent(new Event('change',{bubbles:true}))})");
    await one('time-limits',['.limit-card .review-card-head','.limit-card form'],{frame:true});await resize(800);
    await js("window.open=()=>null;HTMLAnchorElement.prototype.click=function(){};window.__now=Date.now.bind(Date)");
    // 5 a recommended problem that is too hard: the button stands in the record bar before a first try. It is not pressed.
    const open=async id=>{
      await go('workspace');await pause(500);await js("document.querySelector('#open-problem').click()");await wait("document.querySelector('#problem-dialog').open");
      await set('problem-url',id);await js("document.querySelector('#problem-form').requestSubmit()");await wait("!document.querySelector('#capture-bar').hidden");
    };
    await open(String((await ask('/api/local/boj')).candidates[0].id));await wait("!document.querySelector('#capture-skip').hidden");
    await one('skip',['#capture-bar'],{pad:0,maxWidth:820});await press('capture-cancel');await pause(400);
    // 6 the timer: 40 minutes, then stopping. The clock of the page is moved, not the timer.
    await open('2178');
    await press('capture-open');await press('capture-clock');
    await wait("Array.isArray(JSON.parse(localStorage.getItem('aldy.capture.v1')).checks)");await js("Date.now=()=>window.__now()+41*60000");
    await wait("!document.querySelector('#capture-check').hidden");
    await one('time-check',['#capture-bar'],{pad:0,maxWidth:760});
    await press('capture-check-stop');await wait("!document.querySelector('#capture-review').hidden");await one('not-solved',['#capture-bar'],{pad:0,maxHeight:114});
    await press('capture-cancel');await resize(800);
  }
  }
  }
}finally{socket?.close();chrome.kill();await engine?.close?.();await desktop?.close();await pause(600);await rm(temp,{recursive:true,force:true,maxRetries:10,retryDelay:300});}
