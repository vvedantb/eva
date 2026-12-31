import { v } from "convex/values";
import { isSystemSentMessage } from "@eva/shared";
import {
  canReactTo,
  withReaction,
  type MessageReaction,
} from "@eva/shared/messageReactions";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { ChatParentId } from "../_validators/tableFields";
import { findOpenTurn } from "../_chat/turnStore";
import { isTaskEvent } from "./taskEvents";

const TARGET_SCAN = 50;

export const evaReactionResultValidator = v.union(
  v.object({ status: v.literal("saved"), messageId: v.id("messages") }),
  v.object({ status: v.literal("refused"), reason: v.string() }),
);

export async function saveReaction(
  ctx: MutationCtx,
  message: Doc<"messages">,
  reaction: MessageReaction<Id<"users">>,
  on: boolean,
): Promise<void> {
  if (isTaskEvent(message) || !canReactTo(message)) {
    throw new Error("This message cannot take a reaction.");
  }
  await ctx.db.patch(message._id, {
    reactions: withReaction(message.reactions, reaction, on),
  });
}

/**
 * The message Eva answers now: the newest one written to her in the thread her
 * open turn answers (else that thread's root), or in the chat itself. Null when
 * an automatic message woke her, so she never reacts to an older, unrelated one.
 */
export async function messageEvaAnswers(
  ctx: QueryCtx,
  parentId: ChatParentId,
): Promise<Doc<"messages"> | null> {
  const rootId = (await findOpenTurn(ctx, parentId))?.replyTo;
  const newest = await ctx.db
    .query("messages")
    .withIndex("by_parent_and_reply_to", (q) =>
      q.eq("parentId", parentId).eq("replyTo", rootId),
    )
    .order("desc")
    .take(TARGET_SCAN);
  const asked =
    newest.find(
      (row) =>
        row.role === "user" &&
        row.quiet !== true &&
        row.isSystemAlert !== true &&
        !isTaskEvent(row),
    ) ?? (rootId === undefined ? null : await ctx.db.get(rootId));
  return asked?.role === "user" && !isSystemSentMessage(asked) ? asked : null;
}
