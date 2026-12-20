#!/usr/bin/env python3
"""Error check of the placement simulation (simulate.py): how much of each reported share is chance or set-up?

1. Monte Carlo error: 95% interval of each share (Wilson, n = 4,000), and the spread over 20 seeds.
2. Slope mismatch: simulate.py estimates with the same slope that generated the answers. The app always estimates with
   0.6, so here answers come from a true slope a_true and the estimate uses 0.6.
3. Survey bias: the survey start is off on average (past solves overstate the current level for the owner), not only
   noisy.
4. Learners by tier: the share for Bronze, Silver and Gold learners apart.
5. Criterion: the app places at the rounded estimate (clampLevel), simulate.py tests the unrounded mean.
6. Groups of 500: the share when each test length is taken by its own 500 learners (the video's split), with intervals.
Vectorised over learners; seeded. Usage: .venv/bin/python research/placement/error_check.py  (writes error_check.json)
"""
import json
from pathlib import Path

import numpy as np

SEED, REPS, N_MAX, PRIOR_SD, WITHIN, A_APP = 20261220, 4000, 8, 3.0, 2.0, 0.6
GRID = np.arange(-5, 36, 0.1)


def wilson(k, n, z=1.96):
    p = k / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return [round(float(centre - half), 3), round(float(centre + half), 3)]


def simulate(rng, a_true, a_est=A_APP, sd_e=2.0, bias=0.0, reps=REPS):
    """Returns theta (reps,) and the posterior mean after n = 0..N_MAX problems (reps, N_MAX+1)."""
    theta = rng.uniform(1, 15, reps)
    mu0 = theta + bias + rng.normal(0, sd_e, reps)
    logp = -0.5 * ((GRID[None, :] - mu0[:, None]) / PRIOR_SD) ** 2
    means = np.zeros((reps, N_MAX + 1))
    for n in range(N_MAX + 1):
        w = np.exp(logp - logp.max(axis=1, keepdims=True))
        w /= w.sum(axis=1, keepdims=True)
        m = w @ GRID
        means[:, n] = m
        if n == N_MAX:
            break
        d = np.clip(np.rint(m), 1, 30)
        y = rng.random(reps) < 1 / (1 + np.exp(-a_true * (theta - d)))
        q = 1 / (1 + np.exp(-a_est * (GRID[None, :] - d[:, None])))
        logp += np.log(np.where(y[:, None], q, 1 - q))
    return theta, means


def shares(theta, means, rounded=False):
    est = np.clip(np.rint(means), 1, 30) if rounded else means
    hit = np.abs(est - theta[:, None]) <= WITHIN
    return hit.sum(axis=0), len(theta)


def row(k, n):
    return [{"n": i, "share": round(float(k[i] / n), 3), "ci95": wilson(int(k[i]), n)} for i in range(len(k))]


def main():
    rng = np.random.default_rng(SEED)
    out = {"seed": SEED, "reps": REPS, "prior_sd": PRIOR_SD, "a_app": A_APP, "within_levels": WITHIN}

    # 1. Monte Carlo error at the main setting (a = 0.6 true and estimated, survey sd 2)
    theta, means = simulate(rng, 0.6)
    k, n = shares(theta, means)
    out["main"] = row(k, n)
    seeds = [shares(*simulate(np.random.default_rng(1000 + s), 0.6))[0] / REPS for s in range(20)]
    seeds = np.array(seeds)
    out["seed_spread"] = [{"n": i, "mean": round(float(seeds[:, i].mean()), 3), "sd": round(float(seeds[:, i].std(ddof=1)), 4),
                           "min": round(float(seeds[:, i].min()), 3), "max": round(float(seeds[:, i].max()), 3)}
                          for i in range(N_MAX + 1)]

    # 2. slope mismatch: true slope varies, the app estimates with 0.6 (vs. the matched estimate of simulate.py)
    out["slope_mismatch"] = []
    for a_true in (0.3, 0.45, 0.6, 1.0):
        for sd_e in (2.0, 4.0):
            th, mm = simulate(rng, a_true, A_APP, sd_e)
            th2, mm2 = simulate(rng, a_true, a_true, sd_e)
            k1, _ = shares(th, mm)
            k2, _ = shares(th2, mm2)
            out["slope_mismatch"].append({"a_true": a_true, "survey_sd": sd_e,
                                          "app_estimates_with_0_6": row(k1, REPS), "estimates_with_true_slope": row(k2, REPS)})

    # 3. survey bias (start too high on average), app slope
    out["survey_bias"] = []
    for bias in (0.0, 2.0, 4.0, -2.0):
        th, mm = simulate(rng, 0.6, A_APP, 2.0, bias)
        kb, _ = shares(th, mm)
        out["survey_bias"].append({"bias_levels": bias, "by_n": row(kb, REPS)})

    # 4. by tier of the true level (main run)
    out["by_tier"] = []
    for name, lo, hi in (("bronze", 1, 6), ("silver", 6, 11), ("gold", 11, 15.0001)):
        sel = (theta >= lo) & (theta < hi)
        kt, nt = shares(theta[sel], means[sel])
        out["by_tier"].append({"tier": name, "learners": int(nt), "by_n": row(kt, nt)})

    # 5. rounded criterion (main run)
    kr, _ = shares(theta, means, rounded=True)
    out["rounded_estimate"] = row(kr, REPS)

    # 6. groups of 500, one test length per group (learners 500*(L-1) … 500*L-1 take L problems)
    out["groups_of_500"] = []
    for L in range(1, N_MAX + 1):
        sel = slice(500 * (L - 1), 500 * L)
        hit = int((np.abs(means[sel, L] - theta[sel]) <= WITHIN).sum())
        out["groups_of_500"].append({"test_length": L, "learners": 500, "within": hit, "share": round(hit / 500, 3), "ci95": wilson(hit, 500)})

    Path(__file__).with_name("error_check.json").write_text(json.dumps(out, indent=1) + "\n")
    fmt = lambda r, idx=(0, 3, 5, 8): " ".join(f"n{i}:{r[i]['share']:.3f}[{r[i]['ci95'][0]:.3f},{r[i]['ci95'][1]:.3f}]" for i in idx)
    print("main     ", fmt(out["main"]))
    print("seeds    ", " ".join(f"n{s['n']}:{s['mean']:.3f}±{s['sd']:.3f}({s['min']:.3f}-{s['max']:.3f})" for s in out["seed_spread"] if s["n"] in (5, 8)))
    for r in out["slope_mismatch"]:
        print(f"a_true={r['a_true']:<4} sd_e={r['survey_sd']}  app(0.6): {fmt(r['app_estimates_with_0_6'])}   matched: {fmt(r['estimates_with_true_slope'])}")
    for r in out["survey_bias"]:
        print(f"bias={r['bias_levels']:+}  {fmt(r['by_n'])}")
    for r in out["by_tier"]:
        print(f"{r['tier']:<7}({r['learners']})  {fmt(r['by_n'])}")
    print("rounded  ", fmt(out["rounded_estimate"]))
    print("groups   ", " ".join(f"{g['test_length']}:{g['within']}/500={g['share']:.2f}[{g['ci95'][0]:.2f},{g['ci95'][1]:.2f}]" for g in out["groups_of_500"]))


if __name__ == "__main__":
    main()
