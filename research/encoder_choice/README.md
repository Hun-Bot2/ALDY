# Encoder choice (roadmap M8)

Which off-the-shelf embedding model fits ALDY's own tasks? This is inference only, with no training. It is not evidence of recommendation quality or learner outcomes.

**Decision (owner, 2026-12-11): Qwen3-Embedding-0.6B (Apache-2.0) is the candidate encoder.** It is used as is, without fine-tuning; input choice is in `research/korean_solutions`.

## Tasks

All labels come from the data itself; nobody judged relevance by hand.

| Task | Query → target | Size | Metric |
|---|---|---|---|
| T1 ja→en | AtCoder statement in Japanese → the same problem in English. Run twice: raw, and with `<var>`/TeX math masked so shared formula tokens cannot match | 6,004 pairs | R@1, MRR |
| T2 code→problem | Accepted Codeforces solution → the problem it solves. Code is cleaned first: comments, preprocessor, `using` and `typedef` lines removed | 2,000 queries, 9,936 problems (identical statements merged) | R@1, R@10, MRR |
| T3 statement→tags | kNN (k=10) vote of official Codeforces tags over statement embeddings | 9,636 problems | P@1, R@3 |

Every model gets its own model card's prompts and pooling, in fp32. Lengths are tested at two settings: 512 tokens, and the model's own limit capped at 2,048. Statistics use a paired bootstrap (2,000 resamples) against EmbeddingGemma with a Holm correction. The title-only tag task was dropped: titles carry no algorithm signal.

## Results (v2, 2026-12-11, RTX 3090)

| Model | Licence | Params | T1 masked R@1 | T2 R@10 (≤2,048 tok) | T2 MRR | T3 P@1 |
|---|---|---|---|---|---|---|
| EmbeddingGemma-300m | Gemma Terms of Use | 308M | **0.936** | 0.149 | 0.083 | 0.587 |
| **Qwen3-Embedding-0.6B** | Apache-2.0 | 596M | 0.748 | **0.260** | **0.155** | **0.609** |
| bge-m3 (dense) | MIT | 568M | 0.835 | 0.015 | 0.008 | 0.505 |
| gte-multilingual-base | Apache-2.0 | 305M | 0.745 | 0.017 | 0.008 | 0.522 |
| multilingual-e5-base | MIT | 278M | 0.664 | 0.023 | 0.013 | 0.526 |
| multilingual-e5-small | MIT | 118M | 0.456 | 0.009 | 0.005 | 0.515 |
| all-MiniLM-L6-v2 (EN baseline) | Apache-2.0 | 23M | 0.025 | 0.013 | 0.008 | 0.503 |

Every difference from EmbeddingGemma above has Holm p < 0.001. For T3, a prior baseline that always predicts `math` scores 0.31.

What the numbers say:
- **T1 (Japanese→English):** Unmasked, every strong model scores 0.98–0.997 (v1), because shared math tokens inflate the score. Masked, Gemma clearly leads.
- **T2 (code→problem):** Only Qwen3 and Gemma can link code to a problem. The other models stay near 0.02 whatever the length or cleaning. Cleaning the code and allowing up to 2,048 tokens raised Qwen3's R@10 from 0.183 to 0.260.
- **Licence choice:** Qwen3 (Apache-2.0) beats Gemma on code→problem and statement→tags, which matter most for ALDY. Gemma leads only on cross-lingual matching with Japanese. That margin does not justify carrying Gemma's terms in the app.

Query latency for one text (p50, memo / ~512-token code):

| Model | GPU fp32 | CPU fp32 (31 shared vCPU) |
|---|---|---|
| Qwen3-Embedding-0.6B | 34 ms | 248 / 338 ms |
| EmbeddingGemma-300m | 34 ms | 138 / 255 ms |
| multilingual-e5-small | 8 ms | 26 / 37 ms |

At runtime the app encodes one query per recorded solve; catalog vectors are computed offline. So CPU is enough. The pod CPU is a shared vCPU, so on-device timing still needs a measurement on the target machine.

## Limits

- No Korean queries yet, though ALDY's real input is Korean memos plus code.
- The models may have seen Codeforces and AtCoder text during pre-training. This cannot be controlled.
- T2 measures code↔statement alignment, not whether a recommendation is good.

## History

- v1 (2026-12-10, laptop MPS) was replaced after a review found four defects:
  - 37% of code queries never reached `main` within 512 tokens.
  - Symmetric T3 prompts did not follow the model cards.
  - Math tokens leaked across T1.
  - Bootstrap CIs were unpaired.
- Qwen3 and gte first loaded in their config dtype (bf16/fp16), not fp32. The fp32 reruns differ by ≤ 0.002.

## Files

- `run_encoders.py`: v1 runner (superseded).
- `run_encoders_v2.py`: v2 runner (`ALDY_PL`, `ALDY_DEVICE`, `ALDY_BATCH`).
- `analyse_v2.py`: paired bootstrap and Holm.
- `bench_devices.py`: timing.
- `results.v2.json`: metrics only.

Inputs, per-item arrays and logs stay in `private-learning/encoder-compare-v2/`. Model and dataset receipts sit beside the downloads in `private-learning/`.
