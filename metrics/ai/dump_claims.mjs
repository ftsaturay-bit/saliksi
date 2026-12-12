// Prints input abstracts + every cited sentence of synthesis/gaps for one query, for manual attribution audit.
import fs from "node:fs";
const q = process.argv[2];
const r = JSON.parse(fs.readFileSync(new URL(`./raw/grounding_Q${q}.json`, import.meta.url), "utf8"));
r.articles.forEach((a, i) => console.log(`\n[${i + 1}] ${a.authors} (${a.year}) ${a.title}\n${a.abstract.slice(0, 1600)}`));
const s = r.outputs.synthesis.body, g = r.outputs.gaps.body;
console.log("\n######## SYNTHESIS");
let k = 0;
for (const [f, v] of Object.entries(s)) for (const sent of String(v).split(/(?<=[.!?])\s+(?=[A-Z])/)) console.log(`S${++k} (${f}) ${sent}`);
console.log("\n######## GAPS");
k = 0;
for (const x of g.gaps || []) console.log(`G${++k} sources=${JSON.stringify(x.sources)} ${x.title}: ${x.description}`);
console.log(`G-top ${g.topSuggestion}`);
console.log("\n######## LAYMAN\n" + r.outputs.layman.body.description);
