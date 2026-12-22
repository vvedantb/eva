import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation, type MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { normalizeAIModel } from "../validators";
import { isEntityArchived } from "../numId";
import { ensureOwnerChat } from "../_sessions/ownedSession";
import { queueSystemChatMessage } from "../_sessions/execution";
import {
  LIST_LIMIT,
  READ_PAGE_SIZE,
  pagedReader,
  readAllPages,
} from "../_shared/readLimits";
import { coordinatorWakeMessage, wakeMessageLines } from "@eva/shared";
import { batchWakeKey, undeliveredWakes } from "./coordinatorWake";
import { commentHintLines } from "./commentTasks";

type WakeRow = Pick<
  Doc<"projectCoordinatorWakes">,
  "_id" | "reason" | "sessionId" | "key"
>;

export function coveredTurnEnds(
  pending: ReadonlyArray<WakeRow>,
  batchSessionIds: ReadonlyMap<string, ReadonlyArray<string>>,
): Set<string> {
  const covering = new Set<string>();
  for (const row of pending) {
    if (row.reason === "turn_end") continue;
    if (row.sessionId !== undefined) covering.add(row.sessionId);
    for (const sessionId of batchSessionIds.get(row.key) ?? []) covering.add(sessionId);
  }
  const covered = new Set<string>();
  const newestTurnEnd = new Map<string, string>();
  for (const row of pending) {
    if (row.reason !== "turn_end" || row.sessionId === undefined) continue;
    if (covering.has(row.sessionId)) {
      covered.add(row._id);
      continue;
    }
    const older = newestTurnEnd.get(row.sessionId);
    if (older !== undefined) covered.add(older);
    newestTurnEnd.set(row.sessionId, row._id);
  }
  return covered;
}

async function pendingBatchSessionIds(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  pending: ReadonlyArray<WakeRow>,
): Promise<Map<string, Id<"sessions">[]>> {
  const byKey = new Map<string, Id<"sessions">[]>();
  const batchKeys = new Set(
    pending.filter((row) => row.reason === "batch_done").map((row) => row.key),
  );
  if (
    batchKeys.size === 0 ||
    !pending.some((row) => row.reason === "turn_end")
  ) {
    return byKey;
  }
  const batches = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("projectTaskBatches")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const batch of batches) {
    const key = batchWakeKey(batch._id);
    if (batchKeys.has(key)) byKey.set(key, batch.sessionIds ?? []);
  }
  return byKey;
}

export function isCoordinatorWakePrompt(prompt: string | undefined): boolean {
  return prompt !== undefined && wakeMessageLines(prompt) !== null;
}

async function takeQueuedWakeLines(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
): Promise<string[]> {
  const queued = await ctx.db
    .query("queuedMessages")
    .withIndex("by_parent_and_reply_to_and_order", (q) =>
      q.eq("parentId", chatId).eq("replyTo", undefined),
    )
    .take(LIST_LIMIT);
  const carried: string[] = [];
  for (const row of queued) {
    if (row.systemSender?.kind !== "projectUpdate") continue;
    const lines = wakeMessageLines(row.content);
    if (lines === null) continue;
    carried.push(...lines);
    await ctx.db.delete(row._id);
  }
  return carried;
}

export type WakeDelivery = "none" | "held" | "sent";

async function holdForCaptures(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  rows: ReadonlyArray<Doc<"projectCoordinatorWakes">>,
  now: number,
): Promise<boolean> {
  const held = rows.flatMap((row) =>
    row.captureHold && row.captureHold.until > now
      ? [{ row, until: row.captureHold.until }]
      : [],
  );
  if (held.length === 0) return false;
  for (const { row, until } of held) {
    await ctx.db.patch(row._id, {
      captureHold: { until, deliveryWaiting: true },
    });
  }
  await ctx.scheduler.runAfter(
    Math.max(...held.map(({ until }) => until)) - now,
    internal._projects.coordinatorWakeDelivery.deliverCoordinatorWakes,
    { projectId },
  );
  return true;
}

/**
 * Delivers every undelivered wake-up of the project in one turn. Nothing to
 * send means no turn; a turn end still waiting for its captures holds the
 * whole delivery (`holdForCaptures`). Each turn logs one `coordinator_wake`
 * line (project and reasons), so the turn rate is measured before any cap is
 * set.
 */
export async function deliverPendingCoordinatorWakes(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<WakeDelivery> {
  const all = await undeliveredWakes(ctx.db, projectId);
  if (all.length === 0) return "none";
  const project = await ctx.db.get(projectId);
  const now = Date.now();
  if (!project || isEntityArchived(project)) {
    for (const row of all) await ctx.db.patch(row._id, { sentAt: now });
    return "none";
  }
  if (await holdForCaptures(ctx, projectId, all, now)) return "held";
  const covered = coveredTurnEnds(
    all,
    await pendingBatchSessionIds(ctx, projectId, all),
  );
  const pending = all.filter((row) => !covered.has(row._id));
  const context = await ensureOwnerChat(ctx, { kind: "project", project });
  const repo = await ctx.db.get(context.session.repoId);
  const [carried, hints] = await Promise.all([
    takeQueuedWakeLines(ctx, context.chat._id),
    commentHintLines(
      ctx.db,
      pending.flatMap((row) => (row.sessionId === undefined ? [] : [row.sessionId])),
    ),
  ]);
  await queueSystemChatMessage(ctx, {
    context,
    userId: project.userId,
    content: coordinatorWakeMessage([
      ...new Set([...carried, ...pending.map((row) => `- ${row.text}`), ...hints]),
    ]),
    systemSender: { kind: "projectUpdate" },
    settings: {
      model: normalizeAIModel(context.chat.lastModel ?? repo?.defaultModel),
      providerAccountId: context.chat.providerAccountId,
    },
  });
  for (const row of all) await ctx.db.patch(row._id, { sentAt: now });
  console.log(
    `coordinator_wake project=${projectId} reasons=${pending.map((row) => row.reason).join(",")}`,
  );
  return "sent";
}

export const deliverCoordinatorWakes = internalMutation({
  args: { projectId: v.id("projects") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await deliverPendingCoordinatorWakes(ctx, args.projectId);
    return null;
  },
});

