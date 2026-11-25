"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import EditorShell from "./EditorShell";
import { INITIAL_DOCUMENTS, SUBJECT_COURSES } from "./data";

const label = "text-[11px] font-bold uppercase tracking-wide text-[#8d8978]";
const h2 = "border-b-2 border-[#111] pb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#1c3bff]";

export default function EditorLibraryPage() {
  const [subject, setSubject] = useState("All");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const courses = useMemo(
    () => SUBJECT_COURSES.map((c) => {
      const docs = INITIAL_DOCUMENTS.filter((d) => d.subject === c.subject);
      return { ...c, docs, waiting: docs.filter((d) => d.status === "pending_proofread").length, minutes: docs.reduce((s, d) => s + d.estimatedMinutes, 0) };
    }),
    [],
  );
  const slugFor = (s: string) => courses.find((c) => c.subject === s)?.slug ?? "";

  const queue = INITIAL_DOCUMENTS.filter((d) => d.status === "pending_proofread" && d.pendingDraft)
    .filter((d) => subject === "All" || d.subject === subject)
    .filter((d) => !q || d.title.toLowerCase().includes(q) || d.pendingDraft!.author.toLowerCase().includes(q) || d.subject.toLowerCase().includes(q));
  const shown = courses.filter((c) => (subject === "All" || c.subject === subject) && (!q || c.title.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)));

  const total = INITIAL_DOCUMENTS.length;
  const waiting = INITIAL_DOCUMENTS.filter((d) => d.status === "pending_proofread").length;

  return (
    <EditorShell>
      <h1 className="mt-[clamp(20px,4vh,44px)] text-[clamp(44px,5vw,88px)] font-bold leading-none tracking-[-0.04em]">Proofreading queue.</h1>
      <div className="mt-2 border-t-[4px] border-[#111]" />

      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3 pt-4">
        <p className="text-[clamp(15px,1.2vw,19px)] font-bold tabular-nums"><span className="text-[#1c3bff]">{waiting}</span> waiting for review · {total - waiting} published · {total} notes</p>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search a note, author or subject"
          aria-label="Search notes"
          className="w-full border-b border-[#111] bg-transparent py-2 text-[clamp(14px,1.1vw,17px)] outline-none placeholder:text-[#8d8978] sm:w-[min(100%,340px)]"
        />
      </div>
      <p className="mt-3"><Link href="/editor/import" className="inline-flex h-10 items-center border-2 border-[#111] px-5 text-sm font-bold hover:bg-[#111] hover:text-white">Import notes from a PDF →</Link></p>
      <p className="mt-3 max-w-[70ch] text-sm text-[#4a4a44]">These are sample documents. Approving or editing works on this page only and is lost when you close the tab; nothing is written back to the notes or Notion yet.</p>

      <div className="mt-4 flex flex-wrap gap-x-7 gap-y-1" role="group" aria-label="Filter by subject">
        {["All", ...courses.map((c) => c.subject)].map((s) => (
          <button key={s} aria-pressed={subject === s} onClick={() => setSubject(s)}
            className={`border-b-2 pb-2 text-[clamp(15px,1.15vw,19px)] font-bold transition-colors ${subject === s ? "border-[#111]" : "border-transparent text-[#a9a493] hover:text-[#111]"}`}>
            {s === "All" ? "All subjects" : s}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-x-14 gap-y-10 lg:grid-cols-[1.5fr_1fr]">
        <section aria-labelledby="queue-h">
          <h2 id="queue-h" className={h2}>Waiting for review ({queue.length})</h2>
          {queue.length === 0 && <p className="py-5 text-[#4a4a44]">{q || subject !== "All" ? "Nothing matches." : "Nothing waiting. Every note is proofread."}</p>}
          {queue.map((d) => (
            <Link key={d.id} href={`/editor/${slugFor(d.subject)}?doc=${d.id}`} className="group block border-b border-[#d9d4c4] py-[clamp(12px,1.8vh,20px)] hover:bg-[#ece8da]">
              <div className="flex items-start justify-between gap-6">
                <div className="min-w-0">
                  <p className={label}>{d.subject} · {d.level}</p>
                  <h3 className="mt-0.5 text-[clamp(19px,1.6vw,26px)] font-bold leading-tight tracking-[-0.02em]">{d.title}</h3>
                  <p className="mt-1.5 max-w-[62ch] text-[clamp(13px,1vw,15px)] leading-snug text-[#4a4a44]">
                    <b className="text-[#111]">{d.pendingDraft!.author}</b>, {d.pendingDraft!.authorSchool}: {d.pendingDraft!.summary}
                  </p>
                  <p className="mt-1 text-xs text-[#8d8978]">Submitted {d.pendingDraft!.submittedAt}</p>
                </div>
                <span className="shrink-0 pt-1 text-sm font-bold text-[#1c3bff] group-hover:underline">Review →</span>
              </div>
            </Link>
          ))}
        </section>

        <section aria-labelledby="subj-h">
          <h2 id="subj-h" className={h2}>Subjects</h2>
          {shown.length === 0 && <p className="py-5 text-[#4a4a44]">Nothing matches.</p>}
          {shown.map((c) => (
            <div key={c.slug} className="border-b border-[#d9d4c4] py-[clamp(12px,1.8vh,20px)]">
              <h3 className="text-[clamp(19px,1.6vw,26px)] font-bold leading-tight tracking-[-0.02em]">{c.title}</h3>
              <p className="mt-1 text-[clamp(13px,1vw,15px)] text-[#4a4a44]">
                {c.docs.length} notes · {c.minutes} min of reading · {c.waiting ? <b className="text-[#111]">{c.waiting} to review</b> : "all proofread"}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
                <Link href={`/editor/${c.slug}`} className="inline-flex h-10 items-center bg-[#111] px-6 text-sm font-bold text-white hover:bg-[#1c3bff]">Open workbench →</Link>
                <a href={c.notionUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-[#1c3bff] underline underline-offset-4">Open in Notion<span className="sr-only"> (opens in a new tab)</span> ↗</a>
              </div>
            </div>
          ))}
        </section>
      </div>
    </EditorShell>
  );
}
