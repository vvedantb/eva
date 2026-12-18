import type { DatabaseReader, DatabaseWriter, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { pagedReader, readAllPages, READ_PAGE_SIZE } from "../_shared/readLimits";

const TASK_SCOPED_ENTITY_TYPES = new Set([
  "quickTask",
  "task-chat",
]);

type LogRow = Pick<Doc<"logs">, "entityType" | "entityId" | "projectId">;

function taskIdForLog(
  ctx: QueryCtx,
  entry: LogRow,
): Id<"agentTasks"> | undefined {
  if (entry.projectId !== undefined) return undefined;
  if (!TASK_SCOPED_ENTITY_TYPES.has(entry.entityType)) return undefined;
  return ctx.db.normalizeId("agentTasks", entry.entityId) ?? undefined;
}

export async function buildTaskProjectIdLookup(
  ctx: QueryCtx,
  entries: LogRow[],
): Promise<Map<string, Id<"projects">>> {
  const taskIds = new Set<Id<"agentTasks">>();

  for (const entry of entries) {
    const taskId = taskIdForLog(ctx, entry);
    if (taskId) taskIds.add(taskId);
  }

  const projectByTaskId = new Map<string, Id<"projects">>();
  for (const taskId of taskIds) {
    const task = await ctx.db.get(taskId);
    if (task?.projectId !== undefined) {
      projectByTaskId.set(String(taskId), task.projectId);
    }
  }

  return projectByTaskId;
}

export function resolveLogProjectId(
  ctx: QueryCtx,
  entry: LogRow,
  projectByTaskId: Map<string, Id<"projects">>,
): Id<"projects"> | undefined {
  if (entry.projectId !== undefined) {
    return entry.projectId;
  }
  const taskId = taskIdForLog(ctx, entry);
  if (!taskId) {
    return undefined;
  }
  return projectByTaskId.get(String(taskId));
}

/** The project a run belongs to when its row has none: a legacy project run's own project, or a quick task's project. */
export async function projectIdForLog(
  db: DatabaseReader,
  entry: Pick<Doc<"logs">, "entityType" | "entityId">,
): Promise<Id<"projects"> | undefined> {
  if (entry.entityType === "project") {
    return db.normalizeId("projects", entry.entityId) ?? undefined;
  }
  if (!TASK_SCOPED_ENTITY_TYPES.has(entry.entityType)) return undefined;
  const taskId = db.normalizeId("agentTasks", entry.entityId);
  if (!taskId) return undefined;
  return (await db.get(taskId))?.projectId;
}

/** Re-tags a task's runs after it joins or leaves a project, so the Stats Runs tab pages them under the right group. */
export async function retagTaskLogs(
  db: DatabaseWriter,
  task: Pick<Doc<"agentTasks">, "_id" | "repoId">,
  projectId: Id<"projects"> | undefined,
): Promise<void> {
  const { repoId } = task;
  if (repoId === undefined) return;
  const logs = await readAllPages((cursor) =>
    pagedReader(db)
      .query("logs")
      .withIndex("by_repo_and_entity", (q) =>
        q.eq("repoId", repoId).eq("entityId", String(task._id)),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const entry of logs) {
    if (!TASK_SCOPED_ENTITY_TYPES.has(entry.entityType)) continue;
    if (entry.projectId !== projectId) await db.patch(entry._id, { projectId });
  }
}
