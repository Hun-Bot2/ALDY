"""E1: learner models on real Codeforces sequences, same users, same order, same targets (offline, CPU).

Unit: a user's first submission to a rated problem, in time order. y = that first submission is accepted (as in S2).
The share of first-submitted problems the user solves at any time is reported too (it is close to 1, so it carries
almost no failures). Users with >= 50 such attempts and a positive rating at
their first attempt; hash split 3:1 into train/test users; sample sizes N_TRAIN / N_TEST.
All models start from the same prior: the official rating at the user's first attempt (sd 250) and then see only the
practice sequence, under one of two regimes:
  F  (full)     every past attempt with its outcome
  S  (success)  past solved problems only (what the app keeps today)
Models
  R    official rating at each submission (reference: an external sensor the app has only when ratings are synced)
  F0   frozen first rating
  Q90  engine-2 ability-q90-v1 (successes only by construction)
  LAP  calibration-v1 (engine-1) sequential Laplace update, drift 25/week      -> LAP-S, LAP-F
  IRT  the same without drift (static Bayesian Rasch, anchored difficulties)   -> IRT-F
  ELO  theta += K (y - p), K chosen on train users by log loss                 -> ELO-S, ELO-F
Metrics on test users (the first 10 attempts of each user are history only):
  AUC (ranking; invariant to calibration), log loss after a 2-parameter logistic recalibration fitted on train users,
  raw ECE of the probability the engine would use (Elo slope, probit marginal), and the error against the official
  rating 90 days later at attempt index 20 / 40 / 80 / 160.
"""
import os, sys, math, zlib, json, time
import numpy as np, pandas as pd
from sklearn.metrics import roc_auc_score, log_loss
from sklearn.linear_model import LogisticRegression

PL = os.environ.get("ALDY_PL", os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../private-learning")))
CSV = f"{PL}/codeforces-submissions-denkcf/94ac693b96ef3ad0e1e0070a38e0c97b98d92738/usersCodeforcesSubmissionsEnd2024.csv"
OUT = os.path.dirname(os.path.abspath(__file__))
N_TRAIN, N_TEST, MIN_ATT, WARM, SEED = int(os.environ.get("N_TRAIN", 3000)), int(os.environ.get("N_TEST", 1500)), 50, 10, 11
A = math.log(10) / 400; PRIOR_SD = 250.0; DAY = 86400
t0 = time.time()
df = pd.read_csv(CSV, usecols=["handle", "rating_at_submission", "problem_rating", "id_of_submission_task", "verdict", "time"],
                 dtype={"handle": "category", "verdict": "category", "id_of_submission_task": "category"})
df = df[df.problem_rating.notna()].sort_values(["handle", "time"], kind="stable")
solved = df[df.verdict.astype(str) == "OK"].drop_duplicates(["handle", "id_of_submission_task"])[["handle", "id_of_submission_task"]]
solved["y"] = 1
first = df.drop_duplicates(["handle", "id_of_submission_task"], keep="first")
first = first.merge(solved, on=["handle", "id_of_submission_task"], how="left"); first["y_eventual"] = first.y.fillna(0).astype(np.int8)
first["y"] = first.verdict.astype(str).eq("OK").astype(np.int8)
first["rating_at_submission"] = first.rating_at_submission.where(first.rating_at_submission > 0)
first["rating_at_submission"] = first.groupby("handle", observed=True).rating_at_submission.ffill()
first = first.sort_values(["handle", "time"], kind="stable")
# rating timeline per user from every submission (for the 90-day target)
rt = df[df.rating_at_submission > 0][["handle", "time", "rating_at_submission"]]
print(f"loaded {len(df):,} submissions, {len(first):,} first attempts ({time.time()-t0:.0f}s)", flush=True)
g0 = first.groupby("handle", observed=True)
r_first = g0.rating_at_submission.first(); cnt = g0.size()
users = sorted(str(u) for u in cnt.index if cnt[u] >= MIN_ATT and r_first[u] > 0)
first = first[first.rating_at_submission.notna()]
test_all = [u for u in users if zlib.crc32(u.encode()) % 4 == 0]; train_all = [u for u in users if zlib.crc32(u.encode()) % 4 != 0]
rng = np.random.default_rng(SEED)
train_u = set(rng.choice(train_all, min(N_TRAIN, len(train_all)), replace=False)); test_u = set(rng.choice(test_all, min(N_TEST, len(test_all)), replace=False))
keep = train_u | test_u
first = first[first.handle.astype(str).isin(keep)]; rt = rt[rt.handle.astype(str).isin(keep)]
RT = {str(h): (g.time.values, g.rating_at_submission.values.astype(float)) for h, g in rt.groupby("handle", observed=True)}
seqs = []
for h, g in first.groupby("handle", observed=True, sort=True):
    h = str(h)
    seqs.append({"u": h, "test": h in test_u, "t": g.time.values.astype(np.int64), "d": g.problem_rating.values.astype(float),
                 "y": g.y.values.astype(np.int8), "ye": g.y_eventual.values.astype(np.int8), "r": g.rating_at_submission.values.astype(float), "r0": float(g.rating_at_submission.values[0])})
print(f"eligible {len(users):,}; train {sum(not s['test'] for s in seqs)}, test {sum(s['test'] for s in seqs)}; attempts {sum(len(s['y']) for s in seqs):,}; first-submission accepted {np.mean(np.concatenate([s['y'] for s in seqs])):.3f}, solved at any time {np.mean(np.concatenate([s['ye'] for s in seqs])):.3f} ({time.time()-t0:.0f}s)", flush=True)

def rating_after(u, t, horizon=90 * DAY):
    ts, rs = RT.get(u, (None, None))
    if ts is None or ts[-1] <= t + horizon: return None   # need activity after the horizon to know the rating then
    i = np.searchsorted(ts, t + horizon, side="right") - 1
    return float(rs[i]) if i >= 0 else None

sigm = lambda x: 1 / (1 + math.exp(-x))
_x = np.concatenate([A * (s["r"] - s["d"]) for s in seqs if not s["test"]]); _y = np.concatenate([s["y"] for s in seqs if not s["test"]])
_lr = LogisticRegression(C=1e6, solver="lbfgs").fit(_x.reshape(-1, 1), _y); LA, LB = float(_lr.coef_[0][0]) * A, float(_lr.intercept_[0])
print(f"link for this outcome from the official rating: slope {LA/A:.3f} x Elo, intercept {LB:+.3f} (p at r=d: {1/(1+math.exp(-LB)):.3f})", flush=True)
def marg(mu, sd, d): return sigm(A * (mu - d) / math.sqrt(1 + math.pi * A * A * sd * sd / 8))

def run_model(name, s, K=None):
    """Returns per-attempt predicted p (before the outcome) and the ability estimate before each attempt."""
    n = len(s["y"]); ps = np.empty(n); mus = np.empty(n)
    r0 = s["r0"]; full = name.endswith("-F")
    if name == "R":
        for i in range(n): ps[i] = sigm(A * (s["r"][i] - s["d"][i])); mus[i] = s["r"][i]
        return ps, mus
    if name == "F0":
        for i in range(n): ps[i] = sigm(A * (r0 - s["d"][i])); mus[i] = r0
        return ps, mus
    if name == "Q90":
        ds = []
        for i in range(n):
            w = ds[-40:]; k = len(w)
            if k: q = sorted(w)[min(k - 1, int(0.9 * (k - 1) + 0.5))]; mu, sd = r0 + 0.6 * (q - r0), 220 + 70 * (40 - k) / 39
            else: mu, sd = r0, PRIOR_SD
            ps[i] = marg(mu, sd, s["d"][i]); mus[i] = mu
            if s["y"][i]: ds.append(s["d"][i])
        return ps, mus
    if name.startswith(("LAPc", "IRTc")):
        q = (25.0 ** 2) / (7 * DAY) if name.startswith("LAPc") else 0.0
        m, v, last = r0, PRIOR_SD ** 2, s["t"][0]
        for i in range(n):
            v += q * max(0, s["t"][i] - last); last = s["t"][i]
            d = s["d"][i]; ps[i] = sigm((LA * (m - d) + LB) / math.sqrt(1 + math.pi * LA * LA * v / 8)); mus[i] = m
            y = s["y"][i]
            if full or y:
                p = sigm(LA * (m - d) + LB); v = 1 / (1 / v + LA * LA * p * (1 - p)); m += v * LA * (y - p)
        return ps, mus
    if name.startswith("ELOc"):
        m = r0
        for i in range(n):
            d = s["d"][i]; p = sigm(LA * (m - d) + LB); ps[i] = p; mus[i] = m
            y = s["y"][i]
            if full or y: m += K * (y - p)
        return ps, mus
    if name.startswith(("LAP", "IRT")):
        q = (25.0 ** 2) / (7 * DAY) if name.startswith("LAP") else 0.0
        m, v, last = r0, PRIOR_SD ** 2, s["t"][0]
        for i in range(n):
            v += q * max(0, s["t"][i] - last); last = s["t"][i]
            d = s["d"][i]; ps[i] = marg(m, math.sqrt(v), d); mus[i] = m
            y = s["y"][i]
            if full or y:
                p = sigm(A * (m - d)); v = 1 / (1 / v + A * A * p * (1 - p)); m += v * A * (y - p)
        return ps, mus
    if name.startswith("ELO"):
        m = r0
        for i in range(n):
            d = s["d"][i]; p = sigm(A * (m - d)); ps[i] = p; mus[i] = m
            y = s["y"][i]
            if full or y: m += K * (y - p)
        return ps, mus
    raise ValueError(name)

def collect(name, K=None, which=None):
    P, Y, U = [], [], []
    for s in seqs:
        if which is not None and s["test"] != which: continue
        ps, _ = run_model(name, s, K); P.append(ps[WARM:]); Y.append(s["y"][WARM:])
    return np.concatenate(P), np.concatenate(Y)

def logit(p): p = np.clip(p, 1e-6, 1 - 1e-6); return np.log(p / (1 - p))
def ece(p, y, bins=10):
    e, n = 0.0, len(p)
    for a in range(bins):
        m = (p >= a / bins) & (p < (a + 1) / bins + (1e-9 if a == bins - 1 else 0))
        if m.any(): e += m.sum() / n * abs(p[m].mean() - y[m].mean())
    return e

res = {"setup": {"users_eligible": len(users), "train": len(train_u), "test": len(test_u), "unit": "first submission to a rated problem; y = first submission accepted",
  "first_accepted_share": round(float(np.mean(np.concatenate([s["y"] for s in seqs]))), 3), "solved_any_time_share": round(float(np.mean(np.concatenate([s["ye"] for s in seqs]))), 3)}}
# choose K on train users (log loss after recalibration)
bestK = {}
for reg in ("F", "S"):
    best = None
    for K in (8, 16, 32, 48, 64):
        p, y = collect(f"ELO-{reg}", K, which=False); z = logit(p).reshape(-1, 1)
        lr = LogisticRegression(C=1e6, solver="lbfgs").fit(z, y); ll = log_loss(y, lr.predict_proba(z)[:, 1])
        if best is None or ll < best[1]: best = (K, ll)
    bestK[reg] = best[0]; print(f"ELO-{reg} K={best[0]} (train log loss {best[1]:.4f})", flush=True)
res["elo_K"] = bestK
MODELS = ["R", "F0", "Q90", "LAP-S", "LAP-F", "IRT-F", "ELO-S", "ELO-F", "LAPc-F", "IRTc-F", "ELOc-F"]
table = {}
for name in MODELS:
    K = bestK.get(name.split("-")[1]) if name.startswith("ELO") else None
    ptr, ytr = collect(name, K, which=False); pte, yte = collect(name, K, which=True)
    lr = LogisticRegression(C=1e6, solver="lbfgs").fit(logit(ptr).reshape(-1, 1), ytr); pc = lr.predict_proba(logit(pte).reshape(-1, 1))[:, 1]
    # user bootstrap for AUC difference vs Q90 later
    table[name] = {"auc": round(roc_auc_score(yte, pte), 4), "logloss_recal": round(log_loss(yte, pc), 4), "ece_raw": round(ece(pte, yte), 4),
                   "mean_p_raw": round(float(pte.mean()), 3), "solve_rate": round(float(yte.mean()), 3)}
    print(name, table[name], f"({time.time()-t0:.0f}s)", flush=True)
res["prediction"] = table
# 90-day rating error at attempt index k (test users), split by first rating
rows = {}
for name in MODELS:
    K = bestK.get(name.split("-")[1]) if name.startswith("ELO") else None
    for s in seqs:
        if not s["test"]: continue
        _, mus = run_model(name, s, K)
        for k in (20, 40, 80, 160):
            if k >= len(mus): continue
            tgt = rating_after(s["u"], int(s["t"][k]))
            if tgt is None: continue
            grp = "now<1400" if s["r"][k] < 1400 else "now>=1400"
            rows.setdefault((name, k, grp), []).append(mus[k] - tgt)
r90 = {}
for (name, k, grp), e in sorted(rows.items()):
    e = np.array(e); r90.setdefault(f"k{k}/{grp}", {})[name] = {"n": len(e), "mae": round(float(np.mean(np.abs(e)))), "bias": round(float(np.mean(e)))}
res["rating90"] = r90
for key, v in r90.items(): print(key, {m: (x["mae"], x["bias"]) for m, x in v.items()}, "n", next(iter(v.values()))["n"], flush=True)
# user-level bootstrap: AUC and recalibrated log loss of LAP-F, IRT-F, ELO-F vs Q90 (test users)
boot = {}
test_seqs = [s for s in seqs if s["test"]]
cache = {}
for name in ["Q90", "LAP-F", "IRT-F", "ELO-F", "LAPc-F", "ELOc-F"]:
    K = bestK.get(name.split("-")[1]) if name.startswith("ELO") else None
    cache[name] = [run_model(name, s, K)[0][WARM:] for s in test_seqs]
Ys = [s["y"][WARM:] for s in test_seqs]
rb = np.random.default_rng(5)
for name in ["LAP-F", "IRT-F", "ELO-F", "LAPc-F", "ELOc-F"]:
    diffs = []
    for _ in range(200):
        idx = rb.integers(0, len(test_seqs), len(test_seqs))
        y = np.concatenate([Ys[i] for i in idx])
        a = roc_auc_score(y, np.concatenate([cache[name][i] for i in idx])); b = roc_auc_score(y, np.concatenate([cache["Q90"][i] for i in idx]))
        diffs.append(a - b)
    boot[f"{name} - Q90 AUC"] = [round(float(np.percentile(diffs, 2.5)), 4), round(float(np.percentile(diffs, 97.5)), 4)]
res["bootstrap_auc_vs_q90"] = boot; print(boot, flush=True)
json.dump(res, open(f"{OUT}/e1-results.json", "w"), indent=1)
print(f"done ({time.time()-t0:.0f}s)")
