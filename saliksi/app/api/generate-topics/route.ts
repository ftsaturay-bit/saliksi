import { NextRequest, NextResponse } from "next/server";
import { askGroqJSON } from "@/lib/groq";

export async function POST(req: NextRequest) {
  try {
    const { fields, location, problems, resources, level: rawLevel } = await req.json();

    if (!fields?.length || !location) {
      return NextResponse.json({ error: "Fields and location are required" }, { status: 400 });
    }

    const level = rawLevel === "Graduate" ? "Graduate" : "Undergraduate";
    const fieldsList = fields.join(", ");
    const problemsList = problems?.length ? problems.join("; ") : "general development challenges";
    const hasResources = Array.isArray(resources) && resources.length > 0;

    const resourceLines = hasResources
      ? `Local resources the student chose to work with: ${resources.join(", ")}
- Where it fits the field, use one of these local resources as an input, specimen or subject of the study. Do not force a resource into a topic where it makes no sense.`
      : `- Do not build topics around physical raw materials. Use methods natural to the field (for example surveys, interviews, software, data analysis, experiments or policy review).`;

    const prompt = `You are an experienced Philippine thesis adviser. Suggest 5 original, researchable thesis topics for a ${level.toLowerCase()} student in ${location}.

Student's fields: ${fieldsList}
Local problems the student chose in ${location}: ${problemsList}

Each topic must:
- Belong clearly to one of the student's fields and use methods normal for that field
- Address one of the chosen local problems, specific to ${location}
- Be doable by a ${level.toLowerCase()} student in one or two semesters with the resources of a typical Philippine university
${resourceLines}
- Avoid claiming it is the first study of its kind; describe why it may be under-studied instead

Return ONLY valid JSON (no markdown, no backticks):
{
  "topics": [
    {
      "title": "Full research topic title",
      "field": "Primary field this belongs to",
      "problem": "2-3 sentence description of the specific local problem it addresses",
      "opportunity": "2-3 sentence description of the research opportunity, and what methodology can be applied",
      "resourceLink": "The main local resource, dataset, place or group the study relies on",
      "difficulty": "${level}",
      "novelty": "Why this may be under-studied in the Philippines, written as something the student should verify",
      "nextSteps": ["Step 1", "Step 2", "Step 3"]
    }
  ]
}`;

    const result = await askGroqJSON<{
      topics: {
        title: string;
        field: string;
        problem: string;
        opportunity: string;
        resourceLink: string;
        difficulty: string;
        novelty: string;
        nextSteps: string[];
      }[];
    }>(prompt, 3000);

    return NextResponse.json(result);
  } catch (error) {
    console.error("Generate topics error:", error);
    return NextResponse.json({ error: "Failed to generate topics" }, { status: 500 });
  }
}
