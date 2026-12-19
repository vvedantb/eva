import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { moveTaskIntoSession } from "../_migrations/tasksIntoSessions";

type TaskStatus = Doc<"agentTasks">["status"];

/** A work session (standalone, project task or Draft): its row with the record fields set. */
export type WorkSession = Doc<"sessions"> & { workStatus: TaskStatus };

type RoleFields = Pick<Doc<"sessions">, "owner" | "workStatus" | "projectId" | "coordinatorOf">;

/** Old shape until tasksIntoSessions runs: the `agentTasks` row an unmigrated work session's record lives in. */
export function oldShapeTaskId(session: RoleFields): Id<"agentTasks"> | undefined {
  if (session.workStatus !== undefined) return undefined;
  const owner = session.owner;
  return owner?.kind === "standalone" || owner?.kind === "task"
    ? owner.taskId
    : undefined;
}

/** True for every piece of work: standalone sessions, project sessions and Drafts. */
export function isWorkSession(session: RoleFields): boolean {
  return session.workStatus !== undefined || oldShapeTaskId(session) !== undefined;
}

/** True for a work session in a project. Old shape until tasksIntoSessions runs: `owner.kind === "task"`. */
export function isProjectSession(session: RoleFields): boolean {
  return session.projectId !== undefined || (session.workStatus === undefined && session.owner?.kind === "task");
}

/** True for a work session outside any project (the Sessions list and Board). */
export function isStandaloneWork(session: RoleFields): boolean {
  return isWorkSession(session) && !isProjectSession(session);
}

/** The project whose coordinator chat this session is. Old shape until tasksIntoSessions runs: `owner.kind === "project"`. */
export function coordinatorProjectId(session: RoleFields): Id<"projects"> | undefined {
  if (session.coordinatorOf !== undefined) return session.coordinatorOf;
  return session.owner?.kind === "project" ? session.owner.projectId : undefined;
}

/** The project a session belongs to: a project session's, or the one a coordinator runs. */
export function sessionProjectRef(session: RoleFields): Id<"projects"> | undefined {
  return session.projectId ?? coordinatorProjectId(session);
}

/**
 * The record fields of a task row, as a session holds them: the task's title
 * wins; the session keeps what it ran with. A project task's PRs were
 * task-owned, so its PR summary comes from the task. Old shape until
 * tasksIntoSessions runs: the reader fallback and the migration share it.
 */
export function taskRecordFields(
  task: Doc<"agentTasks">,
  session: Doc<"sessions"> | null,
  mergedIntoSessionId: Id<"sessions"> | undefined,
) {
  const prSource = session === null || session.owner?.kind === "task" ? task : session;
  return {
    title: task.title,
    workStatus: task.status,
    projectId: task.projectId,
    description: task.description,
    attachmentStorageIds: task.attachmentStorageIds,
    tags: task.tags,
    priority: task.priority,
    origin: task.origin,
    run: task.run,
    createdAt: task.createdAt,
    shippedAt: task.shippedAt,
    closedAt: task.closedAt,
    approvedAt: task.approvedAt,
    handedToCoordinatorAt: task.handedToCoordinatorAt,
    mergedIntoSessionId,
    coordinatorRetries: task.coordinatorRetries,
    phaseLabel: task.phaseLabel,
    legacyTaskNumber: task.numId,
    createdBy: session?.createdBy ?? task.createdBy,
    baseBranch: session?.baseBranch ?? task.baseBranch,
    prUrl: prSource.prUrl,
    prState: prSource.prState,
    prCount: prSource.prCount,
    lastTurnFinishedAt: session?.lastTurnFinishedAt ?? task.lastTurnFinishedAt,
    lastPersonMessageAt: session?.lastPersonMessageAt ?? task.lastPersonMessageAt,
  };
}

/** Old shape until tasksIntoSessions runs: the session a task's record moved (or will move) into. */
export async function sessionIdOfTask(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
): Promise<Id<"sessions"> | undefined> {
  const task = await db.get(taskId);
  if (!task) return undefined;
  if (task.movedToSessionId !== undefined) return task.movedToSessionId;
  const live = await db
    .query("sessions")
    .withIndex("by_owner_task", (q) => q.eq("owner.taskId", taskId).eq("deletedAt", undefined))
    .first();
  if (live) return live._id;
  const any = await db
    .query("sessions")
    .withIndex("by_owner_task", (q) => q.eq("owner.taskId", taskId))
    .first();
  return any?._id;
}

/**
 * The one reader of a work session's record. A migrated row (or one written
 * after B14) carries it; an unmigrated one reads it from its task row (old
 * shape until tasksIntoSessions runs). Null for coordinator, preview and Ave
 * sessions, and for a work session whose task row is gone.
 */
export async function withWorkRecord(
  db: DatabaseReader,
  session: Doc<"sessions">,
): Promise<WorkSession | null> {
  const { workStatus } = session;
  if (workStatus !== undefined) return { ...session, workStatus };
  const taskId = oldShapeTaskId(session);
  const task = taskId === undefined ? null : await db.get(taskId);
  if (!task) return null;
  const mergedIntoSessionId =
    task.mergedIntoTaskId === undefined
      ? undefined
      : await sessionIdOfTask(db, task.mergedIntoTaskId);
  return {
    ...session,
    ...taskRecordFields(task, session, mergedIntoSessionId),
    deletedAt: session.deletedAt ?? task.archivedAt,
  };
}

/** Reads a work session by id, with its record (see `withWorkRecord`). */
export async function loadWorkSession(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<WorkSession | null> {
  const session = await db.get(sessionId);
  return session ? await withWorkRecord(db, session) : null;
}

/**
 * Reads a work session for a writer. An unmigrated row is moved first (old
 * shape until tasksIntoSessions runs), so a writer's patch never lands on a
 * half-moved row.
 */
export async function loadWorkSessionForWrite(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<WorkSession | null> {
  const session = await ctx.db.get(sessionId);
  if (!session) return null;
  const taskId = oldShapeTaskId(session);
  if (taskId !== undefined) {
    const task = await ctx.db.get(taskId);
    if (task) await moveTaskIntoSession(ctx, task);
    const moved = await ctx.db.get(sessionId);
    return moved ? await withWorkRecord(ctx.db, moved) : null;
  }
  return await withWorkRecord(ctx.db, session);
}

/** Reads many work sessions by id with their records, skipping missing ones. */
export async function loadWorkSessions(
  db: DatabaseReader,
  sessionIds: readonly Id<"sessions">[],
): Promise<WorkSession[]> {
  const rows = await Promise.all(sessionIds.map((id) => loadWorkSession(db, id)));
  return rows.filter((row) => row !== null);
}
