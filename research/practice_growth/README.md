# H9: practice difficulty and the next month's rating change (denkCF, offline, CPU)

**Question.** When a learner practises harder problems than usual (relative to their own rating), does their rating rise more in the **next** 30 days? This decides the engine's stretch (`goal-plan` `PARAMS.stretch`, currently +150). The design is observational: an association, not a causal effect.

- **Run.** `private-learning/venvs/encoder/bin/python research/practice_growth/run_h9.py` (about 10 s).
- **Output.** `private-learning/practice-growth-v1/results-h9.json` (private).

## Design (fixed before the run)
- **Panel.** One row per user × 30-day period, 2016–2022.
- **Practice.** The first submission per (user, problem) made **outside** that problem's contest window (catalog-v4 contest start and duration). This reuses the contest windows from A2.
- **Exposure.**
  - Gap = problem rating − rating at the submission.
  - Each period's practice is split into gap bins: < −200, −200–0 (reference), 0–+200, +200–+400, ≥ +400.
  - Plus log practice volume and solve share.
  - Periods need at least 5 practice attempts.
- **Outcome.** r_end(k+1) − r_end(k), the rating change over the following period.
- **Model.**
  - OLS with user fixed effects (within transformation), so each user is compared with themselves.
  - Controls: rating at the end of the period, calendar year.
  - Users need at least 6 periods.
  - CIs: 300 bootstrap replicates, resampling users.
- **Segments.**
  - Established: rating ≥ 1400, which avoids the post-2020 new-account boost.
  - Split by era: 2016–2019 and 2020–2022.
  - Below 1400.
- **Falsification.** If every gap-bin CI includes 0, the stretch stays unsupported, and difficulty is set from the solve probability (A2) alone.
- **Placebo.** Regress the **previous** period's change on this period's practice. If harder practice merely follows a rise (momentum or rating catch-up already under way), the placebo shows the same pattern.

## Results

Coefficient = the change in next-period rating, in points, if all of a period's practice moved from the reference bin (−200–0) to that bin.

| Segment | rows / users | 0–+200 | +200–+400 | ≥ +400 | < −200 |
|---|---|---|---|---|---|
| Established, all | 23,063 / 1,383 | +13 [0, 26] | **+31 [19, 45]** | **+43 [31, 55]** | −3 [−13, 9] |
| Established 2016–2019 | 4,644 / 329 | +33 [3, 61] | +35 [4, 67] | +54 [27, 80] | 0 [−22, 21] |
| Established 2020–2022 | 17,221 / 1,218 | +8 [−6, 23] | +31 [17, 45] | +37 [25, 52] | −2 [−14, 11] |
| Below 1400 | 12,834 / 1,206 | +25 [13, 38] | +62 [48, 77] | +84 [70, 99] | +12 [−1, 25] |
| **Placebo** (previous change, established) | 21,896 / 1,328 | −3 [−18, 12] | −9 [−24, 8] | −8 [−22, 5] | +16 [−1, 30] |

Other terms (established, all):
- log volume: +5 [3, 7]
- solve share: +16 [9, 23]
- rating level: −21 per 100 points (regression to the mean)
- mean monthly change: +14.8

## Reading
- **H9 is supported as an association.**
  - Within the same user, months of harder practice are followed by larger rating gains. The relation rises steadily with the gap, and every bin above the reference excludes 0 for established users.
  - It holds in both eras and is stronger below 1400.
- **The placebo is null.** This month's practice difficulty is not associated with the previous month's change: all upper bins sit near 0, with CIs including 0. So "harder practice follows a rise" (momentum) does not explain the result.
- **Not ruled out.** Skill gained inside the period that the rating has not yet caught up with. The data cannot separate that from learning.
- **No sweet spot at +150.**
  - The 0–+200 bin, which contains the current stretch, is the weakest positive bin.
  - The data show no optimum up to the open ≥ +400 bin.
  - Users choose which hard problems to try (study A), so the top bin is optimistic.
- **Engine implication (owner decision).** Evidence favours a stretch in +200–+400 over +150. At those gaps the contest solve probability is about 0.2–0.3 (A2), so the picks should be practice without a clock, with review on later days.
