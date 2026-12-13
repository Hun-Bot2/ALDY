"""H18 optimisation: tune the cheap concept suggester (no reranker) for the owner's case criteria, without overfitting.

Cases (owner 2026-12-12): gold = official-tag concepts minus GENERIC (tags that rarely show in a solution and say little):
  A single — exactly one core concept: hit if it is in the top 5            (target ≥ 0.85)
  B multi  — two or more core concepts: hit if any core concept is in top 5 (target ≥ 0.85); core coverage@5 reported
  generic-only items are reported apart.
Knobs (all from cached embeddings; nothing is fitted on the posts except the choice among knobs):
  k (neighbours), temperature of the neighbour weights, keyword handling (first / score bonus), probe fusion weight,
  GENERIC demotion (generic concepts pushed below core ones, since they carry little for the learner).
Selection: 5-fold cross-validation grouped by author. The config is chosen on 4 folds by the mean of A-hit and B-hit
(tie: core P@1), scored on the 5th; the reported number is the pooled out-of-fold result, compared with the
current hybrid by a paired bootstrap over authors. Output: $D/results-h18-opt.json
"""
import json, os, re, sqlite3, sys, itertools, collections
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "encoder_choice"))
from run_encoders_v2 import load_cf
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")); PL = os.environ.get("ALDY_PL", f"{ROOT}/private-learning"); D = f"{PL}/korean-solutions-v1"
src = open(os.path.join(os.path.dirname(__file__), "run_h18.py")).read(); KW = eval(re.search(r"KEYWORDS = (\{.*?\n\})", src, re.S).group(1))
GENERIC = {"implementation", "search-enumeration", "constructive", "sorting", "string-processing", "arrays-hashing"}
Q = [json.loads(l) for l in open(f"{D}/queries.jsonl")]; cf, id2row = load_cf()
con = sqlite3.connect(f"{PL}/mastery/catalog-v4/catalog-v4.sqlite3"); cfmap, bojmap = {}, {}
for t, c in con.execute("select native_tag, concept_id from concept_map where platform='codeforces' and evidence_status in ('approved','ai_reviewed')"): cfmap.setdefault(t, set()).add(c)
for m in json.load(open(f"{ROOT}/hosted/mastery/solvedac-tag-map.v2.json"))["mappings"]: bojmap.setdefault(m["native_tag"], set()).add(m["concept_id"])
bt = json.load(open(f"{D}/boj-tags.json")); conc = [sorted({c for t in ts for c in cfmap.get(t, ())}) for ts in cf.tags]
qa = np.load(f"{D}/emb/q_analysis{os.environ.get('QLEN', '')}_{len(Q)}.npy"); Dn = np.load(f"{D}/emb/cf_stmt.npy")
items = []
for i, q in enumerate(Q):
    if q["platform"] == "codeforces":
        r = id2row.get(re.sub(r"^codeforces:(\d+)([A-Z]\d?)$", r"\1/\2", q["label"])); g = set(conc[r]) if r is not None else set(); ex = r
    elif q["platform"] == "baekjoon":
        g = {c for t in bt.get(q["label"].split(":")[1], {}).get("tags", []) for c in bojmap.get(t, ())}; ex = None
    else: continue
    if g: items.append(dict(i=i, gold=g, core=g - GENERIC, excl=ex, author=q["author"], plat=q["platform"]))
CON = sorted(KW); cix = {c: k for k, c in enumerate(CON)}
# keyword counts (n_items × concepts)
KC = np.zeros((len(items), len(CON)))
for n, it in enumerate(items):
    t = Q[it["i"]]["analysis"].lower()
    for c, ks in KW.items(): KC[n, cix[c]] = sum(t.count(k.lower()) for k in ks)
# neighbour similarities (top 80 kept)
S = np.stack([qa[it["i"]] @ Dn.T for it in items])
for n, it in enumerate(items):
    if it["excl"] is not None: S[n, it["excl"]] = -9
TOP = np.argsort(-S, 1)[:, :80]
CM = np.zeros((len(cf), len(CON)))
for r, cs in enumerate(conc):
    for c in cs:
        if c in cix: CM[r, cix[c]] = 1
# probe (trained on the CF corpus minus eval problems)
from sklearn.linear_model import LogisticRegression
held = {it["excl"] for it in items if it["excl"] is not None}; tr = np.array([r for r in range(len(cf)) if r not in held])
PR = np.zeros((len(items), len(CON))); Xq = np.stack([qa[it["i"]] for it in items])
for c in CON:
    y = CM[tr, cix[c]]
    if y.sum() >= 20: PR[:, cix[c]] = LogisticRegression(C=1.0, max_iter=2000, class_weight="balanced").fit(Dn[tr], y).predict_proba(Xq)[:, 1]
print(f"items {len(items)}; A {sum(len(x['core'])==1 for x in items)}, B {sum(len(x['core'])>=2 for x in items)}, generic-only {sum(not x['core'] for x in items)}", flush=True)
def knn_scores(k, temp):
    out = np.zeros((len(items), len(CON)))
    for n in range(len(items)):
        idx = TOP[n, :k]; s = S[n, idx]; w = np.exp((s - s.max()) / temp) if temp else s
        out[n] = (w[:, None] * CM[idx]).sum(0) / w.sum()
    return out
def rank(cfg):
    k, temp, kwmode, wprobe, demote = cfg
    sc = knn_scores(k, temp) + wprobe * PR
    if kwmode == "first": sc = sc + 10.0 * (KC > 0) + 0.01 * KC
    elif kwmode == "bonus": sc = sc + 0.5 * (KC > 0)
    if demote: sc = sc - 20.0 * np.array([c in GENERIC for c in CON])[None, :] * (KC == 0)
    return np.argsort(-sc, 1)
def per_item(R):
    a, b, p1, cov = np.full(len(items), np.nan), np.full(len(items), np.nan), np.full(len(items), np.nan), np.full(len(items), np.nan)
    for n, it in enumerate(items):
        top5 = {CON[j] for j in R[n, :5]}; core = it["core"]
        if not core: continue
        p1[n] = CON[R[n, 0]] in core; cov[n] = len(core & top5) / len(core)
        if len(core) == 1: a[n] = bool(core & top5)
        else: b[n] = bool(core & top5)
    return dict(A=a, B=b, P1=p1, cov=cov)
def summary(m, sel=None):
    sel = np.ones(len(items), bool) if sel is None else sel
    return {k: float(np.nanmean(v[sel])) for k, v in m.items()}
base_cfg = (20, 0, "first", 0.0, False)   # current hybrid: raw-similarity vote over 20, keywords first
GRID = list(itertools.product([5, 10, 20, 40, 80], [0, 0.01, 0.02, 0.05], ["first", "bonus", "none"], [0.0, 0.5, 1.0, 2.0], [False, True]))
ranks = {cfg: rank(cfg) for cfg in GRID}; mets = {cfg: per_item(R) for cfg, R in ranks.items()}
authors = np.array([it["author"] for it in items]); ua = np.unique(authors); rng = np.random.default_rng(5); perm = rng.permutation(len(ua))
fold_of = {ua[p]: f % 5 for f, p in enumerate(perm)}; fold = np.array([fold_of[a] for a in authors])
def obj(m, sel): s = summary(m, sel); return (s["A"] + s["B"]) / 2 + 1e-3 * s["P1"]
oof = {k: np.full(len(items), np.nan) for k in ("A", "B", "P1", "cov")}; chosen = []
for f in range(5):
    trs = fold != f; best = max(GRID, key=lambda c: obj(mets[c], trs)); chosen.append(best)
    for k in oof: oof[k][fold == f] = mets[best][k][fold == f]
bm = mets[base_cfg]
amap = {a: np.where(authors == a)[0] for a in ua}; BS = [np.concatenate([amap[ua[j]] for j in rng.choice(len(ua), len(ua))]) for _ in range(2000)]
def ci(x, y):
    d = [np.nanmean(x[s]) - np.nanmean(y[s]) for s in BS]; d = [v for v in d if not np.isnan(v)]; return [float(np.percentile(d, 2.5)), float(np.percentile(d, 97.5))]
res = {"n": len(items), "baseline": summary(bm), "cv_tuned": {k: float(np.nanmean(v)) for k, v in oof.items()},
       "cv_minus_baseline_ci95": {k: ci(oof[k], bm[k]) for k in oof}, "chosen_per_fold": [list(c) for c in chosen],
       "full_data_best": list(max(GRID, key=lambda c: obj(mets[c], None))),
       "platform": {p: {"baseline": summary(bm, np.array([it["plat"] == p for it in items])),
                        "cv_tuned": {k: float(np.nanmean(v[np.array([it['plat'] == p for it in items])])) for k, v in oof.items()}} for p in ("codeforces", "baekjoon")}}
# single knobs from the baseline, for reading (full data, optimistic)
res["one_knob"] = {str(c): summary(mets[c]) for c in GRID if sum(a != b for a, b in zip(c, base_cfg)) == 1}
json.dump(res, open(f"{D}/results-h18-opt.json", "w"), indent=1)
print(json.dumps({k: res[k] for k in ("baseline", "cv_tuned", "cv_minus_baseline_ci95", "chosen_per_fold", "full_data_best", "platform")}, indent=1))
