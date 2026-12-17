import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { hasRepoAccess, isTaskVisibleTo } from "../functions";
import { entityVisible } from "../numId";

export type MentionEntity =
  | { kind: "document"; row: Doc<"docs">; repoId: Id<"githubRepos"> }
  | { kind: "session"; row: Doc<"sessions">; repoId: Id<"githubRepos"> }
  | { kind: "project"; row: Doc<"projects">; repoId: Id<"githubRepos"> }
  | { kind: "quickTask"; row: Doc<"agentTasks">; repoId: Id<"githubRepos"> };

async function findMentionEntity(
  db: QueryCtx["db"],
  rawId: string,
  userId: Id<"users">,
): Promise<MentionEntity | null> {
  const docId = db.normalizeId("docs", rawId);
  if (docId) {
    const row = entityVisible(await db.get(docId));
    return row ? { kind: "document", row, repoId: row.repoId } : null;
  }
  const sessionId = db.normalizeId("sessions", rawId);
  if (sessionId) {
    const row = entityVisible(await db.get(sessionId));
    return row ? { kind: "session", row, repoId: row.repoId } : null;
  }
  const projectId = db.normalizeId("projects", rawId);
  if (projectId) {
    const row = await db.get(projectId);
    return row ? { kind: "project", row, repoId: row.repoId } : null;
  }
  const taskId = db.normalizeId("agentTasks", rawId);
  if (taskId) {
    const row = await db.get(taskId);
    if (!row?.repoId || !isTaskVisibleTo(row, userId)) return null;
    return { kind: "quickTask", row, repoId: row.repoId };
  }
  return null;
}

/**
 * The doc, session, project or quick task a `#` token id names, when `userId`
 * can read its repo. Any repo the person can reach counts, not only the one
 * the mention was written in.
 */
export async function findReadableMention(
  db: QueryCtx["db"],
  rawId: string,
  userId: Id<"users">,
): Promise<MentionEntity | null> {
  const entity = await findMentionEntity(db, rawId, userId);
  if (!entity || !(await hasRepoAccess(db, entity.repoId, userId))) return null;
  return entity;
}
