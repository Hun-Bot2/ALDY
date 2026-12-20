#!/usr/bin/env python3
"""Which slope should the app calculate with? Real slope from the Codeforces study (A2: 0.78 x Elo, times 92 CF points
per solved.ac level -> 0.41-0.47), app slope 0.40-0.70. Same learners, survey errors and answer draws for every app
slope (common random numbers), so differences between app slopes are not chance. Learners uniform Bronze V - Platinum I,
survey error SD 2, share within +-2 levels after 5 and 8 problems, and the calibration of the app's stated solve chance
(mean |stated - real| over the problems asked). 20 seeds x 4,000 learners.
Usage: .venv/bin/python research/placement/slope_compare.py  (writes slope_compare.json)
"""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
import error_check as E

def run(a_true, a_est, theta, mu0, U):
    reps = len(theta)
    logp = -0.5 * ((E.GRID[None, :] - mu0[:, None]) / E.PRIOR_SD) ** 2
    hit = {}; gap = []
    for n in range(9):
        w = np.exp(logp - logp.max(axis=1, keepdims=True)); w /= w.sum(axis=1, keepdims=True)
        m = w @ E.GRID
        if n in (5, 8): hit[n] = np.abs(m - theta) <= 2
        if n == 8: break
        d = np.clip(np.rint(m), 1, 30)
        p_true = 1 / (1 + np.exp(-a_true * (theta - d)))
        p_said = w @ (1 / (1 + np.exp(-a_est * (E.GRID[None, :] - d[:, None])))).T if False else (w * (1 / (1 + np.exp(-a_est * (E.GRID[None, :] - d[:, None]))))).sum(axis=1)
        gap.append(np.abs(p_said - p_true))
        y = U[:, n] < p_true
        q = 1 / (1 + np.exp(-a_est * (E.GRID[None, :] - d[:, None])))
        logp += np.log(np.where(y[:, None], q, 1 - q))
    return hit[5].mean(), hit[8].mean(), float(np.mean(gap))

A_TRUE = (0.41, 0.44, 0.47)
A_EST = (0.40, 0.45, 0.50, 0.55, 0.60, 0.65, 0.70)
res = {f"{t}": {f"{e}": {"n5": [], "n8": [], "calib": []} for e in A_EST} for t in A_TRUE}
for seed in range(20):
    rng = np.random.default_rng(1000 + seed)
    theta = rng.uniform(1, 20, 4000); mu0 = theta + rng.normal(0, 2, 4000); U = rng.random((4000, 8))
    for t in A_TRUE:
        for e in A_EST:
            n5, n8, c = run(t, e, theta, mu0, U)
            r = res[f"{t}"][f"{e}"]; r["n5"].append(n5); r["n8"].append(n8); r["calib"].append(c)
out = {}
for t in A_TRUE:
    base = res[f"{t}"]["0.6"]
    out[t] = {}
    for e in A_EST:
        r = res[f"{t}"][f"{e}"]
        d8 = np.array(r["n8"]) - np.array(base["n8"])
        out[t][e] = {"n5": round(float(np.mean(r["n5"])), 4), "n8": round(float(np.mean(r["n8"])), 4),
                     "calib_gap": round(float(np.mean(r["calib"])), 4),
                     "n8_minus_app": round(float(d8.mean()), 4),
                     "n8_minus_app_ci95": [round(float(d8.mean() - 1.96 * d8.std(ddof=1) / np.sqrt(len(d8))), 4),
                                           round(float(d8.mean() + 1.96 * d8.std(ddof=1) / np.sqrt(len(d8))), 4)]}
Path(__file__).with_name("slope_compare.json").write_text(json.dumps({str(k): v for k, v in out.items()}, indent=1) + "\n")
for t, row in out.items():
    print("real", t)
    for e, v in row.items():
        print(f"  app {e:.2f}: n5 {v['n5']:.3f} n8 {v['n8']:.3f} vs0.6 {v['n8_minus_app']:+.4f} {v['n8_minus_app_ci95']} calib {v['calib_gap']:.3f}")
