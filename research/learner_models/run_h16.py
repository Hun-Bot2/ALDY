"""H16: does exposure-aware and/or two-timescale Elo beat the S2 practice-only Elo? (denkCF pre-2023, offline, CPU)

Event stream per user, in time order:
  contest: every rated problem of a round the user took part in (A2 exposure), y = accepted inside the window;
  practice: first submission per problem outside its contest window, y = accepted on the first submission.
Models (theta starts at the user's first observed rating):
  E0 practice-only Elo-learn (S2: K=64 on practice, K2=16 concept offsets); contests are predicted but never update.
  E1 exposure-aware: both streams update theta with their own K; each stream has its own calibration.
  E2 two-timescale: theta = slow + fast; slow K_s, fast K_f, fast decays by rho per day; practice-only updates.
  E3 E1 + E2.
Held-out users (hash split as S2). Primary metric: log loss / AUC on CONTEST events (no attempt selection).
Hyper-parameters: small grids, chosen on train users by contest log loss. Calibration: per stream logistic on train.
"""
import json, math, os, sqlite3, time, zlib
from collections import defaultdict
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score, log_loss

PL = os.environ.get("ALDY_PL", "private-learning")
CSV = f"{PL}/codeforces-submissions-denkcf/94ac693b96ef3ad0e1e0070a38e0c97b98d92738/usersCodeforcesSubmissionsEnd2024.csv"
DB = f"{PL}/mastery/catalog-v4/catalog-v4.sqlite3"
OUT = f"{PL}/learner-models-v1"
LN = math.log(10) / 400; T_END = pd.Timestamp("2023-01-01").timestamp(); WARM = 10; RATED = ("div1", "div2", "div3", "div4", "div1+2", "educational", "global")
t0 = time.time()
con = sqlite3.connect(DB)
cs = pd.read_sql(f"select contest_id, kind, start_at, duration_minutes from contests where platform='codeforces' and start_at is not null and duration_minutes is not null", con)
cs["c0"] = pd.to_datetime(cs.start_at, utc=True).map(lambda v: int(v.timestamp())); cs["c1"] = cs.c0 + cs.duration_minutes * 60
cp = pd.read_sql("select cp.contest_id, substr(p.problem_key, 12) pid, p.difficulty_value d from contest_problems cp join problems p using(problem_key) where p.platform='codeforces' and p.difficulty_kind='cf_rating' and p.difficulty_value is not null", con)
pc = pd.read_sql("select substr(problem_key, 12) pid, concept_id from problem_concepts where evidence_status in ('ai_reviewed','approved') and problem_key like 'codeforces:%'", con)
CONC = sorted(pc.concept_id.unique()); ci = {c: i for i, c in enumerate(CONC)}
pcon = pc.groupby("pid").concept_id.apply(lambda s: tuple(sorted({ci[c] for c in s}))).to_dict()
df = pd.read_csv(CSV, usecols=["handle", "rating_at_submission", "problem_rating", "id_of_submission_task", "verdict", "time"], dtype={"handle": "category", "verdict": "category"})
df = df[(df.time < T_END) & (df.rating_at_submission > 0)].copy()
df["contest_id"] = df.id_of_submission_task.str.extract(r"^(\d+)", expand=False)
df = df.merge(cs[["contest_id", "kind", "c0", "c1"]], on="contest_id", how="left")
df["in_window"] = (df.time >= df.c0) & (df.time <= df.c1)
# practice: first submission per problem outside its window, with rating and concepts
pr = df[~df.in_window & df.problem_rating.notna()].sort_values("time").drop_duplicates(["handle", "id_of_submission_task"])
pr = pr[pr.id_of_submission_task.isin(pcon.keys())]
cnt = pr.groupby("handle", observed=True).size(); users = sorted(str(u) for u in cnt[cnt >= 50].index)
# contest exposures for those users (rated rounds only)
cw = df[df.in_window & df.kind.isin(RATED) & df.handle.astype(str).isin(users)]
part = cw.sort_values("time").groupby(["handle", "contest_id"], observed=True).agg(r=("rating_at_submission", "first"), t=("c0", "first")).reset_index()
okset = set(map(tuple, cw[cw.verdict == "OK"][["handle", "contest_id", "id_of_submission_task"]].astype(str).drop_duplicates().values))
ex = part.merge(cp, on="contest_id"); ex["y"] = [(str(h), c, p) in okset for h, c, p in zip(ex.handle, ex.contest_id, ex.pid)]
print(f"users {len(users):,}; practice {pr.handle.astype(str).isin(users).sum():,}; contest exposures {len(ex):,} ({time.time()-t0:.0f}s)", flush=True)
seqs = []
prg = {str(h): g for h, g in pr[pr.handle.astype(str).isin(users)].groupby("handle", observed=True)}
exg = {str(h): g for h, g in ex.groupby("handle", observed=True)}
for u in users:
    ev = []
    g = prg[u]
    for tt, d, y, pid, r in zip(g.time.values, g.problem_rating.values, g.verdict.astype(str).eq("OK").values, g.id_of_submission_task.astype(str).values, g.rating_at_submission.values):
        ev.append((int(tt), 1, [(float(d), float(y), pcon.get(pid, ()))], float(r)))
    if u in exg:
        for (c, tt), gg in exg[u].groupby(["contest_id", "t"]):
            ev.append((int(tt), 0, [(float(d), float(y), pcon.get(p, ())) for d, y, p in zip(gg.d, gg.y, gg.pid)], float(gg.r.iloc[0])))
    ev.sort(key=lambda e: (e[0], e[1]))
    seqs.append({"u": u, "test": zlib.crc32(u.encode()) % 4 == 0, "ev": ev, "r0": ev[0][3]})
print(f"streams built ({time.time()-t0:.0f}s)", flush=True)

def run(Kc, Kp, K2, Ks, Kf, rho, two):
    """returns per-user list of (stream, z, y, rating_now) for every item after warm-up"""
    out = []
    for s in seqs:
        slow, fast, off, last, rows = s["r0"], 0.0, np.zeros(len(CONC)), None, []
        for i, (tt, kind, items, rnow) in enumerate(s["ev"]):
            if last is not None and two: fast *= rho ** ((tt - last) / 86400)
            last = tt; upd_s = upd_f = 0.0
            for d, y, cs_ in items:
                o = off[list(cs_)].mean() if cs_ else 0.0
                z = LN * (slow + fast + o - d); p = 1 / (1 + math.exp(-z))
                if i >= WARM: rows.append((kind, z, y, LN * (rnow - d)))
                K = Kc if kind == 0 else Kp
                if K:
                    if two: upd_s += Ks * (K / max(Kc, Kp, 1)) * (y - p); upd_f += Kf * (K / max(Kc, Kp, 1)) * (y - p)
                    else: upd_s += K * (y - p)
                if cs_ and kind == 1:
                    for c in cs_: off[c] += K2 * (y - p)
            slow += upd_s; fast += upd_f
        out.append(rows)
    return out
def arrays(rows, test):
    R = [r for rs, s in zip(rows, seqs) if s["test"] == test for r in rs]
    a = np.array(R); return a[:, 0], a[:, 1], a[:, 2], a[:, 3]
def calib_eval(rows):
    kt, zt, yt, _ = arrays(rows, False); ke, ze, ye, _ = arrays(rows, True); res = {}
    for k, name in ((0, "contest"), (1, "practice")):
        m = LogisticRegression(C=1e4).fit(zt[kt == k][:, None], yt[kt == k]); p = np.clip(m.predict_proba(ze[ke == k][:, None])[:, 1], 1e-6, 1 - 1e-6)
        res[name] = {"logloss": float(log_loss(ye[ke == k], p)), "auc": float(roc_auc_score(ye[ke == k], p)), "n": int((ke == k).sum()), "p": p}
    return res
def train_ll(rows):
    kt, zt, yt, _ = arrays(rows, False); m = LogisticRegression(C=1e4).fit(zt[kt == 0][:, None], yt[kt == 0])
    return log_loss(yt[kt == 0], np.clip(m.predict_proba(zt[kt == 0][:, None])[:, 1], 1e-6, 1 - 1e-6))
configs = {"E0_practice_only": [dict(Kc=0, Kp=64, K2=16, Ks=0, Kf=0, rho=1, two=False)]}
configs["E1_exposure_aware"] = [dict(Kc=kc, Kp=kp, K2=16, Ks=0, Kf=0, rho=1, two=False) for kc in (16, 32, 64) for kp in (16, 32, 64)]
configs["E2_two_timescale"] = [dict(Kc=0, Kp=64, K2=16, Ks=ks, Kf=kf, rho=rho, two=True) for ks in (4, 8, 16) for kf in (32, 64) for rho in (0.9, 0.97)]
configs["E3_exposure_two_timescale"] = [dict(Kc=64, Kp=64, K2=16, Ks=ks, Kf=kf, rho=rho, two=True) for ks in (4, 8, 16) for kf in (32, 64) for rho in (0.9, 0.97)]
res = {"users": {"train": sum(not s["test"] for s in seqs), "test": sum(s["test"] for s in seqs)}, "models": {}}; preds = {}
for name, grid in configs.items():
    best = min(grid, key=lambda c: train_ll(run(**c))) if len(grid) > 1 else grid[0]
    rows = run(**best); ev = calib_eval(rows); preds[name] = ev
    res["models"][name] = {"params": best, **{k: {kk: vv for kk, vv in v.items() if kk != "p"} for k, v in ev.items()}}
    print(name, best, {k: (round(v["logloss"], 4), round(v["auc"], 4)) for k, v in ev.items()}, f"({time.time()-t0:.0f}s)", flush=True)
# reference: Codeforces' own rating at the time
ke, _, ye, re_ = arrays(run(**configs["E0_practice_only"][0]), True); kt, _, yt, rt = arrays(run(**configs["E0_practice_only"][0]), False); ref = {}
for k, name in ((0, "contest"), (1, "practice")):
    m = LogisticRegression(C=1e4).fit(rt[kt == k][:, None], yt[kt == k]); p = np.clip(m.predict_proba(re_[ke == k][:, None])[:, 1], 1e-6, 1 - 1e-6)
    ref[name] = {"logloss": float(log_loss(ye[ke == k], p)), "auc": float(roc_auc_score(ye[ke == k], p))}
res["reference_cf_rating_now"] = ref; print("CF rating now", ref, flush=True)
# paired user bootstrap of contest log-loss difference vs E0
users_te = [s for s in seqs if s["test"]]; lens = [sum(1 for (tt, kind, items, r) in s["ev"][WARM:] for _ in items if kind == 0) for s in users_te]
offs = np.cumsum([0] + lens); rng = np.random.default_rng(5); base = preds["E0_practice_only"]["contest"]["p"]; y0 = ye[ke == 0]
def ll_vec(p): return -(y0 * np.log(p) + (1 - y0) * np.log(1 - p))
for name in configs:
    if name == "E0_practice_only": continue
    diff = ll_vec(preds[name]["contest"]["p"]) - ll_vec(base); per_user = np.array([diff[offs[i]:offs[i + 1]].sum() for i in range(len(lens))]); n_user = np.array(lens)
    bs = []
    for _ in range(1000):
        ix = rng.integers(0, len(lens), len(lens)); bs.append(per_user[ix].sum() / max(1, n_user[ix].sum()))
    res["models"][name]["contest_logloss_diff_vs_E0_ci95"] = [float(np.percentile(bs, 2.5)), float(np.percentile(bs, 97.5))]
    print(name, "contest logloss diff vs E0 CI", [round(x, 4) for x in res["models"][name]["contest_logloss_diff_vs_E0_ci95"]], flush=True)
json.dump(res, open(f"{OUT}/results-h16.json", "w"), indent=1)
print(f"done {time.time()-t0:.0f}s")
