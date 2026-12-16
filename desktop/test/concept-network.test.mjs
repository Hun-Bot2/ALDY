import test from 'node:test';
import assert from 'node:assert/strict';
import {betweenness,communities,conceptNetwork,strongestRoute} from '../../hosted/mastery/concept-network.mjs';

const row=(i,...ids)=>({platform:'codeforces',key:'codeforces:'+i,concepts:ids.map(id=>({id,status:'approved'}))});
// Two triangles of concepts joined by one link (dp–trees).
const sets=[['greedy','sorting'],['greedy','dynamic-programming'],['sorting','dynamic-programming'],['dynamic-programming','trees'],
 ['trees','graph-traversal'],['trees','union-find'],['graph-traversal','union-find']];
const problems=sets.flatMap((tags,s)=>Array.from({length:s===3?8:30},(_,i)=>row(s*100+i,...tags)));

test('the network keeps every concept reachable and gives the same result every time',()=>{
 const a=conceptNetwork(problems),b=conceptNetwork(problems);
 assert.deepEqual(a,b);
 const reach=new Set([a.nodes[0].id]);
 for(let i=0;i<a.nodes.length;i++)for(const e of a.edges){if(reach.has(e.a))reach.add(e.b);else if(reach.has(e.b))reach.add(e.a);}
 assert.equal(reach.size,a.nodes.length);
 assert.equal(a.edges.filter(e=>e.tree).length,a.nodes.length-1,'a spanning tree has n-1 links');
});

test('concepts that appear together share a group; the joining concepts score highest as bridges',()=>{
 const {nodes,edges}=conceptNetwork(problems),by=Object.fromEntries(nodes.map(n=>[n.id,n]));
 assert.equal(by.greedy.group,by.sorting.group);
 assert.notEqual(by.greedy.group,by.trees.group);
 const order=[...nodes].sort((x,y)=>y.bridge-x.bridge).slice(0,2).map(n=>n.id).sort();
 assert.deepEqual(order,['dynamic-programming','trees']);
 const route=strongestRoute(nodes,edges,'greedy','trees');
 assert.deepEqual([route[0],route.at(-1)],['greedy','trees']);
 assert.ok(route.includes('dynamic-programming'));
});

test('solved counts come from the learner, and an empty catalog gives an empty network',()=>{
 const {nodes}=conceptNetwork(problems,{solvedByConcept:{greedy:3}});
 assert.equal(nodes.find(n=>n.id==='greedy').solved,3);
 assert.equal(nodes.find(n=>n.id==='trees').solved,0);
 assert.deepEqual(conceptNetwork([]).nodes,[]);
 assert.equal(typeof communities,'function');assert.equal(typeof betweenness,'function');
});
