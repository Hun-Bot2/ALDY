"""Aggregate v2 per-item arrays: means with 95% CI, paired bootstrap differences vs a reference model, Holm.

Run on the laptop after copying $PL/encoder-compare-v2 back:
  private-learning/venvs/encoder/bin/python research/encoder_choice/analyse_v2.py
"""
from __future__ import annotations

import json
import zlib
import os
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import run_encoders_v2 as r  # noqa: E402

BOOT = 2000
REFERENCE = "EmbeddingGemma-300m"


def metric_values(items: dict, key: str) -> dict[str, np.ndarray]:
    """Per-item metric vectors derived from a saved array."""
    a = items[key]
    if key.endswith("_rank"):
        return {"R@1": (a <= 1).astype(float), "R@10": (a <= 10).astype(float), "MRR": 1.0 / a}
    return {key.rsplit("_", 1)[1].upper().replace("P1", "P@1").replace("R3", "R@3"): a.astype(float)}


def boot_idx(n: int, seed: int) -> np.ndarray:
    return np.random.default_rng(seed).integers(0, n, size=(BOOT, n))


def holm(pvals: dict[str, float]) -> dict[str, float]:
    order = sorted(pvals, key=pvals.get)
    m, out, running = len(order), {}, 0.0
    for i, k in enumerate(order):
        running = max(running, min(1.0, (m - i) * pvals[k]))
        out[k] = running
    return out


def main() -> None:
    out_dir = r.OUT
    models = {}
    for name, spec in r.MODEL_SPECS.items():
        f = out_dir / f"items-{spec['dir']}.npz"
        if f.exists():
            models[name] = dict(np.load(f))
    if REFERENCE not in models:
        raise SystemExit(f"reference {REFERENCE} missing")
    keys = sorted(models[REFERENCE])
    table = {}
    for key in keys:
        for metric in metric_values(models[REFERENCE], key):
            row = f"{key}:{metric}"
            idx = None
            ref = metric_values(models[REFERENCE], key)[metric]
            idx = boot_idx(len(ref), zlib.crc32(row.encode()))
            cells, pvals = {}, {}
            for name, items in models.items():
                if key not in items:
                    continue
                v = metric_values(items, key)[metric]
                means = v[idx].mean(1)
                cell = {"mean": float(v.mean()), "ci95": [float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))]}
                if name != REFERENCE:
                    d = (v - ref)[idx].mean(1)
                    cell["diff_vs_ref"] = float((v - ref).mean())
                    cell["diff_ci95"] = [float(np.percentile(d, 2.5)), float(np.percentile(d, 97.5))]
                    pvals[name] = float(min(1.0, 2 * min((d <= 0).mean(), (d >= 0).mean())))
                cells[name] = cell
            for name, p in holm(pvals).items():
                cells[name]["p_holm"] = p
            table[row] = cells
    (out_dir / "analysis.json").write_text(json.dumps({"reference": REFERENCE, "bootstrap": BOOT, "rows": table},
                                                      indent=1, ensure_ascii=False))
    for row, cells in table.items():
        print(row)
        for name, c in cells.items():
            extra = ""
            if "diff_vs_ref" in c:
                extra = f"  Δ {c['diff_vs_ref']:+.3f} [{c['diff_ci95'][0]:+.3f},{c['diff_ci95'][1]:+.3f}] p_holm {c['p_holm']:.3f}"
            print(f"   {name:34s} {c['mean']:.3f}{extra}")


if __name__ == "__main__":
    main()
