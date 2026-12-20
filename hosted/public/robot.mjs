// The ALDY robot head as plain SVG: headSVG({ face, frame, led }) returns an SVG string. Frame and LED colours are what
// a learner unlocks. Same file as the homepage's site/media/character/robot.js (public repo); keep the two in step.
export const INK = '#2e333a';
export const TIERS = {
  unrated: '#aeb4bd', bronze: '#ad5600', silver: '#5f7c99', gold: '#ec9a00',
  platinum: '#27e2a4', diamond: '#00b4fc', ruby: '#ff0062',
};
export const FACES = ['normal', 'happy', 'heart', 'moved', 'sad', 'think', 'surprised', 'charging', 'wink', 'determined'];
export const BODIES = { now: { tw: 150, leg: 34 }, slim: { tw: 124, leg: 46 }, slimmer: { tw: 108, leg: 56 } };

let LED = '#d4fbff', LED_GLOW = '#7fe9ff';
const BLUSH = '#ff8f9f';
const line = (w = 6) => `stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

// ---------- screen faces (centre of screen = 200,219) ----------
const pill = (cx, cy, h = 72) => `<rect x="${cx - 17}" y="${cy - h / 2}" width="34" height="${h}" rx="17" fill="${LED}"/>`;
const arc = (cx, cy, up = true) => `<path d="M${cx - 26} ${cy + (up ? 10 : -10)}Q${cx} ${cy + (up ? -26 : 26)} ${cx + 26} ${cy + (up ? 10 : -10)}"`
  + ` fill="none" stroke="${LED}" stroke-width="11" stroke-linecap="round"/>`;
const heart = (cx, cy) => `<path d="M${cx} ${cy + 26}C${cx - 40} ${cy} ${cx - 34} ${cy - 30} ${cx - 16} ${cy - 30}C${cx - 6} ${cy - 30} ${cx} ${cy - 22} ${cx} ${cy - 14}`
  + `C${cx} ${cy - 22} ${cx + 6} ${cy - 30} ${cx + 16} ${cy - 30}C${cx + 34} ${cy - 30} ${cx + 40} ${cy} ${cx} ${cy + 26}Z" fill="${LED}"/>`;
const tear = (cx, cy) => `<path d="M${cx} ${cy}q-9 14-6 22q6 9 12 0q3-8-6-22Z" fill="${LED}" opacity=".9"/>`;
const blush = `<ellipse cx="138" cy="262" rx="20" ry="10" fill="${BLUSH}" opacity=".6"/><ellipse cx="262" cy="262" rx="20" ry="10" fill="${BLUSH}" opacity=".6"/>`;
const wobble = (y, smile = false) => `<path d="M176 ${y}q6 ${smile ? 6 : -6} 12 0t12 0t12 0t12 0" fill="none" stroke="${LED}" stroke-width="6" stroke-linecap="round"/>`;

export function face(name) {
  const L = 150, R = 250, Y = 214;
  switch (name) {
    case 'happy': return blush + arc(L, Y) + arc(R, Y);
    case 'heart': return blush + heart(L, Y) + heart(R, Y);
    case 'moved': return blush + arc(L, Y) + arc(R, Y) + tear(L - 6, Y + 18) + tear(R + 6, Y + 18) + wobble(268, true)
      + `<path d="M118 160l4 9 9 4-9 4-4 9-4-9-9-4 9-4Z" fill="${LED}"/><path d="M286 156l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="${LED}"/>`;
    case 'sad': return blush
      + [L, R].map((x, i) => `<circle cx="${x}" cy="${Y + 6}" r="22" fill="none" stroke="${LED}" stroke-width="7"/><circle cx="${x + (i ? -5 : 5)}" cy="${Y + 10}" r="8" fill="${LED}"/>`
        + `<path d="M${x - 22} ${Y - 30}L${x + 18} ${Y - 22}" transform="${i ? `scale(-1 1) translate(${-2 * x} 0)` : ''}" stroke="${LED}" stroke-width="7" stroke-linecap="round"/>`
        + tear(x + (i ? 14 : -14), Y + 28)).join('') + wobble(270);
    case 'think': return [...Array(8)].map((_, i) => {
      const a = i * Math.PI / 4, r1 = 26, r2 = 42, cx = 200, cy = 219;
      return `<path class="spin-seg" d="M${cx + r1 * Math.sin(a)} ${cy - r1 * Math.cos(a)}L${cx + r2 * Math.sin(a)} ${cy - r2 * Math.cos(a)}"`
        + ` stroke="${LED}" stroke-width="13" stroke-linecap="round" opacity="${(0.25 + i * 0.1).toFixed(2)}"/>`;
    }).join('');
    case 'surprised': return blush + `<ellipse cx="${L}" cy="${Y}" rx="22" ry="30" fill="none" stroke="${LED}" stroke-width="9"/>`
      + `<ellipse cx="${R}" cy="${Y}" rx="22" ry="30" fill="none" stroke="${LED}" stroke-width="9"/>`;
    case 'charging': return blush + `<path d="M124 ${Y + 6}h52M224 ${Y + 6}h52" stroke="${LED}" stroke-width="9" stroke-linecap="round"/>`
      + `<rect x="184" y="252" width="30" height="16" rx="3" fill="none" stroke="${LED}" stroke-width="3"/><rect x="214" y="257" width="4" height="6" fill="${LED}"/>`
        + `<rect x="188" y="256" width="7" height="8" fill="${LED}"/>`;
    case 'wink': return blush + arc(L, Y) + pill(R, Y);
    case 'determined': return blush + `<path d="M124 196L176 214L170 238L130 230Z" fill="${LED}"/><path d="M276 196L224 214L230 238L270 230Z" fill="${LED}"/>`;
    default: return blush + `<g class="eyes">${pill(L, Y)}${pill(R, Y)}</g>`;
  }
}

// ---------- whole robot (viewBox 0 0 400 560) ----------
export function robotSVG({ face: f = 'normal', tier = 'unrated', body = 'slim', id = 'r' } = {}) {
  const { tw, leg } = BODIES[body] ?? BODIES.slim, trim = TIERS[tier] ?? TIERS.unrated;
  const cx = 200, top = 338, bot = 466, l = cx - tw / 2, r = cx + tw / 2, footY = bot + leg;
  const s = [];
  s.push(`<defs><filter id="${id}glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" result="b"/><feFlood flood-color="${LED_GLOW}" flood-opacity=".75"/>`
    + `<feComposite in2="b" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
    + `<linearGradient id="${id}scr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#363c44"/><stop offset="1" stop-color="#22262c"/></linearGradient>`
    + `<linearGradient id="${id}wh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dfe4ea"/></linearGradient></defs>`);
  // legs and feet
  for (const x of [cx - tw * 0.22, cx + tw * 0.22]) {
    s.push(`<rect x="${x - 15}" y="${bot - 10}" width="30" height="${leg + 14}" rx="12" fill="url(#${id}wh)" ${line(5)}/>`);
    s.push(`<path d="M${x - 30} ${footY + 18}Q${x - 30} ${footY - 4} ${x} ${footY - 4}Q${x + 30} ${footY - 4} ${x + 30} ${footY + 18}Z" fill="url(#${id}wh)" ${line(5)}/>`);
  }
  // arms (behind the shirt), mitten hands with a thumb
  const arm = side => {
    const sx = side < 0 ? l + 8 : r - 8, hx = sx + side * 34;
    return `<path d="M${sx} ${top + 30}Q${sx + side * 34} ${top + 56} ${hx} ${top + 100}" fill="none" stroke="${INK}" stroke-width="34" stroke-linecap="round"/>`
      + `<path d="M${sx} ${top + 30}Q${sx + side * 34} ${top + 56} ${hx} ${top + 100}" fill="none" stroke="#eef1f4" stroke-width="24" stroke-linecap="round"/>`
      + `<ellipse cx="${hx + side * 2}" cy="${top + 116}" rx="19" ry="17" fill="url(#${id}wh)" ${line(5)}/>`
      + `<path d="M${hx - side * 11} ${top + 110}q${-side * 9} 7 ${-side * 4} 16" fill="none" ${line(4)}/>`;
  };
  s.push(`<g class="arm-l" style="transform-origin:${l + 8}px ${top + 22}px">${arm(-1)}</g><g class="arm-r" style="transform-origin:${r - 8}px ${top + 22}px">${arm(1)}</g>`);
  // white T-shirt with sleeves, tier trim on collar and sleeve ends
  const sl = (side) => {
    const x0 = side < 0 ? l : r;
    return `<path d="M${x0 - side * 16} ${top + 6}L${x0 + side * 32} ${top + 34}L${x0 + side * 18} ${top + 66}L${x0 - side * 6} ${top + 56}Z" fill="#f7f8fa" ${line(5)}/>`
      + `<path d="M${x0 + side * 30} ${top + 40}L${x0 + side * 18} ${top + 62}" stroke="${trim}" stroke-width="8" stroke-linecap="round"/>`;
  };
  s.push(sl(-1), sl(1));
  s.push(`<path d="M${l} ${top + 10}Q${cx} ${top - 8} ${r} ${top + 10}L${r + 4} ${bot}Q${cx} ${bot + 10} ${l - 4} ${bot}Z" fill="#f7f8fa" ${line(5)}/>`);
  s.push(`<path d="M${r - 14} ${top + 18}L${r + 2} ${bot - 4}Q${r - 20} ${bot + 2} ${r - 26} ${bot + 2}Z" fill="#e3e7ec"/>`); // cloth shade
  s.push(`<path d="M${cx - 30} ${top + 2}Q${cx} ${top + 22} ${cx + 30} ${top + 2}" fill="none" stroke="${trim}" stroke-width="7" stroke-linecap="round"/>`);
  // ALDY with the yellow check across the A (app icon motif)
  const fs = Math.min(40, tw * 0.29);
  s.push(`<text x="${cx}" y="${top + 76}" text-anchor="middle"`
    + ` font-family="'Avenir Next','Helvetica Neue',Arial,sans-serif" font-weight="800" font-size="${fs}" letter-spacing="1" fill="${INK}">ALDY</text>`);
  // small check over the A's crossbar, like the app icon (the A stays readable)
  const ax = cx - fs * 1.0, by = top + 76 - fs * 0.3, ck = `M${ax - fs * 0.2} ${by}l${fs * 0.12} ${fs * 0.12}l${fs * 0.28}-${fs * 0.3}`;
  s.push(`<path d="${ck}" fill="none" stroke="#fff" stroke-width="${fs * 0.13 + 4}" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<path d="${ck}" fill="none" stroke="#f5c542" stroke-width="${fs * 0.13}" stroke-linecap="round" stroke-linejoin="round"/>`);
  // head (group so it can tilt), antenna, frame, screen, gloss, face
  s.push(`<g class="head" style="transform-origin:200px 330px">`
    + `<rect x="190" y="74" width="20" height="42" rx="6" fill="url(#${id}wh)" ${line(5)}/>`
    + `<circle class="ball" cx="200" cy="62" r="21" fill="#f5c542" ${line(5)}/><circle cx="193" cy="55" r="6" fill="#fff6d6"/>`
    + `<path d="M74 170Q72 112 130 108L270 108Q328 112 326 170L328 268Q330 332 266 336L134 336Q70 332 72 268Z" fill="url(#${id}wh)" ${line(6)}/>`
    + `<path d="M92 290Q96 324 136 324L264 324Q304 324 308 290" fill="none" stroke="#cfd5dd" stroke-width="8" stroke-linecap="round"/>`
    + `<rect x="100" y="134" width="200" height="174" rx="42" fill="url(#${id}scr)" ${line(5)}/>`
    + `<path d="M124 162Q130 146 156 146" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".28"/>`
    + `<path d="M284 262Q284 284 268 290" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".18"/>`
    + `<g class="face" filter="url(#${id}glow)">${face(f)}</g></g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 560" class="aldy-robot">${s.join('')}</svg>`;
}

// ---------- head only: the face and its frame change colour ----------
// Frame and LED colours are what the learner unlocks; the head alone is the guide (no body).
export const FRAMES = {
  white: ['#ffffff', '#dfe4ea', '#cfd5dd'], charcoal: ['#4a515b', '#2e333a', '#23272d'], yellow: ['#ffe08a', '#f5c542', '#d9a92a'],
  mint: ['#c9f5e6', '#8fe3c6', '#6cc9ab'], pink: ['#ffd9e1', '#ffadc0', '#e98aa0'], sky: ['#d6efff', '#9fd6ff', '#78b9e8'],
};
export const LEDS = { ice: ['#d4fbff', '#7fe9ff'], amber: ['#ffe6a8', '#ffb340'], green: ['#d6ffd9', '#5df07a'], pink: ['#ffe0ec', '#ff7fb0'], violet: ['#ece0ff', '#b48cff'] };
export function headSVG({ face: f = 'normal', frame = 'white', led = 'ice', id = 'h' } = {}) {
  const [hi, lo, shade] = FRAMES[frame] ?? FRAMES.white;
  [LED, LED_GLOW] = LEDS[led] ?? LEDS.ice;
  const ball = frame === 'yellow' ? '#ffffff' : '#f5c542';
  const out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="60 30 280 320" class="aldy-head">`
    + `<defs><filter id="${id}glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" result="b"/><feFlood flood-color="${LED_GLOW}" flood-opacity=".75"/>`
      + `<feComposite in2="b" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
    + `<linearGradient id="${id}scr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#363c44"/><stop offset="1" stop-color="#1f2328"/></linearGradient>`
    + `<linearGradient id="${id}fr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset="1" stop-color="${lo}"/></linearGradient></defs>`
    + `<g class="head" style="transform-origin:200px 330px">`
    + `<rect x="190" y="74" width="20" height="42" rx="6" fill="url(#${id}fr)" ${line(5)}/>`
    + `<circle class="ball" cx="200" cy="62" r="21" fill="${ball}" ${line(5)}/><circle cx="193" cy="55" r="6" fill="#fff" opacity=".7"/>`
    + `<path d="M74 170Q72 112 130 108L270 108Q328 112 326 170L328 268Q330 332 266 336L134 336Q70 332 72 268Z" fill="url(#${id}fr)" ${line(6)}/>`
    + `<path d="M92 290Q96 324 136 324L264 324Q304 324 308 290" fill="none" stroke="${shade}" stroke-width="8" stroke-linecap="round"/>`
    + `<rect x="100" y="134" width="200" height="174" rx="42" fill="url(#${id}scr)" ${line(5)}/>`
    + `<path d="M124 162Q130 146 156 146" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".28"/>`
    + `<g class="face" filter="url(#${id}glow)">${face(f)}</g></g></svg>`;
  [LED, LED_GLOW] = LEDS.ice;
  return out;
}
