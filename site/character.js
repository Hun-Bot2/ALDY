// Homepage character preview: wires the buttons to the shared rig (character-core.js) and the robot head.
import { createCharacter } from './character-core.js';
const ROOT = new URL('./media/character/', import.meta.url);

async function startCharacter(root) {
  const canvas = root.querySelector('canvas'), bubble = root.querySelector('.bubble');
  const ch = await createCharacter(canvas);
  const press = (sel, b) => root.querySelectorAll(sel).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  root.querySelectorAll('[data-face]').forEach(b => b.addEventListener('click', () => { press('[data-face]', b); ch.setFace(b.dataset.face); }));
  root.querySelectorAll('[data-hair]').forEach(b => b.addEventListener('click', () => { press('[data-hair]', b); ch.setHair(b.dataset.hair); }));
  // outfits load when first picked; the salute button shows while she wears the lab coat
  const salute = root.querySelector('[data-salute]');
  root.querySelectorAll('[data-outfit]').forEach(b => b.addEventListener('click', async () => {
    press('[data-outfit]', b); await ch.setOutfit(b.dataset.outfit);
    if (salute) salute.hidden = ch.outfit !== 'labcoat';
  }));
  salute?.addEventListener('click', () => ch.salute());
  // clicking her: a line in a speech bubble, in turn
  const lines = JSON.parse(root.dataset.lines || '[]'); let n = 0, hide = 0;
  ch.onPoke(() => {
    if (!bubble || !lines.length) return;
    bubble.textContent = lines[n++ % lines.length]; bubble.hidden = false;
    clearTimeout(hide); hide = setTimeout(() => { bubble.hidden = true; }, 3200);
  });
  root.dataset.ready = 'true';
}

// ---------- robot head (frame and LED colours) ----------
async function startRobot(root) {
  const { headSVG } = await import(new URL('robot.js', ROOT).href);
  const box = root.querySelector('.robot-head'), state = { frame: 'white', led: 'ice', face: 'normal' };
  const paint = () => { box.innerHTML = headSVG({ ...state, id: 'site' }); };
  root.querySelectorAll('[data-frame],[data-led],[data-robot-face]').forEach(b => b.addEventListener('click', () => {
    const key = b.dataset.frame ? 'frame' : b.dataset.led ? 'led' : 'face';
    state[key] = b.dataset.frame || b.dataset.led || b.dataset.robotFace;
    root.querySelectorAll(`[data-${key === 'face' ? 'robot-face' : key}]`).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    paint();
  }));
  paint();
}

const char = document.querySelector('[data-character]');
if (char) startCharacter(char).catch(err => { char.dataset.ready = 'error'; console.error(err); });
const robot = document.querySelector('[data-robot]');
if (robot) startRobot(robot).catch(err => console.error(err));
