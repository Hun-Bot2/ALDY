# ALDY homepage

The page that introduces the app and links the installers: <https://aldy.hun-bot.dev>. Plain HTML, CSS and one script; no framework and no dependencies.

| File | What |
|---|---|
| `pages/index.html` | Home: what the app is, demo, flow, screens, summary of the method, install steps |
| `pages/guide.html` | Guide for new users: survey, repository, solved.ac key, first solve, common questions. The app opens it (docs/product.md R40) |
| `pages/research.html` | How picks are made, score formulas, catalog sizes, the three README results with their checks, reproduction |
| `pages/privacy.html`, `pages/terms.html` | Privacy policy and terms of use (docs/product.md R28) |
| `pages/en/`, `pages/ja/` | The same five pages in English and Japanese |
| `layout.mjs` | Head, header (with the language links) and footer shared by every page, in each language |
| `styles.css`, `main.js` | Styles and behaviour. The contents (`.toc`) of the guide and research pages follow the reader: a rail on the right, or one line under the header below 1100px. Chrome is neutral ink, as in the app |
| `build.mjs` | Wraps each page in the layout, copies the README assets the pages show, and checks the result |
| `downloads.mjs` | Draws the line under the README's download buttons. `count` runs when the site is published: it adds the installer downloads of every version and writes `/badge/downloads-<lang>-<theme>.svg`. To refresh the number without a change, run the Homepage workflow by hand. `home docs/assets` redraws the homepage button |
| `media/` | The two README demo GIFs as MP4 (about 0.5 MB each instead of 3 MB) with their first frames |
| `fonts/` | Pretendard cut down to the characters on the pages; `glyphs.txt` lists them. Pretendard has no kana or kanji, so Japanese text uses the visitor's Japanese system font |
| `subset-font.mjs` | Rebuilds the font subset |
| `og.html`, `og.png` | Link preview image (1200×630) and its source |

Korean pages are served at `/`, `/guide/`, `/research/`, `/privacy/` and `/terms/`, English ones under `/en/` and Japanese ones under `/ja/` (`/en/privacy/`, `/ja/terms/`). These addresses are linked from the app, the README and platform registrations, so keep them. Inside a page, write `%ROOT%` in front of an address from the site root (`%ROOT%assets/flow-en.png`) and `%HOME%` in front of another page of the same language (`%HOME%privacy/`). Line breaks inside a Japanese sentence are joined when the page is built, so the sources can keep short lines.

The privacy policy and terms in English and Japanese are translations; each says that the Korean text applies where they differ. Change all three together and keep the effective date and version the same.

## Preview

```sh
node site/build.mjs                      # writes site/dist (not committed)
python3 -m http.server 4791 -d site/dist # open http://127.0.0.1:4791
```

The download buttons read the latest release from the GitHub API in the visitor's browser, so a new release needs no change here. Without JavaScript, or when the API does not answer, they open the latest release page.

## When something changes

- **Text**: edit the page in `pages/` and its English and Japanese versions, then run `node site/build.mjs`. If it reports characters missing from the font, run `node site/subset-font.mjs` (needs `pip install fonttools brotli`) and commit `fonts/`.
- **Demo videos**: after replacing a README GIF, convert it again.

  ```sh
  for g in baekjoon codeforces; do
    ffmpeg -y -i docs/assets/demo-$g.gif -movflags +faststart -pix_fmt yuv420p -c:v libx264 -preset slow -crf 27 -an site/media/demo-$g.mp4
    ffmpeg -y -i docs/assets/demo-$g.gif -frames:v 1 -q:v 4 site/media/demo-$g.jpg
  done
  ```

- **Link preview**: edit `og.html`, then render it with headless Chrome.

  ```sh
  chrome --headless=new --hide-scrollbars --window-size=1200,630 --allow-file-access-from-files \
    --screenshot=site/og.png "file://$PWD/site/og.html"
  ```

- **Figures and screenshots** come from `docs/assets/` and `branding/`; the list is `FILES` in `build.mjs`. Each language shows its own `flow-<lang>.png` and `*-<lang>-light.svg`; the screenshots and videos show the Korean app.
- **Numbers and method** on `research.html` follow `research/evidence/README.md`, `research/evidence/MECHANISM.md` and `docs/legal/distribution.md`. The page shows only results the owner has reviewed and published in the README; other studies under `research/` stay off the site until the owner has written them up.
- **Privacy policy and terms**: they describe what the released app and this site do. Before the app starts sending anything to a server run by ALDY (for example the solved.ac relay), change the policy first, raise its version and date, and keep the earlier text reachable through the commit history the page links to.

## Deployment

`.github/workflows/pages.yml` builds and publishes the site from the public repository on a push to `main` that touches the site or the assets it shows. Repository settings: Pages with source "GitHub Actions" and custom domain `aldy.hun-bot.dev` (also `DOMAIN` in `layout.mjs`, used for canonical addresses); DNS: a `CNAME` record `aldy` → `hun-bot2.github.io`, not proxied.

The Baekjoon Online Judge logo is not on this page. The permission recorded in [docs/legal/boj-terms-2026-12-09.md](../docs/legal/boj-terms-2026-12-09.md) covers the README and the app; the page names the source in text with the not-affiliated sentence.
