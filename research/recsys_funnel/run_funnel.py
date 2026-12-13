"""Candidate-funnel replay on denkCF Codeforces submissions (offline, CPU only).

Measures what each stage adds when predicting which catalog problems a user first solves in the 30 days
after a cutoff, from their history before it. Variants are cumulative (B0..B6). Weights are tuned only on a
validation cutoff 90 days earlier, never on the test window.

Run: private-learning/venvs/encoder/bin/python research/recsys_funnel/run_funnel.py
Outputs: private-learning/recsys-funnel-v1/
"""
from __future__ import annotations

import json
import sqlite3
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch

ROOT = Path(__file__).resolve().parents[2]
PL = ROOT / "private-learning"
OUT = PL / "recsys-funnel-v1"
CSV = PL / "codeforces-submissions-denkcf/94ac693b96ef3ad0e1e0070a38e0c97b98d92738/usersCodeforcesSubmissionsEnd2024.csv"
DB = PL / "mastery/catalog-v4/catalog-v4.sqlite3"
EMB = PL / "encoder-compare-v1/emb/qwen3-emb-06b-97b0c614/cf_doc.npy"

SEED = 20261211
T_TEST = int(pd.Timestamp("2024-03-01", tz="UTC").timestamp())
T_VAL = T_TEST - 90 * 86400
WINDOW = 30 * 86400
K = 10
N_TEST, N_VAL = 2000, 1000
BAND = (-100, 300)
FIT = (0.60, 0.85)
I2V_DIM, I2V_WIN = 64, 5
MMR_LAMBDA, MMR_POOL = 0.7, 100
BOOT = 2000
GRID = [0.0, 0.25, 0.5, 1.0, 2.0, 3.0, 5.0, 10.0]
FALLBACK_N = 200  # band empty or < K: nearest-rating unsolved problems
VARIANTS = ["B0", "B1", "B2", "B3", "B4", "B5", "B6", "B1i", "I2V"]


# ---------------------------------------------------------------- data

def load_catalog():
    con = sqlite3.connect(DB)
    p = pd.read_sql("select problem_key, difficulty_value d from problems where platform='codeforces' "
                    "and eligible=1 and difficulty_value is not null", con)
    pc = pd.read_sql("select problem_key, concept_id from problem_concepts "
                     "where evidence_status in ('ai_reviewed','approved')", con)
    p = p.reset_index(drop=True)
    idx = {k: i for i, k in enumerate(p.problem_key)}
    concepts = sorted(pc.concept_id.unique())
    cidx = {c: j for j, c in enumerate(concepts)}
    C = np.zeros((len(p), len(concepts)), dtype=np.float32)
    for k, c in zip(pc.problem_key, pc.concept_id):
        if k in idx:
            C[idx[k], cidx[c]] = 1
    return p, idx, C, concepts


def load_submissions(idx):
    df = pd.read_csv(CSV, usecols=["handle", "rating_at_submission", "problem_rating", "id_of_submission_task",
                                   "verdict", "time"])
    df["key"] = "codeforces:" + df.id_of_submission_task.astype(str)
    total_ok_pairs = df[df.verdict == "OK"].drop_duplicates(["handle", "key"]).shape[0]
    ok = df[(df.verdict == "OK") & df.key.isin(idx.keys())]
    solves = ok.groupby(["handle", "key"], as_index=False).time.min()
    solves["item"] = solves.key.map(idx).astype(np.int32)
    last_rating = df[["handle", "rating_at_submission", "time"]].dropna()
    coverage = {"rows": int(len(df)), "ok_user_problem_pairs": int(total_ok_pairs),
                "ok_pairs_in_catalog_with_rating": int(len(solves)),
                "coverage": round(len(solves) / total_ok_pairs, 4), "users": int(df.handle.nunique())}
    return solves.sort_values("time").reset_index(drop=True), last_rating, coverage


def user_level(handle_hist, rating_df_user, cutoff, d):
    prior = rating_df_user[rating_df_user.time < cutoff]
    if len(prior):
        return float(prior.sort_values("time").rating_at_submission.iloc[-1])
    last = handle_hist.item.to_numpy()[-20:]
    return float(np.median(d[last]))


# ---------------------------------------------------------------- models fitted before a cutoff

def popularity(solves_before, n):
    cnt = np.bincount(solves_before.item.to_numpy(), minlength=n).astype(np.float32)
    return np.log1p(cnt)


def item2vec(solves_before, n):
    """PPMI over co-solves within a sliding window of each user's solve sequence, then truncated SVD
    (Levy & Goldberg 2014 relate this to SGNS, the objective of item2vec)."""
    co = torch.zeros((n, n), dtype=torch.float32)
    for _, g in solves_before.groupby("handle", sort=False):
        seq = torch.from_numpy(g.item.to_numpy().astype(np.int64))
        for w in range(1, I2V_WIN + 1):
            if len(seq) <= w:
                break
            a, b = seq[:-w], seq[w:]
            co.index_put_((a, b), torch.ones(len(a)), accumulate=True)
            co.index_put_((b, a), torch.ones(len(a)), accumulate=True)
    total = co.sum()
    row = co.sum(1, keepdim=True)
    col = co.sum(0, keepdim=True) ** 0.75  # context smoothing as in SGNS
    col = col / col.sum() * total
    with torch.no_grad():
        pmi = torch.log((co * total) / (row * col).clamp_min(1e-12)).nan_to_num(0.0, 0.0, 0.0)
        pmi.clamp_(min=0)
        pmi[co == 0] = 0
        U, S, _ = torch.svd_lowrank(pmi, q=I2V_DIM, niter=4)
        V = U * S.sqrt()
        V = V / V.norm(dim=1, keepdim=True).clamp_min(1e-9)
    return V.numpy()


def load_statement_embeddings(catalog_idx, n):
    sys.path.insert(0, str(ROOT / "research/encoder_choice"))
    import run_encoders as r  # noqa: E402
    cf = r.load_cf()
    e = np.load(EMB)
    if len(cf) != e.shape[0]:
        return None, 0
    E = np.zeros((n, e.shape[1]), dtype=np.float32)
    has = np.zeros(n, dtype=bool)
    for row, pid in enumerate(cf.id):
        k = "codeforces:" + pid.replace("/", "")
        if k in catalog_idx:
            E[catalog_idx[k]] = e[row]
            has[catalog_idx[k]] = True
    return (E, has), int(has.sum())


# ---------------------------------------------------------------- scoring

def rank_pct(x: np.ndarray) -> np.ndarray:
    order = x.argsort(kind="stable")
    out = np.empty(len(x), dtype=np.float32)
    out[order] = np.arange(len(x), dtype=np.float32) / max(1, len(x) - 1)
    return out


def components(u, ctx):
    """Per-user component scores over the candidate set (band-filtered for B1+)."""
    d, pop, C, V, emb = ctx["d"], ctx["pop"], ctx["C"], ctx["V"], ctx["emb"]
    hist = u["hist"]
    solved = np.zeros(len(d), dtype=bool)
    solved[hist] = True
    r = u["r"]
    band = (~solved) & (d >= r + BAND[0]) & (d <= r + BAND[1])
    cand = np.flatnonzero(band)
    fallback = len(cand) < K
    if fallback:
        un = np.flatnonzero(~solved)
        cand = un[np.argsort(np.abs(d[un] - (r + 100)), kind="stable")[:FALLBACK_N]]
    u["fallback"] = fallback
    comp = {"pop": rank_pct(pop[cand])}
    p = 1.0 / (1.0 + 10 ** ((d[cand] - r) / 400.0))
    gap = np.where(p < FIT[0], FIT[0] - p, np.where(p > FIT[1], p - FIT[1], 0.0))
    comp["fit"] = rank_pct(-gap)
    prof = C[hist[-50:]].sum(0)
    prof = prof / max(1.0, prof.sum())
    comp["concept"] = rank_pct(C[cand] @ prof)
    uv = V[hist[-20:]].mean(0)
    comp["i2v"] = rank_pct(V[cand] @ uv)
    if emb is not None:
        E, has = emb
        h = [i for i in hist[-20:] if has[i]]
        if h:
            ue = E[h].mean(0)
            s = E[cand] @ ue
            s[~has[cand]] = np.median(s[has[cand]]) if has[cand].any() else 0.0
            comp["stmt"] = rank_pct(s)
    return cand, comp, (~solved)


def recommend(u, ctx, variant, w):
    if variant == "B0":
        unsolved = np.ones(len(ctx["d"]), dtype=bool)
        unsolved[u["hist"]] = False
        c = np.flatnonzero(unsolved)
        return c[np.argsort(-ctx["pop"][c], kind="stable")[:K]]
    cand, comp, _ = u["comp"]
    order_keys = {"B1": ["pop"], "B2": ["pop", "fit"], "B3": ["pop", "fit", "concept"],
                  "B4": ["pop", "fit", "concept", "i2v"], "B5": ["pop", "fit", "concept", "i2v", "stmt"],
                  "B6": ["pop", "fit", "concept", "i2v", "stmt"], "B1i": ["pop", "i2v"], "I2V": ["i2v"]}[variant]
    score = np.zeros(len(cand), dtype=np.float32)
    for k in order_keys:
        if k in comp:
            score += w.get(k, 0.0) * comp[k]
    if variant != "B6":
        return cand[np.argsort(-score, kind="stable")[:K]]
    pool = np.argsort(-score, kind="stable")[:MMR_POOL]
    rel = (score[pool] - score[pool].min()) / max(1e-9, np.ptp(score[pool]))
    Vp = ctx["V"][cand[pool]]
    chosen = []
    for _ in range(min(K, len(pool))):
        if chosen:
            sim = (Vp @ Vp[chosen].T).max(1)
        else:
            sim = np.zeros(len(pool))
        mmr = MMR_LAMBDA * rel - (1 - MMR_LAMBDA) * sim
        mmr[chosen] = -np.inf
        chosen.append(int(np.argmax(mmr)))
    return cand[pool[chosen]]


def metrics(recs, gt, d, r, C):
    hits = np.isin(recs, list(gt))
    dcg = (hits / np.log2(np.arange(2, len(recs) + 2))).sum()
    idcg = (1 / np.log2(np.arange(2, min(len(gt), K) + 2))).sum()
    return {"recall": hits.sum() / len(gt), "ndcg": dcg / idcg, "hit": float(hits.any()),
            "abs_gap": float(np.abs(d[recs] - r).mean()), "diversity": float((C[recs].sum(0) > 0).sum())}


# ---------------------------------------------------------------- experiment

def build_users(solves, rating_df, cutoff, n_sample, d, rng):
    before = solves[solves.time < cutoff]
    win = solves[(solves.time >= cutoff) & (solves.time < cutoff + WINDOW)]
    nb = before.groupby("handle").size()
    nw = win.groupby("handle").size()
    eligible = sorted(set(nb[nb >= 30].index) & set(nw[nw >= 5].index))
    pick = rng.choice(len(eligible), size=min(n_sample, len(eligible)), replace=False)
    chosen = [eligible[i] for i in sorted(pick)]
    bh = dict(tuple(before[before.handle.isin(chosen)].groupby("handle")))
    wh = dict(tuple(win[win.handle.isin(chosen)].groupby("handle")))
    rh = dict(tuple(rating_df[rating_df.handle.isin(chosen)].groupby("handle")))
    users = []
    for h in chosen:
        hist_df = bh[h]
        hist = hist_df.item.to_numpy()
        gt = set(wh[h].item.to_numpy()) - set(hist)
        if not gt:
            continue
        users.append({"handle": h, "hist": hist, "gt": gt,
                      "r": user_level(hist_df, rh.get(h, pd.DataFrame(columns=["time", "rating_at_submission"])),
                                      cutoff, d)})
    return users, len(eligible)


def context(solves, cutoff, catalog, C, emb):
    before = solves[solves.time < cutoff]
    n = len(catalog)
    t0 = time.perf_counter()
    V = item2vec(before, n)
    return {"d": catalog.d.to_numpy().astype(np.float32), "pop": popularity(before, n), "C": C, "V": V,
            "emb": emb}, round(time.perf_counter() - t0, 1)


def evaluate(users, ctx, variant, w):
    rows = []
    for u in users:
        recs = recommend(u, ctx, variant, w)
        rows.append(metrics(recs, u["gt"], ctx["d"], u["r"], ctx["C"]))
    return pd.DataFrame(rows)


def tune(users, ctx):
    """Greedy cumulative weights on the validation cutoff: pop fixed at 1, each new component picks the grid
    value that maximises nDCG@10 given the earlier ones (0 allowed, so a stage can be switched off)."""
    w = {"pop": 1.0}
    chosen = {}
    for variant, key in [("B2", "fit"), ("B3", "concept"), ("B4", "i2v"), ("B5", "stmt")]:
        best, best_v = None, -1.0
        for g in GRID:
            trial = dict(w, **{key: g})
            v = evaluate(users, ctx, variant, trial).ndcg.mean()
            if v > best_v:
                best, best_v = g, v
        w[key] = best
        chosen[variant] = {"weight": best, "val_ndcg": round(float(best_v), 4)}
        print(f"  tune {variant} {key}={best} val nDCG={best_v:.4f}", flush=True)
    # B1 + item2vec only (fit/concept/stmt dropped): pop=1 with i2v on the grid, or item2vec alone (pop=0)
    best, best_v = None, -1.0
    for trial in [{"pop": 1.0, "i2v": g} for g in GRID] + [{"pop": 0.0, "i2v": 1.0}]:
        v = evaluate(users, ctx, "B1i", trial).ndcg.mean()
        print(f"    B1i {trial} val nDCG={v:.4f}", flush=True)
        if v > best_v:
            best, best_v = trial, v
    chosen["B1i"] = {"weights": best, "val_ndcg": round(float(best_v), 4)}
    chosen["I2V"] = {"val_ndcg": round(float(evaluate(users, ctx, "I2V", {"i2v": 1.0}).ndcg.mean()), 4)}
    chosen["B1"] = {"val_ndcg": round(float(evaluate(users, ctx, "B1", {"pop": 1.0}).ndcg.mean()), 4)}
    wv = {"B0": {}, "B1": {"pop": 1.0}, "I2V": {"i2v": 1.0}, "B1i": best,
          **{v: w for v in ["B2", "B3", "B4", "B5", "B6"]}}
    return wv, chosen


def holm(p: dict) -> dict:
    out, run = {}, 0.0
    order = sorted(p, key=p.get)
    for i, k in enumerate(order):
        run = max(run, min(1.0, (len(order) - i) * p[k]))
        out[k] = run
    return out


def main():
    t_start = time.perf_counter()
    OUT.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(SEED)
    catalog, idx, C, concepts = load_catalog()
    solves, rating_df, coverage = load_submissions(idx)
    d = catalog.d.to_numpy().astype(np.float32)
    emb, n_emb = load_statement_embeddings(idx, len(catalog))
    print(json.dumps(coverage), "embedded catalog items", n_emb, flush=True)

    val_users, val_elig = build_users(solves, rating_df, T_VAL, N_VAL, d, rng)
    test_users, test_elig = build_users(solves, rating_df, T_TEST, N_TEST, d, rng)
    print(f"users: val {len(val_users)}/{val_elig} eligible, test {len(test_users)}/{test_elig}", flush=True)

    ctx_val, t_i2v_val = context(solves, T_VAL, catalog, C, emb)
    for u in val_users:
        u["comp"] = components(u, ctx_val)
    w, tuned = tune(val_users, ctx_val)
    print("weights fixed before test:", json.dumps(w), flush=True)

    ctx, t_i2v = context(solves, T_TEST, catalog, C, emb)
    for u in test_users:
        u["comp"] = components(u, ctx)
    per = {v: evaluate(test_users, ctx, v, w[v]) for v in VARIANTS}

    n = len(test_users)
    bidx = np.random.default_rng(SEED + 1).integers(0, n, size=(BOOT, n))
    table = {}
    for m in ["recall", "ndcg", "hit"]:
        ref = per["B1"][m].to_numpy()
        pv = {}
        for v in VARIANTS:
            x = per[v][m].to_numpy()
            means = x[bidx].mean(1)
            cell = {"mean": float(x.mean()), "ci95": [float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))]}
            if v != "B1":
                dd = (x - ref)[bidx].mean(1)
                cell["diff_vs_B1"] = float((x - ref).mean())
                cell["diff_ci95"] = [float(np.percentile(dd, 2.5)), float(np.percentile(dd, 97.5))]
                pv[v] = float(min(1.0, 2 * min((dd <= 0).mean(), (dd >= 0).mean())))
            table.setdefault(v, {})[m] = cell
        for v, p in holm(pv).items():
            table[v][m]["p_holm"] = p
    for v in VARIANTS:
        table[v]["abs_gap"] = float(per[v].abs_gap.mean())
        table[v]["diversity"] = float(per[v].diversity.mean())
        np.savez_compressed(OUT / f"per-user-{v}.npz", **{c: per[v][c].to_numpy() for c in per[v].columns})

    res = {"schema": "recsys-funnel.v1", "seed": SEED,
           "cutoffs": {"test": pd.Timestamp(T_TEST, unit="s", tz="UTC").isoformat(),
                       "validation": pd.Timestamp(T_VAL, unit="s", tz="UTC").isoformat(), "window_days": 30},
           "params": {"K": K, "band": list(BAND), "fit": list(FIT), "fallback_n": FALLBACK_N, "i2v_dim": I2V_DIM, "i2v_window": I2V_WIN,
                      "mmr_lambda": MMR_LAMBDA, "mmr_pool": MMR_POOL, "grid": GRID, "bootstrap": BOOT},
           "coverage": coverage, "catalog_cf_rated_eligible": len(catalog), "concepts": len(concepts),
           "statement_embedding_items": n_emb,
           "users": {"val": len(val_users), "val_eligible": val_elig, "test": len(test_users), "test_eligible": test_elig,
                     "test_gt_median": float(np.median([len(u["gt"]) for u in test_users])),
                     "test_level_median": float(np.median([u["r"] for u in test_users])),
                     "val_band_fallback": int(sum(u["fallback"] for u in val_users)),
                     "test_band_fallback": int(sum(u["fallback"] for u in test_users))},
           "weights": w, "tuning": tuned, "results": table,
           "runtime_s": {"item2vec_val": t_i2v_val, "item2vec_test": t_i2v, "total": round(time.perf_counter() - t_start, 1)}}
    (OUT / "results.json").write_text(json.dumps(res, indent=1))
    for v in VARIANTS:
        t = table[v]
        extra = "" if v == "B1" else f"  Δ nDCG {t['ndcg']['diff_vs_B1']:+.4f} p={t['ndcg']['p_holm']:.3f}"
        print(f"{v} R@10 {t['recall']['mean']:.4f} nDCG {t['ndcg']['mean']:.4f} hit {t['hit']['mean']:.3f} "
              f"|d-r| {t['abs_gap']:.0f} div {t['diversity']:.1f}{extra}", flush=True)
    print("total", res["runtime_s"], flush=True)


if __name__ == "__main__":
    main()
