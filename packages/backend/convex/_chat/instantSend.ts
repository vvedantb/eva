import {
  INSTANT_SEND_GROUP_MS,
  joinInstantSends,
  sendsInstantly,
} from "@eva/shared/instantSend";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { insertQueuedUserMessage } from "../_queues/helpers";
import type { SessionChatContext } from "../_sessionChats/helpers";
import type { CoordinatorLink } from "../_projects/exchange";
import { clearOpenQuietReply } from "../_projects/quietReply";
import { sessionOwner } from "../_sessions/owner";
import { DEFAULT_AI_MODEL } from "../validators";
import { decideSteerDelivery, loadSteerTarget } from "./steer";

/** Whether a person's send that could not start a turn takes the instant path. */
export function takesInstantSend(
  context: SessionChatContext,
  params: { sentViaOrchestrator?: boolean; coordinatorLink?: CoordinatorLink },
): boolean {
  const ownerKind = sessionOwner(context.session).kind;
  return (
    params.sentViaOrchestrator !== true &&
    params.coordinatorLink === undefined &&
    ownerKind !== "projectPreview" &&
    sendsInstantly(ownerKind)
  );
}

/**
 * Instant send (rule: `@eva/shared/instantSend`). The person's message that
 * just queued shows at once as a sent bubble, and its queue row becomes
 * `shownAsSent`: the queue panel hides it and dequeue adds no second bubble.
 *
 * It joins the previous row when that is a sent bubble the agent has not got
 * yet, so close sends reach the agent as one message, in order. The row then
 * steers into the live turn when the model can take it (`native`), after a
 * short wait for more sends. Otherwise it waits and runs as the next turn;
 * the turn is never interrupted. The running turn's reply may answer it, so
 * a quiet wake reply shows in full again (`clearOpenQuietReply`).
 */
export async function sendInstantly(
  ctx: MutationCtx,
  context: SessionChatContext,
  queuedId: Id<"queuedMessages">,
): Promise<void> {
  const row = await ctx.db.get(queuedId);
  if (!row) return;
  const now = Date.now();
  const sentMessageId = await insertQueuedUserMessage(ctx, {
    chatId: context.chat._id,
    session: context.session,
    next: row,
    model: row.model ?? DEFAULT_AI_MODEL,
    providerAccountId: row.providerAccountId,
    now,
  });
  await clearOpenQuietReply(ctx, context.chat._id);

  const [previous, target] = await Promise.all([
    pendingSentRowBefore(ctx, row),
    loadSteerTarget(ctx, row.parentId),
  ]);
  const merged = previous
    ? mergeRows(previous, row, sentMessageId)
    : { ...row, sentMessageIds: [sentMessageId] };
  const native =
    target !== null &&
    decideSteerDelivery({
      hasActiveTurn: target.hasActiveTurn,
      isBusy: target.isBusy,
      runningModel: target.runningModel,
      steerModel: merged.model,
      hasAttachments: (merged.attachmentStorageIds ?? []).length > 0,
    }) === "native";
  const steer: Doc<"queuedMessages">["steer"] = native
    ? "requested"
    : undefined;

  if (previous) {
    await ctx.db.patch(previous._id, {
      content: merged.content,
      attachmentStorageIds: merged.attachmentStorageIds,
      model: merged.model,
      providerAccountId: merged.providerAccountId,
      reasoningLevel: merged.reasoningLevel,
      thinkingEnabled: merged.thinkingEnabled,
      use1mContext: merged.use1mContext,
      fastMode: merged.fastMode,
      sentMessageIds: merged.sentMessageIds,
      steer,
    });
    await ctx.db.delete(row._id);
  } else {
    await ctx.db.patch(row._id, {
      shownAsSent: true,
      sentMessageIds: merged.sentMessageIds,
      steer,
    });
  }
  if (native && target) {
    await ctx.db.patch(target.entityId, {
      steerRequestedAt: now + INSTANT_SEND_GROUP_MS,
      updatedAt: now,
    });
  }
}

async function pendingSentRowBefore(
  ctx: MutationCtx,
  row: Doc<"queuedMessages">,
): Promise<Doc<"queuedMessages"> | null> {
  const previous = await ctx.db
    .query("queuedMessages")
    .withIndex("by_parent_and_order", (q) =>
      q.eq("parentId", row.parentId).lt("order", row.order ?? row.createdAt),
    )
    .order("desc")
    .first();
  if (
    !previous ||
    previous.shownAsSent !== true ||
    previous.steer === "delivering" ||
    previous.replyTo !== undefined
  ) {
    return null;
  }
  return previous;
}

function mergeRows(
  previous: Doc<"queuedMessages">,
  next: Doc<"queuedMessages">,
  nextMessageId: Id<"messages">,
): Doc<"queuedMessages"> {
  const attachments = [
    ...(previous.attachmentStorageIds ?? []),
    ...(next.attachmentStorageIds ?? []),
  ];
  return {
    ...previous,
    content: joinInstantSends(previous.content, next.content),
    attachmentStorageIds: attachments.length > 0 ? attachments : undefined,
    model: next.model,
    providerAccountId: next.providerAccountId,
    reasoningLevel: next.reasoningLevel,
    thinkingEnabled: next.thinkingEnabled,
    use1mContext: next.use1mContext,
    fastMode: next.fastMode,
    sentMessageIds: [...(previous.sentMessageIds ?? []), nextMessageId],
  };
}
