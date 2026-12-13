# CI gates

Every pull request and every push to `main` runs these. `main` accepts a change only when `static` and `regression` pass.

| Job | Runner | Checks | Catches |
|---|---|---|---|
| `static` | Ubuntu | `npm run typecheck --prefix desktop` | type errors in the recommendation and explorer views |
| | | build, then `git diff --exit-code hosted/public` | committed bundles that no longer match `desktop/ui` sources |
| | | `node --test ci/*.test.mjs` | doc links to files that do not exist; engine code importing UI or desktop code; import cycles |
| | | `node ci/long-lines.mjs <base>` (pull requests) | new lines over 200 characters in a changed file |
| `regression` | macOS 15 | `node --test hosted/test/*.test.mjs`, `desktop/test/*.test.mjs`, Python and Rust unit tests | behaviour regressions in the engine, desktop backend, pipeline and native shell |
| | | `node desktop/boj-capture-smoke.mjs` | the capture flow end to end in headless Chrome (fake solved.ac, temp Git repo) |
| | | stage on every run; unsigned Tauri build on `main` and manual runs | packaging breaks |
| `CodeQL` | Ubuntu | JavaScript/TypeScript, Python, workflow analysis; weekly and on demand, not per pull request | injection, path traversal, unsafe workflow patterns |
| Dependabot | GitHub | security updates only; version updates are run by hand when updating | known-vulnerable dependencies |

The `regression` job caches Rust build output (`Swatinem/rust-cache`). Only `main` and manual runs write the cache.

## Release

Pushing a tag `vX.Y.Z` runs `release.yml`. The tag must match `desktop/src-tauri/tauri.conf.json`. The workflow downloads each approved dataset (`DATASETS` in `release.yml`) from the release tagged `dataset-<name>`. It stops if an archive's receipt differs from the committed receipt listed there or if a database hash differs. It then bundles the datasets, builds the macOS dmg and the Windows installer (NSIS `x64-setup.exe`) and opens one **draft** release with both. A person publishes the draft.

A dataset archive holds `<name>.sqlite3` and `receipt.json` at its top level. On a Mac, create it with `COPYFILE_DISABLE=1 tar --no-xattrs -czf <name>.tar.gz <name>.sqlite3 receipt.json`, so it carries no macOS extended attributes. GNU tar on the Windows runner warns about each one. What the datasets may contain is set out in [docs/legal/distribution.md](../docs/legal/distribution.md).

Before bundling, `desktop/release-smoke.mjs` starts the backend as the packaged app does, on a fresh app-data folder and the staged datasets. It checks that the newest catalog and the company lists attach, that Codeforces, AtCoder and LeetCode problems are present, and that `/api/state` and `/api/journal` answer within 3 s. Running `release.yml` by hand with an empty tag builds and smoke-tests both installers on the chosen branch and releases nothing.

Engine-to-UI imports that already exist are listed with their reason in `ALLOWED` in `ci/repo-rules.test.mjs`. The list may only shrink.

Run everything locally before a pull request:

```sh
npm ci --prefix desktop --ignore-scripts && npm run typecheck --prefix desktop && npm run build --prefix desktop
node --test ci/*.test.mjs hosted/test/*.test.mjs desktop/test/*.test.mjs
node ci/long-lines.mjs origin/main
node desktop/boj-capture-smoke.mjs
```
