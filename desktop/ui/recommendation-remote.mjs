import {icon} from '../../hosted/public/ui.mjs';
import {problemFromUrl} from './layout-state.mjs';

/** Presentation only: preserve planner order and never infer completion. */
export function remoteCandidates(journal){
  if(!journal?.available)return [];
  const plan=journal.plan??{},seen=new Set();
  return [...(plan.progression?.recommendation_candidates??[]),...(plan.slots??[]).filter(p=>p.kind==='review')].flatMap(p=>{
    if(!p?.problem_key||seen.has(p.problem_key))return [];
    let problem;try{problem=problemFromUrl(p.url);}catch{return [];}
    if(!['codeforces','atcoder','baekjoon'].includes(problem.platform))return [];
    seen.add(p.problem_key);
    return [{key:p.problem_key,title:p.title??p.problem_key,url:problem.url,platform:problem.platform,
      difficulty:p.difficulty??p.rating??null,review:p.kind==='review',reason:typeof p.reason==='string'?p.reason:''}];
  });
}
export function ingestionConfirmed(ingestion,repoId){
  return ingestion?.lastResults?.some(r=>r.repo_id===repoId&&['ok','up_to_date'].includes(r.status))===true;
}
export function studyMarkdownFiles(files,query=''){
  return files.filter(file=>/^(atcoder|baekjoon|codeforces|leetcode)\/.*\.md$/i.test(file)&&file.toLowerCase().includes(query.toLowerCase()));
}
export function mountRecommendationRemote(root,{load,translate=s=>s}){
  const doc=root.ownerDocument,t=translate;
  let rows=[],sequence=0;
  const status=doc.createElement('span');status.className='remote-status';status.setAttribute('role','status');
  const refresh=doc.createElement('button');refresh.type='button';refresh.className='text-control';refresh.textContent=t('새로고침');
  const toolbar=doc.createElement('div');toolbar.className='remote-list-toolbar';toolbar.append(status,refresh);
  const list=doc.createElement('div');list.className='remote-candidates';root.append(toolbar,list);
  function paint(){
    const old=new Map([...list.children].map(e=>[e.dataset.key,e]));
    const nodes=rows.map(row=>{
      let a=old.get(row.key);if(!a){a=doc.createElement('a');a.className='remote-candidate';a.dataset.key=row.key;a.target='_blank';a.rel='noopener noreferrer';}
      a.href=row.url;a.title=`${row.platform} · ${row.title} · ${row.difficulty??t('난이도 미확인')}${row.review?' · '+t('복습'):''}`;a.setAttribute('aria-label',a.title);
      const mark=icon(row.platform);mark.classList.add('remote-platform');mark.setAttribute('aria-hidden','true');
      const title=doc.createElement('span');title.className='remote-candidate-title';title.textContent=row.title;
      const difficulty=doc.createElement('small');difficulty.textContent=String(row.difficulty??'—');
      a.replaceChildren(mark,title,difficulty);return a;
    });
    if(!nodes.length){const empty=doc.createElement('p');empty.className='compact-empty';empty.textContent=t('추천 문제 0건');nodes.push(empty);}
    list.replaceChildren(...nodes);
  }
  async function update(){const request=++sequence;status.textContent=t('추천 불러오는 중…');status.dataset.loading='';refresh.disabled=true;
    try{const journal=await load();if(request!==sequence)return;if(!journal?.available)throw Error('unavailable');rows=remoteCandidates(journal);paint();status.textContent='';}
    catch{if(request===sequence)status.textContent=t(rows.length?'추천 갱신 실패 · 이전 추천':'추천 불러오기가 실패했습니다.');}
    finally{if(request===sequence){refresh.disabled=false;delete status.dataset.loading;}}
  }
  refresh.addEventListener('click',()=>void update());paint();
  return {refresh:update,stale(){status.textContent=t('학습 기록 미반영 · 이전 추천');},ensure(){if(!rows.length)void update();}};
}
