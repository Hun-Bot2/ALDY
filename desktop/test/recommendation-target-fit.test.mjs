import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {targetOf,fitBand,estimateOf,segmentOrder,sortRows,DEFAULT_TAU} from '../ui/recommendation/target-fit.ts';

const item=(key,score,factors)=>({problemKey:key,score,review:false,factors:Object.entries(factors).map(([id,value])=>({id,value,label:id,color:'#000'}))});

test('default τ matches the shipped policy config; a stored profile τ wins',()=>{
 const config=JSON.parse(readFileSync(new URL('../../hosted/mastery/engine.config.json',import.meta.url),'utf8'));
 assert.equal(DEFAULT_TAU,config.tau);
 assert.deepEqual(targetOf({}),{tau:config.tau,source:'default'});
 assert.deepEqual(targetOf({progression:{profile:{tau:.8}}}),{tau:.8,source:'profile'});
});
test('fit band is where the engine D term is at least 0.8',()=>{
 const tau=.7,{lo,hi}=fitBand(tau),D=p=>1-Math.abs(p-tau)/Math.max(tau,1-tau);
 assert.ok(Math.abs(D(lo)-.8)<1e-12&&Math.abs(D(hi)-.8)<1e-12);
 assert.ok(lo>=0&&hi<=1);
});
test('estimates come only from stored values; out-of-range and missing stay unknown',()=>{
 assert.deepEqual(estimateOf({estimate:{p:.6,interval:[.4,.8],prior:'learner'}}),{p:.6,lo:.4,hi:.8,prior:'learner'});
 assert.deepEqual(estimateOf({estimate:{p:null,interval:null,prior:'unknown'}}),{p:null,lo:null,hi:null,prior:'unknown'});
 assert.equal(estimateOf({estimate:{p:1.4}}).p,null);
 assert.equal(estimateOf({}).prior,'unknown');
});
test('aligning a reason moves its segment to the baseline and sorts rows by it',()=>{
 const a=item('a',.6,{D:.4,C:.2}),b=item('b',.5,{D:.1,C:.4});
 assert.deepEqual(segmentOrder(a,null).map(f=>f.id),['D','C']);
 assert.deepEqual(segmentOrder(a,'C').map(f=>f.id),['C','D']);
 assert.deepEqual(segmentOrder(item('g',.9,{D:.4,G:.3,C:.2}),null).map(f=>f.id),['G','D','C'],'the goal gap has its own place and chip');
 assert.deepEqual(sortRows([{item:b},{item:a}],null).map(r=>r.item.problemKey),['a','b']);
 assert.deepEqual(sortRows([{item:a},{item:b}],'C').map(r=>r.item.problemKey),['b','a']);
});
