import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";

/**
 * Records a closed task-mode turn of the task's own session as one slim
 * `taskRuns` row. The Stats page reads these by repo and time, so it never
 * loads a task's session or its turns (prompts and all). Idempotent per turn.
 */
export async function recordTaskRun(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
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
    taskId: task._id,
    repoId: task.repoId ?? turn.repoId,
    turnId: turn._id,
    startedAt: turn.turnStartedAt,
    finishedAt,
    succeeded,
  });
}

/** Drops the task's runs: its session went away (a move to another repo). */
export async function deleteTaskRuns(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
): Promise<void> {
  const rows = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("taskRuns")
      .withIndex("by_task", (q) => q.eq("taskId", taskId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const row of rows) await ctx.db.delete(row._id);
}

/** The repo's runs that started (or finished) at or after `since`; all of them without it. */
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

/**
 * The task's run count over all time, capped at `cap`: enough for first try
 * to tell none, one or more when the Stats window holds only recent runs.
 */
export async function countTaskRuns(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
  cap: number,
): Promise<number> {
  const rows = await db
    .query("taskRuns")
    .withIndex("by_task", (q) => q.eq("taskId", taskId))
    .take(cap);
  return rows.length;
}
