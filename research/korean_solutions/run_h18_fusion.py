"""H18 follow-up: (1) BM25 + dense hybrid, (2) ceiling for a reranking stage (recall of the gold statement in the dense top-k).
Uses cached embeddings from run_h18.py. BM25 (k1 1.2, b 0.75) over lowercased alphanumeric tokens; identifiers split on
camelCase/underscore. Fusion: min-max normalised score mean and RRF (fixed rules). CIs: paired bootstrap over authors.
"""
import json, math, os, re, sys
from collections import Counter
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "encoder_choice"))
from run_encoders_v2 import load_cf, load_atcoder_pairs
PL = os.environ.get("ALDY_PL", "private-learning"); D = f"{PL}/korean-solutions-v1"; C = f"{D}/emb"
Q = [json.loads(l) for l in open(f"{D}/queries.jsonl")]; N = len(Q)
cf, id2row = load_cf(); at = load_atcoder_pairs(); at_idx = {k: i for i, k in enumerate(at.key)}
def tok(t):
    t = re.sub(r"([a-z])([A-Z])", r"\1 \2", t); return [w for w in re.split(r"[^a-z0-9]+", t.lower().replace("_", " ")) if len(w) > 1 and not w.isdigit()]
class BM25:
    def __init__(s, docs, k1=1.2, b=0.75):
        s.tf = [Counter(tok(d)) for d in docs]; s.len = np.array([sum(c.values()) for c in s.tf]); s.avg = s.len.mean(); s.k1, s.b = k1, b
        df = Counter(w for c in s.tf for w in c); s.idf = {w: math.log(1 + (len(docs) - n + 0.5) / (n + 0.5)) for w, n in df.items()}
        s.post = {}
        for i, c in enumerate(s.tf):
            for w, f in c.items(): s.post.setdefault(w, []).append((i, f))
    def scores(s, q):
        out = np.zeros(len(s.tf))
        for w in set(tok(q)):
            for i, f in s.post.get(w, ()): out[i] += s.idf[w] * f * (s.k1 + 1) / (f + s.k1 * (1 - s.b + s.b * s.len[i] / s.avg))
        return out
qa = np.load(f"{C}/q_analysis_{N}.npy"); qc = np.load(f"{C}/q_code_{N}.npy")
authors = np.array([q["author"] for q in Q]); ua = np.unique(authors); rng = np.random.default_rng(12)
BS = [rng.choice(len(ua), len(ua)) for _ in range(2000)]; amap = {a: np.where(authors == a)[0] for a in ua}
def boot(a, b):
    o = [];  # a, b: per-query arrays over the platform subset (positions refer to subset)
    return o
mm = lambda S: (S - S.min(1, keepdims=True)) / (S.max(1, keepdims=True) - S.min(1, keepdims=True) + 1e-9)
def rrf(S, k=60): return 1.0 / (k + np.argsort(np.argsort(-S, 1), 1) + 1)
res = {}
for plat, docs, emb, key in (("codeforces", cf.doc, "cf_stmt", lambda k: id2row.get(re.sub(r"^codeforces:(\d+)([A-Z]\d?)$", r"\1/\2", k))),
                              ("atcoder", at.en, "at_stmt", lambda k: at_idx.get(k))):
    idx = [i for i, q in enumerate(Q) if q["platform"] == plat and key(q["label"]) is not None]; gold = np.array([key(Q[i]["label"]) for i in idx])
    Dm = np.load(f"{C}/{emb}.npy"); bm = BM25(list(docs))
    Sd = qa[idx] @ Dm.T; Sdc = qc[idx] @ Dm.T
    Sb_code = np.array([bm.scores(Q[i]["code"]) for i in idx]); Sb_all = np.array([bm.scores(Q[i]["analysis"] + " " + Q[i]["code"]) for i in idx])
    def rank(S): return (S > S[np.arange(len(gold)), gold][:, None]).sum(1) + 1
    variants = {"dense(analysis)": Sd, "dense(code)": Sdc, "bm25(code)": Sb_code, "bm25(analysis+code)": Sb_all,
                "hybrid mean(dense analysis, bm25 code)": mm(Sd) + mm(Sb_code), "hybrid rrf(dense analysis, bm25 code)": rrf(Sd) + rrf(Sb_code),
                "hybrid mean(dense analysis, dense code, bm25 code)": mm(Sd) + mm(Sdc) + mm(Sb_code)}
    R = {k: rank(v) for k, v in variants.items()}
    sub_auth = authors[idx]; ref = 1 / R["dense(analysis)"]
    out = {}
    for k, r in R.items():
        mrr = 1 / r; diffs = []
        for ix in BS:
            sel = np.concatenate([np.where(sub_auth == ua[j])[0] for j in ix])
            if len(sel): diffs.append(mrr[sel].mean() - ref[sel].mean())
        out[k] = {"n": len(idx), "MRR": float(mrr.mean()), "R@10": float((r <= 10).mean()), "R@20": float((r <= 20).mean()), "R@50": float((r <= 50).mean()),
                  "R@100": float((r <= 100).mean()), "MRR_minus_dense_analysis_ci95": [float(np.percentile(diffs, 2.5)), float(np.percentile(diffs, 97.5))]}
    res[plat] = out
json.dump(res, open(f"{D}/results-h18-fusion.json", "w"), indent=1)
for plat, o in res.items():
    print(plat)
    for k, v in o.items(): print(f"  {k:52s} MRR {v['MRR']:.3f} R@10 {v['R@10']:.2f} R@20 {v['R@20']:.2f} R@50 {v['R@50']:.2f} R@100 {v['R@100']:.2f} Δ {[round(x,3) for x in v['MRR_minus_dense_analysis_ci95']]}")
