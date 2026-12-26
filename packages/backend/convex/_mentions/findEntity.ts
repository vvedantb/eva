import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { hasRepoAccess, isOnSomeoneElsesComputer, isTaskVisibleTo } from "../functions";
import { entityVisible } from "../numId";
import { isProjectSession, asWorkSession, type WorkSession } from "../_sessions/record";

export type MentionEntity =
  | { kind: "document"; row: Doc<"docs">; repoId: Id<"githubRepos"> }
  | { kind: "session"; row: Doc<"sessions">; repoId: Id<"githubRepos"> }
  | { kind: "project"; row: Doc<"projects">; repoId: Id<"githubRepos"> }
  | { kind: "quickTask"; row: WorkSession; repoId: Id<"githubRepos"> };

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
    const session = entityVisible(await db.get(sessionId));
    if (!session || isOnSomeoneElsesComputer(session, userId)) return null;
    const work = asWorkSession(session);
    if (!work) return { kind: "session", row: session, repoId: session.repoId };
    if (work.deletedAt !== undefined || !isTaskVisibleTo(work, userId)) return null;
    return isProjectSession(work)
      ? { kind: "quickTask", row: work, repoId: work.repoId }
      : { kind: "session", row: work, repoId: work.repoId };
  }
  const projectId = db.normalizeId("projects", rawId);
  if (projectId) {
    const row = await db.get(projectId);
    return row ? { kind: "project", row, repoId: row.repoId } : null;
  }
  return null;
}

export async function findReadableMention(
  db: QueryCtx["db"],
  rawId: string,
  userId: Id<"users">,
): Promise<MentionEntity | null> {
  const entity = await findMentionEntity(db, rawId, userId);
  if (!entity || !(await hasRepoAccess(db, entity.repoId, userId))) return null;
  return entity;
}
