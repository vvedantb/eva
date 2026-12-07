import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { nextTaskBranchName } from "../_git/branchNames";
import { isEntityArchived } from "../numId";
import { onProjectTasksChanged } from "../functions";
import { logTaskActivity } from "../taskActivity";
import { findOwnedSession } from "../_sessions/owner";
import { syncOwnedSessionWithTaskStatus } from "../_sessions/ownedSession";
import { requestSessionSandboxStop } from "../_sessions/sandbox";
import type { CoordinatorLink } from "../_projects/exchange";
import { reconcileTaskCloseTimes } from "./closeTimes";
import { hasActiveTaskRun } from "./taskRunStatus";
import { startTaskRunTurn } from "./taskRunTurn";

/**
 * A project task whose PR merged (stage "launched") takes a follow-up. A
 * cancelled or archived task does not.
 */
export function reopensOnMessage(
  task: Pick<Doc<"agentTasks">, "projectId" | "status" | "prState" | "archivedAt">,
): boolean {
  return (
    task.projectId !== undefined &&
    !isEntityArchived(task) &&
    task.status === "done" &&
    task.prState === "merged"
  );
}

/**
 * A message to a launched project task (a person in its chat, or the
 * coordinator's `send_chat_message`) reopens it: it moves to a new branch
 * (`nextTaskBranchName`), its session comes back, and a run starts with the
 * message. The run starts from the latest base, so its PR is a new one, and
 * the merged PR stays in the task's list. False when the task does not
 * reopen this way; the caller then sends the message as usual.
 */
export async function reopenMergedTask(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
  p: {
    userId: Id<"users">;
    message: string;
    coordinatorLink?: CoordinatorLink;
  },
): Promise<boolean> {
  const projectId = task.projectId;
  if (projectId === undefined || !reopensOnMessage(task)) return false;
  if (await hasActiveTaskRun(ctx.db, task)) return false;
  const branchName = nextTaskBranchName(task);
  await ctx.db.patch(task._id, {
    status: "in_progress",
    branchName,
    updatedAt: Date.now(),
  });
  await logTaskActivity(
    ctx,
    task._id,
    p.coordinatorLink ? undefined : p.userId,
    "status",
    task.status,
    "in_progress",
  );
  await syncOwnedSessionWithTaskStatus(ctx, task, task.status, "in_progress");
  const session = await findOwnedSession(ctx.db, {
    kind: "task",
    taskId: task._id,
  });
  if (session) {
    await ctx.db.patch(session._id, { branchName });
    if (session.status !== "closed") {
      await requestSessionSandboxStop(ctx, session._id, {
        stopReason: { kind: "task" },
      });
    }
  }
  await reconcileTaskCloseTimes(ctx, task._id);
  const reopened = await ctx.db.get(task._id);
  if (!reopened) return false;
  await startTaskRunTurn(ctx, reopened, {
    userId: p.userId,
    note: `Follow-up after your PR merged. This run starts from the latest base on the new branch "${branchName}", and Eva opens a new PR if you did not. Your earlier work is already merged; do only this:\n${p.message.trim()}`,
    displayContent: p.message,
    sentViaOrchestrator: p.coordinatorLink !== undefined,
    coordinatorLink: p.coordinatorLink,
  });
  await onProjectTasksChanged(ctx, projectId);
  return true;
}
