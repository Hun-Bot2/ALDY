<p align="center"><img src="branding/banner.png" alt="ALDY — Algorithm Daily" width="100%"></p>

<p align="center"><b>한국어</b> · <a href="README.en.md">English</a> · <a href="README.ja.md">日本語</a></p>

<p align="center">
  <a href="https://github.com/Hun-Bot2/ALDY/releases"><img src="docs/assets/download-macos.png" alt="macOS용 다운로드 (Apple Silicon)" width="360"></a>
  &nbsp;
  <a href="https://github.com/Hun-Bot2/ALDY/releases"><img src="docs/assets/download-windows.png" alt="Windows용 다운로드 (x64)" width="360"></a>
</p>
<p align="center">
  <a href="https://github.com/Hun-Bot2/ALDY/releases"><img alt="최신 버전 다운로드 수" src="https://img.shields.io/github/downloads/Hun-Bot2/ALDY/latest/total?color=1f2328"></a>
</p>
<p align="center">
  <a href="https://aldy.hun-bot.dev"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/icon-homepage-dark.svg">
    <img src="docs/assets/icon-homepage-light.svg" alt="홈페이지" height="20" align="absmiddle">
  </picture></a>&nbsp;<a href="https://aldy.hun-bot.dev"><b>aldy.hun-bot.dev</b></a>
</p>

ALDY는 매일 푼 알고리즘 문제를 Markdown으로 기록하고, 그 기록만으로 다음에 풀 Codeforces·AtCoder·백준 문제를 추천하는 데스크톱 앱입니다.

## 설치

**macOS (Apple Silicon)**: ALDY는 Apple 공증을 받지 않았기 때문에, 처음 한 번은 macOS가 실행을 막습니다.

1. `.dmg`를 열고 ALDY를 응용 프로그램 폴더로 옮깁니다.
2. ALDY를 실행하고, 경고 창이 뜨면 "완료"를 눌러 닫습니다.
3. 시스템 설정 › 개인정보 보호 및 보안으로 가서, 아래쪽 보안 항목의 **확인 없이 열기**를 누릅니다.
4. 암호를 입력하고 다시 "열기"를 누릅니다. 다음부터는 바로 열립니다.

**Windows (x64)**: `ALDY_<버전>_x64-setup.exe`를 실행합니다. 서명되지 않은 설치 파일이라 SmartScreen 창이 뜨면 **추가 정보 › 실행**을 누릅니다.

## 영상

앱 사용 영상 두 개는 2배속, 앱 둘러보기는 2.5배속, 배치 테스트 시뮬레이션은 1.5배속입니다.

### 백준 · 1158 요세푸스 문제

문제를 열고, 풀이와 코드를 적고, 태그를 고른 뒤 커밋해서 학습 캘린더와 학습 관리에 기록되는 과정입니다.

<p align="center"><img src="docs/assets/demo-baekjoon.gif" alt="백준 1158 요세푸스 문제를 열고 풀이를 기록해 커밋한 뒤 학습 캘린더와 학습 관리에서 확인한다 (2배속)" width="88%"></p>

### Codeforces · 2284A1

같은 과정을 Codeforces 문제로 진행합니다. 저장할 때 앱이 제안한 태그를 고르는 장면이 나옵니다.

<p align="center"><img src="docs/assets/demo-codeforces.gif" alt="Codeforces 2284A1 문제를 열고 풀이를 기록해 태그를 고르고 커밋한 뒤 학습 캘린더와 학습 관리에서 확인한다 (2배속)" width="88%"></p>

### 앱 둘러보기 · v0.1.6

대시보드, 설정, 코드 워크스페이스에서 백준 문제를 열어 기록하는 장면, 학습 캘린더, 대회 일정, 문제 탐색(개념 지도와 문제 목록), 학습 관리를 차례로 보여 줍니다. 아이디와 저장소 경로는 모자이크했습니다.

<p align="center"><img src="docs/assets/demo-tour.gif" alt="ALDY v0.1.6의 대시보드, 설정, 코드 워크스페이스, 학습 캘린더, 대회 일정, 문제 탐색, 학습 관리를 차례로 보여 주는 화면 녹화 (2.5배속)" width="88%"></p>

### 배치 테스트 시뮬레이션

실제 실력이 브론즈 3, 골드 3, 플래티넘 2인 가상 학습자 세 명이 배치 테스트 8문제를 푸는 동안, 엔진의 추정(파란 산)이 실제 실력 쪽으로 좁혀집니다. 끝에서는 가상 학습자 4,000명으로 문제 수마다 실제 실력 ±2 안에 든 비율을 보여 주고, 5문제부터 끝낼 수 있고 8문제에서 끝나는 이유를 설명합니다. 실제 학습자의 기록이 아닌 시뮬레이션입니다.

<p align="center"><img src="docs/assets/demo-placement-sim.gif" alt="브론즈 3, 골드 3, 플래티넘 2 학습자가 배치 테스트 8문제를 풀며 추정이 좁혀지고, 끝에 문제 수별 정확도(5문제 80%, 8문제 85%)를 보여 주는 시뮬레이션 (1.5배속)" width="88%"></p>

## 화면

<p align="center">
  <img src="docs/assets/screens/survey.jpg" alt="시작 설문: 목적, 수준, 레이팅, 목표 날짜, 하루 공부 시간" width="32%">
  <img src="docs/assets/screens/dashboard.jpg" alt="대시보드: 오늘의 추천과 추천 이유" width="32%">
  <img src="docs/assets/screens/workspace.jpg" alt="코드 워크스페이스: 풀이 저장소 연결" width="32%">
</p>
<p align="center">
  <img src="docs/assets/screens/calendar.jpg" alt="학습 캘린더: 요일별 학습 계획과 예정 문제" width="32%">
  <img src="docs/assets/screens/analytics.jpg" alt="학습 관리: 해결 문제, 연간 활동 지도, 최근 풀이" width="32%">
  <img src="docs/assets/screens/settings.jpg" alt="설정: 아이디와 solved.ac 연결(ALDY로 로그인 또는 내 앱 키)과 사용량 막대" width="32%">
</p>
<p align="center">시작 설문 · 대시보드 · 코드 워크스페이스 · 학습 캘린더 · 학습 관리 · 설정</p>

## 사용 흐름

<p align="center"><img src="docs/assets/flow.png" alt="학습자가 설문에 답하면 추천 엔진이 오늘의 추천을 만들고, 문제를 풀어 기록하고 커밋하면 학습 기록 DB가 갱신되어 다음 추천으로 이어진다" width="100%"></p>

1. **시작 설문**: 공부 목적(코딩 테스트, 대회 레이팅, 기초)과 수준, 목표 날짜, 하루 공부 시간, 선택으로 Codeforces·AtCoder 목표 레이팅을 답합니다. 목적만 필수이고, 답은 이 컴퓨터에만 저장됩니다.
2. **추천 엔진**: 설문과 학습 기록으로 개념별 숙련도와 문제마다 풀 확률을 계산합니다.
3. **오늘의 추천**: 대시보드에 오늘 풀 문제와 추천 이유가 나옵니다.
4. **문제 열기**: 코드 워크스페이스에서 문제를 열거나 URL을 붙여 넣습니다.
5. **풀이 기록**: Markdown 기록에 코드를 붙여 넣고, 코드 위에 풀이 방법을 적습니다.
6. **개념 선택**: 앱이 제안한 개념 칩 중 맞는 것을 고릅니다. 여러 개를 골라도 됩니다.
7. **커밋**: Ctrl+Enter로 커밋하면 기록이 내 Git 저장소에 남습니다.
8. **학습 기록 DB**: 커밋한 기록(푼 문제, 시간, 개념)이 이 컴퓨터의 SQLite 데이터베이스에 들어갑니다.
9. **다음 추천**: 기록이 늘면 다음 추천이 다시 계산됩니다. 같은 기록을 학습 캘린더, 학습 관리, 문제 탐색, 대회 일정에서도 볼 수 있습니다.

<!-- evidence:start -->
## 추천 방식

<p align="center"><img src="docs/assets/evidence/mechanism-ko-light.svg" alt="풀이 기록에서 개념, 실력 추정, 후보 필터, 점수, 순위로 이어지는 6단계와 기준별 가중치" width="100%"></p>

- 해결한 기록만 씁니다. 풀이 저장 시 AI나 검색의 도움을 받았는지 고르고, 실력은 혼자 푼 풀이로 올라갑니다. 도움을 받아 푼 문제는 복습 대상이 됩니다.
- 점수는 기준별 가중합입니다. 가중치는 직접 정한 값입니다.
- 이미 푼 문제와 최근 30일 안에 추천한 문제는 빠집니다. 백준은 solved.ac 레벨 축에서 따로 추천합니다.

## 검증한 결과

- **개념 태그 제안**: 풀이를 저장할 때 제안하는 태그 5개 안에 정답 개념이 든 비율은 87.6%입니다 (공개 풀이 글 97개 중 85개, 95% 신뢰구간 81–95%).
- **추천 계산 시간**: 새 프로세스에서 추천 1회의 중앙값은 348.9 ms, p90은 393.5 ms입니다 (20회).
- **실제 추천 1건**: 앱이 2026-12-10에 저장한 추천에서 1위 문제의 예상 풀 확률은 72%, 나머지 후보 15개는 41%였습니다 (목표 70%).

점수 계산식, 문제 카탈로그, 평가 데이터와 지표, 재현 방법은 [추천 방식과 검증](https://aldy.hun-bot.dev/research/)에 있습니다.
스크립트와 데이터는 [research/evidence](research/evidence/README.md)에 있습니다.
<!-- evidence:end -->

<p align="center"><img src="hosted/public/boj/logo.png" alt="Baekjoon Online Judge" height="48"><br><sub>백준 문제의 출처는 <a href="https://www.acmicpc.net">백준 온라인 저지</a>입니다. ALDY는 백준 온라인 저지의 공식 앱이나 제휴 앱이 아닙니다.</sub></p>

<p align="center">Contact · <a href="mailto:contact@hun-bot.dev">contact@hun-bot.dev</a></p>
