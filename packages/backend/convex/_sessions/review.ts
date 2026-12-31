import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { syncBoardCounts } from "../_agentTasks/boardCounts";
import { isAsk } from "@eva/shared/notificationRouting";
import { reviewAskFor, reviewFromAsks } from "@eva/shared/taskMeta";

type Review = NonNullable<Doc<"sessions">["review"]>;

/** True when a mentioned person owes a reply in this session and it is `userId`. */
export function asksPerson(session: Pick<Doc<"sessions">, "review">, userId: Id<"users">): boolean {
  return reviewAskFor(session.review, userId) !== undefined;
}

const OPEN_ASKS_LIMIT = 200;

/** Unread mentions in a chat, oldest first. An ask stays unread until its person answers the asker or dismisses it. */
export async function unreadMentions(ctx: { db: DatabaseReader }, chatTarget: string): Promise<Doc<"notifications">[]> {
  return await ctx.db
    .query("notifications")
    .withIndex("by_chat_target_type_read", (q) =>
      q.eq("chatTarget", chatTarget).eq("type", "mention").eq("read", false),
    )
    .take(OPEN_ASKS_LIMIT);
}

export function isOpenAsk(mention: Doc<"notifications">): boolean {
  return isAsk(mention) && mention.archivedAt === undefined;
}

function reviewOf(asks: readonly Doc<"notifications">[]): Review | undefined {
  return reviewFromAsks(
    asks.map(({ userId, createdAt, askedBy }) => ({
      userId,
      askedAt: createdAt,
      ...(askedBy !== undefined ? { askedBy } : {}),
    })),
  );
}

/** Who owes a reply in the project's own chat. Worked out on read: projects are few and listed whole. */
export async function projectChatReview(
  ctx: { db: DatabaseReader },
  projectId: Id<"projects">,
): Promise<Review | undefined> {
  return reviewOf((await unreadMentions(ctx, projectId)).filter(isOpenAsk));
}

async function closeAsks(ctx: MutationCtx, asks: readonly Doc<"notifications">[]): Promise<void> {
  await Promise.all(asks.map((ask) => ctx.db.patch(ask._id, { read: true })));
}

/** A Done project waits on no one, like a Done session. */
export async function closeProjectChatAsks(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  await closeAsks(ctx, (await unreadMentions(ctx, projectId)).filter(isOpenAsk));
}

function sameReview(a: Review | undefined, b: Review | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return (
    a.waitingOn.length === b.waitingOn.length &&
    a.waitingOn.every((ask, i) => {
      const other = b.waitingOn[i];
      return (
        ask.userId === other?.userId &&
        ask.askedAt === other.askedAt &&
        ask.askedBy === other.askedBy
      );
    })
  );
}

/**
 * Sets a session's `review` from its open asks: the unread mentions Jev
 * routed as a request. In Review on the Board is exactly this field. A Done
 * session closes its asks, so no one is waited on for finished work. Call it
 * after anything that opens or ends an ask, or changes the session's status.
 */
export async function syncSessionReview(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const [session, mentions] = await Promise.all([
    ctx.db.get(sessionId),
    unreadMentions(ctx, sessionId),
  ]);
  if (!session) return;
  const asks = mentions.filter(isOpenAsk);
  const finished = session.workStatus === "done";
  if (finished) await closeAsks(ctx, asks);
  const review = finished || session.workStatus === undefined ? undefined : reviewOf(asks);
  if (sameReview(session.review, review)) return;
  await ctx.db.patch(sessionId, { review });
  await syncBoardCounts(ctx.db, session, { ...session, review });
  if (session.projectActivityId) await ctx.db.patch(session.projectActivityId, { review });
}

/** `syncSessionReview` for every session the notifications point at. */
export async function syncReviewsOf(
  ctx: MutationCtx,
  notifications: readonly Pick<Doc<"notifications">, "type" | "chatTarget">[],
): Promise<void> {
  const sessionIds = new Set<Id<"sessions">>();
  for (const { type, chatTarget } of notifications) {
    if (type !== "mention" || chatTarget === undefined) continue;
    const sessionId = ctx.db.normalizeId("sessions", chatTarget);
    if (sessionId) sessionIds.add(sessionId);
  }
  for (const sessionId of sessionIds) await syncSessionReview(ctx, sessionId);
}

/** Closes what the author of `withdrawal` still asks of the same person in the same chat. */
export async function withdrawAsks(
  ctx: MutationCtx,
  withdrawal: Doc<"notifications">,
): Promise<void> {
  await ctx.db.patch(withdrawal._id, { urgency: "low", read: true });
  if (withdrawal.chatTarget === undefined || withdrawal.askedBy === undefined) return;
  const asks = (await unreadMentions(ctx, withdrawal.chatTarget)).filter(
    (row) =>
      row.userId === withdrawal.userId &&
      row.askedBy === withdrawal.askedBy &&
      row.createdAt <= withdrawal.createdAt,
  );
  await Promise.all(asks.map((ask) => ctx.db.patch(ask._id, { read: true })));
  await syncReviewsOf(ctx, [withdrawal]);
}
