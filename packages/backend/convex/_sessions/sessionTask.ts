import type { DataModel, Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { GenericDatabaseWriter, WithoutSystemFields } from "convex/server";
import { allocateNumId } from "../numId";
import { createTaskRunSummary } from "../_agentTasks/runSummary";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";

type TaskStatus = Doc<"agentTasks">["status"];

function isFinished(status: TaskStatus): boolean {
  return status === "done" || status === "cancelled";
}

export function finishedSessionTaskStatus(
  prState: Doc<"sessions">["prState"],
): TaskStatus {
  return prState === undefined || prState === "closed" ? "cancelled" : "done";
}

function liveSessionTaskStatus(prState: Doc<"sessions">["prState"]): TaskStatus {
  return prState === "open" ? "code_review" : "in_progress";
}

export async function insertSessionTask(
  ctx: MutationCtx,
  fields: Pick<
    Doc<"agentTasks">,
    "title" | "createdBy" | "baseBranch" | "status" | "priority" | "tags"
  > & {
    repoId: Id<"githubRepos">;
  },
): Promise<Id<"agentTasks">> {
  const now = Date.now();
  const taskId = await ctx.db.insert("agentTasks", {
    ...fields,
    origin: "session",
    numId: await allocateNumId(ctx.db, fields.repoId, "agentTasks"),
    createdAt: now,
    updatedAt: now,
  });
  await createTaskRunSummary(ctx, taskId, fields.repoId);
  return taskId;
}

export async function insertStandaloneSession(
  db: Pick<GenericDatabaseWriter<DataModel>, "insert">,
  fields: Omit<WithoutSystemFields<Doc<"sessions">>, "owner">,
): Promise<Id<"sessions">> {
  const now = Date.now();
  const taskId = await db.insert("agentTasks", {
    title: fields.title ?? "Session",
    repoId: fields.repoId,
    status: "in_progress",
    origin: "session",
    createdAt: now,
    updatedAt: now,
    createdBy: fields.createdBy ?? fields.userId,
  });
  return await db.insert("sessions", { ...fields, owner: { kind: "standalone", taskId } });
}

export function isSessionRecord(task: Pick<Doc<"agentTasks">, "origin">): boolean {
  return task.origin === "session";
}

export async function syncSessionTaskTitle(
  ctx: MutationCtx,
  session: Pick<Doc<"sessions">, "owner">,
  title: string,
): Promise<void> {
  if (session.owner.kind !== "standalone") return;
  const task = await ctx.db.get(session.owner.taskId);
  if (!task || task.title === title) return;
  await ctx.db.patch(task._id, { title, updatedAt: Date.now() });
}

export async function syncSessionTaskArchive(
  ctx: MutationCtx,
  session: Doc<"sessions">,
  archivedAt: number | undefined,
): Promise<void> {
  if (session.owner.kind !== "standalone") return;
  const task = await ctx.db.get(session.owner.taskId);
  if (!task) return;
  const status =
    archivedAt === undefined
      ? isFinished(task.status)
        ? liveSessionTaskStatus(session.prState)
        : task.status
      : isFinished(task.status)
        ? task.status
        : finishedSessionTaskStatus(session.prState);
  if (task.status === status) return;
  await ctx.db.patch(task._id, { status, updatedAt: Date.now() });
  await reconcileTaskCloseTimes(ctx, task._id);
}
