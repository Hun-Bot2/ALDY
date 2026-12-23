import {icon,markName,shortDifficulty} from '../../hosted/public/ui.mjs';
import {PLATFORM_NAMES} from '../../hosted/public/workspace-data.mjs';
import {problemFromUrl} from './layout-state.mjs';

/** Presentation only: preserve planner order and never infer completion. The dashboard's Baekjoon picks (solved.ac
 *  level lane) follow the engine's own, so the workspace lists every problem the dashboard recommends today. */
export function remoteCandidates(journal,boj=null){
  if(!journal?.available)return [];
  const plan=journal.plan??{},seen=new Set();
  const picks=(boj?.candidates??[]).map(c=>({problem_key:c.problem_key,title:c.title,url:c.url,difficulty:c.level??c.level_name??null}));
  return [...(plan.progression?.recommendation_candidates??[]),...(plan.slots??[]).filter(p=>p.kind==='review'),...picks].flatMap(p=>{
    if(!p?.problem_key||seen.has(p.problem_key))return [];
    let problem;try{problem=problemFromUrl(p.url);}catch{return [];}
    if(!['codeforces','atcoder','baekjoon'].includes(problem.platform))return [];
    seen.add(p.problem_key);
    return [{key:p.problem_key,id:problem.id,title:p.title??p.problem_key,url:problem.url,platform:problem.platform,
      difficulty:p.difficulty??p.rating??null,review:p.kind==='review',reason:typeof p.reason==='string'?p.reason:''}];
  });
}
export function ingestionConfirmed(ingestion,repoId){
  return ingestion?.lastResults?.some(r=>r.repo_id===repoId&&['ok','up_to_date'].includes(r.status))===true;
}
export function studyMarkdownFiles(files,query=''){
  return files.filter(file=>/^(atcoder|baekjoon|codeforces|leetcode)\/.*\.md$/i.test(file)&&file.toLowerCase().includes(query.toLowerCase()));
}
/** The first row other than `except` (the problem just recorded): what the workspace offers to solve next. */
export function nextCandidate(rows,except=null){return rows.find(row=>row.key!==except)??null;}
export function mountRecommendationRemote(root,{load,loadBoj=null,open=null,translate=s=>s}){
  const doc=root.ownerDocument,t=translate;
  let rows=[],sequence=0;
  const status=doc.createElement('span');status.className='remote-status';status.setAttribute('role','status');
  const refresh=doc.createElement('button');refresh.type='button';refresh.className='text-control';refresh.dataset.uiPhrase='새로고침';refresh.textContent=t('새로고침');
  const toolbar=doc.createElement('div');toolbar.className='remote-list-toolbar';toolbar.append(status,refresh);
  const list=doc.createElement('div');list.className='remote-candidates';root.append(toolbar,list);
  function paint(){
    const old=new Map([...list.children].map(e=>[e.dataset.key,e]));
    const nodes=rows.map(row=>{
      // with `open`, a row opens the problem here in the workspace (no detour through the dashboard)
      let a=old.get(row.key);if(!a){if(open){a=doc.createElement('button');a.type='button';a.addEventListener('click',()=>open(rowOf(a.dataset.key)));}
        else{a=doc.createElement('a');a.target='_blank';a.rel='noopener noreferrer';}a.className='remote-candidate';a.dataset.key=row.key;}
      // The difficulty is only in its own cell, where it can be hidden: not in the tooltip.
      const site=t(PLATFORM_NAMES[row.platform]);if(!open)a.href=row.url;a.title=`${site} · ${row.title}`;
      const mark=icon(row.platform);mark.classList.add('remote-platform');mark.removeAttribute('aria-hidden');mark.setAttribute('role','img');mark.setAttribute('aria-label',site);
      const title=doc.createElement('span');title.className='remote-candidate-title';title.textContent=row.title;
      const difficulty=doc.createElement('small');difficulty.append(shortDifficulty(row.platform,row.difficulty)??'—');
      // The list is the day's recommendations already: only a review needs a badge here (R50).
      if(row.review)markName(title,{kind:'review',state:'today',label:'오늘 복습',value:null,step:null});
      a.replaceChildren(mark,title,difficulty);return a;
    });
    if(!nodes.length){const empty=doc.createElement('p');empty.className='compact-empty';empty.textContent=t('추천 문제 0건');nodes.push(empty);}
    list.replaceChildren(...nodes);
  }
  const rowOf=key=>rows.find(row=>row.key===key);
  async function update(){const request=++sequence;status.textContent=t('추천 불러오는 중…');status.dataset.loading='';refresh.disabled=true;
    try{const [journal,boj]=await Promise.all([load(),loadBoj?loadBoj().catch(()=>null):null]);if(request!==sequence)return;
      if(!journal?.available)throw Error('unavailable');rows=remoteCandidates(journal,boj);paint();status.textContent='';}
    catch{if(request===sequence)status.textContent=t(rows.length?'추천 갱신 실패 · 이전 추천':'추천 불러오기가 실패했습니다.');}
    finally{if(request===sequence){refresh.disabled=false;delete status.dataset.loading;}}
  }
  refresh.addEventListener('click',()=>void update());paint();
  return {refresh:update,repaint:paint,stale(){status.textContent=t('학습 기록 미반영 · 이전 추천');},ensure(){if(!rows.length)void update();},
    next:except=>nextCandidate(rows,except)};
}
