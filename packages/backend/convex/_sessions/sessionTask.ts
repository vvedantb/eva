import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { allocateNumId } from "../numId";
import { createTaskRunSummary } from "../_agentTasks/runSummary";

type TaskStatus = Doc<"agentTasks">["status"];

function isFinished(status: TaskStatus): boolean {
  return status === "done" || status === "cancelled";
}

/**
 * The status an archived standalone session's task record takes: Done when a
 * PR merged, Cancelled when its PR closed or it had none.
 */
export function archivedSessionTaskStatus(
  prState: Doc<"sessions">["prState"],
): TaskStatus {
  return prState === "merged" ? "done" : "cancelled";
}

function liveSessionTaskStatus(prState: Doc<"sessions">["prState"]): TaskStatus {
  return prState === "open" ? "code_review" : "in_progress";
}

/**
 * Gives a standalone session its task record (status, priority, labels, the
 * Board card) and links it from `owner.taskId`. The session keeps its page,
 * number and runtime. Returns the existing record when there is one.
 */
export async function ensureSessionTask(
  ctx: MutationCtx,
  session: Doc<"sessions">,
  status: TaskStatus,
): Promise<Id<"agentTasks"> | null> {
  if (session.owner.kind !== "standalone") return null;
  if (session.owner.taskId !== undefined) return session.owner.taskId;
  const now = Date.now();
  const archivedAt = session.archive?.archivedAt;
  const taskId = await ctx.db.insert("agentTasks", {
    numId: await allocateNumId(ctx.db, session.repoId, "agentTasks"),
    title: session.title,
    repoId: session.repoId,
    status,
    createdAt: session._creationTime,
    updatedAt: session.updatedAt ?? now,
    createdBy: session.createdBy ?? session.userId,
    ...(session.baseBranch !== undefined ? { baseBranch: session.baseBranch } : {}),
    ...(session.branchName !== undefined ? { branchName: session.branchName } : {}),
    ...(archivedAt !== undefined ? { archivedAt } : {}),
  });
  await createTaskRunSummary(ctx, taskId, session.repoId);
  await ctx.db.patch(session._id, { owner: { kind: "standalone", taskId } });
  return taskId;
}

/** Keeps a standalone session's task record title equal to the session's. */
export async function syncSessionTaskTitle(
  ctx: MutationCtx,
  session: Pick<Doc<"sessions">, "owner">,
  title: string,
): Promise<void> {
  if (session.owner.kind !== "standalone" || !session.owner.taskId) return;
  const task = await ctx.db.get(session.owner.taskId);
  if (!task || task.title === title) return;
  await ctx.db.patch(task._id, { title, updatedAt: Date.now() });
}

/**
 * Follows a standalone session's archive onto its task record: archived means
 * Done or Cancelled (`archivedSessionTaskStatus`), live means In progress or
 * Code review. A status someone already set to Done or Cancelled stays.
 */
export async function syncSessionTaskArchive(
  ctx: MutationCtx,
  session: Doc<"sessions">,
  archivedAt: number | undefined,
): Promise<void> {
  if (session.owner.kind !== "standalone" || !session.owner.taskId) return;
  const task = await ctx.db.get(session.owner.taskId);
  if (!task) return;
  const status =
    archivedAt === undefined
      ? isFinished(task.status)
        ? liveSessionTaskStatus(session.prState)
        : task.status
      : isFinished(task.status)
        ? task.status
        : archivedSessionTaskStatus(session.prState);
  if (task.archivedAt === archivedAt && task.status === status) return;
  await ctx.db.patch(task._id, { archivedAt, status, updatedAt: Date.now() });
}
