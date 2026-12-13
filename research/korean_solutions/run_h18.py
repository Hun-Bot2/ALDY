"""H18: which real ALDY input combination works best? (Korean solution analysis, code, both; statement ± tags)

Queries: public Korean solution posts (prepare.py), leakage removed. Labels are not derived from the post text:
  T-A identity  — the problem the post links → rank of its statement among all Codeforces (or AtCoder) statements.
  T-B concepts  — ALDY concepts from the problem's OFFICIAL tags (Codeforces tags via catalog concept_map,
                  solved.ac tags via solvedac-tag-map.v2) → ranked concept list from the query.
Methods for T-B:
  prior    — concept frequency in the Codeforces corpus (floor)
  keyword  — authored Korean/English algorithm keyword dictionary over the analysis (transparent baseline)
  knn      — Qwen3 query → 20 nearest Codeforces statements (gold problem excluded) → weighted vote of their concepts
  hybrid   — keyword hits first, then knn
Statistics: paired bootstrap over authors (posts by one author are not independent), 2,000 resamples.
Model: Qwen3-Embedding-0.6B fp32 (ALDY's candidate encoder). Device: ALDY_DEVICE (default mps).
"""
import json, os, re, sqlite3, sys, time
import numpy as np, pandas as pd
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "encoder_choice"))
from run_encoders_v2 import load_cf, load_atcoder_pairs
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")); PL = os.environ.get("ALDY_PL", f"{ROOT}/private-learning")
D = f"{PL}/korean-solutions-v1"; DEVICE = os.environ.get("ALDY_DEVICE", "mps"); CACHE = f"{D}/emb"; os.makedirs(CACHE, exist_ok=True)
Q_TASK = "Instruct: Given a Korean explanation and/or source code of a competitive programming solution, retrieve the problem statement it solves\nQuery:"
KEYWORDS = {  # authored dictionary (Korean and English spellings used in solution posts)
 "dynamic-programming": ["dp", "다이나믹", "동적 계획", "동적계획", "메모이제이션", "memoization", "점화식", "knapsack", "배낭"],
 "binary-search": ["이분 탐색", "이분탐색", "이진 탐색", "이진탐색", "binary search", "lower_bound", "upper_bound", "매개 변수 탐색", "parametric"],
 "graph-traversal": ["bfs", "dfs", "너비 우선", "깊이 우선", "그래프 탐색", "flood fill", "플러드"],
 "shortest-paths": ["다익스트라", "dijkstra", "벨만", "bellman", "플로이드", "floyd", "최단 경로", "최단경로", "0-1 bfs"],
 "greedy": ["그리디", "greedy", "탐욕"],
 "sorting": ["정렬", "sort"],
 "prefix-sums": ["누적 합", "누적합", "prefix sum", "구간 합", "구간합", "imos", "차분"],
 "two-pointers": ["투 포인터", "투포인터", "two pointer", "두 포인터"],
 "sliding-window": ["슬라이딩 윈도우", "sliding window"],
 "union-find": ["유니온 파인드", "유니온파인드", "union find", "union-find", "dsu", "분리 집합", "disjoint set"],
 "trees": ["트리", "tree", "lca", "최소 공통 조상", "서브트리", "subtree", "트리 dp"],
 "range-structures": ["세그먼트 트리", "세그트리", "segment tree", "펜윅", "fenwick", "bit ", "lazy"],
 "number-theory": ["소수", "에라토스테네스", "gcd", "최대공약수", "최소공배수", "lcm", "모듈러", "modular", "약수", "소인수", "정수론"],
 "combinatorics-probability": ["조합", "combination", "nCr", "이항", "확률", "기댓값", "경우의 수", "팩토리얼"],
 "bitmasks": ["비트마스크", "비트 마스크", "bitmask", "xor", "비트 연산"],
 "stacks-queues": ["스택", "stack", "큐", "queue", "deque", "덱", "모노톤", "monotonic"],
 "heaps": ["우선순위 큐", "우선순위큐", "priority_queue", "priority queue", "heap", "힙", "heapq"],
 "string-algorithms": ["kmp", "z 알고리즘", "해싱", "hashing", "suffix", "접미사", "매내처", "manacher", "아호", "aho"],
 "string-processing": ["문자열", "string", "팰린드롬", "palindrome"],
 "implementation": ["구현", "시뮬레이션", "simulation", "implementation"],
 "search-enumeration": ["브루트포스", "브루트 포스", "brute force", "완전 탐색", "완전탐색", "백트래킹", "backtracking", "전수"],
 "geometry": ["기하", "ccw", "볼록 껍질", "convex hull", "벡터", "외적"],
 "spanning-trees": ["최소 스패닝", "mst", "크루스칼", "kruskal", "프림", "prim"],
 "graph-ordering": ["위상 정렬", "위상정렬", "topological", "scc", "강한 연결", "2-sat", "2sat"],
 "constructive": ["구성적", "constructive", "construct"],
 "game-theory": ["게임 이론", "스프라그", "sprague", "님 게임", "nim"],
 "divide-and-conquer": ["분할 정복", "분할정복", "divide and conquer"],
 "arrays-hashing": ["해시맵", "hash map", "unordered_map", "딕셔너리", "dictionary", "set", "map<"],
 "flows-matching": ["최대 유량", "network flow", "이분 매칭", "bipartite matching", "maxflow", "max flow"],
 "tries": ["트라이", "trie"],
 "ternary-search": ["삼분 탐색", "ternary search"],
 "interactive": ["인터랙티브", "interactive"],
 "polynomials-fft": ["fft", "ntt", "고속 푸리에"],
 "linear-algebra": ["행렬 거듭제곱", "matrix exponentiation", "가우스 소거", "gaussian"],
 "ordered-structures": ["multiset", "ordered_set", "treeset", "std::set", "map 자료구조"],
 "data-structure-design": ["자료구조 설계"],
 "linked-lists": ["연결 리스트", "linked list"],
}
def keyword_rank(text):
    t = text.lower(); sc = {c: sum(t.count(k.lower()) for k in ks) for c, ks in KEYWORDS.items()}
    return [c for c, s in sorted(sc.items(), key=lambda x: -x[1]) if s > 0]
t0 = time.time()
Q = [json.loads(l) for l in open(f"{D}/queries.jsonl")] if os.path.exists(f"{D}/queries.jsonl") else []
con = sqlite3.connect(f"{PL}/mastery/catalog-v4/catalog-v4.sqlite3")
cfmap = {}
for tag, cid in con.execute("select native_tag, concept_id from concept_map where platform='codeforces' and evidence_status in ('approved','ai_reviewed')"): cfmap.setdefault(tag, set()).add(cid)
bojmap = {}
for m in json.load(open(f"{ROOT}/hosted/mastery/solvedac-tag-map.v2.json"))["mappings"]: bojmap.setdefault(m["native_tag"], set()).add(m["concept_id"])
bojtags = json.load(open(f"{D}/boj-tags.json")) if os.path.exists(f"{D}/boj-tags.json") else {}
cf, id2row = load_cf(); cf["concepts"] = cf.tags.apply(lambda ts: sorted({c for t in ts for c in cfmap.get(t, ())}))
at = load_atcoder_pairs(); at_idx = {k: i for i, k in enumerate(at.key)}
def gold_concepts(q):
    if q["platform"] == "codeforces":
        r = id2row.get(q["label"].split(":")[1][:-1] if False else re.sub(r"^codeforces:(\d+)([A-Z]\d?)$", r"\1/\2", q["label"]))
        return (r, cf.concepts[r]) if r is not None else (None, [])
    if q["platform"] == "baekjoon":
        tags = bojtags.get(q["label"].split(":")[1], {}).get("tags", []); return None, sorted({c for t in tags for c in bojmap.get(t, ())})
    return None, []
for q in Q: q["cf_row"], q["gold"] = gold_concepts(q); q["at_row"] = at_idx.get(q["label"]) if q["platform"] == "atcoder" else None
print(f"queries {len(Q)}; CF corpus {len(cf)}; AtCoder corpus {len(at)}; with gold concepts {sum(bool(q['gold']) for q in Q)}", flush=True)
from sentence_transformers import SentenceTransformer
import torch
m = SentenceTransformer(f"{PL}/models/qwen3-emb-06b-97b0c614", device=DEVICE, model_kwargs={"torch_dtype": torch.float32})
def enc(name, texts, prompt, max_len):
    p = f"{CACHE}/{name}.npy"
    if os.path.exists(p): return np.load(p)
    m.max_seq_length = max_len; t = time.time()
    e = m.encode(list(texts), prompt=prompt, batch_size=8, normalize_embeddings=True, convert_to_numpy=True, show_progress_bar=False).astype(np.float32)
    np.save(p, e); print(f"  {name}: {len(texts)} in {time.time()-t:.0f}s", flush=True); return e
docs = {"cf_stmt": enc("cf_stmt", cf.doc, None, 1024), "cf_stmt_tags": enc("cf_stmt_tags", [d + "\nTags: " + ", ".join(t) for d, t in zip(cf.doc, cf.tags)], None, 1024),
        "at_stmt": enc("at_stmt", at.en, None, 1024)}
if os.environ.get("CORPUS_ONLY"): sys.exit(0)
qv = {"code": [q["code"] for q in Q], "analysis": [q["analysis"] for q in Q], "analysis+code": [q["analysis"] + "\n\n" + q["code"] for q in Q]}
qe = {k: enc(f"q_{k}_{len(Q)}", v, Q_TASK, 2048) for k, v in qv.items()}
res = {"n_queries": len(Q), "n_authors": len({q["author"] for q in Q}), "platforms": pd.Series([q["platform"] for q in Q]).value_counts().to_dict(), "T_A": {}, "T_B": {}}
authors = np.array([q["author"] for q in Q]); ua = np.unique(authors); rng = np.random.default_rng(12)
BS = [rng.choice(len(ua), len(ua)) for _ in range(2000)]; amap = {a: np.where(authors == a)[0] for a in ua}
def boot(vec_a, mask, vec_b=None):
    out = []
    for ix in BS:
        idx = np.concatenate([amap[ua[i]] for i in ix]); idx = idx[mask[idx]]
        if not len(idx): continue
        out.append(vec_a[idx].mean() - (vec_b[idx].mean() if vec_b is not None else 0))
    return [float(np.percentile(out, 2.5)), float(np.percentile(out, 97.5))]
# T-A
for plat, dkeys, rowkey in (("codeforces", ("cf_stmt", "cf_stmt_tags"), "cf_row"), ("atcoder", ("at_stmt",), "at_row")):
    mask = np.array([q["platform"] == plat and q[rowkey] is not None for q in Q])
    if mask.sum() < 10: continue
    per = {}
    for dk in dkeys:
        for qk in qv:
            S = qe[qk][mask] @ docs[dk].T; gold = np.array([q[rowkey] for q in Q if q["platform"] == plat and q[rowkey] is not None])
            rank = (S > S[np.arange(len(gold)), gold][:, None]).sum(1) + 1
            full = np.zeros(len(Q)); full[mask] = 1 / rank; r10 = np.zeros(len(Q)); r10[mask] = rank <= 10; r1 = np.zeros(len(Q)); r1[mask] = rank == 1
            per[(dk, qk)] = full
            res["T_A"][f"{plat}|{dk}|{qk}"] = {"n": int(mask.sum()), "R@1": float(r1[mask].mean()), "R@10": float(r10[mask].mean()), "MRR": float(full[mask].mean()), "MRR_ci95": boot(full, mask)}
    ref = per[(dkeys[0], "code")]
    for (dk, qk), v in per.items():
        if (dk, qk) != (dkeys[0], "code"): res["T_A"][f"{plat}|{dk}|{qk}"]["MRR_minus_code_stmt_ci95"] = boot(v, mask, ref)
# T-B
prior = pd.Series([c for cs in cf.concepts for c in cs]).value_counts().index.tolist()
mask = np.array([bool(q["gold"]) for q in Q]); Dn = docs["cf_stmt"]; conc = list(cf.concepts)
def knn_rank(e, excl):
    s = e @ Dn.T
    if excl is not None: s[excl] = -9
    top = np.argsort(-s)[:20]; sc = {}
    for j in top:
        for c in conc[j]: sc[c] = sc.get(c, 0) + float(s[j])
    return [c for c, _ in sorted(sc.items(), key=lambda x: -x[1])]
def metrics(ranks):
    p1 = np.zeros(len(Q)); r3 = np.zeros(len(Q))
    for i, (q, r) in enumerate(zip(Q, ranks)):
        if not q["gold"]: continue
        g = set(q["gold"]); p1[i] = bool(r) and r[0] in g; r3[i] = len(g & set(r[:3])) / len(g)
    return p1, r3
methods = {"prior": [prior for _ in Q], "keyword(analysis)": [keyword_rank(q["analysis"]) for q in Q],
           "keyword(analysis+code)": [keyword_rank(q["analysis"] + " " + q["code"]) for q in Q]}
for qk in qv: methods[f"knn({qk})"] = [knn_rank(qe[qk][i], q["cf_row"]) for i, q in enumerate(Q)]
for qk in qv:
    kw = methods["keyword(analysis)"]; kn = methods[f"knn({qk})"]
    methods[f"hybrid(keyword+knn {qk})"] = [k + [c for c in n if c not in k] for k, n in zip(kw, kn)]
scores = {k: metrics(v) for k, v in methods.items()}
for k, (p1, r3) in scores.items():
    row = {"n": int(mask.sum()), "P@1": float(p1[mask].mean()), "R@3": float(r3[mask].mean()), "R@3_ci95": boot(r3, mask)}
    if k != "keyword(analysis)": row["R@3_minus_keyword_ci95"] = boot(r3, mask, scores["keyword(analysis)"][1])
    for plat in ("codeforces", "baekjoon"):
        pm = mask & np.array([q["platform"] == plat for q in Q])
        if pm.sum(): row[f"R@3_{plat}"] = float(r3[pm].mean()); row[f"n_{plat}"] = int(pm.sum())
    res["T_B"][k] = row
# ---- Late fusion: analysis and code embedded separately, scores combined (fixed rules; the w sweep is reported as optimistic)
def rrf(S, k=60):
    r = np.argsort(np.argsort(-S, 1), 1) + 1; return 1.0 / (k + r)
res["late_fusion"] = {"T_A": {}, "T_B": {}}
fusions = {"mean_w0.5": lambda a, c: 0.5 * a + 0.5 * c, "rrf": lambda a, c: rrf(a) + rrf(c)}
for w in (0.6, 0.7, 0.8, 0.9): fusions[f"sweep_w{w}"] = (lambda w: lambda a, c: w * a + (1 - w) * c)(w)
for plat, dk, rowkey in (("codeforces", "cf_stmt", "cf_row"), ("atcoder", "at_stmt", "at_row")):
    mask = np.array([q["platform"] == plat and q[rowkey] is not None for q in Q]); gold = np.array([q[rowkey] for q in Q if q["platform"] == plat and q[rowkey] is not None])
    Sa = qe["analysis"][mask] @ docs[dk].T; Sc = qe["code"][mask] @ docs[dk].T
    base = np.zeros(len(Q)); ra = (Sa > Sa[np.arange(len(gold)), gold][:, None]).sum(1) + 1; base[mask] = 1 / ra
    for name, fn in fusions.items():
        S = fn(Sa, Sc); rank = (S > S[np.arange(len(gold)), gold][:, None]).sum(1) + 1
        v = np.zeros(len(Q)); v[mask] = 1 / rank
        res["late_fusion"]["T_A"][f"{plat}|{name}"] = {"MRR": float(v[mask].mean()), "R@10": float((rank <= 10).mean()), "MRR_minus_analysis_ci95": boot(v, mask, base)}
Sa_all = qe["analysis"] @ Dn.T; Sc_all = qe["code"] @ Dn.T; mask = np.array([bool(q["gold"]) for q in Q])
for name in ("mean_w0.5", "rrf"):
    S = fusions[name](Sa_all, Sc_all); ranks = []
    for i, q in enumerate(Q):
        s_ = S[i].copy()
        if q["cf_row"] is not None: s_[q["cf_row"]] = -9
        top = np.argsort(-s_)[:20]; sc = {}
        for j in top:
            for c in conc[j]: sc[c] = sc.get(c, 0) + float(s_[j])
        kn = [c for c, _ in sorted(sc.items(), key=lambda x: -x[1])]; kw = methods["keyword(analysis)"][i]
        ranks.append(kw + [c for c in kn if c not in kw])
    p1, r3 = metrics(ranks)
    res["late_fusion"]["T_B"][f"hybrid(keyword+knn late-{name})"] = {"P@1": float(p1[mask].mean()), "R@3": float(r3[mask].mean()),
        "R@3_minus_hybrid_early_ci95": boot(r3, mask, scores["hybrid(keyword+knn analysis+code)"][1])}
json.dump(res, open(f"{D}/results-h18.json", "w"), indent=1, ensure_ascii=False)
print(json.dumps(res, indent=1, ensure_ascii=False)); print(f"done {time.time()-t0:.0f}s")
