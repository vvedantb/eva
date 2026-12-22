import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";

export async function recordTaskRun(
  ctx: MutationCtx,
  session: Pick<Doc<"sessions">, "_id" | "repoId">,
  turn: Doc<"turns">,
  finishedAt: number,
  succeeded: boolean,
): Promise<void> {
  const existing = await ctx.db
    .query("taskRuns")
    .withIndex("by_turn", (q) => q.eq("turnId", turn._id))
    .unique();
  if (existing) return;
  await ctx.db.insert("taskRuns", {
    sessionId: session._id,
    repoId: session.repoId,
    turnId: turn._id,
    startedAt: turn.turnStartedAt,
    finishedAt,
    succeeded,
  });
}

export async function deleteTaskRuns(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const rows = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("taskRuns")
      .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const row of rows) await ctx.db.delete(row._id);
}

export function readRepoTaskRuns(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
  by: "startedAt" | "finishedAt",
  since: number | undefined,
) {
  return readAllPages((cursor) => {
    const runs = pagedReader(db).query("taskRuns");
    const ranged =
      by === "startedAt"
        ? runs.withIndex("by_repo_and_startedAt", (q) =>
            since === undefined
              ? q.eq("repoId", repoId)
              : q.eq("repoId", repoId).gte("startedAt", since),
          )
        : runs.withIndex("by_repo_and_finishedAt", (q) =>
            since === undefined
              ? q.eq("repoId", repoId)
              : q.eq("repoId", repoId).gte("finishedAt", since),
          );
    return ranged.paginate({ cursor, numItems: READ_PAGE_SIZE });
  });
}

export async function countTaskRuns(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
  cap: number,
): Promise<number> {
  const rows = await db
    .query("taskRuns")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .take(cap);
  return rows.length;
}
