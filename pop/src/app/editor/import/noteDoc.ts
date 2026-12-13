// Turns what the model read on each page into one editor document (Tiptap JSON).
import type { JSONContent } from "@tiptap/core";

export type BlockKind = "heading" | "subheading" | "paragraph" | "bullet" | "equation" | "diagram";

export interface PageBlock {
  kind: BlockKind;
  text: string;
  /** For diagrams: the key of its cut-out versions in the browser (see DiagramVersions). */
  diagramId?: string;
  use?: "clean" | "scan";
}

/** "a $x^2$ b" -> text and inline-math nodes. Empty text nodes are not allowed, so they are skipped. */
export function inline(text: string): JSONContent[] {
  const out: JSONContent[] = [];
  for (const part of text.split(/(\$[^$\n]+\$)/g)) {
    if (!part) continue;
    if (part.length > 2 && part.startsWith("$") && part.endsWith("$")) out.push({ type: "mathInline", attrs: { latex: part.slice(1, -1).trim() } });
    else out.push({ type: "text", text: part });
  }
  return out;
}

const para = (text: string): JSONContent => {
  const content = inline(text);
  return content.length ? { type: "paragraph", content } : { type: "paragraph" };
};

/** One document for all pages, with a divider between pages. */
export function toDoc(pages: PageBlock[][]): JSONContent {
  const content: JSONContent[] = [];
  pages.forEach((blocks, p) => {
    if (p > 0 && content.length) content.push({ type: "horizontalRule" });
    let list: JSONContent | null = null;
    for (const b of blocks) {
      if (b.kind !== "bullet") list = null;
      switch (b.kind) {
        case "heading":
        case "subheading": {
          const c = inline(b.text);
          if (c.length) content.push({ type: "heading", attrs: { level: b.kind === "heading" ? 2 : 3 }, content: c });
          break;
        }
        case "bullet":
          if (!list) { list = { type: "bulletList", content: [] }; content.push(list); }
          list.content!.push({ type: "listItem", content: [para(b.text)] });
          break;
        case "equation":
          if (b.text.trim()) content.push({ type: "mathBlock", attrs: { latex: b.text.trim() } });
          break;
        case "diagram":
          content.push({ type: "diagram", attrs: { localId: b.diagramId ?? null, storageId: null, use: b.use ?? "scan", caption: b.text } });
          break;
        default:
          if (b.text.trim()) content.push(para(b.text));
      }
    }
  });
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

/** Every diagram node in a document, in order. */
export function diagramNodes(doc: JSONContent): JSONContent[] {
  const out: JSONContent[] = [];
  const walk = (n: JSONContent) => { if (n.type === "diagram") out.push(n); n.content?.forEach(walk); };
  walk(doc);
  return out;
}

/** The first heading's plain text, for the draft's title. */
export function firstHeading(doc: JSONContent): string {
  const h = doc.content?.find((n) => n.type === "heading");
  return (h?.content ?? []).map((n) => (n.type === "text" ? n.text : n.type === "mathInline" ? n.attrs?.latex : "")).join("").trim();
}
