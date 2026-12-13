"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import type { Editor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { openPdf, toBlob, downscale } from "./pdf";
import { extractDiagram, flattenForModel, pagePixels, paperColour } from "./diagram";
import { diagramNodes, firstHeading, toDoc, type BlockKind, type PageBlock } from "./noteDoc";
import { DiagramContext, type DiagramStore, type DiagramVersions } from "./extensions";
import ImportEditor from "./ImportEditor";

const MAX_PAGES = 20;
/** Diagrams are cut from a render this sharp (typical iPad exports are ~3000 px wide). */
const DIAGRAM_EDGE = 4200;
/** The model only needs this much to read the page and place boxes. */
const MODEL_EDGE = 1600;

type Box = { x: number; y: number; w: number; h: number };

const btn = "inline-flex h-10 items-center border-2 border-[#111] px-4 text-sm font-bold hover:bg-[#ece8da] disabled:cursor-not-allowed disabled:opacity-40";
const solid = "inline-flex h-11 items-center bg-[#111] px-7 text-sm font-bold text-white hover:bg-[#1c3bff] disabled:cursor-not-allowed disabled:opacity-40";
const label = "text-[11px] font-bold uppercase tracking-wide text-[#8d8978]";
const h2 = "border-b-2 border-[#111] pb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#1c3bff]";

export default function Convert({ file, topicId, topicName }: { file: File; topicId: string; topicName: string }) {
  const router = useRouter();
  const generateUploadUrl = useMutation(api.notes.generateUploadUrl);
  const createImport = useMutation(api.notes.createImport);

  const [phase, setPhase] = useState<"idle" | "working" | "review" | "saving">("idle");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [initialDoc, setInitialDoc] = useState<JSONContent | null>(null);
  const [versions, setVersions] = useState<Record<string, DiagramVersions>>({});
  const [pageImages, setPageImages] = useState<string[]>([]);
  const [shownPage, setShownPage] = useState(0);
  const [failedPages, setFailedPages] = useState<number[]>([]);
  const [truncated, setTruncated] = useState(0);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const cancel = useRef(false);
  const previews = useRef<string[]>([]);
  const editorRef = useRef<Editor | null>(null);
  const keep = (url: string) => { previews.current.push(url); return url; };

  // Reset if the student picks a different topic or file after converting.
  useEffect(() => () => { cancel.current = true; previews.current.forEach(URL.revokeObjectURL); }, []);

  const start = async () => {
    cancel.current = false;
    previews.current.forEach(URL.revokeObjectURL);
    previews.current = [];
    setError(""); setInitialDoc(null); setVersions({}); setPageImages([]); setShownPage(0); setFailedPages([]); setDirty(false); setPhase("working");
    let pdf;
    try {
      pdf = await openPdf(file);
    } catch {
      setError("We couldn't open that PDF."); setPhase("idle"); return;
    }
    try {
      const total = Math.min(MAX_PAGES, pdf.numPages);
      setTruncated(Math.max(0, pdf.numPages - total));
      setProgress({ done: 0, total });
      const pages: PageBlock[][] = [];
      const found: Record<string, DiagramVersions> = {};
      const images: string[] = [];
      const failed: number[] = [];
      let stopped = "";
      for (let n = 1; n <= total; n++) {
        if (cancel.current) return;
        try {
          const canvas = await pdf.render(n, DIAGRAM_EDGE);
          const jpg = await toBlob(downscale(canvas, MODEL_EDGE), 0.8);
          if (!jpg) throw new Error("render");
          images[n - 1] = keep(URL.createObjectURL(jpg));
          const body = new FormData();
          body.append("page", jpg, `page-${n}.jpg`);
          const res = await fetch("/api/notes/transcribe", { method: "POST", body });
          const data = await res.json().catch(() => ({}));
          if (res.status === 429 || res.status === 401 || res.status === 503) { stopped = data.error || "Something went wrong."; break; }
          if (!res.ok) throw new Error(data.error || "failed");
          const blocks = data.blocks as { kind: BlockKind; text: string; box?: Box }[];
          // Only read the full-size pixels when the page has a diagram to cut out.
          const hasDiagram = blocks.some((b) => b.kind === "diagram" && b.box);
          const paper = hasDiagram ? paperColour(downscale(canvas, 600)) : null;
          const px = hasDiagram ? pagePixels(canvas) : null;
          const textBoxes = blocks.flatMap((o) => (o.kind !== "diagram" && o.box ? [o.box] : []));
          const page: PageBlock[] = [];
          for (const b of blocks) {
            if (b.kind !== "diagram") { page.push({ kind: b.kind, text: b.text }); continue; }
            if (!b.box || !paper || !px) continue;
            const rivals = blocks.flatMap((o) => (o !== b && o.kind === "diagram" && o.box ? [o.box] : []));
            const d = await extractDiagram(canvas, px, b.box, paper, textBoxes, rivals);
            const id = `p${n}-d${page.length}`;
            found[id] = {
              scan: d.scan, scanUrl: keep(URL.createObjectURL(d.scan)),
              ...(d.clean ? { clean: d.clean, cleanUrl: keep(URL.createObjectURL(d.clean)) } : {}),
              skipped: d.reason,
            };
            page.push({ kind: "diagram", text: b.text, diagramId: id, use: d.clean ? "clean" : "scan" });
          }
          pages[n - 1] = page;
        } catch {
          failed.push(n);
        }
        setProgress({ done: n, total });
      }
      const read = pages.filter((p) => p && p.length);
      setFailedPages(failed);
      setVersions(found);
      setPageImages(images);
      if (read.length) { setInitialDoc(toDoc(pages.filter(Boolean))); setPhase("review"); } else setPhase("idle");
      if (stopped) setError(stopped + (read.length ? " The pages read so far are below." : ""));
      else if (!read.length) setError(failed.length ? "We couldn't read those pages. Try a clearer PDF." : "We couldn't find any notes in those pages.");
    } finally {
      pdf.destroy();
    }
  };

  const patchVersion = (id: string, p: Partial<DiagramVersions>) => setVersions((vs) => (vs[id] ? { ...vs, [id]: { ...vs[id], ...p } } : vs));

  const redraw = useCallback(async (id: string, caption: string) => {
    const v = versions[id];
    if (!v || v.redrawing) return;
    patchVersion(id, { redrawing: true, error: "" });
    try {
      // The cleaned version reads best; flatten it onto white, since the model takes JPEG.
      const { jpg, width, height } = await flattenForModel(v.clean ?? v.scan);
      const body = new FormData();
      body.append("image", jpg, "diagram.jpg");
      body.append("caption", caption);
      body.append("width", String(width));
      body.append("height", String(height));
      const res = await fetch("/api/notes/redraw", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { patchVersion(id, { redrawing: false, error: data.error || "Redrawing failed." }); return; }
      const url = keep(URL.createObjectURL(new Blob([data.svg], { type: "image/svg+xml" })));
      // Never switch automatically: the student compares and chooses.
      patchVersion(id, { redrawing: false, svg: data.svg, svgUrl: url, issues: data.issues || "" });
    } catch {
      patchVersion(id, { redrawing: false, error: "Redrawing failed. Check your connection." });
    }
  }, [versions]);

  const store = useMemo<DiagramStore>(() => ({ versions, urls: {}, redraw }), [versions, redraw]);
  const onReady = useCallback((e: Editor) => { editorRef.current = e; }, []);

  // Warn before leaving with an unsaved conversion.
  useEffect(() => {
    if (phase !== "review") return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [phase]);

  const save = async () => {
    const editor = editorRef.current;
    if (!editor) return;
    setPhase("saving"); setError("");
    try {
      const doc = editor.getJSON();
      const imageIds: Id<"_storage">[] = [];
      // Upload the version the student chose for each diagram, then point the node at the stored file.
      for (const node of diagramNodes(doc)) {
        const a = node.attrs as { localId: string | null; storageId: string | null; use: string };
        const v = a.localId ? versions[a.localId] : undefined;
        if (v) {
          const file = a.use === "redrawn" && v.svg ? new Blob([v.svg], { type: "image/svg+xml" })
            : a.use === "clean" && v.clean ? v.clean
            : v.scan;
          const url = await generateUploadUrl();
          const up = await fetch(url, { method: "POST", headers: { "Content-Type": file.type || "image/jpeg" }, body: file });
          if (!up.ok) throw new Error("upload");
          const { storageId } = (await up.json()) as { storageId: Id<"_storage"> };
          node.attrs = { ...node.attrs, storageId, localId: null };
        }
        if (node.attrs?.storageId) imageIds.push(node.attrs.storageId as Id<"_storage">);
      }
      const title = firstHeading(doc) || topicName || "Imported notes";
      const id = await createImport({ topicId, topicName, title, doc: JSON.stringify(doc), imageIds });
      setPhase("idle"); // drop the unsaved-changes warning before leaving
      router.push(`/editor/import/${id}`);
    } catch (e) {
      setError(e instanceof Error && e.message.startsWith("You must") ? "Sign in again to save." : "We couldn't save that. Try again.");
      setPhase("review");
    }
  };

  if (phase === "idle") {
    return (
      <div className="mt-6 max-w-[760px] border-t-2 border-[#111] pt-5">
        <p className="text-sm text-[#4a4a44]">Topic confirmed. Next we read up to {MAX_PAGES} pages and turn them into a note you can edit, with the diagrams cut out.</p>
        <button onClick={start} className={`${solid} mt-3`}>Convert my notes</button>
        {error && <p role="alert" className="mt-3 border-l-4 border-[#d6291f] bg-[#fbe9e7] px-4 py-3 text-sm font-bold text-[#7a1510]">{error}</p>}
      </div>
    );
  }

  if (phase === "working") {
    return (
      <div className="mt-6 max-w-[760px] border-t-2 border-[#111] pt-5" role="status" aria-live="polite">
        <p className="text-sm font-bold">Reading page {Math.min(progress.done + 1, progress.total)} of {progress.total}…</p>
        <div className="mt-2 h-2 max-w-[360px] bg-[#ece8da]"><div className="h-2 bg-[#1c3bff] transition-all" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} /></div>
        <button onClick={() => { cancel.current = true; setPhase("idle"); }} className={`${btn} mt-4`}>Cancel</button>
      </div>
    );
  }

  return (
    <section className="mt-10" aria-labelledby="rev-h">
      <h2 id="rev-h" className={h2}>Your note</h2>
      <p className="mt-3 max-w-[72ch] text-sm text-[#4a4a44]">
        This is a draft for you to fix. Handwriting and maths are read by AI and will have mistakes, so check it against your pages on the right, and look for <b>[unclear]</b>.
        It is saved privately and is not added to any POP note.
      </p>
      {truncated > 0 && <p className="mt-2 text-sm text-[#4a4a44]">Your PDF has {truncated} more page{truncated === 1 ? "" : "s"} than our {MAX_PAGES}-page limit, so those were left out.</p>}
      {failedPages.length > 0 && <p role="alert" className="mt-2 border-l-4 border-[#d6291f] bg-[#fbe9e7] px-4 py-3 text-sm font-bold text-[#7a1510]">We couldn&apos;t read page{failedPages.length === 1 ? "" : "s"} {failedPages.join(", ")}.</p>}

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,420px)]">
        <div className="min-w-0">
          {initialDoc && (
            <DiagramContext.Provider value={store}>
              <ImportEditor initial={initialDoc} onReady={onReady} onChange={() => setDirty(true)} />
            </DiagramContext.Provider>
          )}
        </div>
        <aside className="lg:sticky lg:top-4 lg:self-start" aria-label="Your original pages">
          <div className="flex items-center justify-between gap-2">
            <p className={label}>Your page {shownPage + 1} of {pageImages.length}</p>
            {pageImages.length > 1 && (
              <div className="flex gap-1">
                <button type="button" className={btn} disabled={shownPage === 0} onClick={() => setShownPage((p) => p - 1)} aria-label="Previous page">←</button>
                <button type="button" className={btn} disabled={shownPage >= pageImages.length - 1} onClick={() => setShownPage((p) => p + 1)} aria-label="Next page">→</button>
              </div>
            )}
          </div>
          {pageImages[shownPage] ? (
            <a href={pageImages[shownPage]} target="_blank" rel="noreferrer" title="Open full size">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pageImages[shownPage]} alt={`Page ${shownPage + 1} of your PDF`} className="mt-2 w-full border-2 border-[#111]" />
            </a>
          ) : <p className="mt-2 text-sm text-[#4a4a44]">We couldn&apos;t read this page.</p>}
        </aside>
      </div>

      {error && <p role="alert" className="mt-4 border-l-4 border-[#d6291f] bg-[#fbe9e7] px-4 py-3 text-sm font-bold text-[#7a1510]">{error}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button onClick={save} disabled={phase === "saving"} className={solid}>{phase === "saving" ? "Saving…" : "Save as a private draft"}</button>
        <button onClick={() => { if (!dirty || confirm("Convert again? Your edits to this note will be lost.")) void start(); }} disabled={phase === "saving"} className={btn}>Convert again</button>
      </div>
    </section>
  );
}
