"""Study A3: how much does a break lower contest performance? (denkCF + catalog-v4, offline, CPU)

Same forced-exposure setting as A2 (every rated problem of a round a user took part in counts as shown). For each
participation, gap = time since the user's previous submission of any kind before the round started. Codeforces does
not change a rating while a user is away, so r is the rating from before the break, and a performance drop after a
break shows up as a negative logit offset beta at the same r − d:

    logit P(solve) = w0 + w1·(r − d) + beta[gap category]      (reference: no break)

Gap categories follow the ALDY survey (break_length): none < 14 days, lt1m 14–30 days, 1to6m 30–182 days,
6to12m 182–365 days, gt1y > 365 days. The 14-day line for "none" is our definition. Pre-2023 only (no AI help).
Standard errors are clustered by user (sandwich). Converting beta to solved.ac levels needs the level slope a:
shift = beta / a, reported for a = 0.41, 0.47 and 0.6.
Usage: .venv/bin/python research/solve_prob_calibration/run_gap.py   (writes results-a3.json in private-learning)
"""
import json, os, sqlite3, time
import numpy as np, pandas as pd

PL = os.environ.get("ALDY_PL", "private-learning")
CSV = f"{PL}/codeforces-submissions-denkcf/94ac693b96ef3ad0e1e0070a38e0c97b98d92738/usersCodeforcesSubmissionsEnd2024.csv"
DB = f"{PL}/mastery/catalog-v4/catalog-v4.sqlite3"
OUT = f"{PL}/solve-prob-calibration-v1"; os.makedirs(OUT, exist_ok=True)
RATED = ("div1", "div2", "div3", "div4", "div1+2", "educational", "global")
CATS = [("none", 0, 14), ("lt1m", 14, 30), ("1to6m", 30, 182), ("6to12m", 182, 365), ("gt1y", 365, 10 ** 6)]
DAY = 86400
t0 = time.time()
con = sqlite3.connect(DB)
contests = pd.read_sql(f"select contest_id, kind, start_at, duration_minutes "
                       f"from contests where platform='codeforces' and kind in {RATED} and start_at is not null and duration_minutes is not null", con)
contests["t0"] = pd.to_datetime(contests.start_at, utc=True).map(lambda v: int(v.timestamp()))
contests["t1"] = contests.t0 + contests.duration_minutes * 60
cp = pd.read_sql("select cp.contest_id, p.problem_key, p.difficulty_value d "
                 "from contest_problems cp join problems p using(problem_key) "
                 "where p.platform='codeforces' and p.difficulty_kind='cf_rating' and p.difficulty_value is not null", con)
cp = cp[cp.contest_id.isin(contests.contest_id)]
cp["pid"] = cp.problem_key.str.slice(len("codeforces:"))

df = pd.read_csv(CSV, usecols=["handle", "rating_at_submission", "id_of_submission_task", "verdict", "time"], dtype={"handle": "category", "verdict": "category"})
df = df[df.time < pd.Timestamp("2023-01-01").timestamp()]
# every submission time per user, to find the last activity before a round
allsub = df[["handle", "time"]].sort_values(["handle", "time"])
df["contest_id"] = df.id_of_submission_task.str.extract(r"^(\d+)", expand=False)
w = df.merge(contests[["contest_id", "kind", "t0", "t1"]], on="contest_id", how="inner")
w = w[(w.time >= w.t0) & (w.time <= w.t1) & (w.rating_at_submission > 0)]
first = w.sort_values("time").groupby(["handle", "contest_id"], observed=True).agg(r=("rating_at_submission", "first"), t0=("t0", "first")).reset_index()
# previous submission strictly before the round start
first = first.sort_values("t0")
prev = pd.merge_asof(first.assign(key=first.t0 - 1).sort_values("key"), allsub.rename(columns={"time": "prev"}).sort_values("prev"),
                     left_on="key", right_on="prev", by="handle", direction="backward")
prev = prev[prev.prev.notna()]
prev["gap_days"] = (prev.t0 - prev.prev) / DAY
prev["cat"] = pd.cut(prev.gap_days, [c[1] for c in CATS] + [CATS[-1][2]], right=False, labels=[c[0] for c in CATS])
print(f"participations with a previous submission {len(prev):,} ({time.time()-t0:.0f}s)", flush=True)
print(prev.cat.value_counts().reindex([c[0] for c in CATS]).to_dict(), flush=True)

ok = set(map(tuple, w[w.verdict == "OK"][["handle", "contest_id", "id_of_submission_task"]].astype(str).drop_duplicates().values))
x = prev[["handle", "contest_id", "r", "cat"]].merge(cp[["contest_id", "pid", "d"]], on="contest_id")
x["y"] = np.array([(str(h), c, p) in ok for h, c, p in zip(x.handle, x.contest_id, x.pid)], dtype=float)
x["g"] = (x.r - x.d) / 400.0
print(f"exposures {len(x):,} ({time.time()-t0:.0f}s)", flush=True)

names = [c[0] for c in CATS[1:]]
X = np.column_stack([np.ones(len(x)), x.g.values] + [(x.cat == n).values.astype(float) for n in names])
y = x.y.values
users = x.handle.astype(str).astype("category").cat.codes.values
sig = lambda v: 1 / (1 + np.exp(-np.clip(v, -50, 50)))
beta = np.zeros(X.shape[1]); beta[1] = np.log(10)
for _ in range(50):
    p = sig(X @ beta); H = X.T @ (X * (p * (1 - p))[:, None]); step = np.linalg.solve(H, X.T @ (y - p)); beta += step
    if np.max(np.abs(step)) < 1e-9: break
p = sig(X @ beta); Hinv = np.linalg.inv(X.T @ (X * (p * (1 - p))[:, None]))
score = X * (y - p)[:, None]
S = np.zeros((users.max() + 1, X.shape[1]))
np.add.at(S, users, score)
V = Hinv @ (S.T @ S) @ Hinv
se = np.sqrt(np.diag(V))
slope_per_point = beta[1] / 400.0
res = {"exposures": int(len(x)), "users": int(users.max() + 1), "counts": {k: int(v) for k, v in prev.cat.value_counts().items()},
       "slope_vs_elo": float(slope_per_point / (np.log(10) / 400)), "intercept": float(beta[0]), "offsets": {}}
for i, n in enumerate(names, start=2):
    b, s = float(beta[i]), float(se[i])
    res["offsets"][n] = {"beta_logit": b, "ci95": [b - 1.96 * s, b + 1.96 * s], "cf_points": b / slope_per_point,
                         "cf_points_ci95": [(b - 1.96 * s) / slope_per_point, (b + 1.96 * s) / slope_per_point],
                         "levels_at_a": {str(a): b / a for a in (0.41, 0.47, 0.6)},
                         "exposures": int((x.cat == n).sum())}
json.dump(res, open(f"{OUT}/results-a3.json", "w"), indent=1)
print("slope/elo", round(res["slope_vs_elo"], 3))
for n, o in res["offsets"].items():
    print(f"{n:7} n={o['exposures']:>9,} beta {o['beta_logit']:+.3f} [{o['ci95'][0]:+.3f},{o['ci95'][1]:+.3f}]  CF {o['cf_points']:+.0f} pts"
          f"  levels a=.41 {o['levels_at_a']['0.41']:+.2f} a=.47 {o['levels_at_a']['0.47']:+.2f} a=.6 {o['levels_at_a']['0.6']:+.2f}")
print(f"done {time.time()-t0:.0f}s")
