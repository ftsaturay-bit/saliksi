import { NextRequest, NextResponse } from "next/server";
import { askGroqJSON } from "@/lib/groq";
import { findDoi, lookupDoi, lookupUrl, type LookedUpSource } from "@/lib/sourceLookup";

// One AI call scores three dimensions using the facts we looked up; the overall
// score is worked out from those dimensions here, so the number can't disagree
// with its own evidence.

const WEIGHTS: Record<string, number> = { "Peer review": 0.4, "Indexing": 0.3, "Publisher": 0.3 };

const SYSTEM_PROMPT = `You assess how strong an academic source is for a Filipino college student's research. You are an AI estimate, not a database check: be honest about uncertainty.

You will get VERIFIED FACTS (looked up from Crossref, OpenAlex or the web page) and sometimes TEXT from a document. Treat verified facts as true. Anything else you say is your own judgement and must be worded as such ("likely", "appears to", "could not confirm").

Score each dimension 0-100:
- "Peer review": is this a peer-reviewed journal article or conference paper? Preprints, theses, blogs, news = low unless facts say otherwise.
- "Indexing": is the venue recognised (Scopus/Web of Science/PubMed/DOAJ/PHILJOL/CHED-accredited)? DOAJ listing is a verified fact when given. Do not claim Scopus or CHED status as certain; you cannot check those lists.
- "Publisher": is the publisher or institution reputable (major academic publisher, university press, government agency, established Philippine university)? Known predatory publishers = very low.
Crossref and OpenAlex confirm the journal, publisher, ISSN and retraction status; they do NOT confirm peer review or Scopus/CHED status, so never call those "verified".
Not being listed in DOAJ is normal for subscription journals (Elsevier, Springer, Wiley, Taylor & Francis…) and is not a negative signal on its own; DOAJ only lists open-access journals.
If something cannot be judged from the facts or text, score it 30 or lower and say it could not be confirmed.
A retracted paper must score 10 or lower on every dimension.

Respond ONLY with JSON:
{
  "verdict": "One plain sentence a student understands, consistent with the scores",
  "dimensions": [
    { "label": "Peer review", "score": <0-100>, "note": "one or two sentences: the evidence, saying which parts were looked up and which are your judgement" },
    { "label": "Indexing", "score": <0-100>, "note": "..." },
    { "label": "Publisher", "score": <0-100>, "note": "..." }
  ],
  "recommendation": "One or two sentences on how to use this source, consistent with the scores",
  "guessed": { "title": "title if visible in the input, else null", "journal": "journal if visible, else null", "year": "year if visible, else null", "authors": ["Full Name", "..."] }
}`;

interface AIResult {
  verdict?: string;
  dimensions?: { label?: string; score?: number; note?: string }[];
  recommendation?: string;
  guessed?: { title?: string | null; journal?: string | null; year?: string | null; authors?: string[] | null };
}

function factsBlock(src: LookedUpSource | null) {
  if (!src || !src.checked.length) return "VERIFIED FACTS: none — nothing could be looked up for this input.";
  const lines = [
    src.title && `Title: ${src.title}`,
    src.authors.length && `Authors: ${src.authors.map((a) => `${a.firstName} ${a.lastName}`.trim()).slice(0, 8).join(", ")}`,
    src.journal && `Journal/venue: ${src.journal}`,
    src.publisher && `Publisher: ${src.publisher}`,
    src.issn && `ISSN: ${src.issn}`,
    src.year && `Year: ${src.year}`,
    src.type && `Type: ${src.type}`,
    src.citationCount !== null && `Cited by: ${src.citationCount}`,
    src.inDoaj !== null && `Journal listed in DOAJ: ${src.inDoaj ? "yes" : "no"}`,
    src.retracted !== null && `Retracted: ${src.retracted ? "YES" : "no"}`,
    src.abstract && `Abstract: ${src.abstract.slice(0, 800)}`,
  ].filter(Boolean);
  return `VERIFIED FACTS (from ${src.checked.join(", ")}):\n${lines.join("\n")}`;
}

const clamp = (n: unknown) => Math.min(100, Math.max(0, Math.round(Number(n) || 0)));

function splitName(full: string) {
  const parts = full.trim().split(/\s+/);
  return { firstName: parts.slice(0, -1).join(" "), lastName: parts.at(-1) ?? "" };
}

export async function POST(req: NextRequest) {
  let body: { url?: string; doi?: string; text?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "We couldn't read that request. Please try again." }, { status: 400 });
  }
  const { url, doi, text } = body;
  if (!url && !doi && !text) {
    return NextResponse.json({ error: "Add a link, a DOI or a file to check." }, { status: 400 });
  }

  // 1. Look up what we can.
  let looked: LookedUpSource | null = null;
  let input = "";
  if (doi) {
    const clean = findDoi(doi);
    if (!clean) return NextResponse.json({ error: "That doesn't look like a DOI. A DOI starts with 10., like 10.1000/xyz123." }, { status: 400 });
    looked = await lookupDoi(clean);
    input = `DOI: ${clean}`;
    if (!looked.checked.length) {
      return NextResponse.json({ error: `We couldn't find the DOI ${clean} in Crossref or OpenAlex. Check it for typos, or paste the article's link instead.` }, { status: 404 });
    }
  } else if (url) {
    looked = await lookupUrl(url);
    input = `LINK: ${url}`;
  } else if (text) {
    const textDoi = findDoi(text.slice(0, 20000));
    if (textDoi) looked = await lookupDoi(textDoi);
    input = `TEXT FROM THE STUDENT'S DOCUMENT OR LIBRARY ENTRY:\n${text.slice(0, 8000)}`;
  }

  // 2. One AI call, grounded in those facts.
  let ai: AIResult;
  try {
    ai = await askGroqJSON<AIResult>(`${SYSTEM_PROMPT}\n\n${factsBlock(looked)}\n\n${input}`, 1200);
  } catch {
    return NextResponse.json({ error: "The AI didn't send back a usable answer. Please try again." }, { status: 502 });
  }

  const dims = Object.keys(WEIGHTS).map((label) => {
    const d = ai.dimensions?.find((x) => x.label?.toLowerCase() === label.toLowerCase());
    let score = clamp(d?.score ?? 0);
    if (looked?.retracted) score = Math.min(score, 10);
    return { label, score, note: d?.note?.trim() || "The AI couldn't judge this from the details available." };
  });
  const score = Math.round(dims.reduce((sum, d) => sum + d.score * WEIGHTS[d.label], 0));

  const g = ai.guessed ?? {};
  const metadata = {
    title: looked?.title ?? g.title ?? null,
    authors: looked?.authors.length ? looked.authors : (g.authors ?? []).filter(Boolean).map(splitName),
    journal: looked?.journal ?? g.journal ?? null,
    publisher: looked?.publisher ?? null,
    year: looked?.year ?? g.year ?? null,
    doi: looked?.doi ?? null,
    abstract: looked?.abstract ?? null,
    citationCount: looked?.citationCount ?? null,
    openAccess: looked?.openAccess ?? null,
  };

  return NextResponse.json({
    score,
    verdict: looked?.retracted ? "This paper has been retracted, so it should not be cited as evidence." : (ai.verdict?.trim() || ""),
    recommendation: ai.recommendation?.trim() || "",
    dimensions: dims,
    facts: looked?.facts ?? [],
    checked: looked?.checked ?? [],
    retracted: looked?.retracted ?? false,
    metadata,
  });
}
