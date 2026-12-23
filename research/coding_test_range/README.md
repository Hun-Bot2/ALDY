# Coding test range check (started 2026-12-20)

Question: does the app's coding_test band Silver III – Platinum IV (hosted/mastery/boj-lane.mjs, CODING_TEST_BAND) match
the levels of real company coding test problems on Baekjoon?

Source: Baekjoon's official workbook "삼성 SW 역량 테스트 기출 문제" (https://www.acmicpc.net/workbook/view/1152, by
baekjoon; /workbook/view is allowed by robots.txt), 45 problem ids in `samsung-workbook-1152.json`. Other companies have
no official Baekjoon workbook, so this covers Samsung only.

Levels: the solved.ac snapshot in github.com/tony9402/baekjoon (`scripts/database.json`, auto-updated; clone of
2026-12-19), because solved.ac itself answered 403 (Cloudflare) from this computer. `measure.py` → `results.json`.

| list | problems | median | 10–90% | inside S3–P4 | below S3 | above P4 |
|---|---|---|---|---|---|---|
| Samsung SW test (workbook 1152) | 37 of 45 | Gold 3 | Gold 5 – Gold 1 | 100% | 0% | 0% |
| tony9402 coding test list, all | 1,049 | Gold 5 | Silver 4 – Gold 2 | 82% | 18% | 0% |
| tony9402, marked recommended | 390 | Gold 5 | Silver 5 – Gold 3 | 80% | 20% | 0% |

No list goes above Platinum 4 (Samsung's hardest is Platinum 5). The lower edge is where they differ: about a fifth of
the prep lists are Silver 4 and below, warm-ups the band leaves out. Missing from the snapshot: 8 Samsung ids (2021–2023).
Not used: Kakao commentary posts (body loads by JavaScript, no levels) and the Programmers kit (Programmers Lv, not
solved.ac levels). Adopted 2026-12-20 (owner: tony9402 as the base, raised for big-company tests): band = tony9402 all-list 10–90%
(levels 7–14) + alpha 2 = Silver 2 – Platinum 5 (9–16). alpha = Samsung median 13 − list median 11; bootstrap 95%
(4,000 resamples): alpha 1–2, lower edge 7–9, upper edge 15–16. Location shift is an approximation: Samsung's spread
(Gold 5 – Gold 1) is narrower than the list's. Only hi limits recommendations (boj-lane.mjs levelWindow).
Kakao 2025 H2 round 1 (7 problems, `kakao-2025h2-1.json`): rated against Baekjoon analogs (same core algorithm from
the commentary, similar limits), median Gold 2, range Silver 4 – Gold 2. Pooled with Samsung the median stays Gold 3,
so alpha stays 2 and the band is unchanged. Three analog levels (2098, 17244, 6064) are recalled, not measured.
Next: Kakao round 2 and other years, Naver.

## Japan and US (2026-12-20, measured apart from the Korean band)

`measure_jp_us.py` → `results-jp-us.json`. Each on its own judge's scale: the solved.ac correspondence table is too coarse
(Bronze V – Gold III all map to AtCoder grey) to convert these lists into Baekjoon levels.

Japan: E869120's 精選100問 (the common Japanese prep list, aimed at 茶・緑 coders on the way to 水色 1200), 71 AtCoder
tasks, 35 with an AtCoder Problems difficulty: median 1166, 10–90% 335–1696 (grey 5, brown 2, green 12, cyan 10, blue+ 6).
No real-company set could be measured: PAST problems carry no difficulty (unrated) and AtCoder Jobs tests are not public,
so there is no Japanese "+alpha".

US: problems asked at Google, Meta, Amazon, Microsoft, Apple in the last six months (liquidslr company-wise lists, 1,070
problems, 558 with a zerotrac contest rating) against NeetCode (450, 151 rated). Median 1639 vs 1679: big tech minus
NeetCode = −39 rating points, 95% −124…+52, so no raise. Shares: NeetCode 150 Easy/Medium/Hard 19/67/14%, big tech
about 30/52/15% (more Easy and slightly more Hard). Ratings cover contest problems only (about half of each list).
Not adopted: the app has no coding-test band for AtCoder or LeetCode yet; the owner decides.

## Official solve rates of Kakao's tests (2026-12-23)

`kakao-official-rates.json`: 40 problems of 6 tests (2018–2022) with the share of correct answers Kakao published, and the
2018 pass rule (4 of 7) with the share that passed by language. The base of the rates is not stated; the 2018 numbers
suggest people who tried the problem. These problems have no solved.ac level yet. Not used in any result so far.

## Two workbooks by people who sat company tests (2026-12-23, `workbooks.py`, description only)

Pasted by the owner (`workbooks-pasted.json`); levels from solved.ac on 2026-12-23. The band is 9–16 (Silver 2 – Platinum 5).

| list | problems | median | 10–90% | in the band | below | above |
|---|---|---|---|---|---|---|
| ses9928: like those met in company tests | 89 | Silver 1 | Silver 5 – Gold 3 | 70% | 30% | 0% |
| danimartinwife: practice after failed tests | 94 | Gold 3 | Silver 3 – Platinum 5 | 78% | 15% | 7% |
| Samsung workbook 1152 (now all 45) | 45 | Gold 3 | Gold 5 – Gold 1 | 96% | 4% | 0% |
| tony9402, all | 1,049 | Gold 5 | Silver 4 – Gold 2 | 74% | 26% | 1% |

- **The +2 of the band comes from Samsung and does not hold for other companies.** Against tony9402 the ses9928 list is
  1 level lower (bootstrap 95% −2 to 0), Samsung 2 higher (1 to 2). One band for all companies sits too high for the first.
- **Working backward (a calculation, not a test).** Level needed to solve 2 of 4 problems with a chance of 70%, by the contest
  formula of `level_link`: 9.5 (Silver 1) for ses9928, 12.6 (Gold 3) for Samsung. If a whole test is easier or harder by what
  `joi_link` saw between kinds of contest, 8.1–11.1 and 11.0–14.4. The level is (Codeforces rating − 202) / 116, not a solved.ac tier.
  Newer tables that start from timed tests sat alone: `research/coding_test_plan`.
- **Limits.** One person's memory of similar problems, without company or year. The second list is practice material, so it
  says nothing about the level of tests. The share of accepted answers on Baekjoon is about answers sent, not people who tried.
