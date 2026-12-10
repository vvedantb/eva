import { v } from "convex/values";
import {
  MAX_ROUTINE_FAILURES,
  routineGateText,
  routineTriggerText,
  type RoutineEvent,
} from "@eva/shared/projectRoutines";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import { hasRepoAccess } from "../functions";
import { isEntityArchived } from "../numId";
import type { RepoEvent } from "../_automationEvents/events";
import { findChatForPrUrl } from "../_github/evaPrOwnership";
import { listOwnerPullRequests } from "../_pullRequests/store";
import { requestCoordinatorWake, undeliveredWakes } from "./coordinatorWake";
import {
  listProjectTasks,
  loadProjectFactsContext,
  projectTaskFacts,
  taskLabel,
} from "./scheduler";
import {
  enabledProjectRoutines,
  routineNextRunAt,
  turnRoutineOff,
} from "./routines";

/** Why a routine runs: its cron fired, or a project PR event (`found` says which). */
export type RoutineCause =
  | { kind: "schedule" }
  | { kind: "event"; found: string };

/** "off" means the routine was off or gone, so nothing was recorded. */
export type RoutineRunResult = "off" | "woke" | "skipped" | "failed";

function routineWakePrefix(routineId: Id<"projectRoutines">): string {
  return `routine:${String(routineId)}:`;
}

async function wakePending(
  db: DatabaseReader,
  routine: Doc<"projectRoutines">,
): Promise<boolean> {
  const prefix = routineWakePrefix(routine._id);
  const pending = await undeliveredWakes(db, routine.projectId);
  return pending.some((wake) => wake.key.startsWith(prefix));
}

function taskStuckReason(
  facts: Awaited<ReturnType<typeof projectTaskFacts>>,
): string | undefined {
  if (facts.status === "cancelled") return undefined;
  if (facts.halted === "failed") return "failed";
  if (facts.halted === "cancelled") return "stopped";
  if (facts.usageLimited) return "hit a usage limit";
  if (facts.openAsk === "person") return "waits for a person's answer";
  return undefined;
}

async function openTaskPullRequests(
  db: DatabaseReader,
  tasks: ReadonlyArray<Doc<"agentTasks">>,
): Promise<Array<{ task: Doc<"agentTasks">; pr: Doc<"pullRequests"> }>> {
  const rows = [];
  for (const task of tasks) {
    const prs = await listOwnerPullRequests(db, {
      kind: "task",
      taskId: task._id,
    });
    for (const pr of prs) {
      if (pr.state === "open" || pr.state === "draft") rows.push({ task, pr });
    }
  }
  return rows;
}

/**
 * The routine's gate: a fixed read of the project's tasks and PRs. One line
 * per thing it found; none means the run is skipped.
 */
export async function routineGateFindings(
  db: DatabaseReader,
  project: Doc<"projects">,
  routine: Doc<"projectRoutines">,
): Promise<string[]> {
  if (routine.gate === undefined) return [];
  const tasks = await listProjectTasks(db, project._id);
  switch (routine.gate) {
    case "task_failed_or_stuck": {
      const context = await loadProjectFactsContext(db, project, Date.now());
      const found = [];
      for (const task of tasks) {
        const reason = taskStuckReason(
          await projectTaskFacts(db, context, task),
        );
        if (reason !== undefined) found.push(`${taskLabel(task)} ${reason}.`);
      }
      return found;
    }
    case "pr_ci_failing":
      return (await openTaskPullRequests(db, tasks))
        .filter(
          ({ pr }) =>
            pr.watch?.ciState === "red" ||
            (pr.watch?.failedChecks.length ?? 0) > 0,
        )
        .map(({ task, pr }) => {
          const checks = pr.watch?.failedChecks ?? [];
          return `${taskLabel(task)} PR ${pr.prUrl} has failing CI${checks.length > 0 ? ` (${checks.join(", ")})` : ""}.`;
        });
    case "pr_new_review_comments": {
      const since = routine.lastRunAt ?? routine.createdAt;
      return (await openTaskPullRequests(db, tasks))
        .filter(
          ({ pr }) =>
            pr.watch !== undefined &&
            pr.watch.remarksThrough > Math.max(since, pr.watch.startedAt),
        )
        .map(
          ({ task, pr }) =>
            `${taskLabel(task)} PR ${pr.prUrl} has new review comments.`,
        );
    }
  }
}

function indent(text: string): string {
  return text.trim().split("\n").join("\n  ");
}

function routineWakeText(
  routine: Doc<"projectRoutines">,
  cause: RoutineCause,
  found: ReadonlyArray<string>,
): string {
  const lines = [
    `Routine "${routine.title}" ran (${routineTriggerText(routine.trigger)}). Act on its prompt, or do nothing if nothing needs action: ${indent(routine.prompt)}`,
  ];
  if (cause.kind === "event") lines.push(`  Event: ${cause.found}`);
  if (routine.gate !== undefined) {
    lines.push(`  Check "${routineGateText(routine.gate)}" found:`);
    lines.push(...found.map((line) => `  - ${line}`));
  }
  return lines.join("\n");
}

/**
 * One run of a routine. Skipped (recorded) when the project is Done or
 * deleted, a wake of this routine is still undelivered, or its gate finds
 * nothing. Otherwise it wakes the coordinator. A failed run keeps the
 * schedule; `MAX_ROUTINE_FAILURES` in a row turn the routine off, and so does
 * a creator without repo access, at once.
 */
export async function runRoutine(
  ctx: MutationCtx,
  routineId: Id<"projectRoutines">,
  cause: RoutineCause,
): Promise<RoutineRunResult> {
  const routine = await ctx.db.get(routineId);
  if (!routine || !routine.enabled) return "off";
  const project = await ctx.db.get(routine.projectId);
  if (!project) {
    await turnRoutineOff(ctx, routine._id);
    return "off";
  }
  const now = Date.now();
  const record = async (
    outcome: "woke" | "skipped" | "failed",
    patch: Partial<Pick<Doc<"projectRoutines">, "failureCount" | "nextRunAt">>,
  ) => {
    await ctx.db.patch(routine._id, {
      lastRunAt: now,
      lastOutcome: outcome,
      updatedAt: now,
      ...patch,
    });
  };

  if (!(await hasRepoAccess(ctx.db, project.repoId, routine.createdBy))) {
    await record("failed", { failureCount: routine.failureCount + 1 });
    await turnRoutineOff(
      ctx,
      routine._id,
      `Routine "${routine.title}" is off: the person who created it no longer has access to this repo.`,
    );
    return "failed";
  }

  try {
    const nextRunAt = routineNextRunAt(routine.trigger, now);
    if (
      isEntityArchived(project) ||
      project.completedAt !== undefined ||
      (await wakePending(ctx.db, routine))
    ) {
      await record("skipped", { nextRunAt });
      return "skipped";
    }
    const found = await routineGateFindings(ctx.db, project, routine);
    if (routine.gate !== undefined && found.length === 0) {
      await record("skipped", { nextRunAt });
      return "skipped";
    }
    await requestCoordinatorWake(ctx, {
      projectId: project._id,
      reason: "routine",
      key: `${routineWakePrefix(routine._id)}${now}`,
      text: routineWakeText(routine, cause, found),
    });
    await record("woke", { nextRunAt, failureCount: 0 });
    return "woke";
  } catch (error) {
    const failureCount = routine.failureCount + 1;
    console.error(
      `project_routine_failed routine=${routine._id} failures=${failureCount}`,
      error,
    );
    await record("failed", { failureCount });
    if (failureCount >= MAX_ROUTINE_FAILURES) {
      await turnRoutineOff(
        ctx,
        routine._id,
        `Routine "${routine.title}" is off after ${failureCount} failed runs in a row. Ask the coordinator to fix it and turn it on again.`,
      );
    }
    return "failed";
  }
}

/** The routine's cron (`cronManager`) calls this on each tick. */
export const tickRoutine = internalMutation({
  args: { routineId: v.id("projectRoutines") },
  returns: v.union(
    v.literal("off"),
    v.literal("woke"),
    v.literal("skipped"),
    v.literal("failed"),
  ),
  handler: async (ctx, args) =>
    await runRoutine(ctx, args.routineId, { kind: "schedule" }),
});

const EVENT_VERB: Record<RoutineEvent, string> = {
  pr_merged: "merged",
  ci_failed: "has failing CI",
  pr_feedback: "got review comments",
};

function routineEventOf(
  event: RepoEvent,
): { kind: RoutineEvent; prUrl: string; prNumber: number } | null {
  switch (event.kind) {
    case "pr_merged":
    case "ci_failed":
    case "pr_feedback":
      return { kind: event.kind, prUrl: event.prUrl, prNumber: event.prNumber };
    default:
      return null;
  }
}

/**
 * Runs the event routines of the project whose task owns the event's PR. PRs
 * of sessions, quick tasks outside a project, and the project's own PR do
 * not fire routines. Called from the repo event dispatch.
 */
export async function fireProjectRoutineEvents(
  ctx: MutationCtx,
  repoEvent: RepoEvent,
): Promise<void> {
  const event = routineEventOf(repoEvent);
  if (event === null) return;
  const chat = await findChatForPrUrl(ctx, event.prUrl);
  if (chat?.kind !== "task") return;
  const task = await ctx.db.get(chat.id);
  if (!task || task.projectId === undefined) return;
  const routines = await enabledProjectRoutines(ctx.db, task.projectId);
  for (const routine of routines) {
    if (
      routine.trigger.kind !== "event" ||
      !routine.trigger.events.includes(event.kind)
    ) {
      continue;
    }
    await runRoutine(ctx, routine._id, {
      kind: "event",
      found: `${taskLabel(task)} PR #${event.prNumber} ${EVENT_VERB[event.kind]}: ${event.prUrl}`,
    });
  }
}
