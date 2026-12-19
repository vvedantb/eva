import { reopenProject } from "../_projects/completion";
import { retagTaskLogs } from "../_logs/resolveProjectId";
import { ConvexError, v, type ObjectType } from "convex/values";
import { reconcileTaskCloseTimes } from "./closeTimes";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import {
  taskStatusValidator,
  aiModelValidator,
  priorityValidator,
} from "../validators";
import { ensureSubscribed, notifySubscribers } from "../taskSubscribers";
import {
  assertProjectNotArchived,
  authMutation,
  getProjectWithAccess,
  getRepoWithAccess,
  getTaskWithAccess,
  archiveAgentTask,
  normalizeIdOrThrow,
  onProjectTasksChanged,
} from "../functions";
import { allocateNumId } from "../numId";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import {
  normalizeTaskTags,
  buildTaskNotificationMessage,
  runTraitFields,
} from "./helpers";
import { startProjectBranch } from "../_projects/projectBranch";
import { FALLBACK_GIT_BASE_BRANCH, MAX_CHAT_ATTACHMENTS } from "@eva/shared";
import { logTaskEvent } from "./taskEvents";
import { moveTaskRunSummary, taskHasRun } from "./runSummary";
import { newWorkChatSeed } from "./taskChatSeed";
import { cancelTaskRunSchedule } from "./runState";
import {
  isLiveSandboxStatus,
  retireOwnedSession,
  reviveOwnedSession,
  syncOwnedSessionWithTaskStatus,
} from "../_sessions/ownedSession";
import { isTerminalTaskStatus } from "../_sessions/finishedTaskSession";
import { moveSessionIntoProject } from "../_sessions/addToProject";
import { taskLeavesProject } from "../_sessions/leaveProject";
import { insertWorkSession } from "../_sessions/work";
import { loadWorkSessionForWrite, type WorkSession } from "../_sessions/record";
import {
  applyPrLifecycleTransition,
  findPrimaryPullRequest,
} from "../_pullRequests/store";
import { selectPrLifecycleTransition } from "../_github/prLifecycleActions";
import {
  buildTaskUpdates,
  logTaskUpdateActivity,
  updateTaskArgs,
} from "./updateTask";
import { closeTaskReports } from "../_projects/reports";
import { handTasksToCoordinator } from "../_projects/scheduler";
import { initialTitle, scheduleGeneratedTitle } from "../_shared/ownerTitle";
import {
  editableWork,
  scheduleTaskExecution,
  startTaskExecution,
  type TaskSubmission,
} from "./execution";

type AuthMutationCtx = MutationCtx & { userId: Id<"users"> };

const STATUS_CHANGE_NOTIFY: ReadonlySet<string> = new Set([
  "code_review",
  "business_review",
  "done",
  "cancelled",
]);

/**
 * Moves a session that has not run to another repo: a new number there, and
 * its chats and run summary follow. A session that ran keeps its repo: its
 * branch, sandbox and turns live there.
 */
async function moveWorkToRepo(
  ctx: MutationCtx,
  session: WorkSession,
  repoId: Id<"githubRepos">,
): Promise<void> {
  if (isLiveSandboxStatus(session.status) || (await taskHasRun(ctx.db, session._id))) {
    throw new ConvexError("A session that has run stays in its repo.");
  }
  await ctx.db.patch(session._id, {
    repoId,
    numId: await allocateNumId(ctx.db, repoId, "sessions"),
  });
  const chats = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("sessionChats")
      .withIndex("by_session", (q) => q.eq("sessionId", session._id))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  for (const chat of chats) await ctx.db.patch(chat._id, { repoId });
  await moveTaskRunSummary(ctx, session._id, repoId);
}

/**
 * Adds a piece of work to a project. A Draft only takes the project and goes
 * to its coordinator; any other session joins as `moveSessionIntoProject` adds
 * one. True when the work waits for the coordinator.
 */
async function joinProject(
  ctx: AuthMutationCtx,
  session: WorkSession,
  project: Doc<"projects">,
): Promise<boolean> {
  if (session.workStatus !== "draft") {
    await moveSessionIntoProject(ctx, {
      session,
      project,
      creator: session.createdBy ?? session.userId,
    });
    return false;
  }
  await ctx.db.patch(session._id, { projectId: project._id, updatedAt: Date.now() });
  await retagTaskLogs(ctx.db, session, project._id);
  return true;
}

export const update = authMutation({
  args: updateTaskArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await editableWork(ctx, args.id);
    if (args.repoId !== undefined && args.repoId !== session.repoId) {
      await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
      await moveWorkToRepo(ctx, session, args.repoId);
    }
    const targetProject =
      args.projectId && args.projectId !== session.projectId
        ? await getProjectWithAccess(ctx.db, args.projectId, ctx.userId)
        : null;
    if (targetProject) assertProjectNotArchived(targetProject);
    await ctx.db.patch(args.id, buildTaskUpdates(args));
    if (args.projectId === null && session.projectId !== undefined) {
      await ctx.db.patch(args.id, { projectId: undefined });
      await retagTaskLogs(ctx.db, session, undefined);
      await taskLeavesProject(ctx, args.id);
      await onProjectTasksChanged(ctx, session.projectId);
    }
    if (targetProject) {
      const current = await loadWorkSessionForWrite(ctx, args.id);
      if (current && (await joinProject(ctx, current, targetProject))) {
        await handTasksToCoordinator(ctx, targetProject._id, [args.id]);
      }
    }
    await logTaskUpdateActivity(ctx, session, args);
    return null;
  },
});

export const updateStatus = authMutation({
  args: {
    id: v.id("sessions"),
    status: taskStatusValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await editableWork(ctx, args.id);
    if (args.status !== "todo") await cancelTaskRunSchedule(ctx, args.id);
    const previousStatus = session.workStatus;
    await ctx.db.patch(args.id, {
      workStatus: args.status,
      updatedAt: Date.now(),
    });
    if (session.projectId !== undefined && args.status === "todo") {
      await handTasksToCoordinator(ctx, session.projectId, [args.id]);
    }

    if (previousStatus !== args.status) {
      await logTaskEvent(
        ctx,
        args.id,
        { kind: "person", userId: ctx.userId },
        { field: "status", oldValue: previousStatus, newValue: args.status },
      );
    }
    await syncOwnedSessionWithTaskStatus(ctx, session, previousStatus, args.status);
    await reconcileTaskCloseTimes(ctx, args.id);

    const enteringCodeReview =
      args.status === "code_review" && previousStatus !== "code_review";
    const enteringCancelled =
      args.status === "cancelled" && previousStatus !== "cancelled";
    if (enteringCancelled) await closeTaskReports(ctx, args.id);
    const leavingCancelled =
      previousStatus === "cancelled" &&
      args.status !== "cancelled" &&
      args.status !== "done";
    const leavingCodeReview =
      previousStatus === "code_review" &&
      args.status !== "code_review" &&
      args.status !== "done" &&
      args.status !== "cancelled";
    if (enteringCodeReview || leavingCodeReview || enteringCancelled || leavingCancelled) {
      const owner = { kind: "session" as const, sessionId: args.id };
      const primaryPr = await findPrimaryPullRequest(ctx.db, owner);
      const prUrl = primaryPr?.prUrl;
      const repo = await ctx.db.get(session.repoId);
      const transition = selectPrLifecycleTransition({
        enteringCancelled,
        leavingCancelled,
        enteringCodeReview,
        leavingCodeReview,
        asReadyOnReopen: args.status === "code_review",
      });
      if (transition) {
        await applyPrLifecycleTransition(ctx, owner, transition);
      }
      const current = await ctx.db.get(args.id);
      const sandboxId = current?.sandboxId;
      if (enteringCodeReview && prUrl && repo && sandboxId) {
        await ctx.scheduler.runAfter(0, internal.github.generatePrDescription, {
          installationId: repo.installationId,
          repoOwner: repo.owner,
          repoName: repo.name,
          prUrl,
          sandboxId,
          repoId: session.repoId,
          owner: { kind: "session", sessionId: args.id },
          restoreStoppedSandbox: current?.status !== "active",
        });
      }
    }

    if (previousStatus !== args.status && STATUS_CHANGE_NOTIFY.has(args.status)) {
      const isDone = args.status === "done";
      await notifySubscribers(ctx, {
        sessionId: args.id,
        type: isDone ? "task_complete" : "status_changed",
        title: isDone
          ? `Completed: "${session.title}"`
          : `"${session.title}" moved to ${args.status.replace(/_/g, " ")}`,
        message: isDone
          ? buildTaskNotificationMessage(session)
          : `Status changed to ${args.status.replace(/_/g, " ")}.`,
        repoId: session.repoId,
        projectId: session.projectId,
        actorId: ctx.userId,
      });
    }
    if (session.projectId) {
      await onProjectTasksChanged(ctx, session.projectId);
    }
    return null;
  },
});

/**
 * Attaches files the user uploaded to a work session, after the ones it has.
 * It keeps at most `MAX_CHAT_ATTACHMENTS` files, the same cap as create. The
 * next run sends the files added since the last run (`taskRunTurn.ts`).
 */
export const addAttachments = authMutation({
  args: {
    sessionId: v.id("sessions"),
    storageIds: v.array(v.id("_storage")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await editableWork(ctx, args.sessionId);
    const current = session.attachmentStorageIds ?? [];
    const added = args.storageIds.filter((id) => !current.includes(id));
    if (added.length === 0) return null;
    if (current.length + added.length > MAX_CHAT_ATTACHMENTS)
      throw new ConvexError(
        `A task can have up to ${MAX_CHAT_ATTACHMENTS} files.`,
      );
    await ctx.db.patch(args.sessionId, {
      attachmentStorageIds: [...current, ...added],
      updatedAt: Date.now(),
    });
    return null;
  },
});

/**
 * Detaches one user-attached file from a work session and deletes its blob.
 * Destructive and irreversible: the blob is gone, so the UI confirms first. A
 * no-op when the file is already detached, which keeps double-clicks harmless.
 */
export const removeAttachment = authMutation({
  args: { sessionId: v.id("sessions"), storageId: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await editableWork(ctx, args.sessionId);
    const remaining = (session.attachmentStorageIds ?? []).filter(
      (storageId) => storageId !== args.storageId,
    );
    if (remaining.length === (session.attachmentStorageIds ?? []).length)
      return null;
    await ctx.db.patch(args.sessionId, {
      attachmentStorageIds: remaining,
      updatedAt: Date.now(),
    });
    await ctx.storage.delete(args.storageId);
    return null;
  },
});

/** Deletes a piece of work (soft): its sandbox stops and it leaves every list; `restoreWork` brings it back. */
export const archive = authMutation({
  args: { id: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await getTaskWithAccess(ctx.db, args.id, ctx.userId);
    if (session.workStatus === "draft") throw new ConvexError("Delete the draft instead");
    await archiveAgentTask(ctx, args.id);
    await retireOwnedSession(ctx, { kind: "work", sessionId: args.id });
    if (session.projectId) await onProjectTasksChanged(ctx, session.projectId);
    return null;
  },
});

/** Restores a deleted piece of work. */
export const unarchive = authMutation({
  args: { id: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await getTaskWithAccess(ctx.db, args.id, ctx.userId);
    if (session.deletedAt === undefined) return null;
    await ctx.db.patch(args.id, {
      deletedAt: undefined,
      updatedAt: Date.now(),
    });
    await reconcileTaskCloseTimes(ctx, args.id);
    if (!isTerminalTaskStatus(session.workStatus)) {
      await reviveOwnedSession(ctx, { kind: "work", sessionId: args.id });
    }
    if (session.projectId) await onProjectTasksChanged(ctx, session.projectId);
    return null;
  },
});

export const newTaskFields = {
  repoId: v.id("githubRepos"),
  baseBranch: v.optional(v.string()),
  model: v.optional(aiModelValidator),
  providerAccountId: v.optional(
    v.union(v.id("userProviderAccounts"), v.null()),
  ),
  ...runTraitFields,
  projectId: v.optional(v.id("projects")),
  tags: v.optional(v.array(v.string())),
  priority: v.optional(priorityValidator),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
};

export type NewTodoTask = ObjectType<typeof newTaskFields> & {
  title?: string;
  description?: string;
  phaseLabel?: string;
  linkedRepoIds?: Id<"githubRepos">[];
};

async function loadLinkedRepos(
  ctx: MutationCtx,
  repoIds: readonly Id<"githubRepos">[] | undefined,
): Promise<Doc<"githubRepos">[]> {
  const repos = await Promise.all((repoIds ?? []).map((id) => ctx.db.get(id)));
  return repos.filter((repo) => repo !== null);
}

/**
 * Files a new piece of work as a session in Todo: status closed and no
 * sandbox until it runs. A project session goes to the coordinator, or, with
 * `start`, is approved to start now.
 */
export async function createTodoTask(
  ctx: AuthMutationCtx,
  args: NewTodoTask,
  options: {
    start: boolean;
  },
): Promise<Id<"sessions">> {
  const repo = await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
  const { title, generate } = initialTitle(args.title, args.description);
  const now = Date.now();
  if (args.projectId) {
    await getProjectWithAccess(ctx.db, args.projectId, ctx.userId);
  }
  const tags = normalizeTaskTags(args.tags);
  const session = await insertWorkSession(ctx, {
    repo,
    createdBy: ctx.userId,
    title,
    workStatus: "todo",
    description: args.description,
    projectId: args.projectId,
    baseBranch: args.baseBranch,
    tags,
    priority: args.priority,
    attachmentStorageIds: args.attachmentStorageIds,
    phaseLabel:
      args.projectId !== undefined ? args.phaseLabel?.trim() || undefined : undefined,
    approvedAt: args.projectId !== undefined && options.start ? now : undefined,
    linkedRepos: await loadLinkedRepos(ctx, args.linkedRepoIds),
    chat: await newWorkChatSeed(ctx, repo, args),
  });
  const sessionId = session._id;
  if (args.projectId !== undefined) await reopenProject(ctx, args.projectId);
  await ensureSubscribed(ctx, sessionId, ctx.userId);
  if (generate) {
    await scheduleGeneratedTitle(
      ctx,
      { kind: "work", sessionId },
      args.description ?? "",
      title,
    );
  }
  if (args.projectId !== undefined) {
    if (options.start) {
      await ctx.scheduler.runAfter(
        0,
        internal.buildWorkflow.scheduleReadyTasks,
        { projectId: args.projectId },
      );
    } else {
      await handTasksToCoordinator(ctx, args.projectId, [sessionId]);
    }
  }
  await ctx.scheduler.runAfter(0, internal.textGen.generateTaskTags, {
    sessionId,
    title,
    description: args.description,
    existingTags: tags ?? [],
  });
  return sessionId;
}

export async function createFormTask(
  ctx: AuthMutationCtx,
  fields: NewTodoTask,
  submission: TaskSubmission,
): Promise<Id<"sessions">> {
  const sessionId = await createTodoTask(ctx, fields, {
    start: submission.kind === "run",
  });
  if (submission.kind === "schedule") {
    await scheduleTaskExecution(ctx, sessionId, submission.at);
  } else if (submission.kind === "run" && fields.projectId === undefined) {
    await startTaskExecution(ctx, sessionId);
  }
  return sessionId;
}

export const createAgentTask = internalMutation({
  args: {
    userId: v.string(),
    run: v.boolean(),
    repoId: v.string(),
    projectId: v.optional(v.string()),
    fromProjectTask: v.optional(v.boolean()),
    title: v.optional(v.string()),
    description: v.string(),
    baseBranch: v.optional(v.string()),
    phaseLabel: v.optional(v.string()),
    attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
  },
  returns: v.object({
    sessionId: v.id("sessions"),
    joinedProject: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const userId = normalizeIdOrThrow(ctx.db, "users", args.userId, "User");
    const repoId = normalizeIdOrThrow(ctx.db, "githubRepos", args.repoId, "Repo");
    const requestedProjectId =
      args.projectId === undefined
        ? undefined
        : normalizeIdOrThrow(ctx.db, "projects", args.projectId, "Project");
    const project =
      requestedProjectId === undefined ? null : await ctx.db.get(requestedProjectId);
    const projectId =
      requestedProjectId !== undefined &&
      (args.fromProjectTask !== true || project?.repoId === repoId)
        ? requestedProjectId
        : undefined;
    const sessionId = await createTodoTask(
      { ...ctx, userId },
      {
        repoId,
        projectId,
        title: args.title,
        description: args.description,
        baseBranch: args.baseBranch,
        phaseLabel: args.phaseLabel,
        attachmentStorageIds: args.attachmentStorageIds,
      },
      { start: args.run && !(args.fromProjectTask === true && projectId !== undefined) },
    );
    return { sessionId, joinedProject: projectId !== undefined };
  },
});

/** Files several sessions in Todo at once (the Board's bulk add). */
export const createQuickTasksBatch = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    tasks: v.array(
      v.object({
        title: v.string(),
        description: v.optional(v.string()),
      }),
    ),
  },
  returns: v.array(v.id("sessions")),
  handler: async (ctx, args) => {
    const repo = await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    const sessionIds: Id<"sessions">[] = [];
    for (const task of args.tasks) {
      const session = await insertWorkSession(ctx, {
        repo,
        createdBy: ctx.userId,
        title: task.title,
        workStatus: "todo",
        description: task.description,
      });
      await ensureSubscribed(ctx, session._id, ctx.userId);
      sessionIds.push(session._id);
    }
    return sessionIds;
  },
});

/** Adds pieces of work to a project, handing the ones that wait to its coordinator. */
export const assignToProject = authMutation({
  args: {
    sessionIds: v.array(v.id("sessions")),
    projectId: v.id("projects"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await getProjectWithAccess(
      ctx.db,
      args.projectId,
      ctx.userId,
    );
    assertProjectNotArchived(project);
    if (args.sessionIds.length === 0) {
      throw new Error("At least one task is required");
    }
    const handed: Id<"sessions">[] = [];
    for (const sessionId of args.sessionIds) {
      const session = await editableWork(ctx, sessionId);
      if (session.projectId === args.projectId) continue;
      if (await joinProject(ctx, session, project)) handed.push(sessionId);
    }
    if (handed.length > 0) await reopenProject(ctx, args.projectId);
    await handTasksToCoordinator(ctx, args.projectId, handed);
    return null;
  },
});

export const createTasksBatch = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    tasks: v.array(
      v.object({
        title: v.optional(v.string()),
        description: v.optional(v.string()),
        attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
      }),
    ),
    projectTitle: v.optional(v.string()),
    baseBranch: v.optional(v.string()),
    model: v.optional(aiModelValidator),
  },
  returns: v.object({
    sessionIds: v.array(v.id("sessions")),
    projectId: v.optional(v.id("projects")),
  }),
  handler: async (ctx, args) => {
    if (args.tasks.length === 0) {
      throw new Error("At least one task is required");
    }
    const repo = await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    const now = Date.now();
    const baseBranch = args.baseBranch ?? repo.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH;

    const projectId = args.projectTitle
      ? await ctx.db.insert("projects", {
          repoId: args.repoId,
          userId: ctx.userId,
          title: args.projectTitle,
          rawInput: args.projectTitle,
          baseBranch,
          projectStartDate: now,
          numId: await allocateNumId(ctx.db, args.repoId, "projects"),
        })
      : undefined;
    if (projectId !== undefined) await startProjectBranch(ctx, projectId);
    const chat =
      args.model === undefined
        ? undefined
        : await newWorkChatSeed(ctx, repo, { model: args.model, projectId });
    const sessionIds: Id<"sessions">[] = [];
    for (const task of args.tasks) {
      const { title, generate } = initialTitle(task.title, task.description);
      const session = await insertWorkSession(ctx, {
        repo,
        createdBy: ctx.userId,
        title,
        workStatus: "todo",
        description: task.description,
        baseBranch,
        projectId,
        attachmentStorageIds: task.attachmentStorageIds,
        chat,
      });
      await ensureSubscribed(ctx, session._id, ctx.userId);
      if (generate) {
        await scheduleGeneratedTitle(
          ctx,
          { kind: "work", sessionId: session._id },
          task.description ?? "",
          title,
        );
      }
      sessionIds.push(session._id);
    }

    if (projectId !== undefined) {
      await handTasksToCoordinator(ctx, projectId, sessionIds);
      await onProjectTasksChanged(ctx, projectId);
    }

    return { sessionIds, projectId };
  },
});
