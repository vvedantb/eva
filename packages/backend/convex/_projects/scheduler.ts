import { errorMessage } from "@vvedantb/server";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import {
  MAX_COORDINATOR_RETRIES,
  maxOpusTasksLabel,
  projectTaskStage,
  tasksToStart,
  type ProjectTaskFacts,
} from "@eva/shared/projectStatus";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import type { Doc, Id } from "../_generated/dataModel";
import type { ChatSettingsSource } from "../_sessionChats/helpers";
import { isOpusModel } from "../validators";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { filterUnarchived, isEntityArchived } from "../numId";
import { startTaskRunTurn } from "../_agentTasks/taskRunTurn";
import {
  hasActiveTaskRun,
  lastTaskRunOutcome,
  taskRunState,
  taskTurnOpen,
} from "../_agentTasks/taskRunStatus";
import {
  cancelTaskRunSchedule,
  taskScheduledAt,
} from "../_agentTasks/runState";
import type { OwnedSessionOwner } from "../_sessions/owner";
import {
  ownedSessionActivity,
  syncOwnedSessionWithTaskStatus,
} from "../_sessions/ownedSession";
import { batchWakeKey, requestCoordinatorWake } from "./coordinatorWake";
import { findMainChat } from "../_sessionChats/helpers";
import { projectMaxOpusTasks, projectTaskModel } from "./modelBudget";
import { findWorkSession } from "../_sessions/owner";
import { askFiledDuring, findOpenAsk } from "./reports";

/** A project's child tasks that are not deleted. */
export async function listProjectTasks(
  db: DatabaseReader,
  projectId: Id<"projects">,
): Promise<Doc<"agentTasks">[]> {
  return filterUnarchived(
    await readAllPages((cursor) =>
      pagedReader(db)
        .query("agentTasks")
        .withIndex("by_project", (q) => q.eq("projectId", projectId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  );
}

/**
 * What every task's facts read of its project, loaded once.
 * `coordinatorBusy`: the coordinator chat has a turn open, or its sandbox
 * starts or stops. `coordinatorTurnOpen`: only the turn (`projectRunning`).
 * `evaChat`: Eva's chat settings, null before her chat exists.
 */
export interface ProjectFactsContext {
  project: Doc<"projects">;
  now: number;
  coordinatorBusy: boolean;
  coordinatorTurnOpen: boolean;
  coordinatorIdleSince?: number;
  evaChat: ChatSettingsSource | null;
}

/** Loads the project half of the facts (`ProjectFactsContext`). */
export async function loadProjectFactsContext(
  db: DatabaseReader,
  project: Doc<"projects">,
  now: number,
): Promise<ProjectFactsContext> {
  const owner: OwnedSessionOwner = { kind: "project", projectId: project._id };
  const { session, turnOpen, busy } = await ownedSessionActivity(db, owner);
  const evaChat = session ? await findMainChat(db, session._id) : null;
  return {
    project,
    now,
    coordinatorBusy: busy,
    coordinatorTurnOpen: turnOpen,
    coordinatorIdleSince: busy ? undefined : session?.lastTurnFinishedAt,
    evaChat,
  };
}

function openAskHolder(
  ask: Pick<Doc<"projectTaskReports">, "createdAt"> | null,
  context: ProjectFactsContext,
): ProjectTaskFacts["openAsk"] {
  if (!ask) return undefined;
  const passed =
    context.coordinatorIdleSince !== undefined &&
    context.coordinatorIdleSince > ask.createdAt;
  return passed ? "person" : "coordinator";
}

function nextRunModel(
  context: ProjectFactsContext,
  own: ChatSettingsSource | undefined,
  usageLimited: boolean,
): string {
  const eva = usageLimited ? context.evaChat?.lastModel : undefined;
  return eva ?? own?.lastModel ?? projectTaskModel(context.project);
}

/**
 * One task's facts. A launched or cancelled task reads only whether a turn
 * is open: it shows as archived, never needs you and never starts, so its
 * runs and asks change nothing.
 */
export async function projectTaskFacts(
  db: DatabaseReader,
  context: ProjectFactsContext,
  task: Doc<"agentTasks">,
  knownAsk?: Doc<"projectTaskReports"> | null,
  knownSession?: Doc<"sessions"> | null,
  displayOnly = false,
): Promise<ProjectTaskFacts> {
  const stage = projectTaskStage(task);
  if (stage === "launched" || stage === "cancelled") {
    return settledTaskFacts(task, await taskTurnOpen(db, task, knownSession));
  }
  const { now } = context;
  const session = knownSession === undefined ? await findWorkSession(db, task) : knownSession;
  const run = taskRunState(db, task, task.status === "todo", session);
  const [{ latest, active, turnOpen }, ask, own] = await Promise.all([
    run,
    knownAsk === undefined ? findOpenAsk(db, task._id) : knownAsk,
    !session ? null : displayOnly
      ? run.then(({ latest }) => latest?.usageLimited ? findMainChat(db, session._id) : null)
      : findMainChat(db, session._id),
  ]);
  const scheduled = taskScheduledAt(task) !== undefined;
  const runPending = active;
  const usageLimited =
    latest?.usageLimited === true &&
    (latest.limitResetAt === undefined || latest.limitResetAt > now) &&
    own?.providerAccountId === context.evaChat?.providerAccountId;
  const halted =
    runPending ||
    scheduled ||
    latest === null ||
    latest.usageLimited ||
    ask !== null
      ? undefined
      : latest.state === "error"
        ? "failed"
        : latest.state === "cancelled" ||
            (await askFiledDuring(db, task._id, latest.startedAt))
          ? "cancelled"
          : undefined;
  return {
    ...taskOwnFacts(task),
    halted,
    usageLimited,
    runPending,
    turnOpen,
    scheduled,
    openAsk: openAskHolder(ask, context),
    opus: isOpusModel(
      nextRunModel(context, own ?? undefined, latest?.usageLimited === true),
    ),
  };
}

export async function projectDisplayFacts(db: DatabaseReader, project: Doc<"projects">) {
  const [tasks, activity, asks] = await Promise.all([
    readAllPages(cursor => pagedReader(db).query("agentTasks")
      .withIndex("by_project_archive_pr", q => q.eq("projectId", project._id).eq("archivedAt", undefined))
      .paginate({ cursor, numItems: READ_PAGE_SIZE })),
    ownedSessionActivity(db, { kind: "project", projectId: project._id }),
    readAllPages(cursor => pagedReader(db).query("projectTaskReports")
      .withIndex("by_project_state_kind", q => q.eq("projectId", project._id).eq("state", "open").eq("kind", "ask"))
      .paginate({ cursor, numItems: READ_PAGE_SIZE })),
  ]);
  const byTask = new Map<Id<"agentTasks">, Doc<"projectTaskReports">>();
  for (const ask of asks) {
    if (!byTask.has(ask.taskId)) byTask.set(ask.taskId, ask);
  }
  const context: ProjectFactsContext = {
    project,
    now: Date.now(),
    coordinatorBusy: activity.busy,
    coordinatorTurnOpen: activity.turnOpen,
    coordinatorIdleSince: activity.busy ? undefined : activity.session?.lastTurnFinishedAt,
    evaChat: activity.session && tasks.some(task => task.status === "todo")
      ? await findMainChat(db, activity.session._id) : null,
  };
  const facts = await Promise.all(tasks.map(async (task): Promise<ProjectTaskFacts> => {
    const ask = byTask.get(task._id) ?? null;
    if (task.status === "todo") return await projectTaskFacts(db, context, task, ask, undefined, true);
    const stage = projectTaskStage(task);
    return {
      ...taskOwnFacts(task),
      openAsk: openAskHolder(ask, context),
      runPending: stage === "in_review" && task.prState !== "closed" &&
        openAskHolder(ask, context) !== "person" && await hasActiveTaskRun(db, task),
      turnOpen: false,
      scheduled: false,
      usageLimited: false,
      opus: false,
    };
  }));
  return { facts, coordinatorTurnOpen: activity.turnOpen };
}

export function settledTaskFacts(task: Doc<"agentTasks">, turnOpen: boolean): ProjectTaskFacts {
  return {
    ...taskOwnFacts(task),
    usageLimited: false,
    runPending: false,
    turnOpen,
    scheduled: taskScheduledAt(task) !== undefined,
    opus: false,
  };
}

function taskOwnFacts(task: Doc<"agentTasks">) {
  return {
    id: String(task._id),
    taskNumber: task.taskNumber,
    status: task.status,
    prState: task.prState,
    approved: task.approvedAt !== undefined,
    withCoordinator:
      task.status === "todo" && task.handedToCoordinatorAt !== undefined,
    coordinatorRetries: task.coordinatorRetries,
  };
}

/**
 * Starts one child task's run: a task-mode turn in its own chat
 * (`startTaskRunTurn`), which waits behind a turn already running there.
 * False when it did not start: a failure here never stops the other tasks.
 */
export async function startProjectTask(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
  note?: string,
): Promise<boolean> {
  try {
    await startTaskRunTurn(ctx, task, { userId: task.createdBy, note });
    return true;
  } catch (error) {
    console.error(
      `[project-scheduler] task=${task._id} did not start: ${errorMessage(error)}`,
    );
    return false;
  }
}

/** Starts the project's ready tasks (see the module comment); returns their ids. */
export async function scheduleReadyProjectTasks(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<Id<"agentTasks">[]> {
  const project = await ctx.db.get(projectId);
  if (!project || isEntityArchived(project)) return [];
  const [tasks, context] = await Promise.all([
    listProjectTasks(ctx.db, projectId),
    loadProjectFactsContext(ctx.db, project, Date.now()),
  ]);
  const facts = await Promise.all(
    tasks.map((task) => projectTaskFacts(ctx.db, context, task)),
  );
  const byId = new Map(tasks.map((task) => [String(task._id), task]));
  const started: Id<"agentTasks">[] = [];
  for (const id of tasksToStart(facts, projectMaxOpusTasks(project))) {
    const task = byId.get(id);
    if (task && (await startProjectTask(ctx, task))) started.push(task._id);
  }
  await requestEventWakes(ctx, tasks, facts);
  return started;
}

async function requestEventWakes(
  ctx: MutationCtx,
  tasks: readonly Doc<"agentTasks">[],
  facts: readonly ProjectTaskFacts[],
): Promise<void> {
  const projectId = tasks[0]?.projectId;
  if (projectId === undefined) return;
  const factsById = new Map(facts.map((fact) => [fact.id, fact]));
  for (const task of tasks) {
    const fact = factsById.get(String(task._id));
    if (
      fact?.halted !== "failed" ||
      (task.coordinatorRetries ?? 0) >= MAX_COORDINATOR_RETRIES
    ) {
      continue;
    }
    const run = await lastTaskRunOutcome(ctx.db, task);
    if (!run) continue;
    await requestCoordinatorWake(ctx, {
      projectId,
      reason: "failed",
      taskId: task._id,
      key: `failed:${run.id}`,
      text: `Task ${taskLabel(task)} failed: ${(run.error ?? "no error text").slice(0, 300)}. You may retry it once with retry_task and a note on what to change.`,
    });
  }
  const batches = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("projectTaskBatches")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const batch of batches) {
    const batchFacts = batch.taskIds.flatMap((id) => {
      const fact = factsById.get(String(id));
      return fact ? [fact] : [];
    });
    if (!isBatchFinished(batchFacts)) continue;
    await requestCoordinatorWake(ctx, {
      projectId,
      reason: "batch_done",
      key: batchWakeKey(batch._id),
      text: `Every task of the batch you created at ${new Date(batch.createdAt).toISOString()} has ended. Update the summary and create the next tasks if the work goes on.`,
    });
  }
}

async function opusSlotFree(
  db: DatabaseReader,
  context: ProjectFactsContext,
): Promise<boolean> {
  const tasks = await listProjectTasks(db, context.project._id);
  const facts = await Promise.all(
    tasks.map((task) => projectTaskFacts(db, context, task)),
  );
  const running = facts.filter((fact) => fact.opus && fact.runPending).length;
  return running < projectMaxOpusTasks(context.project);
}

/** `#12 "Title"`: how wake-ups and the task table name a task. */
export function taskLabel(
  task: Pick<Doc<"agentTasks">, "taskNumber" | "title">,
): string {
  return `${task.taskNumber !== undefined ? `#${task.taskNumber} ` : ""}"${task.title}"`;
}

/**
 * A batch ended when some of it was approved (the coordinator's tasks are,
 * at creation) and every one of its tasks is launched, cancelled, or failed
 * after the coordinator's retry. A batch with no approved task never ends by
 * itself.
 */
export function isBatchFinished(tasks: readonly ProjectTaskFacts[]): boolean {
  if (tasks.length === 0 || !tasks.some((task) => task.approved)) return false;
  return tasks.every((task) => {
    const stage = projectTaskStage(task);
    if (stage === "launched" || stage === "cancelled") return true;
    return (
      task.halted === "failed" &&
      (task.coordinatorRetries ?? 0) >= MAX_COORDINATOR_RETRIES
    );
  });
}

/**
 * Hands people's asks to the coordinator (Eva): every `todo` task of
 * `taskIds` nobody approved yet is approved and marked
 * `handedToCoordinatorAt`, so the scheduler never starts it, and one
 * coordinator wake lists them. The coordinator starts each (`start_task`) or
 * adds it to an open task (`merge_task_into`). Every project task a person,
 * an agent outside the coordinator or feedback adds comes here at once:
 * nothing waits for an approval. Tasks already approved keep their state.
 * Refuses a task of another project. `key` makes the wake idempotent
 * (default: the handed task ids). Returns the tasks it handed over.
 */
export async function handTasksToCoordinator(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  taskIds: readonly Id<"agentTasks">[],
  key?: string,
): Promise<Doc<"agentTasks">[]> {
  const now = Date.now();
  const tasks = await Promise.all(taskIds.map((taskId) => ctx.db.get(taskId)));
  const handed: Doc<"agentTasks">[] = [];
  for (const task of tasks) {
    if (!task || task.projectId !== projectId || isEntityArchived(task)) {
      throw new Error("Task not found in this project");
    }
    if (task.status === "todo" && task.approvedAt === undefined) {
      await ctx.db.patch(task._id, {
        approvedAt: now,
        handedToCoordinatorAt: now,
        updatedAt: now,
      });
      handed.push(task);
    }
  }
  if (handed.length === 0) return handed;
  const authors = await Promise.all(
    handed.map((task) => ctx.db.get(task.createdBy)),
  );
  const lines = handed.map((task, index) => {
    const author = authors[index];
    const by = author?.firstName ?? author?.fullName;
    return `- ${taskLabel(task)} (${task._id})${by ? ` (added by ${by})` : ""}`;
  });
  await requestCoordinatorWake(ctx, {
    projectId,
    reason: "triage",
    key: key ?? `handed:${handed.map((task) => task._id).join(",")}`,
    text: `${handed.length === 1 ? "A new ask was" : `${handed.length} new asks were`} handed to you. Group related asks into one task: add each to an open task that covers its area (send_chat_message to that task, then merge_task_into), or start it as its own task (start_task). Then reply with where each one went.\n${lines.join("\n")}`,
  });
  return handed;
}

async function coordinatorTodoTask(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  taskId: Id<"agentTasks">,
): Promise<Doc<"agentTasks">> {
  const task = await ctx.db.get(taskId);
  if (!task || task.projectId !== projectId || isEntityArchived(task)) {
    throw new Error("That task is not part of this project.");
  }
  if (task.status !== "todo" || task.approvedAt === undefined) {
    throw new Error(
      "Only a task that has not started yet can be started or merged.",
    );
  }
  return task;
}

/**
 * The coordinator starts a task handed to it, or a scheduled task now
 * (`start_task`): it stops being held and loses its schedule, so the
 * scheduler starts it like any approved task.
 */
export async function startHandedTask(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  taskId: Id<"agentTasks">,
): Promise<void> {
  const task = await coordinatorTodoTask(ctx, projectId, taskId);
  if (taskScheduledAt(task) !== undefined) {
    await cancelTaskRunSchedule(ctx, task._id);
  }
  if (task.handedToCoordinatorAt !== undefined) {
    await ctx.db.patch(task._id, {
      handedToCoordinatorAt: undefined,
      updatedAt: Date.now(),
    });
  }
  await scheduleReadyProjectTasks(ctx, projectId);
}

/**
 * The coordinator adds a handed task to an open task of the same
 * project (`merge_task_into`): the item is cancelled and remembers the task
 * it went to ("Added to #N"). The coordinator gives the target task the item
 * itself (`send_chat_message`; a launched target reopens on it first).
 * Refuses a finished or cancelled target, the item itself, and a task of another project.
 */
export async function mergeHandedTask(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  taskId: Id<"agentTasks">,
  intoTaskId: Id<"agentTasks">,
): Promise<Doc<"agentTasks">> {
  const task = await coordinatorTodoTask(ctx, projectId, taskId);
  if (intoTaskId === taskId) {
    throw new Error("A task cannot be merged into itself.");
  }
  const into = await ctx.db.get(intoTaskId);
  if (!into || into.projectId !== projectId || isEntityArchived(into)) {
    throw new Error("The target task is not part of this project.");
  }
  if (
    into.status === "done" ||
    into.status === "cancelled" ||
    into.prState === "closed"
  ) {
    throw new Error(
      "The target task is finished. Pick an open task, or start this one with start_task.",
    );
  }
  await ctx.db.patch(task._id, {
    status: "cancelled",
    mergedIntoTaskId: into._id,
    handedToCoordinatorAt: undefined,
    updatedAt: Date.now(),
  });
  await syncOwnedSessionWithTaskStatus(ctx, task, task.status, "cancelled");
  await reconcileTaskCloseTimes(ctx, task._id);
  return into;
}

/**
 * The coordinator's one restart of a failed child task (decision 17): only
 * while `coordinatorRetries` is 0, and it sets it to 1. A second failure then
 * waits for a person ("needs you"); a person's restart never uses the count.
 * The retry is a new run in the same task session, on the same branch.
 */
export async function retryFailedTask(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
  note: string,
): Promise<void> {
  const task = await ctx.db.get(taskId);
  if (!task || task.projectId === undefined || isEntityArchived(task)) {
    throw new Error("Project task not found");
  }
  if ((task.coordinatorRetries ?? 0) >= MAX_COORDINATOR_RETRIES) {
    throw new Error(
      "The coordinator already retried this task once. A person decides now.",
    );
  }
  const project = await ctx.db.get(task.projectId);
  if (!project) throw new Error("Project not found");
  const context = await loadProjectFactsContext(ctx.db, project, Date.now());
  const facts = await projectTaskFacts(ctx.db, context, task);
  if (facts.halted !== "failed") {
    throw new Error("Only a task whose last run failed can be retried");
  }
  if (facts.opus && !(await opusSlotFree(ctx.db, context))) {
    throw new Error(
      `${maxOpusTasksLabel(projectMaxOpusTasks(project))} in this project. Retry when an Opus task ends, or pass another model.`,
    );
  }
  await ctx.db.patch(taskId, {
    coordinatorRetries: (task.coordinatorRetries ?? 0) + 1,
  });
  const trimmed = note.trim();
  if (
    !(await startProjectTask(
      ctx,
      task,
      trimmed
        ? `The project coordinator retried this task after its last run failed. Its note:\n${trimmed}`
        : undefined,
    ))
  ) {
    throw new Error("The task did not start. Try again in a moment.");
  }
}
