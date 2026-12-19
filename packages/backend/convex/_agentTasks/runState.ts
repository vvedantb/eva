import type { Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { loadWorkSessionForWrite } from "../_sessions/record";
import type { taskRunValidator } from "../_validators/tableFields";
import { cancelScheduledFunction } from "../_scheduling/helpers";

export type TaskRun = Infer<typeof taskRunValidator>;

export type TaskRunSource = Pick<Doc<"sessions">, "run">;

export function taskRunState(task: TaskRunSource): TaskRun | undefined {
  return task.run;
}

export function taskScheduledAt(task: TaskRunSource): number | undefined {
  const run = taskRunState(task);
  return run?.state === "scheduled" ? run.at : undefined;
}

export type TaskRunEvent =
  | { type: "schedule"; at: number; jobId: Id<"_scheduled_functions"> }
  | { type: "cancelSchedule" }
  | { type: "fire"; at: number | undefined; now: number };

export type TaskRunTransition =
  | { ok: true; next: TaskRun | undefined }
  | { ok: false; reason: string };

const reject = (reason: string): TaskRunTransition => ({ ok: false, reason });
const to = (next: TaskRun | undefined): TaskRunTransition => ({
  ok: true,
  next,
});

export function nextTaskRun(
  current: TaskRun | undefined,
  event: TaskRunEvent,
): TaskRunTransition {
  switch (event.type) {
    case "schedule":
      return to({ state: "scheduled", at: event.at, jobId: event.jobId });
    case "cancelSchedule":
      if (current?.state !== "scheduled") return reject("Task is not scheduled");
      return to(undefined);
    case "fire":
      if (current?.state !== "scheduled") return reject("Task is not scheduled");
      if (current.at > event.now) return reject("Schedule is not due");
      if (event.at !== undefined && event.at !== current.at) {
        return reject("Schedule was replaced");
      }
      return to(undefined);
  }
}

async function applyTaskRunEvent(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  event: TaskRunEvent,
): Promise<TaskRunTransition & { previous: TaskRun | undefined }> {
  const session = await loadWorkSessionForWrite(ctx, sessionId);
  if (!session)
    return { ok: false, reason: "Session not found", previous: undefined };
  const previous = taskRunState(session);
  const result = nextTaskRun(previous, event);
  if (result.ok) {
    await ctx.db.patch(sessionId, { run: result.next });
  }
  return { ...result, previous };
}

async function cancelJob(
  ctx: MutationCtx,
  run: TaskRun | undefined,
): Promise<void> {
  if (run?.state === "scheduled") {
    await cancelScheduledFunction(ctx, run.jobId);
  }
}

export async function scheduleTaskRun(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  type: "schedule",
  at: number,
): Promise<TaskRunTransition> {
  const jobId = await ctx.scheduler.runAt(
    at,
    internal.taskWorkflow.executeScheduledTask,
    { sessionId, scheduledAt: at },
  );
  const result = await applyTaskRunEvent(ctx, sessionId, { type, at, jobId });
  if (result.ok) {
    await cancelJob(ctx, result.previous);
    await ctx.db.patch(sessionId, { updatedAt: Date.now() });
  } else {
    await ctx.scheduler.cancel(jobId);
  }
  return result;
}

export async function cancelTaskRunSchedule(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<TaskRunTransition> {
  const result = await applyTaskRunEvent(ctx, sessionId, {
    type: "cancelSchedule",
  });
  if (result.ok) await cancelJob(ctx, result.previous);
  return result;
}

export async function fireTaskRunSchedule(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  at: number | undefined,
): Promise<TaskRunTransition> {
  return applyTaskRunEvent(ctx, sessionId, {
    type: "fire",
    at,
    now: Date.now(),
  });
}
