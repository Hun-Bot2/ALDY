"""H18 follow-up: concept suggestion after a solve — can a closed-set scorer beat the keyword+kNN hybrid?

Product use: when a solve is recorded, ALDY suggests 5 concepts; the user confirms. Requirements (owner 2026-12-12):
high accuracy on those 5, 0.1–3 s per solve on a laptop CPU, and an explanation of each suggestion.
Gold: ALDY concepts from the problem's official tags (same as run_h18.py T-B; AtCoder has none, so excluded).

Methods (fixed before running):
  B0 hybrid      keyword hits first, then kNN(20 CF statements) concept vote            (current reference)
  M1 probe       one-vs-rest logistic regression on CF statement embeddings → query embedding
  M2 zeroshot    Qwen3 embedding of the post vs embedding of a one-line concept description (ko+en)
  M3 rerank-all  Qwen3-Reranker-0.6B yes/no probability for (post, concept description), all concepts
  M4 rerank-top  M3 only on the hybrid top 10 (cheaper), keyword hits kept first
  M5 kw+rerank   keyword hits first (ordered by M3), then the rest by M3
Metrics: P@1, Hit@5 (≥1 gold in top 5), R@5, R@3. Paired bootstrap over authors vs B0 (2,000 resamples).
Latency: CPU, 4 threads, fp32, per solve, query embedding included (median, p90 over 20 posts).
Explanation: the post sentence with the highest reranker probability for each suggested concept (extractive, the
user's own words; no generated text). 30 samples are written for owner review.
Decision rule: adopt a method only if it beats B0 significantly on P@1 or Hit@5 without being worse on the other,
and its CPU p90 ≤ 3 s. Otherwise keep B0.
"""
import json, os, re, sqlite3, sys, time, gc
import numpy as np
sys.path.insert(0, os.path.dirname(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "encoder_choice"))
from run_encoders_v2 import load_cf
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")); PL = os.environ.get("ALDY_PL", f"{ROOT}/private-learning")
D = f"{PL}/korean-solutions-v1"; DEVICE = os.environ.get("ALDY_DEVICE", "mps")
src = open(os.path.join(os.path.dirname(__file__), "run_h18.py")).read()
KEYWORDS = eval(re.search(r"KEYWORDS = (\{.*?\n\})", src, re.S).group(1))
DESC = {  # authored one-line descriptions (Korean + English), used by M2/M3
 "dynamic-programming": "동적 계획법: 부분 문제의 답을 저장해 점화식으로 큰 문제를 푼다. Dynamic programming over states with a recurrence.",
 "binary-search": "이분 탐색: 정렬된 범위나 단조로운 조건에서 구간을 반씩 줄이며 답을 찾는다. Binary search on a sorted range or a monotone answer.",
 "graph-traversal": "그래프 탐색: BFS나 DFS로 정점과 간선을 방문한다. Graph traversal with BFS or DFS, connected components, flood fill.",
 "shortest-paths": "최단 경로: 다익스트라, 벨만-포드, 플로이드로 가중 그래프의 최단 거리를 구한다. Shortest paths in weighted graphs.",
 "greedy": "그리디: 매 단계 가장 좋아 보이는 선택을 하고 그 선택이 최적임을 보인다. Greedy choice with an exchange argument.",
 "sorting": "정렬: 원소를 정렬해 순서를 이용하거나 비교 기준을 정의한다. Sorting and custom comparators.",
 "prefix-sums": "누적 합: 앞에서부터의 합이나 차분 배열로 구간 합을 빠르게 구한다. Prefix sums and difference arrays.",
 "two-pointers": "투 포인터: 두 인덱스를 한 방향으로 움직이며 조건을 만족하는 구간을 찾는다. Two pointers moving monotonically.",
 "sliding-window": "슬라이딩 윈도우: 고정되거나 가변인 창을 밀면서 구간 값을 갱신한다. Sliding window over an array.",
 "union-find": "유니온 파인드: 서로소 집합을 합치고 같은 집합인지 확인한다. Disjoint set union.",
 "trees": "트리: 루트 트리, 서브트리, LCA, 트리 DP를 다룬다. Tree algorithms: subtrees, LCA, tree DP.",
 "range-structures": "구간 자료구조: 세그먼트 트리나 펜윅 트리로 구간 질의와 갱신을 처리한다. Segment tree or Fenwick tree range queries.",
 "number-theory": "정수론: 소수, 약수, 최대공약수, 모듈러 연산을 이용한다. Number theory: primes, divisors, gcd, modular arithmetic.",
 "combinatorics-probability": "조합론과 확률: 경우의 수, 이항 계수, 기댓값을 계산한다. Counting, binomial coefficients, probability, expectation.",
 "bitmasks": "비트마스크: 집합을 비트로 표현하거나 XOR 같은 비트 연산을 쓴다. Bitmasks and bitwise operations.",
 "stacks-queues": "스택과 큐: 스택, 큐, 덱, 단조 스택으로 순서를 관리한다. Stacks, queues, deques, monotonic stack.",
 "heaps": "힙과 우선순위 큐: 가장 작거나 큰 원소를 반복해서 꺼낸다. Priority queue / heap.",
 "string-algorithms": "문자열 알고리즘: KMP, Z, 해싱, 접미사 배열로 패턴을 찾는다. String matching: KMP, Z-function, hashing, suffix arrays.",
 "string-processing": "문자열 처리: 문자열을 순회하고 비교하고 변형한다. String manipulation and parsing.",
 "implementation": "구현: 문제의 절차를 그대로 시뮬레이션한다. Direct implementation or simulation of the described process.",
 "search-enumeration": "완전 탐색: 가능한 경우를 모두 시도하거나 백트래킹한다. Brute force enumeration and backtracking.",
 "geometry": "기하: 점, 선분, 벡터, 외적, 볼록 껍질을 다룬다. Computational geometry: vectors, cross product, convex hull.",
 "spanning-trees": "최소 스패닝 트리: 크루스칼이나 프림으로 모든 정점을 최소 비용으로 잇는다. Minimum spanning tree.",
 "graph-ordering": "그래프 순서: 위상 정렬, 강한 연결 요소, 2-SAT. Topological sort, strongly connected components, 2-SAT.",
 "constructive": "구성적 알고리즘: 조건을 만족하는 답을 직접 만들어 낸다. Constructive: build an object that satisfies the conditions.",
 "game-theory": "게임 이론: 두 사람의 최적 전략, 승패 상태, 님과 그런디 수. Game theory: winning states, Nim, Grundy numbers.",
 "divide-and-conquer": "분할 정복: 문제를 나누어 풀고 합친다. Divide and conquer.",
 "arrays-hashing": "해시: 해시맵이나 집합으로 값을 세거나 찾는다. Hash maps and sets for counting and lookup.",
 "flows-matching": "유량과 매칭: 최대 유량, 이분 매칭. Network flow and bipartite matching.",
 "tries": "트라이: 문자열 접두사를 트리로 저장한다. Trie of prefixes.",
 "ternary-search": "삼분 탐색: 볼록하거나 단봉인 함수의 극값을 찾는다. Ternary search on a unimodal function.",
 "interactive": "인터랙티브: 질의를 보내고 응답을 받아 답을 찾는다. Interactive problem with queries.",
 "polynomials-fft": "FFT: 다항식 곱셈을 고속 푸리에 변환으로 한다. FFT / NTT polynomial multiplication.",
 "linear-algebra": "선형대수: 행렬 거듭제곱, 가우스 소거. Matrix exponentiation, Gaussian elimination.",
 "ordered-structures": "정렬된 자료구조: multiset, map, set으로 순서 있는 원소를 관리한다. Ordered sets and maps.",
 "data-structure-design": "자료구조 설계: 필요한 연산을 지원하는 자료구조를 직접 설계한다. Designing a custom data structure.",
 "linked-lists": "연결 리스트: 노드를 포인터로 잇고 삽입과 삭제를 한다. Linked lists.",
}
assert set(DESC) == set(KEYWORDS)
CONCEPTS = sorted(DESC)
def keyword_rank(text):
    t = text.lower(); sc = {c: sum(t.count(k.lower()) for k in ks) for c, ks in KEYWORDS.items()}
    return [c for c, s in sorted(sc.items(), key=lambda x: -x[1]) if s > 0]
# ---- data and gold (same as run_h18.py)
Q = [json.loads(l) for l in open(f"{D}/queries.jsonl")]
cf, id2row = load_cf(); con = sqlite3.connect(f"{PL}/mastery/catalog-v4/catalog-v4.sqlite3"); cfmap, bojmap = {}, {}
for tag, cid in con.execute("select native_tag, concept_id from concept_map where platform='codeforces' and evidence_status in ('approved','ai_reviewed')"): cfmap.setdefault(tag, set()).add(cid)
for m_ in json.load(open(f"{ROOT}/hosted/mastery/solvedac-tag-map.v2.json"))["mappings"]: bojmap.setdefault(m_["native_tag"], set()).add(m_["concept_id"])
bojtags = json.load(open(f"{D}/boj-tags.json"))
conc = [sorted({c for t in ts for c in cfmap.get(t, ())}) for ts in cf.tags]
items = []
for i, q in enumerate(Q):
    if q["platform"] == "codeforces":
        r = id2row.get(re.sub(r"^codeforces:(\d+)([A-Z]\d?)$", r"\1/\2", q["label"])); gold = conc[r] if r is not None else []; excl = r
    elif q["platform"] == "baekjoon":
        gold = sorted({c for t in bojtags.get(q["label"].split(":")[1], {}).get("tags", []) for c in bojmap.get(t, ())}); excl = None
    else: continue
    if gold: items.append((i, set(gold), excl))
print(f"items {len(items)}", flush=True)
qa = np.load(f"{D}/emb/q_analysis_{len(Q)}.npy"); Dn = np.load(f"{D}/emb/cf_stmt.npy")
def knn_rank(i, excl):
    s = qa[i] @ Dn.T
    if excl is not None: s[excl] = -9
    sc = {}
    for j in np.argsort(-s)[:20]:
        for c in conc[j]: sc[c] = sc.get(c, 0) + float(s[j])
    return [c for c, _ in sorted(sc.items(), key=lambda x: -x[1])]
ranks = {"B0 hybrid": {}}
for i, g, excl in items:
    kw = keyword_rank(Q[i]["analysis"]); ranks["B0 hybrid"][i] = kw + [c for c in knn_rank(i, excl) if c not in kw]
# ---- M1 probe (gold problem's own row removed from training is not needed: 9,936 rows, one row has negligible weight;
# to be strict we drop the CF eval problems from training)
from sklearn.linear_model import LogisticRegression
held = {excl for _, _, excl in items if excl is not None}; tr = [r for r in range(len(cf)) if r not in held]
P1 = {}
for c in CONCEPTS:
    y = np.array([c in conc[r] for r in tr])
    if y.sum() < 20: continue
    clf = LogisticRegression(C=1.0, max_iter=2000, class_weight="balanced").fit(Dn[tr], y); P1[c] = clf.predict_proba(qa)[:, 1]
ranks["M1 probe"] = {i: sorted(P1, key=lambda c: -P1[c][i]) for i, _, _ in items}
print(f"probe concepts {len(P1)}", flush=True)
# ---- M2 zero-shot embeddings
import torch
from sentence_transformers import SentenceTransformer
emb = SentenceTransformer(f"{PL}/models/qwen3-emb-06b-97b0c614", device=DEVICE, model_kwargs={"torch_dtype": torch.float32}); emb.max_seq_length = 1024
Q_CON = "Instruct: Given an explanation of a competitive programming solution, retrieve the algorithm or technique it uses\nQuery:"
cache = f"{D}/emb/q_analysis_concept_{len(Q)}.npy"
if os.path.exists(cache): qc = np.load(cache)
else: qc = emb.encode([Q[i]["analysis"] for i in range(len(Q))], prompt=Q_CON, batch_size=8, normalize_embeddings=True, convert_to_numpy=True); np.save(cache, qc)
dc = emb.encode([DESC[c] for c in CONCEPTS], normalize_embeddings=True, convert_to_numpy=True)
S2 = qc @ dc.T; ranks["M2 zeroshot"] = {i: [CONCEPTS[k] for k in np.argsort(-S2[i])] for i, _, _ in items}
# ---- reranker
from transformers import AutoTokenizer, AutoModelForCausalLM
mdir = [f"{PL}/models/{d}" for d in os.listdir(f"{PL}/models") if d.startswith("qwen3-rerank") and os.path.isdir(f"{PL}/models/{d}")][0]
tok = AutoTokenizer.from_pretrained(mdir, padding_side="left"); rr = AutoModelForCausalLM.from_pretrained(mdir, torch_dtype=torch.float32).eval()
yes, no = tok.convert_tokens_to_ids("yes"), tok.convert_tokens_to_ids("no")
PRE = "<|im_start|>system\nJudge whether the Document meets the requirements based on the Query and the Instruct provided. Note that the answer can only be \"yes\" or \"no\".<|im_end|>\n<|im_start|>user\n"
SUF = "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"
INST = "Given an explanation of a competitive programming solution, judge whether the solution uses the algorithm or technique described in the document"
def cut(t, n): return tok.decode(tok(t, add_special_tokens=False)["input_ids"][:n])
@torch.no_grad()
def rscore(model, query, docs, dev, qmax=384, bs=16):
    q = cut(query, qmax); out = []
    for k in range(0, len(docs), bs):
        texts = [f"{PRE}<Instruct>: {INST}\n<Query>: {q}\n<Document>: {d}{SUF}" for d in docs[k:k + bs]]
        b = tok(texts, padding=True, return_tensors="pt").to(dev); lg = model(**b).logits[:, -1, :]
        out.extend(torch.log_softmax(torch.stack([lg[:, no], lg[:, yes]], 1), 1)[:, 1].exp().float().cpu().tolist())
    return np.array(out)
@torch.no_grad()
def rpairs(model, qs, doc, dev, bs=16):  # each sentence of the post as the query, one concept description as the document
    out = []
    for k in range(0, len(qs), bs):
        texts = [f"{PRE}<Instruct>: {INST}\n<Query>: {cut(q, 96)}\n<Document>: {doc}{SUF}" for q in qs[k:k + bs]]
        b = tok(texts, padding=True, return_tensors="pt").to(dev); lg = model(**b).logits[:, -1, :]
        out.extend(torch.log_softmax(torch.stack([lg[:, no], lg[:, yes]], 1), 1)[:, 1].exp().float().cpu().tolist())
    return np.array(out)
def sentences(t):
    s = [x.strip() for x in re.split(r"(?<=[.!?。])\s+|\n+", t) if len(x.strip()) >= 15]
    return s[:15] or [t[:300]]
# latency on CPU (4 threads): query embedding + reranker (all concepts / top 10) + evidence for top 5
torch.set_num_threads(4); emb_cpu = emb.to("cpu"); lat = {"M3 rerank-all": [], "M4 rerank-top": [], "evidence_top5": []}
for i, g, excl in items[:20]:
    t = time.time(); e = emb_cpu.encode([Q[i]["analysis"]], prompt=Q_CON, normalize_embeddings=True); t_emb = time.time() - t
    t = time.time(); rscore(rr, Q[i]["analysis"], [DESC[c] for c in CONCEPTS], "cpu"); lat["M3 rerank-all"].append(t_emb + time.time() - t)
    t = time.time(); rscore(rr, Q[i]["analysis"], [DESC[c] for c in ranks["B0 hybrid"][i][:10]], "cpu"); lat["M4 rerank-top"].append(t_emb + time.time() - t)
    ss = sentences(Q[i]["analysis"]); t = time.time()
    for c in ranks["B0 hybrid"][i][:5]: rpairs(rr, ss, DESC[c], "cpu")
    lat["evidence_top5"].append(time.time() - t)
latency = {k: {"median_s": float(np.median(v)), "p90_s": float(np.percentile(v, 90))} for k, v in lat.items()}
print("latency", latency, flush=True)
del emb, emb_cpu; gc.collect()
if DEVICE != "cpu": rr = rr.half().to(DEVICE)
P3, P4 = {}, {}
for n, (i, g, excl) in enumerate(items):
    p = rscore(rr, Q[i]["analysis"], [DESC[c] for c in CONCEPTS], DEVICE); P3[i] = dict(zip(CONCEPTS, p))
    if n % 40 == 0: print(f"  rerank {n}/{len(items)}", flush=True)
ranks["M3 rerank-all"] = {i: sorted(CONCEPTS, key=lambda c: -P3[i][c]) for i, _, _ in items}
ranks["M4 rerank-top"] = {}; ranks["M5 kw+rerank"] = {}
for i, g, excl in items:
    kw = keyword_rank(Q[i]["analysis"]); top = ranks["B0 hybrid"][i][:10]
    ranks["M4 rerank-top"][i] = kw + sorted([c for c in top if c not in kw], key=lambda c: -P3[i][c]) + [c for c in ranks["B0 hybrid"][i][10:] if c not in kw]
    ranks["M5 kw+rerank"][i] = sorted(kw, key=lambda c: -P3[i][c]) + [c for c in ranks["M3 rerank-all"][i] if c not in kw]
# ---- metrics + bootstrap over authors
idx = np.array([i for i, _, _ in items]); golds = {i: g for i, g, _ in items}
def met(rk):
    out = {k: np.zeros(len(idx)) for k in ("P@1", "Hit@5", "R@5", "R@3")}
    for n, i in enumerate(idx):
        r, g = rk[i], golds[i]
        out["P@1"][n] = bool(r) and r[0] in g; out["Hit@5"][n] = bool(g & set(r[:5])); out["R@5"][n] = len(g & set(r[:5])) / len(g); out["R@3"][n] = len(g & set(r[:3])) / len(g)
    return out
authors = np.array([Q[i]["author"] for i in idx]); ua = np.unique(authors); rng = np.random.default_rng(12)
amap = {a: np.where(authors == a)[0] for a in ua}; BS = [np.concatenate([amap[ua[k]] for k in rng.choice(len(ua), len(ua))]) for _ in range(2000)]
def ci(a, b): d = [a[s].mean() - b[s].mean() for s in BS]; return [float(np.percentile(d, 2.5)), float(np.percentile(d, 97.5))]
base = met(ranks["B0 hybrid"]); res = {"n": int(len(idx)), "latency_cpu4": latency, "methods": {}}
plat = np.array([Q[i]["platform"] for i in idx])
for name, rk in ranks.items():
    m = met(rk); row = {k: float(v.mean()) for k, v in m.items()}
    row.update({f"{k}_{p}": float(v[plat == p].mean()) for k, v in m.items() for p in ("codeforces", "baekjoon") if k in ("P@1", "Hit@5")})
    if name != "B0 hybrid": row.update({f"{k}_minus_B0_ci95": ci(m[k], base[k]) for k in ("P@1", "Hit@5", "R@5")})
    res["methods"][name] = row; print(name, {k: (round(v, 3) if isinstance(v, float) else v) for k, v in row.items()}, flush=True)
# ---- evidence samples (private; the authors' own sentences)
rng2 = np.random.default_rng(7); samp = rng2.choice(idx, 30, replace=False); ev = []
best = max((k for k in ranks if k != "B0 hybrid"), key=lambda k: res["methods"][k]["P@1"])
for i in samp:
    ss = sentences(Q[i]["analysis"]); top5 = ranks[best][i][:5]; rows = []
    for c in top5:
        p = rpairs(rr, ss, DESC[c], DEVICE); k = int(np.argmax(p)); rows.append({"concept": c, "gold": c in golds[i], "evidence": ss[k][:200], "p": float(p[k])})
    ev.append({"post_id": Q[i]["post_id"], "label": Q[i]["label"], "suggestions": rows})
res["evidence_method"] = best
json.dump(ev, open(f"{D}/concept-evidence-samples.json", "w"), ensure_ascii=False, indent=1)
json.dump({name: {str(i): rk[i][:10] for i in idx} for name, rk in ranks.items()} | {"_gold": {str(i): sorted(golds[i]) for i in idx}}, open(f"{D}/concept-ranks.json", "w"))
json.dump(res, open(f"{D}/results-h18-concepts.json", "w"), indent=1); print("done", flush=True)
