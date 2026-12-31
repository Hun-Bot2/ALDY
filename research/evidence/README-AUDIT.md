# README audit (2026-12-14)

> Historical review of the December 14 edition. Use the [evidence index](README.md) for the current README.

The README before 2026-12-14 presented unreleased code as the downloaded app and kept stale or unsupported numbers. All findings below are now resolved in the README (ko, en, ja).

## Findings and resolution

| Old README claim | Finding | Resolution |
|---|---|---|
| "0.3 s to show picks" (0.26 s in 9 of 10) | Stale; no source for 0.26 s | Median 348.9 ms, p90 393.5 ms on current code (README.md §3) |
| "76% tag suggestion, 86% with concept words, 44 authors, 175 posts" | v2 on the first held-out set; read as all posts, but counts only single-core posts | Hit@5 85/97 = 0.876 on held-out v3 (README.md §1) |
| "31% same-type pick, random 7%, about 4×, 122 sources" | v2-era values | Now 0.320 vs 0.088 on 129 sources; withheld for a weak baseline (README.md §2) |
| "2.8-point solve-probability error" | Contest-exposure ECE, not product conditions | Removed |
| "25,388 problems" | App catalog-v4 has 24,303 | Corrected |
| "Adds a +300 problem on study days" | Only in the CLI goal plan, not engine-1 | Removed |
| "Five criteria, maximum 1.50" (`docs/guide/recommendation.ko.md`) | Six criteria and 2.00 with G in `main` | Guide and figures state 1.50, or 2.00 with G |
| Unreleased features shown as shipped | The 2026-12-12 preview build has concept-suggest-v1, no G, a fixed reason | README is published only with a release built from `main` (RELEASE-CHECK.md §4) |
