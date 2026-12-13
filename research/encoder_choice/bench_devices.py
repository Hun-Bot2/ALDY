"""Device timing, separate from quality (M8 / H6 / M7).

throughput: batch 32 over Codeforces statements (offline index build), 3 runs, median
latency:    batch 1, one memo-sized text (~120 tokens) and one cleaned code text (~512 tokens), 20 runs, p50/p95
devices:    cuda fp32, cuda bf16, cpu fp32 (threads = cgroup CPU allotment)

Env: ALDY_PL, ALDY_DEVICES (comma list, default cuda,cuda-bf16,cpu). Output: $ALDY_PL/encoder-compare-v2/bench-devices.json
"""
from __future__ import annotations

import json
import os
import platform
import statistics
import sys
import time

import torch

sys.path.insert(0, os.path.dirname(__file__))
import run_encoders_v2 as r  # noqa: E402


def cpu_allotment() -> int:
    try:
        q, p = open("/sys/fs/cgroup/cpu/cpu.cfs_quota_us").read(), open("/sys/fs/cgroup/cpu/cpu.cfs_period_us").read()
        if int(q) > 0:
            return max(1, int(q) // int(p))
    except OSError:
        pass
    try:
        q, p = open("/sys/fs/cgroup/cpu.max").read().split()
        if q != "max":
            return max(1, int(q) // int(p))
    except (OSError, ValueError):
        pass
    return os.cpu_count() or 8


THREADS = cpu_allotment()
torch.set_num_threads(THREADS)


def sync(dev: str) -> None:
    if dev.startswith("cuda"):
        torch.cuda.synchronize()
    elif dev == "mps":
        torch.mps.synchronize()


def main(names: list[str]) -> None:
    from sentence_transformers import SentenceTransformer

    cf, id2row = r.load_cf()
    cq = r.load_code_queries(id2row)
    docs = list(cf.doc.iloc[:512])
    memo = cf.title.iloc[0] + ". " + cf.doc.iloc[0][:400]
    code = cq.clean.iloc[0]
    devices = os.environ.get("ALDY_DEVICES", "cuda,cuda-bf16,cpu").split(",")
    out = {"machine": platform.machine(), "gpu": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
           "cpu_threads": THREADS, "torch": torch.__version__, "results": []}
    for name in names:
        spec = r.MODEL_SPECS[name]
        for dev in devices:
            kw = {"model_kwargs": {"torch_dtype": torch.bfloat16 if dev.endswith("bf16") else torch.float32}}
            m = SentenceTransformer(str(r.MODELS / spec["dir"]), device=dev.split("-")[0], **kw)
            m.max_seq_length = min(512, spec["limit"])
            dtype = str(next(m.parameters()).dtype)
            enc = lambda xs, b: m.encode(xs, prompt=spec["doc"] or None, batch_size=b, normalize_embeddings=True,
                                         show_progress_bar=False)
            n = len(docs) if dev != "cpu" else 64
            enc(docs[:32], 32); sync(dev)
            tp = []
            for _ in range(3):
                t0 = time.perf_counter(); enc(docs[:n], 32); sync(dev)
                tp.append(n / (time.perf_counter() - t0))
            lat = {}
            for label, text in (("memo", memo), ("code512", code)):
                for _ in range(3):
                    enc([text], 1)
                sync(dev)
                xs = []
                for _ in range(20):
                    t0 = time.perf_counter(); enc([text], 1); sync(dev)
                    xs.append((time.perf_counter() - t0) * 1000)
                xs.sort()
                lat[label] = {"p50_ms": round(statistics.median(xs), 1), "p95_ms": round(xs[18], 1)}
            row = {"model": name, "device": dev, "dtype": dtype, "throughput_texts_per_s": round(statistics.median(tp), 1),
                   "throughput_runs": [round(x, 1) for x in tp], "latency": lat}
            out["results"].append(row)
            print(json.dumps(row), flush=True)
            del m
            if dev.startswith("cuda"):
                torch.cuda.empty_cache()
    (r.OUT).mkdir(parents=True, exist_ok=True)
    (r.OUT / os.environ.get("ALDY_BENCH_OUT", "bench-devices.json")).write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main(sys.argv[1:] or [k for k in r.MODEL_SPECS])
