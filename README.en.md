<p align="center"><img src="branding/banner.png" alt="ALDY — Algorithm Daily" width="100%"></p>

<p align="center"><a href="README.md">한국어</a> · <b>English</b> · <a href="README.ja.md">日本語</a></p>

<p align="center">
  <a href="https://github.com/Hun-Bot2/ALDY/releases"><img src="docs/assets/download-macos-en.png" alt="Download for macOS (Apple Silicon)" width="360"></a>
  &nbsp;
  <a href="https://github.com/Hun-Bot2/ALDY/releases"><img src="docs/assets/download-windows-en.png" alt="Download for Windows (x64)" width="360"></a>
</p>
<p align="center">
  <a href="https://github.com/Hun-Bot2/ALDY/releases"><img alt="Latest release downloads" src="https://img.shields.io/github/downloads/Hun-Bot2/ALDY/latest/total?color=1f2328"></a>
</p>
<p align="center">
  <a href="https://aldy.hun-bot.dev/en/"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/icon-homepage-dark.svg">
    <img src="docs/assets/icon-homepage-light.svg" alt="Homepage" height="20" align="absmiddle">
  </picture></a>&nbsp;<a href="https://aldy.hun-bot.dev/en/"><b>aldy.hun-bot.dev/en</b></a>
</p>

ALDY is a desktop app that keeps a daily Markdown log of the algorithm problems you solve, and uses that log alone to recommend the next Codeforces, AtCoder and Baekjoon problems.

## Install

**macOS (Apple Silicon)**: ALDY is not notarized by Apple, so macOS blocks it the first time.

1. Open the `.dmg` and move ALDY to the Applications folder.
2. Open ALDY. When the warning appears, click "Done" to close it.
3. Go to System Settings › Privacy & Security and click **Open Anyway** in the Security section near the bottom.
4. Enter your password and click "Open" again. From then on it opens normally.

**Windows (x64)**: Run `ALDY_<version>_x64-setup.exe`. The installer is unsigned, so if SmartScreen appears, click **More info › Run anyway**.

## Videos

The app tour plays at 2.5× speed and the two problem videos at 2×. The app is shown with its Korean interface.

### App tour · v0.1.6

The dashboard, settings, recording a Baekjoon problem in the code workspace, the study calendar, contests, problem explorer (concept map and problem list) and progress page in turn. Account names and the repository path are blurred.

<p align="center"><img src="docs/assets/demo-tour.gif" alt="Screen recording of ALDY v0.1.6: dashboard, settings, code workspace, study calendar, contests, problem explorer and progress page in turn (2.5× speed)" width="88%"></p>

### Baekjoon · 1158 Josephus problem

Open the problem, write the approach and the code, pick tags, and commit. The solve then shows up in the study calendar and the progress page.

<p align="center"><img src="docs/assets/demo-baekjoon.gif" alt="Opening Baekjoon 1158, recording the solution, committing it and checking it in the study calendar and progress page (2× speed)" width="88%"></p>

### Codeforces · 2284A1

The same flow with a Codeforces problem, including picking the tags the app suggests when saving.

<p align="center"><img src="docs/assets/demo-codeforces.gif" alt="Opening Codeforces 2284A1, recording the solution, picking tags, committing and checking it in the study calendar and progress page (2× speed)" width="88%"></p>

## Screens

<p align="center">
  <img src="docs/assets/screens/survey.jpg" alt="Start survey: goal, level, rating, target date, daily study time" width="32%">
  <img src="docs/assets/screens/dashboard.jpg" alt="Dashboard: today's picks and why each was picked" width="32%">
  <img src="docs/assets/screens/workspace.jpg" alt="Code workspace: connecting the solution repository" width="32%">
</p>
<p align="center">
  <img src="docs/assets/screens/calendar.jpg" alt="Study calendar: weekly plan and scheduled problems" width="32%">
  <img src="docs/assets/screens/analytics.jpg" alt="Progress: solved problems, yearly activity map, recent solves" width="32%">
  <img src="docs/assets/screens/settings.jpg" alt="Settings: accounts and the solved.ac connection (sign in with ALDY or own key)" width="32%">
</p>
<p align="center">Start survey · Dashboard · Code workspace · Study calendar · Progress · Settings</p>

## How it works

<p align="center"><img src="docs/assets/flow-en.png" alt="The learner answers a survey, the recommender builds today's picks, and each solve that is written up and committed updates the study record DB, which feeds the next picks" width="100%"></p>

1. **Start survey**: your goal (coding interviews, contest rating, or the basics), level, target date, daily study time and, optionally, a Codeforces or AtCoder target rating. Only the goal is required, and the answers stay on this computer.
2. **Recommender**: estimates your mastery of each concept and your chance of solving each problem from the survey and your study record.
3. **Today's picks**: the dashboard shows today's problems and why each one was picked.
4. **Open a problem**: open it in the code workspace, or paste its URL.
5. **Write it up**: paste your code into the Markdown log and write your approach above it.
6. **Pick concepts**: choose the right ones from the concept chips the app suggests. You can pick several.
7. **Commit**: Ctrl+Enter commits the log to your own Git repository.
8. **Study record DB**: the committed record (problems, time, concepts) goes into a SQLite database on this computer.
9. **Next picks**: as the record grows, the next picks are recalculated. The same record also feeds the study calendar, progress, explore and contests views.

<!-- evidence:start -->
## How picks are scored

<p align="center"><img src="docs/assets/evidence/mechanism-en-light.svg" alt="Six steps from solve records to concepts, ability, filter, score and rank, with the weight of each criterion" width="100%"></p>

- Only solved records are used. When you save a solve you mark whether you used AI or a web search; ability rises with solves on your own, and helped solves become review items.
- The score is a weighted sum of the criteria. The weights are set by hand.
- Solved problems and problems picked in the last 30 days are skipped. Baekjoon is picked separately on the solved.ac level scale.

## Verified results

- **Concept tag suggestion**: the right concept is among the 5 tags suggested on save in 87.6% of cases (85 of 97 public solution posts, 95% CI 81–95%).
- **Computation time**: one pick in a fresh process takes a median of 348.9 ms and a p90 of 393.5 ms (20 runs).
- **One real pick**: in a pick the app saved on 2026-12-10, the top problem's estimated solve chance was 72% and the other 15 candidates' was 41% (target 70%).

Score formulas, the problem catalog, evaluation data, metrics and reproduction steps are on
[Method and results](https://aldy.hun-bot.dev/en/research/). Scripts and data are in [research/evidence](research/evidence/README.md).
<!-- evidence:end -->

<p align="center"><img src="hosted/public/boj/logo.png" alt="Baekjoon Online Judge" height="48"><br><sub>Baekjoon problems come from <a href="https://www.acmicpc.net">Baekjoon Online Judge</a>. ALDY는 백준 온라인 저지의 공식 앱이나 제휴 앱이 아닙니다 (ALDY is not an official or affiliated app of Baekjoon Online Judge).</sub></p>

<p align="center">Contact · <a href="mailto:contact@hun-bot.dev">contact@hun-bot.dev</a></p>
