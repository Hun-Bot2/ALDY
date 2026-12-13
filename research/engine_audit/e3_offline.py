"""engine-3 check on denkCF (offline, CPU). Reads research/engine_audit's data path; changes nothing there.

The app's view (R35): only problems the learner eventually solved are recorded, each with Review 0 (independent)
or 1 (helped). Proxy: first submission accepted -> independent (y=1); accepted only after a wrong submission -> helped.
Never-solved problems are invisible to the models but are kept as prediction targets (target B).
Models (all calibration-v1 Laplace filter, prior = official rating at first attempt, sd 250, drift 25/week):
  E1  every recorded solve is y=1 (engine-1 today)
  E3  independent solve y=1, helped solve y=0 (engine-3)
  R   official rating at submission (reference)
Targets on test users after 10 warm-up records:
  A  next recorded problem solved independently (engine-3's own event)
  B  next first submission accepted, on every problem tried (including never-solved)
Also: ability error vs official rating 90 days later, and estimate drift along each user's sequence.
"""
import os, math, zlib, json, time, sys, csv
from collections import defaultdict
import numpy as np

def roc_auc_score(y, p):
    y = np.asarray(y); p = np.asarray(p); order = np.argsort(p, kind="mergesort"); ps = p[order]
    ranks = np.empty(len(p)); i = 0
    while i < len(ps):
        j = i
        while j + 1 < len(ps) and ps[j + 1] == ps[i]: j += 1
        ranks[order[i:j + 1]] = (i + j) / 2 + 1; i = j + 1
    n1 = y.sum(); n0 = len(y) - n1
    return (ranks[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * n0)

CSV = sys.argv[1]
N_USERS, MIN_ATT, WARM, SEED = int(os.environ.get("N_USERS", 2000)), 50, 10, 11
A = math.log(10) / 400; SD0 = 250.0; DAY = 86400; Q = 25.0 ** 2 / (7 * DAY)
t0 = time.time()
rows = defaultdict(list)          # test-split users only (same crc32 rule as the audit)
with open(CSV, newline="") as f:
    rd = csv.reader(f); next(rd)
    for h, ra, pr, task, verdict, tm in rd:
        if zlib.crc32(h.encode()) % 4 or not pr: continue
        rows[h].append((int(tm), task, float(ra) if ra else 0.0, float(pr), verdict == "OK"))
print(f"read test-split users {len(rows):,} ({time.time()-t0:.0f}s)", flush=True)
users = {}
for h, rs in rows.items():
    rs.sort(key=lambda x: x[0]); firsts = {}; solved_at = {}
    for tm, task, ra, pr, ok in rs:
        if task not in firsts: firsts[task] = [tm, pr, ra, ok]
        if ok and task not in solved_at: solved_at[task] = tm
    seq = sorted(firsts.items(), key=lambda kv: kv[1][0]); last = 0.0; out = []
    for task, (tm, pr, ra, ok) in seq:
        last = ra if ra > 0 else last
        if last > 0: out.append((tm, pr, last, int(ok), int(task in solved_at)))
    if len(out) >= MIN_ATT: users[h] = out
rng = np.random.default_rng(SEED); pick = set(rng.choice(sorted(users), min(N_USERS, len(users)), replace=False))
RT = {}
for h in pick:
    ts = [(tm, ra) for tm, _, ra, _, _ in rows[h] if ra > 0]
    RT[h] = (np.array([x[0] for x in ts]), np.array([x[1] for x in ts]))
print(f"eligible {len(users):,}; sampled {len(pick)} ({time.time()-t0:.0f}s)", flush=True)

def rating_after(u, t, h=90 * DAY):
    ts, rs = RT.get(u, (None, None))
    if ts is None or ts[-1] <= t + h: return None
    i = np.searchsorted(ts, t + h, side="right") - 1
    return float(rs[i]) if i >= 0 else None
sig = lambda x: 1 / (1 + math.exp(-x))
marg = lambda m, v, d: sig(A * (m - d) / math.sqrt(1 + math.pi * A * A * v / 8))

out = {k: {"A": ([], []), "B": ([], []), "err": {20: [], 40: [], 80: []}, "drift": []} for k in ("E1", "E3", "R")}
uid = {"A": [], "B": []}; err80 = {k: {} for k in ("E1", "E3", "R")}  # per-event user index, per-user error at record 80
share_helped = []
for u in sorted(pick):
    seq = users[u]; t = np.array([x[0] for x in seq]); d = np.array([x[1] for x in seq]); r = np.array([x[2] for x in seq])
    y1 = np.array([x[3] for x in seq]); sv = np.array([x[4] for x in seq]); r0 = r[0]
    rec = np.where(sv == 1)[0]
    if len(rec) < WARM + 10: continue
    ui = len(share_helped); share_helped.append(float(np.mean(y1[rec] == 0)))
    for i in range(len(t)):
        if np.sum(sv[:i]) >= WARM:
            uid["B"].append(ui)
            if sv[i]: uid["A"].append(ui)
    for k in ("E1", "E3", "R"):
        m, v, last, n_rec, mus = r0, SD0 ** 2, t[0], 0, []
        for i in range(len(t)):
            v += Q * max(0, t[i] - last); last = t[i]
            p = sig(A * (r[i] - d[i])) if k == "R" else marg(m, v, d[i])
            if n_rec >= WARM:
                out[k]["B"][0].append(p); out[k]["B"][1].append(int(y1[i]))
                if sv[i]: out[k]["A"][0].append(p); out[k]["A"][1].append(int(y1[i]))
            if sv[i]:
                mu = r[i] if k == "R" else m
                if n_rec in (20, 40, 80):
                    ra = rating_after(u, t[i])
                    if ra is not None:
                        out[k]["err"][n_rec].append(abs(mu - ra))
                        if n_rec == 80: err80[k][ui] = abs(mu - ra)
                mus.append(mu)
                if k != "R":
                    y = 1 if k == "E1" else int(y1[i])
                    pp = sig(A * (m - d[i])); v = 1 / (1 / v + A * A * pp * (1 - pp)); m += v * A * (y - pp)
                n_rec += 1
        if len(mus) > 1: out[k]["drift"].append(mus[-1] - mus[0])

res = {"users": len(share_helped), "helped_share_mean": float(np.mean(share_helped))}
for k, o in out.items():
    row = {}
    for tgt in ("A", "B"):
        P, Y = np.array(o[tgt][0]), np.array(o[tgt][1])
        row[tgt] = {"n": int(len(Y)), "auc": round(float(roc_auc_score(Y, P)), 3), "mean_p": round(float(P.mean()), 3), "actual": round(float(Y.mean()), 3)}
    row["abs_err_90d"] = {n: (round(float(np.median(e)), 0), len(e)) for n, e in o["err"].items() if e}
    row["drift_median"] = round(float(np.median(o["drift"])), 0)
    res[k] = row
# User-cluster bootstrap (2000 resamples, seed 7): users resampled with replacement, every event of a drawn user kept.
B_N = int(os.environ.get("B_N", 2000)); brng = np.random.default_rng(7); U = len(share_helped)
def prep(k, tgt):
    P = np.array(out[k][tgt][0]); Y = np.array(out[k][tgt][1]); W = np.array(uid[tgt])
    o = np.argsort(P, kind="mergesort"); _, g = np.unique(P[o], return_inverse=True)
    return {"g": g, "pos": Y[o] == 1, "u": W[o], "G": g.max() + 1, "P": P, "Y": Y, "W": W}
def wauc(d, cnt):
    w = cnt[d["u"]].astype(float)
    wp = np.bincount(d["g"], w * d["pos"], d["G"]); wn = np.bincount(d["g"], w * ~d["pos"], d["G"])
    before = np.cumsum(wn) - wn
    return float((wp * (before + 0.5 * wn)).sum() / (wp.sum() * wn.sum()))
def wmean(d, cnt, which):
    w = cnt[d["W"]].astype(float); return float((w * d[which]).sum() / w.sum())
D = {(k, t): prep(k, t) for k in ("E1", "E3", "R") for t in ("A", "B")}
E80 = {k: np.array([err80[k].get(i, np.nan) for i in range(U)]) for k in err80}
draws = {n: [] for n in ("aucB E3-E1", "aucB E3-R", "aucA E3-E1", "aucA E3-R", "calB E1 mean_p-actual", "calB E3 mean_p-actual", "err80 E3-E1", "err80 E3-R")}
for b in range(B_N):
    cnt = np.bincount(brng.integers(0, U, U), minlength=U)
    au = {(k, t): wauc(D[k, t], cnt) for k in ("E1", "E3", "R") for t in ("A", "B")}
    draws["aucB E3-E1"].append(au["E3", "B"] - au["E1", "B"]); draws["aucB E3-R"].append(au["E3", "B"] - au["R", "B"])
    draws["aucA E3-E1"].append(au["E3", "A"] - au["E1", "A"]); draws["aucA E3-R"].append(au["E3", "A"] - au["R", "A"])
    for k in ("E1", "E3"):
        draws[f"calB {k} mean_p-actual"].append(wmean(D[k, "B"], cnt, "P") - wmean(D[k, "B"], cnt, "Y"))
    m = ~np.isnan(E80["E3"]) & (cnt > 0)
    e = lambda k: float(np.nansum(E80[k][m] * cnt[m]) / cnt[m].sum())
    draws["err80 E3-E1"].append(e("E3") - e("E1")); draws["err80 E3-R"].append(e("E3") - e("R"))
res["bootstrap"] = {"resamples": B_N, "unit": "user", "seed": 7, "note": "err80 is the mean (not median) absolute error at record 80",
    **{n: {"mean": round(float(np.mean(v)), 4), "ci95": [round(float(np.percentile(v, 2.5)), 4), round(float(np.percentile(v, 97.5)), 4)]} for n, v in draws.items()}}
print(json.dumps(res, indent=1)); json.dump(res, open(os.path.join(os.path.dirname(__file__), "e3-results.json"), "w"), indent=1)
print(f"done {time.time()-t0:.0f}s")
