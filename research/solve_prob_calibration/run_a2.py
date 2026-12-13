"""Study A2 (simulator S1): P(solve | rating, difficulty) under forced exposure (denkCF + catalog-v4, offline, CPU).

A user who submits anything to a rated Codeforces round during its window counts as a participant. Every rated
problem of that round counts as shown to them. Outcome = accepted within the window. r = rating_at_submission at the
user's first in-window submission. This removes attempt selection from study A. Caveats: time pressure (contest
solve, not practice solve); participants who registered but never submitted are missed; early leavers count as
failures on later problems.
"""
import json, os, sqlite3, time, zlib
import numpy as np, pandas as pd

PL = os.environ.get("ALDY_PL", "private-learning")
CSV = f"{PL}/codeforces-submissions-denkcf/94ac693b96ef3ad0e1e0070a38e0c97b98d92738/usersCodeforcesSubmissionsEnd2024.csv"
DB = f"{PL}/mastery/catalog-v4/catalog-v4.sqlite3"
OUT = f"{PL}/solve-prob-calibration-v1"; os.makedirs(OUT, exist_ok=True)
LN = np.log(10) / 400
RATED = ("div1", "div2", "div3", "div4", "div1+2", "educational", "global")
t0 = time.time()
con = sqlite3.connect(DB)
contests = pd.read_sql(f"select contest_id, kind, start_at, duration_minutes from contests where platform='codeforces' and kind in {RATED} and start_at is not null and duration_minutes is not null", con)
contests["t0"] = pd.to_datetime(contests.start_at, utc=True).map(lambda v: int(v.timestamp()))
contests["t1"] = contests.t0 + contests.duration_minutes * 60
cp = pd.read_sql("select cp.contest_id, p.problem_key, p.difficulty_value d from contest_problems cp join problems p using(problem_key) where p.platform='codeforces' and p.difficulty_kind='cf_rating' and p.difficulty_value is not null", con)
cp = cp[cp.contest_id.isin(contests.contest_id)]
cp["pid"] = cp.problem_key.str.slice(len("codeforces:"))
df = pd.read_csv(CSV, usecols=["handle", "rating_at_submission", "id_of_submission_task", "verdict", "time"], dtype={"handle": "category", "verdict": "category"})
df["contest_id"] = df.id_of_submission_task.str.extract(r"^(\d+)", expand=False)
df = df.merge(contests[["contest_id", "kind", "t0", "t1"]], on="contest_id", how="inner")
df = df[(df.time >= df.t0) & (df.time <= df.t1) & (df.rating_at_submission > 0)]
print(f"in-window submissions {len(df):,} ({time.time()-t0:.0f}s)", flush=True)
first = df.sort_values("time").groupby(["handle", "contest_id"], observed=True).agg(r=("rating_at_submission", "first"), t=("t0", "first"), kind=("kind", "first")).reset_index()
ok = set(map(tuple, df[df.verdict == "OK"][["handle", "contest_id", "id_of_submission_task"]].astype(str).drop_duplicates().values))
x = first.merge(cp[["contest_id", "pid", "d"]], on="contest_id")
x["y"] = [ (str(h), c, p) in ok for h, c, p in zip(x.handle, x.contest_id, x.pid)]
x["gap"] = x.r - x.d
x["test"] = x.handle.astype(str).map(lambda h: zlib.crc32(h.encode()) % 5 == 0)
x["era"] = np.where(x.t < pd.Timestamp("2023-01-01").timestamp(), "pre2023", "2023plus")
print(f"participations {len(first):,}, exposures {len(x):,}, solved {x.y.mean():.3f} ({time.time()-t0:.0f}s)", flush=True)

sig = lambda v: 1 / (1 + np.exp(-np.clip(v, -50, 50)))
def fit_logit(g, y, iters=100):
    z = g / 400.0; X = np.column_stack([np.ones_like(z), z]); w = np.array([0.0, np.log(10)])
    ll = lambda w: np.sum(y * (X @ w) - np.logaddexp(0, X @ w))
    for _ in range(iters):
        p = sig(X @ w); H = X.T @ (X * (p * (1 - p))[:, None]) + 1e-6 * np.eye(2); step = np.linalg.solve(H, X.T @ (y - p))
        t, cur = 1.0, ll(w)
        while ll(w + t * step) < cur and t > 1e-6: t /= 2
        w = w + t * step
        if np.max(np.abs(t * step)) < 1e-8: break
    return np.array([w[0], w[1] / 400.0])
def metrics(p, y):
    p = np.clip(p, 1e-6, 1 - 1e-6); b = np.minimum((p * 10).astype(int), 9)
    ece = sum(abs(p[b == k].mean() - y[b == k].mean()) * (b == k).mean() for k in range(10) if (b == k).any())
    return {"brier": float(np.mean((p - y) ** 2)), "logloss": float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))), "ece": float(ece), "n": int(len(y))}

res = {"participations": int(len(first)), "exposures": int(len(x)), "windows": {}}
for era in ["pre2023", "2023plus"]:
    E = x[x.era == era]; tr, te = E[~E.test], E[E.test]
    g_tr, y_tr, g_te, y_te = tr.gap.values.astype(float), tr.y.values.astype(float), te.gap.values.astype(float), te.y.values.astype(float)
    w = fit_logit(g_tr, y_tr)
    kinds = {k: fit_logit(tr.gap.values[tr.kind == k].astype(float), tr.y.values[tr.kind == k].astype(float)).tolist() for k in RATED if (tr.kind == k).sum() > 5000}
    curve = te.assign(bin=(te.gap // 100 * 100).clip(-1000, 1000)).groupby("bin").y.agg(["mean", "size"])
    res["windows"][era] = {"train": int(len(tr)), "test": int(len(te)), "base_rate": float(y_te.mean()),
        "elo": metrics(sig(LN * g_te), y_te), "logit2": metrics(sig(w[0] + w[1] * g_te), y_te),
        "params": {"intercept": float(w[0]), "slope": float(w[1]), "slope_vs_elo": float(w[1] / LN)},
        "by_kind": kinds, "gap_for_p": {str(q): float((np.log(q / (1 - q)) - w[0]) / w[1]) for q in [0.3, 0.5, 0.6, 0.7, 0.85]},
        "curve": {int(k): {"p": float(v["mean"]), "n": int(v["size"])} for k, v in curve.iterrows()}}
json.dump(res, open(f"{OUT}/results-a2.json", "w"), indent=1)
for era, W in res["windows"].items():
    print(era, "base", round(W["base_rate"], 3), "elo", (round(W["elo"]["brier"], 4), round(W["elo"]["ece"], 4)), "fit", (round(W["logit2"]["brier"], 4), round(W["logit2"]["ece"], 4)),
          {k: round(v, 4) for k, v in W["params"].items()}, "r-d for p:", {q: round(g) for q, g in W["gap_for_p"].items()})
    print("  curve", {k: round(v["p"], 2) for k, v in W["curve"].items() if k % 200 == 0})
    print("  by kind slope/elo", {k: round(v[1] / LN, 2) for k, v in W["by_kind"].items()}, "intercept", {k: round(v[0], 2) for k, v in W["by_kind"].items()})
print(f"done {time.time()-t0:.0f}s")
