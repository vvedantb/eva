import { v, type Infer } from "convex/values";
import { nextCronRunAt } from "@eva/shared/cronSchedule";
import { isValidTimeZone } from "@eva/shared/timeZone";
import {
  MAX_ENABLED_ROUTINES,
  routineTriggerText,
} from "@eva/shared/projectRoutines";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import {
  assertProjectNotArchived,
  authMutation,
  authQuery,
  getProjectWithAccess,
  normalizeIdOrThrow,
} from "../functions";
import { safeDeleteCron, safeReplaceCron } from "../cronManager";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { ensureOwnerChat } from "../_sessions/ownedSession";
import {
  projectRoutineEventValidator,
  projectRoutineGateValidator,
  projectRoutineOutcomeValidator,
  projectRoutineTriggerValidator,
} from "../_validators/tableFields";

type RoutineTrigger = Infer<typeof projectRoutineTriggerValidator>;

function routineCronName(routineId: Id<"projectRoutines">): string {
  return `project-routine-${String(routineId)}`;
}

/** The project's routines, on or off. */
export async function listProjectRoutines(
  db: DatabaseReader,
  projectId: Id<"projects">,
): Promise<Doc<"projectRoutines">[]> {
  return await readAllPages((cursor) =>
    pagedReader(db)
      .query("projectRoutines")
      .withIndex("by_project_and_enabled", (q) => q.eq("projectId", projectId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

/** The project's routines that are on (at most `MAX_ENABLED_ROUTINES`). */
export async function enabledProjectRoutines(
  db: DatabaseReader,
  projectId: Id<"projects">,
): Promise<Doc<"projectRoutines">[]> {
  return await db
    .query("projectRoutines")
    .withIndex("by_project_and_enabled", (q) =>
      q.eq("projectId", projectId).eq("enabled", true),
    )
    .take(MAX_ENABLED_ROUTINES + 1);
}

/** A cron routine's next run from now, or undefined for an event routine. */
export function routineNextRunAt(
  trigger: RoutineTrigger,
  after: number,
): number | undefined {
  if (trigger.kind !== "cron") return undefined;
  const next = nextCronRunAt(trigger.cron, trigger.timeZone, after);
  if (next === null) {
    throw new Error(
      `The schedule "${trigger.cron}" in ${trigger.timeZone} does not read as a 5-field cron.`,
    );
  }
  return next;
}

function assertValidTrigger(trigger: RoutineTrigger): void {
  if (trigger.kind === "event") {
    if (trigger.events.length === 0) {
      throw new Error("Name at least one event.");
    }
    return;
  }
  if (!isValidTimeZone(trigger.timeZone)) {
    throw new Error(`Unknown time zone "${trigger.timeZone}".`);
  }
  routineNextRunAt(trigger, Date.now());
}

async function assertUnderCap(
  db: DatabaseReader,
  projectId: Id<"projects">,
): Promise<void> {
  const enabled = await enabledProjectRoutines(db, projectId);
  if (enabled.length >= MAX_ENABLED_ROUTINES) {
    throw new Error(
      `This project already has ${MAX_ENABLED_ROUTINES} routines on. Turn one off or delete one first.`,
    );
  }
}

/**
 * Registers the routine's cron when it is on and runs on a schedule, else
 * removes it. A fresh `nextRunAt` from now, so a routine switched back on
 * never keeps a past due time.
 */
async function syncRoutineSchedule(
  ctx: MutationCtx,
  routine: Doc<"projectRoutines">,
): Promise<Pick<Doc<"projectRoutines">, "cronJobId" | "nextRunAt">> {
  const name = routineCronName(routine._id);
  if (!routine.enabled || routine.trigger.kind !== "cron") {
    await safeDeleteCron(ctx, name);
    return { cronJobId: undefined, nextRunAt: undefined };
  }
  const nextRunAt = routineNextRunAt(routine.trigger, Date.now());
  const cronJobId = await safeReplaceCron(ctx, {
    name,
    cronspec: routine.trigger.cron,
    tz: routine.trigger.timeZone,
    handler: internal._projects.routineRun.tickRoutine,
    args: { routineId: routine._id },
  });
  return { cronJobId, nextRunAt };
}

async function saveRoutine(
  ctx: MutationCtx,
  routine: Doc<"projectRoutines">,
): Promise<void> {
  const schedule = await syncRoutineSchedule(ctx, routine);
  await ctx.db.replace(routine._id, {
    ...routine,
    ...schedule,
    updatedAt: Date.now(),
  });
}

/** A warning line in the project's chat. It starts no turn. */
async function postRoutineNote(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  text: string,
): Promise<void> {
  const project = await ctx.db.get(projectId);
  if (!project) return;
  const { chat } = await ensureOwnerChat(ctx, { kind: "project", project });
  await ctx.db.insert("messages", {
    parentId: chat._id,
    role: "assistant",
    content: text,
    timestamp: Date.now(),
    isSystemAlert: true,
    alertTone: "warning",
  });
}

/** Turns a routine off (its cron goes) and posts `note` in the project chat. */
export async function turnRoutineOff(
  ctx: MutationCtx,
  routineId: Id<"projectRoutines">,
  note?: string,
): Promise<void> {
  const routine = await ctx.db.get(routineId);
  if (!routine) return;
  await saveRoutine(ctx, { ...routine, enabled: false });
  if (note !== undefined) await postRoutineNote(ctx, routine.projectId, note);
}

/** On: under the cap, cron registered again, failures reset. Off: cron removed. */
async function setEnabled(
  ctx: MutationCtx,
  routine: Doc<"projectRoutines">,
  enabled: boolean,
): Promise<void> {
  if (routine.enabled === enabled) return;
  if (enabled) await assertUnderCap(ctx.db, routine.projectId);
  await saveRoutine(ctx, {
    ...routine,
    enabled,
    failureCount: enabled ? 0 : routine.failureCount,
  });
}

async function removeRoutine(
  ctx: MutationCtx,
  routine: Doc<"projectRoutines">,
): Promise<void> {
  await safeDeleteCron(ctx, routineCronName(routine._id));
  await ctx.db.delete(routine._id);
}

async function routineWithAccess(
  ctx: { db: DatabaseReader },
  routineId: Id<"projectRoutines">,
  userId: Id<"users">,
): Promise<{ routine: Doc<"projectRoutines">; project: Doc<"projects"> }> {
  const routine = await ctx.db.get(routineId);
  if (!routine) throw new Error("Routine not found");
  const project = await getProjectWithAccess(ctx.db, routine.projectId, userId);
  return { routine, project };
}

const routineRowValidator = v.object({
  id: v.id("projectRoutines"),
  title: v.string(),
  trigger: projectRoutineTriggerValidator,
  gate: v.optional(projectRoutineGateValidator),
  enabled: v.boolean(),
  nextRunAt: v.optional(v.number()),
  lastRunAt: v.optional(v.number()),
  lastOutcome: v.optional(projectRoutineOutcomeValidator),
});

function routineRow(
  routine: Doc<"projectRoutines">,
): Infer<typeof routineRowValidator> {
  return {
    id: routine._id,
    title: routine.title,
    trigger: routine.trigger,
    gate: routine.gate,
    enabled: routine.enabled,
    nextRunAt: routine.nextRunAt,
    lastRunAt: routine.lastRunAt,
    lastOutcome: routine.lastOutcome,
  };
}

function byEnabledThenCreated(
  a: Doc<"projectRoutines">,
  b: Doc<"projectRoutines">,
): number {
  if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
  return a.createdAt - b.createdAt;
}

/** The project's routines for the Routines tab: on first, oldest first. */
export const listRoutines = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.array(routineRowValidator),
  handler: async (ctx, args) => {
    await getProjectWithAccess(ctx.db, args.projectId, ctx.userId);
    const routines = await listProjectRoutines(ctx.db, args.projectId);
    return routines.sort(byEnabledThenCreated).map(routineRow);
  },
});

/** The Routines tab switch. */
export const setRoutineEnabled = authMutation({
  args: { routineId: v.id("projectRoutines"), enabled: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { routine, project } = await routineWithAccess(
      ctx,
      args.routineId,
      ctx.userId,
    );
    assertProjectNotArchived(project);
    await setEnabled(ctx, routine, args.enabled);
    return null;
  },
});

/** Deletes a routine and its cron. */
export const deleteRoutine = authMutation({
  args: { routineId: v.id("projectRoutines") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { routine, project } = await routineWithAccess(
      ctx,
      args.routineId,
      ctx.userId,
    );
    assertProjectNotArchived(project);
    await removeRoutine(ctx, routine);
    return null;
  },
});

// ── Coordinator MCP tools (`mcp/projectTools.ts`) ──

const coordinatorArgs = { projectId: v.string(), userId: v.string() };

async function coordinatorProject(
  ctx: { db: DatabaseReader },
  args: { projectId: string; userId: string },
): Promise<{ project: Doc<"projects">; userId: Id<"users"> }> {
  const userId = normalizeIdOrThrow(ctx.db, "users", args.userId, "User");
  const project = await getProjectWithAccess(
    ctx.db,
    normalizeIdOrThrow(ctx.db, "projects", args.projectId, "Project"),
    userId,
  );
  return { project, userId };
}

async function coordinatorRoutine(
  ctx: { db: DatabaseReader },
  args: { projectId: string; userId: string; routineId: string },
): Promise<Doc<"projectRoutines">> {
  const { project } = await coordinatorProject(ctx, args);
  const routineId = ctx.db.normalizeId("projectRoutines", args.routineId);
  const routine = routineId === null ? null : await ctx.db.get(routineId);
  if (!routine || routine.projectId !== project._id) {
    throw new Error("This project has no such routine. Call list_routines.");
  }
  return routine;
}

/** Builds a trigger from tool input: a cron (in `timeZone`) or events. */
function triggerFromInput(
  input: {
    cron?: string;
    timeZone?: string;
    events?: Array<Infer<typeof projectRoutineEventValidator>>;
  },
  defaultTimeZone: string,
): RoutineTrigger | undefined {
  if (input.cron !== undefined && input.events !== undefined) {
    throw new Error("Pass either cron or events, not both.");
  }
  if (input.cron !== undefined) {
    return {
      kind: "cron",
      cron: input.cron.trim(),
      timeZone: input.timeZone ?? defaultTimeZone,
    };
  }
  if (input.events !== undefined) {
    return { kind: "event", events: [...new Set(input.events)] };
  }
  return undefined;
}

const triggerInputArgs = {
  cron: v.optional(v.string()),
  timeZone: v.optional(v.string()),
  events: v.optional(v.array(projectRoutineEventValidator)),
};

const coordinatorRoutineResult = v.object({
  routineId: v.id("projectRoutines"),
  title: v.string(),
  when: v.string(),
  enabled: v.boolean(),
  nextRunAt: v.optional(v.number()),
});

async function coordinatorResult(
  db: DatabaseReader,
  routineId: Id<"projectRoutines">,
): Promise<Infer<typeof coordinatorRoutineResult>> {
  const routine = await db.get(routineId);
  if (!routine) throw new Error("Routine not found");
  return {
    routineId,
    title: routine.title,
    when: routineTriggerText(routine.trigger),
    enabled: routine.enabled,
    nextRunAt: routine.nextRunAt,
  };
}

function cleanText(value: string, label: string): string {
  const text = value.trim();
  if (text === "") throw new Error(`The ${label} cannot be empty.`);
  return text;
}

/** `create_routine`: a new routine, on, under the cap. */
export const createRoutineAsCoordinator = internalMutation({
  args: {
    ...coordinatorArgs,
    title: v.string(),
    prompt: v.string(),
    ...triggerInputArgs,
    gate: v.optional(projectRoutineGateValidator),
  },
  returns: coordinatorRoutineResult,
  handler: async (ctx, args) => {
    const { project, userId } = await coordinatorProject(ctx, args);
    assertProjectNotArchived(project);
    const trigger = triggerFromInput(args, project.timeZone ?? "UTC");
    if (trigger === undefined) {
      throw new Error("Pass cron (a schedule) or events.");
    }
    assertValidTrigger(trigger);
    await assertUnderCap(ctx.db, project._id);
    const now = Date.now();
    const routineId = await ctx.db.insert("projectRoutines", {
      projectId: project._id,
      title: cleanText(args.title, "title"),
      prompt: cleanText(args.prompt, "prompt"),
      createdBy: userId,
      enabled: true,
      trigger,
      gate: args.gate,
      failureCount: 0,
      createdAt: now,
      updatedAt: now,
    });
    const routine = await ctx.db.get(routineId);
    if (routine) await saveRoutine(ctx, routine);
    return await coordinatorResult(ctx.db, routineId);
  },
});

/** `update_routine`: changes title, prompt, trigger or gate ("none" clears it). */
export const updateRoutineAsCoordinator = internalMutation({
  args: {
    ...coordinatorArgs,
    routineId: v.string(),
    title: v.optional(v.string()),
    prompt: v.optional(v.string()),
    ...triggerInputArgs,
    gate: v.optional(v.union(projectRoutineGateValidator, v.literal("none"))),
  },
  returns: coordinatorRoutineResult,
  handler: async (ctx, args) => {
    const routine = await coordinatorRoutine(ctx, args);
    const project = await ctx.db.get(routine.projectId);
    if (project) assertProjectNotArchived(project);
    const defaultTimeZone =
      routine.trigger.kind === "cron"
        ? routine.trigger.timeZone
        : (project?.timeZone ?? "UTC");
    const trigger =
      args.cron === undefined &&
      args.timeZone !== undefined &&
      routine.trigger.kind === "cron"
        ? { ...routine.trigger, timeZone: args.timeZone }
        : (triggerFromInput(args, defaultTimeZone) ?? routine.trigger);
    assertValidTrigger(trigger);
    await saveRoutine(ctx, {
      ...routine,
      title:
        args.title === undefined ? routine.title : cleanText(args.title, "title"),
      prompt:
        args.prompt === undefined
          ? routine.prompt
          : cleanText(args.prompt, "prompt"),
      trigger,
      gate:
        args.gate === undefined
          ? routine.gate
          : args.gate === "none"
            ? undefined
            : args.gate,
    });
    return await coordinatorResult(ctx.db, routine._id);
  },
});

/** `set_routine_enabled`. */
export const setRoutineEnabledAsCoordinator = internalMutation({
  args: { ...coordinatorArgs, routineId: v.string(), enabled: v.boolean() },
  returns: coordinatorRoutineResult,
  handler: async (ctx, args) => {
    const routine = await coordinatorRoutine(ctx, args);
    await setEnabled(ctx, routine, args.enabled);
    return await coordinatorResult(ctx.db, routine._id);
  },
});

/** `delete_routine`. */
export const deleteRoutineAsCoordinator = internalMutation({
  args: { ...coordinatorArgs, routineId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await removeRoutine(ctx, await coordinatorRoutine(ctx, args));
    return null;
  },
});

/** `list_routines`: every routine of the project, with its prompt. */
export const listRoutinesForCoordinator = internalQuery({
  args: coordinatorArgs,
  returns: v.array(
    v.object({
      routineId: v.id("projectRoutines"),
      title: v.string(),
      prompt: v.string(),
      when: v.string(),
      gate: v.optional(projectRoutineGateValidator),
      enabled: v.boolean(),
      nextRunAt: v.optional(v.number()),
      lastRunAt: v.optional(v.number()),
      lastOutcome: v.optional(projectRoutineOutcomeValidator),
      failureCount: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const { project } = await coordinatorProject(ctx, args);
    const routines = await listProjectRoutines(ctx.db, project._id);
    return routines.sort(byEnabledThenCreated).map((routine) => ({
      routineId: routine._id,
      title: routine.title,
      prompt: routine.prompt,
      when: routineTriggerText(routine.trigger),
      gate: routine.gate,
      enabled: routine.enabled,
      nextRunAt: routine.nextRunAt,
      lastRunAt: routine.lastRunAt,
      lastOutcome: routine.lastOutcome,
      failureCount: routine.failureCount,
    }));
  },
});
