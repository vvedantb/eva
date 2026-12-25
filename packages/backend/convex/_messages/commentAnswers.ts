import {
  isTurnMaxRuntimeError,
  TURN_CONTINUE_PROMPT,
  USAGE_LIMIT_RESUME_PROMPT,
} from "@eva/shared/agentTurnLimits";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { findLatestTurn } from "../_chat/turnStore";
import { resultTargetMessage } from "../_sessions/resultTarget";
import { bumpThreadRoot, dropFromThreadCount } from "./replies";
import { scanNewestChatRows } from "./taskEvents";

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

/**
 * The thread a new turn answers in: its preview comment, when that is all the
 * turn answers. A turn for several messages has no single thread, so it
 * answers in the main chat.
 */
export async function commentThreadOf(
  ctx: QueryCtx,
  promptIds: readonly Id<"messages">[],
): Promise<Id<"messages"> | undefined> {
  const [promptId] = promptIds;
  if (promptId === undefined || promptIds.length > 1) return undefined;
  const row = await ctx.db.get(promptId);
  return row?.annotation !== undefined && row.replyTo === undefined ? row._id : undefined;
}

/**
 * The thread the chat's newest answer belongs to. Its turn remembers the
 * thread while a usage-limited answer waits in the main chat.
 */
export async function answerThreadOf(
  ctx: QueryCtx,
  chatId: Id<"sessionChats">,
  answer: Doc<"messages">,
): Promise<Id<"messages"> | undefined> {
  if (answer.replyTo !== undefined) return answer.replyTo;
  const turn = await findLatestTurn(ctx, chatId);
  return turn?.placeholderMessageId === answer._id ? turn.replyTo : undefined;
}

export function isAutomaticContinue(content: string): boolean {
  return content === USAGE_LIMIT_RESUME_PROMPT || content === TURN_CONTINUE_PROMPT;
}

/** The answer an automatic continue carries on: the newest one, if a limit cut it off. */
export async function cutOffAnswer(
  ctx: QueryCtx,
  chatId: Id<"sessionChats">,
): Promise<Doc<"messages"> | null> {
  for await (const row of scanNewestChatRows(ctx.db, chatId, MAX_ROWS_TO_SCAN)) {
    const newest = resultTargetMessage([row]);
    if (!newest) continue;
    return newest.errorType === "rate_limit" || isTurnMaxRuntimeError(newest.content)
      ? newest
      : null;
  }
  return null;
}

/**
 * Shows a comment's usage-limited answer in the main chat while it waits: the
 * recovery card, its retry and the queue hold read the main chat only. The
 * comment keeps its `answerId`, so its thread shows the answer too.
 */
export async function showLimitedAnswerInChat(
  ctx: MutationCtx,
  answerId: Id<"messages">,
): Promise<void> {
  const answer = await ctx.db.get(answerId);
  if (answer?.errorType !== "rate_limit" || answer.replyTo === undefined) return;
  const root = await ctx.db.get(answer.replyTo);
  if (root?.answerId !== answerId) return;
  await ctx.db.patch(answerId, { replyTo: undefined });
  await dropFromThreadCount(ctx, root._id);
}

/** Puts a cut-off answer back in the thread its work carries on in, so the recovery card goes. */
export async function returnAnswerToThread(
  ctx: MutationCtx,
  answer: Doc<"messages">,
  rootId: Id<"messages">,
): Promise<void> {
  if (answer.replyTo !== undefined) return;
  await ctx.db.patch(answer._id, { replyTo: rootId });
  await bumpThreadRoot(ctx, rootId, undefined);
}

const MAX_ROWS_TO_SCAN = 50;

async function isFollowUp(ctx: QueryCtx, row: Doc<"messages">): Promise<boolean> {
  if (row.replyTo === undefined) return false;
  return (await ctx.db.get(row.replyTo))?.answerId !== row._id;
}

/**
 * A turn takes over the comments of the usage-limited turns just before it,
 * back to the last reply that worked: the auto-resume and the next message
 * carry on that work, so the comment's thread and task link follow. Later
 * replies in a thread do not count.
 */
export async function claimUsageLimitedComments(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
  answerId: Id<"messages">,
): Promise<void> {
  for await (const row of scanNewestChatRows(ctx.db, chatId, MAX_ROWS_TO_SCAN)) {
    if (
      row._id === answerId ||
      row.role !== "assistant" ||
      row.isSystemAlert === true ||
      (await isFollowUp(ctx, row))
    ) {
      continue;
    }
    if (row.errorType !== "rate_limit") return;
    await moveCommentAnswers(ctx, row._id, answerId);
  }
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
