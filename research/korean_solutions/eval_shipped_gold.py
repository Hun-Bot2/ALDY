"""Gold concepts for the shipped-suggester check: official-tag concepts per post (Codeforces via the catalog crosswalk,
Baekjoon via solvedac-tag-map.v2). Usage: python3 eval_shipped_gold.py <korean-solutions-v1 dir> <catalog sqlite> <tag map> <out.json>"""
import json, sqlite3, sys
D, CAT, MAP, OUT = sys.argv[1:5]
GENERIC = {"implementation", "search-enumeration", "constructive", "sorting", "string-processing", "arrays-hashing"}
Q = [json.loads(l) for l in open(f"{D}/queries.jsonl")]
con = sqlite3.connect(f"file:{CAT}?mode=ro", uri=True)
cfmap, bojmap = {}, {}
for t, c in con.execute("select native_tag, concept_id from concept_map where platform='codeforces' and evidence_status in ('approved','ai_reviewed')"): cfmap.setdefault(t, set()).add(c)
for m in json.load(open(MAP))["mappings"]: bojmap.setdefault(m["native_tag"], set()).add(m["concept_id"])
bt = json.load(open(f"{D}/boj-tags.json"))
items = []
for q in Q:
    if q["platform"] == "codeforces":
        tags = [t for (t,) in con.execute("select native_tag from problem_tags where problem_key=?", (q["label"],))]
        g = {c for t in tags for c in cfmap.get(t, ())}
    elif q["platform"] == "baekjoon":
        g = {c for t in bt.get(q["label"].split(":")[1], {}).get("tags", []) for c in bojmap.get(t, ())}
    else:
        continue
    if g: items.append(dict(post_id=q["post_id"], memo=q["analysis"], code=q["code"], gold=sorted(g), core=sorted(g - GENERIC), author=q["author"], platform=q["platform"],
                            label=q["label"], level=bt.get(q["label"].split(":")[1], {}).get("level") if q["platform"] == "baekjoon" else None))
json.dump(items, open(OUT, "w"), ensure_ascii=False)
print(len(items), "A", sum(len(x["core"]) == 1 for x in items), "B", sum(len(x["core"]) >= 2 for x in items), "generic-only", sum(not x["core"] for x in items))
