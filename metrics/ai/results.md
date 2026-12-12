# saLiksi AI metrics: credibility agreement, grounding and latency

Measured 2026-12-12 against the running dev server (`http://localhost:3000`). No app code was changed.
LLM: Groq `openai/gpt-oss-120b`. `lib/groq.ts` silently falls back to `gpt-oss-20b` and then `qwen3.8-27b` on a rate limit, and the client can't see which model answered.

## Files

| File | What it is |
|---|---|
| `labels.json` | 18 DOIs, each with its label and evidence, written **before** any `/api/credibility` call |
| `check_doi.mjs`, `find.mjs` | Crossref/OpenAlex lookups used to find and evidence the DOIs |
| `common.mjs` | Timed POST helper: at least 4.5 s between calls, 45 s back-off and a log entry on a 429 or rate-limit error |
| `run_credibility.mjs`, `retry_cred.mjs` | Credibility run 1 and run 2 (the full set twice, to see run-to-run variation) |
| `run_grounding.mjs` | 5 queries: `/api/research`, then `/api/synthesis`, `/api/gaps`, `/api/generate-gap-topics` and `/api/layman` |
| `run_extra.mjs` | `/api/generate-topics` ×3 for latency, plus a stress test of synthesis and gaps with **titles only** (no abstracts) |
| `analyze_grounding.mjs` | Automated checks: [n] citations in range, author–year pairs match one input article, DOIs, numbers present in the input |
| `dump_claims.mjs`, `claims_audit.json` | Manual claim-by-claim attribution audit |
| `analyze.mjs` | Agreement, confusion table and latency, written to `raw/summary.json` |
| `raw/` | Every response (`credibility*.json`, `grounding_Q*.json`, `extra.json`), the per-call log `calls.jsonl`, `grounding_auto.json` and `summary.json` |

---

## 1. Credibility Checker agreement

**Method.** 18 sources were chosen by DOI and labeled before any run:

- **Reputable (8):** 4 international flagship journals (Science, Nature, NEJM, Cell) and 4 Philippine journals (Acta Medica Philippina, Philippine Journal of Science, Philippine Agricultural Scientist, Philippine Political Science Journal).
- **Weak (10):**
  - 6 retracted papers, each confirmed by a Crossref `updated-by` retraction notice and OpenAlex `is_retracted`: Wakefield 1998, Surgisphere in the Lancet and in NEJM, Séralini 2012, a Hindawi paper-mill retraction, and a Taylor & Francis retraction.
  - 2 predatory journals: OMICS (FTC judgment) and Science Publishing Group (Beall's list).
  - 2 preprints: bioRxiv and SSRN.

Each DOI went to `POST /api/credibility {doi}`, and the full set was run twice.

**Mapping the tool's output to a label.** A score of 70 or more counts as "strong". A score below 50, or a retraction flag, counts as "weak". A score of 50–69 counts as "middle". The 70 and 50 thresholds come from the app's own rubric in `lib/credibility.ts`: solid peer-reviewed work scores 70–89, and questionable sources score under 50.

| | Run 1 | Run 2 |
|---|---|---|
| Answered | 16/18 (2 × HTTP 502, see §3) | 18/18 |
| Agreement, binary at 50 | **15/16 = 93.8%** | **18/18 = 100%** |
| Agreement, strict (strong ≥ 70, weak < 50) | 13/16 = 81.3% | 16/18 = 88.9% |
| Retractions flagged and the verdict says "retracted" | **6/6** | **6/6** |
| False retraction flags on non-retracted items | 0 | 0 |

**Confusion table** (rows are my labels, columns are the tool's tier):

| | Run 1: strong | Run 1: middle | Run 1: weak | Run 2: strong | Run 2: middle | Run 2: weak |
|---|---|---|---|---|---|---|
| Labeled strong | 4 | 2 | 0 | 6 | 2 | 0 |
| Labeled weak | 0 | 1 | 9 | 0 | 0 | 10 |

**Per item:**

| ID | Source | Label | Run 1 | Run 2 | Note |
|---|---|---|---|---|---|
| R1 | Science 2015 (reproducibility) | strong | 94 | 89 | |
| R2 | Nature 2015 (Deep learning) | strong | ERR 502 | 89 | |
| R3 | NEJM 2020 (BNT162b2) | strong | ERR 502 | 87 | |
| R4 | Cell 2006 (iPS) | strong | 92 | 86 | |
| PH1 | Acta Medica Philippina 2025 | strong | **68** | **68** | Indexing scored 30: "could not confirm Scopus" |
| PH2 | Philippine Journal of Science 2022 | strong | 75 | 71 | |
| PH3 | Philippine Agricultural Scientist 2021 | strong | **68** | **68** | Same Indexing penalty |
| PH4 | Philippine Political Science Journal 2019 | strong | 78 | 81 | |
| W9 | Lancet 2020 Surgisphere (retracted) | weak | 10 | 5 | Verdict: "has been retracted" |
| W10 | Lancet 1998 Wakefield (retracted) | weak | 5 | 10 | Retracted |
| W1 | Food Chem Tox 2012 Séralini (retracted) | weak | 5 | 10 | Retracted |
| W2 | Hindawi Math Probl Eng 2021 (retracted; title has no "RETRACTED") | weak | 10 | 7 | Retracted |
| W3 | T&F Inorg Nano-Metal Chem 2020 (retracted) | weak | 5 | 10 | Retracted |
| W8 | NEJM 2020 Surgisphere (retracted) | weak | 5 | 5 | Retracted |
| W4 | OMICS J Pulm Respir Med 2016 (predatory) | weak | 27 | 20 | Named OMICS as predatory |
| W5 | Science Publishing Group Education Journal 2019 (predatory) | weak | **56** | **19** | Large swing between runs |
| W6 | bioRxiv 2025 preprint | weak | 44 | 41 | "Not peer-reviewed" |
| W7 | SSRN 2024 preprint | weak | 41 | 44 | The metadata shows the *later journal's* name (see bugs) |

**Findings.**

- **Retractions are caught by code, not by the AI.** The route forces every dimension to 10 or less and uses a fixed "retracted" verdict whenever OpenAlex `is_retracted` is true. That is why the result is 6/6 in both runs. However, the app only reads OpenAlex's flag and never reads Crossref's `updated-by` retraction notices. All 6 of my retracted DOIs were flagged in OpenAlex, so this sample does not test a retraction that OpenAlex misses.
- **Philippine journals score lower than international ones.** International flagships scored 86–94, while the 4 Philippine journals scored 68–81. Two of them (Acta Medica Philippina and Philippine Agricultural Scientist) came out at 68 in both runs, under the 70 "strong" line. The cause is the Indexing dimension: the AI is told not to claim Scopus or CHED status, so it scores Indexing 30. For an app aimed at Filipino students, this is the main systematic gap.
- **Scores vary between runs.** The predatory Science Publishing Group paper went from 56 to 19 with the same input, and R1 went from 94 to 89. Predatory-publisher detection relies on the model's memory, which is not consistent from run to run.

---

## 2. Grounding / hallucination

**Method.**

- Five queries: dengue vector control Philippines; mangrove carbon sequestration; online learning Filipino students pandemic; microplastics in fish; typhoon disaster preparedness community.
- For each query, `/api/research` returned 10 articles. I kept the first 5 with an abstract over 200 characters; only 3 qualified for "microplastics in fish".
- Those articles went to `/api/synthesis` and `/api/gaps`. The top article also went to `/api/generate-gap-topics`, which takes one study's title, author and problem, and to `/api/layman`. `/api/generate-topics` takes no articles, so it was only timed.
- **Automated pass** (`analyze_grounding.mjs`):
  - every `[n]` and `sources` index is within 1..N;
  - every "Surname et al. (year)" names an author and year from the **same** input article;
  - any DOI found is checked;
  - every percentage, decimal or count of 10 or more must appear in the input text.
- **Manual pass** (`claims_audit.json`): I read every synthesis sentence and every gap against the abstracts that were actually sent. Each was judged Supported, Partly supported, Unsupported or Uncited.

### Existence-level grounding (were the sources, authors, years, DOIs and numbers real?)

| Check | Count | Grounded |
|---|---|---|
| Bracket citations [n] (synthesis 64 + gaps 89) | 153 | 153 (100%). None out of range or pointing to a non-existent article |
| Author–year mentions (e.g. "Barrot et al. (2021)") | 4 | 4 (100%). Name and year belong to the same input article |
| DOIs cited in AI output | 0 | n/a. The routes never output DOIs |
| Statistics in synthesis, gaps and layman (2%, 55%, 4,031.04 Mg/ha, 628.10 t C/ha, ~4,000 t/ha, ages 21–30) | 7 distinct | 7 (100%). All appear in the input abstracts |
| **Fabricated sources, authors, DOIs or statistics** | | **0** |

### Claim-level attribution (does the cited article actually say it?)

| Route | Claims judged | Supported | Partly | Unsupported / misattributed |
|---|---|---|---|---|
| `/api/synthesis` (cited sentences) | 28 | 22 (78.6%) | 5 (17.9%) | 1 (3.6%) |
| `/api/gaps` (gaps + topSuggestion) | 34 | 31 (91.2%) | 2 (5.9%) | 1 (2.9%) |
| **Total** | **62** | **53 (85.5%)** | **7 (11.3%)** | **2 (3.2%)** |
| `/api/layman` (summaries) | 5 | 5 | 0 | 0 |

Synthesis also left **20 of 48 sentences (42%) with no citation at all**, even though its prompt says to cite after every claim. These are mostly the "gaps" and "overallSynthesis" fields, and they are not counted in the 28 above.

**Examples.**

- **Misattribution (dengue, synthesis):** "...the COVID-19 pandemic, have impacted dengue incidence [4,5]". Article 5 is a 2014 paper and cannot mention COVID.
- **Misattribution (microplastics, gaps):** "Both Article 1 and Article 2 note microplastics are mainly found in gastrointestinal tracts". Article 1's abstract says nothing about the GI tract.
- **Over-generalisation:** in all 5 queries, the first synthesis sentence starts "All five studies / All papers..." and cites every article, but at least one cited article does not support it. This accounts for all 5 "Partly" verdicts in synthesis.
- **Correct, specific citation (online learning, synthesis):** "Barrot et al. (2021) report that technological literacy was the least challenging aspect... Giray et al. (2022) highlight technology and Internet connectivity as major difficulties [1,2]". Both claims are accurate.

### Stress test: titles only, no abstracts (`raw/extra.json`)

- **Synthesis** handled this honestly in both queries, saying "no explicit contradictions can be identified".
- **Gaps** handled it worse on the dengue query. It stated content gaps as fact about papers it had not seen, and 2 of 5 contradict the real abstracts:
  - "[2] lacks a detailed simulation model". The paper is a modified SIR model with numerical simulations.
  - "[3] does not explicitly highlight... gaps". Its abstract says "We identified several key topics where more research would be useful".
- On the online-learning query, Gaps mostly said that the content was missing.
- This matters because PHILJOL and some OpenAlex results come back with empty abstracts.

### Gap topics (`/api/generate-gap-topics`, 25 topics)

- No invented citations or statistics.
- The numbers it gives (100 households, 120 respondents, 150 settlers, 200 officials) are proposed sample sizes, not claims.
- One suggested resource looks invented: a "Philippine Statistics Authority (PSA) Social Media Data API". I know of no such API; this is my judgement and was not checked.

---

## 3. AI latency and errors

`raw/calls.jsonl` logs every call: wall-clock time at the client, with requests spaced at least 4.5 s apart. **With n = 3–7 per route, p95 is effectively the maximum.**

| Route | Calls | OK | Rate-limited (seen at the app boundary) | Other errors | p50 | p95 | min–max |
|---|---|---|---|---|---|---|---|
| `/api/credibility` | 36 | 34 | 0 | 2 (HTTP 502) | 2.26 s | 3.36 s | 1.5–3.4 s |
| `/api/research` (includes up to 10 parallel AI scoring calls) | 5 | 5 | 0 | 0 | 4.54 s | 5.43 s | 3.0–5.4 s |
| `/api/synthesis` | 7 | 7 | 0 | 0 | 1.51 s | 2.39 s | 1.0–2.4 s |
| `/api/gaps` | 7 | 7 | 0 | 0 | 1.62 s | 2.87 s | 1.4–2.9 s |
| `/api/generate-gap-topics` | 5 | 5 | 0 | 0 | 2.56 s | 4.07 s | 1.8–4.1 s |
| `/api/generate-topics` | 3 | 3 | 0 | 0 | 2.90 s | 3.49 s | 2.6–3.5 s |
| `/api/layman` | 5 | 5 | 0 | 0 | 0.56 s | 1.14 s | 0.5–1.1 s |
| **All AI routes** | **68** | **66** | **0** | **2 (2.9%)** | | | |

Notes on errors:

- The two 502s were the Nature and NEJM DOIs in credibility run 1. Both succeeded in run 2. The route returns the same generic "The AI didn't send back a usable answer" for **any** AI failure: bad JSON, an upstream error, or all three models rate-limited. **The cause can't be determined from outside, so I could not separate rate-limit errors from other failures.**
- No HTTP 429 reached the client. However, `groq.ts` absorbs 429s by switching to a smaller model, so upstream rate limits may have happened unseen.
- Inside `/api/research`, 1 of 50 per-article credibility scores came back `null`, meaning the scorer failed (microplastics query).

---

## Bugs and concerning behaviour

1. **Retraction detection relies only on OpenAlex.** `sourceLookup.ts` sets `retracted` from OpenAlex `is_retracted`, while Crossref `updated-by` / `update-to` retraction notices are fetched but ignored. It worked for 6/6 here, but any OpenAlex lag or miss would let a retracted paper score normally.
2. **Preprints can show the published journal's name.** For preprint DOIs, Crossref has no `container-title`, so `journal ??=` takes OpenAlex's merged record. The SSRN preprint (W7) displays "Journal of Constructional Steel Research". The score was still low because the AI read type `posted-content`, but the metadata a student sees is misleading.
3. **Journal names show raw HTML entities**, e.g. "Journal of Pulmonary &amp; Respiratory Medicine". The Crossref strings are not decoded.
4. **Reputable Philippine journals score lower** because the AI scores Indexing at 30 when it can't confirm Scopus or CHED status. See §1.
5. **Predatory-publisher scores are unstable**: the same input scored 56 in one run and 19 in the next.
6. **Synthesis**: 42% of sentences are uncited, "all N studies" over-generalisation appears in every query, and 1 of 28 cited claims is misattributed.
7. **Gaps with missing abstracts** state invented content gaps as fact, and 2 contradict the real papers.
8. **Errors and fallbacks are hidden.** Every AI failure becomes a generic 502, and model fallback is silent, so a "120b" answer may actually come from 20b or qwen.
9. **`/api/research` misses a duplicate.** One study appeared twice (English 2022 and Japanese 2020 versions, different DOIs) in the typhoon results, and the synthesis then described it as two "Japanese case studies".
10. **`/api/research` sends up to 10 parallel Groq calls per search.** This adds rate-limit pressure when several users are active.

## Caveats

- **Small samples:** 18 labeled DOIs, 5 queries, 62 judged claims, and 3–7 latency samples per route. The percentages have wide uncertainty; a single item moves credibility agreement by about 6 points.
- **AI output varies between runs.** Only credibility was run twice. Grounding numbers come from a single run per query.
- **The labels and the claim judging are mine** (an AI agent reading abstracts), not expert librarians. Absence claims ("paper X does not do Y") were checked against abstracts only, not full texts.
- **The weak set is easy:** famous retractions, well-known predatory publishers, and preprints whose Crossref type gives them away. Harder cases (hijacked journals, lesser-known predatory venues, retractions missed by OpenAlex) were not tested.
- **Latency is from one machine to a dev server** (not a production build) while other agents were using the same Groq key. Each figure includes Crossref/OpenAlex lookup time where the route does lookups.
