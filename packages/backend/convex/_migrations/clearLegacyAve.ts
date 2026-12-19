import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation } from "../_generated/server";

const BATCH = 200;

/**
 * Drops the old Manager Ave history (`aveMessages`) and the run-state fields
 * of `aveThreads`, one batch per run until both are empty. Every old thread
 * without an Ave session is archived, so each user starts a fresh Ave chat.
 */
export const clearLegacyAve = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ messagesDeleted: v.number(), threadsCleared: v.number() }),
  handler: async (ctx, args) => {
    const messages = await ctx.db.query("aveMessages").take(BATCH);
    for (const message of messages) await ctx.db.delete(message._id);

    const page = await ctx.db
      .query("aveThreads")
      .paginate({ cursor: args.cursor ?? null, numItems: BATCH });
    const threads = page.page.filter((thread) => thread.status !== undefined);
    const now = Date.now();
    for (const thread of threads) {
      await ctx.db.patch(thread._id, {
        status: undefined,
        runId: undefined,
        runStartedAt: undefined,
        runMessageId: undefined,
        rerunRequested: undefined,
        cancelRequested: undefined,
        archivedAt:
          thread.archivedAt ?? (thread.sessionId === undefined ? now : undefined),
        updatedAt: now,
      });
    }

    if (messages.length === BATCH || !page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.clearLegacyAve, {
        cursor: page.isDone ? undefined : page.continueCursor,
      });
    }
    return { messagesDeleted: messages.length, threadsCleared: threads.length };
  },
});
