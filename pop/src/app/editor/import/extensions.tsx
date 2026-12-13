"use client";

// Editor blocks for imported notes: maths (rendered with KaTeX, editable as LaTeX) and diagrams
// (which keep the cleaned / as-scanned / redrawn versions until the draft is saved).
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import katex from "katex";
import "katex/dist/katex.min.css";

// ---------- maths ----------

function Tex({ latex, display }: { latex: string; display: boolean }) {
  const html = katex.renderToString(latex || "\\square", { displayMode: display, throwOnError: false, strict: "ignore" });
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function MathView({ node, updateAttributes, selected, editor, deleteNode }: NodeViewProps) {
  const display = node.type.name === "mathBlock";
  const latex = String(node.attrs.latex ?? "");
  const [editing, setEditing] = useState(!latex);
  const [draft, setDraft] = useState(latex);
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  useEffect(() => { if (editing) ref.current?.focus(); }, [editing]);

  const commit = () => {
    const v = draft.trim();
    setEditing(false);
    if (!v) deleteNode();
    else if (v !== latex) updateAttributes({ latex: v });
    editor.commands.focus();
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commit(); }
    if (e.key === "Escape") { e.preventDefault(); setDraft(latex); setEditing(false); editor.commands.focus(); }
  };
  const open = () => { if (editor.isEditable) { setDraft(latex); setEditing(true); } };
  const ring = selected ? "outline outline-2 outline-[#1c3bff]" : "";

  if (display) {
    return (
      <NodeViewWrapper className={`my-3 ${ring}`} contentEditable={false} data-math-block="">
        {editing ? (
          <div className="border-2 border-[#1c3bff] bg-white p-2">
            <textarea ref={ref} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={keys} rows={2}
              aria-label="Equation in LaTeX" className="block w-full resize-y font-mono text-sm outline-none" />
            <div className="mt-2 overflow-x-auto border-t border-[#d9d4c4] pt-2 text-center"><Tex latex={draft} display /></div>
            <p className="mt-1 text-[11px] text-[#8d8978]">LaTeX. Enter to finish, Shift+Enter for a new line, Esc to cancel.</p>
          </div>
        ) : (
          <button type="button" onClick={open} className="block w-full overflow-x-auto py-1 text-center hover:bg-[#f4f1e8]" aria-label={`Equation: ${latex}. Click to edit.`}>
            <Tex latex={latex} display />
          </button>
        )}
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper as="span" className={ring} contentEditable={false} data-math-inline="">
      {editing ? (
        <input ref={ref} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={keys} aria-label="Maths in LaTeX"
          className="mx-0.5 inline-block min-w-[6ch] border-b-2 border-[#1c3bff] bg-white px-1 font-mono text-sm outline-none" size={Math.max(6, draft.length)} />
      ) : (
        <span role="button" tabIndex={-1} onClick={open} className="cursor-pointer rounded-sm px-0.5 hover:bg-[#f4f1e8]" title="Click to edit"><Tex latex={latex} display={false} /></span>
      )}
    </NodeViewWrapper>
  );
}

export const MathInline = Node.create({
  name: "mathInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ latex: { default: "" } }),
  parseHTML: () => [{ tag: "span[data-math-inline]", getAttrs: (el) => ({ latex: (el as HTMLElement).getAttribute("data-latex") ?? "" }) }],
  renderHTML: ({ node, HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes, { "data-math-inline": "", "data-latex": node.attrs.latex }), `$${node.attrs.latex}$`],
  addNodeView: () => ReactNodeViewRenderer(MathView),
});

export const MathBlock = Node.create({
  name: "mathBlock",
  group: "block",
  atom: true,
  selectable: true,
  addAttributes: () => ({ latex: { default: "" } }),
  parseHTML: () => [{ tag: "div[data-math-block]", getAttrs: (el) => ({ latex: (el as HTMLElement).getAttribute("data-latex") ?? "" }) }],
  renderHTML: ({ node, HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-math-block": "", "data-latex": node.attrs.latex }), `$$${node.attrs.latex}$$`],
  addNodeView: () => ReactNodeViewRenderer(MathView),
});

// ---------- diagrams ----------

export type DiagramUse = "clean" | "scan" | "redrawn";

/** Everything cut out for one diagram during this session. Lost on reload until the draft is saved. */
export interface DiagramVersions {
  scan: Blob; scanUrl: string;
  clean?: Blob; cleanUrl?: string; skipped?: "dark-paper" | "photo";
  svg?: string; svgUrl?: string; issues?: string;
  redrawing?: boolean; error?: string;
}

export interface DiagramStore {
  versions: Record<string, DiagramVersions>;
  /** Saved images: storage id -> URL. */
  urls: Record<string, string>;
  redraw?: (localId: string, caption: string) => void;
}

export const DiagramContext = createContext<DiagramStore>({ versions: {}, urls: {} });

const vbtn = "inline-flex h-8 items-center border-2 border-[#111] px-3 text-xs font-bold hover:bg-[#ece8da] disabled:opacity-40 aria-pressed:bg-[#111] aria-pressed:text-white";
const lbl = "text-[11px] font-bold uppercase tracking-wide text-[#8d8978]";

function DiagramView({ node, updateAttributes, selected, editor, deleteNode }: NodeViewProps) {
  const store = useContext(DiagramContext);
  const { localId, storageId, use, caption } = node.attrs as { localId: string | null; storageId: string | null; use: DiagramUse; caption: string };
  const v = localId ? store.versions[localId] : undefined;
  const src = v
    ? (use === "redrawn" && v.svgUrl) || (use === "clean" && v.cleanUrl) || v.scanUrl
    : storageId ? store.urls[storageId] : undefined;
  const editable = editor.isEditable;

  return (
    <NodeViewWrapper className={`my-5 ${selected ? "outline outline-2 outline-offset-4 outline-[#1c3bff]" : ""}`} contentEditable={false} data-diagram="">
      <figure>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={caption || "Diagram from your notes"} className="mx-auto block max-h-[420px] max-w-full" draggable={false} />
        ) : (
          <div className="flex h-32 items-center justify-center border-2 border-dashed border-[#d9d4c4] text-sm text-[#8d8978]">{localId ? "This diagram's image was lost when the page reloaded." : "Loading image…"}</div>
        )}
        {editable ? (
          <input value={caption} onChange={(e) => updateAttributes({ caption: e.target.value })} placeholder="Caption"
            aria-label="Diagram caption" className="mx-auto mt-2 block w-full max-w-[560px] border-b border-[#d9d4c4] bg-transparent py-1 text-center text-sm text-[#4a4a44] outline-none focus:border-[#1c3bff]" />
        ) : caption ? <figcaption className="mt-2 text-center text-sm text-[#4a4a44]">{caption}</figcaption> : null}
      </figure>

      {editable && v && (
        <div className="mx-auto mt-2 max-w-[560px]">
          <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Diagram version">
            <span className={lbl}>Version</span>
            {v.cleanUrl && <button type="button" aria-pressed={use === "clean"} onClick={() => updateAttributes({ use: "clean" })} className={vbtn}>Cleaned up</button>}
            <button type="button" aria-pressed={use === "scan"} onClick={() => updateAttributes({ use: "scan" })} className={vbtn}>As scanned</button>
            {v.svgUrl && <button type="button" aria-pressed={use === "redrawn"} onClick={() => updateAttributes({ use: "redrawn" })} className={vbtn}>Redrawn</button>}
            {store.redraw && (
              <button type="button" disabled={v.redrawing} onClick={() => store.redraw!(localId!, caption)} className={vbtn}>
                {v.redrawing ? "Redrawing…" : v.svgUrl ? "Redraw again" : "Redraw cleanly"}
              </button>
            )}
            <button type="button" onClick={() => deleteNode()} className={vbtn}>Remove</button>
          </div>
          {v.skipped && <p className="mt-2 text-center text-xs text-[#4a4a44]">{v.skipped === "photo" ? "This looks like a photo or a filled-in picture, so we kept it as it is." : "Your page has a dark background, so we kept the diagram as it is."}</p>}
          {use === "redrawn" && v.issues && <p className="mt-2 border border-[#e0a800] bg-[#fff6d6] px-3 py-2 text-xs text-[#5a4600]"><b>Check the redraw:</b> {v.issues}</p>}
          {v.svgUrl && use === "redrawn" && <p className="mt-1 text-center text-xs text-[#4a4a44]">A redraw can move an arrow or drop a label. Compare it with your original before keeping it.</p>}
          {v.error && <p role="alert" className="mt-2 text-center text-xs font-bold text-[#7a1510]">{v.error}</p>}
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const Diagram = Node.create({
  name: "diagram",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes: () => ({
    localId: { default: null },
    storageId: { default: null },
    use: { default: "scan" },
    caption: { default: "" },
  }),
  parseHTML: () => [{ tag: "figure[data-diagram]" }],
  renderHTML: ({ node, HTMLAttributes }) => ["figure", mergeAttributes(HTMLAttributes, { "data-diagram": "", "data-storage-id": node.attrs.storageId ?? "" }), ["figcaption", {}, node.attrs.caption ?? ""]],
  addNodeView: () => ReactNodeViewRenderer(DiagramView),
});
