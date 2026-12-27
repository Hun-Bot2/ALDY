// ALDY homepage behaviour, shared by every page. The home page works without this file: both download buttons then open the latest release page,
// the first demo plays, and the screenshots stay at their inline size.
const RELEASE_API = 'https://api.github.com/repos/Hun-Bot2/ALDY/releases/latest';
const CACHE_KEY = 'aldy-latest-release';

// Which installer this visitor can run. Phones and other systems get no primary button.
function visitorOs() {
  const platform = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();
  const touchMac = platform.includes('mac') && navigator.maxTouchPoints > 1; // iPadOS reports itself as a Mac
  if (/iphone|ipad|android/i.test(navigator.userAgent) || touchMac) return 'other';
  if (platform.includes('mac')) return 'mac';
  if (platform.includes('win')) return 'win';
  return 'other';
}

function markPrimaryDownload() {
  const os = visitorOs();
  for (const button of document.querySelectorAll('[data-downloads] [data-os]')) {
    const primary = button.dataset.os === os;
    button.classList.toggle('primary', primary);
    button.classList.toggle('outline', !primary);
  }
}

// Asset names carry the version (ALDY_0.1.3_aarch64.dmg), so the direct links come from the latest release.
function pickAssets(release) {
  const find = pattern => release.assets?.find(asset => pattern.test(asset.name));
  return { mac: find(/aarch64\.dmg$/), win: find(/x64-setup\.exe$/) };
}

function megabytes(bytes) {
  return `${Math.round(bytes / 1e6)} MB`;
}

function showRelease(release) {
  const assets = pickAssets(release);
  const labels = { mac: 'Apple Silicon', win: 'x64' };
  for (const button of document.querySelectorAll('a[data-os]')) {
    const asset = assets[button.dataset.os];
    if (!asset) continue;
    button.href = asset.browser_download_url;
    const detail = button.querySelector('[data-detail]');
    if (detail) detail.textContent = `${labels[button.dataset.os]} · ${megabytes(asset.size)}`;
  }
  const version = document.querySelector('[data-release-version]');
  if (version && release.tag_name) {
    // The day in Korea, as on the updates page: GitHub gives the time in UTC.
    const date = release.published_at ? new Date(release.published_at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }) : '';
    const word = { en: 'Version', ja: 'バージョン' }[document.documentElement.lang] || '버전';
    version.textContent = `${word} ${release.tag_name.replace(/^v/, '')}${date ? ` (${date})` : ''}`;
    version.hidden = false;
  }
}

async function loadRelease() {
  if (!document.querySelector('a[data-os]')) return; // pages without download buttons need no release data
  try {
    const cached = sessionStorage.getItem(CACHE_KEY);
    if (cached) return showRelease(JSON.parse(cached));
  } catch { /* private mode or a broken entry: fetch again */ }
  try {
    const response = await fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) return;
    const full = await response.json();
    const release = {
      tag_name: full.tag_name,
      published_at: full.published_at,
      assets: (full.assets || []).map(({ name, size, browser_download_url }) => ({ name, size, browser_download_url })),
    };
    showRelease(release);
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(release)); } catch { /* storage unavailable */ }
  } catch { /* offline or rate-limited: the buttons keep pointing at the release page */ }
}

// Parts of the research page that moved to pages of their own: a link to the old place still ends at the part.
const MOVED = { baekjoon: ['profile-tier', 'engine-versions', 'engine-methods', 'engine-levels', 'placement', 'records', 'set-values'], data: ['catalog', 'reproduce'] };
function followMovedPart() {
  const id = location.hash.slice(1), page = Object.keys(MOVED).find(name => MOVED[name].includes(id));
  if (page && /\/research\/$/.test(location.pathname) && !document.getElementById(id)) location.replace(`${page}/#${id}`);
}
followMovedPart();

function setUpDemo() {
  const video = document.querySelector('[data-demo-video]');
  if (!video) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still) { video.removeAttribute('autoplay'); video.pause(); }
}

function setUpLightbox() {
  const dialog = document.querySelector('[data-lightbox]');
  const image = dialog?.querySelector('[data-lightbox-image]');
  if (!dialog?.showModal || !image) return;
  for (const shot of document.querySelectorAll('[data-zoom]')) {
    shot.addEventListener('click', () => {
      image.src = shot.dataset.zoom;
      image.alt = shot.querySelector('img')?.alt || '';
      dialog.showModal();
    });
  }
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
}

// Marks the part being read in the contents that stay on screen, and keeps that entry in view when they scroll sideways.
function followContents() {
  const toc = document.querySelector('.toc');
  if (!toc) return;
  const links = [...toc.querySelectorAll('a[href^="#"]')];
  const parts = links.map(link => document.getElementById(link.hash.slice(1)));
  let current = null;
  let queued = false;
  const update = () => {
    queued = false;
    const line = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + innerHeight * 0.15;
    const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
    const reached = parts.findLastIndex(part => part && part.getBoundingClientRect().top <= line);
    const link = links[atEnd ? links.length - 1 : reached] ?? null;
    if (link === current) return;
    current?.removeAttribute('aria-current');
    link?.setAttribute('aria-current', 'true');
    current = link;
    const entry = link ? link.offsetLeft - (toc.clientWidth - link.offsetWidth) / 2 : 0;
    if (toc.scrollWidth > toc.clientWidth) toc.scrollTo({ left: entry });
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  document.addEventListener('toggle', queue, true);
  update();
}

// A folded version opens when a link leads to it, from the contents or from another page.
function openLinkedUpdate() {
  const open = hash => document.getElementById(hash.slice(1))?.querySelector('.update > details')?.setAttribute('open', '');
  for (const link of document.querySelectorAll('.toc a[href^="#"]')) link.addEventListener('click', () => open(link.hash));
  addEventListener('hashchange', () => open(location.hash));
  open(location.hash);
}

openLinkedUpdate();
markPrimaryDownload();
followContents();
setUpDemo();
setUpLightbox();
loadRelease();
