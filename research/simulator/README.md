# H13–H14: learner simulator and policy comparison (offline, CPU)

**Purpose (owner, 2026-12-11).** A device that shows how recommendation policies play out under **stated assumptions**.
It does not claim to reproduce real human growth (S3 showed that prediction models do not).
Rules are fixed independently of the policies; the policy `goal_plan` calls the app's own `hosted/mastery/goal-plan.mjs`.

- Engine: `sim.mjs` (`ASSUMPTIONS`, `VARIANTS`, deterministic seeds). Runner: `run_h14.mjs` (worker threads).
- Replay format for visualisation: [replay-contract.md](replay-contract.md).
- Run: `SIM_VARIANT=<name> node research/simulator/run_h14.mjs --seeds 5 --learners 20 --days 180` (about 2 min each on 12 cores).
- Outputs (private): `private-learning/sim-v1/h14-summary-<variant>.json`, `h14-rows-<variant>.json`, `run-h14-variants.log`.

## Assumptions
| Part | Value | Source |
|---|---|---|
| Solve probability | logistic, intercept 0.082, slope 0.77 × Elo | A2 (contest exposure) |
| Monthly ability change | H9 gap-bin, volume, solve-share and level coefficients | H9 (observational, within-user) |
| Concept offsets | N(0, 100) at start; gain per solve, see variants | authored |
| Daily budget | 3 recommended problems | authored |
| Goal reached | ability + target-weighted concept offsets ≥ start + 400 | authored |

Variants (fixed before their results): concept gain `flat` (+4 per solve), `near` (+4 only if the problem is at most 200 below
ability), `none`; H9 bins counted over `attempts` (as measured) or `solved` attempts only (discount for self-selection).

## Results (5 seeds × 20 learners × 3 start ratings, 180 days; ability gain = mean change of hidden ability)
| Variant | random | popularity | level_matched | goal_plan (+300) | goal_plan +150 | reach target |
|---|---|---|---|---|---|---|
| base (flat, attempts) | **146–163** | 87–113 | 97–101 | 113–117 | 110–119 | popularity 97–100 %, level 78–90 %, goal_plan 0–32 % |
| concept none | **143–161** | 82–102 | 84–87 | 106–108 | 101–108 | none |
| concept near | **144–162** | 83–108 | 90–96 | 111–114 | 106–116 | ≤ 5 % |
| solved bins | 57–68 | 87–93 | **91–95** | 84–92 | 88–94 | popularity 93–100 %, level 70–88 %, goal_plan 0–15 % |
| solved bins, concept none | 54–63 | **77–81** | 78–79 | 72–76 | 74–77 | none |
| solved bins, concept near | 56–65 | 82–85 | **84–88** | 78–85 | 83–87 | ≤ 3 % |

## Reading
- **No policy ranking survives the assumptions.** Which policy "wins" is decided by two assumptions without data support:
  - H9 bins over all attempts reward attempting very hard problems even when nothing is solved, so `random` wins.
    Counting solved attempts only reverses this, and `random` is last.
  - Flat concept gain rewards the number of solves, so `popularity` (many easy problems) reaches the goal most often.
- Under every variant, `goal_plan` with +300 and with +150 are indistinguishable (differences within 5 points).
- The simulator therefore cannot support a claim that `goal_plan` speeds growth. Its use is to show a policy's
  behaviour (difficulty, concept coverage, unproductive attempts) under explicit assumptions, and to replay it.
