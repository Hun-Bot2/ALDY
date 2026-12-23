import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ERROR_TEXT,publicError} from '../public-error.mjs';

const quiet=()=>{};
test('system, Git and parser details never reach an answer; they go to the log',()=>{
  const logged=[],log=text=>logged.push(text);
  let syntax;try{JSON.parse('{bad');}catch(error){syntax=error;}
  assert.equal(publicError(syntax,log),ERROR_TEXT.request);
  assert.equal(publicError(new Error("git rev-parse failed: fatal: cannot change to '/Users/a/b': No such file"),log),ERROR_TEXT.repository);
  assert.equal(publicError(new Error('catalog not found: /Users/a/catalogs/x.json'),log),ERROR_TEXT.other);
  assert.equal(publicError(new Error('cannot open C:\\Users\\a\\learner.sqlite3'),log),ERROR_TEXT.other);
  assert.equal(publicError(Object.assign(new Error('no such file'),{code:'ENOENT'}),log),ERROR_TEXT.other);
  assert.equal(publicError(new TypeError('x is undefined'),log),ERROR_TEXT.other);
  assert.equal(publicError(undefined,log),ERROR_TEXT.other);
  assert.equal(logged.length,7);
});
test('sentences and checks written by the app pass unchanged',()=>{
  for(const text of ['solved.ac 키를 먼저 저장하세요.','solved.ac /problems 500','invalid learner profile'])assert.equal(publicError(new Error(text),quiet),text);
});
test('the three sentences are in every language of the app',()=>{
  for(const language of ['ko','en','ja']){
    const words=JSON.parse(readFileSync(new URL(`../../desktop/ui/locales/${language}.json`,import.meta.url),'utf8'));
    for(const text of Object.values(ERROR_TEXT))assert.ok(words['ui:'+text],language+': '+text);
  }
});
