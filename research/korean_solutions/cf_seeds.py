# Seeds for the goal simulation from denkCF/UsersCodeforcesSubmissionsEnd2024 (CC BY 4.0, anonymized handles).
# For each user: accepted problems before START (last 40), and the rating at their last submission before START.
# Picks 200 users with >= 30 accepted problems before START, rating 1000-2400, active in the 60 days before START,
# spread evenly over rating (sorted by rating, every k-th). Output never leaves private scratch.
import csv, json, sys, datetime
src, out, start = sys.argv[1], sys.argv[2], sys.argv[3]
T = int(datetime.datetime.fromisoformat(start + "T00:00:00+00:00").timestamp())
users = {}
with open(src, newline="") as f:
    r = csv.reader(f); next(r)
    for h, rating, _pr, task, verdict, t in r:
        t = int(t)
        if t >= T: continue
        u = users.setdefault(h, {"ok": {}, "rt": None, "last": 0})
        if t > u["last"]:
            u["last"] = t
            if rating: u["rt"] = float(rating)
        if verdict == "OK" and (task not in u["ok"] or u["ok"][task] > t): u["ok"][task] = t
pool = [(h, u) for h, u in users.items() if len(u["ok"]) >= 30 and u["rt"] and 1000 <= u["rt"] <= 2400 and T - u["last"] <= 60 * 86400]
pool.sort(key=lambda x: (x[1]["rt"], x[0]))
k = max(1, len(pool) // 200); pick = pool[::k][:200]
res = []
for i, (h, u) in enumerate(pick):
    solves = sorted(u["ok"].items(), key=lambda x: x[1])[-40:]
    day = lambda t: datetime.datetime.fromtimestamp(t, datetime.timezone.utc).date().isoformat()
    res.append({"learner": f"C{i+1:03d}", "rating": round(u["rt"]), "solves": [{"key": "codeforces:" + p, "on": day(t)} for p, t in solves]})
json.dump(res, open(out, "w"))
print(len(users), "users before start;", len(pool), "eligible;", len(res), "picked; ratings", res[0]["rating"], "..", res[-1]["rating"])
