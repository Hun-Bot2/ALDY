# ALDY — Algorithm Daily (desktop)

Repository target: [Hun-Bot2/ALDY](https://github.com/Hun-Bot2/ALDY). Release tag
and uploaded asset names must be verified before linking an installer. App identifier:
`dev.hun-bot.aldy` (app data folder and keychain service).

The existing learning engine is retained. Company preparation is implemented in `hosted/`; desktop repository/editor tools
are executable through the loopback development adapter. Tauri under `src-tauri/` is the selected native shell by user decision (ADR 009). Node runtime helpers live in `runtime/`; Electron source, dependencies and packaging have been removed. This remains an unsigned development app, not a certified release.

## Run the tools preview

Requires Node 26.8.1 with built-in SQLite and system Git. Python 3 and a C++ compiler are detected when running code.

```sh
npm ci --prefix desktop --ignore-scripts
npm run build --prefix desktop
node desktop/dev.mjs
```

The command prints the loopback URL. It creates a separate learner database in the OS app-data directory
(`~/Library/Application Support/dev.hun-bot.aldy` on macOS, `%APPDATA%\dev.hun-bot.aldy` on Windows).
Use `DESKTOP_APP_DATA=/absolute/new/directory node desktop/dev.mjs` for an isolated preview.
The development catalog root is the existing private mastery directory, attached read-only. A fresh learner selects the
newest available catalog automatically. The tools panel can explicitly select another version.
Do not launch a candidate against real learner data for tests.

Open the existing workspace or use **코드 · 실행 · 기록**:
connect/create/clone a repository; open today's log or add a problem; edit in CodeMirror; save; write the result in the log;
review the diff; commit selected paths. Only local commits feed ingestion. Push is an explicit separate action.
An imported solution must exist in the catalog before the engine accepts a daily log entry. Conflicting rows are rejected
before saving. A successful commit with failed ingestion remains a successful commit; retry ingestion rather than commit.

Drafts persist in app data independently of repository saves. The Code Workspace has no run/test controls since 2026-11-03
(record-centric: problems are solved on the platforms). The backend `run` command and the Windows Job Object helper below are kept
for compatibility only; runs are not sandboxed and macOS memory is not enforced:

```sh
cargo build --release --manifest-path desktop/native-runner/Cargo.toml --locked
```

Set `MASTERY_NATIVE_RUNNER` to the absolute `.exe` path during Windows development. Packaged candidates must ship it.

## Existing learner data: explicit first-run copy

Before launching against a **new** app-data directory, explicitly copy the existing database:

```sh
node desktop/import.mjs --source /absolute/source.sqlite3 --app-data /absolute/new/app-data --confirm
```

This uses a read-only SQLite connection and `VACUUM INTO` for a WAL-consistent snapshot. It refuses an existing destination.
It never runs migrations on or modifies the source. The explanation cache and catalogs are separate; this command copies
only the learner database. Tauri includes a new/copy/cancel dialog and file picker; actual interactive copy acceptance still needs an installed-app check.

## Validation

```sh
node --test hosted/test/*.test.mjs
python3 -m unittest discover -s tests -v
python3 -m unittest discover -s pipeline/company -t . -v
node --test desktop/test/*.test.mjs
cargo test --manifest-path desktop/native-runner/Cargo.toml --locked
node desktop/boj-capture-smoke.mjs
```

The browser smoke (`boj-capture-smoke`, also the `aldy-smoke` skill) uses Chrome and only authored fixtures, temporary solution repos and temporary learner databases.
Socket-based tests need loopback access. Candidate shell lifecycle/credential tests have their own package commands.

## Stage unsigned candidates

Build the UI first, then stage only allowlisted runtime sources and the pinned Node executable:

```sh
node desktop/package-stage.mjs --output desktop/stage --node-binary /path/to/portable/node
```

Use the matching official Node26.8.1 standalone release and verify its publisher SHA-256 before staging.
Homebrew Node can depend on external `libnode`; the stager rejects it. The runtime license must be adjacent to the official
installation and is copied into the bundle. Runtime download provenance is recorded in the historical desktop-readiness receipts (git tag `archive/specs-2026-12-08`).
To include private, reviewed dataset versions, add explicit `--dataset /path/to/catalog-vN` and
`--dataset /path/to/company-vK`. Only the database and aggregate receipt are copied, with hash verification.
Never archive a repository root. Stage output, dependencies, compiled helpers and installers are ignored by Git.
`DESKTOP_PACKAGED=1` copies shipped datasets into app data with hash verification; existing immutable versions are never
replaced. See the Tauri commands below for unsigned builds. Distribution considerations still require user review.

## macOS DMG

Run `npm run package:dmg --prefix desktop/src-tauri` in a logged-in macOS session. It writes
`desktop/src-tauri/target/release/bundle/dmg/ALDY_<version>_aarch64.dmg`, whose window shows ALDY beside an Applications
shortcut for drag-to-install (`desktop/dmg-finalize.sh`, run by that script, removes the hidden volume-icon file). Without a Finder session (CI, SSH) that step times out; there, run `npm run package` and then
`desktop/package-dmg.sh`, which writes a plain `ALDY-macos-arm64.dmg` with the same two items. A Windows `.exe` (NSIS,
`npm run package:windows`) must be built on Windows with the Windows Node runtime and native runner helper.

## GitHub sign-in (one-time maintainer setup)

The app signs in with GitHub's device flow, which needs a public client ID (there is no secret):

1. github.com → Settings → Developer settings → GitHub Apps → New GitHub App.
2. Name `ALDY Desktop`, homepage `https://aldy.hun-bot.dev`, webhook off, **Enable Device Flow** on, token expiry on.
3. Repository permissions: **Contents: Read and write** only (Metadata: Read-only comes with it). Never Administration: it can
   delete repositories. Installable on any account.
4. Put the Client ID (`Iv…`) in `desktop/src-tauri/github-client-id.txt`, or set `ALDY_GITHUB_CLIENT_ID` for one build. The
   app's page address is `REPOSITORY_ACCESS` in `desktop/ui/tools.mjs`.
5. Rebuild the app. The learner signs in, then picks the repositories ALDY may write on GitHub's page.

Access tokens last 8 hours and are refreshed by the native shell without a client secret (`src-tauri/src/auth.rs`). This app is
not the one the relay uses to check feedback accounts (`deploy/solvedac-relay/README.md`), which has no permissions.

Without a client ID, cloning by HTTPS URL and push still work through the computer's own Git credentials.

## Open release gates

Final Rust/system ownership; broader native lifecycle and first-run acceptance;
Windows-host execution; installed-app end-to-end checks; signed installers and update installation. Native GitHub login
requires the registered GitHub App client id (see above). Certificates, account registration and final distribution review are user work.
A checked-in CI workflow is not a remote green run. An unsigned candidate is not a release.
CI currently targets macOS only (`macos-15`); Windows CI is deferred while Windows build commands and portability fixes remain available.

## Signed update staging

A channel is off until `DESKTOP_UPDATE_PUBLIC_KEY` (Ed25519 PEM), `DESKTOP_UPDATE_ORIGIN` (HTTPS origin) and
`DESKTOP_UPDATE_MANIFEST_URL` are configured. The tools UI verifies a manifest, then explicitly downloads a newer matching
artifact. Signatures, platform/architecture, bounded size and SHA-256 are verified; files are staged without installation.

The publisher's offline command is `node desktop/sign-update.mjs --artifact <file> --version <major.minor.patch>
--platform <darwin|win32> --arch <arm64|x64> --url <https URL> --private-key <private PEM file> --output <new manifest>`.
Keep private keys outside the repo. Native installer handoff and signed update activation remain release integration work.

## First-run close regression

Tauri first-run choices are now in an owned app window. Closing it or choosing cancel exits the app; native file selection
and copy confirmation belong to that window. The startup worker cannot reopen the app after exit. Native verification:
`node desktop/onboarding-smoke.mjs --binary <packaged Tauri executable>`. See iteration-6.md for scope and receipts.

## Tauri build and measurement

After staging:

```sh
npm ci --prefix desktop/src-tauri
npm run package --prefix desktop/src-tauri
# Windows host: npm run package:windows --prefix desktop/src-tauri
cargo test --manifest-path desktop/src-tauri/Cargo.toml --locked
node desktop/measure.mjs --executable "/absolute/path/to/app/executable" --app-data /absolute/new/test-data --seconds 2
```

Only stage reviewed datasets explicitly; no real learner data belongs in packages or fixture tests. The measurement tool defaults to Tauri. Packaged runtime files preserve credential isolation and shutdown handling.

## Display name

The app is now **ALDY (Algorithm Daily)**. Open the current macOS build with:

```sh
open "desktop/src-tauri/target/release/bundle/macos/ALDY.app"
```

On first start, 0.1.0 copies app data from the pre-0.1.0 identifier `local.algorithm-mastery.da0.tauri`; the old folder stays in place.

Secrets (GitHub token, solved.ac client key) live in one keychain item, service `dev.hun-bot.aldy`, account `credentials` (`src-tauri/src/credentials.rs`). The native shell reads it at most once per app session and keeps it in memory; the Node engine asks for a value over its stdio pipe (`{"type":"credential-request"}` → `{"type":"credential"}`) and never touches the keychain. The learner engine is a child of that Node process, so it asks its parent over Node IPC and only for the solved.ac key (`hosted/parent-credentials.mjs`, `desktop/test/engine-credentials.test.mjs`). On macOS an item made by an app without an Apple team ID is tied to the code hash of the build that made it, so: a fresh install and restarts of the same version ask nothing; after an update macOS asks once (항상 허용 keeps it for that version; only a Developer ID removes this); a read that is denied is not retried until the user presses 다시 확인, signs in or saves a key. Coming from 0.1.0, the two per-key items are read once and copied; they are never deleted, because deleting another build's item costs two more approvals each.
