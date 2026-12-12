# Mobile speed fix: before / after (2026-12-12)

Same machine, same production-build setup, same script (`run-lighthouse.sh`: Lighthouse 12, 8 pages × 3 runs ×
mobile/desktop, medians). Before: `lighthouse-before/`, `summary-before.json`. After: `lighthouse/`, `summary-after.json`.

## Headline

| Metric | Before | After | Change |
|---|---|---|---|
| **Mobile** Lighthouse Performance (median of pages) | 67 | **83** | +16 points |
| **Mobile** LCP (median) | 7.7 s | **4.1 s** | −47% |
| **Mobile** First Contentful Paint | 1.7 s | **1.1 s** | −35% |
| **Mobile** Total Blocking Time (median of runs) | 308 ms | **145 ms** | −53% |
| Mobile runs Lighthouse could score | 16 / 24 | **24 / 24** | Library & Topic Generator had no LCP before |
| **Desktop** Lighthouse Performance (median) | 96 | **100** | 5 of 8 pages at 100 |
| **Desktop** LCP (median) | 1.4 s | **0.8 s** | −43% |
| Web fonts downloaded per page | 330 KB | **191 KB** | −42% |
| JS transferred during a page load (incl. prefetch of other pages) | 486 KB | **366 KB** | −25% |
| Accessibility / Best Practices / SEO | 100 / 100 / 100 | 100 / 100 / 100 | unchanged |
| axe WCAG 2.2 AA violations | 0 | 0 | unchanged |
| CLS (worst page) | 0.008 | 0.017 | still well under 0.1 |

Before-medians for mobile Performance and LCP cover the 6 pages that had a score; after covers all 8.

## Per page, mobile Performance (before → after)
AI Tools 68 → 86 · Citation 71 → 82 · Credibility 75 → 77 · Thesis Defenders 61 → 83 · Library n/a → 86 ·
Search 49 → 72 · Topic Generator n/a → 87 · Writer 66 → 77

## What changed (and why it worked)
Lighthouse showed 94% of mobile LCP was **render delay**: the text was downloaded but not painted until JavaScript ran.
1. **Search, Citation, AI Tools rendered nothing on the server** (`if (!mounted) return null`). They now render their
   default view on the server and restore saved state (`sessionStorage`/`localStorage`) in a `useLayoutEffect`,
   before the hydrated paint. Verified: saved search results and the saved reference list still come back after reload.
2. **Page content faded in from `opacity: 0`** (framer-motion), so it counted as unpainted until JS ran. Search and
   Topic Generator keep their slide-in but are never invisible; Library and Defenders' title screen no longer fade in.
3. **Writer rendered nothing on the server** (a `Suspense` boundary around `useSearchParams` with no fallback).
   It now has a server-rendered fallback with the page frame and title. The Tiptap editor + DOCX/PDF export now
   load only when a notebook is opened (`next/dynamic`). Verified: creating and opening a notebook works.
4. **Fonts:** Neue Montreal converted from OTF to WOFF2 (~43% smaller per file) and its 3 used weights are preloaded
   with the HTML; Geist (fallback only) and Geist Mono are no longer preloaded; Newsreader preloads Latin only.

## Still open
- Mobile LCP is 4.0–6.4 s, still above Google's 2.5 s "good" line. Search (6.4 s), Credibility (6.0 s) and Writer
  (5.9 s) are the slowest. Remaining cost is mostly framework + shared JS on a simulated slow phone.
- Caveats from `results.md` apply: one laptop, local server, Lighthouse's simulated mobile throttling, lab data only.
