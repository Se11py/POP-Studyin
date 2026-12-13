"use client";

import { useEffect } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Highlight from "@tiptap/extension-highlight";
import type { JSONContent } from "@tiptap/core";
import { Bold, Italic, List, ListOrdered, Heading2, Heading3, Highlighter, Sigma, SquareFunction, Undo2, Redo2 } from "lucide-react";
import { Diagram, MathBlock, MathInline } from "./extensions";

const tool = "flex h-9 w-9 items-center justify-center text-[#111] hover:bg-[#ebe7da] disabled:opacity-30 data-[on=true]:bg-[#111] data-[on=true]:text-white";

function B({ on, label, onClick, children, disabled }: { on?: boolean; label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  // onMouseDown keeps the editor's selection while the toolbar is clicked.
  return <button type="button" className={tool} data-on={on ? "true" : "false"} aria-label={label} title={label} aria-pressed={on} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</button>;
}

/** Rich-text editor for an imported note. The parent owns saving: it reads the editor handed to `onReady`. */
export default function ImportEditor({ initial, onReady, onChange }: {
  initial: JSONContent;
  onReady: (editor: Editor) => void;
  onChange?: () => void;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true, // keeps the toolbar's active states in step with the cursor
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] } }),
      Placeholder.configure({ placeholder: "Your notes…" }),
      Highlight,
      MathInline,
      MathBlock,
      Diagram,
    ],
    content: initial,
    editorProps: {
      attributes: {
        "aria-label": "Imported note",
        class: "note-prose min-h-[320px] text-[15px] leading-relaxed text-[#111] outline-none",
      },
    },
    onUpdate: () => onChange?.(),
  });

  useEffect(() => { if (editor) onReady(editor); }, [editor, onReady]);

  if (!editor) return <p className="text-sm text-[#4a4a44]">Loading the editor…</p>;
  const c = () => editor.chain().focus();

  return (
    <div>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-2 border-[#111] bg-[#f4f1e8] p-1" role="toolbar" aria-label="Formatting">
        <B label="Bold" on={editor.isActive("bold")} onClick={() => c().toggleBold().run()}><Bold size={16} /></B>
        <B label="Italic" on={editor.isActive("italic")} onClick={() => c().toggleItalic().run()}><Italic size={16} /></B>
        <B label="Highlight" on={editor.isActive("highlight")} onClick={() => c().toggleHighlight().run()}><Highlighter size={16} /></B>
        <span className="mx-1 h-6 w-px bg-[#d9d4c4]" aria-hidden />
        <B label="Heading" on={editor.isActive("heading", { level: 2 })} onClick={() => c().toggleHeading({ level: 2 }).run()}><Heading2 size={16} /></B>
        <B label="Subheading" on={editor.isActive("heading", { level: 3 })} onClick={() => c().toggleHeading({ level: 3 }).run()}><Heading3 size={16} /></B>
        <B label="Bullet list" on={editor.isActive("bulletList")} onClick={() => c().toggleBulletList().run()}><List size={16} /></B>
        <B label="Numbered list" on={editor.isActive("orderedList")} onClick={() => c().toggleOrderedList().run()}><ListOrdered size={16} /></B>
        <span className="mx-1 h-6 w-px bg-[#d9d4c4]" aria-hidden />
        <B label="Insert maths in the line" onClick={() => c().insertContent({ type: "mathInline", attrs: { latex: "" } }).run()}><Sigma size={16} /></B>
        <B label="Insert equation" onClick={() => c().insertContent({ type: "mathBlock", attrs: { latex: "" } }).run()}><SquareFunction size={16} /></B>
        <span className="mx-1 h-6 w-px bg-[#d9d4c4]" aria-hidden />
        <B label="Undo" disabled={!editor.can().undo()} onClick={() => c().undo().run()}><Undo2 size={16} /></B>
        <B label="Redo" disabled={!editor.can().redo()} onClick={() => c().redo().run()}><Redo2 size={16} /></B>
      </div>
      <div className="border-2 border-t-0 border-[#111] bg-white px-6 py-5">
        <EditorContent editor={editor} />
      </div>
      <p className="mt-2 text-xs text-[#8d8978]">Click an equation to edit it as LaTeX. Drag a diagram to move it, or select it and press Delete.</p>
    </div>
  );
}
