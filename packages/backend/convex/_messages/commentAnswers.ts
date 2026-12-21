import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

const MAX_COMMENTS_PER_ANSWER = 50;

/**
 * Points each preview comment among `messageIds` (a turn's prompt messages)
 * at `answerId`, the assistant message that answers it. Other messages stay
 * as they are, so callers pass every prompt message of the turn.
 */
export async function linkCommentAnswers(
  ctx: MutationCtx,
  messageIds: readonly Id<"messages">[],
  answerId: Id<"messages">,
): Promise<void> {
  await Promise.all(
    messageIds.map(async (id) => {
      const row = await ctx.db.get(id);
      if (row?.annotation !== undefined && row.replyTo === undefined) {
        await ctx.db.patch(id, { answerId });
      }
    }),
  );
}

/** A retried turn's new assistant message takes over the comments the failed one answered. */
export async function moveCommentAnswers(
  ctx: MutationCtx,
  from: Id<"messages">,
  to: Id<"messages">,
): Promise<void> {
  const comments = await ctx.db
    .query("messages")
    .withIndex("by_answer", (q) => q.eq("answerId", from))
    .take(MAX_COMMENTS_PER_ANSWER);
  await Promise.all(
    comments.map((comment) => ctx.db.patch(comment._id, { answerId: to })),
  );
}
