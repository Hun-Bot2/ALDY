import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';import {createHash} from 'node:crypto';import {verifyStage} from '../package-stage.mjs';
test('bundle verification detects tampering, extra files, missing files and manifest escapes',()=>{const root=mkdtempSync(join(tmpdir(),'bundle-audit-')),file=join(root,'fixture.mjs'),manifest=join(root,'bundle-manifest.json');const row={path:'fixture.mjs',sha256:createHash('sha256').update('authored').digest('hex')};const save=files=>writeFileSync(manifest,JSON.stringify({files}));try{writeFileSync(file,'authored');save([row]);assert.equal(verifyStage(root).verified,true);writeFileSync(file,'changed');assert.throws(()=>verifyStage(root),/hash mismatch/);writeFileSync(file,'authored');writeFileSync(join(root,'extra'),'not allowed');assert.throws(()=>verifyStage(root),/unlisted/);rmSync(join(root,'extra'));save([{...row,path:'../outside'}]);assert.throws(()=>verifyStage(root),/invalid manifest path/);save([row,{path:'missing',sha256:'x'}]);assert.throws(()=>verifyStage(root),/missing bundle/);}finally{rmSync(root,{recursive:true,force:true});}});

import {mkdirSync} from 'node:fs';
import {selectDistributionDatasets} from '../package-stage.mjs';
test('public package selection excludes unapproved artifacts without blocking approved independent data',()=>{
 const root=mkdtempSync(join(tmpdir(),'dataset-rights-'));
 try{
  const dirs=['unknown','approved','denied'].map(n=>join(root,n));for(const d of dirs)mkdirSync(d);
  writeFileSync(join(dirs[0],'receipt.json'),JSON.stringify({version:'catalog-v4'}));
  writeFileSync(join(dirs[1],'receipt.json'),JSON.stringify({version:'catalog-v5',distribution:{desktop:'approved'}}));
  writeFileSync(join(dirs[2],'receipt.json'),JSON.stringify({version:'company-v2',distribution:{desktop:'not_use'}}));
  const r=selectDistributionDatasets(dirs);assert.deepEqual(r.approved.map(r=>r.version),['catalog-v5']);assert.deepEqual(r.excluded.map(r=>r.version),['catalog-v4','company-v2']);
  // Missing DBs for excluded artifacts are never read/copied. Local originals remain untouched.
  assert.equal(r.approved[0].directory,dirs[1]);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('every relative import of a staged module is itself staged',async()=>{
  const {readFileSync,existsSync,readdirSync}=await import('node:fs'),{dirname,resolve,relative,join}=await import('node:path'),{fileURLToPath}=await import('node:url');
  const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),src=readFileSync(join(root,'desktop/package-stage.mjs'),'utf8');
  const list=name=>JSON.parse(src.match(new RegExp('const '+name+'=(\\[[^\\]]*\\])'))[1].replaceAll("'",'"'));
  const FILES=list('FILES'),DIRS=list('DIRECTORIES'),rel=p=>relative(root,p).split('\\').join('/');
  const staged=f=>FILES.includes(f)||DIRS.some(d=>f.startsWith(d+'/'));
  const walk=d=>readdirSync(join(root,d),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(d+'/'+e.name):[d+'/'+e.name]);
  const todo=[...FILES.filter(f=>f.endsWith('.mjs')),...DIRS.flatMap(walk).filter(f=>f.endsWith('.mjs'))],seen=new Set(),missing=[];
  while(todo.length){const f=todo.pop();if(seen.has(f))continue;seen.add(f);
    for(const m of readFileSync(join(root,f),'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)){
      const t=rel(resolve(join(root,dirname(f)),m[1]));if(!existsSync(join(root,t)))continue;if(staged(t))todo.push(t);else missing.push(t+' <- '+f);}}
  assert.deepEqual(missing,[]);
});
