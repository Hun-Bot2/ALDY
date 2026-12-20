import test from 'node:test';
import assert from 'node:assert/strict';
import {desktopResponse} from '../local-desktop.mjs';
import {createDatabase} from './helpers/d1.mjs';
import {putPreferences} from '../core/store.mjs';
import {catalogFromData} from '../mastery/catalog.mjs';

test('one day\'s solves: placement problems answered that day (solved or not, never skipped ones) and synced submissions',async t=>{
  const db=createDatabase();t.after(()=>db.close());const learnerId='day-solves-fixture';
  const item=(id,answer,at,title)=>({problem_id:id,level:5,answer,at,...(title===undefined?{}:{title})});
  await putPreferences(db,learnerId,{start_point:{placement:{started_at:'2026-12-18T00:00:00Z',finished_at:null,prior_level:5,prior_source:'survey',current:null,
    items:[item('1874','solved','2026-12-18T01:00:00Z','스택 수열'),item('1920','missed','2026-12-18T02:00:00Z',null),item('2557','too_easy','2026-12-18T03:00:00Z'),
      item('1000','solved','2026-12-17T10:00:00Z')]}}});
  const catalog=catalogFromData({problems:[{key:'codeforces:4A',platform:'codeforces',title:'Watermelon',url:'https://codeforces.com/problemset/problem/4/A'},
    {key:'baekjoon:1920',platform:'baekjoon',title:'수 찾기',url:'https://www.acmicpc.net/problem/1920'}]});
  const ledger={attempts:[{id:'cf-4A-2026-12-18',problem_key:'codeforces:4A',outcome:'independent',evidence_source:'platform_submission'}]};
  const day=async date=>(await desktopResponse(new Request('http://localhost/api/local/solves/day?date='+date),{db,learnerId,loadCatalog:async()=>({catalog,ledger})})).json();
  const {items}=await day('2026-12-18');
  assert.deepEqual(items.map(i=>[i.problem_key,i.solved,i.title]),[['baekjoon:1874',true,'스택 수열'],['baekjoon:1920',false,'수 찾기'],['codeforces:4A',true,'Watermelon']],
    'too_easy was not attempted; 1000 was the day before (Seoul); a missing title comes from the catalog');
  assert.equal(items[0].url,'https://www.acmicpc.net/problem/1874');
  assert.deepEqual((await day('2026-12-17')).items.map(i=>i.problem_key),['baekjoon:1000']);
});
