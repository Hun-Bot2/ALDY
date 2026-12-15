// docs/product.md R28: the app links the privacy policy and the terms from the first-run screen and from settings, and
// opens the homepage version in the language the app is shown in.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('privacy policy and terms are linked from the first-run screen and settings',async()=>{
 const html=await readFile(new URL('../ui/index.html',import.meta.url),'utf8');
 const tools=await readFile(new URL('../ui/tools.mjs',import.meta.url),'utf8');
 const start=html.slice(html.indexOf('id="workspace-start"'),html.indexOf('id="problem-pane"'));
 for(const id of ['start-open-privacy','start-open-terms'])assert.ok(start.includes(`id="${id}"`),`first-run screen: ${id}`);
 const settings=html.slice(html.indexOf('id="settings-legal"'));
 for(const id of ['open-privacy','open-terms'])assert.ok(settings.includes(`id="${id}"`),`settings: ${id}`);
 assert.match(tools,/'settings-updates':\[[^\]]*'settings-legal'/,'the section belongs to a settings tab');
 for(const id of ['open-privacy','start-open-privacy','open-terms','start-open-terms'])assert.ok(tools.includes(`'${id}'`),`handler: ${id}`);
 assert.ok(tools.includes("https://aldy.hun-bot.dev/${{ en: 'en/', ja: 'ja/' }[getLocale()] ?? ''}${page}/"),'homepage URL per language');
});
