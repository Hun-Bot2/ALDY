# solved.ac auth relay (roadmap B11)

Lets ALDY users press "solved.ac로 로그인" without registering their own solved.ac app. The relay holds ALDY's
`SOLVED_AC_CLIENT_SECRET`, exchanges and refreshes user tokens (OAuth 2.0 + PKCE S256), and relays an allowlist of
read-only API calls. It stores nothing and logs no tokens; learner data stays on the user's device.

Status: code and tests only. Not deployed. solved.ac confirmed on 2026-12-13 that this relay is fine and recommended
per-user OAuth login, which the relay already requires (`docs/legal/solved-ac.md`). Before public use: a published
privacy policy (terms 6조), terms of use and a homepage.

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
| `GET /api/v4/...` | allowlist in `worker.mjs` (`me`, `me/tag-progress`, `problems`, `problems/{id}`, `tags`, `classes`, `policies/{slug}`, `users/{handle}` and its `activity/feed`, `activity/days`, `top-problems`, `rating/history`); requires `Authorization: Bearer` |

Every relayed call carries a user token, so it spends that user's solved.ac budget (600 units, 2/s) and the app's
user-token pool (200× the base budget), never the small token-less pool.

## Capacity (estimate, 2026-12-09)

Assumptions: 40% of users active per day; an active user makes ~20 relay requests/day (token refresh 2–3, per solve
problem + feed ≈ 2 × 3 solves, daily sync 4, candidate searches 5), heavy users ~60; a new user's one-time backfill ≤ 500
requests; 10% of users new per day (pessimistic).

| Users | Active/day | Typical req/day | All-heavy req/day | + onboarding req/day | Peak total |
|---|---|---|---|---|---|
| 100 | 40 | 800 | 2,400 | 5,000 | ~7,400 |
| 300 | 120 | 2,400 | 7,200 | 15,000 | ~22,000 |
| 500 | 200 | 4,000 | 12,000 | 25,000 | ~37,000 |

Workers Free allows 100,000 requests/day per account (shared by all Workers on it) and 10 ms CPU per request; a relay
call uses ~1–2 ms CPU (waiting on solved.ac is not CPU). All three cases fit Workers Free on a **separate Cloudflare
account** from learning-lab. Upgrade trigger: sustained > 70,000/day → Workers Paid. Reduce load first by batching
problem lookups through `/api/v4/problems?q=` searches instead of one call per problem.

## Deploy (owner steps — not done by agents)

1. Create a separate Cloudflare account for ALDY; `npx wrangler login` in that account.
2. `cd deploy/solvedac-relay && npx wrangler secret put SOLVED_AC_CLIENT_ID` and `... SOLVED_AC_CLIENT_SECRET`.
3. Optional: add a Workers rate-limiting binding named `RATE_LIMITER` (per-address limit; the code uses it if present).
4. `npx wrangler deploy`; note the `*.workers.dev` URL.
5. Clients: set `SOLVED_AC_RELAY_URL=https://<url>` and `SOLVED_AC_CLIENT_ID` (public). No secret on user machines.

## Checks

`node --test deploy/solvedac-relay/worker.test.mjs` (mocked upstream; no network).
