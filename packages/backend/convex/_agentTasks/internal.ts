import { v } from "convex/values";
import { parseGeneratedTags } from "@eva/shared";
import { internalMutation } from "../_generated/server";
import { loadWorkSessionForWrite } from "../_sessions/record";
import { normalizeTaskTags } from "./helpers";

export const applyGeneratedTags = internalMutation({
  args: { sessionId: v.id("sessions"), tags: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await loadWorkSessionForWrite(ctx, args.sessionId);
    if (!session) return null;
    const current = session.tags ?? [];
    const generated = parseGeneratedTags(args.tags.join(","), current);
    if (generated.length === 0) return null;
    const merged = normalizeTaskTags([...current, ...generated]);
    if (!merged || merged.length === current.length) return null;
    await ctx.db.patch(args.sessionId, { tags: merged, updatedAt: Date.now() });
    return null;
  },
});
