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
  assertTaskNotArchived,
  authMutation,
  authQuery,
  getProjectWithAccess,
  getTaskWithAccess,
  normalizeIdOrThrow,
} from "../functions";
import { safeDeleteCron, safeReplaceCron } from "../cronManager";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { ensureOwnerChat, loadOwnerEntity } from "../_sessions/ownedSession";
import {
  assertStandaloneSession,
  assertWorksOnCode,
  ownedSessionOwnerValidator,
  type OwnedSessionOwner,
  type OwnerEntity,
} from "../_sessions/owner";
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

/** The project or session a routine belongs to. */
export function routineOwner(
  routine: Doc<"projectRoutines">,
): OwnedSessionOwner {
  return "projectId" in routine
    ? { kind: "project", projectId: routine.projectId }
    : { kind: "work", sessionId: routine.sessionId };
}

async function listOwnerRoutines(
  db: DatabaseReader,
  owner: OwnedSessionOwner,
): Promise<Doc<"projectRoutines">[]> {
  return await readAllPages((cursor) => {
    const table = pagedReader(db).query("projectRoutines");
    const routines =
      owner.kind === "project"
        ? table.withIndex("by_project_and_enabled", (q) =>
            q.eq("projectId", owner.projectId),
          )
        : table.withIndex("by_session_and_enabled", (q) =>
            q.eq("sessionId", owner.sessionId),
          );
    return routines.paginate({ cursor, numItems: READ_PAGE_SIZE });
  });
}

export async function enabledRoutines(
  db: DatabaseReader,
  owner: OwnedSessionOwner,
): Promise<Doc<"projectRoutines">[]> {
  const table = db.query("projectRoutines");
  const routines =
    owner.kind === "project"
      ? table.withIndex("by_project_and_enabled", (q) =>
          q.eq("projectId", owner.projectId).eq("enabled", true),
        )
      : table.withIndex("by_session_and_enabled", (q) =>
          q.eq("sessionId", owner.sessionId).eq("enabled", true),
        );
  return await routines.take(MAX_ENABLED_ROUTINES + 1);
}

async function ownerWithAccess(
  db: DatabaseReader,
  owner: OwnedSessionOwner,
  userId: Id<"users">,
): Promise<OwnerEntity> {
  return owner.kind === "project"
    ? {
        kind: "project",
        project: await getProjectWithAccess(db, owner.projectId, userId),
      }
    : {
        kind: "work",
        session: await getTaskWithAccess(db, owner.sessionId, userId),
      };
}

async function assertRoutinesEditable(
  db: DatabaseReader,
  entity: OwnerEntity,
): Promise<void> {
  if (entity.kind === "project") {
    assertProjectNotArchived(entity.project);
    return;
  }
  assertStandaloneSession(entity.session, "have its own routines");
  assertWorksOnCode(entity.session, "have routines");
  await assertTaskNotArchived(db, entity.session);
}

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
  owner: OwnedSessionOwner,
): Promise<void> {
  const enabled = await enabledRoutines(db, owner);
  if (enabled.length >= MAX_ENABLED_ROUTINES) {
    throw new Error(
      `This ${owner.kind === "project" ? "project" : "session"} already has ${MAX_ENABLED_ROUTINES} routines on. Turn one off or delete one first.`,
    );
  }
}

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

async function postRoutineNote(
  ctx: MutationCtx,
  owner: OwnedSessionOwner,
  text: string,
): Promise<void> {
  const entity = await loadOwnerEntity(ctx.db, owner);
  if (!entity) return;
  const { chat } = await ensureOwnerChat(ctx, entity);
  await ctx.db.insert("messages", {
    parentId: chat._id,
    role: "assistant",
    content: text,
    timestamp: Date.now(),
    isSystemAlert: true,
    alertTone: "warning",
  });
}

export async function turnRoutineOff(
  ctx: MutationCtx,
  routineId: Id<"projectRoutines">,
  note?: string,
): Promise<void> {
  const routine = await ctx.db.get(routineId);
  if (!routine) return;
  await saveRoutine(ctx, { ...routine, enabled: false });
  if (note !== undefined) await postRoutineNote(ctx, routineOwner(routine), note);
}

async function setEnabled(
  ctx: MutationCtx,
  routine: Doc<"projectRoutines">,
  enabled: boolean,
): Promise<void> {
  if (routine.enabled === enabled) return;
  if (enabled) await assertUnderCap(ctx.db, routineOwner(routine));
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
): Promise<{ routine: Doc<"projectRoutines">; entity: OwnerEntity }> {
  const routine = await ctx.db.get(routineId);
  if (!routine) throw new Error("Routine not found");
  const entity = await ownerWithAccess(ctx.db, routineOwner(routine), userId);
  return { routine, entity };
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

export const listRoutines = authQuery({
  args: { owner: ownedSessionOwnerValidator },
  returns: v.array(routineRowValidator),
  handler: async (ctx, args) => {
    await ownerWithAccess(ctx.db, args.owner, ctx.userId);
    const routines = await listOwnerRoutines(ctx.db, args.owner);
    return routines.sort(byEnabledThenCreated).map(routineRow);
  },
});

export const setRoutineEnabled = authMutation({
  args: { routineId: v.id("projectRoutines"), enabled: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { routine, entity } = await routineWithAccess(
      ctx,
      args.routineId,
      ctx.userId,
    );
    await assertRoutinesEditable(ctx.db, entity);
    await setEnabled(ctx, routine, args.enabled);
    return null;
  },
});

export const deleteRoutine = authMutation({
  args: { routineId: v.id("projectRoutines") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { routine, entity } = await routineWithAccess(
      ctx,
      args.routineId,
      ctx.userId,
    );
    await assertRoutinesEditable(ctx.db, entity);
    await removeRoutine(ctx, routine);
    return null;
  },
});

const agentArgs = {
  owner: v.union(
    v.object({ kind: v.literal("project"), projectId: v.string() }),
    v.object({ kind: v.literal("work"), sessionId: v.string() }),
  ),
  userId: v.string(),
};
const agentArgsValidator = v.object(agentArgs);
type AgentArgs = Infer<typeof agentArgsValidator>;
/** The chat an agent's routine tools act on, as raw ids from its token. */
export type AgentRoutineOwner = AgentArgs["owner"];

async function agentOwner(
  ctx: { db: DatabaseReader },
  args: AgentArgs,
): Promise<{
  owner: OwnedSessionOwner;
  entity: OwnerEntity;
  userId: Id<"users">;
}> {
  const userId = normalizeIdOrThrow(ctx.db, "users", args.userId, "User");
  const owner: OwnedSessionOwner =
    args.owner.kind === "project"
      ? {
          kind: "project",
          projectId: normalizeIdOrThrow(
            ctx.db,
            "projects",
            args.owner.projectId,
            "Project",
          ),
        }
      : {
          kind: "work",
          sessionId: normalizeIdOrThrow(
            ctx.db,
            "sessions",
            args.owner.sessionId,
            "Session",
          ),
        };
  return { owner, entity: await ownerWithAccess(ctx.db, owner, userId), userId };
}

function sameOwner(a: OwnedSessionOwner, b: OwnedSessionOwner): boolean {
  if (a.kind === "project") {
    return b.kind === "project" && a.projectId === b.projectId;
  }
  return b.kind === "work" && a.sessionId === b.sessionId;
}

async function agentRoutine(
  ctx: { db: DatabaseReader },
  args: AgentArgs & { routineId: string },
): Promise<{
  routine: Doc<"projectRoutines">;
  entity: OwnerEntity;
  userId: Id<"users">;
}> {
  const { owner, entity, userId } = await agentOwner(ctx, args);
  const routineId = ctx.db.normalizeId("projectRoutines", args.routineId);
  const routine = routineId === null ? null : await ctx.db.get(routineId);
  if (!routine || !sameOwner(routineOwner(routine), owner)) {
    throw new Error("This chat has no such routine. Call list_routines.");
  }
  return { routine, entity, userId };
}

async function defaultTimeZone(
  db: DatabaseReader,
  entity: OwnerEntity,
  userId: Id<"users">,
): Promise<string | undefined> {
  if (entity.kind === "project") return entity.project.timeZone ?? "UTC";
  return (await db.get(userId))?.timeZone;
}

function assertGateFits(
  entity: OwnerEntity,
  gate: Doc<"projectRoutines">["gate"],
): void {
  if (entity.kind === "work" && gate === "task_failed_or_stuck") {
    throw new Error("The check task_failed_or_stuck works only in a project.");
  }
}

function triggerFromInput(
  input: {
    cron?: string;
    timeZone?: string;
    events?: Array<Infer<typeof projectRoutineEventValidator>>;
  },
  fallbackTimeZone: string | undefined,
): RoutineTrigger | undefined {
  if (input.cron !== undefined && input.events !== undefined) {
    throw new Error("Pass either cron or events, not both.");
  }
  if (input.cron !== undefined) {
    const timeZone = input.timeZone ?? fallbackTimeZone;
    if (timeZone === undefined) {
      throw new Error(
        "The person's time zone is not known. Ask for it, then pass timeZone.",
      );
    }
    return { kind: "cron", cron: input.cron.trim(), timeZone };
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

const agentRoutineResult = v.object({
  routineId: v.id("projectRoutines"),
  title: v.string(),
  when: v.string(),
  enabled: v.boolean(),
  nextRunAt: v.optional(v.number()),
});

async function agentResult(
  db: DatabaseReader,
  routineId: Id<"projectRoutines">,
): Promise<Infer<typeof agentRoutineResult>> {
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

export const createRoutineAsAgent = internalMutation({
  args: {
    ...agentArgs,
    title: v.string(),
    prompt: v.string(),
    ...triggerInputArgs,
    gate: v.optional(projectRoutineGateValidator),
  },
  returns: agentRoutineResult,
  handler: async (ctx, args) => {
    const { owner, entity, userId } = await agentOwner(ctx, args);
    await assertRoutinesEditable(ctx.db, entity);
    assertGateFits(entity, args.gate);
    const trigger = triggerFromInput(
      args,
      await defaultTimeZone(ctx.db, entity, userId),
    );
    if (trigger === undefined) {
      throw new Error("Pass cron (a schedule) or events.");
    }
    assertValidTrigger(trigger);
    await assertUnderCap(ctx.db, owner);
    const now = Date.now();
    const routineId = await ctx.db.insert("projectRoutines", {
      ...(owner.kind === "project"
        ? { projectId: owner.projectId }
        : { sessionId: owner.sessionId }),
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
    return await agentResult(ctx.db, routineId);
  },
});

export const updateRoutineAsAgent = internalMutation({
  args: {
    ...agentArgs,
    routineId: v.string(),
    title: v.optional(v.string()),
    prompt: v.optional(v.string()),
    ...triggerInputArgs,
    gate: v.optional(v.union(projectRoutineGateValidator, v.literal("none"))),
  },
  returns: agentRoutineResult,
  handler: async (ctx, args) => {
    const { routine, entity, userId } = await agentRoutine(ctx, args);
    await assertRoutinesEditable(ctx.db, entity);
    if (args.gate !== "none") assertGateFits(entity, args.gate);
    const fallbackTimeZone =
      routine.trigger.kind === "cron"
        ? routine.trigger.timeZone
        : await defaultTimeZone(ctx.db, entity, userId);
    const trigger =
      args.cron === undefined &&
      args.timeZone !== undefined &&
      routine.trigger.kind === "cron"
        ? { ...routine.trigger, timeZone: args.timeZone }
        : (triggerFromInput(args, fallbackTimeZone) ?? routine.trigger);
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
    return await agentResult(ctx.db, routine._id);
  },
});

export const setRoutineEnabledAsAgent = internalMutation({
  args: { ...agentArgs, routineId: v.string(), enabled: v.boolean() },
  returns: agentRoutineResult,
  handler: async (ctx, args) => {
    const { routine, entity } = await agentRoutine(ctx, args);
    if (args.enabled) await assertRoutinesEditable(ctx.db, entity);
    await setEnabled(ctx, routine, args.enabled);
    return await agentResult(ctx.db, routine._id);
  },
});

export const deleteRoutineAsAgent = internalMutation({
  args: { ...agentArgs, routineId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { routine } = await agentRoutine(ctx, args);
    await removeRoutine(ctx, routine);
    return null;
  },
});

export const listRoutinesForAgent = internalQuery({
  args: agentArgs,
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
    const { owner } = await agentOwner(ctx, args);
    const routines = await listOwnerRoutines(ctx.db, owner);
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
