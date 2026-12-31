import { storedPromptKind } from "./turnPrompt";
import {
  isTurnMaxRuntimeError,
  TURN_CONTINUE_DISPLAY,
  TURN_CONTINUE_PROMPT,
  USAGE_LIMIT_RESUME_PROMPT,
} from "@eva/shared/agentTurnLimits";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { ComposerTraitFields } from "../_shared/composerTraits";
import { scanNewestChatRows } from "../_messages/taskEvents";

export type StickyComposerTraits = ComposerTraitFields<
  NonNullable<Doc<"queuedMessages">["reasoningLevel"]>
>;

type QueueParentId = Doc<"queuedMessages">["parentId"];

type AutomaticContinue =
  | { kind: "runtime" }
  | { kind: "usage_limit"; taskRun: Doc<"turns">["taskRun"] };

async function lastClosedTurn(
  ctx: MutationCtx,
  parentId: QueueParentId,
): Promise<Doc<"turns"> | null> {
  return await ctx.db
    .query("turns")
    .withIndex("by_entity_open", (q) =>
      q.eq("entityId", parentId).eq("open", false),
    )
    .order("desc")
    .first();
}

async function isUsageLimitResumeQueued(
  ctx: MutationCtx,
  parentId: QueueParentId,
): Promise<boolean> {
  for await (const row of ctx.db
    .query("queuedMessages")
    .withIndex("by_parent_and_order", (q) => q.eq("parentId", parentId))) {
    if (row.content === USAGE_LIMIT_RESUME_PROMPT) return true;
  }
  return false;
}

/** Drops the automatic resume when the person retries the turn themselves. */
export async function dropUsageLimitResume(
  ctx: MutationCtx,
  parentId: QueueParentId,
): Promise<void> {
  for await (const row of ctx.db
    .query("queuedMessages")
    .withIndex("by_parent_and_order", (q) => q.eq("parentId", parentId))) {
    if (row.content === USAGE_LIMIT_RESUME_PROMPT) {
      await ctx.db.delete(row._id);
    }
  }
}

export async function queueAutomaticContinue(
  ctx: MutationCtx,
  parentId: QueueParentId,
  sticky: StickyComposerTraits,
): Promise<void> {
  let reply: Doc<"messages"> | undefined;
  let prompt: Doc<"messages"> | undefined;
  for await (const row of scanNewestChatRows(ctx.db, parentId, 20)) {
    if (reply !== undefined) {
      if (row.role !== "user") continue;
      prompt = row;
      break;
    }
    if (row.role !== "assistant" || row.isSystemAlert === true) continue;
    const cutOff = row.errorType === "rate_limit" || isTurnMaxRuntimeError(row.content);
    if (!cutOff || row.continueQueued === true) return;
    reply = row;
  }
  if (reply === undefined || prompt?.userId === undefined) return;

  const turn = await lastClosedTurn(ctx, parentId);
  let resume: AutomaticContinue;
  if (reply.errorType === "rate_limit") {
    if (await isUsageLimitResumeQueued(ctx, parentId)) return;
    resume = { kind: "usage_limit", taskRun: turn?.taskRun };
  } else if (isTurnMaxRuntimeError(reply.content)) {
    const continued =
      prompt.content === TURN_CONTINUE_DISPLAY || storedPromptKind(turn) === "continue";
    if (continued) return;
    resume = { kind: "runtime" };
  } else {
    return;
  }

  const front = await ctx.db
    .query("queuedMessages")
    .withIndex("by_parent_and_order", (q) => q.eq("parentId", parentId))
    .order("asc")
    .first();
  if (resume.kind === "runtime" && front?.content === TURN_CONTINUE_PROMPT) {
    return;
  }

  const now = Date.now();
  await ctx.db.patch(reply._id, { continueQueued: true });
  await ctx.db.insert("queuedMessages", {
    parentId,
    taskSessionId: resume.kind === "usage_limit" && resume.taskRun ? turn?.sessionId : undefined,
    ...(resume.kind === "runtime"
      ? { content: TURN_CONTINUE_PROMPT, displayContent: TURN_CONTINUE_DISPLAY }
      : { content: USAGE_LIMIT_RESUME_PROMPT, taskRun: resume.taskRun }),
    createdAt: now,
    order: (front?.order ?? now) - 1,
    userId: prompt.userId,
    model: prompt.model,
    providerAccountId: prompt.credentialAccountId,
    reasoningLevel: prompt.reasoningLevel ?? sticky.lastReasoningLevel,
    thinkingEnabled: sticky.lastThinkingEnabled,
    use1mContext: sticky.lastUse1mContext,
    fastMode: sticky.lastFastMode,
  });
  console.log(`[queue] ${resume.kind} continue queued parentId=${parentId}`);
}
