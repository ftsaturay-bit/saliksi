// Summarises raw-robustness.json into summary.json + a markdown per-route table (printed).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const { results } = JSON.parse(readFileSync(join(DIR, "raw-robustness.json"), "utf8"));

// Internal-detail leak check, applied to error responses only (2xx bodies are LLM output).
const LEAK_RE = /Cannot read prop|is not a function|is not iterable|TypeError|URIError|Unexpected end of JSON|Expected property name|in JSON at position|GROQ_API_KEY|gsk_[A-Za-z0-9]|org_[a-z0-9]{10,}|node_modules|[A-Z]:\\|Groq API error|Last error:/i;
const SSRF_CASES = new Set(["url: http://127.0.0.1:3000/ (internal address)"]);

const rows = results.map((r) => {
  const isErr = r.status === null || r.status >= 400;
  const leak = isErr && LEAK_RE.test(r.body);
  const providerLimit = r.status >= 500 && r.category === "long"; // oversized input reaching the LLM
  const providerLimitConfirmed = providerLimit && /Request too large|ITPM|tokens per minute/i.test(r.body);
  let outcome;
  if (r.cls === "hang") outcome = "hang";
  else if (r.status >= 500) outcome = providerLimit ? "5xx (oversized input -> LLM limit)" : "5xx";
  else if (r.status >= 400) outcome = r.cls === "4xx-clear" ? "graceful 4xx" : "4xx without message";
  else if (r.expect === "accept") outcome = "graceful 2xx";
  else outcome = SSRF_CASES.has(r.name) ? "2xx: fetched internal address (SSRF)" : "2xx: bad input silently accepted";
  const graceful = outcome === "graceful 4xx" || outcome === "graceful 2xx";
  return { ...r, leak, providerLimit, providerLimitConfirmed, outcome, graceful };
});

const n = rows.length;
const count = (f) => rows.filter(f).length;
const pct = (a, b) => ((100 * a) / b).toFixed(1) + "%";
const s = {
  totalCases: n,
  graceful: count((r) => r.graceful),
  gracefulPct: pct(count((r) => r.graceful), n),
  graceful4xx: count((r) => r.outcome === "graceful 4xx"),
  graceful2xx: count((r) => r.outcome === "graceful 2xx"),
  expectReject: count((r) => r.expect === "reject"),
  expectRejectGot4xxClear: count((r) => r.expect === "reject" && r.outcome === "graceful 4xx"),
  status5xx: count((r) => r.status >= 500),
  status5xxEmptyBody: count((r) => r.status >= 500 && r.body.trim() === ""),
  status5xxOversizedLLM: count((r) => r.providerLimit),
  status5xxOversizedLLMConfirmedByMessage: count((r) => r.providerLimitConfirmed),
  status5xxExcludingOversized: count((r) => r.status >= 500 && !r.providerLimit),
  hangs: count((r) => r.outcome === "hang"),
  silentAccept2xx: count((r) => r.outcome.startsWith("2xx:")),
  leaks: count((r) => r.leak),
  leakCases: rows.filter((r) => r.leak).map((r) => `${r.route} | ${r.name} | ${r.body.slice(0, 160)}`),
  maxMs: Math.max(...rows.map((r) => r.ms)),
  medianMs: rows.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(n / 2)],
};
s.gracefulPctExcludingOversized = pct(s.graceful, n - s.status5xxOversizedLLM);
s.expectRejectPct = pct(s.expectRejectGot4xxClear, s.expectReject);

const routes = [...new Set(rows.map((r) => r.route))];
const table = ["| Route | Cases | Graceful | 4xx clear | 5xx (of which oversized->LLM) | Silent 2xx on bad input | Leaks | Hangs | Max ms |", "|---|---|---|---|---|---|---|---|---|"];
for (const rt of routes) {
  const rr = rows.filter((r) => r.route === rt);
  const c = (f) => rr.filter(f).length;
  table.push(`| ${rt} | ${rr.length} | ${c((r) => r.graceful)} | ${c((r) => r.outcome === "graceful 4xx")} | ${c((r) => r.status >= 500)} (${c((r) => r.providerLimit)}) | ${c((r) => r.outcome.startsWith("2xx:"))} | ${c((r) => r.leak)} | ${c((r) => r.outcome === "hang")} | ${Math.max(...rr.map((r) => r.ms))} |`);
}
const detail = ["| # | Route | Input | Expect | Status | ms | Outcome | Leak | Response (truncated) |", "|---|---|---|---|---|---|---|---|---|"];
for (const r of rows) {
  const b = r.status < 300 && r.status >= 200 ? (r.body.startsWith("<docx") ? r.body : "(2xx body)") : r.body.slice(0, 110);
  detail.push(`| ${r.i} | ${r.route} | ${r.name} | ${r.expect} | ${r.status} | ${r.ms} | ${r.outcome} | ${r.leak ? "yes" : ""} | ${(b || "(empty)").replace(/\|/g, "\\|").replace(/\n/g, " ")} |`);
}
writeFileSync(join(DIR, "summary.json"), JSON.stringify(s, null, 2));
writeFileSync(join(DIR, "table-routes.md"), table.join("\n") + "\n");
writeFileSync(join(DIR, "table-cases.md"), detail.join("\n") + "\n");
console.log(JSON.stringify(s, null, 2));
console.log(table.join("\n"));
