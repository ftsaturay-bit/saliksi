// For 5 queries: /api/research -> top 5 articles with abstracts -> /api/synthesis, /api/gaps,
// /api/generate-gap-topics (top article as the "existing study"), /api/layman (top article).
// Writes raw/grounding_<n>.json per query.
import fs from "node:fs";
import { call } from "./common.mjs";
const QUERIES = [
  "dengue vector control Philippines",
  "mangrove carbon sequestration",
  "online learning Filipino students pandemic",
  "microplastics in fish",
  "typhoon disaster preparedness community",
];
const only = process.argv[2] ? [Number(process.argv[2])] : QUERIES.map((_, i) => i);
for (const qi of only) {
  const query = QUERIES[qi];
  console.log("== Q" + (qi + 1), query);
  // /api/research fires up to 10 AI scoring calls in parallel inside the app, so leave a longer gap after it.
  const research = await call("/api/research", { query }, { tag: "Q" + (qi + 1) });
  console.log("  research", research.status, research.ms + "ms", (research.json?.articles || []).length, "articles");
  const all = research.json?.articles || [];
  const articles = all.filter((a) => (a.abstract || "").length > 200).slice(0, 5)
    .map(({ title, authors, year, abstract, doi, journal }) => ({ title, authors, year, abstract, doi, journal }));
  const rec = { query, researchStatus: research.status, researchMs: research.ms, researchArticleCount: all.length,
    researchCredibilityNulls: all.filter((a) => a.credibility === null).length, articles, outputs: {} };
  if (articles.length >= 2) {
    const syn = await call("/api/synthesis", { articles }, { tag: "Q" + (qi + 1), extraGap: 15000 });
    console.log("  synthesis", syn.status, syn.ms + "ms");
    rec.outputs.synthesis = { status: syn.status, ms: syn.ms, rateLimits: syn.rateLimits, body: syn.json ?? syn.text };
    const gaps = await call("/api/gaps", { articles }, { tag: "Q" + (qi + 1) });
    console.log("  gaps", gaps.status, gaps.ms + "ms");
    rec.outputs.gaps = { status: gaps.status, ms: gaps.ms, rateLimits: gaps.rateLimits, body: gaps.json ?? gaps.text };
    const top = articles[0];
    const gt = await call("/api/generate-gap-topics", { title: top.title, author: top.authors, problem: top.abstract.slice(0, 600), opportunity: "" }, { tag: "Q" + (qi + 1) });
    console.log("  generate-gap-topics", gt.status, gt.ms + "ms");
    rec.outputs.gapTopics = { status: gt.status, ms: gt.ms, rateLimits: gt.rateLimits, body: gt.json ?? gt.text };
    const lay = await call("/api/layman", { title: top.title, abstract: top.abstract }, { tag: "Q" + (qi + 1) });
    console.log("  layman", lay.status, lay.ms + "ms");
    rec.outputs.layman = { status: lay.status, ms: lay.ms, rateLimits: lay.rateLimits, body: lay.json ?? lay.text };
  }
  fs.writeFileSync(new URL(`./raw/grounding_Q${qi + 1}.json`, import.meta.url), JSON.stringify(rec, null, 2));
}
