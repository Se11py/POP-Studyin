import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

const MAX_HTML = 200_000;

async function requireIdentity(ctx: { auth: { getUserIdentity: () => Promise<{ subject: string; name?: string } | null> } }) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("You must be signed in to do that.");
  return { clerkId: identity.subject, name: identity.name?.trim() || "Student" };
}

export const getDraft = query({
  args: { docId: v.string() },
  handler: async (ctx, args) => {
    const draft = await ctx.db.query("noteDrafts").withIndex("by_doc", (q) => q.eq("docId", args.docId)).unique();
    return draft ? { html: draft.html, author: draft.authorName, updatedAt: draft.updatedAt } : null;
  },
});

export const saveDraft = mutation({
  args: { docId: v.string(), html: v.string() },
  handler: async (ctx, args) => {
    const me = await requireIdentity(ctx);
    if (args.html.length > MAX_HTML) throw new Error("This note is too long to save.");
    const existing = await ctx.db.query("noteDrafts").withIndex("by_doc", (q) => q.eq("docId", args.docId)).unique();
    const row = { docId: args.docId, html: args.html, authorClerkId: me.clerkId, authorName: me.name, updatedAt: Date.now() };
    if (existing) await ctx.db.replace(existing._id, row);
    else await ctx.db.insert("noteDrafts", row);
  },
});

export const listComments = query({
  args: { docId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db.query("noteComments").withIndex("by_doc", (q) => q.eq("docId", args.docId)).order("asc").take(200);
  },
});

export const addComment = mutation({
  args: {
    docId: v.string(),
    kind: v.union(v.literal("comment"), v.literal("suggestion")),
    quote: v.string(),
    replacement: v.optional(v.string()),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const me = await requireIdentity(ctx);
    const quote = args.quote.trim();
    const body = args.body.trim();
    if (!quote || quote.length > 500) throw new Error("Select a passage up to 500 characters.");
    if (args.kind === "comment" && !body) throw new Error("Write a comment.");
    if (body.length > 1000) throw new Error("Comment is too long.");
    if (args.kind === "suggestion" && (args.replacement === undefined || args.replacement.length > 1000)) {
      throw new Error("Write the replacement text.");
    }
    const recent = await ctx.db.query("noteComments").order("desc").filter((q) => q.eq(q.field("authorClerkId"), me.clerkId)).take(10);
    if (recent.length === 10 && Date.now() - recent[9]._creationTime < 60_000) throw new Error("You're commenting quickly. Wait a minute.");
    return await ctx.db.insert("noteComments", {
      docId: args.docId, kind: args.kind, quote, replacement: args.replacement, body,
      authorClerkId: me.clerkId, authorName: me.name, status: "open",
    });
  },
});

/** Resolve or mark accepted. Anyone signed in can resolve; accepting a suggestion is done from the editor, which applies the text. */
export const setStatus = mutation({
  args: { commentId: v.id("noteComments"), status: v.union(v.literal("open"), v.literal("resolved"), v.literal("accepted")) },
  handler: async (ctx, args) => {
    await requireIdentity(ctx);
    await ctx.db.patch(args.commentId, { status: args.status });
  },
});

export const deleteComment = mutation({
  args: { commentId: v.id("noteComments") },
  handler: async (ctx, args) => {
    const me = await requireIdentity(ctx);
    const c = await ctx.db.get(args.commentId);
    if (!c) return;
    if (c.authorClerkId !== me.clerkId) throw new Error("You can only delete your own comments.");
    await ctx.db.delete(args.commentId);
  },
});
