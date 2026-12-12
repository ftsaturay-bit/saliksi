// Sequential latency + result capture for POST /api/research.
// Usage: node run.mjs  -> writes raw/*.json and raw_summary.json
import fs from "node:fs";
const BASE = "http://localhost:3000/api/research";
const q = JSON.parse(fs.readFileSync(new URL("./queries.json", import.meta.url)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(new URL("./raw/", import.meta.url), { recursive: true });

async function call(query, localSourcesOnly) {
  const t0 = performance.now();
  let status = 0, body = null, err = null;
  try {
    const res = await fetch(BASE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, localSourcesOnly, page: 1 }),
      signal: AbortSignal.timeout(120000),
    });
    status = res.status;
    body = await res.json().catch(() => null);
  } catch (e) { err = String(e); }
  const secs = (performance.now() - t0) / 1000;
  const ok = status === 200 && body && Array.isArray(body.articles) && !err;
  return { query, localSourcesOnly, status, secs: +secs.toFixed(3), ok, err, n: body?.articles?.length ?? 0, body };
}

const runs = [];
// warm-up (discarded)
const w = await call("warm up query education", false);
console.log("warmup", w.secs, w.status);
await sleep(1500);
const plan = [
  ...q.ph.map((s) => ({ s, group: "ph", local: false })),
  ...q.general.map((s) => ({ s, group: "general", local: false })),
  ...q.ph.map((s) => ({ s, group: "ph", local: true })),
];
for (const [i, p] of plan.entries()) {
  const r = await call(p.s, p.local);
  r.group = p.group;
  console.log(i, p.group, p.local, r.status, r.secs, r.n, p.s);
  const fname = `${p.local ? "local" : "all"}_${String(i).padStart(2, "0")}_${p.s.replace(/[^a-z0-9]+/gi, "-").slice(0, 50)}.json`;
  fs.writeFileSync(new URL(`./raw/${fname}`, import.meta.url), JSON.stringify(r, null, 2));
  runs.push({ ...r, body: undefined, file: fname });
  await sleep(1500);
}
fs.writeFileSync(new URL("./raw_summary.json", import.meta.url), JSON.stringify({ ranAt: new Date().toISOString(), warmup: { secs: w.secs, status: w.status }, runs }, null, 2));
