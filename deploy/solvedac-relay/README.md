# ALDY relay: solved.ac sign-in and recommendation feedback (roadmap B11, docs/product.md R43, R44)

Lets ALDY users press "solved.ac로 로그인" without registering their own solved.ac app. The relay holds ALDY's
`SOLVED_AC_CLIENT_SECRET`, exchanges and refreshes user tokens (OAuth 2.0 + PKCE S256), and relays an allowlist of
read-only API calls. It counts each account's use and refuses past the limit; tokens and searches are neither stored nor
logged, and learner data stays on the user's device.

It also takes the recommendation feedback a learner chose to send (R44): one month at a time, after a preview in the app.

Status: deployed on 2026-12-17 at `https://aldy-relay.hun-bot.workers.dev`, with feedback, the daily clean-up and the blocking
rules; the `aldy-feedback` tables come from `migrations/0001_feedback.sql`. **Not deployed yet:** bundle version 2 and
`migrations/0002_feedback_rows.sql` ([plan](#bundle-version-2-and-migration-0002)). solved.ac confirmed on 2026-12-13 that this relay is fine and recommended per-user OAuth login, which
the relay already requires (`docs/legal/solved-ac.md`). Before public use: the published privacy policy 1.1 (terms 6조).

## Flow

```
desktop/CLI ── opens ──► solved.ac/oauth/authorize (client_id, PKCE challenge, redirect http://localhost:4782x/…)
desktop/CLI ◄─ code ──── browser redirect to the loopback listener
desktop/CLI ── code + verifier ──► relay /oauth/token ── + client secret ──► solved.ac
desktop/CLI ── Bearer user token ──► relay /api/v4/<allowlisted GET> ── + app credentials ──► solved.ac
```

The redirect URI is the user's own `localhost` listener, not the relay, so the relay needs no public callback URL.

## Routes

| Route | Purpose |
|---|---|
| `GET /health` | liveness |
| `POST /oauth/token` | `authorization_code` (code, redirect_uri in `REDIRECT_URIS`, code_verifier) or `refresh_token`; nothing else |
| `POST /oauth/revoke` | sign out (`token`) |
| `GET /config` | public client ID and the limits |
| `GET /usage` | what this account has left |
| `GET /api/v4/problems`, `/api/v4/problems/{id}` | the only relayed calls; require `Authorization: Bearer` |
| `POST /contribute` | one month of feedback (`hosted/core/contribution.mjs` checks every field; anything else is refused) |
| `POST /contribute/withdraw` | deletes everything a participant sent (participant id + its secret) |
| `GET /admin/accounts`, `GET /admin/contributions`, `POST /admin/{block,unblock,forget,pause}` | owner only (`ADMIN_TOKEN`); 404 when no token is set |

Every relayed call carries a user token, so it spends that user's solved.ac budget (600 units, 2/s) and the app's
user-token pool (200× the base budget), never the small token-less pool.

## Limits (docs/product.md R43)

The numbers are in `hosted/core/relay-limits.mjs`, shared with the app. `ledger.mjs` is one Durable Object with SQLite:
it takes the units before a request goes out, so parallel requests cannot pass the limit.

| What | Limit | Then |
|---|---|---|
| One account | 500 units saved up, 60 added at 00:00 KST | 429 `ALDY_USER_LIMIT` |
| 20 refused requests in a day | blocked 1 day, then 7 days, then until lifted | 403 `ALDY_ACCOUNT_BLOCKED` |
| The whole app, one day | 30,000 units or 10,000 requests | 429 `ALDY_APP_LIMIT` |
| One address or sign-in, one minute | 120 requests; 10 token exchanges | 429 `RELAY_RATE_LIMITED` |

Workers Free allows 100,000 requests and 100,000 SQLite row writes a day. A request writes 3 rows, so 10,000 requests use
a tenth of one and a third of the other. A blocked account's requests write nothing. Over a free limit Cloudflare returns errors; it does not bill.

Stored for 30 days after the last use: solved.ac account number and handle, requests and units per day, refusals, blocks.
A block that has not ended is kept until it does. A hash of the sign-in token is kept for one hour.

## Feedback (R44)

`contributions.mjs` stores into D1 (binding `FEEDBACK`, database `aldy-feedback`). One row per participant and month: sending
a month again replaces it, so a retry never doubles. The participant is a random id made on the learner's computer with a
secret of its own (only its SHA-256 is stored). An account is checked once, when the
participant is made, and kept as `github:<number>` or `solvedac:<number>` (no handle, no address). After that the secret alone
sends. solved.ac: the sign-in the relay already carries. GitHub: the relay runs the device flow with a GitHub App that has no
permissions (`GITHUB_FEEDBACK_CLIENT_ID`); the app's own GitHub token can write repositories, so it is never sent here and the
relay refuses anything that looks like one. Withdrawal needs only the secret and deletes the account with the rows. A request by e-mail after the app folder is gone:
`node deploy/solvedac-relay/admin.mjs forget-feedback github:<number>`. Only finished months (Asia/Seoul) are taken.
Feedback runs apart from sign-in: its own database, limiter (`FEEDBACK_LIMITER`) and key (`FEEDBACK_KEY`, for the keyed
hash in each day's count), routed before the sign-in limits.

| Route (POST) | |
|---|---|
| `/contribute/account` | participant + a solved.ac sign-in: ties the account |
| `/contribute/github/start`, `/contribute/github/finish` | GitHub's device flow; 503 `GITHUB_OFF` without the client ID |
| `/contribute` | one month, with the participant's secret |
| `/contribute/withdraw` | deletes everything of the participant |

A cron trigger deletes what is past its period every day at 03:20 in Korea (`clean` in `worker.mjs`), so the privacy policy
holds even when nobody uses the relay. Older versions are not reachable (`preview_urls: false`).

Failures are logged as route name, status and code (Workers Logs, 7 days). Request logs stay off: they keep addresses and
searches. D1's Time Travel can restore any minute of the last 7 days on the free plan, so deleted rows are gone for good after that.

| What | Limit |
|---|---|
| Rows in one month | 600 (the app keeps the earliest) |
| Size of one bundle | 448 KiB |
| Bundles a day, one account | 12 |
| Bundles a day, whole app | 500 |
| Kept | until withdrawal, at most 730 days |
| One address, one minute | 10 sends or withdrawals |

A bundle writes 6–7 rows, so 500 a day stay far under D1's free 100,000 row writes.

### Bundle version 2 and migration 0002

Written 2026-12-24, after the owner asked for the SQL that the Baekjoon engine needs. Not deployed.

**Why.** Everything that is measured about `boj-lane-v4` comes from Codeforces and AtCoder. Its largest unmeasured values need
Baekjoon records in which problems that were not solved are kept. Version 1 could not
hold them: a problem that was not solved arrived as "no result".

| New in a row | What it settles |
|---|---|
| first result `solved` / `not_solved`, its day and minutes | the slope of the solve chance on Baekjoon (0.45 today, from Codeforces); solving time by tier |
| the level the engine gave before the result, its error, the marked results behind it | whether a problem at the estimated level is solved half of the time; whether the error is as large as the engine says |
| where the level started (survey, past solves, placement test) with 0 marked results | how wrong a start level is (2.7 levels assumed) |
| `solved_after_days`, review step | whether the review days (next day, three days later) bring a solve |
| `skipped`: passed over as too hard ("어려워서 넘길래요", R54), the days after the recommendation and the timer's minutes | how much easier the recorded problems are than the recommended ones; whether a skipped problem is one the learner could not solve |
| engine `boj-lane-v4` instead of the plan's name | not mixed with `boj-lane-v3`. The first v4 (v0.1.7) has the same name: notice 3 is asked only from v0.1.8, so its picks can be in a bundle for the day of consent only |

Still not known from it: how many problems the learner tried and left without a record. A row without a result and without a
skip says only that nothing was recorded. A skip is never counted as "not solved": it has columns of its own
(`skipped_after_days`, `skipped_minutes`), and `alone` does not read them.

**The migration adds views, no table.** The rows are already in `bundle.payload`. A table would write up to 600 more rows a
bundle, 300,000 on a full day against D1's free 100,000, and would need its own deletion on withdrawal and after two years.
`feedback_row` is one line per recommended problem in both versions; `baekjoon_result` is what the engine is checked on.
Nothing stored changes, and `DROP VIEW` undoes it.

**Order** (each step asked for separately):

1. Publish privacy policy 1.2 at least 7 days before it takes effect (announced 2026-12-27, in effect from 2027-01-03); the guide's FAQ goes
   out with the homepage of v0.1.8.
2. `npx wrangler d1 migrations apply aldy-feedback --local`, then `wrangler dev --local`: send a version 1 and a version 2
   bundle, read both views, withdraw, and see them empty.
3. On 2027-01-03 (Asia/Seoul) or later, because the policy says that nothing of version 2 is received before:
   `npx wrangler d1 migrations apply aldy-feedback --remote`, then `npx wrangler deploy`. Apps already installed go on sending
   version 1.
   Deploy from a commit whose `hosted/core/contribution.mjs` has the start `codeforces_rating` (`boj-lane-v4`): one row with a value
   the relay does not know refuses the whole month (`checkBundle`). The value stays on the list when the engine changes.
4. The app (v0.1.8) may be out before the relay. A month can be sent from 2027-01-01; until step 3 is done the relay refuses version 2 (400),
   the app says that sending did not work, and the month can be sent later.

Learners who joined under notice 2 are asked again before anything of version 2 is offered (`FEEDBACK_NOTICE_VERSION` 3).

## Owner's view

```
node deploy/solvedac-relay/admin.mjs list
node deploy/solvedac-relay/admin.mjs block <handle> [days]
node deploy/solvedac-relay/admin.mjs unblock <handle>
node deploy/solvedac-relay/admin.mjs forget <handle>  # deletes a user's records on request
node deploy/solvedac-relay/admin.mjs pause      # stops all relaying at once; resume turns it on
node deploy/solvedac-relay/admin.mjs contributions  # participants, bundles and rows per month, Baekjoon results and how many were not solved (counts only)
```

To study the feedback, export it: `npx wrangler d1 export aldy-feedback --remote --output feedback.sql` (keep the file out of
Git, like `private-learning/`).

Reads `SOLVED_AC_RELAY_URL` and `RELAY_ADMIN_TOKEN` from `.env`.

## Deploy (owner steps — not done by agents)

1. Create a Cloudflare account only for ALDY, on the Workers Free plan, and pick its `workers.dev` subdomain (shown as
   `aldy-relay.hun-bot.workers.dev`). Not the hun-bot.dev account: refused requests also count towards the free 100,000 a day,
   so one flood would stop learning-lab and kiku too. Then `npx wrangler login`, and check with `npx wrangler whoami`.
2. `cd deploy/solvedac-relay && npx wrangler secret put SOLVED_AC_CLIENT_ID`, then `SOLVED_AC_CLIENT_SECRET` and `ADMIN_TOKEN`
   (at least 32 random characters, for example `openssl rand -hex 32`; the same value goes to `.env` as `RELAY_ADMIN_TOKEN`).
3. `npx wrangler deploy`; then open `/health` at the address it prints. The relay answers 503 if a limit binding is missing.
4. Check the CPU time of real requests in the Cloudflare dashboard: the free plan allows 10 ms.
5. Set `RELAY_URL` in `hosted/local-start-point.mjs` and release. In development, `SOLVED_AC_RELAY_URL` does the same.
6. Feedback: `npx wrangler d1 create aldy-feedback`, put the printed `database_id` in the `d1_databases` entry of
   `wrangler.jsonc` (binding `FEEDBACK`), `wrangler secret put FEEDBACK_KEY` (32+ random characters), and deploy again.
   Tables come from `migrations/`:
   `npx wrangler d1 migrations apply aldy-feedback --remote` before each deploy that adds a file there.
7. GitHub check: register a GitHub App with no permissions, no webhook, "Enable Device Flow" on and "Any account", and put its
   client ID in `vars.GITHUB_FEEDBACK_CLIENT_ID`. Not the app of the desktop sign-in: that
   one can write repositories, and its tokens must not come here. No client secret is needed.

## Try it on this computer

`node deploy/solvedac-relay/local.mjs` runs the same worker on 127.0.0.1 with your own app key from `.env`; start the app with
`SOLVED_AC_RELAY_URL=http://localhost:8787`.

## Checks

`node --test deploy/solvedac-relay/worker.test.mjs hosted/test/relay-app.test.mjs hosted/test/contribution.test.mjs` (mocked
solved.ac, the ledger and D1 on node:sqlite; no network). On 2026-12-17 the same worker also ran under
`wrangler dev --local` (the real Workers runtime on this computer): spending, blocking and the owner commands worked; with a local D1, a month was stored, sent again (replaced, 600 rows),
refused with an extra field, a wrong secret or over the size, and deleted on withdrawal.
