# saLiksi search metrics (`POST /api/research`)

Run date: 2026-12-12, against the local dev server (`http://localhost:3000`, `next dev`). Single run. Raw data in `raw/`, computed numbers in `metrics.json`.

## Headline numbers

| Metric | Value |
|---|---|
| Latency, 20 queries, default mode | p50 **3.62 s**, p95 **4.47 s**, max 4.57 s, min 2.37 s (mean 3.56 s) |
| Latency, 12 PH queries, `localSourcesOnly: true` | p50 **3.46 s**, p95 **4.40 s**, max 4.68 s, min 2.93 s (mean 3.55 s) |
| Error rate | **0 / 32** requests (all HTTP 200, all returned 10 articles) |
| Precision@10, all 20 queries (default mode) | **0.835** |
| Precision@10, 12 PH queries (default) | **0.733** |
| Precision@10, 8 general queries (default) | **0.988** |
| Precision@10, 12 PH queries (`localSourcesOnly`) | **0.675** |
| Local share, PH queries, code's `localSource` flag | default **47.5 %** -> localOnly **100 %** |
| Local share, PH queries, broad rule (flag OR PH in title/abstract/journal) | default **95 %** -> localOnly **100 %** |
| PHILJOL results returned | **0 of 320** |
| Metadata (all 320 returned articles) | DOI **89.7 %**, abstract **72.8 %**, year **100 %**, authors **98.4 %**; all four **65.0 %** |
| AI credibility score missing (`credibility: null`) | **46.6 %** of articles |

## What the route actually does (read from `app/api/research/route.ts`)

- **OpenAlex** `works?search=` with `per-page=15`. With `localSourcesOnly`, adds `filter=institutions.country_code:PH`, i.e. "local" means *at least one author has a Philippine institution affiliation*, not that the topic is Philippine. `localSource` is set from the same author-affiliation test in both modes.
- **PHILJOL** is fetched only when `localSourcesOnly` is true or OpenAlex gave < 5 results (page 1 only). It requests the first page of the OAI-PMH `ListRecords` feed (not a search) and keeps up to 4 records whose title contains the whole query or whose description contains the query's first word.
- **Semantic Scholar** (`limit=10`) only when `localSourcesOnly` is false.
- **CrossRef is not called by this route** (it is used by other routes such as citation/credibility via `lib/sourceLookup.ts`).
- Results are concatenated in the order OpenAlex -> PHILJOL -> Semantic Scholar, deduplicated by `doi || lowercased title`, **cut to the first 10**, then each of the 10 is sent to an LLM credibility scorer (`lib/credibility.ts`, Groq) in parallel, then stably sorted so `localSource: true` items come first. There is no relevance re-scoring; order within each group is OpenAlex's relevance order.

## Method

- 20 queries (`queries.json`): 12 Philippine-specific, 8 general. Script `run.mjs`: Node 'fetch', strictly sequential, 1.5 s pause between calls, 120 s timeout. One warm-up call ("warm up query education", 4.27 s) was made first and discarded. Order: 12 PH (default), 8 general (default), then the 12 PH again with `localSourcesOnly: true`. Latency = wall-clock time from request to parsed JSON on the same machine as the server.
- Error = non-200, network error, or a response without an `articles` array.
- Percentiles use linear interpolation over the n samples (with n = 12 or 20, p95 is essentially the second-highest value).
- Relevance: I (Claude, an AI) judged the top 10 of each of the 32 result lists from title + abstract (+ journal) using the rule below, written before judging. Judgments are in `judgments.json`; `dump.mjs` prints what was judged.
- `analyze.mjs` computes everything in `metrics.json` from `raw/` and `judgments.json`.

### Relevance judging rule (fixed before judging)

An item is **relevant** only if its title/abstract shows it is substantively about the query's core topic **and** meets every explicit constraint in the query:
1. **Place**: the named place (Philippines, Metro Manila, Leyte, Taal), or a larger area that contains it and is clearly the study area (e.g. "Eastern Visayas", or Philippines-wide Haiyan recovery for the Leyte query). Another country = not relevant. If the place cannot be seen in the title/abstract = not relevant.
2. **Population** (e.g. nurses, college students, households).
3. **Facet** words (e.g. *outcomes*, *recovery*, *outbreak*, *degradation*, *impact*, *household*, *mitigation*). A paper on the right topic that misses the facet (e.g. Taal volcanology with no impact angle; SHS *implementation* for "SHS *outcomes*"; national remittance macroeconomics for "remittances *household*") = not relevant.
4. **Not a research item**: peer-review reports, decision letters, author responses = not relevant.
5. **Duplicate of a higher-ranked item** (same title and same/overlapping authors, e.g. a second SSRN version or a book-chapter reprint) = not relevant. Different papers that happen to share a title (different authors) are judged on their own.
6. Title-only items (no abstract) are judged from the title; if still ambiguous, not relevant.

Sensitivity: rule 3 is strict. The "K-12 senior high school outcomes" query scores 0.1 in both modes almost entirely because of the "outcomes" facet. Without it most results would count, and PH precision would rise to roughly 0.8.

### Local-source rule

- **Flag rule** (how the code marks local): `localSource === true` (OpenAlex author with PH affiliation) or `source === "PHILJOL"`.
- **Broad rule** (Philippines-focused study): flag rule OR the title/journal/abstract mentions the Philippines, Filipinos, or a Philippine place or term (regex in `analyze.mjs`, e.g. Manila, Leyte, Taal, Cebu, jeepney, OFW).

## Per-query results

`flag` = items with `localSource: true`; `broad` = broad-rule Philippine items; `cred null` = items whose AI credibility score failed.

| # | mode | group | query | latency (s) | P@10 | flag | broad | cred null |
|---|---|---|---|---|---|---|---|---|
| 0 | default | ph | flood risk Metro Manila | 2.37 | 1.0 | 3/10 | 10/10 | 0/10 |
| 1 | default | ph | K-12 senior high school outcomes Philippines | 3.63 | 0.1 | 8/10 | 10/10 | 0/10 |
| 2 | default | ph | Filipino nurses migration | 3.73 | 1.0 | 2/10 | 10/10 | 0/10 |
| 3 | default | ph | typhoon Haiyan recovery Leyte | 2.98 | 0.7 | 1/10 | 8/10 | 1/10 |
| 4 | default | ph | mother tongue-based multilingual education Philippines | 4.14 | 1.0 | 7/10 | 10/10 | 0/10 |
| 5 | default | ph | dengue outbreak Philippines | 4.57 | 0.7 | 5/10 | 8/10 | 3/10 |
| 6 | default | ph | coral reef degradation Philippines | 3.75 | 0.9 | 4/10 | 9/10 | 6/10 |
| 7 | default | ph | Overseas Filipino Workers remittances household | 3.59 | 0.6 | 4/10 | 10/10 | 4/10 |
| 8 | default | ph | jeepney modernization program | 3.87 | 1.0 | 7/10 | 10/10 | 4/10 |
| 9 | default | ph | rice production climate change Philippines | 4.46 | 0.9 | 4/10 | 9/10 | 5/10 |
| 10 | default | ph | mental health of Filipino college students | 3.13 | 0.4 | 3/10 | 10/10 | 6/10 |
| 11 | default | ph | Taal volcano eruption impact | 3.12 | 0.5 | 9/10 | 10/10 | 5/10 |
| 12 | default | general | microplastics freshwater | 3.18 | 1.0 | 0/10 | 0/10 | 5/10 |
| 13 | default | general | social media use and adolescent depression | 3.62 | 1.0 | 0/10 | 0/10 | 7/10 |
| 14 | default | general | machine learning crop yield prediction | 3.38 | 1.0 | 0/10 | 0/10 | 5/10 |
| 15 | default | general | effects of sleep deprivation on academic performance | 3.15 | 0.9 | 2/10 | 2/10 | 6/10 |
| 16 | default | general | renewable energy adoption developing countries | 4.08 | 1.0 | 0/10 | 0/10 | 6/10 |
| 17 | default | general | antibiotic resistance in hospitals | 3.65 | 1.0 | 0/10 | 0/10 | 5/10 |
| 18 | default | general | online learning during COVID-19 pandemic | 3.83 | 1.0 | 0/10 | 0/10 | 4/10 |
| 19 | default | general | urban heat island mitigation | 2.98 | 1.0 | 0/10 | 0/10 | 5/10 |
| 20 | localOnly | ph | flood risk Metro Manila | 3.61 | 1.0 | 10/10 | 10/10 | 4/10 |
| 21 | localOnly | ph | K-12 senior high school outcomes Philippines | 3.56 | 0.1 | 10/10 | 10/10 | 5/10 |
| 22 | localOnly | ph | Filipino nurses migration | 4.06 | 0.7 | 10/10 | 10/10 | 5/10 |
| 23 | localOnly | ph | typhoon Haiyan recovery Leyte | 3.01 | 0.5 | 10/10 | 10/10 | 5/10 |
| 24 | localOnly | ph | mother tongue-based multilingual education Philippines | 4.68 | 1.0 | 10/10 | 10/10 | 6/10 |
| 25 | localOnly | ph | dengue outbreak Philippines | 3.41 | 0.4 | 10/10 | 10/10 | 5/10 |
| 26 | localOnly | ph | coral reef degradation Philippines | 2.93 | 0.7 | 10/10 | 10/10 | 6/10 |
| 27 | localOnly | ph | Overseas Filipino Workers remittances household | 3.03 | 0.4 | 10/10 | 10/10 | 7/10 |
| 28 | localOnly | ph | jeepney modernization program | 3.28 | 1.0 | 10/10 | 10/10 | 5/10 |
| 29 | localOnly | ph | rice production climate change Philippines | 3.46 | 0.8 | 10/10 | 10/10 | 7/10 |
| 30 | localOnly | ph | mental health of Filipino college students | 3.45 | 1.0 | 10/10 | 10/10 | 9/10 |
| 31 | localOnly | ph | Taal volcano eruption impact | 4.17 | 0.5 | 10/10 | 10/10 | 8/10 |
## Metadata completeness

"Authors" counts as missing if empty or the placeholder "Unknown Author". "Abstract" is missing if empty (OpenAlex often has no abstract, for example for publishers that withhold them).

| Set | n | DOI | Abstract | Year | Authors | All four | Journal known | Credibility null |
|---|---|---|---|---|---|---|---|---|
| Default mode, 20 queries | 200 | 86.0 % | 69.5 % | 100 % | 97.5 % | 59.5 % | 95.0 % | 38.5 % |
| localOnly, 12 PH queries | 120 | 95.8 % | 78.3 % | 100 % | 100 % | 74.2 % | 100 % | 60.0 % |
| All 32 runs | 320 | 89.7 % | 72.8 % | 100 % | 98.4 % | 65.0 % | 96.9 % | 46.6 % |

## Bugs and surprising behavior found

1. **PHILJOL never contributes.** `https://philjol.info/index.php/oai?verb=ListRecords&metadataPrefix=oai_dc` returned **HTTP 410 Gone** when checked by hand during this session, and 0 of 320 results came from PHILJOL. The route swallows the failure silently. Even if the endpoint worked, the design has two problems. (a) It reads only the first page of the full record feed rather than searching, so matches would be coincidental. (b) PHILJOL items are appended after OpenAlex's 15 results and the list is cut to 10 **before** the local-first sort, so they would be dropped whenever OpenAlex returns 10 or more.
2. **Semantic Scholar never appears.** OpenAlex always returned at least 10 items, which fill the cap of 10 before any Semantic Scholar item. 320/320 results were OpenAlex. In practice the app has one search source.
3. **Credibility scores fail often.** 149/320 (46.6 %) articles came back with `credibility: null`. The first few queries had 0 nulls, and later ones had 4 to 9 out of 10. That pattern fits rate limiting of the LLM scorer during back-to-back requests, but I did not verify the cause. Each search makes 10 LLM calls, which probably accounts for most of the latency.
4. **Non-research records and duplicates get through.** "mental health of Filipino college students" (default mode): ranks 5-10 are six Publons peer-review reports, a decision letter and an author response for the rank-1 paper. They have distinct DOIs, so dedup by DOI misses them. Other cases: three versions of "Motives and Giving Norms Behind Remittances" (two SSRN DOIs plus a discussion paper), two copies of the same Goode 2009 nurse-migration article with consecutive DOIs (localOnly), and a journal article plus its book-chapter reprint (rice/climate, localOnly). Dedup uses `doi || title`, so the same title with different DOIs is never merged.
5. **"local" means affiliation, not topic.** In default mode only 47.5 % of PH-query results are flagged local, yet 95 % are about the Philippines (e.g. foreign-authored Haiyan or MTB-MLE studies). The UI's local-first sort therefore promotes by author country, not by Philippine relevance. `localSourcesOnly` gives 100 % PH-affiliated results but **lower** strict precision (0.675 vs 0.733). It narrows to PH-affiliated papers that match the words but often miss the facet (dengue in general instead of outbreaks; Haiyan geology or fisheries instead of recovery).
6. **General queries leak local results.** "effects of sleep deprivation on academic performance" ranks two small PH-affiliated papers (one a HAL deposit) at #1-#2, ahead of e.g. *Sleep Medicine Reviews*, because of the local-first sort.
7. Minor: one Portuguese-language result for "jeepney modernization program". Some old or low-quality venues rank high (e.g. a 1960 BMJ item with garbled abstract text).

## Caveats

- **Single run** from one machine and network. Upstream APIs (OpenAlex, Groq) dominate latency, so numbers will vary by time of day and connection. n = 12-20 per group, so p95 is not stable.
- **Dev server** (`next dev`), not a production build. The first-call compile time is excluded by the discarded warm-up call, but dev-mode overhead remains.
- **Relevance is AI-judged** (by Claude), with one judge and no human check, from title + abstract only (28 % of items have no abstract). The rule is strict; a more lenient judge would score PH queries higher. Treat precision as approximate, ±0.05-0.1.
- Precision@10 measures the 10 items the API returns (the route never returns more than 10 per page).
- Queries were written by me to resemble student topics; they are not drawn from real user logs.
- The credibility-null rate likely depends on request rate (sequential 1.5 s gaps here). Real users searching less often may see fewer nulls.
