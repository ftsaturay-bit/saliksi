// Secondary metric: if the student presses the citation page's "Convert" button (lib/citeFormat toSentenceCase),
// does the APA title become correct? Read-only import of the app's helper.
import fs from "node:fs";
const { toSentenceCase } = await import("file:///C:/Users/Francis/hackfest/saliksi/lib/citeFormat.ts");
const over = JSON.parse(fs.readFileSync(new URL("./truth_overrides.json", import.meta.url)));
const set = JSON.parse(fs.readFileSync(new URL("./testset.json", import.meta.url)));
const hy = (s) => s.replace(/[\u2010\u2011]/g, "-").replace(/\s+/g, " ").replace(/\.$/, "");
// Same heuristic as looksTitleCase() in app/(dashboard)/citation/page.tsx (copied, not imported: it is not exported).
const looksTitleCase = (title) => { const w = title.split(/\s+/).filter((x) => /^[A-Za-z]/.test(x) && x.length > 3); return w.length >= 3 && w.filter((x) => /^[A-Z]/.test(x)).length / w.length > 0.6; };
let ok = 0; const rows = [];
for (const t of set) {
  const src = JSON.parse(fs.readFileSync(new URL(`./raw/route/${t.id}.json`, import.meta.url))).response.source;
  const conv = hy(toSentenceCase(src.title));
  const good = over[t.id].apa.some((a) => hy(a) === conv);
  const alreadyOk = over[t.id].apa.some((a) => hy(a) === hy(src.title));
  const hint = looksTitleCase(src.title);
  if (good) ok++;
  rows.push({ id: t.id, original: src.title, alreadyOk, hintShown: hint, converted: conv, convertOk: good });
  if (!good) console.log(t.id, "|", conv, "| expected:", over[t.id].apa[0]);
}
const need = rows.filter((r) => !r.alreadyOk);
console.log(`APA titles wrong as returned: ${need.length}/${rows.length}; of those, hint shown: ${need.filter((r) => r.hintShown).length}; hint shown AND Convert gives the correct title: ${need.filter((r) => r.hintShown && r.convertOk).length}`);
console.log(`Hint shown on already-correct titles: ${rows.filter((r) => r.alreadyOk && r.hintShown).length}`);
console.log(`If Convert were applied to every title: ${ok}/${set.length} correct`);
fs.writeFileSync(new URL("./sentence_case_results.json", import.meta.url), JSON.stringify(rows, null, 1));
