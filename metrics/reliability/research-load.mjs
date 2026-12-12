// /api/research: (1) source-fallback observation, (2) single-request baseline, (3) ONE burst of 5 concurrent requests.
// Usage: node research-load.mjs [baseUrl]. Writes raw-research.json next to this file.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.argv[2] || "http://localhost:3000";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "raw-research.json");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = { base: BASE, ranAt: new Date().toISOString() };

async function research(body) {
  const t0 = Date.now();
  try {
    const res = await fetch(BASE + "/api/research", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
      signal: AbortSignal.timeout(180000),
    });
    const text = await res.text();
    let j = null; try { j = JSON.parse(text); } catch {}
    const arts = j?.articles || [];
    const sources = {};
    for (const a of arts) sources[a.source] = (sources[a.source] || 0) + 1;
    return {
      body, status: res.status, ms: Date.now() - t0, articles: arts.length, sources,
      unrated: arts.filter((a) => a.credibility === null).length,
      message: j?.message || j?.error || null,
      bodyHead: j ? undefined : text.slice(0, 300),
    };
  } catch (e) {
    return { body, status: null, ms: Date.now() - t0, error: e.name + ": " + e.message };
  }
}

// What the upstream sources themselves return for the forced-failure case (no LLM involved).
async function upstream(url) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: { "User-Agent": "saliksi-metrics/1.0" }, signal: AbortSignal.timeout(20000) });
    return { url, status: r.status, ms: Date.now() - t0, head: (await r.text()).slice(0, 200) };
  } catch (e) { return { url, error: e.message }; }
}

// 1. Fallback observation: page 101 is valid for OpenAlex (offset 1500) but beyond Semantic Scholar's
//    1000-result window (offset 1000 + limit 10), so SS should return an error while OpenAlex works.
out.upstreamPage101 = [
  await upstream("https://api.openalex.org/works?search=climate%20change&per-page=15&page=101"),
  await upstream("https://api.semanticscholar.org/graph/v1/paper/search?query=climate%20change&limit=10&offset=1000&fields=title"),
];
console.log("upstream", JSON.stringify(out.upstreamPage101.map((u) => [u.status, u.ms])));
out.fallbackPage101 = await research({ query: "climate change", page: 101 });
console.log("fallback page101", JSON.stringify(out.fallbackPage101));
await sleep(30000);

// 2. Single-request baseline.
out.single = await research({ query: "dengue vector control Philippines" });
console.log("single", JSON.stringify(out.single));
await sleep(30000);

// 3. One burst of 5 concurrent requests, different queries.
const queries = [
  "mangrove reforestation Visayas",
  "rice yield climate variability Luzon",
  "senior high school mathematics anxiety",
  "coconut coir fiber composite",
  "typhoon disaster preparedness households",
];
const t0 = Date.now();
out.concurrent = await Promise.all(queries.map((q) => research({ query: q })));
out.concurrentWallMs = Date.now() - t0;
for (const r of out.concurrent) console.log("concurrent", JSON.stringify(r));
console.log("wall", out.concurrentWallMs);
writeFileSync(OUT, JSON.stringify(out, null, 2));
