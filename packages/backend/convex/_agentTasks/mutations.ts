import { reopenProject } from "../_projects/completion";
import { ConvexError, v, type ObjectType } from "convex/values";
import { reconcileTaskCloseTimes } from "./closeTimes";
import type { Id } from "../_generated/dataModel";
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
  assertTaskNotArchived,
  authMutation,
  getProjectWithAccess,
  getRepoWithAccess,
  hasRepoAccess,
  hasTaskAccess,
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
import { resolveNewTaskBaseBranch } from "../_agentTasks/resolveBaseBranch";
import { startProjectBranch } from "../_projects/projectBranch";
import { FALLBACK_GIT_BASE_BRANCH, MAX_CHAT_ATTACHMENTS } from "@eva/shared";
import { logTaskEvent } from "./taskEvents";
import { createTaskRunSummary, moveTaskRunSummary } from "./runSummary";
import { deleteTaskRuns } from "./taskRuns";
import { seedNewTaskChat } from "./taskChatSeed";
import { cancelTaskRunSchedule } from "./runState";
import {
  detachOwnedSession,
  ensureNewTaskSession,
  mirrorOwnerIntoSession,
  retireOwnedSession,
  reviveOwnedSession,
  syncOwnedSessionWithTaskStatus,
  taskMoveDetachesSession,
} from "../_sessions/ownedSession";
import { isTerminalTaskStatus } from "../_sessions/finishedTaskSession";
import { isSessionRecord } from "../_sessions/sessionTask";
import {
  deleteRecordSession,
  restoreRecordSession,
} from "../_sessions/recordSession";
import { moveSessionIntoProject } from "../_sessions/addToProject";
import { taskLeavesProject } from "../_sessions/leaveProject";
import { findOwnedSession } from "../_sessions/owner";
import {
  applyPrLifecycleTransition,
  findPrimaryPullRequest,
  taskPrOwner,
} from "../_pullRequests/store";
import {
  selectPrLifecycleTransition,
} from "../_github/prLifecycleActions";
import {
  buildTaskUpdates,
  logTaskUpdateActivity,
  maxTaskNumberOf,
  updateTaskArgs,
} from "./updateTask";
import { closeTaskReports } from "../_projects/reports";
import { handTasksToCoordinator } from "../_projects/scheduler";
import { initialTitle, scheduleGeneratedTitle } from "../_shared/ownerTitle";
import {
  scheduleTaskExecution,
  startTaskExecution,
  taskSubmission,
} from "./execution";

const STATUS_CHANGE_NOTIFY: ReadonlySet<string> = new Set([
  "code_review",
  "business_review",
  "done",
  "cancelled",
]);

/** Updates editable fields on an agent task and notifies on assignment changes. */
export const update = authMutation({
  args: updateTaskArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.id);
    if (!task || !(await hasTaskAccess(ctx.db, task, ctx.userId)))
      throw new Error("Task not found");
    await assertTaskNotArchived(ctx.db, task);
    const targetRepoId =
      args.repoId !== undefined && args.repoId !== task.repoId
        ? args.repoId
        : undefined;
    if (targetRepoId) {
      await getRepoWithAccess(ctx.db, targetRepoId, ctx.userId);
    }
    const targetProject =
      args.projectId && args.projectId !== task.projectId
        ? await getProjectWithAccess(ctx.db, args.projectId, ctx.userId)
        : null;
    if (targetProject) assertProjectNotArchived(targetProject);
    const session = await findOwnedSession(ctx.db, {
      kind: "task",
      taskId: task._id,
    });
    const sessionJoinsProject =
      targetProject !== null && session?.owner.kind === "standalone";
    if (sessionJoinsProject && session) {
      await moveSessionIntoProject(ctx, {
        session,
        project: targetProject,
        creator: session.createdBy ?? session.userId,
      });
    }
    const fieldArgs = sessionJoinsProject
      ? { ...args, projectId: undefined }
      : args;
    const current = (await ctx.db.get(args.id)) ?? task;
    const updates = await buildTaskUpdates(ctx, current, fieldArgs);
    if (targetRepoId) {
      updates.numId = await allocateNumId(ctx.db, targetRepoId, "agentTasks");
    }
    const detaches = taskMoveDetachesSession(task, args);
    if (detaches) {
      await detachOwnedSession(ctx, task._id);
      await deleteTaskRuns(ctx, task._id);
    }
    await ctx.db.patch(args.id, updates);
    const updated = { ...current, ...updates };
    await mirrorOwnerIntoSession(ctx, { kind: "task", task: updated });
    if (targetRepoId) {
      await moveTaskRunSummary(ctx, args.id, targetRepoId);
    }
    if (targetProject && !sessionJoinsProject) {
      await handTasksToCoordinator(ctx, targetProject._id, [task._id]);
    }
    if (updated.projectId === undefined) {
      if (task.projectId !== undefined) await taskLeavesProject(ctx, task._id);
      else if (detaches) await ensureNewTaskSession(ctx, task._id);
    }
    await logTaskUpdateActivity(ctx, task, args);
    return null;
  },
});

/** Transitions a task to a new status and notifies on completion. */
export const updateStatus = authMutation({
  args: {
    id: v.id("agentTasks"),
    status: taskStatusValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.id);
    if (!task || !(await hasTaskAccess(ctx.db, task, ctx.userId)))
      throw new Error("Task not found");
    await assertTaskNotArchived(ctx.db, task);
    if (args.status !== "todo") await cancelTaskRunSchedule(ctx, args.id);
    const previousStatus = task.status;
    await ctx.db.patch(args.id, {
      status: args.status,
      updatedAt: Date.now(),
    });
    if (task.projectId !== undefined && args.status === "todo") {
      await handTasksToCoordinator(ctx, task.projectId, [task._id]);
    }

    if (previousStatus !== args.status) {
      await logTaskEvent(
        ctx,
        args.id,
        { kind: "person", userId: ctx.userId },
        { field: "status", oldValue: previousStatus, newValue: args.status },
      );
    }
    await syncOwnedSessionWithTaskStatus(
      ctx,
      task,
      previousStatus,
      args.status,
    );
    await reconcileTaskCloseTimes(ctx, args.id);

    const enteringCodeReview =
      args.status === "code_review" && previousStatus !== "code_review";
    const enteringCancelled =
      args.status === "cancelled" && previousStatus !== "cancelled";
    if (enteringCancelled) await closeTaskReports(ctx, task._id);
    const leavingCancelled =
      previousStatus === "cancelled" &&
      args.status !== "cancelled" &&
      args.status !== "done";
    const leavingCodeReview =
      previousStatus === "code_review" &&
      args.status !== "code_review" &&
      args.status !== "done" &&
      args.status !== "cancelled";
    if (
      task.repoId &&
      (enteringCodeReview ||
        leavingCodeReview ||
        enteringCancelled ||
        leavingCancelled)
    ) {
      const owner = await taskPrOwner(ctx.db, args.id);
      const primaryPr = await findPrimaryPullRequest(ctx.db, owner);
      const prUrl = primaryPr?.prUrl;
      const repo = await ctx.db.get(task.repoId);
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

      const session = await findOwnedSession(ctx.db, {
        kind: "task",
        taskId: task._id,
      });
      const sandboxId = session?.sandboxId;
      const sandboxActive = session?.status === "active";
      if (enteringCodeReview && prUrl && repo && sandboxId) {
        await ctx.scheduler.runAfter(0, internal.github.generatePrDescription, {
          installationId: repo.installationId,
          repoOwner: repo.owner,
          repoName: repo.name,
          prUrl,
          sandboxId,
          repoId: task.repoId,
          owner: { kind: "task", taskId: task._id },
          restoreStoppedSandbox: !sandboxActive,
        });
      }
    }

    if (
      previousStatus !== args.status &&
      STATUS_CHANGE_NOTIFY.has(args.status)
    ) {
      const isDone = args.status === "done";
      await notifySubscribers(ctx, {
        taskId: args.id,
        type: isDone ? "task_complete" : "status_changed",
        title: isDone
          ? `Completed: "${task.title}"`
          : `"${task.title}" moved to ${args.status.replace(/_/g, " ")}`,
        message: isDone
          ? buildTaskNotificationMessage(task)
          : `Status changed to ${args.status.replace(/_/g, " ")}.`,
        repoId: task.repoId,
        projectId: task.projectId,
        actorId: ctx.userId,
      });
    }
    if (task.projectId) {
      await onProjectTasksChanged(ctx, task.projectId);
    }
    return null;
  },
});

/**
 * Attaches files the user uploaded to an existing task, after the ones it has.
 * The task keeps at most `MAX_CHAT_ATTACHMENTS` files, the same cap as create.
 * The next run sends the files added since the last run (`taskRunTurn.ts`).
 */
export const addAttachments = authMutation({
  args: {
    taskId: v.id("agentTasks"),
    storageIds: v.array(v.id("_storage")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.taskId);
    if (!task || !(await hasTaskAccess(ctx.db, task, ctx.userId)))
      throw new Error("Task not found");
    await assertTaskNotArchived(ctx.db, task);
    const current = task.attachmentStorageIds ?? [];
    const added = args.storageIds.filter((id) => !current.includes(id));
    if (added.length === 0) return null;
    if (current.length + added.length > MAX_CHAT_ATTACHMENTS)
      throw new ConvexError(
        `A task can have up to ${MAX_CHAT_ATTACHMENTS} files.`,
      );
    await ctx.db.patch(args.taskId, {
      attachmentStorageIds: [...current, ...added],
      updatedAt: Date.now(),
    });
    return null;
  },
});

/**
 * Detaches one user-attached file from a task and deletes its blob. Destructive
 * and irreversible: the blob is gone, so the UI confirms first. A no-op when the
 * file is already detached, which keeps double-clicks harmless.
 */
export const removeAttachment = authMutation({
  args: { taskId: v.id("agentTasks"), storageId: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.taskId);
    if (!task || !(await hasTaskAccess(ctx.db, task, ctx.userId)))
      throw new Error("Task not found");
    await assertTaskNotArchived(ctx.db, task);
    const remaining = (task.attachmentStorageIds ?? []).filter(
      (storageId) => storageId !== args.storageId,
    );
    if (remaining.length === (task.attachmentStorageIds ?? []).length)
      return null;
    await ctx.db.patch(args.taskId, {
      attachmentStorageIds: remaining,
      updatedAt: Date.now(),
    });
    await ctx.storage.delete(args.storageId);
    return null;
  },
});

/**
 * Archives a task: hidden from lists, its page still opens read-only. Cancels
 * its scheduled run and retires its session (sandbox stopped).
 */
export const archive = authMutation({
  args: { id: v.id("agentTasks") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.id);
    if (!task || !(await hasTaskAccess(ctx.db, task, ctx.userId)))
      throw new Error("Task not found");
    if (task.status === "draft") throw new ConvexError("Delete the draft instead");
    await archiveAgentTask(ctx, args.id);
    if (isSessionRecord(task)) await deleteRecordSession(ctx, task);
    else await retireOwnedSession(ctx, { kind: "task", taskId: args.id });
    if (task.projectId) await onProjectTasksChanged(ctx, task.projectId);
    return null;
  },
});

/**
 * Brings an archived task back to the lists it left. A cancelled scheduled
 * run stays cancelled. A live task gets its session back; a done or cancelled
 * task's session stays retired with its status.
 */
export const unarchive = authMutation({
  args: { id: v.id("agentTasks") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.id);
    if (!task || !(await hasTaskAccess(ctx.db, task, ctx.userId)))
      throw new Error("Task not found");
    if (task.archivedAt === undefined) return null;
    await ctx.db.patch(args.id, {
      archivedAt: undefined,
      updatedAt: Date.now(),
    });
    await reconcileTaskCloseTimes(ctx, args.id);
    if (isSessionRecord(task)) await restoreRecordSession(ctx, task);
    if (!isTerminalTaskStatus(task.status)) {
      await reviveOwnedSession(ctx, { kind: "task", taskId: task._id });
    }
    if (task.projectId) await onProjectTasksChanged(ctx, task.projectId);
    return null;
  },
});

const newTaskFields = {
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

type NewTodoTask = ObjectType<typeof newTaskFields> & {
  title?: string;
  description?: string;
  phaseLabel?: string;
  linkedRepoIds?: Id<"githubRepos">[];
};

/**
 * Creates one `todo` task, in a project when `projectId` is set (next
 * `taskNumber`; the repo may be any the user can access).
 * The one insert for `createQuickTask`, agents' `create_task` and the
 * coordinator's tasks (`_projects/batches.ts`). A project task either starts
 * (`start`: approved, the scheduler runs it) or goes to the project's
 * coordinator at once (`handTasksToCoordinator`), which starts it or adds it
 * to an open task.
 */
export async function createTodoTask(
  ctx: MutationCtx & { userId: Id<"users"> },
  args: NewTodoTask,
  options: {
    start: boolean;
  },
): Promise<Id<"agentTasks">> {
  if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId)))
    throw new Error("Not authorized");
  const repo = await ctx.db.get(args.repoId);
  if (!repo) throw new Error("Repo not found");
  const { title, generate } = initialTitle(args.title, args.description);
  const now = Date.now();
  if (args.projectId) {
    await getProjectWithAccess(ctx.db, args.projectId, ctx.userId);
  }
  let taskNumber: number | undefined;
  if (args.projectId) {
    const existingTasks = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("agentTasks")
        .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    taskNumber = maxTaskNumberOf(existingTasks) + 1;
  }
  const numId = await allocateNumId(ctx.db, args.repoId, "agentTasks");
  const taskId = await ctx.db.insert("agentTasks", {
    title,
    description: args.description,
    repoId: args.repoId,
    ...(args.linkedRepoIds !== undefined && args.linkedRepoIds.length > 0
      ? { linkedRepoIds: args.linkedRepoIds }
      : {}),
    status: "todo",
    createdAt: now,
    updatedAt: now,
    createdBy: ctx.userId,
    baseBranch: resolveNewTaskBaseBranch(args.baseBranch, repo),
    projectId: args.projectId,
    taskNumber,
    tags: normalizeTaskTags(args.tags),
    priority: args.priority,
    attachmentStorageIds: args.attachmentStorageIds?.length
      ? args.attachmentStorageIds
      : undefined,
    phaseLabel:
      args.projectId !== undefined ? args.phaseLabel?.trim() || undefined : undefined,
    approvedAt:
      args.projectId !== undefined && options.start ? now : undefined,
    numId,
  });
  if (args.projectId !== undefined) await reopenProject(ctx, args.projectId);
  await createTaskRunSummary(ctx, taskId, args.repoId);
  await seedNewTaskChat(ctx, taskId, repo, args);
  await ensureSubscribed(ctx, taskId, ctx.userId);
  if (generate) {
    await scheduleGeneratedTitle(
      ctx,
      { kind: "task", taskId },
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
      await handTasksToCoordinator(ctx, args.projectId, [taskId]);
    }
  }
  await ctx.scheduler.runAfter(0, internal.textGen.generateTaskTags, {
    taskId,
    title,
    description: args.description,
    existingTags: normalizeTaskTags(args.tags) ?? [],
  });
  return taskId;
}

/**
 * Creates a task from a person's prompt; the title comes from it. "Save"
 * files it in To Do, or hands a project task to the project's coordinator.
 * "Save and Run" (`run`) starts it: a project task is approved, so the
 * project's scheduler runs it; any other task starts now.
 */
export const createQuickTask = authMutation({
  args: {
    ...newTaskFields,
    description: v.string(),
    run: v.optional(v.boolean()),
    scheduledAt: v.optional(v.number()),
  },
  returns: v.id("agentTasks"),
  handler: async (ctx, args) => {
    const { run, scheduledAt, ...fields } = args;
    const submission = taskSubmission(run, scheduledAt);
    const taskId = await createTodoTask(ctx, fields, {
      start: submission.kind === "run",
    });
    if (submission.kind === "schedule") {
      await scheduleTaskExecution(ctx, taskId, submission.at);
    } else if (submission.kind === "run" && args.projectId === undefined) {
      await startTaskExecution(ctx, taskId);
    }
    return taskId;
  },
});

/**
 * An agent's `create_task` / `create_and_run_task` outside a project's
 * coordinator (`mcp/tools.ts`): as `createQuickTask`, with the agent's own
 * title when it gives one. A project task starts when `run` (its project's
 * scheduler runs it), else it goes to the project's coordinator.
 * `fromProjectTask` marks a project task's follow-up: it goes to the
 * coordinator and never starts itself, and it joins only a task in the
 * project's home repo, because the project branch exists only there.
 */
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
    taskId: v.id("agentTasks"),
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
    const taskId = await createTodoTask(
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
    return { taskId, joinedProject: projectId !== undefined };
  },
});

/** Creates multiple tasks at once for a given repo. */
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
  returns: v.array(v.id("agentTasks")),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId)))
      throw new Error("Not authorized");
    const repo = await ctx.db.get(args.repoId);
    if (!repo) throw new Error("Repo not found");
    const now = Date.now();
    const taskIds: Id<"agentTasks">[] = [];
    for (const task of args.tasks) {
      const numId = await allocateNumId(ctx.db, args.repoId, "agentTasks");
      const taskId = await ctx.db.insert("agentTasks", {
        title: task.title,
        description: task.description,
        repoId: args.repoId,
        status: "todo",
        createdAt: now,
        updatedAt: now,
        createdBy: ctx.userId,
        baseBranch: repo.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH,
        numId,
      });
      await createTaskRunSummary(ctx, taskId, args.repoId);
      await ensureNewTaskSession(ctx, taskId);
      await ensureSubscribed(ctx, taskId, ctx.userId);
      taskIds.push(taskId);
    }
    return taskIds;
  },
});

/** Assigns one or more existing tasks to a project with sequential task numbers. */
export const assignToProject = authMutation({
  args: {
    taskIds: v.array(v.id("agentTasks")),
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
    if (args.taskIds.length === 0) {
      throw new Error("At least one task is required");
    }
    const existingProjectTaskIds = new Set<string>();
    const existingTasks = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("agentTasks")
        .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    let maxTaskNumber = 0;
    for (const t of existingTasks) {
      existingProjectTaskIds.add(t._id);
      if (t.taskNumber !== undefined && t.taskNumber > maxTaskNumber) {
        maxTaskNumber = t.taskNumber;
      }
    }
    const moved: Id<"agentTasks">[] = [];
    for (const taskId of args.taskIds) {
      if (existingProjectTaskIds.has(taskId)) continue;
      const task = await ctx.db.get(taskId);
      if (!task || !(await hasTaskAccess(ctx.db, task, ctx.userId)))
        throw new Error(`Task ${taskId} not found`);
      await assertTaskNotArchived(ctx.db, task);
      const session = await findOwnedSession(ctx.db, { kind: "task", taskId });
      if (session?.owner.kind === "standalone") {
        await moveSessionIntoProject(ctx, {
          session,
          project,
          creator: session.createdBy ?? session.userId,
        });
        continue;
      }
      moved.push(taskId);
      await ctx.db.patch(taskId, {
        projectId: args.projectId,
        taskNumber: maxTaskNumber + moved.length,
        updatedAt: Date.now(),
      });
    }
    if (moved.length > 0) await reopenProject(ctx, args.projectId);
    await handTasksToCoordinator(ctx, args.projectId, moved);
    return null;
  },
});

/** Creates multiple tasks and optionally wraps them in a new project. */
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
    taskIds: v.array(v.id("agentTasks")),
    projectId: v.optional(v.id("projects")),
  }),
  handler: async (ctx, args) => {
    if (args.tasks.length === 0) {
      throw new Error("At least one task is required");
    }
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId)))
      throw new Error("Not authorized");
    const repo = await ctx.db.get(args.repoId);
    if (!repo) throw new Error("Repo not found");

    const now = Date.now();
    const baseBranch =
      args.baseBranch ?? repo.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH;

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
    const taskIds: Id<"agentTasks">[] = [];
    for (let i = 0; i < args.tasks.length; i++) {
      const task = args.tasks[i];
      const { title, generate } = initialTitle(task.title, task.description);
      const numId = await allocateNumId(ctx.db, args.repoId, "agentTasks");
      const taskId = await ctx.db.insert("agentTasks", {
        title,
        description: task.description,
        repoId: args.repoId,
        taskNumber: i + 1,
        status: "todo",
        createdAt: now,
        updatedAt: now,
        createdBy: ctx.userId,
        baseBranch,
        numId,
        projectId,
        attachmentStorageIds: task.attachmentStorageIds,
      });
      await createTaskRunSummary(ctx, taskId, args.repoId);
      if (args.model !== undefined) {
        await seedNewTaskChat(ctx, taskId, repo, { model: args.model, projectId });
      } else if (projectId === undefined) {
        await ensureNewTaskSession(ctx, taskId);
      }
      await ensureSubscribed(ctx, taskId, ctx.userId);
      if (generate) {
        await scheduleGeneratedTitle(
          ctx,
          { kind: "task", taskId },
          task.description ?? "",
          title,
        );
      }
      taskIds.push(taskId);
    }

    if (projectId !== undefined) {
      await handTasksToCoordinator(ctx, projectId, taskIds);
      await onProjectTasksChanged(ctx, projectId);
    }

    return { taskIds, projectId };
  },
});
