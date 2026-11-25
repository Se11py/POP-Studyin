"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { subjects } from "@/lib/onboardingOptions";
import { alevelLeft, comingNext, courseKey, igcseLeft, igcseRight, type Group } from "@/lib/classCatalog";
import { getOverview } from "@/app/classes/[id]/overviewData";

type Tab = "overview" | "stats" | "classes" | "reported" | "applications" | "exams";
const tabs: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "stats", label: "Statistics" },
  { id: "classes", label: "Classes" },
  { id: "reported", label: "Reported posts" },
  { id: "applications", label: "Applications" },
  { id: "exams", label: "Exam dates" },
];

async function call<T = unknown>(action: string, body: object = {}): Promise<T> {
  const res = await fetch(`/api/ops/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error ?? "Request failed."), { status: res.status });
  return json as T;
}

const lbl = "text-[11px] font-bold uppercase tracking-wide text-[#8d8978]";
const btn = "h-10 bg-[#111] px-6 text-sm font-bold text-white hover:bg-[#1c3bff] disabled:opacity-60";
const field = "mt-1.5 h-10 w-full border-0 border-b-2 border-[#111] bg-transparent px-0 text-base outline-none focus:border-[#1c3bff]";
const when = (t: number) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Login({ slug, onIn }: { slug: string; onIn: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    try { await call("login", { slug, password: pw }); onIn(); }
    catch (x) { setErr(x instanceof Error ? x.message : "Failed."); setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="mx-auto mt-[18vh] w-full max-w-[360px] px-4">
      <p className={lbl}>POP Studying team</p>
      <h1 className="mt-1 text-[32px] font-bold leading-none tracking-[-0.03em]">Enter the password.</h1>
      <label className="mt-8 block"><span className={lbl}>Password</span>
        <input type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} className={field} />
      </label>
      {err && <p role="alert" className="mt-3 text-sm font-bold text-[#c01818]">{err}</p>}
      <button disabled={busy || !pw} className={`${btn} mt-6`}>{busy ? "Checking…" : "Enter"}</button>
    </form>
  );
}

function useData<T>(action: string, onAuthLost: () => void) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setData(await call<T>(action)); setError(""); }
    catch (e) { if ((e as { status?: number }).status === 401) onAuthLost(); else setError(e instanceof Error ? e.message : "Failed."); }
  }, [action, onAuthLost]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  return { data, error, reload: load };
}

type Overview = Record<string, number>;
const overviewLabels: [string, string][] = [
  ["students", "Students"], ["onboarded", "Finished onboarding"], ["newStudents24h", "New in the last 24h"], ["plans", "Study plans"],
  ["questions", "Questions asked"], ["replies", "Replies"], ["unanswered", "Unanswered questions"], ["reported", "Reported posts waiting"],
  ["applications", "Contributor applications"], ["wantsToContribute", "Said yes to contributing"], ["reminderOptIns", "Exam reminder opt-ins"],
];

function OverviewTab({ lost }: { lost: () => void }) {
  const { data, error } = useData<Overview>("overview", lost);
  if (error) return <p className="py-6 text-[#c01818]">{error}</p>;
  if (!data) return <p className="py-6 text-[#4a4a44]">Loading…</p>;
  return (
    <dl className="grid max-w-[900px] grid-cols-2 gap-x-10 md:grid-cols-3">
      {overviewLabels.map(([k, l]) => (
        <div key={k} className="border-b border-[#d9d4c4] py-4">
          <dt className={lbl}>{l}</dt>
          <dd className="mt-1 text-[40px] font-bold leading-none tracking-[-0.04em] tabular-nums">{data[k] ?? 0}</dd>
        </div>
      ))}
    </dl>
  );
}

type Tally = { label: string; count: number }[];
type Stats = { students: number; subjects: Tally; years: Tally; schools: Tally; planClasses: Tally; boardSubjects: Tally; signups: { date: string; count: number }[] };
const boardNames: Record<string, string> = { physics: "Physics", chemistry: "Chemistry", biology: "Biology", maths: "Maths", "alevel-physics": "A-Level Physics", "alevel-maths": "A-Level Maths", tips: "Study tips", examday: "Exam day" };

function Bars({ title, rows, note }: { title: string; rows: Tally; note?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <section>
      <h3 className="border-b-2 border-[#111] pb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#1c3bff]">{title}</h3>
      {rows.length === 0 && <p className="py-3 text-sm text-[#4a4a44]">{note ?? "No data yet."}</p>}
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-3 border-b border-[#d9d4c4] py-2">
          <span className="w-[42%] shrink-0 truncate text-sm font-bold" title={r.label}>{r.label}</span>
          <span className="h-3 flex-1 bg-[#e1ded6]"><span className="block h-full bg-[#1c3bff]" style={{ width: `${(r.count / max) * 100}%` }} /></span>
          <span className="w-8 text-right text-sm font-bold tabular-nums">{r.count}</span>
        </div>
      ))}
    </section>
  );
}

function StatsTab({ lost }: { lost: () => void }) {
  const { data, error } = useData<Stats>("stats", lost);
  if (error) return <p className="py-6 text-[#c01818]">{error}</p>;
  if (!data) return <p className="py-6 text-[#4a4a44]">Loading…</p>;
  const planRows = data.planClasses.map((r) => ({ ...r, label: getOverview(r.label)?.name ?? r.label }));
  const boardRows = data.boardSubjects.map((r) => ({ ...r, label: boardNames[r.label] ?? r.label }));
  return (
    <div className="max-w-[1000px]">
      <p className="pb-4 text-sm text-[#4a4a44]">Counts come from the {data.students} students who finished onboarding. A student can pick several subjects, so subject counts add up to more than the student count.</p>
      <div className="grid gap-x-12 gap-y-9 md:grid-cols-2">
        <Bars title="Most popular subjects" rows={data.subjects} />
        <Bars title="Most used in study plans" rows={planRows} />
        <Bars title="Year groups" rows={data.years} />
        <Bars title="Discussion questions by board" rows={boardRows} />
        <Bars title="Top schools" rows={data.schools} />
        <Bars title="New students, last 14 days" rows={data.signups.map((d) => ({ label: d.date.slice(5), count: d.count }))} />
      </div>
    </div>
  );
}

type ClassState = { hidden: string[]; custom: { _id: string; name: string; code: string; level: string; group: string; meta?: string }[] };
const builtIn: { level: string; groups: Group[] }[] = [
  { level: "IGCSE", groups: [...igcseLeft, ...igcseRight] },
  { level: "A-Level", groups: [...alevelLeft, { label: "Coming next", courses: comingNext }] },
];

function ClassesTab({ lost }: { lost: () => void }) {
  const { data, error, reload } = useData<ClassState>("classes", lost);
  const [f, setF] = useState({ name: "", code: "", level: "IGCSE", group: "", meta: "" });
  const [err, setErr] = useState("");
  const run = async (action: string, body: object) => { setErr(""); try { await call(action, body); await reload(); } catch (x) { setErr(x instanceof Error ? x.message : "Failed."); } };
  if (error) return <p className="py-6 text-[#c01818]">{error}</p>;
  if (!data) return <p className="py-6 text-[#4a4a44]">Loading…</p>;
  const hidden = new Set(data.hidden);
  return (
    <div className="max-w-[900px]">
      <p className="max-w-[66ch] pb-4 text-[#4a4a44]">Changes show on the Classes page straight away. Hiding a class only removes its row from the list; the class page and its notes stay where they are. A class you add appears as a row with no page yet, because notes and topics still have to be imported.</p>
      <form onSubmit={(e) => { e.preventDefault(); void run("addClass", f).then(() => setF({ ...f, name: "", code: "", meta: "" })); }} className="grid gap-x-8 gap-y-5 border-b-2 border-[#111] pb-6 md:grid-cols-2">
        <label><span className={lbl}>Class name</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Biology" maxLength={60} className={field} /></label>
        <label><span className={lbl}>Syllabus code</span><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="9700" maxLength={12} className={field} /></label>
        <label><span className={lbl}>Level</span>
          <select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} className={field}><option>IGCSE</option><option>A-Level</option></select></label>
        <label><span className={lbl}>Group (e.g. Sciences)</span><input value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })} placeholder="Sciences" maxLength={40} className={field} /></label>
        <label className="md:col-span-2"><span className={lbl}>Short note (optional)</span><input value={f.meta} onChange={(e) => setF({ ...f, meta: e.target.value })} placeholder="Edexcel, Core & Extended" maxLength={80} className={field} /></label>
        <div className="md:col-span-2">
          {err && <p role="alert" className="mb-2 text-sm font-bold text-[#c01818]">{err}</p>}
          <button className={btn} disabled={!f.name || !f.code || !f.group}>Add class</button>
        </div>
      </form>

      {data.custom.length > 0 && (
        <section className="pt-6">
          <h3 className="border-b-2 border-[#111] pb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#1c3bff]">Added by the team</h3>
          {data.custom.map((c) => (
            <div key={c._id} className="flex items-center justify-between gap-4 border-b border-[#d9d4c4] py-3">
              <span><b>{c.name}</b> · {c.code}<span className="block text-sm text-[#4a4a44]">{c.level} · {c.group}{c.meta ? ` · ${c.meta}` : ""}</span></span>
              <button onClick={() => { if (confirm(`Delete ${c.name}?`)) void run("removeClass", { id: c._id }); }} className="shrink-0 text-sm font-bold text-[#c01818] underline underline-offset-4">Delete</button>
            </div>
          ))}
        </section>
      )}

      {builtIn.map((lv) => (
        <section key={lv.level} className="pt-8">
          <h3 className="border-b-2 border-[#111] pb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#1c3bff]">Built-in · {lv.level}</h3>
          {lv.groups.flatMap((g) => g.courses.map((c) => ({ c, g }))).map(({ c, g }) => {
            const k = courseKey(c);
            const off = hidden.has(k);
            return (
              <div key={`${lv.level}-${k}`} className={`flex items-center justify-between gap-4 border-b border-[#d9d4c4] py-3 ${off ? "opacity-50" : ""}`}>
                <span><b>{c.name}</b> · {c.code}<span className="block text-sm text-[#4a4a44]">{g.label}{c.href ? "" : " · no page yet"}{off ? " · hidden" : ""}</span></span>
                <button onClick={() => void run("setClassHidden", { classKey: k, hidden: !off })} className="shrink-0 text-sm font-bold text-[#1c3bff] underline underline-offset-4">{off ? "Show again" : "Hide"}</button>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

type Reported = { id: string; kind: string; author: string; body: string; reference?: string; created: number };
function ReportedTab({ lost }: { lost: () => void }) {
  const { data, error, reload } = useData<Reported[]>("reported", lost);
  const [busy, setBusy] = useState("");
  const act = async (postId: string, hide: boolean) => { setBusy(postId); try { await call("resolve", { postId, hide }); await reload(); } finally { setBusy(""); } };
  if (error) return <p className="py-6 text-[#c01818]">{error}</p>;
  if (!data) return <p className="py-6 text-[#4a4a44]">Loading…</p>;
  if (!data.length) return <p className="py-6 text-[#4a4a44]">Nothing reported.</p>;
  return (
    <ul className="max-w-[900px]">
      {data.map((p) => (
        <li key={p.id} className="border-b border-[#d9d4c4] py-4">
          <p className={lbl}>{p.kind}{p.reference ? ` · ${p.reference}` : ""} · {p.author} · {when(p.created)}</p>
          <p className="mt-1 max-w-[70ch] whitespace-pre-wrap">{p.body}</p>
          <div className="mt-3 flex gap-5 text-sm font-bold">
            <button disabled={busy === p.id} onClick={() => act(p.id, true)} className="text-[#c01818] underline underline-offset-4">Hide post</button>
            <button disabled={busy === p.id} onClick={() => act(p.id, false)} className="text-[#1c3bff] underline underline-offset-4">Keep it, clear the report</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

type App = { _id: string; name: string; email?: string; yearGroup: string; instagram?: string; subjects: string[]; types: string[]; why: string; sample?: string; created: number };
function ApplicationsTab({ lost }: { lost: () => void }) {
  const { data, error } = useData<App[]>("applications", lost);
  if (error) return <p className="py-6 text-[#c01818]">{error}</p>;
  if (!data) return <p className="py-6 text-[#4a4a44]">Loading…</p>;
  if (!data.length) return <p className="py-6 text-[#4a4a44]">No applications yet.</p>;
  return (
    <ul className="max-w-[900px]">
      {data.map((a) => (
        <li key={a._id} className="border-b border-[#d9d4c4] py-4">
          <p className="text-lg font-bold">{a.name} <span className="font-normal text-[#4a4a44]">· {a.yearGroup}</span></p>
          <p className={lbl}>{when(a.created)} · {a.email ?? "no email"}{a.instagram ? ` · @${a.instagram}` : ""}</p>
          <p className="mt-2 text-sm"><b>Subjects:</b> {a.subjects.join(", ")} · <b>Wants to make:</b> {a.types.join(", ")}</p>
          <p className="mt-1 max-w-[70ch] whitespace-pre-wrap">{a.why}</p>
          {a.sample && <p className="mt-1 break-all text-sm text-[#1c3bff]">{a.sample}</p>}
        </li>
      ))}
    </ul>
  );
}

type Exam = { _id: string; label: string; date: string; subjects: string[] };
function ExamsTab({ lost }: { lost: () => void }) {
  const { data, error, reload } = useData<Exam[]>("exams", lost);
  const [label, setLabel] = useState("");
  const [date, setDate] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const add = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    try { await call("addExam", { label, date, subjects: picked }); setLabel(""); setDate(""); setPicked([]); await reload(); }
    catch (x) { setErr(x instanceof Error ? x.message : "Failed."); }
  };
  return (
    <div className="max-w-[900px]">
      <p className="max-w-[62ch] pb-4 text-[#4a4a44]">Reminder emails go out 7 days and 1 day before these dates, to students who opted in and picked a matching subject. Only dates you add here are used.</p>
      <form onSubmit={add} className="grid gap-x-8 gap-y-5 border-b-2 border-[#111] pb-6 md:grid-cols-2">
        <label><span className={lbl}>Exam</span><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Physics Paper 4" maxLength={80} className={field} /></label>
        <label><span className={lbl}>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} /></label>
        <fieldset className="md:col-span-2"><legend className={lbl}>Subjects (must match what students pick)</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {subjects.map((s) => (
              <button type="button" key={s} aria-pressed={picked.includes(s)} onClick={() => setPicked((p) => p.includes(s) ? p.filter((x) => x !== s) : [...p, s])}
                className={`h-9 px-4 text-sm font-bold ${picked.includes(s) ? "bg-[#1c3bff] text-white" : "bg-[#111]/[0.06] hover:bg-[#111]/10"}`}>{s}</button>
            ))}
          </div>
        </fieldset>
        <div className="md:col-span-2">
          {err && <p role="alert" className="mb-2 text-sm font-bold text-[#c01818]">{err}</p>}
          <button className={btn} disabled={!label || !date || !picked.length}>Add exam date</button>
        </div>
      </form>
      {error && <p className="py-4 text-[#c01818]">{error}</p>}
      {!data ? <p className="py-6 text-[#4a4a44]">Loading…</p> : data.length === 0 ? <p className="py-6 text-[#4a4a44]">No exam dates yet, so no reminders will be sent.</p> : (
        <ul>{data.map((x) => (
          <li key={x._id} className="flex items-center justify-between gap-4 border-b border-[#d9d4c4] py-3">
            <span><b className="tabular-nums">{x.date}</b> · {x.label}<span className="block text-sm text-[#4a4a44]">{x.subjects.join(", ")}</span></span>
            <button onClick={async () => { if (confirm(`Remove ${x.label}?`)) { await call("removeExam", { id: x._id }); await reload(); } }} className="shrink-0 text-sm font-bold text-[#c01818] underline underline-offset-4">Remove</button>
          </li>
        ))}</ul>
      )}
    </div>
  );
}

export default function OpsApp({ slug, authed }: { slug: string; authed: boolean }) {
  const [signedIn, setSignedIn] = useState(authed);
  const [tab, setTab] = useState<Tab>("overview");
  const lost = useCallback(() => setSignedIn(false), []);

  return (
    <div className="min-h-screen bg-[#f2eee1] text-[#111]">
      {!signedIn ? <Login slug={slug} onIn={() => setSignedIn(true)} /> : (
        <main className="mx-auto max-w-[1100px] px-5 pb-20 pt-8">
          <header className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-[#111] pb-3">
            <div><p className={lbl}>POP Studying · team only</p><h1 className="text-[clamp(30px,3vw,44px)] font-bold leading-none tracking-[-0.03em]">Run the platform.</h1></div>
            <button onClick={async () => { await call("logout").catch(() => undefined); setSignedIn(false); }} className="text-sm font-bold text-[#4a4a44] underline underline-offset-4">Sign out</button>
          </header>
          <div className="flex flex-wrap gap-x-7 gap-y-1 pt-4" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                className={`border-b-2 pb-2 text-[clamp(16px,1.25vw,20px)] font-bold ${tab === t.id ? "border-[#111]" : "border-transparent text-[#a9a493] hover:text-[#111]"}`}>{t.label}</button>
            ))}
          </div>
          <div className="pt-5">
            {tab === "overview" && <OverviewTab lost={lost} />}
            {tab === "stats" && <StatsTab lost={lost} />}
            {tab === "classes" && <ClassesTab lost={lost} />}
            {tab === "reported" && <ReportedTab lost={lost} />}
            {tab === "applications" && <ApplicationsTab lost={lost} />}
            {tab === "exams" && <ExamsTab lost={lost} />}
          </div>
        </main>
      )}
    </div>
  );
}
