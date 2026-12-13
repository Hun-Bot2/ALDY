"""H18 suggester ablations on top of opt_concepts.py: code input for memos without concept words, and final candidates.
Exploratory (chosen after opt_concepts.py; the code-keyword fallback was examined on the no-keyword subset first).
Run: QLEN= python research/korean_solutions/ablate_concepts.py  (needs the cached embeddings in $D/emb)
"""
import runpy, numpy as np, os
g = runpy.run_path(os.path.join(os.path.dirname(__file__), "opt_concepts.py"), run_name="opt")
items, CON, KC, per_item, summary, Dn, CM, Q = g["items"], g["CON"], g["KC"], g["per_item"], g["summary"], g["Dn"], g["CM"], g["Q"]
GEN = np.array([c in g["GENERIC"] for c in CON])[None, :]; nokw = ~(KC > 0).any(1)
D = g["D"] + "/emb/"
def knn(qe, k=40):
    out = np.zeros((len(items), len(CON)))
    for n, it in enumerate(items):
        s = qe[it["i"]] @ Dn.T
        if it["excl"] is not None: s[it["excl"]] = -9
        idx = np.argsort(-s)[:k]; out[n] = (s[idx, None] * CM[idx]).sum(0) / s[idx].sum()
    return out
qa, qc, qac = (np.load(D + f) for f in ("q_analysis_266.npy", "q_code_266.npy", "q_analysis+code_266.npy"))
has_code = np.array([len(Q[it["i"]]["code"]) >= 80 for it in items])
print("no-keyword items", nokw.sum(), "with code", (nokw & has_code).sum(), "| A-case", sum(len(items[n]["core"]) == 1 for n in np.where(nokw)[0]))
for name, sc in {"analysis": knn(qa), "code": knn(qc), "analysis+code (early)": knn(qac), "late 0.8a+0.2c": 0.8 * knn(qa) + 0.2 * knn(qc), "late 0.5/0.5": 0.5 * knn(qa) + 0.5 * knn(qc)}.items():
    R = np.argsort(-(sc - 20 * GEN), 1); m = per_item(R)
    for lab, sel in (("no-kw", nokw), ("no-kw+code", nokw & has_code)):
        s = summary(m, sel); print(f"  {name:24s} {lab:11s} A {s['A']:.3f} B {s['B']:.3f} P1 {s['P1']:.3f} cov {s['cov']:.3f}")
KW = g["KW"]; cix = {c: k for k, c in enumerate(CON)}
KCc = np.zeros_like(KC)
for n, it in enumerate(items):
    t = Q[it["i"]]["code"].lower()
    for c, ks in KW.items(): KCc[n, cix[c]] = sum(t.count(k.lower()) for k in ks)
print("no-kw memos with a code keyword hit:", ((KCc > 0).any(1) & nokw).sum(), "/", nokw.sum())
base = knn(qa)
for name, sc in {"knn(analysis)": base - 20*GEN, "knn + code-kw bonus 0.5": base + 0.5*(KCc>0) - 20*GEN*(KCc==0), "knn + code-kw bonus 0.2": base + 0.2*(KCc>0) - 20*GEN*(KCc==0)}.items():
    m = per_item(np.argsort(-sc, 1))
    for lab, sel in (("no-kw", nokw), ("all", np.ones(len(items), bool))):
        s = summary(m, sel); print(f"  {name:26s} {lab:6s} A {s['A']:.3f} B {s['B']:.3f} P1 {s['P1']:.3f} cov {s['cov']:.3f}")
print("=== final candidates (all items), CI vs current hybrid B0 and vs tuned T1")
ci = g["ci"]; memo = KC > 0; code = KCc > 0; G = np.array([c in g["GENERIC"] for c in CON])[None, :]
B0 = g["rank"]((20, 0, "first", 0.0, False))
cand = {
 "T1 tuned (memo-kw bonus, demote)": base + 0.5*memo - 20*G*(~memo),
 "F1 + code-kw fallback": base + 0.5*memo + 0.5*(code & ~memo.any(1)[:, None]) - 20*G*(~(memo | (code & ~memo.any(1)[:, None]))),
 "F2 + code-kw always (0.25)": base + 0.5*memo + 0.25*code - 20*G*(~(memo | code)),
}
mb = per_item(B0); mt = per_item(np.argsort(-cand["T1 tuned (memo-kw bonus, demote)"], 1))
for k, sc in cand.items():
    m = per_item(np.argsort(-sc, 1)); s = summary(m)
    print(f"{k:34s} A {s['A']:.3f} B {s['B']:.3f} P1 {s['P1']:.3f} cov {s['cov']:.3f} | vsB0 A {np.round(ci(m['A'], mb['A']),3)} P1 {np.round(ci(m['P1'], mb['P1']),3)} | vsT1 A {np.round(ci(m['A'], mt['A']),3)} P1 {np.round(ci(m['P1'], mt['P1']),3)}")
    for p in ("codeforces", "baekjoon"):
        sel = np.array([it["plat"] == p for it in items]); s = summary(m, sel); print(f"     {p:10s} A {s['A']:.3f} B {s['B']:.3f} P1 {s['P1']:.3f}")
