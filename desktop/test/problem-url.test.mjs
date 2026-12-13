import test from 'node:test';
import assert from 'node:assert/strict';
import {problemFromUrl} from '../ui/layout-state.mjs';
test('LeetCode submission links normalize to the daily problem identity',()=>{
 assert.deepEqual(problemFromUrl(' https://leetcode.com/problems/two-sum/submissions/123/?source=study#code '),{platform:'leetcode',id:'two-sum',title:'two-sum',url:'https://leetcode.com/problems/two-sum/'});
});
test('Codeforces and AtCoder native problem identifiers are preserved',()=>{
 for(const url of ['https://codeforces.com/problemset/problem/4/A','https://codeforces.com/contest/4/problem/A'])assert.equal(problemFromUrl(url).id,'4A');
 assert.equal(problemFromUrl('https://codeforces.com/gym/100001/problem/A').id,'100001A');
 assert.equal(problemFromUrl('https://atcoder.jp/contests/abc100/tasks/abc100_a?lang=en').id,'abc100_a');
});
test('only supported HTTPS problem pages may create daily entries',()=>{
 for(const url of ['garbage','http://leetcode.com/problems/two-sum/','https://leetcode.com.evil.test/problems/two-sum/','https://name:password@leetcode.com/problems/two-sum/','https://leetcode.com:8443/problems/two-sum/','https://atcoder.jp/contests/abc100','https://codeforces.com/profile/tourist'])assert.throws(()=>problemFromUrl(url),url);
});
