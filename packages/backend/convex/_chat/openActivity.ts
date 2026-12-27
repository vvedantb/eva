import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { pagedReader, readAllPages, READ_PAGE_SIZE } from "../_shared/readLimits";

export type OpenActivity = Pick<Doc<"turns">, "entityId" | "sessionId" | "repoId" | "taskRun"> &
  Pick<Doc<"openTurnActivity">, "unasked">;

export async function openActivity(
  db: DatabaseReader,
  scope: { repoId: Id<"githubRepos">; questionsOnly?: boolean } | { sessionId: Id<"sessions"> },
): Promise<OpenActivity[]> {
  const reader = pagedReader(db);
  const activity = reader.query("openTurnActivity");
  const turns = reader.query("turns");
  const current = "repoId" in scope
    ? activity.withIndex("by_repo_unasked", q => {
        const repo = q.eq("repoId", scope.repoId);
        return scope.questionsOnly ? repo.eq("unasked", undefined) : repo;
      })
    : activity.withIndex("by_session", q => q.eq("sessionId", scope.sessionId));
  const legacy = "repoId" in scope
    ? turns.withIndex("by_repo_open", q =>
        q.eq("repoId", scope.repoId).eq("open", true).eq("activityId", undefined))
    : turns.withIndex("by_session_open", q =>
        q.eq("sessionId", scope.sessionId).eq("open", true).eq("activityId", undefined));
  const [existing, started] = await Promise.all([
    readAllPages(cursor => legacy.paginate({ cursor, numItems: READ_PAGE_SIZE })),
    readAllPages(cursor => current.paginate({ cursor, numItems: READ_PAGE_SIZE })),
  ]);
  return [...existing, ...started];
}
