import { internalMutation, type MutationCtx } from "../_generated/server";
import { v } from "convex/values";
import { waitsForReply } from "@eva/shared/notificationRouting";
import { remindNotification } from "../notifications";

export const REMIND_AFTER_MS = 3 * 24 * 60 * 60 * 1000;
export const REMIND_HORIZON_MS = 28 * 24 * 60 * 60 * 1000;

const MENTION_SCAN = 200;

export function reminderDue(
  item: { createdAt: number; remindedAt?: number },
  now: number,
): boolean {
  if (now - item.createdAt > REMIND_HORIZON_MS) return false;
  return now - (item.remindedAt ?? item.createdAt) >= REMIND_AFTER_MS;
}

export const remindWaiting = internalMutation({
  args: {},
  returns: v.object({ mentions: v.number() }),
  handler: async (ctx) => {
    const mentions = await remindMentions(ctx, Date.now());
    return { mentions };
  },
});

async function remindMentions(ctx: MutationCtx, now: number): Promise<number> {
  const waiting = await ctx.db
    .query("notifications")
    .withIndex("by_type_and_read_and_createdAt", (q) =>
      q
        .eq("type", "mention")
        .eq("read", false)
        .gte("createdAt", now - REMIND_HORIZON_MS)
        .lte("createdAt", now - REMIND_AFTER_MS),
    )
    .take(MENTION_SCAN);
  const due = waiting.filter(
    (row) =>
      waitsForReply(row) && row.archivedAt === undefined && reminderDue(row, now),
  );
  await Promise.all(due.map((row) => remindNotification(ctx, row, now)));
  return due.length;
}
