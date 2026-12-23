// The engine can stop in the middle of an answer. The app's server must answer that request with an error and keep running.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startDesktop} from '../dev.mjs';

test('an engine answer that breaks off becomes an error, and the next request still works',async()=>{
  const engine=createServer((req,res)=>{
    if(req.url!=='/api/broken'){res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true}');return;}
    res.writeHead(200,{'content-type':'application/json','content-length':'100'});res.write('{"half":');setTimeout(()=>res.destroy(),30);
  });
  await new Promise(done=>engine.listen(0,'127.0.0.1',done));
  const appData=mkdtempSync(join(tmpdir(),'aldy-broken-')),connection={url:`http://127.0.0.1:${engine.address().port}`,token:'t'};
  const app=await startDesktop({appData,catalogRoot:join(appData,'none'),engineConnection:connection});
  try{
    const first=await fetch(app.launchUrl,{redirect:'manual'}),cookie=first.headers.getSetCookie()[0].split(';')[0];await first.text();
    const broken=await fetch(app.url+'/api/broken',{headers:{cookie}});
    assert.equal(broken.status,400);assert.ok((await broken.json()).error);
    const next=await fetch(app.url+'/api/next',{headers:{cookie}});assert.deepEqual(await next.json(),{ok:true});
  }finally{await app.close();await new Promise(done=>engine.close(done));rmSync(appData,{recursive:true,force:true});}
});
