import {existsSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {safePath,atomicWrite} from './paths.mjs';
import {dailyHeader} from '../../hosted/mastery/daily-log.mjs';
import {CONCEPT_KEYWORDS} from '../../hosted/mastery/concept-suggest.mjs';
const HOSTS=['leetcode.com','codeforces.com','atcoder.jp','www.acmicpc.net'];
export function prepareDailyLog(repo,{date,folder='leetcode',url,solved,minutes='',review=false,memo=''}) {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)throw new Error('invalid date');
 if(!['leetcode','codeforces','atcoder','baekjoon','daily'].includes(folder)||typeof solved!=='boolean'||typeof review!=='boolean')throw new Error('invalid record');
 const link=new URL(url);if(link.protocol!=='https:'||!HOSTS.includes(link.hostname)||/[|\r\n]/.test(url))throw new Error('invalid problem URL');
 if(minutes!==''&&(!Number.isInteger(Number(minutes))||Number(minutes)<0||Number(minutes)>1440))throw new Error('invalid minutes');
 if(/[|\r\n]/.test(memo))throw new Error('memo must be a single table cell');
 const relative=`${folder}/${date.slice(2)}.md`,path=safePath(repo,relative);const prior=existsSync(path)?readFileSync(path,'utf8'):null;
 const newline=prior?.includes('\r\n')?'\r\n':'\n';let content=prior??`# ${date}${newline}${newline}| Problem | Result | Time | Review | Memo |${newline}| --- | --- | --- | --- | --- |${newline}`;
 const row=`| ${url} | ${solved?1:0} | ${minutes===''?'':Number(minutes)+'m'} | ${review?1:0} | ${memo} |`;
 const lines=content.match(/[^\n]*(?:\n|$)/g).filter(Boolean);let header=-1;
 for(let i=0;i<lines.length;i++)if(dailyHeader(lines[i].replace(/\r?\n$/,''))?.length===5){if(header>=0)throw new Error('multiple daily tables');header=i;}
 if(header<0||!/^\|\s*:?-/.test(lines[header+1]??''))throw new Error('daily table not found');
 let end=header+2;while(end<lines.length&&/^\|/.test(lines[end]))end++;
 const offset=lines.slice(0,end).join('').length; const before=content.slice(0,offset),after=content.slice(offset);content=before+(before.endsWith('\n')?'':newline)+row+newline+after;
 return {relative,content,row};
}

export function appendDailyLog(repo,input){const result=prepareDailyLog(repo,input);atomicWrite(safePath(repo,result.relative),result.content);return result;}

// Code Workspace helpers for the user's own daily logs (specs/desktop-app/new-user-workspace.md NW-7..NW-8).
// They only edit text the user would type; an empty result cell creates no attempt.
const FOLDERS=['leetcode','codeforces','atcoder','baekjoon','daily'];
function dailyTarget(repo,{date,folder}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)throw new Error('invalid date');
 if(!FOLDERS.includes(folder))throw new Error('invalid folder');
 const relative=`${folder}/${date.slice(2)}.md`;return {relative,path:safePath(repo,relative)};
}
export function dailyTemplate(repo,date){
 const fallback=`# ${date}\n\n| Problem | Result | Time | Review | Memo |\n| --- | --- | --- | --- | --- |\n`;
 try{const template=readFileSync(safePath(repo,'templates/daily.md',{allowMissing:false}),'utf8');if(template.split(/\r?\n/).some(dailyHeader))return template.replaceAll('YYYY-MM-DD',date);}catch{}
 return fallback;
}
export function openDailyLog(repo,input){
 const {relative,path}=dailyTarget(repo,input);
 if(existsSync(path))return {relative,content:readFileSync(path,'utf8'),created:false};
 const content=dailyTemplate(repo,input.date);mkdirSync(dirname(path),{recursive:true});
 try{writeFileSync(path,content,{flag:'wx'});}catch(error){if(error.code!=='EEXIST')throw error;return {relative,content:readFileSync(path,'utf8'),created:false};}
 return {relative,content,created:true};
}
const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(cell=>cell.trim());
export function addProblemToDaily(repo,{date,folder,url,title,language='python'}){
 const link=new URL(url);if(link.protocol!=='https:'||!HOSTS.includes(link.hostname)||link.username||link.password||/[|\r\n\s]/.test(url))throw new Error('invalid problem URL');
 if(!['python','cpp'].includes(language))throw new Error('invalid language');
 const heading=String(title??'').replace(/[\r\n|]/g,' ').trim().slice(0,200)||link.pathname.split('/').filter(Boolean).at(-1)||url;
 const opened=openDailyLog(repo,{date,folder}),{path}=dailyTarget(repo,{date,folder});
 const newline=opened.content.includes('\r\n')?'\r\n':'\n';let lines=opened.content.split(/\r?\n/);
 const header=lines.findIndex(line=>dailyHeader(line));
 if(header<0||!/^\|\s*:?-/.test(lines[header+1]??''))throw new Error('daily table not found');
 let end=header+2;while(end<lines.length&&/^\|/.test(lines[end]))end++;
 const inTable=lines.slice(header+2,end).some(line=>cells(line)[0]?.includes(url));
 if(!inTable){const names=dailyHeader(lines[header]),row='| '+names.map(name=>name==='문제'?url:name==='복습'?'0':'').join(' | ')+' |';lines.splice(end,0,row.replace(/ {2,}\|/g,' |'));}
 const fence=language==='python'?'python':'cpp';
 let start=lines.findIndex((line,i)=>/^##\s+/.test(line)&&lines.slice(i,i+4).some(next=>next.includes(url)));
 if(start<0){while(lines.length&&lines.at(-1)==='')lines.pop();lines.push('',`## ${heading}`,'',url,'','```'+fence,'','```','');start=lines.length-8;}
 const block=lines.findIndex((line,i)=>i>start&&/^```\w/.test(line));
 const content=lines.join(newline);atomicWrite(path,content);
 return {relative:opened.relative,content,line:block>=0?block+2:start+1,added:!inTable};
}

// Submission capture S7 (specs/submission-capture SC-12): rows for problem-days the platform reported. Only new rows are
// added at the end of the table; existing rows (including empty results) are never edited. The caller checks which
// problems the table already names (engine dailyLogKeys) and validates the result before saving.
export function readDailyOrTemplate(repo,{date,folder}){
 const {relative,path}=dailyTarget(repo,{date,folder});
 return {relative,path,content:existsSync(path)?readFileSync(path,'utf8'):dailyTemplate(repo,date),exists:existsSync(path)};
}
export function withResultRows(content,rows){
 const newline=content.includes('\r\n')?'\r\n':'\n',lines=content.split(/\r?\n/);
 const header=lines.findIndex(line=>dailyHeader(line));
 if(header<0||!/^\|\s*:?-/.test(lines[header+1]??''))throw new Error('daily table not found');
 let end=header+2;while(end<lines.length&&/^\|/.test(lines[end]))end++;
 const names=dailyHeader(lines[header]);
 for(const {url,solved} of rows){
  const link=new URL(url);if(link.protocol!=='https:'||!['codeforces.com','atcoder.jp','www.acmicpc.net'].includes(link.hostname)||link.username||link.password||/[|\r\n\s]/.test(url))throw new Error('invalid problem URL');
  if(typeof solved!=='boolean')throw new Error('invalid result');
  lines.splice(end++,0,('| '+names.map(name=>name==='문제'?url:name==='결과'?(solved?'1':'0'):name==='복습'?'0':'').join(' | ')+' |').replace(/ {2,}\|/g,' |'));
 }
 return lines.join(newline);
}

// B10 capture: fill the row that "문제 추가" created (empty result) or append one. Never overwrites a value the user
// already typed; time and date carry their R21 source in the Memo cell. `note` is the user's one-line approach and
// `concepts` the suggestion chips the user picked (tags + tag_source); both are skipped when the Memo already has them.
// The note is one table cell: metadata separators (; : =) become look-alike characters so it never reads as a key.
export const cleanNote=note=>String(note??'').replace(/[\r\n|]+/g,' ').replace(/;/g,',').replace(/:/g,'：').replace(/=/g,'＝').replace(/\s+/g,' ').trim().slice(0,200);
export function completeDailyRow(content,{url,minutes=null,review=null,date,timeSource=null,note=null,concepts=[]}){
 const link=new URL(url);if(link.protocol!=='https:'||!HOSTS.includes(link.hostname)||link.username||link.password||/[|\r\n\s]/.test(url))throw new Error('invalid problem URL');
 if(minutes!==null&&(!Number.isInteger(minutes)||minutes<1||minutes>525600))throw new Error('invalid minutes');
 if(review!==null&&typeof review!=='boolean')throw new Error('invalid review');
 if(timeSource!==null&&!['timer','manual'].includes(timeSource))throw new Error('invalid time source');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('invalid date');
 if(note!==null&&typeof note!=='string')throw new Error('invalid note');
 if(!Array.isArray(concepts)||concepts.length>5||concepts.some(c=>!Object.hasOwn(CONCEPT_KEYWORDS,c)))throw new Error('invalid concepts');
 const newline=content.includes('\r\n')?'\r\n':'\n',lines=content.split(/\r?\n/);
 const header=lines.findIndex(line=>dailyHeader(line));
 if(header<0||!/^\|\s*:?-/.test(lines[header+1]??''))throw new Error('daily table not found');
 let end=header+2;while(end<lines.length&&/^\|/.test(lines[end]))end++;
 const names=dailyHeader(lines[header]),at=name=>names.indexOf(name);
 const matches=[];for(let i=header+2;i<end;i++){const c=cells(lines[i]);if(c[0]===url||c[0].endsWith('('+url+')')||c[0]==='<'+url+'>')matches.push(i);}
 if(matches.length>1)throw new Error('problem appears more than once in the daily table');
 const row=matches.length?cells(lines[matches[0]]):names.map(name=>name==='문제'?url:'');
 const result=row[at('결과')];
 if(['X','0'].includes(result))throw new Error('this row records an unsuccessful result; edit it in the editor');
 row[at('결과')]=result||'1';
 const sources=[];
 if(at('시간')>=0&&!row[at('시간')]&&minutes!==null){row[at('시간')]=minutes+'m';if(timeSource)sources.push('time_source: '+timeSource);}
 if(at('복습')>=0&&review!==null&&['','-',...(matches.length?['0']:[])].includes(row[at('복습')]))row[at('복습')]=review?'1':'0';
 const memo=row[at('메모')]??'';
 if(!/(?:^|[;\s])(?:solved_at|해결일)\s*[:=]/i.test(memo))sources.unshift('solved_at: '+date,'date_source: app');
 const text0=cleanNote(note),picked=[...new Set(concepts)];
 const tagged=/(?:^|[;\s])(?:tags|태그|concepts|개념)\s*[:=]/i.test(memo);
 const added=[...(text0&&!memo.includes(text0)?[text0]:[]),...(picked.length&&!tagged?['tags: '+picked.join(', '),'tag_source: suggestion_confirmed']:[])];
 row[at('메모')]=[memo,...added,...sources].filter(Boolean).join('; ');
 const text=('| '+row.join(' | ')+' |').replace(/ {2,}\|/g,' |');
 if(matches.length)lines[matches[0]]=text;else lines.splice(end,0,text);
 return lines.join(newline);
}
