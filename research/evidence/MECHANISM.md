# How engine-1 picks a problem

engine-1 reads only solved rows, estimates per-concept mastery and per-platform ability, filters candidates, scores each with a hand-set weighted sum, and picks the top one. Baekjoon is a separate lane.

- **Code:** `hosted/mastery/engine-1.mjs`, `baseline-b.mjs` (`platformAbilities`, `platformPrediction`), `calibration.mjs`, `concept-suggest.mjs`, `engine.config.json`, `goal-plan.mjs`, `boj-lane.mjs`.
- **Deployed in the 2026-12-12 preview build (`48ea72a`):** D, I, C, F, K and concept-suggest-v1. **Only in `main`:** G, `reason_factors`, concept-suggest-v3.
- Visualization input: `viz/mechanism.json`.

## 1. Input

- Dated Markdown files in the learner's Git repository (`codeforces|atcoder|baekjoon|leetcode|daily/YY-MM-DD.md`), table `Problem | Result | Time | Review | Memo`.
- **Result `1`/`O`** is a success and the only observation the engine uses. "틀렸어요" is never recorded as a failure (R20).
- **Time** is the recorded total; blank means unknown. **Review** `1` = review needed, `0` = not, blank = unknown.
- **Memo** keys: `tags:` (confirmed concepts), `solved_at:`, `ai_help:`, source labels such as `tag_source: suggestion_confirmed`.
- Git commit times are sync times, never solve times.

## 2. Concepts

- **When saving a solve,** `concept-suggest` proposes up to 5 concepts from memo and code, with no model:
  - memo keyword match +0.5;
  - code keyword or standard-library name +0.5, only when the memo has no specific concept word;
  - otherwise filled by official-tag frequency.
- Nothing is applied automatically; the learner picks chips into `tags:` (R21, R22).
- **The engine uses** Memo `tags:` or validated catalog mappings (`approved`, `ai_reviewed`, `predicted`) only.

## 3. Learner state

- Each solved row is one success observation (y = 1). engine-1 never observes failures.
- **engine-3 (default since 2026-12-14, R35):** same scoring and ranking; for ability only, Review 1 or `ai_help` (solved with AI or web-search help) is y = 0 and Review 0 is y = 1. Offline check: `research/engine_audit/README.md`.
- **Concept mastery (0–1)** = mean of the parts that exist:

| Part | Formula |
|---|---|
| Successes | n / (n + 3) |
| Difficulty support | quantile of the solved problem's difficulty in its platform catalog |
| Speed | 1 / (1 + own time / mean time at same platform and difficulty); skipped without times |
| Review | 1 − share of rows marked for review; skipped without marks |

- **Platform ability** (CF, AtCoder): normal approximation (μ, σ).
  - Prior: official rating, else survey rating, else solved.ac tier through a community conversion table.
  - Update: one logistic Newton step (Laplace) per observation, drift 25 points per week.
  - With successes only, the estimate never decreases (proof: `research/learner_pomdp/README.md` P7).

## 4. Candidate filter

A problem stays only if all hold:

- Codeforces or AtCoder (Baekjoon: §7). Free, active, recommendable; AtCoder experimental-model problems excluded.
- Not solved, and not picked in the last 30 days (`cooldown_days`).
- At least one validated concept.
- For the coding-test or basics purpose, every concept is in the interview curriculum.

## 5. Score

Solve chance p = σ(a(μ − d) / √(1 + π a² σ² / 8)); d = problem difficulty; a = ln10/400 for CF, per-problem discrimination for AtCoder.

| | Name | Formula (each in [0, 1]) | Weight |
|---|---|---|---|
| D | Difficulty fit | 1 − \|p − τ\| / max(τ, 1 − τ); τ = 0.7 (0.8 for basics) | 0.5 |
| I | Information criterion | f / (1 + f), f = σ² a² p (1 − p) | 0.3 |
| C | Learning need | mean over candidate concepts of (1 − mastery) | 0.2 |
| F | Explicit review need | mean review-mark share of candidate concepts; 0 without marks | 0.3 |
| K | Concept link to records | share of candidate concepts present in the records | 0.2 |
| G | Concepts short of the goal contest (`main` only; needs target rating and date) | (max concept priority / top priority) × max(0, 1 − \|common difficulty − this week's target\| / 300) | 0.5 |

- **B = 0.5·D + 0.3·I + 0.2·C + 0.3·F + 0.2·K (+ 0.5·G).** Maximum 1.50, or 2.00 with G.
- Weights are set by hand, not fitted to data.

## 6. Rank and reason

- Sort by B, descending; ties by problem key.
- **Daily pick:** the top problem, plus a review lane for rows marked for review.
- **Reason** (for each of the top 16 candidates):
  1. concept, and "linked to your records" (K > 0) or "new concept";
  2. native platform difficulty;
  3. actual records for that concept (successes, review marks, timed records), only those that exist;
  4. the goal, when G is on;
  5. `reason_factors` (`main` only): up to two weighted components where the pick leads the mean of lower-ranked candidates, largest margin first; if none, a sentence saying it tied and was ordered by problem number.
- The 2026-12-12 preview build instead always appended "복습·누적 성공·기록 시간이 반영된 우선순위입니다". Its record claims were true in 0.18 of audited picks (`viz/explanation-audit.json`).

## 7. Baekjoon lane

- Picked separately on the solved.ac level scale (1–30), `boj-lane.mjs`; concept order follows "단계별로 풀어보기".
- Candidates come from solved.ac search when the learner refreshes. acmicpc.net is never fetched automatically.
- Not mixed with the B score.
