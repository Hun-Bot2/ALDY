# Evidence behind the README

This folder holds the data, scripts and limits behind every number in the product README (ko, en, ja). Audited on 2026-12-14 at research HEAD `29fb0ac`. No research code or raw data was changed for this audit.

## Summary

| Result | Value | README | Why |
|---|---|---|---|
| Concept suggestion Hit@5 | 85/97 = **0.876**, 95% CI [0.808, 0.947] | Shown | Reproduced exactly; collected after the rules were frozen |
| Recommendation latency | median **348.9 ms**, p90 393.5 ms | Shown | Measured on the current code |
| One real pick | 0.967 vs 0.907 (15 tied) | Shown | App's saved plan equals a recompute |
| Cross-platform picks | engine-1 **0.320** vs random **0.088** | **Withheld** | Reproduced exactly, but the baseline is not a fair control (see below) |
| Concept search related-v2 | 0.641 (105 of 129 sources) | Withheld | CLI only, not in the app; baseline not difficulty-matched |
| Reason audit, input and encoder ablations, goal G simulation | see `viz/*.json` | Withheld | Internal consistency, development sets or simulation |

- All values are offline. None measures learning gains or rating gains.
- The README describes `main`. Differences from the 2026-12-12 preview build are in [Deployment](#deployment).

## 1. Concept suggestion: Hit@5 0.876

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

## 2. Cross-platform picks: 0.320 vs 0.088 (withheld)

**Claim tested.** For a solved Baekjoon problem, how many of the top 3 Codeforces candidates share its core concept.

**Setup** (`research/korean_solutions/eval_similar.mjs`)

- **Sources.** The 165 gold posts of §1 minus those with empty core: 130, of which 129 are Baekjoon (34 authors). The one Codeforces source is reported separately.
- **Learner record.** One synthetic solved row per source (2026-12-09, Result 1, 30 min, Review 0). Its concepts are the memo's ★ suggestions (`suggestConcepts`, frequency fills removed), tagged `suggestion_confirmed`. 12 memos give no concept.
- **engine-1.** `planEngine1` with `defaultConfig` weights, `transfer_platforms: ['codeforces']`, purpose fixed to `contest`, solved.ac tier as ability prior; top 3 of `recommendation_candidates`. Always returns 3.
- **Random.** `randomBand` (l.62-70): Codeforces, recommendable, at least one trusted concept, difficulty within ±200 of `ratingPriorFromLevel('codeforces', level)`. 3 draws without replacement, once per source, LCG seed 11.
- **related-v2.** Concept search from the ★ concepts; returns 3 or 0 picks.
- **Hit.** A pick shares at least one non-generic trusted concept with the source's official core. Neither method sees the source's official tags (`hiddenCatalog` sets `tags: []`).

**Formula and raw counts.** Per source, precision@3 = hits / returned picks; the value is the mean over sources that returned picks.

| Method | Hits / picks | Sources | Precision@3 |
|---|---|---|---|
| engine-1 | 124 / 387 | 129 | 0.3204 |
| Random | 34 / 387 | 129 | 0.0879 |
| related-v2 | 202 / 315 | 105 | 0.6413 (0.522 if the 24 empty sources count as 0) |

- engine-1 − random: paired mean over sources 0.23256 = 0.32041 − 0.08786, 95% CI [0.132, 0.353]. The displayed 32.0% − 8.8% = 23.2 points differs from 0.233 only by rounding.
- related-v2 − random: 0.559 [0.419, 0.709] on its 105 sources (random 0.0825 there).
- CI: paired author-cluster bootstrap over 34 authors, 2,000 resamples, percentiles. The earlier label "n 129" counts sources, not independent units. A 10,000-resample recompute agrees (engine-1 [0.127, 0.336], related-v2 [0.413, 0.697]).
- A rerun (4.5 s) is byte-identical to the stored `similar-v3.json`.

**Why it is withheld from the product README**

1. **The band is coarse.** Bronze V–Gold III all map to centre 600, so 111 of 129 sources get the same band (effectively CF 800). Difficulty roughly matches (median 800 for both; mean 850 vs 876; 357/387 engine-1 picks fall in the band), but only at this coarse level.
2. **The eval is not the app's daily pick.** Codeforces only (the app adds AtCoder), purpose fixed to contest, and a one-row learner record.
3. **Picks are concentrated.** engine-1 gives 59 distinct problems over 387 picks (one appears 28 times). 205/387 engine-1 picks carry only generic concepts and cannot hit (random: 180).
4. **One random draw.** Sensitivity to the seed is untested.
5. **No stronger baseline.** The repository has no non-random reference (same difficulty and same concept, popularity). related-v2 is not difficulty-matched (median 1000; 115/315 picks in the band), so its gap mixes concept and difficulty.
6. **Possible memo leakage.** 4 memos contain "분류" (classification); whether they copy solved.ac tags is unchecked.

**What 0.320 does not mean.** It is not a success rate or a learning effect. engine-1 ranks by difficulty fit, information, learning need, review need, concept link to records and, with a goal, G. It does not target same-concept retrieval. Which components produced the 0.320 was not measured, and is not inferred here.

**Proposed follow-up (not run).** Repeat random draws over many seeds; draw the random baseline from engine-1's own candidate pool matched per pick on difficulty; add a same-difficulty, same-★-concept baseline; run with AtCoder and the app's survey purpose. Each needs a scoped task.

## 3. Recommendation latency

| Measure | Script | Median | p90 | Runs |
|---|---|---|---|---|
| Phases, total (README) | `phases.mjs` | 348.9 ms | 393.5 ms | 20 |
| – load engine | | 16.7 | 18.7 | |
| – read record DB | | 2.4 | 2.7 | |
| – load problem catalog | | 310.8 | 353.5 | |
| – engine scoring (first call) | | 20.5 | 22.7 | |
| Whole view (cross-check) | `latency.mjs` | 351.1 ms | 377.3 ms | 20 |
| Concept suggestion per solve | `eval_shipped.mjs` | 0.086 ms | 0.151 ms | 165 posts |

- Apple M4 Pro, Node v26.8.1, fresh process per run, copy of the installed app's learner DB (15 solve records), catalog-v4 (24,303 problems), current research code.
- 348.9 ms = 0.349 s. Window rendering and sidecar start-up are not included. More records will add mastery time.

## 4. One real pick (`viz/why-this-problem.json`)

- The plan the installed app saved on 2026-12-10, policy `aldy-engine-1`, τ = 0.70, no goal (no G).
- Rank 1 `atcoder:arc177_a`: D 0.4843 + I 0.1176 + C 0.1651 + F 0 + K 0.2 = 0.9669, solve chance 0.722.
- Ranks 2–16 tie at 0.9067 (e.g. `codeforces:1148A`, solve chance 0.407). Gap 0.060; rank 1 leads on D by +0.194 and trails on I by 0.133.
- The saved plan and a recompute with the current code give the same order and scores.
- The public JSON keeps only counts of the learner's records; problem keys, dates, memos and account data are removed (owner decision, 2026-12-14). The raw file stays in `private-learning/evidence-v1/viz/`.

## Figures and legend

- `figures.py` draws the 15 figures (5 × ko, en, ja) from `viz/*.json`; bar lengths are linear in the value. The README shows the mechanism figure; the homepage (`site/`, public repository) shows the Korean result figures.
- Factor colours and names are the app's own: `desktop/ui/recommendation/model.ts` (`terms`, engine-1 `studyLabels`, the G factor) and `desktop/ui/locales/{en,ja}.json`.

| | Colour | ko | en | ja | Weight |
|---|---|---|---|---|---|
| D | #4E79A7 | 난이도 적합도 | Difficulty fit | 難易度の適合度 | 0.5 |
| I | #F28E2B | 정보량 기준 | Information criterion | 情報量の基準 | 0.3 |
| C | #E15759 | 학습 필요성 | Learning need | 学習の必要性 | 0.2 |
| F | #76B7B2 | 명시적 복습 필요 | Explicit review need | 明示的な復習の必要 | 0.3 |
| K | #59A14F | 기록과의 개념 연결 | Concept link to records | 記録との概念のつながり | 0.2 |
| G | #B07AA1 | 목표 대회 대비 부족 개념 | Concepts short of the goal contest | 目標コンテストに対して不足している概念 | 0.5 |

- Weights: `hosted/mastery/engine.config.json:9`; `GOAL_WEIGHT` in `engine-1.mjs:62`. Every component is in [0, 1] (G is priority / top priority, `goalContext`), so the maximum score is 1.50, or 2.00 with G.
- The app has no en/ja strings for the engine-1 C, F, K labels (`studyLabels` is Korean only); the en/ja names above are this document's translations.
- `retrieval-benchmark-*.svg` is kept for this document only:

<p align="center"><img src="../../docs/assets/evidence/retrieval-benchmark-en-light.svg" alt="engine-1 0.320 vs random 0.088, research comparison" width="100%"></p>

## Deployment

| Item | 2026-12-12 preview (`48ea72a`) | 0.1.0 (built from `main`) |
|---|---|---|
| Engine | aldy-engine-1 | aldy-engine-3 (Review 1 = AI/search-helped solve in the ability estimate) |
| Criteria and weights | D, I, C, F, K (same weights and labels) | + G when the survey has a target rating and date |
| Concept suggestion | concept-suggest-v1 | concept-suggest-v3 |
| Pick reason | fixed sentence | `reason_factors` or a tie statement |
| related-v2 | none | CLI `related` only |

- The preview build was distributed from the earlier public repository, removed on 2026-12-14. 0.1.0 is the first release of the recreated repository.

## Other results (not in the README)

| Result | Status | Value | Source |
|---|---|---|---|
| Reason audit (76 dev-set learners) | internal consistency | record claims true 0.18 → 1.00; 22/76 exact ties | `eval_reasons.mjs` → `viz/explanation-audit.json` |
| Input representation | development set | memo MRR 0.375 vs code 0.145 (CF) | `run_h18.py` → `viz/ablation.json` |
| Encoder choice | development set | Qwen3 R@10 0.260 vs Gemma 0.149 | `research/encoder_choice` → `viz/ablation.json` |
| Concept rule ablation | development set | B0 0.854 → T1 0.896 (CV) | `opt_concepts.py`, `ablate_concepts.py` |
| Goal component G | simulation | future-contest concept coverage 0.269 → 0.595 (20 authors) | `eval_goal.mjs` → `viz/goal-component.json` |
| Learner POMDP (RQ1) | in progress | see `research/learner_pomdp/engine/RESULTS-RQ1.md` | |

Excluded claims: solve-probability error 2.8 points (not validated in product conditions), causal rating gains, learning effects.

## Reproduce

Environment: Node v26.8.1, Python 3.15.2, research HEAD `29fb0ac`. Data under `private-learning/` (not in the repository).

```sh
O=private-learning/evidence-v1; CAT=private-learning/mastery/catalog-v4/catalog-v4.sqlite3
for v in 1 2 3; do
  python3 research/korean_solutions/eval_shipped_gold.py private-learning/korean-solutions-v$v $CAT hosted/mastery/solvedac-tag-map.v2.json $O/items-v$v.json
  node research/korean_solutions/eval_shipped.mjs . $O/items-v$v.json $O/concept-v$v.json $O/concept-v$v-items.jsonl
done
node research/korean_solutions/eval_similar.mjs $PWD $CAT $O/items-v3.json $O/similar-v3.json
node research/korean_solutions/eval_reasons.mjs $PWD $CAT $O/reasons.json $O/items-v1.json $O/items-v2.json
node research/korean_solutions/eval_goal.mjs $PWD $CAT $O/goal-20.json $O/items-v1.json $O/items-v2.json $O/items-v3.json
APP="$HOME/Library/Application Support/dev.hun-bot.aldy"   # installed app data; scripts open copies only
sh research/evidence/run_latency.sh "$APP/learner.sqlite3" "$APP/catalogs" $O/latency-app.jsonl 20
cp "$APP/learner.sqlite3" /tmp/l.sqlite3
node research/evidence/phases.mjs . /tmp/l.sqlite3 "$APP/catalogs" 2026-12-14   # repeat 20 times
node research/evidence/plan_case.mjs . /tmp/l.sqlite3 "$APP/catalogs" $O/case-app.json 2026-12-14
node research/evidence/justify.mjs . /tmp/l.sqlite3 "$APP/catalogs" 2026-12-10 $O/justification-2026-12-10-recompute.json recompute
python3 research/evidence/build_viz.py
python3 research/evidence/figures.py
python3 research/evidence/readme_sections.py --check
```

## Files

| File | Role |
|---|---|
| [MECHANISM.md](MECHANISM.md) | How engine-1 scores and ranks |
| [RELEASE-CHECK.md](RELEASE-CHECK.md) | Checks before a public release |
| [README-AUDIT.md](README-AUDIT.md) | 2026-12-14 audit of the earlier README |
| `viz/*.json` | Aggregates only (no post text, no learner records) |
| `build_viz.py` | Rebuilds `viz/` from rerun outputs |
| `figures.py` | README figures |
| `readme_sections.py` | README evidence sections; `--check` must report nothing |
| `latency.mjs`, `run_latency.sh`, `phases.mjs`, `plan_case.mjs`, `justify.mjs` | Read-only measurement scripts |
