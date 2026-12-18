import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation } from "../_generated/server";
import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { scopeCheckValidator } from "../_validators/shapes";

export const setScopeCheck = internalMutation({
  args: { messageId: v.id("messages"), scopeCheck: scopeCheckValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    const message = await ctx.db.get(args.messageId);
    if (!message) return null;
    await ctx.db.patch(args.messageId, { scopeCheck: args.scopeCheck });
    return null;
  },
});

export async function scheduleScopeCheck(
  ctx: MutationCtx,
  message: { _id: Id<"messages">; beforeSha?: string; afterSha?: string },
): Promise<void> {
  const { beforeSha, afterSha } = message;
  if (beforeSha === undefined || afterSha === undefined) return;
  if (beforeSha === afterSha) return;
  await ctx.scheduler.runAfter(0, internal.scopeCheck.evaluateTurn, {
    messageId: message._id,
    attempt: 1,
  });
}
