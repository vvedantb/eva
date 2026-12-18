import { updateSessionInboxReads } from "./inboxReads";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { taskBranchName } from "../_git/branchNames";
import {
  listOwnerPullRequests,
  syncOwnerPrSummary,
} from "../_pullRequests/store";
import { findOwnedSession } from "./owner";
import { ensureWorkSession } from "./ownedSession";

async function moveChatSourceRowsToSession(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
  sessionId: Id<"sessions">,
): Promise<void> {
  const moved: Pick<Doc<"docs">, "sourceKind" | "sourceTaskId" | "sourceSessionId"> = {
    sourceKind: "session",
    sourceSessionId: sessionId,
    sourceTaskId: undefined,
  };
  const [docs, artifacts, logEntries] = await Promise.all([
    readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("docs")
        .withIndex("by_source_task", (q) => q.eq("sourceTaskId", taskId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
    readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("artifacts")
        .withIndex("by_source_task", (q) => q.eq("sourceTaskId", taskId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
    readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("chatLogEntries")
        .withIndex("by_source_task", (q) => q.eq("sourceTaskId", taskId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  ]);
  for (const row of [...docs, ...artifacts, ...logEntries]) {
    if (row.sourceKind === "task") await ctx.db.patch(row._id, moved);
  }
}

async function movePullRequestsToSession(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
  sessionId: Id<"sessions">,
): Promise<void> {
  const rows = await listOwnerPullRequests(ctx.db, { kind: "task", taskId });
  for (const row of rows) {
    await ctx.db.patch(row._id, { owner: { kind: "session", sessionId } });
  }
  await syncOwnerPrSummary(ctx, { kind: "session", sessionId });
}

/**
 * A task moved out of its project becomes a standalone session, the reverse
 * of "Add to project" (`moveSessionIntoProject`): its session's owner becomes
 * `{ kind: "standalone", taskId }` and the task is the session's record
 * (`origin: "session"`). Its PR rows move from the task to the session, as a
 * standalone session's are, and so do the docs, artifacts and log entries
 * its chat wrote. A task with no session yet gets one (`ensureWorkSession`:
 * no sandbox), except a draft, which has none until it is saved.
 */
export async function taskLeavesProject(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
): Promise<void> {
  const task = await ctx.db.get(taskId);
  if (!task || task.projectId !== undefined) return;
  const found = await findOwnedSession(ctx.db, { kind: "task", taskId });
  if (!found && task.status === "draft") return;
  const session =
    found ?? (await ensureWorkSession(ctx, { kind: "task", task })).session;
  if (session.owner.kind !== "standalone") {
    await updateSessionInboxReads(ctx, session._id, undefined);
    await ctx.db.patch(session._id, {
      owner: { kind: "standalone", taskId },
      ...(session.branchName === undefined
        ? { branchName: taskBranchName(task) }
        : {}),
    });
  }
  if (task.origin !== "session") {
    await ctx.db.patch(taskId, { origin: "session" });
  }
  await movePullRequestsToSession(ctx, taskId, session._id);
  await moveChatSourceRowsToSession(ctx, taskId, session._id);
}
