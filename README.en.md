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

ALDY is a desktop app that keeps a daily Markdown log of the algorithm problems you solve, and uses that log alone to recommend the next Codeforces, AtCoder and Baekjoon problems.

## Install

**macOS (Apple Silicon)**: ALDY is not notarized by Apple, so macOS blocks it the first time.

1. Open the `.dmg` and move ALDY to the Applications folder.
2. Open ALDY. When the warning appears, click "Done" to close it.
3. Go to System Settings › Privacy & Security and click **Open Anyway** in the Security section near the bottom.
4. Enter your password and click "Open" again. From then on it opens normally.

**Windows (x64)**: Run `ALDY_<version>_x64-setup.exe`. The installer is unsigned, so if SmartScreen appears, click **More info › Run anyway**.

## Videos

Both videos play at 2× speed. The app is shown with its Korean interface.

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
  <img src="docs/assets/screens/settings.jpg" alt="Settings: repository and account links" width="32%">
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

### Why this problem

<p align="center"><img src="docs/assets/evidence/why-this-problem-en-light.svg" alt="Estimated solve chance: rank 1 72%, the other 15 candidates 41%, target 70%" width="100%"></p>

- ALDY estimates your chance of solving each problem from your records and gives the largest weight (0.5) to problems near the 70% target. The further from the target, the lower this criterion.
- In a pick the app saved on 2026-12-10, the top problem was at 72% and the other 15 candidates at 41%.

## Results

### Concept tags suggested when you save

<p align="center"><img src="docs/assets/evidence/concept-benchmark-en-light.svg" alt="Right concept among the 5 suggested tags: 87.6%" width="100%"></p>

- When you save a solve, ALDY reads your memo and code and suggests 5 algorithm tags.
- The tags you pick build your concept mastery and feed two criteria of the next picks: learning need (C) and concept link to records (K). A concept you have solved often gets a lower C, so other concepts move up; problems with concepts in your log get a higher K.
- Concepts for Baekjoon solves come from your saved tags. The solve chance is computed from platform rating and problem difficulty.
- 87.6% is the accuracy of this suggestion step: in 97 public solution posts (one core concept, Baekjoon problems), the right concept was among the 5 tags in 85 (87.6%, 95% CI 81–95%).
- The right concept is the problem's official solved.ac tags, mapped to ALDY concepts.

### Computation time

<p align="center"><img src="docs/assets/evidence/performance-en-light.svg" alt="One pick in a fresh process: median 348.9 ms" width="100%"></p>

- One pick in a fresh process: median 348.9 ms, p90 393.5 ms (20 runs). Loading the problem catalog takes 310.8 ms of it.

## Research and validation

- [Evaluation data, metrics and reproduction](research/evidence/README.md)
- [Scoring formulas](research/evidence/MECHANISM.md)
- [Pick example data](research/evidence/viz/why-this-problem.json)
<!-- evidence:end -->

<p align="center"><img src="hosted/public/boj/logo.png" alt="Baekjoon Online Judge" height="24"><br><sub>Baekjoon problems come from <a href="https://www.acmicpc.net">Baekjoon Online Judge</a>. ALDY는 백준 온라인 저지의 공식 앱이나 제휴 앱이 아닙니다 (ALDY is not an official or affiliated app of Baekjoon Online Judge).</sub></p>

<p align="center">Contact · <a href="mailto:contact@hun-bot.dev">contact@hun-bot.dev</a></p>
