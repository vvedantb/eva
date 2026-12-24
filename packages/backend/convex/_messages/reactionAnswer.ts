import { isSilentReply, isSystemSentMessage, threadAnswerContent } from "@eva/shared";
import {
  endsWithYesNoQuestion,
  reactionAnswer,
  type MessageReactionKey,
} from "@eva/shared/messageReactions";
import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { AuthMutationCtx } from "../_sessions/mutations";
import { sendChatMessage } from "../chats";
import { resolveMobileChat } from "../_mobile/chatTarget";
import { replyIn } from "../_threads/thread";
import { isTaskEvent } from "./taskEvents";

const NEWER_ROW_SCAN = 50;

/** Nothing the reader sees as an answer or a newer Eva reply came after it. */
async function isLatestInConversation(
  ctx: QueryCtx,
  message: Doc<"messages">,
): Promise<boolean> {
  const newer = await ctx.db
    .query("messages")
    .withIndex("by_parent_and_reply_to", (q) =>
      q
        .eq("parentId", message.parentId)
        .eq("replyTo", message.replyTo)
        .gt("_creationTime", message._creationTime),
    )
    .take(NEWER_ROW_SCAN);
  return (
    newer.length < NEWER_ROW_SCAN &&
    newer.every(
      (row) =>
        row.isSystemAlert === true ||
        row.quiet === true ||
        isTaskEvent(row) ||
        isSystemSentMessage(row) ||
        isSilentReply(row),
    )
  );
}

/**
 * Sends a person's ✅ or ❌ on Eva's open yes/no question as their answer, in
 * the chat or the thread she asked in. Any other reaction starts nothing. A
 * question card (`pendingQuestion`) has its own options, so it is left alone.
 */
export async function answerByReaction(
  ctx: AuthMutationCtx,
  message: Doc<"messages">,
  key: MessageReactionKey,
): Promise<void> {
  const answer = reactionAnswer(key);
  if (
    answer === undefined ||
    message.role !== "assistant" ||
    message.finishedAt === undefined ||
    message.errorType !== undefined ||
    message.pendingQuestion !== undefined ||
    !endsWithYesNoQuestion(message.content) ||
    !(await isLatestInConversation(ctx, message))
  ) {
    return;
  }
  const chat = (await resolveMobileChat(ctx.db, message.parentId))?.chat;
  if (!chat?.canReply || chat.session?.archived) return;
  if (message.replyTo !== undefined) {
    await replyIn(ctx, {
      userId: ctx.userId,
      rootId: message.replyTo,
      content: threadAnswerContent(answer),
      attachmentStorageIds: [],
    });
    return;
  }
  await sendChatMessage(ctx, {
    target: message.parentId,
    message: chat.project ? threadAnswerContent(answer) : answer,
    timeZone: undefined,
  });
}
