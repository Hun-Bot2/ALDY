"""Closed-loop matrix: truth model x observation regime x learner model, one fixed recommendation rule.

Same 200 Codeforces learners as the goal simulation (seeds-v3), 180 days, one recommended attempt a day.
Every learner model is fed through the same recommender (production difficulty terms: 0.5 D + 0.3 I, tau 0.7,
Gumbel noise 0.03 for the other score terms). Only the learner model and what it is allowed to see change.

Truth models
  path    theta = the learner's real rating path; y ~ Bernoulli(sigmoid(0.0822 + 0.004458 (theta - d)))  (A2 curve)
  fixed   theta = starting rating; same curve
  misspec theta = real path; empirical binned curve (saturates near 0.95) and a per-problem offset N(0, 150^2)
Observation regimes (what the learner model receives)
  succ      successes only (current product)
  full      success and failure of every attempt
  partial   success recorded w.p. 0.9, failure w.p. 0.3, 20% of recommendations not attempted; recorded rows only
  exposure  partial records + the list of recommendations; an unrecorded recommendation enters the likelihood as
            P(no record) = s + (1-s)(1 - rs p - rf (1-p)) with assumed (s, rs, rf)
  exposure_wrong  same, but the true success-record rate is 0.6 while the model assumes 0.9
Learner models
  q90    engine-2 ability-q90-v1 (successes only by construction)
  lap    calibration-v1 (engine-1): sequential Laplace update of a logistic ability, drift 25/week
  irt    same without drift (static Bayesian Rasch with anchored difficulties)
  elo    theta += K (y - p), K = 40, point estimate
"""
import json, math, sys, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
L = json.load(open(f"{HERE}/learners.json")); GRID = np.array(L["grid"], float); LEARNERS = L["learners"]
def _daily(path, r0, days=180):
    out, th, j = [], r0, 0
    for day in range(days):
        while j < len(path) and path[j][0] <= day: th = path[j][1]; j += 1
        out.append(th)
    return out
for _l in LEARNERS: _l["daily"] = _daily(_l["path"], _l["r0"])
EMP = json.load(open("/private/tmp/claude-501/s/536055809729/scratchpad/sim/empirical-curve.json"))
EX, EY = np.array([e[0] for e in EMP], float), np.array([e[1] for e in EMP], float)
A = math.log(10) / 400; TAU = 0.7; B0, B1 = 0.0822, 0.004458
sig = lambda x: 1 / (1 + np.exp(-x))

def true_p(truth, theta, d, eps):
    if truth == "misspec": return np.interp(theta - d + eps, EX, EY)
    return sig(B0 + B1 * (theta - d))

def theta_at(path, day, r0):
    th = r0
    for t, r in path:
        if t <= day: th = r
        else: break
    return th

def marginal(mu, sd, d):  # production predict(): probit-approximated marginal over N(mu, sd^2)
    return sig(A * (mu - d) / np.sqrt(1 + math.pi * A * A * sd * sd / 8))

class Q90:
    def __init__(s, r0, hist): s.r0, s.ds = r0, list(hist)
    def see(s, d, y, recommended=False):
        if y == 1: s.ds.append(d)
    def miss(s, d, assume): pass
    def est(s):
        w = s.ds[-40:]; n = len(w)
        if not n: return s.r0, 290.0
        q = sorted(w)[min(n - 1, int(0.9 * (n - 1) + 0.5))]
        return s.r0 + 0.6 * (q - s.r0), 220 + 70 * (40 - n) / 39

class Lap:  # calibration-v1: one Newton step per observation, Gaussian prior, optional drift per day
    def __init__(s, r0, hist, drift_week=25.0, prior_sd=350.0, hist_y=None):
        s.m, s.v, s.q = float(r0), prior_sd ** 2, (drift_week ** 2) / 7
        for d in hist: s._step(d, 1)   # pre-start records are successes (as the app holds them)
    def day(s): s.v += s.q
    def _step(s, d, y):
        p = 1 / (1 + math.exp(-A * (s.m - d))); s.v = 1 / (1 / s.v + A * A * p * (1 - p)); s.m += s.v * A * (y - p)
    def see(s, d, y, recommended=False): s._step(d, y)
    def miss(s, d, assume):  # Laplace step on log P(no record | theta)
        sk, rs, rf = assume; p = 1 / (1 + math.exp(-A * (s.m - d)))
        P = sk + (1 - sk) * (1 - rs * p - rf * (1 - p)); dp = A * p * (1 - p); c = (1 - sk) * (rs - rf)
        g = -c * dp / P                                   # d/dm log P
        h = -c * A * (1 - 2 * p) * dp / P - (c * dp / P) ** 2   # d2/dm2 log P
        info = max(1e-12, -h); s.v = 1 / (1 / s.v + info); s.m += s.v * g
    def est(s): return s.m, math.sqrt(s.v)

class Elo:
    def __init__(s, r0, hist, K=40.0): s.m, s.K = float(r0), K
    def day(s): pass
    def see(s, d, y, recommended=False): s.m += s.K * (y - 1 / (1 + math.exp(-A * (s.m - d))))
    def miss(s, d, assume): pass
    def est(s): return s.m, 0.0

def make(model, r0, hist):
    if model == "q90": return Q90(r0, hist)
    if model == "lap": return Lap(r0, hist)
    if model == "irt": return Lap(r0, hist, drift_week=0.0)
    if model == "elo":
        e = Elo(r0, hist)
        for d in hist: e.see(d, 1)
        return e
    raise ValueError(model)

def run(truth, regime, model, goal=None, reps=3, days=180, seed=1):
    rng = np.random.default_rng(seed)
    rows = []
    for rep in range(reps):
        for li, l in enumerate(LEARNERS):
            r0, path = l["r0"], l["path"]; m = make(model, r0, l["hist"])
            tr = []
            for day in range(days):
                if hasattr(m, "day"): m.day()
                mu, sd = m.est()
                p_m = marginal(mu, sd, GRID); F = sd * sd * A * A * p_m * (1 - p_m)
                score = 0.5 * np.clip(1 - np.abs(p_m - TAU) / TAU, 0, 1) + 0.3 * F / (1 + F)
                if goal:
                    week = day // 7; ms = r0 + goal * (week + 1) / math.ceil(days / 7)
                    score = score + 0.5 * np.clip(1 - np.abs(GRID - min(ms, r0 + goal)) / 300, 0, 1)
                score = score + rng.gumbel(0, 0.03, len(GRID))
                k = int(np.argmax(score)); d = GRID[k]
                th = r0 if truth == "fixed" else l["daily"][day]
                eps = rng.normal(0, 150) if truth == "misspec" else 0.0
                pt = float(true_p(truth, th, d, eps)); y = int(rng.random() < pt)
                attempted = True
                if regime == "succ":
                    if y: m.see(d, 1)
                elif regime == "full":
                    m.see(d, y)
                else:
                    rs_true = 0.6 if regime == "exposure_wrong" else 0.9
                    attempted = rng.random() >= 0.2
                    rec = attempted and rng.random() < (rs_true if y else 0.3)
                    if rec: m.see(d, y)
                    elif regime in ("exposure", "exposure_wrong"): m.miss(d, (0.2, 0.9, 0.3))
                tr.append((day, d, th, mu, float(p_m[k]), pt, y if attempted else -1))
            rows.append({"r0": r0, "tr": tr})
    return rows

def summarize(rows, days=180):
    out = {}
    cuts = [0, 45, 90, 135, 180] if days == 180 else [round(days * k / 4) for k in range(5)]
    per = []
    for a, b in zip(cuts, cuts[1:]):
        sel = [t for r in rows for t in r["tr"] if a <= t[0] < b and t[6] >= 0]
        per.append({"days": f"{a+1}-{b}", "solve": round(float(np.mean([t[6] for t in sel])), 3), "p_model": round(float(np.mean([t[4] for t in sel])), 3)})
    out["periods"] = per
    for day in (0, 27, 89, 179):
        if day >= days: continue
        gap = np.array([r["tr"][day][3] - r["tr"][day][2] for r in rows])
        drift = np.array([r["tr"][day][3] - r["r0"] for r in rows])
        out[f"d{day+1}"] = {"est_minus_true_median": round(float(np.median(gap))), "mae": round(float(np.mean(np.abs(gap)))),
                             "est_minus_r0_median": round(float(np.median(drift))),
                             "pick_minus_r0_median": round(float(np.median([r["tr"][day][1] - r["r0"] for r in rows])))}
    M = [sum(t[6] - t[5] for t in r["tr"] if t[6] >= 0) for r in rows]; V = [sum(t[5] * (1 - t[5]) for t in r["tr"] if t[6] >= 0) for r in rows]
    out["martingale"] = {"mean": round(float(np.mean(M)), 3), "se": round(float(np.std(M) / math.sqrt(len(M))), 3), "M2": round(float(np.mean(np.square(M))), 2), "sum_pq": round(float(np.mean(V)), 2)}
    return out

if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "matrix"
    res = {}
    if which == "calib":
        res["q90/succ/path"] = summarize(run("path", "succ", "q90"))
    elif which == "matrix":
        for truth in ("path", "fixed", "misspec"):
            for regime in ("succ", "full", "partial", "exposure", "exposure_wrong"):
                for model in ("q90", "lap", "irt", "elo"):
                    if model == "q90" and regime not in ("succ", "full"): continue  # q90 ignores failures and exposure
                    key = f"{model}/{regime}/{truth}"; res[key] = summarize(run(truth, regime, model)); print(key, json.dumps(res[key]["d180"]), [p["solve"] for p in res[key]["periods"]], flush=True)
    elif which == "goal":
        for model, regime in (("q90", "succ"), ("lap", "full"), ("lap", "exposure")):
            for goal in (None, 400):
                key = f"{model}/{regime}/path/goal{goal or 0}"; res[key] = summarize(run("path", regime, model, goal=goal)); print(key, json.dumps(res[key]["d180"]), [p["solve"] for p in res[key]["periods"]], flush=True)
    json.dump(res, open(f"{HERE}/matrix-{which}.json", "w"), indent=1)
    if which == "calib": print(json.dumps(res, indent=1))
