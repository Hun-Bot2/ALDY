// The main character's face rig (ALDY-Research branding/live2d/procedural/rig.py) ported to the browser.
// Still by default: it moves only while something happens (an expression change, a blink, a poke, hair swaying).
// No library: the eyes and mouth are recomputed on small canvases, the rest is drawn as images.
// The homepage preview (character.js) and the desktop app use this same file.
let ROOT = new URL('./media/character/', import.meta.url);

// ---------- pixel helpers (straight alpha, 0..1 floats) ----------
const loadImage = src => new Promise((ok, fail) => {
  const im = new Image(); im.onload = () => ok(im); im.onerror = fail; im.src = new URL(src, ROOT).href;
});
function pixels(im) {
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const x = c.getContext('2d'); x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, im.width, im.height).data, f = new Float32Array(d.length);
  for (let i = 0; i < d.length; i++) f[i] = d[i] / 255;
  return { w: im.width, h: im.height, p: f };
}
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const soft = v => clamp(v + 0.5);
function over(dst, i, r, g, b, a) {
  if (a <= 0) return;
  const da = dst[i + 3], oa = a + da * (1 - a);
  dst[i] = (r * a + dst[i] * da * (1 - a)) / oa; dst[i + 1] = (g * a + dst[i + 1] * da * (1 - a)) / oa;
  dst[i + 2] = (b * a + dst[i + 2] * da * (1 - a)) / oa; dst[i + 3] = oa;
}
function sample(img, y, x, out) {  // bilinear, zero outside
  const { w, h, p } = img;
  if (y < 0 || x < 0 || y > h - 1 || x > w - 1) { out[0] = out[1] = out[2] = out[3] = 0; return out; }
  const x0 = Math.min(Math.floor(x), w - 2), y0 = Math.min(Math.floor(y), h - 2), fx = x - x0, fy = y - y0;
  const a = (y0 * w + x0) * 4, b = a + 4, c = a + w * 4, d = c + 4;
  for (let k = 0; k < 4; k++) {
    out[k] = p[a + k] * (1 - fx) * (1 - fy) + p[b + k] * fx * (1 - fy) + p[c + k] * (1 - fx) * fy + p[d + k] * fx * fy;
  }
  return out;
}
// Vertical-only warp: each source pixel of column x moves down by D(x, y); inverted per column, folds removed.
function shiftCols(img, D, alphaMul, cv) {
  const { w, h, p } = img, ydst = new Float32Array(h), s = [0, 0, 0, 0];
  for (let x = 0; x < w; x++) {
    let any = false;
    for (let y = 0; y < h; y++) if (p[(y * w + x) * 4 + 3] > 0) { any = true; break; }
    if (!any) continue;
    let m = -1e9;
    for (let y = 0; y < h; y++) { m = Math.max(m, y + D(x, y)); ydst[y] = m; }
    let j = 0;
    for (let y = 0; y < h; y++) {
      if (y < ydst[0] || y > ydst[h - 1]) continue;
      while (j < h - 2 && ydst[j + 1] < y) j++;
      const span = ydst[j + 1] - ydst[j], ys = span > 1e-6 ? j + (y - ydst[j]) / span : j;
      sample(img, ys, x, s);
      const a = s[3] * alphaMul(x, y, ys);
      if (a > 0) over(cv, (y * w + x) * 4, s[0], s[1], s[2], a);
    }
  }
}
const lerpRows = (rows, t) => {  // rows: curves for smile 0..1 step 0.1
  const f = clamp(t) * 10, i = Math.min(9, Math.floor(f)), u = f - i;
  return rows[i].map((v, k) => v.map((a, x) => a * (1 - u) + rows[i + 1][k][x] * u));
};

// ---------- eye ----------
function renderEye(E, P, prm) {
  const { w, h } = E, cv = new Float32Array(w * h * 4);
  const s = prm.open, smile = prm.smile, tilt = prm.tilt, cat = prm.cat, c = 1 - s;
  const [d, q] = lerpRows(E.curves, smile);
  const cc = E.inner.map((inn, x) => clamp(c + (tilt > 0 ? 0.42 * tilt * inn ** 1.3 : 0.34 * -tilt * E.outer[x] ** 1.3) * s));
  // squint: a real smile lifts the lower lid with the eye still open, most in the middle
  const sq = E.wb.map((b, x) => prm.squint * 0.32 * Math.max(0, b - E.m_o[x]) * s
    * clamp(4 * (x - E.cx0) * (E.cx1 - x) / Math.max(1, (E.cx1 - E.cx0) ** 2)) ** 0.7);
  const lift = c;
  const top = E.m_o.map((m, x) => m + d[x] * cc[x] + 1), bot = E.wb.map((b, x) => b - q[x] * lift - sq[x] + 0.5);
  const dx = prm.gx * E.rx, dy = prm.gy * E.ry, sc = 1 - 0.16 * prm.wide, t4 = [0, 0, 0, 0];
  const K = E.cat, ctop = new Float32Array(w).fill(1e4), cbot = new Float32Array(w).fill(-1e4);
  for (let x = K.k0; x <= K.k1; x++) {
    ctop[x] = K.ct[x] + (K.close[x] - K.ct[x]) * c; cbot[x] = K.cb[x] - (K.cb[x] - K.close[x]) * c;
  }
  const sets = [];
  if (cat < 1) sets.push([P.white, P.iris, 1 - cat, (x, y) => soft(y - top[x]) * soft(bot[x] - y), true]);
  if (cat > 0) sets.push([P.catwhite, P.catiris, cat, (x, y) => soft(y - ctop[x] + 0.5) * soft(cbot[x] - y + 0.5), false]);
  for (const [white, iris, a, mask, normal] of sets) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, wa = white.p[i + 3] * mask(x, y);
      if (wa <= 0) continue;
      over(cv, i, white.p[i], white.p[i + 1], white.p[i + 2], wa * a);
      const layers = normal ? [[iris, 1], [P.hl, 0.5]] : [[iris, 1]];
      for (const [L, k] of layers) {
        sample(L, E.icy + (y - E.icy - dy * k) / sc, E.icx + (x - E.icx - dx * k) / sc, t4);
        over(cv, i, t4[0], t4[1], t4[2], t4[3] * wa * a);
      }
    }
  }
  if (cat > 0 && c > 0.03) {  // the cat's own outline is clipped while closing: redraw the lid lines
    for (const [edge, wd] of [[ctop, 2.0], [cbot, 1.2]]) {
      for (let x = K.k0; x <= K.k1; x++) for (let y = Math.max(0, Math.floor(edge[x] - 5)); y < Math.min(h, edge[x] + 6); y++) {
        over(cv, (y * w + x) * 4, K.ink[0], K.ink[1], K.ink[2], Math.exp(-(((y - edge[x]) / wd) ** 2)) * cat * clamp(c / 0.15));
      }
    }
  }
  const nc = 1 - cat;
  const lowA = clamp((1 - lift - 0.04) / 0.2) * clamp(1 - 3 * smile * c) * nc;
  if (lowA > 0) shiftCols(P.low, (x) => -(q[x] * lift + sq[x]), () => lowA, cv);
  if (prm.squint > 0 && nc > 0) {  // the raised lower lid gets its own edge line, or the iris looks cut off
    for (let x = 0; x < w; x++) {
      const span = clamp((x - E.cx0) / 8) * clamp((E.cx1 - x) / 8) * (sq[x] > 0.5 ? 1 : 0);
      if (!span) continue;
      for (let y = Math.max(0, Math.floor(bot[x] - 4)); y < Math.min(h, bot[x] + 4); y++) {
        over(cv, (y * w + x) * 4, E.ink[0], E.ink[1], E.ink[2],
          Math.exp(-(((y - bot[x] + 0.2) / 0.9) ** 2)) * span * Math.min(1, prm.squint * 1.3) * 0.8 * s);
      }
    }
  }
  if (nc > 0) {
    const D = (x, y) => d[x] * cc[x] + 0.4 * cc[x] * Math.max(0, E.m_o[x] - y) - 0.85 * cc[x] * Math.max(0, y - E.m_o[x] - 1);
    // corner contour below the lid margin folds into the closing line and fades
    shiftCols(P.lash, D, (x, y, ys) => (1 - (ys > E.m_o[x] + 1 ? 1 : 0) * clamp(cc[x] * 1.3)) * nc, cv);
    shiftCols(P.lid, (x) => 0.3 * d[x] * cc[x], () => (0.15 + 0.85 * s) * nc, cv);
  }
  shiftCols(P.brow, (x) => 1.5 * c - 4 * prm.brow + smile + 3 * tilt * E.inner[x], () => 1, cv);
  return cv;
}

// ---------- mouth ----------
function renderMouth(M, P, prm, ctx) {
  const { w, h } = M, a = prm.mouth, o = prm.mouth_o, closed = clamp(1 - a / 0.25);
  ctx.clearRect(0, 0, w, h);
  if (closed > 0 && prm.wavy < 0.5) {  // the closed line is redrawn as a curve (thin lines break when pushed around)
    const S = M.stroke, f = prm.frown, depth = S.depth * (1 - 2 * f);
    ctx.save(); ctx.globalAlpha = closed; ctx.lineCap = 'round';
    ctx.strokeStyle = `rgb(${S.col.map(v => Math.round(v * 255)).join(',')})`;
    for (let i = 0; i < S.xs.length - 1; i++) {
      const wd = Math.min(2.8, S.ink[i] * 1.5);
      if (wd <= 0.15) continue;
      const y = k => S.mid + depth * (2 * S.u[k] - 1) ** 2 + S.depth * f * 0.6
        + (prm.smirk || 0) * S.depth * 1.2 * clamp(2 * S.u[k] - 1) ** 1.5;  // smirk: one corner up
      ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(S.xs[i], y(i)); ctx.lineTo(S.xs[i + 1], y(i + 1)); ctx.stroke();
    }
    ctx.restore();
  }
  const img = ctx.getImageData(0, 0, w, h), out = img.data, t4 = [0, 0, 0, 0];
  const cv = new Float32Array(w * h * 4);
  for (let i = 0; i < out.length; i++) cv[i] = out[i] / 255;
  if (closed > 0 && prm.wavy >= 0.5) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      sample(P.wavy, y - 0.6 * Math.sin(x * 0.35 + prm.t * 9), x, t4);
      over(cv, (y * w + x) * 4, t4[0], t4[1], t4[2], t4[3] * closed);
    }
  }
  if (a > 0.02) {
    const sx = (0.72 + 0.28 * a) * (1 - 0.45 * o), sy = Math.max(0.12, a) * (1 - 0.15 * o), topd = M.cy - 2 - 2 * o;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      sample(P.open, M.otop + (y - topd) / sy, M.ocx + (x - M.ocx) / sx, t4);
      over(cv, (y * w + x) * 4, t4[0], t4[1], t4[2], t4[3] * clamp(a / 0.1));
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.round(cv[i] * 255);
  ctx.putImageData(img, 0, 0);
}

// ---------- expressions (same presets as expressions.py) ----------
// joy sparkles around the head (view coordinates): x, y, radius
const SPARKLES = [[150, 250, 40], [208, 150, 20], [622, 200, 34], [662, 322, 18]];
function star(ctx, cx, cy, r, a) {  // four-point sparkle (an astroid): white core, warm yellow edge
  if (r < 1) return;
  ctx.save(); ctx.globalAlpha = a; ctx.beginPath();
  for (let i = 0; i <= 64; i++) {
    const t = i / 64 * Math.PI * 2, x = cx + r * Math.cos(t) ** 3, y = cy + r * Math.sin(t) ** 3;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.45);
  g.addColorStop(0, '#fff'); g.addColorStop(0.45, '#fff3c4'); g.addColorStop(1, '#ffc928');
  ctx.fillStyle = g; ctx.fill(); ctx.restore();
}

const PRESETS = {
  neutral: {}, happy: { squint: 1, smile: .15, frown: -.6, mouth: .3, brow: .2, blush: .3, sparkle: 1 },
  laugh: { smile: 1, open: 0, frown: -.6, blush: .25 },
  surprised: { wide: 1, brow: 1, mouth: .55, mouth_o: 1 }, thinking: { gx: .55, gy: -.8, open: .9, frown: .5 },
  sad: { tilt: -1, open: .8, gy: .45, frown: 1, drops: .9 },
  crying: { tilt: -1, open: .55, gy: .3, wavy: 1, drops: 1, tears: 1 },
  angry: { tilt: 1, open: .85, brow: -1, frown: .8 },
  flustered: { blush: 1, wavy: 1, sweat: 1, gx: .7, open: .92 },
  shy: { blush: .85, smile: .45, gx: -.6, gy: .45, open: .7 },
  smug: { squint: .7, open: .85, smirk: 1, frown: -.3, gx: -.25 },
  sleepy: { open: .42, tilt: -.45, brow: .6, gy: .15, frown: .35 },
  wink: { open_r: 0, smile_r: 1, brow_r: -.5, squint_l: .8, frown: -.6, mouth: .3 },
  cat: { cat: 1, open: .8, frown: -.4, blush: .2 },
};
const KEYS = ['sparkle', 'open_l', 'open_r', 'smile', 'smile_l', 'smile_r', 'squint', 'squint_l', 'squint_r', 'brow_l', 'brow_r',
  'smirk', 'mouth', 'mouth_o', 'wide', 'brow', 'gx', 'gy', 'tilt', 'frown', 'wavy', 'blush', 'sweat', 'drops', 'tears', 'cat'];
const full = name => {
  const p = { ...PRESETS[name] }, o = p.open ?? 1; delete p.open;
  const r = {}; for (const k of KEYS) r[k] = p[k] ?? (k.startsWith('open') ? o : 0); return r;
};
const ease = u => { u = clamp(u); return u * u * (3 - 2 * u); };

// ---------- hair colour: a gradient map over the hair's own light and shade ----------
// stops: ink, shadow, base, highlight (picked from branding/concept/hair-colours.png); tip: the ombre at the ends
const SILVER = [[.3, .3, .38], [.75, .76, .82], [.88, .89, .93], [1, 1, 1]];
export const HAIR = {
  silver: null,
  navy: { st: [[.05, .05, .1], [.12, .14, .25], [.22, .26, .42], [.55, .62, .82]] },
  brown: { st: [[.18, .08, .04], [.42, .22, .12], [.62, .36, .2], [.9, .7, .52]] },
  pink: { st: [[.35, .12, .2], [.86, .6, .68], [.96, .78, .82], [1, .94, .95]] },
  lavender: { st: [[.25, .15, .35], [.7, .6, .86], [.84, .77, .95], [.97, .94, 1]] },
  mint: { st: [[.1, .3, .25], [.55, .8, .68], [.72, .9, .8], [.93, 1, .96]] },
  bluetip: { st: SILVER, tip: [[.08, .16, .36], [.36, .54, .84], [.55, .72, .95], [.86, .93, 1]] },
  peachtip: { st: SILVER, tip: [[.42, .12, .14], [.95, .5, .5], [1, .68, .56], [1, .9, .84]] },
};
const XS = [0, .45, .75, 1];
const gmap = (st, L, k) => {
  const i = L < XS[1] ? 0 : L < XS[2] ? 1 : 2, u = (L - XS[i]) / (XS[i + 1] - XS[i]);
  return st[i][k] * (1 - u) + st[i + 1][k] * u;
};
function recolour(part, pal, viewY0) {  // returns a canvas
  const c = document.createElement('canvas'); c.width = part.im.width; c.height = part.im.height;
  const x = c.getContext('2d'); x.drawImage(part.im, 0, 0);
  if (!pal) return c;
  const img = x.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let y = 0; y < c.height; y++) {
    const tip = pal.tip ? clamp((y + part.y + viewY0 - 560) / 200) : 0;
    for (let xx = 0; xx < c.width; xx++) {
      const i = (y * c.width + xx) * 4;
      if (!d[i + 3]) continue;
      const L = clamp(((d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / 255 - .25) / .7);
      for (let k = 0; k < 3; k++) {
        let v = gmap(pal.st, L, k);
        if (tip) v = v * (1 - tip) + gmap(pal.tip, L, k) * tip;
        d[i + k] = v * 255;
      }
    }
  }
  x.putImageData(img, 0, 0); return c;
}

/** Start the character on a canvas. Returns controls: setFace(name, quiet), setHair(name, quiet), setOutfit(name, quiet)
 *  (resolves once its picture is loaded), salute() (lab coat only), poke(), look(gx, gy) /
 *  unlook(), and onPoke(fn) to hear about clicks (the host shows its own speech bubble). quiet: change without the hair
 *  swaying. opts.assets: base URL of the assets; opts.face / opts.hair: the first look; opts.onIdle(canvas): called each
 *  time she comes to rest (for a thumbnail copy). */
export async function createCharacter(canvas, opts = {}) {
  if (opts.assets) ROOT = new URL(opts.assets, location.href);
  const rig = await (await fetch(new URL('rig.json', ROOT))).json();
  const img = async part => part && { ...part, im: await loadImage(part.src) };
  const [back, base, front, gear, blush, tears, drops, sweat] = await Promise.all(
    ['back', 'base', 'front', 'gear', 'blush', 'tears', 'drops', 'sweat'].map(k => img(rig[k])));
  // outfits load when first picked; 'uniform' is the drawn base. The salute is two lab coat frames: body + raised arm.
  const outfitCache = { uniform: Promise.resolve(base) };
  const outfitOf = n => (outfitCache[n] ||= img(rig.outfits[n]));
  let saluteFrames = null;
  const saluteOf = () => (saluteFrames ||= Promise.all(rig.salute.map(async f => ({ base: await img(f.base), arm: await img(f.arm) }))));
  let outfitName = 'uniform', body = base, saluteAt = -10, saluteSet = null;
  const SALUTE = 2.2;  // seconds: up through the half pose, hold, down again
  const salutePose = t => (t < 0 || t > SALUTE ? 0 : t < .12 || t > SALUTE - .12 ? 1 : 2);
  const VY0 = 130;  // the view's top in the full drawing (rig.py's coordinates)
  const hairCache = {}; let hairName = 'silver';
  const hairOf = n => (hairCache[n] ||= { back: recolour(back, HAIR[n], VY0), front: recolour(front, HAIR[n], VY0) });
  hairOf('silver');
  // twin tails: columns left and right of the head sway, more towards the ends, the ends lagging behind
  const TAIL_L = 690 - 480 - back.x, TAIL_R = 1050 - 480 - back.x;
  let swayAt = -10, swayAmp = 0;
  const swayDx = (yv, t) => {
    const f = clamp((yv + VY0 - 300) / 480) ** 1.4;
    return swayAmp * Math.exp(-t / 0.8) * Math.sin(2 * Math.PI * 1.5 * t - 1.3 * f) * f;
  };
  function drawBack(time) {
    const src = hairOf(hairName).back, t = time - swayAt;
    if (t > 3 || reduce) { ctx.drawImage(src, back.x, back.y); return; }
    const w = src.width, h = src.height;
    ctx.drawImage(src, TAIL_L, 0, TAIL_R - TAIL_L, h, back.x + TAIL_L, back.y, TAIL_R - TAIL_L, h);
    for (let y = 0; y < h; y++) {
      const dx = swayDx(back.y + y, t);
      ctx.drawImage(src, 0, y, TAIL_L, 1, back.x + dx, back.y + y, TAIL_L, 1);
      ctx.drawImage(src, TAIL_R, y, w - TAIL_R, 1, back.x + TAIL_R + dx, back.y + y, w - TAIL_R, 1);
    }
  }
  const eyes = {};
  for (const [side, E] of Object.entries(rig.eyes)) {
    const P = {};
    await Promise.all(Object.entries(E.parts).map(async ([k, src]) => { P[k] = pixels(await loadImage(src)); }));
    const c = document.createElement('canvas'); c.width = E.w; c.height = E.h;
    eyes[side] = { E, P, c, ctx: c.getContext('2d') };
  }
  const M = rig.mouth, MP = {};
  await Promise.all(Object.entries(M.parts).map(async ([k, src]) => { MP[k] = pixels(await loadImage(src)); }));
  const mc = document.createElement('canvas'); mc.width = M.w; mc.height = M.h;
  const mctx = mc.getContext('2d', { willReadFrequently: true });

  [canvas.width, canvas.height] = rig.view;
  const ctx = canvas.getContext('2d');
  let name = PRESETS[opts.face] ? opts.face : 'neutral', from = full(name), to = from, t0 = 0, cur = from;
  let catShown = from.cat, blinkAt = 0, raf = 0;
  if (opts.hair in HAIR) hairName = opts.hair;
  if (opts.outfit && rig.outfits?.[opts.outfit]) { outfitName = opts.outfit; body = await outfitOf(opts.outfit); }
  let pokeUntil = 0; const pokeFns = [];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const blink = u => (u < 0 || u > .3 ? 1 : u < .1 ? 1 - (u / .1) ** 2 : u < .15 ? 0 : 1 - (1 - (u - .15) / .15) ** 2);

  function draw(p, time) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const put = (L, a = 1, dy = 0) => { if (L && a > 0) { ctx.globalAlpha = Math.min(1, a); ctx.drawImage(L.im, L.x, L.y + dy); ctx.globalAlpha = 1; } };
    const pose = saluteSet ? salutePose(time - saluteAt) : 0, sf = pose && saluteSet[pose - 1];
    drawBack(time); put(sf ? sf.base : body); put(blush, p.blush);
    for (const side of ['L', 'R']) {
      const { E, P, c, ctx: ec } = eyes[side];
      const k = side.toLowerCase();
      const prm = { ...p, open: p[`open_${k}`], cat: catShown, smile: Math.min(1, p.smile + p[`smile_${k}`]),
        squint: Math.min(1, p.squint + p[`squint_${k}`]), brow: p.brow + p[`brow_${k}`] };
      const f = renderEye(E, P, prm), im = ec.createImageData(E.w, E.h);
      for (let i = 0; i < f.length; i++) im.data[i] = Math.round(f[i] * 255);
      ec.putImageData(im, 0, 0); ctx.drawImage(c, E.x, E.y);
    }
    renderMouth(M, MP, { ...p, t: time }, mctx); ctx.drawImage(mc, M.x, M.y);
    put(drops, p.drops);
    if (p.tears > 0 && tears) {  // tears run down from the eyes
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, canvas.width, 455 - 130 + 160 * p.tears); ctx.clip();
      put(tears, p.tears * 2); ctx.restore();
    }
    ctx.drawImage(hairOf(hairName).front, front.x, front.y); put(gear);
    if (p.sparkle > 0) SPARKLES.forEach(([x, y, r], i) => star(ctx, x, y, r * p.sparkle * (0.8 + 0.2 * Math.sin(time * 4 + i * 1.7)),
      Math.min(1, p.sparkle * 1.2)));
    put(sweat, p.sweat * 1.5, -4 + 6 * p.sweat);
    if (sf) put(sf.arm);  // the raised hand is in front of the hair
  }

  function frame(now) {
    const time = now / 1000, u = ease((time - t0) / 0.35);
    if (pokeUntil && time > pokeUntil) { pokeUntil = 0; from = cur; to = full(name); t0 = time; }
    cur = {}; for (const k of KEYS) cur[k] = from[k] * (1 - u) + to[k] * u;
    // the cat eyes swap while the eyes are shut (a half blend looks like a ghost)
    let bl = blink(time - blinkAt);
    if (time - blinkAt > 0.12 && time - blinkAt < 0.3) catShown = to.cat;
    if (to.cat !== catShown && time - blinkAt > 0.3) { blinkAt = time; bl = 1; }
    if (name === 'sleepy') bl = Math.min(bl, blink((time % 3.2 - 1.5) / 2.5));
    cur.open_l *= bl; cur.open_r *= bl;
    draw(cur, time);
    const busy = u < 1 || time - blinkAt < 0.35 || to.wavy >= .5 || name === 'sleepy' || to.sweat > 0
      || (name === 'happy' && time - t0 < 3)  // sparkles twinkle for 3 s, then hold still
      || time - swayAt < 3 || pokeUntil > 0 || (saluteSet && time - saluteAt < SALUTE + .05);
    raf = busy && !reduce ? requestAnimationFrame(frame) : 0;
    if (!raf) opts.onIdle?.(canvas);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  // idle: a blink every 3-6 s while the preview is on screen; nothing runs off screen or in a hidden tab
  let visible = false;
  new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(canvas);
  (function idle() {
    setTimeout(() => { if (visible && !document.hidden && name !== 'laugh') { blinkAt = performance.now() / 1000; kick(); } idle(); },
      3000 + Math.random() * 3000);
  })();
  const now = () => performance.now() / 1000;
  const sway = amp => { swayAt = now(); swayAmp = amp; };
  const api = {
    setFace(n, quiet = false) {
      if (!PRESETS[n] || n === name) return;
      name = n; from = cur; to = full(n); t0 = now(); pokeUntil = 0;
      if (to.cat !== catShown) blinkAt = t0;
      if (!quiet) sway(5);
      kick();
    },
    setHair(n, quiet = false) { if (n in HAIR && n !== hairName) { hairName = n; if (!quiet) sway(4); kick(); } },
    async setOutfit(n, quiet = false) {
      if (n !== 'uniform' && !rig.outfits?.[n]) return;
      outfitName = n; const b = await outfitOf(n);
      if (outfitName !== n) return;  // a later pick won
      body = b; if (!quiet) sway(4); kick();
    },
    async salute() {  // a lab coat gesture: the arm comes up through a half pose, holds, and goes down
      if (outfitName !== 'labcoat' || !rig.salute) return;
      saluteSet = await saluteOf(); saluteAt = now(); kick();  // no sway: beside the arm the tail is part of the frame
    },
    poke() {  // a quick surprise, the tails bounce, then back to the chosen face
      from = cur; to = { ...full('surprised'), cat: full(name).cat }; t0 = now(); pokeUntil = t0 + 0.9;
      sway(11); kick(); pokeFns.forEach(f => f());
    },
    look(gx, gy) { to = { ...to, gx: clamp(gx, -1, 1), gy: clamp(gy, -1, 1) }; from = cur; t0 = now() - 0.25; kick(); },
    unlook() { from = cur; to = full(name); t0 = now(); kick(); },
    onPoke(fn) { pokeFns.push(fn); },
    get face() { return name; }, get hair() { return hairName; }, get outfit() { return outfitName; },
    get outfits() { return ['uniform', ...Object.keys(rig.outfits ?? {})]; }, get canSalute() { return !!rig.salute; },
  };
  // eyes follow the pointer while it is over the picture, in every expression; on leave they go back to the preset gaze
  canvas.addEventListener('pointermove', e => {
    const r = canvas.getBoundingClientRect();
    api.look(((e.clientX - r.left) / r.width - .5) * 2.4, ((e.clientY - r.top) / r.height - .28) * 2);
  });
  canvas.addEventListener('pointerleave', () => api.unlook());
  canvas.addEventListener('click', () => api.poke());
  draw(cur, 0); opts.onIdle?.(canvas);
  return api;
}
