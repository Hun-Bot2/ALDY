import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('settings refresh the learning view in place: a reload loses the page, the month and the scroll position',async()=>{
  for(const file of ['tools.mjs','start-point.mjs','contribution.mjs']){
    assert.doesNotMatch(await readFile(new URL('../ui/'+file,import.meta.url),'utf8'),/contentWindow\??\.location\.reload/,file);
  }
  assert.match(await readFile(new URL('../../hosted/public/app.mjs',import.meta.url),'utf8'),/algorithm-data-changed/);
});
