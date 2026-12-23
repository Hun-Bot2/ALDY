import {parseStudyMetadata} from './study-record.mjs';
// Pure daily-log parser. Resolve only exact catalog identities; never slugify titles.
export const dailyPath = path => /^(daily|leetcode|atcoder|codeforces|baekjoon)\/(\d{2}-\d{2}-\d{2})\.md$/.exec(path);
const normalized = title => title.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
const urlId = input => {
  try {
    const u=new URL(input), host=u.hostname.toLowerCase(), p=u.pathname;
    if (!['http:','https:'].includes(u.protocol) || u.username || u.password) return null;
    let m;
    if (['leetcode.com','www.leetcode.com'].includes(host) && (m=/^\/problems\/([a-z0-9-]+)(?:\/|$)/i.exec(p))) return `leetcode:${m[1].toLowerCase()}`;
    if (['codeforces.com','www.codeforces.com'].includes(host) && (m=/^\/(?:problemset\/problem\/(\d+)\/|contest\/(\d+)\/problem\/)([a-z]\d?)(?:\/|$)/i.exec(p))) return `codeforces:${m[1] ?? m[2]}${m[3].toUpperCase()}`;
    if (['atcoder.jp','www.atcoder.jp'].includes(host) && (m=/^\/contests\/[^/]+\/tasks\/([a-z0-9_]+)(?:\/|$)/i.exec(p))) return `atcoder:${m[1].toLowerCase()}`;
    // Baekjoon (B4): numeric problem IDs only; solvedOnly ingest accepts them without a catalog entry.
    if (['acmicpc.net','www.acmicpc.net'].includes(host) && (m=/^\/problem\/([1-9]\d{0,6})\/?$/.exec(p))) return `baekjoon:${m[1]}`;
  } catch {}
  return null;
};
// Korean or English column names; both map to the Korean canonical names used below (English logs, 2026-11-03).
const COLUMN_NAMES={'문제':'문제','problem':'문제','결과':'결과','result':'결과','시간':'시간','time':'시간','복습':'복습','review':'복습','메모':'메모','memo':'메모','notes':'메모'};
export function dailyHeader(line){
  if(!/^\|.*\|\s*$/.test(line))return null;
  const names=line.trim().split('|').slice(1,-1).map(x=>COLUMN_NAMES[x.trim().toLowerCase()]??null);
  if(names.includes(null)||names[0]!=='문제'||names[1]!=='결과'||names.at(-1)!=='메모')return null;
  const middle=names.slice(2,-1);
  return ['','시간','복습','시간,복습'].includes(middle.join(','))?names:null;
}
export function parseDailyLog(path,source,catalog,options={}) { const {keys,...parsed}=parseDailyTable(path,source,catalog,options); return parsed; }
// Every problem the table names, including rows whose result is still empty (submission capture SC-12 dedupe).
export const dailyLogKeys=(path,source,catalog)=>parseDailyTable(path,source,catalog).keys ?? [];
function parseDailyTable(path,source,catalog,{solvedOnly=false}={}) {
  const match=dailyPath(path), rows=[], flags=[], review_targets=[], keys=[];
  if (!match) return {rows,review_targets,flags};
  const date=`20${match[2]}`, time=Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0,10)!==date) return {rows,review_targets,flags:['daily_invalid_date']};
  const lines=String(source).split(/\r?\n/);
  if (lines[0]!==`# ${date}`) return {rows,review_targets,flags:['daily_title_mismatch']};
  // Only the summary table before the first detailed section; fenced examples are inert.
  let fence=null, header=-1;
  for (let i=1;i<lines.length;i++) {
    const f=/^\s*(`{3,}|~{3,})/.exec(lines[i]);
    if(f){if(!fence)fence=f[1][0];else if(fence===f[1][0])fence=null;continue;}
    if(fence)continue;
    if(/^#{1,6}\s/.test(lines[i]))break;
    if(dailyHeader(lines[i])){header=i;break;}
  }
  const columns=header<0?[]:dailyHeader(lines[header]);
  const timeIndex=columns.indexOf('시간'),reviewIndex=columns.indexOf('복습');
  const separators=(lines[header+1] ?? '').trim().split('|').slice(1,-1);
  if(header<0 || separators.length!==columns.length || !separators.every(x=>/^\s*:?-{3,}:?\s*$/.test(x)))return {rows,review_targets,flags:['daily_invalid_table']};
  const platform=match[1]==='daily'?null:match[1];
  const canonical=key=>{const visited=new Set();while(catalog?.aliases?.has(key)){if(visited.has(key))return null;visited.add(key);key=catalog.aliases.get(key);}return catalog?.problems.has(key)||solvedOnly?key:null;};
  const titles=new Map();
  for(const p of catalog?.problems.values() ?? []) {
    if(platform && p.platform!==platform)continue;
    const title=normalized(p.title),key=canonical(p.key);
    if(!titles.has(title))titles.set(title,new Set());
    if(key)titles.get(title).add(key);
  }
  const details=String(source).split(/^##\s+/m).slice(1).map(block=>{
    const title=block.split(/\r?\n/)[0].trim(),urls=[...block.matchAll(/https?:\/\/[^\s)<>]+/g)].map(m=>m[0]);
    const metadata=block.replace(/```[\s\S]*?```/g,'').split(/\r?\n/).filter(l=>/^\s*(?:[-*]\s*)?(?:tags|태그|concepts|개념|difficulty|난이도|solved_at|해결일|tried_at|시도일|ai_help|AI도움)\s*[:=]/i.test(l)).map(l=>l.replace(/^\s*[-*]\s*/,'' )).join('; ');
    const code=[...block.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].some(m=>m[1].trim().length>0);
    return {title,urls,metadata,code};
  });
  const seen=new Map();
  for(let i=header+2;i<lines.length && /^(?:\||\[\|)/.test(lines[i].trimStart());i++) {
    const at=`line_${i+1}`;
    const parts=lines[i].trim().replace(/^\[\|/,'|[').split('|').slice(1,-1).map(x=>x.trim());
    if(parts.length!==columns.length || !parts[0] || !/^(1|0|O|X|-|)$/.test(parts[1])){flags.push(`daily_invalid_row:${at}`);continue;}
    const raw=parts[0],outcome=parts[1],duration=timeIndex<0?'':parts[timeIndex];
    if(reviewIndex>=0 && !['','1','0','O','-'].includes(parts[reviewIndex])){flags.push(`daily_invalid_review:${at}`);continue;}
    if(duration!=='' && duration!=='-' && (!/^\d{1,8}[ms]$/.test(duration) || parseInt(duration,10)>(solvedOnly?(duration.endsWith('s')?31536000:525600):(duration.endsWith('s')?86400:1440)))){flags.push(`daily_invalid_minutes:${at}`);continue;}
    const seconds=duration.endsWith('s')?parseInt(duration,10):null;
    const minutes=duration.endsWith('m')?parseInt(duration,10):null;
    const link=/^\[[^\]]+\]\(([^\s)]+)\)$/.exec(raw);
    const target=link?.[1] ?? raw.replace(/^<(https?:\/\/[^>]+)>$/,'$1');
    let key=null;
    if(link || /^https?:\/\//i.test(target))key=canonical(urlId(target));
    else {
      const detail=solvedOnly?details.find(d=>normalized(d.title)===normalized(raw)&&new Set(d.urls.map(urlId).filter(Boolean)).size===1):null;
      if(detail)key=canonical(urlId(detail.urls[0]));
      const candidates=titles.get(normalized(raw));
      if(!key&&candidates?.size===1)key=[...candidates][0];
      else if(!key&&candidates?.size>1){flags.push(`daily_ambiguous_problem:${at}`);continue;}
    }
    if(!key || (platform && key.split(':')[0]!==platform)){flags.push(`daily_unresolved_problem:${at}`);continue;}
    if(!keys.includes(key))keys.push(key);
    if(seen.has(key)) {
      if(seen.get(key)!==outcome){flags.push(`daily_conflicting_rows:${key}`);for(let j=rows.length-1;j>=0;j--)if(rows[j].metadata.problem_key===key)rows.splice(j,1);seen.set(key,'conflict');for(let j=review_targets.length-1;j>=0;j--)if(review_targets[j].problem_key===key)review_targets.splice(j,1);}
      continue;
    }
    seen.set(key,outcome);
    const detail=details.find(d=>d.urls.some(u=>canonical(urlId(u))===key));
    const memo=[parts.at(-1),...(solvedOnly&&detail?.metadata?[detail.metadata]:[])].join('; ');
    if(solvedOnly){
      // X = the learner says they could not solve it alone (R48). 0 = not solved so far, which the app also writes for a
      // rejected submission, and a blank says nothing yet: neither is a failure. Code under a blank row may be an attempt
      // that was wrong, so it counts as solved only when the learner also wrote the day they solved it.
      const dated=/(?:^|[;\s])(?:solved_at|해결일)\s*[:=]\s*\d{4}-/i.test(memo);
      if((outcome==='-'||outcome==='')&&!(detail?.code&&dated)){flags.push(`daily_outcome_unrecorded:${at}`);continue;}
      if(outcome==='0'){flags.push(`daily_non_success_excluded:${at}`);continue;}
      const failed=outcome==='X';
      const review=reviewIndex<0?(/(?:^|\s)#(?:복습|review)(?=$|\s|[,.;!])/i.test(memo)?true:null):['1','O'].includes(parts[reviewIndex])?true:parts[reviewIndex]==='0'?false:null;
      if(review===true)review_targets.push({problem_key:key,date});
      const title=link?/^\[([^\]]+)\]/.exec(raw)?.[1]:/^https?:/.test(raw)?catalog?.problems.get(key)?.title??null:raw;
      const study={...parseStudyMetadata(memo),title,url:link||/^https?:/.test(target)?target:detail?.urls.find(u=>canonical(urlId(u))===key)??catalog?.problems.get(key)?.url??null,record_date:date,review_needed:review};
      rows.push({date,line:i+1,raw:lines[i],metadata:{problem_key:key,attempt:failed?'failed':'solved',outcome:failed?'failed':'reported_completion',hints:null,self_minutes:minutes,...(seconds!==null?{self_seconds:seconds}:{}),activity_type:'practice',transfer_from:null,study}});
      continue;
    }
    if(reviewIndex>=0?['1','O'].includes(parts[reviewIndex]):/(?:^|\s)#(?:복습|review)(?=$|\s|[,.;!])/i.test(memo))review_targets.push({problem_key:key,date});
    if(outcome==='-' || outcome===''){flags.push(`daily_outcome_unrecorded:${at}`);continue;}
    rows.push({date,line:i+1,raw:lines[i],metadata:{problem_key:key,attempt:`daily-${date}`,outcome:outcome==='1'?'reported_completion':outcome==='O'?'independent':'failed',hints:outcome==='O'?false:null,self_minutes:minutes,...(seconds!==null?{self_seconds:seconds}:{}),activity_type:'practice',transfer_from:null}});
  }
  return {rows,review_targets,flags,keys};
}
