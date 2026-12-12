// Calls the running saLiksi dev server's /api/citation route for every test input, sequentially, ~2 s apart.
// Mirrors the citation page's client logic: a DOI-looking input is sent as {doi}, an http(s) link as {url}.
// Usage: node run_route.mjs [dois|urls|invalid|all]
import fs from "node:fs";
const BASE = process.env.SALIKSI_URL || "http://localhost:3000";
const here = (p) => new URL(p, import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const which = process.argv[2] || "all";

async function call(id, body, raw) {
  const t0 = Date.now();
  let status = 0, json = null, text = "";
  try {
    const r = await fetch(BASE + "/api/citation", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: raw ?? JSON.stringify(body), signal: AbortSignal.timeout(60000),
    });
    status = r.status; text = await r.text();
    try { json = JSON.parse(text); } catch {}
  } catch (e) { text = String(e); }
  const out = { id, request: raw ?? body, status, ms: Date.now() - t0, response: json ?? text };
  fs.writeFileSync(here(`./raw/route/${id}.json`), JSON.stringify(out, null, 1));
  console.log(id, status, out.ms + "ms", json?.origin ?? "", (json?.apa ?? json?.error ?? text).slice(0, 140));
  await sleep(2000);
}

if (which === "dois" || which === "all")
  for (const t of JSON.parse(fs.readFileSync(here("./testset.json")))) await call(t.id, { doi: t.doi });
if (which === "urls" || which === "all")
  for (const u of JSON.parse(fs.readFileSync(here("./urls.json")))) {
    // The page sends a DOI if the link contains one, else the link itself.
    const doi = u.url.match(/10\.\d{4,}\/\S+/)?.[0].replace(/[.,;)]+$/, "");
    await call(u.id, doi ? { doi } : { url: u.url });
    // Also send the raw link as {url} so the page-metadata path is exercised even when a DOI is present.
    if (doi) await call(u.id + "-asurl", { url: u.url });
  }
if (which === "invalid" || which === "all")
  for (const x of JSON.parse(fs.readFileSync(here("./invalid.json")))) await call(x.id, x.body, x.raw);
