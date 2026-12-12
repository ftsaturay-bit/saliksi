import { NextRequest, NextResponse } from "next/server";
import { askGroqJSON } from "@/lib/groq";
import { USER_AGENT } from "@/lib/userAgent";
import { isSafeUrl } from "@/lib/sourceLookup";
import { formatReference, type CiteSource } from "@/lib/citeFormat";

/**
 * Looks up a source's details and formats them as APA 7, MLA 9 and Chicago 17 citations.
 *
 * The details come from a database or the page itself whenever possible (CrossRef,
 * Semantic Scholar, the page's citation meta tags). The AI is used only to read details out
 * of loose text or an uploaded file, and that is reported back as origin "ai" so the page can
 * ask the student to check them. Formatting itself never uses the AI: lib/citeFormat applies
 * the style rules, so the same details always give the same citation.
 */

type Origin = "crossref" | "semanticscholar" | "page" | "ai" | "none";
type Author = CiteSource["authors"][number];

const PARTICLES = new Set(["de", "del", "dela", "della", "delos", "di", "da", "van", "von", "der", "den", "la", "le", "los", "san", "sta", "sta."]);

/** Splits a display name into given and family names, keeping particles like "dela" with the surname. */
function parseName(raw: string): Author | null {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) return null;
  if (name.includes(",")) {
    const [last, ...rest] = name.split(",");
    return { firstName: rest.join(",").trim(), lastName: last.trim() };
  }
  const tokens = name.split(" ");
  if (tokens.length === 1) return { firstName: "", lastName: tokens[0] };
  let i = tokens.length - 1;
  while (i > 1 && PARTICLES.has(tokens[i - 1].toLowerCase())) i--;
  return { firstName: tokens.slice(0, i).join(" "), lastName: tokens.slice(i).join(" ") };
}

function cleanDoi(s: string): string | null {
  const m = s.match(/10\.\d{4,}\/\S+/);
  return m ? m[0].replace(/[.,;)\]]+$/, "") : null;
}

function decodeEntities(s: string) {
  return s
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// ── CrossRef: best for DOIs ─────────────────────────────────────────────────
async function fetchCrossRef(doi: string): Promise<CiteSource | null> {
  try {
    const clean = doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    const res = await fetch("https://api.crossref.org/works/" + encodeURIComponent(clean), {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const { message: w } = await res.json();
    if (!w?.title?.[0]) return null;
    const parts: number[] | undefined =
      w["published-print"]?.["date-parts"]?.[0] || w.published?.["date-parts"]?.[0] || w.issued?.["date-parts"]?.[0];
    const isArticle = !!w["container-title"]?.[0];
    return {
      title: decodeEntities(String(w.title[0]).replace(/<[^>]+>/g, "")),
      authors: (w.author || [])
        .slice(0, 100)
        .map((a: { given?: string; family?: string; name?: string }) =>
          a.family ? { firstName: a.given || "", lastName: a.family } : parseName(a.name || ""))
        .filter(Boolean),
      year: parts?.[0] ? String(parts[0]) : undefined,
      month: !isArticle && parts?.[1] ? MONTHS[parts[1] - 1] : undefined,
      day: !isArticle && parts?.[2] ? String(parts[2]) : undefined,
      journal: w["container-title"]?.[0] || w.publisher || undefined,
      volume: w.volume || undefined,
      issue: w.issue || undefined,
      // Online-first journals number articles instead of giving pages ("Article e0123").
      pages: w.page || (w["article-number"] ? `Article ${w["article-number"]}` : undefined),
      doi: clean,
      url: "https://doi.org/" + clean,
      kind: "article",
    };
  } catch { return null; }
}

// ── Semantic Scholar: works by DOI, or a title search ───────────────────────
async function fetchSemanticScholar(query: string): Promise<CiteSource | null> {
  const fields = "title,authors,year,journal,venue,externalIds";
  const toSource = (d: {
    title?: string; year?: number; venue?: string;
    authors?: { name: string }[];
    journal?: { name?: string; volume?: string; pages?: string };
    externalIds?: { DOI?: string };
  }): CiteSource | null => {
    if (!d?.title) return null;
    const doi = d.externalIds?.DOI;
    return {
      title: d.title,
      authors: (d.authors || []).slice(0, 100).map((a) => parseName(a.name)).filter(Boolean) as Author[],
      year: d.year ? String(d.year) : undefined,
      journal: d.journal?.name || d.venue || undefined,
      volume: d.journal?.volume?.trim() || undefined,
      pages: d.journal?.pages?.trim() || undefined,
      doi,
      url: doi ? "https://doi.org/" + doi : undefined,
      kind: "article",
    };
  };
  try {
    const doi = cleanDoi(query);
    if (doi) {
      const r = await fetch(`https://api.semanticscholar.org/graph/v1/paper/DOI:${encodeURIComponent(doi)}?fields=${fields}`, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(10000),
      });
      return r.ok ? toSource(await r.json()) : null;
    }
    const r2 = await fetch(`https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=1&fields=${fields}`, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(10000),
    });
    if (!r2.ok) return null;
    const d2 = await r2.json();
    return d2.data?.[0] ? toSource(d2.data[0]) : null;
  } catch { return null; }
}

// ── The page's own citation meta tags (best effort, static pages) ───────────
async function fetchHtmlMeta(url: string): Promise<CiteSource | null> {
  try {
    // Only public addresses, checked again on every redirect, so a pasted link can't reach this server's own network.
    let current = url;
    let res: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      const safe = await isSafeUrl(current);
      if (!safe) return null;
      const r = await fetch(safe, {
        headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
      });
      const location = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && location) {
        current = new URL(location, safe).toString();
        continue;
      }
      res = r;
      break;
    }
    if (!res || !res.ok) return null;
    const html = (await res.text()).slice(0, 400_000);

    const esc = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    function all(name: string): string[] {
      const out: string[] = [];
      const pats = [
        new RegExp(`<meta[^>]+(?:property|name)=["']${esc(name)}["'][^>]*content=["']([^"']*)["']`, "gi"),
        new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${esc(name)}["']`, "gi"),
      ];
      for (const re of pats) {
        let m;
        while ((m = re.exec(html)) !== null) if (m[1].trim()) out.push(decodeEntities(m[1].trim()));
      }
      return out;
    }
    const one = (...names: string[]) => { for (const n of names) { const v = all(n)[0]; if (v) return v; } return undefined; };

    const scholarly = !!one("citation_title", "citation_journal_title", "citation_doi");
    const title = one("citation_title", "DC.title", "og:title") || decodeEntities(html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() || "");
    const authorNames = all("citation_author").length ? all("citation_author") : all("DC.creator").length ? all("DC.creator") : all("author");
    const rawDate = one("citation_publication_date", "citation_date", "DC.date", "article:published_time") || "";
    const dm = rawDate.match(/(\d{4})(?:[-/](\d{1,2})(?:[-/](\d{1,2}))?)?/);
    const doi = one("citation_doi");

    if (!title) return null;
    return {
      title,
      authors: authorNames.map(parseName).filter(Boolean) as Author[],
      year: dm?.[1],
      month: !scholarly && dm?.[2] ? MONTHS[Number(dm[2]) - 1] : undefined,
      day: !scholarly && dm?.[3] ? String(Number(dm[3])) : undefined,
      journal: one("citation_journal_title", "og:site_name", "DC.publisher"),
      volume: one("citation_volume"),
      issue: one("citation_issue"),
      pages: [one("citation_firstpage"), one("citation_lastpage")].filter(Boolean).join("–") || undefined,
      doi: doi ? cleanDoi(doi) ?? undefined : undefined,
      url,
      kind: scholarly ? "article" : "webpage",
    };
  } catch { return null; }
}

// ── AI: read details out of loose text or an uploaded file ──────────────────
async function extractWithAI(text: string, fileName?: string): Promise<CiteSource | null> {
  const prompt =
    "Read the citation details of ONE academic source from the text below. " +
    "Copy values exactly as they appear. Use null for anything not stated in the text. Never guess.\n\n" +
    (fileName ? `FILE NAME: ${fileName}\n` : "") +
    "TEXT:\n" + text.slice(0, 6000) + "\n\n" +
    'Return ONLY JSON: {"title": string|null, "authors": [{"firstName": string, "lastName": string}], ' +
    '"year": string|null, "journal": string|null, "volume": string|null, "issue": string|null, "pages": string|null, "doi": string|null}';
  const r = await askGroqJSON<{
    title: string | null; authors?: Author[] | null; year?: string | null; journal?: string | null;
    volume?: string | null; issue?: string | null; pages?: string | null; doi?: string | null;
  }>(prompt, 1500);
  if (!r?.title) return null;
  return {
    title: r.title,
    authors: (r.authors || []).filter((a) => a?.lastName),
    year: r.year || undefined,
    journal: r.journal || undefined,
    volume: r.volume || undefined,
    issue: r.issue || undefined,
    pages: r.pages || undefined,
    doi: r.doi ? cleanDoi(r.doi) ?? undefined : undefined,
    kind: "article",
  };
}

function formatAll(source: CiteSource) {
  return {
    apa: formatReference(source, "APA").text,
    mla: formatReference(source, "MLA").text,
    chicago: formatReference(source, "Chicago").text,
  };
}

// ── Main POST handler ────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  let body: { url?: string; doi?: string; text?: string; fileName?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "The request couldn't be read." }, { status: 400 });
  }
  const url = body.url?.trim();
  const text = body.text?.trim();
  const fileName = body.fileName?.trim();
  const doi = cleanDoi(body.doi || "") || (!fileName ? cleanDoi(url || "") || cleanDoi(text || "") : null);

  if (!url && !doi && !text) {
    return NextResponse.json({ error: "Enter a link or DOI, choose a file, or pick an article from your Library." }, { status: 400 });
  }

  let source: CiteSource | null = null;
  let origin: Origin = "none";
  let note = "";

  try {
    // 1. A DOI anywhere in the input (or on the first pages of a file) → CrossRef, then Semantic Scholar.
    const lookupDoi = doi || (fileName && text ? cleanDoi(text) : null);
    if (lookupDoi) {
      source = await fetchCrossRef(lookupDoi);
      if (source) origin = "crossref";
      else {
        source = await fetchSemanticScholar(lookupDoi);
        if (source) origin = "semanticscholar";
      }
    }

    // 2. A web link → the page's own citation tags.
    if (!source && url && /^https?:\/\//i.test(url)) {
      source = await fetchHtmlMeta(url);
      if (source) origin = "page";
    }

    // 3. Loose text or a file's text → the AI reads the details out (the student is told to check them).
    if (!source && text && text.length > 30) {
      source = await extractWithAI(text, fileName);
      if (source) origin = "ai";
    }

    if (!source) {
      note = lookupDoi
        ? "No database had details for this DOI. Check that it's typed correctly, or fill in the details yourself."
        : url
          ? "This page doesn't publish citation details. Fill them in from the page itself."
          : "Couldn't find citation details in this text. Fill them in yourself.";
      source = {
        title: fileName ? fileName.replace(/\.(pdf|txt)$/i, "") : "",
        authors: [],
        doi: lookupDoi ?? undefined,
        url: lookupDoi ? `https://doi.org/${lookupDoi}` : url,
        kind: url && !lookupDoi ? "webpage" : "article",
      };
    }

    return NextResponse.json({ source, origin, note, ...formatAll(source) });
  } catch (error: unknown) {
    console.error("Citation API Error:", error);
    const raw = error instanceof Error ? error.message : String(error);
    const message = /rate|429|limit/i.test(raw)
      ? "The AI service is busy right now. Wait a minute and try again, or fill in the details yourself."
      : "Couldn't look up this source right now. Try again, or fill in the details yourself.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
