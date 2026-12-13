"""Maintainer tool: write manifest.jsonl from the private evaluation sets (velog posts that became scored items).

Only the post URL, its velog id, the problem key and the set name are written; no text from the post.
Usage: python3 build_manifest.py <out manifest.jsonl> <set name>=<dir with queries.jsonl>=<items.json> ...
"""
import json, sys
out = open(sys.argv[1], "w"); n = 0
for spec in sys.argv[2:]:
    name, d, items = spec.split("=")
    scored = {i["post_id"] for i in json.load(open(items))}
    for q in map(json.loads, open(f"{d}/queries.jsonl")):
        if q.get("source") != "velog" or q["post_id"] not in scored: continue
        out.write(json.dumps({"set": name, "post_id": q["post_id"], "url": q["url"], "label": q["label"], "platform": q["platform"]}, ensure_ascii=False) + "\n"); n += 1
print(n, "rows")
