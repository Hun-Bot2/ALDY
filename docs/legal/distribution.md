# 앱에 넣어 배포하는 데이터

공개 앱에 넣는 데이터셋은 `aldy-` 이름을 쓴다. 연구용 `catalog-vN`, `company-vN`은 소유자 기기에만 둔다.

| 데이터셋 | 이름 규칙 | 지금 배포하는 것 | 빌드 도구 |
|---|---|---|---|
| 문제 카탈로그 | `aldy-<플랫폼 코드>-vN` | `aldy-cfatbjlc-v1` | `pipeline/catalog/distribute.py` |
| 기업별 기출 목록 | `aldy-company-<플랫폼 코드>-vN` | `aldy-company-lc-v1` | `pipeline/company/build_company_layer.py` |

## 문제 카탈로그에 들어 있는 것

| 플랫폼 | 문제 수 | 출처 | 항목 |
|---|---|---|---|
| Codeforces | 11,457 | 공식 API `problemset.problems`, `contest.list` | 문제 번호, 제목, 공식 링크, 레이팅, 공식 태그, 대회 정보 |
| AtCoder | 9,793 | AtCoder Problems(kenkoooo) `problems`, `contests`, `contest-problem`, `problem-models` | 문제 번호, 제목, 공식 링크, 추정 난이도, 대회 정보 |
| LeetCode | 4,138 | [noworneverev/leetcode-api](https://github.com/noworneverev/leetcode-api) (MIT), [leetcode_questions.json](https://github.com/noworneverev/leetcode-api/blob/main/data/leetcode_questions.json) | 번호, 제목, slug로 만든 공식 링크, Easy/Medium/Hard, 유료 여부, 분류, 태그 이름 |

모든 플랫폼에 ALDY가 만든 개념 라벨과 개념 사이 연결이 함께 들어간다.

## 기업별 기출 목록에 들어 있는 것

| 출처 | 규모 | 항목 |
|---|---|---|
| [liquidslr/leetcode-company-wise-problems](https://github.com/liquidslr/leetcode-company-wise-problems), 커밋 `2b71796` (2026-10-20) | 기업 470곳, 문제 3,396개 (카탈로그와 전부 연결) | 기업 이름, 기간별(30일, 3개월, 6개월, 6개월 이상, 전체) LeetCode 문제 키, 순위, 빈도 |

출처 저장소는 2024-12-31부터 공개돼 있고, 2026-12-12 기준 별 3.6만 개, fork 7천 개이며 비공개나 보관 처리된 적이 없다. 라이선스 표기는 없다. 문제 본문은 들어 있지 않고, 앱은 문제 키로 공식 링크만 연다.

## 들어 있지 않은 것

- 문제 본문, 예제, 테스트데이터, 해설은 어느 플랫폼 것도 넣지 않는다. 빌드 도구는 본문으로 보이는 열이 있으면 멈춘다. LeetCode 원본 JSON에는 본문이 들어 있으므로, 받은 직후 위 항목만 남기고 원본은 지운다.
- 예전에 LeetCode GraphQL로 수집한 행과 그 행에서 만든 태그, 개념, 제목 이웃은 모두 빼고 위 공개 데이터로 다시 만든다. 문제 키(`leetcode:<slug>`)는 그대로라서 학습 기록은 계속 이어진다.
- 백준 문제 목록. 이름의 `bj`는 앱이 다루는 플랫폼을 뜻한다. 백준 데이터는 [solved.ac 약관](solved-ac.md) 7조 3항에 따라 패키지에 넣지 않고, 사용자 본인의 solved.ac 키로 각자의 기기에서 받는다.

## 결정

- 2026-12-12, 저장소 소유자가 두 데이터셋의 배포를 승인했다.
  - 문제 카탈로그: 본문 없이 식별 정보, 제목, 공식 링크만 보여 준다. Codeforces·AtCoder 이용 조건은 소유자가 다시 확인했다.
  - AtCoder는 2026-12-16 답변에서 이 카탈로그의 배포에 이의가 없다고 했다. 조건은 비상업 유지와 공식 문제 페이지 연결이다.
  - 기업별 기출 목록: 공개 저장소의 공개 데이터이고, 본문 없이 문제 키와 순위만 쓴다.
- 승인 기록은 각 영수증의 `distribution.desktop: "approved"`에 남긴다. `desktop/package-stage.mjs`는 이 기록이 있는 데이터셋만 패키지에 넣는다.
