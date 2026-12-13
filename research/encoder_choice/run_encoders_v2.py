"""M8 encoder comparison v2: fixes from the v1 review (2026-12-11).

Changes from v1
- Prompts follow each model card per task (retrieval vs symmetric); Gemma T2 also with its code-retrieval prompt.
- Code queries: preprocessor/using/typedef lines and comments removed; two length conditions
  L512 = min(512, model limit) and NATIVE = model's own limit capped at 2048. Truncation rates are reported.
- T1 adds a masked variant: <var>/TeX math replaced by [M] so shared formula tokens cannot match ja to en.
- Codeforces problems with identical statements are merged (one corpus row, union of tags).
- Per-item metric arrays are saved for paired bootstrap / Holm in analyse_v2.py.
- Quality runs only (fp32). Timing lives in bench_devices.py.

Env: ALDY_PL (private-learning root), ALDY_DEVICE (cuda|mps|cpu). Outputs: $ALDY_PL/encoder-compare-v2/.
"""
from __future__ import annotations

import hashlib
import html
import json
import os
import re
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

PL = Path(os.environ.get("ALDY_PL", Path(__file__).resolve().parents[2] / "private-learning"))
DEVICE = os.environ.get("ALDY_DEVICE", "cuda")
OUT = PL / "encoder-compare-v2"
MODELS = PL / "models"
SEED = 20261211
N_CODE_QUERIES = 2000
NATIVE_CAP = 2048

QWEN = "Instruct: {}\nQuery:"
TASK_TEXT = {
    "code": "Given a competitive programming solution, retrieve the problem statement it solves",
    "ja": "Given a competitive programming problem statement in Japanese, retrieve the same problem written in English",
    "sym": "Given a competitive programming problem, retrieve problems that need the same algorithms",
}

# prompts per role: q_code, q_ja (retrieval queries), doc (retrieval documents), sym (both sides of T3)
MODEL_SPECS = {
    "minilm-l6 (baseline, EN only)": dict(dir="minilm-1110a243fdf4706b3f48f1d95db1a4f5529b4d41", licence="Apache-2.0",
                                          limit=256, q_code="", q_ja="", doc="", sym=""),
    "multilingual-e5-small": dict(dir="e5-small-614241f6", licence="MIT", limit=512,
                                  q_code="query: ", q_ja="query: ", doc="passage: ", sym="query: "),
    "multilingual-e5-base": dict(dir="me5-base-d1287505", licence="MIT", limit=512,
                                 q_code="query: ", q_ja="query: ", doc="passage: ", sym="query: "),
    "gte-multilingual-base": dict(dir="gte-mb-6dde5e2e", licence="Apache-2.0", limit=8192,
                                  q_code="", q_ja="", doc="", sym=""),
    "bge-m3 (dense)": dict(dir="bge-m3-5617a9f6", licence="MIT", limit=8192, q_code="", q_ja="", doc="", sym=""),
    "Qwen3-Embedding-0.6B": dict(dir="qwen3-emb-06b-97b0c614", licence="Apache-2.0", limit=32768,
                                 q_code=QWEN.format(TASK_TEXT["code"]), q_ja=QWEN.format(TASK_TEXT["ja"]),
                                 doc="", sym=QWEN.format(TASK_TEXT["sym"])),
    "EmbeddingGemma-300m": dict(dir="embeddinggemma-300m-57c266a7", licence="Gemma Terms of Use", limit=2048,
                                q_code="task: search result | query: ", q_ja="task: search result | query: ",
                                doc="title: none | text: ", sym="task: clustering | query: ",
                                q_code_alt="task: code retrieval | query: "),
}


# ---------------------------------------------------------------- data

MATH_RE = re.compile(r"<var>.*?</var>|\\\(.*?\\\)|\\\[.*?\\\]|\$[^$]+\$", flags=re.S)


def strip_html(s: str) -> str:
    s = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", s, flags=re.S)
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def statement_section(raw: str, heading: str, mask: bool) -> str:
    m = re.search(r"<h3>\s*" + re.escape(heading) + r"\s*</h3>(.*?)</section>", raw, flags=re.S)
    if not m:
        return ""
    body = MATH_RE.sub(" [M] ", m.group(1)) if mask else m.group(1)
    return strip_html(body)


def load_atcoder_pairs() -> pd.DataFrame:
    rows = []
    with open(PL / "platform-snapshots/atcoder/v1/statements.jsonl", encoding="utf-8") as f:
        for line in f:
            r = json.loads(line)
            if not (r.get("ja") and r.get("en")):
                continue
            ja, en = statement_section(r["ja"], "問題文", False), statement_section(r["en"], "Problem Statement", False)
            if len(ja) >= 20 and len(en) >= 40:
                rows.append((r["key"], ja, en, statement_section(r["ja"], "問題文", True),
                             statement_section(r["en"], "Problem Statement", True)))
    df = pd.DataFrame(rows, columns=["key", "ja", "en", "ja_m", "en_m"]).drop_duplicates("key")
    return df[~df.en.duplicated(keep=False)].reset_index(drop=True)


def load_cf() -> tuple[pd.DataFrame, dict[str, int]]:
    """Corpus with identical statements merged. Returns (corpus, problem id -> corpus row)."""
    cf = pd.read_parquet(PL / "codeforces-openr1/v1/problems.parquet")
    cf = cf[cf.description.notna() & (cf.description.str.len() > 0)].copy()
    cf["tags"] = cf.tags.apply(lambda t: [x for x in (t if t is not None else []) if not x.startswith("*")])
    groups = cf.groupby("description", sort=False)
    rows, id2row = [], {}
    for i, (_, g) in enumerate(groups):
        first = g.iloc[0]
        rows.append({"id": first.id, "title": first.title, "doc": first.title + "\n" + first.description,
                     "tags": sorted({t for ts in g.tags for t in ts}), "members": list(g.id)})
        for pid in g.id:
            id2row[pid] = i
    return pd.DataFrame(rows), id2row


COMMENT_RE = re.compile(r"//[^\n]*|/\*.*?\*/", flags=re.S)
BOILER_RE = re.compile(r"^\s*(#|using\s|typedef\s|template\s*<|const\s+(int|long|ll)\s+(MOD|mod|INF|inf|N|MAXN|maxn)\b)")


def clean_code(src: str) -> str:
    src = COMMENT_RE.sub("", src)
    lines = [l.rstrip() for l in src.splitlines() if l.strip() and not BOILER_RE.match(l)]
    return "\n".join(lines)


def load_code_queries(id2row: dict[str, int]) -> pd.DataFrame:
    s = pd.read_parquet(PL / "codeforces-submissions-openr1/07e7bf31/selected_accepted/train-00000-of-00001.parquet",
                        columns=["submission_id", "problem_id", "source"])
    s = s[s.problem_id.isin(set(id2row))]
    one = s.groupby("problem_id").sample(1, random_state=SEED)
    one = one.sample(min(N_CODE_QUERIES, len(one)), random_state=SEED).reset_index(drop=True)
    one["clean"] = one.source.map(clean_code)
    one["gold"] = one.problem_id.map(id2row)
    return one


# ---------------------------------------------------------------- metrics (per item; aggregation in analyse_v2.py)

def ranks_of_gold(q: np.ndarray, d: np.ndarray, gold: np.ndarray) -> np.ndarray:
    out = np.empty(len(q), dtype=np.int64)
    for s in range(0, len(q), 512):
        sims = q[s:s + 512] @ d.T
        g = sims[np.arange(len(sims)), gold[s:s + 512]]
        out[s:s + 512] = 1 + (sims > g[:, None]).sum(1)
    return out


def tag_knn_items(emb: np.ndarray, tags: list[list[str]], k: int = 10) -> tuple[np.ndarray, np.ndarray]:
    keep = np.flatnonzero([len(t) > 0 for t in tags])
    e = emb[keep]
    t = [tags[i] for i in keep]
    vocab = {x: i for i, x in enumerate(sorted({x for ts in t for x in ts}))}
    Y = np.zeros((len(t), len(vocab)), dtype=np.float32)
    for i, ts in enumerate(t):
        Y[i, [vocab[x] for x in ts]] = 1
    p1, r3 = np.empty(len(t)), np.empty(len(t))
    for s in range(0, len(t), 512):
        sims = e[s:s + 512] @ e.T
        sims[np.arange(len(sims)), np.arange(s, s + len(sims))] = -np.inf
        nn = np.argpartition(-sims, k, axis=1)[:, :k]
        w = np.maximum(np.take_along_axis(sims, nn, 1), 0)
        scores = np.einsum("qk,qkt->qt", w, Y[nn])
        top = np.argsort(-scores, 1)[:, :3]
        truth = Y[s:s + 512]
        p1[s:s + 512] = truth[np.arange(len(top)), top[:, 0]]
        r3[s:s + 512] = np.take_along_axis(truth, top, 1).sum(1) / truth.sum(1)
    return p1, r3


# ---------------------------------------------------------------- run

def run_model(name: str, spec: dict, data: dict) -> dict:
    import torch
    from sentence_transformers import SentenceTransformer

    m = SentenceTransformer(str(MODELS / spec["dir"]), device=DEVICE, model_kwargs={"torch_dtype": torch.float32})
    assert next(m.parameters()).dtype == torch.float32, "quality runs must be fp32"
    native = min(spec["limit"], NATIVE_CAP)
    tok = m.tokenizer
    timings = {}

    def enc(tag, texts, prompt, max_len):
        m.max_seq_length = max_len
        t0 = time.perf_counter()
        e = m.encode(list(texts), prompt=prompt or None, batch_size=int(os.environ.get("ALDY_BATCH", "32")), normalize_embeddings=True,
                     convert_to_numpy=True, show_progress_bar=False).astype(np.float32)
        timings[tag] = round(time.perf_counter() - t0, 1)
        print(f"  {tag}: {len(texts)} texts, {timings[tag]}s", flush=True)
        return e

    def trunc_rate(texts, prompt, max_len):
        n = np.array([len(x) for x in tok([(prompt or "") + t for t in texts], add_special_tokens=True)["input_ids"]])
        return float((n > max_len).mean())

    at, cf, cq = data["at"], data["cf"], data["code"]
    items: dict[str, np.ndarray] = {}
    info = {"model": name, "dir": spec["dir"], "licence": spec["licence"],
            "params": int(sum(p.numel() for p in m.parameters())), "dim": int(m.get_embedding_dimension()),
            "native_max_tokens": native, "device": DEVICE, "dtype": "fp32", "truncation": {}}

    # T1 ja -> en, raw and math-masked (statements: native length)
    for variant, (jc, ec) in {"raw": ("ja", "en"), "masked": ("ja_m", "en_m")}.items():
        ja = enc(f"t1_{variant}_ja", at[jc], spec["q_ja"], native)
        en = enc(f"t1_{variant}_en", at[ec], spec["doc"], native)
        items[f"T1_{variant}_rank"] = ranks_of_gold(ja, en, np.arange(len(at)))

    # T2 code -> problem, two length conditions, cleaned code; raw code at L512 as the v1 reference
    gold = cq.gold.to_numpy()
    for cond, L in {"L512": min(512, native), "NATIVE": native}.items():
        docs = enc(f"t2_docs_{cond}", cf.doc, spec["doc"], L)
        info["truncation"][f"cf_doc_{cond}"] = trunc_rate(list(cf.doc), spec["doc"], L)
        prompts = {"main": spec["q_code"]}
        if "q_code_alt" in spec:
            prompts["code_prompt"] = spec["q_code_alt"]
        for pname, p in prompts.items():
            q = enc(f"t2_code_{cond}_{pname}", cq.clean, p, L)
            info["truncation"][f"code_clean_{cond}"] = trunc_rate(list(cq.clean), p, L)
            items[f"T2_{cond}_{pname}_rank"] = ranks_of_gold(q, docs, gold)
        if cond == "L512":
            q = enc("t2_code_L512_rawcode", cq.source, spec["q_code"], L)
            info["truncation"]["code_raw_L512"] = trunc_rate(list(cq.source), spec["q_code"], L)
            items["T2_L512_rawcode_rank"] = ranks_of_gold(q, docs, gold)

    # T3 tag kNN with the symmetric prompt on both sides
    tags = list(cf.tags)
    for variant, col in {"statement": "doc"}.items():  # title-only tags dropped: titles carry no algorithm signal
        e = enc(f"t3_{variant}", cf[col], spec["sym"], native)
        p1, r3 = tag_knn_items(e, tags)
        items[f"T3_{variant}_p1"], items[f"T3_{variant}_r3"] = p1, r3

    info["encode_seconds"] = timings
    del m
    if DEVICE == "cuda":
        torch.cuda.empty_cache()
    np.savez_compressed(OUT / f"items-{spec['dir']}.npz", **items)
    return info


def main(argv: list[str]) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    cf, id2row = load_cf()
    data = {"at": load_atcoder_pairs(), "cf": cf, "code": load_code_queries(id2row)}
    manifest = {
        "schema": "encoder-compare.v2", "seed": SEED, "device": DEVICE, "native_cap": NATIVE_CAP,
        "T1_pairs": len(data["at"]), "T2_queries": len(data["code"]), "corpus_rows_after_merge": len(cf),
        "merged_duplicate_rows": int(sum(len(m) - 1 for m in cf.members)),
        "T3_items_with_tags": int(sum(1 for t in cf.tags if t)),
        "T2_query_sha256": hashlib.sha256("\n".join(data["code"].submission_id.astype(str)).encode()).hexdigest(),
        "atcoder_sha256": hashlib.sha256("\n".join(data["at"].key).encode()).hexdigest(),
    }
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False))
    print(json.dumps(manifest), flush=True)
    for name in argv or list(MODEL_SPECS):
        spec = MODEL_SPECS[name]
        if not (MODELS / spec["dir"]).exists():
            print(f"skip {name}: not downloaded", flush=True)
            continue
        print(f"== {name}", flush=True)
        info = run_model(name, spec, data)
        (OUT / f"info-{spec['dir']}.json").write_text(json.dumps(info, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main(sys.argv[1:])
