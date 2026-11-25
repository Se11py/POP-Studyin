import { NextResponse, type NextRequest } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ADMIN_COOKIE, clearFailures, makeSession, noteFailure, passwordOk, sessionOk, slugOk, throttled } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

const deny = (status = 404) => new NextResponse(null, { status });

export async function POST(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (!req.headers.get("content-type")?.includes("application/json")) return deny(415);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";

  if (action === "login") {
    if (typeof body.slug !== "string" || !slugOk(body.slug)) return deny();
    if (throttled(ip)) return NextResponse.json({ error: "Too many tries. Wait 15 minutes." }, { status: 429 });
    if (typeof body.password !== "string" || !passwordOk(body.password)) {
      noteFailure(ip);
      return NextResponse.json({ error: "Wrong password." }, { status: 401 });
    }
    clearFailures(ip);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(ADMIN_COOKIE, makeSession(), { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 8 * 3600 });
    return res;
  }

  if (action === "logout") {
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(ADMIN_COOKIE);
    return res;
  }

  if (!sessionOk(req.cookies.get(ADMIN_COOKIE)?.value)) return deny(401);
  const key = process.env.ADMIN_API_KEY!;
  const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

  try {
    switch (action) {
      case "overview": return NextResponse.json(await convex.query(api.admin.overview, { key }));
      case "applications": return NextResponse.json(await convex.query(api.admin.applications, { key }));
      case "reported": return NextResponse.json(await convex.query(api.admin.reported, { key }));
      case "exams": return NextResponse.json(await convex.query(api.admin.exams, { key }));
      case "stats": return NextResponse.json(await convex.query(api.admin.stats, { key }));
      case "classes": return NextResponse.json(await convex.query(api.admin.hiddenClasses, { key }));
      case "setClassHidden":
        await convex.mutation(api.admin.setClassHidden, { key, classKey: String(body.classKey ?? ""), hidden: body.hidden === true });
        return NextResponse.json({ ok: true });
      case "addClass":
        await convex.mutation(api.admin.addClass, { key, name: String(body.name ?? ""), code: String(body.code ?? ""), level: String(body.level ?? ""), group: String(body.group ?? ""), meta: body.meta ? String(body.meta) : undefined });
        return NextResponse.json({ ok: true });
      case "removeClass":
        await convex.mutation(api.admin.removeClass, { key, id: String(body.id) as Id<"customClasses"> });
        return NextResponse.json({ ok: true });
      case "resolve":
        await convex.mutation(api.admin.resolveReport, { key, postId: String(body.postId) as Id<"discussionPosts">, hide: body.hide === true });
        return NextResponse.json({ ok: true });
      case "addExam":
        await convex.mutation(api.admin.addExam, { key, label: String(body.label ?? ""), date: String(body.date ?? ""), subjects: Array.isArray(body.subjects) ? body.subjects.map(String) : [] });
        return NextResponse.json({ ok: true });
      case "removeExam":
        await convex.mutation(api.admin.removeExam, { key, id: String(body.id) as Id<"examSessions"> });
        return NextResponse.json({ ok: true });
      default: return deny();
    }
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message.split("Uncaught Error: ").pop()!.split("\n")[0] : "Failed." }, { status: 400 });
  }
}
