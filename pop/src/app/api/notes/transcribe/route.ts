import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { auth } from "@clerk/nextjs/server";
import { overDailyCap } from "@/lib/dailyCap";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MODEL = "claude-haiku-5-5";
const DAILY_PAGE_CAP = 60; // roughly three full 20-page imports per student per day

const tool: Anthropic.Tool = {
  name: "report_page",
  description: "Report one page of a student's notes as a structured note, in reading order.",
  input_schema: {
    type: "object",
    properties: {
      blocks: {
        type: "array",
        description: "Everything on the page in reading order: finish one column or section before starting the next.",
        items: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["heading", "subheading", "paragraph", "bullet", "equation", "diagram"] },
            text: { type: "string", description: "heading/subheading/paragraph/bullet: the text, with any maths inline as $LaTeX$. equation: LaTeX only, no $ signs. diagram: a short caption of what it shows (e.g. 'Cell with labelled nucleus and mitochondria')." },
            box: {
              type: "object",
              description: "Required for every block: its bounding box as fractions of the page image (0 to 1), x,y being the top-left corner. For a diagram, include its axis titles, labels, arrows and annotations, with a small margin.",
              properties: { x: { type: "number" }, y: { type: "number" }, w: { type: "number" }, h: { type: "number" } },
              required: ["x", "y", "w", "h"],
            },
          },
          required: ["kind", "text", "box"],
        },
      },
    },
    required: ["blocks"],
  },
};

const system = `You turn one page of a student's revision notes (often handwritten, often in columns) into a structured note.

Text:
- Transcribe faithfully. Do not correct the student's facts, spelling or working, and do not add content.
- If a word or phrase is illegible, write [unclear] in its place instead of guessing.
- "heading" is the page or topic title. "subheading" is a section title such as an underlined or capitalised heading.
- "bullet" is one list item (without the bullet character). "paragraph" is any other text.
- Reading order: follow the student's structure, not a strict top-to-bottom scan. If the page has columns or separate areas, finish one before the next, and keep an annotation with the thing it explains.

Maths:
- A formula that stands on its own line is an "equation" block, written as LaTeX without $ signs, e.g. F_g = \\frac{G m_1 m_2}{r^2}.
- Maths inside a sentence is written inline in the text as $LaTeX$, e.g. "where $G = 6.67 \\times 10^{-11}$ N m^2 kg^-2".
- Short notes the student wrote beside an equation (what a symbol means, units) become a paragraph right after the equation, e.g. "$G$: universal gravitational constant".
- Copy the student's maths as written, including their variable names.

Diagrams:
- Every drawing, sketch graph, orbit or field drawing, bar chart, table drawn as a picture, circuit, apparatus or labelled figure is ONE "diagram" block. Pages often have several: report each one separately, even small ones, and give each its own tight box. Two graphs or two drawings next to each other are two diagrams, never one box around both.
- Equations, formulas and written notes are text, even when they have arrows, highlighting or annotations around them. Do not box them as diagrams.
- Text that is a label inside a diagram belongs to the diagram: do not repeat it as separate text blocks.
- Diagram boxes must not contain headings, equations or paragraphs that you also transcribed as text.
- A diagram box must contain everything that belongs to the diagram: axis titles and units, labels, arrows pointing at it, and short annotations written beside it (such as values next to bars). Err on the side of a slightly larger box; never cut through a label. Do not stretch a box over separate notes that only happen to sit nearby.

Boxes are fractions of the page image width and height, and every block has one.
A blank page or one with no notes returns an empty blocks list.`;

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Sign in to upload notes." }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Note conversion isn't set up on this server yet (missing ANTHROPIC_API_KEY)." }, { status: 503 });

  let bytes: Buffer | null = null;
  try {
    const f = (await req.formData()).get("page");
    if (f instanceof File) {
      if (f.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "That page image was too large." }, { status: 413 });
      bytes = Buffer.from(await f.arrayBuffer());
    }
  } catch {
    /* fall through */
  }
  if (!bytes) return NextResponse.json({ error: "No page received." }, { status: 400 });
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8)) return NextResponse.json({ error: "That page image wasn't valid." }, { status: 415 });
  if (overDailyCap("transcribe", userId, DAILY_PAGE_CAP)) return NextResponse.json({ error: "You've reached today's limit for converting pages. Try again tomorrow." }, { status: 429 });

  try {
    const client = new Anthropic();
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 4000,
      system,
      tools: [tool],
      tool_choice: { type: "tool", name: tool.name },
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: bytes.toString("base64") } },
          { type: "text", text: "Transcribe this page. Call report_page." },
        ],
      }],
    });
    const block = res.content.find((c) => c.type === "tool_use");
    if (!block || block.type !== "tool_use") throw new Error("No result from model");
    const raw = (block.input as { blocks?: unknown }).blocks;
    const clamp = (n: unknown) => (typeof n === "number" && isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

    const blocks = (Array.isArray(raw) ? raw : []).flatMap((b) => {
      if (!b || typeof b !== "object") return [];
      const { kind, text, box } = b as { kind?: string; text?: unknown; box?: { x?: unknown; y?: unknown; w?: unknown; h?: unknown } };
      const t = typeof text === "string" ? text.trim().slice(0, 2000) : "";
      const x = clamp(box?.x), y = clamp(box?.y);
      const w = Math.min(clamp(box?.w), 1 - x), h = Math.min(clamp(box?.h), 1 - y);
      const bx = box && w > 0 && h > 0 ? { x, y, w, h } : undefined;
      if (kind === "diagram") {
        if (!bx || w < 0.04 || h < 0.04) return []; // no box, or too small to be a real diagram
        return [{ kind: "diagram" as const, text: t, box: bx }];
      }
      // Text keeps its box too: the browser uses it to keep transcribed text out of diagram crops.
      if ((kind === "heading" || kind === "subheading" || kind === "paragraph" || kind === "bullet" || kind === "equation") && t) return [{ kind, text: t, box: bx }];
      return [];
    }).slice(0, 80);

    return NextResponse.json({ blocks });
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    console.error("transcribe failed", status, e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "We couldn't read that page." }, { status: 502 });
  }
}
