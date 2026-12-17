import { internalMutation, type MutationCtx } from "../_generated/server";
import { v } from "convex/values";
import { remindNotification } from "../notifications";

/** A waiting item is raised again once it has waited this long since it arrived or was last raised. */
export const REMIND_AFTER_MS = 3 * 24 * 60 * 60 * 1000;
/** Items older than this are left alone: the sweep never digs up old history. */
export const REMIND_HORIZON_MS = 28 * 24 * 60 * 60 * 1000;

const MENTION_SCAN = 200;

/** Whether an item that arrived at `createdAt` (last raised at `remindedAt`) is due a reminder at `now`. */
export function reminderDue(
  item: { createdAt: number; remindedAt?: number },
  now: number,
): boolean {
  if (now - item.createdAt > REMIND_HORIZON_MS) return false;
  return now - (item.remindedAt ?? item.createdAt) >= REMIND_AFTER_MS;
}

/**
 * The daily 3-day reminder (`crons.ts`). Raises again what still waits on
 * someone: a mention nobody answered (it stays unread until its reader posts,
 * see `waitsForReply`). It goes back to the top of the Inbox, unread, with
 * push and email by the person's settings. Bounded per run; safe to run twice.
 */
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
    (row) => row.archivedAt === undefined && reminderDue(row, now),
  );
  await Promise.all(due.map((row) => remindNotification(ctx, row, now)));
  return due.length;
}
