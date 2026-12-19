import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { pagedReader, readAllPages, READ_PAGE_SIZE } from "../_shared/readLimits";
import { findOwnedSession } from "../_sessions/owner";

const TASK_SCOPED_ENTITY_TYPES = new Set(["quickTask", "task-chat"]);

const PROJECT_TAGGED_ENTITY_TYPES = new Set([
  ...TASK_SCOPED_ENTITY_TYPES,
  "session",
]);

async function sessionProjectId(
  db: DatabaseReader,
  session: Doc<"sessions">,
): Promise<Id<"projects"> | undefined> {
  const { owner } = session;
  if (owner.kind === "project" || owner.kind === "projectPreview") {
    return owner.projectId;
  }
  if (owner.kind === "ave") return undefined;
  return (await db.get(owner.taskId))?.projectId;
}

/** The project a run belongs to: a legacy project run's own project, a quick task's project, or the project that owns the session chat. */
export async function projectIdForLog(
  db: DatabaseReader,
  entry: Pick<Doc<"logs">, "entityType" | "entityId">,
): Promise<Id<"projects"> | undefined> {
  if (entry.entityType === "project") {
    return db.normalizeId("projects", entry.entityId) ?? undefined;
  }
  if (entry.entityType === "session") {
    const chatId = db.normalizeId("sessionChats", entry.entityId);
    const chat = chatId ? await db.get(chatId) : null;
    const session = chat ? await db.get(chat.sessionId) : null;
    return session ? await sessionProjectId(db, session) : undefined;
  }
  if (!TASK_SCOPED_ENTITY_TYPES.has(entry.entityType)) return undefined;
  const taskId = db.normalizeId("agentTasks", entry.entityId);
  if (!taskId) return undefined;
  return (await db.get(taskId))?.projectId;
}

async function retagEntityLogs(
  db: DatabaseWriter,
  repoId: Id<"githubRepos">,
  entityId: string,
  projectId: Id<"projects"> | undefined,
): Promise<void> {
  const logs = await readAllPages((cursor) =>
    pagedReader(db)
      .query("logs")
      .withIndex("by_repo_and_entity", (q) =>
        q.eq("repoId", repoId).eq("entityId", entityId),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const entry of logs) {
    if (!PROJECT_TAGGED_ENTITY_TYPES.has(entry.entityType)) continue;
    if (entry.projectId !== projectId) await db.patch(entry._id, { projectId });
  }
}

/** Re-tags a task's runs, its session chats' included, after it joins or leaves a project, so the Stats Runs tab pages them under the right group. */
export async function retagTaskLogs(
  db: DatabaseWriter,
  task: Pick<Doc<"agentTasks">, "_id" | "repoId">,
  projectId: Id<"projects"> | undefined,
): Promise<void> {
  const { repoId } = task;
  if (repoId === undefined) return;
  const session = await findOwnedSession(db, { kind: "task", taskId: task._id });
  const chats = session
    ? await readAllPages((cursor) =>
        pagedReader(db)
          .query("sessionChats")
          .withIndex("by_session", (q) => q.eq("sessionId", session._id))
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      )
    : [];
  await Promise.all(
    [String(task._id), ...chats.map((chat) => String(chat._id))].map(
      (entityId) => retagEntityLogs(db, repoId, entityId, projectId),
    ),
  );
}
