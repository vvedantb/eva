import { storeActivity } from "../_messages/activityLog";
import type { MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  clearStreamingActivity,
  readStreamingActivity,
  type StreamingActivity,
  finalizeCancelledAssistantMessage,
} from "../streaming";
import { isUsageLimitError } from "@eva/shared/agentTurnLimits";
import { usageLimitResetAt } from "../_queues/usageLimitReset";
import {
  assistantReplyContent,
  delayedPublishFailureError,
  orphanPlaceholderMessages,
  resultTargetMessage,
} from "../_sessions/resultTarget";
import { normalizeAIModel } from "../_validators/aiModels";
import { recordTurnChange } from "../chatLog";
import { insertTurnFollowUp } from "../_messages/replies";
import { newestChatRows } from "../_messages/taskEvents";

export type ChatResultParentId = Id<"sessionChats"> | Id<"sessions">;

export type ChatTurnResultOutcome = "publish-failure" | "written" | "no-target";

export async function recordDelayedPublishFailure(
  ctx: MutationCtx,
  args: {
    parentId: ChatResultParentId;
    result: string | null;
    error: string | null;
    alertTitle: string;
  },
): Promise<boolean> {
  const publishError = delayedPublishFailureError(args.result, args.error);
  if (publishError === undefined) return false;
  await ctx.db.insert("messages", {
    parentId: args.parentId,
    role: "assistant",
    content: args.alertTitle,
    timestamp: Date.now(),
    isSystemAlert: true,
    errorDetail: publishError,
  });
  await ctx.db.patch(args.parentId, { updatedAt: Date.now() });
  return true;
}

export async function salvageAndClearStreamingActivity(
  ctx: MutationCtx,
  streamingEntityId: string,
  reportedActivityLog: string | null,
): Promise<string | undefined> {
  const activityLog =
    reportedActivityLog ||
    (await readStreamingActivity(ctx, streamingEntityId))?.currentActivity;
  await clearStreamingActivity(ctx, streamingEntityId);
  return activityLog || undefined;
}

export type AssistantTurnResultPatch = {
  foldedActivity?: Doc<"messages">["foldedActivity"];
  content: string;
  activityLog?: string;
  pendingQuestion?: string;
  model?: Doc<"messages">["model"];
  isSystemAlert?: boolean;
  errorDetail?: string;
  errorType?: Doc<"messages">["errorType"];
  limitResetAt?: number;
  beforeSha?: string;
  afterSha?: string;
  beforeShas?: Doc<"messages">["beforeShas"];
  afterShas?: Doc<"messages">["afterShas"];
  variations?: Array<{
    label: string;
    route?: string;
    filePath?: string;
  }>;
};

type TurnCheckpointFields = Pick<
  AssistantTurnResultPatch,
  "beforeSha" | "afterSha" | "beforeShas" | "afterShas"
>;

export function turnCheckpointPatch(
  args: TurnCheckpointFields,
): TurnCheckpointFields {
  return {
    ...(args.beforeSha !== undefined && args.afterSha !== undefined
      ? { beforeSha: args.beforeSha, afterSha: args.afterSha }
      : {}),
    ...(args.beforeShas !== undefined && args.afterShas !== undefined
      ? { beforeShas: args.beforeShas, afterShas: args.afterShas }
      : {}),
  };
}

export function syntheticTurnCompletionPatch(
  args: {
    success: boolean;
    result: string | null;
    error: string | null;
    activityLog: string | null;
    pendingQuestion?: string;
  } & TurnCheckpointFields,
): AssistantTurnResultPatch & { finishedAt: number } {
  return {
    content: assistantReplyContent({
      success: args.success,
      result: args.result,
      error: args.error,
    }),
    finishedAt: Date.now(),
    ...(args.activityLog ? { activityLog: args.activityLog } : {}),
    ...(args.pendingQuestion ? { pendingQuestion: args.pendingQuestion } : {}),
    ...turnCheckpointPatch(args),
    ...(args.success ? {} : { model: undefined }),
  };
}

export async function writeAssistantTurnResult(
  ctx: MutationCtx,
  parentId: ChatResultParentId,
  fields: AssistantTurnResultPatch,
): Promise<Doc<"messages"> | null> {
  const recent = await newestChatRows(ctx.db, parentId, 20);
  const last = resultTargetMessage(recent);
  if (!last) return null;
  const finishedAt = Date.now();
  if (fields.foldedActivity && last.foldedActivity && fields.foldedActivity.id !== last.foldedActivity.id) {
    await ctx.db.delete(last.foldedActivity.id);
  }
  await ctx.db.patch(last._id, {
    ...fields,
    ...(fields.foldedActivity ? {} : await storeActivity(ctx.db, last, fields.activityLog, finishedAt)),
    finishedAt,
  });
  for (const message of orphanPlaceholderMessages(recent, last)) {
    await ctx.db.delete(message._id);
  }
  return last;
}

export async function applyChatTurnResult(
  ctx: MutationCtx,
  args: {
    parentId: ChatResultParentId;
    streamingEntityId: string;
    success: boolean;
    result: string | null;
    error: string | null;
    activityLog: string | null;
    alertTitle: string;
    pendingQuestion?: string;
    model?: string;
    content?: string;
    extraPatch?: Omit<AssistantTurnResultPatch, "content">;
  },
): Promise<ChatTurnResultOutcome> {
  if (
    await recordDelayedPublishFailure(ctx, {
      parentId: args.parentId,
      result: args.result,
      error: args.error,
      alertTitle: args.alertTitle,
    })
  ) {
    return "publish-failure";
  }

  const activityLog = await salvageAndClearStreamingActivity(
    ctx,
    args.streamingEntityId,
    args.activityLog,
  );

  const patch: AssistantTurnResultPatch = {
    content:
      args.content ??
      assistantReplyContent({
        success: args.success,
        result: args.result,
        error: args.error,
      }),
    ...args.extraPatch,
  };
  const usageLimitError =
    !args.success && args.error !== null && isUsageLimitError(args.error)
      ? args.error
      : null;
  patch.errorType = usageLimitError !== null ? "rate_limit" : undefined;
  patch.limitResetAt =
    usageLimitError !== null
      ? usageLimitResetAt(usageLimitError, Date.now())
      : undefined;
  if (activityLog) patch.activityLog = activityLog;
  if (args.pendingQuestion) patch.pendingQuestion = args.pendingQuestion;
  if (args.success && args.model !== undefined) {
    patch.model = normalizeAIModel(args.model);
  }

  const last = await writeAssistantTurnResult(ctx, args.parentId, patch);
  if (!last) return "no-target";
  await recordTurnChange(
    ctx,
    String(args.parentId),
    { ...last, content: patch.content },
    patch.beforeSha,
    patch.afterSha,
  );
  return "written";
}

export async function insertAssistantPlaceholderIfNeeded(
  ctx: MutationCtx,
  args: {
    parentId: ChatResultParentId;
    recentLimit: number;
    skipSystemAlerts: boolean;
  },
): Promise<"existing" | "inserted"> {
  const recent = await newestChatRows(ctx.db, args.parentId, args.recentLimit);
  const turnRows = recent.filter(
    (message) => !(message.role === "user" && message.replyTo !== undefined),
  );
  const lastTurnMessage = args.skipSystemAlerts
    ? turnRows.find((message) => message.isSystemAlert !== true)
    : turnRows[0];
  if (
    lastTurnMessage &&
    lastTurnMessage.role === "assistant" &&
    lastTurnMessage.content === "" &&
    lastTurnMessage.finishedAt === undefined &&
    lastTurnMessage.isSyntheticTurn !== true
  ) {
    return "existing";
  }
  await insertTurnFollowUp(ctx, {
    parentId: args.parentId,
    role: "assistant",
    content: "",
    timestamp: Date.now(),
    activityLog: "",
  });
  await ctx.db.patch(args.parentId, { updatedAt: Date.now() });
  return "inserted";
}

export async function finalizeOpenSyntheticTurnOnCancel(
  ctx: MutationCtx,
  syntheticTurnMessageId: Id<"messages"> | undefined,
  streaming: StreamingActivity | null,
): Promise<void> {
  if (syntheticTurnMessageId === undefined) return;
  const syntheticMessage = await ctx.db.get(syntheticTurnMessageId);
  if (syntheticMessage && syntheticMessage.finishedAt === undefined) {
    await finalizeCancelledAssistantMessage(ctx, syntheticMessage, streaming);
  }
}
