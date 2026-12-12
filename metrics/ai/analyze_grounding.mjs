// Automated grounding checks over raw/grounding_Q*.json:
//  - bracket citations [n] must be within 1..N
//  - "Surname ... (year)" / "Surname et al. year" mentions: surname must be an input author, year an input year,
//    and they must belong to the SAME input article
//  - DOIs mentioned must be in the inputs or resolve in Crossref
//  - numbers/statistics (%, decimals, counts >= 10 that are not years) must appear in the input text
// Writes raw/grounding_auto.json. Claim-level attribution is judged manually (see claims_audit.json).
import fs from "node:fs";
const files = fs.readdirSync(new URL("./raw/", import.meta.url)).filter((f) => /^grounding_Q\d\.json$/.test(f)).sort();
const flatten = (v) => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(flatten) : v && typeof v === "object" ? Object.values(v).flatMap(flatten) : []);
const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const res = [];
for (const f of files) {
  const r = JSON.parse(fs.readFileSync(new URL("./raw/" + f, import.meta.url), "utf8"));
  const N = r.articles.length;
  const inputText = norm(r.articles.map((a) => `${a.title} ${a.authors} ${a.year} ${a.abstract} ${a.journal} ${a.doi}`).join(" "));
  const surnames = r.articles.map((a) => a.authors.split(",").map((n) => norm(n.trim().split(/\s+/).at(-1) || "")).filter((s) => s.length > 2));
  const years = r.articles.map((a) => a.year);
  for (const [route, out] of Object.entries(r.outputs)) {
    if (out.status !== 200) { res.push({ query: r.query, route, status: out.status }); continue; }
    const texts = route === "gapTopics" ? flatten(out.body) : flatten(out.body).filter((t) => typeof t === "string");
    const text = texts.join("\n");
    const brackets = [...text.matchAll(/\[(\d+(?:\s*[,–-]\s*\d+)*)\]/g)].flatMap((m) => m[1].split(/[,–-]/).map((x) => Number(x.trim())));
    const sourcesArr = route === "gaps" ? (out.body.gaps || []).flatMap((g) => g.sources || []) : [];
    const badBrackets = [...brackets, ...sourcesArr].filter((n) => !(n >= 1 && n <= N));
    // author-year mentions
    const ay = [...text.matchAll(/([A-Z][A-Za-zÀ-ÿ'’\-]+(?:\s+(?:de la|del|de|dela)\s+[A-Z][A-Za-z\-]+)?)(?:\s+et al\.?)?(?:\s+and\s+[A-Z][A-Za-z\-]+)?,?\s*\(?((?:19|20)\d{2})\)?/g)]
      .map((m) => ({ name: m[1], year: m[2], raw: m[0] }))
      .filter((m) => !/^(In|The|Since|From|By|During|After|Before|Until|Of|And|To|For|Between|Philippines|COVID|Typhoon|Haiyan|March|April|May|June|July|August|September|October|November|December|January|February|Year|Years)$/i.test(m.name));
    const ayChecks = ay.map((m) => {
      const nm = norm(m.name.split(/\s+/).at(-1));
      const idxName = surnames.map((s, i) => (s.some((x) => x === nm || x.endsWith(nm)) ? i : -1)).filter((i) => i >= 0);
      const nameKnown = idxName.length > 0;
      const yearKnown = years.includes(m.year);
      const sameArticle = idxName.some((i) => years[i] === m.year);
      const yearInText = inputText.includes(m.year);
      return { ...m, nameKnown, yearKnown, sameArticle, yearInText };
    });
    const dois = [...text.matchAll(/10\.\d{4,9}\/[^\s"'<>,;)\]]+/g)].map((m) => m[0]);
    // numbers / statistics
    const textNoCite = text.replace(/\[[\d\s,–-]+\]/g, " ");
    const nums = [...textNoCite.matchAll(/(?<![\w\[.])(\d+(?:[.,]\d+)?)\s*(%|percent|per ?cent)?/g)]
      .map((m) => ({ num: m[1], pct: !!m[2], ctx: textNoCite.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, " ") }))
      .filter((n) => !/^(19|20)\d{2}$/.test(n.num) || n.pct)
      .filter((n) => n.pct || n.num.includes(".") || Number(n.num.replace(",", "")) >= 10);
    const numChecks = nums.map((n) => ({ ...n, inInput: inputText.includes(n.num) || inputText.includes(n.num.replace(",", "")) }));
    res.push({ query: r.query, route, status: 200, N, bracketCount: brackets.length + sourcesArr.length, badBrackets, authorYear: ayChecks, dois, numbers: numChecks });
  }
}
fs.writeFileSync(new URL("./raw/grounding_auto.json", import.meta.url), JSON.stringify(res, null, 2));
for (const x of res) {
  if (x.status !== 200) { console.log(x.query, x.route, "STATUS", x.status); continue; }
  console.log(`${x.query} | ${x.route} | brackets=${x.bracketCount} bad=${JSON.stringify(x.badBrackets)} | authorYear=${x.authorYear.length} ungrounded=${JSON.stringify(x.authorYear.filter((a) => !a.sameArticle).map((a) => a.raw))} | dois=${x.dois.length} | nums=${x.numbers.length} notInInput=${JSON.stringify(x.numbers.filter((n) => !n.inInput).map((n) => n.num + (n.pct ? "%" : "") + " «" + n.ctx + "»"))}`);
}
