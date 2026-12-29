import { errorMessage } from "@vvedantb/server";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import {
  MAX_COORDINATOR_RETRIES,
  projectTaskStage,
  tasksToStart,
  type ProjectTaskFacts,
  type TaskStageFacts,
} from "@eva/shared/projectStatus";
import { reviewFromAsks } from "@eva/shared/taskMeta";
import { projectChatReview } from "../_sessions/review";
import { patchTaskState, reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import type { Doc, Id } from "../_generated/dataModel";
import type { ChatSettingsSource } from "../_sessionChats/helpers";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { isEntityArchived } from "../numId";
import { startTaskRunTurn } from "../_agentTasks/taskRunTurn";
import {
  lastTaskRunOutcome,
  taskRunState,
  taskTurnOpen,
} from "../_agentTasks/taskRunStatus";
import {
  cancelTaskRunSchedule,
  taskScheduledAt,
} from "../_agentTasks/runState";
import {
  ownedSessionActivity,
  syncOwnedSessionWithTaskStatus,
} from "../_sessions/ownedSession";
import { asWorkSessions, loadWorkSession, type WorkSession } from "../_sessions/record";
import { batchWakeKey, requestCoordinatorWake } from "./coordinatorWake";
import { findMainChat } from "../_sessionChats/helpers";
import { askFiledDuring, findOpenAsk } from "./reports";

/** A project's live sessions (not deleted), lowest number first. */
export async function listProjectTasks(
  db: DatabaseReader,
  projectId: Id<"projects">,
): Promise<WorkSession[]> {
  return workSessionsByNumber(
    await readAllPages((cursor) =>
      pagedReader(db)
        .query("sessions")
        .withIndex("by_project_deleted_pr", (q) =>
          q.eq("projectId", projectId).eq("deletedAt", undefined),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  );
}

/** The work sessions among `rows` (their record set), lowest number first. */
export function workSessionsByNumber(rows: readonly Doc<"sessions">[]): WorkSession[] {
  return asWorkSessions(rows).sort((a, b) => (a.numId ?? 0) - (b.numId ?? 0));
}

/** A session's stage facts as the shared project rules read them. */
export function sessionStageFacts(
  session: Pick<WorkSession, "workStatus" | "prState" | "review">,
): TaskStageFacts {
  return {
    status: session.workStatus,
    prState: session.prState,
    waitsOnPerson: session.review !== undefined,
  };
}

export interface ProjectFactsContext {
  project: Doc<"projects">;
  now: number;
  coordinatorBusy: boolean;
  coordinatorTurnOpen: boolean;
  coordinatorIdleSince?: number;
  evaChat: ChatSettingsSource | null;
}

export async function loadProjectFactsContext(
  db: DatabaseReader,
  project: Doc<"projects">,
  now: number,
): Promise<ProjectFactsContext> {
  const { session, turnOpen, busy } = await ownedSessionActivity(db, {
    kind: "project",
    projectId: project._id,
  });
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

export async function projectTaskFacts(
  db: DatabaseReader,
  context: ProjectFactsContext,
  session: WorkSession,
  knownAsk?: Doc<"projectTaskReports"> | null,
): Promise<ProjectTaskFacts> {
  const stage = projectTaskStage(sessionStageFacts(session));
  if (stage === "launched") {
    return settledTaskFacts(session, await taskTurnOpen(db, session));
  }
  const { now } = context;
  const run = taskRunState(db, session, session.workStatus === "todo");
  const [{ latest, active, turnOpen }, ask, own] = await Promise.all([
    run,
    knownAsk === undefined ? findOpenAsk(db, session._id) : knownAsk,
    run.then(({ latest }) => latest?.usageLimited ? findMainChat(db, session._id) : null),
  ]);
  const scheduled = taskScheduledAt(session) !== undefined;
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
            (await askFiledDuring(db, session._id, latest.startedAt))
          ? "cancelled"
          : undefined;
  return {
    ...taskOwnFacts(session),
    halted,
    usageLimited,
    runPending,
    turnOpen,
    scheduled,
    openAsk: openAskHolder(ask, context),
  };
}

type DisplayTask = WorkSession | (Pick<WorkSession, "_id" | "numId" | "prState" | "review"> & {
  workStatus: "in_progress";
});

/** Combine projected active tasks with older rows, which remain readable during backfill. */
export async function displayTasks(db: DatabaseReader, project: Doc<"projects">): Promise<DisplayTask[]> {
  if (project.doneTaskCount === undefined) return listProjectTasks(db, project._id);
  const [active, ...groups] = await Promise.all([
    readAllPages(cursor => pagedReader(db).query("projectTaskActivity")
      .withIndex("by_project", q => q.eq("projectId", project._id))
      .paginate({ cursor, numItems: READ_PAGE_SIZE })),
    ...(["draft", "todo", "in_progress"] as const).map(status =>
      readAllPages(cursor => pagedReader(db).query("sessions")
        .withIndex("by_project_activity", q => q.eq("projectId", project._id)
          .eq("workStatus", status).eq("deletedAt", undefined).eq("projectActivityId", undefined))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }))),
  ] as const);
  const tasks: DisplayTask[] = asWorkSessions(groups.flat());
  for (const { sessionId, numId, prState, review } of active) {
    tasks.push({ _id: sessionId, numId, prState, review, workStatus: "in_progress" });
  }
  return tasks.sort((a, b) => (a.numId ?? 0) - (b.numId ?? 0));
}

export async function projectDisplayFacts(db: DatabaseReader, project: Doc<"projects">) {
  const [sessions, chatReview, activity, asks] = await Promise.all([
    displayTasks(db, project),
    projectChatReview({ db }, project._id),
    ownedSessionActivity(db, { kind: "project", projectId: project._id }),
    readAllPages(cursor => pagedReader(db).query("projectTaskReports")
      .withIndex("by_project_state_kind", q => q.eq("projectId", project._id).eq("state", "open").eq("kind", "ask"))
      .paginate({ cursor, numItems: READ_PAGE_SIZE })),
  ]);
  const bySession = new Map<Id<"sessions">, Doc<"projectTaskReports">>();
  for (const ask of asks) {
    if (ask.sessionId !== undefined && !bySession.has(ask.sessionId)) bySession.set(ask.sessionId, ask);
  }
  const context: ProjectFactsContext = {
    project,
    now: Date.now(),
    coordinatorBusy: activity.busy,
    coordinatorTurnOpen: activity.turnOpen,
    coordinatorIdleSince: activity.busy ? undefined : activity.session?.lastTurnFinishedAt,
    evaChat: activity.session && sessions.some(session => session.workStatus === "todo")
      ? await findMainChat(db, activity.session._id) : null,
  };
  const facts = await Promise.all(sessions.map(async (session): Promise<ProjectTaskFacts> => {
    const ask = bySession.get(session._id) ?? null;
    if (session.workStatus === "todo") return await projectTaskFacts(db, context, session, ask);
    const openAsk = openAskHolder(ask, context);
    const mayWork = session.workStatus === "in_progress" && session.prState !== "closed" && openAsk !== "person";
    const run = mayWork ? await taskRunState(db, session, false) : undefined;
    return {
      ...taskOwnFacts(session),
      openAsk,
      runPending: run?.active === true,
      turnOpen: run?.turnOpen === true,
      scheduled: false,
      usageLimited: false,
    };
  }));
  const review =
    project.completedAt === undefined
      ? reviewFromAsks([
          ...(chatReview?.waitingOn ?? []),
          ...sessions.flatMap((session) =>
            session.workStatus === "done" ? [] : (session.review?.waitingOn ?? []),
          ),
        ])
      : undefined;
  return { facts, review, coordinatorTurnOpen: activity.turnOpen };
}

export function settledTaskFacts(session: WorkSession, turnOpen: boolean): ProjectTaskFacts {
  return {
    ...taskOwnFacts(session),
    usageLimited: false,
    runPending: false,
    turnOpen,
    scheduled: taskScheduledAt(session) !== undefined,
  };
}

function taskOwnFacts(session: DisplayTask) {
  return {
    id: String(session._id),
    numId: session.numId,
    ...sessionStageFacts(session),
    approved: "approvedAt" in session && session.approvedAt !== undefined,
    withCoordinator:
      session.workStatus === "todo" && session.handedToCoordinatorAt !== undefined,
    coordinatorRetries: "coordinatorRetries" in session ? session.coordinatorRetries : undefined,
  };
}

export async function startProjectTask(
  ctx: MutationCtx,
  session: WorkSession,
  note?: string,
): Promise<boolean> {
  try {
    await startTaskRunTurn(ctx, session, {
      userId: session.createdBy ?? session.userId,
      note,
    });
    return true;
  } catch (error) {
    console.error(
      `[project-scheduler] session=${session._id} did not start: ${errorMessage(error)}`,
    );
    return false;
  }
}

export async function scheduleReadyProjectTasks(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<Id<"sessions">[]> {
  const project = await ctx.db.get(projectId);
  if (!project || isEntityArchived(project)) return [];
  const [sessions, context] = await Promise.all([
    listProjectTasks(ctx.db, projectId),
    loadProjectFactsContext(ctx.db, project, Date.now()),
  ]);
  const facts = await Promise.all(
    sessions.map((session) => projectTaskFacts(ctx.db, context, session)),
  );
  const byId = new Map(sessions.map((session) => [String(session._id), session]));
  const started: Id<"sessions">[] = [];
  for (const id of tasksToStart(facts)) {
    const session = byId.get(id);
    if (session && (await startProjectTask(ctx, session))) started.push(session._id);
  }
  await requestEventWakes(ctx, projectId, sessions, facts);
  return started;
}

async function requestEventWakes(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  sessions: readonly WorkSession[],
  facts: readonly ProjectTaskFacts[],
): Promise<void> {
  if (sessions.length === 0) return;
  const factsById = new Map(facts.map((fact) => [fact.id, fact]));
  for (const session of sessions) {
    const fact = factsById.get(String(session._id));
    if (
      fact?.halted !== "failed" ||
      (session.coordinatorRetries ?? 0) >= MAX_COORDINATOR_RETRIES
    ) {
      continue;
    }
    const run = await lastTaskRunOutcome(ctx.db, session);
    if (!run) continue;
    await requestCoordinatorWake(ctx, {
      projectId,
      reason: "failed",
      sessionId: session._id,
      key: `failed:${run.id}`,
      text: `Task ${taskLabel(session)} failed: ${(run.error ?? "no error text").slice(0, 300)}. You may retry it once with retry_session and a note on what to change.`,
    });
  }
  const batches = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("projectTaskBatches")
      .withIndex("by_project", (q) => q.eq("projectId", projectId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const batch of batches) {
    const batchFacts = (batch.sessionIds ?? []).flatMap((id) => {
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

/** How the coordinator's texts name a project session: its number and title. */
export function taskLabel(
  session: Pick<Doc<"sessions">, "numId" | "title">,
): string {
  return `${session.numId !== undefined ? `#${session.numId} ` : ""}"${session.title}"`;
}

export function isBatchFinished(tasks: readonly ProjectTaskFacts[]): boolean {
  if (tasks.length === 0 || !tasks.some((task) => task.approved)) return false;
  return tasks.every((task) => {
    const stage = projectTaskStage(task);
    if (stage === "launched") return true;
    return (
      task.halted === "failed" &&
      (task.coordinatorRetries ?? 0) >= MAX_COORDINATOR_RETRIES
    );
  });
}

async function liveProjectSession(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  sessionId: Id<"sessions">,
): Promise<WorkSession | null> {
  const session = await loadWorkSession(ctx.db, sessionId);
  return session && session.projectId === projectId && session.deletedAt === undefined
    ? session
    : null;
}

export async function handTasksToCoordinator(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  sessionIds: readonly Id<"sessions">[],
  key?: string,
): Promise<WorkSession[]> {
  const now = Date.now();
  const sessions = await Promise.all(
    sessionIds.map((sessionId) => liveProjectSession(ctx, projectId, sessionId)),
  );
  const handed: WorkSession[] = [];
  for (const session of sessions) {
    if (!session) throw new Error("Task not found in this project");
    if (session.workStatus === "todo" && session.approvedAt === undefined) {
      await ctx.db.patch(session._id, {
        approvedAt: now,
        handedToCoordinatorAt: now,
        updatedAt: now,
      });
      handed.push(session);
    }
  }
  if (handed.length === 0) return handed;
  const authors = await Promise.all(
    handed.map((session) => ctx.db.get(session.createdBy ?? session.userId)),
  );
  const lines = handed.map((session, index) => {
    const author = authors[index];
    const by = author?.firstName ?? author?.fullName;
    return `- ${taskLabel(session)} (${session._id})${by ? ` (added by ${by})` : ""}`;
  });
  await requestCoordinatorWake(ctx, {
    projectId,
    reason: "triage",
    key: key ?? `handed:${handed.map((session) => session._id).join(",")}`,
    text: `${handed.length === 1 ? "A new ask was" : `${handed.length} new asks were`} handed to you. Group related asks into one task: add each to an open task that covers its area (send_chat_message to that task, then merge_session_into), or start it as its own task (start_session). Then reply with where each one went.\n${lines.join("\n")}`,
  });
  return handed;
}

async function coordinatorTodoTask(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  sessionId: Id<"sessions">,
): Promise<WorkSession> {
  const session = await liveProjectSession(ctx, projectId, sessionId);
  if (!session) throw new Error("That task is not part of this project.");
  if (session.workStatus !== "todo" || session.approvedAt === undefined) {
    throw new Error(
      "Only a task that has not started yet can be started or merged.",
    );
  }
  return session;
}

export async function startHandedTask(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await coordinatorTodoTask(ctx, projectId, sessionId);
  if (taskScheduledAt(session) !== undefined) {
    await cancelTaskRunSchedule(ctx, session._id);
  }
  if (session.handedToCoordinatorAt !== undefined) {
    await ctx.db.patch(session._id, {
      handedToCoordinatorAt: undefined,
      updatedAt: Date.now(),
    });
  }
  await scheduleReadyProjectTasks(ctx, projectId);
}

export async function mergeHandedTask(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  sessionId: Id<"sessions">,
  intoSessionId: Id<"sessions">,
): Promise<WorkSession> {
  const session = await coordinatorTodoTask(ctx, projectId, sessionId);
  if (intoSessionId === sessionId) {
    throw new Error("A task cannot be merged into itself.");
  }
  const into = await liveProjectSession(ctx, projectId, intoSessionId);
  if (!into) throw new Error("The target task is not part of this project.");
  if (
    into.workStatus === "done" ||
    into.prState === "closed"
  ) {
    throw new Error(
      "The target task is finished. Pick an open task, or start this one with start_session.",
    );
  }
  await patchTaskState(ctx, session._id, {
    workStatus: "done",
    mergedIntoSessionId: into._id,
    handedToCoordinatorAt: undefined,
    updatedAt: Date.now(),
  });
  await syncOwnedSessionWithTaskStatus(ctx, session, session.workStatus, "done");
  await reconcileTaskCloseTimes(ctx, session._id);
  return into;
}

export async function retryFailedTask(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  note: string,
): Promise<void> {
  const session = await loadWorkSession(ctx.db, sessionId);
  if (!session || session.projectId === undefined || session.deletedAt !== undefined) {
    throw new Error("Project task not found");
  }
  if ((session.coordinatorRetries ?? 0) >= MAX_COORDINATOR_RETRIES) {
    throw new Error(
      "The coordinator already retried this task once. A person decides now.",
    );
  }
  const project = await ctx.db.get(session.projectId);
  if (!project) throw new Error("Project not found");
  const context = await loadProjectFactsContext(ctx.db, project, Date.now());
  const facts = await projectTaskFacts(ctx.db, context, session);
  if (facts.halted !== "failed") {
    throw new Error("Only a task whose last run failed can be retried");
  }
  await ctx.db.patch(sessionId, {
    inboxProjectRepoId: project.repoId,
    coordinatorRetries: (session.coordinatorRetries ?? 0) + 1,
  });
  const trimmed = note.trim();
  if (
    !(await startProjectTask(
      ctx,
      session,
      trimmed
        ? `The project coordinator retried this task after its last run failed. Its note:\n${trimmed}`
        : undefined,
    ))
  ) {
    throw new Error("The task did not start. Try again in a moment.");
  }
}
