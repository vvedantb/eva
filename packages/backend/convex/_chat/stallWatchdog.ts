import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { cancelTrackedWorkflow } from "../workflowManager";
import {
  clearStreamingActivity,
  finalizeCancelledAssistantMessage,
} from "../streaming";
import type { ChatAlert, ChatSurfaceAdapter } from "./surfaceAdapters";
import { closeTurnForWorkflow } from "./turnStore";
import { insertTurnFollowUp } from "../_messages/replies";
import {
  detachPendingQuestions,
  findOpenChatQuestion,
} from "../pendingQuestions";
import { newestChatRows } from "../_messages/taskEvents";

export async function cancelStaleWorkflow(
  ctx: MutationCtx,
  workflowId: string,
  streamingEntityIds: string[],
): Promise<void> {
  await cancelTrackedWorkflow(ctx, workflowId);
  for (const entityId of streamingEntityIds) {
    await clearStreamingActivity(ctx, entityId);
  }
}

type ChatId = Id<"sessionChats">;

export async function finalizeStaleChatTurn<TId extends ChatId, TEntity>(
  ctx: MutationCtx,
  adapter: ChatSurfaceAdapter<TId, TEntity>,
  id: TId,
  entity: TEntity,
  workflowId: string,
  alert: ChatAlert,
  opts: { sandboxStopped?: boolean } = {},
): Promise<void> {
  const streamEntityId = adapter.streamingEntityId(id);
  const streaming = await ctx.db
    .query("streamingActivity")
    .withIndex("by_entity", (q) => q.eq("entityId", streamEntityId))
    .first();

  await cancelStaleWorkflow(ctx, workflowId, [
    streamEntityId,
    ...adapter.extraStreamingClears(id),
  ]);

  const syntheticTurnMessageId = adapter.syntheticTurnMessageId(entity);
  if (syntheticTurnMessageId) {
    const syntheticMessage = await ctx.db.get(syntheticTurnMessageId);
    if (syntheticMessage && syntheticMessage.finishedAt === undefined) {
      await finalizeCancelledAssistantMessage(ctx, syntheticMessage, streaming);
    }
  }

  const recent = await newestChatRows(ctx.db, id, 20);
  const last = recent.find(
    (message) => !(message.role === "user" && message.replyTo !== undefined),
  );
  if (
    last &&
    last.role === "assistant" &&
    last.finishedAt === undefined &&
    last._id !== syntheticTurnMessageId
  ) {
    await finalizeCancelledAssistantMessage(ctx, last, streaming);
  }

  await detachPendingQuestions(ctx.db, String(id));
  if ((await findOpenChatQuestion(ctx.db, id)) === null) {
    await insertTurnFollowUp(ctx, {
      parentId: id,
      role: "assistant",
      content: alert.text,
      timestamp: Date.now(),
      isSystemAlert: true,
      ...(alert.detail !== undefined ? { errorDetail: alert.detail } : {}),
    });
  }

  if (opts.sandboxStopped !== true) {
    await adapter.interrupt(ctx, entity);
  }

  await closeTurnForWorkflow(ctx, id, workflowId, "error", {
    error: alert.text,
  });

  await adapter.release(ctx, id, {
    sandboxStopped: opts.sandboxStopped === true,
  });

  await scheduleTurnEndedDrain(ctx, id);
}

export async function scheduleTurnEndedDrain(
  ctx: MutationCtx,
  id: ChatId,
): Promise<void> {
  await ctx.scheduler.runAfter(
    0,
    internal._queues.helpers.drainQueueAfterBackgroundAgents,
    { parentId: id },
  );
}
