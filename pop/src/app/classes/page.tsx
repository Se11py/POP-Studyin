"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import PageShell from "@/components/PageShell";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useCatMode } from "@/hooks/useCatMode";
import { alevelLeft, alsoAlevel, comingNext, courseKey, igcseLeft, igcseRight, type Course, type Group } from "@/lib/classCatalog";

function Row({ course }: { course: Course }) {
  const cat = useCatMode();
  const inner = (
    <>
      <div className="min-w-0">
        <h3 className="!mb-0 text-[clamp(20px,1.75vw,28px)] font-bold leading-[1.1] tracking-[-0.02em]">{course.name}</h3>
        <p className="!mb-0 mt-0.5 text-[clamp(11px,0.85vw,13px)] text-[#4a4a44]">{cat ? course.meta.replace("most picked", "the cat's pick") : course.meta}</p>
      </div>
      <span className="shrink-0 pl-4 text-[clamp(22px,1.9vw,30px)] font-bold tracking-[-0.02em] text-[#1c3bff]">{course.code}</span>
    </>
  );
  const cls = "flex items-center justify-between border-b border-[#d9d4c4] py-[clamp(6px,1.1vh,12px)]";
  return course.href ? (
    <Link href={course.href} className={`${cls} transition-colors hover:bg-[#ece8da]`}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

function CompactList({ label, courses, dim }: { label: string; courses: Course[]; dim?: boolean }) {
  return (
    <section>
      <h2 className="!mb-0 border-b-2 border-[#111] pb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#1c3bff]">{label}</h2>
      {courses.map((c) => (
        <div
          key={c.code}
          className={`flex items-center justify-between border-b border-[#d9d4c4] py-[clamp(4px,0.8vh,8px)] ${dim ? "opacity-60" : ""}`}
        >
          <span className="!mb-0 text-[clamp(15px,1.25vw,20px)] font-bold">{c.name}</span>
          <span className="text-[clamp(18px,1.5vw,24px)] font-bold text-[#1c3bff]">{c.code}</span>
        </div>
      ))}
    </section>
  );
}

function Groups({ groups }: { groups: Group[] }) {
  return (
    <>
      {groups.map((g) => (
        <section key={g.label}>
          <h2 className="!mb-0 border-b-2 border-[#111] pb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#1c3bff]">{g.label}</h2>
          {g.courses.map((c) => (
            <Row key={c.href ?? c.code} course={c} />
          ))}
        </section>
      ))}
    </>
  );
}

export default function ClassesPage() {
  const cat = useCatMode();
  const [level, setLevel] = useState<"IGCSE" | "A-Level">("IGCSE");
  const [query, setQuery] = useState("");

  // The landing page's search sends people here as /classes?q=...
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("q");
    if (!fromUrl) return;
    const t = setTimeout(() => setQuery(fromUrl), 0);
    return () => clearTimeout(t);
  }, []);

  const q = query.trim().toLowerCase();
  const match = (c: Course) => !q || c.name.toLowerCase().includes(q) || c.code.includes(q);
  const filter = (groups: Group[]) =>
    groups.map((g) => ({ ...g, courses: g.courses.filter(match) })).filter((g) => g.courses.length > 0);

  // The team can hide built-in classes and add new ones from the dashboard
  const catalog = useQuery(api.catalog.get);
  const hidden = new Set(catalog?.hidden ?? []);
  const withTeamChanges = (groups: Group[], lvl: "IGCSE" | "A-Level"): Group[] => {
    const out = groups.map((g) => ({ ...g, courses: g.courses.filter((c) => !hidden.has(courseKey(c))) }));
    for (const c of (catalog?.custom ?? []).filter((x) => x.level === lvl)) {
      const row: Course = { name: c.name, code: c.code, meta: c.meta ?? "" };
      const g = out.find((x) => x.label === c.group);
      if (g) g.courses.push(row); else out.push({ label: c.group, courses: [row] });
    }
    return out.filter((g) => g.courses.length > 0);
  };

  const left = filter(level === "IGCSE" ? withTeamChanges(igcseLeft, "IGCSE") : withTeamChanges(alevelLeft, "A-Level"));
  const right = level === "IGCSE" ? filter(withTeamChanges(igcseRight, "IGCSE")) : [];
  const sideList = (level === "IGCSE" ? alsoAlevel : comingNext).filter((c) => !hidden.has(courseKey(c))).filter(match);
  const nothing = left.length === 0 && right.length === 0 && sideList.length === 0;

  return (
    <PageShell eyebrow={cat ? "Classes — the 2026/27 cat-alogue" : "Classes — the 2026/27 index"} title={cat ? "The cat-alogue." : "The index."}>
      {/* Level tabs + search */}
      <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
        <div className="flex gap-7" role="tablist">
          {(["IGCSE", "A-Level"] as const).map((l) => (
            <button
              key={l}
              role="tab"
              aria-selected={level === l}
              onClick={() => setLevel(l)}
              className={`border-b-2 pb-2 text-[clamp(16px,1.25vw,20px)] font-bold transition-colors ${
                level === l ? "border-[#111] text-[#111]" : "border-transparent text-[#a9a493] hover:text-[#111]"
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={cat ? "Sniff out a subject or code" : "Search a subject or code"}
          aria-label="Search a subject or code"
          className="w-full border-b border-[#111] bg-transparent py-2 text-[clamp(14px,1.1vw,17px)] outline-none placeholder:text-[#8d8978] sm:w-[min(100%,320px)]"
        />
      </div>

      {/* Index */}
      <div className="mt-4 grid grid-cols-1 gap-x-12 gap-y-5 lg:grid-cols-2">
        <div className="space-y-[clamp(14px,2.4vh,28px)]">
          <Groups groups={left} />
        </div>
        <div className="space-y-[clamp(14px,2.4vh,28px)]">
          <Groups groups={right} />
          {sideList.length > 0 && (
            <CompactList
              label={level === "IGCSE" ? "A-Level · also on POP" : "A-Level · coming next"}
              courses={sideList}
              dim={level === "A-Level"}
            />
          )}
        </div>
      </div>

      {nothing && <p className="mt-10 text-lg">No class matches “{query}”.</p>}

      <div className="mt-auto border-t border-[#111] pt-4 text-[clamp(14px,1.1vw,17px)]">
        <p className="!mb-0">
          {cat ? "Can't find your subject? Tell us and we'll hunt it down" : "Can't find your subject? New classes are added every term. Tell us which one you need"}{" "}
          <Link href="/" className="font-bold">→</Link>
        </p>
      </div>
    </PageShell>
  );
}
