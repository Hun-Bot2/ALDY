"""S2: which learner-transition model predicts real Codeforces practice sequences? (denkCF pre-2023, offline, CPU)

Unit: a user's first submission to a problem, in time order. y = that submission is accepted (first_ok).
Held-out users (hash split). Warm-up: the first 10 attempts of each user are history only.
A simulator may only use models that beat a frozen initial ability (no learning) on held-out users.

M0 rating-now   : logistic on (current rating - d)  [reference: uses Codeforces' own rating trajectory]
F  frozen       : logistic on (first rating - d)     [no learning]
E  elo-learn    : theta from first rating, theta += K (y - p) after every attempt; concept offsets with K2
P  pfa          : logistic on (first rating - d), mean log1p(successes/failures in the problem's concepts), totals
B  bkt (+gap)   : per-concept BKT (grid fit), then logistic on [logit p_bkt, (first rating - d)]
Caveat: attempts are self-selected (study A); y is attempt-conditional.
"""
import json, os, sqlite3, time, zlib, math
from collections import defaultdict
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score, log_loss, brier_score_loss

PL = os.environ.get("ALDY_PL", "private-learning")
CSV = f"{PL}/codeforces-submissions-denkcf/94ac693b96ef3ad0e1e0070a38e0c97b98d92738/usersCodeforcesSubmissionsEnd2024.csv"
DB = f"{PL}/mastery/catalog-v4/catalog-v4.sqlite3"
OUT = f"{PL}/learner-models-v1"; os.makedirs(OUT, exist_ok=True)
N_TRAIN, N_TEST, MIN_ATT, WARM, SEED = int(os.environ.get("N_TRAIN", 6000)), int(os.environ.get("N_TEST", 2000)), 50, 10, 7
LN = math.log(10) / 400; T_END = pd.Timestamp("2023-01-01").timestamp()
t0 = time.time()
con = sqlite3.connect(DB)
pc = pd.read_sql("select problem_key, concept_id from problem_concepts where evidence_status in ('ai_reviewed','approved') and problem_key like 'codeforces:%'", con)
CONC = sorted(pc.concept_id.unique()); cidx = {c: i for i, c in enumerate(CONC)}
pcon = pc.groupby("problem_key").concept_id.apply(lambda s: tuple(sorted({cidx[c] for c in s}))).to_dict()
df = pd.read_csv(CSV, usecols=["handle", "rating_at_submission", "problem_rating", "id_of_submission_task", "verdict", "time"], dtype={"handle": "category", "verdict": "category"})
df = df[(df.time < T_END) & df.problem_rating.notna() & (df.rating_at_submission > 0)].sort_values(["handle", "time"], kind="stable")
first = df.drop_duplicates(["handle", "id_of_submission_task"], keep="first").copy()
first["key"] = "codeforces:" + first.id_of_submission_task.astype(str)
first["conc"] = first.key.map(pcon)
first = first[first.conc.notna()]
first["y"] = first.verdict.astype(str).eq("OK").astype(np.int8)
cnt = first.groupby("handle", observed=True).size()
users = sorted(str(u) for u in cnt[cnt >= MIN_ATT].index)
test_u = [u for u in users if zlib.crc32(u.encode()) % 4 == 0]; train_u = [u for u in users if zlib.crc32(u.encode()) % 4 != 0]
rng = np.random.default_rng(SEED)
train_u = set(rng.choice(train_u, min(N_TRAIN, len(train_u)), replace=False)); test_u = set(rng.choice(test_u, min(N_TEST, len(test_u)), replace=False))
first = first[first.handle.astype(str).isin(train_u | test_u)]
print(f"eligible users {len(users):,}; train {len(train_u)}, test {len(test_u)}; attempts {len(first):,} ({time.time()-t0:.0f}s)", flush=True)

seqs = []  # per user: dict of arrays
for h, g in first.groupby("handle", observed=True, sort=True):
    seqs.append({"u": str(h), "test": str(h) in test_u, "r": g.rating_at_submission.values.astype(float), "d": g.problem_rating.values.astype(float),
                 "y": g.y.values.astype(float), "c": list(g.conc.values), "r0": float(g.rating_at_submission.values[0])})
sig = lambda x: 1 / (1 + np.exp(-x))

def elo_pass(K, K2, a=1.0, b=0.0):
    out = []
    for s in seqs:
        th, off, ps = s["r0"], np.zeros(len(CONC)), np.empty(len(s["y"]))
        for t, (d, y, cs) in enumerate(zip(s["d"], s["y"], s["c"])):
            o = off[list(cs)].mean(); z = a * LN * (th + o - d) + b; p = 1 / (1 + math.exp(-z)); ps[t] = p
            th += K * (y - p)
            for c in cs: off[c] += K2 * (y - p)
        out.append(ps)
    return out
def pfa_feats():
    out = []
    for s in seqs:
        succ, fail = np.zeros(len(CONC)), np.zeros(len(CONC)); ts = tf = 0; X = np.empty((len(s["y"]), 5))
        for t, (d, y, cs) in enumerate(zip(s["d"], s["y"], s["c"])):
            idx = list(cs); X[t] = [LN * (s["r0"] - d), np.log1p(succ[idx]).mean(), np.log1p(fail[idx]).mean(), math.log1p(ts), math.log1p(tf)]
            if y: succ[idx] += 1; ts += 1
            else: fail[idx] += 1; tf += 1
        out.append(X)
    return out
GRID = [(l0, tr, gs, sl) for l0 in (0.1, 0.3, 0.5, 0.7) for tr in (0.01, 0.03, 0.08, 0.15, 0.3) for gs in (0.1, 0.25, 0.4, 0.55) for sl in (0.05, 0.15, 0.3)]
G = np.array(GRID)
def bkt_fit_predict():
    # per concept: stack every (user, concept) sequence; vectorised over the grid
    per_c = defaultdict(list)
    for si, s in enumerate(seqs):
        for t, cs in enumerate(s["c"]):
            for c in cs: per_c[c].append((si, t))
    best = {}
    for c, ev in per_c.items():
        ll = np.zeros(len(G)); L = {}
        for si, t in ev:
            if seqs[si]["test"]: continue
            key = si; pL = L.get(key, G[:, 0].copy()); y = seqs[si]["y"][t]
            p = pL * (1 - G[:, 3]) + (1 - pL) * G[:, 2]; ll += np.log(np.where(y > 0, p, 1 - p) + 1e-9)
            post = np.where(y > 0, pL * (1 - G[:, 3]) / p, pL * G[:, 3] / (1 - p)); L[key] = post + (1 - post) * G[:, 1]
        best[c] = int(np.argmax(ll))
    pred = [np.zeros(len(s["y"])) for s in seqs]; n = [np.zeros(len(s["y"])) for s in seqs]
    for c, ev in per_c.items():
        l0, tr, gs, sl = GRID[best[c]]; L = {}
        for si, t in ev:
            pL = L.get(si, l0); y = seqs[si]["y"][t]; p = pL * (1 - sl) + (1 - pL) * gs
            pred[si][t] += p; n[si][t] += 1
            post = pL * (1 - sl) / p if y > 0 else pL * sl / (1 - p); L[si] = post + (1 - post) * tr
    return [p / np.maximum(k, 1) for p, k in zip(pred, n)], {CONC[c]: dict(zip(("L0", "T", "G", "S"), GRID[i])) for c, i in best.items()}

def split(arrs, warm=WARM):
    tr = [a[warm:] for a, s in zip(arrs, seqs) if not s["test"]]; te = [a[warm:] for a, s in zip(arrs, seqs) if s["test"]]
    return np.concatenate(tr), np.concatenate(te)
y_tr, y_te = split([s["y"] for s in seqs])
te_user = np.concatenate([np.full(max(0, len(s["y"]) - WARM), i) for i, s in enumerate(seqs) if s["test"]])
def score(p):
    p = np.clip(p, 1e-6, 1 - 1e-6); return {"auc": float(roc_auc_score(y_te, p)), "logloss": float(log_loss(y_te, p)), "brier": float(brier_score_loss(y_te, p))}
def boot_auc_diff(pa, pb, B=300):
    us = np.unique(te_user); rng = np.random.default_rng(1); out = []
    idx_by = {u: np.where(te_user == u)[0] for u in us}
    for _ in range(B):
        ix = np.concatenate([idx_by[u] for u in rng.choice(us, len(us))]); out.append(roc_auc_score(y_te[ix], pa[ix]) - roc_auc_score(y_te[ix], pb[ix]))
    return [float(np.percentile(out, 2.5)), float(np.percentile(out, 97.5))]
def logit_fit(Xtr, Xte):
    m = LogisticRegression(C=1e4, max_iter=1000).fit(Xtr, y_tr); return m.predict_proba(Xte)[:, 1], m
res, preds = {"users": {"train": len(train_u), "test": len(test_u)}, "attempts_test": int(len(y_te)), "base_rate": float(y_te.mean())}, {}
Xn_tr, Xn_te = split([(LN * (s["r"] - s["d"]))[:, None] for s in seqs]); preds["M0_rating_now"], _ = logit_fit(Xn_tr, Xn_te)
Xf_tr, Xf_te = split([(LN * (s["r0"] - s["d"]))[:, None] for s in seqs]); preds["F_frozen"], _ = logit_fit(Xf_tr, Xf_te)
print(f"M0/F done ({time.time()-t0:.0f}s)", flush=True)
best_e = None
for K in (0, 8, 16, 32, 64, 128):
    for K2 in (0, 8, 16, 32, 64):
        ps = elo_pass(K, K2); z_tr, _ = split([np.log(p / (1 - p))[:, None] for p in ps])
        ll = log_loss(y_tr, np.clip(LogisticRegression(C=1e4).fit(z_tr, y_tr).predict_proba(z_tr)[:, 1], 1e-6, 1 - 1e-6))
        if best_e is None or ll < best_e[0]: best_e = (ll, K, K2)
_, K, K2 = best_e; ps = elo_pass(K, K2); z_tr, z_te = split([np.log(p / (1 - p))[:, None] for p in ps]); preds["E_elo_learn"], me = logit_fit(z_tr, z_te)
res["elo_params"] = {"K": K, "K2": K2, "calibration": [float(me.intercept_[0]), float(me.coef_[0][0])]}
print(f"E done K={K} K2={K2} ({time.time()-t0:.0f}s)", flush=True)
Xp_tr, Xp_te = split(pfa_feats()); preds["P_pfa"], mp = logit_fit(Xp_tr, Xp_te)
res["pfa_coef"] = dict(zip(["gap0", "log_succ_concept", "log_fail_concept", "log_succ_total", "log_fail_total"], map(float, mp.coef_[0]))); res["pfa_coef"]["intercept"] = float(mp.intercept_[0])
print(f"P done ({time.time()-t0:.0f}s)", flush=True)
pb, bparams = bkt_fit_predict(); res["bkt_params"] = bparams
Xb = [np.column_stack([np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6))), LN * (s["r0"] - s["d"])]) for p, s in zip(pb, seqs)]
Xb_tr, Xb_te = split(Xb); preds["B_bkt_gap"], _ = logit_fit(Xb_tr, Xb_te)
print(f"B done ({time.time()-t0:.0f}s)", flush=True)
res["models"] = {k: score(v) for k, v in preds.items()}
res["auc_diff_vs_frozen_ci95"] = {k: boot_auc_diff(v, preds["F_frozen"]) for k, v in preds.items() if k != "F_frozen"}
json.dump(res, open(f"{OUT}/results-s2.json", "w"), indent=1)
print(json.dumps({k: res[k] for k in ["users", "attempts_test", "base_rate", "models", "auc_diff_vs_frozen_ci95", "elo_params", "pfa_coef"]}, indent=1))
print(f"done {time.time()-t0:.0f}s → {OUT}/results-s2.json")
