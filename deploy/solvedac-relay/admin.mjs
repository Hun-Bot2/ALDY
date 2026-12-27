#!/usr/bin/env node
// Owner's view of the relay: who used how much, and blocking (docs/product.md R43); how much feedback came in (R44).
//   node deploy/solvedac-relay/admin.mjs list | block <handle|id> [days] | unblock <handle|id> | forget <handle|id> | pause | resume
//   node deploy/solvedac-relay/admin.mjs contributions | forget-feedback github:<number>|solvedac:<number>
// Reads RELAY_ADMIN_TOKEN from the environment or ./.env; SOLVED_AC_RELAY_URL points it at another relay, such as a local one.
import {existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const time=ms=>new Date(ms).toLocaleString('sv-SE',{timeZone:'Asia/Seoul'}).slice(0,16);
const wide=s=>[...s].reduce((n,c)=>n+(/[ᄀ-ᇿ⺀-꓏가-힣＀-￯]/.test(c) ? 2 : 1),0);
export function table(report) {
  const head=['아이디','오늘 요청','오늘 점수','남은 점수','오늘 거절','30일 요청','30일 점수','마지막 요청','상태'];
  const body=report.accounts.map(a=>[a.handle,a.requests_today,a.units_today,`${a.remaining}/${report.user_limit.max}`,a.refused_today,a.requests_30,a.units_30,time(a.last_at),
    a.blocked ? (a.blocked_until ? `차단 (${time(a.blocked_until)}까지)` : '차단 (직접 풀 때까지)') : a.strikes ? `사용 중 (차단 ${a.strikes}회)` : '사용 중'].map(String));
  const width=head.map((h,i)=>Math.max(wide(h),...body.map(r=>wide(r[i]))));
  const line=r=>r.map((c,i)=>i===0 || i===8 ? c+' '.repeat(width[i]-wide(c)) : ' '.repeat(width[i]-wide(c))+c).join('  ').trimEnd();
  const {units,requests,limit}=report.app;
  const n=x=>x.toLocaleString('en-US'),summary=[`오늘 앱 전체: ${n(units)} / ${n(limit.units)}점 (${Math.round(units/limit.units*100)}%)`,
    `요청 ${n(requests)} / ${n(limit.requests)}회`,`사용자 ${body.length}명`,...(report.paused ? ['중계 멈춤'] : [])].join(' · ');
  return [summary,'',line(head),...body.map(line)].join('\n');
}

async function main([command,who,days]) {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const base=(process.env.SOLVED_AC_RELAY_URL || 'https://aldy-relay.hun-bot.workers.dev').replace(/\/$/,''),token=process.env.RELAY_ADMIN_TOKEN;
  if (!token) throw new Error('RELAY_ADMIN_TOKEN을 .env에 넣어 주세요.');
  const call=async(path,body)=>{
    const r=await fetch(`${base}/admin/${path}`,{method:body ? 'POST' : 'GET',headers:{authorization:`Bearer ${token}`},...(body ? {body:JSON.stringify(body)} : {})});
    const data=await r.json().catch(()=>null);
    const known={not_found:`'${who}' 사용자가 없어요.`,still_blocked:'차단 중인 계정이에요. 차단을 먼저 풀어 주세요.'};
    if (!r.ok) throw new Error(known[data?.status] ?? `${r.status} ${data?.error?.code ?? ''}`);
    return data;
  };
  if (command==='list') return table(await call('accounts'));
  if (command==='contributions') {
    const r=await call('contributions');
    const b=r.baekjoon;
    return [`참여자 ${r.participants}명 · 계정 ${r.accounts}개`,
      ...(b ? [`백준 새 문제의 결과 ${b.results}개 (${b.participants}명) · 못 푼 문제 ${b.not_solved}개 · 시간 기록 ${b.timed}개`] : []),
      ...r.periods.map(p=>`${p.period}: ${p.bundles}명 · ${p.items}줄`)].join('\n');
  }
  if (command==='forget-feedback' && who) return `${who}이 보낸 피드백 ${(await call('contributions/forget',{account:who})).deleted}달 치를 지웠어요.`;
  if (command==='block' && who) {const r=await call('block',{who,days:days===undefined ? null : Number(days)});return `${r.handle} 차단함${days===undefined ? ' (직접 풀 때까지)' : ` (${days}일)`}`;}
  if (command==='unblock' && who) return `${(await call('unblock',{who})).handle} 차단을 풀었어요.`;
  if (command==='forget' && who) return `${(await call('forget',{who})).handle} 기록을 지웠어요.`;
  if (command==='pause' || command==='resume') {await call('pause',{paused:command==='pause'});return command==='pause' ? '중계를 멈췄어요.' : '중계를 다시 켰어요.';}
  throw new Error('사용법: list | block <아이디> [일수] | unblock <아이디> | forget <아이디> | pause | resume | contributions | forget-feedback <github:번호|solvedac:번호>');
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).then(console.log,error=>{console.error(error.message);process.exitCode=1;});
