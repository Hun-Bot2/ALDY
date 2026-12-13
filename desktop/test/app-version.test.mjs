import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('footer/updater version matches the Tauri bundle and Cargo versions',()=>{
 const shown=read('../dev.mjs').match(/export const APP_VERSION='([^']+)'/)?.[1];
 assert.ok(shown,'APP_VERSION is exported');
 assert.equal(shown,JSON.parse(read('../src-tauri/tauri.conf.json')).version);
 assert.equal(shown,read('../src-tauri/Cargo.toml').match(/^version\s*=\s*"([^"]+)"/m)[1]);
});
