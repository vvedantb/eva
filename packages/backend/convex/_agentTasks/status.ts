import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { syncOwnedSessionWithTaskStatus } from "../_sessions/ownedSession";
import { closeTaskReports } from "../_projects/reports";
import { logTaskActivity } from "../taskActivity";
import { reconcileTaskCloseTimes } from "./closeTimes";
import { cancelTaskRunSchedule } from "./runState";
import {
  nextTaskStatus,
  type TaskStatusEvent,
  type TaskStatusTransition,
} from "./statusMachine";

/**
 * The one write of `agentTasks.status` (`statusMachine.ts`). A move applies
 * with everything a status change implies: leaving To Do ends the
 * coordinator hand-off, any status but To Do ends a schedule, Cancelled
 * closes open asks, and the activity log, the task's session (retired when
 * Done or Cancelled, back when it reopens) and the close times follow. A rejected move or a no-op writes nothing.
 * `actor` is the person behind the move; undefined for Eva.
 */
export async function transitionTaskStatus(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
  event: TaskStatusEvent,
  actor: Id<"users"> | undefined,
): Promise<TaskStatusTransition> {
  const task = await ctx.db.get(taskId);
  if (!task) return { ok: false, reason: "Task not found" };
  const result = nextTaskStatus(task.status, event);
  if (!result.ok || result.next === task.status) return result;
  const previous = task.status;
  const next = result.next;
  await ctx.db.patch(taskId, {
    status: next,
    updatedAt: Date.now(),
    ...(previous === "todo" ? { handedToCoordinatorAt: undefined } : {}),
  });
  if (next !== "todo") await cancelTaskRunSchedule(ctx, taskId);
  if (next === "cancelled") await closeTaskReports(ctx, taskId);
  await logTaskActivity(ctx, taskId, actor, "status", previous, next);
  await syncOwnedSessionWithTaskStatus(ctx, task, previous, next);
  await reconcileTaskCloseTimes(ctx, taskId);
  return result;
}
