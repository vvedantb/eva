import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { normalizeAIModel, supportsNativeSteer } from "../validators";
import { drainChatQueueQuietly } from "../_queues/helpers";
import { findOpenChatQuestion } from "../pendingQuestions";
import { loadSessionChat } from "../_sessionChats/helpers";
import { cancelChatExecution } from "../_sessions/execution";
import type { ChatEntityId } from "./surfaceAdapters";
import { openTurnWorkflowId } from "./turnProjection";

/**
 * Steering: the user presses Steer on a queued message to send it now and
 * redirect the running agent (the queue never steers on its own).
 *
 * - `native`: the warm Claude/Codex daemon injects the message into its live
 *   turn. The row waits as `steer: "requested"` and the entity carries
 *   `steerRequestedAt`; the daemon's next claim takes it ("delivering") and
 *   acks it on the claim after (`./steerClaim.ts`). A delivered row is
 *   deleted. A rejected row, or one the turn ended before, stays at the
 *   front and runs as the next queued turn.
 * - `interrupt`: every other provider (Cursor, OpenCode), a model switch or
 *   an attachment. The row moves to the front and the turn is cancelled; the
 *   cancel drains the queue, so the steer starts the next turn.
 * - `send`: nothing runs, so the row moves to the front and sends now.
 *
 * A coordinator chat requests `native` steers by itself (`./instantSend.ts`).
 */
export type SteerDelivery = "native" | "interrupt" | "send";

/** Pure routing for one steer. Exported for tests. */
export function decideSteerDelivery(params: {
  hasActiveTurn: boolean;
  isBusy: boolean;
  runningModel: string | undefined;
  steerModel: string | undefined;
  hasAttachments: boolean;
}): SteerDelivery {
  if (!params.hasActiveTurn) return params.isBusy ? "interrupt" : "send";
  const runningModel = normalizeAIModel(params.runningModel);
  const steerModel = normalizeAIModel(params.steerModel ?? runningModel);
  const native =
    supportsNativeSteer(runningModel) &&
    steerModel === runningModel &&
    !params.hasAttachments;
  return native ? "native" : "interrupt";
}

export type SteerTarget = {
  entityId: ChatEntityId;
  hasActiveTurn: boolean;
  isBusy: boolean;
  runningModel: string | undefined;
  interrupt: () => Promise<void>;
};

export async function loadSteerTarget(
  ctx: MutationCtx,
  parentId: Doc<"queuedMessages">["parentId"],
): Promise<SteerTarget | null> {
  const chatId = ctx.db.normalizeId("sessionChats", parentId);
  if (chatId) {
    const context = await loadSessionChat(ctx.db, chatId);
    if (!context) return null;
    const { chat } = context;
    return {
      entityId: chatId,
      hasActiveTurn: (await openTurnWorkflowId(ctx, chatId)) !== undefined,
      isBusy: chat.syntheticTurnMessageId !== undefined,
      runningModel: chat.lastModel,
      interrupt: () =>
        cancelChatExecution(ctx, context, { holdQueue: false }),
    };
  }
  return null;
}

async function moveToFront(
  ctx: MutationCtx,
  message: Doc<"queuedMessages">,
): Promise<void> {
  const first = await ctx.db
    .query("queuedMessages")
    .withIndex("by_parent_and_order", (q) =>
      q.eq("parentId", message.parentId),
    )
    .order("asc")
    .first();
  if (!first || first._id === message._id) return;
  await ctx.db.patch(message._id, { order: (first.order ?? 0) - 1 });
}

/** Sends one queued message now and redirects the running agent with it. */
export async function steerQueuedMessage(
  ctx: MutationCtx,
  message: Doc<"queuedMessages">,
): Promise<SteerDelivery | null> {
  if (message.steer !== undefined) return null;
  const target = await loadSteerTarget(ctx, message.parentId);
  if (!target) return null;
  await ctx.db.patch(target.entityId, { queueHeldAt: undefined });
  await moveToFront(ctx, message);
  const delivery = decideSteerDelivery({
    hasActiveTurn: target.hasActiveTurn,
    isBusy: target.isBusy,
    runningModel: target.runningModel,
    steerModel: message.model,
    hasAttachments: (message.attachmentStorageIds ?? []).length > 0,
  });
  if (delivery === "native") {
    const now = Date.now();
    await ctx.db.patch(message._id, { steer: "requested" });
    await ctx.db.patch(target.entityId, {
      steerRequestedAt: now,
      updatedAt: now,
    });
  } else if (delivery === "interrupt") {
    await target.interrupt();
  } else {
    const question = await findOpenChatQuestion(ctx.db, target.entityId);
    if (question) {
      await ctx.db.patch(question._id, { pendingQuestion: undefined });
    }
    await drainChatQueueQuietly(ctx, target.entityId);
  }
  return delivery;
}
