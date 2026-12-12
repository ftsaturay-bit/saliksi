// Server-side lookups that let the credibility check rest on facts instead of the AI's memory.
// Crossref and OpenAlex are free and need no key. Nothing personal is sent: only the DOI or link.

import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

export interface LookupAuthor { firstName: string; lastName: string }

export interface SourceFact {
  label: string;
  value: string;
  /** Where the fact came from. */
  source: "Crossref" | "OpenAlex" | "Web page";
}

export interface LookedUpSource {
  doi: string | null;
  title: string | null;
  authors: LookupAuthor[];
  journal: string | null;
  publisher: string | null;
  issn: string | null;
  year: string | null;
  type: string | null;
  abstract: string | null;
  citationCount: number | null;
  inDoaj: boolean | null;
  retracted: boolean | null;
  openAccess: boolean | null;
  facts: SourceFact[];
  /** Services that answered, e.g. ["Crossref", "OpenAlex"]. */
  checked: string[];
}

const UA = "saLiksi/1.0 (academic source checker)";
const TIMEOUT = 7000;

const DOI_RE = /\b(10\.\d{4,9}\/[^\s"'<>]+)/i;

/** Pulls a DOI out of a bare DOI, a doi.org link, or any text that contains one. */
export function findDoi(input: string): string | null {
  const m = decodeURIComponent(input).match(DOI_RE);
  return m ? m[1].replace(/[.,;)\]]+$/, "") : null;
}

async function getJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

const stripTags = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function empty(doi: string | null): LookedUpSource {
  return {
    doi, title: null, authors: [], journal: null, publisher: null, issn: null, year: null, type: null,
    abstract: null, citationCount: null, inDoaj: null, retracted: null, openAccess: null, facts: [], checked: [],
  };
}

/** Looks a DOI up in Crossref and OpenAlex at the same time. */
export async function lookupDoi(doi: string): Promise<LookedUpSource> {
  const out = empty(doi);
  const [cr, oa] = await Promise.all([
    getJson(`https://api.crossref.org/works/${encodeURIComponent(doi)}`),
    getJson(`https://api.openalex.org/works/doi:${encodeURIComponent(doi)}`),
  ]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = (cr as any)?.message;
  if (w) {
    out.checked.push("Crossref");
    out.title = w.title?.[0] ?? null;
    out.authors = (w.author ?? [])
      .filter((a: { family?: string; name?: string }) => a.family || a.name)
      .map((a: { given?: string; family?: string; name?: string }) => ({ firstName: a.given ?? "", lastName: a.family ?? a.name ?? "" }));
    out.journal = w["container-title"]?.[0] ?? null;
    out.publisher = w.publisher ?? null;
    out.issn = w.ISSN?.[0] ?? null;
    const parts = w.issued?.["date-parts"]?.[0] ?? w.published?.["date-parts"]?.[0];
    out.year = parts?.[0] ? String(parts[0]) : null;
    out.type = w.type ?? null;
    out.abstract = w.abstract ? stripTags(w.abstract).slice(0, 2000) : null;
    out.citationCount = typeof w["is-referenced-by-count"] === "number" ? w["is-referenced-by-count"] : null;
    out.facts.push({ label: "DOI is registered", value: `Yes (${doi})`, source: "Crossref" });
    if (out.journal) out.facts.push({ label: "Published in", value: out.journal, source: "Crossref" });
    if (out.publisher) out.facts.push({ label: "Publisher", value: out.publisher, source: "Crossref" });
    if (out.issn) out.facts.push({ label: "ISSN", value: w.ISSN.join(", "), source: "Crossref" });
    if (out.type) out.facts.push({ label: "Type", value: out.type.replace(/-/g, " "), source: "Crossref" });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const o = oa as any;
  if (o?.id) {
    out.checked.push("OpenAlex");
    const src = o.primary_location?.source;
    out.title ??= o.title ?? null;
    out.year ??= o.publication_year ? String(o.publication_year) : null;
    out.journal ??= src?.display_name ?? null;
    out.publisher ??= src?.host_organization_name ?? null;
    out.retracted = typeof o.is_retracted === "boolean" ? o.is_retracted : null;
    out.openAccess = typeof o.open_access?.is_oa === "boolean" ? o.open_access.is_oa : null;
    out.inDoaj = typeof src?.is_in_doaj === "boolean" ? src.is_in_doaj : null;
    if (typeof o.cited_by_count === "number") out.citationCount = Math.max(out.citationCount ?? 0, o.cited_by_count);
    if (!out.authors.length && Array.isArray(o.authorships)) {
      out.authors = o.authorships.map((a: { author?: { display_name?: string } }) => {
        const parts = (a.author?.display_name ?? "").trim().split(/\s+/);
        return { firstName: parts.slice(0, -1).join(" "), lastName: parts.at(-1) ?? "" };
      }).filter((a: LookupAuthor) => a.lastName);
    }
    if (out.retracted !== null) out.facts.push({ label: "Retracted", value: out.retracted ? "Yes — this paper was retracted" : "No", source: "OpenAlex" });
    if (out.inDoaj !== null) out.facts.push({ label: "Journal listed in DOAJ", value: out.inDoaj ? "Yes" : "No", source: "OpenAlex" });
    if (out.citationCount !== null) out.facts.push({ label: "Cited by", value: `${out.citationCount.toLocaleString()} works`, source: "OpenAlex" });
  }
  return out;
}

// ── Plain links ──────────────────────────────────────────────────────────────

function isPrivateAddress(ip: string) {
  if (ip === "::1" || ip.startsWith("fe80") || ip.startsWith("fc") || ip.startsWith("fd")) return true;
  const v4 = ip.replace(/^::ffff:/, "");
  const [a, b] = v4.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

/** Only public http(s) addresses may be fetched, so a pasted link can't reach this server's own network. */
export async function isSafeUrl(raw: string): Promise<URL | null> {
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return null;
  try {
    const addrs = isIP(host) ? [{ address: host }] : await dnsLookup(host, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) return null;
  } catch {
    return null;
  }
  return url;
}

const meta = (html: string, name: string) => {
  const re = new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*content=["']([^"']+)["']`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:name|property)=["']${name}["']`, "i");
  return (html.match(re)?.[1] ?? html.match(re2)?.[1] ?? null)?.trim() || null;
};

/** Reads a public web page's scholarly metadata (Highwire/Dublin Core tags) and any DOI on it. */
export async function lookupUrl(raw: string): Promise<LookedUpSource> {
  const direct = findDoi(raw);
  if (direct) return lookupDoi(direct);

  const out = empty(null);
  let current = raw;
  let html = "";
  for (let hop = 0; hop < 4; hop++) {
    const url = await isSafeUrl(current);
    if (!url) return out;
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT) });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        current = new URL(res.headers.get("location")!, url).toString();
        continue;
      }
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return out;
      html = (await res.text()).slice(0, 400_000);
      break;
    } catch {
      return out;
    }
  }
  if (!html) return out;

  const doi = meta(html, "citation_doi") ?? meta(html, "dc.identifier") ?? meta(html, "DC.identifier") ?? findDoi(html.slice(0, 60_000));
  const pageDoi = doi ? findDoi(doi) : null;
  if (pageDoi) {
    const found = await lookupDoi(pageDoi);
    if (found.checked.length) {
      found.facts.unshift({ label: "DOI found on the page", value: pageDoi, source: "Web page" });
      return found;
    }
  }

  out.checked.push("Web page");
  out.title = meta(html, "citation_title") ?? meta(html, "og:title") ?? stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "") ?? null;
  out.journal = meta(html, "citation_journal_title");
  out.publisher = meta(html, "citation_publisher") ?? meta(html, "DC.publisher") ?? meta(html, "og:site_name");
  out.issn = meta(html, "citation_issn");
  const date = meta(html, "citation_publication_date") ?? meta(html, "citation_date");
  out.year = date?.match(/\d{4}/)?.[0] ?? null;
  const author = meta(html, "citation_author");
  if (author) {
    const parts = author.includes(",") ? author.split(",").map((s) => s.trim()).reverse() : author.split(/\s+/);
    out.authors = [{ firstName: parts.slice(0, -1).join(" "), lastName: parts.at(-1) ?? "" }];
  }
  out.facts.push({ label: "Page opened", value: new URL(current).hostname, source: "Web page" });
  if (out.journal) out.facts.push({ label: "Journal named on the page", value: out.journal, source: "Web page" });
  if (out.issn) out.facts.push({ label: "ISSN on the page", value: out.issn, source: "Web page" });
  if (!out.journal && !doi) out.facts.push({ label: "Scholarly details on the page", value: "None found (no DOI or journal tags)", source: "Web page" });
  return out;
}
