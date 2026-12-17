import { ConvexError, v, type Infer } from "convex/values";
import { internalMutation, type MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  getProjectWithAccess,
  hasRepoAccess,
  normalizeIdOrThrow,
} from "../functions";
import { validateRepoGroupMembers } from "../_repoGroups/validate";
import { createTodoTask } from "../_agentTasks/mutations";
import { setWorkChatModel } from "../_agentTasks/taskChatSeed";
import { scheduleTaskRun } from "../_agentTasks/runState";
import { linkCoordinatorThreadToTasks } from "./exchange";

const coordinatorTaskInput = v.object({
  title: v.optional(v.string()),
  description: v.optional(v.string()),
  repoId: v.optional(v.id("githubRepos")),
  linkedRepoIds: v.optional(v.array(v.id("githubRepos"))),
  phaseLabel: v.optional(v.string()),
  model: v.optional(v.string()),
  startAt: v.optional(v.number()),
  attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
});

type CoordinatorTask = Infer<typeof coordinatorTaskInput>;

function taskLabel(task: CoordinatorTask): string {
  return task.title ?? task.description?.slice(0, 60) ?? "a task";
}

async function linkedReposError(
  ctx: MutationCtx,
  homeRepoId: Id<"githubRepos">,
  linkedRepoIds: readonly Id<"githubRepos">[],
): Promise<string | null> {
  const repos = await Promise.all(
    [homeRepoId, ...linkedRepoIds].map((id) => ctx.db.get(id)),
  );
  const members: Doc<"githubRepos">[] = [];
  for (const repo of repos) {
    if (repo === null) return "One of its repositories no longer exists.";
    members.push(repo);
  }
  const [home, ...linked] = members.map((repo) => ({
    id: repo._id,
    owner: repo.owner,
    name: repo.name,
  }));
  return validateRepoGroupMembers(home, linked);
}

/**
 * Creates the coordinator's tasks and their batch rows: one batch for the
 * tasks that start at once, and one for each task with a `startAt`. A
 * scheduled task is approved like the others; its schedule keeps the project
 * scheduler off it until it fires (`_projects/scheduledTasks.ts`).
 */
export async function createCoordinatorTasks(
  ctx: MutationCtx,
  params: {
    projectId: Id<"projects">;
    userId: Id<"users">;
    tasks: ReadonlyArray<CoordinatorTask>;
  },
): Promise<{
  taskIds: Id<"agentTasks">[];
  batchIds: Id<"projectTaskBatches">[];
}> {
  const { projectId, userId, tasks } = params;
  if (tasks.length === 0) throw new Error("Create at least one task.");
  const now = Date.now();
  for (const task of tasks) {
    if (task.startAt !== undefined && task.startAt <= now) {
      throw new ConvexError(
        `Cannot schedule "${taskLabel(task)}": ${new Date(task.startAt).toISOString()} is not in the future. Pick a later startAt.`,
      );
    }
  }
  const project = await getProjectWithAccess(ctx.db, projectId, userId);
  const access = await Promise.all(
    tasks.map(async (task) => {
      const repoIds = [
        task.repoId ?? project.repoId,
        ...(task.linkedRepoIds ?? []),
      ];
      const allowed = await Promise.all(
        repoIds.map((repoId) => hasRepoAccess(ctx.db, repoId, userId)),
      );
      return allowed.every(Boolean);
    }),
  );
  for (const [index, task] of tasks.entries()) {
    if (!access[index]) {
      throw new ConvexError(
        `Cannot create "${taskLabel(task)}": the user has no access to its repository or a linked one. Pick repositories they can access, or leave repoName out to use the project's home repository.`,
      );
    }
    const linkedRepoIds = task.linkedRepoIds ?? [];
    if (linkedRepoIds.length === 0) continue;
    const error = await linkedReposError(
      ctx,
      task.repoId ?? project.repoId,
      linkedRepoIds,
    );
    if (error !== null) {
      throw new ConvexError(
        `Cannot create "${taskLabel(task)}" across several repos: ${error}. List only repos besides the task's own repo, each once.`,
      );
    }
  }
  const userCtx = { ...ctx, userId };
  const taskIds: Id<"agentTasks">[] = [];
  const batchIds: Id<"projectTaskBatches">[] = [];
  const startNow: Id<"agentTasks">[] = [];
  for (const task of tasks) {
    const taskId = await createTodoTask(
      userCtx,
      {
        repoId: task.repoId ?? project.repoId,
        projectId,
        title: task.title,
        description: task.description,
        phaseLabel: task.phaseLabel,
        linkedRepoIds: task.linkedRepoIds,
        attachmentStorageIds: task.attachmentStorageIds,
      },
      { start: true },
    );
    if (task.model !== undefined) {
      const created = await ctx.db.get(taskId);
      if (created) {
        await setWorkChatModel(ctx, { kind: "task", task: created }, task.model);
      }
    }
    taskIds.push(taskId);
    if (task.startAt === undefined) {
      startNow.push(taskId);
      continue;
    }
    const scheduled = await scheduleTaskRun(
      ctx,
      taskId,
      "schedule",
      task.startAt,
    );
    if (!scheduled.ok) throw new ConvexError(scheduled.reason);
    batchIds.push(
      await ctx.db.insert("projectTaskBatches", {
        projectId,
        taskIds: [taskId],
        createdAt: now,
      }),
    );
  }
  if (startNow.length > 0) {
    batchIds.unshift(
      await ctx.db.insert("projectTaskBatches", {
        projectId,
        taskIds: startNow,
        createdAt: now,
      }),
    );
  }
  return { taskIds, batchIds };
}

/** The coordinator's `create_task` / `create_tasks_batch` (`mcp/tools.ts`). */
export const createTasksFromCoordinator = internalMutation({
  args: {
    projectId: v.string(),
    userId: v.string(),
    tasks: v.array(
      v.object({
        ...coordinatorTaskInput.fields,
        repoId: v.optional(v.string()),
        linkedRepoIds: v.optional(v.array(v.string())),
      }),
    ),
  },
  returns: v.object({
    taskIds: v.array(v.id("agentTasks")),
    batchIds: v.array(v.id("projectTaskBatches")),
  }),
  handler: async (ctx, args) => {
    const projectId = normalizeIdOrThrow(
      ctx.db,
      "projects",
      args.projectId,
      "Project",
    );
    const created = await createCoordinatorTasks(ctx, {
      projectId,
      userId: normalizeIdOrThrow(ctx.db, "users", args.userId, "User"),
      tasks: args.tasks.map(({ repoId, linkedRepoIds, ...task }) => ({
        ...task,
        ...(repoId !== undefined
          ? {
              repoId: normalizeIdOrThrow(ctx.db, "githubRepos", repoId, "Repo"),
            }
          : {}),
        ...(linkedRepoIds !== undefined && linkedRepoIds.length > 0
          ? {
              linkedRepoIds: linkedRepoIds.map((id) =>
                normalizeIdOrThrow(ctx.db, "githubRepos", id, "Repo"),
              ),
            }
          : {}),
      })),
    });
    const project = await ctx.db.get(projectId);
    if (project) {
      await linkCoordinatorThreadToTasks(ctx, project, created.taskIds);
    }
    return created;
  },
});
