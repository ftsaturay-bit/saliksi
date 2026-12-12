// Calls POST /api/credibility {doi} for every labeled item; writes raw/credibility.json
import fs from "node:fs";
import { call } from "./common.mjs";
const labels = JSON.parse(fs.readFileSync(new URL("./labels.json", import.meta.url), "utf8")).items;
const out = [];
for (const it of labels) {
  const r = await call("/api/credibility", { doi: it.doi }, { tag: it.id });
  const j = r.json || {};
  console.log(it.id, it.label, r.status, r.ms + "ms", "score=" + j.score, "retracted=" + j.retracted, "|", (j.verdict || j.error || "").slice(0, 110));
  out.push({ ...it, status: r.status, ms: r.ms, rateLimits: r.rateLimits, response: j });
  fs.writeFileSync(new URL("./raw/credibility.json", import.meta.url), JSON.stringify(out, null, 2));
}
