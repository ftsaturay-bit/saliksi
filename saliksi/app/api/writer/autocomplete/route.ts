import { NextRequest, NextResponse } from "next/server";
import { askGroq } from "@/lib/groq";

interface SourceHint {
  title?: string;
  authors?: unknown;
  year?: string | number;
}

function authorNames(authors: unknown): string {
  if (!Array.isArray(authors)) return typeof authors === "string" ? authors : "Unknown";
  return authors
    .map((a) => (typeof a === "string" ? a : `${(a as { lastName?: string }).lastName ?? ""}`.trim()))
    .filter(Boolean)
    .join(", ") || "Unknown";
}

export async function POST(req: NextRequest) {
  try {
    const { prompt, sources = [] } = (await req.json()) as { prompt?: string; sources?: SourceHint[] };

    if (!prompt) {
      return NextResponse.json({ error: "No prompt provided" }, { status: 400 });
    }

    // Autocomplete may only point at sources the student put in the Vault. With an empty Vault it
    // must not write citations at all, so nothing in the draft is attributed to a paper that doesn't exist.
    const sourceRule = sources.length
      ? `- You may mention ONLY these sources, and only if the sentence clearly needs one:\n${sources
          .slice(0, 12)
          .map((s) => `  • ${authorNames(s.authors)} (${s.year ?? "n.d."}): ${s.title ?? "Untitled"}`)
          .join("\n")}\n- Never cite or name any other author, study, year or statistic.`
      : `- Do NOT write citations, author names, years, or statistics of any kind.`;

    const systemPrompt = `You are a ghost-text autocomplete engine for saLiksi, an academic writing app for Filipino students.
You are given the text immediately before the student's cursor. Complete the current sentence, or write only the next sentence.

RULES:
- Output only the exact text that should follow the cursor: no quotes, formatting or explanation.
- One sentence at most, ending with proper punctuation.
- Academic tone. Do not repeat what the student already typed.
${sourceRule}`;

    const fullPrompt = `${systemPrompt}\n\nTEXT BEFORE CURSOR:\n${prompt}\n\n[YOUR COMPLETION HERE]:`;

    const response = await askGroq(fullPrompt, 100);

    return NextResponse.json({ suggestion: response.trim() });
  } catch (error) {
    console.error("Autocomplete error:", error);
    return NextResponse.json({ error: "Failed to fetch autocomplete" }, { status: 500 });
  }
}
