import { isSystemSentMessage } from "@eva/shared";
import {
  hasReplyParts,
  parseReplyParts,
  replyQuoteText,
  splitCoordinatorReply,
} from "@eva/shared/coordinatorReplyParts";
import type { MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { coordinatorProjectId } from "../_sessions/record";
import { notifyThreadAnswer } from "../_mentions/notifyChatMentions";
import { bumpThreadRoot } from "../_messages/replies";
import { isTaskEvent } from "../_messages/taskEvents";
import { isCoordinatorWakePrompt } from "./coordinatorWakeDelivery";
import { findCommentCaptures, removeFromReports, withCaptures } from "./reportCaptures";

function isQuotablePersonMessage(
  row: Doc<"messages"> | null,
  chatId: Id<"sessionChats">,
): row is Doc<"messages"> {
  return (
    row !== null &&
    row.parentId === chatId &&
    row.role === "user" &&
    row.replyTo === undefined &&
    row.isSystemAlert !== true &&
    !isTaskEvent(row) &&
    !isSystemSentMessage(row)
  );
}

function threadOfPart(
  quoted: Doc<"messages"> | undefined,
  turnThread: Id<"messages"> | undefined,
): Id<"messages"> | undefined {
  if (quoted === undefined) return turnThread;
  return quoted.annotation === undefined ? undefined : quoted._id;
}

/**
 * Splits a finished coordinator reply by topic (`splitCoordinatorReply`):
 * the turn's bubble keeps the first part, and each next part becomes its own
 * assistant row, each with a quote of the person's message it answers. A
 * failed turn posts one bubble with no quote; only the `<reply>` tags come
 * out. Runs in the same mutation that writes the reply, so no client sees the
 * tags.
 *
 * A part that answers a preview comment posts in that comment's thread and
 * notifies the commenter, and a part that answers a chat message posts in the
 * main chat. Any other part stays where the turn answers. On an automatic wake
 * turn only preview comments are quoted, even a single one. The turn's own row
 * takes the first part that stays, and moves only when none does. The quote
 * stays on thread parts: `unansweredComment` and `evaPostsOf` read it.
 *
 * The captures a preview comment's part names move with it, from the task's
 * report in the main chat to the thread. All others stay on the report.
 */
export async function splitCoordinatorTurnReply(
  ctx: MutationCtx,
  params: {
    session: Doc<"sessions">;
    chat: Doc<"sessionChats">;
    turn: Doc<"turns">;
  },
): Promise<void> {
  const { session, turn, chat } = params;
  if (coordinatorProjectId(session) === undefined) return;
  if (turn.placeholderMessageId === undefined) return;
  const reply = await ctx.db.get(turn.placeholderMessageId);
  if (!reply || reply.role !== "assistant" || !hasReplyParts(reply.content)) {
    return;
  }

  const wake = isCoordinatorWakePrompt(turn.prompt);
  const quotable = reply.errorType === undefined;
  const quotedIds = quotable
    ? new Set(
        parseReplyParts(reply.content).flatMap((part) =>
          part.quotedMessageId === undefined ? [] : [part.quotedMessageId],
        ),
      )
    : new Set<string>();
  const rows = new Map<string, Doc<"messages">>();
  await Promise.all(
    [...quotedIds].map(async (quotedId) => {
      const id = ctx.db.normalizeId("messages", quotedId);
      const row = id ? await ctx.db.get(id) : null;
      if (
        isQuotablePersonMessage(row, chat._id) &&
        (!wake || row.annotation !== undefined)
      ) {
        rows.set(quotedId, row);
      }
    }),
  );
  const parts = splitCoordinatorReply(reply.content, (id) => rows.has(id), {
    quoteSinglePart: wake,
  });
  const bubbles = await Promise.all(
    parts.map(async (part) => {
      const quoted =
        part.quotedMessageId === undefined ? undefined : rows.get(part.quotedMessageId);
      const captures =
        quoted?.annotation === undefined
          ? []
          : await findCommentCaptures(ctx.db, {
              commentId: quoted._id,
              names: part.captures ?? [],
              before: turn.turnStartedAt,
            });
      return { text: part.text, quoted, threadId: threadOfPart(quoted, turn.replyTo), captures };
    }),
  );
  const own = bubbles.find((bubble) => bubble.threadId === turn.replyTo) ?? bubbles[0];
  if (!own) return;
  const finishedAt = reply.finishedAt ?? Date.now();
  for (const bubble of bubbles) {
    const { quoted, threadId, captures } = bubble;
    const placed = {
      content: bubble.text,
      replyQuote: quoted
        ? { messageId: quoted._id, text: replyQuoteText(quoted.content) }
        : undefined,
      replyTo: threadId,
      ...withCaptures(bubble === own ? reply : {}, captures),
    };
    if (bubble === own) {
      await ctx.db.patch(reply._id, placed);
    } else {
      await ctx.db.insert("messages", {
        parentId: chat._id,
        role: "assistant",
        timestamp: reply.timestamp,
        finishedAt,
        model: reply.model,
        ...placed,
      });
    }
    if (threadId === undefined || (bubble === own && threadId === turn.replyTo)) continue;
    await bumpThreadRoot(ctx, threadId, undefined, finishedAt);
    if (threadId === turn.replyTo || quoted?.userId === undefined) continue;
    await notifyThreadAnswer(ctx, {
      askerId: quoted.userId,
      rootId: threadId,
      content: bubble.text,
      surface: { kind: "session", session, chat },
    });
  }
  await removeFromReports(ctx, bubbles.flatMap((bubble) => bubble.captures));
}
