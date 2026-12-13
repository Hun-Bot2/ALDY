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
    tau, pp, rp = f'{w["learner_context"]["tau"]:.2f}', f'{p["solve_probability"]:.2f}', f'{ru["solve_probability"]:.2f}'
    tied = sum(1 for c in w["candidates"] if c["score"] == ru["score"])
    ph = V["latency"]["cold_phases_ms"]; runs = V["latency"]["cold_phases_runs"]
    tot, p90, cat = q(ph["total_ms"]["median"]), q(ph["total_ms"]["p90"]), q(ph["catalog_ms"]["median"])
    date = w["case_date"]

    if lang == "ko":
        return f"""## 추천 방식

{img("mechanism", "ko", "풀이 기록에서 개념, 실력 추정, 후보 필터, 점수, 순위로 이어지는 6단계와 기준별 가중치")}

- 해결한 기록만 씁니다. 풀이 저장 시 AI나 검색의 도움을 받았는지 고르고, 실력은 혼자 푼 풀이로 올라갑니다. 도움을 받아 푼 문제는 복습 대상이 됩니다.
- 점수는 기준별 가중합입니다. 가중치는 직접 정한 값입니다.
- 이미 푼 문제와 최근 30일 안에 추천한 문제는 빠집니다. 백준은 solved.ac 레벨 축에서 따로 추천합니다.

### 왜 이 문제인가

{img("why-this-problem", "ko", f"예상 풀 확률: 1위 {round(p['solve_probability'] * 100)}%, 나머지 후보 {tied}개 {round(ru['solve_probability'] * 100)}%, 목표 {round(w['learner_context']['tau'] * 100)}%")}

- 기록으로 문제마다 풀 확률을 추정하고, 목표 {round(w['learner_context']['tau'] * 100)}%에 가까운 문제에 가장 큰 비중(0.5)을 둡니다. 목표에서 멀수록 이 기준의 점수가 내려갑니다.
- 앱이 {date}에 저장한 추천에서 1위 문제는 {round(p['solve_probability'] * 100)}%, 나머지 후보 {tied}개는 {round(ru['solve_probability'] * 100)}%였습니다.

## 결과

### 풀이 저장 시 개념 태그 제안

{img("concept-benchmark", "ko", f"정답 개념이 제안 태그 5개 안에 든 비율 {pct}%")}

- 풀이를 저장하면 메모와 코드를 읽어 알고리즘 태그 5개를 제안합니다.
- 고른 태그는 개념별 숙련도를 만들고, 다음 추천의 학습 필요성(C)과 기록과의 개념 연결(K)에 쓰입니다. 많이 푼 개념은 C가 내려가 다른 개념이 앞으로 오고, 기록에 있는 개념의 문제는 K가 올라갑니다.
- 백준 풀이의 개념은 저장한 태그에서 옵니다. 풀 확률은 플랫폼 레이팅과 문제 난이도로 계산합니다.
- {pct}%는 이 제안 단계의 정확도입니다. 공개 풀이 글 {n}개(핵심 개념 1개, 백준 문제) 중 {hit}개에서 정답 개념이 제안 5개 안에 있었습니다 (95% 신뢰구간 {lo}–{hi}%).
- 정답 개념은 문제의 solved.ac 공식 태그를 ALDY 개념으로 바꾼 값입니다.

### 추천 계산 시간

{img("performance", "ko", f"새 프로세스에서 추천 1회 중앙값 {tot} ms")}

- 새 프로세스에서 추천 1회: 중앙값 {tot} ms, p90 {p90} ms ({runs}회). 이 중 문제 카탈로그 적재가 {cat} ms입니다.

## 연구 및 검증 자료

- [평가 데이터, 지표, 재현 방법](research/evidence/README.md)
- [점수 계산식](research/evidence/MECHANISM.md)
- [추천 사례 데이터](research/evidence/viz/why-this-problem.json)"""

    if lang == "en":
        return f"""## How picks are scored

{img("mechanism", "en", "Six steps from solve records to concepts, ability, filter, score and rank, with the weight of each criterion")}

- Only solved records are used. When you save a solve you mark whether you used AI or a web search; ability rises with solves on your own, and helped solves become review items.
- The score is a weighted sum of the criteria. The weights are set by hand.
- Solved problems and problems picked in the last 30 days are skipped. Baekjoon is picked separately on the solved.ac level scale.

### Why this problem

{img("why-this-problem", "en", f"Estimated solve chance: rank 1 {round(p['solve_probability'] * 100)}%, the other {tied} candidates {round(ru['solve_probability'] * 100)}%, target {round(w['learner_context']['tau'] * 100)}%")}

- ALDY estimates your chance of solving each problem from your records and gives the largest weight (0.5) to problems near the {round(w['learner_context']['tau'] * 100)}% target. The further from the target, the lower this criterion.
- In a pick the app saved on {date}, the top problem was at {round(p['solve_probability'] * 100)}% and the other {tied} candidates at {round(ru['solve_probability'] * 100)}%.

## Results

### Concept tags suggested when you save

{img("concept-benchmark", "en", f"Right concept among the 5 suggested tags: {pct}%")}

- When you save a solve, ALDY reads your memo and code and suggests 5 algorithm tags.
- The tags you pick build your concept mastery and feed two criteria of the next picks: learning need (C) and concept link to records (K). A concept you have solved often gets a lower C, so other concepts move up; problems with concepts in your log get a higher K.
- Concepts for Baekjoon solves come from your saved tags. The solve chance is computed from platform rating and problem difficulty.
- {pct}% is the accuracy of this suggestion step: in {n} public solution posts (one core concept, Baekjoon problems), the right concept was among the 5 tags in {hit} ({pct}%, 95% CI {lo}–{hi}%).
- The right concept is the problem's official solved.ac tags, mapped to ALDY concepts.

### Computation time

{img("performance", "en", f"One pick in a fresh process: median {tot} ms")}

- One pick in a fresh process: median {tot} ms, p90 {p90} ms ({runs} runs). Loading the problem catalog takes {cat} ms of it.

## Research and validation

- [Evaluation data, metrics and reproduction](research/evidence/README.md)
- [Scoring formulas](research/evidence/MECHANISM.md)
- [Pick example data](research/evidence/viz/why-this-problem.json)"""

    return f"""## おすすめの仕組み

{img("mechanism", "ja", "解答記録から概念、実力推定、候補の絞り込み、スコア、順位までの6段階と基準別の重み")}

- 解いた記録だけを使います。保存時に AI や検索の助けを借りたかを選び、実力は自力で解いた問題で上がります。助けを借りた問題は復習の対象になります。
- スコアは基準の加重和です。重みは手動で決めた値です。
- 解いた問題と、直近30日以内に推薦した問題は除きます。Baekjoon は solved.ac のレベル軸で別に推薦します。

### なぜこの問題か

{img("why-this-problem", "ja", f"推定正解確率: 1位 {round(p['solve_probability'] * 100)}%、残りの候補{tied}件 {round(ru['solve_probability'] * 100)}%、目標 {round(w['learner_context']['tau'] * 100)}%")}

- 記録から問題ごとの正解確率を推定し、目標 {round(w['learner_context']['tau'] * 100)}% に近い問題に最も大きな重み（0.5）を置きます。目標から離れるほど、この基準の点数が下がります。
- アプリが {date} に保存した推薦では、1位の問題が {round(p['solve_probability'] * 100)}%、残りの候補{tied}件が {round(ru['solve_probability'] * 100)}% でした。

## 結果

### 解答保存時の概念タグ提案

{img("concept-benchmark", "ja", f"正解の概念が提案タグ5件に入った割合 {pct}%")}

- 解答を保存すると、メモとコードからアルゴリズムのタグを5件提案します。
- 選んだタグは概念ごとの習熟度になり、次の推薦の学習の必要性（C）と記録との概念のつながり（K）に使われます。多く解いた概念は C が下がって他の概念が前に来て、記録にある概念の問題は K が上がります。
- Baekjoon の解答の概念は保存したタグから得ます。正解確率はプラットフォームのレーティングと問題の難易度から計算します。
- {pct}% はこの提案の正確さです。公開解答記事 {n} 件（核心概念1つ、Baekjoon の問題）のうち {hit} 件で、正解の概念が提案5件に入りました（95%信頼区間 {lo}–{hi}%）。
- 正解の概念は、問題の solved.ac 公式タグを ALDY の概念に変換したものです。

### 推薦の計算時間

{img("performance", "ja", f"新規プロセスでの推薦1回: 中央値 {tot} ms")}

- 新規プロセスでの推薦1回: 中央値 {tot} ms、p90 {p90} ms（{runs}回）。そのうち問題カタログの読み込みが {cat} ms です。

## 研究・検証資料

- [評価データ、指標、再現方法](research/evidence/README.md)
- [スコアの計算式](research/evidence/MECHANISM.md)
- [推薦事例のデータ](research/evidence/viz/why-this-problem.json)"""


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
