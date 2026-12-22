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
import { isTaskEvent } from "../_messages/taskEvents";
import { isCoordinatorWakePrompt } from "./coordinatorWakeDelivery";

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

/**
 * Splits a finished coordinator reply by topic (`splitCoordinatorReply`):
 * the turn's bubble keeps the first part, and each next part becomes its own
 * assistant row, each with a quote of the person's message it answers. A
 * thread turn or a failed turn posts one bubble with no quote; only the
 * `<reply>` tags come out. Runs in the
 * same mutation that writes the reply, so no client sees the tags. On an
 * automatic wake turn only preview comments are quoted, even a single one:
 * the reply lands far from the comment, and the comments drawer shows every
 * reply that quotes its comment.
 */
export async function splitCoordinatorTurnReply(
  ctx: MutationCtx,
  params: {
    session: Doc<"sessions">;
    chatId: Id<"sessionChats">;
    turn: Doc<"turns">;
  },
): Promise<void> {
  const { turn, chatId } = params;
  if (coordinatorProjectId(params.session) === undefined) return;
  if (turn.placeholderMessageId === undefined) return;
  const reply = await ctx.db.get(turn.placeholderMessageId);
  if (!reply || reply.role !== "assistant" || !hasReplyParts(reply.content)) {
    return;
  }

  const wake = isCoordinatorWakePrompt(turn.prompt);
  const quotable = turn.replyTo === undefined && reply.errorType === undefined;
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
        isQuotablePersonMessage(row, chatId) &&
        (!wake || row.annotation !== undefined)
      ) {
        rows.set(quotedId, row);
      }
    }),
  );
  const parts = splitCoordinatorReply(reply.content, (id) => rows.has(id), {
    quoteSinglePart: wake,
  });
  const quoteOf = (messageId: string | undefined) => {
    const row = messageId === undefined ? undefined : rows.get(messageId);
    return row ? { messageId: row._id, text: replyQuoteText(row.content) } : undefined;
  };

  const [first, ...rest] = parts;
  if (!first) return;
  await ctx.db.patch(reply._id, {
    content: first.text,
    replyQuote: quoteOf(first.quotedMessageId),
  });
  const finishedAt = reply.finishedAt ?? Date.now();
  for (const part of rest) {
    await ctx.db.insert("messages", {
      parentId: chatId,
      role: "assistant",
      content: part.text,
      timestamp: reply.timestamp,
      finishedAt,
      model: reply.model,
      replyQuote: quoteOf(part.quotedMessageId),
    });
  }
}
