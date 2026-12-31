# ALDY 실행과 검증

앱 설치와 기록 방법은 [사용 가이드](guide/README.md), 개발 환경은 [기여 안내](../CONTRIBUTING.md)에서 시작한다. 아래 명령은 저장소 루트에서 실행한다.

## 변경 확인

| 확인할 내용 | 진입점 |
|---|---|
| 기록 형식과 결과의 의미 | [제품 계약](product.md) R19·R20·R48 |
| 추천 계산과 데이터 흐름 | [구조](architecture.md) |
| 설치형 앱과 개발용 실행 | [데스크톱](../desktop/README.md) |
| 전체 검사와 필요한 도구 | [CI](../ci/README.md) |

문서 경로와 저장소 규칙은 `node --test ci/*.test.mjs`로 확인한다. 추천과 기록을 다루는 테스트는 `node --test hosted/test/*.test.mjs`로 실행한다. Chrome에서 임시 데이터로 기록 화면을 점검하려면 `node desktop/boj-capture-smoke.mjs`를 실행한다.

## 로컬 기록과 추천

- `node hosted/cli.mjs repo ingest`는 등록한 저장소의 새 커밋을 읽어 로컬 기록을 갱신한다.
- `node hosted/cli.mjs journal`은 추천 결과를 JSON으로 출력한다. 과거 정책을 재현할 때는 `--progression`으로 버전을 지정한다. 별도 예측 로그가 있으면 `--prediction-log <JSONL>`로 위치를 지정한다.
- `node hosted/cli.mjs submissions list`는 저장한 제출 수와 동기화 기록을 보여 준다. 외부 제출을 가져올 때만 `submissions sync --platform codeforces --handle <id>`를 쓴다. AtCoder는 `atcoder`를 지정한다.

## solved.ac 로그인 점검

로컬 환경 변수나 `.env`에 `SOLVED_AC_CLIENT_ID`와 연결 방식에 맞는 설정을 둔다. 직접 연결에는 `SOLVED_AC_CLIENT_SECRET`, [중계 서버](../deploy/solvedac-relay/README.md)를 쓰면 `SOLVED_AC_RELAY_URL`을 설정한다. 직접 연결의 콜백은 `http://localhost:<포트>/oauth/solvedac/callback`이며 포트는 47823, 47824, 47825다.

`node hosted/solvedac-cli.mjs` 뒤에 `login`, `status`, `get /api/v4/problems/1000`, `logout`을 각각 붙여 로그인, 상태 조회, 문제 조회, 로그아웃을 실행한다. 토큰은 기본적으로 앱 데이터 폴더에 저장한다. 시험 계정은 `SOLVEDAC_TOKEN_FILE`로 별도 경로를 지정한다.

외부 계정 없이 동작을 확인하는 명령은 다음과 같다.

```sh
node --test hosted/test/solvedac.test.mjs hosted/test/relay-app.test.mjs deploy/solvedac-relay/worker.test.mjs
```
