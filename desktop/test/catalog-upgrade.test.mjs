// A learner who once selected a research catalog (catalog-vN) must get the catalog that ships with the installed app.
// The app has no visible picker, so before this rule the old choice stayed forever.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {startDesktop} from '../dev.mjs';

const ROOT=fileURLToPath(new URL('../..',import.meta.url));
const PYTHON=process.env.PYTHON||(process.platform==='win32'?'python':'python3');
const BUILD=`import sys
root,work,out,version=sys.argv[1:]
sys.path.insert(0,root)
from pathlib import Path
from pipeline.catalog.build import build
data=Path(root)/'pipeline/data'
inputs={'catalog':Path(work)/'catalog.jsonl','aliases':data/'problem_identity_aliases.v1.json','concepts':data/'mastery/concepts.v1.json'}
build(Path(out)/version,version,inputs,concept_map=Path(work)/'cmap.json',built_at='2026-10-17T00:00:00+00:00')`;

function writeCatalog(work,out,version){
  const row={problem_key:'leetcode:p1',platform:'leetcode',title:'P1',url:'https://leetcode.com/problems/p1/',native_difficulty:'Easy',
    tags:['Hash Table'],contest:null,eligibility:'eligible',exclusion_reasons:[]};
  writeFileSync(join(work,'catalog.jsonl'),JSON.stringify(row)+'\n');
  writeFileSync(join(work,'cmap.json'),JSON.stringify({schema:'mastery-concept-map.v1',entries:[
    {platform:'leetcode',native_tag:'Hash Table',judgment_ref:'t1',concepts:[{concept_id:'arrays-hashing',evidence_status:'ai_reviewed'}]}]}));
  const result=spawnSync(PYTHON,['-I','-c',BUILD,ROOT,work,out,version],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
}
async function activeCatalog(appData,catalogRoot){
  const app=await startDesktop({appData,catalogRoot});
  try{
    const first=await fetch(app.launchUrl,{redirect:'manual'}),cookie=first.headers.getSetCookie()[0].split(';')[0];await first.text();
    return (await (await fetch(app.url+'/api/local/catalog-info',{headers:{cookie}})).json()).version;
  }finally{await app.close();}
}

test('the installed app moves from a research catalog to the bundled one; a development run keeps the choice',async t=>{
  const work=mkdtempSync(join(tmpdir(),'aldy-catalog-')),packaged=process.env.DESKTOP_PACKAGED;
  t.after(()=>{
    if(packaged===undefined)delete process.env.DESKTOP_PACKAGED;else process.env.DESKTOP_PACKAGED=packaged;
    rmSync(work,{recursive:true,force:true});
  });
  const appData=join(work,'app'),installed=join(appData,'catalogs'),bundle=join(work,'bundle');
  writeCatalog(work,installed,'catalog-v1');
  delete process.env.DESKTOP_PACKAGED;
  assert.equal(await activeCatalog(appData,installed),'catalog-v1');
  writeCatalog(work,bundle,'aldy-lc-v1');writeCatalog(work,installed,'aldy-lc-v1');
  assert.equal(await activeCatalog(appData,installed),'catalog-v1');
  process.env.DESKTOP_PACKAGED='1';
  assert.equal(await activeCatalog(appData,bundle),'aldy-lc-v1');
  assert.equal(await activeCatalog(appData,bundle),'aldy-lc-v1');
});
