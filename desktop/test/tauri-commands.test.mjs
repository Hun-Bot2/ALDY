// Every command the shell registers must also be in the build.rs app manifest and granted by a capability;
// otherwise Tauri rejects the call at runtime (the solved.ac key save failed this way).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../src-tauri/', import.meta.url);
const main = readFileSync(new URL('src/main.rs', root), 'utf8');
const build = readFileSync(new URL('build.rs', root), 'utf8');

test('registered Tauri commands are in the app manifest and granted', () => {
    const handler = main.match(/generate_handler!\[([^\]]*)\]/);
    assert.ok(handler, 'generate_handler! list');
    const registered = handler[1].split(',').map(s => s.trim().split('::').pop()).filter(Boolean);
    const manifest = new Set([...build.matchAll(/"([a-z0-9_]+)"/g)].map(m => m[1]));
    const granted = new Set([...main.matchAll(/\.permission\("allow-([a-z0-9-]+)"\)/g)].map(m => m[1].replaceAll('-', '_')));
    for (const command of registered) {
        assert.ok(manifest.has(command), `${command} missing from build.rs AppManifest commands`);
        assert.ok(granted.has(command), `${command} missing an allow- permission in main.rs`);
    }
});
