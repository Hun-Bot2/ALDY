"""README figures, drawn from research/evidence/viz/*.json only. Static SVG (GitHub READMEs run no scripts).

Style: white background, hatched bars, thin lines, minimal icons. Factor colours and names are the app's own
(desktop/ui/recommendation/model.ts `terms`, engine-1 `studyLabels`, G factor; locales/{en,ja}.json).
Bar lengths are linear in the plotted value.

Usage: python3 research/evidence/figures.py   -> docs/assets/evidence/<figure>-<lang>-light.svg (5 figures x ko, en, ja)
"""
import json, math, os
from decimal import Decimal, ROUND_HALF_UP
from html import escape

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "docs", "assets", "evidence")
V = {n[:-5]: json.load(open(os.path.join(HERE, "viz", n), encoding="utf-8")) for n in os.listdir(os.path.join(HERE, "viz")) if n.endswith(".json")}
LANGS = ("ko", "en", "ja")
W, X0, X1 = 1080, 38, 1042
INK, INK2, RULE, GRID = "#191919", "#666666", "#C2C2C2", "#E7E7E7"
HAND = "Comic Neue, Comic Sans MS, Noto Sans, Noto Sans KR, Noto Sans JP, Apple SD Gothic Neo, Hiragino Sans, sans-serif"
SANS = "Noto Sans, Noto Sans KR, Noto Sans JP, Apple SD Gothic Neo, Hiragino Sans, Arial, sans-serif"
NEUTRAL = "#858585"

# The app's factor colours (model.ts: D, I, C, F, K terms; G factor).
COLOR = {"D": "#4E79A7", "I": "#F28E2B", "C": "#E15759", "F": "#76B7B2", "K": "#59A14F", "G": "#B07AA1"}
# engine-1 labels: D, I from model.ts terms (+ locales); C, F, K from model.ts studyLabels; G from the G factor (+ locales).
NAME = {
    "ko": {"D": "난이도 적합도", "I": "정보량 기준", "C": "학습 필요성", "F": "명시적 복습 필요", "K": "기록과의 개념 연결", "G": "목표 대회 대비 부족 개념"},
    "en": {"D": "Difficulty fit", "I": "Information criterion", "C": "Learning need", "F": "Explicit review need", "K": "Concept link to records", "G": "Concepts short of the goal contest"},
    "ja": {"D": "難易度の適合度", "I": "情報量の基準", "C": "学習の必要性", "F": "明示的な復習の必要", "K": "記録との概念のつながり", "G": "目標コンテストに対して不足している概念"},
}


def r3(x):
    return str(Decimal(str(x)).quantize(Decimal("0.001"), ROUND_HALF_UP))


def r1(x):
    return str(Decimal(str(x)).quantize(Decimal("0.1"), ROUND_HALF_UP))


def tw(text, size):
    """approximate rendered width: CJK ~1.0 em, Latin ~0.56 em"""
    return sum(size * (1.0 if ord(ch) > 0x2E80 else 0.56) for ch in str(text))


def tint(hex_, k=0.72):
    r, g, b = (int(hex_[i:i + 2], 16) for i in (1, 3, 5))
    return "#%02X%02X%02X" % tuple(round(c + (255 - c) * k) for c in (r, g, b))


class Svg:
    def __init__(s, h, title):
        s.h, s.title, s.parts, s.pats = h, title, [], {}

    def add(s, x):
        s.parts.append(x)

    def text(s, x, y, t, size=15, color=INK2, weight=400, anchor="start", font=SANS):
        s.add(f'<text x="{x:.1f}" y="{y:.1f}" font-family="{font}" font-size="{size}" font-weight="{weight}" fill="{color}" text-anchor="{anchor}">{escape(str(t))}</text>')

    def fit(s, x, y, t, width, size=15, color=INK2, min_size=11, anchor="start"):
        """one line, shrunk to width; else two lines at min_size"""
        while size > min_size and tw(t, size) > width:
            size -= 0.5
        if tw(t, size) <= width:
            return s.text(x, y, t, size, color, anchor=anchor)
        words, cut = t.split(" ") if " " in t else list(t), None
        sep = " " if " " in t else ""
        for i in range(len(words), 0, -1):
            if tw(sep.join(words[:i]), size) <= width:
                cut = i
                break
        s.text(x, y, sep.join(words[:cut]), size, color, anchor=anchor)
        s.text(x, y + size + 3, sep.join(words[cut:]), size, color, anchor=anchor)

    def rule(s, y, x0=X0, x1=X1):
        s.add(f'<path d="M{x0} {y} C{x0 + (x1 - x0) * .32:.2f} {y + 1.8:.2f} {x0 + (x1 - x0) * .68:.2f} {y - 1.8:.2f} {x1} {y}" stroke="{RULE}" stroke-width="1.05" fill="none"/>')

    def line(s, x1, y1, x2, y2, color=GRID, width=1):
        s.add(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{color}" stroke-width="{width}"/>')

    def hatch(s, color, light=False):
        pid = "h" + color[1:] + ("l" if light else "")
        if pid not in s.pats:
            stroke_op = "0.45" if light else "0.82"
            s.pats[pid] = (f'<pattern id="{pid}" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="{tint(color, 0.86 if light else 0.72)}"/>'
                           f'<path d="M-2 2 L2 -2 M-1 9 Q3 5 9 -1 M6 10 L10 6" stroke="{color}" stroke-width="1.15" stroke-opacity="{stroke_op}" fill="none" stroke-linecap="round"/></pattern>')
        return f"url(#{pid})"

    def bar(s, x, y, w, h, color, light=False):
        if w <= 0:
            return
        s.add(f'<rect x="{x:.2f}" y="{y:.1f}" width="{w:.2f}" height="{h}" fill="{s.hatch(color, light)}" stroke="{color}" stroke-width="1" stroke-opacity="{0.5 if light else 0.85}"/>')

    def swatch(s, x, y, color):
        s.add(f'<rect x="{x}" y="{y - 12}" width="15" height="15" fill="{s.hatch(color)}" stroke="{color}" stroke-width="1"/>')

    def icon(s, x, y, d, scale=1.6667, width=1.4):
        s.add(f'<g transform="translate({x} {y}) scale({scale})"><path d="{d}" fill="none" stroke="{INK}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/></g>')

    def arrow(s, x1, y, x2):
        s.add(f'<path d="M{x1} {y} C{x1 + (x2 - x1) * .33:.2f} {y + 2.8} {x1 + (x2 - x1) * .67:.2f} {y - 2.8} {x2} {y}" stroke="{INK}" stroke-width="1.75" fill="none" stroke-linecap="round" marker-end="url(#arrow)"/>')

    def title_(s, t):
        s.text(X0, 43, t, 28, INK, 700, font=HAND)
        s.rule(60)

    def render(s):
        head = (f'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{s.h}" viewBox="0 0 {W} {s.h}" role="img" aria-label="{escape(s.title)}">'
                f'<title>{escape(s.title)}</title><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
                f'<path d="M1 1 L9 5 L1 9" fill="none" stroke="{INK}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker>{"".join(s.pats.values())}</defs>'
                f'<rect width="{W}" height="{s.h}" fill="#FFFFFF"/>')
        return head + "".join(s.parts) + "</svg>\n"


ICON = {
    "doc": "M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6",
    "tag": "M3 4h9l9 9-8 8-10-10z M7.5 8h.1",
    "chart": "M3 3v18h18 M7 16l5-6 4 3 5-8",
    "filter": "M3 4h18l-7 8v6l-4 2v-8z",
    "calc": "M5 3h14v18H5z M8 7h8 M8 12h1 M15 12h1 M8 16h1 M15 16h1",
    "list": "M8 5h13 M8 12h13 M8 19h13 M3 5h1 M3 12h1 M3 19h1",
    "clock": "M12 3a9 9 0 1 0 .01 0z M12 7v5l3 2",
    "chip": "M7 7h10v10H7z M10 3v4 M14 3v4 M10 17v4 M14 17v4 M3 10h4 M3 14h4 M17 10h4 M17 14h4",
}

T = {
    "mechanism": {
        "ko": dict(title="추천 방식", steps=[("doc", "풀이 기록", "해결한 문제"), ("tag", "개념", "메모 태그·문제 태그"), ("chart", "실력 추정", "숙련도·풀 확률"),
                                          ("filter", "후보 필터", "미해결·30일 내 미추천"), ("calc", "점수", "기준별 가중합"), ("list", "순위", "추천 문제·이유")],
                   weights="기준별 가중치", note="G는 설문에 목표 레이팅과 날짜가 있을 때만 더함 · 가중치는 직접 정한 값 · 각 기준 0–1 · 최대 점수 1.50, G가 있으면 2.00"),
        "en": dict(title="How picks are scored", steps=[("doc", "Solve records", "Solved problems"), ("tag", "Concepts", "Memo tags · problem tags"), ("chart", "Ability", "Mastery · solve chance"),
                                                     ("filter", "Filter", "Unsolved · 30-day cooldown"), ("calc", "Score", "Weighted sum"), ("list", "Rank", "Picks · reasons")],
                   weights="Criterion weights", note="G is added only when the survey has a target rating and date · weights are set by hand · each criterion is 0–1 · maximum score 1.50, or 2.00 with G"),
        "ja": dict(title="推薦の仕組み", steps=[("doc", "解答記録", "解いた問題"), ("tag", "概念", "メモのタグ・問題のタグ"), ("chart", "実力推定", "習熟度・正解確率"),
                                           ("filter", "候補の絞り込み", "未解決・30日以内に未推薦"), ("calc", "スコア", "基準の加重和"), ("list", "順位", "推薦問題・理由")],
                   weights="基準別の重み", note="G はアンケートに目標レーティングと日付がある場合のみ加算 · 重みは手動設定 · 各基準 0–1 · 最大スコア 1.50、G ありで 2.00"),
    },
    "why": {
        "ko": dict(title="왜 이 문제인가", sub="예상 풀 확률 (풀이 기록과 레이팅으로 추정) · 목표 70%에 가까울수록 난이도 적합도(가중치 0.5)가 높습니다",
                   target="목표 {t}%", r1="1위 · 오늘의 추천", r2="2–16위 ({n}개)", eg="예: ", gap="목표와 {d}%p 차이",
                   foot="앱이 {date}에 저장한 추천 · 후보 16개"),
        "en": dict(title="Why this problem", sub="Estimated solve chance (from your solves and rating) · the closer to the 70% target, the higher the difficulty fit (weight 0.5)",
                   target="Target {t}%", r1="Rank 1 · today's pick", r2="Ranks 2–16 ({n})", eg="e.g. ", gap="{d} points from target",
                   foot="A pick the app saved on {date} · 16 candidates"),
        "ja": dict(title="なぜこの問題か", sub="推定正解確率（解答記録とレーティングから推定）· 目標70%に近いほど難易度の適合度（重み0.5）が高くなります",
                   target="目標 {t}%", r1="1位 · 今日の推薦", r2="2–16位（{n}件）", eg="例: ", gap="目標との差 {d} ポイント",
                   foot="アプリが {date} に保存した推薦 · 候補16件"),
    },
    "concept": {
        "ko": dict(title="풀이 저장 시 개념 태그 제안", steps=[("doc", "풀이 저장", "메모·코드"), ("tag", "태그 5개 제안", "이 단계를 측정"), ("list", "태그 선택", "기록에 저장"), ("chart", "다음 추천", "아래 기준에 반영")],
                   big="정답 개념이 제안 태그 5개 안에 든 비율", ci="95% 신뢰구간 {a}–{b}% (작성자 단위 부트스트랩)",
                   foot="공개 풀이 글 97개 (핵심 개념 1개, 백준 문제, 규칙 고정 후 수집)", ref="정답: 문제의 solved.ac 공식 태그를 ALDY 개념으로 바꾼 값",
                   uses="저장한 태그가 다음 추천에 쓰이는 곳", eg="{date} 추천의 실제 값",
                   cards=[("개념별 숙련도", "개념마다 0–1로 계산", "{c}: 1회 해결 → {m}"), ("C 학습 필요성 · 0.2", "많이 푼 개념일수록 내려감", "{c} 후보: {cv}"),
                          ("K 기록과의 개념 연결 · 0.2", "기록에 있는 개념의 후보가 올라감", "{c} 후보: {kv}")]),
        "en": dict(title="Concept tags suggested when you save", steps=[("doc", "Save a solve", "memo · code"), ("tag", "5 tags suggested", "measured here"), ("list", "You pick tags", "saved to your log"), ("chart", "Next picks", "used as below")],
                   big="Right concept among the 5 suggested tags", ci="95% CI {a}–{b}% (author-level bootstrap)",
                   foot="97 public solution posts (one core concept, Baekjoon problems, collected after the rules were frozen)", ref="Reference: the problem's official solved.ac tags, mapped to ALDY concepts",
                   uses="Where your saved tags are used in the next picks", eg="actual values from the {date} pick",
                   cards=[("Concept mastery", "0–1 for each concept", "{c}: 1 solve → {m}"), ("C Learning need · 0.2", "drops as you solve a concept more", "{c} candidate: {cv}"),
                          ("K Concept link to records · 0.2", "rises for candidates with your concepts", "{c} candidate: {kv}")]),
        "ja": dict(title="解答保存時の概念タグ提案", steps=[("doc", "解答を保存", "メモ・コード"), ("tag", "タグを5件提案", "ここを測定"), ("list", "タグを選ぶ", "記録に保存"), ("chart", "次の推薦", "下の基準に反映")],
                   big="正解の概念が提案タグ5件に入った割合", ci="95%信頼区間 {a}–{b}%（著者単位のブートストラップ）",
                   foot="公開解答記事97件（核心概念1つ、Baekjoon の問題、ルール固定後に収集）", ref="正解: 問題の solved.ac 公式タグを ALDY の概念に変換したもの",
                   uses="保存したタグが次の推薦で使われるところ", eg="{date} の推薦の実際の値",
                   cards=[("概念ごとの習熟度", "概念ごとに 0–1 で計算", "{c}: 1回解いて → {m}"), ("C 学習の必要性 · 0.2", "多く解いた概念ほど下がる", "{c} の候補: {cv}"),
                          ("K 記録との概念のつながり · 0.2", "記録にある概念の候補が上がる", "{c} の候補: {kv}")]),
    },
    "retrieval": {
        "ko": dict(title="플랫폼 간 문제 추천", sub="상위 3개 Codeforces 후보 중 기준 문제와 핵심 개념이 같은 비율", aldy="engine-1 (Codeforces만)", rnd="무작위 (티어 중심 ±200)",
                   foot="백준 기준 문제 {n}개 → Codeforces · 기준 문제마다 해결 기록 1행 · 연구용 비교"),
        "en": dict(title="Cross-platform problem picks", sub="Share of the top 3 Codeforces candidates sharing the source problem's core concept", aldy="engine-1 (Codeforces only)", rnd="Random (tier centre ±200)",
                   foot="{n} Baekjoon source problems → Codeforces · one solve record per source · research comparison"),
        "ja": dict(title="プラットフォーム間の問題推薦", sub="上位3件の Codeforces 候補のうち基準問題と核心概念が同じ割合", aldy="engine-1（Codeforces のみ）", rnd="ランダム（ティア中心 ±200）",
                   foot="Baekjoon の基準問題 {n}件 → Codeforces · 基準問題ごとに解答記録1行 · 研究用の比較"),
    },
    "perf": {
        "ko": dict(title="추천 계산 시간", a="추천 1회 전체", a2="중앙값 · p90 {p} s", b="엔진 점수 계산", b2="첫 호출 중앙값", c="개념 제안 1건", c2="중앙값 · 규칙 기반",
                   foot="{m} · 새 프로세스에서 {n}회 · 학습 기록 {r}건, 카탈로그 {k}문제"),
        "en": dict(title="Computation time", a="One full pick", a2="Median · p90 {p} s", b="Engine scoring", b2="First-call median", c="One concept suggestion", c2="Median · rule-based",
                   foot="{m} · {n} fresh-process runs · {r} solve records, {k} catalog problems"),
        "ja": dict(title="推薦の計算時間", a="推薦1回の全体", a2="中央値 · p90 {p} s", b="エンジンのスコア計算", b2="初回呼び出しの中央値", c="概念提案1件", c2="中央値 · ルールベース",
                   foot="{m} · 新規プロセスで{n}回 · 解答記録{r}件、カタログ{k}問"),
    },
}


def mechanism(lang):
    t, w = T["mechanism"][lang], V["why-this-problem"]["pick"]["components"]
    s = Svg(360, t["title"])
    s.title_(t["title"])
    step = (X1 - X0) / 6
    for i, (ic, a, b) in enumerate(t["steps"]):
        cx = X0 + step * (i + .5)
        s.icon(cx - 20, 84, ICON[ic])
        s.text(cx, 153, a, 19, INK, 700, "middle", HAND)
        s.fit(cx, 179, b, step - 10, 13, min_size=12.5, anchor="middle")
        if i < 5:
            s.arrow(cx + 38, 106, cx + step - 38)
    s.rule(205)
    s.text(X0, 234, t["weights"], 17, INK, 700)
    s.text(X1, 234, "S = Σ w × f", 19, INK2, 500, "end")
    weights = {k: w[k]["weight"] for k in "DIKCF"}
    weights["G"] = V["goal-component"].get("weight", 0.5) if isinstance(V.get("goal-component"), dict) else 0.5
    col = (X1 - X0) / 6
    for i, k in enumerate("DICFKG"):
        x = X0 + col * i
        s.text(x, 271, k, 22, COLOR[k], 700)
        s.text(x + 30, 271, f"{weights[k]:.1f}", 23, INK, 700)
        s.fit(x, 296, NAME[lang][k], col - 12, 15, min_size=13.5)
    s.fit(X0, 342, t["note"], X1 - X0, 14)
    return s


def why(lang):
    t, d = T["why"][lang], V["why-this-problem"]
    p, ru = d["pick"], d["runner_up"]
    tied = [c for c in d["candidates"] if c["score"] == ru["score"]]
    assert len(tied) == 15 and max(c["rank"] for c in tied) == 16 and len(d["candidates"]) == 16
    tau = d["learner_context"]["tau"]
    s = Svg(330, t["title"])
    s.title_(t["title"])
    s.fit(X0, 92, t["sub"], X1 - X0, 16)
    gx0, gx1 = 360, 1000
    X = lambda v: gx0 + (gx1 - gx0) * v
    for v in (0, .25, .5, .75, 1):
        s.line(X(v), 135, X(v), 262)
        s.line(X(v), 262, X(v), 267, INK2)
        s.text(X(v), 286, f"{int(v * 100)}%", 14, anchor="middle")
    s.line(gx0, 262, gx1, 262, RULE)
    s.add(f'<line x1="{X(tau):.1f}" y1="128" x2="{X(tau):.1f}" y2="262" stroke="{COLOR["D"]}" stroke-width="2" stroke-dasharray="6 5"/>')
    s.text(X(tau), 122, t["target"].format(t=round(tau * 100)), 15, COLOR["D"], 700, "middle")
    name = lambda r: {"atcoder": "AtCoder", "codeforces": "Codeforces"}[r["platform"]] + " " + r["problem_key"].split(":")[1].replace("_", " ").upper()
    rows = ((165, t["r1"], "", p, INK), (232, t["r2"].format(n=len(tied)), t["eg"], ru, NEUTRAL))
    for y, label, eg, r, color in rows:
        pr = r["solve_probability"]
        s.text(X0, y - 4, label, 18, INK, 700)
        s.text(X0, y + 19, eg + name(r), 15)
        gap = round(abs(pr - tau) * 100)
        s.add(f'<circle cx="{X(pr):.1f}" cy="{y}" r="8" fill="{tint(color, 0.55)}" stroke="{color}" stroke-width="2"/>')
        if gap >= 5:
            s.arrow(X(pr) + 10, y, X(tau) - 6)
            s.text((X(pr) + X(tau)) / 2, y + 24, t["gap"].format(d=gap), 14, INK2, anchor="middle")
            s.text(X(pr), y - 14, f"{round(pr * 100)}%", 16, INK, 700, "middle")
        else:
            s.text(X(pr) + 14, y + 6, f"{round(pr * 100)}%", 16, INK, 700)
            s.text(X(pr) + 14, y + 26, t["gap"].format(d=gap), 14, INK2)
    s.text(X0, 316, t["foot"].format(date=d["case_date"]), 14)
    return s


def concept(lang):
    t, c = T["concept"][lang], V["concept-suggest-v3"]
    h = next(r for r in c["data"] if r["set"] == "heldout-3")
    assert h["n_single_core"] == 97
    w = V["why-this-problem"]; ev = w["evidence_from_records"]; con = ev["concept"]
    assert w["pick"]["concepts"] == [con] and ev["concept_mastery"][con]["successes"] == 1
    vals = dict(c=con, m=f'{ev["concept_mastery"][con]["score"]:.2f}', cv=f'{w["pick"]["components"]["C"]["raw"]:.2f}', kv=f'{w["pick"]["components"]["K"]["raw"]:.2f}')
    s = Svg(560, t["title"])
    s.title_(t["title"])
    step = (X1 - X0) / 4
    for i, (ic, a, b) in enumerate(t["steps"]):
        cx = X0 + step * (i + .5)
        if i == 1:
            s.add(f'<rect x="{cx - 95:.1f}" y="74" width="190" height="118" rx="10" fill="none" stroke="{INK}" stroke-width="1.4" stroke-dasharray="5 4"/>')
        s.icon(cx - 20, 84, ICON[ic])
        s.text(cx, 153, a, 18, INK, 700, "middle", HAND)
        s.text(cx, 177, b, 14, INK if i == 1 else INK2, 700 if i == 1 else 400, "middle")
        if i < 3:
            s.arrow(cx + (103 if i == 1 else 40), 106, cx + step - (103 if i == 0 else 40))
    # where saved tags are used
    s.text(X0, 232, t["uses"], 17, INK, 700)
    s.text(X1, 232, t["eg"].format(date=w["case_date"]), 14, INK2, anchor="end")
    cw, gap = (X1 - X0 - 2 * 60) / 3, 60
    for i, ((head, body, ex), col) in enumerate(zip(t["cards"], (INK2, COLOR["C"], COLOR["K"]))):
        x = X0 + i * (cw + gap)
        s.add(f'<rect x="{x:.1f}" y="248" width="{cw:.1f}" height="104" rx="8" fill="none" stroke="{col}" stroke-width="1.4"/>')
        s.text(x + 16, 276, head, 16, col if i else INK, 700)
        s.fit(x + 16, 302, body, cw - 28, 14)
        s.text(x + 16, 336, ex.format(**vals), 16, INK, 700)
        if i < 2:
            s.arrow(x + cw + 8, 300, x + cw + gap - 8)
    s.rule(378)
    big = f'{r1(h["A_top5"] * 100)}%'
    s.fit(X0, 408, t["big"], 330, 15)
    s.text(X0, 470, big, 60, INK, 700, font=HAND)
    gx0, gx1 = 400, 990
    X = lambda v: gx0 + (gx1 - gx0) * v
    lo, hi = h["A_ci95"]
    s.text(gx0, 408, t["ci"].format(a=round(lo * 100), b=round(hi * 100)), 15)
    s.line(gx0, 450, gx1, 450, GRID)
    for v in (0, .25, .5, .75, 1):
        s.line(X(v), 472, X(v), 477, INK2)
        s.text(X(v), 496, f"{int(v * 100)}%", 14, anchor="middle")
    s.line(gx0, 472, gx1, 472, RULE)
    s.line(X(lo), 450, X(hi), 450, INK, 3)
    s.line(X(lo), 441, X(lo), 459, INK, 3)
    s.line(X(hi), 441, X(hi), 459, INK, 3)
    s.add(f'<circle cx="{X(h["A_top5"]):.1f}" cy="450" r="6" fill="{INK}"/>')
    s.text(X(h["A_top5"]), 432, big, 15, INK, 700, "middle")
    s.rule(512)
    s.fit(X0, 534, t["foot"], X1 - X0, 14)
    s.text(X0, 553, t["ref"], 13)
    return s


def retrieval(lang):
    t, rel = T["retrieval"][lang], V["related-v2"]
    d = {x["method"]: x for x in rel["data"]}
    e1, rnd = d["engine-1 (앱의 오늘의 추천)"], d["무작위 (같은 난이도대)"]
    s = Svg(275, t["title"])
    s.title_(t["title"])
    s.text(X0, 94, t["sub"], 17)
    gx0, gx1 = 348, 988
    X = lambda v: gx0 + (gx1 - gx0) * v
    for v in (0, .25, .5, .75, 1):
        s.line(X(v), 112, X(v), 210)
        s.text(X(v), 232, f"{int(v * 100)}%", 14, anchor="middle")
    s.line(gx0, 210, gx1, 210, RULE)
    for y, label, v, light in ((122, t["aldy"], e1["precision_at_3"], False), (170, t["rnd"], rnd["precision_at_3"], True)):
        s.text(X0, y + 21, label, 17, INK)
        s.bar(gx0, y, X(v) - gx0, 30, NEUTRAL, light)
        s.text(X(v) + 12, y + 22, f"{r1(v * 100)}%", 18, INK, 700)
    s.text(X0, 262, t["foot"].format(n=rel["n_sources"]), 14)
    return s


def perf(lang):
    t, lat = T["perf"][lang], V["latency"]
    ph = lat["cold_phases_ms"]
    s = Svg(270, t["title"])
    s.title_(t["title"])
    col = (X1 - X0) / 3
    cells = [("clock", t["a"], f'{r3(ph["total_ms"]["median"] / 1000)} s', t["a2"].format(p=r3(ph["total_ms"]["p90"] / 1000))),
             ("chip", t["b"], f'{r1(ph["engine_plan_ms"]["median"])} ms', t["b2"]),
             ("tag", t["c"], f'{lat["concept_suggestion_ms_per_solve"]["median"]:.2f} ms', t["c2"])]
    for i, (ic, a, big, b) in enumerate(cells):
        x = X0 + col * i + (0 if i == 0 else 24)
        if i:
            s.line(X0 + col * i, 82, X0 + col * i, 186, GRID)
        s.icon(x, 82, ICON[ic], 1.0, 1.6)
        s.text(x + 34, 101, a, 17, INK, 700)
        s.text(x, 160, big, 46, INK, 700, font=HAND)
        s.text(x, 182, b, 14)
    s.rule(205)
    s.fit(X0, 233, t["foot"].format(m=lat["machine"], n=lat["cold_phases_runs"], r=lat["learner_success_records"], k=f'{lat["catalog_problems_loaded"]:,}'), X1 - X0, 14)
    return s


# ---- Placement test (simulation): research/evidence/viz/placement.json from ALDY-Research research/placement/chart_data.py ----
APPS = V["placement"]["app_slope"]
SER = {"0.6": "#257DE0", "0.45": "#F47230", "0.3": "#00B894"}   # dataviz default slots 1-3, validated all-pairs; direct labels (relief)
N5, N8 = "#F47230", "#257DE0"
PT = {
    "ko": dict(acc="배치 테스트 정확도", acc_sub="실제 레벨 ±2 안으로 정해진 가상 학습자 비율 · 4,000명 · 음영 = 95% 신뢰구간",
               sd2="설문 티어가 실제와 ±2 이내로 다를 때", sd4="설문 티어가 실제와 ±4 이내로 다를 때", x="푼 문제 수", slope="실제 기울기 {a}",
               mn="최소 5", mx="최대 8", foot="시뮬레이션 · 브론즈 V – 플래티넘 I 학습자 · 앱은 기울기 0.45로 계산 · 설문 오차는 표준편차 2, 4",
               tier="티어별 정확도", tier_sub="실제 기울기 0.45, 설문 오차 ±2 · 선 = 95% 신뢰구간", t5="5문제 뒤", t8="8문제 뒤",
               tiers={"bronze": "브론즈", "silver": "실버", "gold": "골드", "platinum": "플래티넘"}, tfoot="시뮬레이션 · 가상 학습자 8,000명 (티어마다 약 2,000명)",
               curve="기울기에 따른 풀 확률", curve_sub="풀 확률 = 1 / (1 + e^(−기울기 × (실력 − 문제 레벨)))", cx="실력 − 문제 레벨", app="앱이 쓰는 0.45",
               real="Codeforces 기록으로 추정한 0.41–0.47", cfoot="계산값 · 0.41–0.47 = Codeforces 대회 기록 500만 건의 기울기 × 커뮤니티 표 (solved.ac 한 레벨 ≈ 92점)",
               rob="앱이 계산에 쓰는 기울기 비교 (0.40–0.70)", rob_sub="8문제 뒤 정확도 · 선 = Codeforces 연구로 추정한 실제 기울기 · 음영 = 95% 신뢰구간", rx="앱이 계산에 쓰는 기울기", rapp="앱이 쓰는 0.45", rreal="실제 {a} · {v}",
               rfoot="시뮬레이션 · 조건마다 80,000명 (같은 학습자·같은 답으로 비교) · 설문 오차 ±2"),
    "en": dict(acc="Placement test accuracy", acc_sub="Share of simulated learners placed within ±2 of their true level · 4,000 learners · band = 95% CI",
               sd2="Survey tier off by up to ±2", sd4="Survey tier off by up to ±4", x="Problems solved", slope="Real slope {a}",
               mn="min 5", mx="max 8", foot="Simulation · learners Bronze V – Platinum I · the app calculates with slope 0.45 · survey error SD 2 and 4",
               tier="Accuracy by tier", tier_sub="Real slope 0.45, survey error ±2 · line = 95% CI", t5="after 5", t8="after 8",
               tiers={"bronze": "Bronze", "silver": "Silver", "gold": "Gold", "platinum": "Platinum"}, tfoot="Simulation · 8,000 learners (about 2,000 per tier)",
               curve="Solve chance by slope", curve_sub="solve chance = 1 / (1 + e^(−slope × (skill − problem level)))", cx="skill − problem level", app="0.45 used by the app",
               real="0.41–0.47 estimated from Codeforces", cfoot="Calculated · 0.41–0.47 = slope from 5 million Codeforces contest records × community table (one solved.ac level ≈ 92 points)",
               rob="Comparing the slope the app calculates with (0.40–0.70)",
               rob_sub="Accuracy after 8 · line = real slope estimated from the Codeforces study · band = 95% CI",
               rx="slope the app calculates with", rapp="0.45 used by the app", rreal="real {a} · {v}",
               rfoot="Simulation · 80,000 learners per setting (same learners and answers for every value) · survey error ±2"),
    "ja": dict(acc="配置テストの精度", acc_sub="実際のレベル±2以内に決まった仮想学習者の割合 · 4,000人 · 帯 = 95%信頼区間",
               sd2="アンケートのティアが実際と±2以内で違うとき", sd4="アンケートのティアが実際と±4以内で違うとき", x="解いた問題数", slope="実際の傾き {a}",
               mn="最小 5", mx="最大 8", foot="シミュレーション · ブロンズV – プラチナIの学習者 · アプリは傾き0.45で計算 · アンケート誤差は標準偏差2と4",
               tier="ティア別の精度", tier_sub="実際の傾き0.45、アンケート誤差±2 · 線 = 95%信頼区間", t5="5問後", t8="8問後",
               tiers={"bronze": "ブロンズ", "silver": "シルバー", "gold": "ゴールド", "platinum": "プラチナ"}, tfoot="シミュレーション · 仮想学習者8,000人（ティアごとに約2,000人）",
               curve="傾きによる解ける確率", curve_sub="解ける確率 = 1 / (1 + e^(−傾き × (実力 − 問題レベル)))", cx="実力 − 問題レベル", app="アプリが使う0.45",
               real="Codeforcesの記録から推定した0.41–0.47", cfoot="計算値 · 0.41–0.47 = Codeforcesのコンテスト記録500万件の傾き × コミュニティの表（solved.acの1レベル ≈ 92点）",
               rob="アプリが計算に使う傾きの比較（0.40〜0.70）", rob_sub="8問後の精度 · 線 = Codeforcesの研究から推定した実際の傾き · 帯 = 95%信頼区間", rx="アプリが計算に使う傾き", rapp="アプリが使う0.45", rreal="実際 {a} · {v}",
               rfoot="シミュレーション · 条件ごとに80,000人（同じ学習者・同じ回答で比較） · アンケート誤差±2"),
}


def pct(v):
    return f"{round(v * 100)}%"


def dot(s, x, y, color, r=5):
    s.add(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{color}" stroke="#FFFFFF" stroke-width="2"/>')


def placement_accuracy(lang):
    t, P = PT[lang], V["placement"]
    s = Svg(606, t["acc"])
    s.title_(t["acc"])
    s.text(X0, 88, t["acc_sub"], 15)
    lo, hi, top, bot = 0.3, 1.0, 140, 470
    panels = [(2.0, t["sd2"], X0 + 46, X0 + 470), (4.0, t["sd4"], X0 + 574, X1 - 4)]
    for sd, label, px0, px1 in panels:
        X = lambda n: px0 + (px1 - px0) * n / 10
        Y = lambda v: bot - (bot - top) * (v - lo) / (hi - lo)
        s.text(px0, top - 18, label, 15, INK, 700)
        for g in (0.4, 0.6, 0.8, 1.0):
            s.line(px0, Y(g), px1, Y(g), GRID)
            s.text(px0 - 8, Y(g) + 5, pct(g), 13, INK2, anchor="end")
        for n in range(0, 11, 2):
            s.text(X(n), bot + 22, n, 13, INK2, anchor="middle")
        s.text((px0 + px1) / 2, bot + 44, t["x"], 13, INK2, anchor="middle")
        for n, lab in ((5, t["mn"]), (8, t["mx"])):
            s.add(f'<line x1="{X(n):.1f}" y1="{top - 4}" x2="{X(n):.1f}" y2="{bot}" stroke="{RULE}" stroke-width="1" stroke-dasharray="3 4"/>')
            s.text(X(n) + 4, top + 8, lab, 12, INK2)
        rows = [r for r in P["accuracy"] if r["survey_sd"] == sd]
        for r in rows:
            c = SER[str(r["a_true"])]
            up = " ".join(f"{X(n):.1f},{Y(p['ci95'][1]):.1f}" for n, p in enumerate(r["by_n"]))
            dn = " ".join(f"{X(n):.1f},{Y(p['ci95'][0]):.1f}" for n, p in reversed(list(enumerate(r["by_n"]))))
            s.add(f'<polygon points="{up} {dn}" fill="{c}" fill-opacity="0.16" stroke="none"/>')
        for r in rows:
            c = SER[str(r["a_true"])]
            pts = " ".join(f"{X(n):.1f},{Y(p['share']):.1f}" for n, p in enumerate(r["by_n"]))
            s.add(f'<polyline points="{pts}" fill="none" stroke="{c}" stroke-width="2" stroke-linejoin="round"/>')
            for n in (5, 8):
                p = r["by_n"][n]["share"]
                dot(s, X(n), Y(p), c, 4.5)
                s.text(X(n) + (-8 if n == 5 else 8), Y(p) - 9, pct(p), 13, INK, 600, anchor="end" if n == 5 else "start")
    # legend (direct names)
    lx = X0
    for a in ("0.6", "0.45", "0.3"):
        s.add(f'<line x1="{lx}" y1="{bot + 78}" x2="{lx + 22}" y2="{bot + 78}" stroke="{SER[a]}" stroke-width="3"/>')
        s.text(lx + 30, bot + 83, t["slope"].format(a=a), 14, INK)
        lx += 30 + tw(t["slope"].format(a=a), 14) + 34
    s.fit(X0, 588, t["foot"], X1 - X0, 13)
    return s


def placement_tiers(lang):
    t, P = PT[lang], V["placement"]
    s = Svg(420, t["tier"])
    s.title_(t["tier"])
    s.text(X0, 88, t["tier_sub"], 15)
    lo, hi, x0, x1 = 0.75, 0.90, X0 + 130, X1 - 20
    X = lambda v: x0 + (x1 - x0) * (v - lo) / (hi - lo)
    top = 124
    for g in (0.75, 0.8, 0.85, 0.9):
        s.line(X(g), top, X(g), top + 4 * 48, GRID)
        s.text(X(g), top + 4 * 48 + 20, pct(g), 13, INK2, anchor="middle")
    for i, r in enumerate(P["tiers"]):
        y = top + 24 + i * 48
        s.text(X0, y + 5, t["tiers"][r["tier"]], 15, INK, 600)
        for key, c in (("n5", N5), ("n8", N8)):
            p = r[key]
            s.add(f'<line x1="{X(p["ci95"][0]):.1f}" y1="{y}" x2="{X(p["ci95"][1]):.1f}" y2="{y}" stroke="{c}" stroke-width="2"/>')
            dot(s, X(p["share"]), y, c, 6)
            s.text(X(p["share"]), y - 12, pct(p["share"]), 13, INK, 600, anchor="middle")
    ly = top + 4 * 48 + 50
    for k, (lab, c) in enumerate(((t["t5"], N5), (t["t8"], N8))):
        lx = X0 + k * 160
        dot(s, lx + 6, ly - 5, c, 6)
        s.text(lx + 20, ly, lab, 14, INK)
    s.fit(X0, 402, t["tfoot"], X1 - X0, 13)
    return s


def solve_curve(lang):
    t = PT[lang]
    s = Svg(470, t["curve"])
    s.title_(t["curve"])
    s.text(X0, 88, t["curve_sub"], 15)
    x0, x1, top, bot = X0 + 46, X1 - 260, 120, 380
    X = lambda d: x0 + (x1 - x0) * (d + 8) / 16
    Y = lambda p: bot - (bot - top) * p
    sig = lambda a, d: 1 / (1 + math.exp(-a * d))
    for g in (0, .25, .5, .75, 1):
        s.line(x0, Y(g), x1, Y(g), GRID)
        s.text(x0 - 8, Y(g) + 5, pct(g), 13, INK2, anchor="end")
    for d in range(-8, 9, 2):
        s.text(X(d), bot + 22, f"{d:+d}" if d else "0", 13, INK2, anchor="middle")
    s.text((x0 + x1) / 2, bot + 44, t["cx"], 13, INK2, anchor="middle")
    ds = [i / 10 for i in range(-80, 81)]
    up = " ".join(f"{X(d):.1f},{Y(sig(0.47 if d > 0 else 0.41, d)):.1f}" for d in ds)
    dn = " ".join(f"{X(d):.1f},{Y(sig(0.41 if d > 0 else 0.47, d)):.1f}" for d in reversed(ds))
    s.add(f'<polygon points="{up} {dn}" fill="{N5}" fill-opacity="0.22" stroke="{N5}" stroke-width="1" stroke-opacity="0.6"/>')
    s.add(f'<polyline points="{" ".join(f"{X(d):.1f},{Y(sig(APPS, d)):.1f}" for d in ds)}" fill="none" stroke="{N8}" stroke-width="2"/>')
    for d in (-3, 0, 3):
        p = sig(APPS, d)
        s.add(f'<line x1="{X(d):.1f}" y1="{Y(p):.1f}" x2="{X(d):.1f}" y2="{bot}" stroke="{RULE}" stroke-dasharray="3 4"/>')
        dot(s, X(d), Y(p), N8, 5)
        s.text(X(d) + (10 if d <= 0 else -10), Y(p) + (-8 if d <= 0 else 18), pct(p), 14, INK, 700, anchor="start" if d <= 0 else "end")
    lx = x1 + 34
    s.add(f'<line x1="{lx}" y1="{170}" x2="{lx + 22}" y2="{170}" stroke="{N8}" stroke-width="3"/>')
    s.text(lx + 30, 175, t["app"], 14, INK)
    s.add(f'<rect x="{lx}" y="{196}" width="22" height="12" fill="{N5}" fill-opacity="0.22" stroke="{N5}" stroke-opacity="0.6"/>')
    s.fit(lx + 30, 207, t["real"], X1 - lx - 30, 14)
    s.fit(X0, 452, t["cfoot"], X1 - X0, 13)
    return s


def slope_compare(lang):
    t, P = PT[lang], V["placement"]["slope_compare"]
    s = Svg(500, t["rob"])
    s.title_(t["rob"])
    s.text(X0, 88, t["rob_sub"], 15)
    apps = [0.40, 0.45, 0.50, 0.55, 0.60, 0.65, 0.70]
    x0, x1, top, bot, lo, hi = X0 + 60, X1 - 220, 130, 400, 0.82, 0.88
    X = lambda a: x0 + (x1 - x0) * (a - 0.40) / 0.30
    Y = lambda v: bot - (bot - top) * (v - lo) / (hi - lo)
    for g in (0.82, 0.83, 0.84, 0.85, 0.86, 0.87, 0.88):
        s.line(x0, Y(g), x1, Y(g), GRID)
        s.text(x0 - 8, Y(g) + 5, pct(g), 13, INK2, anchor="end")
    for a in apps:
        s.text(X(a), bot + 22, f"{a:.2f}", 13, INK2, anchor="middle")
    s.text((x0 + x1) / 2, bot + 44, t["rx"], 13, INK2, anchor="middle")
    s.add(f'<line x1="{X(APPS):.1f}" y1="{top - 6}" x2="{X(APPS):.1f}" y2="{bot}" stroke="{RULE}" stroke-dasharray="3 4"/>')
    s.text(X(APPS), top - 12, t["rapp"], 12, INK2, anchor="middle")
    col = {0.47: "#257DE0", 0.44: "#F47230", 0.41: "#00B894"}
    for r in sorted(P["rows"], key=lambda r: -r["a_true"]):
        c = col[r["a_true"]]
        pts = r["by_app"]
        up = " ".join(f"{X(q['a_app']):.1f},{Y(q['ci95'][1]):.1f}" for q in pts)
        dn = " ".join(f"{X(q['a_app']):.1f},{Y(q['ci95'][0]):.1f}" for q in reversed(pts))
        s.add(f'<polygon points="{up} {dn}" fill="{c}" fill-opacity="0.18" stroke="none"/>')
        s.add(f'<polyline points="{" ".join(f"{X(q["a_app"]):.1f},{Y(q["n8"]):.1f}" for q in pts)}" fill="none" stroke="{c}" stroke-width="2"/>')
        for q in pts:
            dot(s, X(q["a_app"]), Y(q["n8"]), c, 4)
        last = pts[-1]
        s.add(f'<line x1="{X(0.70) + 14}" y1="{Y(last["n8"]):.1f}" x2="{X(0.70) + 34}" y2="{Y(last["n8"]):.1f}" stroke="{c}" stroke-width="3"/>')
        s.text(X(0.70) + 42, Y(last["n8"]) + 5, t["rreal"].format(a=r["a_true"], v=pct(last["n8"])), 14, INK)
    s.fit(X0, 482, t["rfoot"], X1 - X0, 13)
    return s


FIGS = {"mechanism": mechanism, "why-this-problem": why, "concept-benchmark": concept, "retrieval-benchmark": retrieval, "performance": perf,
        "placement-accuracy": placement_accuracy, "placement-tiers": placement_tiers, "solve-curve": solve_curve, "slope-compare": slope_compare}

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, fn in FIGS.items():
        for lang in LANGS:
            with open(os.path.join(OUT, f"{name}-{lang}-light.svg"), "w", encoding="utf-8") as f:
                f.write(fn(lang).render())
    print(f"wrote {len(FIGS) * len(LANGS)} SVGs to {os.path.relpath(OUT, ROOT)}")
