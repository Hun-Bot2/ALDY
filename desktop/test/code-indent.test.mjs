import test from 'node:test';
import assert from 'node:assert/strict';
import {codeLanguage,nextIndent,UNIT} from '../ui/code-indent.mjs';

test('the language comes from the fence the line sits in, or the file; prose has none',()=>{
  const lines=['# 2026-12-18','```python','def f():','```','text','```cpp','int main(){','```js','x'];
  assert.equal(codeLanguage(lines,2,'baekjoon/26-12-18.md'),'python');
  assert.equal(codeLanguage(lines,4,'baekjoon/26-12-18.md'),null,'after the fence closes');
  assert.equal(codeLanguage(lines,6,'a.md'),'cpp');assert.equal(codeLanguage(lines,0,'a.md'),null);
  assert.equal(codeLanguage(['```','x'],1,'a.md'),'text','a fence without a language gets no help');
  assert.equal(codeLanguage(['x'],0,'sol.py'),'python');assert.equal(codeLanguage(['x'],0,'main.cpp'),'cpp');assert.equal(codeLanguage(['x'],0,'a.js'),'js');
  assert.equal(codeLanguage(['```java','x'],1,'a.md'),'java');assert.equal(codeLanguage(['x'],0,'Main.java'),'java');
});
test('the next line keeps the indentation, one level more after an opener',()=>{
  assert.equal(nextIndent('    x = 1','python'),'    ');
  assert.equal(nextIndent('for i in range(n):','python'),UNIT);
  assert.equal(nextIndent('    if a:  # comment','python'),'        ');
  assert.equal(nextIndent('print("a:")','python'),'','a colon inside a call is not a block');
  assert.equal(nextIndent('int main() {','cpp'),UNIT);assert.equal(nextIndent('    foo(a, // note','cpp'),'    ');assert.equal(nextIndent('    foo( // note','cpp'),'        ');
  assert.equal(nextIndent('public class Main {','java'),UNIT);assert.equal(nextIndent('        System.out.println(x);','java'),'        ');
  assert.equal(nextIndent('  return 0;','cpp'),'  ');assert.equal(nextIndent('const f = () => {','js'),UNIT);
});
