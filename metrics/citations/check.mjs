// Scores the /api/citation outputs in raw/route/ against CrossRef ground truth (raw/crossref/) plus
// the hand-written parts in truth_overrides.json. Rules are documented in results.md ("Checking rules").
// Writes results.json and prints a summary. Usage: node check.mjs
import fs from "node:fs";
const here = (p) => new URL(p, import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(here(p)));
const set = readJ("./testset.json");
const over = readJ("./truth_overrides.json");
// Read-only import of the app's formatter, only to inspect the italics in its HTML output (the API returns plain text).
const citeFormat = await import("file:///C:/Users/Francis/hackfest/saliksi/lib/citeFormat.ts");

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'");
const hy = (s) => s.replace(/[\u2010\u2011]/g, "-"); // treat Unicode hyphen as hyphen (not dashes)
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ── Ground truth ────────────────────────────────────────────────────────────
function truthFor(t) {
  const w = readJ(`./raw/crossref/${t.id}.json`).message;
  const o = over[t.id] || {};
  let authors = (w.author || []).map((a) => (a.family ? { family: a.family, given: a.given || "", suffix: a.suffix } : { name: a.name }));
  if (o.dropAllNameOnly) authors = authors.filter((a) => !a.name);
  if (o.dropAuthorNames) authors = authors.filter((a) => !o.dropAuthorNames.includes(a.name));
  const printY = w["published-print"]?.["date-parts"]?.[0]?.[0];
  const issuedY = w.issued?.["date-parts"]?.[0]?.[0];
  const type = w.type;
  const ct = w["container-title"] || [];
  const container = o.container ?? decode(type === "book-chapter" ? ct[ct.length - 1] : ct[0]);
  const [p1, p2] = (w.page || "").split("-");
  const fullTitle = decode(hy(String(w.title[0]).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()) + (w.subtitle?.[0] ? ": " + w.subtitle[0] : ""));
  return {
    id: t.id, category: t.category, type, doi: w.DOI, authors,
    year: String(printY ?? issuedY), yearAlt: String(issuedY),
    fullTitle, apaTitles: o.apa, tcTitles: o.tc, container,
    volume: "volume" in o ? o.volume : w.volume ?? null, issue: w.issue ?? null,
    p1: p1 || null, p2: p2 || null, publisher: o.publisher || null,
    isJournal: type === "journal-article", crossrefDataError: o.crossrefDataError || null,
  };
}

// ── Independent expected author blocks ───────────────────────────────────────
const initials = (g) => g.trim().split(/\s+/).filter(Boolean).map((tok) => tok.split("-").filter(Boolean).map((p) => p[0].toUpperCase() + ".").join("-")).join(" ");
const apaName = (a) => (a.name ? a.name : `${a.family}, ${initials(a.given)}` + (a.suffix ? `, ${a.suffix}` : ""));
function apaAuthors(list) {
  const n = list.map(apaName);
  if (n.length === 1) return n[0];
  if (n.length === 2) return `${n[0]}, & ${n[1]}`;
  if (n.length <= 20) return `${n.slice(0, -1).join(", ")}, & ${n[n.length - 1]}`;
  return `${n.slice(0, 19).join(", ")}, . . . ${n[n.length - 1]}`;
}
const inv = (a) => (a.name ? a.name : `${a.family}, ${a.given}` + (a.suffix ? `, ${a.suffix}` : ""));
const fwd = (a) => (a.name ? a.name : `${a.given} ${a.family}` + (a.suffix ? ` ${a.suffix}` : ""));
function mlaAuthors(l) {
  if (l.length === 1) return inv(l[0]);
  if (l.length === 2) return `${inv(l[0])}, and ${fwd(l[1])}`;
  return `${inv(l[0])}, et al.`;
}
function chiAuthors(l) {
  if (l.length === 1) return inv(l[0]);
  if (l.length === 2) return `${inv(l[0])}, and ${fwd(l[1])}`;
  if (l.length <= 10) return `${inv(l[0])}, ${l.slice(1, -1).map(fwd).join(", ")}, and ${fwd(l[l.length - 1])}`;
  return `${inv(l[0])}, ${l.slice(1, 7).map(fwd).join(", ")}, et al.`;
}
const endDot = (s) => (/[.?!]$/.test(s) ? s : s + ".");

// Accepted page-range spellings: full, or any shortened second number (436–44, 2603–15).
function ranges(p1, p2, dashes) {
  const out = [];
  for (const d of dashes) {
    out.push(`${p1}${d}${p2}`);
    if (p1.length === p2.length) for (let k = 1; k < p2.length; k++) if (p1.slice(0, p2.length - k) === p2.slice(0, p2.length - k)) out.push(`${p1}${d}${p2.slice(p2.length - k)}`);
  }
  return out;
}

// ── Field checks per style ───────────────────────────────────────────────────
function check(style, out, T) {
  const o = hy(out);
  const f = {};
  const why = {};
  const fail = (k, msg) => { f[k] = false; why[k] = msg; };
  const pass = (k) => { f[k] = true; };
  const has = (s) => o.includes(hy(s));

  // authors: the expected block must open the reference
  const block = style === "APA" ? apaAuthors(T.authors) : style === "MLA" ? mlaAuthors(T.authors) : chiAuthors(T.authors);
  o.startsWith(hy(endDot(block))) || o.startsWith(hy(block) + " ") ? pass("authors") : fail("authors", `expected start "${endDot(block).slice(0, 90)}${block.length > 90 ? "…" : ""}"`);

  // year
  const years = [...new Set([T.year, T.yearAlt])];
  if (style === "MLA") years.some((y) => new RegExp(`, (?:\\d{1,2} )?(?:[A-Z][a-z]+\\.? )?${y}[,.]`).test(o)) ? pass("year") : fail("year", `expected year ${T.year}`);
  else years.some((y) => o.includes(`(${y})`)) ? pass("year") : fail("year", `expected (${T.year})`);

  // title (style casing; MLA/Chicago in quotes with inner quotes made single)
  if (style === "APA") T.apaTitles.some((t) => has(endDot(t))) ? pass("title") : fail("title", `expected sentence case "${T.apaTitles[0]}"`);
  else T.tcTitles.some((t) => has(`“${endDot(t)}”`)) ? pass("title") : fail("title", `expected “${T.tcTitles[0]}.”`);

  // container
  has(T.container) ? pass("container") : fail("container", `expected "${T.container}"`);

  // volume
  if (T.volume) {
    const ok = style === "APA" ? has(`, ${T.volume}`) : style === "MLA" ? has(`vol. ${T.volume}`) : has(` ${T.volume}, no.`) || has(` ${T.volume} (`);
    ok ? pass("volume") : fail("volume", `expected volume ${T.volume}`);
  } else {
    const bogus = style === "APA" ? /, \d+\(/.test(o) : style === "MLA" ? /vol\. /.test(o) : new RegExp(`${esc(hy(T.container))},? \\d+(, no\\.| \\()`).test(o);
    bogus ? fail("volume", "printed a volume the source does not have") : pass("volume");
  }

  // issue
  if (T.issue) {
    const ok = style === "APA" ? has(`(${T.issue})`) : has(`no. ${T.issue}`);
    ok ? pass("issue") : fail("issue", `expected issue ${T.issue}`);
  } else pass("issue");

  // pages
  if (T.p1 && T.p2) {
    const opts = style === "MLA" ? ranges(T.p1, T.p2, ["-", "–"]).map((r) => `pp. ${r}`)
      : style === "APA" ? [`${T.p1}–${T.p2}`] : ranges(T.p1, T.p2, ["–"]);
    opts.some(has) ? pass("pages") : fail("pages", `expected ${opts[0]}`);
  } else if (T.p1) has(T.p1) ? pass("pages") : fail("pages", `expected ${T.p1}`);
  else pass("pages");

  // DOI link
  o.toLowerCase().includes(`https://doi.org/${T.doi}`.toLowerCase()) ? pass("doi") : fail("doi", `expected https://doi.org/${T.doi}`);

  // reference-type format (chapters and proceedings only)
  if (!T.isJournal) {
    // The publisher must appear outside the container title ("IEEE" inside "2016 IEEE Conference…" doesn't count).
    const outside = o.split(hy(T.container)).join(" ");
    const pubOk = (T.publisher || []).some((p) => outside.includes(hy(p)));
    const inOk = new RegExp(`\\bIn\\b[^]*${esc(hy(T.container))}`).test(o);
    const ok = style === "APA" ? inOk && /\(pp\. /.test(o) && pubOk : style === "MLA" ? pubOk : inOk && pubOk;
    ok ? pass("type") : fail("type", style === "APA" ? 'formatted as a journal article; APA wants "In <book/proceedings title> (pp. x–y). Publisher."' : style === "MLA" ? "formatted as a journal article; MLA needs the publisher of the book/proceedings" : 'formatted as a journal article; Chicago wants "In <book title>, pages. Publisher."');
  }
  return { fields: f, why, fullyCorrect: Object.values(f).every(Boolean) };
}

// Italics inspected through the app's own HTML output for the same source.
function italics(style, source, T) {
  const html = citeFormat.formatReference(source, style === "APA" ? "APA" : style).html;
  const e = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const jItal = html.includes(`<i>${e(source.journal || "")}</i>`);
  const vItal = style !== "APA" || !source.volume || html.includes(`<i>${e(source.volume)}</i>`);
  return { ok: !!source.journal && jItal && vItal, html };
}

// ── Metadata extraction (the "source" object) vs truth ───────────────────────
function metaCheck(src, T) {
  const r = {};
  const fam = (src.authors || []).map((a) => a.lastName);
  const giv = (src.authors || []).map((a) => a.firstName);
  r.authors = fam.length === T.authors.length && T.authors.every((a, i) => (a.name ? fam[i] === a.name : fam[i] === a.family && giv[i] === a.given));
  r.year = [T.year, T.yearAlt].includes(src.year);
  r.title = hy((src.title || "").replace(/\s+/g, " ")) === T.fullTitle;
  r.container = !!src.journal && hy(src.journal).includes(hy(T.container)); // override containers may be a prefix of the full book/proceedings title
  r.volume = (src.volume ?? null) === T.volume;
  r.issue = (src.issue ?? null) === T.issue;
  r.pages = (src.pages ?? null) === (T.p1 ? (T.p2 ? `${T.p1}-${T.p2}` : T.p1) : null);
  r.doi = (src.doi || "").toLowerCase() === T.doi.toLowerCase();
  return r;
}

// Sensitivity view: a title failure counts as "casing only" when the output contains the right words case-insensitively.
function titleOnlyCase(i, S) {
  const o = hy(i.styles[S].output).toLowerCase().replace(/[‘’]/g, "\x27").replace(/[“”]/g, "\"");
  const t = hy(i.truth.fullTitle).toLowerCase().replace(/[‘’]/g, "\x27").replace(/[“”]/g, "\"").replace(/\.$/, "");
  return o.includes(t);
}

// ── Run ──────────────────────────────────────────────────────────────────────
const STYLES = [["APA", "apa"], ["MLA", "mla"], ["Chicago", "chicago"]];
const items = [];
for (const t of set) {
  const T = truthFor(t);
  const res = readJ(`./raw/route/${t.id}.json`).response;
  const item = { id: t.id, doi: t.doi, category: t.category, origin: res.origin, crossrefDataError: T.crossrefDataError, truth: T, meta: metaCheck(res.source, T), styles: {} };
  for (const [S, key] of STYLES) item.styles[S] = { output: res[key], ...check(S, res[key], T), italics: italics(S, res.source, T) };
  items.push(item);
}

const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : null);
const summary = { n: items.length, styles: {}, meta: {} };
for (const [S] of STYLES) {
  const full = items.filter((i) => i.styles[S].fullyCorrect).length;
  const fieldTotals = {};
  for (const i of items) for (const [k, v] of Object.entries(i.styles[S].fields)) {
    fieldTotals[k] ??= { ok: 0, n: 0 }; fieldTotals[k].n++; if (v) fieldTotals[k].ok++;
  }
  const allOk = Object.values(fieldTotals).reduce((a, b) => a + b.ok, 0), allN = Object.values(fieldTotals).reduce((a, b) => a + b.n, 0);
  const journalsOnly = items.filter((i) => i.truth.isJournal);
  const noDataErr = items.filter((i) => !i.crossrefDataError);
  summary.styles[S] = {
    fullyCorrect: full, fullyCorrectPct: pct(full, items.length),
    fullyCorrectJournalArticles: `${journalsOnly.filter((i) => i.styles[S].fullyCorrect).length}/${journalsOnly.length}`,
    fullyCorrectExcludingCrossrefDataErrors: `${noDataErr.filter((i) => i.styles[S].fullyCorrect).length}/${noDataErr.length}`,
    fieldAccuracyPct: pct(allOk, allN), fieldChecks: `${allOk}/${allN}`,
    perField: Object.fromEntries(Object.entries(fieldTotals).map(([k, v]) => [k, `${v.ok}/${v.n} (${pct(v.ok, v.n)}%)`])),
    fullyCorrectIgnoringTitleCase: `${items.filter((i) => Object.entries(i.styles[S].fields).every(([k, v]) => v || (k === "title" && titleOnlyCase(i, S)))).length}/${items.length}`,
    italicsOk: `${items.filter((i) => i.styles[S].italics.ok).length}/${items.length}`,
  };
}
for (const k of Object.keys(items[0].meta)) summary.meta[k] = `${items.filter((i) => i.meta[k]).length}/${items.length}`;

fs.writeFileSync(here("./results.json"), JSON.stringify({ summary, items }, null, 1));
console.log(JSON.stringify(summary, null, 1));
for (const i of items) {
  const bad = Object.entries(i.styles).map(([S, r]) => `${S}:${r.fullyCorrect ? "OK" : Object.keys(r.why).join(",")}`).join("  ");
  console.log(i.id.padEnd(4), bad);
}
