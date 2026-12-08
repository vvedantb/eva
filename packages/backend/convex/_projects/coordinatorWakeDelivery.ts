import { v } from "convex/values";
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
import { batchWakeKey, undeliveredWakes } from "./coordinatorWake";

type WakeRow = Pick<
  Doc<"projectCoordinatorWakes">,
  "_id" | "reason" | "taskId" | "key"
>;

/**
 * The turn-end rows another pending row already covers: an ask or failure of
 * the same task, a batch_done of the task's batch (`batchTaskIds` by batch
 * key), or a newer turn end of the same task.
 */
export function coveredTurnEnds(
  pending: ReadonlyArray<WakeRow>,
  batchTaskIds: ReadonlyMap<string, ReadonlyArray<string>>,
): Set<string> {
  const covering = new Set<string>();
  for (const row of pending) {
    if (row.reason === "turn_end") continue;
    if (row.taskId !== undefined) covering.add(row.taskId);
    for (const taskId of batchTaskIds.get(row.key) ?? []) covering.add(taskId);
  }
  const covered = new Set<string>();
  const newestTurnEnd = new Map<string, string>();
  for (const row of pending) {
    if (row.reason !== "turn_end" || row.taskId === undefined) continue;
    if (covering.has(row.taskId)) {
      covered.add(row._id);
      continue;
    }
    const older = newestTurnEnd.get(row.taskId);
    if (older !== undefined) covered.add(older);
    newestTurnEnd.set(row.taskId, row._id);
  }
  return covered;
}

async function pendingBatchTaskIds(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  pending: ReadonlyArray<WakeRow>,
): Promise<Map<string, Id<"agentTasks">[]>> {
  const byKey = new Map<string, Id<"agentTasks">[]>();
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
    if (batchKeys.has(key)) byKey.set(key, batch.taskIds);
  }
  return byKey;
}

const WAKE_HEADER = "[project-update] Automatic turn. Since your last turn:";
const WAKE_FOOTER =
  "Read the task table above, act on these, then update the project summary with update_project_summary if it changed. Do not message tasks that do not need it.";

/** The message one delivery puts in the coordinator chat. */
export function coordinatorWakeMessage(lines: ReadonlyArray<string>): string {
  return [WAKE_HEADER, ...lines, WAKE_FOOTER].join("\n");
}

/** The update lines of an unedited wake message, or null for any other text. */
function wakeMessageLines(content: string): string[] | null {
  const lines = content.split("\n");
  if (lines[0] !== WAKE_HEADER || lines.at(-1) !== WAKE_FOOTER) return null;
  return lines.slice(1, -1);
}

/**
 * Takes back the wake messages still waiting in the coordinator queue and
 * returns their lines, so the new wake carries them. Without this, a wake
 * queued before a Stop stays held (Stop holds older messages until Steer)
 * while newer wakes run past it, and it looks pending long after the
 * coordinator handled it. A wake the person edited stays as it is.
 */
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

export type WakeDelivery = "none" | "sent";

/**
 * Delivers every undelivered wake-up of the project in one turn. Nothing to
 * send means no turn. Each turn logs one `coordinator_wake` line (project and
 * reasons), so the turn rate is measured before any cap is set.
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
  const covered = coveredTurnEnds(
    all,
    await pendingBatchTaskIds(ctx, projectId, all),
  );
  const pending = all.filter((row) => !covered.has(row._id));
  const context = await ensureOwnerChat(ctx, { kind: "project", project });
  const repo = await ctx.db.get(context.session.repoId);
  const carried = await takeQueuedWakeLines(ctx, context.chat._id);
  await queueSystemChatMessage(ctx, {
    context,
    userId: project.userId,
    content: coordinatorWakeMessage([
      ...carried,
      ...pending.map((row) => `- ${row.text}`),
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

/** Scheduled by `requestCoordinatorWake`. A second run finds nothing to send. */
export const deliverCoordinatorWakes = internalMutation({
  args: { projectId: v.id("projects") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await deliverPendingCoordinatorWakes(ctx, args.projectId);
    return null;
  },
});

