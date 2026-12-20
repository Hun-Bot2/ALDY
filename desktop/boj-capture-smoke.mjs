/** B10 + R29 browser smoke: first-run survey, Baekjoon number entry, timer, "맞았어요" commit. Disposable data only. */
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {startDesktop} from './dev.mjs';
import {startLocal} from '../hosted/local.mjs';
import {catalogFromData} from '../hosted/mastery/catalog.mjs';
const solvedacCalls=[];const temp=await mkdtemp(join(tmpdir(),'boj-capture-')),output=process.env.SMOKE_OUTPUT_DIR?resolve(process.env.SMOKE_OUTPUT_DIR):null;if(output)await mkdir(output,{recursive:true});
const chrome=spawn(process.env.CHROME_BINARY??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--disable-sync','--disable-extensions','--remote-debugging-port=0',`--user-data-dir=${join(temp,'chrome')}`,'about:blank'],{stdio:'ignore'});
let launchError;chrome.on('error',e=>{launchError=e;});const pause=ms=>new Promise(r=>setTimeout(r,ms)),errors=[],checks=[];let desktop,engine,socket;
try{
 let port;for(let i=0;i<100;i++){if(launchError)throw launchError;try{port=(await readFile(join(temp,'chrome/DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{await pause(100);}}assert.ok(port,'Chrome did not start');
 const token='0123456789abcdef0123456789abcdef',connection={url:'http://127.0.0.1:1',token};
 desktop=await startDesktop({appData:join(temp,'app-data'),catalogRoot:join(temp,'empty-catalogs'),engineConnection:connection});
 const catalog=catalogFromData({problems:[{key:'codeforces:1A',platform:'codeforces',title:'Core',url:'https://codeforces.com/problemset/problem/1/A',difficulty_kind:'cf_rating',difficulty_value:1200,concepts:[{id:'greedy',status:'ai_reviewed',via:'tag:greedy'}]},{key:'codeforces:2A',platform:'codeforces',title:'FFT',url:'https://codeforces.com/problemset/problem/2/A',difficulty_kind:'cf_rating',difficulty_value:1200,concepts:[{id:'polynomials-fft',status:'ai_reviewed',via:'tag:fft'}]}],concepts:[{id:'greedy'},{id:'polynomials-fft'}]});
 engine=await startLocal({port:0,database:':memory:',curriculum:{schema_version:1,curriculum_version:'fixture',problems:[],relationships:[]},appToken:token,allowedOrigin:desktop.url,catalogProvider:()=>catalog,companyProvider:()=>({available:false}),autoGitSync:false,progressionVersion:'engine-3',solvedacGet:async(path,query)=>{solvedacCalls.push(path+' '+(query?.q??''));if(path==='/problems')return {total:2,problems:[{problemId:1874,titles:[{language:'ko',title:'스택 수열'}],level:9,tags:[{key:'ds'},{key:'stack'}],solvedUserCount:40000},{problemId:1000,titles:[{language:'ko',title:'A+B'}],level:1,tags:[{key:'impl'}],solvedUserCount:300000}]};return {problemId:Number(path.split('/').pop()),titles:[{language:'ko',title:'A+B'}],level:1,tags:[{key:'impl'},{key:'arithmetic'}],solvedUserCount:300000};}});connection.url=engine.url;
 const target=await(await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(desktop.launchUrl+'#dashboard')}`,{method:'PUT'})).json();socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((y,n)=>{socket.addEventListener('open',y,{once:true});socket.addEventListener('error',n,{once:true});});
 let seq=0;const pending=new Map();socket.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){const job=pending.get(m.id);pending.delete(m.id);m.error?job.reject(Error(m.error.message)):job.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);});
 const call=(method,params={})=>new Promise((y,n)=>{const id=++seq;pending.set(id,{resolve:y,reject:n});socket.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 const wait=async expression=>{for(let i=0;i<200;i++){if(await evaluate(expression))return;await pause(70);}throw Error('Timed out: '+expression+' notice='+await evaluate("document.querySelector('#notice')?.textContent"));};
 const click=id=>evaluate(`document.getElementById(${JSON.stringify(id)}).click()`),value=(id,text)=>evaluate(`document.getElementById(${JSON.stringify(id)}).value=${JSON.stringify(text)}`);
 const shot=async name=>{if(!output)return;const {data}=await call('Page.captureScreenshot',{format:'png'});const {writeFile}=await import('node:fs/promises');await writeFile(join(output,name),Buffer.from(data,'base64'));};
 await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await wait("document.querySelector('#connection')?.textContent==='엔진 연결됨'");
 await wait("document.querySelector('#profile-dialog').open");checks.push('first run opens the survey');await shot('survey.png');
 await evaluate("document.querySelector('#profile-form [value=coding_test]').checked=true");await value('profile-cf','1400');await value('profile-ac','0');
 assert.equal(await evaluate("getComputedStyle(document.querySelector('.rating-cards')).gridTemplateColumns.split(' ').length"),3,'ratings sit in three columns');
 assert.equal(await evaluate("[...document.querySelectorAll('.rating-cards:not(.target-ratings) .rating-card')].map(c=>c.querySelector('.platform-mark').textContent+':'+c.querySelector('.platform-head').textContent.replace(c.querySelector('.platform-mark').textContent,'')).join('|')"),'CF:Codeforces|AC:AtCoder|S:solved.ac','each platform shows a mark and its name');checks.push('ratings: Codeforces, AtCoder, solved.ac in three labelled columns');
 await click('profile-tier-button');await wait("!document.querySelector('#profile-tier-picker').hidden");
 assert.equal(await evaluate("document.querySelectorAll('#profile-tier-picker .tier-row').length+'x'+document.querySelectorAll('#profile-tier-picker .tier-row:first-child .tier-cell').length"),'6x5','tier grid is family × division');
 await evaluate("document.querySelector('#profile-tier-picker [data-value=silver3]').click()");await wait("document.querySelector('#profile-tier-picker').hidden");
 assert.equal(await evaluate("document.querySelector('#profile-tier').value+'|'+document.querySelector('#profile-tier-text').textContent+'|'+document.querySelector('#profile-tier-badge img')?.getAttribute('src')"),'silver3|Silver III|/solvedac-tier/8.svg');checks.push('tier grid picks Silver III in two clicks; the badge shows the official solved.ac icon');
 await evaluate("document.querySelector('[data-months=\"3\"]').click()");assert.match(await evaluate("document.querySelector('#profile-date-dday').textContent"),/^D-\d+$/);assert.equal(await evaluate("document.querySelector('[data-months=\"3\"]').getAttribute('aria-pressed')"),'true');
 await click('profile-date-button');await wait("!document.querySelector('#profile-calendar').hidden");const month=await evaluate("document.querySelector('.cal-head strong').textContent");
 await evaluate("document.querySelector('.cal-nav[data-nav=\"1\"]').click()");assert.notEqual(await evaluate("document.querySelector('.cal-head strong').textContent"),month);
 await evaluate("document.querySelector('.cal-day:not(:disabled)').click()");await wait("document.querySelector('#profile-calendar').hidden && /^\\d{4}-\\d{2}-\\d{2}$/.test(document.querySelector('#profile-date').value)");checks.push('calendar: presets, D-day, month navigation, day pick');
 await evaluate("document.querySelector('[data-minutes=\"90\"]').click()");assert.equal(await evaluate("document.querySelector('#profile-minutes').value"),'90');
 assert.equal(await evaluate("(d=>d.scrollWidth<=d.clientWidth)(document.querySelector('#profile-dialog'))"),true,'survey has no horizontal overflow');
 assert.equal(await evaluate("[...document.querySelectorAll('.confidence-option')].slice(0,5).map(l=>l.textContent.replace(/\\s+/g,' ').trim()).join('|')"),'1하나도 기억이 안 나요|2조금 기억나요|3적당한 걸로 주세요|4꽤 자신 있어요|5자신 있어요','every scale value shows its meaning');
 await evaluate("document.querySelector('input[name=self_level][value=\"3\"]').checked=true");checks.push('confidence 1–5 shows number and meaning together');await value('profile-goal','하반기 공채 코딩 테스트');await value('profile-date','2027-03-31');await value('profile-minutes','90');
 await evaluate("document.querySelector('#profile-form').requestSubmit()");await wait("!document.querySelector('#profile-dialog').open");
 const state=await(await fetch(engine.url+'/api/state',{headers:{Origin:desktop.url,'X-App-Token':token}})).json();
 assert.equal(state.preferences.learner_profile.purpose,'coding_test');assert.deepEqual(state.preferences.learner_profile.self_ratings,{codeforces:1400});assert.equal(state.preferences.learner_profile.self_level,3);assert.equal(state.preferences.weekday_minutes,90);checks.push('survey answers saved as learner_profile');
 const journal=await(await fetch(engine.url+'/api/journal',{headers:{Origin:desktop.url,'X-App-Token':token}})).json();
 const plan=JSON.stringify(journal);assert.ok(plan.includes('codeforces:1A'));assert.ok(!plan.includes('"problem_key":"codeforces:2A"'),'coding_test scope excludes FFT candidate');checks.push('coding_test purpose narrows the v3 recommendation');
 await click('open-settings');await wait("document.querySelector('#settings-drawer').open");
 await evaluate("document.querySelector('[data-settings-target=submission-sync]').click()");await wait("(()=>{const i=document.querySelector('#settings-solvedac .boj-credit img');return i.complete&&i.naturalWidth===524;})()");await shot('settings-boj-credit.png');
 assert.match(await evaluate("document.querySelector('#settings-solvedac .boj-credit').textContent"),/ALDY는 백준 온라인 저지의 공식 앱이나 제휴 앱이 아닙니다\./,'the BOJ logo carries the not-official sentence');assert.match(await evaluate("document.querySelector('#settings-solvedac .boj-credit').textContent"),/티어 아이콘은 solved\.ac의 자산입니다\./,'the tier icon credit is on screen');checks.push('settings shows the bundled BOJ logo with the not-official sentence');
 await evaluate("document.querySelector('[data-settings-target=settings-repository]')?.click()");await value('repo-operation','create');const repo=join(temp,'solutions');await value('repo-path',repo);await evaluate("document.querySelector('#repository-form').requestSubmit()");await wait("document.querySelector('#repositories').options.length===1 && !document.querySelector('#settings-drawer').open");
 execFileSync('git',['-C',repo,'config','user.name','Fixture']);execFileSync('git',['-C',repo,'config','user.email','fixture@example.invalid']);
 await evaluate("document.querySelector('#open-problem')?.click()");await wait("document.querySelector('#problem-dialog').open");await value('problem-url','1000');await evaluate("document.querySelector('#problem-form').requestSubmit()");
 await wait("!document.querySelector('#capture-bar').hidden");assert.match(await evaluate("document.querySelector('#capture-title').textContent"),/백준 1000/);checks.push('bare Baekjoon number adds a row and shows the capture bar');
 await evaluate("window.open=()=>null;HTMLAnchorElement.prototype.click=function(){window.__opened=this.href;}");await click('capture-open');await wait("window.__opened==='https://www.acmicpc.net/problem/1000'");await wait("/^0:00:0\\d$/.test(document.querySelector('#capture-timer').textContent)");checks.push('문제 열기 opens the official page and starts the timer');
 await shot('capture.png');
 await click('capture-solved');await wait("!document.querySelector('#capture-review').hidden");assert.equal(await evaluate("document.querySelector('#capture-minutes').value"),'1');await shot('review.png');
 assert.equal(await evaluate("document.querySelectorAll('#capture-concept-chips .capture-chip input[type=checkbox]').length"),37,'every concept is a checkbox');
 await evaluate("(i=>{i.value='두 수를 더하는 구현, 그리디는 필요 없음';i.dispatchEvent(new Event('input',{bubbles:true}))})(document.querySelector('#capture-note'))");
 assert.equal(await evaluate("document.querySelector('#capture-concept-chips .capture-chip').dataset.concept"),'greedy','memo keyword ranks first');
 assert.match(await evaluate("document.querySelector('#capture-concept-evidence').textContent"),/Greedy 근거: 메모의 '두 수를 더하는 구현, 그리디는 필요 없음'/);
 await evaluate("document.querySelector('#capture-concept-chips [data-concept=implementation] input').click()");
 assert.equal(await evaluate("document.querySelector('#capture-concept-chips [data-concept=implementation] input').checked"),true);
 assert.equal(await evaluate("(d=>d.scrollWidth<=d.clientWidth+1)(document.querySelector('#capture-bar'))"),true,'capture panel has no horizontal overflow');
 await shot('review-concepts.png');checks.push('approach note ranks memo concepts first, shows evidence, and a checked concept stays checked');
 await click('capture-review-yes');await wait("document.querySelector('#capture-bar').hidden");
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const log=await readFile(join(repo,'baekjoon',today.slice(2)+'.md'),'utf8');
 assert.ok(log.includes(`| https://www.acmicpc.net/problem/1000 | 1 | 1m | 1 | 두 수를 더하는 구현, 그리디는 필요 없음; tags: implementation; tag_source: suggestion_confirmed; solved_at: ${today}; date_source: app; time_source: timer |`),log);
 assert.equal(execFileSync('git',['-C',repo,'log','-1','--format=%s'],{encoding:'utf8'}).trim(),'study: solve baekjoon:1000');checks.push('맞았어요 + 도움 받았어요 writes the row and commits');
 assert.equal((await(await fetch(engine.url+'/api/local/boj',{headers:{Origin:desktop.url,'X-App-Token':token}})).json()).solves,1,'engine ingested the source-labelled row');checks.push('engine ingests the captured row');
 // Code Workspace: 풀이 이력 lists the open file's problems; a tab closes; refresh sits in the explorer footer.
 await evaluate("document.querySelector('[data-panel=record]').click()");
 await wait("document.querySelector('#code-history-content .code-history-row strong')?.title==='baekjoon:1000'");checks.push('풀이 이력 shows the records of the problems in the open file');
 assert.equal(await evaluate("Boolean(document.querySelector('.explorer-foot #refresh-files'))&&!document.querySelector('#file-explorer .text-control[data-ui-phrase=설정],#repository-settings')"),true,'refresh in the footer, no settings button in the explorer');
 const tabs=()=>evaluate("document.querySelectorAll('#buffer-tabs .buffer-tab').length");const openTabs=await tabs();assert.ok(openTabs>=1);
 await evaluate("document.querySelector('#buffer-tabs .buffer-tab-close').click()");await wait(`document.querySelectorAll('#buffer-tabs .buffer-tab').length===${openTabs-1}`);checks.push('a file tab closes with its × button');
 // Baekjoon picks live on the dashboard (solved.ac level axis); the old toolbar dialog is gone.
 await evaluate("document.querySelector('[data-dashboard-route=dashboard]').click()");
 const bx=e=>evaluate(`(()=>{const d=document.getElementById('learning-frame').contentDocument;return ${e}})()`);
 // The section can render before the survey estimate arrives; wait for the text instead of checking once.
 const surveyShown="(()=>{const t=d.querySelector('.boj-group:not([hidden])')?.textContent??'';"
  +"return t.includes('Silver III')&&t.includes('시작 단계')&&t.includes('연습 1');})()";
 for(let i=0;i<120&&!await bx(surveyShown);i++)await pause(80);
 assert.ok(await bx(surveyShown),'dashboard BOJ section shows the survey tier estimate from cache');
 // Redraw with the Baekjoon reply held back: the section must stay on screen, not vanish until the reply comes.
 assert.equal(await bx(`(async()=>{const w=d.defaultView,real=w.fetch,old=d.querySelector('.boj-group');
  w.fetch=async(...a)=>{if(String(a[0]?.url??a[0]).endsWith('/local/boj'))await new Promise(r=>w.setTimeout(r,1500));return real(...a);};
  const go=r=>window.document.querySelector('[data-dashboard-route='+r+']').click();
  go('calendar');await new Promise(r=>w.setTimeout(r,300));go('dashboard');
  try{for(let i=0;i<40;i++){await new Promise(r=>w.setTimeout(r,20));const now=d.querySelector('.boj-group');
   if(now&&now!==old)return now.hidden?'hidden':now.textContent.includes('Silver III')?'shown':'empty';}return 'not redrawn';}finally{w.fetch=real;}})()`),'shown','a redraw keeps the BOJ section on screen');
 checks.push('dashboard BOJ section reads the cache with the survey tier estimate');
 // 알디: on the status bar (shell), not in the dashboard; drawn, a click makes her talk, and her shirt button opens settings.
 assert.equal(await bx("d.querySelectorAll('.companion,.companion-canvas').length"),0,'the dashboard has no 알디 panel');
 const drawn="(()=>{const c=document.querySelector('#aldy-dock .aldy-canvas');if(!c||!c.width)return false;return c.getContext('2d').getImageData(c.width/2,c.height/3,1,1).data[3]>0;})()";
 for(let i=0;i<150&&!await evaluate(drawn);i++)await pause(80);
 assert.ok(await evaluate(drawn),'the character is drawn on the status bar');
 await evaluate("document.querySelector('#aldy-dock .aldy-canvas').click()");await pause(100);
 assert.ok(await evaluate("!document.querySelector('#aldy-dock .aldy-bubble').hidden"),'clicking her opens a bubble');
 const dockBox="(()=>{const a=document.getElementById('aldy-dock').getBoundingClientRect(),"
  +"f=document.querySelector('.desktop-status-footer').getBoundingClientRect(),v=document.getElementById('app-version').getBoundingClientRect();"
  +"return [Math.round(a.bottom-f.bottom),a.top<f.top,v.right<=a.left]})()";
 assert.deepEqual(await evaluate(dockBox),[0,true,true],'she sits on the bar, peeks above it, and the version text stays clear of her');
 await shot('aldy-dock.png');
 assert.equal(await bx("d.querySelectorAll('.goal-streak canvas').length"),0,'the streak line carries no face');
 // 추첨 row: the tickets and what the next one takes, counted from the Baekjoon records
 for(let i=0;i<100&&!await bx("/추첨권 \\d+장|기록하면 추첨권/.test(d.querySelector('.goal-streak')?.textContent??'')");i++)await pause(80);
 assert.match(await bx("d.querySelector('.goal-streak').textContent"),/추첨.*(추첨권 \d+장|기록하면 추첨권)/,'the draw row shows tickets or how to earn them');
 // the draw row's ⓘ opens its rule on a click and closes on a click elsewhere
 await bx("d.querySelector('.draw-info .info-tip-button').click()");
 assert.equal(await bx("getComputedStyle(d.querySelector('.draw-info .info-tip-panel')).display"),'flex','a click on ⓘ says what a ticket is');
 assert.match(await bx("d.querySelector('.draw-info .info-tip-panel').textContent"),/Codeforces · AtCoder에서 내 실력보다 높은 문제.*AI를 썼는지는 따지지 않아요/);await shot('draw-info.png');
 assert.doesNotMatch(await bx("d.querySelector('.goal-streak').textContent"),/기준 레벨|브론즈 4/,'no unverified rule text on the dashboard');
 await bx("d.body.click()");
 assert.equal(await bx("getComputedStyle(d.querySelector('.draw-info .info-tip-panel')).display"),'none','a click elsewhere closes it');
 // her shirt button opens settings → 캐릭터: every item, the closed ones locked, the current choice marked, a live preview
 await evaluate("document.querySelector('#aldy-dock .aldy-dress').click()");
 await wait("document.getElementById('settings-drawer').open&&!document.getElementById('live2d-dress').hidden&&document.querySelectorAll('#character-items .companion-chip').length>20");
 const dressState="(()=>{const c=[...document.querySelectorAll('#character-items .companion-chip')];return [c.some(b=>b.disabled),"
  +"c.filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.dataset.id).sort().join(','),"
  +"c.filter(b=>b.dataset.kind==='outfit').map(b=>b.dataset.id+(b.disabled?'-':'+')).join(','),document.querySelector('[data-action=salute]').disabled]})()";
 assert.deepEqual(await evaluate(dressState),
  [true,'neutral,silver,uniform','uniform+,hoodie-,pyjamas-,labcoat-',true],'settings lists every item, locks the closed ones, marks the choice; the salute waits for the lab coat');
 assert.ok(!await evaluate("[...document.querySelectorAll('#character-items .companion-chip')].some(b=>b.dataset.id==='happy')"),'기쁨 is gone');
 const previewDrawn="(()=>{const c=document.getElementById('character-preview');return c.width>0&&c.getContext('2d').getImageData(c.width/2,c.height/3,1,1).data[3]>0})()";
 for(let i=0;i<150&&!await evaluate(previewDrawn);i++)await pause(80);
 assert.ok(await evaluate(previewDrawn),'the settings preview draws her');await shot('settings-character.png');
 // switching to the robot: settings and the status bar draw it; the dashboard is not touched and keeps its scroll
 await bx("d.scrollingElement.scrollTo(0,400)");const scrolled=await bx("d.scrollingElement.scrollTop");
 await evaluate("document.querySelector('#character-choice [data-character=robot]').click()");await pause(400);
 assert.ok(await evaluate("!!document.querySelector('#robot-preview svg')"),'settings shows the robot');
 const robotFaces="(()=>{const c=[...document.querySelectorAll('#robot-faces .companion-chip')];"
  +"return [c.length,c.filter(b=>b.disabled).length,c.find(b=>b.getAttribute('aria-pressed')==='true')?.dataset.id]})()";
 assert.deepEqual(await evaluate(robotFaces),
  [10,5,'robot-normal'],'the robot\'s ten faces: its five mood faces open, the rest by draws');
 assert.ok(await evaluate("!!document.querySelector('#aldy-dock .aldy-figure svg')"),'the status bar shows the robot');
 assert.equal(await bx("d.scrollingElement.scrollTop"),scrolled,'the dashboard keeps its place');
 await shot('settings-robot.png');
 await evaluate("document.querySelector('#character-choice [data-character=live2d]').click()");await pause(400);
 assert.ok(await evaluate("!!document.querySelector('#aldy-dock .aldy-canvas')"),'and back to Live2D');
 await evaluate("document.querySelector('#character-choice [data-character=off]').click()");await pause(200);
 assert.ok(await evaluate("document.getElementById('aldy-dock').hidden"),'끄기 hides her');
 await evaluate("document.querySelector('#character-choice [data-character=live2d]').click()");await pause(200);
 await evaluate("document.getElementById('settings-drawer').close()");
 checks.push('알디: on the status bar on every screen, talks when clicked; her shirt button opens settings with items and a preview');
 assert.equal(solvedacCalls.filter(c=>c.startsWith('/problems ')).length,0,'no solved.ac search before the explicit refresh');
 for(let i=0;i<120&&!await bx("!!d.querySelector('.boj-refresh')");i++)await pause(80);await bx("d.querySelector('.boj-refresh').click()");for(let i=0;i<120&&!await bx("[...d.querySelectorAll('.boj-group .boj-title')].some(a=>a.href.endsWith('/1874'))");i++)await pause(80);await shot('boj.png');
 // the new picks reach today's plan (R38 보충): 오늘 할 문제 lists the Baekjoon pick first, without a reload
 const inToday="(d.querySelector('.dashboard-issues')?.textContent??'').includes('스택 수열')";
 for(let i=0;i<100&&!await bx(inToday);i++)await pause(80);
 assert.ok(await bx(inToday),'today\'s plan takes the Baekjoon pick');checks.push('Baekjoon picks join today\'s plan for every-site learners');
 const solveButtons="[...d.querySelectorAll('.daily-issue-row')].every(r=>r.querySelector('button.dashboard-open')?.textContent==='풀기')";
 assert.ok(await bx(solveButtons),'오늘 할 문제 opens in the workspace (today\'s log), not the browser');
 // Pressing it again the same day asks solved.ac nothing and says so.
 const sent=solvedacCalls.length;await bx("d.querySelector('.boj-refresh').click()");
 const reusedShown="d.querySelector('.boj-refresh-status')?.textContent.startsWith('오늘 받은 추천이에요')";
 for(let i=0;i<100&&!await bx(reusedShown);i++)await pause(50);
 assert.ok(await bx(reusedShown),'a second press says the picks are from today');assert.equal(solvedacCalls.length,sent,'and sends no request');await shot('boj-again.png');
 assert.ok(solvedacCalls.some(c=>c.startsWith('/problems/1000')),'metadata for the recorded solve');for(const band of ['*4..5','*6..8','*9..10'])assert.ok(solvedacCalls.some(c=>c.startsWith('/problems ')&&c.includes(band)),'Silver III window Bronze II – Silver I, band '+band);
 assert.equal(await bx("[...d.querySelectorAll('.boj-group .boj-title')].some(a=>a.href.endsWith('/1000'))"),false,'solved and out-of-window problems are not offered');
 assert.ok(await bx("(()=>{const r=d.querySelector('.boj-group .boj-row.fit-item'),a=r.querySelector('.fit-a').getBoundingClientRect(),n=r.querySelector('.boj-dot'),dot=n.getBoundingClientRect();return Math.abs((dot.x+dot.width/2-a.x)/a.width-(Number(n.dataset.level)-.5)/30)<.01;})()"),'pick sits at its solved.ac level');checks.push('refresh calls solved.ac only and places an unsolved in-window problem on the level axis');
 await bx("d.querySelector('.boj-group .boj-open').click()");await wait("!document.querySelector('#capture-bar').hidden && document.querySelector('#capture-title').textContent.includes('1874')");checks.push('a dashboard BOJ pick feeds the capture bar');
 await evaluate("document.querySelector('#desktop-navigation [data-view=explorer],#desktop-navigation [data-route=explorer]').click()");
 const fx=e=>evaluate(`(()=>{const d=document.getElementById('learning-frame').contentDocument;return ${e}})()`);
 // List tab: the 백준 chip (checkbox + its own solved.ac tier select); submitting with a tier asks solved.ac once.
await fx("d.querySelector('[data-explorer-tab=list]').click()");
const chip="const c=d.querySelector('.platform-chip[data-platform=baekjoon]'),box=c&&c.querySelector('input'),q=c&&c.querySelector('select');";
for(let i=0;i<100&&!await fx("!!d.querySelector('.platform-chip[data-platform=baekjoon] select')");i++)await pause(80);
const before=solvedacCalls.length;
await fx(`(()=>{${chip}if(!box.checked)box.click();return true})()`);await pause(300);
assert.equal(await fx(`(()=>{${chip}return [...q.options].map(o=>o.value).join(',')})()`),',bronze,silver,gold,platinum,diamond,ruby,unknown','Baekjoon difficulty uses solved.ac tiers');
await fx(`(()=>{${chip}q.value='silver';q.dispatchEvent(new Event('change'));return true})()`);await pause(300);
await fx("d.querySelector('.explorer-toolbar').requestSubmit()");
// Settled: the solved.ac answer is noted, the reload after it has drawn the list, and nothing is loading.
const listed="!!d.querySelector('.explorer-boj-note')?.textContent&&!d.querySelector('.explorer-loading')&&[...d.querySelectorAll('.explorer-row strong')].some(n=>n.textContent==='스택 수열')";
for(let i=0;i<150&&!await fx(listed);i++)await pause(80);
assert.ok(await fx(listed),'searched Baekjoon problem is listed');
assert.ok(await fx("d.querySelector('.explorer-row .tier-badge[data-tier=silver] .tier-badge-name')?.textContent.startsWith('Silver')"),'tier shown as badge + text');
assert.equal(solvedacCalls.filter((c,i)=>i>=before&&c.startsWith('/problems ')).length,1,solvedacCalls.slice(before).join(' ; '));assert.ok(solvedacCalls.at(-1).includes('*s'),solvedacCalls.at(-1));checks.push('explorer finds Baekjoon problems through solved.ac with a tier filter');

 await fx("[...d.querySelectorAll('.explorer-row')].find(n=>n.textContent.includes('스택 수열')).click()");
 for(let i=0;i<60&&!await fx("!!d.querySelector('.problem-details')");i++)await pause(80);
 assert.ok(await fx("d.querySelector('.problem-details')?.textContent.includes('baekjoon:1874')"),'row opens the problem panel');
 assert.ok(await fx("[...d.querySelectorAll('a[href]')].some(a=>a.href==='https://www.acmicpc.net/problem/1874')"),'panel links the official BOJ page');checks.push('a Baekjoon row opens the panel with the official page link');
 // Map mode with 백준 selected: problems already in the local solved.ac cache join the concept map (no new request).
 const mapCalls=solvedacCalls.length;await fx("d.querySelector('[data-explorer-tab=visual]').click()");await pause(300);
 await fx("d.querySelector('[data-explorer-mode=map]').click()");await pause(300);
 // 백준 in the map's filter (select + 적용): today's plan may keep an untried Codeforces pick, and the map would centre on it.
 const pick="[...d.querySelectorAll('select')].find(x=>x.getAttribute('aria-label')==='문제 플랫폼'&&x.isConnected&&[...x.options].some(o=>o.value==='baekjoon'))";
 for(let i=0;i<150&&!await fx('!!'+pick);i++)await pause(80);
 await fx(`(()=>{const s=${pick};s.value='baekjoon';s.dispatchEvent(new Event('change',{bubbles:true}));s.parentElement.querySelector('button').click();return true})()`);
 // The map can draw before the cached tier labels arrive: wait for the exact node, not just any BOJ circle.
 const tierOnMap="[...d.querySelectorAll('.concept-problem')].some(n=>n.dataset.key==='baekjoon:1874'&&/Silver/.test(n.getAttribute('aria-label')))";
 const onMap="[...d.querySelectorAll('.concept-problem')].some(n=>n.dataset.key==='baekjoon:1874')";
 for(let i=0;i<150&&!await fx(onMap);i++)await pause(80);
 assert.ok(await fx(onMap)&&!await fx(tierOnMap),'with 난이도 표시하기 off the map names no tier');
 assert.equal(await fx("d.querySelectorAll('.graph-canvas :is(image,img)').length"),0,'and draws no tier icon');
 await fx("d.querySelector('.difficulty-toggle').click()");
 for(let i=0;i<150&&!await fx(tierOnMap);i++)await pause(80);

 assert.ok(await fx(tierOnMap),'cached BOJ problem sits on the map with its tier name');
 // Map labels: the text is part of the click target, and no label covers another problem's mark.
 const labelHit="(n=>{const r=n.querySelector('.tree-label').getBoundingClientRect();return d.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('.concept-problem')===n})"
  +"([...d.querySelectorAll('.concept-problem')].find(n=>n.dataset.key==='baekjoon:1874'))";
 assert.ok(await fx(labelHit),'clicking a map label hits its own problem');
 const covered="(()=>{const box=e=>e.getBoundingClientRect(),hit=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;"
  +"const marks=[...d.querySelectorAll('.concept-problem')].map(g=>[g,box(g.querySelector('.problem-mark'))]);"
  +"return [...d.querySelectorAll('.concept-problem')].flatMap(g=>marks.filter(([o,m])=>o!==g&&hit(box(g.querySelector('.tree-label')),m)).map(([o])=>o.dataset.key))})()";
 assert.deepEqual(await fx(covered),[],'no map label covers another mark');checks.push('map labels are click targets and cover no other mark');
 assert.ok(!await fx("d.body.innerText.includes('카탈로그 불러오기가 실패')"),'백준 map mode never asks the catalog list for 백준 (it would answer 400)');
 assert.equal(solvedacCalls.length,mapCalls,'map reads the cache only: '+solvedacCalls.slice(mapCalls).join(' ; '));checks.push('explorer map shows cached Baekjoon problems with tier names, no network');
 const navState=()=>evaluate("(()=>{const r=id=>document.getElementById(id).getBoundingClientRect(),a=r('ui-language'),b=r('open-dashboard-settings');return {shown:[...document.querySelectorAll('.dashboard-top-navigation>[data-dashboard-route]')].filter(x=>!x.hidden).length,more:!document.getElementById('dashboard-route-menu').hidden,menu:[...document.querySelectorAll('#dashboard-navigation [data-view]')].filter(x=>!x.hidden).map(x=>x.dataset.view).join(','),overlap:!(a.right<=b.left||b.right<=a.left)}})()");
 await call('Emulation.setDeviceMetricsOverride',{width:1440,height:800,deviceScaleFactor:1,mobile:false});await pause(300);
 let nav=await navState();assert.deepEqual([nav.shown,nav.more,nav.overlap],[6,false,false],JSON.stringify(nav));
 await call('Emulation.setDeviceMetricsOverride',{width:600,height:800,deviceScaleFactor:1,mobile:false});await pause(300);
 nav=await navState();assert.ok(nav.more&&nav.shown<6&&nav.menu.split(',').length===6-nav.shown&&!nav.overlap,JSON.stringify(nav));checks.push('top bar: language and settings never overlap; 더 보기 appears only when routes overflow');
 // Typing code in a daily log: Enter keeps and adds indentation, brackets close themselves, `}` steps back.
 await call('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await evaluate("document.querySelector('#desktop-navigation [data-route=workspace],#desktop-navigation [data-view=workspace]').click()");
 await wait("!!document.querySelector('#files button[data-path$=\".md\"]')");
 await evaluate("document.querySelector('#files button[data-path$=\".md\"]').click()");await wait("document.querySelector('.cm-content')?.innerText.length>0");
 await evaluate("document.querySelector('.cm-content').focus()");
 const key=async(k,code=k,vk=0,modifiers=0)=>{for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:k,code,windowsVirtualKeyCode:vk,modifiers});};
 const typeText=async text=>{for(const ch of text){if(ch==='\n')await key('Enter','Enter',13);else await call('Input.insertText',{text:ch});await pause(15);}};
 await key('End','End',35,4);await key('End','End',35,2);await pause(100);
 await typeText('\n```python\nfor i in range(3):\nif i:\nprint(i)\n');
 // one Backspace takes back one level (8 → 4 spaces); another at 4 spaces goes to the line start
 await key('Backspace','Backspace',8);await typeText('x = [1, 2]\n');
 await key('Backspace','Backspace',8);await typeText('```\n```cpp\nint main() {\nreturn 0;\n}\n```\n```java\nclass Main {\nvoid f() {\nx();\n}\n}\n```');await pause(200);
 const typed=await evaluate("(()=>{const t=document.querySelector('.cm-content').innerText;return t.slice(t.lastIndexOf('```python'))})()");
 assert.equal(typed.replace(/\u00a0/g,' '),'```python\nfor i in range(3):\n    if i:\n        print(i)\n    x = [1, 2]\n```\n'
  +'```cpp\nint main() {\n    return 0;\n}\n```\n```java\nclass Main {\n    void f() {\n        x();\n    }\n}\n```',JSON.stringify(typed));
 assert.ok(await evaluate("(()=>{const a=document.getElementById('aldy-dock');return !a.hidden&&a.getBoundingClientRect().width>0})()"),'알디 stays on screen in the code workspace');
 await shot('code-indent.png');
 // 오늘 푼 문제 가져오기: one press, and it says what it did (here: nothing from today besides what the log names)
 await evaluate("document.getElementById('import-today').click()");
 await wait("/오늘 푼 문제|가져올 오늘 문제/.test(document.getElementById('notice').textContent)");
 assert.ok(await evaluate("(()=>{const b=document.getElementById('import-today').getBoundingClientRect(),s=document.getElementById('save').getBoundingClientRect();return Math.abs(b.top-s.top)<4})()"),
  'the import button sits on the toolbar line');
 checks.push('오늘 푼 문제 가져오기 answers with what it found');checks.push('code typing (Python, C++, Java): Enter indents after : and {, brackets close themselves, } steps back');
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({ok:true,checks},null,2));
}finally{socket?.close();chrome.kill();await desktop?.close();await engine?.close?.();await rm(temp,{recursive:true,force:true}).catch(()=>{});}
