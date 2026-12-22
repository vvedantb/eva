import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { internalMutation, internalQuery } from "../_generated/server";

export const generateUploadUrl = internalMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    return await ctx.storage.generateUploadUrl();
  },
});

export const getUrl = internalQuery({
  args: { storageId: v.string() },
  returns: v.union(
    v.object({
      url: v.string(),
      contentType: v.union(v.string(), v.null()),
      size: v.number(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const storageId = ctx.db.system.normalizeId("_storage", args.storageId);
    if (!storageId) return null;

    const [meta, url] = await Promise.all([
      ctx.db.system.get("_storage", storageId),
      ctx.storage.getUrl(storageId),
    ]);
    if (!meta || !url) return null;

    return {
      url,
      contentType: meta.contentType ?? null,
      size: meta.size,
    };
  },
});

export const resolveImageRefs = internalQuery({
  args: {
    refs: v.array(v.object({ name: v.string(), storageId: v.string() })),
  },
  returns: v.object({
    found: v.array(v.object({ name: v.string(), storageId: v.id("_storage") })),
    missing: v.array(v.string()),
  }),
  handler: async (ctx, args) => {
    const found: { name: string; storageId: Id<"_storage"> }[] = [];
    const missing: string[] = [];
    for (const ref of args.refs) {
      const storageId = ctx.db.system.normalizeId("_storage", ref.storageId);
      const meta = storageId
        ? await ctx.db.system.get("_storage", storageId)
        : null;
      if (storageId && meta) found.push({ name: ref.name, storageId });
      else missing.push(ref.name);
    }
    return { found, missing };
  },
});
