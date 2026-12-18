import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { findWorkSession, loadSessionTask } from "../_sessions/owner";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { findMainChat } from "../_sessionChats/helpers";
import { recordTaskRun } from "./taskRuns";

/** How a task's latest run (its newest closed task-mode turn) ended. */
export type TaskRunOutcome = {
  id: string;
  state: "done" | "error" | "cancelled";
  startedAt: number;
  finishedAt: number;
  error?: string;
  usageLimited: boolean;
  limitResetAt?: number;
};

function closedReplyTurns(db: DatabaseReader, sessionId: Id<"sessions">) {
  return db
    .query("turns")
    .withIndex("by_session_open", (q) =>
      q.eq("sessionId", sessionId).eq("open", false),
    )
    .order("desc");
}

export async function hasOpenReplyTurn(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<boolean> {
  const open = await db
    .query("turns")
    .withIndex("by_session_open", (q) =>
      q.eq("sessionId", sessionId).eq("open", true),
    )
    .first();
  return open !== null;
}

async function turnOutcome(
  db: DatabaseReader,
  turn: Doc<"turns">,
): Promise<TaskRunOutcome> {
  const reply =
    turn.placeholderMessageId !== undefined
      ? await db.get(turn.placeholderMessageId)
      : null;
  return {
    id: String(turn._id),
    state:
      turn.state === "done"
        ? "done"
        : turn.state === "cancelled"
          ? "cancelled"
          : "error",
    startedAt: turn.turnStartedAt,
    finishedAt: turn.finishedAt ?? turn.turnStartedAt,
    error: turn.error ?? reply?.content,
    usageLimited: reply?.errorType === "rate_limit",
    limitResetAt: reply?.limitResetAt,
  };
}

/**
 * How the task's latest run ended, or null before its first. Its newest
 * closed task-mode turn.
 */
export async function lastTaskRunOutcome(
  db: DatabaseReader,
  task: Doc<"agentTasks">,
): Promise<TaskRunOutcome | null> {
  const session = await findWorkSession(db, { kind: "task", task });
  return session ? await sessionLastRunOutcome(db, session._id) : null;
}

async function sessionLastRunOutcome(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<TaskRunOutcome | null> {
  for await (const turn of closedReplyTurns(db, sessionId)) {
    if (turn.taskRun !== undefined) return await turnOutcome(db, turn);
  }
  return null;
}

/** The task's last run failed: when, and the turn's error if it kept one. */
export type TaskRunFailure = { at: number; error?: string };

/**
 * The task's last run failure, if that is still its latest outcome: the
 * newest finished reply turn is a failed task-mode turn and none is open. A
 * later chat reply or run clears it. The error is the turn's own, so no
 * extra read for its reply.
 */
export async function taskRunFailure(
  db: DatabaseReader,
  task: Pick<Doc<"agentTasks">, "_id">,
): Promise<TaskRunFailure | null> {
  const session = await findWorkSession(db, task);
  if (!session) return null;
  const turn = await closedReplyTurns(db, session._id).first();
  if (turn?.taskRun === undefined || turn.state !== "error") return null;
  if (await hasOpenReplyTurn(db, session._id)) return null;
  return { at: turn.finishedAt ?? turn.turnStartedAt, error: turn.error };
}

async function openReplyTurns(db: DatabaseReader, sessionId: Id<"sessions">) {
  return await readAllPages((cursor) =>
    pagedReader(db)
      .query("turns")
      .withIndex("by_session_open", (q) =>
        q.eq("sessionId", sessionId).eq("open", true),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

async function hasQueuedTaskRun(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<boolean> {
  const chat = await findMainChat(db, sessionId);
  if (!chat) return false;
  const queued = await readAllPages((cursor) =>
    pagedReader(db)
      .query("queuedMessages")
      .withIndex("by_parent_and_order", (q) => q.eq("parentId", chat._id))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return queued.some((row) => row.taskRun !== undefined);
}

/**
 * The task's run state from one session read and one open-turn read.
 * `turnOpen`: any turn in flight now, a task run or a reply to a person.
 * `active`: an open or queued task-mode run. `latest`: `lastTaskRunOutcome`,
 * read only with `withLatest`.
 */
export async function taskRunState(
  db: DatabaseReader,
  task: Doc<"agentTasks">,
  withLatest: boolean,
  knownSession?: Doc<"sessions"> | null,
): Promise<{
  latest: TaskRunOutcome | null;
  active: boolean;
  turnOpen: boolean;
}> {
  const session = knownSession === undefined ? await findWorkSession(db, task) : knownSession;
  if (!session) return { latest: null, active: false, turnOpen: false };
  const [openTurns, latest] = await Promise.all([
    openReplyTurns(db, session._id),
    withLatest ? sessionLastRunOutcome(db, session._id) : null,
  ]);
  const active =
    openTurns.some((turn) => turn.taskRun !== undefined) ||
    (await hasQueuedTaskRun(db, session._id));
  return { latest, active, turnOpen: openTurns.length > 0 };
}

/** Whether the task's chat has any turn in flight now. */
export async function taskTurnOpen(
  db: DatabaseReader,
  task: Doc<"agentTasks">,
  knownSession?: Doc<"sessions"> | null,
): Promise<boolean> {
  const session = knownSession === undefined ? await findWorkSession(db, task) : knownSession;
  if (!session) return false;
  return (await openReplyTurns(db, session._id)).length > 0;
}

/** The task's open or queued task-mode run, if any. */
export async function hasActiveTaskRun(
  db: DatabaseReader,
  task: Doc<"agentTasks">,
): Promise<boolean> {
  const session = await findWorkSession(db, { kind: "task", task });
  if (!session) return false;
  const openTurns = await openReplyTurns(db, session._id);
  if (openTurns.some((turn) => turn.taskRun !== undefined)) return true;
  return await hasQueuedTaskRun(db, session._id);
}

async function sessionTask(
  db: DatabaseReader,
  sessionId: Id<"sessions"> | undefined,
): Promise<Doc<"agentTasks"> | null> {
  if (sessionId === undefined) return null;
  const session = await db.get(sessionId);
  return session ? await loadSessionTask(db, session) : null;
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
  if (task?.status !== "todo") return;
  await ctx.db.patch(task._id, {
    status: "in_progress",
    updatedAt: Date.now(),
  });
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
  if (task.status === "in_progress" && !waiting) {
    await ctx.db.patch(task._id, {
      status: state === "done" ? "business_review" : "todo",
      updatedAt: Date.now(),
    });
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
