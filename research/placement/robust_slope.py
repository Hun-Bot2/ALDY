#!/usr/bin/env python3
"""Which slope should the app estimate with while the true slope is unknown? (uses error_check.simulate)

True slope a_true in {0.3, 0.41, 0.47, 0.6, 0.8, 1.0}; the app estimates with a_est in {0.3 … 1.0}. Share within ±2
levels after 5 and 8 problems, survey sd 2 and 4, 4,000 learners per cell, seeded.
Usage: .venv/bin/python research/placement/robust_slope.py  (writes robust_slope.json)
"""
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
from error_check import simulate, shares

TRUE, EST = (0.3, 0.41, 0.47, 0.6, 0.8, 1.0), (0.3, 0.4, 0.45, 0.5, 0.6, 0.8, 1.0)
rng = np.random.default_rng(20261221)
rows = []
for sd_e in (2.0, 4.0):
    for a_t in TRUE:
        for a_e in EST:
            th, mm = simulate(rng, a_t, a_e, sd_e)
            k, n = shares(th, mm)
            rows.append({"survey_sd": sd_e, "a_true": a_t, "a_est": a_e, "n5": round(k[5] / n, 3), "n8": round(k[8] / n, 3)})
Path(__file__).with_name("robust_slope.json").write_text(json.dumps(rows, indent=1) + "\n")
for sd_e in (2.0, 4.0):
    print(f"survey sd {sd_e}: share after 8 (rows a_true, columns a_est)")
    print("        " + " ".join(f"{e:>5}" for e in EST))
    for a_t in TRUE:
        print(f"  {a_t:<5} " + " ".join(f"{r['n8']:5.2f}" for r in rows if r['survey_sd'] == sd_e and r['a_true'] == a_t))
    print("  worst " + " ".join(f"{min(r['n8'] for r in rows if r['survey_sd'] == sd_e and r['a_est'] == e):5.2f}" for e in EST))
