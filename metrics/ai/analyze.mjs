// Computes credibility agreement (both runs) and latency/error stats from raw/calls.jsonl. Writes raw/summary.json.
import fs from "node:fs";
const rd = (f) => JSON.parse(fs.readFileSync(new URL("./raw/" + f, import.meta.url), "utf8"));
const summary = {};
// --- credibility
const tier = (s) => (s >= 70 ? "strong" : s >= 50 ? "middle" : "weak");
for (const f of ["credibility.json", "credibility_run2.json"]) {
  const rows = rd(f);
  const ok = rows.filter((r) => r.status === 200);
  const cm = { "strong->strong": 0, "strong->middle": 0, "strong->weak": 0, "weak->strong": 0, "weak->middle": 0, "weak->weak": 0 };
  let agree50 = 0, agreeStrict = 0;
  for (const r of ok) {
    const t = tier(r.response.score);
    cm[`${r.label}->${t}`]++;
    const bin = r.response.score >= 50 ? "strong" : "weak";
    if (bin === r.label) agree50++;
    if (t === r.label) agreeStrict++;
  }
  const retr = rows.filter((r) => r.category === "retracted");
  summary[f] = {
    n: rows.length, answered: ok.length, errors: rows.length - ok.length,
    agreementAt50: `${agree50}/${ok.length} = ${((100 * agree50) / ok.length).toFixed(1)}%`,
    agreementStrict_ge70_lt50: `${agreeStrict}/${ok.length} = ${((100 * agreeStrict) / ok.length).toFixed(1)}%`,
    confusion: cm,
    retractionsCaught: `${retr.filter((r) => r.response.retracted === true && /retracted/i.test(r.response.verdict)).length}/${retr.length}`,
    falseRetractionFlags: rows.filter((r) => r.category !== "retracted" && r.response.retracted === true).length,
    scores: Object.fromEntries(rows.map((r) => [r.id, r.status === 200 ? r.response.score : `ERR ${r.status}`])),
  };
}
// --- latency
const calls = fs.readFileSync(new URL("./raw/calls.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); if (!s.length) return null; const i = Math.ceil((p / 100) * s.length) - 1; return s[Math.max(0, i)]; };
const lat = {};
for (const route of [...new Set(calls.map((c) => c.route))]) {
  const cs = calls.filter((c) => c.route === route);
  const okMs = cs.filter((c) => c.status === 200).map((c) => c.ms);
  lat[route] = { attempts: cs.length, ok: okMs.length, rateLimited: cs.filter((c) => c.rateLimited).length,
    otherErrors: cs.filter((c) => c.status !== 200 && !c.rateLimited).length,
    p50_ms: pct(okMs, 50), p95_ms: pct(okMs, 95), min_ms: Math.min(...okMs), max_ms: Math.max(...okMs) };
}
summary.latency = lat;
fs.writeFileSync(new URL("./raw/summary.json", import.meta.url), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
