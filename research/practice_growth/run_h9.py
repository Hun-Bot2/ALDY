"""H9: is practice difficulty (relative to the learner) associated with the NEXT period's rating change? (denkCF, offline, CPU)

Observational, within-user. Pre-registered in research/practice_growth/README.md before the first run.
Panel: user × 30-day period (pre-2023). Practice = first submission per (user, problem) OUTSIDE the problem's own
contest window (catalog-v4 contest start + duration). Gap = problem rating − rating at that submission.
Exposure x_k: shares of practice in gap bins, log volume, solve share. Outcome: r_end(k+1) − r_end(k).
Model: OLS with user fixed effects (within transformation), controls r_end(k) and calendar year.
CIs: user-cluster bootstrap. Established segment: r_end(k) ≥ 1400. Robustness: 2016–2019 vs 2020–2022.
"""
import json, os, sqlite3, time
import numpy as np, pandas as pd

PL = os.environ.get("ALDY_PL", "private-learning")
CSV = f"{PL}/codeforces-submissions-denkcf/94ac693b96ef3ad0e1e0070a38e0c97b98d92738/usersCodeforcesSubmissionsEnd2024.csv"
DB = f"{PL}/mastery/catalog-v4/catalog-v4.sqlite3"
OUT = f"{PL}/practice-growth-v1"; os.makedirs(OUT, exist_ok=True)
T0, T_END, P = pd.Timestamp("2016-01-01").timestamp(), pd.Timestamp("2023-01-01").timestamp(), 30 * 86400
BINS = [-np.inf, -200, 0, 200, 400, np.inf]; LABELS = ["lt_m200", "m200_0", "p0_200", "p200_400", "ge_400"]; REF = "m200_0"
MIN_PRACTICE, MIN_PERIODS, B = 5, 6, 300
t = time.time()
con = sqlite3.connect(DB)
cw = pd.read_sql("select contest_id, start_at, duration_minutes from contests where platform='codeforces' and start_at is not null and duration_minutes is not null", con)
cw["c0"] = pd.to_datetime(cw.start_at, utc=True).map(lambda v: int(v.timestamp())); cw["c1"] = cw.c0 + cw.duration_minutes * 60
df = pd.read_csv(CSV, usecols=["handle", "rating_at_submission", "problem_rating", "id_of_submission_task", "verdict", "time"], dtype={"handle": "category", "verdict": "category"})
df = df[(df.time >= T0) & (df.time < T_END) & (df.rating_at_submission > 0)].copy()
df["period"] = ((df.time - T0) // P).astype(int)
r_end = df.sort_values("time").groupby(["handle", "period"], observed=True).rating_at_submission.last().rename("r_end").reset_index()
first = df.sort_values("time").drop_duplicates(["handle", "id_of_submission_task"], keep="first")
first = first[first.problem_rating.notna()].copy()
first["contest_id"] = first.id_of_submission_task.str.extract(r"^(\d+)", expand=False)
first = first.merge(cw[["contest_id", "c0", "c1"]], on="contest_id", how="left")
first = first[~((first.time >= first.c0) & (first.time <= first.c1))]  # practice only
first["gap"] = first.problem_rating - first.rating_at_submission
first["bin"] = pd.cut(first.gap, BINS, labels=LABELS)
first["ok"] = first.verdict.astype(str).eq("OK")
g = first.groupby(["handle", "period"], observed=True)
feat = g.bin.value_counts(normalize=True).unstack(fill_value=0).reindex(columns=LABELS, fill_value=0)
feat["n"] = g.size(); feat["solve_share"] = g.ok.mean(); feat = feat.reset_index()
panel = feat.merge(r_end, on=["handle", "period"])
nxt = r_end.rename(columns={"r_end": "r_next"}).assign(period=lambda x: x.period - 1)
panel = panel.merge(nxt, on=["handle", "period"])  # only consecutive periods with activity
panel["dr"] = panel.r_next - panel.r_end
prv = r_end.rename(columns={"r_end": "r_prev"}).assign(period=lambda x: x.period + 1)
panel = panel.merge(prv, on=["handle", "period"], how="left")
panel = panel[(panel.n >= MIN_PRACTICE)]
panel["year"] = (pd.to_datetime(T0 + panel.period * P, unit="s")).dt.year
print(f"panel rows {len(panel):,}, users {panel.handle.nunique():,} ({time.time()-t:.0f}s)", flush=True)

def fit(D, target="dr"):
    D = D[D.groupby("handle", observed=True).handle.transform("size") >= MIN_PERIODS].copy()
    X = pd.DataFrame({c: D[c] for c in LABELS if c != REF})
    X["log_n"] = np.log1p(D.n); X["solve_share"] = D.solve_share; X["r_ctrl_100"] = (D.r_prev if target == "dr_prev" else D.r_end) / 100
    X = X.join(pd.get_dummies(D.year, prefix="y", drop_first=True, dtype=float))
    cols = list(X.columns); Xv = X.values.astype(float); y = D[target].values.astype(float); u = D.handle.astype(str).values
    def within(M, uu):
        dfm = pd.DataFrame(M); m = dfm.groupby(uu).transform("mean").values; return M - m
    def ols(idx):
        uu = u[idx]; Xw = within(Xv[idx], uu); yw = within(y[idx][:, None], uu)[:, 0]
        return np.linalg.lstsq(Xw, yw, rcond=None)[0]
    beta = ols(np.arange(len(y)))
    users = np.unique(u); pos = {k: np.where(u == k)[0] for k in users}; rng = np.random.default_rng(3); bs = []
    for _ in range(B):
        idx = np.concatenate([pos[k] for k in rng.choice(users, len(users))]); bs.append(ols(idx))
    bs = np.array(bs); lo, hi = np.percentile(bs, [2.5, 97.5], axis=0)
    keep = [c for c in cols if not c.startswith("y_")]
    return {"rows": int(len(y)), "users": int(len(users)), "mean_dr": float(y.mean()),
            "coef": {c: {"beta": float(beta[i]), "ci95": [float(lo[i]), float(hi[i])]} for i, c in enumerate(cols) if c in keep}}
res = {"design": {"period_days": 30, "bins": LABELS, "reference": REF, "min_practice": MIN_PRACTICE, "min_periods": MIN_PERIODS, "bootstrap": B,
                  "note": "share coefficients = change in next-period rating when the whole period's practice moves from the reference bin to that bin"},
       "segments": {}}
segs = {"established_all": panel[panel.r_end >= 1400], "established_2016_2019": panel[(panel.r_end >= 1400) & (panel.year <= 2019)],
        "established_2020_2022": panel[(panel.r_end >= 1400) & (panel.year >= 2020)], "below_1400": panel[panel.r_end < 1400]}
est = panel[(panel.r_end >= 1400) & panel.r_prev.notna()].copy(); est["dr_prev"] = est.r_end - est.r_prev
segs["placebo_prev_change_established"] = est
for name, D in segs.items():
    r = fit(D, "dr_prev" if name.startswith("placebo") else "dr"); res["segments"][name] = r
    print(name, "rows", r["rows"], "users", r["users"], "mean dr", round(r["mean_dr"], 1), flush=True)
    for c, v in r["coef"].items(): print(f"   {c:12s} {v['beta']:8.1f}  [{v['ci95'][0]:7.1f}, {v['ci95'][1]:7.1f}]", flush=True)
json.dump(res, open(f"{OUT}/results-h9.json", "w"), indent=1)
print(f"done {time.time()-t:.0f}s")
