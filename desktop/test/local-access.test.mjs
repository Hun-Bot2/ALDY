import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createServer} from 'node:http';
import {startDesktop} from '../dev.mjs';

async function open(t){
 const root=mkdtempSync(join(tmpdir(),'aldy-access-'));
 const app=await startDesktop({appData:join(root,'app'),catalogRoot:root,engineConnection:{url:'http://127.0.0.1:1',token:'x'}});
 t.after(async()=>{await app.close();rmSync(root,{recursive:true,force:true});});
 return app;
}
test('another program on this computer cannot get the command token from the first page',async t=>{
 const app=await open(t);
 for(const path of ['/','/?key=wrong','/?token='+app.token.slice(1)]){
  const r=await fetch(app.url+path);assert.equal(r.status,403);assert.ok(!(await r.text()).includes(app.token));assert.equal(r.headers.get('set-cookie'),null);
 }
});
test('the window opens once with its key, then with its cookie',async t=>{
 const app=await open(t),first=await fetch(app.launchUrl,{redirect:'manual'});
 assert.equal(first.status,302);assert.equal(first.headers.get('location'),'/');assert.ok(!(await first.text()).includes(app.token));
 const cookie=first.headers.getSetCookie()[0];assert.match(cookie,/HttpOnly; SameSite=Strict/);
 const page=await fetch(app.url+'/',{headers:{cookie:cookie.split(';')[0]}});assert.equal(page.status,200);assert.ok((await page.text()).includes(app.token));
 assert.equal((await fetch(app.launchUrl,{redirect:'manual'})).status,403,'the key works once');
});
test('the connection check needs the token and says only whether the engine answers',async t=>{
 const app=await open(t);assert.equal((await fetch(app.url+'/desktop/api/health')).status,403);
 assert.deepEqual(await(await fetch(app.url+'/desktop/api/health',{headers:{'x-desktop-token':app.token}})).json(),{engine:'running'});
});
test('pages from the engine get a script policy, and research routes are closed in the installed app',async t=>{
 const engine=createServer((q,r)=>{r.setHeader('content-type','text/html; charset=utf-8');r.end('<p>engine</p>');});await new Promise(y=>engine.listen(0,'127.0.0.1',y));
 const root=mkdtempSync(join(tmpdir(),'aldy-access-'));
 const app=await startDesktop({appData:join(root,'app'),catalogRoot:root,engineConnection:{url:'http://127.0.0.1:'+engine.address().port,token:'x'}});
 t.after(async()=>{delete process.env.DESKTOP_PACKAGED;await app.close();engine.close();rmSync(root,{recursive:true,force:true});});
 const cookie=(await fetch(app.launchUrl,{redirect:'manual'})).headers.getSetCookie()[0].split(';')[0],get=path=>fetch(app.url+path,{headers:{cookie}});
 assert.match((await get('/workspace/')).headers.get('content-security-policy'),/script-src 'self'; .*base-uri 'none'.*frame-ancestors 'self'/);
 assert.equal((await get('/comparison/')).status,200);
 process.env.DESKTOP_PACKAGED='1';
 for(const path of ['/comparison/','/comparison/blog.html','/api/local/comparison','/library/file/a','/api/local/library'])assert.equal((await get(path)).status,503,path);
});
