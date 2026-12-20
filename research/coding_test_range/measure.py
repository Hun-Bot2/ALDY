"""Coding test range check: solved.ac levels of coding-test problem lists vs the app's band Silver III (8) - Platinum IV (17).
Levels come from the solved.ac snapshot in github.com/tony9402/baekjoon (scripts/database.json, kept up to date by the
repo's auto-update workflow; clone of 2026-12-19). Lists: Baekjoon's official Samsung SW test workbook (1152) and the
tony9402 "코딩테스트 대비 문제집" (all problems, and those marked recommended).
Usage: python3 -I measure.py <path to tony9402/baekjoon clone>   (writes results.json here)
"""
import csv, glob, json, os, statistics as st, sys
repo = sys.argv[1]; here = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(f"{repo}/scripts/database.json"))
ids = json.load(open(f"{here}/samsung-workbook-1152.json"))["problem_ids"]
LO, HI = 8, 17
def summ(v):
    v = sorted(v); n = len(v)
    return {"n": n, "median": st.median(v), "p10": v[n // 10], "p90": v[n * 9 // 10], "min": v[0], "max": v[-1],
            "in_band": sum(LO <= l <= HI for l in v) / n, "below": sum(l < LO for l in v) / n, "above": sum(l > HI for l in v) / n,
            "counts": {str(l): v.count(l) for l in sorted(set(v))}}
sam = [d[str(i)]["level"] for i in ids if str(i) in d]
allp, rec = [], []
for f in glob.glob(f"{repo}/algorithms/*/list.md"):
    for row in csv.reader(open(f)):
        if len(row) >= 2 and row[1].isdigit() and row[1] in d:
            allp.append(d[row[1]]["level"]); rec += [d[row[1]]["level"]] if row[0] == "1" else []
res = {"band": [LO, HI], "samsung_1152": {**summ(sam), "missing_ids": [i for i in ids if str(i) not in d]},
       "tony9402_all": summ(allp), "tony9402_recommended": summ(rec)}
json.dump(res, open(f"{here}/results.json", "w"), indent=1)
for k in ("samsung_1152", "tony9402_all", "tony9402_recommended"):
    r = res[k]; print(k, r["n"], "median", r["median"], "p10", r["p10"], "p90", r["p90"], f"in {r['in_band']:.0%} below {r['below']:.0%} above {r['above']:.0%}")
