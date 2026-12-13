# H18: which real ALDY input works best? (public solution posts, offline)

**Question.** ALDY's real input is a learner's own solution note (Korean) plus code. Which input combination finds the
right problem and the right concepts best? Title-only inputs are excluded (governance).

## Data (owner-scoped collection, 2026-12-12)
- Public solution posts: velog (search API → authors → PS tags), tistory and github.io blogs (RSS, sitemap),
  Qiita/Zenn (AtCoder, Japanese). Seeds came from web searches in Korean (백준, 코드포스, 앳코더/엣코더).
  Naver Blog is excluded (its robots.txt disallows AI crawlers). robots.txt checked per host, ≥ 1.2–1.5 s between requests.
- A sample = one problem section with prose and code. Label = the single problem the post links or names (not derived from
  the text). Round write-ups are split by headings.
- Leakage removed before evaluation (`prepare.py`): links, ids, titles, contest names; statement sections (also
  `[문제]`/`**입력**`-style pseudo-headings); paragraphs with statement phrasing (주어진다, 작성하시오, 与えられ, You are given …);
  quoted algorithm classifications, tags and tiers. 219 of 6,047 paragraphs were removed by these rules.
- Concept labels: official tags only — Codeforces tags via the catalog crosswalk, solved.ac tags (API v4, owner credentials,
  batches of 5) via `solvedac-tag-map.v2`. AtCoder has no official tags.
- Raw posts stay in `private-learning/korean-solutions-v1/` (authors' copyright): never committed, published or trained on.
  Terms checked 2026-12-12 (velog 제5조, Zenn 第6条, Qiita 第7·8条): authors keep copyright and each platform's licence covers only the platform itself, so nothing grants third-party reuse. Owner decision: local, private, evaluation only; remote GPU jobs get public training data only.

Evaluation set (first cut): 266 samples, 76 authors, 239 problems — Baekjoon 138 (ko), AtCoder 74 (66 ja, 8 ko), Codeforces 54 (48 ko, 6 en).

## Method (`run_h18.py`)
Qwen3-Embedding-0.6B (fp32, MPS). Inputs: `code`, `analysis` (prose only), `analysis+code`. Corpus: 9,936 Codeforces
statements (± official tags), 6,004 AtCoder statements (English). CIs: paired bootstrap over authors (2,000).
- **T-A identity:** rank of the problem's statement among all statements of its platform.
- **T-B concepts:** ranked ALDY concepts vs official-tag concepts. Methods: prior (frequency), keyword (authored Korean/
  English dictionary over the text), kNN (20 nearest Codeforces statements, gold problem excluded, concept vote), hybrid
  (keyword hits first, then kNN).

## Results
T-A (MRR; R@10 in brackets; Δ vs code→statement, 95 % CI):

| Input → statement | Codeforces (n 52) | AtCoder (n 71) |
|---|---|---|
| code (reference, = encoder_choice T2) | 0.145 (0.29) | 0.316 (0.51) |
| analysis | **0.375 (0.56)**, Δ +0.09 to +0.37 | **0.695 (0.80)**, Δ +0.13 to +0.54 |
| analysis + code | 0.286 (0.54), Δ +0.08 to +0.21 | 0.623 (0.85), Δ +0.18 to +0.40 |
| code → statement + tags | 0.186 (0.31), Δ +0.01 to +0.07 | — |

T-B (186 samples with official-tag concepts; R@3 = share of gold concepts in the top 3):

| Method | P@1 | R@3 | R@3 Δ vs keyword (95 % CI) |
|---|---|---|---|
| prior | 0.25 | 0.40 | |
| keyword (analysis) | 0.56 | 0.47 | reference |
| kNN (analysis) | 0.57 | 0.53 | −0.05 to +0.19 |
| **hybrid keyword + kNN (analysis+code)** | 0.66 | **0.70** | **+0.16 to +0.31** |
| hybrid keyword + kNN (analysis) | **0.69** | 0.69 | +0.15 to +0.29 |

## Reading
- The learner's prose is the strongest single input; code alone is the weakest. Appending code to prose dilutes the
  embedding for retrieval (Codeforces MRR 0.375 → 0.286).
- Blog prose often restates the problem in the author's words, which makes identity retrieval easier than a short
  personal memo would. T-A is therefore an upper bound for memo-based retrieval.
- For concepts, the explicit keyword dictionary and embedding neighbours are complementary; together they beat either.
- Limits: 76 authors, public blogs (self-selected, often beginner–intermediate problems), first-cut sample sizes per
  platform are small (Codeforces 52). Collection continues; numbers will be re-run on the full set.

## Follow-up: fusion and reranking (`run_h18_fusion.py`, late-fusion block in `run_h18.py`)
Fixed fusion rules (score mean, RRF) are the primary comparison; weight sweeps are optimistic (chosen on the test set).

| Problem retrieval, MRR (Δ vs dense analysis, 95 % CI) | Codeforces (n 52) | AtCoder (n 71) |
|---|---|---|
| dense(analysis) — reference | 0.375 | 0.695 |
| late fusion dense(analysis) + dense(code), mean | 0.335 (−0.19 to +0.09) | 0.612 (−0.19 to +0.08) |
| late fusion, RRF | 0.270 | 0.534 (−0.28 to −0.01) |
| late fusion, analysis 0.8 : code 0.2 (sweep) | 0.408 (−0.02 to +0.09) | 0.737 (−0.03 to +0.10) |
| BM25(code) | 0.109 | 0.033 |
| hybrid dense(analysis) + BM25(code), RRF | 0.200 (−0.24 to −0.07) | 0.229 (−0.55 to −0.33) |

Concepts (T-B R@3): late fusion 0.718 vs early fusion 0.702 (Δ −0.01 to +0.05).

Reranking ceiling (gold statement inside the dense(analysis) top-k; a reranker can only reorder these):

| | R@1 | R@10 | R@20 | R@50 | R@100 |
|---|---|---|---|---|---|
| Codeforces | 0.27 | 0.56 | 0.58 | 0.65 | 0.73 |
| AtCoder | 0.62 | 0.80 | 0.87 | 0.90 | 0.90 |

Reading:
- BM25 does not help: queries are Korean/Japanese prose and statements are English, and code identifiers rarely match
  statement words. Every fixed hybrid rule is significantly worse than dense alone.
- Late fusion of separate embeddings is no better than the prose alone under fixed rules; code is useful only as a fallback.
- A reranking stage has headroom (Codeforces R@1 0.27 vs 0.65 inside the top 50; AtCoder 0.62 vs 0.90). Whether a
  cross-encoder realises it is untested (needs a reranker model download).
- Late interaction (ColBERT) was not run: the only multilingual multi-vector options are non-commercial (jina-colbert-v2,
  CC BY-NC) or store one vector per token (bge-m3: roughly 16k statements × ~400 tokens × 1,024 dims, about 13 GB fp16),
  which does not fit a desktop app; bge-m3 dense also failed code→statement in encoder_choice (R@10 0.015).

## Follow-up: cross-encoder rerankers (`run_h18_rerank.py`)

Two Apache-2.0 rerankers rescore the dense (analysis) top K. Speed is measured on CPU with 4 threads; quality runs fp16 on MPS. Statistics use a paired bootstrap over authors.

| | gte-multilingual-reranker-base (306M) | Qwen3-Reranker-0.6B |
|---|---|---|
| T-A CF MRR, dense 0.375 (top 20 / top 50) | 0.235 / 0.218, both significantly worse | 0.457 [+0.02, +0.15] / 0.483 [+0.00, +0.24] |
| T-A AtCoder MRR, dense 0.695 (top 20 / top 50) | 0.462 / 0.341, both significantly worse | 0.760 [−0.01, +0.14] / 0.752, n.s. |
| T-B R@3 vs hybrid 0.685 (rerank 20 kNN statements) | 0.663, n.s. | 0.662 [−0.06, +0.01], n.s. |
| CPU fp32, s per solve (top 10 / top 20) | — | 5.3 / 9.0; int8 is slower (21 / 42) |

Reading:
- gte scores topical similarity, and the candidates are all similar problems, so it reorders them wrongly.
- Qwen3 improves problem identity (T-A) on Codeforces only. T-A is a proxy, not a product function: the log row already names the problem.
- On concepts (T-B) neither reranker helps. In the hybrid, keyword hits fill the top 3 first, which leaves little room for any reranker.
- Qwen3 also misses the 3 s CPU budget.
- As a neighbour reranker, neither model is adopted. Scoring concepts directly is tested in `run_h18_concepts.py`.

## Concept suggestion for the product (`opt_concepts.py`, `ablate_concepts.py`, `run_h18_concepts.py`)

The owner set the acceptance bar on 2026-12-12, before these runs:
- **Speed.** At most 3 s per solve on a laptop CPU, measured at p90, with a target of 1 s.
- **Explanation.** Every suggestion is explainable.
- **Accuracy, split by case.** The gold labels are core concepts, meaning official-tag concepts other than the generic ones (implementation, search-enumeration, constructive, sorting, string-processing, arrays-hashing).
  - Case A, one core concept (96 posts): the concept must be in the top 5 in at least 85% of posts.
  - Case B, several core concepts (58 posts): at least one of them must be in the top 5 in at least 85% of posts.
  - Generic-only posts (32) are reported separately.

### Speed and memory (CPU, 4 threads, fp32)

| Method | Median | p90 | Verdict |
|---|---|---|---|
| Qwen3-Reranker scoring all 37 concepts | 10.4 s | 15.5 s | Over the bar |
| Reranker on the hybrid top 10 | 2.8 s | 3.6 s | Over the bar |
| Reranker picking evidence sentences | +4.3 s | +6.4 s | Over the bar |
| Qwen3 embedding (512 tokens) + kNN + keywords | 0.20 s | 0.30 s | Within the bar |

- The embedding model takes 3.2 s to load cold, at app start. Peak RSS is 4.0 GB.
- The corpus vectors take 41 MB in fp32 and 20 MB in fp16.
- Cutting memos to 512 tokens leaves accuracy unchanged (median memo is 310 tokens).
- The reranker quality run on MPS grew to 25 GB and was stopped. The reranker fails the speed bar either way.

### Accuracy (all 186 posts)

CIs are from a paired bootstrap over authors. B0 is the current hybrid (keywords first, then a raw-similarity vote over 20 neighbours).

| Suggester | A in top 5 | B any core in top 5 | First suggestion core | Core coverage@5 |
|---|---|---|---|---|
| keyword only (then prior) | 0.885 | 0.966 | 0.532 | 0.837 |
| kNN only | 0.719 | 0.948 | 0.532 | 0.720 |
| B0 current hybrid | 0.854 | 0.966 | 0.552 | 0.795 |
| T1 tuned (k 40, memo-keyword bonus, generic demoted); 5-fold author CV estimate | 0.896 | 0.966 | 0.584 | 0.840 |
| **F1 = T1 + code keywords when the memo has none** | **0.927** | **0.983** | **0.617** | 0.872 |
| F2 = T1 + code keywords always (half weight) | 0.938 | 0.983 | 0.604 | 0.875 |

- **F1 vs B0:** A +0.022..+0.128 and first suggestion +0.006..+0.125, both significant.
- **F1 vs T1:** first suggestion +0.006..+0.070, significant. A is n.s.
- **F1 by platform:** Codeforces A 0.94, B 1.00. Baekjoon A 0.92, B 0.97.
- **Selection is exploratory.** T1's knobs came from author CV. The code-keyword fallback was looked at on the no-keyword subset before the full-set test.

### Reading

1. **Memos with concept words** (80% of posts) reach A 0.94–0.95.
2. **Memos without concept words** (37 posts) are the weak spot. kNN alone gets A 0.71 (17 single-concept posts). Code keywords such as `heapq`, `deque` and `lower_bound` lift this to 0.82. More code embedding does not help.
3. **The first suggestion is right only 55–62% of the time.** So the product shows five suggestions for the user to confirm, never one auto-applied label.
4. **Generic concepts are demoted,** and the probe and reranker add nothing.
5. **Evidence can be extractive and nearly free.** Each suggestion can show:
   - the memo sentence or code line that matched;
   - otherwise, the nearest catalogue problems that carry the concept.

   Both are the inputs the score actually used.

## Shipped suggester check (`eval_shipped_gold.py`, `eval_shipped.mjs`, 2026-12-12)

This check scores the function the app calls, `concept-suggest-v1` in `hosted/mastery/concept-suggest.mjs`. The function uses keyword rules only, with no embedding model. The inputs match the app: the post prose is the memo and its code is the code. Code keywords are read only when the memo has none. The bar is the one above.

| | A in top 5 (n 96) | B any core in top 5 (n 59) | First suggestion core | Core coverage@5 |
|---|---|---|---|---|
| All 187 posts | **0.917** [0.851, 0.967] | **0.966** [0.912, 1.00] | 0.626 | 0.855 |
| Memo has concept words (150) | 0.937 | 0.962 | 0.598 | 0.860 |
| Memo has none (37) | 0.824 | 1.00 | 0.783 | 0.826 |
| Codeforces (52) / Baekjoon (135) | 0.941 / 0.911 | 0.967 / 0.966 | 0.702 / 0.593 | 0.810 / 0.875 |

- Speed: median 0.06 ms per solve, p90 0.12 ms on the laptop CPU. No model load is needed.
- ★ marks a suggestion that came from the memo or code. Of all ★ concepts, 51% are official-tag concepts. That is why nothing is pre-checked and the learner ticks the boxes.
- The gold labels give 187 posts here, not 186: one more Codeforces post is labelled when tags are read from the catalog directly.
- Limits:
  - This is the same evaluation set the dictionary and the code fallback were designed against, so it is not a held-out test.
  - Blog prose is longer than a personal memo.
  - The lower CI bound for A, 0.851, is right at the bar.

## v2 and a held-out check (2026-12-12)

### What changed

- **`concept-suggest-v2`**
  - A keyword inside a longer word no longer counts. For example, 덱 in 인덱스, 트리 in 세그먼트 트리 and 소수 in 소수점.
  - Words that are not algorithm names are dropped: 경우의 수, string, 구현, 벡터, set and 딕셔너리.
- **`related-v2`**
  - The default similar-problem search uses concept overlap only.
  - On the development set, title-only neighbours hit 0 of 11.
  - The legacy planner (baseline-a) stays pinned to `related-v1`, so its fixture is unchanged.

### Held-out set

The held-out set is `korean-solutions-v2`, collected with `collect_velog_v2.py`:
- `KS_DIR=korean-solutions-v2`
- `EXCLUDE_FROM=korean-solutions-v1`
- `ROUND=holdout`

No author appears in both sets. Two passes read 2,443 posts. After `prepare.py` (`KS_DIR=korean-solutions-v2`), 179 queries remain from 44 authors: Baekjoon 173 and Codeforces 6.

Of those, 175 have official-tag gold:
- Baekjoon gold comes from solved.ac via `lookup_boj_tags.mjs`; all 152 problems were found.
- Codeforces gold comes from the catalog.

The code was frozen at commit 7294fd4 and the held-out set was scored once. Nothing was tuned after that.

### Concept suggester

The bar is A ≥ 0.85 and B ≥ 0.85.

| | A in top 5 | B any core in top 5 | First suggestion core | Core coverage@5 | ★ precision |
|---|---|---|---|---|---|
| Dev, v1 (187) | 0.917 [0.851, 0.967] | 0.966 | 0.626 | 0.855 | 0.513 |
| Dev, v2 (187) | 0.938 [0.878, 0.982] | 0.966 | 0.729 | 0.875 | 0.646 |
| **Held-out, v1 (175)** | 0.719 [0.609, 0.808] | 0.938 | 0.492 | 0.698 | 0.429 |
| **Held-out, v2 (175)** | **0.760** [0.648, 0.852] | **1.00** | **0.609** | **0.747** | **0.542** |
| Held-out v2, memo has concept words (127) | 0.855 | 1.00 | 0.679 | 0.818 | 0.551 |
| Held-out v2, memo has none (48) | 0.400 | 1.00 | 0.273 | 0.409 | 0.167 |

Held-out A has 96 items and B has 32.

- v2 is better than v1 on new authors in every column.
- Held-out A, 0.76, is below the 0.85 bar. The dev number overstated it: the dictionary was built against the dev set.
- A is 0.855 when the memo names a concept. The miss is in memos with no concept words; there the code fallback carries the item and A is 0.40.
- B passes on held-out.

### Similar problems: criterion A, official tags hidden

- **Setup**
  - The source's concepts are the ★ memo suggestions.
  - Candidates are Codeforces problems scored by their official core concepts.
  - Precision@3 is the share of the top 3 that share a core concept with the source's official tags.
  - Random is a same-band draw (±200). Baekjoon sources are centred with `ratingPriorFromLevel`.
- **Methods**
  - `engine1` is what the app recommends today.
  - `concept` is `related-v2` default.
- **Confidence intervals** come from a paired author bootstrap.

| Precision@3 | engine1 | concept | title only | random | oracle |
|---|---|---|---|---|---|
| Dev, Codeforces sources (47) | 0.589 | 0.806 (returned 0.77) | 0.585 | 0.397 | 0.993 |
| Dev, Baekjoon sources (108) | 0.438 | 0.787 (0.74) | — | 0.086 | — |
| **Held-out, Baekjoon sources (122)** | **0.314** | **0.674** (0.76) | — | 0.068 | 1.00 |
| Held-out, Codeforces sources (6) | 0.389 | 0.600 | 0.389 | 0.333 | 1.00 |

- **Held-out, Baekjoon**
  - Concept vs random: +0.606 [0.502, 0.706] (n 93).
  - engine1 vs random: +0.246 [0.159, 0.339].
- The concept search finds similar problems far above chance on new authors. Codeforces held-out (6) is too small to read.
- `engine1` is lower by design. With one record it explores new concepts and fits difficulty, rather than finding neighbours.
- 18 held-out memos produced no concept at all. Those items get nothing from the concept search.

## v3 and a second held-out check (2026-12-13)

The owner asked for A ≥ 0.8. The first held-out set (`korean-solutions-v2`) had been scored once. After that it became development data together with v1, and a new held-out set was collected.

### Changes in `concept-suggest-v3`

Each change was tried on the 192 single-core items of the development pool (v1 + v2).

| Change | Dev A | ★ precision |
|---|---|---|
| v2 | 0.849 | 0.596 |
| + solved.ac tag names and standard terms (비트마스킹, 냅색, 유클리드 호제법, 괄호, 분할, 서로소 집합, …) and standard-library names in code (heapq, PriorityQueue, bisect, TreeSet, itertools, visited, mid =) | 0.870 | 0.557 |
| + short Latin keywords only as whole words (lis was firing on list, nim on animal); weak shape words dropped | 0.870 | 0.607 |
| + no-hit order from official-tag frequency: Baekjoon by solved.ac tier band (search totals, not evaluation items; silver when the level is unknown), else Codeforces | 0.891 | 0.607 |
| + a memo naming only generic concepts (정렬, 문자열) still reads the code | **0.906** | 0.605 |
| Rejected: always read the code at lower weight | 0.885 | 0.499 |

The capture screen used to drop the unstarred part of the top five and list the remaining concepts in a fixed order. It now shows the suggester's ranking, so the measured top five are the first five chips.

### Held-out set and owner blog

**Held-out set `korean-solutions-v3`**
- Collector settings: `EXCLUDE_FROM=korean-solutions-v1,korean-solutions-v2`, search offsets 200–400.
- 45 authors, none shared with v1 or v2. 165 items with official-tag gold, almost all Baekjoon.
- Scored once at 981f7e1. The suggester is unchanged since 6588159.

**Owner blog**
- The owner's own blog: 29 Baekjoon items, mostly Bronze–Silver, with one-line memos.
- Scored once at f2d0ede: v2 A 9/11, v3 8/11.
- Two of those flips are frequency fill.
- The third exposed a bug: `unordered_set` matched `ordered_set`. Fixed in 6588159, after looking, so this set is no longer clean for that rule.

### Results

| Held-out v3 (165) | v2 | v3 |
|---|---|---|
| A in top 5 (97) | 0.866 [0.796, 0.938] | **0.876** [0.808, 0.947] |
| B any core in top 5 (33) | 0.939 | 0.939 |
| First suggestion core | 0.608 | 0.600 |
| Core coverage@5 | 0.817 | 0.842 |
| ★ precision | 0.531 | 0.539 |
| Similar problems p@3, Baekjoon sources (129): concept search | 0.619 | **0.641** (random 0.088) |
| engine-1 | 0.313 | 0.320 |

- **The bar:** v3 clears A ≥ 0.8 on a set nothing was tuned on; the lower CI bound is 0.808.
- **v3 vs v2:** the paired author bootstrap gives v3 − v2 A = +0.010 [−0.022, +0.046], which is not significant. v3 is kept because it is no worse anywhere that matters, finds more core concepts and more similar problems, and fixes the three defects above.
- **Set to set:** v2 scored 0.760 on the first held-out set and 0.866 on this one. The author population moves A by about 0.1, more than any dictionary change, so one held-out set alone is not enough to call a winner.
- **Speed:** median 0.09 ms per solve.

### Recommendation reasons (`eval_reasons.mjs`)

Setup: engine-1 plans for 76 synthetic learners, each one author's development solves, with and without review marks and recorded time.

| Check | main (before) | now |
|---|---|---|
| Weighted components sum to the score | 1.00 | 1.00 |
| "풀이 기록의 개념과 연결" ⇔ continuity K > 0 | 1.00 | 1.00 |
| Claims about review, successes and recorded time are true for the named concept | 0.18 | **1.00** |
| The screen summary names what sets the pick apart from the other kept candidates (or states a tie) | 0.50 | **1.00** |

- **The fix:** engine-1 adds `reason_factors`, the weighted components on which the pick leads the other kept candidates. The reason text lists only records that exist. An exact tie says so.
- **Ties:** 22 of the 76 top picks are exact score ties, broken by problem key. This is a ranking weakness, recorded and not yet changed.

## Public benchmark

`benchmark/` lists the 500 velog posts of `dev-1`, `dev-2` and `heldout-3`: URL, post id and problem key, with our per-item results. A fetch script lets anyone reproduce the numbers without us redistributing the posts. See `benchmark/README.md`.

## Planning backward from a goal (goal component G, 2026-12-13)

Until now `goal-plan-v1` ran only from the command line. engine-1 kept the target date from the survey but did not use it.

**What changes in the daily plan**
- The survey has a new optional field: a target rating for Codeforces or AtCoder.
- The goal turns on only when the learner sets both a target rating and a target date that is still ahead. engine-1 then runs the goal-plan analysis on the same records.
- **Goal concepts.** The analysis looks at problems near the target rating in contests from the last two years. Each concept's weight is how often it appears there. Its priority is that weight × the gap between the learner's reach and the concept's target difficulty. A locked concept lends priority to its prerequisites.
- **Pace.** The path is a straight line from the level on the day the goal was saved (`answered_at`) to the target, in weekly milestones up to the target date. The anchor is fixed, so solving problems does not move the whole path.
- **New component G** = the candidate's highest concept priority relative to the top priority × pace fit.
  - Pace fit = 1 − |difficulty − this week's milestone| / 300, floored at 0.
  - Weight 0.5, authored, not fitted.
- **Reasons.** The reason line says `목표 codeforces 1600 · D-n · 이번 주 목표 X`. When G decides the pick, the summary names it ("목표 대회 대비 부족 개념"). The plan also gets a `goal` object listing its concepts and milestones.
- **Without a goal** there is no G component, and weights and order are the same as before (tested).

**Offline check:** `eval_goal.mjs`. No learning outcome is claimed.
- **Learners:** 20, one per Codeforces author in the evaluation sets, seeded from that author's solves.
- **Goal:** rating = the median of their solves + 400, due in 28 days.
- **Simulation:** each day the learner solves the top pick. It starts on 2026-03-01, and the catalog holds only problems from contests started by then.
- **Comparison:** the same run without the goal.

| Over 28 picks | Without goal | With goal | Learners better / worse |
|---|---|---|---|
| Future coverage | 0.269 | **0.595** | 20 / 0 |
| Goal concepts covered | 0.253 | 0.593 | 20 |
| Picks with one of the goal's top five concepts | 0.436 | 0.993 | 19 |
| Distance from the week's milestone | 266 | 21 | 20 |

- **Future coverage** is the only measure the goal analysis does not see. It is the concept distribution of problems near the target rating in contests from 2026-03-01 to 2026-08-30, weighted by concept, that the picks covered at least once.
- **Distance from the milestone** is circular: it shows that the plan follows its own path, not that the path is right.
**Real histories, 200 learners.** The same simulation, seeded from real Codeforces histories in `cf_seeds.py`.
- Source: denkCF/UsersCodeforcesSubmissionsEnd2024 (Daniel Volostnov, CC BY 4.0), anonymized handles. Already in private storage for M3; rows are not redistributed.
- Learners: 200 users rated 1000–2400 with at least 30 accepted problems before 2024-06-01 who were active in the 60 days before. They were picked evenly over rating.
- Each learner starts from their last 40 accepted problems (catalog concepts) and their actual rating on 2024-06-01.
- Future window: 2024-06-01 to 2024-11-30.

| Goal | Future coverage (without → with) | Better / worse | Distance from milestone | Top-five goal concepts |
|---|---|---|---|---|
| +400 in 28 days | 0.701 → **0.897** | 177 / 4 | 393 → 104 | 0.26 → 0.95 |
| +200 in 28 days | 0.700 → **0.903** | 172 / 10 | 513 → 105 | 0.24 → 0.95 |
| +400 in 56 days | 0.900 → 0.909 | 23 / 12 | 540 → 126 | 0.35 → 0.97 |

- With 56 days, the plan without a goal also reaches about 90% coverage, so the goal adds little coverage there. Its effect is the pace: without a goal, the picks run past the target.
- Mean pick difficulty for the 28-day goal: 2,156 without the goal, 1,712 with it. The mean target was about 2,060.
- Coverage counts a concept once it is touched; depth of practice is not measured.
- Interactive figure of these runs: a private page, not committed. Learners appear as C001…C200 only.

**Limits:** solving every pick is assumed; the pace weight and band are authored, not tuned.
