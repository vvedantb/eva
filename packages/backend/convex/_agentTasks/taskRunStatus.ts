import { runModeValidator } from "../validators";
import { openActivity } from "../_chat/openActivity";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { loadWorkSession } from "../_sessions/record";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { findMainChat } from "../_sessionChats/helpers";
import { recordTaskRun } from "./taskRuns";
import { patchTaskState } from "./closeTimes";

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
  return (await openActivity(db, { sessionId })).length > 0;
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

type SessionRef = Pick<Doc<"sessions">, "_id">;

export async function lastTaskRunOutcome(
  db: DatabaseReader,
  session: SessionRef,
): Promise<TaskRunOutcome | null> {
  return await sessionLastRunOutcome(db, session._id);
}

async function sessionLastRunOutcome(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<TaskRunOutcome | null> {
  const runs = await Promise.all(runModeValidator.members.map(({ value }) =>
    db.query("turns").withIndex("by_session_open_mode", q =>
      q.eq("sessionId", sessionId).eq("open", false).eq("taskRun.mode", value),
    ).order("desc").first(),
  ));
  const latest = runs.filter(run => run !== null).sort((a, b) => b._creationTime - a._creationTime)[0];
  return latest ? turnOutcome(db, latest) : null;
}

export async function syncLastReplyFailure(
  ctx: MutationCtx,
  session: Doc<"sessions">,
) {
  const latest = await closedReplyTurns(ctx.db, session._id).first();
  const failed = latest?.taskRun !== undefined && latest.state === "error";
  if (failed !== session.lastReplyFailedRun) {
    await ctx.db.patch(session._id, { lastReplyFailedRun: failed });
  }
}

export type TaskRunFailure = { at: number; error?: string };

export async function taskRunFailure(
  db: DatabaseReader,
  session: SessionRef & Pick<Doc<"sessions">, "lastReplyFailedRun">,
): Promise<TaskRunFailure | null> {
  if (session.lastReplyFailedRun === false) return null;
  if (session.lastReplyFailedRun === undefined) {
    const failed = await db.query("turns")
      .withIndex("by_session_state_run", q =>
        q.eq("sessionId", session._id).eq("state", "error").gt("taskRun.mode", undefined))
      .first();
    if (!failed) return null;
  }
  const turn = await closedReplyTurns(db, session._id).first();
  if (turn?.taskRun === undefined || turn.state !== "error") return null;
  if (await hasOpenReplyTurn(db, session._id)) return null;
  return { at: turn.finishedAt ?? turn.turnStartedAt, error: turn.error };
}

/** Unindexed task messages keep the main chat lookup live until the queue backfill catches up. */
export function queuedTaskRun(db: DatabaseReader, sessionId: Id<"sessions"> | undefined) {
  return db.query("queuedMessages").withIndex("by_task_session_mode", q =>
    q.eq("taskSessionId", sessionId).gt("taskRun.mode", undefined),
  );
}

async function hasQueuedTaskRun(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<boolean> {
  const candidate = await queuedTaskRun(db, sessionId).first();
  if (!candidate && !(await queuedTaskRun(db, undefined).first())) return false;
  const chat = await findMainChat(db, sessionId);
  if (!chat) return false;
  if (candidate?.parentId === chat._id) return true;
  const queued = db.query("queuedMessages")
    .withIndex("by_parent_and_order", q => q.eq("parentId", chat._id));
  for await (const row of queued) {
    if (row.taskRun !== undefined) return true;
  }
  return false;
}

export async function taskRunState(
  db: DatabaseReader,
  session: SessionRef,
  withLatest: boolean,
): Promise<{
  latest: TaskRunOutcome | null;
  active: boolean;
  turnOpen: boolean;
}> {
  const [openTurns, latest] = await Promise.all([
    openActivity(db, { sessionId: session._id }),
    withLatest ? sessionLastRunOutcome(db, session._id) : null,
  ]);
  const active =
    openTurns.some((turn) => turn.taskRun !== undefined) ||
    (await hasQueuedTaskRun(db, session._id));
  return { latest, active, turnOpen: openTurns.length > 0 };
}

export async function taskTurnOpen(
  db: DatabaseReader,
  session: SessionRef,
): Promise<boolean> {
  return (await openActivity(db, { sessionId: session._id })).length > 0;
}

export async function hasActiveTaskRun(
  db: DatabaseReader,
  session: SessionRef,
): Promise<boolean> {
  const openTurns = await openActivity(db, { sessionId: session._id });
  if (openTurns.some((turn) => turn.taskRun !== undefined)) return true;
  return await hasQueuedTaskRun(db, session._id);
}

/** Why a due schedule cannot start this session's run, or null if it can. */
export async function scheduledRunBlocker(
  db: DatabaseReader,
  session: Pick<Doc<"sessions">, "_id" | "workStatus">,
): Promise<string | null> {
  if (await hasActiveTaskRun(db, session)) return "A run was already active.";
  return session.workStatus === "todo" ? null : "It was no longer in To Do.";
}

async function askFiledSince(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
  since: number,
): Promise<Doc<"projectTaskReports"> | null> {
  const open = await readAllPages((cursor) =>
    pagedReader(db)
      .query("projectTaskReports")
      .withIndex("by_session_and_state", (q) =>
        q.eq("sessionId", sessionId).eq("state", "open"),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return (
    open.find((row) => row.kind === "ask" && row.createdAt >= since) ?? null
  );
}

export async function onTaskRunTurnOpened(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await loadWorkSession(ctx.db, sessionId);
  if (session?.workStatus !== "todo") return;
  await patchTaskState(ctx, session, {
    workStatus: "in_progress",
    updatedAt: Date.now(),
  });
}

async function returnsToTodo(
  db: DatabaseReader,
  turn: Doc<"turns">,
  session: SessionRef,
  state: Doc<"turns">["state"],
): Promise<boolean> {
  if (state === "done") return false;
  if (state === "cancelled") return true;
  return (await askFiledSince(db, session._id, turn.turnStartedAt)) === null;
}

export async function onTaskRunTurnClosed(
  ctx: MutationCtx,
  turn: Doc<"turns">,
  state: Doc<"turns">["state"],
  finishedAt: number,
): Promise<void> {
  if (turn.sessionId === undefined) return;
  const session = await loadWorkSession(ctx.db, turn.sessionId);
  if (!session) return;
  await recordTaskRun(ctx, session, turn, finishedAt, state === "done");
  const projectId = session.projectId;
  if (projectId === undefined) return;
  if (session.workStatus === "in_progress" && (await returnsToTodo(ctx.db, turn, session, state))) {
    await patchTaskState(ctx, session, { workStatus: "todo", updatedAt: Date.now() });
  }
  if (state === "cancelled") {
    const open = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("projectTaskReports")
        .withIndex("by_session_and_state", (q) =>
          q.eq("sessionId", session._id).eq("state", "open"),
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
