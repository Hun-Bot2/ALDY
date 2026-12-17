// The window deletes a placement test with a DELETE that has no body; the desktop server must pass it to the engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startDesktop} from '../dev.mjs';

test('a DELETE without a body reaches the engine; malformed JSON is still rejected',async()=>{
  const appData=mkdtempSync(join(tmpdir(),'aldy-proxy-')),app=await startDesktop({appData,catalogRoot:join(appData,'none')});
  try{
    const first=await fetch(app.launchUrl,{redirect:'manual'}),cookie=first.headers.getSetCookie()[0].split(';')[0];await first.text();
    const headers={cookie,origin:app.url,'content-type':'application/json'};
    const removed=await fetch(app.url+'/api/start-point/placement',{method:'DELETE',headers});
    assert.equal(removed.status,200);assert.equal((await removed.json()).placement,null);
    const broken=await fetch(app.url+'/api/start-point/placement/answer',{method:'POST',headers,body:'{'});
    assert.equal(broken.status,400);
  }finally{await app.close();rmSync(appData,{recursive:true,force:true});}
});
