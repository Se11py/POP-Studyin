import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

/**
 * Team dashboard backend. Called only from the Next.js server (src/app/api/ops), which checks the team
 * password and session first, then passes ADMIN_API_KEY. Students cannot call these usefully without it.
 */
function guard(key: string) {
  const expected = process.env.ADMIN_API_KEY;
  if (!expected || key.length !== expected.length) throw new Error("Not allowed.");
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) throw new Error("Not allowed.");
}

export const overview = query({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    guard(key);
    const users = await ctx.db.query("users").collect();
    const posts = await ctx.db.query("discussionPosts").collect();
    const questions = posts.filter((p) => p.classId === "discussion" && !p.hidden);
    const dayAgo = Date.now() - 86_400_000;
    return {
      students: users.length,
      onboarded: users.filter((u) => u.onboardingCompleted).length,
      wantsToContribute: users.filter((u) => u.wantsToContribute).length,
      reminderOptIns: users.filter((u) => u.emailReminders).length,
      plans: (await ctx.db.query("studyPlans").collect()).length,
      questions: questions.length,
      replies: posts.filter((p) => p.classId === "discussion-replies" && !p.hidden).length,
      unanswered: questions.filter((q) => !q.replyCount).length,
      reported: posts.filter((p) => p.reported && !p.hidden).length,
      applications: (await ctx.db.query("contributorApplications").collect()).length,
      newStudents24h: users.filter((u) => u._creationTime > dayAgo).length,
    };
  },
});

export const applications = query({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    guard(key);
    return (await ctx.db.query("contributorApplications").order("desc").take(200)).map((a) => ({ ...a, created: a._creationTime }));
  },
});

export const reported = query({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    guard(key);
    const all = await ctx.db.query("discussionPosts").order("desc").take(1000);
    return all
      .filter((p) => p.reported && !p.hidden)
      .map((p) => ({ id: p._id, kind: p.classId === "discussion" ? "question" : "reply", author: p.authorName, body: p.body, reference: p.reference, created: p._creationTime }));
  },
});

export const resolveReport = mutation({
  args: { key: v.string(), postId: v.id("discussionPosts"), hide: v.boolean() },
  handler: async (ctx, args) => {
    guard(args.key);
    const post = await ctx.db.get(args.postId);
    if (!post) return;
    await ctx.db.patch(args.postId, args.hide ? { hidden: true, reported: false } : { reported: false });
    // Hiding a reply keeps the question's reply count honest
    if (args.hide && post.classId === "discussion-replies") {
      const qid = ctx.db.normalizeId("discussionPosts", post.lessonId);
      const q = qid ? await ctx.db.get(qid) : null;
      if (q) await ctx.db.patch(q._id, {
        replyCount: Math.max(0, (q.replyCount ?? 1) - 1),
        ...(q.acceptedReplyId === post._id ? { acceptedReplyId: undefined } : {}),
      });
    }
  },
});

export const exams = query({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    guard(key);
    return ctx.db.query("examSessions").withIndex("by_date").order("asc").take(200);
  },
});

export const addExam = mutation({
  args: { key: v.string(), label: v.string(), date: v.string(), subjects: v.array(v.string()) },
  handler: async (ctx, args) => {
    guard(args.key);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(args.date)) throw new Error("Date must be YYYY-MM-DD.");
    const label = args.label.trim().slice(0, 80);
    if (!label || args.subjects.length === 0) throw new Error("Add a name and at least one subject.");
    return ctx.db.insert("examSessions", { label, date: args.date, subjects: args.subjects });
  },
});

export const removeExam = mutation({
  args: { key: v.string(), id: v.id("examSessions") },
  handler: async (ctx, args) => {
    guard(args.key);
    await ctx.db.delete(args.id);
  },
});

const tally = (items: (string | undefined)[]) => {
  const m = new Map<string, number>();
  for (const i of items) if (i) m.set(i, (m.get(i) ?? 0) + 1);
  return [...m].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
};

/** Aggregates only: counts per subject, year group, school, plan class, board subject and signups per day. */
export const stats = query({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    guard(key);
    const users = await ctx.db.query("users").collect();
    const plans = await ctx.db.query("studyPlans").collect();
    const posts = await ctx.db.query("discussionPosts").collect();
    const bangkok = (t: number) => new Date(t + 7 * 3600_000).toISOString().slice(0, 10);
    const days: { date: string; count: number }[] = [];
    for (let i = 13; i >= 0; i--) days.push({ date: bangkok(Date.now() - i * 86_400_000), count: 0 });
    for (const u of users) { const d = days.find((x) => x.date === bangkok(u._creationTime)); if (d) d.count++; }
    return {
      students: users.length,
      subjects: tally(users.flatMap((u) => u.subjects ?? [])),
      years: tally(users.map((u) => u.yearGroup)),
      schools: tally(users.map((u) => u.school)).slice(0, 10),
      planClasses: tally(plans.map((p) => p.classId)),
      boardSubjects: tally(posts.filter((p) => p.classId === "discussion" && !p.hidden).map((p) => p.lessonId)),
      signups: days,
    };
  },
});

export const hiddenClasses = query({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    guard(key);
    return { hidden: (await ctx.db.query("hiddenClasses").collect()).map((h) => h.key), custom: await ctx.db.query("customClasses").collect() };
  },
});

export const setClassHidden = mutation({
  args: { key: v.string(), classKey: v.string(), hidden: v.boolean() },
  handler: async (ctx, args) => {
    guard(args.key);
    const existing = await ctx.db.query("hiddenClasses").withIndex("by_key", (q) => q.eq("key", args.classKey)).first();
    if (args.hidden && !existing) await ctx.db.insert("hiddenClasses", { key: args.classKey });
    if (!args.hidden && existing) await ctx.db.delete(existing._id);
  },
});

export const addClass = mutation({
  args: { key: v.string(), name: v.string(), code: v.string(), level: v.string(), group: v.string(), meta: v.optional(v.string()) },
  handler: async (ctx, args) => {
    guard(args.key);
    const name = args.name.trim().slice(0, 60), code = args.code.trim().slice(0, 12), group = args.group.trim().slice(0, 40);
    if (!name || !code || !group) throw new Error("Add a name, a syllabus code and a group.");
    if (!["IGCSE", "A-Level"].includes(args.level)) throw new Error("Choose IGCSE or A-Level.");
    return ctx.db.insert("customClasses", { name, code, group, level: args.level, meta: args.meta?.trim().slice(0, 80) || undefined });
  },
});

export const removeClass = mutation({
  args: { key: v.string(), id: v.id("customClasses") },
  handler: async (ctx, args) => {
    guard(args.key);
    await ctx.db.delete(args.id);
  },
});
