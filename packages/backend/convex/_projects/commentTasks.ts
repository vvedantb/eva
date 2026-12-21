import { parseAnnotationDisplay } from "@eva/shared/previewAnnotationDisplay";
import {
  REPLY_PART_CLOSE_TAG,
  replyPartOpenTag,
  replyQuoteText,
} from "@eva/shared/coordinatorReplyParts";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { findOpenTurn } from "../_chat/turnStore";
import { LIST_LIMIT } from "../_shared/readLimits";

const MAX_HINTS_PER_TASK = 5;
const MAX_COMMENTS_PER_TURN = 20;

function isOpenComment(row: Doc<"messages"> | null): row is Doc<"messages"> {
  return (
    row !== null &&
    row.role === "user" &&
    row.replyTo === undefined &&
    row.annotation !== undefined &&
    row.annotation.resolvedAt === undefined
  );
}

/**
 * Records that the coordinator's open turn sent work to `sessionIds` for the
 * preview comments it answers: the comments whose `answerId` is the turn's
 * reply, and the comment a thread turn replies in.
 */
export async function linkTurnCommentsToTasks(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
  sessionIds: readonly Id<"sessions">[],
): Promise<void> {
  if (sessionIds.length === 0) return;
  const turn = await findOpenTurn(ctx, chatId);
  if (!turn) return;
  const [answered, root] = await Promise.all([
    turn.placeholderMessageId === undefined
      ? []
      : ctx.db
          .query("messages")
          .withIndex("by_answer", (q) => q.eq("answerId", turn.placeholderMessageId))
          .take(MAX_COMMENTS_PER_TURN),
    turn.replyTo === undefined ? null : ctx.db.get(turn.replyTo),
  ]);
  const comments = [...answered, root].filter(isOpenComment);
  const linkedAt = Date.now();
  for (const comment of comments) {
    for (const sessionId of sessionIds) {
      const existing = await ctx.db
        .query("previewCommentTasks")
        .withIndex("by_session_and_comment", (q) =>
          q.eq("sessionId", sessionId).eq("commentId", comment._id),
        )
        .first();
      if (existing) {
        await ctx.db.patch(existing._id, { linkedAt });
      } else {
        await ctx.db.insert("previewCommentTasks", {
          commentId: comment._id,
          sessionId,
          linkedAt,
        });
      }
    }
  }
}

function taskRef(session: Doc<"sessions"> | null): string {
  if (!session) return "a task";
  return session.numId !== undefined ? `task #${session.numId}` : `task "${session.title}"`;
}

/**
 * Wake lines naming the open preview comments whose work went to these tasks,
 * so the coordinator can answer a finished result in the comment's thread
 * (`<reply to>` on a wake turn quotes the comment, and the comments drawer
 * shows that reply).
 */
export async function commentHintLines(
  db: DatabaseReader,
  sessionIds: readonly Id<"sessions">[],
): Promise<string[]> {
  const lines: string[] = [];
  for (const sessionId of new Set(sessionIds)) {
    const links = await db
      .query("previewCommentTasks")
      .withIndex("by_session_and_comment", (q) => q.eq("sessionId", sessionId))
      .take(LIST_LIMIT);
    const newest = links.sort((a, b) => b.linkedAt - a.linkedAt);
    const [session, comments] = await Promise.all([
      db.get(sessionId),
      Promise.all(newest.map((link) => db.get(link.commentId))),
    ]);
    const open = comments.filter(isOpenComment).slice(0, MAX_HINTS_PER_TASK);
    for (const comment of open) {
      const words = replyQuoteText(parseAnnotationDisplay(comment.content)?.feedback ?? comment.content);
      lines.push(
        `- Preview comment ${comment._id} ("${words}") sent work to ${taskRef(session)}. When this update finishes that work or needs the commenter, put that part in ${replyPartOpenTag(comment._id)}…${REPLY_PART_CLOSE_TAG}; it also shows in the comment's thread.`,
      );
    }
  }
  return lines;
}
