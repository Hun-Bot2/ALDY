// B10: Baekjoon URL/number entry, row completion and the one-click capture commit.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {problemFromUrl,validatedProblem} from '../ui/layout-state.mjs';
import {completeDailyRow} from '../backend/dailylog.mjs';
import {startDesktop} from '../dev.mjs';
import {parseDailyLog} from '../../hosted/mastery/daily-log.mjs';

test('Baekjoon URLs and bare numbers normalize to the canonical acmicpc.net problem page',()=>{
 const expected={platform:'baekjoon',id:'1000',url:'https://www.acmicpc.net/problem/1000',title:'1000'};
 for(const input of ['1000',' https://www.acmicpc.net/problem/1000 ','https://acmicpc.net/problem/1000/?foo=1#x'])assert.deepEqual(problemFromUrl(input),expected,input);
 for(const input of ['0','12345678','https://www.acmicpc.net/problemset','https://www.acmicpc.net/problem/1000/status','http://www.acmicpc.net/problem/1000','https://acmicpc.net.evil.test/problem/1000'])assert.throws(()=>problemFromUrl(input),input);
 assert.deepEqual(validatedProblem(expected),{platform:'baekjoon',id:'1000',url:'https://www.acmicpc.net/problem/1000',title:'1000'});
});

const table=rows=>`# 2026-12-09\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}\n\n## 1000\n\nhttps://www.acmicpc.net/problem/1000\n\n\`\`\`python\nprint(sum(map(int,input().split())))\n\`\`\`\n`;
const url='https://www.acmicpc.net/problem/1000';
test('completeDailyRow fills the added row with timer time, review choice and app date sources',()=>{
 const out=completeDailyRow(table([`| ${url} |  |  | 0 |  |`]),{url,minutes:17,review:true,date:'2026-12-09',timeSource:'timer'});
 assert.ok(out.includes(`| ${url} | 1 | 17m | 1 | solved_at: 2026-12-09; date_source: app; time_source: timer |`),out);
 const parsed=parseDailyLog('baekjoon/26-12-09.md',out,null,{solvedOnly:true});
 assert.deepEqual(parsed.flags,[]);assert.equal(parsed.rows[0].metadata.study.time_source,'timer');assert.equal(parsed.rows[0].metadata.study.review_needed,true);
});
test('completeDailyRow never overwrites values the learner typed and keeps unknowns unknown',()=>{
 const typed=completeDailyRow(table([`| ${url} | 1 | 40m |  | tags: implementation; solved_at: 2026-12-08 |`]),{url,minutes:5,review:false,date:'2026-12-09',timeSource:'timer'});
 assert.ok(typed.includes(`| ${url} | 1 | 40m | 0 | tags: implementation; solved_at: 2026-12-08 |`),typed);
 const noTimer=completeDailyRow(table([]),{url,minutes:null,review:null,date:'2026-12-09'});
 assert.ok(noTimer.includes(`| ${url} | 1 | | | solved_at: 2026-12-09; date_source: app |`),noTimer);
 assert.throws(()=>completeDailyRow(table([`| ${url} |  |  |  |  |`,`| ${url} |  |  |  |  |`]),{url,date:'2026-12-09'}),/more than once/);
 assert.throws(()=>completeDailyRow(table([]),{url:'https://example.com/problem/1',date:'2026-12-09'}));
 const crlf=completeDailyRow(table([`| ${url} |  |  | 0 |  |`]).replaceAll('\n','\r\n'),{url,minutes:3,review:false,date:'2026-12-09',timeSource:'manual'});
 assert.ok(!/[^\r]\n/.test(crlf));assert.ok(crlf.includes('time_source: manual'));
});

test('not solved alone (R48): X with its day, no Review value; a solve on the same day replaces it and adds up the time',()=>{
 const x=completeDailyRow(table([`| ${url} |  |  |  |  |`]),{url,solved:false,minutes:30,date:'2026-12-09',timeSource:'timer',note:'경계에서 막힘',concepts:['greedy']});
 assert.ok(x.includes(`| ${url} | X | 30m | | 경계에서 막힘; tags: greedy; tag_source: suggestion_confirmed; tried_at: 2026-12-09; date_source: app; time_source: timer |`),x);
 const md=parseDailyLog('baekjoon/26-12-09.md',x,null,{solvedOnly:true}).rows[0].metadata;
 assert.deepEqual([md.outcome,md.study.completed_on,md.study.review_needed,md.study.concepts],['failed','2026-12-09',null,['greedy']]);
 const solved=completeDailyRow(x,{url,minutes:12,review:true,date:'2026-12-09',timeSource:'timer'});
 assert.ok(solved.includes(`| ${url} | 1 | 42m | 1 | 경계에서 막힘; tags: greedy; tag_source: suggestion_confirmed; solved_at: 2026-12-09; date_source: app; time_source: timer |`),solved);
 assert.ok(completeDailyRow(x.replace('; time_source: timer',''),{url,minutes:12,review:false,date:'2026-12-09',timeSource:'timer'}).includes('42m | 0 |')
  &&completeDailyRow(x.replace('; time_source: timer',''),{url,minutes:12,review:false,date:'2026-12-09',timeSource:'timer'}).includes('time_source: manual'),'a typed time stays the learner\'s');
 assert.ok(completeDailyRow(table([`| ${url} | 0 |  |  |  |`]),{url,solved:false,date:'2026-12-09'}).includes('| X | | | tried_at'),'a rejected submission the app wrote down');
 assert.throws(()=>completeDailyRow(solved,{url,solved:false,date:'2026-12-09'}),/이미 푼 문제/);
 assert.throws(()=>completeDailyRow(x,{url,solved:false,review:true,date:'2026-12-09'}),/invalid result/);
});

test('completeDailyRow writes the one-line approach and the picked concepts as explicit, source-labelled tags',()=>{
 const out=completeDailyRow(table([`| ${url} |  |  | 0 |  |`]),{url,minutes:9,review:false,date:'2026-12-09',timeSource:'timer',note:'답을 이분 탐색으로; 범위: 1=n | 끝',concepts:['binary-search','greedy']});
 assert.ok(out.includes(`| ${url} | 1 | 9m | 0 | 답을 이분 탐색으로, 범위： 1＝n 끝; tags: binary-search, greedy; tag_source: suggestion_confirmed; solved_at: 2026-12-09; date_source: app; time_source: timer |`),out);
 const study=parseDailyLog('baekjoon/26-12-09.md',out,null,{solvedOnly:true}).rows[0].metadata.study;
 assert.deepEqual(study.concepts,['binary-search','greedy']);assert.equal(study.tag_source,'suggestion_confirmed');
 const typed=completeDailyRow(table([`| ${url} |  |  | 0 | tags: dynamic-programming |`]),{url,date:'2026-12-09',concepts:['greedy']});
 assert.ok(typed.includes('tags: dynamic-programming; solved_at') && !typed.includes('greedy'),typed);
 const none=completeDailyRow(table([`| ${url} |  |  | 0 |  |`]),{url,date:'2026-12-09',note:'  ',concepts:[]});
 assert.ok(none.includes(`| ${url} | 1 | | 0 | solved_at: 2026-12-09; date_source: app |`),none);
 assert.throws(()=>completeDailyRow(table([]),{url,date:'2026-12-09',concepts:['not-a-concept']}),/invalid concepts/);
});

test('capture command fills, validates and commits only today\'s Baekjoon file, then requests ingestion',async()=>{
 const root=mkdtempSync(join(tmpdir(),'aldy-capture-')),calls=[];
 const engine=createServer(async(q,r)=>{let body='';for await(const c of q)body+=c;calls.push(q.url);r.setHeader('content-type','application/json');
  if(q.url==='/api/local/daily-log/validate'){const input=JSON.parse(body);assert.equal(input.solvedOnly,true);r.end(JSON.stringify(parseDailyLog(input.path,input.source,null,{solvedOnly:true})));return;}
  r.end(JSON.stringify({ok:true}));});
 await new Promise(resolve=>engine.listen(0,'127.0.0.1',resolve));
 const app=await startDesktop({appData:join(root,'app'),catalogRoot:root,engineConnection:{url:'http://127.0.0.1:'+engine.address().port,token:'fixture'}});
 const command=async(name,input={})=>{const r=await fetch(app.url+'/desktop/api/command',{method:'POST',headers:{Origin:app.url,'Content-Type':'application/json','X-Desktop-Token':app.token},body:JSON.stringify({command:name,...input})});const data=await r.json();return {status:r.status,data};};
 try{
  const created=(await command('create',{path:join(root,'solutions')})).data,repoId=created.id,git=(...a)=>execFileSync('git',['-C',created.path,...a],{encoding:'utf8'}).trim();
  git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('add','templates');git('commit','-qm','init');
  writeFileSync(join(created.path,'notes.txt'),'unrelated work\n');
  const added=(await command('daily-add',{repoId,date:'2026-12-09',folder:'baekjoon',url,title:'A+B'})).data;
  assert.equal(added.relative,'baekjoon/26-12-09.md');
  const done=await command('capture',{repoId,folder:'baekjoon',date:'2026-12-09',solvedOn:'2026-12-10',url,minutes:12,review:false,timeSource:'timer'});
  assert.equal(done.status,200,JSON.stringify(done.data));
  assert.equal(done.data.problem_key,'baekjoon:1000');
  assert.equal(git('log','-1','--format=%s'),'study: solve baekjoon:1000');
  assert.deepEqual(git('show','--name-only','--format=','HEAD').split('\n'),['SOLVES.md','baekjoon/26-12-09.md'],'the daily file and the solve index, nothing else');
  assert.match(readFileSync(join(created.path,'SOLVES.md'),'utf8'),/\| 2026-12-10 \| Baekjoon \| \[1000 · A\+B\]\(https:\/\/www\.acmicpc\.net\/problem\/1000\) \| Solved \| 12m \|/);
  assert.ok(readFileSync(join(created.path,'baekjoon/26-12-09.md'),'utf8').includes(`| ${url} | 1 | 12m | 0 | solved_at: 2026-12-10; date_source: app; time_source: timer |`));
  assert.match(git('status','--porcelain'),/\?\? notes\.txt/,'unrelated work stays uncommitted');
  assert.ok(calls.includes('/api/local/ingest'));
  // A pending editor draft of the same file blocks capture instead of being overwritten.
  await command('draft',{repoId,path:'baekjoon/26-12-09.md',content:'# edited elsewhere\n'});
  const blocked=await command('capture',{repoId,folder:'baekjoon',date:'2026-12-09',url,minutes:1});
  assert.equal(blocked.status,400);assert.match(blocked.data.error,/save or discard/);
 }finally{await app.close();await new Promise(resolve=>engine.close(resolve));rmSync(root,{recursive:true,force:true});}
});
