# Before a public release: README vs shipped app

Publish the README only when the release build contains what the README says and every number is regenerated from `viz/*.json`.

## 1. The binary contains the features

Check in the installed release app.

| README says | Code | Check in the release app |
|---|---|---|
| concept-suggest-v3 | `CONCEPT_SUGGEST_VERSION` in `hosted/mastery/concept-suggest.mjs` | Concept chips on the capture screen; source label of saved rows |
| Pick reason names the leading criteria or a tie | `explain`, `reason_factors` in `engine-1.mjs` | Dashboard reason; `reason_factors` in saved snapshots |
| Goal component G | `goalContext`, `GOAL_WEIGHT` in `engine-1.mjs` | Target rating and date in the survey; "목표 … · D-n" in the reason |
| Legend colours and names | `terms`, `studyLabels`, G factor in `desktop/ui/recommendation/model.ts` | Same as `figures.py` `COLOR` and `NAME`; regenerate figures if they differ |
| Catalog of 24,303 problems | app `catalogs/catalog-v4` | Problem count in the shipped catalog; regenerate if different |

## 2. The numbers come from the current code

```sh
# rerun the evaluations (README.md "Reproduce"), then
python3 research/evidence/build_viz.py
python3 research/evidence/figures.py
python3 research/evidence/readme_sections.py --check   # must report nothing
```

- Rerun the evaluations if the engine or the suggester changed.
- Remeasure latency (`run_latency.sh`, `phases.mjs`) with the release build's catalog.
- Then run `readme_sections.py` without `--check`.

## 3. Claims kept out of the README

- Cross-platform picks 0.320 vs 0.088 until a fair baseline exists (README.md §2).
- Solve-probability error 2.8 points (not validated in product conditions).
- The "+300 problem" rule (CLI goal plan only).
- Rating gains, learning effects.
- Next-generation engine results (`research/learner_pomdp`).

## 4. After the release

The README describes `main` (concept-suggest-v3, goal G, `reason_factors`). Publish it only with a release built from that `main`.
