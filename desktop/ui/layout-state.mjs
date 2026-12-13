export const DEFAULT_LAYOUT=Object.freeze({explorerWidth:218,panelHeight:240,explorerCollapsed:false,panelCollapsed:true,panel:'git'});
/** The workspace opens with the Git / 풀이 이력 panel folded (owner, 2026-12-10); sizes and the chosen tab are kept. */
export const startupLayout=value=>({...normalizeLayout(value),panelCollapsed:true});
// Record-centric workspace (2026-11-03): only the commit and history panels remain; older saved values fall back to git.
const PANELS=new Set(['record','git']);
export function normalizeLayout(value={}){
 const n=(v,f,min,max)=>Number.isFinite(v)?Math.min(max,Math.max(min,Math.round(v))):f;
 return {explorerWidth:n(value.explorerWidth,218,160,440),panelHeight:n(value.panelHeight,240,160,520),explorerCollapsed:value.explorerCollapsed===true,panelCollapsed:value.panelCollapsed===true,panel:PANELS.has(value.panel)?value.panel:'git'};
}
export function normalizeRoute(route){const aliases={history:'analytics',similarity:'research',library:'research',journal:'dashboard',today:'settings',progress:'analytics'};const id=aliases[route]??route;return ['dashboard','calendar','explorer','analytics','contests','company','research','workspace','settings'].includes(id)?id:'dashboard';}
export function validatedProblem(value){if(!value||!['leetcode','codeforces','atcoder','baekjoon'].includes(value.platform)||typeof value.id!=='string'||!/^[A-Za-z0-9_-]+$/.test(value.id)||typeof value.url!=='string')return null;try{const url=new URL(value.url),hosts={leetcode:'leetcode.com',codeforces:'codeforces.com',atcoder:'atcoder.jp',baekjoon:'www.acmicpc.net'};if(url.protocol!=='https:'||url.hostname!==hosts[value.platform]||url.username||url.password||url.port)return null;const title=typeof value.title==='string'?value.title.replace(/[\u0000-\u001f|]/g,' ').trim().slice(0,200):'';return {platform:value.platform,id:value.id,url:url.href,...(title?{title}:{})};}catch{return null;}}

export function problemFromUrl(input){
 // Baekjoon (B10): a bare problem number is accepted and becomes the canonical acmicpc.net URL.
 const text=String(input??'').trim();if(/^[1-9]\d{0,6}$/.test(text))return {platform:'baekjoon',id:text,url:'https://www.acmicpc.net/problem/'+text,title:text};
 let url;try{url=new URL(text);}catch{throw Error('올바른 문제 URL을 입력하세요.');}
 if(url.protocol!=='https:'||url.username||url.password||url.port)throw Error('HTTPS 문제 URL을 입력하세요.');
 let platform,id,match;
 if(url.hostname==='leetcode.com'&&(match=url.pathname.match(/^\/problems\/([a-zA-Z0-9_-]+)(?:\/.*)?$/))){platform='leetcode';id=match[1];url.pathname='/problems/'+id+'/';}
 else if(url.hostname==='codeforces.com'&&(match=url.pathname.match(/^\/(?:problemset\/problem\/(\d+)\/([A-Za-z0-9]+)|(?:contest|gym)\/(\d+)\/problem\/([A-Za-z0-9]+))\/?$/))){platform='codeforces';id=(match[1]??match[3])+(match[2]??match[4]);}
 else if(url.hostname==='atcoder.jp'&&(match=url.pathname.match(/^\/contests\/[A-Za-z0-9_-]+\/tasks\/([A-Za-z0-9_-]+)\/?$/))){platform='atcoder';id=match[1];}
 else if(['www.acmicpc.net','acmicpc.net'].includes(url.hostname)&&(match=url.pathname.match(/^\/problem\/([1-9]\d{0,6})\/?$/))){platform='baekjoon';id=match[1];url=new URL('https://www.acmicpc.net/problem/'+id);}
 else throw Error('LeetCode, Codeforces, AtCoder, 백준의 문제 페이지 URL을 입력하세요.');
 url.search='';url.hash='';return {platform,id,url:url.href,title:id};
}
