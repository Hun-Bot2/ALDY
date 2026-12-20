#!/usr/bin/env python3
"""Placement test sizing: how many problems until the level estimate is within +-2 solved.ac levels?

Model (assumptions in README.md):
  P(solve) = sigmoid(a * (theta - d)), theta = learner level, d = problem level (solved.ac 1-30)
  prior from the survey: N(theta + e, 3^2), e ~ N(0, sd_e^2)
  each step gives the problem at the rounded posterior mean (1..30); grid posterior.
Stochastic, seeded. Usage: python3 research/placement/simulate.py  (writes results.json next to this file)
"""
import json
from pathlib import Path

import numpy as np

SEED, REPS, N_MAX, PRIOR_SD, WITHIN = 20261215, 4000, 10, 3.0, 2.0
GRID = np.arange(-5, 36, 0.1)


def run(rng, a, sd_e):
    within = np.zeros(N_MAX + 1)
    for _ in range(REPS):
        theta = rng.uniform(1, 15)
        mu0 = theta + rng.normal(0, sd_e)
        logp = -0.5 * ((GRID - mu0) / PRIOR_SD) ** 2
        for n in range(N_MAX + 1):
            p = np.exp(logp - logp.max())
            p /= p.sum()
            m = (GRID * p).sum()
            within[n] += abs(m - theta) <= WITHIN
            if n == N_MAX:
                break
            d = int(np.clip(round(m), 1, 30))
            y = rng.random() < 1 / (1 + np.exp(-a * (theta - d)))
            q = 1 / (1 + np.exp(-a * (GRID - d)))
            logp += np.log(q if y else 1 - q)
    return [round(float(x), 3) for x in within / REPS]


def main():
    rng = np.random.default_rng(SEED)
    rows = []
    for a in (0.3, 0.6, 1.0):
        for sd_e in (2.0, 4.0):
            share = run(rng, a, sd_e)
            rows.append({"a": a, "survey_error_sd": sd_e, "share_within_2_by_n": share})
            print(f"a={a} survey_error_sd={sd_e}:", " ".join(f"{x:.2f}" for x in share))
    out = {"seed": SEED, "reps": REPS, "prior_sd": PRIOR_SD, "within_levels": WITHIN, "rows": rows}
    Path(__file__).with_name("results.json").write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()
