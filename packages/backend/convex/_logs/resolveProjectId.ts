import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { pagedReader, readAllPages, READ_PAGE_SIZE } from "../_shared/readLimits";
import {
  coordinatorProjectId,
  isWorkSession,
  sessionIdOfTask,
  withWorkRecord,
} from "../_sessions/record";

const TASK_SCOPED_ENTITY_TYPES = new Set(["quickTask", "task-chat"]);

const PROJECT_TAGGED_ENTITY_TYPES = new Set([
  ...TASK_SCOPED_ENTITY_TYPES,
  "session",
]);

async function sessionProjectId(
  db: DatabaseReader,
  session: Doc<"sessions">,
): Promise<Id<"projects"> | undefined> {
  const coordinated = coordinatorProjectId(session);
  if (coordinated !== undefined) return coordinated;
  if (session.owner?.kind === "projectPreview") return session.owner.projectId;
  if (!isWorkSession(session)) return undefined;
  return (await withWorkRecord(db, session))?.projectId;
}

/**
 * The project a run belongs to: a legacy project run's own project, or the
 * project of the session whose chat ran. A run logged under a task id is old
 * shape until tasksIntoSessions runs: it resolves through the task's session.
 */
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
  const sessionId = taskId ? await sessionIdOfTask(db, taskId) : undefined;
  const session = sessionId ? await db.get(sessionId) : null;
  return session ? await sessionProjectId(db, session) : undefined;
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

/** Re-tags a work session's runs, its chats' included, after it joins or leaves a project, so the Stats Runs tab pages them under the right group. */
export async function retagTaskLogs(
  db: DatabaseWriter,
  session: Pick<Doc<"sessions">, "_id" | "repoId">,
  projectId: Id<"projects"> | undefined,
): Promise<void> {
  const { repoId } = session;
  const chats = await readAllPages((cursor) =>
    pagedReader(db)
      .query("sessionChats")
      .withIndex("by_session", (q) => q.eq("sessionId", session._id))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  await Promise.all(
    [String(session._id), ...chats.map((chat) => String(chat._id))].map(
      (entityId) => retagEntityLogs(db, repoId, entityId, projectId),
    ),
  );
}
