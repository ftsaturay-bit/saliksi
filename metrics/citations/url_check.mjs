// Scores the URL-input runs (raw/route/U*.json) on the extracted details, against the same CrossRef truth
// (or the arXiv record for U5), and summarises the invalid-input runs (raw/route/X*.json).
// Writes url_results.json. Usage: node url_check.mjs
import fs from "node:fs";
const here = (p) => new URL(p, import.meta.url);
const readJ = (p) => JSON.parse(fs.readFileSync(here(p)));
const urls = readJ("./urls.json");
const decode = (s) => s.replace(/&amp;/g, "&");

function truth(id) {
  if (id === "ARXIV") return { title: "Attention Is All You Need", nAuthors: 8, first: "Vaswani", year: "2017", container: "arXiv", volume: null, issue: null, pages: null, doi: "10.48550/arXiv.1706.03762" };
  const w = readJ(`./raw/crossref/${id}.json`).message;
  const persons = (w.author || []).filter((a) => a.family);
  return {
    title: String(w.title[0]).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(),
    nAuthors: persons.length, first: persons[0]?.family,
    year: String((w["published-print"] || w.issued)["date-parts"][0][0]),
    container: decode(w["container-title"][0]), volume: w.volume ?? null, issue: w.issue ?? null,
    pages: w.page ?? null, doi: w.DOI,
  };
}

const rows = [];
for (const u of urls) {
  for (const suffix of ["", "-asurl"]) {
    const f = `./raw/route/${u.id}${suffix}.json`;
    if (!fs.existsSync(here(f))) continue;
    const run = readJ(f);
    const s = run.response.source || {};
    const T = truth(u.truthId);
    const norm = (x) => (x ?? "").toString().replace(/[–—]/g, "-").toLowerCase().trim();
    const fields = {
      title: norm(s.title) === norm(T.title),
      authors: (s.authors || []).length === T.nAuthors && s.authors?.[0]?.lastName === T.first,
      year: s.year === T.year,
      container: norm(s.journal) === norm(T.container),
      volume: (s.volume ?? null) === T.volume,
      issue: (s.issue ?? null) === T.issue,
      pages: norm(s.pages) === norm(T.pages),
      doi: norm(s.doi) === norm(T.doi),
    };
    // Only score fields the truth actually has (a missing volume matching a missing volume is not a hit).
    for (const k of ["volume", "issue", "pages"]) if (T[k] === null) delete fields[k];
    const ok = Object.values(fields).filter(Boolean).length;
    rows.push({ id: u.id + suffix, url: u.url, sentAs: Object.keys(run.request)[0], status: run.status, origin: run.response.origin, note: run.response.note,
      extracted: { title: s.title, authors: (s.authors || []).length, year: s.year, journal: s.journal, volume: s.volume, issue: s.issue, pages: s.pages, doi: s.doi, kind: s.kind },
      fields, fieldsOk: `${ok}/${Object.keys(fields).length}`, apa: run.response.apa });
  }
}
const inval = readJ("./invalid.json").map((x) => {
  const r = readJ(`./raw/route/${x.id}.json`);
  return { id: x.id, label: x.label, request: r.request, status: r.status, origin: r.response.origin ?? null, note: r.response.note ?? null, error: r.response.error ?? null, apa: r.response.apa ?? null };
});
fs.writeFileSync(here("./url_results.json"), JSON.stringify({ urls: rows, invalid: inval }, null, 1));
for (const r of rows) console.log(r.id, r.sentAs, r.origin, r.fieldsOk, JSON.stringify(r.fields));
for (const r of inval) console.log(r.id, r.status, r.origin, r.note || r.error, "|", r.apa);
