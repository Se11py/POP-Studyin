"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import Logo from "@/components/Logo";

/** Frame for the proofreading workbench: same cream, black rules and blue as the rest of the app, full width, no student sidebar. */
export default function EditorShell({ crumbs, children }: { crumbs?: { label: string; href?: string }[]; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f4f1e8] text-[#111] [&_h1]:!mb-0 [&_h2]:!mb-0 [&_h3]:!mb-0 [&_h4]:!mb-0" style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}>
      <header className="flex items-center justify-between gap-6 px-6 pt-5 md:px-[clamp(24px,3vw,56px)]">
        <div className="flex min-w-0 items-center gap-5">
          <Link href="/dashboard" aria-label="POP Studying dashboard"><Logo variant="black" className="h-10 w-auto" priority /></Link>
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm font-bold">
            <Link href="/editor" className={crumbs?.length ? "text-[#4a4a44] hover:text-[#111]" : ""}>Workbench</Link>
            {crumbs?.map((c, i) => (
              <span key={c.label} className="flex min-w-0 items-center gap-2">
                <span aria-hidden className="text-[#a9a493]">/</span>
                {c.href && i < crumbs.length - 1 ? <Link href={c.href} className="truncate text-[#4a4a44] hover:text-[#111]">{c.label}</Link> : <span className="truncate">{c.label}</span>}
              </span>
            ))}
          </nav>
        </div>
        <div className="flex shrink-0 items-center gap-6">
          <Link href="/notion-sync" className="hidden text-sm font-bold hover:text-[#1c3bff] sm:block">Notion sync</Link>
          <Link href="/dashboard" className="hidden text-sm font-bold hover:text-[#1c3bff] sm:block">Dashboard</Link>
          <UserButton />
        </div>
      </header>
      <main className="px-6 pb-16 md:px-[clamp(24px,3vw,56px)]">{children}</main>
    </div>
  );
}
