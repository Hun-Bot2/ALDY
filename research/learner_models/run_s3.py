"""S3: do the S2 learner models generate realistic long-run growth? (denkCF pre-2023, offline, CPU)

For each held-out user, feed the user's real problem sequence (difficulty, concepts, order) into each model, sample
outcomes from the model (not the real outcomes), let the model update its ability, and compare the simulated
ability change after 100 / 200 / 400 attempts with the user's real Codeforces rating change over the same attempts.
A simulator passes if the distribution of changes matches (Wasserstein distance, quantiles) and the per-user ranking
agrees (Spearman). Real rating moves only through contests; ability and rating are different quantities, so this is
a plausibility check, not a proof.
"""
import json, math, os, sys, time
import numpy as np
from scipy.stats import spearmanr, wasserstein_distance
sys.argv = [sys.argv[0]]; os.environ.setdefault("N_TRAIN", "3318"); os.environ.setdefault("N_TEST", "1150")
src = open(os.path.join(os.path.dirname(__file__), "run_s2.py")).read()
exec(src[:src.index("def elo_pass")])  # data loading and constants from S2 (same users, same split)
S2 = json.load(open(f"{OUT}/results-s2.json"))
K, K2 = S2["elo_params"]["K"], S2["elo_params"]["K2"]; ca, cb = S2["elo_params"]["calibration"]
pf = S2["pfa_coef"]; HORIZONS = (100, 200, 400); R = 20
rng = np.random.default_rng(11)
test = [s for s in seqs if s["test"] and len(s["y"]) > 100]
def sim_elo(s, k=K, k2=K2):
    th, off, out = s["r0"], np.zeros(len(CONC)), {}
    for t, (d, cs) in enumerate(zip(s["d"], s["c"])):
        idx = list(cs); z = LN * (th + off[idx].mean() - d); p_raw = 1 / (1 + math.exp(-z)); p = 1 / (1 + math.exp(-(ca + cb * z)))
        y = rng.random() < p; th += k * (y - p_raw); off[idx] += k2 * (y - p_raw)
        if t + 1 in HORIZONS: out[t + 1] = th - s["r0"]
    return out
def sim_pfa(s):
    # PFA ability in rating points: the shift of d that keeps p fixed, i.e. (non-gap terms) / (gap coefficient · LN)
    succ, fail = np.zeros(len(CONC)), np.zeros(len(CONC)); ts = tf = 0; out = {}; g = pf["gap0"] * LN
    for t, (d, cs) in enumerate(zip(s["d"], s["c"])):
        idx = list(cs); extra = pf["log_succ_concept"] * np.log1p(succ[idx]).mean() + pf["log_fail_concept"] * np.log1p(fail[idx]).mean() + pf["log_succ_total"] * math.log1p(ts) + pf["log_fail_total"] * math.log1p(tf)
        p = 1 / (1 + math.exp(-(pf["intercept"] + g * (s["r0"] - d) + extra))); y = rng.random() < p
        if y: succ[idx] += 1; ts += 1
        else: fail[idx] += 1; tf += 1
        if t + 1 in HORIZONS:
            e = pf["log_succ_concept"] * np.log1p(succ).mean() + pf["log_fail_concept"] * np.log1p(fail).mean() + pf["log_succ_total"] * math.log1p(ts) + pf["log_fail_total"] * math.log1p(tf)
            out[t + 1] = e / g
    return out
res = {"users": len(test), "runs_per_user": R, "horizons": {}}
SUBSETS = {"all": lambda s: True, "established_r0_ge_1400": lambda s: s["r0"] >= 1400}
for sub, keep in SUBSETS.items():
  res["horizons"][sub] = {}
  for h in HORIZONS:
    us = [s for s in test if len(s["y"]) >= h and keep(s)]
    real = np.array([s["r"][h - 1] - s["r0"] for s in us]); row = {"n": len(us), "real": None, "models": {}}
    q = lambda a: {k: float(v) for k, v in zip(("p10", "p25", "p50", "p75", "p90", "mean"), [*np.percentile(a, [10, 25, 50, 75, 90]), a.mean()])}
    row["real"] = q(real)
    for name, f in (("E_elo_learn", sim_elo), ("P_pfa", sim_pfa), ("E_elo_K16", lambda s: sim_elo(s, 16, 4))):
        sim = np.array([np.mean([f(s)[h] for _ in range(R)]) for s in us])
        row["models"][name] = {**q(sim), "wasserstein": float(wasserstein_distance(real, sim)), "spearman": float(spearmanr(real, sim).statistic)}
    naive = np.array([np.median(s["d"][max(0, h - 20):h]) - np.median(s["d"][:20]) for s in us])
    row["models"]["N_choice_drift"] = {**q(naive), "wasserstein": float(wasserstein_distance(real, naive)), "spearman": float(spearmanr(real, naive).statistic)}
    res["horizons"][sub][h] = row
    print(sub, h, "n", len(us), "real", {k: round(v) for k, v in row["real"].items()}, flush=True)
    for m, v in row["models"].items(): print("  ", m, {k: round(v[k]) for k in ("p10", "p50", "p90", "mean")}, "W", round(v["wasserstein"]), "rho", round(v["spearman"], 3), flush=True)
json.dump(res, open(f"{OUT}/results-s3.json", "w"), indent=1)
print(f"done {time.time()-t0:.0f}s")
