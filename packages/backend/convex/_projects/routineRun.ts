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
import { isEntityArchived, isEntityDeleted } from "../numId";
import { normalizeAIModel } from "../validators";
import { LIST_LIMIT } from "../_shared/readLimits";
import type { RepoEvent } from "../_automationEvents/events";
import { findChatForPrUrl } from "../_github/evaPrOwnership";
import { listOwnerPullRequests } from "../_pullRequests/store";
import { requestCoordinatorWake, undeliveredWakes } from "./coordinatorWake";
import { isSessionArchived } from "../_sessions/archive";
import {
  queueSystemChatMessage,
  stickyTurnSettings,
} from "../_sessions/execution";
import { ensureOwnerChat, loadOwnerEntity } from "../_sessions/ownedSession";
import type { OwnerEntity } from "../_sessions/owner";
import {
  isProjectSession,
  loadWorkSession,
  type WorkSession,
} from "../_sessions/record";
import { findMainChat } from "../_sessionChats/helpers";
import {
  listProjectTasks,
  loadProjectFactsContext,
  projectTaskFacts,
  taskLabel,
} from "./scheduler";
import {
  enabledRoutines,
  routineNextRunAt,
  routineOwner,
  turnRoutineOff,
} from "./routines";

export type RoutineCause =
  | { kind: "schedule" }
  | { kind: "event"; found: string };

export type RoutineRunResult = "off" | "woke" | "skipped" | "failed";

function routineWakePrefix(routineId: Id<"projectRoutines">): string {
  return `routine:${String(routineId)}:`;
}

async function runPending(
  db: DatabaseReader,
  owner: OwnerEntity,
  routine: Doc<"projectRoutines">,
): Promise<boolean> {
  if (owner.kind === "project") {
    const prefix = routineWakePrefix(routine._id);
    const pending = await undeliveredWakes(db, owner.project._id);
    return pending.some((wake) => wake.key.startsWith(prefix));
  }
  const chat = await findMainChat(db, owner.session._id);
  if (!chat) return false;
  const queued = await db
    .query("queuedMessages")
    .withIndex("by_parent_and_reply_to_and_order", (q) =>
      q.eq("parentId", chat._id).eq("replyTo", undefined),
    )
    .take(LIST_LIMIT);
  return queued.some(
    ({ systemSender }) =>
      systemSender?.kind === "routine" &&
      systemSender.routineId === routine._id,
  );
}

function ownerRetired(owner: OwnerEntity): boolean {
  return owner.kind === "project"
    ? isEntityArchived(owner.project) || owner.project.completedAt !== undefined
    : isSessionArchived(owner.session);
}

async function deliverRun(
  ctx: MutationCtx,
  owner: OwnerEntity,
  routine: Doc<"projectRoutines">,
  text: string,
  now: number,
): Promise<void> {
  if (owner.kind === "project") {
    await requestCoordinatorWake(ctx, {
      projectId: owner.project._id,
      reason: "routine",
      key: `${routineWakePrefix(routine._id)}${now}`,
      text,
    });
    return;
  }
  const context = await ensureOwnerChat(ctx, owner);
  await queueSystemChatMessage(ctx, {
    context,
    userId: routine.createdBy,
    content: text,
    settings: stickyTurnSettings(
      context.chat,
      normalizeAIModel(context.chat.lastModel),
    ),
    systemSender: {
      kind: "routine",
      routineId: routine._id,
      name: routine.title,
    },
  });
}

function taskStuckReason(
  facts: Awaited<ReturnType<typeof projectTaskFacts>>,
): string | undefined {
  if (facts.halted === "failed") return "failed";
  if (facts.halted === "cancelled") return "stopped";
  if (facts.usageLimited) return "hit a usage limit";
  if (facts.openAsk === "person") return "waits for a person's answer";
  return undefined;
}

async function openPullRequests(
  db: DatabaseReader,
  sessions: ReadonlyArray<WorkSession>,
): Promise<Array<{ session: WorkSession; pr: Doc<"pullRequests"> }>> {
  const rows = [];
  for (const session of sessions) {
    const prs = await listOwnerPullRequests(db, {
      kind: "session",
      sessionId: session._id,
    });
    for (const pr of prs) {
      if (pr.state === "open" || pr.state === "draft") rows.push({ session, pr });
    }
  }
  return rows;
}

type GateFindings = {
  lines: string[];
  remarksReported?: Doc<"projectRoutines">["remarksReported"];
};

async function routineGateFindings(
  db: DatabaseReader,
  owner: OwnerEntity,
  routine: Doc<"projectRoutines">,
): Promise<GateFindings> {
  if (routine.gate === undefined) return { lines: [] };
  const sessions =
    owner.kind === "project"
      ? await listProjectTasks(db, owner.project._id)
      : [owner.session];
  switch (routine.gate) {
    case "task_failed_or_stuck": {
      if (owner.kind !== "project") return { lines: [] };
      const context = await loadProjectFactsContext(
        db,
        owner.project,
        Date.now(),
      );
      const found = [];
      for (const session of sessions) {
        const reason = taskStuckReason(
          await projectTaskFacts(db, context, session),
        );
        if (reason !== undefined) found.push(`${taskLabel(session)} ${reason}.`);
      }
      return { lines: found };
    }
    case "pr_ci_failing": {
      const lines = (await openPullRequests(db, sessions))
        .filter(
          ({ pr }) =>
            pr.watch?.ciState === "red" ||
            (pr.watch?.failedChecks.length ?? 0) > 0,
        )
        .map(({ session, pr }) => {
          const checks = pr.watch?.failedChecks ?? [];
          return `${taskLabel(session)} PR ${pr.prUrl} has failing CI${checks.length > 0 ? ` (${checks.join(", ")})` : ""}.`;
        });
      return { lines };
    }
    case "pr_new_review_comments": {
      const lines: string[] = [];
      const remarksReported: NonNullable<GateFindings["remarksReported"]> = {};
      for (const { session, pr } of await openPullRequests(db, sessions)) {
        if (pr.watch === undefined) continue;
        const { remarksThrough, startedAt } = pr.watch;
        remarksReported[pr._id] = remarksThrough;
        const reported =
          routine.remarksReported?.[pr._id] ?? routine.createdAt;
        if (remarksThrough > Math.max(reported, startedAt)) {
          lines.push(
            `${taskLabel(session)} PR ${pr.prUrl} has new review comments.`,
          );
        }
      }
      return { lines, remarksReported };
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

export async function runRoutine(
  ctx: MutationCtx,
  routineId: Id<"projectRoutines">,
  cause: RoutineCause,
): Promise<RoutineRunResult> {
  const routine = await ctx.db.get(routineId);
  if (!routine || !routine.enabled) return "off";
  const owner = await loadOwnerEntity(ctx.db, routineOwner(routine));
  if (!owner || (owner.kind === "work" && isEntityDeleted(owner.session))) {
    await turnRoutineOff(ctx, routine._id);
    return "off";
  }
  if (owner.kind === "work" && isProjectSession(owner.session)) {
    await turnRoutineOff(
      ctx,
      routine._id,
      `Routine "${routine.title}" is off: this session is now in a project. Ask the project's coordinator to create it there.`,
    );
    return "off";
  }
  const { repoId } = owner.kind === "project" ? owner.project : owner.session;
  const now = Date.now();
  const record = async (
    outcome: "woke" | "skipped" | "failed",
    patch: Partial<Pick<Doc<"projectRoutines">, "failureCount" | "nextRunAt" | "remarksReported">>,
  ) => {
    await ctx.db.patch(routine._id, {
      lastRunAt: now,
      lastOutcome: outcome,
      updatedAt: now,
      ...patch,
    });
  };

  if (!(await hasRepoAccess(ctx.db, repoId, routine.createdBy))) {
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
    if (ownerRetired(owner) || (await runPending(ctx.db, owner, routine))) {
      await record("skipped", { nextRunAt });
      return "skipped";
    }
    const found = await routineGateFindings(ctx.db, owner, routine);
    if (routine.gate !== undefined && found.lines.length === 0) {
      await record("skipped", { nextRunAt });
      return "skipped";
    }
    await deliverRun(
      ctx,
      owner,
      routine,
      routineWakeText(routine, cause, found.lines),
      now,
    );
    await record("woke", {
      nextRunAt,
      failureCount: 0,
      ...(found.remarksReported === undefined
        ? {}
        : { remarksReported: found.remarksReported }),
    });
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
        `Routine "${routine.title}" is off after ${failureCount} failed runs in a row. Ask Eva to fix it and turn it on again.`,
      );
    }
    return "failed";
  }
}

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

export async function fireRoutineEvents(
  ctx: MutationCtx,
  repoEvent: RepoEvent,
): Promise<void> {
  const event = routineEventOf(repoEvent);
  if (event === null) return;
  const chat = await findChatForPrUrl(ctx, event.prUrl);
  if (chat?.kind !== "session") return;
  const session = await loadWorkSession(ctx.db, chat.id);
  if (!session) return;
  const routines = await enabledRoutines(
    ctx.db,
    session.projectId === undefined
      ? { kind: "work", sessionId: session._id }
      : { kind: "project", projectId: session.projectId },
  );
  for (const routine of routines) {
    if (
      routine.trigger.kind !== "event" ||
      !routine.trigger.events.includes(event.kind)
    ) {
      continue;
    }
    await runRoutine(ctx, routine._id, {
      kind: "event",
      found: `${taskLabel(session)} PR #${event.prNumber} ${EVENT_VERB[event.kind]}: ${event.prUrl}`,
    });
  }
}
