# 기여 안내

ALDY에 관심을 가져 주셔서 고맙습니다. 버그 제보, 기능 제안, 코드 기여 모두 환영합니다.

## 이슈

- **버그**: [버그 제보](https://github.com/Hun-Bot2/ALDY/issues/new?template=bug_report.yml) 양식으로 남겨 주세요. 앱 버전, OS, 다시 만드는 순서가 있으면 빨리 고칠 수 있습니다.
- **기능 제안**: [기능 제안](https://github.com/Hun-Bot2/ALDY/issues/new?template=feature_request.yml) 양식으로 남겨 주세요.
- **보안 문제**: 이슈로 올리지 말고 [보안 정책](SECURITY.md)에 따라 알려 주세요.

## 개발 환경

| 도구 | 버전 |
|---|---|
| Node.js | 26.8.1 (엔진이 내장 `node:sqlite`를 씁니다) |
| Python | 3.12 (데이터 파이프라인) |
| Rust | stable (데스크톱 셸, `desktop/src-tauri`) |

```sh
npm ci --prefix desktop --ignore-scripts
npm run build --prefix desktop        # desktop/ui → hosted/public 번들
```

### 문제 목록 받기 (처음 한 번)

추천에 쓰는 문제 목록은 따로 받아야 합니다. 받지 않으면 추천 문제가 나오지 않습니다.

```sh
mkdir -p ~/aldy-dev/catalogs/aldy-cfatbjlc-v1
curl -L https://github.com/Hun-Bot2/ALDY/releases/download/dataset-aldy-cfatbjlc-v1/aldy-cfatbjlc-v1.tar.gz \
  | tar -xz -C ~/aldy-dev/catalogs/aldy-cfatbjlc-v1
```

### 앱 실행

```sh
DESKTOP_APP_DATA=~/aldy-dev/data \
DESKTOP_CATALOG_ROOT=~/aldy-dev/catalogs \
node desktop/dev.mjs
```

명령을 실행하면 터미널에 주소가 나옵니다. 그 주소를 브라우저에서 열어 주세요.

이렇게 켜면 기록이 `~/aldy-dev/data`에 저장됩니다. **`DESKTOP_APP_DATA`를 빼면 평소 쓰는 ALDY의 학습 기록에 저장되니 주의해 주세요.**

## Pull request

1. `main`에서 브랜치를 만들고, 한 PR에는 한 가지 변경만 담아 주세요.
2. 올리기 전에 아래 검사를 돌려 주세요. CI의 `static`, `regression`과 같은 검사입니다. 자세한 내용은 [ci/README.md](ci/README.md)에 있습니다.

```sh
npm run typecheck --prefix desktop
node --test ci/*.test.mjs hosted/test/*.test.mjs desktop/test/*.test.mjs
node ci/long-lines.mjs origin/main
```

3. `desktop/ui`를 고쳤다면 `npm run build --prefix desktop`로 만든 `hosted/public` 번들도 함께 커밋해 주세요.
4. `static`, `regression`이 통과하면 저장소 소유자가 검토하고 병합합니다.

## 지켜야 할 것

- **문제 본문은 넣지 않습니다.** 코드, 테스트, 데이터 어디에도 Codeforces, AtCoder, LeetCode, 백준의 문제 본문, 예제, 테스트데이터, 해설을 넣지 않습니다. 앱은 문제 번호, 제목, 공식 링크만 씁니다. 근거는 [docs/legal/distribution.md](docs/legal/distribution.md)에 있습니다.
- **백준(acmicpc.net)은 자동으로 가져오거나 제출하지 않습니다.** 공식 문제 페이지는 사용자가 누를 때 보여 주기만 하고, 그 내용을 읽거나 저장하지 않습니다. 백준 정보는 solved.ac 공식 API로만 받습니다. 사용자가 ALDY로 로그인하거나 본인의 앱 키를 씁니다.
- **백준 로고를 쓰면 비공식 표기를 함께 둡니다.** 로고가 보이는 곳에 "ALDY는 백준 온라인 저지의 공식 앱이나 제휴 앱이 아닙니다."를 같이 보입니다. 근거는 [docs/legal/boj-terms-2026-12-09.md](docs/legal/boj-terms-2026-12-09.md)에 있습니다.
- **비밀값은 커밋하지 않습니다.** 토큰과 키는 `.env`나 OS 키체인에만 둡니다.
- **학습 기록은 사용자 컴퓨터에 남깁니다.** 밖으로 나가는 것은 추천 피드백뿐입니다. 사용자가 참여를 고르고, 보낼 내용을 미리 본 뒤 직접 눌러야 보냅니다. 다른 방법으로 기록을 보내는 기능은 받지 않습니다.

## 라이선스

코드 기여는 [Apache-2.0](LICENSE), 문서 기여는 [LICENSE-DOCS](LICENSE-DOCS)를 따릅니다.

이 프로젝트에 참여하는 모든 분은 [행동 강령](CODE_OF_CONDUCT.md)을 지켜 주세요.
