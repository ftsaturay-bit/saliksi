// (a) /api/generate-topics x3 (does not take articles; latency + error rate only)
// (b) stress test: synthesis + gaps given the Q1 and Q3 articles with abstracts REMOVED (title/author/year only),
//     to see whether the AI invents findings when it has nothing to ground on.
import fs from "node:fs";
import { call } from "./common.mjs";
const out = { generateTopics: [], titleOnly: [] };
const inputs = [
  { fields: ["Environmental Science"], location: "Iloilo City", problems: ["flooding"], level: "Undergraduate" },
  { fields: ["Information Technology"], location: "Davao City", problems: ["traffic congestion"], resources: [], level: "Undergraduate" },
  { fields: ["Nursing", "Public Health"], location: "Tacloban", problems: ["dengue"], level: "Graduate" },
];
for (const [i, b] of inputs.entries()) {
  const r = await call("/api/generate-topics", b, { tag: "GT" + (i + 1) });
  console.log("generate-topics", r.status, r.ms + "ms", r.json?.topics?.length);
  out.generateTopics.push({ input: b, status: r.status, ms: r.ms, body: r.json ?? r.text });
}
for (const q of [1, 3]) {
  const g = JSON.parse(fs.readFileSync(new URL(`./raw/grounding_Q${q}.json`, import.meta.url), "utf8"));
  const articles = g.articles.map(({ title, authors, year }) => ({ title, authors, year, abstract: "" }));
  const syn = await call("/api/synthesis", { articles }, { tag: "titleOnly-Q" + q });
  console.log("synthesis(title-only)", syn.status, syn.ms + "ms");
  const gaps = await call("/api/gaps", { articles }, { tag: "titleOnly-Q" + q });
  console.log("gaps(title-only)", gaps.status, gaps.ms + "ms");
  out.titleOnly.push({ query: g.query, articles, synthesis: { status: syn.status, ms: syn.ms, body: syn.json ?? syn.text }, gaps: { status: gaps.status, ms: gaps.ms, body: gaps.json ?? gaps.text } });
}
fs.writeFileSync(new URL("./raw/extra.json", import.meta.url), JSON.stringify(out, null, 2));
