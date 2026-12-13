import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LEARNING_BOT_PATHS,LEARNING_BOT_VIEWBOX} from '../../hosted/public/loading-bot.mjs';

const svg=readFileSync(new URL('../../branding/learning-bot.svg',import.meta.url),'utf8');
const path=id=>svg.match(new RegExp(`<path id="${id}" d="([^"]+)"`))?.[1];

test('the loading bot draws the branding artwork unchanged',()=>{
  assert.match(svg,new RegExp(`viewBox="${LEARNING_BOT_VIEWBOX}"`));
  assert.deepEqual({...LEARNING_BOT_PATHS},{body:path('body'),antenna:path('antenna'),cap:path('cap'),eyeLeft:path('eye-left'),eyeRight:path('eye-right')});
  for(const d of Object.values(LEARNING_BOT_PATHS))assert.match(d,/^M [\d.]+ [\d.]+ /);
});

test('every native startup page that shows the bot loads the copied module',()=>{
  const build=readFileSync(new URL('../src-tauri/build.rs',import.meta.url),'utf8');
  assert.match(build,/"loading-bot\.mjs"/);
  for(const page of ['index.html','onboarding.html'])
    assert.match(readFileSync(new URL(`../src-tauri/placeholder/${page}`,import.meta.url),'utf8'),/from '\/loading-bot\.mjs'/);
});

test('every module the learning frame imports is served by both local servers',()=>{
  const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
  const modules=new Set(),pending=['app.mjs'];
  while(pending.length){const file=pending.pop();if(modules.has(file))continue;modules.add(file);
    for(const [,name] of read(`hosted/public/${file}`).matchAll(/(?:^|[;\s])import\s*(?:[^'"]*?from\s*)?['"]\.\/([\w-]+\.mjs)['"]/g))pending.push(name);}
  assert.ok(modules.has('loading-bot.mjs'));
  const page=read('hosted/public/index.html');
  assert.ok(page.indexOf('src="/loading-bot.mjs?install"')>=0&&page.indexOf('src="/loading-bot.mjs?install"')<page.indexOf('src="/app.mjs"'),'the bot installs before app.mjs loads');
  const desktop=read('desktop/dev.mjs'),local=read('hosted/local.mjs');
  for(const file of modules){assert.ok(desktop.includes(`'/${file}'`),`desktop/dev.mjs serves ${file}`);assert.ok(local.includes(`'${file}'`),`hosted/local.mjs serves ${file}`);}
});
