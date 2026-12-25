import { parseAnnotationDisplay } from "@eva/shared/previewAnnotationDisplay";
import {
  REPLY_PART_CLOSE_TAG,
  replyPartOpenTag,
  replyQuoteText,
} from "@eva/shared/coordinatorReplyParts";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { findOpenTurn } from "../_chat/turnStore";
import { sentWorkStage } from "./commentWork";
import { reportCaptures } from "./reportCaptures";
import { LIST_LIMIT } from "../_shared/readLimits";

const MAX_COMMENTS_PER_TURN = 20;

const CAPTURES_RULE =
  "The captures in the tag move from this chat to that thread: keep only the ones that show this comment's change, and remove the attribute when none do.";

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
  if (comments.length === 0) return;
  for (const sessionId of sessionIds) {
    const stage = await sentWorkStage(ctx.db, sessionId);
    for (const comment of comments) {
      const existing = await ctx.db
        .query("previewCommentTasks")
        .withIndex("by_session_and_comment", (q) =>
          q.eq("sessionId", sessionId).eq("commentId", comment._id),
        )
        .first();
      if (existing) {
        await ctx.db.patch(existing._id, { linkedAt, stage });
      } else {
        await ctx.db.insert("previewCommentTasks", {
          commentId: comment._id,
          sessionId,
          linkedAt,
          stage,
        });
      }
    }
  }
}

function taskRef(session: Doc<"sessions"> | null): string {
  if (!session) return "a task";
  return session.numId !== undefined ? `task #${session.numId}` : `task "${session.title}"`;
}

async function unansweredComment(
  db: DatabaseReader,
  link: Doc<"previewCommentTasks">,
): Promise<{ comment: Doc<"messages">; linkedAt: number } | null> {
  const [comment, latestReply] = await Promise.all([
    db.get(link.commentId),
    db
      .query("messages")
      .withIndex("by_reply_quote", (q) => q.eq("replyQuote.messageId", link.commentId))
      .order("desc")
      .first(),
  ]);
  if (!isOpenComment(comment)) return null;
  return latestReply !== null && latestReply.timestamp > link.linkedAt
    ? null
    : { comment, linkedAt: link.linkedAt };
}

/**
 * Wake lines naming the unanswered preview comments whose work went to these
 * tasks, so the coordinator can answer a finished result in the comment's
 * thread (`<reply to>` on a wake turn posts there, see
 * `splitCoordinatorTurnReply`). A comment is answered once a reply that quotes it
 * comes from a turn that started after the work was sent. The turn that sends
 * the work starts before `linkedAt`, so its own reply does not count, and
 * sending more work opens the comment again. The tag lists the captures the task
 * shared since the work was sent; the coordinator keeps the ones for this comment.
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
    const [session, captures, comments] = await Promise.all([
      db.get(sessionId),
      reportCaptures(db, sessionId),
      Promise.all(newest.map((link) => unansweredComment(db, link))),
    ]);
    for (const open of comments) {
      if (open === null) continue;
      const { comment, linkedAt } = open;
      const names = [
        ...new Set(
          captures
            .filter(({ report }) => report._creationTime >= linkedAt)
            .map(({ name }) => name),
        ),
      ];
      const words = replyQuoteText(parseAnnotationDisplay(comment.content)?.feedback ?? comment.content);
      lines.push(
        `- Preview comment ${comment._id} ("${words}") sent work to ${taskRef(session)}. When this update finishes that work or needs the commenter, put that part in ${replyPartOpenTag(comment._id, names)}…${REPLY_PART_CLOSE_TAG}; it shows only in the comment's thread, not in this chat.${names.length > 0 ? ` ${CAPTURES_RULE}` : ""}`,
      );
    }
  }
  return lines;
}
