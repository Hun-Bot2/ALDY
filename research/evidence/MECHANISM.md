# How ALDY picks a problem

Two engines, because the difficulty scales differ: `aldy-engine-4` picks Codeforces and AtCoder problems by rating (§1–6), `boj-lane-v4` picks Baekjoon problems by solved.ac level (§7). Both read which problems were solved alone, solved with help and not solved. The two ability values are never mixed.

- **Code:** `hosted/mastery/engine-1.mjs`, `baseline-b.mjs` (`platformAbilities`, `platformPrediction`), `calibration.mjs`, `concept-suggest.mjs`, `engine.config.json`, `goal-plan.mjs`; Baekjoon: `boj-lane-v4.mjs`, `boj-plan.mjs`.
- Visualization input: `viz/mechanism.json`.

## 1. Input

- Dated Markdown files in the learner's Git repository (`codeforces|atcoder|baekjoon|leetcode|daily/YY-MM-DD.md`), table `Problem | Result | Time | Review | Memo`.
- **Result `1`/`O`** is a solve. **`X`** is a problem not solved alone: written only when the learner presses "못 풀었어요" or types it (R48), never guessed.
- **Time** is the recorded total; blank means unknown. **Review** `1` = solved with AI or a web search, `0` = solved alone, blank = unknown.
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

- For ability, engine-4 (R36) reads a solve marked as alone as y = 1, a solve with help or an `X` as y = 0, and leaves unmarked solves out. engine-1 and engine-3 stay as explicit paths for the studies made with them.
- Concept mastery reads every solve, marked or not.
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
| G | Concepts short of the goal contest (needs target rating and date) | (max concept priority / top priority) × max(0, 1 − \|common difficulty − this week's target\| / 300) | 0.5 |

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
  5. `reason_factors`: up to two weighted components where the pick leads the mean of lower-ranked candidates, largest margin first; if none, a sentence saying it tied and was ordered by problem number.

## 7. Baekjoon (`boj-lane-v4`)

**Level.** θ = the learner's level, d = the problem's solved.ac level (1–30).

- Chance of solving alone: p = σ(0.45 (θ − d)). Averaged over an uncertain θ (standard deviation s): σ(0.45 (θ − d) / √(1 + π (0.45 s)² / 8)).
- Reading the results (y = 1 alone, 0 with help or not solved; the first result of each problem): every possible level x from −5 to 36 in steps of 0.1 has a weight g(x) = e^(−(x − θ₀)² / (2 s²)) · Π pᵢ^yᵢ (1 − pᵢ)^(1−yᵢ); θ = Σ x·g(x) / Σ g(x).
- Δt weeks without a record: θ stays, and its variance grows by 0.22² Δt. The 0.22 was set, not measured.
- Start θ₀: placement test, else past solves, else the survey tier, else a rating; it may be off by s = 2.7 levels (3.8 without any of them). A Codeforces rating from 1,200 up starts at (rating − 202) / 116.1.

**Type.** With coding tests as the purpose and a test date, 27 types are filled one, three, then six problems each, counted back from the date. Otherwise the order of "단계별로 풀어보기".

**Score.** Among the fetched problems of the types to fill, from 4 levels below to 2 above the learner:

| | Meaning | Formula | Weight |
|---|---|---|---|
| S | Type to fill first | 1, or 0.5 for the next type | 1.0 |
| L | Level | 1 − \|d − d*\| / w; d* = the level for this week, w = width of the range | 0.5 |
| P | People who solved it | log₁₀(1 + n) / 6, at most 1 | 0.6 |

- The highest score is the pick; a problem shown in the last 30 days waits. Weights are set by hand.
- Problems come from solved.ac search when the learner asks for them. acmicpc.net is never fetched automatically.
- What was measured and left open: [the Baekjoon page](https://aldy.hun-bot.dev/research/baekjoon/) and [every value with its basis](https://aldy.hun-bot.dev/research/data/).
