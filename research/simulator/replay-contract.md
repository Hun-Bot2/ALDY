# Simulator replay contract (aldy-sim-v1)

The simulation engine (`research/simulator/sim.mjs`) and any visualisation are separate. A visualisation reads only
the files below and never changes simulation results. Visual design is done in a separate design session.

## Produce
`node research/simulator/run_h14.mjs --seeds 1 --learners 5 --days 180 --log`
writes one JSONL file per (policy, seed, start rating) to `private-learning/sim-v1/replay-<policy>-s<seed>-r<start>.jsonl`,
plus `h14-summary.json` (assumptions, aggregates) and `h14-rows.json` (one row per learner).
The same seed, start rating and learner index always produce the same learner, so policies can be replayed side by side.

## Events (one JSON object per line, in simulation order)
| type | fields | meaning |
|---|---|---|
| `attempt` | `seed, simulation_day, learner_id, policy, problem_key, concept, problem_difficulty, ability, p_success, success` | one recommended problem attempted. `ability` is the hidden simulated ability including the concept offset; `p_success` is the model probability (A2 calibration); `concept` is the problem's first trusted concept |
| `month` | `seed, simulation_day, learner_id, policy, ability_before, ability_after, gain` | the 30-day ability update (H9 coefficients) |
| `goal_reached` | `seed, simulation_day, learner_id, policy` | first day the target-weighted performance reached the target rating |

- Difficulties and abilities are on the Codeforces rating scale.
- `problem_key` is a catalog key (`codeforces:<contest><index>`); titles and statements are not part of the replay.
- Fields are only added in a new contract version; existing fields keep their meaning.

## Meaning and limits
The replay shows how policies behave under the stated assumptions in `ASSUMPTIONS` (sim.mjs). It is not a record or
prediction of a real learner.
