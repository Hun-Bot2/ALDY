// Screenshots of the desktop preview for the README, taken in headless Chrome.
// node docs/assets/tools/capture.mjs <preview URL> <output folder> [steps.json]
// Steps: {"click": "visible text"} | {"wait": ms} | {"eval": "js"} | {"shot": "name"}; "after" sets the pause after a step.
import {spawn} from 'node:child_process';
import {writeFileSync, readFileSync, mkdtempSync, rmSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const [url, out, stepsFile = join(dirname(fileURLToPath(import.meta.url)), 'screens.steps.json')] = process.argv.slice(2);
if (!url || !out) { console.error('usage: node capture.mjs <preview URL> <output folder> [steps.json]'); process.exit(2); }
const steps = JSON.parse(readFileSync(stepsFile, 'utf8'));
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile = mkdtempSync(join(out, '.chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9333', '--user-data-dir=' + profile, '--hide-scrollbars',
  '--window-size=1440,900', '--force-device-scale-factor=2', 'about:blank'], {stdio: 'ignore'});
const sleep = ms => new Promise(r => setTimeout(r, ms));

let tabs = [];
for (let i = 0; i < 40 && !tabs.length; i++) {
  try { tabs = await (await fetch('http://127.0.0.1:9333/json')).json(); } catch { await sleep(250); }
}
const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => { ws.onopen = r; });
let id = 0;
const pending = new Map();
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({id: i, method, params})); });
const evaluate = async js => (await send('Runtime.evaluate', {expression: js, awaitPromise: true, returnByValue: true})).result?.result?.value;

await send('Emulation.setDeviceMetricsOverride', {width: 1440, height: 900, deviceScaleFactor: 2, mobile: false});
await send('Page.enable');
await send('Page.navigate', {url});
await sleep(4000);

// Clicks the visible element whose whole text is `text`, preferring real controls.
const clickJs = text => `(() => {
  const els = [...document.querySelectorAll('button,a,[role=tab],[role=button],summary,label,li,span,div')]
    .filter(e => e.offsetParent !== null && e.textContent.trim() === ${JSON.stringify(text)});
  const e = els.find(e => ['BUTTON', 'A', 'SUMMARY', 'LABEL'].includes(e.tagName)) || els[els.length - 1];
  if (!e) return false; e.click(); return true;
})()`;

for (const s of steps) {
  if (s.wait) await sleep(s.wait);
  if (s.click) { console.log('click', s.click, await evaluate(clickJs(s.click))); await sleep(s.after ?? 1500); }
  if (s.eval) { console.log('eval', JSON.stringify(await evaluate(s.eval)).slice(0, 400)); await sleep(s.after ?? 500); }
  if (s.shot) {
    const r = await send('Page.captureScreenshot', {format: 'png'});
    writeFileSync(join(out, s.shot + '.png'), Buffer.from(r.result.data, 'base64'));
    console.log('shot', s.shot);
  }
}
ws.close();
chrome.kill();
rmSync(profile, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}); // Chrome is still closing its files
