import test from 'node:test';
import assert from 'node:assert/strict';
import {CONCEPT_GROUPS,filterConcepts,groupOf} from '../ui/concept-filter.mjs';
import {CONCEPT_KEYWORDS} from '../../hosted/mastery/concept-suggest.mjs';

test('every concept the picker lists sits in exactly one group',()=>{
  const all=CONCEPT_GROUPS.flatMap(g=>g.concepts);
  assert.equal(new Set(all).size,all.length);assert.deepEqual([...all].sort(),Object.keys(CONCEPT_KEYWORDS).sort());
});
test('group, search and name order filter the chips; checked concepts always stay',()=>{
  const list=['dynamic-programming','implementation','string-processing','graph-traversal'].map(concept=>({concept,source:'list'}));
  const label=c=>({'dynamic-programming':'Dynamic Programming',implementation:'Implementation','string-processing':'Strings','graph-traversal':'Graph Traversal'})[c];
  assert.deepEqual(filterConcepts(list,{group:'basic',label}).map(s=>s.concept),['implementation','string-processing']);
  assert.deepEqual(filterConcepts(list,{query:'str',label}).map(s=>s.concept),['string-processing']);
  assert.deepEqual(filterConcepts(list,{group:'basic',picked:['graph-traversal'],label}).map(s=>s.concept),['implementation','string-processing','graph-traversal']);
  assert.deepEqual(filterConcepts(list,{sort:'name',label}).map(s=>label(s.concept)),['Dynamic Programming','Graph Traversal','Implementation','Strings']);
  assert.equal(groupOf('unknown'),'other');
});
