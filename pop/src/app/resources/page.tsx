"use client";

import { useState } from "react";
import PageShell from "@/components/PageShell";
import { resources, resourceSubjects } from "@/lib/resources";

export default function ResourcesPage() {
  const [subject, setSubject] = useState<(typeof resourceSubjects)[number]>("All");
  const list = subject === "All" ? resources : resources.filter((r) => r.subjects.includes(subject));

  return (
    <PageShell
      eyebrow="Resource library"
      title="Where else to revise."
      titleAside="Other sites worth your time. They are run by other people, so check each one against your own syllabus and exam board."
    >
      <div className="pt-3" role="group" aria-label="Filter by subject">
        <div className="flex flex-wrap gap-x-7 gap-y-1">
          {resourceSubjects.map((s) => (
            <button
              key={s}
              aria-pressed={subject === s}
              onClick={() => setSubject(s)}
              className={`border-b-2 pb-2 text-[clamp(16px,1.25vw,20px)] font-bold transition-colors ${
                subject === s ? "border-[#111] text-[#111]" : "border-transparent text-[#a9a493] hover:text-[#111]"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <ul className="mt-2 max-w-[900px]">
        {list.map((r) => (
          <li key={r.name} className="border-b border-[#d9d4c4]">
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="group flex items-start justify-between gap-6 py-[clamp(12px,1.8vh,20px)]">
              <span className="min-w-0">
                <span className="block text-[clamp(20px,1.7vw,26px)] font-bold leading-tight tracking-[-0.02em] group-hover:text-[#1c3bff]">{r.name}</span>
                <span className="mt-1 block max-w-[62ch] text-[clamp(14px,1.1vw,16px)] leading-snug text-[#4a4a44]">{r.blurb}</span>
                <span className="mt-1.5 block text-[11px] font-bold uppercase tracking-wide text-[#8d8978]">{r.subjects.join(" · ")}</span>
              </span>
              <span className="shrink-0 pt-1 text-sm font-bold text-[#1c3bff]">Visit <span className="sr-only">{r.name} (opens in a new tab)</span>↗</span>
            </a>
          </li>
        ))}
      </ul>
    </PageShell>
  );
}
