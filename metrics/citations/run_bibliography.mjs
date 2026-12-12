// Secondary test: the Writer's /api/bibliography route (LLM-formatted reference list). Sends the 20 test
// sources the way the Writer stores them (title, authors, year, journal, doi; no volume/issue/pages),
// once per style, and saves raw/bibliography_<style>.json. Sources come from the /api/citation results.
import fs from "node:fs";
const BASE = process.env.SALIKSI_URL || "http://localhost:3000";
const here = (p) => new URL(p, import.meta.url);
// BIB_IDS=J1,M1 limits the run to a subset (the full 20 hit the AI rate limit, see results.md).
const only = process.env.BIB_IDS?.split(",");
const set = JSON.parse(fs.readFileSync(here("./testset.json"))).filter((t) => !only || only.includes(t.id));
const sources = set.map((t) => {
  const s = JSON.parse(fs.readFileSync(here(`./raw/route/${t.id}.json`))).response.source;
  return { id: t.id, title: s.title, authors: s.authors, year: s.year, journal: s.journal, doi: s.doi, url: s.url };
});
for (const format of ["APA", "MLA"]) {
  const t0 = Date.now();
  const r = await fetch(BASE + "/api/bibliography", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sources, format }), signal: AbortSignal.timeout(180000) });
  const body = await r.json().catch(() => null);
  fs.writeFileSync(here(`./raw/bibliography_${format}${only ? "_" + only.join("-") : ""}.json`), JSON.stringify({ format, status: r.status, ms: Date.now() - t0, request: { sources, format }, response: body }, null, 1));
  console.log(format, r.status, Date.now() - t0, "ms", body?.entries?.length ?? body?.error);
  await new Promise((res) => setTimeout(res, 70000));
}
