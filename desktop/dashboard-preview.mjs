/** Disposable authored learner/catalog fixtures for dashboard review. Never opens user data. */
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomBytes} from 'node:crypto';
import {startDesktop} from './dev.mjs';
import {startLocal} from '../hosted/local.mjs';
import {catalogFromData} from '../hosted/mastery/catalog.mjs';
import {appendEvents} from '../hosted/core/store.mjs';
import {createJournalService} from '../hosted/mastery/journal.mjs';
import {createExplanationService} from '../hosted/mastery/explanations.mjs';
import {localDate,shiftDate} from '../hosted/public/workspace-data.mjs';

export async function startDashboardPreview({port=0,scenario='review',crossPlatform=false,appearance='light',ai='none'}={}) {
  if(!['practice','review','empty'].includes(scenario))throw Error('unknown authored scenario');
  if(!['none','saved'].includes(ai))throw Error('unknown authored AI scenario');
  const root=await mkdtemp(join(tmpdir(),'aldy-dashboard-evaluation-'));
  const definitions=[
    ['contains-duplicate','Contains Duplicate','arrays-hashing',1],['two-sum','Two Sum','arrays-hashing',1],
    ['valid-anagram','Valid Anagram','arrays-hashing',1],['group-anagrams','Group Anagrams','arrays-hashing',2],
    ['top-k-frequent-elements','Top K Frequent Elements','arrays-hashing',2],['longest-consecutive-sequence','Longest Consecutive Sequence','arrays-hashing',2],
    ['first-missing-positive','First Missing Positive','arrays-hashing',3],
    ['binary-search','Binary Search','binary-search',1],['search-insert-position','Search Insert Position','binary-search',1],
    ['search-in-rotated-sorted-array','Search in Rotated Sorted Array','binary-search',2],['find-minimum-in-rotated-sorted-array','Find Minimum in Rotated Sorted Array','binary-search',2],
    ['median-of-two-sorted-arrays','Median of Two Sorted Arrays','binary-search',3],
    ['flood-fill','Flood Fill','graph-traversal',1],['number-of-islands','Number of Islands','graph-traversal',2],
    ['clone-graph','Clone Graph','graph-traversal',2],['word-ladder','Word Ladder','graph-traversal',3],
  ];
  const problems=definitions.map(([slug,title,concept,level],i)=>({key:'leetcode:'+slug,platform:'leetcode',title,
    url:'https://leetcode.com/problems/'+slug+'/',difficulty_kind:'lc_level',difficulty_value:level,
    tags:[concept,'authored-variation-'+i],concepts:[{id:concept,status:'approved'}]}));
  if(crossPlatform)for(let i=0;i<72;i++){
    const platform=i%2?'codeforces':'atcoder',id=platform==='codeforces'?`${100+i}A`:`abc${String(i+1).padStart(3,'0')}_a`,concept=['arrays-hashing','graph-traversal','dynamic-programming','binary-search'][i%4];
    problems.push({key:platform+':'+id,platform,title:`Authored ${platform} ${i}`,url:platform==='codeforces'?`https://codeforces.com/problemset/problem/${100+i}/A`:`https://atcoder.jp/contests/abc${String(i+1).padStart(3,'0')}/tasks/${id}`,difficulty_kind:platform==='codeforces'?'cf_rating':'atc_irt',difficulty_value:platform==='codeforces'?800+i*10:100+i*10,tags:[concept],concepts:[{id:concept,status:'approved'}]});
  }
  const catalog=catalogFromData({version:'authored-dashboard-evaluation',problems:scenario==='empty'?[]:problems,
    concepts:['arrays-hashing','binary-search','graph-traversal'].map(id=>({id,label:id}))});
  const token=randomBytes(32).toString('hex'),connection={url:'http://127.0.0.1:1',token};
  let desktop,engine;
  const explanationEnv=ai==='saved'?{GEMINI_API_KEY:'fixture-only',NVIDIA_API_KEY:'fixture-only',NVIDIA_EXPLANATION_MODEL:'fixture/model'}:{};
  try {
    desktop=await startDesktop({port,appData:join(root,'app'),catalogRoot:join(root,'catalogs'),engineConnection:connection});
    if(appearance!=='light')await desktop.commands({command:'appearance-setting',appearance});
    engine=await startLocal({port:0,database:join(root,'learner.sqlite3'),learnerId:'authored-dashboard-learner',
      curriculum:{schema_version:1,curriculum_version:'authored',problems:[],relationships:[]},
      appToken:token,allowedOrigin:desktop.url,catalogProvider:()=>catalog,companyProvider:()=>({available:false}),
      autoGitSync:false,explanationEnv});connection.url=engine.url;
    if(scenario!=='empty') {
      const today=localDate(new Date()),recorded=new Date().toISOString();
      const events=[0,7,12].map((index,i)=>{
        const occurred=scenario==='review'?new Date(shiftDate(today,i===0?-3:-1)+'T10:00:00+09:00').toISOString():new Date(Date.now()-(i+1)*1000).toISOString();
        return {schema_version:1,event_id:'authored-dashboard-'+i,learner_id:'authored-dashboard-learner',kind:'attempt',source:'manual',
          occurred_at:occurred,recorded_at:scenario==='review'?occurred:recorded,supersedes:null,payload:{problem_key:problems[index].key,outcome:i===0&&scenario==='review'?'failed':'independent',hints:i===0&&scenario==='review'?null:false,activity_type:'practice'}};
      });
      await appendEvents(engine.db,'authored-dashboard-learner',events);
      if(scenario==='review')await createJournalService({db:engine.db,catalogProvider:()=>catalog}).view('authored-dashboard-learner',new Date(shiftDate(today,-1)+'T21:00:00+09:00'));
      if(ai==='saved'){
        const journal=await createJournalService({db:engine.db,catalogProvider:()=>catalog}).view('authored-dashboard-learner');
        const explanations=createExplanationService({cacheRoot:join(root,'explanations'),env:explanationEnv,fetcher:async(_url,options)=>{
          const body=JSON.parse(options.body),gemini=Boolean(body.contents),packet=JSON.parse(gemini?body.contents[0].parts[0].text:body.messages[1].content);
          const text=JSON.stringify({text:`${gemini?'Gemini':'NVIDIA'} 합성 미리보기용 설명입니다. 저장된 학습 계획과 복습 일정을 확인한 뒤, 이 문제를 열어 학습을 시작할 수 있습니다. 실제 AI 호출 결과가 아닙니다.`,evidence_id:packet.evidence_id});
          return Response.json(gemini?{candidates:[{content:{parts:[{text}]}}]}:{choices:[{message:{content:text}}]});
        }});
        await explanations.decorate('authored-dashboard-learner',journal,{generate:true});
      }
    }
    return {root,url:desktop.launchUrl,desktop,engine,catalog,synthetic:true,scenario,
      async close(){await desktop.close();await engine.close();await rm(root,{recursive:true,force:true});}};
  } catch(error) {await desktop?.close();await engine?.close();await rm(root,{recursive:true,force:true});throw error;}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const args=process.argv.slice(2),option=(name,fallback)=>{const i=args.indexOf(name);return i>=0?args[i+1]:fallback;};
  const preview=await startDashboardPreview({port:Number(option('--port','8797')),scenario:option('--scenario','review'),ai:option('--ai','none')});
  console.log(JSON.stringify({url:preview.url,synthetic:true,scenario:preview.scenario,notice:'평가용 합성 기록입니다. 실제 학습 기록을 읽거나 변경하지 않습니다.'}));
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await preview.close();process.exit(0);});
}
