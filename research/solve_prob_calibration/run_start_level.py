"""Study A4: which summary of past solves best predicts skill after a break? (denkCF + catalog-v4, offline, CPU)

ALDY starts a returning learner at the 25th percentile of the levels they solved before (hosted/mastery/placement.mjs,
pastSolveSummary). This checks that rule on Codeforces users who came back to rated rounds after a break.

Returners: a user whose first submission in a rated round comes >= 182 days (and, separately, 30-182 days) after their
previous submission of any kind. Pre-2023 only (no AI help).
Candidates, from the ratings of distinct problems the user solved (verdict OK, practice included) before the break,
lower observed value at the quantile as in the app: max, p75, median, p25, p10, mean; and the user's rating before the
break (rating_at_submission at the return round, which Codeforces does not change while a user is away).
Truth: skill shown in the first 3 rated rounds after the return, forced exposure as in A2 (every rated problem of a
round counts as shown). theta = posterior mean on a 0-4000 grid with a flat prior, P(solve) = sigmoid(w0 + w1 (theta - d))
with w0, w1 the pooled A2-style fit on all pre-2023 participations, so no candidate is favoured.
Error = candidate - theta, in Codeforces points and in solved.ac levels (92 points per level, community table).
Users need >= 5 rated solves before the break. Bootstrap over users for 95% intervals.
Usage: .venv/bin/python research/solve_prob_calibration/run_start_level.py   (writes results-a4.json in private-learning)
"""
import json, os, sqlite3, time
import numpy as np, pandas as pd

PL = os.environ.get("ALDY_PL", "private-learning")
CSV = f"{PL}/codeforces-submissions-denkcf/94ac693b96ef3ad0e1e0070a38e0c97b98d92738/usersCodeforcesSubmissionsEnd2024.csv"
DB = f"{PL}/mastery/catalog-v4/catalog-v4.sqlite3"
OUT = f"{PL}/solve-prob-calibration-v1"; os.makedirs(OUT, exist_ok=True)
RATED = ("div1", "div2", "div3", "div4", "div1+2", "educational", "global")
DAY, PTS_PER_LEVEL, ROUNDS_AFTER, MIN_SOLVES = 86400, 92, 3, 5
t0 = time.time()
con = sqlite3.connect(DB)
contests = pd.read_sql(f"select contest_id, start_at, duration_minutes from contests where platform='codeforces' and kind in {RATED} and start_at is not null and duration_minutes is not null", con)
contests["t0"] = pd.to_datetime(contests.start_at, utc=True).map(lambda v: int(v.timestamp()))
contests["t1"] = contests.t0 + contests.duration_minutes * 60
probs = pd.read_sql("select problem_key, difficulty_value d from problems where platform='codeforces' and difficulty_kind='cf_rating' and difficulty_value is not null", con)
probs["pid"] = probs.problem_key.str.slice(len("codeforces:"))
cp = pd.read_sql("select contest_id, problem_key from contest_problems", con).merge(probs, on="problem_key")
cp = cp[cp.contest_id.isin(contests.contest_id)]
dmap = dict(zip(probs.pid, probs.d))

df = pd.read_csv(CSV, usecols=["handle", "rating_at_submission", "id_of_submission_task", "verdict", "time"], dtype={"handle": "category", "verdict": "category"})
df = df[df.time < pd.Timestamp("2023-01-01").timestamp()]
df["contest_id"] = df.id_of_submission_task.str.extract(r"^(\d+)", expand=False)
allsub = df[["handle", "time"]].sort_values(["handle", "time"])
w = df.merge(contests[["contest_id", "t0", "t1"]], on="contest_id", how="inner")
w = w[(w.time >= w.t0) & (w.time <= w.t1) & (w.rating_at_submission > 0)]
part = w.sort_values("time").groupby(["handle", "contest_id"], observed=True).agg(r=("rating_at_submission", "first"), t0=("t0", "first")).reset_index().sort_values("t0")
prev = pd.merge_asof(part.assign(key=part.t0 - 1).sort_values("key"), allsub.rename(columns={"time": "prev"}).sort_values("prev"),
                     left_on="key", right_on="prev", by="handle", direction="backward")
prev = prev[prev.prev.notna()].copy()
prev["gap_days"] = (prev.t0 - prev.prev) / DAY
print(f"participations {len(prev):,} ({time.time()-t0:.0f}s)", flush=True)

# exposures and outcomes for every participation
ok = set(map(tuple, w[w.verdict == "OK"][["handle", "contest_id", "id_of_submission_task"]].astype(str).drop_duplicates().values))
x = part[["handle", "contest_id", "r", "t0"]].merge(cp[["contest_id", "pid", "d"]], on="contest_id")
x["y"] = np.array([(str(h), c, p) in ok for h, c, p in zip(x.handle, x.contest_id, x.pid)], dtype=float)
# pooled fit logit P = w0 + w1 (r - d)
g = (x.r.values - x.d.values) / 400.0; y = x.y.values
X = np.column_stack([np.ones(len(x)), g]); b = np.array([0.0, np.log(10)])
sig = lambda v: 1 / (1 + np.exp(-np.clip(v, -50, 50)))
for _ in range(50):
    p = sig(X @ b); H = X.T @ (X * (p * (1 - p))[:, None]); st = np.linalg.solve(H, X.T @ (y - p)); b += st
    if np.max(np.abs(st)) < 1e-10: break
w0, w1 = b[0], b[1] / 400.0
print(f"pooled fit w0 {w0:.3f}, slope per point {w1:.5f} ({w1 / (np.log(10) / 400):.2f} x Elo) ({time.time()-t0:.0f}s)", flush=True)

# solved problems with time (for "before the break")
solved = df[df.verdict == "OK"][["handle", "id_of_submission_task", "time"]].copy()
solved["d"] = solved.id_of_submission_task.map(dmap)
solved = solved[solved.d.notna()].sort_values("time").drop_duplicates(["handle", "id_of_submission_task"])
sol_by = {h: (g_.time.values, g_.d.values) for h, g_ in solved.groupby("handle", observed=True)}
xs_by = {k: v for k, v in x.groupby(["handle", "contest_id"], observed=True)}
grid = np.arange(0, 4001, 10.0)
part_by = {h: g_ for h, g_ in part.groupby("handle", observed=True)}

def q_low(s, q):
    return s[int(np.floor((len(s) - 1) * q))]

def study(lo, hi):
    rows = []
    for _, ev in prev[(prev.gap_days >= lo) & (prev.gap_days < hi)].iterrows():
        h = ev.handle
        if h not in sol_by: continue
        ts, ds = sol_by[h]
        before = np.sort(ds[ts < ev.prev + 1])
        if len(before) < MIN_SOLVES: continue
        rounds = part_by[h]; rounds = rounds[rounds.t0 >= ev.t0].head(ROUNDS_AFTER)
        parts = [xs_by[(h, c)] for c in rounds.contest_id if (h, c) in xs_by]
        if not parts: continue
        ex = pd.concat(parts)
        if ex.y.sum() == 0 or ex.y.sum() == len(ex): continue      # need both outcomes for a finite skill
        ll = np.zeros(len(grid))
        for d_, y_ in zip(ex.d.values, ex.y.values):
            pr = sig(w0 + w1 * (grid - d_)); ll += np.log(np.where(y_ > 0, pr, 1 - pr))
        wt = np.exp(ll - ll.max()); wt /= wt.sum(); theta = float((wt * grid).sum()); theta_sd = float(np.sqrt((wt * (grid - theta) ** 2).sum()))
        rows.append({"theta": theta, "max": before[-1], "p75": q_low(before, .75), "median": q_low(before, .5), "p25": q_low(before, .25),
                     "p10": q_low(before, .10), "mean": before.mean(), "rating_before": ev.r, "n_before": len(before), "n_exposures": len(ex), "theta_sd": theta_sd})
    return pd.DataFrame(rows)

rng = np.random.default_rng(20261220)
res = {"pooled": {"w0": w0, "slope_per_point": w1, "slope_vs_elo": w1 / (np.log(10) / 400)}, "points_per_level": PTS_PER_LEVEL, "groups": {}}
for name, lo, hi in (("6m_plus", 182, 10 ** 6), ("1to6m", 30, 182)):
    t = study(lo, hi)
    out = {"returners": int(len(t)), "median_solves_before": float(t.n_before.median()), "median_exposures_after": float(t.n_exposures.median()),
           "median_truth_sd_points": float(t.theta_sd.median()), "candidates": {}}
    for c in ("max", "p75", "median", "p25", "p10", "mean", "rating_before"):
        e = (t[c] - t.theta).values
        boots = [(np.mean(np.abs(e[i])), np.mean(e[i])) for i in (rng.integers(0, len(e), len(e)) for _ in range(500))]
        mae = np.array([v[0] for v in boots]); bias = np.array([v[1] for v in boots])
        out["candidates"][c] = {"mae_points": float(np.mean(np.abs(e))), "mae_ci95": [float(np.percentile(mae, 2.5)), float(np.percentile(mae, 97.5))],
                                "bias_points": float(np.mean(e)), "bias_ci95": [float(np.percentile(bias, 2.5)), float(np.percentile(bias, 97.5))],
                                "within_2_levels": float(np.mean(np.abs(e) <= 2 * PTS_PER_LEVEL)), "mae_levels": float(np.mean(np.abs(e)) / PTS_PER_LEVEL)}
    res["groups"][name] = out
    print(name, out["returners"], "returners, truth sd median", round(out["median_truth_sd_points"]), flush=True)
    for c, v in out["candidates"].items():
        print(f"  {c:14s} MAE {v['mae_points']:6.0f} pts ({v['mae_levels']:.2f} lv) "
              f"[{v['mae_ci95'][0]:.0f},{v['mae_ci95'][1]:.0f}]  bias {v['bias_points']:+6.0f}  within ±2 lv {v['within_2_levels']:.1%}", flush=True)
json.dump(res, open(f"{OUT}/results-a4.json", "w"), indent=1)
print(f"done ({time.time()-t0:.0f}s)")
