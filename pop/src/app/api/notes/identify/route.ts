import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { auth } from "@clerk/nextjs/server";
import { SYLLABUS_TOPICS } from "@/lib/syllabus-topics";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_PAGES = 3;
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;
// Cheap vision model. Swap to "claude-sonnet-5-5" if handwriting accuracy is too low.
const MODEL = "claude-haiku-5-5";
const CONFIDENT = 0.85;

// Best-effort per-instance limit; the model call is the expensive part.
const recent = new Map<string, number[]>();
function limited(userId: string) {
  const now = Date.now();
  const hits = (recent.get(userId) ?? []).filter((t) => now - t < 10 * 60_000);
  if (hits.length >= 6) return true;
  hits.push(now);
  recent.set(userId, hits);
  return false;
}

const topicList = SYLLABUS_TOPICS.map((t) => `${t.id} | ${t.subject} | ${t.code}. ${t.name}`).join("\n");

const tool: Anthropic.Tool = {
  name: "report_topic",
  description: "Report which syllabus topic the uploaded study notes cover.",
  input_schema: {
    type: "object",
    properties: {
      is_study_notes: { type: "boolean", description: "False if the document is not revision/study notes at all (e.g. an invoice, a blank page, a past paper with no notes)." },
      subject: { type: "string", description: "Subject as written or clearly implied, e.g. 'Biology', 'Physics', 'Chemistry', 'Maths'. Empty if unknown." },
      qualification: { type: "string", description: "Best guess of the level/board, e.g. 'IGCSE (Cambridge)', 'A-Level (Edexcel)', 'GCSE', 'Unknown'." },
      topic_name: { type: "string", description: "The topic the notes cover, in your own words, as specific as the notes justify." },
      matched_topic_id: { type: ["string", "null"], description: "The exact id from the syllabus list if the notes clearly match one topic there; otherwise null. Never invent an id." },
      confidence: { type: "number", description: "0 to 1. Be conservative: 0.9+ only when the notes name or unmistakably teach exactly one topic. Notes spanning several topics must score below 0.6." },
      covers_multiple_topics: { type: "boolean" },
      evidence: { type: "array", items: { type: "string" }, description: "Up to 3 SHORT verbatim phrases or headings from the notes (under 15 words each) that justify the topic. Quote only what is actually in the document." },
      alternatives: {
        type: "array",
        description: "Other plausible syllabus topics from the list, if any.",
        items: { type: "object", properties: { topic_id: { type: "string" }, reason: { type: "string" } }, required: ["topic_id", "reason"] },
      },
      handwritten_or_scanned: { type: "boolean" },
    },
    required: ["is_study_notes", "subject", "qualification", "topic_name", "matched_topic_id", "confidence", "covers_multiple_topics", "evidence", "alternatives", "handwritten_or_scanned"],
  },
};

const system = `You identify which exam-syllabus topic a student's uploaded revision notes are about.

Rules:
- Base your answer only on what the document actually contains: headings, definitions, diagrams, worked examples. Do not guess from the file's look or length.
- Match to the syllabus list only when the content clearly teaches that topic. If it does not fit any listed topic (other subject, other level, or a topic we have no note for), set matched_topic_id to null and still say what the topic is.
- Titles can mislead. A heading "Revision" says nothing; judge by the content.
- Pages may be photos of handwriting. Read what you can; if the handwriting is too unclear to be sure, lower your confidence rather than guess.
- If the notes span several topics, say so, lower your confidence, and pick the dominant topic.
- Evidence must be real, short quotes from the document. If you cannot quote anything (e.g. pure diagrams), return an empty list and lower confidence.

Syllabus list (id | subject | topic):
${topicList}`;

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Sign in to upload notes." }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Topic detection isn't set up on this server yet (missing ANTHROPIC_API_KEY)." }, { status: 503 });
  if (limited(userId)) return NextResponse.json({ error: "Too many uploads. Wait a few minutes and try again." }, { status: 429 });

  const images: { data: string; type: "image/jpeg" | "image/png" }[] = [];
  try {
    const form = await req.formData();
    for (const f of form.getAll("page")) {
      if (!(f instanceof File)) continue;
      if (images.length >= MAX_PAGES) break;
      if (f.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "A page image was too large. Try a smaller PDF." }, { status: 413 });
      const bytes = Buffer.from(await f.arrayBuffer());
      const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
      const png = bytes.subarray(1, 4).toString("latin1") === "PNG";
      if (!jpeg && !png) return NextResponse.json({ error: "Those page images weren't valid." }, { status: 415 });
      images.push({ data: bytes.toString("base64"), type: jpeg ? "image/jpeg" : "image/png" });
    }
  } catch {
    /* fall through */
  }
  if (images.length === 0) return NextResponse.json({ error: "Choose a PDF to upload." }, { status: 400 });

  try {
    const client = new Anthropic();
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 1500,
      system,
      tools: [tool],
      tool_choice: { type: "tool", name: tool.name },
      messages: [{
        role: "user",
        content: [
          ...images.flatMap((im, i) => [
            { type: "text" as const, text: `Page sample ${i + 1} of ${images.length}:` },
            { type: "image" as const, source: { type: "base64" as const, media_type: im.type, data: im.data } },
          ]),
          { type: "text", text: "These are sampled pages from one set of notes (possibly handwritten, possibly with diagrams). Which topic do they cover? Call report_topic." },
        ],
      }],
    });

    const block = res.content.find((c) => c.type === "tool_use");
    if (!block || block.type !== "tool_use") throw new Error("No result from model");
    const r = block.input as Record<string, unknown>;

    const matched = SYLLABUS_TOPICS.find((t) => t.id === r.matched_topic_id) ?? null;
    const rawConf = typeof r.confidence === "number" ? Math.min(1, Math.max(0, r.confidence)) : 0;
    const isNotes = r.is_study_notes !== false;
    const multi = r.covers_multiple_topics === true;
    const evidence = Array.isArray(r.evidence) ? (r.evidence as unknown[]).filter((e): e is string => typeof e === "string").slice(0, 3) : [];
    // The model's number is a claim, not a measurement: cap it when nothing backs it up.
    let confidence = rawConf;
    if (!isNotes) confidence = 0;
    else if (evidence.length === 0) confidence = Math.min(confidence, 0.6);
    if (multi) confidence = Math.min(confidence, 0.6);

    const alternatives = (Array.isArray(r.alternatives) ? (r.alternatives as { topic_id?: string; reason?: string }[]) : [])
      .map((a) => ({ topic: SYLLABUS_TOPICS.find((t) => t.id === a.topic_id), reason: String(a.reason ?? "") }))
      .filter((a): a is { topic: NonNullable<typeof a.topic>; reason: string } => !!a.topic && a.topic.id !== matched?.id)
      .slice(0, 3);

    return NextResponse.json({
      isStudyNotes: isNotes,
      subject: String(r.subject ?? ""),
      qualification: String(r.qualification ?? ""),
      topicName: String(r.topic_name ?? ""),
      matched,
      confidence,
      confident: isNotes && !!matched && confidence >= CONFIDENT,
      coversMultiple: multi,
      evidence,
      alternatives,
      handwrittenOrScanned: r.handwritten_or_scanned === true,
    });
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    console.error("identify failed", status, e instanceof Error ? e.message : e);
    const msg = status === 400 ? "We couldn't read those pages. Try a clearer or smaller PDF." : "Topic detection failed. Try again in a moment.";
    return NextResponse.json({ error: msg }, { status: status === 400 ? 422 : 502 });
  }
}
