"""Study A: is P(solve | learner rating - problem rating) calibrated on real Codeforces data? (denkCF, offline, CPU)

Unit: one (user, problem) pair with at least one submission. r = rating_at_submission of the first submission,
d = problem_rating. Outcomes: solved_ever (any OK), first_ok (first submission is OK).
Models: elo (ALDY default sigmoid(ln10/400 * (r-d))), logit2 (fitted slope + intercept), logit_band (per 400-wide
rating band). Fitted on train users (hash split 80/20), scored on test users. Main window: before 2023-01-01
(AI-assisted solving after that). Selection caveat: only problems the user chose to attempt are observed.
"""
import json, os, sys, zlib, time
import numpy as np, pandas as pd

PL = os.environ.get("ALDY_PL", "private-learning")
CSV = f"{PL}/codeforces-submissions-denkcf/94ac693b96ef3ad0e1e0070a38e0c97b98d92738/usersCodeforcesSubmissionsEnd2024.csv"
OUT = f"{PL}/solve-prob-calibration-v1"; os.makedirs(OUT, exist_ok=True)
LN = np.log(10) / 400
t0 = time.time()
df = pd.read_csv(CSV, usecols=["handle", "rating_at_submission", "problem_rating", "id_of_submission_task", "verdict", "time"],
                 dtype={"handle": "category", "id_of_submission_task": "category", "verdict": "category"})
n_raw = len(df)
df = df.dropna(subset=["problem_rating", "rating_at_submission"])
df = df[df.rating_at_submission > 0].sort_values(["handle", "id_of_submission_task", "time"], kind="stable")
g = df.groupby(["handle", "id_of_submission_task"], observed=True, sort=False)
pairs = pd.DataFrame({"r": g.rating_at_submission.first(), "d": g.problem_rating.first(), "t": g.time.first(),
                      "first_ok": g.verdict.first().astype(str).eq("OK"),
                      "solved_ever": g.verdict.agg(lambda v: (v == "OK").any())}).reset_index()
pairs["gap"] = pairs.r - pairs.d
pairs["test"] = pairs.handle.astype(str).map(lambda h: zlib.crc32(h.encode()) % 5 == 0)
pairs["era"] = np.where(pairs.t < pd.Timestamp("2023-01-01").timestamp(), "pre2023", "2023plus")
print(f"rows {n_raw:,} → pairs {len(pairs):,} ({time.time()-t0:.0f}s)", flush=True)

sig = lambda x: 1 / (1 + np.exp(-np.clip(x, -50, 50)))
def fit_logit(x, y, iters=100):
    """Logistic fit on gap/400 with step-halving Newton; returns weights on the raw gap scale."""
    z = x / 400.0; X = np.column_stack([np.ones_like(z), z]); w = np.array([0.0, np.log(10)])
    ll = lambda w: np.sum(y * (X @ w) - np.logaddexp(0, X @ w))
    for _ in range(iters):
        p = sig(X @ w); H = X.T @ (X * (p * (1 - p))[:, None]) + 1e-6 * np.eye(2); step = np.linalg.solve(H, X.T @ (y - p))
        t, cur = 1.0, ll(w)
        while ll(w + t * step) < cur and t > 1e-6: t /= 2
        w = w + t * step
        if np.max(np.abs(t * step)) < 1e-8: break
    return np.array([w[0], w[1] / 400.0])
def metrics(p, y):
    p = np.clip(p, 1e-6, 1 - 1e-6); bins = np.minimum((p * 10).astype(int), 9)
    ece = sum(abs(p[bins == b].mean() - y[bins == b].mean()) * (bins == b).mean() for b in range(10) if (bins == b).any())
    return {"brier": float(np.mean((p - y) ** 2)), "logloss": float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))), "ece": float(ece), "n": int(len(y))}

res = {"n_rows": n_raw, "n_pairs": int(len(pairs)), "windows": {}}
for era in ["pre2023", "2023plus"]:
    E = pairs[pairs.era == era]; tr, te = E[~E.test], E[E.test]; out = {}
    for target in ["solved_ever", "first_ok"]:
        x_tr, y_tr, x_te, y_te = tr.gap.values / 1.0, tr[target].values.astype(float), te.gap.values / 1.0, te[target].values.astype(float)
        w = fit_logit(x_tr, y_tr)
        band_tr, band_te = (tr.r // 400).clip(0, 7).values, (te.r // 400).clip(0, 7).values
        wb = {int(b): fit_logit(x_tr[band_tr == b], y_tr[band_tr == b]).tolist() for b in np.unique(band_tr) if (band_tr == b).sum() > 2000}
        p_band = np.array([sig(wb.get(int(b), w)[0] + wb.get(int(b), w)[1] * x) for b, x in zip(band_te, x_te)])
        curve = te.assign(bin=(te.gap // 100 * 100).clip(-800, 800)).groupby("bin")[target].agg(["mean", "size"])
        gaps = {str(q): float((np.log(q / (1 - q)) - w[0]) / w[1]) for q in [0.3, 0.5, 0.6, 0.7, 0.85]}
        out[target] = {"elo": metrics(sig(LN * x_te), y_te), "logit2": metrics(sig(w[0] + w[1] * x_te), y_te), "logit_band": metrics(p_band, y_te),
                       "logit2_params": {"intercept": float(w[0]), "slope": float(w[1]), "slope_vs_elo": float(w[1] / LN)},
                       "band_params": wb, "gap_for_p": gaps, "base_rate": float(y_te.mean()),
                       "curve": {int(k): {"p": float(v["mean"]), "n": int(v["size"])} for k, v in curve.iterrows()}}
    res["windows"][era] = {"train_pairs": int(len(tr)), "test_pairs": int(len(te)), **out}
json.dump(res, open(f"{OUT}/results.json", "w"), indent=1)
for era, W in res["windows"].items():
    for t in ["solved_ever", "first_ok"]:
        R = W[t]; print(era, t, "base", round(R["base_rate"], 3), {m: (round(R[m]["brier"], 4), round(R[m]["ece"], 4)) for m in ["elo", "logit2", "logit_band"]},
                        "params", {k: round(v, 5) for k, v in R["logit2_params"].items()}, "gap(d-r) for p:", {q: round(-g) for q, g in R["gap_for_p"].items()})
print(f"done {time.time()-t0:.0f}s → {OUT}/results.json")
