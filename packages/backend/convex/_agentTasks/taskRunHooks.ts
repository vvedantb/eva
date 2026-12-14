import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { recordTaskRun } from "./taskRuns";
import { transitionTaskStatus } from "./status";

async function sessionTask(
  db: DatabaseReader,
  sessionId: Id<"sessions"> | undefined,
): Promise<Doc<"agentTasks"> | null> {
  if (sessionId === undefined) return null;
  const owner = (await db.get(sessionId))?.owner;
  if (owner?.kind !== "task") return null;
  return await db.get(owner.taskId);
}

async function askFiledSince(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
  since: number,
): Promise<Doc<"projectTaskReports"> | null> {
  const open = await readAllPages((cursor) =>
    pagedReader(db)
      .query("projectTaskReports")
      .withIndex("by_task_and_state", (q) =>
        q.eq("taskId", taskId).eq("state", "open"),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return (
    open.find((row) => row.kind === "ask" && row.createdAt >= since) ?? null
  );
}

/**
 * The start of a task-mode turn: a To Do task is in progress again. Covers
 * a Run that waited in the queue and a retried Run.
 */
export async function onTaskRunTurnOpened(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const task = await sessionTask(ctx.db, sessionId);
  if (!task) return;
  await transitionTaskStatus(ctx, task._id, { type: "turnOpened" }, undefined);
}

/**
 * The end of a task-mode turn, from `closeTurn`: every way a turn ends passes
 * there (reply, error, Stop, stall).
 * - A turn that filed a question to its coordinator is waiting: the task
 *   stays In Progress until the answer starts its next run.
 * - Otherwise In Progress moves to Review on success and to To Do on
 *   anything else. A status a person picked during the run stays.
 * - A project task also: a stopped one closes its open questions; the
 *   project's scheduler looks again (next tasks, coordinator wake-ups), and
 *   once more at a usage limit's reset.
 */
export async function onTaskRunTurnClosed(
  ctx: MutationCtx,
  turn: Doc<"turns">,
  state: Doc<"turns">["state"],
  finishedAt: number,
): Promise<void> {
  const task = await sessionTask(ctx.db, turn.sessionId);
  if (!task) return;
  await recordTaskRun(ctx, task, turn, finishedAt, state === "done");
  const waiting =
    state !== "cancelled" &&
    (await askFiledSince(ctx.db, task._id, turn.turnStartedAt)) !== null;
  if (!waiting) {
    await transitionTaskStatus(
      ctx,
      task._id,
      { type: "turnClosed", ok: state === "done" },
      undefined,
    );
  }
  const projectId = task.projectId;
  if (projectId === undefined) return;
  if (state === "cancelled") {
    const open = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("projectTaskReports")
        .withIndex("by_task_and_state", (q) =>
          q.eq("taskId", task._id).eq("state", "open"),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    for (const row of open) await ctx.db.patch(row._id, { state: "closed" });
  }
  const reply =
    turn.placeholderMessageId !== undefined
      ? await ctx.db.get(turn.placeholderMessageId)
      : null;
  await ctx.scheduler.runAfter(0, internal.buildWorkflow.scheduleReadyTasks, {
    projectId,
  });
  if (
    reply?.errorType === "rate_limit" &&
    reply.limitResetAt !== undefined &&
    reply.limitResetAt > Date.now()
  ) {
    await ctx.scheduler.runAt(
      reply.limitResetAt,
      internal.buildWorkflow.scheduleReadyTasks,
      { projectId },
    );
  }
}
