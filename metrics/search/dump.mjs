// Prints top-10 per run (title + abstract snippet) for manual relevance judging.
import fs from "node:fs";
const s = JSON.parse(fs.readFileSync("raw_summary.json"));
const filter = process.argv[2]; // "all" or "local"
s.runs.forEach((r, i) => {
  if (filter && !r.file.startsWith(filter)) return;
  const b = JSON.parse(fs.readFileSync("raw/" + r.file)).body;
  console.log(`\n### [${i}] ${r.localSourcesOnly ? "LOCAL" : "ALL"} :: ${r.query}`);
  b.articles.slice(0, 10).forEach((a, k) => {
    console.log(`${k + 1}. [${a.source}|loc=${a.localSource}|${a.year}|cred=${a.credibility}] ${a.title} || ${a.journal} || ${(a.abstract || "").slice(0, 160).replace(/\s+/g, " ")}`);
  });
});
