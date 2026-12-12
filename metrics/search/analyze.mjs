// Computes latency, precision@10, local share and metadata completeness from raw/ + judgments.json.
import fs from "node:fs";
const s = JSON.parse(fs.readFileSync("raw_summary.json"));
const J = JSON.parse(fs.readFileSync("judgments.json"));
const arts = (i) => JSON.parse(fs.readFileSync("raw/" + s.runs[i].file)).body?.articles ?? [];
const pct = (xs, p) => { const a = [...xs].sort((x, y) => x - y); const r = (p / 100) * (a.length - 1); const lo = Math.floor(r), hi = Math.ceil(r); return a[lo] + (a[hi] - a[lo]) * (r - lo); };
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const lat = (idx) => { const xs = idx.map((i) => s.runs[i].secs); return { n: xs.length, p50: pct(xs, 50), p95: pct(xs, 95), max: Math.max(...xs), min: Math.min(...xs), mean: mean(xs), errors: idx.filter((i) => !s.runs[i].ok).length }; };
const PH_RE = /philippin|filipin|pilipin|manila|luzon|visayas|mindanao|leyte|tacloban|samar|cebu|davao|taal|batangas|bolinao|pangasinan|palawan|jeepney|\bofws?\b|tagalog|cavite|bulacan|zamboanga|baguio|iloilo|negros|mindoro|quezon|marikina|pasig|laguna|zambales|calbayog|misamis|cagayan|mandaue|malolos|oroquieta|camarines/i;

const idxAllPH = [...Array(12).keys()], idxGen = [...Array(8).keys()].map((i) => i + 12), idxLocal = [...Array(12).keys()].map((i) => i + 20);
const idxDefault = [...idxAllPH, ...idxGen];
const p10 = (i) => { const j = J[String(i)]; return j.reduce((a, b) => a + b, 0) / 10; };
const per = s.runs.map((r, i) => {
  const a = arts(i).slice(0, 10);
  return {
    i, query: r.query, mode: r.localSourcesOnly ? "localOnly" : "default", group: r.group, secs: r.secs, status: r.status, n: r.n,
    p10: p10(i),
    flagLocal: a.filter((x) => x.localSource).length,
    phBroad: a.filter((x) => x.localSource || x.source === "PHILJOL" || PH_RE.test(x.title + " " + x.journal + " " + x.abstract)).length,
    philjol: a.filter((x) => x.source === "PHILJOL").length,
    credNull: a.filter((x) => x.credibility == null).length,
  };
});
const meta = (idx) => { const a = idx.flatMap((i) => arts(i)); const f = (pred) => +(100 * a.filter(pred).length / a.length).toFixed(1);
  return { articles: a.length,
    doi: f((x) => x.doi && String(x.doi).trim()), abstract: f((x) => x.abstract && x.abstract.trim()),
    year: f((x) => x.year && String(x.year).trim()), authors: f((x) => x.authors && x.authors.trim() && x.authors !== "Unknown Author"),
    all4: f((x) => x.doi && x.abstract?.trim() && x.year && x.authors && x.authors !== "Unknown Author"),
    journalKnown: f((x) => x.journal && !/^Unknown/.test(x.journal)), credibilityNull: f((x) => x.credibility == null) }; };
const share = (idx, k) => +(100 * mean(idx.map((i) => per[i][k] / 10))).toFixed(1);
const out = {
  latency: { default_all20: lat(idxDefault), default_ph12: lat(idxAllPH), default_general8: lat(idxGen), localOnly_ph12: lat(idxLocal), warmup_discarded: s.warmup },
  precision10: { default_overall20: mean(idxDefault.map(p10)), default_ph12: mean(idxAllPH.map(p10)), default_general8: mean(idxGen.map(p10)), localOnly_ph12: mean(idxLocal.map(p10)) },
  localShare_ph12: { default_flag: share(idxAllPH, "flagLocal"), localOnly_flag: share(idxLocal, "flagLocal"), default_broad: share(idxAllPH, "phBroad"), localOnly_broad: share(idxLocal, "phBroad"),
    philjolResults_total: per.reduce((a, r) => a + r.philjol, 0) },
  general8_broadPH: share(idxGen, "phBroad"),
  metadata: { default_20: meta(idxDefault), localOnly_12: meta(idxLocal), all_32runs: meta([...idxDefault, ...idxLocal]) },
  sourcesSeen: Object.fromEntries(Object.entries(s.runs.flatMap((_, i) => arts(i)).reduce((m, x) => (m[x.source] = (m[x.source] || 0) + 1, m), {}))),
  perQuery: per,
};
fs.writeFileSync("metrics.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({ ...out, perQuery: undefined }, null, 2));
console.log("i|mode|query|secs|p10|flagLocal|phBroad|credNull");
per.forEach((r) => console.log([r.i, r.mode, r.query, r.secs, r.p10, r.flagLocal, r.phBroad, r.credNull].join("|")));
