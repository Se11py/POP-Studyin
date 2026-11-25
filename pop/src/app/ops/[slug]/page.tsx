import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ADMIN_COOKIE, sessionOk, slugOk } from "@/lib/adminAuth";
import OpsApp from "./OpsApp";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Team", robots: { index: false, follow: false, nocache: true } };

export default async function OpsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // A wrong link looks like any other missing page
  if (!slugOk(slug)) notFound();
  const authed = sessionOk((await cookies()).get(ADMIN_COOKIE)?.value);
  return <OpsApp slug={slug} authed={authed} />;
}
