import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,readdirSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';import {createHash} from 'node:crypto';import {installDatasets,availableCatalogs} from '../backend/datasets.mjs';
test('dataset installation copies allowlisted pair, verifies hashes and refuses replacement',()=>{const root=mkdtempSync(join(tmpdir(),'datasets 한 # % ')),source=join(root,'source'),target=join(root,'app');mkdirSync(join(source,'catalog-v1'),{recursive:true});const bytes='authored dataset',sha=createHash('sha256').update(bytes).digest('hex');writeFileSync(join(source,'catalog-v1/catalog-v1.sqlite3'),bytes);writeFileSync(join(source,'catalog-v1/receipt.json'),JSON.stringify({version:'catalog-v1',output_sha256:sha}));writeFileSync(join(source,'catalog-v1/learner-secret'),'must not copy');try{assert.deepEqual(installDatasets(source,target),['catalog-v1']);assert.deepEqual(availableCatalogs(target),['catalog-v1']);assert.equal(readFileSync(join(target,'catalog-v1/catalog-v1.sqlite3'),'utf8'),bytes);assert.deepEqual(installDatasets(source,target),['catalog-v1']);writeFileSync(join(target,'catalog-v1/catalog-v1.sqlite3'),'changed');assert.throws(()=>installDatasets(source,target),/refusing overwrite/);}finally{rmSync(root,{recursive:true,force:true});}});
test('an update removes bundle-managed datasets it no longer ships and keeps hand-placed ones',()=>{
 const root=mkdtempSync(join(tmpdir(),'datasets-prune-')),source=join(root,'source'),target=join(root,'app');
 const put=(dir,version)=>{const bytes='data '+version,sha=createHash('sha256').update(bytes).digest('hex');mkdirSync(join(dir,version),{recursive:true});
  writeFileSync(join(dir,version,version+'.sqlite3'),bytes);writeFileSync(join(dir,version,'receipt.json'),JSON.stringify({version,output_sha256:sha}));};
 try{
  put(source,'aldy-cf-v1');put(source,'aldy-company-lc-v1');installDatasets(source,target);put(target,'catalog-v4');
  rmSync(join(source,'aldy-cf-v1'),{recursive:true});put(source,'aldy-cf-v2');
  assert.deepEqual(installDatasets(source,target),['aldy-cf-v2','aldy-company-lc-v1']);
  assert.deepEqual(readdirSync(target).filter(n=>!n.startsWith('.')).sort(),['aldy-cf-v2','aldy-company-lc-v1','catalog-v4']);
 }finally{rmSync(root,{recursive:true,force:true});}
});
