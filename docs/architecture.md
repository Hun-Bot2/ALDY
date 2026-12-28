# ALDY architecture (current, implemented)

Pipeline: user-authored committed Markdown → study ledger (solved alone, solved with help, not solved `X`) → two engines, one per kind of judge → the day's plan.

## Which engine picks what

The judge decides the engine, because the difficulty scales differ. The survey's purpose decides whose problems come out. Each engine keeps its own ability value. One case crosses over: for a coding test on several sites, marked Codeforces and AtCoder records from Silver 4 to Platinum 5 enter the Baekjoon level at their converted level (`bojRecords`, R55). Baekjoon records never enter the contest engine.

| Engine | Judges | Scale | Code |
|---|---|---|---|
| `aldy-engine-4` | Codeforces, AtCoder | rating | `hosted/mastery/engine-1.mjs` |
| `boj-lane-v4` (R52) | Baekjoon | solved.ac level 1–30 | `hosted/mastery/boj-lane-v4.mjs` |

| Purpose (every site) | New problems of the day | What else changes |
|---|---|---|
| Coding test | one problem: Baekjoon or Codeforces/AtCoder at random, by type and solved.ac level (R55, `site-level.mjs`); Baekjoon alone in Bronze | With a test date, 27 types counted back from it; at most Platinum 5 |
| Contest | one Baekjoon problem, then Codeforces/AtCoder | official Codeforces rating (R46); the timer asks at the second time only |
| Fundamentals | one Baekjoon problem, then Codeforces/AtCoder | concepts of the interview curriculum |

- "백준만" (R38): Baekjoon only, whatever the purpose.
- No Baekjoon problem fetched on this computer: a coding test takes Codeforces/AtCoder problems by type (R55), other purposes `aldy-engine-4`. With "백준만" the plan is empty until problems are fetched.
- `boj-lane-v3` only stores its level next to v4's in each plan for a later comparison. It picks for `engine-1` and `engine-3`.
- Joined in `journal-plan.mjs::journalPlanBaselineB`; tested in `hosted/test/boj-only.test.mjs` and `engine-inputs.test.mjs`.

Default `engine-4` (R35, R36; `--progression engine-3` and `engine-1` keep the older paths): the same policy as engine-1, except the ability estimate (`calibration-v1`) takes Review 0 as an independent solve (y=1), Review 1 or `ai_help` as a helped solve (y=0), and leaves unmarked solves out (they stay solved and count as concept records). Policy id `aldy-engine-4`. `engine-3` counts unmarked solves as independent; engine-1 output is unchanged.
Research studies: [research/README.md](../research/README.md).

## Code map

`hosted/mastery/git-ingest.mjs` → `daily-log.mjs` (solvedOnly input) → `git_observations` JSON ledger → `ledger.mjs` → `observations.mjs::deriveStudyObservations` → `engine-1.mjs` → `journal-plan.mjs::journalPlanEngine1` → title + official link.

| Area | Path |
|---|---|
| Learner-state engine, ledgers, policies | `hosted/mastery/` |
| Local server / CLI | `hosted/local-desktop.mjs`, `hosted/cli.mjs` |
| Start point for returning learners (X5, R37): solved.ac sign-in (the user's own key, or ALDY's relay without one), past-solve import, placement test | `hosted/local-start-point.mjs`, `hosted/mastery/placement.mjs`, `desktop/ui/start-point.mjs` |
| DB migrations (additive only) | `hosted/migrations/` |
| Desktop app (Tauri + UI) | `desktop/` |
| solved.ac sign-in and recommendation-feedback relay (Cloudflare Worker, live since 2026-12-17; R43, R44) | `deploy/solvedac-relay/` |
| Offline Python catalog builder, company lists, curriculum seed | `pipeline/` (catalog refresh/collection code: tag `archive/pre-cleanup-2026-12-09`) |
| Research studies (index in README) | `research/` |

Reuse: git-ingest/ledger append-only correction, dedupe and high-water replay; baseline-b `platformAbilities`/`platformPrediction`, native difficulty, score weights; journal immutable snapshots; `prediction-tags.mjs` reads the existing `research/cf_atcoder_tagger` prediction JSONL (no model loading).

## Input format

Keep the `Problem | Result | Time | Review | Memo` table. Daily files live in `daily|leetcode|codeforces|atcoder|baekjoon/YY-MM-DD.md`; Baekjoon rows use `https://www.acmicpc.net/problem/<id>` (key `baekjoon:<id>`, solvedOnly ingest, no catalog entry needed). Result=1/O is success, X is the learner's own "could not solve it alone" (R48, `tried_at` in Memo), 0 is not solved yet and blank is unknown; the last two are not evidence. Time is real cumulative time (`12000m` across days is fine). Review=1/O needs review, 0 does not, blank is unknown. Memo may contain `tags: greedy, binary-search; difficulty: Hard; solved_at: 2026-11-01; ai_help: true`. Never paste problem statements, examples or test data (BOJ answer 2026-12-15, `docs/legal/boj-terms-2026-12-09.md`). Missing tags/time are never estimated. R21 source labels in Memo: `time_source: timer|manual|submissions`, `date_source: app|manual|submission|solvedac_feed`, `tag_source: suggestion_confirmed` (tags the learner picked from suggestion chips); absent means unknown.

Desktop capture (B10): paste a URL or a Baekjoon number → today's row + code block → "문제 열기" opens the official page and starts the timer → "맞았어요" → [복습할래요/괜찮아요] fills that row (never overwriting typed values; `solved_at` + `date_source: app`, timer minutes + `time_source: timer`, or `manual` if edited), validates it with the solvedOnly parser, commits only that daily file (`study: solve <key>`) and requests ingest. The same panel asks "어떻게 풀었나요?" (one optional line) and shows up to five concept chips from `hosted/mastery/concept-suggest.mjs` (concept-suggest-v3: memo keywords; when the memo names nothing specific, keywords in this problem's code block; the rest in order of how often a concept is an official tag; no model). Each chip names its evidence (the memo sentence or code line that matched). Only pressed chips are written, as `tags:` + `tag_source: suggestion_confirmed`; the line goes into Memo with `; : =` replaced so it never reads as a key. An unsaved draft of the same file blocks capture.

Learner profile (R29): `preferences.learner_profile` (`hosted/core/preferences.mjs::normalizeProfile`) → `engine-1.mjs::profilePolicy` (concept scope, tau) and `calibration.mjs::priorFor` (self-reported rating prior). `preferences.start_point` (`placement.mjs::normalizeStartPoint`) → `boj-lane.mjs::bojLevel` (R37), the start of `boj-lane-v4.mjs::levelReader`, with a Codeforces rating from 1,200 up read by `ratingStart` (R52). The v3 output carries `profile` only when a survey exists. solved.ac tags → concepts only via `hosted/mastery/solvedac-tag-map.v2.json`, inactive until its `review.status` is `approved` (B3).

## 최소 변경과 재사용

기존 JS learner-state 엔진·append-only ledger·journal snapshot·platformAbilities/platformPrediction·score weights를 재사용한다. Python 연구 분류기는 오프라인 artifact 생성 경로로 유지한다. 현재 구현에 새 AI 모델/풀이 코드 판정/실패 분석은 없다. 아래 차세대 검색·reranking은 미구현 연구 설계다.

기존 daily parser는 legacy 읽기를 보존한다. solvedOnly 입력은 공식 URL을 catalog 없이 식별하고, 명시적 시간/복습/태그/난이도/해결일을 study JSON으로 기존 git_observations payload에 저장한다. SQL schema migration은 필요 없다. 수정은 동일 문제의 append-only successor이며 기록·커밋 시각을 해결 시간으로 해석하지 않는다. 기존 v1/v2 원장과 snapshot은 그대로 남는다. 읽은 커밋이 브랜치에서 빠지면(amend, rebase, reset) `git merge-base`로 함께 가진 커밋을 찾아 그 뒤를 다시 읽고, 바뀐 결과만 successor로 쓴다(R56).

명시 메타데이터는 현재 Memo/메모 열의 `tags: binary-search, greedy; difficulty: Hard; solved_at: 2026-11-01; ai_help: true` 형태를 지원한다. 태그는 공통 concept ID 또는 catalog가 제공하는 검증 tag mapping을 사용한다. 지원하지 않는 태그는 임의 해석하지 않는다. Time/시간은 실제 누적 시간(분 m/초 s), Review/복습은 1/O=true, 0=false, 빈칸/-=unknown이다. 기존 고정 frontmatter를 늘리지 않는다.

성공 관측은 문제별 하나로 집계한다. 해결일 미기록은 completed_on=null, 파일 날짜는 record_date이다. 보조 플랫폼 제출의 실패는 성공-only 학습 표본에 넣지 않는다. AI 도움 여부는 명시값만 유지하고 자동 숙련도 감점하지 않는다.

aldy-engine-1은 기존 platform prediction/점수 가중치/노출 cooldown/설명 구조를 재사용한다. 개념별 누적 성공·동일 플랫폼/난이도 조건의 기록 시간·명시적 복습을 사용한다. 숙련도는 설명 가능한 heuristic 지표이지 정답 확률이 아니다.

AtCoder adapter는 예측 JSONL에서 key/scores/model_version/thresholds/출처만 allowlist로 읽고 태그 mapping을 통해 candidate concepts를 확장한다. raw score는 calibrated confidence가 아니며 source로 구별한다. 기존 map은 보존하고 새 catalog 버전/예측 hash로 snapshot 정체성을 구분한다. 원문/모델 weights는 앱에 필요 없다.

## Gap와 검증

기존 관측은 catalog lookup, v2는 LC readiness에 의존했다. 새 입력·관측·정책은 이를 분리하고 legacy 경로를 명시적 v1/v2 옵션으로 유지한다. 실제 설치본 교체/배포는 별도이며 checkout 구현과 구분한다. 데이터 권한 검사는 artifact·배포면별로 하며 전체 기능을 일괄 not_use로 두지 않는다.


## 구현된 숙련도 지표

성공 횟수의 포화 지표 n/(n+3), 알려진 난이도 지원, 동일 플랫폼/척도/난이도에서 기록 시간 대비 상대 fluency, 명시적 복습 필요의 반대를 관측 가능한 항목만 평균한다. LC 1–3은 LC 내부 순서만 사용한다. CF/AC는 각자의 후보 분포 내 위치를 난이도 지원으로 사용하며 rating 간 변환은 하지 않는다. raw y는 언제나 1이며 느린 풀이·AI 도움·복습을 오답으로 바꾸지 않는다. 계수/지표는 heuristic이고 calibration 또는 교육 효과의 검증이 아니다.

v2 native ability fitting의 시간 drift에는 명시적 해결일이 알려진 성공만 사용한다. 미확인 해결일을 commit/file 날짜로 채우지 않는다. 입력의 record_date와 recorded_at은 각각 기록 날짜와 동기화 시각이다. 표시용 기록 날짜는 해결일과 구분한다.

기본 앱/local 서버/CLI journal은 `engine-4`를 선택한다. exported low-level v1/v2 함수와 legacy ingest 경로는 과거 회귀/재현용으로 남는다. CLI plan은 이전 planner이므로 현재 제품 안내는 journal을 사용한다. `engine-4`는 company layer를 로딩하지 않아 회사 데이터 누락이 핵심 추천을 차단하지 않는다.

예측 JSONL의 버전·내용 hash를 overlay catalog identity에 반영하고 해당 관측 시각 이후 예측은 제외한다. 새 model weights·원문을 앱으로 복사하지 않는다.




## 대시보드 시각화 (2026-12-10)

Munzner의 What–Why–How와 Cleveland & McGill의 채널 정확도 순위에 맞춰, 양은 위치와 길이로, 범주는 색과 모양으로 나타냅니다. 값은 모두 저장된 엔진 출력이고 다시 계산하지 않습니다.

| 뷰 | 과제 | 인코딩 | 코드 |
|---|---|---|---|
| D 복습 기한 | 밀린 복습 처리 | 오늘 기준 일수 = 가로 위치, 상태 2가지 = 색 | `desktop/ui/recommendation/insight.ts` |
| A 목표 적합도 | 무엇을 풀까, 얼마나 믿을까 | p = 0–1 공통 축 위치, 구간 = 선, τ = 기준선, D ≥ 0.8 = 띠, 꽉 참/속 빔 = 내 기록/사전값 | `target-fit.ts` |
| B 점수 구성 | 왜 이 문제인가 | 가중 기여 = 공통 척도 누적 막대, 이유 = 색, 이유를 고르면 기준선 정렬 + 재정렬 | `target-fit.ts` |
| C 개념 숙련도 | 약점은 어디인가 | 숙련도 지표 = 위치(약한 순), 근거 = 기록 건수 글자, 복습 필요 = 표시 | `insight.ts` |
| 백준 | 백준 다음 문제 | solved.ac 레벨 1–30 별도 축(다른 사이트 문제는 환산한 레벨, R55), 현재 추정 = 기준선(사전값이면 점선), 추천 범위 = 띠 | `insight.ts` |
| 흐름 그래프 | 관계 개요 | 같은 굵기 선 = 관계만 | `pipeline.ts` |

A·B는 행을 공유하고, A·B·C·흐름 그래프는 마우스 강조로 연결됩니다. C에서 개념을 고르면 A·B가 그 개념으로 걸러집니다.

## 비밀값과 Keychain (0.1.2)

- 비밀값(GitHub 토큰, solved.ac 키)은 OS 키체인 항목 하나(`dev.hun-bot.aldy` / `credentials`, JSON)에 둔다. 네이티브 셸이 세션마다 최대 한 번 읽어 메모리에 두고, Node 부트스트랩 프로세스가 stdio 파이프로 받는다. 학습 엔진은 그 자식 프로세스라서 solved.ac 키만 Node IPC로 부모에게 묻는다(`hosted/parent-credentials.mjs`). 엔진은 키체인을 직접 열지 않는다.
- 근거(2026-12-14 측정, 승인 창을 끈 상태로 실행한 탐침): Apple 팀 ID 없이 서명한 앱이 만든 항목에는 `partition_id: cdhash:<만든 빌드의 코드 해시>`가 붙는다. 다른 빌드는 같은 인증서로 서명해도 항목마다, 동작마다 승인이 필요하고, 같은 빌드는 필요 없다. `keyring`의 삭제와 덮어쓰기는 먼저 값을 읽으므로 남의 항목에서는 승인이 두 번 든다.
- 따라서: 새 설치와 같은 버전 재실행 0번, 업데이트 뒤 첫 읽기에 승인 창 2번(2026-12-14와 12-15 측정). GitHub 토큰이 만료돼 새로 저장하면 2번 더 나온다(2026-12-18 측정, 모두 4번). 항상 허용은 그 버전 동안 유지된다. 0.1.0에서 올 때는 옛 항목 2개를 한 번 읽고 삭제하지 않는다. 업데이트 뒤의 승인을 없애려면 Developer ID(팀 ID 파티션)가 필요하다.
- 읽기에 실패하면(거부, 취소, 잠김) 세션 동안 기억해 백그라운드 요청이 승인 창을 다시 띄우지 않는다. 다시 확인, 로그인, 키 저장 같은 사용자 동작만 다시 읽는다.

## 서빙·응답 시간 설계 (2026-12-09 결정, 미구현)

- 응답 시간 예산(Nielsen 1993 "Response Times: The 3 Important Limits", Card et al. 1991 재인용: 0.1초 즉시, 1초 흐름 유지, 10초 주의 이탈): 사용자가 기다리는 경로는 목표 1초, p90 상한 3초(노트북 CPU). v3 휴리스틱은 0.1초 안에 즉시 표시. 모델 결과가 1초 안에 오면 교체, 넘으면 v3 유지 + "모델 추천 준비됨" 표시(보고 있는 목록을 자동으로 바꾸지 않음). 모델 첫 로딩은 앱 시작 때 백그라운드에서 하고 이 예산에 넣지 않는다.
- 1인·노트북 구조(대형 추천 시스템의 offline/nearline/online 분리를 기기 하나·사용자 한 명으로 축소): 대기열·분산 처리 없음.
  - 버튼 경로(online): 문제를 풀고 "추천 받기"를 누르면 저장된 상태에서 휴리스틱 추천과 개념 제안을 바로 계산한다. 3초 상한이 걸리는 유일한 경로.
  - 증분 경로(nearline): Git ingest high-water 이후의 새 행만 8개 안팎 묶음으로 백그라운드 스레드에서 처리한다. 결과 키는 (행 내용 해시, 모델 버전)이라 같은 행은 다시 계산하지 않고, 묶음마다 기록해 중단 후 이어서 한다. 최근 행이 먼저, 오래된 행은 남는 시간에. 모델 버전이 바뀌면 새 키로 조금씩 다시 채운다.
  - 다음 날 경로(stale-while-revalidate): 앱을 켜면 마지막 추천 snapshot을 즉시 보여 주고, 새 기록이 있으면 뒤에서 다시 계산한다. "문제를 받는 중입니다"는 snapshot이 없을 때 추천 영역에만 표시한다. 추천은 복습 목록과 확인 대기 중인 개념 제안으로 이어진다.
  - 출처: Netflix offline/nearline/online(Amatriain & Basilico, Netflix Tech Blog 2013, https://netflixtechblog.com/system-architectures-for-personalization-and-recommendation-e081aa94b5d8 — 원문 접속 403, 재게재본으로 확인); 2단계 후보 생성→순위(Covington et al., RecSys 2016, https://research.google/pubs/deep-neural-networks-for-youtube-recommendations/); 주간 배치 생성(Spotify Discover Weekly, Scalding 배치, https://engineering.atspotify.com/2017/10/big-data-processing-at-spotify-the-road-to-scio-part-1); 실시간·온라인 학습(Monolith, ORSUM@RecSys 2022, https://arxiv.org/abs/2209.07663; Pixie, Pinterest, https://arxiv.org/abs/1711.07601); stale-while-revalidate(RFC 5861, https://www.rfc-editor.org/rfc/rfc5861); 기기 안 처리와 충전 중 야간 실행(Apple, 2021, https://machinelearning.apple.com/research/recognizing-people-photos); 응답 시간(https://www.nngroup.com/articles/response-times-3-important-limits/).
- 추론 대체 경로(R27): 기기 내(ONNX/WASM, int8) → 서버 CPU(동의 시) → v3. 첫 실행 시 모델 해시 확인과 1회 실행 시간 측정으로 경로를 정한다. 진단 파일은 OS·CPU·메모리·모델 버전·오류 코드만 담는다.
- 모델 구성: 문제 간 유사도는 인코더(bi-encoder, 문제 벡터 사전 계산), 개인화 점수는 표 형태 특징의 순위 학습(예: LambdaMART)과 비교 후 결정, 무거운 cross-encoder는 상위 후보에만 적용하거나 증류한다(H5–H6에서 실측).
- 동시성: 기기 내 추론은 기기당 사용자 1명이라 큐가 없다. 서버 추론도 500명 기준 λ≈1 req/s, W≈0.05–0.5 s → L=λW<1 이므로 큐 없이 처리된다.
- 서버: solved.ac 로그인 중계와 추천 피드백은 Cloudflare Workers에서 운영한다(R43, R44, `deploy/solvedac-relay`). 추천 엔진을 돌리는 서버는 없다. 필요해져서 둘 때 넣을 것: 클라이언트 재시도(지수 백오프)와 서킷 브레이커 → 기기 안 추천으로 대체, 헬스 체크, 비용 상한과 예산 알림. 로그에 토큰과 개인 데이터는 남기지 않는다.

## Baekjoon lane (B8; boj-lane-v4 since 2026-12-23, R52)

`GET /api/local/boj` (cache only) and `POST /api/local/boj/refresh` (the only solved.ac call; user button) in `hosted/local-desktop.mjs` → `hosted/solvedac-boj.mjs` (solved.ac v4 fetch with the user's own key or through the relay, ≤20 metadata lookups + at most six searches: one type worked on and one that has no problem here, the least solved first and those not searched at these levels first, whatever its count; a repeated press within a day asks nothing new, cache `solvedac-boj-cache.json` beside the learner DB: title, level, tag keys, solver count) → `hosted/mastery/boj-lane-v4.mjs::planBojLaneV4` (pure; v3's `boj-lane.mjs::planBojLane` for engine-1 and engine-3). BOJ concepts come from cached tags only through the approved B3 map; the lane is separate from v3 CF/AtCoder plans and snapshots.

What reaches the level and the types, all from the study ledger, with no schema change:

| Input | Made by | Used for |
|---|---|---|
| First result of each Baekjoon problem: alone 1, helped or `X` 0, passed over 0 with `skipped` (R54), unmarked null | `boj-plan.mjs::firstRecords`, `withSkips`, `bojRecords` | `levelReader`: marked results move the level, unmarked ones only set the start |
| Solves per concept, any platform | `boj-plan.mjs::bojInputs` | `examPlan`: which of the 27 types still lack 1, 3 or 6 problems |
| New problems a day over the last 28 days, one a day to begin with | `boj-plan.mjs::recentPace` | whether the days left allow every type once |
| Problems on a day with practice, the last 28 days; a starting value by tier and weekday minutes | `boj-plan.mjs::practicePace` | `plan.today.total`, the size of 오늘의 과제 without a target |
| Test date, purpose, survey tier, placement test, past solves | `preferences` | start level and the days left |
| Goal tier ("백준만") | `boj-lane-v4.mjs::targetTier` | the goal line of the dashboard; no pick (R38) |

The plan snapshot carries `forecast_log` (what v4 and v3 said that day) and each pick `forecast`; neither is shown. `GET /api/local/boj/check-minutes?id=` answers the minutes at which the timer asks: the learner's own limit for the tier (`preferences.time_limits`, R53; `own: true`), or one or two times from the cached level, the learner's level and the purpose. Time limits stay out of the plan key (`journal.mjs`), so saving one never makes another plan. Draw tickets read v3's level up to the first day a v4 plan was saved, v4's afterwards (`draw-tickets.mjs`).

## 목표 역산 계획 (goal-plan-v1, 2026-12-11, product R34)

`hosted/mastery/goal-plan.mjs`는 순수 함수이고, 같은 입력이면 같은 계획을 낸다. CLI는 `node hosted/cli.mjs goal-plan --platform codeforces --rating 1400 [--target-date D] [--boj-cache PATH]`이고, 기업 기출 묶음은 `--set FILE.json`으로 넘긴다(`{name, problems:[{platform, difficulty, concepts}]}`).

1. **목표 분석** `targetProfile`
   - 대회 목표: 해당 플랫폼 최근 2년 대회 문제 중 목표 −300 ~ +100(공통 척도) 범위. 30개 미만이면 전체 기간을 쓴다.
   - 문제 묶음 목표: 묶음 자체.
   - 결과: 개념별 비중(문제당 1을 개념 수로 나눠 배분)과 목표 난이도(개념별 75분위, 목표값 상한).
2. **공통 척도** `toCommonScale`: CF 레이팅을 기준으로 한다(R33).
   - AtCoder: 대응표 행 시작점 사이를 선형 보간하고, 0 미만은 첫 구간 기울기로 늘린다.
   - solved.ac: `convertLevel`을 쓴다.
   - 추천마다 원래 값과 환산값, 방법을 같이 낸다.
3. **학습자 상태** `learnerState`
   - 개념별 도달 난이도 = 해결 난이도 중 두 번째로 높은 값.
   - 전체 수준 = 최근 20개 해결의 중앙값. 기록이 없으면 설문 레이팅, 그다음 기본값 800 순으로 쓴다.
   - 정체: 해결 4개 이상, 최근 21일 해결 3개 이상인데 최고 난이도가 21일 넘게 그대로인 경우.
4. **개념 계획** `conceptPlan`
   - 상태(KST): 해결 2개 이상 = learned, 목표 도달 = reached, 선수 개념을 모두 마침 = frontier, 그 외 = locked.
   - 우선순위 = 비중 × (1 + 부족분/100). locked 개념은 미충족 선수 개념에 우선순위 절반을 단계마다 넘긴다.
   - 선수 관계는 `interview-curriculum-v1` prerequisites다.
5. **요일 모드**: `weekly_rhythm`(월–일)에서 practice → 학습일, review → 복습일, virtual/upsolve → 모의 대회일로 바꾼다.
   - 학습일: frontier는 현재 수준 −100(새 개념), learning은 도달 +300(±100, H9의 +200–+400 구간), 정체 개념은 같은 수준(추가 학습). 최근 14일 안에 이전 수준 +200 이상인 문제를 3개 이상 해결했으면 잘 해결하는 흐름으로 보고 +450(H9의 +400 이상 구간)을 낸다. 흐름 판정 기준값은 작성자 값이다.
   - 복습일: 복습할래요 표시 문제와 3–30일 전에 푼 문제를 출처로 삼는다. 개념이 겹치는 **다른** 문제를 개념 Jaccard와 난이도 근접도로 고른다. 백준 풀이도 출처가 될 수 있다. 매일 계획의 복습은 이 규칙이 아니라 `study-review-v1`이 정한다(아래 "복습 순서").
   - 모의 대회일: 풀지 않은 최근 대회 중 목표 구간 문제가 가장 많은 대회.
6. **중간 목표**: 목표 날짜까지 주 단위로 직선 계단을 만든다.

기준값은 `PARAMS`에 있다. 추천 난이도 폭은 H9(관찰 연관)에 근거하고, 나머지는 작성자 값이다. 후보는 카탈로그(CF/AtCoder)이며, 백준 후보는 B8 백준 추천 경로가 맡는다.

## 복습 순서 (study-review-v1, 2026-12-22, product R47)

`hosted/mastery/study-review.mjs`는 순수 함수이고 네트워크를 쓰지 않는다. `openReviews`가 풀이 기록에서 열린 복습을 만들고, `planReviews`가 오늘 낼 것을 고른다.

- 시작: Review `1` 또는 Result `X`(R48). 상태: 표시함(`same`) → 다음 날부터 같은 문제 → 혼자 풂(`similar`) → 3일 뒤 비슷한 문제 → 혼자 풂 → 끝. 상태는 저장하지 않고 매번 기록에서 다시 계산한다.
- 하루에 표시가 여러 번이면 마지막 표시를 쓴다. Review가 빈 풀이는 상태를 바꾸지 않는다. 같은 문제를 다른 날에 풀면 `git-ingest.mjs`가 날마다 기록 하나를 남긴다.
- 설정(R49): `preferences.review` → `reviewsPerDay`(하루 수, 오늘 끝낸 복습 포함)와 `planReviews`의 `settings`(날짜, 순서). 저널의 `review_load`가 엔진이 쓴 값과 열린·오늘·대기 수를 돌려주고, 설정 카드는 이 값으로 반영을 확인한다.
- 복습 설정만 바뀌면 `journal.mjs`가 같은 `inputs_key`의 오늘 계획에서 새 문제를 그대로 가져온다.
- 계획 순서: 복습을 먼저 정하고, 새 문제는 복습이 내는 문제를 피한다. 오늘 만든 계획의 칸은 하루 동안 유지된다.
- engine-4와 백준만 계획이 쓴다. engine-1과 engine-3은 예전 복습 목록을 그대로 쓴다.
