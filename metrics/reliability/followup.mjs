// Follow-up confirmations for specific findings from robustness.mjs (realistic inputs).
// Usage: node followup.mjs [baseUrl]. Writes raw-followup.json next to this file.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.argv[2] || "http://localhost:3000";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "raw-followup.json");
const cases = [
  // A plain "%" in pasted text (very common in papers) reaches decodeURIComponent in findDoi.
  ["/api/credibility", "text with a percent sign", { text: "Rice yields in Iloilo fell by 20% of the 2015 level, according to the study." }],
  ["/api/credibility", "url with a percent sign", { url: "https://example.com/report?share=50%" }],
];
const results = [];
for (const [route, name, body] of cases) {
  const t0 = Date.now();
  const res = await fetch(BASE + route, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) });
  const text = await res.text();
  results.push({ route, name, body, status: res.status, ms: Date.now() - t0, response: text.slice(0, 400) });
  console.log(route, name, res.status, Date.now() - t0, "ms", JSON.stringify(text.slice(0, 200)));
  await new Promise((r) => setTimeout(r, 6000));
}
writeFileSync(OUT, JSON.stringify(results, null, 2));
