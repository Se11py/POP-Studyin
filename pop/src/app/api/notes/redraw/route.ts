import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { auth } from "@clerk/nextjs/server";
import { overDailyCap } from "@/lib/dailyCap";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MODEL = "claude-sonnet-5-5"; // drawing is harder than reading; Haiku is the fallback if cost matters more
const DAILY_REDRAW_CAP = 30;
const MAX_ELEMENTS = 150;

const INK = "#111111", ACCENT = "#1c3bff", MUTED = "#8d8978", LIGHT = "#ece8da";
const STROKES: Record<string, string> = { ink: INK, accent: ACCENT, muted: MUTED };
const FILLS: Record<string, string> = { none: "none", ink: INK, accent: ACCENT, light: LIGHT };

const tool: Anthropic.Tool = {
  name: "report_diagram",
  description: "Report a clean redraw of the hand-drawn diagram as a list of simple shapes.",
  input_schema: {
    type: "object",
    properties: {
      elements: {
        type: "array",
        description: "Shapes in drawing order (later shapes draw on top).",
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["line", "polyline", "polygon", "rect", "circle", "ellipse", "path", "text"] },
            x1: { type: "number" }, y1: { type: "number" }, x2: { type: "number" }, y2: { type: "number" },
            points: { type: "string", description: "polyline/polygon: 'x,y x,y x,y ...'" },
            x: { type: "number" }, y: { type: "number" }, w: { type: "number" }, h: { type: "number" },
            cx: { type: "number" }, cy: { type: "number" }, r: { type: "number" }, rx: { type: "number" }, ry: { type: "number" },
            d: { type: "string", description: "path: SVG path data (M L H V C S Q T A Z). Use for curves such as orbits, wavefronts, graph lines." },
            text: { type: "string", description: "text: the label, exactly as the student wrote it." },
            size: { type: "number", description: "text: font size, usually 16 to 36." },
            anchor: { type: "string", enum: ["start", "middle", "end"], description: "text: horizontal anchor at x,y. y is the text baseline." },
            arrow: { type: "string", enum: ["none", "end", "start", "both"], description: "line/polyline/path: arrowheads." },
            dashed: { type: "boolean" },
            stroke: { type: "string", enum: ["ink", "accent", "muted"] },
            fill: { type: "string", enum: ["none", "ink", "accent", "light"] },
            width: { type: "number", description: "Stroke width, 2 to 5." },
          },
          required: ["type"],
        },
      },
      issues: { type: "string", description: "Anything you were unsure of or could not reproduce (illegible label, unclear connection). Empty if the redraw is faithful." },
    },
    required: ["elements", "issues"],
  },
};

const system = `You redraw a student's hand-drawn revision diagram as clean vector shapes.

Rules:
- Reproduce what the student drew: the same shapes, the same relative positions and sizes, the same arrows pointing the same way, and every label spelled as written. Do not add, remove, fix or improve anything, even if the diagram looks wrong.
- If a label is illegible, write "?" in its place and mention it in issues. If you are unsure how parts connect, say so in issues.
- Use the coordinate system given in the user message. Keep all shapes inside it, with a margin of about 30 units. Leave room for labels so text does not overlap lines.
- Ignore grid paper, page margins, smudges and anything that is not part of the diagram.
- Prefer simple shapes: lines for straight strokes, circle/ellipse for round things, path for curves. Use stroke width 3 unless the student clearly drew thicker. Use "ink" for almost everything; "accent" only if the student used a different colour for emphasis.
- Text y is the baseline. Use size 22 for labels unless the student clearly wrote larger or smaller.`;

const num = (n: unknown, lo: number, hi: number, fallback = 0) => (typeof n === "number" && isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback);
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type El = Record<string, unknown>;

/** Build the SVG ourselves from validated shapes. The model never supplies markup, so nothing it says can inject script. */
function buildSvg(elements: unknown, W: number, H: number): string | null {
  if (!Array.isArray(elements)) return null;
  const lo = -50, hiX = W + 50, hiY = H + 50;
  const out: string[] = [];
  for (const raw of elements.slice(0, MAX_ELEMENTS)) {
    if (!raw || typeof raw !== "object") continue;
    const e = raw as El;
    const stroke = STROKES[String(e.stroke)] ?? INK;
    const fill = FILLS[String(e.fill)] ?? "none";
    const sw = num(e.width, 1, 8, 3);
    const dash = e.dashed === true ? ' stroke-dasharray="10 8"' : "";
    const arrow = ["end", "start", "both"].includes(String(e.arrow)) ? String(e.arrow) : "none";
    const mid = `url(#a-${["ink", "accent", "muted"].find((k) => STROKES[k] === stroke)})`;
    const mk = (arrow === "end" || arrow === "both" ? ` marker-end="${mid}"` : "") + (arrow === "start" || arrow === "both" ? ` marker-start="${mid}"` : "");
    const base = `stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dash}`;
    switch (e.type) {
      case "line":
        out.push(`<line x1="${num(e.x1, lo, hiX)}" y1="${num(e.y1, lo, hiY)}" x2="${num(e.x2, lo, hiX)}" y2="${num(e.y2, lo, hiY)}" fill="none" ${base}${mk}/>`);
        break;
      case "polyline":
      case "polygon": {
        const pts = String(e.points ?? "");
        if (!/^[\d\s.,-]+$/.test(pts) || pts.length > 1500) break;
        out.push(`<${e.type} points="${pts.trim()}" fill="${e.type === "polygon" ? fill : "none"}" ${base}${e.type === "polyline" ? mk : ""}/>`);
        break;
      }
      case "rect":
        out.push(`<rect x="${num(e.x, lo, hiX)}" y="${num(e.y, lo, hiY)}" width="${num(e.w, 0, W + 100)}" height="${num(e.h, 0, H + 100)}" fill="${fill}" ${base}/>`);
        break;
      case "circle":
        out.push(`<circle cx="${num(e.cx, lo, hiX)}" cy="${num(e.cy, lo, hiY)}" r="${num(e.r, 0, Math.max(W, H))}" fill="${fill}" ${base}/>`);
        break;
      case "ellipse":
        out.push(`<ellipse cx="${num(e.cx, lo, hiX)}" cy="${num(e.cy, lo, hiY)}" rx="${num(e.rx, 0, W)}" ry="${num(e.ry, 0, H)}" fill="${fill}" ${base}/>`);
        break;
      case "path": {
        const d = String(e.d ?? "");
        if (!/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/.test(d) || d.length > 2000) break;
        out.push(`<path d="${d.trim()}" fill="${fill}" ${base}${mk}/>`);
        break;
      }
      case "text": {
        const t = typeof e.text === "string" ? e.text.trim().slice(0, 200) : "";
        if (!t) break;
        const anchor = ["start", "middle", "end"].includes(String(e.anchor)) ? String(e.anchor) : "start";
        out.push(`<text x="${num(e.x, lo, hiX)}" y="${num(e.y, lo, hiY)}" font-size="${num(e.size, 10, 60, 22)}" text-anchor="${anchor}" fill="${stroke === MUTED ? MUTED : stroke}" font-family="Helvetica, Arial, sans-serif">${esc(t)}</text>`);
        break;
      }
    }
  }
  if (out.length === 0) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">` +
    `<defs>${Object.entries(STROKES).map(([k, c]) => `<marker id="a-${k}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" markerUnits="strokeWidth" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`).join("")}</defs>` +
    `<rect width="${W}" height="${H}" fill="#ffffff"/>${out.join("")}</svg>`;
}

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Sign in to redraw diagrams." }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Redrawing isn't set up on this server yet (missing ANTHROPIC_API_KEY)." }, { status: 503 });

  let bytes: Buffer | null = null;
  let caption = "";
  let aspect = 1;
  try {
    const form = await req.formData();
    const f = form.get("image");
    if (f instanceof File) {
      if (f.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "That diagram image was too large." }, { status: 413 });
      bytes = Buffer.from(await f.arrayBuffer());
    }
    caption = String(form.get("caption") ?? "").slice(0, 200);
    aspect = num(Number(form.get("width")) / Number(form.get("height")), 0.2, 5, 1);
  } catch {
    /* fall through */
  }
  if (!bytes) return NextResponse.json({ error: "No diagram received." }, { status: 400 });
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8)) return NextResponse.json({ error: "That diagram image wasn't valid." }, { status: 415 });
  if (overDailyCap("redraw", userId, DAILY_REDRAW_CAP)) return NextResponse.json({ error: "You've reached today's limit for redrawing diagrams. Try again tomorrow." }, { status: 429 });

  const W = 1000;
  const H = Math.round(Math.min(2000, Math.max(200, W / aspect)));
  try {
    const client = new Anthropic();
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 6000,
      system,
      tools: [tool],
      tool_choice: { type: "auto" }, // Sonnet 5.5 rejects a forced tool call, so the prompt requires it instead
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: bytes.toString("base64") } },
          { type: "text", text: `Redraw this diagram${caption ? ` (the student's caption: "${caption}")` : ""}. Use a canvas ${W} wide and ${H} tall, with (0,0) at the top-left. You must answer by calling report_diagram, with no other text.` },
        ],
      }],
    });
    const block = res.content.find((c) => c.type === "tool_use");
    if (!block || block.type !== "tool_use") throw new Error("No result from model");
    const input = block.input as { elements?: unknown; issues?: unknown };
    const svg = buildSvg(input.elements, W, H);
    if (!svg) return NextResponse.json({ error: "We couldn't redraw that one. Keep the original." }, { status: 422 });
    return NextResponse.json({ svg, issues: typeof input.issues === "string" ? input.issues.trim().slice(0, 500) : "" });
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    console.error("redraw failed", status, e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Redrawing failed. Try again in a moment." }, { status: 502 });
  }
}
