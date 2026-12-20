#!/usr/bin/env python3
"""Data for the homepage placement figures (aggregates only). Learners span Bronze V – Platinum I (θ uniform on 1–20),
the app estimates with slope 0.45 (as in the app, hosted/mastery/placement.mjs), 4,000 learners per setting, seeded. Wilson 95% intervals.

1. accuracy: share within ±2 levels after n = 0…10 problems, true slope 0.3 / 0.45 / 0.6, survey error sd 2 and 4.
2. tiers: the same after 5 and 8 problems for Bronze, Silver, Gold and Platinum learners (real slope 0.45, survey sd 2),
   8,000 learners so each tier has about 2,000.
3. est_slope: share after 8 for true slope (rows) × the slope the app calculates with (dots), survey sd 2.
4. curve: P(solve) by skill − problem level for slope 0.6 and 0.41–0.47, and Codeforces contest solve rates by rating
   gap (study A2, pre-2023 test users) converted at 92 Codeforces points per solved.ac level.
Usage: .venv/bin/python research/placement/chart_data.py  (writes chart_data.json)
"""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
import error_check as E

HI = 20.0
APP = 0.45
def simulate(rng, a_true, a_est, sd_e, reps=4000):
    theta = rng.uniform(1, HI, reps)
    mu0 = theta + rng.normal(0, sd_e, reps)
    logp = -0.5 * ((E.GRID[None, :] - mu0[:, None]) / E.PRIOR_SD) ** 2
    means = np.zeros((reps, 11))
    for n in range(11):
        w = np.exp(logp - logp.max(axis=1, keepdims=True)); w /= w.sum(axis=1, keepdims=True)
        m = w @ E.GRID; means[:, n] = m
        if n == 10: break
        d = np.clip(np.rint(m), 1, 30)
        y = rng.random(reps) < 1 / (1 + np.exp(-a_true * (theta - d)))
        q = 1 / (1 + np.exp(-a_est * (E.GRID[None, :] - d[:, None])))
        logp += np.log(np.where(y[:, None], q, 1 - q))
    return theta, means

def point(hit):
    k, n = int(hit.sum()), len(hit)
    return {"share": round(k / n, 4), "ci95": [round(v, 4) for v in E.wilson(k, n)], "n": n}

rng = np.random.default_rng(20261222)
out = {"learners": "theta uniform 1-20 (Bronze V - Platinum I)", "app_slope": APP, "within": 2, "accuracy": [], "tiers": [], "est_slope": [], "curve": {}}
for sd_e in (2.0, 4.0):
    for a in (0.3, 0.45, 0.6):
        th, mm = simulate(rng, a, APP, sd_e)
        hit = np.abs(mm - th[:, None]) <= 2
        out["accuracy"].append({"survey_sd": sd_e, "a_true": a, "by_n": [point(hit[:, n]) for n in range(11)]})
th, mm = simulate(rng, 0.45, APP, 2.0, reps=8000)
for name, lo, hi in (("bronze", 1, 6), ("silver", 6, 11), ("gold", 11, 16), ("platinum", 16, 20.0001)):
    sel = (th >= lo) & (th < hi); hit = np.abs(mm[sel] - th[sel, None]) <= 2
    out["tiers"].append({"tier": name, "n5": point(hit[:, 5]), "n8": point(hit[:, 8])})
for a in (0.3, 0.41, 0.47, 0.6, 0.8, 1.0):
    row = {"a_true": a, "by_est": []}
    for ae in (0.3, 0.4, 0.45, 0.5, 0.6, 0.8, 1.0):
        th, mm = simulate(rng, a, ae, 2.0)
        row["by_est"].append({"a_est": ae, **point(np.abs(mm[:, 8] - th) <= 2)})
    out["est_slope"].append(row)
a2 = json.load(open("private-learning/solve-prob-calibration-v1/results-a2.json"))["windows"]["pre2023"]
out["curve"] = {"cf_points_per_level": 92, "codeforces": [{"levels": round(int(g) / 92, 3), "cf_gap": int(g), "p": round(v["p"], 4), "n": v["n"]}
                for g, v in sorted(a2["curve"].items(), key=lambda kv: int(kv[0])) if v["n"] >= 500],
                "slope_vs_elo": a2["params"]["slope_vs_elo"]}
Path(__file__).with_name("chart_data.json").write_text(json.dumps(out, indent=1) + "\n")
for r in out["accuracy"]:
    print(r["survey_sd"], r["a_true"], " ".join(f"{p['share']:.3f}" for p in r["by_n"]))
for t in out["tiers"]:
    print(t["tier"], t["n5"], t["n8"])
for r in out["est_slope"]:
    s = [p["share"] for p in r["by_est"]]; print(r["a_true"], min(s), max(s))
print(len(out["curve"]["codeforces"]), out["curve"]["codeforces"][:3])
