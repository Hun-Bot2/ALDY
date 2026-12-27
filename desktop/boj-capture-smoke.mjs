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
 // Enough problems of one concept for 개념 연결망 to draw it; far above the learner's level, so today's plan never takes them.
 const geometry=Array.from({length:12},(_,i)=>({key:`codeforces:${900+i}A`,platform:'codeforces',title:'Geo '+i,url:`https://codeforces.com/problemset/problem/${900+i}/A`,
  difficulty_kind:'cf_rating',difficulty_value:3500,concepts:[{id:'geometry',status:'ai_reviewed',via:'tag:geometry'}]}));
 // Core converts to Gold V, above this learner's window: with Baekjoon problems fetched, the random mix (R55) has only those.
 const catalog=catalogFromData({problems:[...geometry,{key:'codeforces:1A',platform:'codeforces',title:'Core',url:'https://codeforces.com/problemset/problem/1/A',difficulty_kind:'cf_rating',difficulty_value:1500,concepts:[{id:'greedy',status:'ai_reviewed',via:'tag:greedy'}]},{key:'codeforces:2A',platform:'codeforces',title:'FFT',url:'https://codeforces.com/problemset/problem/2/A',difficulty_kind:'cf_rating',difficulty_value:1200,concepts:[{id:'polynomials-fft',status:'ai_reviewed',via:'tag:fft'}]}],concepts:[{id:'greedy'},{id:'polynomials-fft'},{id:'geometry'}]});
 engine=await startLocal({port:0,database:':memory:',curriculum:{schema_version:1,curriculum_version:'fixture',problems:[],relationships:[]},appToken:token,allowedOrigin:desktop.url,catalogProvider:()=>catalog,companyProvider:()=>({available:false}),autoGitSync:false,progressionVersion:'engine-4',solvedacGet:async(path,query)=>{solvedacCalls.push(path+' '+(query?.q??''));if(path==='/problems')return {total:2,problems:[{problemId:1874,titles:[{language:'ko',title:'스택 수열'}],level:9,tags:[{key:'ds'},{key:'stack'}],solvedUserCount:40000},{problemId:1000,titles:[{language:'ko',title:'A+B'}],level:8,tags:[{key:'impl'}],solvedUserCount:300000}]};return {problemId:Number(path.split('/').pop()),titles:[{language:'ko',title:'A+B'}],level:8,tags:[{key:'impl'},{key:'arithmetic'}],solvedUserCount:300000};}});connection.url=engine.url;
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
 // Windows differ in size and ratio: every tier must be on top where the mouse lands, inside the dialog, in each of them.
 const size=(width,height)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 const hiddenTiers=id=>evaluate(`(()=>{const p=document.getElementById('${id}'),d=p.closest('dialog').getBoundingClientRect();
  return [...p.querySelectorAll('button:not(:disabled)')].filter(b=>{b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
   return !b.contains(document.elementFromPoint(x,y))||r.left<d.left||r.right>d.right;}).length;})()`);
 const scope=value=>evaluate(`document.querySelector('[name=platform_scope][value=${value}]').click()`);
 await click('profile-tier-button');
 for(const [width,height] of [[1920,1080],[1280,800],[1024,768],[1000,560],[600,800]]){
  await size(width,height);
  for(const [where,ids] of [['all',['profile-tier']],['baekjoon',['profile-tier','profile-target-tier']]]){
   await scope(where);
   for(const id of ids){
    await click(id+'-button');await wait(`!document.getElementById('${id}-picker').hidden`);await pause(300);
    assert.equal(await hiddenTiers(id+'-picker'),0,`${id} at ${width}x${height}, ${where}: every tier can be clicked`);
    await click(id+'-button');
   }
  }
 }
 await size(1280,800);await scope('all');await click('profile-tier-button');checks.push('tier pickers: every tier can be clicked in five window shapes, both scopes');
 await evaluate("document.querySelector('#profile-tier-picker [data-value=silver3]').click()");await wait("document.querySelector('#profile-tier-picker').hidden");
 assert.equal(await evaluate("document.querySelector('#profile-tier').value+'|'+document.querySelector('#profile-tier-text').textContent+'|'+document.querySelector('#profile-tier-badge img')?.getAttribute('src')"),'silver3|Silver III|/solvedac-tier/8.svg');checks.push('tier grid picks Silver III in two clicks; the badge shows the official solved.ac icon');
 await evaluate("document.querySelector('[data-months=\"3\"]').click()");assert.match(await evaluate("document.querySelector('#profile-date-dday').textContent"),/^D-\d+$/);assert.equal(await evaluate("document.querySelector('[data-months=\"3\"]').getAttribute('aria-pressed')"),'true');
 await click('profile-date-button');await wait("!document.querySelector('#profile-date-calendar').hidden");const month=await evaluate("document.querySelector('.cal-head strong').textContent");
 await evaluate("document.querySelector('.cal-nav[data-nav=\"1\"]').click()");assert.notEqual(await evaluate("document.querySelector('.cal-head strong').textContent"),month);
 await evaluate("document.querySelector('.cal-day:not(:disabled)').click()");await wait("document.querySelector('#profile-date-calendar').hidden && /^\\d{4}-\\d{2}-\\d{2}$/.test(document.querySelector('#profile-date').value)");checks.push('calendar: presets, D-day, month navigation, day pick');
 // the last solve without AI help uses the same calendar, up to today
 await click('profile-last-unaided-button');await wait("!document.querySelector('#profile-last-unaided-calendar').hidden");
 assert.equal(await evaluate("document.querySelector('#profile-last-unaided-calendar [data-nav=\"1\"]').disabled"),true,'no month after this one');
 await evaluate("document.querySelector('#profile-last-unaided-calendar .cal-day.today').click()");
 assert.match(await evaluate("document.querySelector('#profile-last-unaided').value"),/^\d{4}-\d{2}-\d{2}$/);
 assert.equal(await evaluate("document.querySelectorAll('#profile-dialog legend .optional-badge').length"),6,'every question says 필수 or 선택');
 checks.push('survey: each question is marked; both dates share one calendar');
 await evaluate("document.querySelector('[data-minutes=\"90\"]').click()");assert.equal(await evaluate("document.querySelector('#profile-minutes').value"),'90');
 assert.equal(await evaluate("(d=>d.scrollWidth<=d.clientWidth)(document.querySelector('#profile-dialog'))"),true,'survey has no horizontal overflow');
 assert.equal(await evaluate("[...document.querySelectorAll('.confidence-option')].slice(0,5).map(l=>l.textContent.replace(/\\s+/g,' ').trim()).join('|')"),'1하나도 기억이 안 나요|2조금 기억나요|3적당한 걸로 주세요|4꽤 자신 있어요|5자신 있어요','every scale value shows its meaning');
 await evaluate("document.querySelector('input[name=self_level][value=\"3\"]').checked=true");checks.push('confidence 1–5 shows number and meaning together');await value('profile-goal','하반기 공채 코딩 테스트');await value('profile-date','2027-03-31');await value('profile-minutes','90');
 await evaluate("document.querySelector('#profile-form').requestSubmit()");await wait("!document.querySelector('#profile-dialog').open");
 const state=await(await fetch(engine.url+'/api/state',{headers:{Origin:desktop.url,'X-App-Token':token}})).json();
 assert.equal(state.preferences.learner_profile.purpose,'coding_test');assert.deepEqual(state.preferences.learner_profile.self_ratings,{codeforces:1400});assert.equal(state.preferences.learner_profile.self_level,3);assert.equal(state.preferences.weekday_minutes,90);checks.push('survey answers saved as learner_profile');
 const journal=await(await fetch(engine.url+'/api/journal',{headers:{Origin:desktop.url,'X-App-Token':token}})).json();
 const plan=JSON.stringify(journal.plan); // the plan of now: the day's history keeps the picks made before the survey
 assert.ok(plan.includes('codeforces:1A'));assert.ok(!plan.includes('"problem_key":"codeforces:2A"'),'coding_test scope excludes FFT candidate');checks.push('coding_test purpose narrows the v3 recommendation');
 await click('open-settings');await wait("document.querySelector('#settings-drawer').open");
 await evaluate("document.querySelector('[data-settings-target=submission-sync]').click()");await wait("(()=>{const i=document.querySelector('#settings-solvedac .boj-credit img');return i.complete&&i.naturalWidth===524;})()");await shot('settings-boj-credit.png');
 assert.match(await evaluate("document.querySelector('#settings-solvedac .boj-credit').textContent"),/ALDY는 백준 온라인 저지의 공식 앱이나 제휴 앱이 아닙니다\./,'the BOJ logo carries the not-official sentence');assert.match(await evaluate("document.querySelector('#settings-solvedac .boj-credit').textContent"),/티어 아이콘은 solved\.ac의 자산입니다\./,'the tier icon credit is on screen');checks.push('settings shows the bundled BOJ logo with the not-official sentence');
 await evaluate("document.querySelector('[data-settings-target=settings-repository]')?.click()");await value('repo-operation','create');const repo=join(temp,'solutions');await value('repo-path',repo);await evaluate("document.querySelector('#repository-form').requestSubmit()");await wait("document.querySelector('#repositories').options.length===1 && !document.querySelector('#settings-drawer').open");
 execFileSync('git',['-C',repo,'config','user.name','Fixture']);execFileSync('git',['-C',repo,'config','user.email','fixture@example.invalid']);
 await evaluate("document.querySelector('#open-problem')?.click()");await wait("document.querySelector('#problem-dialog').open");await value('problem-url','1000');await evaluate("document.querySelector('#problem-form').requestSubmit()");
 await wait("!document.querySelector('#capture-bar').hidden");assert.match(await evaluate("document.querySelector('#capture-title').textContent"),/백준 1000/);checks.push('bare Baekjoon number adds a row and shows the capture bar');
 await evaluate("window.open=()=>null;HTMLAnchorElement.prototype.click=function(){window.__opened=this.href;}");
 await click('capture-open');await wait("window.__opened==='https://www.acmicpc.net/problem/1000'");
 // R53: opening the problem starts nothing; the learner starts, pauses and resumes the clock.
 const clock=()=>evaluate("[document.querySelector('#capture-timer').textContent,document.querySelector('#capture-clock').textContent.trim()].join('|')");
 assert.equal(await clock(),'|타이머 시작');await shot('timer-ready.png');
 await click('capture-clock');await wait("/^0:00:0[1-9]$/.test(document.querySelector('#capture-timer').textContent)");assert.match(await clock(),/\|일시정지$/);
 await click('capture-clock');const stopped=await clock();assert.match(stopped,/^0:00:0\d\|이어서 재기$/);await pause(1200);assert.equal(await clock(),stopped,'a paused clock stands still');
 // The name, the time and the words on the buttons stand on one line (they were 3px apart on the baseline of an icon button).
 const middles=await evaluate(`['#capture-title','#capture-timer','#capture-clock-label','#capture-open>span'].map(q=>{
  const r=document.createRange();r.selectNodeContents(document.querySelector(q));const b=r.getBoundingClientRect();return (b.top+b.bottom)/2;})`);
 assert.ok(Math.max(...middles)-Math.min(...middles)<=1,'record bar: the words stand on one line '+middles);
 await shot('timer-paused.png');await click('capture-clock');checks.push('문제 열기 opens the official page; 타이머 시작 starts, pauses and resumes the clock');
 await shot('capture.png');
 // R52: at 40 minutes one line asks whether to go on, without taking the focus or saving anything; once more later on.
 // The clock of the page is moved, not the timer.
 const after=async minutes=>{await evaluate(`Date.now=()=>window.__now()+${minutes}*60000`);await pause(1300);
  return evaluate("document.querySelector('#capture-check').hidden?'':document.querySelector('#capture-check-text').textContent");};
 await wait("Array.isArray(JSON.parse(localStorage.getItem('aldy.capture.v1')).checks)");await evaluate("window.__now=Date.now.bind(Date)");
 assert.equal(await after(39),'');assert.match(await after(41),/^40분이 지났어요/);
 assert.equal(await evaluate("Boolean(document.activeElement?.closest('#capture-check'))"),false,'the line takes no focus');await shot('time-check.png');
 await click('capture-check-go');assert.equal(await evaluate("document.querySelector('#capture-check').hidden"),true);assert.equal(await after(42),'','asked once');
 assert.match(await after(71),/^70분이 지났어요/);await shot('time-check-second.png');
 await click('capture-check-stop');await wait("!document.querySelector('#capture-review').hidden");
 assert.equal(await evaluate("document.querySelector('#capture-stuck').hidden+'|'+document.querySelector('#capture-minutes').value"),'false|72');await shot('time-check-stop.png');
 await evaluate("Date.now=window.__now");await click('capture-cancel');await evaluate("document.querySelector('#open-problem')?.click()");await wait("document.querySelector('#problem-dialog').open");
 await value('problem-url','1000');await evaluate("document.querySelector('#problem-form').requestSubmit()");await wait("!document.querySelector('#capture-bar').hidden");await click('capture-clock');
 await wait("/^0:00:0\\d$/.test(document.querySelector('#capture-timer').textContent)");checks.push('the timer asks at 40 and 70 minutes, once each, and opens 못 풀었어요');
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
 await wait("[...document.querySelectorAll('#code-history-content .code-history-row strong')].some(n=>n.textContent==='백준 1000')");
 checks.push('풀이 이력 shows the records of the problems in the open file');
 assert.equal(await evaluate("Boolean(document.querySelector('.explorer-foot #refresh-files'))&&!document.querySelector('#file-explorer .text-control[data-ui-phrase=설정],#repository-settings')"),true,'refresh in the footer, no settings button in the explorer');
 const tabs=()=>evaluate("document.querySelectorAll('#buffer-tabs .buffer-tab').length");const openTabs=await tabs();assert.ok(openTabs>=1);
 await evaluate("document.querySelector('#buffer-tabs .buffer-tab-close').click()");await wait(`document.querySelectorAll('#buffer-tabs .buffer-tab').length===${openTabs-1}`);checks.push('a file tab closes with its × button');
 // Baekjoon picks live on the dashboard (solved.ac level axis); the old toolbar dialog is gone.
 await evaluate("document.querySelector('[data-dashboard-route=dashboard]').click()");
 const bx=e=>evaluate(`(()=>{const d=document.getElementById('learning-frame').contentDocument;return ${e}})()`);
 // The section can render before the survey estimate arrives; wait for the text instead of checking once.
 const surveyShown="(()=>{const t=d.querySelector('.boj-group:not([hidden])')?.textContent??'';"
  +"return t.includes('Silver III')&&t.includes('유형 0/27')&&t.includes('유형마다 1문제까지 27문제 남음');})()";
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
 // Study calendar: a click on a day opens its dialog; there is no week view and no second small calendar.
 await evaluate("document.querySelector('[data-dashboard-route=calendar]').click()");
 for(let i=0;i<60&&!await bx("d.querySelector('.calendar-cell')");i++)await pause(50);
 await bx("d.querySelector('.calendar-cell:not(.is-today)').click()");
 assert.ok(await bx("Boolean(d.querySelector('dialog.inspector-dialog[open] .daily-content'))"),'a day opens a dialog');
 assert.equal(await bx("d.querySelectorAll('.calendar-mini,.calendar-view-switch').length"),0);
 await bx("d.querySelector('.inspector-dialog .inspector-close').click()");
 assert.equal(await bx("d.querySelectorAll('dialog[open]').length"),0,'and closes');
 await evaluate("document.querySelector('[data-dashboard-route=dashboard]').click()");
 for(let i=0;i<60&&!await bx("d.querySelector('.concept-view')");i++)await pause(50);
 // Every settings tab is in view in each language.
 for(const lang of ['en','ja','ko']){
  await evaluate(`document.querySelector('[data-locale=${lang}]').click();document.getElementById('open-dashboard-settings').click()`);await pause(150);
  assert.equal(await evaluate("(()=>{const n=document.querySelector('.settings-jump'),r=n.getBoundingClientRect();"
   +"return [...n.children].filter(b=>b.getBoundingClientRect().right>r.right+1).length;})()"),0,`${lang}: settings tabs in view`);
  await evaluate("document.getElementById('settings-drawer').close()");
 }
 checks.push('study calendar: a day opens its dialog; settings tabs fit in ko, en, ja');
 const drawn="(()=>{const c=document.querySelector('#aldy-dock .aldy-canvas');if(!c||!c.width)return false;return c.getContext('2d').getImageData(c.width/2,c.height/3,1,1).data[3]>0;})()";
 for(let i=0;i<150&&!await evaluate(drawn);i++)await pause(80);
 assert.ok(await evaluate(drawn),'the character is drawn on the status bar');
 await evaluate("document.querySelector('#aldy-dock .aldy-canvas').click()");await pause(100);
 assert.ok(await evaluate("!document.querySelector('#aldy-dock .aldy-bubble').hidden"),'clicking her opens a bubble');
 // A notice is her speech: at her side, in place of her small talk; 개념별 숙련도 closes the dashboard's side panel.
 await bx("d.defaultView.dispatchEvent(new Event('offline'))");await wait("document.getElementById('notice').textContent.startsWith('오프라인이에요.')");
 assert.ok(await evaluate("(()=>{const n=document.getElementById('notice').getBoundingClientRect(),f=document.querySelector('.aldy-figure').getBoundingClientRect();"
  +"return n.right<=f.left+4&&f.left-n.right<30&&n.bottom<=innerHeight&&n.bottom>f.top;})()"),'the notice opens at her side');
 assert.equal(await evaluate("getComputedStyle(document.querySelector('.aldy-bubble')).display"),'none','one bubble at a time');
 await evaluate("document.querySelector('#notice .notice-dismiss').click()");
 assert.ok(await bx("d.querySelector('.dashboard-secondary>section:last-of-type')?.classList.contains('concept-view')"),'the mastery is the last block of the side panel');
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
 const solveButtons="[...d.querySelectorAll('.daily-issue-row')].every(r=>r.querySelector('button.dashboard-open')?.textContent.trim()==='풀기'"
  +"&&r.querySelector('button.dashboard-open .ui-icon'))";
 assert.ok(await bx(solveButtons),'오늘 할 문제 opens in the workspace (today\'s log), not the browser');
 // Pressing it again the same day asks solved.ac nothing and says so.
 const sent=solvedacCalls.length;await bx("d.querySelector('.boj-refresh').click()");
 const reusedShown="d.querySelector('.boj-refresh-status')?.textContent.startsWith('오늘 받은 추천이에요')";
 for(let i=0;i<100&&!await bx(reusedShown);i++)await pause(50);
 assert.ok(await bx(reusedShown),'a second press says the picks are from today');assert.equal(solvedacCalls.length,sent,'and sends no request');await shot('boj-again.png');
 assert.ok(solvedacCalls.some(c=>c.startsWith('/problems/1000')),'metadata for the recorded solve');
 // R52: helped on a Silver III problem, so the level is one below the survey's Silver III.
 for(const band of ['*3..4','*5..7','*8..9'])assert.ok(solvedacCalls.some(c=>c.startsWith('/problems ')&&c.includes(band)),'Silver IV window Bronze III – Silver II, band '+band);
 assert.equal(await bx("[...d.querySelectorAll('.boj-group .boj-title')].some(a=>a.href.endsWith('/1000'))"),false,'a solved problem is not offered');
 // Hidden levels: one mark per row and no level axis (it would only repeat the hidden value); shown levels bring the axis back.
 const visibleIn=sel=>"[...d.querySelectorAll('.boj-group .boj-row.fit-item')].map(r=>[...r.querySelectorAll('"+sel+"')].filter(n=>n.getClientRects().length).length)";
 assert.equal(await bx("d.documentElement.dataset.hideDifficulty"),'true','levels start hidden');
 assert.ok((await bx(visibleIn('.difficulty-value'))).every(n=>n===1),'one hidden-level mark per row');
 assert.ok((await bx(visibleIn('.fit-a'))).every(n=>n===0),'and no axis while hidden');
 await bx("d.documentElement.dataset.hideDifficulty='false'");
 assert.ok(await bx("(()=>{const r=d.querySelector('.boj-group .boj-row.fit-item'),a=r.querySelector('.fit-a').getBoundingClientRect(),n=r.querySelector('.boj-dot'),dot=n.getBoundingClientRect();return Math.abs((dot.x+dot.width/2-a.x)/a.width-(Number(n.dataset.level)-.5)/30)<.01;})()"),'pick sits at its solved.ac level');checks.push('refresh calls solved.ac only and places an unsolved in-window problem on the level axis');
 await bx("d.documentElement.dataset.hideDifficulty='true'");
 // 오늘 할 문제 keeps to today: the plan's own picks, not every candidate.
 const picks="[...d.querySelectorAll('.issue-lane-head[data-region=today]+.daily-issue-list .event-symbol')]";
 assert.ok(await bx(picks+'.length>0&&'+picks+".every(n=>n.classList.contains('is-today'))"),'the lower list holds no plain candidates');
 // A region of 오늘의 학습 opens its problems beside it; a problem there opens its detail, with a way back to the list.
 await bx("d.querySelector('.pipeline-region[data-region=today]').click()");await pause(200);
 const panelRows="d.querySelectorAll('.pipeline-explanation .daily-issue-row').length";
 assert.ok(await bx("!d.querySelector('.pipeline-explanation').hidden")&&await bx(panelRows)>0,'the region lists its problems in the side panel');
 assert.equal(await bx("d.querySelector('.pipeline-region[data-region=today]').getAttribute('aria-pressed')"),'true');
 for(const width of [820,1000,1280]){
  await call('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});await pause(300);await bx("d.scrollingElement.scrollTo(0,0)");
  const onScreen="(()=>{const v=d.defaultView,r=d.querySelector('.pipeline-explanation').getBoundingClientRect();"
   +"return r.height>80&&r.top>=0&&r.top<v.innerHeight-80&&r.left>=0&&r.right<=v.innerWidth})()";
  assert.ok(await bx(onScreen),'and the panel is on screen in a window '+width+' wide');
 }
 await shot('region-panel.png');
 await bx("d.querySelector('.pipeline-explanation .daily-issue-row .workspace-row').click()");await pause(200);
 assert.ok(await bx("!!d.querySelector('.pipeline-detail-kind')"),'a problem opens its detail in the same panel');
 await bx("d.querySelector('.pipeline-detail-full').click()");await pause(400);
 assert.equal(await bx("d.querySelectorAll('dialog[open] details').length"),0,'the problem window has nothing to unfold');
 assert.ok(await bx("!!d.querySelector('dialog[open] .evidence-calc tr.is-total')"),'and shows the score table at once');await shot('problem-window.png');
 await bx("d.querySelector('dialog[open]').close()");await pause(200);
 await bx("d.querySelector('.pipeline-detail-kind').click()");await pause(200);assert.ok(await bx(panelRows)>0,'back to the list');
 await bx("d.querySelector('.pipeline-region[data-region=today]').click()");await pause(200);
 assert.equal(await bx("d.querySelector('.pipeline-region[data-region=today]').getAttribute('aria-pressed')"),'false','pressing the region again closes the panel');
 checks.push('a region opens its problems beside it; the problem window has no folds');
 await bx("d.querySelector('.boj-group .boj-open').click()");await wait("!document.querySelector('#capture-bar').hidden && document.querySelector('#capture-title').textContent.includes('1874')");checks.push('a dashboard BOJ pick feeds the capture bar');
 await evaluate("document.querySelector('#desktop-navigation [data-view=explorer],#desktop-navigation [data-route=explorer]').click()");
 const fx=e=>evaluate(`(()=>{const d=document.getElementById('learning-frame').contentDocument;return ${e}})()`);
 // 문제 탐색 opens on 오늘의 추천; a concept in 개념 연결망 lists problems to solve.
 for(let i=0;i<150&&!await fx("!!d.querySelector('[data-explorer-mode]')");i++)await pause(80);
 const modes="[...d.querySelectorAll('[data-explorer-mode]')].map(b=>b.dataset.explorerMode+(b.getAttribute('aria-pressed')==='true'?'*':'')).join(',')";
 assert.equal(await fx(modes),'map*,network,distribution');
 await fx("d.querySelector('[data-explorer-mode=network]').click()");
 const node="d.querySelector('.net-node')";for(let i=0;i<150&&!await fx('!!'+node);i++)await pause(80);
 await fx(node+".dispatchEvent(new MouseEvent('click',{bubbles:true}))");
 for(let i=0;i<150&&!await fx("!!d.querySelector('.net-problem .dashboard-open')");i++)await pause(80);
 assert.ok(await fx("!!d.querySelector('.net-problem .dashboard-open')"),'the concept lists problems with 풀기: '+await fx("d.querySelector('.net-side')?.innerText"));
 await shot('concept-problems.png');
 // A language change reaches this screen while it is open; only problem titles stay as they are.
 for(const [lang,label] of [['en','Concept network'],['ko','개념 연결망']]){
  await evaluate("document.querySelector('[data-locale="+lang+"]').click()");
  const tab="d.querySelector('[data-explorer-mode=network]')?.textContent.trim()";for(let i=0;i<150&&await fx(tab)!==label;i++)await pause(80);
  assert.equal(await fx(tab),label,'문제 탐색 is drawn again in '+lang);
 }
 for(let i=0;i<150&&!await fx("!!d.querySelector('.net-node')");i++)await pause(80);
 checks.push('문제 탐색 follows a language change while it is open');
 checks.push('문제 탐색 starts with 오늘의 추천; a concept lists problems to solve');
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
 assert.ok(await fx("d.querySelector('.problem-details')?.textContent.includes('1874')&&!d.querySelector('.problem-details').textContent.includes('baekjoon:')"),'row opens the problem panel');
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
 // 못 풀었어요 (R48): a wrong try asks whether to go on; stopping records X, commits it and brings the problem back.
 await evaluate("document.querySelector('#open-problem').click()");await wait("document.querySelector('#problem-dialog').open");
 await value('problem-url','1001');await evaluate("document.querySelector('#problem-form').requestSubmit()");
 await wait("/1001/.test(document.querySelector('#capture-title').textContent)&&!document.querySelector('#capture-bar').hidden");await click('capture-open');await click('capture-clock');
 const asked=()=>evaluate("[...document.querySelectorAll('#capture-review [data-capture-when]')].filter(n=>!n.hidden).map(n=>n.id||n.textContent.replace(/\\s+/g,' ').trim())");
 await pause(30);await click('capture-wrong');await wait("!document.querySelector('#capture-review').hidden");
 assert.deepEqual(await asked(),['계속 풀까요, 여기서 마칠까요? 못 푼 문제는 복습으로 다시 나와요','capture-stuck','capture-resume']);
 assert.equal(await evaluate("document.querySelector('#capture-note-label').textContent"),'어디서 막혔나요?');await shot('stuck.png');
 assert.equal(await evaluate("document.querySelector('#capture-skip').offsetParent"),null,'a problem the learner chose has no skip button');
 for(const lang of ['en','ja','ko']){
  await evaluate(`document.querySelector('#language-menu [data-locale=${lang}]').click()`);await pause(120);await shot('stuck-'+lang+'.png');
  const [fits,level]=await evaluate("(()=>{const b=document.getElementById('capture-bar'),y=id=>document.getElementById(id).getBoundingClientRect().top;"
   +"return [b.scrollWidth<=b.clientWidth+1,Math.abs(y('capture-stuck')-y('capture-resume'))<2]})()");
  assert.ok(fits&&level,lang+': the two answers stand side by side');
 }
 await click('capture-resume');assert.equal(await evaluate("document.querySelector('#capture-review').hidden"),true,'going on closes the question');
 await click('capture-solved');assert.deepEqual((await asked()).slice(1),['capture-review-yes','capture-review-no'],'solved asks about help only');
 await click('capture-wrong');await click('capture-stuck');await wait("document.querySelector('#capture-bar').hidden");
 const stuckLog=await readFile(join(repo,'baekjoon',today.slice(2)+'.md'),'utf8');
 assert.match(stuckLog,new RegExp(`\\| https://www\\.acmicpc\\.net/problem/1001 \\| X \\| 1m \\| \\| .*tried_at: ${today}; date_source: app`),stuckLog);
 assert.equal(execFileSync('git',['-C',repo,'log','-1','--format=%s'],{encoding:'utf8'}).trim(),'study: try baekjoon:1001');
 // The recommended problem opened before keeps its own title; the one added after it by number does not take it.
 assert.deepEqual([...stuckLog.matchAll(/^## (.+)\n+(https:\S+)/gm)].filter(m=>/18741?$|1001$/.test(m[2])).map(m=>m[1]),['스택 수열','1001'],stuckLog);
 const engineJournal=async()=>(await fetch(engine.url+'/api/journal',{headers:{Origin:desktop.url,'X-App-Token':token}})).json();
 const retry=(await engineJournal()).upcoming.find(r=>r.review_of==='baekjoon:1001');assert.equal(retry?.review_cause,'failed');
 checks.push('틀렸어요 asks 계속 풀기 / 못 풀었어요; 못 풀었어요 writes X, commits and the engine plans the review');
 // R50: the badge of a problem is an icon right after its name; its words open under the pointer and close when it leaves.
 await evaluate("document.getElementById('learning-frame').contentWindow.location.hash='#dashboard'");
 for(let i=0;i<120&&!await bx("Boolean(d.querySelector('.recent-activity .problem-badge'))");i++)await pause(80);
 const badge=await bx("(()=>{const b=d.querySelector('.recent-activity .problem-badge'),said=()=>[...d.querySelectorAll('.mark-tip>*')].map(n=>n.textContent),"
  +"over=n=>{n.dispatchEvent(new d.defaultView.MouseEvent('mouseover',{bubbles:true}));return said()};"
  +"return {words:b.textContent,name:b.getAttribute('aria-label'),kind:b.dataset.mark,open:over(b),left:over(d.body),"
  +"titles:[...d.querySelectorAll('.recent-activity .aside-row>strong')].map(n=>n.textContent)}})()");
 assert.equal(badge.words,'');assert.equal(badge.kind,'review');assert.match(badge.open[0],/^\d+\/\d+ 복습 예정$/);assert.equal(badge.open[1],'1단계 · 같은 문제');
 assert.equal(badge.name,badge.open.join('. '));assert.deepEqual(badge.left,[]);assert.ok(badge.titles.length&&badge.titles.every(t=>t&&!t.includes('baekjoon:')),badge.titles.join());
 checks.push('a problem badge is an icon whose words open on hover; no list shows a stored key as a name');
 // The workspace list follows the learning view's 난이도 표시하기: hidden there means hidden here, in the tooltip and icon too.
 await click('study-recommendations-tab');await wait("document.querySelectorAll('.remote-candidate .difficulty-value').length>0");
 const levels=()=>evaluate("(()=>{const row=document.querySelector('.remote-candidate:has(.difficulty-value)'),v=row.querySelector('.difficulty-value');"
  +"return {shown:getComputedStyle(v).fontSize!=='0px',drawn:[...v.children].some(n=>getComputedStyle(n).display!=='none'),paint:getComputedStyle(v).backgroundColor,"
  +"tip:row.title,name:row.querySelector('.remote-candidate-title').textContent,icon:row.querySelector('.remote-platform').dataset.icon}})()");
 assert.equal((await levels()).shown,true,'turned on in the problem explorer above');
 const toggle=async on=>{await bx("d.querySelector('.difficulty-toggle').click()");await wait(`document.documentElement.dataset.hideDifficulty==='${!on}'`);};
 await toggle(false);const hidden=await levels();
 assert.deepEqual([hidden.shown,hidden.drawn,hidden.paint],[false,false,'rgba(0, 0, 0, 0)']);assert.match(hidden.icon,/^(baekjoon|codeforces|atcoder)$/);
 assert.ok(hidden.tip.endsWith(' · '+hidden.name),hidden.tip);
 // A press on a hidden level shows that one and nothing else: the row does not open its problem, the others stay hidden.
 const pressed=await evaluate("(()=>{const all=[...document.querySelectorAll('.remote-candidate .difficulty-value')],url=document.querySelector('#problem-url').value;all[0].click();"
  +"return {shown:all.map(n=>getComputedStyle(n).fontSize!=='0px'),same:document.querySelector('#problem-url').value===url}})()");
 assert.equal(pressed.shown[0],true);assert.ok(pressed.shown.slice(1).every(on=>!on));assert.ok(pressed.same,'the problem did not open');
 await toggle(true);
 checks.push('난이도 표시하기 in the learning view also hides and shows the levels of the workspace list; a press shows one of them');
 // 어려워서 넘길래요 (R54): on a recommended problem only, before the first wrong try. The next one is offered in the same place.
 const rowKeys=()=>evaluate("[...document.querySelectorAll('.remote-candidate')].map(n=>n.dataset.key)"),shown=id=>evaluate(`document.getElementById('${id}').offsetParent!==null`);
 const passed=await evaluate("[...document.querySelectorAll('.remote-candidate')].find(n=>!n.querySelector('.problem-badge'))?.dataset.key");assert.ok(passed,(await rowKeys()).join());
 const logBefore=execFileSync('git',['-C',repo,'log','--format=%H'],{encoding:'utf8'});
 await evaluate(`document.querySelector('.remote-candidate[data-key="${passed}"]').click()`);
 await wait("document.getElementById('capture-skip').offsetParent!==null&&!document.getElementById('capture-bar').hidden");
 for(const lang of ['en','ja','ko']){
  await evaluate(`document.querySelector('#language-menu [data-locale=${lang}]').click()`);await pause(150);await shot('skip-'+lang+'.png');
  // R54: a Baekjoon problem passed over counts in the level, and the tooltip says so.
  const hint=await evaluate("document.getElementById('capture-skip').title");assert.match(hint,{en:/counts this one in your level/,ja:/レベルに反映/,ko:/내 레벨에 반영/}[lang]);
  // The history rows under the editor follow the language: result and time.
  const word={en:'Solved|Unsolved',ja:'解決済み|未解決',ko:'해결|미해결'}[lang];
  await wait(`(()=>{const rows=[...document.querySelectorAll('.code-history-row')];
   return rows.length>0&&rows.every(r=>/^(${word})$/.test(r.children[2].textContent))&&('${lang}'==='ko'||rows.every(r=>!/[가-힣]/.test(r.children[3].textContent)))})()`);
  // A problem is named in the app's language, never by its stored key.
  const names=await evaluate("[...document.querySelectorAll('.code-history-row strong')].map(n=>n.textContent+'|'+n.title).join(',')");
  assert.match(names,{en:/Baekjoon 1\d{3}/,ja:/Baekjoon 1\d{3}/,ko:/백준 1\d{3}/}[lang]);assert.doesNotMatch(names,/baekjoon:/);
  // 알디 peeks over the status bar: the fold button is on top at every point, folded and open, while she says a notice.
  const before=await evaluate("(n=>{const was=n.hidden;n.hidden=false;return was})(document.getElementById('notice'))");
  for(const width of [1280,1000,900]){
   await size(width,800);
   for(const fold of [true,false]){
    if(await evaluate("document.getElementById('code-layout').classList.contains('panel-collapsed')")!==fold)await click('toggle-panel');await pause(120);
    const covered=await evaluate(`(()=>{const b=document.getElementById('toggle-panel'),r=b.getBoundingClientRect();let n=r.width>0?0:81;
     for(let i=0;i<81;i++)if(!b.contains(document.elementFromPoint(r.left+r.width*(i%9+.5)/9,r.top+r.height*(Math.floor(i/9)+.5)/9)))n++;return n})()`);
    if(fold)await shot(`fold-${lang}-${width}.png`);
    assert.equal(covered,0,`${lang} ${width} ${fold?'folded':'open'}: points of the fold button under something else`);
   }
  }
  await evaluate(`document.getElementById('notice').hidden=${before}`);await size(1280,800);
  // 520 px: the editor's half when the Baekjoon page is open beside it at 1280.
  for(const width of ['','520px']){
   const fits=await evaluate(`(()=>{const w=document.querySelector('.editor-workbench');w.style.maxWidth='${width}';const bar=document.getElementById('capture-bar'),
    tops=[...bar.querySelectorAll('.button-row button')].filter(b=>b.offsetParent).map(b=>Math.round(b.getBoundingClientRect().top));
    return bar.scrollWidth<=bar.clientWidth+1&&tops.length===5&&tops.every(t=>tops.filter(x=>x===t).length>1)})()`);
   if(width)await shot('skip-narrow-'+lang+'.png');await evaluate("document.querySelector('.editor-workbench').style.maxWidth=''");
   assert.ok(fits,lang+' '+width+': the buttons fit, and none stands on a line alone');
  }
 }
 await click('capture-open');await pause(30);await click('capture-wrong');assert.equal(await shown('capture-skip'),false,'after a wrong try 못 풀었어요 is the answer');
 await click('capture-cancel');await evaluate(`document.querySelector('.remote-candidate[data-key="${passed}"]').click()`);
 await wait("document.getElementById('capture-skip').offsetParent!==null");await click('capture-skip');
 await wait("document.getElementById('capture-bar').hidden&&/넘겼어요/.test(document.getElementById('notice').textContent)");
 for(let i=0;i<100&&(await rowKeys()).includes(passed);i++)await pause(80);
 assert.ok(!(await rowKeys()).includes(passed),'the list goes on without it');await pause(200);await shot('skipped.png');
 assert.equal(await shown('next-problem'),(await rowKeys()).length>0,'and the next one is offered');
 assert.ok(await evaluate("document.getElementById('editor').getBoundingClientRect().height>=120"),'above an editor that keeps its height');
 assert.equal((await engineJournal()).skipped[0].problem_key,passed);
 assert.equal(execFileSync('git',['-C',repo,'log','--format=%H'],{encoding:'utf8'}),logBefore,'nothing is committed');
 checks.push('어려워서 넘길래요 on a recommended problem: kept locally, the next one is offered, no result is written');
 // 학습 관리 › 학습 계획 › 복습 (R49): saving shows it is working and says it is applied once the engine's plan carries it.
 await evaluate("document.getElementById('learning-frame').contentWindow.location.hash='#settings'");
 for(let i=0;i<120&&!await bx("Boolean(d.querySelector('#review-per-day'))");i++)await pause(80);
 // The shell can ask for a redraw at any moment (a record just saved): before the press, with it, or while the engine works.
 // The choice, "반영 중" and the result must all outlive it.
 const inCard="const f=document.getElementById('learning-frame'),d=f.contentDocument,"
  +"redraw=()=>f.contentWindow.postMessage({type:'algorithm-data-changed',reason:'data'},location.origin),"
  +"choose=v=>{const s=d.querySelector('#review-per-day');s.value=v;s.dispatchEvent(new Event('change',{bubbles:true}))},"
  +"goals=v=>{const m=d.querySelector('#weekday-minutes');m.value=v;m.dispatchEvent(new Event('input',{bubbles:true}))},"
  +"button=()=>d.querySelector('.review-card button[type=submit]'),press=()=>d.querySelector('.review-card form').requestSubmit();";
 const result=()=>bx("d.querySelector('.review-card-result')?.textContent??''");
 const redrawn=()=>evaluate("window.__card!==document.getElementById('learning-frame').contentDocument.querySelector('.review-card')");
 const remember="window.__card=d.querySelector('.review-card');";
 await evaluate(`(()=>{${inCard}choose('3');goals('77');${remember}redraw()})()`);for(let i=0;i<120&&!await redrawn();i++)await pause(50);
 assert.deepEqual([await redrawn(),await bx("[d.querySelector('#review-per-day').value,d.querySelector('#weekday-minutes').value]")],[true,['3','77']],
  'a redraw keeps what is not saved yet');
 for(const [value,order] of [['4','redraw();press();'],['5','press();redraw();'],['4','press();setTimeout(redraw,20);'],['5','press();setTimeout(redraw,60);'],['4','press();']]){
  // Read in the same call as the press: the engine can answer before a second call arrives.
  const pressed=await evaluate(`(()=>{${inCard}choose('${value}');${order}const b=button();return [b.getAttribute('aria-busy'),b.disabled,b.textContent]})()`);
  assert.deepEqual(pressed,['true',true,'엔진에 반영하는 중…'],order);
  for(let i=0;i<120&&!/엔진에 반영되었습니다/.test(await result());i++)await pause(80);
  await pause(400);assert.match(await result(),/엔진에 반영되었습니다/,order);
  assert.deepEqual(await bx("[d.querySelector('#review-per-day').value,d.querySelector('.review-card button[type=submit]').getAttribute('aria-busy')]"),[value,null],order);
  assert.deepEqual(await bx("['.review-card','#review-per-day','.rhythm-type','.rhythm-cell'].map(q=>d.querySelectorAll(q).length)"),[1,1,4,28],
   order+' only the review card is drawn again');
 }
 // A redraw that read the plan before the save and ends after it must not bring the old value back.
 await evaluate(`(()=>{${inCard}const w=f.contentWindow,real=w.fetch;w.__held=0;w.fetch=async(...a)=>{const r=await real.apply(w,a);
  if(!w.__held&&String(a[0]).includes('/journal')){w.__held=1;await new Promise(y=>{w.__release=y});w.__held=2;w.fetch=real;}return r;};redraw()})()`);
 const held=()=>evaluate("document.getElementById('learning-frame').contentWindow.__held");
 for(let i=0;i<120&&await held()!==1;i++)await pause(20);
 await evaluate(`(()=>{${inCard}choose('6');press()})()`);for(let i=0;i<120&&!/엔진에 반영되었습니다/.test(await result());i++)await pause(80);
 assert.equal(await held(),1,'saved while the older answer is still on its way');
 await evaluate("document.getElementById('learning-frame').contentWindow.__release()");await pause(900);
 assert.deepEqual([await bx("d.querySelector('#review-per-day').value"),/엔진에 반영되었습니다/.test(await result())],['6',true],'the older answer does not replace the saved value');
 const applied=(await engineJournal()).review_load;assert.deepEqual([applied.settings.per_day,applied.per_day,applied.open],[6,6,2]);
 checks.push('review settings: busy while saving, then 엔진에 반영되었습니다 with the engine using them');
 // 제한 시간 (R53): set per tier here; the timer that is already running follows, and today's plan stays the one it was.
 const limitCard=async()=>{for(let i=0;i<120&&!await bx("Boolean(d.querySelector('#limit-bronze'))");i++)await pause(50);};
 const planOf=async()=>{const p=(await engineJournal()).plan;return [p.snapshot_id,p.slots.map(s=>s.problem_key)];},planBefore=await planOf();
 const limitOf=q=>bx(`d.querySelector('${q}')?.value`);assert.deepEqual([await limitOf('#limit-bronze'),await limitOf('#limit-ruby')],['auto','auto']);
 await evaluate("document.querySelector('[data-dashboard-route=dashboard]').click()");await pause(400);
 await evaluate("document.getElementById('learning-frame').contentWindow.location.hash='#settings'");
 await limitCard();
 for(const lang of ['en','ja','ko']){
  await evaluate(`document.querySelector('#language-menu [data-locale=${lang}]').click()`);
  await pause(400);await limitCard();await bx("d.querySelector('.limit-card').scrollIntoView({block:'end'})");await shot('limits-'+lang+'.png');
  assert.equal(await bx("[...d.querySelectorAll('.limit-card,.limit-card .review-card-row')].filter(n=>n.scrollWidth>n.clientWidth+1).length"),0,lang+': the limits fit');
 }
 // The problem solved here is Silver: its clock runs while the limits change.
 await evaluate("document.querySelector('[data-dashboard-route=workspace]').click()");
 await evaluate("document.querySelector('#open-problem').click()");await wait("document.querySelector('#problem-dialog').open");
 await value('problem-url','1000');await evaluate("document.querySelector('#problem-form').requestSubmit()");await wait("!document.querySelector('#capture-bar').hidden");await click('capture-clock');
 const timer=()=>evaluate("(({ownLimit,checks})=>[Boolean(ownLimit),checks])(JSON.parse(localStorage.getItem('aldy.capture.v1')))");
 for(let i=0;i<60&&!(await timer())[1];i++)await pause(50);assert.equal((await timer())[0],false,'automatic until the learner sets one');
 const setLimit=async(tier,minutes)=>{
  await evaluate("document.getElementById('learning-frame').contentWindow.location.hash='#settings'");
  await limitCard();
  await bx(`(()=>{const s=d.querySelector('#limit-${tier}');s.value='${minutes}';s.dispatchEvent(new Event('change',{bubbles:true}));d.querySelector('.limit-card form').requestSubmit();})()`);
  for(let i=0;i<120&&!/저장했어요/.test(await bx("d.querySelector('.limit-card .review-card-result')?.textContent??''"));i++)await pause(50);
  assert.match(await bx("d.querySelector('.limit-card .review-card-result').textContent"),/제한 시간을 저장했어요/);
 };
 await setLimit('silver',15);await shot('limits-saved.png');for(let i=0;i<60&&!(await timer())[0];i++)await pause(50);assert.deepEqual(await timer(),[true,[15]],'the running clock follows');
 assert.deepEqual(await planOf(),planBefore,'today keeps its plan');
 await evaluate("document.querySelector('[data-dashboard-route=workspace]').click()");
 await evaluate("document.getElementById('learning-frame').contentWindow.location.hash='#dashboard'");
 for(let i=0;i<120&&!await bx("Boolean(d.querySelector('.difficulty-toggle'))");i++)await pause(50);
 await toggle(false);
 const limitShown=()=>evaluate("document.querySelector('.capture-head').innerText.includes('/ 15분')");
 assert.equal(await limitShown(),false,'a hidden difficulty hides the limit that names its tier');
 await toggle(true);assert.equal(await limitShown(),true);await shot('limit-running.png');
 assert.ok(await evaluate("!document.querySelector('#next-problem').hidden&&document.querySelector('#editor').getBoundingClientRect().height>=120"),'the editor keeps its height beside 다음 추천');
 await evaluate("window.__now=Date.now.bind(Date)");assert.equal(await after(14),'');assert.match(await after(16),/^정해 둔 15분이 지났어요/);await shot('limit-reached.png');
 // The limit and its question are shown in the workspace only: on every other page the clock goes on out of sight.
 for(const page of ['dashboard','calendar','contests','explorer','analytics']){
  await evaluate(`document.querySelector('[data-dashboard-route=${page}]').click()`);await pause(500);
  assert.equal(await evaluate("document.querySelector('.capture-head').getClientRects().length+document.querySelector('#capture-check').getClientRects().length"),0,page+': no record bar');
  assert.doesNotMatch(await evaluate("document.body.innerText+document.getElementById('learning-frame').contentDocument.body.innerText"),/정해 둔|\/ 15분/,page+': no time limit');
 }
 await evaluate("document.querySelector('[data-dashboard-route=workspace]').click()");await pause(300);
 assert.match(await evaluate("document.querySelector('#capture-check').innerText"),/^정해 둔 15분이 지났어요/,'back in the workspace the question is still there');
 // Beside the problem window the bar is half as wide: the answers stay side by side and every concept can be scrolled to.
 await click('capture-solved');await evaluate("document.querySelector('.code-layout').classList.add('has-problem')");
 for(const [width,height] of [[1280,800],[900,700]]){
  await size(width,height);await pause(150);
  const [level,inside,last]=await evaluate(`(()=>{const q=s=>document.querySelector(s).getBoundingClientRect(),bar=document.querySelector('#capture-bar');bar.scrollTop=1e6;
   const chip=[...document.querySelectorAll('.capture-chip')].at(-1).getBoundingClientRect(),box=bar.getBoundingClientRect();bar.scrollTop=0;
   return [Math.abs(q('#capture-review-yes').top-q('#capture-review-no').top)<2,bar.scrollWidth<=bar.clientWidth+1,chip.bottom<=box.bottom+1&&box.bottom<=q('#editor').top+1]})()`);
  assert.ok(level&&inside&&last,`${width}x${height}: ${[level,inside,last]}`);
 }
 await size(1280,800);await evaluate("document.querySelector('.code-layout').classList.remove('has-problem');document.querySelector('#capture-review').hidden=true");await pause(1200);
 await click('capture-check-go');assert.equal(await after(45),'','asked once');
 await setLimit('silver',50);assert.equal(await after(46),'');assert.match(await after(51),/^정해 둔 50분이 지났어요/,'a later limit asks again');
 await setLimit('silver',0);await pause(300);assert.equal(await after(200),'','묻지 않기 asks nothing');
 await evaluate("Date.now=window.__now");
 checks.push('제한 시간: set per tier, followed by the running clock, asked once, hidden with the difficulty; the plan stays');
 // English on every page: no text or label shows its pattern ({value1|day|days}), none says "1 days", and no page scrolls sideways.
 await evaluate("document.querySelector('#language-menu [data-locale=en]').click()");
 const leftovers=()=>evaluate(String.raw`(()=>{const out=[],inner=document.getElementById('learning-frame').contentDocument;
  const words='days|times|items|problems|records|concepts|candidates|reviews|minutes|entries|attempts|tickets|points';
  const bad=new RegExp('\\{[A-Za-z]\\w*[|}]|(?:^|[^\\d.,:/–-])1 (?:'+words+')\\b');
  for(const doc of [document,inner]){
   for(const n of doc.body.querySelectorAll('*')){if(n.closest('.cm-editor,script,style,template'))continue;
    const own=[...n.childNodes].filter(c=>c.nodeType===3).map(c=>c.data).join('');
    const texts=[own,...['aria-label','title','placeholder'].map(k=>n.getAttribute(k)??'')];
    for(const text of texts)if(bad.test(text))out.push(text.trim().slice(0,120));}
   const page=doc.documentElement,wide=page.scrollWidth-page.clientWidth;if(page.clientWidth&&wide>1)out.push('scrolls sideways by '+wide+' px');
  }
  return [...new Set(out)]})()`);
 const press=selector=>evaluate(`(()=>{const d=document.getElementById('learning-frame').contentDocument,b=d.querySelector(${JSON.stringify(selector)});
  b?.dispatchEvent(new MouseEvent('click',{bubbles:true}));return Boolean(b)})()`);
 const tour=[
  ['dashboard',['[data-region=today]','.pipeline-node[data-node-kind=problem]','.concept-row']],
  ['explorer',['[data-explorer-mode=network]','.net-node','[data-explorer-mode=distribution]','[data-explorer-mode=map]']],
  ['calendar',['.calendar-cell.is-today']],['contests',[]],['analytics',[]]];
 for(const [page,steps] of tour){
  await evaluate(`document.querySelector('[data-dashboard-route=${page}]').click()`);await pause(900);await shot(`en-${page}.png`);
  assert.deepEqual(await leftovers(),[],'English, '+page);
  for(const step of steps){const there=await press(step);await pause(700);
   if(/problem/.test(step))await shot('en-problem.png');assert.ok(there,page+' has '+step);assert.deepEqual(await leftovers(),[],`English, ${page} ${step}`);}
 }
 await evaluate("document.getElementById('learning-frame').contentWindow.location.hash='#settings'");await pause(900);await shot('en-plan.png');
 assert.deepEqual(await leftovers(),[],'English, study plan');
 checks.push('English: every page shows whole texts, one is singular, nothing scrolls sideways');
 // A committed row without a result is in order; a row that cannot be read is named in the app's language, never by inner names.
 const {writeFile}=await import('node:fs/promises'),logFile=join(repo,'baekjoon',today.slice(2)+'.md'),goodLog=await readFile(logFile,'utf8');
 assert.match(goodLog,/problem\/1874 \|\s*-?\s*\|/,'1874 was opened and has no result');
 const said=()=>evaluate("(n=>n.hidden?'':n.textContent)(document.getElementById('notice'))");
 const commitLog=async text=>{
  await writeFile(logFile,text);execFileSync('git',['-C',repo,'commit','-qam','study: by hand']);
  await engine.gitSync.tick();
  await evaluate("document.getElementById('learning-frame').contentWindow.dispatchEvent(new Event('focus'))");await pause(1500);
 };
 await evaluate("document.querySelector('[data-dashboard-route=dashboard]').click()");
 assert.equal(await said(),'','the open row 1874 gives no notice');
 await commitLog(goodLog.replace(/(problem\/1000 \| 1 \| )1m/,'$125분'));await shot('en-notice.png');
 assert.match(await said(),/^baekjoon\/\d\d-\d\d-\d\d\.md, line \d+: write the time like 25m or 90s\./);
 await commitLog(goodLog);assert.doesNotMatch(await said(),/line \d+/,'the notice goes once the row is right');
 checks.push('a row that cannot be read is named by file and line in English; an open row gives no notice');
 // Commits the app has read are changed outside it: read on, each solve once. Without a shared commit the notice names a step that works.
 const own=(...args)=>execFileSync('git',['-C',repo,...args],{stdio:'pipe'}).toString().trim();
 const solves=async()=>(await engine.db.prepare('SELECT COUNT(*) AS n FROM git_observations').first()).n;
 const reads=async()=>{const status=await engine.gitSync.tick();await evaluate("document.getElementById('learning-frame').contentWindow.dispatchEvent(new Event('focus'))");await pause(1500);
  return status.lastResults.map(r=>r.status).join(' ');};
 const inLanguage=async lang=>{await evaluate(`document.querySelector('#language-menu [data-locale=${lang}]').click()`);await pause(1200);};
 const kept=await solves();own('commit','-q','--amend','-m','study: other words');assert.equal(await reads(),'ok');
 assert.equal(await solves(),kept,'an amended commit adds no solve');assert.equal(await said(),'','an amend gives no notice');
 const branch=own('branch','--show-current');// main or master, as Git on this computer names it
 own('checkout','-q','--orphan','fresh');own('commit','-q','-m','study: everything in one');own('branch','-q','-M',branch);
 assert.equal(await reads(),'history_rewritten');
 for(const [lang,text] of [['en',/^The commits read before .* in Settings\.$/],['ja',/^以前に読み込んだコミット.*接続してください。$/],['ko',/^전에 읽은 커밋이 .*연결해 주세요\.$/]]){
  await inLanguage(lang);await reads();await shot(`history-${lang}.png`);assert.match(await said(),text);
 }
 const {cp}=await import('node:fs/promises'),place=join(temp,'solutions-new');await cp(repo,place,{recursive:true});
 await value('repo-operation','register');await value('repo-path',place);await evaluate("document.querySelector('#repository-form').requestSubmit()");
 await wait("!document.querySelector('#settings-drawer').open");await pause(1500);
 assert.deepEqual((await reads()).split(' ').filter(state=>!['ok','up_to_date','read_elsewhere'].includes(state)),[]);
 await evaluate("document.querySelector('[data-dashboard-route=dashboard]').click()");await pause(4000);await reads();await shot('history-connected.png');
 assert.equal(await said(),'','the notice goes once the new folder is read');assert.equal(await solves(),kept,'a new folder of the same repository adds no solve');
 checks.push('an amend is read on; without a shared commit the notice names the step, and the step works');
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({ok:true,checks},null,2));
}finally{socket?.close();chrome.kill();await desktop?.close();await engine?.close?.();await rm(temp,{recursive:true,force:true}).catch(()=>{});}
