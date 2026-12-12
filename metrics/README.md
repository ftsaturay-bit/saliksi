# saLiksi baseline metrics (2026-12-12)

Measured against the local dev server (`next dev`), single run, by four automated test agents.
Each folder has its method, scripts, raw responses and a full `results.md`.
These are **"before" numbers**: measure again after fixes to get resume-ready before/after results.

## Headline numbers

| Area | Metric | Baseline | Source |
|---|---|---|---|
| Search | Latency p50 / p95 (20 queries) | 3.6 s / 4.5 s | [search](search/results.md) |
| Search | Error rate | 0 / 32 requests | search |
| Search | Precision@10, all / PH / general (AI-judged) | 0.84 / 0.73 / 0.99 | search |
| Search | PH-query results about the Philippines | 95% | search |
| Search | Results with a credibility score | 53% (149/320 null) | search |
| Search | Sources actually contributing | 1 of 4 (OpenAlex only) | search, reliability |
| Citations | Fully correct, APA / MLA / Chicago (20 DOIs) | 30% / 20% / 20% | [citations](citations/results.md) |
| Citations | Field-level accuracy, APA / MLA / Chicago | 85.5% / 87.9% / 87.9% | citations |
| Citations | Year, DOI, issue, pages correct | 100% | citations |
| AI | Credibility Checker agreement with labels (2 runs) | 93.8% / 100% | [ai](ai/results.md) |
| AI | Retracted papers flagged | 6 / 6 | ai |
| AI | Fabricated sources / DOIs / stats in AI output | 0 | ai |
| AI | Cited claims supported by the cited article | 85.5% (2 misattributed of 62) | ai |
| AI | Synthesis sentences with no citation | 42% | ai |
| AI | AI route latency p50 | 0.6–2.9 s | ai |
| Reliability | Bad inputs handled gracefully | 41% (57/140, 21 routes) | [reliability](reliability/results.md) |
| Reliability | 500 errors / hangs / leaked internals | 79 / 0 / 8 | reliability |
| Reliability | 5 concurrent searches: latency change / missing scores | +23% / 56% | reliability |
| Frontend | Lighthouse Performance, desktop / mobile (median of 8 pages) | 96 / 67 | [frontend](frontend/results.md) |
| Frontend | LCP, desktop / mobile | 1.4 s / 7.7 s | frontend |
| Frontend | CLS (all pages) | ≤ 0.008 | frontend |
| Frontend | Lighthouse Accessibility, Best Practices, SEO | 100 / 100 / 100 on all 8 pages | frontend |
| Frontend | axe WCAG 2.2 AA violations | 0 on all 8 pages | frontend |
| Frontend | JS transferred during load (incl. prefetch of other pages) | 486 KB | frontend |

### After the mobile-speed fix ([before-after](frontend/before-after.md))
| Metric | Before | After |
|---|---|---|
| Mobile Lighthouse Performance (median) | 67 | 83 |
| Mobile LCP (median) | 7.7 s | 4.1 s |
| Desktop Lighthouse Performance (median) | 96 | 100 |
| Desktop LCP (median) | 1.4 s | 0.8 s |
| Fonts per page | 330 KB | 191 KB |
| JS transferred during load | 486 KB | 366 KB |

## Fix first (security)
1. **SSRF in `/api/citation`**: fetches any URL, including localhost. `isSafeUrl` exists in `lib/sourceLookup.ts` but isn't used there.
2. **Error responses leak Groq error text and org ID**: `bibliography/route.ts:31`, `synthesis/route.ts:85`, `pdf-info/route.ts:74`.

## Highest-value fixes (biggest before/after gains)
- **Search sources**: PHILJOL endpoint returns 410 and fails silently; Semantic Scholar never makes the top 10; no timeouts on OpenAlex/Semantic Scholar.
- **Credibility scores missing**: 10 parallel Groq calls per search, no concurrency limit.
- **Input validation**: wrap `req.json()` and type checks so bad input gets a 400 instead of 500; crash on `%` in `lib/sourceLookup.ts:42`.
- **Citations**: title re-casing per style, chapters/proceedings formatted as articles, `&amp;` decoding, affiliations parsed as authors.
- **AI**: gaps route invents gaps when abstracts are missing; Philippine journals capped below "strong".

## Caveats
Small samples (16–20 items per test), one run, dev server, shared Groq key during tests.
Relevance and claim-support were judged by an AI agent, not a person. Re-run the same scripts after fixes so the comparison is fair.
