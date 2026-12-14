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

test('더 받기: reports only problems new to the cache, and concurrent writers never drop each other',async()=>{
 const {mkdtemp}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const path=join(await mkdtemp(join(tmpdir(),'boj-cache-')),'cache.json');
 const item=(id,ms=0)=>({problemId:id,titles:[{language:'ko',title:'P'+id}],level:5,tags:[],solvedUserCount:1});
 const slow=ids=>async()=>{await new Promise(r=>setTimeout(r,20));return {count:120,items:ids.map(id=>item(id))};};
 const first=await searchBoj({get:slow([1000,1001]),cachePath:path,page:1});
 assert.deepEqual(first.added,['1000','1001']);
 // Two searches started together: the second must see the first's write (serialized), so nothing is lost.
 const [a,b]=await Promise.all([searchBoj({get:slow([1001,1002]),cachePath:path,page:2}),searchBoj({get:slow([1003]),cachePath:path,page:3})]);
 assert.deepEqual(a.added,['1002']);assert.deepEqual(b.added,['1003']);
 assert.deepEqual(Object.keys(loadBojCache(path).problems).sort(),['1000','1001','1002','1003']);
});
