"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import EditorShell from "../EditorShell";
import {
  ExternalLink,
  FileCheck, ChevronRight, Paperclip, File, Video, Link2, Database
} from "lucide-react";
import { INITIAL_DOCUMENTS, SUBJECT_COURSES, type SyllabusResource } from "../data";
import posthog from "posthog-js";
import NoteEditor from "../NoteEditor";

const posthogConfigured = Boolean(
  process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN && process.env.NEXT_PUBLIC_POSTHOG_HOST,
);

const getResourceIcon = (type: SyllabusResource["type"]) => {
  if (type === "pdf") return File;
  if (type === "video") return Video;
  if (type === "link") return Link2;
  if (type === "database") return Database;
  return FileCheck; // sub_page
};

export default function SubjectWorkbenchPage() {
  const params = useParams();
  const slug = params.slug as string;

  useUser();

  const course = useMemo(() => SUBJECT_COURSES.find((c) => c.slug === slug), [slug]);

  const [documents, setDocuments] = useState(() =>
    INITIAL_DOCUMENTS.filter((d) => d.subject === course?.subject)
  );

  const [selectedDocId, setSelectedDocId] = useState<string>(documents[0]?.id || "");
  const [activeTab, setActiveTab] = useState<"read" | "compare" | "edit">("read");
  const [noteQuery, setNoteQuery] = useState("");
  const dirtyRef = useRef(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [expandedResourceIds, setExpandedResourceIds] = useState<Set<string>>(new Set());

  const toggleResourceExpand = (docId: string) => {
    setExpandedResourceIds((prev) => {
      const next = new Set(prev);
      if (next.has(docId)) {
        next.delete(docId);
      } else {
        next.add(docId);
      }
      return next;
    });
  };

  /** Edits in the Edit tab are lost when you leave it, so ask first. */
  const okToLeave = () => !dirtyRef.current || window.confirm("You have unsaved edits in this note. Leave without saving?");
  const goTab = (tab: "read" | "compare" | "edit") => {
    if (tab !== activeTab && !okToLeave()) return;
    dirtyRef.current = false;
    setActiveTab(tab);
  };

  const handleSelectDoc = (doc: (typeof documents)[number]) => {
    if (doc.id !== selectedDocId && !okToLeave()) return;
    dirtyRef.current = false;
    setSelectedDocId(doc.id);
    if (doc.resources && doc.resources.length > 0) {
      setExpandedResourceIds((prev) => new Set(prev).add(doc.id));
    }
    // "Compare" only exists for docs with a pending draft — fall back to Live view otherwise
    setActiveTab((prev) => (prev === "compare" && !doc.pendingDraft ? "read" : prev));
  };

  // The queue links here with ?doc=<id>
  React.useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("doc");
    const doc = id ? documents.find((d) => d.id === id) : undefined;
    if (!doc) return;
    const tab = new URLSearchParams(window.location.search).get("tab");
    const t = setTimeout(() => {
      setSelectedDocId(doc.id);
      if (tab === "edit") setActiveTab("edit");
      else if (tab === "compare" && doc.pendingDraft) setActiveTab("compare");
      else if (!tab && doc.pendingDraft) setActiveTab("compare");
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const currentDoc = useMemo(() => {
    return documents.find((doc) => doc.id === selectedDocId) || documents[0];
  }, [documents, selectedDocId]);

  // Keep the address bar in step so refresh, back and shared links land on the same note and tab
  React.useEffect(() => {
    if (!currentDoc) return;
    const url = new URL(window.location.href);
    url.searchParams.set("doc", currentDoc.id);
    url.searchParams.set("tab", activeTab);
    window.history.replaceState(null, "", url);
  }, [currentDoc, activeTab]);

  const visibleDocs = useMemo(() => {
    const q = noteQuery.trim().toLowerCase();
    return q ? documents.filter((d) => d.title.toLowerCase().includes(q) || d.code.toLowerCase().includes(q)) : documents;
  }, [documents, noteQuery]);
  const docIndex = currentDoc ? documents.findIndex((d) => d.id === currentDoc.id) : -1;
  const prevDoc = docIndex > 0 ? documents[docIndex - 1] : null;
  const nextDoc = docIndex >= 0 && docIndex < documents.length - 1 ? documents[docIndex + 1] : null;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleApproveDraft = (docId: string) => {
    setDocuments((prev) =>
      prev.map((doc) => {
        if (doc.id === docId && doc.draftHtml) {
          return {
            ...doc,
            publishedHtml: doc.draftHtml,
            draftHtml: null,
            pendingDraft: null,
            status: "published",
            lastEditedBy: doc.pendingDraft?.author || doc.lastEditedBy,
            lastEditedAt: "Just now"
          };
        }
        return doc;
      })
    );
    if (posthogConfigured && currentDoc) {
      posthog.capture("editor_draft_approved", {
        subject: currentDoc.subject,
      });
    }
    showToast("Draft approved. It stays in this tab only: nothing is written to the notes or Notion yet.");
    setActiveTab("read");
  };

  if (!course) {
    return (
      <EditorShell>
        <h1 className="mt-[clamp(20px,4vh,44px)] text-[clamp(36px,4vw,64px)] font-bold leading-none tracking-[-0.04em]">Subject not found.</h1>
        <div className="mt-2 border-t-[4px] border-[#111]" />
        <p className="py-5 text-[#4a4a44]">There is no workspace called &ldquo;{slug}&rdquo;.</p>
        <Link href="/editor" className="inline-flex h-10 items-center bg-[#111] px-6 text-sm font-bold text-white hover:bg-[#1c3bff]">← Back to the queue</Link>
      </EditorShell>
    );
  }

  const pendingCount = documents.filter((d) => d.status === "pending_proofread").length;
  const totalMinutes = documents.reduce((sum, d) => sum + d.estimatedMinutes, 0);
  const lbl = "text-[11px] font-bold uppercase tracking-wide text-[#8d8978]";
  const tabCls = (on: boolean) => `border-b-2 pb-2 pt-3 text-[15px] font-bold transition-colors ${on ? "border-[#111] text-[#111]" : "border-transparent text-[#a9a493] hover:text-[#111]"}`;

  return (
    <EditorShell crumbs={[{ label: course.title }]}>
      {toastMessage && (
        <div role="status" className="fixed bottom-5 left-5 z-50 max-w-[min(92vw,460px)] bg-[#111] px-5 py-3 text-sm font-bold text-white">{toastMessage}</div>
      )}

      <h1 className="mt-[clamp(16px,3vh,32px)] text-[clamp(34px,3.8vw,64px)] font-bold leading-none tracking-[-0.04em]">{course.title}</h1>
      <div className="mt-2 border-t-[4px] border-[#111]" />
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1" role="group" aria-label="Switch subject">
        <Link href="/editor" className="text-sm font-bold text-[#1c3bff] underline underline-offset-4">← All subjects and queue</Link>
        {SUBJECT_COURSES.filter((c) => c.slug !== course.slug).map((c) => (
          <Link key={c.slug} href={`/editor/${c.slug}`} onClick={(e) => { if (!okToLeave()) e.preventDefault(); }} className="text-sm font-bold text-[#4a4a44] hover:text-[#111]">{c.subject}</Link>
        ))}
      </div>
      <p className="pt-3 text-sm font-bold tabular-nums">
        {documents.length} notes · {totalMinutes} min of reading · {pendingCount ? <span className="text-[#1c3bff]">{pendingCount} to review</span> : "all proofread"}
        <span className="font-normal text-[#4a4a44]"> · Sample documents; changes last until you close this tab.</span>
      </p>

      {currentDoc ? (
        <div className="mt-5 grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(260px,340px)_1fr]">
          {/* Note list */}
          <nav aria-label="Syllabus notes" className="lg:sticky lg:top-4">
            <h2 className="border-b-2 border-[#111] pb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#1c3bff]">Notes ({documents.length})</h2>
            {documents.length > 6 && (
              <input value={noteQuery} onChange={(e) => setNoteQuery(e.target.value)} placeholder="Find a note" aria-label="Find a note" className="mt-2 w-full border-b border-[#111] bg-transparent py-1.5 text-sm outline-none placeholder:text-[#8d8978]" />
            )}
            <div className="max-h-[70vh] overflow-y-auto">
              {visibleDocs.length === 0 && <p className="py-3 text-sm text-[#4a4a44]">No note matches.</p>}
              {visibleDocs.map((doc) => {
                const isSelected = doc.id === currentDoc.id;
                const hasResources = !!doc.resources && doc.resources.length > 0;
                const isExpanded = expandedResourceIds.has(doc.id);
                return (
                  <div key={doc.id} className="border-b border-[#d9d4c4]">
                    <div className={`flex items-start gap-1 ${isSelected ? "bg-[#ece8da]" : ""}`}>
                      {hasResources ? (
                        <button onClick={() => toggleResourceExpand(doc.id)} aria-expanded={isExpanded} aria-label={`${isExpanded ? "Hide" : "Show"} resources for ${doc.title}`} className="mt-2.5 shrink-0 p-1 text-[#8d8978] hover:text-[#111]">
                          <ChevronRight size={14} className={`transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                        </button>
                      ) : <span className="w-[26px] shrink-0" />}
                      <button onClick={() => handleSelectDoc(doc)} aria-current={isSelected ? "true" : undefined} className="min-w-0 flex-1 py-2.5 pr-2 text-left">
                        <span className={`block text-[15px] leading-snug ${isSelected ? "font-bold" : "font-medium"}`}>{doc.title}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#4a4a44]">
                          {doc.status === "pending_proofread" && <b className="text-[#1c3bff]">To review</b>}
                          <span>{doc.level}</span>
                          <span>{doc.lastEditedAt}</span>
                          {hasResources && <span className="inline-flex items-center gap-0.5"><Paperclip size={10} />{doc.resources!.length}</span>}
                        </span>
                      </button>
                    </div>
                    {hasResources && isExpanded && (
                      <div className="mb-2 ml-[30px] border-l border-[#d9d4c4] pl-3">
                        {doc.resources!.map((resource) => {
                          const Icon = getResourceIcon(resource.type);
                          return (
                            <a key={resource.id} href={resource.url} target="_blank" rel="noopener noreferrer" className="group/r flex items-center gap-2 py-1.5 text-[13px] text-[#4a4a44] hover:text-[#1c3bff]">
                              <Icon size={13} className="shrink-0" aria-hidden />
                              <span className="flex-1 truncate">{resource.title}</span>
                              <ExternalLink size={11} className="shrink-0 opacity-0 group-hover/r:opacity-100" aria-hidden />
                              <span className="sr-only">(opens in a new tab)</span>
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </nav>

          {/* Document */}
          <section aria-label={currentDoc.title} className="min-w-0">
            <p className={lbl}>{currentDoc.subject} · {currentDoc.level} · {currentDoc.estimatedMinutes} min</p>
            <div className="mt-1 flex flex-wrap items-start justify-between gap-x-8 gap-y-2">
              <h2 className="text-[clamp(26px,2.6vw,42px)] font-bold leading-[1.05] tracking-[-0.03em]">{currentDoc.title}</h2>
              <a href={currentDoc.externalUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 pt-2 text-sm font-bold text-[#1c3bff] underline underline-offset-4">Open the Notion page<span className="sr-only"> (opens in a new tab)</span> ↗</a>
            </div>
            <p className="mt-1 text-sm text-[#4a4a44]">{currentDoc.authorSchool} · last edited by <b className="text-[#111]">{currentDoc.lastEditedBy}</b>, {currentDoc.lastEditedAt}</p>

            <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-b border-[#111]" role="tablist">
              <div className="flex gap-6">
                <button role="tab" aria-selected={activeTab === "read"} onClick={() => goTab("read")} className={tabCls(activeTab === "read")}>Live</button>
                {currentDoc.pendingDraft && (
                  <button role="tab" aria-selected={activeTab === "compare"} onClick={() => goTab("compare")} className={tabCls(activeTab === "compare")}>
                    Compare draft <span className="ml-1 text-[#1c3bff]">●</span>
                  </button>
                )}
                <button role="tab" aria-selected={activeTab === "edit"} onClick={() => goTab("edit")} className={tabCls(activeTab === "edit")}>Edit</button>
              </div>
              {currentDoc.pendingDraft && (
                <button onClick={() => handleApproveDraft(currentDoc.id)} className="mb-2 h-10 bg-[#1c3bff] px-6 text-sm font-bold text-white hover:bg-[#111]">Approve draft</button>
              )}
            </div>

            {activeTab === "read" && (
              <div className="border border-t-0 border-[#d9d4c4] bg-white p-[clamp(20px,2.4vw,40px)]">
                <div className="prose prose-blue max-w-[72ch] text-[15px] leading-relaxed text-[#111]" dangerouslySetInnerHTML={{ __html: currentDoc.publishedHtml }} />
              </div>
            )}

            {activeTab === "compare" && (
              <div className="border border-t-0 border-[#d9d4c4] bg-[#faf8f1] p-[clamp(16px,2vw,32px)]">
                {currentDoc.pendingDraft ? (
                  <>
                    <p className={lbl}>Draft from {currentDoc.pendingDraft.author}, {currentDoc.pendingDraft.authorSchool}</p>
                    <p className="mt-1 max-w-[70ch] text-[17px] font-bold leading-snug">&ldquo;{currentDoc.pendingDraft.summary}&rdquo;</p>
                    <div className="mt-5 grid gap-5 md:grid-cols-2">
                      <div className="border border-[#d9d4c4] bg-white p-5">
                        <p className={`${lbl} border-b border-[#d9d4c4] pb-2`}>Live now</p>
                        <div className="prose prose-sm mt-3 text-[#111]" dangerouslySetInnerHTML={{ __html: currentDoc.publishedHtml }} />
                      </div>
                      <div className="border-2 border-[#1c3bff] bg-white p-5">
                        <p className={`${lbl} border-b border-[#d9d4c4] pb-2 !text-[#1c3bff]`}>Proposed draft</p>
                        <div className="prose prose-sm mt-3 text-[#111]" dangerouslySetInnerHTML={{ __html: currentDoc.draftHtml || currentDoc.publishedHtml }} />
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="py-10 text-center text-[#4a4a44]">No pending draft. This note is proofread.</p>
                )}
              </div>
            )}

            {activeTab === "edit" && currentDoc && (
              <NoteEditor key={currentDoc.id} docId={currentDoc.id} fallbackHtml={currentDoc.draftHtml || currentDoc.publishedHtml} onToast={showToast} onDirtyChange={(d) => { dirtyRef.current = d; }} />
            )}

            <nav aria-label="Previous and next note" className="mt-4 flex items-start justify-between gap-4 border-t border-[#d9d4c4] pt-3 text-sm">
              {prevDoc ? <button onClick={() => handleSelectDoc(prevDoc)} className="min-w-0 text-left font-bold hover:text-[#1c3bff]"><span className="block text-[11px] uppercase tracking-wide text-[#8d8978]">← Previous</span><span className="block truncate">{prevDoc.title}</span></button> : <span />}
              {nextDoc ? <button onClick={() => handleSelectDoc(nextDoc)} className="min-w-0 text-right font-bold hover:text-[#1c3bff]"><span className="block text-[11px] uppercase tracking-wide text-[#8d8978]">Next →</span><span className="block truncate">{nextDoc.title}</span></button> : <span />}
            </nav>
          </section>
        </div>
      ) : (
        <p className="py-10 text-[#4a4a44]">No notes in this subject yet.</p>
      )}
    </EditorShell>
  );
}
