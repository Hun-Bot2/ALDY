"""H18 follow-up: does a cross-encoder reranking stage help, and is it fast enough on a laptop CPU?

Rerankers (Apache-2.0): Qwen3-Reranker-0.6B (yes/no logit, model-card prompt) and gte-multilingual-reranker-base (0.3B).
T-A: rerank the dense(analysis) top-K (K = 20, 50) statements; items below K keep the dense order.
T-B: rerank the 20 nearest Codeforces statements (gold excluded) by "needs the same algorithm", vote concepts of the
     reranked top 10 weighted by reranker probability; hybrid = keyword hits first, then this list.
Decision rule (fixed before results): prefer the smaller model if its quality is inside Qwen3-Reranker's 95 % CI; add no
reranker if neither beats the dense/hybrid reference significantly (paired bootstrap over authors).
Speed: torch.set_num_threads(4) CPU, fp32 and int8 dynamic quantisation, seconds per solve for 10 and 20 candidates.
Env: RERANKER=qwen|gte, ALDY_DEVICE (mps for quality), SPEED_ONLY=1.
"""
import json, os, re, sys, time
import numpy as np, torch
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "encoder_choice"))
from run_encoders_v2 import load_cf, load_atcoder_pairs
PL = os.environ.get("ALDY_PL", "private-learning"); D = f"{PL}/korean-solutions-v1"; C = f"{D}/emb"; M = f"{PL}/models"
WHICH = os.environ.get("RERANKER", "qwen"); DEVICE = os.environ.get("ALDY_DEVICE", "mps"); MAXLEN = 768
Q = [json.loads(l) for l in open(f"{D}/queries.jsonl")]; N = len(Q)
cf, id2row = load_cf(); at = load_atcoder_pairs(); at_idx = {k: i for i, k in enumerate(at.key)}
from transformers import AutoTokenizer, AutoModelForCausalLM, AutoModelForSequenceClassification
mdir = [f"{M}/{d}" for d in os.listdir(M) if d.startswith("qwen3-rerank" if WHICH == "qwen" else "gte-mrerank") and not d.endswith(".json")][0]
tok = AutoTokenizer.from_pretrained(mdir, padding_side="left" if WHICH == "qwen" else "right")
INST_ID = "Given a Korean, Japanese or English explanation of a competitive programming solution, judge whether the document is the problem it solves"
INST_CONCEPT = "Given an explanation of a competitive programming solution, judge whether the document is a problem that needs the same algorithm"
if WHICH == "qwen":
    model = AutoModelForCausalLM.from_pretrained(mdir, torch_dtype=torch.float32).eval()
    yes, no = tok.convert_tokens_to_ids("yes"), tok.convert_tokens_to_ids("no")
    PRE = "<|im_start|>system\nJudge whether the Document meets the requirements based on the Query and the Instruct provided. Note that the answer can only be \"yes\" or \"no\".<|im_end|>\n<|im_start|>user\n"
    SUF = "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"
    def cut(t, n): ids = tok(t, add_special_tokens=False)["input_ids"][:n]; return tok.decode(ids)
    def score(m, inst, q, docs, dev):
        texts = [PRE + f"<Instruct>: {inst}\n<Query>: {cut(q, 320)}\n<Document>: {cut(d, MAXLEN - 400)}" + SUF for d in docs]
        out = []
        for i in range(0, len(texts), 4):
            b = tok(texts[i:i + 4], padding=True, return_tensors="pt").to(dev)
            with torch.no_grad(): lg = m(**b).logits[:, -1, :]
            out += torch.log_softmax(torch.stack([lg[:, no], lg[:, yes]], 1), 1)[:, 1].exp().float().cpu().tolist()
        return np.array(out)
else:
    model = AutoModelForSequenceClassification.from_pretrained(mdir, torch_dtype=torch.float32).eval()
    def score(m, inst, q, docs, dev):
        out = []
        for i in range(0, len(docs), 4):
            b = tok([q] * len(docs[i:i + 4]), list(docs[i:i + 4]), truncation="longest_first", max_length=MAXLEN, padding=True, return_tensors="pt").to(dev)
            with torch.no_grad(): out += torch.sigmoid(m(**b).logits.view(-1)).float().cpu().tolist()
        return np.array(out)
# ---- speed on CPU (4 threads), fp32 and int8
torch.set_num_threads(4); qs = [q["analysis"] for q in Q[:5]]; docs = list(cf.doc[:20]); speed = {}
eng = [e for e in torch.backends.quantized.supported_engines if e in ("qnnpack", "fbgemm", "x86")]
if eng: torch.backends.quantized.engine = eng[0]
for mode in (("fp32", "int8") if eng else ("fp32",)):
    m = model if mode == "fp32" else torch.quantization.quantize_dynamic(model, {torch.nn.Linear}, dtype=torch.qint8)
    for k in (10, 20):
        t = time.time()
        for q in qs: score(m, INST_ID, q, docs[:k], "cpu")
        speed[f"{mode}_top{k}_s_per_solve"] = round((time.time() - t) / len(qs), 2)
    if m is not model: del m
    import gc; gc.collect()
    print(WHICH, speed, flush=True)
res = {"reranker": os.path.basename(mdir), "speed_cpu_4_threads": speed}
if os.environ.get("SPEED_ONLY"): print(json.dumps(res)); sys.exit(0)
model = model.half().to(DEVICE) if DEVICE != "cpu" else model  # quality in fp16 on MPS; the CPU copy is moved, not kept
import gc; gc.collect()
qa = np.load(f"{C}/q_analysis_{N}.npy"); authors = np.array([q["author"] for q in Q]); ua = np.unique(authors)
rng = np.random.default_rng(12); BS = [rng.choice(len(ua), len(ua)) for _ in range(2000)]
def boot(a, b, idx):
    au = authors[idx]; o = []
    for ix in BS:
        sel = np.concatenate([np.where(au == ua[j])[0] for j in ix])
        if len(sel): o.append(a[sel].mean() - b[sel].mean())
    return [float(np.percentile(o, 2.5)), float(np.percentile(o, 97.5))]
t0 = time.time(); res["T_A"] = {}
for plat, docs_, emb, key in (("codeforces", cf.doc, "cf_stmt", lambda k: id2row.get(re.sub(r"^codeforces:(\d+)([A-Z]\d?)$", r"\1/\2", k))),
                              ("atcoder", at.en, "at_stmt", lambda k: at_idx.get(k))):
    idx = np.array([i for i, q in enumerate(Q) if q["platform"] == plat and key(q["label"]) is not None]); gold = np.array([key(Q[i]["label"]) for i in idx])
    S = qa[idx] @ np.load(f"{C}/{emb}.npy").T; order = np.argsort(-S, 1)
    dense_rank = np.array([int(np.where(order[j] == gold[j])[0][0]) + 1 for j in range(len(idx))])
    top50 = order[:, :50]; rs = np.array([score(model, INST_ID, Q[i]["analysis"], [docs_[d] for d in top50[j]], DEVICE) for j, i in enumerate(idx)])
    for K in (20, 50):
        rr = []
        for j in range(len(idx)):
            new = list(top50[j, :K][np.argsort(-rs[j, :K])]) + list(order[j, K:])
            rr.append(new.index(gold[j]) + 1)
        rr = np.array(rr)
        res["T_A"][f"{plat}|top{K}"] = {"n": len(idx), "R@1": float((rr == 1).mean()), "MRR": float((1 / rr).mean()), "dense_R@1": float((dense_rank == 1).mean()),
                                        "dense_MRR": float((1 / dense_rank).mean()), "MRR_minus_dense_ci95": boot(1 / rr, 1 / dense_rank, idx)}
        print(plat, K, res["T_A"][f"{plat}|top{K}"], f"{time.time()-t0:.0f}s", flush=True)
# ---- T-B
sys.argv = ["x"]; import importlib.util
cfmap = {}; import sqlite3
for tag, cid in sqlite3.connect(f"{PL}/mastery/catalog-v4/catalog-v4.sqlite3").execute("select native_tag, concept_id from concept_map where platform='codeforces' and evidence_status in ('approved','ai_reviewed')"): cfmap.setdefault(tag, set()).add(cid)
bojmap = {}
for mm_ in json.load(open("hosted/mastery/solvedac-tag-map.v2.json"))["mappings"]: bojmap.setdefault(mm_["native_tag"], set()).add(mm_["concept_id"])
bojtags = json.load(open(f"{D}/boj-tags.json")); conc = [sorted({c for t in ts for c in cfmap.get(t, ())}) for ts in cf.tags]
spec = importlib.util.spec_from_file_location("h18", os.path.join(os.path.dirname(__file__), "run_h18.py")); src = open(spec.origin).read()
KEYWORDS = eval(re.search(r"KEYWORDS = (\{.*?\n\})", src, re.S).group(1))
def keyword_rank(text):
    t = text.lower(); sc = {c: sum(t.count(k.lower()) for k in ks) for c, ks in KEYWORDS.items()}; return [c for c, s in sorted(sc.items(), key=lambda x: -x[1]) if s > 0]
Dn = np.load(f"{C}/cf_stmt.npy"); r3_base, r3_rr, idx_b = [], [], []
for i, q in enumerate(Q):
    if q["platform"] == "codeforces":
        r = id2row.get(re.sub(r"^codeforces:(\d+)([A-Z]\d?)$", r"\1/\2", q["label"])); gold = conc[r] if r is not None else []; excl = r
    elif q["platform"] == "baekjoon":
        gold = sorted({c for t in bojtags.get(q["label"].split(":")[1], {}).get("tags", []) for c in bojmap.get(t, ())}); excl = None
    else: continue
    if not gold: continue
    s = qa[i] @ Dn.T
    if excl is not None: s[excl] = -9
    top = np.argsort(-s)[:20]; kw = keyword_rank(q["analysis"])
    def vote(items, w):
        sc = {}
        for j, x in zip(items, w):
            for c in conc[j]: sc[c] = sc.get(c, 0) + float(x)
        return [c for c, _ in sorted(sc.items(), key=lambda x: -x[1])]
    base = vote(top, s[top]); p = score(model, INST_CONCEPT, q["analysis"], [cf.doc[j] for j in top], DEVICE)
    o = np.argsort(-p)[:10]; rer = vote(top[o], p[o])
    hb = kw + [c for c in base if c not in kw]; hr = kw + [c for c in rer if c not in kw]; g = set(gold)
    r3_base.append(len(g & set(hb[:3])) / len(g)); r3_rr.append(len(g & set(hr[:3])) / len(g)); idx_b.append(i)
r3_base, r3_rr, idx_b = np.array(r3_base), np.array(r3_rr), np.array(idx_b)
res["T_B"] = {"n": len(idx_b), "hybrid_knn_R@3": float(r3_base.mean()), "hybrid_reranked_R@3": float(r3_rr.mean()), "diff_ci95": boot(r3_rr, r3_base, idx_b)}
print("T_B", res["T_B"], f"{time.time()-t0:.0f}s", flush=True)
json.dump(res, open(f"{D}/results-h18-rerank-{WHICH}.json", "w"), indent=1)
