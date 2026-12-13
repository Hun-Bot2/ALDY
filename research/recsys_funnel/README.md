# Candidate funnel on Codeforces submissions (offline, CPU)

**Decision (owner, 2026-12-11): not used for engine decisions.** This study scores whether recommendations match the problems a user happened to solve next. ALDY's goal is a faster rise in skill toward a target (product R34). In this data, item2vec mostly learns which problems are solved in the same contest round. The result that stays: a difficulty band near the learner's level is needed. The "no gain" results for learner fit, concepts and statements say nothing about learning.

This study measures how much each stage of the recommendation funnel adds on real Codeforces solve histories. The data is denkCF (CC BY 4.0, rev 94ac693; 17.6M submissions from 14,957 anonymised users).

- Run: `private-learning/venvs/encoder/bin/python research/recsys_funnel/run_funnel.py`
- Outputs (private, not committed): `private-learning/recsys-funnel-v1/`
  - `results.json`: everything below, plus CIs and weights.
  - `per-user-<variant>.npz`
  - `run.log`
- Runtime: 20 s total on CPU. item2vec takes 1.4 s per cutoff.

## Protocol

**Solve events.** A solve event is the first `OK` per (user, problem). Only catalog-v4 Codeforces problems that have a rating are used: 10,781 eligible problems, 37 concepts.

**Coverage.**
- 7,265,808 OK user–problem pairs.
- 6,453,564 of them (88.8%) map to a rated catalog problem.

**Cutoffs.**
- Test cutoff T = 2024-03-01 UTC.
- Validation cutoff T_val = T − 90 days (2023-12-02).
- The window after each cutoff is 30 days.

**Eligible users.** A user is eligible with ≥30 solves before the cutoff and ≥5 solves in the window.

| Split | Sampled | Eligible pool |
|---|---|---|
| Validation | 1,000 | 5,491 |
| Test | 2,000 | 6,567 |

Sampling uses seed 20261211.
- Test median ground-truth size: 22.
- Test median user level: 1460.

**Ground truth.** Problems first solved in the window that were not solved before the cutoff.

**No leakage.** Everything is fitted on events before the cutoff only.

**User level r.** The last `rating_at_submission` before the cutoff. If none exists, the median problem rating of the last 20 solves.

**Recommendation.** K = 10, chosen from eligible problems the user has not solved.

### Variants

Scores are sums of rank-percentile components.

| Variant | What it adds |
|---|---|
| B0 | Global popularity |
| B1 | Band [r−100, r+300], then popularity. If the band holds fewer than 10 problems, the 200 unsolved problems nearest r+100 are used instead (11 test users, 12 validation users). |
| B2 | + Elo fit. p = 1/(1+10^((d−r)/400)); distance outside [0.60, 0.85] is penalised. |
| B3 | + concept profile of the last 50 solves (ai_reviewed concepts, normalised counts) |
| B4 | + item2vec: cosine to the mean vector of the last 20 solves |
| B5 | + statement-embedding similarity to the last 20 solves |
| B6 | B5 re-ranked with MMR (λ = 0.7) on item2vec similarity, over the top 100 |
| B1i | Band + popularity + item2vec only (fit, concept and statement dropped) |
| I2V | Band + item2vec only (popularity weight 0) |

**item2vec.** PPMI over co-solves inside a ±5 window of each user's solve sequence, with context smoothing ^0.75. This is followed by `torch.svd_lowrank` to 64 dimensions and L2 normalisation. Levy & Goldberg (2014) relate this factorisation to SGNS.

**Statement embeddings.** These are the Qwen3-Embedding-0.6B vectors from the M8 encoder study. They cover 9,262 of the 10,781 eligible problems; problems without a vector get the median score.

**Tuning.**
- Tuning uses the validation cutoff only; the weights were fixed before the test run.
- The search is a greedy cumulative grid {0, .25, .5, 1, 2, 3, 5, 10} with popularity fixed at 1.
- B1i was tuned separately over popularity 1 with the item2vec weight on the grid, plus item2vec alone.

**Statistics.**
- Paired bootstrap with 2,000 resamples, compared against B1.
- Holm correction across the 8 comparisons, applied per metric.

## Validation tuning (nDCG@10)

| Stage | Chosen weight | Val nDCG |
|---|---|---|
| B1 | — | 0.0286 |
| fit (B2) | 0 | 0.0286 |
| concept (B3) | 0 | 0.0286 |
| item2vec (B4) | 10 (edge of the grid) | 0.0610 |
| statement (B5) | 0 | 0.0610 |

B1i, item2vec weight 0 → 10:
- nDCG rises monotonically: 0.0286, 0.0455, 0.0490, 0.0524, 0.0558, 0.0585, 0.0602, 0.0610.
- item2vec alone scores 0.0586.

## Test results (T = 2024-03-01, n = 2,000)

| Variant | Recall@10 [95% CI] | nDCG@10 [95% CI] | Δ nDCG vs B1 [95% CI], Holm p | Hit@10 | mean \|d−r\| | concepts in list |
|---|---|---|---|---|---|---|
| B0 | 0.0080 [.0068, .0094] | 0.0296 [.0257, .0339] | −0.0103 [−.0152, −.0055], <0.001 | 0.148 | 693 | 7.4 |
| B1 | 0.0098 [.0086, .0110] | 0.0399 [.0352, .0446] | — | 0.200 | 70 | 12.5 |
| B2 | = B1 (fit weight 0) | 0.0399 | 0, 1.0 | 0.200 | 70 | 12.5 |
| B3 | = B1 (concept weight 0) | 0.0399 | 0, 1.0 | 0.200 | 70 | 12.5 |
| B4 | 0.0146 [.0131, .0162] | 0.0558 [.0505, .0615] | +0.0159 [+.0116, +.0204], <0.001 | 0.263 | 123 | 13.4 |
| B5 | = B4 (statement weight 0) | 0.0558 | +0.0159, <0.001 | 0.263 | 123 | 13.4 |
| B6 (MMR) | 0.0133 [.0119, .0147] | 0.0508 [.0459, .0561] | +0.0109 [+.0069, +.0151], <0.001 | 0.258 | 118 | 13.3 |
| B1i | identical to B4 | 0.0558 | +0.0159, <0.001 | 0.263 | 123 | 13.4 |
| I2V | 0.0148 [.0133, .0164] | 0.0565 [.0510, .0623] | +0.0166 [+.0116, +.0214], <0.001 | 0.262 | 139 | 13.7 |

Recall is small by construction. It divides the hits by the whole window set, whose median size is 22, while K is only 10.

## What helped

- **Rating band.** It is the largest single gain over popularity. nDCG goes from 0.030 to 0.040, and the mean gap between problem rating and user level drops from 693 to 70.
- **item2vec.** It is the only later stage that helps. nDCG rises by about 40% relative over B1 (+0.016 absolute) and hit@10 goes from 0.20 to 0.26. Validation picks the largest weight, and item2vec alone ties with it on test. Within the band, popularity adds nothing once item2vec is present. The cost is a wider difficulty gap: the mean moves from 70 to 123–139.
- **No validation gain.** Elo fit, the concept profile and statement-embedding similarity each tuned to weight 0.
- **MMR on item2vec.** It lowers nDCG (0.0558 → 0.0508) and does not raise concept diversity (13.4 → 13.3).

## Caveats

- **Contest-driven solving.** Solving here follows contests, and the data has no contest/practice flag. Item2vec partly learns "problems from the same round". Its gain is therefore an upper bound for a practice recommender.
- **Next-solved is not a learning measure.** "Solved next" is not "a good next problem to learn from". The metric rewards predicting behaviour, not learning.
- **Active-user skew.** The thresholds (≥30 solves before, ≥5 in the window) keep active users only.
- **No exposure log.** Popularity and co-solve signals are confounded with what Codeforces showed users.
- **Greedy tuning order.** Concept and fit were tuned before item2vec was present, so they were never tried together with it. The item2vec weight sits at the top of the grid; its score curve is flattening (0.0602 → 0.0610 from 5 to 10), and item2vec alone is close.
- **Concept diversity.** It counts the ai_reviewed concepts present in the 10 picks. Problems without concepts add nothing.
- **Statement embeddings.** They cover 86% of eligible problems (v1 Qwen run). Their weight 0 says only that they add nothing on top of item2vec for this target.
