import {
  isTurnMaxRuntimeError,
  TURN_CONTINUE_DISPLAY,
  TURN_CONTINUE_PROMPT,
  USAGE_LIMIT_RESUME_PROMPT,
} from "@eva/shared/agentTurnLimits";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { ComposerTraitFields } from "../_shared/composerTraits";
import { newestChatRows } from "../_messages/taskEvents";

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

/**
 * Queues one automatic continue at the front of a chat's queue when its
 * newest turn failed in a way the agent can resume from:
 * - the runtime cap. The daemon checkpointed the work, so the agent resumes
 *   from git. One continue per user prompt: a continue that also hits the
 *   cap stays failed, so a looping agent stops.
 * - a usage limit. The queue holds the continue until just after the reset
 *   (`usageLimitHoldFor`), then sends it on the same credential, waking the
 *   sandbox. A task run resumes as a task run, so its project scheduler sees
 *   it pending and starts no second run. A resume that fails on the limit
 *   again queues the next one, held until the new reset.
 */
export async function queueAutomaticContinue(
  ctx: MutationCtx,
  parentId: QueueParentId,
  sticky: StickyComposerTraits,
): Promise<void> {
  const recent = await newestChatRows(ctx.db, parentId, 20);
  const replyIndex = recent.findIndex(
    (message) => message.role === "assistant" && message.isSystemAlert !== true,
  );
  const reply = recent[replyIndex];
  if (reply === undefined) return;
  const prompt = recent
    .slice(replyIndex + 1)
    .find((message) => message.role === "user");
  if (prompt?.userId === undefined) return;

  let resume: AutomaticContinue;
  if (reply.errorType === "rate_limit") {
    const [queued, turn] = await Promise.all([
      isUsageLimitResumeQueued(ctx, parentId),
      lastClosedTurn(ctx, parentId),
    ]);
    if (queued) return;
    resume = { kind: "usage_limit", taskRun: turn?.taskRun };
  } else if (isTurnMaxRuntimeError(reply.content)) {
    if (prompt.content === TURN_CONTINUE_DISPLAY) return;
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
  await ctx.db.insert("queuedMessages", {
    parentId,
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
