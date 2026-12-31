import type { DatabaseReader, DatabaseWriter, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { pagedReader, readAllPages, READ_PAGE_SIZE } from "../_shared/readLimits";
import { sessionProjectRef } from "../_sessions/record";
import { invalidateProjectMeter } from "./projectMeter";

const PROJECT_TAGGED_ENTITY_TYPES = new Set([
  "quickTask",
  "task-chat",
  "session",
]);

/** The project a run belongs to: a legacy project run's own project, or the project of the session whose chat ran. */
export async function projectIdForLog(
  db: DatabaseReader,
  entry: Pick<Doc<"logs">, "entityType" | "entityId">,
): Promise<Id<"projects"> | undefined> {
  if (entry.entityType === "project") {
    return db.normalizeId("projects", entry.entityId) ?? undefined;
  }
  if (entry.entityType !== "session") return undefined;
  const chatId = db.normalizeId("sessionChats", entry.entityId);
  const chat = chatId ? await db.get(chatId) : null;
  const session = chat ? await db.get(chat.sessionId) : null;
  return session ? (sessionProjectRef(session) ?? session.previewOf) : undefined;
}

async function retagEntityLogs(
  db: DatabaseWriter,
  repoId: Id<"githubRepos">,
  entityId: string,
  projectId: Id<"projects"> | undefined,
) {
  const logs = await readAllPages((cursor) =>
    pagedReader(db)
      .query("logs")
      .withIndex("by_repo_and_entity", (q) =>
        q.eq("repoId", repoId).eq("entityId", entityId),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  const affected = new Set<Id<"projects">>();
  for (const entry of logs) {
    if (!PROJECT_TAGGED_ENTITY_TYPES.has(entry.entityType)) continue;
    if (entry.projectId === projectId) continue;
    if (entry.projectId) affected.add(entry.projectId);
    if (projectId) affected.add(projectId);
    await db.patch(entry._id, { projectId });
  }
  return [...affected];
}

/** Re-tags a work session's runs, its chats' included, after it joins or leaves a project, so the Stats Runs tab pages them under the right group. */
export async function retagTaskLogs(
  ctx: MutationCtx,
  session: Pick<Doc<"sessions">, "_id" | "repoId">,
  projectId: Id<"projects"> | undefined,
): Promise<void> {
  const { db } = ctx;
  const { repoId } = session;
  const chats = await readAllPages((cursor) =>
    pagedReader(db)
      .query("sessionChats")
      .withIndex("by_session", (q) => q.eq("sessionId", session._id))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  const affected = await Promise.all(
    [String(session._id), ...chats.map((chat) => String(chat._id))].map(
      (entityId) => retagEntityLogs(db, repoId, entityId, projectId),
    ),
  );
  await Promise.all([...new Set(affected.flat())].map(id =>
    invalidateProjectMeter(ctx, id, id === projectId ? "add" : "remove"),
  ));
}
