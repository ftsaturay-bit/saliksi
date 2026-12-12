# Frontend metrics: Lighthouse, Core Web Vitals, accessibility, bundle size (2026-12-12)

> **This is the "before" baseline.** After the mobile-speed fixes, see [before-after.md](before-after.md).
> Raw "before" reports are now in `lighthouse-before/` and `summary-before.json`.
>
> **Correction:** "JS per page 486 KB" below is everything transferred during the page load, including Next.js
> prefetching the other 7 pages linked in the sidebar. A page's own initial JS is about 170 KB.

**Setup:** production build (`next build` + `next start`, port 3001) on the developer's Windows laptop, installed Chrome, headless.
Lighthouse 12, run 3 times per page per form factor; numbers are **medians**. "Mobile" is Lighthouse's default
simulated mid-range phone on slow 4G; "desktop" is `--preset=desktop`. Accessibility: axe-core 4 via Playwright,
WCAG 2.0/2.1/2.2 A + AA rules, at 1366×900 and 390×844. Scripts: `run-lighthouse.sh`, `run-axe.mjs`, `summarize.mjs`.
Raw reports: `lighthouse/`, `axe-results.json`, `summary.json`.

## Headline

| Metric | Desktop | Mobile |
|---|---|---|
| Lighthouse Performance (median of 8 pages) | **96** (range 93–99) | **67** (range 49–75, 6 pages scored) |
| Largest Contentful Paint (median) | **1.4 s** | **7.7 s** (Google "good" is ≤ 2.5 s) |
| First Contentful Paint | 0.4 s | 1.7 s |
| Cumulative Layout Shift | ≤ 0.003 on every page | ≤ 0.008 on every page |
| Total Blocking Time (median) | ~7 ms | ~290 ms (Search page 1,346 ms) |
| Lighthouse Accessibility / Best Practices / SEO | **100 / 100 / 100 on all 8 pages** | **100 / 100 / 100 on all 8 pages** |
| axe WCAG 2.2 AA violations | **0 on all 8 pages** | **0 on all 8 pages** |
| JS transferred per page (compressed) | 486 KB | 486 KB |
| Web fonts per page | 9 files, 330 KB | same |
| Unused JS on a page (Lighthouse estimate) | ~223 KB | same |
| Total client JS in build | 943 KB gzip (3.2 MB raw), 34 files | |

## Per page (medians)

### Desktop
| Page | Perf | A11y | BP | SEO | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|---|
| AI Tools | 97 | 100 | 100 | 100 | 0.4 s | 1.2 s | 5 ms | 0.000 |
| Citation Generator | 97 | 100 | 100 | 100 | 0.4 s | 1.2 s | 11 ms | 0.000 |
| Credibility Checker | 99 | 100 | 100 | 100 | 0.4 s | 0.9 s | 3 ms | 0.000 |
| Thesis Defenders | 95 | 100 | 100 | 100 | 0.4 s | 1.6 s | 0 ms | 0.000 |
| Library | 94 | 100 | 100 | 100 | 0.4 s | 1.6 s | 6 ms | 0.000 |
| Search Engine | 93 | 100 | 100 | 100 | 0.5 s | 1.7 s | 16 ms | 0.003 |
| Topic Generator | 99 | 100 | 100 | 100 | 0.4 s | 1.0 s | 7 ms | 0.000 |
| Writer | 94 | 100 | 100 | 100 | 0.4 s | 1.6 s | 12 ms | 0.000 |

### Mobile
| Page | Perf | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|
| AI Tools | 68 | 1.7 s | 7.7 s | 293 ms | 0.000 |
| Citation Generator | 71 | 1.7 s | 6.3 s | 292 ms | 0.000 |
| Credibility Checker | 75 | 1.7 s | 6.9 s | 116 ms | 0.008 |
| Thesis Defenders | 61 (1 of 3 runs scored) | 1.7 s | 7.8 s | 557 ms | 0.000 |
| Library | no score (no LCP) | 1.7 s | n/a | n/a | 0.000 |
| Search Engine | 49 | 2.0 s | 8.1 s | 1,346 ms | 0.000 |
| Topic Generator | no score (no LCP) | 1.7 s | n/a | n/a | 0.000 |
| Writer | 66 | 1.7 s | 7.6 s | 378 ms | 0.000 |

## Findings (fix targets for a before/after)
1. **Mobile LCP is 6–8 s even though first paint is 1.7 s.** On the Citation page the LCP element is a plain
   `<p>` inside the first card, so the main text is drawn but not "visible" until JS runs — most likely an
   entrance animation starting at opacity 0. On Library and Topic Generator mobile, Lighthouse found **no LCP at
   all**, which is consistent with content being hidden at load.
2. **Every page ships the same 486 KB of JS**, about 223 KB of it unused on a given page. Heavy libraries
   (the Tiptap editor, Leaflet maps, PDF/DOCX export, framer-motion) appear to load app-wide instead of only on
   the pages that use them. Lazy-loading them (`next/dynamic`) is the main bundle win.
3. **9 font files (330 KB)** on every page. Cutting to the weights actually used would help mobile.
4. **Search page main thread**: 1.3 s of blocking time on mobile.
5. Accessibility is in good shape: 0 automated violations. 117 color-contrast checks (mostly Topic Generator) were
   "incomplete" (axe couldn't decide, usually text over gradients) and need a manual look.

## Caveats
- One laptop, local server (no CDN, no real network). Mobile numbers are Lighthouse's *simulated* throttling.
- During the run Windows briefly ran low on memory; some Thesis Defenders runs failed and were re-run separately.
  The Thesis Defenders mobile score comes from a single valid run.
- Automated accessibility tools find only part of WCAG issues (axe-core estimates ~57%); "0 violations" ≠ fully accessible.
- Lab data, not field data from real users.
