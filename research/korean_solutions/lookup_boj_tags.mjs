// Official solved.ac tags (and level) for the Baekjoon problems in the H18 evaluation set.
// solved.ac API v4 with the owner's credentials (.env), batches of 5 ids (longer queries are refused), 3 s apart (docs/legal/solved-ac.md: API only,
// slow, never redistributed). acmicpc.net is not contacted. Output: private-learning/$KS_DIR/boj-tags.json (default korean-solutions-v1)
import {readFileSync,writeFileSync} from 'node:fs';
import {createSolvedAcFetch} from '../../hosted/solvedac-boj.mjs';
const D=(process.env.ALDY_PL??'private-learning')+'/'+(process.env.KS_DIR??'korean-solutions-v1');
const ids=[...new Set(readFileSync(`${D}/queries.jsonl`,'utf8').trim().split('\n').map(l=>JSON.parse(l).label).filter(k=>k.startsWith('baekjoon:')).map(k=>k.slice(9)))];
const get=createSolvedAcFetch();if(!get)throw new Error('solved.ac credentials missing');
const out={};
for(let i=0;i<ids.length;i+=5){
  const batch=ids.slice(i,i+5);
  for(let page=1;page<=2;page++){
    const d=await get('/problems',{q:batch.map(x=>`id:${x}`).join('|'),page:String(page)});
    for(const p of d.problems??[])out[p.problemId]={level:p.level,tags:(p.tags??[]).map(t=>t.key)};
    if((d.problems??[]).length<(d.pageSize??50))break;
    await new Promise(r=>setTimeout(r,3000));
  }
  await new Promise(r=>setTimeout(r,3000));
}
writeFileSync(`${D}/boj-tags.json`,JSON.stringify(out));
console.log('ids',ids.length,'found',Object.keys(out).length,'with tags',Object.values(out).filter(p=>p.tags.length).length);
