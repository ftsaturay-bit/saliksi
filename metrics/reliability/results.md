# saLiksi API: reliability and input robustness

Measured 2026-12-12 against the dev server at http://localhost:3000 (Next.js 16.2.1, `next dev`). No app code was changed.
Other agents were calling the app and the Groq API at the same time, so LLM-dependent results may reflect shared rate limits.

## Method

- Read all 22 `app/api/**/route.ts` files. **Skipped `/api/dev-trace`** (a developer-console trace generator). Tested the other **21 routes**.
- `robustness.mjs` sent 140 sequential requests: empty body, invalid JSON, missing required fields, wrong types, ~50k-char strings, Tagalog/unicode text (ñ, É, curly quotes, emoji, `<script>`, `\u0000`, `%ZZ`), and malformed URLs/DOIs. Requests that can reach the LLM were spaced at least 6 s apart; the others 0.3 s apart. The client timeout was 90 s and any response over 60 s counted as a hang.
- `followup.mjs` re-ran 2 realistic inputs to confirm one bug. `research-load.mjs` ran the source-fallback observation, one single-request baseline and **one** burst of 5 concurrent `/api/research` requests. `analyze.mjs` produced `summary.json`, `table-routes.md` and `table-cases.md`.
- **Graceful** means either a 4xx with a readable `error` string, or, for valid-but-unusual input such as long or unicode text, a 2xx with a sensible body. Everything else counts as not graceful: any 5xx, a hang, or a 2xx returned for input that should have been rejected.

## Headline numbers (140 cases, 21 routes)

| Metric | Value |
|---|---|
| Handled gracefully | **57 / 140 = 40.7%** (27 clear 4xx + 30 correct 2xx) |
| Bad inputs that should be rejected and got a clear 4xx | **27 / 94 = 28.7%** |
| HTTP 5xx | **79** (66 not counting oversized-input/LLM-limit cases) |
| 5xx with an empty body (unhandled exception) | 27 |
| 5xx on ~50k-char input forwarded to Groq | 13. In 2 of them the leaked message confirms Groq's input-token limit (ITPM 7000, "Request too large"). The other 11 return generic messages, so the cause is likely the same but unconfirmed. |
| Hangs (>60 s) | **0** (max 2.7 s, median 0.1 s) |
| 2xx on bad input | 4 (defenders/evaluate ×2, credibility "not a url", citation fetching 127.0.0.1) |
| Responses that leak internal details | **8** (JS exception text ×6, Groq org ID and provider error ×2) |
| Stack traces in responses | 0. Unhandled errors return a 500 with an empty body in dev mode. |
| Groq 429 rate-limit responses seen in robustness run | 0 explicit. The only provider errors seen were the 2 "Request too large (ITPM)" ones above. |

If the 13 oversized-input cases are counted as provider limits rather than app bugs, the graceful rate is 57/127 = 44.9%. Note that the app has no input-length check of its own, which is why these fail.

## Per-route table

| Route | Cases | Graceful | 4xx clear | 5xx (of which oversized->LLM) | 2xx on bad input | Leaks | Hangs | Max ms |
|---|---|---|---|---|---|---|---|---|
| /api/autocomplete | 6 | 3 | 0 | 3 (0) | 0 | 0 | 0 | 618 |
| /api/bibliography | 8 | 2 | 0 | 6 (1) | 0 | 6 | 0 | 1172 |
| /api/citation | 10 | 8 | 4 | 1 (0) | 1 | 0 | 0 | 1312 |
| /api/credibility | 11 | 5 | 5 | 5 (1) | 1 | 0 | 0 | 860 |
| /api/defenders/question | 6 | 3 | 1 | 3 (0) | 0 | 0 | 0 | 1066 |
| /api/defenders/evaluate | 5 | 3 | 1 | 0 (0) | 2 | 0 | 0 | 854 |
| /api/export | 9 | 3 | 0 | 6 (0) | 0 | 0 | 0 | 2491 |
| /api/extract-pdf | 6 | 2 | 2 | 4 (0) | 0 | 0 | 0 | 1813 |
| /api/pdf-info | 6 | 2 | 2 | 4 (0) | 0 | 1 | 0 | 599 |
| /api/gaps | 7 | 2 | 1 | 5 (1) | 0 | 0 | 0 | 1271 |
| /api/generate-context | 6 | 2 | 1 | 4 (1) | 0 | 0 | 0 | 1468 |
| /api/generate-gap-topics | 5 | 2 | 1 | 3 (1) | 0 | 0 | 0 | 1792 |
| /api/generate-problem-topics | 5 | 2 | 1 | 3 (1) | 0 | 0 | 0 | 1379 |
| /api/generate-topics | 7 | 2 | 1 | 5 (1) | 0 | 0 | 0 | 2402 |
| /api/graph | 6 | 2 | 1 | 4 (1) | 0 | 0 | 0 | 2663 |
| /api/layman | 5 | 2 | 1 | 3 (1) | 0 | 0 | 0 | 973 |
| /api/research | 7 | 5 | 2 | 2 (0) | 0 | 0 | 0 | 1804 |
| /api/suggestions | 5 | 1 | 0 | 4 (1) | 0 | 0 | 0 | 867 |
| /api/synthesis | 6 | 2 | 1 | 4 (1) | 0 | 1 | 0 | 1110 |
| /api/writer | 7 | 2 | 1 | 5 (1) | 0 | 0 | 0 | 1417 |
| /api/writer/autocomplete | 7 | 2 | 1 | 5 (1) | 0 | 0 | 0 | 986 |

Per-case detail is in `table-cases.md`, and full responses are in `raw-robustness.json`.

## Expected inputs per route (from the code)

| Route | Input | Validation present |
|---|---|---|
| autocomplete | JSON `{text}` | Empty text returns `{completion:""}`. No type check. `req.json()` is outside try. |
| bibliography | `{sources[], format}` | None. Any error returns 500 with `error.message`. |
| citation | `{url?, doi?, text?, fileName?}` | Bad JSON returns 400. Needs one of url/doi/text. `.trim()` calls are unguarded. |
| credibility | `{url?, doi?, text?}` | Bad JSON returns 400. Needs one of url/doi/text. DOI format is checked. |
| defenders/question | `{text, panelistRole, history?}` | Requires text and role. Errors return 500 (generic). |
| defenders/evaluate | `{question, answer, text?, panelistRole?}` | Requires question and answer. **Any error returns 200 with a canned reaction.** |
| export | `{content (HTML), title}` | None. Errors return 500 "Failed to generate document". |
| extract-pdf | multipart `file` | Missing file returns 400. A PDF with no text returns 422. Anything else returns 500. |
| pdf-info | multipart `file` | Same as extract-pdf. The 500 includes `details: error.message`. |
| gaps | `{articles[]}` | Non-empty check only. `req.json()` is outside try. |
| generate-context | `{location, fields[]}` | Presence check only. |
| generate-gap-topics / generate-problem-topics | `{title, …, level?}` | Title required. |
| generate-topics | `{fields[], location, problems?[], resources?[], level?}` | Presence check only. |
| graph | `{articles[] ≥2}` | Length check only. `req.json()` is outside try. |
| layman | `{title?, abstract?}` | Needs one of them. `req.json()` is outside try. |
| research | `{query, localSourcesOnly?, page?}` | Query required. Bad JSON returns 500. |
| suggestions | `{query?}` | None. `req.json()` is outside try. |
| synthesis | `{articles[] ≥2, thesisStatement?, mode?}` | Length check only. The 500 includes `error.message`. |
| writer | `{message, history?[], context?{vaultSources[], documentContent, folderName, citationFormat}, action?}` | Message required. `req.json()` is outside try. |
| writer/autocomplete | `{prompt, sources?[]}` | Prompt required. |
| dev-trace (skipped) | `{operation, context, detailed}` | Dev-only. |

## Source fallback in /api/research (code reading, plus one runtime observation)

File: `saliksi/app/api/research/route.ts`

- **CrossRef is not used by /api/research at all.** The sources are OpenAlex, PHILJOL and Semantic Scholar. CrossRef is used by `/api/citation` (route.ts:50-83, 10 s timeout) and `/api/credibility` via `lib/sourceLookup.ts:66-71`. There, `Promise.all` is safe because `getJson` (sourceLookup.ts:46-54) catches its own errors and has a 7 s timeout.
- The sources run **sequentially**, not in `Promise.all` or `Promise.allSettled`. The order is OpenAlex (`await fetch` at :38), then PHILJOL (:93), then Semantic Scholar (:157). Their latencies add up.
- **Errors are tolerated.** Each source has its own `try/catch` (OpenAlex :34/:83, PHILJOL :89/:148, Semantic Scholar :155/:197), and a non-OK status is skipped through `if (res.ok)` (:39, :98, :161). A failing source does not fail the whole search.
- **Hangs are not tolerated.** Only PHILJOL has a timeout (5 s AbortController, :91-96). The OpenAlex (:38) and Semantic Scholar (:157) fetches have **no timeout**. A stalled upstream would stall the whole request until Node/undici's default timeouts, about 300 s. This is from code reading only. I could not safely make a source hang without changing code or the network.
- PHILJOL is queried only when `localSourcesOnly` is set or OpenAlex returned fewer than 5 results, and only when `page === 1` (strict equality, :88, so the string `"1"` skips it). It downloads the unfiltered OAI-PMH `ListRecords` page and does substring matching on it.
- In practice **Semantic Scholar results almost never appear**. OpenAlex results are pushed first and the list is capped at 10 (:212), and OpenAlex returns up to 15. This matched the runtime results: every successful search returned only OpenAlex or OpenAlex (PH) items.
- AI credibility scoring: `Promise.all` over up to 10 `scoreCredibility` calls (:215-226). Each call has its own try/catch, so a failed score becomes `credibility: null` instead of failing the request. This is effectively allSettled. `askGroqJSON` has no fetch timeout (`lib/groq.ts:74`).

**Runtime observations** (no code changes):

- `page: "abc"` made both OpenAlex and Semantic Scholar return non-OK. PHILJOL was skipped because the page was not 1. The route returned **200** with "No results found" in 1.7 s, so the failures were tolerated.
- Query "climate change", `page: 101`: a direct upstream check showed Semantic Scholar returning **429** (anonymous rate limit), while OpenAlex returned 200. The app returned **200** with 10 OpenAlex results in 3.2 s, so the Semantic Scholar failure was tolerated and invisible to the user. OpenAlex's response also notes it is running on the shared keyless daily budget.

## Light concurrency (/api/research, run once)

| Run | Latency | Status | Articles | Credibility unrated (null) |
|---|---|---|---|---|
| Single ("dengue vector control Philippines") | 4.67 s | 200 | 10 | 0 / 10 |
| 5 concurrent, different queries | 5.64–5.75 s each, wall 5.75 s | 5× 200 | 50 | **28 / 50 (56%)** |

There were no HTTP errors, and latency rose by about 23%. However, more than half of the AI credibility scores **silently failed** under a 5-request burst, which is about 50 Groq calls. The app swallows the error, so the cause cannot be confirmed from outside. A Groq rate limit is the likely cause, especially since other agents were using the same key. The UI would show these results as "not rated". The latency comparison is approximate because the baseline used a different query.

## Bugs, by priority

1. **`/api/credibility` crashes (500, empty body) on any `%` not followed by two hex digits.** This is realistic input, for example pasted text containing "fell by 20% of" or a URL ending `?share=50%`. Confirmed in `raw-followup.json`. The cause is `decodeURIComponent` in `lib/sourceLookup.ts:42` (`findDoi`), called outside any try from `credibility/route.ts:84` (doi), `:95` (text) and `lookupUrl` `sourceLookup.ts:156` (url).
2. **SSRF in `/api/citation`.** `{url:"http://127.0.0.1:3000/"}` was fetched server-side and the app's own page title "saLiksi" came back (200, origin `page`). `fetchHtmlMeta` (`citation/route.ts:128-133`, called at :246) fetches any http(s) URL and follows redirects. The `isSafeUrl` guard in `lib/sourceLookup.ts:132` exists but is not used here.
3. **Internal details leaked in error responses.** `bibliography/route.ts:31` returns raw `error.message`: JS errors such as "Cannot read properties of undefined (reading 'map')", JSON parser messages, and Groq's error text including the **Groq organization ID**. `synthesis/route.ts:85-86` does the same (Groq org ID seen). `pdf-info/route.ts:74` returns `details: error.message`. `citation/route.ts:279` returns `detail: raw` (in the code, not triggered in these tests). The Groq message is composed at `lib/groq.ts:63` and `:120`. No API key or stack trace was seen.
4. **Malformed or empty JSON returns 500 instead of 400 on 18 of 21 routes.** Only citation and credibility return 400. Defenders/evaluate returns 200. `req.json()` is outside any try in autocomplete:5, gaps:12, graph:13, layman:5, synthesis:12, writer:5 and suggestions:5, which gives an empty-body 500. Elsewhere it is inside a catch-all that returns a generic 500.
5. **Wrong types cause 500s because nothing checks `Array.isArray` or `typeof`.** Examples: gaps:18 and :19 (`articles` string or `[null]`), graph:19, synthesis:18, writer:16 and :96 (`vaultSources`/`history` as strings), writer/autocomplete:28-31, generate-topics:13-14, generate-context:12, bibliography:10-11, autocomplete:7 (`text` number), suggestions:7, citation:220 (`url` number, unhandled), credibility:95 (`text` number, unhandled).
6. **No input-length cap before calling Groq.** About 50k characters (12k–17k tokens) gives a 500 on 12 routes, and credibility returned a 502 on the same input. The confirmed cause is Groq's 7000 input-tokens-per-minute limit. Since the error is the same for every model, `askGroq` tries all 3 models (`lib/groq.ts:22-61`), so each oversized request costs 3 calls. Affected: gaps, graph, synthesis, layman, writer, writer/autocomplete, generate-context, generate-topics, generate-gap/problem-topics, suggestions, bibliography. Gaps and synthesis are labelled "Full text / Abstract", so a long pasted paper would hit this. Routes that already truncate their input (autocomplete :23, citation :183, defenders, pdf-info) handled it fine.
7. **`/api/export` returns 500 for titles containing emoji, quotes or CRLF.** `title` is inserted raw into `Content-Disposition` (`export/route.ts:17`). Missing or non-string `content` also returns 500 instead of 400 (:6-8). A title with ñ worked.
8. **`/api/defenders/evaluate` returns 200 with a fabricated in-character reaction on empty or invalid bodies, and on any LLM failure** (`route.ts:51-53`). The client cannot tell an error from a real evaluation.
9. **The PDF routes return 500 for non-PDF uploads or non-multipart requests**, where 400 or 415 would be correct (`extract-pdf/route.ts:6,16,24`; `pdf-info/route.ts:8,26,72`).
10. **`/api/research` under a 5-request burst left 56% of results unrated, with no error shown.** Each search makes 10 parallel Groq calls (`research/route.ts:215`) with no concurrency limit or timeout.
11. Minor:
    - `/api/research` returns 500 on bad JSON (`:24`, caught at :240).
    - `page` is not validated, and a string `"1"` skips PHILJOL (`:88`).
    - A ~50k-char query returns 200 "No results" instead of a 400.
    - `/api/credibility` accepts `url:"not a url"` and runs the LLM, returning score 30 instead of rejecting it (`route.ts:91-93`).
    - `/api/citation` returns 200 with a blank citation for `url:"htp:/bad url"` (`:257-270`). It does show a note, so this is arguable.

## Caveats

- This is a single run against `next dev`, not a production build. Production returns the same status codes, but timings will differ.
- The Groq key was shared with other agents running at the same time, so the LLM-path failures and the 56% unrated figure may partly come from their load. 11 of the 13 oversized-input 500s return generic messages, so their cause is inferred.
- The "should reject" vs "accept" label for each case is my judgement. It is in `raw-robustness.json` (`expect`) so it can be re-scored.
- Each route got a different number of cases (5–11). The % graceful figure is per case, not per route.
- The test cases deliberately concentrate on bad inputs, so the 40.7% describes robustness to bad input, not how reliable normal use is. Every Tagalog/unicode request with valid shape returned 200, except credibility, where the test string contained `%ZZ` (bug 1).
- Hang tolerance for OpenAlex and Semantic Scholar comes from reading the code only.

## Files

`robustness.mjs`, `followup.mjs`, `research-load.mjs`, `analyze.mjs` (scripts); `raw-robustness.json`, `raw-followup.json`, `raw-research.json`, `robustness.log`, `research-load.log` (raw); `summary.json`, `table-routes.md`, `table-cases.md` (derived).
