# Concept suggestion benchmark (Korean solution posts)

This benchmark checks how well ALDY's concept suggester (`hosted/mastery/concept-suggest.mjs`) names a problem's concepts from a learner's own notes and code. The inputs are 500 public Korean solution posts on velog.

## What is published and what is not

The posts belong to their authors, so this folder does not contain any text from them. It holds:

| File | Contents |
|---|---|
| `manifest.jsonl` | For each post: set name, velog post id, URL, problem key (`baekjoon:N` or `codeforces:NA`), platform |
| `expected-<set>.jsonl` | Our result for each post: the top five suggestions, the case (A, B or generic) and whether a core concept was in the top five |
| `fetch_posts.py` | Fetches the listed posts from velog into your own private folder (1.2 s between requests) |
| `build_manifest.py` | Maintainer tool that writes the manifest from our private copies |

The gold concepts (official tags) are not published either:
- Codeforces tags come from the public catalog dataset.
- Baekjoon tags come from the solved.ac API, which you query yourself with `lookup_boj_tags.mjs`.

## Sets

| Set | Posts | Baekjoon / Codeforces | Role |
|---|---|---|---|
| `dev-1` | 160 | 123 / 37 | Development: the dictionary was tuned on it |
| `dev-2` | 175 | 169 / 6 | Development: scored once as held-out for v2, then used for tuning |
| `heldout-3` | 165 | 164 / 1 | Held-out for concept-suggest-v3: 45 authors not in dev-1 or dev-2, scored once |

Posts from other blog hosts (tistory, GitHub Pages, Qiita, Zenn) were part of our development set but are left out here. `fetch_posts.py` reads only velog.

## Expected numbers (concept-suggest-v3)

- **A:** a problem with one core concept has it in the top five.
- **B:** a problem with two or more core concepts has at least one of them in the top five.
- **Core concepts:** the official-tag concepts minus generic ones (implementation, sorting and the like).
- **Intervals:** 95% author-level bootstrap.

| Set | A | B | Top-1 is core | Core coverage@5 | ★ precision |
|---|---|---|---|---|---|
| `dev-1` | 0.965 [0.922, 1.00] (86) | 0.979 (47) | 0.752 | 0.898 | 0.651 |
| `dev-2` | 0.854 [0.766, 0.934] (96) | 1.00 (32) | 0.664 | 0.823 | 0.557 |
| `heldout-3` | **0.876** [0.808, 0.947] (97) | 0.939 (33) | 0.600 | 0.842 | 0.539 |

## Reproduce

From the repository root (Python 3 with numpy; Node 22):

```sh
export ALDY_PL=private-learning          # any private folder; posts are written here, never commit it
python3 research/korean_solutions/benchmark/fetch_posts.py research/korean_solutions/benchmark/manifest.jsonl heldout-3
KS_DIR=bench-heldout-3 python3 research/korean_solutions/prepare.py
KS_DIR=bench-heldout-3 node --env-file=.env research/korean_solutions/lookup_boj_tags.mjs   # solved.ac, your own access
python3 research/korean_solutions/eval_shipped_gold.py $ALDY_PL/bench-heldout-3 <catalog.sqlite3> \
  hosted/mastery/solvedac-tag-map.v2.json heldout-3-items.json
node research/korean_solutions/eval_shipped.mjs . heldout-3-items.json heldout-3-summary.json heldout-3-items.jsonl
```

Compare `heldout-3-items.jsonl` with `expected-heldout-3.jsonl` by `post_id`.
- Use the `aldy-cfatbjlc-v1` catalog from the release datasets.
- A post that has been deleted or edited since 2026-12-13 will be missing or differ, so expect small drift in the totals.
- We fetched five posts again this way and matched our stored copies exactly after `prepare.py`.

## Rules for using the posts

- Fetch only what the manifest lists, at the pace the script uses.
- Keep the fetched text in a private folder.
- Do not republish it or train models on it.
- The authors keep all rights to their posts.
