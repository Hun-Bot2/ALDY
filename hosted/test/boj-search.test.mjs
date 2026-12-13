import test from 'node:test';import assert from 'node:assert/strict';
import {bojSearchQuery,searchBoj,loadBojCache} from '../solvedac-boj.mjs';

test('explorer search builds a solved.ac query from words, tier family and tag; operators are stripped',()=>{
 assert.equal(bojSearchQuery({}),'*b..r');
 assert.equal(bojSearchQuery({query:'스택 수열',tier:'s'}),'스택 수열 *s');
 assert.equal(bojSearchQuery({query:'a*b #dp (x|y)',tier:'x',tag:'dp'}),'a b dp x y #dp');
 assert.equal(bojSearchQuery({tag:'bad tag!'}),'*b..r');
});

test('searchBoj calls /problems once per request and caches metadata locally',async()=>{
 const calls=[];const get=async(path,query)=>{calls.push([path,query]);return {count:2,items:[{problemId:1874,titles:[{language:'ko',title:'스택 수열'}],level:8,tags:[{key:'stack'}],solvedUserCount:40000},{problemId:'x'}]};};
 const r=await searchBoj({get,cachePath:null,query:'스택',tier:'s',page:2});
 assert.deepEqual(calls,[['/problems',{q:'스택 *s',page:'2',sort:'solved',direction:'desc'}]]);
 assert.deepEqual(r.ids,['1874']);assert.equal(r.total,2);assert.equal(r.problems['1874'].level,8);
 assert.equal(loadBojCache(null).problems['1874'].title,'스택 수열');
 await assert.rejects(searchBoj({get:null,cachePath:null}),/not configured/);
});
