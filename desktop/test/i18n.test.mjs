import test from 'node:test';
import assert from 'node:assert/strict';
import {messages,normalizeLocale,translate} from '../ui/i18n.mjs';
test('all supported languages cover the same nonempty translation keys',()=>{
 for(const locale of ['ko','en','ja']){
  assert.deepEqual(Object.keys(messages[locale]).sort(),Object.keys(messages.ko).sort());
  for(const value of Object.values(messages[locale]))assert.ok(value.trim());
 }
 assert.equal(translate('en','today'),'Open Today Markdown');
 assert.equal(translate('ja','login'),'ログイン');
});
test('unsupported locales fall back to Korean and unknown keys remain inspectable',()=>{
 assert.equal(normalizeLocale('fr'),'ko');
 assert.equal(translate('fr','today'),messages.ko.today);
 assert.equal(translate('en','missing.key'),'missing.key');
});

test('shared UI translations change with locale without altering unknown content',async()=>{
 const {setLocale,uiText,getLocale}=await import('../../hosted/public/locale.mjs');
 try{
  setLocale('en');assert.equal(uiText('대시보드'),'Dashboard');assert.equal(getLocale(),'en');
  setLocale('ja');assert.equal(uiText('대시보드'),'ダッシュボード');
  assert.equal(uiText('내 개인 메모: 원문 보존'),'내 개인 메모: 원문 보존');
  setLocale('ko');assert.equal(uiText('대시보드'),'대시보드');
 }finally{setLocale('ko');}
});

test('generated locale catalog matches the JSON sources and leaves platform titles untouched',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {default:catalog}=await import('../../hosted/public/locale-catalog.mjs');
 for(const locale of ['ko','en','ja'])assert.deepEqual(catalog[locale],JSON.parse(await readFile(new URL(`../ui/locales/${locale}.json`,import.meta.url),'utf8')),`${locale}: run node desktop/build-locales.mjs`);
 const {setLocale,uiText}=await import('../../hosted/public/locale.mjs');
 try{
  setLocale('en');
  for(const title of ['Two Sum','Theatre Square','高橋くんと青木くん','3 Steps'])assert.equal(uiText(title),title);
 }finally{setLocale('ko');}
});

test('formatted UI keeps inserted Korean user content verbatim and Korean remains the original',async()=>{
 const {setLocale,uiFormat,uiText}=await import('../../hosted/public/locale.mjs');
 const title='내 풀이: 누적합과 이분 탐색';
 try{
  for(const locale of ['en','ja']){
   setLocale(locale);
   const source='기록 {value1}/{value2}';
   const formatted=uiFormat(source,{value1:title,value2:3});
   assert.ok(formatted.includes(title));assert.ok(formatted.includes('3'));
   assert.ok(!formatted.includes('{value'));
   assert.ok(uiText('원본: 한국어 · 번역: GPT-6.1.Sol').includes('GPT-6.1.Sol'));
  }
  setLocale('ko');assert.equal(uiFormat('기록 {value1}/{value2}',{value1:2,value2:3}),'기록 2/3');
 }finally{setLocale('ko');}
});

test('one place puts values into a translated text: fill in locale.mjs',async()=>{
 const {readdir,readFile}=await import('node:fs/promises'),root=new URL('../../',import.meta.url),own=[];
 // locale.mjs is that place; recommendation-copy.mjs fills its own Korean sentences, which are never translated. The rest is built.
 const skip=/(locale|recommendation-copy|recommendation|recommendation-graph|explorer-view|locale-catalog)\.mjs$/;
 for(const dir of ['desktop/ui','desktop/ui/recommendation','desktop/ui/explorer','hosted/public'])for(const name of await readdir(new URL(dir,root))){
  if(!/\.(ts|mjs)$/.test(name)||skip.test(name)&&dir==='hosted/public')continue;
  const lines=(await readFile(new URL(`${dir}/${name}`,root),'utf8')).split('\n');
  lines.forEach((line,i)=>{if(/\.(replace|replaceAll|split)\((['"`]\{|\/\\?\{)/.test(line))own.push(`${dir}/${name}:${i+1}`);});
 }
 assert.deepEqual(own,[],'use fill or uiFormat, or the text shows {value1|day|days}');
});

test('translations preserve every source placeholder including repeated placeholders',()=>{
 const placeholders=value=>value.match(/\{[A-Za-z][A-Za-z0-9_]*\}/g)?.sort()??[];
 for(const locale of ['en','ja'])for(const [key,value]of Object.entries(messages.ko))assert.deepEqual(placeholders(messages[locale][key]),placeholders(value),locale+':'+key);
});

test('English counts: one is singular, everything else plural, and no text with a count forgets it',async()=>{
 const {setLocale,uiFormat,uiText}=await import('../../hosted/public/locale.mjs');
 try{
  setLocale('en');
  assert.deepEqual([1,'1',0,2,'1,000'].map(n=>uiFormat('{value1}일',{value1:n})),['1 day','1 day','0 days','2 days','1,000 days']);
  assert.equal(uiText('1개'),'1 item');assert.equal(uiText('3개'),'3 items');
  assert.equal(uiFormat('이 개념 추천 후보 {value1}개',{value1:1}),'1 candidate in this concept');
  assert.equal(uiFormat('전송 대기 기록 {value1}개가 있어요. 다시 시도하면 같은 기록 ID를 사용해요.',{value1:1}).split('.')[0],'1 record is waiting to send');
 }finally{setLocale('ko');}
 // A value followed by a plain plural: "1 days". The words after "of", "at" and the like do not belong to the count.
 const nouns='day|time|item|problem|record|concept|candidate|review|minute|month|year|ticket|attempt|entrie|submission|row|file|solve|point';
 const plain=new RegExp(String.raw`\{[A-Za-z]\w*\}(?: (?!of\b|per\b|at\b|to\b|for\b|with\b|without\b)[A-Za-z][\w·'-]*){0,2} (?:${nouns})s\b`);
 assert.ok(plain.test('{value1} new days')&&!plain.test('{value1} {value1|day|days}'));
 for(const [key,text]of Object.entries(messages.en))assert.ok(!plain.test(text),key+' → '+text);
 for(const locale of ['ko','ja'])for(const text of Object.values(messages[locale]))assert.ok(!/\{\w+\|/.test(text),locale+': '+text);
});
