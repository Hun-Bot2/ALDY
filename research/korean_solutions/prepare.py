"""Turn collected posts into evaluation queries with leakage removed.

Each post → {analysis, code, label}. Removed from both channels: links, problem numbers/ids, the post title, contest
names, sections that restate the problem (문제/입력/출력/예제/제한 and English equivalents), block quotes, and
paragraphs that are mostly non-Korean prose (copied statements). Code: comments, includes, using/typedef lines removed
(same cleaning as encoder_choice T2). Output: private-learning/$KS_DIR/queries.jsonl (default korean-solutions-v1).
"""
import json, os, re, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "encoder_choice"))
from run_encoders_v2 import clean_code
PL = os.environ.get("ALDY_PL", "private-learning"); D = f"{PL}/{os.environ.get('KS_DIR', 'korean-solutions-v1')}"
STMT_HEAD = re.compile(r"^(알고리즘 분류|분류|태그|문제|문제 설명|입력|출력|예제|예제 입력|예제 출력|제한|제한 사항|입출력 예|힌트|problem|problem statement|statement|input|output|examples?|sample|constraints?|note|問題文|問題|入力|出力|入力例|出力例|制約|サンプル)(\b|$|\s)", re.I)
KEEP_HEAD = re.compile(r"(解説|解法|考察|方針|実装|コード|풀이|접근|아이디어|해설|설명|생각|정리|회고|시간 복잡도|복잡도|알고리즘|코드|solution|idea|approach)", re.I)
URL = re.compile(r"https?://\S+|\]\([^)]*\)"); IMG = re.compile(r"!\[[^\]]*\]\([^)]*\)")
IDS = re.compile(r"\b(\d{3,5}[A-Z]\d?|[a-z]{3}\d{3}_[a-z]|\d{4,5})\b|(?:Codeforces|CF)\s*(Round|Div)[^\n]*|(?:ABC|ARC|AGC)\s*\d+", re.I)
HANGUL = re.compile(r"[가-힣]")
PSEUDO_HEAD = re.compile(r"^\s*(?:\*\*|\[|【|<)?\s*(문제|문제 설명|입력|출력|예제 입력\s*\d*|예제 출력\s*\d*|예제|제한|제한 사항|힌트|알고리즘 분류|풀이|접근|접근 방법|아이디어|코드|정답 코드|소스 코드|問題文|入力|出力|入力例\s*\d*|出力例\s*\d*|制約|解説|考察|Problem|Input|Output|Constraints|Examples?|Solution|Approach|Code)\s*(?:\*\*|\]|】|>)?\s*:?\s*$", re.I | re.M)
STMT_PHRASE = re.compile(r"(주어진다|주어지며|작성하시오|구하시오|출력하시오|첫째 줄에|둘째 줄부터|다음 줄에|출력한다\.|입력으로 주어|与えられ|出力してください|求めてください|満たす|入力は以下|You are given|Print the|The first line|Each test contains|Input\s*The)", re.I)
STMT_DROPPED = [0, 0]
def split(body, lg="ko"):
    code = [clean_code(c) for c in re.findall(r"```[^\n]*\n(.*?)```", body, re.S)]
    text = re.sub(r"```.*?```", "\n", body, flags=re.S); text = IMG.sub(" ", text)
    text = PSEUDO_HEAD.sub(lambda m: "\n# " + m.group(1) + "\n", text)
    out, skip = [], False
    for block in re.split(r"\n(?=#+\s)", text):
        head = re.match(r"#+\s*(.*)", block)
        if head:
            h = head.group(1).strip().strip("*[]# ")
            skip = bool(STMT_HEAD.match(h)) and not KEEP_HEAD.search(h)
            block = block[head.end():]
        if skip: continue
        for para in re.split(r"\n\s*\n", block):
            if para.lstrip().startswith(">") or para.lstrip().startswith("|"): continue
            p = para.strip()
            if not p: continue
            if lg == "ko" and len(p) > 60 and len(HANGUL.findall(p)) / max(1, len(re.findall(r"[A-Za-z가-힣]", p))) < 0.2: continue
            STMT_DROPPED[1] += 1
            if STMT_PHRASE.search(p) or re.search(r"알고리즘 분류|분류\s*:|solved\.?ac|태그\s*:|난이도\s*:|(?:Silver|Gold|Bronze|Platinum|실버|골드|브론즈|플래티넘)\s*[IV1-5]\b|\[[가-힣 ]+\s*$", p, re.I): STMT_DROPPED[0] += 1; continue
            out.append(p)
    return "\n".join(out), max(code, key=len) if code else ""
def scrub(s, title):
    s = URL.sub(" ", s)
    for w in re.findall(r"[^\s\[\]()|:-]{2,}", title or ""):
        if not HANGUL.search(w) or len(w) >= 3: s = s.replace(w, " ")
    return re.sub(r"[ \t]+", " ", IDS.sub(" ", s)).strip()
rows = [dict(json.loads(l), source="velog", lang="ko") for l in open(f"{D}/posts.jsonl")]
if os.path.exists(f"{D}/posts-web.jsonl"): rows += [json.loads(l) for l in open(f"{D}/posts-web.jsonl")]
seen, out = set(), []
for r in rows:
    if not r.get("usable"): continue
    lg0 = r.get("lang") or "ko"; analysis, code = split(r["body"], lg0)
    analysis = scrub(analysis, r["title"]); code = re.sub(r"https?://\S+", " ", code)
    lg = "ko" if len(HANGUL.findall(analysis)) >= 80 else "ja" if len(re.findall(r"[ぁ-んァ-ン]", analysis)) >= 40 else "en"
    prose = len(HANGUL.findall(analysis)) if lg == "ko" else len(re.findall(r"[ぁ-んァ-ン一-龥]", analysis)) if lg == "ja" else len(analysis.split())
    if prose < 80 or len(code) < 80: continue
    out.append({"post_id": r["post_id"], "author": r["author"], "label": r["problem_keys"][0], "platform": r["problem_keys"][0].split(":")[0], "lang": lg, "source": r.get("source"), "url": r["url"],
                "analysis": analysis[:4000], "code": code[:8000]})
with open(f"{D}/queries.jsonl", "w") as f:
    for q in out: f.write(json.dumps(q, ensure_ascii=False) + "\n")
from collections import Counter
print(f"statement-like paragraphs removed: {STMT_DROPPED[0]} of {STMT_DROPPED[1]} kept-candidate paragraphs")
print(len(out), "queries", Counter((q["platform"], q["lang"]) for q in out), "authors", len({q["author"] for q in out}), "distinct problems", len({q["label"] for q in out}))
