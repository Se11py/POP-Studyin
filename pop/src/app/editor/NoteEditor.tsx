"use client";

import React, { useEffect, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Highlight from "@tiptap/extension-highlight";
import { Node, mergeAttributes } from "@tiptap/core";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough, List, ListOrdered, Quote, Heading2, Heading3,
  Undo2, Redo2, Lightbulb, FileCheck, MessageSquare, Check, Trash2, Highlighter,
} from "lucide-react";

/** The yellow "examiner insight" box. Notes imported before this editor existed keep their text but lose the box styling. */
const Insight = Node.create({
  name: "insight",
  group: "block",
  content: "block+",
  defining: true,
  parseHTML: () => [{ tag: "div[data-insight]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-insight": "" }), 0],
});

const tool = "flex h-9 w-9 items-center justify-center text-[#111] hover:bg-[#ebe7da] disabled:opacity-30 data-[on=true]:bg-[#111] data-[on=true]:text-white";

type Props = { docId: string; fallbackHtml: string; onToast: (m: string) => void; onDirtyChange?: (dirty: boolean) => void };

export default function NoteEditor({ docId, fallbackHtml, onToast, onDirtyChange }: Props) {
  const saved = useQuery(api.notes.getDraft, { docId });
  const comments = useQuery(api.notes.listComments, { docId });
  const saveDraft = useMutation(api.notes.saveDraft);
  const addComment = useMutation(api.notes.addComment);
  const setStatus = useMutation(api.notes.setStatus);
  const deleteComment = useMutation(api.notes.deleteComment);

  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [selection, setSelection] = useState("");
  const [mode, setMode] = useState<"comment" | "suggestion" | null>(null);
  const [body, setBody] = useState("");
  const [replacement, setReplacement] = useState("");
  const [showResolved, setShowResolved] = useState(false);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] } }),
      Placeholder.configure({ placeholder: "Start writing the note…" }),
      Highlight,
      Insight,
    ],
    content: "",
    editorProps: {
      attributes: {
        "aria-label": "Note content",
        class: "note-prose min-h-[320px] max-w-[72ch] text-[15px] leading-relaxed text-[#111] outline-none",
      },
    },
    onUpdate: () => setDirty(true),
    onSelectionUpdate: ({ editor: e }) => {
      const { from, to } = e.state.selection;
      setSelection(from === to ? "" : e.state.doc.textBetween(from, to, " ").slice(0, 500));
    },
  });

  // Load once the saved draft query has answered: the saved draft wins over the imported text.
  useEffect(() => {
    if (!editor || saved === undefined || loaded) return;
    editor.commands.setContent(saved?.html ?? fallbackHtml, { emitUpdate: false });
    setLoaded(true);
    setDirty(false);
  }, [editor, saved, fallbackHtml, loaded]);

  useEffect(() => { onDirtyChange?.(dirty); return () => onDirtyChange?.(false); }, [dirty, onDirtyChange]);

  // Warn before leaving with unsaved edits
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const fail = (e: unknown) => onToast(e instanceof Error ? e.message.replace(/^.*Uncaught Error: /, "").split("\n")[0] : "Something went wrong.");

  const save = async () => {
    if (!editor) return;
    setSaving(true);
    try {
      await saveDraft({ docId, html: editor.getHTML() });
      setDirty(false);
      onToast("Saved as a draft for proofreading. The live note is unchanged until a proofreader publishes it.");
    } catch (e) { fail(e); } finally { setSaving(false); }
  };

  const submitComment = async () => {
    if (!mode || !selection) return;
    try {
      await addComment({ docId, kind: mode, quote: selection, body, replacement: mode === "suggestion" ? replacement : undefined });
      setMode(null); setBody(""); setReplacement("");
    } catch (e) { fail(e); }
  };

  const accept = async (c: { _id: Id<"noteComments">; quote: string; replacement?: string }) => {
    if (!editor) return;
    let range: { from: number; to: number } | null = null;
    editor.state.doc.descendants((node, pos) => {
      if (range || !node.isText || !node.text) return;
      const i = node.text.indexOf(c.quote);
      if (i >= 0) range = { from: pos + i, to: pos + i + c.quote.length };
    });
    if (!range) { onToast("That passage has changed or spans formatting, so it can't be replaced automatically. Edit it by hand and resolve the suggestion."); return; }
    const r = range as { from: number; to: number };
    editor.chain().focus().insertContentAt(r, c.replacement ?? "").run();
    try { await setStatus({ commentId: c._id, status: "accepted" }); } catch (e) { fail(e); }
  };

  const open = (comments ?? []).filter((c) => c.status === "open");
  const closed = (comments ?? []).filter((c) => c.status !== "open");
  const on = (name: string, attrs?: Record<string, unknown>) => (editor?.isActive(name, attrs) ? "true" : "false");
  const insertInsight = () => editor?.chain().focus().insertContent({ type: "insight", content: [{ type: "paragraph", content: [{ type: "text", text: "Examiner insight: " }] }] }).run();

  return (
    <div className="border border-t-0 border-[#d9d4c4] bg-white">
      <div className="flex flex-wrap items-center gap-1 border-b border-[#d9d4c4] bg-[#faf8f1] p-2" role="toolbar" aria-label="Formatting">
        <button type="button" onClick={() => editor?.chain().focus().toggleBold().run()} data-on={on("bold")} className={tool} title="Bold" aria-label="Bold"><Bold size={16} /></button>
        <button type="button" onClick={() => editor?.chain().focus().toggleItalic().run()} data-on={on("italic")} className={tool} title="Italic" aria-label="Italic"><Italic size={16} /></button>
        <button type="button" onClick={() => editor?.chain().focus().toggleUnderline().run()} data-on={on("underline")} className={tool} title="Underline" aria-label="Underline"><UnderlineIcon size={16} /></button>
        <button type="button" onClick={() => editor?.chain().focus().toggleStrike().run()} data-on={on("strike")} className={tool} title="Strikethrough" aria-label="Strikethrough"><Strikethrough size={16} /></button>
        <button type="button" onClick={() => editor?.chain().focus().toggleHighlight().run()} data-on={on("highlight")} className={tool} title="Highlight" aria-label="Highlight"><Highlighter size={16} /></button>
        <span className="mx-1 h-5 w-px bg-[#d9d4c4]" aria-hidden />
        <button type="button" onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()} data-on={on("heading", { level: 2 })} className={tool} title="Heading" aria-label="Heading"><Heading2 size={16} /></button>
        <button type="button" onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()} data-on={on("heading", { level: 3 })} className={tool} title="Subheading" aria-label="Subheading"><Heading3 size={16} /></button>
        <button type="button" onClick={() => editor?.chain().focus().toggleBulletList().run()} data-on={on("bulletList")} className={tool} title="Bullet list" aria-label="Bullet list"><List size={16} /></button>
        <button type="button" onClick={() => editor?.chain().focus().toggleOrderedList().run()} data-on={on("orderedList")} className={tool} title="Numbered list" aria-label="Numbered list"><ListOrdered size={16} /></button>
        <button type="button" onClick={() => editor?.chain().focus().toggleBlockquote().run()} data-on={on("blockquote")} className={tool} title="Quote" aria-label="Quote"><Quote size={16} /></button>
        <span className="mx-1 h-5 w-px bg-[#d9d4c4]" aria-hidden />
        <button type="button" onClick={() => editor?.chain().focus().undo().run()} disabled={!editor?.can().undo()} className={tool} title="Undo" aria-label="Undo"><Undo2 size={16} /></button>
        <button type="button" onClick={() => editor?.chain().focus().redo().run()} disabled={!editor?.can().redo()} className={tool} title="Redo" aria-label="Redo"><Redo2 size={16} /></button>
        <button type="button" onClick={insertInsight} className="ml-auto flex h-9 items-center gap-1.5 bg-[#111] px-4 text-sm font-bold text-white hover:bg-[#1c3bff]"><Lightbulb size={14} />Examiner insight box</button>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="max-h-[60vh] min-h-[360px] overflow-y-auto p-[clamp(20px,2.4vw,40px)]">
          {loaded ? <EditorContent editor={editor} /> : <p className="text-sm text-[#4a4a44]">Loading the note…</p>}
        </div>

        <aside className="border-t border-[#d9d4c4] bg-[#faf8f1] p-4 lg:border-l lg:border-t-0" aria-label="Comments and suggestions">
          <h3 className="flex items-center gap-2 text-sm font-bold"><MessageSquare size={14} />Comments and suggestions</h3>

          {mode ? (
            <div className="mt-3 border border-[#d9d4c4] bg-white p-3">
              <p className="text-xs text-[#4a4a44]">On: <q className="text-[#111]">{selection.length > 90 ? selection.slice(0, 90) + "…" : selection}</q></p>
              {mode === "suggestion" && (
                <label className="mt-2 block text-xs font-bold">Replace with
                  <textarea value={replacement} onChange={(e) => setReplacement(e.target.value)} rows={2} maxLength={1000} className="mt-1 w-full border border-[#d9d4c4] p-2 text-sm font-normal" />
                </label>
              )}
              <label className="mt-2 block text-xs font-bold">{mode === "suggestion" ? "Why (optional)" : "Comment"}
                <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={1000} className="mt-1 w-full border border-[#d9d4c4] p-2 text-sm font-normal" />
              </label>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={submitComment} className="h-8 bg-[#111] px-3 text-xs font-bold text-white hover:bg-[#1c3bff]">Post</button>
                <button type="button" onClick={() => setMode(null)} className="h-8 px-3 text-xs font-bold hover:bg-[#ebe7da]">Cancel</button>
              </div>
            </div>
          ) : (
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={!selection} onClick={() => setMode("comment")} className="h-8 border border-[#111] px-3 text-xs font-bold hover:bg-[#111] hover:text-white disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[#111]">Comment</button>
              <button type="button" disabled={!selection} onClick={() => { setMode("suggestion"); setReplacement(selection); }} className="h-8 border border-[#111] px-3 text-xs font-bold hover:bg-[#111] hover:text-white disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[#111]">Suggest change</button>
            </div>
          )}
          {!selection && !mode && <p className="mt-2 text-xs text-[#4a4a44]">Select a passage in the note to comment on it or suggest a rewrite.</p>}

          <ul className="mt-4 space-y-3">
            {comments === undefined && <li className="text-xs text-[#4a4a44]">Loading…</li>}
            {comments && open.length === 0 && <li className="text-xs text-[#4a4a44]">Nothing open on this note.</li>}
            {open.map((c) => (
              <li key={c._id} className="border border-[#d9d4c4] bg-white p-3 text-sm">
                <p className="text-xs text-[#4a4a44]"><b className="text-[#111]">{c.authorName}</b> · {c.kind === "suggestion" ? "suggests" : "comments"} on <q>{c.quote.length > 70 ? c.quote.slice(0, 70) + "…" : c.quote}</q></p>
                {c.kind === "suggestion" && <p className="mt-1 border-l-4 border-[#1c3bff] pl-2">{c.replacement || <i>(delete this passage)</i>}</p>}
                {c.body && <p className="mt-1">{c.body}</p>}
                <div className="mt-2 flex flex-wrap gap-1">
                  {c.kind === "suggestion" && <button type="button" onClick={() => accept(c)} className="flex h-7 items-center gap-1 bg-[#111] px-2 text-xs font-bold text-white hover:bg-[#1c3bff]"><Check size={12} />Accept</button>}
                  <button type="button" onClick={() => setStatus({ commentId: c._id, status: "resolved" }).catch(fail)} className="h-7 px-2 text-xs font-bold hover:bg-[#ebe7da]">Resolve</button>
                  <button type="button" onClick={() => deleteComment({ commentId: c._id }).catch(fail)} className="flex h-7 items-center px-2 text-xs hover:bg-[#ebe7da]" aria-label="Delete (your own only)" title="Delete (your own only)"><Trash2 size={12} /></button>
                </div>
              </li>
            ))}
          </ul>
          {closed.length > 0 && (
            <button type="button" onClick={() => setShowResolved((s) => !s)} className="mt-3 text-xs font-bold underline">{showResolved ? "Hide" : "Show"} {closed.length} closed</button>
          )}
          {showResolved && (
            <ul className="mt-2 space-y-2">
              {closed.map((c) => (
                <li key={c._id} className="text-xs text-[#4a4a44]"><b>{c.authorName}</b> · {c.status} · <q>{c.quote.slice(0, 50)}</q>
                  <button type="button" onClick={() => setStatus({ commentId: c._id, status: "open" }).catch(fail)} className="ml-2 underline">Reopen</button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#d9d4c4] bg-[#faf8f1] p-3">
        <span className="text-sm text-[#4a4a44]">{dirty ? "Unsaved changes." : saved ? `Draft last saved by ${saved.author}, ${new Date(saved.updatedAt).toLocaleString()}.` : "No saved draft yet. Showing the live note."}</span>
        <button type="button" onClick={save} disabled={saving || !dirty} className="flex h-10 items-center gap-2 bg-[#111] px-6 text-sm font-bold text-white hover:bg-[#1c3bff] disabled:opacity-40"><FileCheck size={15} />{saving ? "Saving…" : "Save draft"}</button>
      </div>
    </div>
  );
}
