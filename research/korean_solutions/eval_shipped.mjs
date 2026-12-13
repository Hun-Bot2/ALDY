// Scores the concept suggester the app ships (hosted/mastery/concept-suggest.mjs) with the owner's case bar.
// Usage: node eval_shipped.mjs <repo root> <items.json from eval_shipped_gold.py> <out.json> [per-item.jsonl]
// The optional per-item file holds post_id, the top five suggestions and the A/B outcome (benchmark/README.md).
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync} from 'node:fs';
const [rootArg,itemsPath,out,perItem]=process.argv.slice(2);
const root=pathToFileURL(resolve(rootArg)).href;
const {suggestConcepts,CONCEPT_SUGGEST_VERSION,GENERIC_CONCEPTS}=await import(root+'/hosted/mastery/concept-suggest.mjs');
const items=JSON.parse(readFileSync(itemsPath,'utf8'));
for(const it of items){const t0=process.hrtime.bigint();const r=suggestConcepts({memo:it.memo,code:it.code,platform:it.platform,level:it.level});it.ms=Number(process.hrtime.bigint()-t0)/1e6;
 it.top=r.suggestions.map(s=>s.concept);it.star=r.suggestions.filter(s=>s.source!=='frequency').map(s=>s.concept);it.memoHit=r.suggestions.some(s=>s.source==='memo');}
const core=it=>new Set(it.core);
const metrics=list=>{const A=list.filter(i=>i.core.length===1),B=list.filter(i=>i.core.length>=2),C=list.filter(i=>i.core.length);
 const mean=(xs,f)=>xs.length?xs.reduce((s,x)=>s+f(x),0)/xs.length:NaN;
 const stars=list.flatMap(i=>i.star.map(c=>i.gold.includes(c)));
 return {n:list.length,A:mean(A,i=>i.top.includes(i.core[0])),B:mean(B,i=>i.top.some(c=>core(i).has(c))),
  first:mean(C,i=>core(i).has(i.top[0])),coverage5:mean(C,i=>i.core.filter(c=>i.top.includes(c)).length/i.core.length),
  star_precision:stars.length?stars.filter(Boolean).length/stars.length:NaN,star_per_item:mean(list,i=>i.star.length),nA:A.length,nB:B.length};};
// paired bootstrap over authors (2,000)
const authors=[...new Set(items.map(i=>i.author))],by=Object.groupBy(items,i=>i.author);let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
const boot={A:[],B:[]};
for(let b=0;b<2000;b++){
 const s=[];for(let k=0;k<authors.length;k++)s.push(...by[authors[Math.floor(rnd()*authors.length)]]);
 const m=metrics(s);boot.A.push(m.A);boot.B.push(m.B);
}
const ci=xs=>{const v=xs.filter(Number.isFinite).sort((a,b)=>a-b);return [v[Math.floor(.025*v.length)],v[Math.floor(.975*v.length)]];};
const ms=items.map(i=>i.ms).sort((a,b)=>a-b),q=p=>ms[Math.min(ms.length-1,Math.floor(p*ms.length))];
const res={version:CONCEPT_SUGGEST_VERSION,all:metrics(items),A_ci:ci(boot.A),B_ci:ci(boot.B),
 memo_with_keyword:metrics(items.filter(i=>i.memoHit)),memo_without_keyword:metrics(items.filter(i=>!i.memoHit)),
 codeforces:metrics(items.filter(i=>i.platform==='codeforces')),baekjoon:metrics(items.filter(i=>i.platform==='baekjoon')),
 latency_ms:{median:q(.5),p90:q(.9),max:ms.at(-1)}};
writeFileSync(out,JSON.stringify(res,null,1));
const row=i=>({post_id:i.post_id,label:i.label,top5:i.top,
 case:i.core.length===1?'A':i.core.length>=2?'B':'generic',hit:i.core.length?i.top.some(c=>i.core.includes(c)):null});
if(perItem)writeFileSync(perItem,items.map(i=>JSON.stringify(row(i))).join('\n')+'\n');console.log(JSON.stringify(res,(k,v)=>typeof v==='number'?Math.round(v*1000)/1000:v,1));
