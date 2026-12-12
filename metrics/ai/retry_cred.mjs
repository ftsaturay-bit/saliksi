// Re-runs the full labeled set a second time (run 2) to check run-to-run stability; writes raw/credibility_run2.json
import fs from "node:fs";
import { call } from "./common.mjs";
const labels = JSON.parse(fs.readFileSync(new URL("./labels.json", import.meta.url), "utf8")).items;
const out = [];
for (const it of labels) {
  const r = await call("/api/credibility", { doi: it.doi }, { tag: it.id + "-run2" });
  const j = r.json || {};
  console.log(it.id, it.label, r.status, r.ms + "ms", "score=" + j.score, "|", (j.verdict || j.error || "").slice(0, 90));
  out.push({ ...it, status: r.status, ms: r.ms, rateLimits: r.rateLimits, response: j });
  fs.writeFileSync(new URL("./raw/credibility_run2.json", import.meta.url), JSON.stringify(out, null, 2));
}
