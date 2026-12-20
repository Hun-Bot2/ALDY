# placement — how many problems should a Baekjoon placement test ask?

**Question.** A returning learner's past solves do not say what they can solve now. An optional placement test gives problems one by one and moves the level up on a solve and down on a miss. How many problems until the estimate is within ±2 solved.ac levels of the true level?

**Decision it changes.** The minimum and maximum length of the placement test (roadmap X5).

## Why a placement test (owner, 2026-12-15)

The owner, about two months after their last Baekjoon solve, pulled their 173 solved problems from solved.ac (`s@handle` search with their own key; no solve dates) and tried to re-solve old problems paired with unsolved problems of the same tag and level. Details and problem ids stay in `private-learning/boj-resolve-v1/`.

- A Gold set (the hardest past solves, up to G1) was dropped before starting: the owner judged they could solve about one Gold problem now.
- On the Silver set they did not solve the first three (one past S3 solve, two new S3 problems) and stopped: their current start is below Silver.
- Their past solves sit at median B3, 25th percentile B4, 75th S5, 90th S4, maximum G1. The median matches their own report ("easy Bronze yes, hard Bronze no"). The maximum and the upper percentiles overstate the current level.
- With everything failing, this run cannot separate forgetting from remembering a solution. It shows only that past solves overstate the start for this one person.

## Assumptions (why → source → therefore)

| | Why | Source | Therefore |
|---|---|---|---|
| Response curve | Solve probability falls with the gap between problem and learner | Logistic link, as in `research/solve_prob_calibration` | P(solve) = σ(a·(θ − d)) on the solved.ac level scale |
| Slope a | Not measured on Baekjoon | Owner: easy Bronze ≈ 0.9, S3 ≈ 0.1, about 7 levels apart → a ≈ 0.6; B3 ≈ 0.5 to S3 ≈ 0.1 over 5 levels → a ≈ 0.45. The CF correspondence table (`hosted/mastery/correspondence.mjs`, about 31 CF points per level in Bronze/Silver) gives a ≈ 0.14, but it squeezes Bronze/Silver against the CF floor of 800 and is not used | sensitivity: a = 0.3, 0.6, 1.0 |
| Prior | The survey (past-solve median, break length, date of the last solve without AI help) sets the start | Section above: the median fit one person | N(θ + e, 3²) with survey error e ~ N(0, 2²) or N(0, 4²) |
| Item choice | Most information where the outcome is least certain | P = 0.5 at d = θ̂ | each problem at the rounded posterior mean |
| Target | The recommendation window is estimate −4 … +2 (R31) | `docs/product.md` R31 | success = posterior mean within ±2 levels of θ |
| Learners | Returning learners of the lower tiers | — | θ uniform on levels 1–15 (Bronze V – Gold I) |

Stochastic, seeded, 4,000 learners per setting (`simulate.py`, output `results.json`). Run: `python3 research/placement/simulate.py` (numpy).

## Results

Share of learners whose estimate is within ±2 levels after n problems:

| a | Survey error | 0 | 3 | 5 | 8 | 10 |
|---|---|---|---|---|---|---|
| 0.6 | ±2 levels | 0.69 | 0.79 | 0.85 | 0.92 | 0.94 |
| 0.6 | ±4 levels | 0.38 | 0.66 | 0.77 | 0.87 | 0.91 |
| 1.0 | ±2 levels | 0.68 | 0.89 | 0.96 | 0.99 | 1.00 |
| 1.0 | ±4 levels | 0.40 | 0.80 | 0.91 | 0.97 | 0.98 |
| 0.3 | ±2 levels | 0.69 | 0.71 | 0.73 | 0.77 | 0.80 |
| 0.3 | ±4 levels | 0.38 | 0.50 | 0.56 | 0.63 | 0.67 |

## Reading

- **Minimum 5, maximum 8.** With a ≥ 0.6, five problems put 77–96% of learners within ±2 levels; three problems reach only 66% when the survey is off by ±4. After eight the gain per problem is small.
- **If a is near 0.3 the test cannot place well.** Recommendations after the test keep updating the estimate either way.
- **Easy/hard buttons** ("너무 쉬움", "너무 어려움") end a problem early as a solve or a miss. They cut time, not the number of problems. They are recorded as the learner's own judgment, apart from solved results.
- **Limits.** a is not measured on Baekjoon; placement records will estimate it. How much a break lowers the start is not measured; denkCF users who return after a long gap can measure it offline.

## Error check (2026-12-20) — `error_check.py`, `robust_slope.py`

- **Chance.** 95% intervals at 4,000 learners are ±1.1–1.4 points; 20 seeds give 84.7–86.6% after 5 and 91.2–92.5%
  after 8 (a = 0.6, survey sd 2).
- **Set-up error in the table above.** `simulate.py` estimates with the slope that generated the answers. The app
  always estimates with 0.6. With the app's estimate: true a = 0.3 gives 65–75% after 8 (the table above, estimating with 0.3: 63–77%), and with survey
  sd 2 three problems are worse than none (69% → 64%); true a = 1.0 gives 89–94% after 5.
- **The estimating slope hardly matters; the true one does.** Across true a 0.3–1.0 and estimating a 0.3–1.0, the
  share after 8 moves by at most 3 points with the estimating slope (within chance) and by 22–31 points with the true
  slope. Knowing a changes how accurate we can say placement is, not which problems it asks.
- **Survey bias.** A start 2 levels too high: 48% before the test, 83% after 5, 91% after 8; 4 levels: 86% after 8.
- **Tiers and rounding.** Bronze, Silver and Gold learners do not differ beyond chance; judging the rounded estimate
  changes shares by under 1 point.
