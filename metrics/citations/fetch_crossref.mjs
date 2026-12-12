// Fetches ground-truth CrossRef records for every DOI in testset.json -> raw/crossref/<id>.json
import fs from "node:fs";
const set = JSON.parse(fs.readFileSync(new URL("./testset.json", import.meta.url)));
for (const t of set) {
  const r = await fetch("https://api.crossref.org/works/" + encodeURIComponent(t.doi), { headers: { "User-Agent": "citation-metrics-script/1.0" } });
  const ok = r.ok;
  const body = ok ? await r.json() : { status: r.status };
  fs.writeFileSync(new URL(`./raw/crossref/${t.id}.json`, import.meta.url), JSON.stringify(body, null, 1));
  const w = body.message || {};
  console.log(t.id, ok ? "OK" : "FAIL " + r.status, w.type, JSON.stringify(w["container-title"]), w.volume, w.issue, w.page, (w.author||[]).length, "pp", JSON.stringify(w["published-print"]?.["date-parts"]), "on", JSON.stringify(w["published-online"]?.["date-parts"]), "iss", JSON.stringify(w.issued?.["date-parts"]), "sub", JSON.stringify(w.subtitle), "pub", w.publisher);
  console.log("   T:", JSON.stringify(w.title?.[0]));
  await new Promise(r => setTimeout(r, 300));
}
