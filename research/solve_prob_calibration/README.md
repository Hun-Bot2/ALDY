# Study A: success probability vs rating gap (denkCF, offline, CPU)

Question: does ALDY's success model `p = sigmoid(ln10/400 · (r − d))` (`calibration.mjs`) match real Codeforces outcomes?

- Run: `private-learning/venvs/encoder/bin/python research/solve_prob_calibration/run.py` (≈140 s).
- Output: `private-learning/solve-prob-calibration-v1/results.json` (private).

## Setup
- **Data:** 17,607,999 submissions → 6,871,796 (user, problem) pairs with a problem rating and r > 0.
- **Variables:** r = rating at the first submission, d = problem rating.
- **Outcomes:**
  - `first_ok`: the first submission is accepted.
  - `solved_ever`: any submission is accepted.
- **Split:** by user hash, 80% train and 20% test.
- **Main window:** before 2023. Later solves may include AI help.

## Results (pre-2023, test users n = 435,277 pairs)

| Outcome | Base rate | Elo (ALDY) Brier / ECE | Fitted logistic Brier / ECE | Fitted slope ÷ Elo slope |
|---|---|---|---|---|
| first_ok | 0.558 | 0.267 / 0.196 | 0.223 / 0.019 | 0.23 |
| solved_ever | 0.935 | 0.257 / 0.329 | 0.058 / 0.008 | 0.29 |

first_ok by gap (r − d): −800 → 0.31, −400 → 0.38, 0 → 0.50, +400 → 0.67, +800 → 0.81. The 2023+ window has the same shape.

## Reading
- **The Elo model is badly miscalibrated on attempted problems.** The gap matters about four times less than Elo assumes, and one fitted logistic curve fixes calibration. Separate fits per rating band add nothing.
- **These numbers cannot justify a recommendation stretch.** Users choose what to attempt, and a problem a user opened and gave up on without submitting is never recorded. So the data measures P(solve | chose to attempt), not P(solve | was recommended). Even at d = r + 800, 79% of attempts end in a solve.
- **Next (A2):** use contest participation, where every problem of the round is shown to the participant. An unsolved problem in a round the user took part in then counts as a real failure. Codeforces defines problem ratings this way, so A2 can calibrate P(solve | exposed).

## A2: forced exposure (contest rounds) — `run_a2.py` (≈35 s)

**Setup**
- **Participant:** a user who submits anything to a rated Codeforces round (div1–4, div1+2, educational, global) inside the round's window.
- **Exposure:** every rated problem of that round counts as seen by the participant.
- **Success:** accepted inside the window.
- **Size:** 789,069 participations, 5,024,497 exposures, 45.2% solved.
- **Output:** `results-a2.json`.

| Window | Base rate | Elo (ALDY) Brier / ECE | Fitted Brier / ECE | Fitted slope ÷ Elo | r − d at p = 0.5 / 0.7 / 0.85 |
|---|---|---|---|---|---|
| pre-2023 | 0.447 | 0.0860 / 0.028 | 0.0859 / 0.028 | 0.77 | −18 / +172 / +371 |
| 2023+ | 0.452 | 0.0842 / 0.041 | 0.0818 / 0.026 | 0.82 | −67 / +112 / +299 |

Solve rate by gap (pre-2023): −800 → 0.02, −400 → 0.15, −200 → 0.36, 0 → 0.65, +200 → 0.83, +400 → 0.91, ≥ +600 → ~0.95 (ceiling).

**Reading**
- **Elo holds once exposure is controlled.** It is calibrated (ECE 0.028), and a fitted curve barely improves it. Study A's miscalibration came from attempt selection, not from the model. The fitted slope is slightly shallower (0.77–0.82 of Elo), and shallower still in div3/div4 (0.6–0.75).
- **Correction (2026-12-23, `solve_target`).** The ECE and the +172 come from one line over all gaps. Between 50% and 85% Elo is 7–11 points too low; near the rating 70% is at about +82.
- **What the current stretch means.** ALDY's +150 stretch (d = r + 150) corresponds to about a 0.37 contest-solve probability. An 85%-style target would be d ≈ r − 370. These are time-limited contest solves; practice without a clock should be higher. That gap is not measured here.
- **Era shift.** 2023+ solve rates are higher at the same gap (0.65 → 0.71 at gap 0). This fits AI-assisted solving or rating drift, so pre-2023 stays the main window.
- **Use in the simulator.** This curve is the S1 success model. It says nothing about learning, which is S2.

## A3: does a break lower performance? — `run_gap.py` (≈50 s)

**Setup.** As A2 (forced exposure, pre-2023). Gap = time from the user's previous submission of any kind to the round
start. Codeforces keeps the rating while a user is away, so r is the pre-break rating and a drop shows as a negative
logit offset at the same r − d. Categories follow the survey's `break_length`; "none" < 14 days is our definition.
User-clustered 95% intervals. 280,175 participations with an earlier submission, 1,658,179 exposures.

| Break | Exposures | Logit offset [95%] | CF points | solved.ac levels (a = 0.41 / 0.6) |
|---|---|---|---|---|
| < 1 month | 73,383 | −0.08 [−0.12, −0.04] | −18 | −0.19 / −0.13 |
| 1–6 months | 44,593 | +0.06 [+0.01, +0.11] | +12 | +0.14 / +0.09 |
| 6–12 months | 3,307 | +0.09 [−0.10, +0.29] | +21 | +0.23 / +0.16 |
| > 1 year | 1,400 | −0.12 [−0.41, +0.17] | −27 | −0.30 / −0.20 |

**Reading.** Codeforces contestants who come back perform within about a third of a level of their old rating, and
breaks over six months are too rare here to say more (the interval spans ±0.7 levels). Limits: the dataset is about
15,000 active users, and a user who returns straight into a rated round has chosen to; returning BOJ learners may
differ. This does not support shifting the start level by break length; BOJ placement records with `break_length`
can measure it directly.

## A4: start level after a break (2026-12-20)

`run_start_level.py` → `private-learning/solve-prob-calibration-v1/results-a4.json` (21 s, CPU, pre-2023 only).
Codeforces users back in a rated round after a break, ≥ 5 rated solves before it. Truth = skill in the first 3 rated
rounds after the return (forced exposure, flat prior on 0–4000, pooled slope 0.78 × Elo; truth SD median ≈ 180 points,
so about 150 points of every MAE is the truth's own noise). Error = candidate − truth; 92 points per solved.ac level.

| candidate (before the break) | 6 months + (n 688) MAE · bias | 1–6 months (n 6,968) MAE · bias |
|---|---|---|
| rating before the break | 267 · +3 | 228 · −14 |
| p75 of solved problem ratings | 294 · −91 | 279 · −141 |
| mean | 380 · −312 | 410 · −364 |
| median | 421 · −364 | 455 · −419 |
| p25 (the app's rule) | 634 · −618 | 677 · −665 |
| max | 644 · +599 | 649 · +620 |

On Codeforces the 25th percentile starts returners about 6.7–7.2 levels too low; the 75th percentile is the best
solve-based summary (≈1–1.5 levels low), and the rating before the break is best overall (no drop, as in A3).
Limits: Codeforces practice solves, not Baekjoon; the 800 floor of problem ratings squeezes the low end; returners chose
to come back to contests. Adopted 2026-12-20: the app's start level is the 75th percentile (hosted/mastery/placement.mjs startPointLevel).
