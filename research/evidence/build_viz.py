"""Builds the visualization inputs (viz/*.json) from re-run engine outputs and saved study results.
No new experiment: every number comes from a file listed in its `sources`. Standard library only.

Usage: python3 research/evidence/build_viz.py
  reads  $ALDY_PL/evidence-v1/*            (re-runs, see README.md "재현")
         $ALDY_PL/korean-solutions-v1/*.json, $ALDY_PL/encoder-compare-v2/analysis.json
  writes research/evidence/viz/*.json      (aggregates only: no post text, no learner records)
         $ALDY_PL/evidence-v1/viz/*.json   (the owner's recommendation case: learner records, private)
"""
import json, os, statistics, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
PL = os.environ.get("ALDY_PL", os.path.join(ROOT, "private-learning"))
EV = os.path.join(PL, "evidence-v1")
OUT = os.path.join(HERE, "viz")
PRIV = os.path.join(EV, "viz")
os.makedirs(OUT, exist_ok=True); os.makedirs(PRIV, exist_ok=True)
COMMIT = subprocess.run(["git", "-C", ROOT, "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()

STATUS = {
    "verified_research": "검증된 연구 결과 (오프라인, 고정 후 1회 채점한 held-out 포함)",
    "development_result": "개발 집합 결과 (그 집합으로 설계했으므로 낙관적)",
    "simulation": "시뮬레이션 결과 (가정 아래의 계산, 학습 효과 아님)",
    "deployed": "배포된 기능 (공개 2026-12-12 미리보기 바이너리에 들어 있음)",
    "code_unreleased": "코드에는 있으나 미배포 (public main / research, 릴리스 바이너리에는 없음)",
    "in_progress": "진행 중인 연구",
}


def load(p): return json.load(open(p))
def r(x, n=3): return None if x is None else round(x, n)
def dump(name, obj, private=False):
    obj = {"generated_from_commit": COMMIT, **obj}
    path = os.path.join(PRIV if private else OUT, name)
    json.dump(obj, open(path, "w"), ensure_ascii=False, indent=1); print("wrote", os.path.relpath(path, ROOT))


def quant(xs, q):
    s = sorted(xs); return s[min(len(s) - 1, int(q * (len(s) - 1)))]


# 1. concept-suggest-v3 ------------------------------------------------------------------------------------------------
sets = [("dev-1", "korean-solutions-v1", "development_result"), ("dev-2 (첫 held-out, 이후 개발용)", "korean-solutions-v2", "development_result"),
        ("heldout-3", "korean-solutions-v3", "verified_research")]
rows = []
for (label, src, status), v in zip(sets, (1, 2, 3)):
    d = load(f"{EV}/concept-v{v}.json"); a = d["all"]
    rows.append({"set": label, "status": status, "items": a["n"], "n_single_core": a["nA"], "n_multi_core": a["nB"],
                 "A_top5": r(a["A"]), "A_ci95": [r(x) for x in d["A_ci"]], "B_top5": r(a["B"]), "B_ci95": [r(x) for x in d["B_ci"]],
                 "first_is_core": r(a["first"]), "core_coverage_at5": r(a["coverage5"]), "star_precision": r(a["star_precision"]),
                 "memo_with_concept_words": {"n": d["memo_with_keyword"]["n"], "n_single_core": d["memo_with_keyword"]["nA"], "A": r(d["memo_with_keyword"]["A"])},
                 "memo_without_concept_words": {"n": d["memo_without_keyword"]["n"], "n_single_core": d["memo_without_keyword"]["nA"], "A": r(d["memo_without_keyword"]["A"])},
                 "latency_ms": {k: r(x, 3) for k, x in d["latency_ms"].items()}})
dump("concept-suggest-v3.json", {
    "id": "concept-suggest-v3", "title": "풀이 메모·코드에서 개념 5개 제안 (concept-suggest-v3)",
    "status_note": "heldout-3만 검증 결과. v3 코드는 public main에 있고 2026-12-12 미리보기 바이너리는 concept-suggest-v1이다.",
    "product_applied": {"code": "hosted/mastery/concept-suggest.mjs (concept-suggest-v3)", "release_v0_1_0": "concept-suggest-v1", "status": "code_unreleased"},
    "metric_definitions": {
        "A_top5": "핵심 개념이 1개인 글에서 그 개념이 제안 상위 5개 안에 든 비율 (소유자 기준 ≥ 0.8)",
        "B_top5": "핵심 개념이 여러 개인 글에서 하나라도 상위 5개 안에 든 비율",
        "first_is_core": "첫 번째 제안이 핵심 개념인 비율", "core_coverage_at5": "핵심 개념 중 상위 5개에 든 비율의 평균",
        "star_precision": "★(메모·코드에서 나온) 제안 중 공식 태그 개념인 비율",
        "core": "공식 태그 개념 중 일반 개념(implementation, search-enumeration, constructive, sorting, string-processing, arrays-hashing) 제외",
        "ci95": "작성자 단위 쌍 부트스트랩 2,000회"},
    "gold": "Codeforces 공식 태그(카탈로그 crosswalk), 백준 solved.ac 태그(solvedac-tag-map.v2). 글 본문에서 만든 라벨이 아님",
    "data": rows,
    "sources": {"script": "research/korean_solutions/eval_shipped.mjs, eval_shipped_gold.py", "outputs": "$ALDY_PL/evidence-v1/concept-v{1,2,3}.json",
                "recorded": "research/korean_solutions/README.md (v3 and a second held-out check)"},
    "caveats": ["공개 블로그 글은 개인 메모보다 길다", "heldout-3은 거의 전부 백준", "작성자 집단이 바뀌면 A가 약 0.1 움직인다(v2: 0.760 → 0.866)"]})

# 2. related-v2 vs random vs engine-1 ------------------------------------------------------------------------------------
s = load(f"{EV}/similar-v3.json"); b = s["baekjoon_sources_hypothetical"]
dump("related-v2.json", {
    "id": "related-v2", "title": "방금 푼 백준 문제와 같은 핵심 개념을 가진 추천 비율 (precision@3, heldout-3)",
    "status": "verified_research",
    "product_applied": {"related_v2_concept_search": "CLI `related`와 레거시 경로만. 데스크톱 앱 화면에는 쓰이지 않는다 (code_unreleased/CLI)",
                        "engine1": "앱의 오늘의 추천 (deployed). 비슷한 문제를 찾는 목적이 아니다"},
    "metric_definitions": {"precision_at_3": "추천 상위 3개 중 원래 문제의 공식 핵심 개념을 하나라도 가진 비율",
                           "returned": "추천을 하나라도 낸 원본의 비율 (메모에서 개념이 안 나오면 개념 검색은 결과가 없다)",
                           "random": "같은 난이도대(±200)에서 무작위 3개", "oracle": "공식 태그를 직접 쓴 상한",
                           "setup": "엔진은 원래 문제의 공식 태그를 보지 않는다. 원본 개념 = 학습자 메모의 ★ 제안. 후보는 Codeforces 문제. 백준 원본은 ratingPriorFromLevel로 난이도 중심을 잡는다"},
    "n_sources": len([x for x in s["rows"] if x.get("platform") == "baekjoon"]) or None,
    "data": [{"method": "related-v2 개념 검색", "precision_at_3": r(b["engine_concept"]["precision_at_3"]), "returned": r(b["engine_concept"]["returned"])},
             {"method": "engine-1 (앱의 오늘의 추천)", "precision_at_3": r(b["engine1"]["precision_at_3"]), "returned": r(b["engine1"]["returned"])},
             {"method": "무작위 (같은 난이도대)", "precision_at_3": r(b["random_band"]["precision_at_3"]), "returned": r(b["random_band"]["returned"])},
             {"method": "oracle (공식 태그)", "precision_at_3": r(b["oracle_official_tags"]["precision_at_3"]), "returned": r(b["oracle_official_tags"]["returned"])}],
    "paired_differences": {"related_v2_minus_random": {"n": s["boj_engine_vs_random"]["n"], "mean": r(s["boj_engine_vs_random"]["mean"]), "ci95": [r(x) for x in s["boj_engine_vs_random"]["ci"]]},
                           "engine1_minus_random": {"n": s["boj_engine1_vs_random"]["n"], "mean": r(s["boj_engine1_vs_random"]["mean"]), "ci95": [r(x) for x in s["boj_engine1_vs_random"]["ci"]]}},
    "memo_without_any_concept": s["memo_concepts_empty"],
    "sources": {"script": "research/korean_solutions/eval_similar.mjs", "output": "$ALDY_PL/evidence-v1/similar-v3.json"},
    "caveats": ["Codeforces 원본은 1개라 읽지 않는다", "engine-1은 새 개념 탐색과 난이도 적합도도 보므로 낮은 것이 설계상 예상된다", "같은 개념이라는 것은 학습 효과가 아니다"]})

# 3. explanation audit ---------------------------------------------------------------------------------------------------
e = load(f"{EV}/reasons.json")
dump("explanation-audit.json", {
    "id": "explanation-audit", "title": "추천 이유 문장이 실제 점수와 기록에 맞는가",
    "status": "verified_research",
    "setup": "학습자 76명 = 개발 집합(dev-1, dev-2) Codeforces 작성자의 풀이 × (시간 기록 유무 × 복습 표시 유무). 현재 engine-1로 계획을 만들고 첫 추천을 검사",
    "checks": [
        {"check": "가중 성분의 합 = 점수", "before_fix": 1.0, "now": e["sum_ok"]},
        {"check": "'풀이 기록의 개념과 연결' ⇔ K > 0", "before_fix": 1.0, "now": e["link_claim_ok"]},
        {"check": "복습·누적 성공·기록 시간 주장이 그 개념의 실제 기록과 맞음", "before_fix": 0.18, "now": e["history_claims_true"]},
        {"check": "화면 요약이 다른 후보와 가른 기준을 말함 (동점이면 동점이라고 말함)", "before_fix": 0.50, "now": e["summary_names_decisive"]}],
    "decisive_component_counts": e["decisive_counts"], "exact_ties_top_pick": e["decisive_counts"].get("tie"), "n": e["n"],
    "product_applied": {"reason_factors": "public main / research 코드 (code_unreleased)", "release_v0_1_0": "수정 전 문구 ('복습·누적 성공·기록 시간이 반영된 우선순위입니다'를 항상 붙임)"},
    "sources": {"script": "research/korean_solutions/eval_reasons.mjs", "output": "$ALDY_PL/evidence-v1/reasons.json",
                "before_fix": "research/korean_solutions/README.md (Recommendation reasons 표, main 이전 값; 이번에 재실행하지 않음)"},
    "caveats": ["76개 첫 추천 중 22개는 점수가 정확히 같아 문제 번호 순서로 정해졌다 (순위의 약점, 미수정)"]})

# 4. ablations -----------------------------------------------------------------------------------------------------------
h = load(f"{PL}/korean-solutions-v1/results-h18.json"); opt = load(f"{PL}/korean-solutions-v1/results-h18-opt.json")
enc = load(f"{PL}/encoder-compare-v2/analysis.json")
TA = []
for plat in ("codeforces", "atcoder"):
    for inp in ("code", "analysis", "analysis+code"):
        k = f"{plat}|{'cf_stmt' if plat == 'codeforces' else 'atc_stmt'}|{inp}"
        k = next((x for x in h["T_A"] if x.startswith(f"{plat}|") and x.endswith(f"|{inp}") and "tags" not in x), None)
        if k: v = h["T_A"][k]; TA.append({"platform": plat, "input": inp, "n": v["n"], "MRR": r(v["MRR"]), "R@10": r(v["R@10"]), "MRR_ci95": [r(x) for x in v["MRR_ci95"]]})
TB = [{"method": k, "n": v["n"], "P@1": r(v["P@1"]), "R@3": r(v["R@3"]), "R@3_ci95": [r(x) for x in v.get("R@3_ci95", [None, None])]} for k, v in h["T_B"].items()]
models = {}
for metric in ("T1_masked_rank:R@1", "T2_NATIVE_main_rank:R@10", "T3_statement_p1:P@1"):
    if metric in enc["rows"]:
        for m, v in enc["rows"][metric].items(): models.setdefault(m, {})[metric] = {"mean": r(v["mean"]), "ci95": [r(x) for x in v["ci95"]]}
dump("ablation.json", {
    "id": "ablation", "title": "입력 표현, 모델, 개념 제안 규칙의 비교",
    "status": "development_result",
    "product_applied": "앱의 개념 제안은 키워드 규칙만 쓴다(모델 없음). 아래의 임베딩 비교는 연구 결과이며 앱에 들어 있지 않다",
    "input_representation_problem_identity": {"desc": "풀이 입력 → 문제 본문 검색 (Qwen3-Embedding-0.6B). 266개 글, 76명", "rows": TA},
    "input_representation_concepts": {"desc": "풀이 입력 → 공식 태그 개념 (186개 글)", "rows": TB},
    "encoder_models": {"desc": "인코더 7개, 추론만. T1 일본어→영어 본문(수식 가림), T2 코드→문제, T3 본문→태그. 기준 EmbeddingGemma, 부트스트랩 2,000회 + Holm",
                       "metrics_available": [m for m in ("T1_masked_rank:R@1", "T2_NATIVE_main_rank:R@10", "T3_statement_p1:P@1") if m in enc["rows"]],
                       "rows": models, "decision": "Qwen3-Embedding-0.6B (Apache-2.0), 2026-12-11 소유자 결정"},
    "concept_suggester_rules": {"desc": "개발 집합 186개 글, 작성자 5겹 교차검증으로 고른 설정 (탐색적)",
                                "rows": [{"suggester": "B0 기존 하이브리드", **{k: r(v) for k, v in opt["baseline"].items()}},
                                         {"suggester": "T1 조정 (CV 추정)", **{k: r(v) for k, v in opt["cv_tuned"].items()}}],
                                "T1_minus_B0_ci95": {k: [r(x) for x in v] for k, v in opt["cv_minus_baseline_ci95"].items()},
                                "recorded_only": {"F1 = T1 + 메모에 개념어가 없을 때 코드 키워드": {"A": 0.927, "B": 0.983, "P1": 0.617, "cov": 0.872},
                                                  "F2 = T1 + 코드 키워드 항상(절반 가중)": {"A": 0.938, "B": 0.983, "P1": 0.604, "cov": 0.875},
                                                  "note": "F1, F2는 README 표의 값이다. JSON 출력이 저장되지 않았고 이번에 재실행하지 않았다"}},
    "sources": {"input_representation": "$ALDY_PL/korean-solutions-v1/results-h18.json (research/korean_solutions/run_h18.py)",
                "suggester": "$ALDY_PL/korean-solutions-v1/results-h18-opt.json (opt_concepts.py), README 'Accuracy (all 186 posts)'",
                "encoders": "$ALDY_PL/encoder-compare-v2/analysis.json (research/encoder_choice)"},
    "caveats": ["모두 개발 집합 결과이며 설정을 이 집합에서 골랐다", "블로그 글은 문제를 다시 설명하는 경우가 많아 문제 식별(T-A)이 쉬워진다"]})

# 5. latency -------------------------------------------------------------------------------------------------------------
lat = [json.loads(l) for l in open(f"{EV}/latency-app.jsonl")]
case = load(f"{EV}/case-app.json")
c3 = load(f"{EV}/concept-v3.json")["latency_ms"]
def q(key): xs = [x[key] for x in lat]; return {"median": r(statistics.median(xs), 1), "p90": r(quant(xs, 0.9), 1), "max": r(max(xs), 1)}
dump("latency.json", {
    "id": "latency", "title": "로컬 추론과 추천 응답 시간",
    "status": "verified_research",
    "machine": "Apple M4 Pro, Node " + lat[0]["node"], "runs": len(lat),
    "setup": "새 프로세스마다 한 번: 엔진 import → 학습자 DB 열기 → 오늘의 추천 계산(journal.view). 설치된 앱의 학습자 DB 복사본과 앱의 catalog-v4. 엔진 코드는 현재 research HEAD",
    "cold_view_ms": {"total": q("total_ms"), "import": q("import_ms"), "view": q("view_ms")},
    "phases_in_process_ms": {"catalog_load": r(case["timings_ms"]["catalog_load"], 1), "ledger_read": r(case["timings_ms"]["ledger_read"], 1),
                             "engine_plan_warm_median": case["timings_ms"]["plan_warm_median"], "engine_plan_warm_p90": case["timings_ms"]["plan_warm_p90"]},
    "concept_suggestion_ms_per_solve": c3, "learner_success_records": case.get("success_records"), "catalog_problems_loaded": case.get("catalog_problems"),
    "reading": "추천 한 번의 대부분은 카탈로그 적재다. 엔진 계산은 약 10–15 ms다",
    "sources": {"scripts": "research/evidence/latency.mjs, run_latency.sh, plan_case.mjs", "outputs": "$ALDY_PL/evidence-v1/latency-app.jsonl, case-app.json",
                "earlier": "$ALDY_PL/engine2-remeasure-v1/lat*-engine-1.txt (2026-12-13, 약 420–520 ms)"},
    "caveats": ["학습 기록이 15건뿐인 DB다. 기록이 많아지면 숙련도 계산 시간이 늘 수 있다", "앱 창 렌더링과 사이드카 기동 시간은 포함하지 않는다"]})

# 6. goal component (simulation) -----------------------------------------------------------------------------------------
g = load(f"{EV}/goal-20.json")["summary"]
dump("goal-component.json", {
    "id": "goal-component-G", "title": "목표 성분 G: 목표 대회 대비 개념 커버리지 (오프라인 시뮬레이션)",
    "status": "simulation", "product_applied": {"G": "public main / research 코드 (code_unreleased)", "release_v0_1_0": "없음"},
    "setup": "학습자 20명(평가 집합 Codeforces 작성자), 목표 = 시작 실력 + 400, 28일. 매일 첫 추천을 푼다고 가정. 시작일 2026-03-01, 카탈로그는 그날까지의 대회만",
    "metric_definitions": {"future_covered": "목표 분석이 보지 못한 미래 6개월 대회(목표 레이팅 근처)의 개념 분포 중 추천이 한 번이라도 다룬 비중 (순환 아님)",
                           "pace_error": "주별 목표 난이도와 추천 난이도의 평균 차이 (설계상 순환: 계획이 자기 경로를 따른다는 확인)"},
    "data": {"without_goal": g["without_goal"], "with_goal": g["with_goal"], "learners_better": g["goal_better"]},
    "recorded_200_real_histories": {"source": "research/korean_solutions/README.md (denkCF 200명, 이번에 재실행하지 않음)",
                                    "rows": [{"goal": "+400 / 28일", "future_coverage": [0.701, 0.897], "better_worse": [177, 4]},
                                             {"goal": "+200 / 28일", "future_coverage": [0.700, 0.903], "better_worse": [172, 10]},
                                             {"goal": "+400 / 56일", "future_coverage": [0.900, 0.909], "better_worse": [23, 12]}]},
    "sources": {"script": "research/korean_solutions/eval_goal.mjs", "output": "$ALDY_PL/evidence-v1/goal-20.json"},
    "caveats": ["모든 추천을 푼다고 가정한다", "개념을 한 번 다뤘는지만 센다(깊이 아님)", "학습 효과나 레이팅 상승을 뜻하지 않는다", "가중치 0.5와 범위 300은 정한 값이다(적합하지 않음)"]})

# 7. mechanism (formula + weights, from the shipped config) -------------------------------------------------------------
cfg = load(f"{ROOT}/hosted/mastery/engine.config.json")
dump("mechanism.json", {
    "id": "mechanism", "title": "engine-1 추천 메커니즘", "doc": "research/evidence/MECHANISM.md",
    "pipeline": [
        {"id": "input", "label": "Markdown 기록 + 코드", "out": "Problem | Result | Time | Review | Memo 행"},
        {"id": "concepts", "label": "개념", "out": "Memo의 tags: (학습자가 제안 칩에서 확인) 또는 카탈로그의 검증된 태그 매핑"},
        {"id": "history", "label": "기록 분석", "out": "성공 관측(성공만), 개념별 숙련도, 플랫폼별 능력(로지스틱 Laplace 갱신)"},
        {"id": "filter", "label": "후보 필터", "out": "CF/AtCoder, 무료·활성, 미해결, 최근 30일 미노출, 개념 있음, 설문 목적의 개념 범위"},
        {"id": "score", "label": "성분 계산", "out": "D, I, C, F, K (+ 목표가 있으면 G)"},
        {"id": "rank", "label": "순위와 이유", "out": "가중합 내림차순, 동점은 문제 키 순. 상위 16개에서 이유 생성"}],
    "weights": cfg["weights"], "goal_weight": 0.5, "tau": cfg["tau"], "tau_fundamentals": 0.8, "cooldown_days": 30, "kept_candidates": 16,
    "components": {
        "D": {"name": "난이도 적합도", "formula": "1 − |p − τ| / max(τ, 1 − τ)", "range": [0, 1]},
        "I": {"name": "정보량", "formula": "f / (1 + f), f = σ² a² p (1 − p)  (σ: 능력 표준편차, a: 로지스틱 기울기)", "range": [0, 1]},
        "C": {"name": "학습 필요성", "formula": "후보 개념들의 (1 − 숙련도) 평균", "range": [0, 1]},
        "F": {"name": "복습 필요", "formula": "후보 개념들의 복습 표시 비율 평균 (표시가 없으면 0)", "range": [0, 1]},
        "K": {"name": "기록과의 개념 연결", "formula": "후보 개념 중 기록에 있는 개념의 비율", "range": [0, 1]},
        "G": {"name": "목표 대회 대비 부족 개념", "formula": "max_c 우선순위(c)/최고 우선순위 × max(0, 1 − |공통 난이도 − 이번 주 목표| / 300)", "range": [0, 1], "only_with_goal": True}},
    "score": "B = 0.5·D + 0.3·I + 0.2·C + 0.3·F + 0.2·K (+ 0.5·G)",
    "probability": {"formula": "p = σ(a(μ − d) / √(1 + π a² σ² / 8))", "a_codeforces": "ln10/400", "a_atcoder": "문제별 판별도 (AtCoder Problems)",
                    "ability_update": "관측마다 Newton 1단계(Laplace), 주당 25점의 표류", "note": "engine-1은 성공 기록만 관측한다. 따라서 능력 추정은 기록이 늘수록 내려가지 않는다 (research/learner_pomdp 명제)"},
    "mastery": {"formula": "평균(누적 성공 n/(n+3), 난이도 지지, 풀이 속도, 1 − 복습 필요), 있는 항목만", "estimate_kind": "success-only-heuristic"},
    "status": {"D,I,C,F,K": "deployed (2026-12-12 preview)", "G": "code_unreleased", "reason_factors": "code_unreleased"},
    "sources": {"code": "hosted/mastery/engine-1.mjs, baseline-b.mjs (platformAbilities, platformPrediction), calibration.mjs, engine.config.json"}})

# 8. the owner's recommendation case (private) ---------------------------------------------------------------------------
for tag, f in (("2026-12-10", "justification-2026-12-10-recompute.json"), ("2026-12-10-saved", "justification-2026-12-10-saved-722139.json"),
               ("2026-12-12", "justification-2026-12-12-recompute.json"), ("2026-12-12-saved", "justification-2026-12-12-saved.json")):
    p = f"{EV}/{f}"
    if os.path.exists(p):
        j = load(p); j["status"] = "deployed" if j["source"]["kind"] == "saved_snapshot" else "code_unreleased"
        j["privacy"] = "학습자 기록(문제 키, 해결일)을 담는다. 공개하려면 소유자 승인 필요"
        dump(f"justification-{tag}.json", j, private=True)

# 9. phase split of one cold recommendation (added 2026-12-14) -------------------------------------------------------
ph = [json.loads(l) for l in open(f"{EV}/phases-app.jsonl")]
L = load(f"{OUT}/latency.json")
L["cold_phases_ms"] = {k: {"median": r(statistics.median([x[k] for x in ph]), 1), "p90": r(quant([x[k] for x in ph], 0.9), 1)}
                       for k in ("import_ms", "db_ledger_ms", "catalog_ms", "engine_plan_ms", "total_ms")}
L["cold_phases_runs"] = len(ph)
L["cold_view_runs_ms"] = [x["total_ms"] for x in lat]
L["reading"] = "새 프로세스에서 추천 한 번: 카탈로그 적재가 대부분(중앙값 약 311 ms)이고 엔진 점수 계산은 약 21 ms(첫 호출), 반복 호출 약 10 ms다"
L["sources"]["phases"] = "research/evidence/phases.mjs → $ALDY_PL/evidence-v1/phases-app.jsonl"
L.pop("generated_from_commit", None); dump("latency.json", L)

# 10. anonymized "why this problem" case (owner decision 2026-12-14: public, anonymized) --------------------------------
J = load(f"{EV}/justification-2026-12-10-recompute.json"); S = load(f"{EV}/justification-2026-12-10-saved-722139.json")
same = [(a["problem_key"], round(a["score"], 12)) for a in J["candidates"]] == [(b["problem_key"], round(b["score"], 12)) for b in S["candidates"]]
def cand(c):
    return {"rank": c["rank"], "problem_key": c["problem_key"], "title": c["title"], "url": c["url"], "platform": c["platform"],
            "difficulty_native": c["difficulty_native"], "concepts": c["concepts"], "solve_probability": c["solve_probability"],
            "components": {k: {"raw": r(v["raw"], 4), "weight": v["weight"], "contribution": r(v["contribution"], 4),
                               "margin_over_lower_mean": None if v["margin_over_lower_mean"] is None else r(v["margin_over_lower_mean"], 4)} for k, v in c["components"].items()},
            "score": r(c["score"], 4), "sum_check": c["sum_check"]}
rec = J["learner_records_for_pick_concepts"]
dump("why-this-problem.json", {
    "id": "why-this-problem", "schema": "justification-v1-public",
    "title": "실제 추천 한 건의 근거 (익명화)",
    "status": "deployed (점수) / code_unreleased (이유 문장의 '다른 후보보다 앞선 기준')",
    "anonymization": ["학습자 식별 정보(계정, 저장소, 이름) 없음", "학습 기록은 개수와 집계값만: 문제 키, 해결일, 메모, 시간은 넣지 않음",
                      "추천 후보는 공개 카탈로그 문제이므로 문제 키와 제목을 남김", "스냅샷 ID, 생성 시각 제거"],
    "case_date": J["date"], "policy": J["policy"], "config_version": J["config_version"], "config_sha256": J["config_sha256"], "catalog_version": J["catalog_version"],
    "learner_context": {"purpose": J["profile"]["purpose"], "concept_scope": J["profile"]["concept_scope"], "tau": J["profile"]["tau"],
                        "ability_prior": "설문의 solved.ac 티어를 커뮤니티 대응표로 바꾼 값 (공식 레이팅 없음)", "success_records_total": J["success_records"]},
    "formula": J["formula"], "component_names": J["component_names"],
    "reproducibility": {"saved_plan_equals_current_code": same, "note": "설치된 앱(2026-12-12 미리보기)이 저장한 그날의 계획과 현재 코드로 다시 계산한 계획의 후보 순서와 점수가 같다"},
    "pick": cand(J["candidates"][0]), "runner_up": cand(J["candidates"][1]),
    "runner_up_difference": {k: r(v, 4) for k, v in J["runner_up_difference"].items()},
    "lower_candidates_mean_contribution": {k: r(sum(c["components"][k]["contribution"] for c in J["candidates"][1:]) / (len(J["candidates"]) - 1), 4) for k in J["candidates"][0]["components"]},
    "evidence_from_records": {"concept": J["pick"]["concept_named"], "records_with_concept": len(rec),
                              "records_with_solved_date": sum(1 for x in rec if x["completed_on"]), "records_with_time": sum(1 for x in rec if x["self_seconds"]),
                              "records_with_review_flag": sum(1 for x in rec if x["review_needed"] is not None),
                              "concept_mastery": {k: {kk: r(vv, 4) if isinstance(vv, float) else vv for kk, vv in v.items()} for k, v in J["concept_mastery"].items()}},
    "reason_text": {"v0_1_0_shown": S["pick"]["reason"], "current_code": J["pick"]["reason"],
                    "claims_v0_1_0": S["reason_claims"], "claims_current": J["reason_claims"], "reason_factors_current": J["pick"]["reason_factors"]},
    "candidates": [cand(c) for c in J["candidates"]],
    "sources": {"scripts": "research/evidence/justify.mjs (saved, recompute) → build_viz.py", "private_inputs": "$ALDY_PL/evidence-v1/justification-2026-12-10-*.json"}})
