"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { Editor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import EditorShell from "../../EditorShell";
import ImportEditor from "../ImportEditor";
import { DiagramContext, type DiagramStore } from "../extensions";
import { diagramNodes, firstHeading, toDoc } from "../noteDoc";

const solid = "inline-flex h-11 items-center bg-[#111] px-7 text-sm font-bold text-white hover:bg-[#1c3bff] disabled:cursor-not-allowed disabled:opacity-40";

/** A saved import: a private, standalone draft that only its author can open and edit. */
export default function ImportedNotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const note = useQuery(api.notes.getImport, { id: id as Id<"noteImports"> });
  const updateImport = useMutation(api.notes.updateImport);

  const editorRef = useRef<Editor | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");

  // Build the starting document once; later query updates (after our own save) must not reset the editor.
  const [initial, setInitial] = useState<JSONContent | null>(null);
  useEffect(() => {
    if (!note || initial) return;
    if (note.doc) {
      try { setInitial(JSON.parse(note.doc) as JSONContent); return; } catch { /* fall through */ }
    }
    // Drafts saved before the editor existed: rebuild from the flat block list.
    const doc = toDoc([(note.legacyBlocks ?? []).map((b) => ({ kind: b.kind, text: b.text }))]);
    let i = 0;
    const stored = (note.legacyBlocks ?? []).filter((b) => b.kind === "diagram");
    for (const d of diagramNodes(doc)) d.attrs = { ...d.attrs, localId: null, storageId: stored[i++]?.storageId ?? null };
    setInitial(doc);
  }, [note, initial]);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const store = useMemo<DiagramStore>(() => ({ versions: {}, urls: note?.urls ?? {} }), [note?.urls]);
  const onReady = useCallback((e: Editor) => { editorRef.current = e; }, []);

  const save = async () => {
    const editor = editorRef.current;
    if (!editor || !note) return;
    setSaving(true); setStatus("");
    try {
      const doc = editor.getJSON();
      const imageIds = diagramNodes(doc).flatMap((n) => (n.attrs?.storageId ? [n.attrs.storageId as Id<"_storage">] : []));
      await updateImport({ id: id as Id<"noteImports">, title: firstHeading(doc) || note.title, doc: JSON.stringify(doc), imageIds });
      setDirty(false);
      setStatus("Saved.");
    } catch {
      setStatus("We couldn't save that. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <EditorShell crumbs={[{ label: "Import notes", href: "/editor/import" }, { label: "Your draft" }]}>
      {note === undefined ? (
        <p className="mt-8 text-sm text-[#4a4a44]">Loading…</p>
      ) : note === null ? (
        <div className="mt-8">
          <p className="text-sm font-bold">We couldn&apos;t find that draft. It may belong to someone else.</p>
          <Link href="/editor/import" className="mt-3 inline-block text-sm font-bold text-[#1c3bff] underline">Import notes</Link>
        </div>
      ) : (
        <div className="mt-6 max-w-[860px]">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#8d8978]">Private test draft · {note.topicName || "No topic"} · not linked to any POP note</p>
          <h1 className="mt-1 text-[clamp(28px,3.4vw,48px)] font-bold leading-[1] tracking-[-0.03em]">{note.title}</h1>
          <div className="mt-6">
            {initial && (
              <DiagramContext.Provider value={store}>
                <ImportEditor initial={initial} onReady={onReady} onChange={() => { setDirty(true); setStatus(""); }} />
              </DiagramContext.Provider>
            )}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button onClick={save} disabled={saving || !dirty} className={solid}>{saving ? "Saving…" : "Save changes"}</button>
            <span role="status" className="text-sm text-[#4a4a44]">
              {status || (dirty ? "Unsaved changes." : `Last saved ${new Date(note.updatedAt).toLocaleString()}.`)}
            </span>
          </div>
        </div>
      )}
    </EditorShell>
  );
}
