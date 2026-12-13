"use client";

import { useRef, useState } from "react";
import EditorShell from "../EditorShell";
import { openPdf, toBlob } from "./pdf";
import Convert from "./Convert";

interface Result {
  isStudyNotes: boolean;
  subject: string;
  qualification: string;
  topicName: string;
  matched: { id: string; subject: string; code: string; name: string } | null;
  confidence: number;
  confident: boolean;
  coversMultiple: boolean;
  evidence: string[];
  alternatives: { topic: { id: string; subject: string; code: string; name: string }; reason: string }[];
  handwrittenOrScanned: boolean;
}

const MAX_PAGES_SENT = 3;
const MAX_EDGE = 1100;

// Render a few evenly spaced pages to JPEG in the browser, so only small images (not the whole PDF) are sent.
async function samplePages(file: File): Promise<Blob[]> {
  const pdf = await openPdf(file);
  try {
    const n = pdf.numPages;
    const count = Math.min(MAX_PAGES_SENT, n);
    const wanted = count === 1 ? [1] : Array.from({ length: count }, (_, i) => Math.round(1 + (i * (n - 1)) / (count - 1)));
    const out: Blob[] = [];
    for (const num of [...new Set(wanted)]) {
      const blob = await toBlob(await pdf.render(num, MAX_EDGE));
      if (blob) out.push(blob);
    }
    return out;
  } finally {
    pdf.destroy();
  }
}

const label = "text-[11px] font-bold uppercase tracking-wide text-[#8d8978]";
const h2 = "border-b-2 border-[#111] pb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#1c3bff]";

export default function ImportNotesPage() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);

  const pick = (f: File | null) => {
    setResult(null); setConfirmed(null); setError("");
    if (f && f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) { setFile(null); setError("Choose a PDF file."); return; }
    if (f && f.size > 10 * 1024 * 1024) { setFile(null); setError("That PDF is over 10 MB."); return; }
    setFile(f);
  };

  const identify = async () => {
    if (!file || busy) return;
    setBusy(true); setError(""); setResult(null); setConfirmed(null);
    try {
      let pages: Blob[];
      try {
        pages = await samplePages(file);
      } catch {
        setError("We couldn't open that PDF. It may be password-protected or damaged.");
        return;
      }
      if (pages.length === 0) { setError("That PDF has no pages we can read."); return; }
      const body = new FormData();
      pages.forEach((b, i) => body.append("page", b, `page-${i + 1}.jpg`));
      const res = await fetch("/api/notes/identify", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error || "Something went wrong. Try again.");
      else setResult(data as Result);
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const pct = result ? Math.round(result.confidence * 100) : 0;

  return (
    <EditorShell crumbs={[{ label: "Import notes" }]}>
      <h1 className="mt-6 text-[clamp(34px,4vw,60px)] font-bold leading-[0.95] tracking-[-0.04em]">Import notes from a PDF</h1>
      <p className="mt-2 max-w-[62ch] text-[clamp(14px,1.1vw,17px)] text-[#4a4a44]">First we look at a few pages and work out which topic your notes cover. You confirm it, then we turn up to 20 pages into editable text and cut out the diagrams. You review everything before it is saved, and nothing is published.</p>

      <section className="mt-8 max-w-[760px]" aria-labelledby="up-h">
        <h2 id="up-h" className={h2}>Your PDF</h2>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <input ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" id="pdf" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
          <label htmlFor="pdf" className="inline-flex h-11 cursor-pointer items-center border-2 border-[#111] px-5 text-sm font-bold hover:bg-[#111] hover:text-white focus-within:outline focus-within:outline-2 focus-within:outline-[#1c3bff]">
            {file ? "Choose a different PDF" : "Choose a PDF"}
          </label>
          {file && <span className="text-sm text-[#4a4a44]">{file.name} · {(file.size / 1048576).toFixed(1)} MB</span>}
        </div>
        <p className="mt-2 text-xs text-[#8d8978]">Up to 10 MB. Typed notes and handwritten scans both work. Page images are sent to our AI provider to read them (3 pages to find the topic, up to 20 to convert). They are not kept by us unless you save the draft.</p>
        <button onClick={identify} disabled={!file || busy} className="mt-5 inline-flex h-11 items-center bg-[#111] px-7 text-sm font-bold text-white hover:bg-[#1c3bff] disabled:cursor-not-allowed disabled:opacity-40">
          {busy ? "Reading your notes…" : "Find the topic"}
        </button>
        <div role="status" aria-live="polite" className="mt-4">
          {error && <p className="border-l-4 border-[#d6291f] bg-[#fbe9e7] px-4 py-3 text-sm font-bold text-[#7a1510]">{error}</p>}
        </div>
      </section>

      {result && (
        <section className="mt-8 max-w-[760px]" aria-labelledby="res-h">
          <h2 id="res-h" className={h2}>What we found</h2>

          {!result.isStudyNotes ? (
            <p className="mt-4 border-l-4 border-[#d6291f] bg-[#fbe9e7] px-4 py-3 text-sm font-bold text-[#7a1510]">This doesn&apos;t look like study notes. Check you chose the right file.</p>
          ) : (
            <div className="mt-4">
              <p className={label}>{[result.subject, result.qualification].filter(Boolean).join(" · ") || "Subject unclear"}</p>
              <p className="mt-1 text-[clamp(22px,2.2vw,34px)] font-bold leading-tight tracking-[-0.02em]">
                {result.matched ? `${result.matched.code}. ${result.matched.name}` : result.topicName || "Topic unclear"}
              </p>
              {result.matched && <p className="mt-1 text-sm text-[#4a4a44]">{result.matched.subject}</p>}
              {!result.matched && <p className="mt-2 text-sm text-[#4a4a44]">This doesn&apos;t match one of the topics POP has a note for yet{result.topicName ? <>: we read it as <b className="text-[#111]">{result.topicName}</b></> : ""}.</p>}

              <p className="mt-3 text-sm"><b>{pct}% sure</b>{result.confident ? " — high enough to continue." : " — not enough to continue without you checking."}</p>
              {result.coversMultiple && <p className="mt-1 text-sm text-[#4a4a44]">These notes cover more than one topic. Splitting them up comes later; for now pick the main one.</p>}
              {result.handwrittenOrScanned && <p className="mt-1 text-sm text-[#4a4a44]">This looks scanned or handwritten, so the text step will need more checking.</p>}

              {result.evidence.length > 0 && (
                <div className="mt-4">
                  <p className={label}>Why we think so</p>
                  <ul className="mt-1 space-y-1 text-sm">
                    {result.evidence.map((e) => <li key={e} className="border-l-2 border-[#111] pl-3 italic">“{e}”</li>)}
                  </ul>
                </div>
              )}

              <div className="mt-6" role="group" aria-label="Confirm the topic">
                <p className={label}>{result.matched || result.alternatives.length ? (result.confident ? "Is that right?" : "Pick the right topic") : "No matching POP topic yet. Continue to convert your notes anyway."}</p>
                <div className="mt-2 flex flex-wrap gap-3">
                  {result.matched && (
                    <button aria-pressed={confirmed === result.matched.id} onClick={() => setConfirmed(result.matched!.id)}
                      className={`h-10 border-2 border-[#111] px-4 text-sm font-bold ${confirmed === result.matched.id ? "bg-[#111] text-white" : "hover:bg-[#ece8da]"}`}>
                      {result.matched.code}. {result.matched.name}
                    </button>
                  )}
                  {result.alternatives.map((a) => (
                    <button key={a.topic.id} aria-pressed={confirmed === a.topic.id} onClick={() => setConfirmed(a.topic.id)} title={a.reason}
                      className={`h-10 border-2 border-[#111] px-4 text-sm font-bold ${confirmed === a.topic.id ? "bg-[#111] text-white" : "hover:bg-[#ece8da]"}`}>
                      {a.topic.code}. {a.topic.name}
                    </button>
                  ))}
                  <button aria-pressed={confirmed === "none"} onClick={() => setConfirmed("none")}
                    className={`h-10 border-2 border-[#111] px-4 text-sm font-bold ${confirmed === "none" ? "bg-[#111] text-white" : "hover:bg-[#ece8da]"}`}>
                    {result.matched || result.alternatives.length ? "None of these" : `Continue with “${result.topicName || "this topic"}”`}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Full width: the note editor sits next to the original pages. Keyed so a new file or topic starts fresh. */}
      {result?.isStudyNotes && confirmed && file && (
        <Convert
          key={`${file.name}-${file.size}-${confirmed}`}
          file={file}
          topicId={confirmed === "none" ? "none" : confirmed}
          topicName={confirmed === "none" ? result.topicName : ([result.matched, ...result.alternatives.map((a) => a.topic)].find((t) => t?.id === confirmed)?.name ?? result.topicName)}
        />
      )}
    </EditorShell>
  );
}
