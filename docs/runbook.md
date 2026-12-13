# ALDY 실행과 검증

기본 읽기: product.md → architecture.md → roadmap.md.

사용자 입력은 Git에 커밋한 날짜별 Markdown이다. 시간은 실제 누적 m/s, 복습은 1/0/빈칸, 태그는 공통 concept ID를 메모에 명시한다. 해결일은 명시하지 않으면 미확인이다. 데스크톱 기록 바(B10)는 같은 Markdown 행을 대신 채우고 커밋한다(R19).

기존 명령: `node hosted/cli.mjs repo ingest`, `node hosted/cli.mjs journal` (v3 기본; `plan`은 이전 planner 명령).
예측 로그 기본 위치는 `private-learning/cf-atcoder-tagger/prediction-log/predictions.jsonl`이다. 다른 위치는 CLI journal 또는 local 서버에 `--prediction-log <JSONL>`을 전달한다. 새 네트워크 수집이나 model.pkl 로딩은 하지 않는다. 후보용 catalog는 여전히 필요하지만 LeetCode 문제가 포함될 필요는 없다.

회귀: `node --test hosted/test/*.test.mjs`. 과거 정책 비교에는 명시적 progression 버전을 사용한다. 실제 데이터 재수집·모델 훈련·Git 이력 변경은 불필요하다.

## solved.ac (BOJ) — 2026-12-09

- 개발·개인 사용(direct): `.env`에 `SOLVED_AC_CLIENT_ID`, `SOLVED_AC_CLIENT_SECRET`. 콘솔 redirect URI: `http://localhost:47823|47824|47825/oauth/solvedac/callback`.
- 로그인: `node hosted/solvedac-cli.mjs login` → 브라우저 동의 → 토큰은 앱 데이터 폴더 `solvedac-token.json`(0600). 확인: `status`, 조회: `get /api/v4/problems/1000`, 해제: `logout`.
- relay 모드: `SOLVED_AC_RELAY_URL=https://…` + `SOLVED_AC_CLIENT_ID`만(시크릿 없음). 서버: [deploy/solvedac-relay](../deploy/solvedac-relay/README.md).
- 테스트: `node --test hosted/test/solvedac.test.mjs deploy/solvedac-relay/worker.test.mjs` (네트워크 없음).
- CF/AtCoder 제출 동기화(기존): `node hosted/cli.mjs submissions sync --platform codeforces|atcoder --handle <id>`, `node hosted/cli.mjs submissions list`.
- 데스크톱 B10·설문 브라우저 확인: `node desktop/boj-capture-smoke.mjs` (Chrome 필요, 임시 데이터만 사용; `SMOKE_OUTPUT_DIR=<dir>`이면 스크린샷 저장).
