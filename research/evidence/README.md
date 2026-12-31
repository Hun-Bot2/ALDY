# Evidence behind the README

| Claim | Where to check | Scope |
|---|---|---|
| Concept tag suggestions | [Held-out results](viz/concept-suggest-v3.json), `heldout-3` | Look at `n_single_core`, `A_top5` and `A_ci95`. The unit is a public solution post with one core concept. |
| Time to compute a recommendation | [Timing measurements](viz/latency.json) | Use `cold_phases_runs` and `cold_phases_ms.total_ms`. Each run starts a fresh process. The timer excludes window rendering and sidecar startup. |
| Picks in the target range | [Baekjoon simulation](https://aldy.hun-bot.dev/research/baekjoon/) · [page source](../../site/pages/research/baekjoon.html) | The study counts simulated picks with a solve probability of 30–70%. The page gives the assumptions and sensitivity tests. |

These measurements describe tag suggestions, computation time and recommendation behaviour. They do not establish learning gains.

[Scoring method](MECHANISM.md) · [Release checks](RELEASE-CHECK.md) · [December 14 README audit](README-AUDIT.md)

## Concept suggestion method

**Claim.** For a solve with one core concept, that concept is among the suggester's top 5 in 85 of 97 cases.

**Data**

| Unit | Count | Note |
|---|---|---|
| Posts collected (`korean-solutions-v3/queries.jsonl`) | 167 posts, 45 authors | Public velog solution posts, not app records |
| Posts with official-tag gold | 165 posts, 44 authors | 164 Baekjoon, 1 Codeforces |
| Single-core posts (the Hit@5 denominator) | **97 posts, 32 authors**, 87 distinct problems | All Baekjoon |

- **Collection.** `research/korean_solutions/collect_velog_v2.py` (velog search API, offsets 200–400, authors of v1 and v2 excluded), run 2026-12-13 01:02.
- **Identity.** Stored queries keep author handles and post URLs; nothing is pseudonymized. The data stays in `private-learning/` and is never committed. Public text calls these "public solution posts", never "users".
- **Correction.** `research/korean_solutions/README.md` says "45 authors … 165 items". 45 counts the collected posts; the 165 gold items have 44 authors and the 97 scored posts have 32.

**Gold label**

- Official tags mapped to ALDY concepts: Baekjoon via solved.ac tags (`boj-tags.json`) and `hosted/mastery/solvedac-tag-map.v2.json`; Codeforces via the catalog `concept_map` (approved or ai_reviewed). Code: `research/korean_solutions/eval_shipped_gold.py:9-22`.
- Core = gold minus six generic concepts (implementation, search-enumeration, constructive, sorting, string-processing, arrays-hashing).
- Single-core = exactly one core concept (`eval_shipped.mjs:14`).

**Metric**

- Hit@5 = (single-core posts whose core concept is in the top 5 suggestions) / (single-core posts) = 85 / 97 (`eval_shipped.mjs:17`).
- 95% CI: author-cluster bootstrap, 2,000 resamples over the 44 gold authors, Hit@5 recomputed on each resample's single-core posts, seeded LCG (seed 7, `eval_shipped.mjs:20-27`), 2.5th–97.5th percentiles.

**Leakage and splits**

- The suggester is hand-written keyword rules plus a solved.ac frequency prior (`hosted/mastery/concept-suggest.mjs`). No model is trained.
- Rules were designed on dev-1 (266 posts, 76 authors) and dev-2 (175 posts). Author overlap with v3: 0. Post overlap: 0.
- Problem overlap: 38 of the 97 posts are on problems that also appear in dev-1 or dev-2. Those score 34/38 (0.895); the other 59 score 51/59 (0.864).
- Order: suggester frozen at `6588159` (2026-12-13 00:19), v3 collected at 01:02. `solvedac-tag-map.v2.json` is unchanged since `8c758d2` (2026-12-09).
- The suggester code has not changed since the freeze. The set itself has been scored several times since (v2 vs v3 comparison, the 2026-12-14 rerun, `similar-v3`). Whether results were looked at between runs is not recorded.
- The eval passes the problem's solved.ac level to the suggester, as the app does.

**Result.** A rerun gives byte-identical items, metrics and per-post output. Other rates on the same set: first suggestion is core 0.600; multi-core posts with any core in top 5, 0.939 (33 posts). Memo with concept words 0.901 (81), without 0.750 (16).


## Historical checks

The [December 10 example](viz/why-this-problem.json) illustrates one decision by `aldy-engine-1`. For the scoring method used in the app, see [How ALDY picks a problem](MECHANISM.md).

The earlier [evaluation report](https://github.com/Hun-Bot2/ALDY/blob/2e3d8736dd39f272fb18598a0439b38e846070e0/research/evidence/README.md) records the preview build, alternative baselines and commands for that edition. Its data requirements and timings belong to the earlier run.
