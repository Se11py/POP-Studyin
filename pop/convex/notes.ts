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

// ---------- PDF imports (standalone test drafts, not linked to revision notes) ----------

const MAX_DOC_CHARS = 800_000;
const MAX_IMPORT_IMAGES = 80;

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireIdentity(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

function checkDoc(doc: string, imageIds: unknown[]) {
  if (doc.length > MAX_DOC_CHARS) throw new Error("This note is too long to save.");
  if (imageIds.length > MAX_IMPORT_IMAGES) throw new Error("Too many images.");
  let parsed: unknown;
  try { parsed = JSON.parse(doc); } catch { throw new Error("That note couldn't be read."); }
  if (!parsed || typeof parsed !== "object" || (parsed as { type?: unknown }).type !== "doc") throw new Error("That note couldn't be read.");
}

export const createImport = mutation({
  args: {
    topicId: v.string(),
    topicName: v.string(),
    title: v.string(),
    doc: v.string(),
    imageIds: v.array(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const me = await requireIdentity(ctx);
    checkDoc(args.doc, args.imageIds);
    const now = Date.now();
    return await ctx.db.insert("noteImports", {
      authorClerkId: me.clerkId,
      authorName: me.name,
      topicId: args.topicId.slice(0, 200),
      topicName: args.topicName.slice(0, 200),
      title: args.title.trim().slice(0, 200) || "Imported notes",
      doc: args.doc,
      imageIds: args.imageIds,
      createdAt: now,
      updatedAt: now,
    });
  },
});

/** Only the author can edit their import. */
export const updateImport = mutation({
  args: { id: v.id("noteImports"), title: v.string(), doc: v.string(), imageIds: v.array(v.id("_storage")) },
  handler: async (ctx, args) => {
    const me = await requireIdentity(ctx);
    const existing = await ctx.db.get(args.id);
    if (!existing || existing.authorClerkId !== me.clerkId) throw new Error("We couldn't find that draft.");
    checkDoc(args.doc, args.imageIds);
    // Delete images the note no longer uses.
    const keep = new Set(args.imageIds);
    for (const old of existing.imageIds ?? []) if (!keep.has(old)) await ctx.storage.delete(old).catch(() => {});
    await ctx.db.patch(args.id, { title: args.title.trim().slice(0, 200) || "Imported notes", doc: args.doc, imageIds: args.imageIds, updatedAt: Date.now() });
  },
});

/** Only the author can open their import. */
export const getImport = query({
  args: { id: v.id("noteImports") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const doc = await ctx.db.get(args.id);
    if (!doc || doc.authorClerkId !== identity.subject) return null;
    const ids = [...(doc.imageIds ?? []), ...(doc.blocks ?? []).flatMap((b) => (b.storageId ? [b.storageId] : []))];
    const urls: Record<string, string> = {};
    for (const id of ids) {
      const url = await ctx.storage.getUrl(id);
      if (url) urls[id] = url;
    }
    return {
      title: doc.title,
      topicName: doc.topicName,
      topicId: doc.topicId,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt ?? doc.createdAt,
      doc: doc.doc ?? null,
      imageIds: doc.imageIds ?? [],
      legacyBlocks: doc.blocks?.map((b) => ({ kind: b.kind, text: b.text ?? "", storageId: b.storageId ?? null })) ?? null,
      urls,
    };
  },
});
