/** Copy only reviewed database+receipt pairs, never an entire private directory. */
import {existsSync,readdirSync,readFileSync,mkdirSync,copyFileSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {CATALOG_NAME,DATASET_NAME,newestFirst} from '../../hosted/mastery/catalog-names.mjs';
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
export function availableCatalogs(root){return existsSync(root)?readdirSync(root).filter(n=>CATALOG_NAME.test(n)).sort(newestFirst):[];}
export function installDatasets(source,target){
 mkdirSync(target,{recursive:true,mode:0o700});
 const installed=[];
 for(const version of readdirSync(source).filter(n=>DATASET_NAME.test(n)).sort()){
  const directory=join(source,version),receipt=JSON.parse(readFileSync(join(directory,'receipt.json'),'utf8')),name=version+'.sqlite3',file=join(directory,name);
  if(receipt.version!==version||hash(file)!==receipt.output_sha256)throw Error('dataset receipt mismatch');
  const destination=join(target,version);
  if(existsSync(destination)){if(hash(join(destination,name))!==receipt.output_sha256)throw Error('installed dataset differs; refusing overwrite');installed.push(version);continue;}
  const temp=join(target,'.dataset-'+randomUUID());mkdirSync(temp,{mode:0o700});
  try{copyFileSync(file,join(temp,name));copyFileSync(join(directory,'receipt.json'),join(temp,'receipt.json'));if(hash(join(temp,name))!==receipt.output_sha256)throw Error('dataset changed during copy');renameSync(temp,destination);}catch(e){rmSync(temp,{recursive:true,force:true});throw e;}installed.push(version);
 }
 // Bundle-managed (aldy-*) copies the bundle no longer ships are removed, so an update does not keep the
 // old catalog next to the new one. Datasets placed by hand (catalog-vN, company-vN) stay.
 const managed=n=>DATASET_NAME.test(n)&&n.startsWith('aldy-');
 if(installed.some(managed))for(const old of readdirSync(target).filter(n=>managed(n)&&!installed.includes(n)))rmSync(join(target,old),{recursive:true,force:true});
 return installed;
}
