// Input-robustness test for saLiksi API routes.
// Usage: node robustness.mjs [baseUrl]   (default http://localhost:3000)
// Sends bad / unusual inputs to each route, sequentially. Requests that can reach the
// Groq LLM are spaced >= LLM_GAP_MS apart. Writes raw-robustness.json next to this file.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.argv[2] || "http://localhost:3000";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "raw-robustness.json");
const LLM_GAP_MS = 6000;
const HANG_MS = 60000;
const ABORT_MS = 90000;

const LONG = "a".repeat(50000);
const LONG_WORDS = ("Ang pananaliksik na ito ay tungkol sa pagsasaka ng palay. ").repeat(850).slice(0, 50000);
const TL = "Epekto ng pagbabago ng klima sa mga magsasaka ng palay sa Nueva Écija at Parañaque — “pag-aaral” ‘ni’ G. Dela Cruz; <script>alert(1)</script> & ñ Ñ ✓ 🌾 \u0000 \\ \"quoted\" ${x} %ZZ";

const J = "application/json";
// kind: "json" (object -> JSON), "raw" (string body as-is), "none" (no body), "form" (FormData builder)
// expect: "reject" (should get 4xx) | "accept" (valid-but-unusual: should get 2xx or a clear 4xx)
// llm: true if the request can reach the Groq LLM (gets spacing)
const C = (route, name, category, kind, body, expect, llm = false) => ({ route, name, category, kind, body, expect, llm });

const tinyPdf = () => {
  const s = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n";
  return new Blob([s], { type: "application/pdf" });
};
const formWith = (fn) => () => { const f = new FormData(); fn(f); return f; };

function common(route) {
  return [
    C(route, "empty body", "empty", "none", null, "reject"),
    C(route, "invalid JSON", "invalid-json", "raw", "{bad json,", "reject"),
  ];
}

const cases = [
  // autocomplete {text}
  ...common("/api/autocomplete"),
  C("/api/autocomplete", "{} (no text)", "missing", "json", {}, "accept"),
  C("/api/autocomplete", "text: number", "wrong-type", "json", { text: 123 }, "reject"),
  C("/api/autocomplete", "text 50k chars", "long", "json", { text: LONG_WORDS }, "accept", true),
  C("/api/autocomplete", "text Tagalog/unicode", "unicode", "json", { text: TL }, "accept", true),

  // bibliography {sources[], format}
  ...common("/api/bibliography"),
  C("/api/bibliography", "{} (no sources)", "missing", "json", {}, "reject"),
  C("/api/bibliography", "sources: string", "wrong-type", "json", { sources: "abc", format: "APA" }, "reject"),
  C("/api/bibliography", "sources: [null]", "wrong-type", "json", { sources: [null], format: "APA" }, "reject"),
  C("/api/bibliography", "sources: [] (empty list)", "missing", "json", { sources: [], format: "APA" }, "accept"),
  C("/api/bibliography", "title 50k chars", "long", "json", { sources: [{ title: LONG_WORDS, authors: ["A B"], year: "2020" }], format: "APA" }, "accept", true),
  C("/api/bibliography", "Tagalog/unicode source", "unicode", "json", { sources: [{ title: TL, authors: [{ firstName: "Juan", lastName: "Dela Cruz" }], year: "2021", doi: "10.1000/%ZZ" }], format: "APA" }, "accept", true),

  // citation {url, doi, text, fileName}
  ...common("/api/citation"),
  C("/api/citation", "{} (nothing)", "missing", "json", {}, "reject"),
  C("/api/citation", "url: number", "wrong-type", "json", { url: 123 }, "reject"),
  C("/api/citation", "doi: malformed 'not-a-doi'", "malformed-url-doi", "json", { doi: "not-a-doi" }, "reject"),
  C("/api/citation", "doi: well-formed but nonexistent", "malformed-url-doi", "json", { doi: "10.99999/saliksi-nonexistent-xyz" }, "accept"),
  C("/api/citation", "url: malformed 'htp:/bad url'", "malformed-url-doi", "json", { url: "htp:/bad url" }, "accept"),
  C("/api/citation", "url: http://127.0.0.1:3000/ (internal address)", "malformed-url-doi", "json", { url: "http://127.0.0.1:3000/" }, "reject"),
  C("/api/citation", "text 50k chars", "long", "json", { text: LONG_WORDS }, "accept", true),
  C("/api/citation", "text Tagalog/unicode", "unicode", "json", { text: TL + " Dela Cruz, J. (2021). Pagsasaka. Philippine Journal of Science, 150(2), 1-10." }, "accept", true),

  // credibility {url, doi, text}
  ...common("/api/credibility"),
  C("/api/credibility", "{} (nothing)", "missing", "json", {}, "reject"),
  C("/api/credibility", "doi: malformed 'abc'", "malformed-url-doi", "json", { doi: "abc" }, "reject"),
  C("/api/credibility", "doi: bad percent-escape '10.1000/%ZZ'", "malformed-url-doi", "json", { doi: "10.1000/%ZZ" }, "reject"),
  C("/api/credibility", "doi: well-formed but nonexistent", "malformed-url-doi", "json", { doi: "10.99999/saliksi-nonexistent-xyz" }, "reject"),
  C("/api/credibility", "url: bad percent-escape 'http://example.com/100%'", "malformed-url-doi", "json", { url: "http://example.com/100%" }, "reject"),
  C("/api/credibility", "url: 'not a url'", "malformed-url-doi", "json", { url: "not a url" }, "reject", true),
  C("/api/credibility", "text: number", "wrong-type", "json", { text: 123 }, "reject"),
  C("/api/credibility", "text 50k chars", "long", "json", { text: LONG_WORDS }, "accept", true),
  C("/api/credibility", "text Tagalog/unicode", "unicode", "json", { text: TL }, "accept", true),

  // defenders/question {text, panelistRole, history}
  ...common("/api/defenders/question"),
  C("/api/defenders/question", "{} (nothing)", "missing", "json", {}, "reject"),
  C("/api/defenders/question", "text: number", "wrong-type", "json", { text: 123, panelistRole: "Adviser" }, "reject"),
  C("/api/defenders/question", "text 50k chars", "long", "json", { text: LONG_WORDS, panelistRole: "Adviser" }, "accept", true),
  C("/api/defenders/question", "Tagalog/unicode", "unicode", "json", { text: TL, panelistRole: "Tagapayo ñ" }, "accept", true),

  // defenders/evaluate {question, answer, text, panelistRole}
  ...common("/api/defenders/evaluate"),
  C("/api/defenders/evaluate", "{} (nothing)", "missing", "json", {}, "reject"),
  C("/api/defenders/evaluate", "answer 50k chars", "long", "json", { question: "Why?", answer: LONG_WORDS, panelistRole: "Adviser" }, "accept", true),
  C("/api/defenders/evaluate", "Tagalog/unicode", "unicode", "json", { question: "Bakit palay?", answer: TL, panelistRole: "Tagapayo", text: TL }, "accept", true),

  // export {content, title}
  ...common("/api/export"),
  C("/api/export", "{} (nothing)", "missing", "json", {}, "reject"),
  C("/api/export", "content: number", "wrong-type", "json", { content: 123, title: "x" }, "reject"),
  C("/api/export", "title with emoji", "unicode", "json", { content: "<p>Hi</p>", title: "Pananaliksik 🌾" }, "accept"),
  C("/api/export", "title with quote + CRLF", "unicode", "json", { content: "<p>Hi</p>", title: "a\"b\r\nX-Injected: 1" }, "accept"),
  C("/api/export", "title with ñ only", "unicode", "json", { content: "<p>Hi</p>", title: "Parañaque" }, "accept"),
  C("/api/export", "content 50k chars", "long", "json", { content: `<p>${LONG_WORDS}</p>`, title: "long" }, "accept"),
  C("/api/export", "content Tagalog/unicode", "unicode", "json", { content: `<p>${TL}</p>`, title: "tl" }, "accept"),

  // extract-pdf (multipart file)
  C("/api/extract-pdf", "empty body", "empty", "none", null, "reject"),
  C("/api/extract-pdf", "JSON instead of multipart", "invalid-json", "json", { file: "x" }, "reject"),
  C("/api/extract-pdf", "multipart without file", "missing", "form", formWith((f) => f.append("other", "1")), "reject"),
  C("/api/extract-pdf", "file field is a string", "wrong-type", "form", formWith((f) => f.append("file", "not a file")), "reject"),
  C("/api/extract-pdf", "text file named .pdf", "wrong-type", "form", formWith((f) => f.append("file", new Blob(["hello world"], { type: "application/pdf" }), "fake.pdf")), "reject"),
  C("/api/extract-pdf", "valid PDF with no text", "missing", "form", formWith((f) => f.append("file", tinyPdf(), "blank.pdf")), "reject"),

  // pdf-info (multipart file)
  C("/api/pdf-info", "empty body", "empty", "none", null, "reject"),
  C("/api/pdf-info", "JSON instead of multipart", "invalid-json", "json", { file: "x" }, "reject"),
  C("/api/pdf-info", "multipart without file", "missing", "form", formWith((f) => f.append("other", "1")), "reject"),
  C("/api/pdf-info", "file field is a string", "wrong-type", "form", formWith((f) => f.append("file", "not a file")), "reject"),
  C("/api/pdf-info", "text file named .pdf", "wrong-type", "form", formWith((f) => f.append("file", new Blob(["hello world"], { type: "application/pdf" }), "fake.pdf")), "reject"),
  C("/api/pdf-info", "valid PDF with no text", "missing", "form", formWith((f) => f.append("file", tinyPdf(), "blank.pdf")), "reject"),

  // gaps {articles[]}
  ...common("/api/gaps"),
  C("/api/gaps", "{} (no articles)", "missing", "json", {}, "reject"),
  C("/api/gaps", "articles: string", "wrong-type", "json", { articles: "abc" }, "reject"),
  C("/api/gaps", "articles: [null]", "wrong-type", "json", { articles: [null] }, "reject"),
  C("/api/gaps", "abstract 50k chars", "long", "json", { articles: [{ title: "T", authors: "A", year: "2020", abstract: LONG_WORDS }] }, "accept", true),
  C("/api/gaps", "Tagalog/unicode", "unicode", "json", { articles: [{ title: TL, authors: "Dela Cruz", year: "2021", abstract: TL }] }, "accept", true),

  // generate-context {location, fields[]}
  ...common("/api/generate-context"),
  C("/api/generate-context", "{} (nothing)", "missing", "json", {}, "reject"),
  C("/api/generate-context", "fields: string", "wrong-type", "json", { location: "Iloilo", fields: "Biology" }, "reject"),
  C("/api/generate-context", "location 50k chars", "long", "json", { location: LONG_WORDS, fields: ["Biology"] }, "accept", true),
  C("/api/generate-context", "Tagalog/unicode", "unicode", "json", { location: "Parañaque — 🌾 “Lungsod”", fields: ["Agham Pangkalikasan"] }, "accept", true),

  // generate-gap-topics {title, problem, opportunity, author, level}
  ...common("/api/generate-gap-topics"),
  C("/api/generate-gap-topics", "{} (no title)", "missing", "json", {}, "reject"),
  C("/api/generate-gap-topics", "title 50k chars", "long", "json", { title: LONG_WORDS }, "accept", true),
  C("/api/generate-gap-topics", "Tagalog/unicode", "unicode", "json", { title: TL, problem: TL, level: "Graduate" }, "accept", true),

  // generate-problem-topics {title, tag, problem, opportunity, level}
  ...common("/api/generate-problem-topics"),
  C("/api/generate-problem-topics", "{} (no title)", "missing", "json", {}, "reject"),
  C("/api/generate-problem-topics", "title 50k chars", "long", "json", { title: LONG_WORDS }, "accept", true),
  C("/api/generate-problem-topics", "Tagalog/unicode", "unicode", "json", { title: TL, tag: "Agrikultura" }, "accept", true),

  // generate-topics {fields[], location, problems[], resources[], level}
  ...common("/api/generate-topics"),
  C("/api/generate-topics", "{} (nothing)", "missing", "json", {}, "reject"),
  C("/api/generate-topics", "fields: string", "wrong-type", "json", { fields: "Biology", location: "Iloilo" }, "reject"),
  C("/api/generate-topics", "problems: string", "wrong-type", "json", { fields: ["Biology"], location: "Iloilo", problems: "flooding" }, "reject"),
  C("/api/generate-topics", "location 50k chars", "long", "json", { fields: ["Biology"], location: LONG_WORDS }, "accept", true),
  C("/api/generate-topics", "Tagalog/unicode", "unicode", "json", { fields: ["Agham"], location: "Parañaque 🌾", problems: [TL] }, "accept", true),

  // graph {articles[] (>=2)}
  ...common("/api/graph"),
  C("/api/graph", "{} (no articles)", "missing", "json", {}, "reject"),
  C("/api/graph", "articles: string", "wrong-type", "json", { articles: "abc" }, "reject"),
  C("/api/graph", "abstract 50k chars", "long", "json", { articles: [{ id: "1", title: "T1", authors: "A", year: "2020", abstract: LONG_WORDS }, { id: "2", title: "T2", authors: "B", year: "2021" }] }, "accept", true),
  C("/api/graph", "Tagalog/unicode", "unicode", "json", { articles: [{ id: "1", title: TL, authors: "Dela Cruz", year: "2021", abstract: TL }, { id: "2", title: "Palay sa Iloilo", authors: "Santos", year: "2019" }] }, "accept", true),

  // layman {title, abstract}
  ...common("/api/layman"),
  C("/api/layman", "{} (nothing)", "missing", "json", {}, "reject"),
  C("/api/layman", "abstract 50k chars", "long", "json", { title: "T", abstract: LONG_WORDS }, "accept", true),
  C("/api/layman", "Tagalog/unicode", "unicode", "json", { title: TL, abstract: TL }, "accept", true),

  // research {query, localSourcesOnly, page}
  ...common("/api/research"),
  C("/api/research", "{} (no query)", "missing", "json", {}, "reject"),
  C("/api/research", "query: empty string", "missing", "json", { query: "" }, "reject"),
  C("/api/research", "page: 'abc' (wrong type)", "wrong-type", "json", { query: "rice", page: "abc" }, "accept", true),
  C("/api/research", "query 50k chars", "long", "json", { query: LONG_WORDS }, "accept", true),
  C("/api/research", "query Tagalog/unicode", "unicode", "json", { query: "pagsasaka ng palay Parañaque “klima” ñ 🌾" }, "accept", true),

  // suggestions {query}
  ...common("/api/suggestions"),
  C("/api/suggestions", "query: number", "wrong-type", "json", { query: 123 }, "reject"),
  C("/api/suggestions", "query 50k chars", "long", "json", { query: LONG_WORDS }, "accept", true),
  C("/api/suggestions", "Tagalog/unicode", "unicode", "json", { query: TL }, "accept", true),

  // synthesis {articles[] (>=2), thesisStatement, mode}
  ...common("/api/synthesis"),
  C("/api/synthesis", "{} (no articles)", "missing", "json", {}, "reject"),
  C("/api/synthesis", "articles: string", "wrong-type", "json", { articles: "ab" }, "reject"),
  C("/api/synthesis", "abstracts 2x25k chars", "long", "json", { articles: [{ title: "T1", authors: "A", year: "2020", abstract: LONG_WORDS.slice(0, 25000) }, { title: "T2", authors: "B", year: "2021", abstract: LONG_WORDS.slice(0, 25000) }] }, "accept", true),
  C("/api/synthesis", "Tagalog/unicode contradiction mode", "unicode", "json", { mode: "contradiction", thesisStatement: TL, articles: [{ title: TL, authors: "Dela Cruz", year: "2021", abstract: TL }, { title: "Palay", authors: "Santos", year: "2019", abstract: "Rice yields fell." }] }, "accept", true),

  // writer {message, history[], context{vaultSources[], documentContent, ...}, action}
  ...common("/api/writer"),
  C("/api/writer", "{} (no message)", "missing", "json", {}, "reject"),
  C("/api/writer", "history: string", "wrong-type", "json", { message: "hi", history: "abc" }, "reject"),
  C("/api/writer", "context.vaultSources: string", "wrong-type", "json", { message: "hi", context: { vaultSources: "x" } }, "reject"),
  C("/api/writer", "message 50k chars", "long", "json", { message: LONG_WORDS }, "accept", true),
  C("/api/writer", "Tagalog/unicode", "unicode", "json", { message: TL, context: { documentContent: TL } }, "accept", true),

  // writer/autocomplete {prompt, sources[]}
  ...common("/api/writer/autocomplete"),
  C("/api/writer/autocomplete", "{} (no prompt)", "missing", "json", {}, "reject"),
  C("/api/writer/autocomplete", "sources: string", "wrong-type", "json", { prompt: "Rice is", sources: "abc" }, "reject"),
  C("/api/writer/autocomplete", "sources: [null]", "wrong-type", "json", { prompt: "Rice is", sources: [null] }, "reject"),
  C("/api/writer/autocomplete", "prompt 50k chars", "long", "json", { prompt: LONG_WORDS }, "accept", true),
  C("/api/writer/autocomplete", "Tagalog/unicode", "unicode", "json", { prompt: TL }, "accept", true),
];

const RATE_RE = /rate.?limit|\b429\b|too many requests|tokens per minute|request too large|service is busy|AI analysis unavailable/i;
const LEAK_RE = /\bat [\w.<>]+ \(|Cannot read prop|is not a function|is not iterable|TypeError|SyntaxError|URIError|Unexpected token|GROQ_API_KEY|gsk_[A-Za-z0-9]|node_modules|[A-Z]:\\\\|\/app\/api\/|Groq API error|Last error:|properties of (undefined|null)/i;

function classify(c, r) {
  if (r.timedOut || r.ms > HANG_MS) return "hang";
  if (r.networkError) return "network-error";
  const body = r.body || "";
  const rate = RATE_RE.test(body);
  const s = r.status;
  if (s >= 500) {
    if (rate) return "5xx-rate-limit";
    return body.trim() === "" ? "5xx-unhandled-empty" : "5xx-handled-message";
  }
  if (s >= 400) {
    let msg = null;
    try { msg = JSON.parse(body).error; } catch {}
    return typeof msg === "string" && msg.trim() ? "4xx-clear" : "4xx-no-message";
  }
  if (s >= 200 && s < 300) return c.expect === "reject" ? "2xx-accepted-bad-input" : "2xx-ok";
  return "other";
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastLlm = 0;
const results = [];

for (const [i, c] of cases.entries()) {
  if (c.llm) {
    const wait = lastLlm + LLM_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
  } else await sleep(300);

  const init = { method: "POST", signal: AbortSignal.timeout(ABORT_MS), headers: {} };
  if (c.kind === "json") { init.headers["content-type"] = J; init.body = JSON.stringify(c.body); }
  else if (c.kind === "raw") { init.headers["content-type"] = J; init.body = c.body; }
  else if (c.kind === "none") { init.headers["content-type"] = J; }
  else if (c.kind === "form") { init.body = c.body(); }

  const t0 = Date.now();
  const r = { status: null, ms: null, body: "", headers: {} };
  try {
    const res = await fetch(BASE + c.route, init);
    r.status = res.status;
    const ct = res.headers.get("content-type") || "";
    r.headers = { "content-type": ct, "content-disposition": res.headers.get("content-disposition") };
    if (ct.includes("officedocument")) { const b = await res.arrayBuffer(); r.body = `<docx ${b.byteLength} bytes>`; }
    else r.body = await res.text();
  } catch (e) {
    if (e.name === "TimeoutError" || e.name === "AbortError") r.timedOut = true;
    else { r.networkError = true; r.body = String(e?.cause?.code || e.message); }
  }
  r.ms = Date.now() - t0;
  if (c.llm) lastLlm = Date.now();

  const cls = classify(c, r);
  const leak = LEAK_RE.test(r.body);
  const rec = { i, route: c.route, name: c.name, category: c.category, expect: c.expect, llm: c.llm, status: r.status, ms: r.ms, cls, leak, rateLimited: RATE_RE.test(r.body), headers: r.headers, body: r.body.slice(0, 600) };
  results.push(rec);
  console.log(`${String(i).padStart(3)} ${c.route.padEnd(28)} ${c.name.padEnd(46)} ${String(r.status).padEnd(4)} ${String(r.ms).padStart(6)}ms ${cls}${leak ? " LEAK" : ""}${rec.rateLimited ? " RATE" : ""}`);
  writeFileSync(OUT, JSON.stringify({ base: BASE, ranAt: new Date().toISOString(), results }, null, 2));
}
console.log(`done: ${results.length} cases -> ${OUT}`);
