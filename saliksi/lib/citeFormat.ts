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
  journal?: string;
  url?: string;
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
    .map((n) => `${n.charAt(0).toUpperCase()}.`)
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

/** The link to print: a DOI as https://doi.org/…, a web link as is, nothing for files saved in the browser. */
function link(url?: string) {
  if (!url || url === "#" || url.startsWith("idb://")) return "";
  const doi = url.match(/10\.\d{4,9}\/\S+/);
  if (doi && /doi/i.test(url)) return `https://doi.org/${doi[0]}`;
  return url;
}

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

  const date = source.year
    ? `(${source.year}${source.month ? `, ${source.month}${source.day ? ` ${source.day}` : ""}` : ""})`
    : "(n.d.)";
  const parts: Part[] = [];
  if (authorText) {
    parts.push({ text: `${endWith(authorText, ".")} ${date}. ${endWith(source.title, ".")}` });
  } else {
    parts.push({ text: `${endWith(source.title, ".")} ${date}.` });
  }
  const journal = journalName(source);
  if (journal) {
    parts.push({ text: " " });
    parts.push({ text: journal, italic: true });
    parts.push({ text: "." });
  }
  const l = link(source.url);
  if (l) parts.push({ text: ` ${l}` });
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
  parts.push({ text: `“${endWith(source.title, ".")}”` });
  const journal = journalName(source);
  const date = [source.day && source.month ? source.day : "", source.month ? MONTHS_SHORT[source.month] ?? source.month : "", source.year].filter(Boolean).join(" ");
  const l = link(source.url).replace(/^https?:\/\//, "");
  const tail = [date, l].filter(Boolean);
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
  if (journal) {
    parts.push({ text: " " });
    parts.push({ text: journal, italic: true });
    parts.push({ text: ` (${year}).` });
  } else {
    parts.push({ text: ` ${endWith(year, ".")}` });
  }
  const l = link(source.url);
  if (l) parts.push({ text: ` ${l}.` });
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
