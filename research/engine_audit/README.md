# Engine-2 structural audit (2026-12-13)

**Question.** Is the engine-2 problem (falling estimates, goal pace overriding difficulty) a parameter problem or a structural one?
**Result.** Structural. Owner adopted the five root causes and the keep/discard table on 2026-12-13 (`AUDIT.md`, Korean).
- `sim_matrix.py`: closed-loop matrix (truth × observation regime × learner model) → `matrix-results.md`.
- `e1_offline.py`: learner models on real Codeforces sequences (first-submission outcome).
- `e3_offline.py` → `e3-results.json` (2026-12-14): engine-3 check (R35). Only eventually solved problems are visible;
  first submission accepted = independent (y=1), accepted after a wrong one = helped (y=0). 2,000 test-split users,
  standard library + numpy. Next-first-submission AUC 0.705 (engine-1 0.665, official rating 0.675); mean predicted
  0.563 vs actual 0.581 (engine-1 0.952); median error vs rating 90 days later at record 80: 218 (engine-1 455).
  User-cluster bootstrap (2,000 resamples, seed 7), 95% CI: AUC engine-3 − engine-1 +0.040 [0.036, 0.045],
  engine-3 − official rating +0.030 [0.020, 0.048]; mean predicted − actual engine-1 +0.371 [0.362, 0.378],
  engine-3 −0.018 [−0.019, −0.017]; mean error at record 80 engine-3 − engine-1 −245 [−262, −227], engine-3 − rating
  +90 [81, 100]. Helped share 0.384 is the proxy's, not the app's.
  Each solve was applied at its first submission, before it was solved. Replayed at the time of the solve
  (`research/ability_estimate`, 2026-12-23), AUC engine-3 is 0.7048 instead of 0.7052 and the conclusion stands.

**Provenance.** Byte-identical copies of the session scratch files that produced the results (moved from the public
repo's working session on 2026-12-13). The scripts still name their scratch input paths; inputs and outputs now live in
`private-learning/engine-audit-v1/` (`learners.json`, `matrix-*.json`, `e1-results.json`, `e1.log`) and
`private-learning/goal-sim-v1/empirical-curve.json`. Point the paths there to rerun.
