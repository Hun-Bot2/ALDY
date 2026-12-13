"""M8 encoder comparison on ALDY's own tasks (offline research, not runtime).

Three tasks, all labelled by the data itself (no human judgement):
  T1 ja->en   AtCoder problem statement in Japanese -> same problem's English statement
  T2 code->pb Accepted Codeforces solution -> the Codeforces problem it solves
  T3 tag kNN  Codeforces problem -> official tags voted by its 10 nearest neighbours
              (a) title only  (metadata path that may ship)  (b) title + statement

Inputs and outputs stay in private-learning/ (never committed). Only metrics leave it.
Run:  private-learning/venvs/encoder/bin/python research/encoder_choice/run_encoders.py [model ...]
"""
from __future__ import annotations

import hashlib
import html
import json
import re
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
PL = ROOT / "private-learning"
OUT = PL / "encoder-compare-v1"
MODELS = PL / "models"
SEED = 20261211
MAX_TOKENS = 512
N_CODE_QUERIES = 2000
BOOT = 1000

QWEN_CODE = "Instruct: Given a competitive programming solution, retrieve the problem statement it solves\nQuery:"
QWEN_JA = "Instruct: Given a competitive programming problem statement in Japanese, retrieve the same problem written in English\nQuery:"

# name -> (dir, licence, query prompts per task, document prompt, max tokens)
MODEL_SPECS = {
    "minilm-l6 (baseline, EN only)": dict(dir="minilm-1110a243fdf4706b3f48f1d95db1a4f5529b4d41", licence="Apache-2.0", q={}, d="", max=256),
    "multilingual-e5-small": dict(dir="e5-small-614241f6", licence="MIT", q={"code": "query: ", "ja": "query: "}, d="passage: ", max=512),
    "multilingual-e5-base": dict(dir="me5-base-d1287505", licence="MIT", q={"code": "query: ", "ja": "query: "}, d="passage: ", max=512),
    "gte-multilingual-base": dict(dir="gte-mb-6dde5e2e", licence="Apache-2.0", q={}, d="", max=512),
    "bge-m3 (dense)": dict(dir="bge-m3-5617a9f6", licence="MIT", q={}, d="", max=512),
    "Qwen3-Embedding-0.6B": dict(dir="qwen3-emb-06b-97b0c614", licence="Apache-2.0", q={"code": QWEN_CODE, "ja": QWEN_JA}, d="", max=512),
    "EmbeddingGemma-300m": dict(dir="embeddinggemma-300m-57c266a7", licence="Gemma Terms of Use", q={"code": "task: search result | query: ", "ja": "task: search result | query: "}, d="title: none | text: ", max=512),
}


# ---------------------------------------------------------------- data

def strip_html(s: str) -> str:
    s = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", s, flags=re.S)
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def statement_section(raw: str, heading: str) -> str:
    """Text of the first <section> whose <h3> is `heading` (問題文 / Problem Statement)."""
    m = re.search(r"<h3>\s*" + re.escape(heading) + r"\s*</h3>(.*?)</section>", raw, flags=re.S)
    return strip_html(m.group(1)) if m else ""


def load_atcoder_pairs() -> pd.DataFrame:
    rows = []
    with open(PL / "platform-snapshots/atcoder/v1/statements.jsonl", encoding="utf-8") as f:
        for line in f:
            r = json.loads(line)
            if not (r.get("ja") and r.get("en")):
                continue
            ja = statement_section(r["ja"], "問題文")
            en = statement_section(r["en"], "Problem Statement")
            if len(ja) >= 20 and len(en) >= 40:
                rows.append((r["key"], ja, en))
    df = pd.DataFrame(rows, columns=["key", "ja", "en"]).drop_duplicates("key")
    # identical statements (shared practice sets) make the label ambiguous
    return df[~df.en.duplicated(keep=False)].reset_index(drop=True)


def load_cf() -> pd.DataFrame:
    cf = pd.read_parquet(PL / "codeforces-openr1/v1/problems.parquet")
    cf = cf[cf.description.notna() & (cf.description.str.len() > 0)].copy()
    cf["doc"] = cf.title + "\n" + cf.description
    cf["tags"] = cf.tags.apply(lambda t: [x for x in (t if t is not None else []) if not x.startswith("*")])
    return cf.reset_index(drop=True)


def load_code_queries(cf: pd.DataFrame) -> pd.DataFrame:
    s = pd.read_parquet(PL / "codeforces-submissions-openr1/07e7bf31/selected_accepted/train-00000-of-00001.parquet",
                        columns=["submission_id", "problem_id", "source"])
    s = s[s.problem_id.isin(set(cf.id))]
    one = s.groupby("problem_id").sample(1, random_state=SEED)
    return one.sample(min(N_CODE_QUERIES, len(one)), random_state=SEED).reset_index(drop=True)


# ---------------------------------------------------------------- metrics

def ranks_of_gold(q: np.ndarray, d: np.ndarray, gold: np.ndarray) -> np.ndarray:
    """1-based rank of gold[i] among all documents for query i (cosine; embeddings are normalised)."""
    out = np.empty(len(q), dtype=np.int64)
    for s in range(0, len(q), 512):
        sims = q[s:s + 512] @ d.T
        g = sims[np.arange(len(sims)), gold[s:s + 512]]
        out[s:s + 512] = 1 + (sims > g[:, None]).sum(1)
    return out


def boot_ci(values: np.ndarray) -> list[float]:
    rng = np.random.default_rng(SEED)
    idx = rng.integers(0, len(values), size=(BOOT, len(values)))
    means = values[idx].mean(1)
    return [float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))]


def summarise_ranks(r: np.ndarray) -> dict:
    out = {"n": int(len(r))}
    for name, v in {"recall@1": (r <= 1).astype(float), "recall@10": (r <= 10).astype(float), "mrr": 1.0 / r}.items():
        out[name] = {"mean": float(v.mean()), "ci95": boot_ci(v)}
    return out


def tag_knn(emb: np.ndarray, tags: list[list[str]], k: int = 10) -> dict:
    keep = np.array([len(t) > 0 for t in tags])
    e = emb[keep]
    t = [tags[i] for i in np.flatnonzero(keep)]
    vocab = sorted({x for ts in t for x in ts})
    pos = {x: i for i, x in enumerate(vocab)}
    Y = np.zeros((len(t), len(vocab)), dtype=np.float32)
    for i, ts in enumerate(t):
        Y[i, [pos[x] for x in ts]] = 1
    p1 = np.empty(len(t))
    r3 = np.empty(len(t))
    for s in range(0, len(t), 512):
        sims = e[s:s + 512] @ e.T
        sims[np.arange(len(sims)), np.arange(s, s + len(sims))] = -np.inf  # leave one out
        nn = np.argpartition(-sims, k, axis=1)[:, :k]
        w = np.take_along_axis(sims, nn, 1)
        scores = np.einsum("qk,qkt->qt", np.maximum(w, 0), Y[nn])
        top = np.argsort(-scores, 1)[:, :3]
        truth = Y[s:s + 512]
        p1[s:s + 512] = truth[np.arange(len(top)), top[:, 0]]
        r3[s:s + 512] = np.take_along_axis(truth, top, 1).sum(1) / truth.sum(1)
    return {"n": int(len(t)), "p@1": {"mean": float(p1.mean()), "ci95": boot_ci(p1)},
            "recall@3": {"mean": float(r3.mean()), "ci95": boot_ci(r3)}}


def tag_prior_baseline(tags: list[list[str]]) -> dict:
    t = [x for x in tags if x]
    freq = pd.Series([x for ts in t for x in ts]).value_counts()
    top3 = list(freq.index[:3])
    p1 = np.array([float(top3[0] in ts) for ts in t])
    r3 = np.array([len(set(top3) & set(ts)) / len(ts) for ts in t])
    return {"n": len(t), "p@1": {"mean": float(p1.mean())}, "recall@3": {"mean": float(r3.mean())}, "always": top3}


# ---------------------------------------------------------------- run

def encode(model, texts, prompt, batch=16):
    return model.encode(list(texts), prompt=prompt or None, batch_size=batch, normalize_embeddings=True,
                        convert_to_numpy=True, show_progress_bar=False).astype(np.float32)


def throughput(path: str, spec: dict, texts: list[str], device: str) -> float:
    from sentence_transformers import SentenceTransformer
    m = SentenceTransformer(path, device=device)
    m.max_seq_length = spec["max"]
    encode(m, texts[:16], spec["d"])  # warm-up
    t0 = time.perf_counter()
    encode(m, texts, spec["d"])
    return len(texts) / (time.perf_counter() - t0)


def run_model(name: str, spec: dict, data: dict) -> dict:
    import torch
    from sentence_transformers import SentenceTransformer

    path = MODELS / spec["dir"]
    cache = OUT / "emb" / spec["dir"]
    cache.mkdir(parents=True, exist_ok=True)
    m = SentenceTransformer(str(path), device="mps")
    m.max_seq_length = spec["max"]
    params = sum(p.numel() for p in m.parameters())

    def cached(tag, texts, prompt):
        f = cache / f"{tag}.npy"
        if f.exists():
            return np.load(f)
        t0 = time.perf_counter()
        e = encode(m, texts, prompt)
        print(f"  {tag}: {len(texts)} texts in {time.perf_counter() - t0:.0f}s", flush=True)
        np.save(f, e)
        return e

    at, cf, cq = data["at"], data["cf"], data["code"]
    res = {"model": name, "dir": spec["dir"], "licence": spec["licence"], "params": int(params),
           "dim": int(m.get_embedding_dimension()), "max_tokens": spec["max"]}

    ja = cached("at_ja", at.ja, spec["q"].get("ja", ""))
    en = cached("at_en", at.en, spec["d"])
    res["T1_ja_to_en"] = summarise_ranks(ranks_of_gold(ja, en, np.arange(len(at))))

    docs = cached("cf_doc", cf.doc, spec["d"])
    code = cached("code_q", cq.source, spec["q"].get("code", ""))
    gold = cq.problem_id.map({pid: i for i, pid in enumerate(cf.id)}).to_numpy()
    res["T2_code_to_problem"] = summarise_ranks(ranks_of_gold(code, docs, gold))

    titles = cached("cf_title", cf.title, spec["d"])
    res["T3_tag_knn_title"] = tag_knn(titles, list(cf.tags))
    res["T3_tag_knn_statement"] = tag_knn(docs, list(cf.tags))

    del m
    torch.mps.empty_cache()
    sample = list(cf.doc.iloc[:256])
    res["texts_per_s_mps"] = throughput(str(path), spec, sample, "mps")
    res["texts_per_s_cpu"] = throughput(str(path), spec, sample[:64], "cpu")
    return res


def main(argv: list[str]) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    cf = load_cf()
    data = {"at": load_atcoder_pairs(), "cf": cf, "code": load_code_queries(cf)}
    manifest = {
        "schema": "encoder-compare.v1", "seed": SEED, "max_tokens": MAX_TOKENS, "bootstrap": BOOT,
        "T1_pairs": len(data["at"]), "T2_queries": len(data["code"]), "T2_corpus": len(cf),
        "T3_problems_with_tags": int(sum(1 for t in cf.tags if t)),
        "T2_query_sha256": hashlib.sha256("\n".join(data["code"].submission_id.astype(str)).encode()).hexdigest(),
        "tag_prior_baseline": tag_prior_baseline(list(cf.tags)),
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False))
    print(json.dumps({k: v for k, v in manifest.items() if k != "tag_prior_baseline"}), flush=True)

    names = argv or list(MODEL_SPECS)
    for name in names:
        spec = MODEL_SPECS[name]
        if not (MODELS / spec["dir"]).exists():
            print(f"skip {name}: {spec['dir']} not downloaded", flush=True)
            continue
        print(f"== {name}", flush=True)
        res = run_model(name, spec, data)
        (OUT / f"result-{spec['dir']}.json").write_text(json.dumps(res, indent=1, ensure_ascii=False))
        print(json.dumps({k: res[k] for k in ("model", "params")}), flush=True)


if __name__ == "__main__":
    main(sys.argv[1:])
