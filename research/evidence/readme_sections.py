"""Writes the evidence part of README.md / README.en.md / README.ja.md between <!-- evidence:start --> and
<!-- evidence:end -->. Numbers come from research/evidence/viz/*.json, never typed here, so README text and figures
(figures.py) cannot drift apart. A second run must change nothing (RELEASE-CHECK.md).

Usage: python3 research/evidence/readme_sections.py [--check]
"""
import json, os, re, sys
from decimal import Decimal, ROUND_HALF_UP

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
V = {n[:-5]: json.load(open(os.path.join(HERE, "viz", n), encoding="utf-8")) for n in os.listdir(os.path.join(HERE, "viz")) if n.endswith(".json")}
START, END = "<!-- evidence:start -->", "<!-- evidence:end -->"


def q(x, p="0.1"):
    return str(Decimal(str(x)).quantize(Decimal(p), ROUND_HALF_UP))


def img(name, lang, alt):
    return f'<p align="center"><img src="docs/assets/evidence/{name}-{lang}-light.svg" alt="{alt}" width="100%"></p>'


def block(lang):
    h = next(r for r in V["concept-suggest-v3"]["data"] if r["set"] == "heldout-3")
    n, hit = h["n_single_core"], round(h["A_top5"] * h["n_single_core"])
    pct, lo, hi = q(h["A_top5"] * 100), round(h["A_ci95"][0] * 100), round(h["A_ci95"][1] * 100)
    w = V["why-this-problem"]; p, ru = w["pick"], w["runner_up"]
    tied = sum(1 for c in w["candidates"] if c["score"] == ru["score"])
    ph = V["latency"]["cold_phases_ms"]; runs = V["latency"]["cold_phases_runs"]
    tot, p90 = q(ph["total_ms"]["median"]), q(ph["total_ms"]["p90"])
    date = w["case_date"]
    top, rest, goal = (round(x * 100) for x in (p["solve_probability"], ru["solve_probability"], w["learner_context"]["tau"]))
    site = "https://aldy.hun-bot.dev/" + {"ko": "", "en": "en/", "ja": "ja/"}[lang] + "research/"

    if lang == "ko":
        return f"""## 추천 방식

{img("mechanism", "ko", "풀이 기록에서 개념, 실력 추정, 후보 필터, 점수, 순위로 이어지는 6단계와 기준별 가중치")}

- 해결한 기록만 씁니다. 풀이 저장 시 AI나 검색의 도움을 받았는지 고르고, 실력은 혼자 푼 풀이로 올라갑니다. 도움을 받아 푼 문제는 복습 대상이 됩니다.
- 점수는 기준별 가중합입니다. 가중치는 직접 정한 값입니다.
- 이미 푼 문제와 최근 30일 안에 추천한 문제는 빠집니다. 백준은 solved.ac 레벨 축에서 따로 추천합니다.

## 검증한 결과

- **개념 태그 제안**: 풀이를 저장할 때 제안하는 태그 5개 안에 정답 개념이 든 비율은 {pct}%입니다 (공개 풀이 글 {n}개 중 {hit}개, 95% 신뢰구간 {lo}–{hi}%).
- **추천 계산 시간**: 새 프로세스에서 추천 1회의 중앙값은 {tot} ms, p90은 {p90} ms입니다 ({runs}회).
- **실제 추천 1건**: 앱이 {date}에 저장한 추천에서 1위 문제의 예상 풀 확률은 {top}%, 나머지 후보 {tied}개는 {rest}%였습니다 (목표 {goal}%).

점수 계산식, 문제 카탈로그, 평가 데이터와 지표, 재현 방법은 [추천 방식과 검증]({site})에 있습니다.
스크립트와 데이터는 [research/evidence](research/evidence/README.md)에 있습니다."""

    if lang == "en":
        return f"""## How picks are scored

{img("mechanism", "en", "Six steps from solve records to concepts, ability, filter, score and rank, with the weight of each criterion")}

- Only solved records are used. When you save a solve you mark whether you used AI or a web search; ability rises with solves on your own, and helped solves become review items.
- The score is a weighted sum of the criteria. The weights are set by hand.
- Solved problems and problems picked in the last 30 days are skipped. Baekjoon is picked separately on the solved.ac level scale.

## Verified results

- **Concept tag suggestion**: the right concept is among the 5 tags suggested on save in {pct}% of cases ({hit} of {n} public solution posts, 95% CI {lo}–{hi}%).
- **Computation time**: one pick in a fresh process takes a median of {tot} ms and a p90 of {p90} ms ({runs} runs).
- **One real pick**: in a pick the app saved on {date}, the top problem's estimated solve chance was {top}% and the other {tied} candidates' was {rest}% (target {goal}%).

Score formulas, the problem catalog, evaluation data, metrics and reproduction steps are on
[Method and results]({site}). Scripts and data are in [research/evidence](research/evidence/README.md)."""

    return f"""## おすすめの仕組み

{img("mechanism", "ja", "解答記録から概念、実力推定、候補の絞り込み、スコア、順位までの6段階と基準別の重み")}

- 解いた記録だけを使います。保存時に AI や検索の助けを借りたかを選び、実力は自力で解いた問題で上がります。助けを借りた問題は復習の対象になります。
- スコアは基準の加重和です。重みは手動で決めた値です。
- 解いた問題と、直近30日以内に推薦した問題は除きます。Baekjoon は solved.ac のレベル軸で別に推薦します。

## 検証した結果

- **概念タグの提案**: 保存時に提案するタグ5件に正解の概念が入った割合は {pct}% です（公開解答記事 {n} 件中 {hit} 件、95%信頼区間 {lo}–{hi}%）。
- **推薦の計算時間**: 新規プロセスでの推薦1回は中央値 {tot} ms、p90 {p90} ms です（{runs}回）。
- **実際の推薦1件**: アプリが {date} に保存した推薦では、1位の問題の推定正解確率が {top}%、残りの候補{tied}件が {rest}% でした（目標 {goal}%）。

スコアの計算式、問題カタログ、評価データと指標、再現方法は[推薦の仕組みと検証]({site})にあります。
スクリプトとデータは [research/evidence](research/evidence/README.md) にあります。"""


FILES = {"ko": "README.md", "en": "README.en.md", "ja": "README.ja.md"}

if __name__ == "__main__":
    check = "--check" in sys.argv
    changed = []
    for lang, fn in FILES.items():
        path = os.path.join(ROOT, fn)
        s = open(path, encoding="utf-8").read()
        out = re.sub(re.escape(START) + r".*?" + re.escape(END), lambda m: f"{START}\n{block(lang)}\n{END}", s, flags=re.S)
        if out != s:
            changed.append(fn)
            if not check:
                open(path, "w", encoding="utf-8").write(out)
    print(("would change: " if check else "changed: ") + (", ".join(changed) or "nothing"))
    sys.exit(1 if check and changed else 0)
