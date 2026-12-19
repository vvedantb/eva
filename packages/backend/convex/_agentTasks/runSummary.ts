import type { Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";

function summaryOf(db: DatabaseReader, sessionId: Id<"sessions">) {
  return db
    .query("agentTaskRunSummaries")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .first();
}

export async function taskHasRun(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<boolean> {
  return (await summaryOf(db, sessionId))?.lastRunStartedAt !== undefined;
}

export async function taskLastRunStartedAt(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<number | undefined> {
  return (await summaryOf(db, sessionId))?.lastRunStartedAt;
}

export async function setTaskLastRunStartedAt(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  repoId: Id<"githubRepos">,
  lastRunStartedAt: number,
): Promise<void> {
  const summary = await summaryOf(ctx.db, sessionId);
  if (summary) {
    await ctx.db.patch(summary._id, { repoId, lastRunStartedAt });
    return;
  }
  await ctx.db.insert("agentTaskRunSummaries", {
    sessionId,
    repoId,
    lastRunStartedAt,
  });
}

export async function moveTaskRunSummary(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  repoId: Id<"githubRepos">,
): Promise<void> {
  const summary = await summaryOf(ctx.db, sessionId);
  if (summary) await ctx.db.patch(summary._id, { repoId });
}
