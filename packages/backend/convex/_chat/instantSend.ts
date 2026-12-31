import {
  INSTANT_SEND_GROUP_MS,
  joinInstantSends,
  sendsInstantly,
} from "@eva/shared/instantSend";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { resolveExperimentalFlags } from "../_auth/experimentalFlags";
import { insertQueuedUserMessage, usageLimitHoldFor } from "../_queues/helpers";
import type { SessionChatContext } from "../_sessionChats/helpers";
import { LIST_LIMIT } from "../_shared/readLimits";
import type { CoordinatorLink } from "../_projects/exchange";
import { sessionOwner } from "../_sessions/owner";
import { DEFAULT_AI_MODEL, type SystemSender } from "../validators";
import { decideSteerDelivery, loadSteerTarget } from "./steer";

/**
 * Coordinator chats send every message at once. Other chats do so for a person
 * with the `messagingChat` flag, except while the account is at its usage
 * limit: the queue panel is where they move the message to another account.
 */
export async function takesInstantSend(
  ctx: QueryCtx,
  context: SessionChatContext,
  params: {
    userId: Id<"users">;
    personTyped: boolean;
    systemSender?: SystemSender;
    sentViaOrchestrator?: boolean;
    coordinatorLink?: CoordinatorLink;
  },
  queuedId: Id<"queuedMessages">,
): Promise<boolean> {
  const ownerKind = sessionOwner(context.session).kind;
  if (
    params.sentViaOrchestrator === true ||
    params.coordinatorLink !== undefined ||
    ownerKind === "projectPreview"
  ) {
    return false;
  }
  if (sendsInstantly(ownerKind, false)) return true;
  if (!params.personTyped || params.systemSender !== undefined) return false;
  const [user, row] = await Promise.all([
    ctx.db.get(params.userId),
    ctx.db.get(queuedId),
  ]);
  if (!row || !sendsInstantly(ownerKind, resolveExperimentalFlags(user).messagingChat)) {
    return false;
  }
  return (await usageLimitHoldFor(ctx, context.chat._id, row, row.providerAccountId)) === null;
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
 * the turn is never interrupted.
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

  const [previous, target] = await Promise.all([
    pendingSentRowBefore(ctx, row),
    loadSteerTarget(ctx, row.parentId),
  ]);
  const merged = previous
    ? mergeRows(previous, row, sentMessageId)
    : { ...row, sentMessageIds: [sentMessageId], sentContents: [row.content] };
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
      fromPerson: merged.fromPerson,
      attachmentStorageIds: merged.attachmentStorageIds,
      model: merged.model,
      providerAccountId: merged.providerAccountId,
      reasoningLevel: merged.reasoningLevel,
      thinkingEnabled: merged.thinkingEnabled,
      use1mContext: merged.use1mContext,
      fastMode: merged.fastMode,
      sentMessageIds: merged.sentMessageIds,
      sentContents: merged.sentContents,
      steer,
    });
    await ctx.db.delete(row._id);
  } else {
    await ctx.db.patch(row._id, {
      shownAsSent: true,
      sentMessageIds: merged.sentMessageIds,
      sentContents: merged.sentContents,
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
    fromPerson: previous.fromPerson === true && next.fromPerson === true && previous.userId === next.userId,
    attachmentStorageIds: attachments.length > 0 ? attachments : undefined,
    model: next.model,
    providerAccountId: next.providerAccountId,
    reasoningLevel: next.reasoningLevel,
    thinkingEnabled: next.thinkingEnabled,
    use1mContext: next.use1mContext,
    fastMode: next.fastMode,
    sentMessageIds: [...(previous.sentMessageIds ?? []), nextMessageId],
    sentContents: previous.sentContents && [...previous.sentContents, next.content],
  };
}

/**
 * The queue rows that still hold sent bubbles the agent has not got, by
 * message id. A row goes when a turn takes it; while it steers in
 * (`delivering`), the agent may already have it.
 */
export async function unsentRowsByMessage(
  ctx: QueryCtx,
  chatId: Id<"sessionChats">,
): Promise<Map<Id<"messages">, Doc<"queuedMessages">>> {
  const rows = await ctx.db
    .query("queuedMessages")
    .withIndex("by_parent_and_created", (q) => q.eq("parentId", chatId))
    .take(LIST_LIMIT);
  return new Map(
    rows
      .filter((row) => row.shownAsSent === true && row.steer !== "delivering")
      .flatMap((row) => (row.sentMessageIds ?? []).map((id) => [id, row] as const)),
  );
}

/** Whether one bubble can leave the row: alone in it, or with its own prompt text on record. */
export function canTakeOutSend(row: Doc<"queuedMessages">): boolean {
  const ids = row.sentMessageIds ?? [];
  return ids.length === 1 || row.sentContents?.length === ids.length;
}

/** Takes one sent bubble out of its queue row; the sends joined with it still go. */
export async function takeOutSend(
  ctx: MutationCtx,
  row: Doc<"queuedMessages">,
  message: Doc<"messages">,
): Promise<void> {
  const left = (row.sentMessageIds ?? []).flatMap((id, index) =>
    id === message._id ? [] : [{ id, content: row.sentContents?.[index] ?? "" }],
  );
  const [first] = left;
  if (!first) {
    await ctx.db.delete(row._id);
    return;
  }
  const files = (row.attachmentStorageIds ?? []).filter(
    (id) => !message.attachmentStorageIds?.includes(id),
  );
  await ctx.db.patch(row._id, {
    userId: (await ctx.db.get(first.id))?.userId ?? row.userId,
    content: left.map((send) => send.content).reduce(joinInstantSends),
    attachmentStorageIds: files.length > 0 ? files : undefined,
    sentMessageIds: left.map((send) => send.id),
    sentContents: left.map((send) => send.content),
  });
}
