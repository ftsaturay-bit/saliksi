/**
 * Formats a saved article as a reference-list entry in APA 7, MLA 9 or Chicago 17
 * (bibliography style), from the details stored in the Library. No AI call: the same
 * details always give the same citation, so students can trust and check it.
 *
 * Each result comes as plain text and as HTML (journal names in italics), so copying
 * into Word or Google Docs keeps the formatting.
 */

export type CiteStyle = "APA" | "MLA" | "Chicago";

export type CiteSource = {
  title: string;
  authors: { firstName: string; middleName?: string; lastName: string }[];
  year?: string;
  month?: string;
  day?: string;
  /** Journal name for articles; site or publisher name for web pages. */
  journal?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  url?: string;
  /** "webpage" formats the title as a standalone work; anything else is cited as a journal article. */
  kind?: "article" | "webpage";
};

type Part = { text: string; italic?: boolean };

const MONTHS_SHORT: Record<string, string> = {
  January: "Jan.", February: "Feb.", March: "Mar.", April: "Apr.", May: "May", June: "June",
  July: "July", August: "Aug.", September: "Sept.", October: "Oct.", November: "Nov.", December: "Dec.",
};

function realAuthors(source: CiteSource) {
  return (Array.isArray(source.authors) ? source.authors : []).filter((a) => typeof a?.lastName === "string" && a.lastName.trim() && a.lastName.trim().toLowerCase() !== "unknown");
}

function initials(a: { firstName: string; middleName?: string }) {
  return [a.firstName, a.middleName]
    .filter(Boolean)
    .flatMap((n) => n!.trim().split(/\s+/))
    .map((n) => n.split("-").filter(Boolean).map((p) => `${p.charAt(0).toUpperCase()}.`).join("-"))
    .join(" ");
}

function fullName(a: { firstName: string; middleName?: string; lastName: string }, lastFirst: boolean) {
  const given = [a.firstName.trim(), a.middleName?.trim() ? (a.middleName.trim().length <= 2 ? `${a.middleName.trim().replace(/\.$/, "")}.` : a.middleName.trim()) : ""]
    .filter(Boolean)
    .join(" ");
  if (!given) return a.lastName.trim();
  return lastFirst ? `${a.lastName.trim()}, ${given}` : `${given} ${a.lastName.trim()}`;
}

function endWith(text: string, mark: string) {
  const t = text.trim();
  return /[.?!]$/.test(t) ? t : `${t}${mark}`;
}

function cleanDoi(doi?: string) {
  const m = doi?.match(/10\.\d{4,9}\/\S+/);
  return m ? m[0].replace(/[.,;)\]]+$/, "") : "";
}

/** The link to print: a DOI as https://doi.org/…, a web link as is, nothing for files saved in the browser. */
function link(source: CiteSource) {
  const doi = cleanDoi(source.doi);
  if (doi) return { href: `https://doi.org/${doi}`, isDoi: true };
  const url = source.url;
  if (!url || url === "#" || url.startsWith("idb://")) return { href: "", isDoi: false };
  const inUrl = url.match(/10\.\d{4,9}\/\S+/);
  if (inUrl && /doi/i.test(url)) return { href: `https://doi.org/${inUrl[0]}`, isDoi: true };
  return { href: url, isDoi: false };
}

const isWebpage = (s: CiteSource) => s.kind === "webpage";
/** Page ranges take an en dash in APA and Chicago. */
const enDash = (p: string) => (/^article\b/i.test(p.trim()) ? p.trim() : p.trim().replace(/\s*[-‐‑–—]\s*/g, "–"));

function journalName(source: CiteSource) {
  const j = source.journal?.trim();
  return j && j.toLowerCase() !== "uploaded pdf" ? j : "";
}

function apa(source: CiteSource): Part[] {
  const authors = realAuthors(source);
  const names = authors.map((a) => [a.lastName.trim(), initials(a)].filter(Boolean).join(", "));
  let authorText = "";
  if (names.length === 1) authorText = names[0];
  else if (names.length === 2) authorText = `${names[0]}, & ${names[1]}`;
  else if (names.length > 2 && names.length <= 20) authorText = `${names.slice(0, -1).join(", ")}, & ${names[names.length - 1]}`;
  else if (names.length > 20) authorText = `${names.slice(0, 19).join(", ")}, . . . ${names[names.length - 1]}`;

  const web = isWebpage(source);
  // Journal articles take the year only; month and day belong to web pages and other dated works.
  const date = source.year
    ? `(${source.year}${web && source.month ? `, ${source.month}${source.day ? ` ${source.day}` : ""}` : ""})`
    : "(n.d.)";
  const parts: Part[] = [];
  const journal = journalName(source);

  if (web) {
    // Standalone web page: title in italics, then the site name unless it repeats the author.
    if (authorText) {
      parts.push({ text: `${endWith(authorText, ".")} ${date}. ` });
      parts.push({ text: endWith(source.title, "."), italic: true });
    } else {
      parts.push({ text: endWith(source.title, "."), italic: true });
      parts.push({ text: ` ${date}.` });
    }
    if (journal && journal !== authorText) parts.push({ text: ` ${endWith(journal, ".")}` });
  } else {
    if (authorText) parts.push({ text: `${endWith(authorText, ".")} ${date}. ${endWith(source.title, ".")}` });
    else parts.push({ text: `${endWith(source.title, ".")} ${date}.` });
    if (journal) {
      parts.push({ text: " " });
      parts.push({ text: journal, italic: true });
      if (source.volume) {
        parts.push({ text: ", " });
        parts.push({ text: source.volume.trim(), italic: true });
        if (source.issue) parts.push({ text: `(${source.issue.trim()})` });
      }
      if (source.pages) parts.push({ text: `, ${enDash(source.pages)}` });
      parts.push({ text: "." });
    }
  }
  const l = link(source);
  if (l.href) parts.push({ text: ` ${l.href}` });
  return parts;
}

function mla(source: CiteSource): Part[] {
  const authors = realAuthors(source);
  let authorText = "";
  if (authors.length === 1) authorText = fullName(authors[0], true);
  else if (authors.length === 2) authorText = `${fullName(authors[0], true)}, and ${fullName(authors[1], false)}`;
  else if (authors.length > 2) authorText = `${fullName(authors[0], true)}, et al`;

  const parts: Part[] = [];
  if (authorText) parts.push({ text: `${endWith(authorText, ".")} ` });
  const journal = journalName(source);
  const web = isWebpage(source);
  if (web && !journal) parts.push({ text: endWith(source.title, "."), italic: true });
  else parts.push({ text: `“${endWith(source.title, ".")}”` });

  const date = [source.day && source.month ? source.day : "", source.month ? MONTHS_SHORT[source.month] ?? source.month : "", source.year].filter(Boolean).join(" ");
  const l = link(source);
  // MLA 9 keeps https://doi.org/ for DOIs and drops the scheme from plain web addresses.
  const where = l.isDoi ? l.href : l.href.replace(/^https?:\/\//, "");
  const tail = [
    !web && source.volume ? `vol. ${source.volume.trim()}` : "",
    !web && source.issue ? `no. ${source.issue.trim()}` : "",
    date,
    !web && source.pages
      ? /^article\b/i.test(source.pages.trim())
        ? source.pages.trim()
        : `${/[-–—]/.test(source.pages) ? "pp." : "p."} ${source.pages.trim().replace(/\s*[–—]\s*/g, "-")}`
      : "",
    where,
  ].filter(Boolean);
  if (journal) {
    parts.push({ text: " " });
    parts.push({ text: journal, italic: true });
    parts.push({ text: tail.length ? `, ${tail.join(", ")}.` : "." });
  } else if (tail.length) {
    parts.push({ text: ` ${tail.join(", ")}.` });
  }
  return parts;
}

function chicago(source: CiteSource): Part[] {
  const authors = realAuthors(source);
  let authorText = "";
  if (authors.length === 1) authorText = fullName(authors[0], true);
  else if (authors.length === 2) authorText = `${fullName(authors[0], true)}, and ${fullName(authors[1], false)}`;
  else if (authors.length > 2 && authors.length <= 10)
    authorText = `${fullName(authors[0], true)}, ${authors.slice(1, -1).map((a) => fullName(a, false)).join(", ")}, and ${fullName(authors[authors.length - 1], false)}`;
  else if (authors.length > 10)
    authorText = `${fullName(authors[0], true)}, ${authors.slice(1, 7).map((a) => fullName(a, false)).join(", ")}, et al`;

  const parts: Part[] = [];
  if (authorText) parts.push({ text: `${endWith(authorText, ".")} ` });
  parts.push({ text: `“${endWith(source.title, ".")}”` });
  const journal = journalName(source);
  const year = source.year || "n.d.";
  if (journal && !isWebpage(source)) {
    // Journal 12, no. 3 (2020): 45–67.
    parts.push({ text: " " });
    parts.push({ text: journal, italic: true });
    const volIssue = [source.volume?.trim(), source.issue ? `no. ${source.issue.trim()}` : ""].filter(Boolean).join(", ");
    parts.push({ text: `${volIssue ? ` ${volIssue}` : ""} (${year})${source.pages ? `: ${enDash(source.pages)}` : ""}.` });
  } else {
    if (journal) parts.push({ text: ` ${endWith(journal, ".")}` });
    const date = [source.month, source.day ? `${source.day},` : "", source.year].filter(Boolean).join(" ") || "n.d.";
    parts.push({ text: ` ${endWith(date, ".")}` });
  }
  const l = link(source);
  if (l.href) parts.push({ text: ` ${l.href}.` });
  return parts;
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function formatReference(source: CiteSource, style: CiteStyle) {
  const parts = style === "APA" ? apa(source) : style === "MLA" ? mla(source) : chicago(source);
  return {
    parts,
    text: parts.map((p) => p.text).join(""),
    html: parts.map((p) => (p.italic ? `<i>${escapeHtml(p.text)}</i>` : escapeHtml(p.text))).join(""),
  };
}

/** What's missing for a complete citation, in plain words. Empty when nothing is. */
export function missingDetails(source: CiteSource) {
  const missing: string[] = [];
  if (realAuthors(source).length === 0) missing.push("authors");
  if (!source.year) missing.push("year");
  if (!journalName(source)) missing.push("journal");
  return missing;
}

/** Sort key for a reference list: first author's surname, or the title without a leading article. */
function sortKey(source: CiteSource) {
  const first = realAuthors(source)[0];
  const base = first ? `${first.lastName} ${first.firstName}` : source.title.replace(/^(the|a|an)\s+/i, "");
  return `${base} ${source.year ?? ""}`.toLowerCase();
}

/** Sorts entries alphabetically the way APA, MLA and Chicago reference lists are ordered. */
export function sortReferences<T extends { source: CiteSource }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => sortKey(a.source).localeCompare(sortKey(b.source)));
}

/**
 * Sentence case for APA article titles. Keeps words that already have a capital
 * after the first letter (acronyms, names like McDonald) and capitalises the word
 * after a colon. Proper nouns can't be detected, so students should check the result.
 */
export function toSentenceCase(title: string) {
  let afterColon = true;
  return title
    .split(/(\s+)/)
    .map((word) => {
      if (/^\s+$/.test(word)) return word;
      const startsSentence = afterColon;
      afterColon = /[:?!]$/.test(word);
      if (/[A-Z].*[A-Z]|\d/.test(word.slice(1)) || /^[A-Z]{2,}/.test(word)) return word;
      const lower = word.toLowerCase();
      return startsSentence ? lower.replace(/\p{L}/u, (c) => c.toUpperCase()) : lower;
    })
    .join("");
}

/** Copies a reference, keeping italics where the paste target supports HTML. */
export async function copyReference(ref: { text: string; html: string }) {
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([ref.text], { type: "text/plain" }),
          "text/html": new Blob([ref.html], { type: "text/html" }),
        }),
      ]);
      return true;
    }
    await navigator.clipboard.writeText(ref.text);
    return true;
  } catch {
    return false;
  }
}
