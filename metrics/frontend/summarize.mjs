// Medians of the Lighthouse runs per page and form factor, plus JS/font transfer from the network log.
import fs from "node:fs";
const DIR = process.argv[2] ?? "lighthouse", OUT = process.argv[3] ?? "summary.json";
const med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const rows = {};
for (const f of fs.readdirSync(DIR)) {
  const [page, ff] = f.replace(".json", "").split("_");
  const j = JSON.parse(fs.readFileSync(DIR + "/" + f)); const a = j.audits, c = j.categories;
  const net = a["network-requests"]?.details?.items ?? [];
  const kb = t => net.filter(r => r.resourceType === t).reduce((s, r) => s + r.transferSize, 0) / 1024;
  (rows[`${page}|${ff}`] ??= []).push({
    perf: c.performance.score == null ? null : c.performance.score * 100,
    a11y: c.accessibility.score * 100, bp: c["best-practices"].score * 100, seo: c.seo.score * 100,
    fcp: a["first-contentful-paint"]?.numericValue, lcp: a["largest-contentful-paint"]?.numericValue ?? null,
    tbt: a["total-blocking-time"]?.numericValue ?? null, cls: a["cumulative-layout-shift"]?.numericValue,
    js: kb("Script"), font: kb("Font"), unusedJs: (a["unused-javascript"]?.details?.overallSavingsBytes ?? 0) / 1024,
  });
}
const out = [];
for (const [k, runs] of Object.entries(rows).sort()) {
  const [page, ff] = k.split("|"); const m = f => med(runs.map(r => r[f]));
  out.push({ page, ff, runs: runs.length, validPerf: runs.filter(r => r.perf != null).length, perf: m("perf"), a11y: m("a11y"), bp: m("bp"), seo: m("seo"),
    fcp_s: m("fcp") / 1000, lcp_s: m("lcp") == null ? null : m("lcp") / 1000, tbt_ms: m("tbt"), cls: m("cls"), js_kb: m("js"), font_kb: m("font"), unused_js_kb: m("unusedJs") });
}
fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
const f1 = x => x == null ? "n/a" : (+x).toFixed(1), f0 = x => x == null ? "n/a" : Math.round(x);
for (const ff of ["desktop", "mobile"]) {
  console.log(`\n${ff}\n| Page | Perf | A11y | BP | SEO | FCP | LCP | TBT | CLS | JS KB | Fonts KB |\n|---|---|---|---|---|---|---|---|---|---|---|`);
  for (const r of out.filter(r => r.ff === ff)) console.log(`| ${r.page} | ${f0(r.perf)}${r.validPerf < r.runs ? ` (${r.validPerf}/${r.runs} runs)` : ""} | ${f0(r.a11y)} | ${f0(r.bp)} | ${f0(r.seo)} | ${f1(r.fcp_s)} s | ${r.lcp_s == null ? "n/a" : f1(r.lcp_s) + " s"} | ${f0(r.tbt_ms)} ms | ${(+r.cls).toFixed(3)} | ${f0(r.js_kb)} | ${f0(r.font_kb)} |`);
  const v = out.filter(r => r.ff === ff && r.perf != null);
  console.log(`median perf across pages: ${f0(med(v.map(r => r.perf)))}, median LCP: ${f1(med(v.map(r => r.lcp_s)))} s, median JS: ${f0(med(out.filter(r=>r.ff===ff).map(r => r.js_kb)))} KB`);
}
