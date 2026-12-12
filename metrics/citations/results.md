# saLiksi citation generator: accuracy measurement

Measured 2026-12-12 against the running dev server (`http://localhost:3000`, route `POST /api/citation`).
No app files were modified. Everything here can be re-run with the scripts in this folder.

## Headline numbers

| | APA 7 | MLA 9 | Chicago 17 (bibliography) |
|---|---|---|---|
| **Fully correct citations (20 DOIs)** | **6/20 (30%)** | **4/20 (20%)** | **4/20 (20%)** |
| Fully correct, journal articles only | 6/15 | 4/15 | 4/15 |
| Fully correct if title capitalisation/quote style is ignored | 9/20 | 10/20 | 10/20 |
| Field-level accuracy (all field checks) | 85.5% (141/165) | 87.9% (145/165) | 87.9% (145/165) |
| Italics in the app's HTML output (journal; APA also volume) | 20/20 | 20/20 | 20/20 |

Per-field accuracy (same for all three styles unless shown):

| Field | APA | MLA | Chicago |
|---|---|---|---|
| Authors (names, order, count, truncation rule) | 17/20 | 18/20 | 18/20 |
| Year | 20/20 | 20/20 | 20/20 |
| Title (style capitalisation, complete, clean) | **7/20** | **10/20** | **10/20** |
| Container (journal / book / proceedings name) | 18/20 | 18/20 | 18/20 |
| Volume | 19/20 | 19/20 | 19/20 |
| Issue | 20/20 | 20/20 | 20/20 |
| Pages | 20/20 | 20/20 | 20/20 |
| DOI link (`https://doi.org/…`) | 20/20 | 20/20 | 20/20 |
| Reference type (chapter / proceedings format), 5 items | **0/5** | **0/5** | **0/5** |

Metadata the route extracted from CrossRef (the `source` object, before formatting) matched the CrossRef record on
authors 18/20, year 20/20, title 19/20, container 18/20, volume 19/20, issue 20/20, pages 20/20, DOI 20/20.
**So the lookup step is reliable for DOIs; most errors come from formatting rules and from untrusted CrossRef fields passed through as is.**

URL inputs: 1 of 5 article URLs gave a usable citation (plus a 6th bonus URL that contains a DOI, which worked). Invalid inputs: empty and malformed bodies are rejected properly (400). A garbage DOI and non-academic pages return HTTP 200 with a formatted citation (see below).

## Method

1. **Test set** (`testset.json`, 20 DOIs, all checked to resolve on `api.crossref.org/works/<doi>`):
   6 Philippine journals (Philippine Journal of Science, Philippine Studies, DLSU Business & Economics Review,
   Philippine Journal of Psychology, Philippine Agricultural Scientist, Kritika Kultura), 4 ordinary journal articles,
   3 articles with 29–34 authors, 2 book chapters, 3 conference papers, 2 odd titles/DOIs (`<i>R</i><sup>2</sup>` markup;
   a SICI DOI with `( ) < > ;`). Note: philjol.info returned HTTP 410 to every request, so PHILJOL-hosted pages could not be used; the 6 Philippine items are Philippine journals with CrossRef DOIs.
2. **Ground truth** (`fetch_crossref.mjs` → `raw/crossref/*.json`): authors, year, title + subtitle, container, volume, issue, pages, DOI straight from CrossRef.
   The parts CrossRef cannot give are hand-written in `truth_overrides.json`: the correct APA sentence-case title and
   MLA/Chicago title-case title for every item, the book/proceedings title and publisher for chapters and proceedings,
   and three corrections where the CrossRef deposit itself is wrong (see caveats).
3. **Route calls** (`run_route.mjs` → `raw/route/*.json`): sequential, 2 s apart, sent the way the citation page sends them
   (a DOI-looking input as `{doi}`, a link as `{url}`).
4. **Scoring** (`check.mjs` → `results.json`): my own independent implementation of each style's author rules builds the
   expected author block; every other field is a substring/position check on the route's plain-text output. Italics are
   checked by importing `saliksi/lib/citeFormat.ts` read-only and inspecting its HTML for the returned source
   (the API itself only returns plain text). `sentence_case_check.mjs` tests the page's "Convert to sentence case" helper;
   `url_check.mjs` scores URL and invalid inputs; `run_bibliography.mjs` tests the Writer's `/api/bibliography` route.

### Checking rules (defined before scoring)

A citation is **fully correct** only if every applicable field below passes.

- **Authors**
  - APA 7: `Family, I. I.` (initials from each given name, hyphenated names keep the hyphen: `Chang, M.-W.`; suffix kept: `Frenck, R. W., Jr.`). 1 author as is; 2 → `A, & B`; 3–20 → all, `&` before the last; **21+ → first 19, `. . .`, then the last author** (no `&`).
  - MLA 9: 1 → `Family, Given.`; 2 → `Family, Given, and Given Family.`; **3+ → `Family, Given, et al.`**
  - Chicago 17: up to 10 → all (`Family, Given, Given Family, …, and Given Family.`); 11+ → first 7 then `et al.`
  - The block must open the reference exactly.
- **Year**: `(YYYY)` in APA and Chicago; `, YYYY,` (optionally with month/day) in MLA. Expected year = CrossRef print year if present, else issued year; the issued (online) year is also accepted.
- **Title**: APA = sentence case (first word, first word after a colon, proper nouns and acronyms capitalised), not in quotes. MLA and Chicago = title case inside curly quotes, with any inner double quotes turned into single quotes. Subtitles must be present; markup and stray line breaks must not be. Several acceptable variants are listed where casing is a judgment call (e.g. "Eastern"/"eastern Central Luzon", "Through"/"through"). Publisher title case is accepted for MLA/Chicago as is; only sentence-case source titles must be converted.
- **Container**: the journal name, HTML entities decoded; for chapters the **book** title (not the series name); for proceedings the proceedings title.
- **Volume / issue**: APA `, 12(3)`; MLA `vol. 12, no. 3`; Chicago `12, no. 3`. If the source has no real volume, none may be printed.
- **Pages**: APA en dash, full range (`436–444`). MLA `pp. 436-444` or `pp. 436-44` (hyphen or en dash). Chicago en dash, full or shortened second number. Single e-numbers (`e124`) just need to appear.
- **DOI**: `https://doi.org/<doi>` (case-insensitive).
- **Reference type** (chapters and proceedings only): APA needs `In <book/proceedings title> (pp. x–y). Publisher.`; MLA needs the publisher after the container; Chicago needs `In <book title>` and the publisher. Editors are **not** required (CrossRef has none for these items).
- Not checked: MLA month/day (year-only accepted), APA "Article e124" wording, Chicago's short page-range rules beyond accepting either form, hanging indent, sort order.

## Per-item results (20 DOIs)

| ID | Type | DOI | APA 7 | MLA 9 | Chicago 17 |
|---|---|---|---|---|---|
| PH1 | Philippine J. of Science, 8 authors | 10.56899/151.05.32 | ✗ title case | OK | OK |
| PH2 | Philippine Studies | 10.1353/phs.2015.0007 | ✗ title case | OK | OK |
| PH3 | DLSU Business & Economics Review | 10.59588/2243-786x.1678 | ✗ title case, container (`&amp;`) | ✗ container | ✗ container |
| PH4 | Philippine J. of Psychology | 10.31710/pjp/0052.01.06 | ✗ authors (affiliations), title case | ✗ authors | ✗ authors |
| PH5 | Philippine Agricultural Scientist | 10.62550/hj22098019 | ✗ authors (affiliations), title case | ✗ authors, inner quotes | ✗ authors, inner quotes |
| PH6 | Kritika Kultura | 10.13185/kk2022.003926 | ✗ title case, volume `0` | ✗ volume `0` | ✗ volume `0` |
| J1 | Nature | 10.1038/nature14539 | OK | ✗ title not title case | ✗ title not title case |
| J2 | American Psychologist | 10.1037/0003-066X.55.1.68 | OK | ✗ title | ✗ title |
| J3 | PLoS Medicine | 10.1371/journal.pmed.0020124 | ✗ title case | OK | OK |
| J4 | Qual. Res. in Sport, Exercise & Health | 10.1080/2159676X.2019.1628806 | OK | ✗ title | ✗ title |
| M1 | The Lancet, 29 authors | 10.1016/S0140-6736(20)30183-5 | OK (19 + `. . .` + last) | ✗ title | ✗ title |
| M2 | NEJM, 29 authors | 10.1056/NEJMoa2034577 | ✗ authors (`Jr.` dropped), title case | OK | OK |
| M3 | Nature, 34 authors | 10.1038/s41586-021-03819-2 | OK | ✗ title | ✗ title |
| C1 | Springer LNCS chapter | 10.1007/978-3-319-24574-4_28 | ✗ title case, container (series), type | ✗ container, type | ✗ container, type |
| C2 | APA Handbook chapter | 10.1037/13620-004 | ✗ type | ✗ title, type | ✗ title, type |
| P1 | CVPR 2016 | 10.1109/CVPR.2016.90 | ✗ title case, type | ✗ type | ✗ type |
| P2 | NAACL 2019 | 10.18653/v1/N19-1423 | ✗ title case, type | ✗ type | ✗ type |
| P3 | KDD 2016 | 10.1145/2939672.2939785 | ✗ title (subtitle lost), type | ✗ title, type | ✗ title, type |
| O1 | Methods Ecol. Evol. (R² title) | 10.1111/j.2041-210x.2012.00261.x | ✗ title (line breaks) | ✗ title | ✗ title |
| O2 | JASIS, SICI DOI | 10.1002/(SICI)1097-4571(199009)41:6<391::AID-ASI1>3.0.CO;2-9 | OK | ✗ title | ✗ title |

Full outputs and the reason for every failed check: `results.json`. Raw responses: `raw/route/<id>.json`.

## Most common error types (with examples)

1. **Titles are never re-cased (APA 13/20 wrong, MLA/Chicago 10/20 wrong).** The route prints the CrossRef title as is in all three styles.
   APA needs sentence case, MLA/Chicago need title case, so whichever casing the publisher used is wrong for one of them.
   - J3 APA: `Ioannidis, J. P. A. (2005). Why Most Published Research Findings Are False. PLoS Medicine…` (should be `Why most published research findings are false.`)
   - J1 MLA: `LeCun, Yann, et al. “Deep learning.” Nature…` (should be `“Deep Learning.”`)
   - The citation page shows an APA-only "Convert" hint. It appeared for 11 of the 13 wrong APA titles, and for **5 of those 11** pressing Convert gives the right title. It lowercases proper nouns (`davao city, mindanao, philippines`, `wuhan, china`), `U-Net` → `U-net`, `AlphaFold` → `alphafold`, and `Thrips hawaiiensis` → `thrips hawaiiensis`. The hint tells students to fix names afterwards. There is no title-case helper for MLA/Chicago.
2. **Book chapters and conference papers are formatted as journal articles (0/5 in every style).**
   - C1 APA: `… U-Net: Convolutional Networks for Biomedical Image Segmentation. Lecture Notes in Computer Science, 234–241. https://doi.org/…`. It uses the **series** name (`container-title[0]`) instead of the book *Medical Image Computing and Computer-Assisted Intervention – MICCAI 2015*. There is no `In`, no `(pp. 234–241)`, and no publisher (Springer).
   - P1 APA: `… Deep Residual Learning for Image Recognition. 2016 IEEE Conference on Computer Vision and Pattern Recognition (CVPR), 770–778.` (no `In`, no `pp.`, no publisher).
   - The route always sets `kind: "article"` and ignores CrossRef's `type`.
3. **Untrusted CrossRef fields are passed straight into the citation** (3 Philippine items, plus O1).
   - PH4/PH5: affiliations deposited as authors become fake people. PH4 APA starts `University, A. D. M., Bunagan, K., … & Philippines, U. O. T. (2019)`. PH5 APA starts `Entomology and Nematology Research and Development Department, R. I. A. C. D.-T. A. D. C. I. P. C. D. D. N. 8. P., Granada, R., …`.
   - PH6: volume `"0"` is printed: `Kritika Kultura, 0(39), 576–610` / `vol. 0, no. 39`.
   - PH3: the container's HTML entity is not decoded (titles are decoded, containers aren't): `DLSU Business &amp; Economics Review`.
   - O1: the title's tags are stripped but the line breaks around them are not: `obtaining\n                    R\n                    2\n                    from generalized…`, in all three styles.
4. **Subtitle dropped when CrossRef stores it separately.** P3: `Chen, T., & Guestrin, C. (2016). XGBoost. Proceedings…`. The `subtitle` field (`A Scalable Tree Boosting System`) is ignored.
5. **Smaller rule gaps**
   - APA drops name suffixes: M2 `Frenck, R. W.` should be `Frenck, R. W., Jr.`.
   - MLA/Chicago keep inner double quotes inside the quoted title (PH5 `“… Conventional “Magallanes” Pummelo …”`).
   - Container names that end in a period give double punctuation: C2 `…neuropsychological, and biological., 57–71.`
   - Found by reading the code (not hit by this test set): APA prints the issue only inside the volume block, so a journal with an issue but no volume loses the issue. The Semantic Scholar fallback never sets issue.

What worked well: years (20/20), DOIs (20/20, including the SICI DOI with `< > ; ( )` and the Lancet DOI with parentheses), volume/issue/pages
whenever CrossRef had them, en dashes in APA/Chicago, the APA 21+ author rule (M1, M3: first 19, `. . .`, last), the MLA 3+ `et al.` rule, the Chicago 11+ "first 7 + et al." rule, diacritics (`Žídek, A.`, `Türeci`, `Şahin`), particles (`de la Rosa, V.`), hyphenated initials (`Chang, M.-W.`), `Ma. Regina` → `M. R.`, and italics.

## URL inputs (`url_results.json`)

| ID | Input | Origin | Extracted fields correct | What happened |
|---|---|---|---|---|
| U1 | nature.com/articles/nature14539 | page | 0/8 | Bot-check page. Citation produced: `Client Challenge. (n.d.). https://www.nature.com/…`, with **no warning note** |
| U2 | pubmed.ncbi.nlm.nih.gov/31986264/ | page | 0/8 | PubMed answered HTTP 203 with a challenge page (`res.ok` is true for 203). Citation: `pubmed.ncbi.nlm.nih.gov. (n.d.). …`, no warning |
| U3 | animorepository.dlsu.edu.ph/ber/vol26/iss1/3 (Philippine) | page | 2/7 | Title and author right. bepress `bepress_citation_*` tags aren't read, so: year missing `(n.d.)`, container `Animo Repository` instead of the journal, no volume/issue/DOI, formatted as a web page |
| U4 | philjournalsci.dost.gov.ph article (Philippine) | none | 0/7 | Site's WAF returned 403. Honest note shown ("This page doesn't publish citation details…"), but the citation strings are still built: `. (n.d.). https://…` |
| U5 | arxiv.org/abs/1706.03762 | page | 3/5 | Title, 8 authors and year right. Container `arXiv.org`, arXiv DOI not captured |
| U6 (bonus) | tandfonline.com/doi/full/10.1080/… (DOI in URL) | crossref | 8/8 | DOI pulled from the URL, both when sent as `{doi}` and as `{url}` |

So 1/5 of the required URL inputs gave a fully correct record (0/5 if U6 is left out, since it really goes through the DOI path). Two of the five were bot-challenge pages that were **silently presented as successful lookups**.
Caveat: the server fetches from this machine. Results for publisher pages depend on their bot protection at that moment and may differ elsewhere.

## Invalid inputs

| ID | Input | HTTP | Result |
|---|---|---|---|
| X1 | garbage DOI `10.99999/this-doi-does-not-exist.2024.xyz` | 200 | origin `none` with a clear note ("No database had details for this DOI…"). Still returns `apa: ". (n.d.). https://doi.org/10.99999/…"` |
| X2 | `{}` | 400 | "Enter a link or DOI, choose a file, or pick an article from your Library." ✔ |
| X3 | all-empty strings | 400 | same message ✔ |
| X4 | https://www.example.com/ | 200 | origin `page`, **no note**: `Example Domain. (n.d.). https://www.example.com/` |
| X5 | https://www.gmanetwork.com/news/ (news home page) | 200 | origin `page`, no note: `Latest Philippine News Today \| GMA News Online. (n.d.). GMA News Online. …` |
| X6 | malformed JSON | 400 | "The request couldn't be read." ✔ |

Error handling is sound for empty/malformed input and honest for unknown DOIs. Non-academic pages are accepted with no warning. That is defensible for real web pages, but it is the same path that turned bot-challenge pages into citations (U1, U2).

## Secondary: Writer's `/api/bibliography` (LLM-formatted)

- Sending all 20 sources at once (one request per style) failed with **HTTP 500 for the whole list** in both APA and MLA. The route runs every entry's Groq call in parallel (`Promise.all`), the free-tier output-token limit (1000 tokens/min) was hit, and one failed entry fails all of them (`raw/bibliography_*_20sources.json`).
- With 5 sources (J1, M1, PH4, P3, O1) it worked. Observations on these 5 (too few for percentages):
  - No entry has volume, issue or pages, because the route never sends them to the model. Every journal reference is incomplete.
  - Italics come back as Markdown `*Nature*`, and the Writer panel shows the asterisks as literal text.
  - MLA J1 lists all three authors instead of `et al.`.
  - 3/5 MLA entries use `doi:10…` instead of `https://doi.org/…`.
  - PH4 APA keeps the two affiliations as authors.
  - Good: APA titles came back in sentence case, MLA titles in title case, and M1 used the 19 + … + last rule.

## Caveats

- **n = 20** DOIs (+6 URLs, 6 invalid). Percentages have wide error bars: one item is 5 points.
- **Ground truth for capitalisation is my judgment.** Sentence/title case for 20 titles was hand-written. Where reasonable people differ, several variants are accepted. Publisher title case was accepted for MLA/Chicago, which favours the tool.
- **CrossRef data errors were counted against the tool** (PH4, PH5 affiliations as authors; PH6 volume 0) because the student gets a wrong citation. Leaving those three out, the scores are APA 6/17, MLA 4/17, Chicago 4/17. Their failures in other fields are unchanged, so the rates barely move.
- Book chapter / proceedings checks don't require editors or edition details (CrossRef has none here), so even a "pass" there would not be a complete APA chapter reference.
- PH1 and PH3 have no pages in CrossRef, so their page check is trivially satisfied. The real articles do have pages.
- The API returns plain text, so italics were checked through the app's own `formatReference(...).html` for the same source, not the network output.
- PHILJOL (philjol.info) returned HTTP 410 during testing, so no PHILJOL pages could be tested.
- The bibliography route depends on Groq rate limits on the dev key at the time of testing. Its results are qualitative only.
- Only the `/api/citation` DOI and URL paths were tested. The AI text/file extraction path (`origin: "ai"`) was not measured.

## Files

- `testset.json`, `urls.json`, `invalid.json`: inputs
- `truth_overrides.json`: hand-written ground truth (title casing, book titles, publishers, CrossRef corrections)
- `fetch_crossref.mjs`, `run_route.mjs`, `run_bibliography.mjs`: data collection
- `check.mjs`, `sentence_case_check.mjs`, `url_check.mjs`: scoring
- `raw/crossref/`, `raw/route/`, `raw/bibliography_*.json`, `raw/route_run.log`: raw outputs
- `results.json`, `sentence_case_results.json`, `url_results.json`: scored results
