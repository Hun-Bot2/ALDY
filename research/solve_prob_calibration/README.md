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
- **What the current stretch means.** ALDY's +150 stretch (d = r + 150) corresponds to about a 0.37 contest-solve probability. An 85%-style target would be d ≈ r − 370. These are time-limited contest solves; practice without a clock should be higher. That gap is not measured here.
- **Era shift.** 2023+ solve rates are higher at the same gap (0.65 → 0.71 at gap 0). This fits AI-assisted solving or rating drift, so pre-2023 stays the main window.
- **Use in the simulator.** This curve is the S1 success model. It says nothing about learning, which is S2.
