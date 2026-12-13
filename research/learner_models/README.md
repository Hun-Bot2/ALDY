# S2: learner-transition models on real Codeforces sequences (denkCF pre-2023, offline, CPU)

**Question.** Which learner model predicts real practice sequences well enough to drive the simulator (S3, S4)? The bar is to beat a frozen initial ability on held-out users.

- **Run.** `private-learning/venvs/encoder/bin/python research/learner_models/run_s2.py`, about 15 minutes on one core.
- **Output.** `private-learning/learner-models-v1/results-s2.json` (private).

## Setup
- **Unit.** A user's first submission to a catalog-v4 Codeforces problem that has concepts, in time order. y = that first submission is accepted.
- **Users.** Pre-2023 users with at least 50 attempts: 4,468 eligible, split by hash into 3,318 train and 1,150 test.
- **Warm-up.** Each user's first 10 attempts are used as history only and are not scored.
- **Test set.** 515,722 attempts; first-submission acceptance rate 0.567.

## Results (held-out users)

| Model | AUC | Log loss | Brier | ΔAUC vs frozen, 95% CI (user bootstrap) |
|---|---|---|---|---|
| F frozen (first rating − d) | 0.638 | 0.656 | 0.232 | — |
| M0 current CF rating − d (reference) | 0.688 | 0.632 | 0.221 | +0.044 – +0.057 |
| **E Elo with learning** (K = 64 per attempt, concept offsets K2 = 16) | **0.712** | **0.615** | **0.213** | **+0.069 – +0.082** |
| P PFA (concept and total success/failure counts) | 0.669 | 0.640 | 0.225 | +0.026 – +0.037 |
| B BKT per concept + gap | 0.663 | 0.643 | 0.226 | +0.021 – +0.030 |

**Fitted dynamics**
- **PFA.**
  - log(1 + successes in the problem's concepts): +0.38. Failures: −0.23.
  - Total successes: +0.44. Total failures: −0.54.
  - Failures enter as weakness, not as learning.
- **BKT.** Median parameters: L0 0.1, T 0.01, G 0.4, S 0.3. Most concepts sit on the grid edge, so BKT is weakly identified on this data.

## Reading
- **All three model families pass the bar.** Each beats the frozen-ability baseline on held-out users, and every CI excludes 0. All three stay as simulator candidates, which gives the REM its three learner models.
- **E even beats Codeforces' own current rating.** But K = 64 per attempt is large, so θ likely tracks short-term form and problem-choice streaks as well as learning.
- **Prediction is not causation.** A model that predicts the next result is not therefore a correct model of how practice changes ability. S3 tests this: feed real users' own problem sequences into each simulator and compare the simulated rating growth with the real growth distribution.
- **Caveats.**
  - Attempts are self-selected (study A), so y is conditional on the user choosing to attempt.
  - The active-user filter (≥ 50 attempts) skews the sample toward active users.

## S3: do the models generate realistic long-run growth? — `run_s3.py` (≈7 min)

**Method**
- For each held-out user, the user's real problem sequence (difficulty, concepts, order) goes into each model.
- Outcomes are **sampled from the model**, not taken from the data, and the model updates its ability as it goes.
- After 100 / 200 / 400 attempts, the simulated ability change is compared with the user's real CF rating change. Metrics: Wasserstein distance W (distribution) and Spearman ρ (per-user ranking). Each model is simulated 20 times per user.
- **Choice-drift baseline:** difficulty of the user's recent 20 problems minus that of the first 20.
- **Established subset:** first observed rating ≥ 1400. Since 2020 Codeforces inflates new accounts' early rating changes, so the full set mixes real growth with the new-account boost.

**Established users (r0 ≥ 1400)**

| Attempts | n | Real Δ median (p10–p90) | Elo-learn median, W, ρ | Choice drift W, ρ | PFA ρ |
|---|---|---|---|---|---|
| 100 | 251 | +163 (−186 – +509) | −30, 191, 0.57 | 45, 0.30 | −0.36 |
| 200 | 213 | +230 (−101 – +626) | +35, 215, 0.63 | 80, 0.30 | −0.58 |
| 400 | 170 | +374 (−11 – +859) | +129, 262, 0.71 | 137, 0.45 | −0.61 |

**All users** (new-account boost included): real median Δ at 100 / 200 / 400 attempts is +570 / +620 / +658. Elo-learn W is 130 / 127 / 176 and ρ is 0.77 / 0.85 / 0.87. The choice-drift baseline reaches only ρ 0.10 – 0.18.

**Reading**
- **No model passes as a growth simulator.**
  - PFA ranks users backwards (ρ < 0), and its ability scale is wrong. It is excluded.
  - Elo-learn ranks users well (ρ 0.57 – 0.87, above choice drift). But for established users it **underestimates growth by 200–250 points**.
  - On all users Elo-learn looks good, but mostly because it reproduces catch-up from a low provisional start, not learning.
- **Why this happens.** Elo, PFA and BKT as fitted are tracking and prediction models. They have no term for how practice changes true ability. Driven by their own sampled outcomes, an Elo tracker's expected change is close to zero, a martingale. The small drift seen here comes only from the calibration mismatch. So a good next-result predictor does not make a growth simulator.
- **Next (S2′): estimate an explicit learning-gain term.**
  - Model: Δθ_true = γ · f(practice), where f covers the gap between problem difficulty and ability, success, concept novelty and spacing.
  - Fit it on established users' real rating trajectories, with held-out users.
  - The simulator then becomes: A2 exposure-calibrated success model + fitted learning gain + noise, re-checked with S3.
  - The same fit answers the stretch question (which practice gap goes with the most growth) as an observational, confounded dose-response.

## H16: exposure-aware and two-timescale Elo (`run_h16.py`, ~5 min)
3,600 users with ≥ 50 practice problems (pre-2023), held-out quarter by hash. Contest events = every problem of a rated
round the user entered (no attempt selection); practice = first submission per problem outside its contest window.
Hyper-parameters chosen on train users by contest log loss; per-stream logistic calibration.

| Model | Contest log loss / AUC | Practice log loss / AUC | vs E0 contest log loss (95 % CI) |
|---|---|---|---|
| E0 practice-only Elo-learn (S2) | 0.332 / 0.933 | **0.635 / 0.688** | |
| E1 exposure-aware (K contest 64, practice 16) | **0.290 / 0.949** | 0.643 / 0.675 | −0.048 to −0.038 |
| E2 two-timescale (slow 16, fast 64, decay 0.97/day) | 0.339 / 0.930 | 0.637 / 0.685 | +0.002 to +0.012 (worse) |
| E3 exposure + two-timescale | 0.299 / 0.946 | 0.638 / 0.683 | −0.037 to −0.029 |
| Reference: Codeforces rating at the time | 0.290 / 0.950 | 0.651 / 0.657 | |

- Exposure-aware updating fixes contest prediction but only reaches the official rating, which is itself an exposure-based rating.
- A fast short-term component does not help (E2 worse than E0).
- Practice prediction is best with practice-only updating (E0), better than the official rating.
- Several chosen values sit on grid edges (K contest 64, K practice 16, fast 64, decay 0.97); the ranking is what is reported.
