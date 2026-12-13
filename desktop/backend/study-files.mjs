/** Recoverable, local-only Markdown removal; never touches Git history or learner evidence. */
import {readFileSync,writeFileSync,mkdirSync,lstatSync,unlinkSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {safePath} from './paths.mjs';
import {loadDraft,saveDraft,removeDraft} from './drafts.mjs';
export function studyFilePath(repo,path,{allowMissing=false}={}){
 if(typeof path!=='string'||!/^(atcoder|codeforces|leetcode|baekjoon)\/[^\0]+\.md$/i.test(path))throw Error('select a platform Markdown file');
 return safePath(repo,path,{allowMissing});
}
export function deleteStudyFile(appData,repo,path,{confirmed=false}={}){
 if(confirmed!==true)throw Error('file deletion requires confirmation');
 const target=studyFilePath(repo,path),info=lstatSync(target);if(!info.isFile())throw Error('not a regular study file');
 const id=randomUUID(),root=realpathSync(repo),record={id,repo:root,path,content:readFileSync(target).toString('base64'),draft:loadDraft(appData,repo,path)??loadDraft(appData,root,path),deleted_at:new Date().toISOString()};
 const directory=join(appData,'deleted-study-files');mkdirSync(directory,{recursive:true,mode:0o700});
 writeFileSync(join(directory,id+'.json'),JSON.stringify(record),{flag:'wx',mode:0o600});
 unlinkSync(target);removeDraft(appData,repo,path);if(root!==repo)removeDraft(appData,root,path);
 return {deleted:true,path,recovery_id:id};
}
export function restoreStudyFile(appData,repo,id){
 if(typeof id!=='string'||! /^[0-9a-f-]{36}$/.test(id))throw Error('invalid recovery id');
 const record=JSON.parse(readFileSync(join(appData,'deleted-study-files',id+'.json'),'utf8'));
 if(record.repo!==realpathSync(repo)||record.id!==id)throw Error('recovery belongs to another repository');
 const target=studyFilePath(repo,record.path,{allowMissing:true});mkdirSync(join(target,'..'),{recursive:true});
 // Exclusive creation preserves a replacement file, including a dangling symlink.
 writeFileSync(target,Buffer.from(record.content,'base64'),{flag:'wx',mode:0o600});
 if(record.draft)saveDraft(appData,repo,record.path,record.draft.content);
 return {restored:true,path:record.path};
}
