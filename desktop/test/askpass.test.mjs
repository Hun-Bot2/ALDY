import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createAskpassBroker,promptKind} from '../runtime/askpass.mjs';
const helper=fileURLToPath(new URL('../runtime/askpass-helper.mjs',import.meta.url));
async function ask(prompt,environment){return new Promise((resolve,reject)=>{let output='';const child=spawn(process.execPath,[helper,prompt],{env:{...process.env,...environment},stdio:['ignore','pipe','ignore']});child.stdout.on('data',chunk=>output+=chunk);child.once('error',reject);child.once('exit',code=>resolve({code,output}));});}
test('credential pipe authenticates the session, restricts HTTPS GitHub prompts and erases launcher',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'askpass 한 # % '));t.after(()=>rm(directory,{recursive:true,force:true}));let token='authored-private-token',reads=0;
 const broker=await createAskpassBroker({store:{get:async()=>{reads++;return token;}},node:process.execPath,helper,directory});t.after(()=>broker.close());
 assert.equal(promptKind("Password for 'https://github.com.evil.invalid': "),null);assert.equal(promptKind("Password for 'http://github.com': "),null);
 assert.deepEqual(await ask("Username for 'https://github.com': ",broker.environment),{code:0,output:'x-access-token\n'});assert.equal(reads,0,'username prompt must not read the OS credential store');
 assert.deepEqual(await ask("Password for 'https://x-access-token@github.com': ",broker.environment),{code:0,output:token+'\n'});assert.equal(reads,1);
 assert.equal((await ask("Password for 'https://evil.invalid': ",broker.environment)).code,1);
 assert.equal((await ask("Password for 'https://github.com': ",{...broker.environment,ALGORITHM_ASKPASS_SECRET:'wrong'})).code,1);
 const script=await readFile(broker.environment.GIT_ASKPASS,'utf8');assert.ok(!script.includes(token));assert.ok(!script.includes(broker.environment.ALGORITHM_ASKPASS_SECRET));
 token=null;assert.equal((await ask("Password for 'https://github.com': ",broker.environment)).code,1);
});

// A stand-in for git: it asks for the credential as Git does, and says which way it was run.
const FAKE_GIT=`#!/bin/sh
case "$*" in *credential.helper=*) way=app;; *) way=computer;; esac
[ "$way" = computer ] && { [ -z "$GIT_ASKPASS" ] && echo "computer" && exit 0; echo leaked; exit 0; }
P=$("$GIT_ASKPASS" "Password for 'https://x-access-token@github.com': ") || { echo "fatal: could not read Password" >&2; exit 128; }
[ "$P" = other ] && { echo "remote: Repository not found." >&2; exit 128; }
echo "app \${#P}"
`;
test('clone, fetch and push get the app token while the app keeps running, or fall back to the computer',{skip:process.platform==='win32'},async t=>{
 const {remoteGit}=await import('../backend/repositories.mjs');
 const root=await mkdtemp(join(tmpdir(),'remote-git-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await writeFile(join(root,'git'),FAKE_GIT,{mode:0o755});let token='t'.repeat(40);
 const broker=await createAskpassBroker({store:{get:async()=>token},node:process.execPath,helper,directory:join(root,'session')});
 t.after(()=>broker.close());
 const env={...process.env,...broker.environment,PATH:root+':'+process.env.PATH},path=process.env.PATH;
 process.env.PATH=env.PATH;t.after(()=>{process.env.PATH=path;});
 assert.equal(await remoteGit(['push'],{env}),'app 40');
 token=null;assert.equal(await remoteGit(['push'],{env}),'computer');
 token='other';assert.equal(await remoteGit(['push'],{env}),'computer');
});
