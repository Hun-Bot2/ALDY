import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {deleteStudyFile,restoreStudyFile} from '../backend/study-files.mjs';
import {loadDraft,saveDraft} from '../backend/drafts.mjs';
test('confirmed Markdown deletion preserves original bytes and unsaved draft for exclusive restoration',()=>{
 const temp=mkdtempSync(join(tmpdir(),'aldy-delete-')),repo=join(temp,'repo'),app=join(temp,'app');mkdirSync(join(repo,'atcoder'),{recursive:true});
 const file='atcoder/one.md',content='# 나의 풀이\r\n';writeFileSync(join(repo,file),content);saveDraft(app,repo,file,'unsaved note');
 assert.throws(()=>deleteStudyFile(app,repo,file),/confirmation/);assert.equal(readFileSync(join(repo,file),'utf8'),content);
 const result=deleteStudyFile(app,repo,file,{confirmed:true});assert.equal(existsSync(join(repo,file)),false);assert.equal(loadDraft(app,repo,file),null);
 restoreStudyFile(app,repo,result.recovery_id);assert.equal(readFileSync(join(repo,file),'utf8'),content);assert.equal(loadDraft(app,repo,file).content,'unsaved note');
 assert.throws(()=>restoreStudyFile(app,repo,result.recovery_id),/EEXIST/);
});
test('deletion cannot escape platform Markdown scope or follow symlinks; recovery binds repository',()=>{
 const temp=mkdtempSync(join(tmpdir(),'aldy-delete-scope-')),repo=join(temp,'repo'),other=join(temp,'other'),app=join(temp,'app');mkdirSync(join(repo,'leetcode'),{recursive:true});mkdirSync(other);writeFileSync(join(other,'outside.md'),'private');symlinkSync(join(other,'outside.md'),join(repo,'leetcode','link.md'));
 for(const path of ['../other/outside.md','README.md','.git/config','leetcode/../x.md','leetcode/link.md','leetcode/code.py'])assert.throws(()=>deleteStudyFile(app,repo,path,{confirmed:true}));
 assert.equal(readFileSync(join(other,'outside.md'),'utf8'),'private');writeFileSync(join(repo,'leetcode','good.md'),'# Good');const result=deleteStudyFile(app,repo,'leetcode/good.md',{confirmed:true});assert.throws(()=>restoreStudyFile(app,other,result.recovery_id),/another repository/);assert.throws(()=>restoreStudyFile(app,repo,'../escape'),/invalid/);
});
