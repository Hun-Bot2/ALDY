// Renders the research page's formulas to SVG (text as paths, no web font needed).
// Each criterion wears the app's own colour (desktop/ui/recommendation/model.ts: D, I, C, F, K; G factor).
// The build puts site/math/<name>.svg in place of %EQ:<name>% in a page.
//
// Usage: npm i --prefix <dir> mathjax-full@3.2.2 && NODE_PATH=<dir>/node_modules node site/math/render.mjs
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(join(process.env.NODE_PATH ?? '.', 'x.js'));
const { mathjax } = require('mathjax-full/js/mathjax.js');
const { TeX } = require('mathjax-full/js/input/tex.js');
const { SVG } = require('mathjax-full/js/output/svg.js');
const { liteAdaptor } = require('mathjax-full/js/adaptors/liteAdaptor.js');
const { RegisterHTMLHandler } = require('mathjax-full/js/handlers/html.js');
const { AllPackages } = require('mathjax-full/js/input/tex/AllPackages.js');

const HERE = dirname(fileURLToPath(import.meta.url));
const COLOR = { D: '#4E79A7', I: '#A9B62F', C: '#E8799F', F: '#2BBDD6', K: '#6B5B00', G: '#7E2C86' };
const c = (k, body = k) => `\\textcolor{${COLOR[k]}}{${body}}`;

const EQ = {
  'solve-p': String.raw`p = \sigma\!\left(\frac{a\,(\mu - d)}{\sqrt{1 + \pi a^{2}\sigma^{2}/8}}\right)`,
  'crit-d': String.raw`${c('D')} = 1 - \frac{|\,p - \tau\,|}{\max(\tau,\ 1 - \tau)}`,
  'crit-i': String.raw`${c('I')} = \frac{f}{1 + f},\quad f = \sigma^{2} a^{2}\, p\,(1 - p)`,
  'crit-c': String.raw`${c('C')} = \frac{1}{|T|}\sum_{t \in T} (1 - m_t)`,
  'crit-f': String.raw`${c('F')} = \frac{1}{|T|}\sum_{t \in T} r_t`,
  'crit-k': String.raw`${c('K')} = \frac{|\,T \cap R\,|}{|T|}`,
  'crit-g': String.raw`${c('G')} = \frac{q_{\max}}{q_{\mathrm{top}}} \cdot \max\!\left(0,\ 1 - \frac{|\,\bar{r} - r_{w}\,|}{300}\right)`,
  'score-b': String.raw`B = 0.5\,${c('D')} + 0.3\,${c('I')} + 0.2\,${c('C')} + 0.3\,${c('F')} + 0.2\,${c('K')}\ \left(+\ 0.5\,${c('G')}\right)`,
  // Baekjoon (hosted/mastery/boj-lane-v5.mjs): the solve chance, the step in time, the score of a candidate.
  'boj-p': String.raw`p = \sigma\big(0.45\,(\theta - d)\big)`,
  'boj-learn': String.raw`\theta = \arg\max_{\theta}\left[\ \sum_{i}\log\!\left(p_i^{\,y_i}(1 - p_i)^{1 - y_i}\right) - \frac{(\theta - \theta_0)^2}{2 s^2}\ \right]`,
  'boj-step': String.raw`\theta \leftarrow \theta + 26\left(1 - e^{-\Delta t / 26}\right) v,\qquad v \leftarrow v\, e^{-\Delta t / 26}`,
  'boj-score': String.raw`B_{\mathrm{boj}} = 1.0\,S + 0.5\,L + 0.6\,P,\quad L = 1 - \frac{|\,d - d^{*}|}{w},\quad P = \frac{\log_{10}(1 + n)}{6}`,
};

const LABEL = {
  'solve-p': 'p = σ( a(μ − d) / √(1 + π a² σ² / 8) )',
  'crit-d': 'D = 1 − |p − τ| / max(τ, 1 − τ)',
  'crit-i': 'I = f / (1 + f), f = σ² a² p (1 − p)',
  'crit-c': 'C = mean over T of (1 − m_t)',
  'crit-f': 'F = mean over T of r_t',
  'crit-k': 'K = |T ∩ R| / |T|',
  'crit-g': 'G = (q_max / q_top) × max(0, 1 − |r̄ − r_w| / 300)',
  'score-b': 'B = 0.5·D + 0.3·I + 0.2·C + 0.3·F + 0.2·K (+ 0.5·G)',
  'boj-p': 'p = σ( 0.45 (θ − d) )',
  'boj-learn': 'θ = argmax [ Σ log( p_i^y_i (1 − p_i)^(1 − y_i) ) − (θ − θ0)² / (2 s²) ]',
  'boj-step': 'θ ← θ + 26 (1 − e^(−Δt / 26)) v, v ← v e^(−Δt / 26)',
  'boj-score': 'B_boj = 1.0·S + 0.5·L + 0.6·P, L = 1 − |d − d*| / w, P = log10(1 + n) / 6',
};

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const doc = mathjax.document('', {
  InputJax: new TeX({ packages: AllPackages }),
  OutputJax: new SVG({ fontCache: 'none' }),
});
for (const [name, tex] of Object.entries(EQ)) {
  const node = doc.convert(tex, { display: true });
  let svg = adaptor.innerHTML(node).replace(/<svg /, '<svg class="eq-svg" ');
  svg = svg.replace(/ role="img"/, '').replace(/ focusable="false"/, '').replace(/<svg /, `<svg role="img" aria-label="${LABEL[name]}" `);
  writeFileSync(join(HERE, `${name}.svg`), `${svg}\n`);
  console.log(name, svg.length);
}
