"""Coding test ranges outside Korea, each on its own judge's scale (never mixed into the Korean band).
Japan: E869120's prep list (jp-e869120-100.txt, AtCoder tasks) on AtCoder Problems difficulty from catalog-v4.
US: NeetCode lists vs problems asked at big tech (Google, Meta, Amazon, Microsoft, Apple; last six months) on
zerotrac's LeetCode contest rating, and LeetCode Easy/Medium/Hard shares.
Usage: python3 -I measure_jp_us.py <zerotrac/leetcode_problem_rating clone> <neetcode-gh/leetcode clone>
       <liquidslr/leetcode-company-wise-problems clone>   (writes results-jp-us.json here)
"""
import csv, json, os, random, sqlite3, statistics as st, sys
zt, nc, cw = sys.argv[1:4]; here = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(here, "../../private-learning/mastery/catalog-v4/catalog-v4.sqlite3")
q = lambda v, p: v[int(len(v) * p)]
keys = [k for line in open(f"{here}/jp-e869120-100.txt") if not line.startswith("#") for k in line.split()]
con = sqlite3.connect(DB)
jp = sorted(r[0] for r in con.execute(f"select difficulty_value from problems where difficulty_kind='atc_irt' and problem_key in ({','.join('?' * len(keys))})", [f"atcoder:{k}" for k in keys]))
z = {r["TitleSlug"]: r["Rating"] for r in json.load(open(f"{zt}/data.json"))}
ncl = json.load(open(f"{nc}/.problemSiteData.json"))
def lc(items):
    r = sorted(z[s] for _, s in items if s in z); n = len(items)
    return {"n": n, "easy_medium_hard": [sum(d == x for d, _ in items) / n for x in ("EASY", "MEDIUM", "HARD")],
            "rated": len(r), "median": st.median(r) if r else None, "p10": q(r, .1) if r else None, "p90": q(r, .9) if r else None}, r
res = {"japan": {"list": "E869120 精選100問 (AtCoder tasks)", "tasks": len(keys), "rated": len(jp), "median": st.median(jp), "p10": q(jp, .1), "p90": q(jp, .9),
                 "colours": {"gray": sum(x < 400 for x in jp), "brown": sum(400 <= x < 800 for x in jp), "green": sum(800 <= x < 1200 for x in jp),
                             "cyan": sum(1200 <= x < 1600 for x in jp), "blue_plus": sum(x >= 1600 for x in jp)}}, "us": {}}
res["us"]["neetcode_all"], A = lc([(p["difficulty"].upper(), p["link"].strip("/")) for p in ncl])
res["us"]["neetcode150"], _ = lc([(p["difficulty"].upper(), p["link"].strip("/")) for p in ncl if p.get("neetcode150")])
seen = {}
for co in ("Google", "Meta", "Amazon", "Microsoft", "Apple"):
    rows = [(r["Difficulty"], r["Link"].rstrip("/").split("/")[-1]) for r in csv.DictReader(open(f"{cw}/{co}/3. Six Months.csv"))]
    res["us"][co], _ = lc(rows); seen.update({s: d for d, s in rows})
res["us"]["bigtech_union"], B = lc([(d, s) for s, d in seen.items()])
rng = random.Random(1)
diff = sorted(st.median([rng.choice(B) for _ in B]) - st.median([rng.choice(A) for _ in A]) for _ in range(4000))
res["us"]["shift_bigtech_minus_neetcode"] = {"median": st.median(B) - st.median(A), "ci95": [diff[100], diff[3899]]}
json.dump(res, open(f"{here}/results-jp-us.json", "w"), indent=1)
print(json.dumps({"japan": {k: res["japan"][k] for k in ("rated", "median", "p10", "p90")}, "us_shift": res["us"]["shift_bigtech_minus_neetcode"]}))
