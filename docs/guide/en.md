# ALDY user guide

[한국어](ko.md) · [English](en.md) · [日本語](ja.md)

ALDY is a local study app that uses your Git solution history to organize practice and review.
The daily workflow is **solve on the problem website → record in Markdown → save and commit**.

The current app is a development preview focused on Apple Silicon Macs. The installer is not yet cleared for general public distribution.

## 1. Set up your solution repository

1. Place a trusted `ALDY.app` in your Applications folder and open it.
2. On first launch, start fresh or explicitly copy an existing learner database. Keep the original separately.
3. Open **Code Workspace** (`코드 워크스페이스`) and connect a Git solution repository.

| What you have | Choose |
| --- | --- |
| An existing local Git folder | Connect an existing repository (`기존 저장소 연결`) |
| No solution repository yet | Create a new repository (`새 저장소 만들기`) |
| A repository on GitHub | Clone from GitHub (`GitHub에서 복제`) |

Open Settings with the gear icon at the bottom left. Its path field shows the selected repository.
GitHub sign-in is optional; an existing local repository is enough to begin.

## 2. Choose language and appearance

Use the translation icon in the upper-right toolbar to choose 한국어, English or 日本語. The preference is saved locally.
The sun, monitor and moon select light, system and dark appearance.

Localization currently covers selected shell labels, including the today-file action and some editor/account buttons.
Many settings descriptions, account status messages and embedded learning pages still use Korean. Korean labels are included below where needed.

## 3. Add a problem by URL

1. Copy a **problem page URL** from LeetCode, Codeforces or AtCoder.
2. Select **Add Problem** (`문제 추가`) or press `⌘P`.
3. Paste the URL and confirm **Add to today’s Markdown** (`오늘 Markdown에 추가`).

Supported examples:

```text
https://leetcode.com/problems/two-sum/
https://codeforces.com/problemset/problem/4/A
https://atcoder.jp/contests/abc100/tasks/abc100_a
```

ALDY identifies the platform and problem ID locally. It adds a link row and an empty Python code block to the daily file,
typically `<platform>/YY-MM-DD.md`. Daily dates use Korea Standard Time. `SOLVES.md` at the top of the repository lists every solve across platforms, newest first and grouped by month: date, platform, problem number and title linked to the official page, result, time, concepts and a link to that day's log. ALDY rebuilds it and adds it to every commit that touches a daily log; it never holds problem statements. Edit the daily log, not this file. A `SOLVES.md` you wrote yourself is left alone. The heading defaults to the URL’s problem ID.

**Adding a problem does not import your LeetCode code or submission result.** Solve on the platform and paste the code you want to keep into the block.
For another language, edit the code-fence language yourself.

**Baekjoon problems open inside the app.** Click **Open problem** in the record bar, or a Baekjoon link in your picks, and the code workspace opens with the official problem page, unchanged, in the left half and the editor in the right half, at the same width, so you can read while you type. **Swap sides** moves the problem to the right, and the app remembers the choice. Opening another problem replaces the page in place; **Close problem** folds it away and **Open in browser** shows it in your default browser. While a dialog or Settings is open, the problem page is hidden for a moment.
The app never reads or saves the page's content and never submits for you: sign in and submit on that page yourself. Links that leave Baekjoon open in your default browser. LeetCode, Codeforces and AtCoder problems still open in your default browser.

**Open Today Markdown** opens today’s file or creates it if absent. Hover or focus the adjacent `(i)` for an explanation.
The file-list toggle only collapses or expands the left file panel.

## 4. Record your result and save

```md
# 2026-11-11

| Problem | Result | Time | Review | Memo |
| --- | --- | --- | --- | --- |
| https://leetcode.com/problems/two-sum/ | 1 | 12m | 0 | Solved with a hash map |
```

| Column | What to enter |
| --- | --- |
| Problem | Problem URL |
| Result | `1` if solved, `X` if you could not solve it on your own; `0` or blank while you are still working on it |
| Time | Your reported duration, such as `12m`; blank if unknown |
| Review | `1` if you solved it with AI or web-search help, `0` if on your own (official references only count as `0`). Left empty, the solve counts as "help unknown" and is not used for the skill estimate |
| Memo | Approach, observations or what to revisit |

Korean headers `문제 | 결과 | 시간 | 복습 | 메모` are also supported. A blank result does not become a completed attempt.
ALDY does not infer your solving time from submission timestamps. See the [record format reference](../architecture.md#input-format) for legacy formats.

Select **Save** or press `⌘S`. Restoring an editor draft is different from saving the file or committing it to Git.

## 5. Commit to update learning history

1. Open the **Git** panel and check the included paths and commit message.
2. Preview the changes and inspect your result, time and notes.
3. Commit the selected files.
4. Check the dashboard, calendar or solution history for the imported record.

Ingestion needs an active catalog. Unrecognized problem identities or ambiguous results may be skipped.
Editing an already-imported date’s result does not automatically overwrite its stored outcome.

**Save, Commit and Push are separate actions.** Push to GitHub only when you choose to do so.
Remote synchronization is a separate opt-in setting. Back up before attempting history repair or destructive Git operations.

## 6. Use the learning screens

| Screen | Purpose |
| --- | --- |
| Dashboard (`대시보드`) | Today’s plan and pending reviews |
| Calendar (`학습 캘린더`) | Records and scheduled items by date |
| Problem Explorer (`문제 탐색`) | Search catalog problems and your records |
| Analytics (`학습 분석`) | Recorded attempts, solves, time and topic distributions |
| Contests (`프로그래밍 대회`) | Schedules and participation records |
| Company Preparation (`기업별 준비`) | Compare your history with installed company lists |

A learning catalog contains problem metadata such as titles, links, difficulty and concepts. It is separate from your code and study history.
Without a catalog, recommendations and ingestion may be unavailable; you can still write Markdown.
Company lists do not guarantee interview questions. Catalog and company-data redistribution rights require separate review.

**Aldy** sits at the right end of the status bar on every screen. Click her to talk; the shirt icon beside her opens Settings → **Character**, where you choose Live2D Aldy, robot Aldy or none.
**Reviews.** A problem marked Review `1` (solved with help) or Result `X` (not solved) comes back from the next day under **Today’s reviews** on the dashboard. Solve it again, or choose **Similar problem**. Once you solve it on your own, one similar problem follows three days later; solve that one alone too and the review is over. Set how many a day and how far apart in **Learning › Plan › Review**; saving applies it to the engine at once.

**When you could not solve it.** Press **Wrong** in the record bar and it asks whether to keep going. **Not solved** records `X` and schedules a review.
**Time check.** 40 minutes after you open a problem, the record bar tells you once: that is about what a company test gives one problem. It asks once more at the time by which 80% of the people who solve it are done (50–120 minutes). If your purpose is contests, only the second one appears. Choose **Not solved** or **Keep going**.
**Baekjoon level.** Record whether you solved a problem alone, with help or not at all, and the difficulty of the picks follows. Missing an easy problem lowers the level a lot, missing a hard one a little. Only the first result of a problem counts.
**Types up to your test date.** Choose coding tests as your purpose and enter a target date in the survey: the picks then fill 27 problem types up to that date, one problem each, then three, then six. The goal row and the Baekjoon picks on the dashboard show how many types you have solved and how many problems are left.
**Draw tickets.** Each problem you solve above your own level gives one ticket. Your own level is the engine's estimate from your records before that solve, on Baekjoon, Codeforces and AtCoder (LeetCode has no rating, so it gives none). A draw in the dashboard's **Draws** row opens one locked expression, hair colour, outfit or robot face. Help from AI or search is not checked; it is up to you.
**Today's task.** Every problem recorded today counts, from any site. Set a daily count (1–10) on the task row; without one, today's recommendations decide.
**Solving in a row in the workspace.** Open a problem from the workspace's **Recommended problems** list, record it, then **Solve next** opens the next one. **Import today's solves** in the toolbar puts today's placement problems and synced Codeforces/AtCoder submissions into today's log files (nothing is committed).
**Typing help.** In Python, C++, Java and JavaScript code blocks and files, Enter, Tab and brackets keep the indentation.

## 7. Sign in and recover account access

Open the rightmost account control, select Login, and enter the displayed code on GitHub’s authorization page.
After signing in, press **Choose repositories ↗** in Settings → **Repository · GitHub** and pick on GitHub the repositories ALDY may write. ALDY does not write any other repository.
After account verification, ALDY displays your profile image or initials and username. Logout removes the app’s saved credential; it does not delete local solution files.

| Message or state | Next action |
| --- | --- |
| `GitHub 로그인이 필요합니다.` — signed out | Sign in if needed; local work can continue without it |
| `저장된 GitHub 로그인 정보를 확인할 수 없습니다.` — saved credential unavailable | Choose Retry (`다시 확인`) and approve system access if requested |
| Account metadata could not be loaded | Check your connection and retry |
| Authorization denied or expired | Approve on GitHub or start sign-in again |

A credential-read failure alone does not prove that you are signed out or that the token expired.
After an update, macOS asks for Keychain access once on the first start. Choose **Always Allow** and it does not ask again for that version. If you deny it, it does not ask again until you choose Retry (`다시 확인`) in the account menu.
Never share Keychain passwords or tokens. Report repeated errors with their timing and wording rather than deleting Keychain entries blindly.
Developer Client ID input is a fallback for builds without a configured login app; normal users do not need to enter it.

## 8. Import submissions and back up

Baekjoon problems (picks and the explorer) come from solved.ac. Choose how in Settings → **Accounts · solved.ac key** under **solved.ac connection**.

- **Sign in with ALDY (no key)**: press **Sign in with solved.ac** and approve on the consent page in your browser. Requests go through ALDY's relay, and each person has an allowance. A bar on the same screen shows the share used, and it refills every day at 00:00 Korea time. Open **What each feature uses** to see what each button uses at once and how many more times it works.
- **My app key**: save the Client ID and Client Secret of a solved.ac app you made. Requests skip the relay, and the bar shows what solved.ac says is left. The key stays in this computer's keychain and shows as ****.

Steps to get a key (when you choose **My app key**):

1. Sign in to solved.ac and create an app in the developer console.
2. Register three redirect URIs: `http://localhost:47823/oauth/solvedac/callback`, `…47824…`, `…47825…`.
3. Save the Client ID and Client Secret.
4. If you reissue the secret, the old one stops working. Save the new one again.

**Coming back after a break.** If you solved Baekjoon problems before and paused, press **Sign in with solved.ac** there, then **Import past Baekjoon solves** in Settings → **Goal · survey · placement test**. Only the levels of solved problems are imported, not dates or solutions. Imported solves set only the start level and are not added to your records. The start is the 75th percentile of your past levels: for people coming back after a break, it was the value closest to their skill now. If your level has dropped, the placement test corrects it.

To check your level now, press **Start placement test**. Baekjoon problems open one at a time; answer with the buttons above the problem. A solve moves the level up, a miss moves it down. **Too easy** and **Too hard** skip a problem without solving it to the end. You can finish after 5 problems; the test ends at 8. The result sets only the start level and is not added to your records. From then on, problems you solve alone raise the level, and problems solved with help or not solved lower it.

Survey question 5 (Coming back after a break) is optional. It asks you to agree to answer truthfully, how long you paused, and the last day you solved a problem without AI help. These answers are stored only; they do not change the start level.

The sign-in token, the imported summary and the placement result stay on this computer. With **My app key**, solved.ac requests go straight from this computer; with **Sign in with ALDY (no key)**, the relay passes them to solved.ac.

**Recommendation feedback (optional).** In Settings → **About the app** → **Recommendation feedback**, press **Participate**; after you solve a picked problem, ALDY asks once whether it helped. When a month ends you see what would be sent, and nothing goes until you press **Send recommendation feedback**. The first send checks your account once, with your solved.ac sign-in or a GitHub code. Handles, code and notes are never sent, and **Stop participating** also deletes what you sent.

In Settings, submission import (`플랫폼 제출 가져오기`) uses a Codeforces handle or AtCoder ID to fetch **results**.
It does not fetch solution code or LeetCode submissions. Imported rows leave Review blank: write `1` if you had help, `0` if you solved it alone. If your goal in the survey is contests and you chose every site, your official Codeforces rating comes with the import and recommendations use it; until your sixth rated contest they use the rating you entered in the survey. Large additions may require confirmation; files with unsaved drafts may be skipped.
Inspect the generated rows, then commit them yourself.

Open **Goals · Timer · Backup** (`목표 · 타이머 · 백업 열기`) and **Backup · Restore** (`백업 · 복원`) to export learner data.
Back up your Git solution repository separately. Do not assume the learner export includes credentials or every code file.
Before upgrading, close the app and keep both a learner backup and a copy of the repository.

Core study records and learning calculations are local. Optional GitHub sign-in, cloning, Push, submission imports,
contest synchronization and explicitly configured external explanation services may use the network.
